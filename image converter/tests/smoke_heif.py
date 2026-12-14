"""Verify HEIC input and JPG/PNG download from the offline bundle (Chromium, Pillow)."""
from base64 import b64decode
from io import BytesIO
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from PIL import Image
from playwright.sync_api import sync_playwright

app = Path(__file__).resolve().parents[1]
fixture = b64decode((app / "tests/fixtures/two-colors.heic.b64").read_text())
chrome = sys.argv[1] if len(sys.argv) > 1 else None
CSP = ("default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; "
       "style-src 'unsafe-inline'; font-src data:; img-src blob: data:; "
       "connect-src blob:; worker-src blob:; frame-src 'none'; object-src 'none'; "
       "base-uri 'none'; form-action 'none'")

with TemporaryDirectory() as directory, sync_playwright() as browser_type:
    html_path = Path(directory) / "LocalConvert-Offline.html"
    with ZipFile(app / "dist" / "LocalConvert-Offline-Standalone.zip") as z:
        html = z.read(html_path.name).decode()
    html_path.write_text(html.replace("<head>", f'<head><meta http-equiv="Content-Security-Policy" content="{CSP}">', 1))
    browser = browser_type.chromium.launch(executable_path=chrome)
    page = browser.new_context(offline=True).new_page()
    external = []
    page.on("request", lambda req: external.append(req.url) if req.url.startswith(("http:", "https:")) else None)
    page.goto(html_path.as_uri())
    for ext, mime, output, image_format in [("heic", "image/heic", "jpeg", "JPEG"),
                                              ("heif", "application/octet-stream", "png", "PNG")]:
        page.locator('input[type="file"]').first.set_input_files(
            {"name": f"sample.{ext}", "mimeType": mime, "buffer": fixture}
        )
        page.get_by_label("Output Format", exact=True).select_option(output)
        page.get_by_role("button", name="Convert All (1)", exact=True).click(timeout=27000)
        with page.expect_download() as download:
            page.get_by_role("button", name="Download", exact=True).click(timeout=27000)
        assert download.value.suggested_filename.startswith("sample.")
        with Image.open(download.value.path()) as im:
            assert im.format == image_format and im.size == (48, 32)
            for xy, expected in [((9, 9), (183, 47, 40)), ((36, 9), (43, 102, 158))]:
                assert all(abs(a - b) <= 10 for a, b in zip(im.convert("RGB").getpixel(xy), expected))
        page.get_by_role("button", name="Clear All", exact=True).click()
    page.locator('input[type="file"]').first.set_input_files(
        {"name": "broken.heic", "mimeType": "image/heic", "buffer": b"not a HEIF file"}
    )
    page.get_by_text("HEIC/HEIF file could not be decoded.", exact=False).wait_for()
    assert not external, external
    browser.close()
print("PASS: HEIC and HEIF → JPG/PNG pixels, corrupt input, offline and Android-style CSP")
