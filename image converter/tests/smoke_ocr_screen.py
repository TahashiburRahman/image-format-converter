"""Verify cropped screenshot paste through hosted Chromium, without display capture."""
import base64
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
import re
import sys
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke_ocr_record_isolation import Quiet, make_png

dist = Path(__file__).resolve().parents[1] / 'dist'
with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=dist)) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
    context=browser.new_context()
    context.add_init_script("""Object.defineProperty(navigator.mediaDevices,'getDisplayMedia',{
        value: async () => { window.displayCaptureCalls = (window.displayCaptureCalls ?? 0) + 1; throw Error('Screen capture forbidden'); }
    });""")
    page=context.new_page()
    base=f'http://127.0.0.1:{server.server_port}/'
    foreign=[]
    page.on('request',lambda request: foreign.append(request.url)
        if request.method != 'GET' or not request.url.startswith((base,'blob:','data:')) else None)
    page.goto(base+'?tool=ocr')
    ocr=page.locator('section[aria-labelledby="ocr-heading"]')
    picker=ocr.locator('input[type=file]')
    paste=ocr.get_by_role('textbox',name='Paste a screenshot')
    editor=ocr.locator('#ocr-editable-text')
    picker.set_input_files(make_png('earlier.png','Earlier record'))
    expect(ocr.get_by_text('Reading complete.',exact=False)).to_be_visible(timeout=45000)
    editor.fill('Keep this edited text until an image is pasted.')
    ocr.get_by_role('button',name='Take a screenshot',exact=True).click()
    expect(ocr.get_by_text('Rectangle',exact=True)).to_be_visible()
    expect(paste).to_be_focused()
    expect(editor).to_have_value('Keep this edited text until an image is pasted.')
    fixture=base64.b64encode(make_png('rectangle.png','Selected receipt area')['buffer']).decode()
    paste.evaluate("""(field, encoded) => {
        const data = new DataTransfer();
        const bytes = Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0));
        data.items.add(new File([bytes], 'rectangle.png', {type:'image/png'}));
        field.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
    }""",fixture)
    expect(editor).to_have_value(re.compile('Selected receipt area'),timeout=45000)
    expect(ocr.get_by_text('rectangle.png',exact=True)).to_be_visible()
    assert page.evaluate('window.displayCaptureCalls ?? 0') == 0
    assert not foreign
    browser.close()
    print('PASS: guide preserved the current OCR; pasted receipt rectangle read locally; no display capture or upload.')
