"""Verify actual browser playback on both sides of the offline inspector."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import sys

from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).resolve().parents[1]


def gif():
    frames = [Image.new("RGB", (96, 64), "#202635") for _ in range(3)]
    for i, frame in enumerate(frames):
        ImageDraw.Draw(frame).rectangle((i * 25 + 4, 8, i * 25 + 22, 45), fill="#f58158")
    out = BytesIO()
    frames[0].save(out, format="GIF", save_all=True, append_images=frames[1:],
                   duration=280, loop=2, disposal=2)
    return out.getvalue()


def changes(page, *images):
    shots = [set() for _ in images]
    for _ in range(7):
        for seen, image in zip(shots, images):
            page.wait_for_function("(img) => img.complete && img.naturalWidth > 0", arg=image.element_handle())
            seen.add(image.screenshot())
        if all(len(s) >= 2 for s in shots):
            return
        page.wait_for_timeout(115)
    raise AssertionError(f"Expected moving previews, unique frames: {[len(s) for s in shots]}")


with TemporaryDirectory() as temp, sync_playwright() as pw:
    html = Path(temp) / "LocalConvert-Offline.html"
    with ZipFile(APP / "dist/LocalConvert-Offline-Standalone.zip") as package:
        html.write_bytes(package.read(html.name))
    browser = pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
    page = browser.new_context(offline=True, viewport={"width": 1100, "height": 800}).new_page()
    errors, network = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: network.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    page.goto(html.as_uri())
    file_input = page.locator('input[type="file"]').first
    output = page.get_by_label("Output Format", exact=True)
    modal = page.get_by_role("dialog")
    inspect_button = page.get_by_title("Inspect preview").first
    replay = modal.get_by_role("button", name="Replay animation", exact=True)

    data = gif()
    for src, dst in (("gif", "webp"), ("webp", "gif")):
        file_input.set_input_files({"name": f"orbit.{src}", "mimeType": f"image/{src}", "buffer": data})
        output.select_option(dst)
        expect(inspect_button).to_be_visible()
        if src == "gif":
            inspect_button.click()
            img = modal.get_by_role("img", name="orbit.gif", exact=True)
            replay.click()
            changes(page, img)
            page.keyboard.press("Escape")
            expect(modal).to_have_count(0)
            expect(inspect_button).to_be_focused()
        page.get_by_role("button", name="Convert Image", exact=True).click()
        with page.expect_download() as download:
            page.get_by_role("button", name="Download", exact=True).click()
        data = Path(download.value.path()).read_bytes()
        inspect_button.click()
        orig = modal.get_by_role("img", name=f"Original orbit.{src}", exact=True)
        dest = modal.get_by_role("img", name=f"Converted orbit.{src}", exact=True)
        expect(modal.get_by_role("button", name="Side by Side")).to_have_attribute("aria-pressed", "true")
        replay.click()
        changes(page, orig, dest)
        modal.get_by_role("button", name="Split Slider").click()
        expect(modal.get_by_role("slider")).to_be_visible()
        replay.click()
        changes(page, orig, dest)
        page.keyboard.press("Escape")
        expect(modal).to_have_count(0)
        page.get_by_role("button", name="Clear All", exact=True).click()
        print(f"PASS animated {src} → {dst}: original and converted thumbnails move in both compare modes")

    page.set_viewport_size({"width": 320, "height": 720})
    file_input.set_input_files({"name": "orbit.gif", "mimeType": "image/gif", "buffer": gif()})
    output.select_option("tiff")
    page.get_by_role("button", name="Convert Image", exact=True).click()
    with page.expect_download() as download:
        page.get_by_role("button", name="Download", exact=True).click()
    with Image.open(download.value.path()) as im:
        assert im.format == "TIFF" and im.getpixel((8, 12))[:3] == (245, 129, 88)
    inspect_button.click()
    expect(modal.get_by_text("Saved the first frame only.", exact=False)).to_be_visible()
    expect(modal.get_by_text("resized pixels before encoding", exact=False)).to_be_visible()
    converted = modal.get_by_role("img", name="Converted orbit.gif")
    converted.evaluate("img => img.decode()")
    assert converted.evaluate("async img => (await (await fetch(img.src)).blob()).type") == "image/png"
    assert modal.evaluate("d => d.scrollWidth <= d.clientWidth")
    page.keyboard.press("Escape")
    expect(inspect_button).to_be_focused()
    assert not errors and not network, (errors, network)
    browser.close()
    print("PASS TIFF preview fallback, first-frame download, 320px, Escape, restored focus and no network")
