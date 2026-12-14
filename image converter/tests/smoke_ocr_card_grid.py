"""Real Chromium OCR of a generated screenshot with small card labels and icons."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
import sys

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import expect, sync_playwright

D='/usr/share/fonts/truetype'
def fixture(file, w=830):
    h=980; im=Image.new('RGB',(w,h),'white'); d=ImageDraw.Draw(im)
    f=lambda size:ImageFont.truetype(D+'/dejavu/DejaVuSans.ttf',size)
    d.text((20,25),'Extract text from images',font=f(17),fill='#384153')
    d.text((20,72),'Browse',font=f(14),fill='#4d6ab6')
    d.text((w//2,332),'Other Tools',anchor='mm',font=f(21),fill='#0b1223')
    d.text((w//2,363),'Check out our other tools',anchor='mm',font=f(14),fill='#101b2d')
    labels=['Image Translator', 'JPG To Word', 'Text To PDF', 'PDF To Word', 'Image To Excel', 'JPG To PDF', 'Text To Word','PDF To Excel', 'Image To HTML','Excel To JPG','Text To Image','PDF To Text', 'Invert Image', 'QR Code Scanner', 'Word To Text', 'Word To PDF', 'WiFi QR Code Scanner']
    cols=4; cardw=(w-40)//cols
    for i,t in enumerate(labels):
        x=12+i%cols*(cardw+4); y=395+(i//cols)*51
        if i==16:x=(w-cardw)//2
        d.rounded_rectangle((x,y,x+cardw,y+44),8,fill='#fffffe',outline='#e9edf4')
        d.rounded_rectangle((x+9,y+12,x+23,y+31),3,outline=['#54afc0','#e57c58','#315abe','#73a28b'][i%4],width=2)
        d.line((x+13,y+17,x+20,y+17),fill='#4daab2',width=2)
        d.line((x+13,y+22,x+20,y+22),fill='#4daab2',width=2)
        d.line((x+13,y+26,x+19,y+26),fill='#4daab2',width=2)
        d.text((x+30,y+23),t,font=f(13),anchor='lm',fill='#101b2d')
    d.text((w//2,736),'How to Convert Image to Text?',anchor='mm',font=f(21),fill='#0b1223')
    d.text((w//2,763),'Follow the steps below to extract text from an image',anchor='mm',font=f(14),fill='#111826')
    d.text((20,851),'Upload Images',font=f(19),fill='#151d2e')
    d.text((w//3+20,851),'Extract Text',font=f(19),fill='#151d2e')
    d.text((2*w//3+20,851),'Download Text',font=f(19),fill='#151d2e')
    d.text((20,881),'Choose a file to begin.',font=f(13),fill='#2b4765')
    d.text((w//3+20,881),'Check the result.',font=f(13),fill='#2b4765')
    d.text((2*w//3+20,881),'Copy or save the text.',font=f(13),fill='#2b4765')
    im.save(file, "PNG")
    return labels

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    image = BytesIO()
    labels = fixture(image)
    dist = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else Path(__file__).resolve().parents[1] / 'dist'
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=dist)) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
        page = browser.new_context(**pw.devices['Pixel 7']).new_page()
        page.goto(f'http://127.0.0.1:{server.server_port}/?tool=ocr')
        page.locator('section[aria-labelledby=ocr-heading] select').first.select_option(label='English')
        page.locator('input[type=file]').last.set_input_files({
            'name': 'test-card-grid.png', 'mimeType': 'image/png', 'buffer': image.getvalue(),
        })
        expect(page.get_by_text('Reading complete.', exact=False)).to_be_visible(timeout=60_000)
        raw = page.locator('#ocr-editable-text').input_value().casefold()
        missing = [label for label in labels if label.casefold() not in raw]
        assert not missing, (missing, raw)
        expect(page.get_by_text('View alternate reading')).to_be_visible()
        browser.close()
    print(f'PASS: captured all {len(labels)} labels in a generated small card grid; retained the first read as an alternate.')


if __name__ == '__main__':
    main()
