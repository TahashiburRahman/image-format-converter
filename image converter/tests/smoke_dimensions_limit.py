"""Check custom dimensions and strict byte caps together through the offline UI."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import random
import sys

from PIL import Image
from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).resolve().parents[1]


def noise(width, height, seed):
    buffer = BytesIO()
    pixels = random.Random(seed).randbytes(width * height * 3)
    Image.frombytes("RGB", (width, height), pixels).save(buffer, "PNG")
    return buffer.getvalue()


with TemporaryDirectory() as temp, sync_playwright() as run:
    html = Path(temp) / "LocalConvert-Offline.html"
    with ZipFile(APP / "dist/LocalConvert-Offline-Standalone.zip") as z:
        html.write_bytes(z.read(html.name))
    browser = run.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
    page = browser.new_context(offline=True, viewport={"width": 1180, "height": 860}).new_page()
    requests, errors = [], []
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(html.as_uri())
    files = page.locator('input[type="file"]').first
    files.set_input_files([
        {"name": "detail-a.png", "mimeType": "image/png", "buffer": noise(1600, 700, 1)},
        {"name": "detail-b.png", "mimeType": "image/png", "buffer": noise(900, 900, 2)},
    ])
    output = page.get_by_label("Output Format", exact=True)
    output.select_option("jpeg")
    page.get_by_role("button", name="Dimensions (px)", exact=True).click()
    page.get_by_role("button", name="Unlock aspect ratio", exact=True).click()
    page.get_by_label("Width (px)", exact=True).fill("1600")
    page.get_by_label("Height (px)", exact=True).fill("700")
    page.get_by_label("Limit file size too", exact=True).check()
    expect(page.get_by_label("Fit Behavior")).to_have_value("pad")
    page.get_by_role("button", name="2 MB", exact=True).click()

    def batch():
        page.get_by_role("button", name="Convert All (2)", exact=True).click()
        with page.expect_download() as download:
            page.get_by_role("button", name="Download ZIP (2)", exact=True).click()
        with ZipFile(download.value.path()) as z:
            return {n: z.read(n) for n in z.namelist()}

    for blob in batch().values():
        assert len(blob) <= 2_000_000
        with Image.open(BytesIO(blob)) as im:
            assert im.format == "JPEG" and im.size == (1600, 700)
    print("PASS exact 1600 × 700 Pad and 2 MB cap across a mixed aspect-ratio batch", flush=True)

    output.select_option("webp")
    page.get_by_label("Width (px)", exact=True).fill("987")
    page.get_by_label("Height (px)", exact=True).fill("431")
    page.locator("#dimensions-target-kb-input").fill("137")
    for blob in batch().values():
        assert len(blob) <= 137_000
        with Image.open(BytesIO(blob)) as im:
            assert im.format == "WEBP" and im.size == (987, 431)
    print("PASS custom 987 × 431 WebP with a non-preset 137 KB cap", flush=True)

    # Lossless high-entropy PNG cannot meet this tiny cap at those dimensions.
    output.select_option("png")
    page.locator("#dimensions-target-kb-input").fill("5")
    page.get_by_role("button", name="Convert All (2)", exact=True).click()
    expect(page.get_by_text("Could not fit 987 × 431 px", exact=False)).to_have_count(2)
    expect(page.get_by_role("button", name="Download ZIP (0)", exact=True)).to_be_disabled()
    print("PASS impossible cap is rejected without a smaller or oversized download", flush=True)

    # The row's custom settings get an independent cap.
    page.get_by_title("Customize resize and format settings for this file").first.click()
    custom = page.get_by_role("dialog", name="Custom settings for detail-a.png")
    custom.get_by_label("Output Format", exact=True).select_option("jpeg")
    custom.get_by_label("Width (px)", exact=True).fill("320")
    custom.get_by_label("Height (px)", exact=True).fill("180")
    expect(custom.get_by_label("Limit file size too", exact=True)).to_be_checked()
    custom.locator("#file-dimensions-target-kb-input").fill("40")
    custom.get_by_role("button", name="Apply to File", exact=True).click()
    page.get_by_role("button", name="Convert", exact=True).first.click()
    with page.expect_download() as download:
        page.get_by_role("button", name="Download", exact=True).click()
    blob = Path(download.value.path()).read_bytes()
    with Image.open(BytesIO(blob)) as im:
        assert len(blob) <= 40_000 and im.size == (320, 180)
    assert not errors and not requests, (errors, requests)
    print("PASS per-file cap and exact 320 × 180 override; no network")
    browser.close()
