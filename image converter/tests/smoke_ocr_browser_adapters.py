"""Contract test for on-device API wiring (browser model responses here are stubs)."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import sys

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).resolve().parents[1]
buf = BytesIO()
picture = Image.new('RGB', (500, 125), 'white')
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 42)
ImageDraw.Draw(picture).text((16, 25), 'A test line', fill='black', font=font)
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
      window.__translatorCalls = 0;
      Object.defineProperty(window, 'Translator', { value: { create: () => {
        window.__translatorCalls++;
        throw Error('Translation must not be used by OCR');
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
    page.locator('section[aria-labelledby=ocr-heading] select').first.select_option(label='English')
    editor=page.locator('#ocr-editable-text')
    page.locator('input[type=file]').last.set_input_files({'name':'line.png','mimeType':'image/png','buffer':buf.getvalue()})
    expect(editor).to_have_value('A test line',timeout=60000)
    editor.fill('Keep this corrected text')
    page.get_by_role('button',name='AI handwriting pass',exact=True).click(timeout=60000)
    expect(page.get_by_label('AI reading candidate · review before use')).to_have_value('Candidate [unreadable]')
    expect(editor).to_have_value('Keep this corrected text')
    editor.fill('')
    with page.expect_file_chooser() as picked:
        page.get_by_role('button',name='Replace images',exact=True).click()
    picked.value.set_files({'name':'autostart.png','mimeType':'image/png','buffer':buf.getvalue()})
    expect(editor).to_have_value('A test line',timeout=60000)
    assert page.evaluate('window.__translatorCalls') == 0
    assert not unexpected, unexpected
    browser.close()
print('PASS one-click OCR, independent handwriting candidate, no Translator calls or network')
