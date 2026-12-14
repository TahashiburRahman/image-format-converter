"""Real Chromium, real model, and native Translator disabled. No private images."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import re
import sys

from playwright.sync_api import expect, sync_playwright

APP=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=APP/'dist')) as host,sync_playwright() as pw:
    Thread(target=host.serve_forever,daemon=True).start()
    root=f'http://127.0.0.1:{host.server_port}/'
    browser=pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
    page=browser.new_context(**pw.devices['Pixel 7']).new_page()
    page.add_init_script("Object.defineProperty(window,'Translator',{value:undefined,configurable:true});")
    requests,errors,csp=[],[],[]
    page.on('request',lambda r:requests.append(r.url))
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda e:csp.append(e.text) if 'Content Security Policy' in e.text else None)
    page.goto(root+'?tool=ocr')
    editor=page.locator('#ocr-editable-text')
    data='1. Project Implementation\n2. API.md\n3. Read the instructions and save the document.'
    editor.fill(data)
    expect(page.get_by_role('button',name='Download English to Bangla model')).to_be_enabled()
    assert not [url for url in requests if '/translation/' in url],requests
    page.get_by_role('button',name='Download English to Bangla model').click()
    output=page.locator('#ocr-bangla-text')
    expect(output).to_have_value(re.compile(r'1\. প্রকল্প বাস্তবায়ন\s+2\. API\.md\s+3\. নির্দেশাবলী'),timeout=120000)
    expect(page.locator('#ocr-english-text')).to_have_value(data)
    expect(editor).to_have_value(data)
    assert any(url.endswith('/onnx/encoder_model_quantized.onnx') for url in requests)
    assert any(url.endswith('/onnx/decoder_model_merged_quantized.onnx') for url in requests)
    assert not errors and not csp,(errors,csp)
    assert all(url.startswith((root,'blob:','data:')) for url in requests),requests
    print('PASS real English→Bangla on-device without native Translator, no eager model download or uploads, original and filenames preserved')
    browser.close()
