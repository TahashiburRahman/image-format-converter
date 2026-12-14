"""Contract test for on-device API wiring (browser model responses here are stubs)."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import sys

from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).resolve().parents[1]
buf = BytesIO()
picture = Image.new('RGB', (240, 80), 'white')
ImageDraw.Draw(picture).text((16, 25), 'A test line', fill='black')
picture.save(buf, 'PNG')

with TemporaryDirectory() as temp, sync_playwright() as run:
    html = Path(temp) / 'LocalConvert-Offline.html'
    with ZipFile(APP / 'dist/LocalConvert-Offline-Standalone.zip') as z:
        html.write_bytes(z.read(html.name))
    browser = run.chromium.launch(executable_path=sys.argv[1])
    page = browser.new_context(offline=True,viewport={'width':390,'height':820}).new_page()
    unexpected = []
    page.on('request', lambda r: unexpected.append(r.url) if r.url.startswith(('https:', 'http:')) else None)
    page.add_init_script("""
      window.__translatorCalls = [];
      Object.defineProperty(window, 'Translator', { value: { create: async options => {
        window.__translatorCalls.push([options.sourceLanguage, options.targetLanguage]);
        return { translate: async text => 'বাংলা ' + text, destroy() {} };
      } } });
      Object.defineProperty(window, 'LanguageModel', { value: { create: async options => ({
        prompt: async messages => {
          if (!options.expectedInputs.some(x=>x.type==='image') ||
              !messages[0].content.some(x=>x.type==='image' && x.value instanceof Blob)) throw Error('Missing image');
          return 'Candidate [unreadable]';
        }, destroy() {}
      }) } });
    """)
    page.goto(html.as_uri() + '?tool=ocr')
    page.get_by_role('combobox').first.select_option(label='English')
    editor=page.locator('#ocr-editable-text')
    editor.fill('Keep this corrected text')
    page.get_by_role('button',name='Translate to Bangla & English',exact=True).click()
    expect(page.locator('#ocr-bangla-text')).to_have_value('বাংলা Keep this corrected text')
    expect(page.locator('#ocr-english-text')).to_have_value('Keep this corrected text')
    assert page.evaluate('window.__translatorCalls') == [['en','bn']]
    page.locator('input[type=file]').last.set_input_files({'name':'line.png','mimeType':'image/png','buffer':buf.getvalue()})
    page.get_by_role('button',name='AI handwriting pass',exact=True).click()
    expect(page.get_by_text('Candidate [unreadable]',exact=True)).to_be_visible()
    expect(editor).to_have_value('Keep this corrected text')
    assert not unexpected, unexpected
    browser.close()
print('PASS OCR image fed into the optional on-device API, separately reviewable candidate, translation pair, no network (API stubs)')
