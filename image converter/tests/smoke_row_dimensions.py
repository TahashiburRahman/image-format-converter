"""Check inline dimensions, per-image aspect ratios, alpha and inherited KB caps."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import sys

from PIL import Image
from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).resolve().parents[1]


def png(size, color):
    out = BytesIO()
    Image.new("RGB", size, color).save(out, "PNG")
    return out.getvalue()


with TemporaryDirectory() as temp, sync_playwright() as run:
    html = Path(temp) / "LocalConvert-Offline.html"
    with ZipFile(APP / "dist/LocalConvert-Offline-Standalone.zip") as z:
        html.write_bytes(z.read(html.name))
    browser = run.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
    page = browser.new_context(offline=True, viewport={"width": 320, "height": 840}).new_page()
    page.goto(html.as_uri())
    page.locator('input[type="file"]').first.set_input_files([
        {"name": "wide.png", "mimeType": "image/png", "buffer": png((80, 40), "red")},
        {"name": "tall.png", "mimeType": "image/png", "buffer": png((30, 60), "blue")},
    ])
    page.get_by_role("button", name="Convert All (2)", exact=True).wait_for()
    assert page.get_by_role("button", name="Dimensions (px)", exact=True).count() == 0
    expect(page.get_by_role("button", name="Batch Size", exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    output = page.get_by_label("Output Format", exact=True)
    output.select_option("png")

    def enter(label, value):
        element = page.get_by_label(label, exact=True)
        element.fill(str(value))
        element.press("Enter")

    enter("Output width for wide.png", 40)
    expect(page.get_by_label("Output height for wide.png")).to_have_value("20")
    enter("Output height for tall.png", 32)
    expect(page.get_by_label("Output width for tall.png")).to_have_value("16")
    expect(page.get_by_role("button", name="Unlock aspect ratio for wide.png")).to_have_attribute("aria-pressed", "true")
    page.get_by_role("button", name="Unlock aspect ratio for wide.png").click()
    enter("Output height for wide.png", 45)
    expect(page.get_by_label("Output width for wide.png")).to_have_value("40")
    assert page.get_by_text("80 × 40 px", exact=True).count() == 1
    page.get_by_role("button", name="Target KB", exact=True).click()
    page.locator("#target-kb-input").fill("5")

    def batch(extension):
        page.get_by_role("button", name="Convert All (2)", exact=True).click()
        with page.expect_download() as transfer:
            page.get_by_role("button", name="Download ZIP (2)", exact=True).click()
        with ZipFile(transfer.value.path()) as z:
            blobs = {name: z.read(name) for name in (f"wide.{extension}", f"tall.{extension}")}
        assert all(len(blob) <= 5000 for blob in blobs.values())
        return [Image.open(BytesIO(blob)).convert("RGBA") for blob in blobs.values()]

    wide, tall = batch("png")
    assert wide.size == (40, 45) and wide.getpixel((0, 0))[3] == 0
    assert wide.getpixel((20, 22)) == (255, 0, 0, 255)
    assert tall.size == (16, 32) and tall.getpixel((8, 16)) == (0, 0, 255, 255)
    print("PASS independent locked ratios, unlocked transparent canvas, and inherited 5 KB cap")
    output.select_option("jpeg")
    wide, tall = batch("jpg")
    assert wide.size == (40, 45) and all(c >= 245 for c in wide.getpixel((0, 0))[:3])
    assert tall.size == (16, 32)
    page.get_by_role("button", name="Reset inline size for wide.png", exact=True).click()
    expect(page.get_by_label("Output width for wide.png")).to_have_value("80")
    expect(page.get_by_label("Output height for wide.png")).to_have_value("40")
    expect(page.get_by_label("Output width for tall.png")).to_have_value("16")
    print("PASS JPG white padding, row-only reset, and narrow layout")
    browser.close()
