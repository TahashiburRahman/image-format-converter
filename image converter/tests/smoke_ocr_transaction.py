"""Exercise receipt review with synthetic look-alike IDs, through hosted Chromium."""
from functools import partial
from http.server import ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
import sys
from threading import Thread

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import expect, sync_playwright

from smoke_ocr_record_isolation import Quiet, make_png

APP = Path(__file__).resolve().parents[1]
FONTS = Path('/usr/share/fonts/truetype')

def receipt(code, font, is_bangla):
    image = Image.new('RGB', (1000, 415), '#faf7fa' if is_bangla else 'white')
    draw = ImageDraw.Draw(image)
    latin = ImageFont.truetype(str((FONTS / font) if (FONTS / font).exists() else (FONTS / font.replace('liberation2/', 'liberation/'))), 37 if is_bangla else 31)
    label_font = ImageFont.truetype(str(FONTS / 'noto/NotoSansBengali-Regular.ttf'), 34) if is_bangla else latin
    draw.text((40, 40), 'SAMPLE RECEIPT', font=latin, fill='#1c1720')
    draw.text((40, 130), 'ট্রানজেকশন আইডি' if is_bangla else 'Transaction ID:', font=label_font, fill='#211c20')
    draw.text((375, 130), code, font=latin, fill='#211c20')
    draw.text((40, 245), 'Amount BDT 450.00', font=latin, fill='#332334')
    draw.text((40, 325), 'Contact 01712345678', font=latin, fill='#332334')
    out = BytesIO()
    image.save(out, 'PNG')
    return {'name':'synthetic-receipt.png', 'mimeType':'image/png', 'buffer':out.getvalue()}

with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet,directory=APP/'dist')) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
    context = browser.new_context(permissions=['clipboard-read','clipboard-write'], accept_downloads=True)
    page = context.new_page()
    root = f'http://127.0.0.1:{server.server_port}/'
    unexpected = []
    page.on('request', lambda req: unexpected.append((req.method,req.url))
            if req.method != 'GET' or not req.url.startswith((root,'data:','blob:')) else None)
    page.goto(root+'?tool=ocr')
    ocr = page.locator('section[aria-labelledby="ocr-heading"]')
    picker = ocr.locator('input[type=file]')
    copy = ocr.get_by_role('button',name='Copy Text',exact=True)
    editor = ocr.get_by_role('textbox',name='Editable text',exact=True)
    review = ocr.get_by_role('region',name='Receipt ID review')
    for code, font, is_bangla in [
        ('A0O1lI829B','dejavu/DejaVuSans.ttf',False),
        ('B0O11I78Z3','liberation2/LiberationMono-Regular.ttf',False),
        ('C0O1lI829E','dejavu/DejaVuSans.ttf',True),
    ]:
        ocr.locator('select').first.select_option(label='বাংলা + English' if is_bangla else 'English')
        picker.set_input_files(receipt(code,font,is_bangla))
        expect(review).to_be_visible(timeout=55_000)
        expect(ocr.get_by_role('button',name='Read images again')).to_be_enabled(timeout=55_000)
        expect(review.get_by_role('img',name='Zoomed ID area from the original image')).to_be_visible()
        check = review.get_by_role('checkbox')
        entry = review.get_by_role('textbox',name='Correct ID')
        copy_id = review.get_by_role('button',name='Copy checked ID')
        expect(copy_id).to_be_disabled()
        expect(copy).to_be_disabled()
        entry.fill(code)
        check.check()
        expect(copy_id).to_be_enabled()
        copy_id.click()
        assert page.evaluate('navigator.clipboard.readText()') == code
        review.get_by_role('button',name='Apply checked ID to text').click()
        assert code in editor.input_value()
        expect(copy).to_be_enabled()
        entry.fill(code[:-1]+'9')
        expect(copy_id).to_be_disabled()
    picker.set_input_files(make_png('fresh.png','Next record without any ID'))
    expect(review).to_have_count(0)
    expect(copy).to_be_enabled(timeout=55_000)
    assert not unexpected, unexpected
    browser.close()
    print('PASS: three receipt fonts/layouts; verified ID clipboard, editable transcript, replacement isolation and no uploads.')
