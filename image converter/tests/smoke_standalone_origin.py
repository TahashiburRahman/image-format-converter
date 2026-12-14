"""Standalone OCR stays bundled even when a native WebView uses an HTTPS-like origin."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from zipfile import ZipFile
import re
import sys
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).resolve().parents[1]
FONT = Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

with TemporaryDirectory() as d, ZipFile(APP/'dist/LocalConvert-Offline-Standalone.zip') as z, sync_playwright() as p:
    target = Path(d)/'LocalConvert-Offline.html'
    target.write_bytes(z.read(target.name))
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=d)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        root=f'http://127.0.0.1:{server.server_port}/'
        b=p.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
        page=b.new_page()
        requests=[]
        page.on('request', lambda r:requests.append((r.url,r.method)))
        page.goto(root+target.name+'?tool=ocr')
        ocr=page.locator('section[aria-labelledby=ocr-heading]')
        expect(ocr.locator('select option')).to_have_count(5)
        ocr.locator('select').first.select_option(label='English')
        im=Image.new('RGB',(660,170),'white')
        font=ImageFont.truetype(str(FONT),37) if FONT.exists() else ImageFont.load_default(size=37)
        ImageDraw.Draw(im).text((29,47),'Bundled OCR record 842',font=font,fill='black')
        pic=BytesIO()
        im.save(pic,'PNG')
        ocr.locator('input[type=file]').set_input_files({'name':'record.png','mimeType':'image/png','buffer':pic.getvalue()})
        expect(ocr.locator('#ocr-editable-text')).to_have_value(re.compile(r'Bundled OCR record 842',re.I),timeout=60000)
        assert not [url for url,method in requests if not url.startswith((root+target.name,'blob:','data:')) or method!='GET'], requests
        b.close()
print('PASS standalone over HTTP origin: bundled language selector and OCR, no hosted asset requests')
