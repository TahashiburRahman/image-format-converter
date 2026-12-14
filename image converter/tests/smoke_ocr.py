"""End-to-end local OCR with synthetic printed fixtures and the visible UI."""
import base64
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
import sys
import re
from tempfile import TemporaryDirectory
from threading import Thread
from zipfile import ZipFile
import unicodedata

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).resolve().parents[1]
FONT = Path('/usr/share/fonts/truetype/noto')
CJK = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
LATIN = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def paper(text, font, index=0, *, faint=False):
    im = Image.new("RGB", (1000, 170), "#ffffff")
    ImageDraw.Draw(im).text((45, 40), text, fill=("#999999" if faint else "#111111"),
                            font=ImageFont.truetype(str(font), 52 if not faint else 24, index=index))
    out = BytesIO()
    im.save(out, 'PNG')
    return out.getvalue()

def normalize(s):
    return ''.join(c for c in unicodedata.normalize('NFC',s).casefold() if not c.isspace())

def run_ocr(page, label, image, expected):
    page.locator('section[aria-labelledby=ocr-heading] select').first.select_option(label=label)
    page.get_by_role('textbox',name='Editable text',exact=True).fill('')
    page.locator('input[type=file]').last.set_input_files({'name':'text.png','mimeType':'image/png','buffer':image})
    expect(page.locator("#ocr-editable-text")).to_have_value(re.compile(r"\S"),timeout=60000)
    reading = page.locator('#ocr-editable-text').input_value()
    for token in expected:
        assert normalize(token) in normalize(reading), (label, reading, token)
    return reading

