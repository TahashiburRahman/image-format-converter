"""Exercise the policy in the distributed standalone ZIP, without modifying HTML."""
from base64 import b64encode
from functools import partial
from hashlib import sha256
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from zipfile import ZipFile
from playwright.sync_api import expect, sync_playwright
import sys

APP = Path(__file__).resolve().parents[1]

class AssetParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.policy = None
        self.in_script = False
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'meta' and attrs.get('http-equiv', '').lower() == 'content-security-policy':
            assert self.policy is None
            self.policy = attrs['content']
        if tag == 'script':
            assert attrs.get('type') == 'module' and 'src' not in attrs
            self.in_script = True
            self.scripts.append('')

    def handle_endtag(self, tag):
        if tag == 'script':
            self.in_script = False

    def handle_data(self, data):
        if self.in_script:
            self.scripts[-1] += data

with TemporaryDirectory() as temp, ZipFile(APP/'dist/LocalConvert-Offline-Standalone.zip') as zip_file, sync_playwright() as p:
    path = Path(temp)/'LocalConvert-Offline.html'
    path.write_bytes(zip_file.read(path.name))
    parser=AssetParser()
    parser.feed(path.read_text())
    assert len(parser.scripts)==1
    digest=b64encode(sha256(parser.scripts[0].encode()).digest()).decode()
    assert f"script-src 'sha256-{digest}' 'wasm-unsafe-eval'" in parser.policy
    assert "connect-src blob: data:" in parser.policy and "form-action 'none'" in parser.policy

    hits=[]
    class Quiet(SimpleHTTPRequestHandler):
        def do_GET(self):
            hits.append(self.path)
            super().do_GET()
        def log_message(self,*_):
            pass

    with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=temp)) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        browser=p.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
        page=browser.new_page()
        page.goto(path.as_uri())
        expect(page.get_by_role('button',name='Select Images',exact=True)).to_be_visible()
        messages=[]
        page.on('console',lambda message:messages.append(message.text) if 'Content Security Policy' in message.text else None)
        success=page.evaluate("(url) => fetch(url).then(() => true, () => false)",f'http://127.0.0.1:{server.server_port}/index.html')
        assert not success and not hits and any('connect-src' in text for text in messages), (success,hits,messages)
        browser.close()
print('PASS actual standalone module hash, functional local UI, browser blocks ordinary network request')
