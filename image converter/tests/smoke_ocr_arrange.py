"""Verify privacy, editable draft and no-download policy in the actual OCR UI."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import sys

from playwright.sync_api import expect, sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


DIST = Path(__file__).resolve().parents[1] / 'dist'
with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=DIST)) as host, sync_playwright() as pw:
    Thread(target=host.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{host.server_port}/'
    browser=pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
    def page_with(script):
        page=browser.new_context(**pw.devices['Pixel 7']).new_page()
        page.add_init_script(script)
        calls=[]
        page.on('request',lambda r:calls.append((r.url,r.method)))
        page.goto(url+'?tool=ocr')
        def check_private():
            assert all(u.startswith((url,'blob:','data:')) and '/translation/' not in u and m=='GET' for u,m in calls),calls
        return page,check_private

    page,check=page_with("""window.created=0; Object.defineProperty(window,'LanguageModel',{value:{
        availability:async()=> 'downloadable',create:async()=> {window.created++;throw Error('Do not download');}
    }});""")
    src=page.locator('#ocr-editable-text')
    draft=page.locator('#ocr-arranged-text')
    src.fill('I has  a file.\n\nপরিক্ষা ও দায়ীত্ব ।\n4. API.md [অস্পষ্ট]')
    page.get_by_role('button',name='AI Arrange',exact=True).click()
    expect(draft).to_have_value('I have a file.\n\nপরীক্ষা ও দায়িত্ব।\n4. API.md [অস্পষ্ট]')
    expect(src).to_have_value('I has  a file.\n\nপরিক্ষা ও দায়ীত্ব ।\n4. API.md [অস্পষ্ট]')
    draft.fill('সম্পাদিত draft।')
    src.fill('I am editing the original.')
    expect(page.get_by_role('button',name='Use arranged draft')).to_be_disabled()
    page.get_by_role('button',name='AI Arrange',exact=True).click()
    expect(draft).to_have_value('I am editing the original.')
    draft.fill('My editable result.')
    page.get_by_role('button',name='Use arranged draft').click()
    expect(src).to_have_value('My editable result.')
    page.get_by_role('button',name='AI Arrange',exact=True).click()
    expect(draft).to_be_visible()
    assert page.evaluate('window.created')==0
    check()
    page.close()

    page,check=page_with("""window.next='She has 4 files. API.md [unreadable]';
        Object.defineProperty(window,'LanguageModel',{value:{
            availability:async()=> 'available',
            create:async()=> ({prompt:async()=>window.next,destroy(){}})
        }});""")
    src=page.locator('#ocr-editable-text')
    draft=page.locator('#ocr-arranged-text')
    src.fill('She have 4 files. API.md [unreadable]')
    page.get_by_role('button',name='AI Arrange',exact=True).click()
    expect(draft).to_have_value('She has 4 files. API.md [unreadable]')
    expect(page.get_by_text('On-device AI suggestion.',exact=False)).to_be_visible()
    page.evaluate("window.next='She has 9 files. Wrong.txt [unreadable]'")
    page.get_by_role('button',name='AI Arrange',exact=True).click()
    expect(page.get_by_text('Basic local cleanup:',exact=False)).to_be_visible()
    expect(draft).to_have_value('She has 4 files. API.md [unreadable]')
    expect(src).to_have_value('She have 4 files. API.md [unreadable]')
    check()
    print('PASS Bangla/English editable drafts, optional ready-only AI, numeric and literal checks, no translation or upload')
    browser.close()
