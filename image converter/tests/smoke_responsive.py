"""Exercise real viewport visibility, hosted policy and Bengali font loading."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import sys

from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=APP / "dist")) as server, sync_playwright() as run:
    Thread(target=server.serve_forever, daemon=True).start()
    root = f"http://127.0.0.1:{server.server_port}/"
    browser = run.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
    page = browser.new_page(viewport={"width": 360, "height": 800})
    errors, warnings, requests = [], [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: warnings.append(message.text) if message.type == "error" else None)
    page.on("request", lambda request: requests.append(request.url))
    page.goto(root, wait_until="networkidle")
    expect(page.get_by_role("button", name="বাংলা গাইড", exact=True)).to_be_visible()
    assert not [u for u in requests if "bengali" in u.lower()], requests

    def full_hit_target(locator, mobile):
        locator.scroll_into_view_if_needed()
        rect = locator.bounding_box()
        assert rect, locator
        vw, vh = page.evaluate("[innerWidth, innerHeight]")
        assert rect["x"] >= -1 and rect["x"] + rect["width"] <= vw + 1, rect
        assert rect["y"] >= -1 and rect["y"] + rect["height"] <= vh + 1, rect
        if mobile:
            assert rect["height"] >= 44, rect
        assert locator.evaluate("""el => {
            const r = el.getBoundingClientRect();
            return [r.left+5,r.right-5].every(x => el.contains(document.elementFromPoint(x,r.top+r.height/2)));
        }"""), rect

    for width in (320, 360, 390, 640, 768, 820, 1024, 1280):
        page.set_viewport_size({"width": width, "height": 820})
        page.evaluate("scrollTo(0, 0)")
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth"), width
        size_group = page.get_by_role("group", name="Resize modes")
        for name in ("Original Size", "Percentage (%)", "Max Edge", "Target KB"):
            full_hit_target(size_group.get_by_role("button", name=name, exact=True), True)
        size_group.get_by_role("button",name="Target KB",exact=True).click()
        expect(page.get_by_label("Max per image (KB)")).to_be_visible()
        page.evaluate("scrollTo(0, 0)")
        full_hit_target(page.get_by_role("link", name="Download Offline ZIP" if width >= 1024 else "Offline ZIP", exact=True), True)
        print(f"PASS usable resize controls and header at {width}px", flush=True)

    page.set_viewport_size({"width": 360, "height": 640})
    page.evaluate("scrollTo(0, 0)")
    assert page.get_by_role("button", name="Select Images", exact=True).bounding_box()["y"] < 640
    page.get_by_role("button", name="বাংলা গাইড", exact=True).click()
    expect(page.get_by_role("heading", name="বাংলা গাইড")).to_be_visible()
    assert page.evaluate("""async () => (await document.fonts.load('16px "LocalConvert Bangla"', 'বাংলা')).some(font => font.status === 'loaded')""")
    assert len([u for u in requests if "bengali" in u.lower()]) == 1, requests
    page.get_by_role("button", name="Convert & Resize", exact=True).click()

    page.get_by_role("button", name="Load Sample Batch", exact=True).click()
    page.get_by_role("button", name="Convert All (3)", exact=True).wait_for()
    page.get_by_label("Output Format", exact=True).select_option("png")
    page.get_by_role("button", name="Original Size", exact=True).click()
    page.get_by_role("button", name="Convert All (3)", exact=True).click()
    expect(page.get_by_role("button", name="Download ZIP (3)", exact=True)).to_be_enabled()
    expect(page.get_by_text("Larger than the original", exact=True).first).to_be_visible()
    page.get_by_role("button", name="Offline Guide", exact=True).click()
    expect(page.get_by_text("No install needed.", exact=False)).to_be_visible()
    page.get_by_role("button", name="Format Support", exact=True).click()
    expect(page.get_by_text("Opaque", exact=True).first).to_be_visible()
    assert all(u.startswith((root, 'blob:', 'data:')) for u in requests), requests
    assert not errors and not warnings, (errors, warnings)
    browser.close()
    server.shutdown()
print("PASS hosted CSP, deferred Bengali guide font, size-increase warning, and no third-party requests")
