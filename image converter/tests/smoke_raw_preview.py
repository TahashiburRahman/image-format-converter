"""Decode real camera container previews and resize them in the offline app."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import sys

from PIL import Image
from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).resolve().parents[1]
if len(sys.argv) < 3:
    raise SystemExit("Usage: smoke_raw_preview.py /path/to/chromium camera.ARW [camera.CR3 ...]")
fixtures = [Path(p).resolve() for p in sys.argv[2:]]
assert all(p.is_file() for p in fixtures)

with TemporaryDirectory() as temp, sync_playwright() as pw:
    html = Path(temp) / "LocalConvert-Offline.html"
    with ZipFile(APP / "dist/LocalConvert-Offline-Standalone.zip") as package:
        html.write_bytes(package.read(html.name))
    browser = pw.chromium.launch(executable_path=sys.argv[1], args=["--disable-dev-shm-usage"])
    page = browser.new_context(offline=True, viewport={"width": 390, "height": 810}).new_page()
    requests,errors=[],[]
    page.on('request',lambda r: requests.append(r.url) if r.url.startswith(('http:','https:')) else None)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(html.as_uri())
    for sample in fixtures:
        page.locator('input[type=file]').first.set_input_files(sample)
        page.get_by_role('button',name='Convert Image',exact=True).wait_for(timeout=30000)
        fmt = sample.suffix[1:].upper()
        expect(page.get_by_label("Conversion direction").get_by_text(fmt + " preview",exact=True)).to_be_visible()
        page.get_by_label('Output Format',exact=True).select_option('png')
        width=page.get_by_label(f'Output width for {sample.name}',exact=True)
        width.fill('256')
        width.press('Enter')
        page.get_by_role('button',name='Convert Image',exact=True).click()
        with page.expect_download(timeout=35000) as transfer:
            page.get_by_role('button',name='Download',exact=True).click(timeout=32000)
        with Image.open(transfer.value.path()) as im:
            assert im.format=='PNG' and im.width==256 and im.height>0, (fmt,im.format,im.size)
            assert not im.getexif(), 'Preview metadata must not be copied'
            print(f'PASS {fmt} embedded preview, resized PNG {im.width}×{im.height}',flush=True)
        page.get_by_role('button',name='Clear All',exact=True).click()
    assert not requests and not errors,(requests,errors)
    browser.close()
