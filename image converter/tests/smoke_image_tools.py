"""Run genuine browser checks against the image tools' production TS entry point."""
import base64
from io import BytesIO
import re
from pathlib import Path
import socket
import subprocess
import sys
from tempfile import NamedTemporaryFile
from time import monotonic, sleep
import urllib.request

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parents[1]
LAB = """<!doctype html><meta charset=utf-8><script type=module>
import '/src/index.css';
import {runImageTool} from '/src/tools/imageTools.ts';
window.runImageTool = runImageTool;
</script>"""
L = ('0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011')
G = ('0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111')
R = tuple(''.join('0' if bit == '1' else '1' for bit in digits) for digits in L)
parity = ('LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL')

def png64(image):
    out = BytesIO()
    image.save(out, format='PNG')
    return base64.b64encode(out.getvalue()).decode()

def ean_png(code):
    bits = '101' + ''.join((L if c == 'L' else G)[int(n)] for c,n in zip(parity[int(code[0])],code[1:7]))
    bits += '01010' + ''.join(R[int(n)] for n in code[7:]) + '101'
    image = Image.new('RGB', (len(bits)*4+100, 180), 'white')
    d = ImageDraw.Draw(image)
    for i,b in enumerate(bits):
        if b == '1':
            d.rectangle((50+i*4,25,53+i*4,151), fill='black')
    return image

with socket.socket() as s:
    s.bind(('127.0.0.1',0))
    port = s.getsockname()[1]
host = f'http://127.0.0.1:{port}'
with NamedTemporaryFile(dir=APP/'tests', prefix='image-tools-lab-', suffix='.html', mode='w', delete=False) as f:
    f.write(LAB)
    entry = Path(f.name)
proc = subprocess.Popen([str(APP/'node_modules/.bin/vite'),'--host','127.0.0.1','--port',str(port),'--strictPort'],cwd=APP,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
    until = monotonic()+15
    while True:
        try:
            urllib.request.urlopen(host,timeout=1).close()
            break
        except OSError:
            if proc.poll() is not None or monotonic() > until:
                raise RuntimeError('The Vite browser-test server did not start.')
            sleep(.10)

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
        page = browser.new_page()
        outside = []
        page.on('request', lambda r: outside.append(r.url) if r.url.startswith(('http:','https:')) and not r.url.startswith(host+'/') else None)
        page.goto(host+'/tests/'+entry.name)
        page.wait_for_function('!!window.runImageTool',timeout=15000)
        def call(tool, text='', images=()):
            return page.evaluate("""async ([tool,text,images]) => {
                const files = images.map(([name,png]) => new File([Uint8Array.from(atob(png), c=>c.charCodeAt(0))],name,{type:'image/png'}));
                const r = await window.runImageTool(tool, {text,files,signal:new AbortController().signal});
                return Promise.all(r.map(async a => ({name:a.name,text:a.text,body:btoa(Array.from(new Uint8Array(await a.blob.arrayBuffer()), x=>String.fromCharCode(x)).join(''))})));
            }""",[tool,text,list(images)])
        phrase='বাংলা QR test: https://example.org/?a=1&b=2'
        qr=call('qr-generator',phrase)[0]
        assert qr['name']=='qr-code.png'
        assert call('qr-scanner',images=[(qr['name'],qr['body'])])[0]['text']==phrase
        wifi='WIFI:T:WPA;S:Office\\; West;P:se\\;cret;H:true;;'
        wifi_qr=call('qr-generator',wifi)[0]
        settings=call('wifi-qr-scanner',images=[(wifi_qr['name'],wifi_qr['body'])])[0]
        published=base64.b64decode(settings['body']).decode()
        assert 'Office; West' in settings['text'] and 'se;cret' not in settings['text']
        assert 'Password: se;cret' in published and 'Hidden network: Yes' in published
        assert 'No network was joined.' in settings['text']
        for rotation in (0,90,180,270):
            code='4006381333931'
            bars=ean_png(code).rotate(rotation,expand=True)
            assert call('barcode-scanner',images=[('on-device-bars.png',png64(bars))])[0]['text']==code,rotation
        inverted=call('invert-image',images=[('pixel.png',png64(Image.new('RGBA',(11,9),(10,75,144,255))))])[0]
        sample=Image.open(BytesIO(base64.b64decode(inverted['body']))).convert('RGBA')
        assert sample.size == (11,9) and sample.getpixel((0,0))==(245,180,111,255)
        embedded=call('image-to-html',images=[('x</script>.png',png64(sample))])[0]
        raw_html=base64.b64decode(embedded['body']).decode()
        assert 'default-src' in raw_html and '<script' not in raw_html and '</script>' not in raw_html
        embedded_png=re.search(r'data:image/png;base64,([A-Za-z0-9+/=]+)',raw_html).group(1)
        assert Image.open(BytesIO(base64.b64decode(embedded_png))).getpixel((0,0))==(245,180,111,255)
        txt=call('text-to-image','LocalConvert\nবাংলা লেখা')[0]
        assert page.evaluate("""() => document.fonts.check('30px "LocalConvert Bangla"', 'বাংলা')""")
        image=Image.open(BytesIO(base64.b64decode(txt['body']))).convert('RGB')
        assert image.size==(1200,208) and image.getpixel((0,0))==(255,255,255)
        for block in ((56,56,1150,104),(56,104,1150,152)):
            assert image.crop(block).getextrema()[0][0]<128,block
        assert outside == [], outside
        browser.close()
finally:
    proc.terminate()
    proc.wait(timeout=10)
    entry.unlink(missing_ok=True)
print('PASS: QR Unicode round-trip; EAN-13 at 4 orientations; exact image invert; mixed Latin/Bengali text PNG; masked Wi-Fi preview; safe HTML embed; zero external requests')
