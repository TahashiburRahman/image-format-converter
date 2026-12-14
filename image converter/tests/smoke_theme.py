"""Check LocalConvert color preference, contrast, responsive header, and file mode."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import sys
from zipfile import ZipFile
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).resolve().parents[1]

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def theme(page, name):
    expect(page.locator("html")).to_have_attribute("data-theme", name)
    assert page.evaluate("getComputedStyle(document.documentElement).colorScheme") == name

def contained(page, control):
    expect(control).to_be_visible()
    r = control.bounding_box()
    assert r and r["height"] >= 44, r
    assert r["x"] >= 0 and r["x"] + r["width"] <= page.viewport_size["width"], r

def check_dark_contrast(locator):
    ratio = locator.evaluate("""el => {
      const rgb = color => color.match(/[\\d.]+/g).slice(0, 3).map(Number);
      const luma = color => rgb(color).map(v => {
        v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      }).reduce((v, c, i) => v + c * [0.2126, 0.7152, 0.0722][i], 0);
      const fg = luma(getComputedStyle(el).color);
      while (el && getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)') el = el.parentElement;
      const bg = luma(getComputedStyle(el).backgroundColor);
      return (Math.max(fg,bg) + .05) / (Math.min(fg,bg) + .05);
    }""")
    assert ratio >= 4.5, ratio

with ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=APP / "dist")) as server, sync_playwright() as run:
    Thread(target=server.serve_forever, daemon=True).start()
    browser = run.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
    page = browser.new_page(color_scheme="dark", viewport={"width": 390, "height": 800})
    page.goto(f"http://127.0.0.1:{server.server_port}/")
    picker = page.get_by_role("combobox", name="Color theme")
    expect(picker).to_have_value("system")
    theme(page, "dark")
    for width in (320, 390, 768, 1024):
        page.set_viewport_size({"width": width, "height": 800})
        contained(page, picker)
        contained(page, page.get_by_role("link", name="Download Offline ZIP" if width >= 1024 else "Offline ZIP", exact=True))
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    check_dark_contrast(picker)
    check_dark_contrast(page.get_by_role("button", name="LocalConvert", exact=True))
    page.get_by_role("button", name="Image to Text (OCR)", exact=True).click()
    expect(page.get_by_role("heading", name="Image to Text", exact=True)).to_be_visible()
    check_dark_contrast(page.get_by_role("textbox", name="Editable text"))
    picker.select_option("light")
    theme(page, "light")
    page.reload()
    expect(picker).to_have_value("light")
    theme(page, "light")
    picker.select_option("dark")
    page.emulate_media(color_scheme="light")
    theme(page, "dark")
    picker.select_option("system")
    theme(page, "light")
    page.emulate_media(color_scheme="dark")
    theme(page, "dark")

    with TemporaryDirectory() as temp:
        standalone = Path(temp) / "LocalConvert-Offline.html"
        with ZipFile(APP / "dist" / "LocalConvert-Offline-Standalone.zip") as package:
            standalone.write_bytes(package.read(standalone.name))
        offline = browser.new_page(color_scheme="dark", viewport={"width": 320, "height": 800})
        offline.context.set_offline(True)
        offline.goto(standalone.as_uri())
        picker = offline.get_by_role("combobox", name="Color theme")
        contained(offline, picker)
        contained(offline, offline.get_by_role("button", name="Add Images", exact=True))
        theme(offline, "dark")
        picker.select_option("light")
        theme(offline, "light")
    print("PASS system/live switch, persistent override, color contrast, responsive header and offline toggle")
