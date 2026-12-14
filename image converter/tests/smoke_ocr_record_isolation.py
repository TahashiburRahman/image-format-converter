"""Check that replacing an image never copies or downloads the previous record."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
import re
import sys

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import Error, expect, sync_playwright


def make_png(name, text=""):
    image = Image.new("RGB", (640, 180), "white")
    if text:
        font_path = Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
        font = ImageFont.truetype(str(font_path), 38) if font_path.exists() else ImageFont.load_default(size=38)
        ImageDraw.Draw(image).text((30, 50), text, fill="#161616", font=font)
    stream = BytesIO()
    image.save(stream, "PNG")
    return {"name": name, "mimeType": "image/png", "buffer": stream.getvalue()}


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError):
            # The race and cancellation cases deliberately abort downloads.
            pass


def main():
    dist = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else Path(__file__).resolve().parents[1] / "dist"
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=dist)) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
        context = browser.new_context(accept_downloads=True, permissions=["clipboard-read", "clipboard-write"])
        page = context.new_page()
        page.goto(f"http://127.0.0.1:{server.server_port}/?tool=ocr")
        ocr = page.locator('section[aria-labelledby="ocr-heading"]')
        ocr.locator("select").first.select_option(label="English")
        input_box = ocr.locator("input[type=file]")
        editor = ocr.locator("#ocr-editable-text")
        copy = ocr.get_by_role("button", name="Copy Text", exact=True)
        download = ocr.get_by_role("button", name="Download .txt")
        reread = ocr.get_by_role("button", name="Read images again")
        cancel = ocr.get_by_role("button", name="Cancel", exact=True)
        ready = ocr.get_by_text("Reading complete.", exact=False)

        def empty_record():
            expect(editor).to_have_value("")
            expect(copy).to_be_disabled()
            expect(download).to_be_disabled()
            expect(ocr.locator("#ocr-arranged-text")).to_have_count(0)
            expect(ocr.get_by_role("heading", name="Text by image")).to_have_count(0)

        old = make_png("previous-record.png", "Old Record")
        input_box.set_input_files(old)
        expect(ready).to_be_visible(timeout=40_000)
        expect(editor).to_have_value(re.compile("Old Record"))
        copy.click()
        expect(ocr.get_by_text("Text copied.")).to_be_visible()
        assert "Old Record" in page.evaluate("navigator.clipboard.readText()")
        with page.expect_download() as original:
            download.click()
        assert original.value.suggested_filename == "previous-record-text.txt"
        ocr.get_by_role("button", name="Clean up text").click()
        expect(ocr.locator("#ocr-arranged-text")).to_be_visible()

        input_box.set_input_files(make_png("blank.png"))
        empty_record()
        expect(ocr.get_by_text(re.compile("^No readable text found|^Low-confidence reading"))).to_be_visible(timeout=40_000)
        empty_record()
        # OS clipboard retains a deliberately copied value, but the blank
        # record has no action that would copy that previous record again.
        assert "Old Record" in page.evaluate("navigator.clipboard.readText()")
        print("PASS: blank replacement, clipboard and draft isolation.", flush=True)

        input_box.set_input_files(old)
        expect(ready).to_be_visible(timeout=40_000)
        input_box.set_input_files({"name": "broken.png", "mimeType": "image/png", "buffer": b"broken file"})
        empty_record()
        expect(ocr.get_by_role("alert")).to_be_visible(timeout=40_000)
        empty_record()
        print("PASS: invalid image replacement.", flush=True)

        # Hold the first language-pack fetch so a real OCR job is cancelled
        # or replaced while in flight, then let the next job use the pack.
        held = []
        block_next = False

        def hold_one(route):
            nonlocal block_next
            if block_next:
                block_next = False
                held.append(route)
            else:
                route.continue_()

        def wait_held():
            for _ in range(100):
                if held:
                    return
                page.wait_for_timeout(30)
            raise AssertionError("No in-flight OCR pack request was observed.")

        def release_held():
            try:
                held.pop().continue_()
            except Error:
                # Chromium may already have aborted the cancelled fetch.
                pass

        page.route("**/eng.traineddata.gz", hold_one)
        block_next = True
        input_box.set_input_files(old)
        wait_held()
        input_box.set_input_files(make_png("new-record.png", "New Record"))
        release_held()
        expect(ready).to_be_visible(timeout=40_000)
        expect(editor).to_have_value(re.compile("^New Record"))
        with page.expect_download() as replacement:
            download.click()
        assert replacement.value.suggested_filename == "new-record-text.txt"
        print("PASS: replacement wins an in-flight read race.", flush=True)

        block_next = True
        input_box.set_input_files(old)
        wait_held()
        cancel.click()
        release_held()
        expect(ocr.get_by_text("Cancelled.", exact=False)).to_be_visible()
        empty_record()
        print("PASS: cancelled read cannot resurrect stale text.", flush=True)

        first = make_png("one.png", "First Page")
        second = make_png("two.png", "Second Page")
        input_box.set_input_files([first, second])
        expect(ready).to_be_visible(timeout=40_000)
        by_page = ocr.locator("#ocr-page-0")
        expect(by_page).to_have_value(re.compile("First Page"))
        by_page.fill("Hand-edited first page")
        block_next = True
        reread.click()
        wait_held()
        expect(by_page).to_have_value("Hand-edited first page")
        editor.fill("Manual combined edit during OCR")
        release_held()
        expect(ocr.get_by_text("Your edits were kept.", exact=False)).to_be_visible(timeout=40_000)
        expect(editor).to_have_value("Manual combined edit during OCR")
        expect(by_page).to_have_value("Hand-edited first page")
        expect(ocr.locator("#ocr-page-1")).to_have_value(re.compile("Second Page"))
        ocr.get_by_text("Compare reread for image 1").click()
        expect(ocr.get_by_role("button", name="Use reread for image 1")).to_be_visible()
        ocr.get_by_role("button", name="Combine all into editor").click()
        expect(editor).to_have_value(re.compile(r"Hand-edited first page[\s\S]*Second Page"))

        # An intentionally cleared editor is still an edit, not permission
        # to repopulate it on a same-source read.
        editor.fill("")
        reread.click()
        expect(ocr.get_by_text("Your edits were kept.", exact=False)).to_be_visible(timeout=40_000)
        expect(editor).to_have_value("")
        expect(by_page).to_have_value("Hand-edited first page")
        browser.close()
    print("PASS: replacement, blank/failed images, clipboard/download, cancellation and manual batch edits.")


if __name__ == "__main__":
    main()