with TemporaryDirectory() as temp, ThreadingHTTPServer(('127.0.0.1',0), partial(Quiet,directory=APP/'dist')) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    root=f'http://127.0.0.1:{server.server_port}/'
    html=Path(temp)/'LocalConvert-Offline.html'
    with ZipFile(APP/'dist/LocalConvert-Offline-Standalone.zip') as z:
        html.write_bytes(z.read(html.name))
    chromium=pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
    context=chromium.new_context(permissions=['clipboard-read','clipboard-write'])
    online=context.new_page()
    requests=[]; errors=[]; csp=[]
    online.on('request',lambda request: requests.append(request.url))
    online.on('pageerror',lambda e: errors.append(str(e)))
    online.on('console',lambda msg: csp.append(msg.text) if msg.type=='error' and 'Content Security Policy' in msg.text else None)
    online.goto(root,wait_until='networkidle')
    assert not any('tesseract' in u or '/ocr/languages/' in u for u in requests), requests
    online.get_by_role('button',name='Image to Text (OCR)',exact=True).click()
    expect(online.get_by_role('heading',name='Image to Text',exact=True)).to_be_visible()
    assert online.locator('section[aria-labelledby=ocr-heading] select').first.locator('option').count()==52
    fixtures=[
        ('English','LocalConvert reads text 2026',LATIN,0,['reads text','2026']),
        ('বাংলা (Bengali)','আমার সোনার বাংলা',FONT/'NotoSansBengali-Regular.ttf',0,['বাংলা']),
        ('हिन्दी (Hindi)','यह हिंदी भाषा है',FONT/'NotoSansDevanagari-Regular.ttf',0,['हिंदी']),
        ('العربية (Arabic)','اللغة العربية جميلة',FONT/'NotoSansArabic-Regular.ttf',0,['العربية']),
        ('日本語 (Japanese)','日本語の文章です',CJK,0,['日本語']),
        ('中文（简体） (Chinese Simplified)','这是一个中文测试',CJK,2,['中文']),
        ('中文（繁體） (Chinese Traditional)','這是一個中文測試',CJK,3,['中文']),
    ]
    for label,s,font,index,tokens in fixtures:
        count=len(requests)
        recognized=run_ocr(online,label,paper(s,font,index),tokens)
        assert len([u for u in requests[count:] if '/ocr/languages/' in u])<=1
        print('PASS printed OCR:',label, repr(recognized),flush=True)
    def page_fixture(*lines):
        im = Image.new('RGB', (1150, 430), 'white')
        draw = ImageDraw.Draw(im)
        for x, y, value, font, size, ink in lines:
            draw.text((x, y), value, font=ImageFont.truetype(str(font), size), fill=ink)
        out = BytesIO()
        im.save(out, 'PNG')
        return out.getvalue()

    for lang, first_line, local, font in [
        ('বাংলা + English','বাংলা ভাষা','আমার সোনার বাংলা','NotoSansBengali-Regular.ttf'),
        ('हिन्दी + English','यह हिंदी है','यह हिंदी भाषा है','NotoSansDevanagari-Regular.ttf'),
    ]:
        mixed = page_fixture((40,40,first_line,FONT/font,49,'#151515'),
            (310,49,'English 2026',LATIN,42,'#151515'),
            (40,160,local,FONT/font,49,'#151515'),
            (40,250,'LocalConvert test',LATIN,38,'#151515'))
        print('PASS mixed-script OCR:', lang, repr(run_ocr(online,lang,mixed,[local,'English 2026','LocalConvert test'])),flush=True)
    sizes = page_fixture((40,30,'READ MAIN TITLE',LATIN,82,'#151515'),
        (40,158,'Small caption alpha 4027',LATIN,23,'#151515'),
        (40,227,'Tiny label beta 9173',LATIN,12,'#151515'),
        (40,288,'Faint tiny gamma 6528',LATIN,13,'#b0b0b0'))
    preserved = run_ocr(online,'English',sizes,['READ MAIN TITLE','4027'])+'\nReviewed'
    online.locator('#ocr-editable-text').fill(preserved)
    online.get_by_text('Focus on a small area or line',exact=True).click()
    for edges, snippet in [((1,49,43,64),'Tiny label beta 9173'),((1,63,45,77),'Faint tiny gamma 6528')]:
        for edge, value in zip(('Left','Top','Right','Bottom'),edges):
            online.get_by_label(f'{edge} (%)',exact=False).fill(str(value))
        online.get_by_role('button',name='Extract Text',exact=True).click()
        online.get_by_role('button',name='Cancel',exact=True).wait_for(state='detached',timeout=60000)
        online.get_by_text('View extracted reading',exact=True).click()
        online.get_by_role('button',name='Append reading',exact=True).click()
        preserved = preserved.rstrip()+'\n'+snippet
        expect(online.locator('#ocr-editable-text')).to_have_value(preserved)
    print('PASS cropped 12 px and faint 13 px lines appended without overwriting',flush=True)
    online.locator('#ocr-editable-text').fill('')
    online.locator('input[type=file]').last.set_input_files({'name':'blank.png','mimeType':'image/png','buffer':page_fixture()})
    expect(online.get_by_text('No readable text found.',exact=False)).to_be_visible(timeout=60000)
    expect(online.locator('#ocr-editable-text')).to_have_value('')
    print('PASS blank image leaves OCR editor empty',flush=True)
    online.locator('section[aria-labelledby=ocr-heading] select').first.select_option(label='English')
    online.locator('input[type=file]').last.set_input_files([
        {'name':'z-first.png','mimeType':'image/png','buffer':paper('First image 2026',LATIN)},
        {'name':'a-second.png','mimeType':'image/png','buffer':paper('Second image 2027',LATIN)}])
    expect(online.get_by_label('1. z-first.png',exact=True)).to_have_value('First image 2026',timeout=60000)
    expect(online.get_by_label('2. a-second.png',exact=True)).to_have_value('Second image 2027',timeout=60000)
    online.get_by_label('1. z-first.png',exact=True).fill('First image was reviewed.')
    online.get_by_role('button',name='Combine all into editor',exact=True).click()
    expect(online.locator('#ocr-editable-text')).to_have_value('First image was reviewed.\n\nSecond image 2027')
    print('PASS image input order, editable page results, and combined editor',flush=True)

    assert not errors and not csp,(errors,csp)
    assert all(u.startswith((root,'blob:','data:')) for u in requests),requests

    editor=online.locator('#ocr-editable-text')
    editor.fill('A corrected line worth copying.')
    online.get_by_role('button',name='Copy Text',exact=True).click()
    assert online.evaluate('navigator.clipboard.readText()')=='A corrected line worth copying.'
    with online.expect_download() as downloaded:
        online.get_by_role('button',name='Download .txt',exact=True).click()
    assert Path(downloaded.value.path()).read_text()=='A corrected line worth copying.'
    # The two translation editors remain available and independent even without
    # a browser that can download/run proprietary local Translator models.
    online.get_by_role('textbox',name='বাংলা (Bangla)',exact=True).fill('বাংলা অনুবাদ')
    online.get_by_role('textbox',name='English',exact=True).fill('English translation')
    online.get_by_role('button',name='Copy Bangla translation',exact=True).click()
    assert online.evaluate('navigator.clipboard.readText()')=='বাংলা অনুবাদ'
    online.get_by_role('button',name='Copy English translation',exact=True).click()
    assert online.evaluate('navigator.clipboard.readText()')=='English translation'
    assert editor.input_value()=='A corrected line worth copying.'
    print('PASS independent editable and copyable OCR + Bangla + English boxes',flush=True)

    offline=chromium.new_context(offline=True,viewport={'width':360,'height':810}).new_page()
    external=[]
    offline.on('request',lambda r:external.append(r.url) if r.url.startswith(('http:','https:')) else None)
    offline.goto(html.as_uri()+'?tool=ocr')
    expect(offline.get_by_role('heading',name='Image to Text',exact=True)).to_be_visible()
    assert offline.locator('section[aria-labelledby=ocr-heading] select').first.locator('option').count()==5
    for label,s,font,index,tokens in fixtures[:3]:
        run_ocr(offline,label,paper(s,font,index),tokens)
    offline.get_by_role('checkbox',name='Reading Assist',exact=False).check()
    run_ocr(offline,'English',paper('SMALL PRINT 2026',LATIN,faint=True),['2026'])
    assert not external,external
    assert offline.evaluate('document.documentElement.scrollWidth === innerWidth')
    print('PASS bundled 3-language offline OCR and faint small print; no network',flush=True)
    chromium.close()
    server.shutdown()
