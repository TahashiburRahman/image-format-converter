"""Verify actual per-image and ZIP byte caps in the production offline app."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import random
import sys

from PIL import Image
from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).resolve().parents[1]


def noise(w, h, seed):
    out = BytesIO()
    Image.frombytes("RGB", (w, h), random.Random(seed).randbytes(w*h*3)).save(out, "PNG")
    return out.getvalue()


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
    output = page.get_by_label("Output Format", exact=True)
    picker = page.locator("#target-kb-input")
    data = noise(3000, 1900, 13)
    assert len(data) > 2_000_000
    fixtures = []
    for name in ("detail.png", "detail-b.png"):
        input_path = Path(temp) / name
        input_path.write_bytes(data)
        fixtures.append(input_path)
    files.set_input_files(fixtures)
    page.get_by_role("button", name="Target KB", exact=True).click()
    page.get_by_role("button", name="2 MB", exact=True).click()
    expect(picker).to_have_value("2000")
    for codec, expected in (("jpeg", "JPEG"), ("png", "PNG"), ("webp", "WEBP"), ("ico", "ICO")):
        output.select_option(codec)
        page.get_by_role("button", name="Convert All (2)", exact=True).click()
        with page.expect_download(timeout=95000) as d:
            page.get_by_role("button", name="Download ZIP (2)", exact=True).click(timeout=90000)
        with ZipFile(d.value.path()) as z:
            assert len(z.namelist()) == 2
            sizes = []
            for filename in z.namelist():
                blob = z.read(filename)
                sizes.append(len(blob))
                assert len(blob) <= 2_000_000, (filename, len(blob))
                with Image.open(BytesIO(blob)) as im:
                    im.load()
                    assert im.format == expected
                    if codec == "png":
                        assert im.width < 3000 and abs(im.width / im.height - 3000/1900) < 0.02
            print(f"PASS {expected} at 2 MB: {sizes} bytes", flush=True)
    picker.fill("5")
    page.get_by_role("button", name="Convert All (2)", exact=True).click()
    with page.expect_download() as d:
        page.get_by_role("button", name="Download ZIP (2)", exact=True).click()
    with ZipFile(d.value.path()) as z:
        for name in z.namelist():
            blob = z.read(name)
            assert len(blob) <= 5000
            with Image.open(BytesIO(blob)) as im:
                assert im.format == "ICO" and im.width < 256
    print("PASS 5 KB ICO cap lowers icon dimensions", flush=True)
    page.get_by_role("button", name="4 MB", exact=True).click()
    expect(picker).to_have_value("4000")
    output.select_option("png")
    page.get_by_role("button", name="Convert All (2)", exact=True).click()
    with page.expect_download(timeout=60000) as d:
        page.get_by_role("button", name="Download ZIP (2)", exact=True).click(timeout=55000)
    with ZipFile(d.value.path()) as z:
        assert len(z.namelist()) == 2
        for filename in z.namelist():
            assert 2_000_000 < len(z.read(filename)) <= 4_000_000
    print("PASS 4 MB PNG cap allows larger output while keeping every file within 4,000,000 bytes", flush=True)
    picker.fill("4500")
    picker.press("Tab")
    expect(picker).to_have_value("4000")
    assert not requests and not errors, (requests, errors)
    browser.close()
