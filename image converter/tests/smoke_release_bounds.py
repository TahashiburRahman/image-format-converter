"""Check supported-size and rejected-size behavior locally, without network load."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic
from zipfile import ZipFile
import re
import sys

from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

APP=Path(__file__).resolve().parents[1]

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_):
        pass

with TemporaryDirectory() as d, ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=APP/'dist')) as server, sync_playwright() as p:
    Thread(target=server.serve_forever,daemon=True).start()
    root=f'http://127.0.0.1:{server.server_port}/'
    browser=p.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
    context=browser.new_context(**p.devices['Pixel 7'])
    page=context.new_page()
    external=[]
    errors=[]
    page.on('request',lambda r:external.append(r.url) if (not r.url.startswith((root,'blob:','data:')) or r.method not in ('GET','HEAD')) else None)
    page.on('pageerror',lambda e:errors.append(str(e)))
    fixtures=[]
    for i in range(21):
        f=Path(d)/f'photo-{i:02}.png'
        im=Image.new('RGB',(1280,720),(40+i*4,65,182))
        ImageDraw.Draw(im).rectangle((90,100,1040,650),fill=(150,120+i*3,55))
        im.save(f)
        fixtures.append(f)
    page.goto(root)
    ready=page.get_by_role('button',name='Convert All (20)',exact=True)
    start=monotonic()
    page.locator('input[type=file]').first.set_input_files(fixtures)
    expect(page.get_by_text('Batch limit: 20 images.',exact=False)).to_be_visible(timeout=30000)
    expect(ready).to_be_enabled()
    page.get_by_label('Output Format',exact=True).select_option('jpeg')
    ready.click()
    with page.expect_download(timeout=60000) as batch:
        page.get_by_role('button',name='Download ZIP (20)',exact=True).click(timeout=55000)
    with ZipFile(batch.value.path()) as z:
        assert z.testzip() is None
        assert z.namelist()==[f'photo-{i:02}.jpg' for i in range(20)]
        for name in z.namelist():
            with Image.open(BytesIO(z.read(name))) as im:
                assert im.format=='JPEG' and im.size==(1280,720)
    print(f'PASS accepts 20, skips 21st, exports all 20 decodable JPGs ({monotonic()-start:.1f}s incl. load/export)')
    page.get_by_role('button',name='Clear All',exact=True).click()
    oversized=Path(d)/'oversized.png'
    with oversized.open('wb') as f:
        f.write(fixtures[0].read_bytes())
        f.truncate(64*1024*1024+1)
    page.locator('input[type=file]').first.set_input_files([oversized,fixtures[0]])
    expect(page.get_by_text('Files over 64 MiB',exact=False)).to_be_visible()
    page.get_by_role('button',name='Convert Image',exact=True).click()
    with page.expect_download(timeout=25000) as last:
        page.get_by_role('button',name='Download',exact=True).click()
    with Image.open(last.value.path()) as im:
        assert im.size==(1280,720)
    page.goto(root+'?tool=ocr')
    ocr=page.locator('section[aria-labelledby=ocr-heading]')
    ocr.locator('input[type=file]').set_input_files(fixtures[:9])
    expect(ocr.get_by_role('alert')).to_contain_text('Choose up to 8 per batch')
    expect(ocr.get_by_role('button',name='Copy Text',exact=True)).to_be_disabled()
    assert not external and not errors,(external,errors)
    print('PASS 64 MiB file cap, app recovers on valid file, 8-image OCR cap, no external requests')
    browser.close()
