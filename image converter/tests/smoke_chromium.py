"""Run after npm run build: python tests/smoke_chromium.py [path-to-chromium]."""
from io import BytesIO
from pathlib import Path
import random
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from PIL import Image
from playwright.sync_api import sync_playwright

app = Path(__file__).resolve().parents[1]
chrome = sys.argv[1] if len(sys.argv) > 1 else None
with TemporaryDirectory() as directory, sync_playwright() as browser_type:
    tmp = Path(directory)
    with ZipFile(app / "dist" / "LocalConvert-Offline-Standalone.zip") as bundle:
        html = tmp / "LocalConvert-Offline.html"
        html.write_bytes(bundle.read(html.name))
    inputs = []
    for index, name in enumerate(["photo.png", "photo (2).png", "photo.png"]):
        path = tmp / str(index) / name
        path.parent.mkdir()
        Image.new("RGB", (48, 24), [(180, 40, 10), (22, 90, 150), (90, 180, 42)][index]).save(path)
        inputs.append(path)
    browser = browser_type.chromium.launch(executable_path=chrome, args=["--no-sandbox"])
    context = browser.new_context(offline=True, viewport={"width": 320, "height": 800})
    page = context.new_page()
    page_errors, web_requests = [], []
    page.on("pageerror", lambda error: page_errors.append(str(error)))
    page.on("request", lambda request: web_requests.append(request.url) if request.url.startswith(("http:", "https:")) else None)
    page.goto(html.as_uri())
    page.get_by_role("heading", name="Convert and resize. Keep your images yours.").wait_for()
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth"), "empty view overflow"
    page.locator('input[type="file"]').first.set_input_files(inputs)
    page.get_by_role("button", name="Convert All (3)", exact=True).wait_for()
    page.get_by_label("Output Format", exact=True).select_option("png")
    page.get_by_role("button", name="Convert All (3)", exact=True).click()
    with page.expect_download() as transfer:
        page.get_by_role("button", name="Download ZIP (3)", exact=True).click()
    with ZipFile(transfer.value.path()) as result:
        assert result.namelist() == ["photo.png", "photo (2).png", "photo (3).png"], result.namelist()
        for name, color in zip(result.namelist(), [(180, 40, 10), (22, 90, 150), (90, 180, 42)]):
            im = Image.open(BytesIO(result.read(name)))
            assert (im.size, im.getpixel((0, 0))) == ((48, 24), (*color, 255)) or (im.size, im.getpixel((0, 0))) == ((48, 24), color)
    page.get_by_label("Conversion direction").get_by_text("PNG", exact=True).wait_for()
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth"), "populated view overflow"
    page.get_by_role("button", name="Clear All", exact=True).click()
    page.locator('input[type="file"]').first.set_input_files(inputs[:2])
    page.get_by_role("button", name="Convert All (2)", exact=True).wait_for()
    page.get_by_label("Output Format", exact=True).select_option("jpeg")
    page.get_by_role("button", name="Dimensions (px)", exact=True).click()
    page.locator("#resize-width").fill("24")
    page.get_by_role("button", name="Convert All (2)", exact=True).click()
    with page.expect_download() as transfer:
        page.get_by_role("button", name="Download ZIP (2)", exact=True).click()
    with ZipFile(transfer.value.path()) as batch:
        assert len(batch.namelist()) == 2
        for filename in batch.namelist():
            with Image.open(BytesIO(batch.read(filename))) as resized:
                assert resized.format == "JPEG" and resized.size == (24, 12)
    page.get_by_role("button", name="Clear All", exact=True).click()
    page.get_by_role("button", name="Original Size", exact=True).click()
    page.get_by_label("Output Format", exact=True).select_option("png")
    path = tmp / "detail.png"
    Image.frombytes("RGB", (900, 600), random.Random(7).randbytes(900*600*3)).save(path)
    page.locator('input[type="file"]').first.set_input_files(path)
    page.get_by_role("button", name="Convert Image", exact=True).wait_for()
    assert page.get_by_role("button", name="Bulk Resizer", exact=True).count() == 0
    assert page.get_by_role("button", name="Download ZIP", exact=False).count() == 0
    page.get_by_role("button", name="Target KB", exact=True).click()
    page.get_by_label("Output Format", exact=True).select_option("bmp")
    page.get_by_role("button", name="Convert Image", exact=True).click()
    page.locator('[title="Target KB supports JPG, PNG, ICO, WebP, AVIF, and HEIC stills."]').wait_for()
    page.get_by_label("Output Format", exact=True).select_option("jpeg")
    page.locator("#target-kb-input").fill("5")
    page.get_by_role("button", name="Convert Image", exact=True).click()
    with page.expect_download() as transfer:
        page.get_by_role("button", name="Download", exact=True).click()
    assert Path(transfer.value.path()).stat().st_size <= 5000
    page.get_by_role("button", name="Format Support", exact=True).first.click()
    avif = page.get_by_role("row").filter(has_text="AVIF")
    avif.get_by_text("Import: available", exact=True).wait_for()
    native_avif_export = page.evaluate("new Promise(r => document.createElement('canvas').toBlob(b => r(b?.type === 'image/avif'), 'image/avif'))")
    avif.get_by_text("Export: " + ("browser" if native_avif_export else "local codec"), exact=True).wait_for()
    page.get_by_role("button", name="Convert & Resize", exact=True).first.click()
    page.get_by_role("button", name="Clear All", exact=True).click()
    page.locator('input[type="file"]').first.set_input_files(app / "tests" / "fixtures" / "avif-still.avif")
    page.get_by_role("button", name="Convert Image", exact=True).wait_for()
    page.get_by_role("button", name="Original Size", exact=True).click()
    page.get_by_label("Output Format", exact=True).select_option("png")
    page.get_by_role("button", name="Convert Image", exact=True).click()
    with page.expect_download() as avif_result:
        page.get_by_role("button", name="Download", exact=True).click()
    recovered = Image.open(avif_result.value.path())
    assert recovered.format == "PNG" and recovered.size == (4, 4)
    page.get_by_role("button", name="Clear All", exact=True).click()
    b = BytesIO()
    Image.new("RGB", (32,32), "white").save(b, format="PNG")
    page.locator('input[type="file"]').first.set_input_files([
        {"name": f"image-{i:02}.png", "mimeType": "image/png", "buffer": b.getvalue()}
        for i in range(21)
    ])
    page.get_by_role("button", name="Convert All (20)", exact=True).wait_for()
    page.get_by_text("Batch limit: 20 images. 1 not added.", exact=False).wait_for()
    page.locator('input[type="file"]').first.set_input_files(inputs[0])
    page.get_by_text("This batch is full (20 images).", exact=False).wait_for()
    page.get_by_role("button", name="Clear All", exact=True).click()
    page.locator('input[type="file"]').first.set_input_files(inputs[0])
    page.get_by_role("button", name="Convert Image", exact=True).wait_for()
    assert not web_requests, web_requests
    assert not page_errors, page_errors
    browser.close()
print("PASS: offline file:// conversion, duplicate ZIP names and pixels, narrow layout, target feedback, AVIF capability and real AVIF import, no network requests")
