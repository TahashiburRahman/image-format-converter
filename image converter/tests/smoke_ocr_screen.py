"""Run the hosted Image to Text screen inputs through Chromium with local test images."""
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import base64
import re
import sys

from playwright.sync_api import expect, sync_playwright

from smoke_ocr_record_isolation import Quiet, make_png


TEST_CAPTURE = """
Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', {
  configurable: true,
  value: async options => {
    window.captureOptions = options;
    if (window.cancelCapture) throw new DOMException('Dismissed', 'NotAllowedError');
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 200;
    const context = canvas.getContext('2d');
    const stream = canvas.captureStream(30);
    const track = stream.getVideoTracks()[0];
    window.captureTrack = track;
    window.fixturePaint = setInterval(() => {
      if (track.readyState === 'ended') {
        clearInterval(window.fixturePaint);
        return;
      }
      if (window.holdFrame) return;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, 800, 200);
      context.fillStyle = '#111';
      context.font = '42px sans-serif';
      context.fillText('LOCAL SCREEN SAMPLE', 30, 95);
    }, 33);
    if (window.holdChooser) await new Promise(resolve => { window.finishChooser = resolve; });
    return stream;
  },
});
"""


def main():
    dist = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else Path(__file__).resolve().parents[1] / "dist"
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=dist)) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
        context = browser.new_context(accept_downloads=True)
        context.add_init_script(TEST_CAPTURE)
        page = context.new_page()
        url = f"http://127.0.0.1:{server.server_port}/?tool=ocr"
        request_violations = []
        page.on("request", lambda request: request_violations.append(request.url)
                if request.method != "GET" or not request.url.startswith(("blob:", "data:", url.split("/?")[0] + "/")) else None)
        page.goto(url)
        ocr = page.locator('section[aria-labelledby="ocr-heading"]')
        editor = ocr.locator("#ocr-editable-text")
        capture = ocr.get_by_role("button", name="Read screen")
        paste = ocr.get_by_role("textbox", name="Paste a screenshot")
        upload = ocr.locator("input[type=file]")
        ready = ocr.get_by_text("Reading complete.", exact=False)
        ocr.locator("select").first.select_option(label="English")

        upload.set_input_files(make_png("old.png", "Old Record"))
        expect(ready).to_be_visible(timeout=40_000)
        editor.fill("keep this manual edit")

        page.evaluate("window.cancelCapture = true")
        capture.click()
        expect(ocr.get_by_text("No screen was shared.", exact=False)).to_be_visible()
        expect(editor).to_have_value("keep this manual edit")

        page.evaluate("window.cancelCapture = false; window.holdFrame = true")
        capture.click()
        expect(ocr.get_by_text("Screen capture did not work.", exact=False)).to_be_visible(timeout=10_000)
        assert page.evaluate("window.captureTrack.readyState") == "ended"
        expect(editor).to_have_value("keep this manual edit")

        page.evaluate("window.holdFrame = false; window.holdChooser = true")
        capture.click()
        page.wait_for_function("() => typeof window.finishChooser === 'function'")
        upload.set_input_files(make_png("new.png", "New Record"))
        page.evaluate("window.finishChooser(); window.holdChooser = false")
        page.wait_for_function("() => window.captureTrack?.readyState === 'ended'")
        expect(editor).to_have_value(re.compile("New Record"), timeout=40_000)
        expect(ready).to_be_visible(timeout=40_000)
        expect(ocr.get_by_text("new.png", exact=True)).to_be_visible()

        capture.click()
        page.wait_for_function("() => window.captureTrack?.readyState === 'ended'")
        assert page.evaluate("window.captureOptions") == {"video": True, "audio": False}
        expect(ocr.get_by_text("screen-capture.png", exact=True)).to_be_visible()
        expect(editor).to_have_value(re.compile("LOCAL SCREEN SAMPLE"), timeout=40_000)
        expect(ready).to_be_visible(timeout=40_000)

        expect(paste).to_be_visible()
        fixture = base64.b64encode(make_png("clipboard.png", "Clipboard Sample")["buffer"]).decode()
        paste.evaluate("""(input, image) => {
          const clipboardData = new DataTransfer();
          const bytes = Uint8Array.from(atob(image), c => c.charCodeAt(0));
          clipboardData.items.add(new File([bytes], 'clipboard.png', { type: 'image/png' }));
          input.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
        }""", fixture)
        expect(ocr.get_by_text("clipboard.png", exact=True)).to_be_visible()
        expect(editor).to_have_value(re.compile("Clipboard Sample"), timeout=40_000)
        expect(ready).to_be_visible(timeout=40_000)
        assert not request_violations, request_violations

        context.close()
        unsupported = browser.new_context()
        unsupported.add_init_script("Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { value: undefined })")
        page = unsupported.new_page()
        page.goto(url)
        expect(page.get_by_role("button", name="Read screen")).to_have_count(0)
        expect(page.get_by_role("textbox", name="Paste a screenshot")).to_be_visible()
        browser.close()
        print("PASS: screen OCR, share denied, no-frame timeout, replacement race, one-frame cleanup, screenshot paste, no uploads, unsupported browser fallback.")


if __name__ == '__main__':
    main()
