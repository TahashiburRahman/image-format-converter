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
      window.__translatorCalls = [];
      window.__grammarInvalid = false;
      window.__unchangedBangla = false;
      Object.defineProperty(window, 'Translator', { value: { create: async options => {
        window.__translatorCalls.push([options.sourceLanguage, options.targetLanguage]);
        return { translate: async text => {
          if (options.targetLanguage === 'bn' && window.__unchangedBangla) return text;
          if (options.targetLanguage === 'bn' && text === 'Testing & QA') return 'পরীক্ষা ও মান যাচাই';
          if (options.targetLanguage === 'bn' && text === 'Test this') return 'এটি পরীক্ষা করুন';
          if (options.targetLanguage === 'en' && text === 'শুরু করুন') return 'Get started';
          return options.targetLanguage === 'bn' ? 'বাংলা ' + text : 'English ' + text;
        }, destroy() {} };
      } } });
      Object.defineProperty(window, 'LanguageModel', { value: { create: async options => ({
        prompt: async messages => {
          if (typeof messages === 'string') {
            if (!messages.includes('[unreadable]')) throw Error('Missing source marker in prompt');
            return window.__grammarInvalid ? 'She goes to class at 2.' : 'She goes to [unreadable] at 3.';
          }
          if (!options.expectedInputs.some(x=>x.type==='image') ||
              !messages[0].content.some(x=>x.type==='image' && x.value instanceof Blob)) throw Error('Missing image');
          return 'Candidate [unreadable]';
        }, destroy() {}
      }) } });
    """)
    page.goto(html.as_uri() + '?tool=ocr')
    page.locator('section[aria-labelledby=ocr-heading] select').first.select_option(label='English')
    editor=page.locator('#ocr-editable-text')
    editor.fill('Keep this corrected text')
    page.get_by_role('button',name='Translate to Bangla & English',exact=True).click()
    expect(page.locator('#ocr-bangla-text')).to_have_value('বাংলা Keep this corrected text')
    expect(page.locator('#ocr-english-text')).to_have_value('Keep this corrected text')
    assert page.evaluate('window.__translatorCalls') == [['en','bn']]
    page.locator('input[type=file]').last.set_input_files({'name':'line.png','mimeType':'image/png','buffer':buf.getvalue()})
    page.get_by_role('button',name='AI handwriting pass',exact=True).click(timeout=60000)
    expect(page.get_by_label('AI reading candidate · review before use')).to_have_value('Candidate [unreadable]')
    expect(editor).to_have_value('Keep this corrected text')
    expect(page.get_by_text('AI translated', exact=True)).to_be_visible()
    editor.fill('She go to [unreadable] at 3.')
    page.get_by_role('button', name='Translate to Bangla & English', exact=True).click()
    expect(page.locator('#ocr-english-text')).to_have_value('She go to [unreadable] at 3.')
    page.get_by_role('button', name='Suggest English grammar', exact=True).click()
    en_draft = page.locator('#ocr-grammar-en')
    expect(en_draft).to_have_value('She goes to [unreadable] at 3.')
    page.get_by_role('button', name='Translate suggestion to Bangla', exact=True).click()
    bn_draft = page.locator('#ocr-grammar-bn')
    expect(bn_draft).to_have_value('বাংলা She goes to [unreadable] বাংলা at 3.')
    expect(page.get_by_text('Bangla suggestion · AI translated', exact=True)).to_be_visible()
    en_draft.fill('')
    expect(en_draft).to_be_visible()
    en_draft.fill('Edited English')
    bn_draft.fill('সম্পাদিত বাংলা')
    page.get_by_role('button', name='Copy Bangla suggestion', exact=True).click()
    page.evaluate('window.__grammarInvalid = true')
    page.get_by_role('button', name='Suggest English grammar', exact=True).click()
    expect(page.get_by_text('The AI changed a number or an unreadable marker', exact=False)).to_be_visible()
    expect(en_draft).to_have_value('Edited English')
    expect(bn_draft).to_have_value('সম্পাদিত বাংলা')
    expect(editor).to_have_value('She go to [unreadable] at 3.')
    expect(page.locator('#ocr-english-text')).to_have_value('She go to [unreadable] at 3.')
    editor.fill('')
    before = len(page.evaluate('window.__translatorCalls'))
    with page.expect_file_chooser() as picked:
        page.get_by_role('button',name='Replace images',exact=True).click()
    assert len(page.evaluate('window.__translatorCalls')) == before + 1
    picked.value.set_files({'name':'autostart.png','mimeType':'image/png','buffer':buf.getvalue()})
    expect(editor).to_have_value('A test line',timeout=60000)
    expect(page.locator('#ocr-english-text')).to_have_value('A test line',timeout=12000)
    expect(page.locator('#ocr-bangla-text')).to_have_value('বাংলা A test line',timeout=12000)
    expect(page.get_by_role('button',name='Fix English grammar',exact=True)).to_be_visible()
    expect(page.get_by_role('button',name='Fix Bangla grammar via English',exact=True)).to_be_visible()
    expect(page.get_by_role('checkbox',name='One text line')).to_have_count(0)
    # New user screenshot scenario: a mixed reading and a literal filename.
    page.locator('section[aria-labelledby=ocr-heading] select').first.select_option(label='বাংলা + English')
    mixed = '1. শুরু করুন\n2. Testing & QA\n3. API.md\nশুরু করুন Test this'
    editor.fill(mixed)
    page.get_by_role('button', name='Translate to Bangla & English', exact=True).click()
    expect(page.locator('#ocr-bangla-text')).to_have_value('1. শুরু করুন\n2. পরীক্ষা ও মান যাচাই\n3. API.md\nশুরু করুন এটি পরীক্ষা করুন')
    expect(page.locator('#ocr-english-text')).to_have_value('1. Get started\n2. Testing & QA\n3. API.md\nGet started Test this')
    expect(editor).to_have_value(mixed)
    page.evaluate('window.__unchangedBangla = true')
    page.get_by_role('button', name='Translate to Bangla & English', exact=True).click()
    expect(page.get_by_text('did not produce the requested language', exact=False)).to_be_visible()
    expect(page.locator('#ocr-bangla-text')).to_have_value('')
    expect(page.locator('#ocr-english-text')).to_have_value('1. Get started\n2. Testing & QA\n3. API.md\nGet started Test this')
    link = page.get_by_role('link',name='Google Translate',exact=True)
    assert link.get_attribute('href') == 'https://translate.google.com/?sl=auto&tl=bn&op=translate'
    print('PASS mixed lines translate both ways; filenames and original preserved; unchanged English never shown as Bangla',flush=True)
    assert not unexpected, unexpected
    browser.close()
print('PASS one-click OCR and both language boxes; OCR image fed into the optional on-device API, separately reviewable candidate, translation pair, no network (API stubs)')
