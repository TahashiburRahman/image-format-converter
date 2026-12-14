"""Check real mobile-viewport Chromium on a cold local page, not a physical phone."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
from time import monotonic
import re
import sys

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import expect, sync_playwright

DIST = Path(__file__).resolve().parents[1] / 'dist'
photo = BytesIO()
im = Image.new('RGB',(900,250),'white')
draw = ImageDraw.Draw(im)
for y, value, font in [(25,'LocalConvert reads 2026','dejavu/DejaVuSans.ttf'), (113,'আমার সোনার বাংলা','noto/NotoSansBengali-Regular.ttf')]:
    draw.text((30,y),value,fill='#121212',font=ImageFont.truetype('/usr/share/fonts/truetype/'+font,42))
im.save(photo,'PNG')

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=DIST)) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    root=f'http://127.0.0.1:{server.server_port}/'
    browser=pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
    context=browser.new_context(**pw.devices['Pixel 7'])
    page=context.new_page()
    requests=[]
    page.on('request',lambda req:requests.append(req.url))
    page.add_init_script("Object.defineProperty(navigator,'connection',{value:{saveData:true}});")
    page.goto(root+'?tool=ocr')
    cdp=context.new_cdp_session(page)
    cdp.send('Network.enable')
    cdp.send('Network.setCacheDisabled',{'cacheDisabled':True})
    cdp.send('Emulation.setCPUThrottlingRate',{'rate':4})
    rate=70_000 if '--slow' in sys.argv else 350_000
    cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':150,'downloadThroughput':rate,'uploadThroughput':rate,'connectionType':'cellular3g'})
    start=monotonic()
    page.locator('input[type=file]').last.set_input_files({'name':'mixed.png','mimeType':'image/png','buffer':photo.getvalue()})
    expect(page.get_by_text('Loading OCR files…',exact=False)).to_be_visible(timeout=12000)
    expect(page.locator('#ocr-editable-text')).to_have_value(re.compile(r'LocalConvert reads 2026[\s\S]*বাংলা'),timeout=145000)
    took=monotonic()-start
    assert any(url.endswith('/core-lstm-7.0.0.gzipbin') for url in requests), requests
    assert any('ben.traineddata' in url and url.endswith('.gz') for url in requests), requests
    assert all(url.startswith((root,'blob:','data:')) for url in requests),requests
    print(f'PASS cold bilingual mobile profile at {rate} bytes/s, visible progress and text in {took:.2f}s, no uploads',flush=True)
    blocked=browser.new_context(**pw.devices['Pixel 7']).new_page()
    blocked.route('**/ocr/languages/eng.traineddata.gz',lambda route:route.abort())
    blocked.goto(root+'?tool=ocr')
    blocked.locator('input[type=file]').last.set_input_files({'name':'mixed.png','mimeType':'image/png','buffer':photo.getvalue()})
    expect(blocked.get_by_role('alert').get_by_text('Could not download the OCR files.',exact=False)).to_be_visible(timeout=30000)
    expect(blocked.locator('#ocr-editable-text')).to_have_value('')
    print('PASS blocked language download shows recoverable message, not a raw abort',flush=True)
    browser.close()
