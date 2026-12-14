"""Local Chromium engine smoke test against the Vite dev app.

Start npm run dev, then run:
  python tests/smoke_office_tools.py /path/to/chromium http://127.0.0.1:3000/
Requires playwright, python-docx, python-pptx, openpyxl, Pillow and pypdf.
"""
import base64
import io
import sys

from docx import Document
from openpyxl import Workbook, load_workbook
from PIL import Image
from playwright.sync_api import sync_playwright
from pptx import Presentation
from pypdf import PdfReader

chromium, base_url = sys.argv[1:3]


def as_bytes(obj):
    stream = io.BytesIO()
    obj.save(stream)
    return stream.getvalue()


def encode(s):
    return base64.b64encode(s).decode("ascii")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=chromium)
    page = browser.new_page()
    external = []
    page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base_url) else (
        external.append(route.request.url), route.abort()))
    page.goto(base_url)

    def run(tool, files=(), text=""):
        result = page.evaluate("""
          async ({ tool, files, text }) => {
            const {runOfficeTool} = await import('./src/tools/officeTools.ts');
            const inputs = files.map(([name, b64]) => new File([
              Uint8Array.from(atob(b64), c => c.charCodeAt(0))
            ], name));
            const out = await runOfficeTool(tool, {files:inputs, text, signal:new AbortController().signal});
            return Promise.all(out.map(async item => ({name:item.name, text:item.text, b64:await new Promise(resolve => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result.split(',')[1]); reader.readAsDataURL(item.blob);
            })})));
          }
        """, {"tool": tool, "files": [[name, encode(data)] for name, data in files], "text": text})
        return [(item["name"],base64.b64decode(item["b64"])) for item in result]

    def expect_pdf(output, pages):
        name, data = output
        assert name.endswith("-reflow.pdf"), name
        reader = PdfReader(io.BytesIO(data))
        assert len(reader.pages) == pages
        for p in reader.pages:
            assert len(p.images) == 1
            preview = p.images[0].image.convert("L")
            assert preview.getextrema()[0] < 100

    words = "First paragraph\nবাংলা লেখা\nFirst paragraph"
    docbytes = run("text-to-word", text=words)[0][1]
    assert [p.text for p in Document(io.BytesIO(docbytes)).paragraphs] == words.splitlines()
    name, text_bytes = run("word-to-text", [("fixture.docx",docbytes)])[0]
    assert name == "fixture.txt" and text_bytes.decode() == words
    expect_pdf(run("word-to-pdf",[("fixture.docx",docbytes)])[0],1)
    jpg = run("word-to-jpg", [("fixture.docx",docbytes)])[0]
    with Image.open(io.BytesIO(jpg[1])) as img:
        assert img.format == "JPEG" and img.size == (1000,1414)

    worksheet_bytes = run("csv-to-excel",text='Code,Text\r\n00123,"Bangla, বাংলা"\n=1+2,=HYPERLINK("x")'.replace('=HYPERLINK("x")','"=HYPERLINK(""x"")"'))[0][1]
    wb = load_workbook(io.BytesIO(worksheet_bytes))
    assert wb.active["A2"].value == "00123"
    assert wb.active["B2"].value == "Bangla, বাংলা"
    assert wb.active["A3"].value == "=1+2" and wb.active["A3"].data_type == "s"
    assert wb.active["B3"].data_type == "s"

    w = Workbook()
    s = w.active
    s.title = "A"
    s["A1"] = "@SUM(1)"
    s["C1"] = "বাংলা, 12"
    s["C2"] = -42
    w.create_sheet("B")["A1"] = "Two"
    w.create_sheet("Hidden")["A1"] = "Secret"
    w["Hidden"].sheet_state = "hidden"
    wb_bytes = as_bytes(w)
    outputs = run("excel-to-csv", [("workbook.xlsx",wb_bytes)])
    assert len(outputs) == 2
    assert outputs[0][1].decode("utf-8-sig") == "'@SUM(1),,\"বাংলা, 12\"\r\n,,-42"
    assert outputs[1][1].decode("utf-8-sig") == "Two"
    expect_pdf(run("excel-to-pdf", [("workbook.xlsx",wb_bytes)])[0],2)
    assert len(run("excel-to-jpg", [("workbook.xlsx",wb_bytes)])) == 2

    doc = Document()
    doc.add_heading("Monthly report")
    table = doc.add_table(rows=2, cols=3)
    table.cell(0,0).text = "Account"
    table.cell(0,1).merge(table.cell(0,2)).text = "Balance"
    table.cell(1,0).text = "Community"
    table.cell(1,1).text = "100"
    table.cell(1,2).text = "USD"
    tablebytes = run("word-to-excel", [("tables.docx",as_bytes(doc))])[0][1]
    book = load_workbook(io.BytesIO(tablebytes))
    assert book.active["A1"].value == "Account"
    assert book.active["B1"].value == "Balance"
    assert book.active["C2"].value == "USD"

    presentation = Presentation()
    for name in ["First", "Second"]:
        slide = presentation.slides.add_slide(presentation.slide_layouts[0])
        slide.shapes.title.text = name
    expect_pdf(run("ppt-to-pdf",[("slides.pptx",as_bytes(presentation))])[0],2)

    html = '<h1>বাংলা heading</h1><script>location.href="https://example.invalid"</script><p>Hello &amp; welcome</p><img src="https://example.invalid/img.png">'
    expect_pdf(run("html-to-pdf",text=html)[0],1)
    assert not external, external

    # Verify the public controls, not just module-level helpers.
    page.get_by_role('button', name='All Tools', exact=True).click()
    page.get_by_role('button', name='Text to Word', exact=True).click()
    page.get_by_label('Input text').fill(words)
    page.get_by_role('button', name='Run tool').click()
    with page.expect_download() as transfer:
        page.get_by_role('link', name='Download localconvert.docx', exact=True).click()
    assert [p.text for p in Document(transfer.value.path()).paragraphs] == words.splitlines()
    page.goto(base_url + '?tool=csv-to-excel')
    page.get_by_label('Input files').set_input_files({
        'name':'numbers.tsv','mimeType':'text/tab-separated-values','buffer':'Code\tText\r\n00123\tবাংলা'.encode(),
    })
    page.get_by_role('button', name='Run tool').click()
    with page.expect_download() as transfer:
        page.get_by_role('link', name='Download numbers.xlsx', exact=True).click()
    with open(transfer.value.path(), 'rb') as downloaded:
        wb = load_workbook(io.BytesIO(downloaded.read()))
    assert wb.active['A2'].value == '00123' and wb.active['B2'].value == 'বাংলা'
    assert not external, external
    try:
        run("excel-to-csv",[("bad.xlsx",b"not a workbook")])
    except Exception as exc:
        assert "Office file up to" in str(exc)
    else:
        raise AssertionError("invalid Office file accepted")
    browser.close()
print("PASS real round trips for DOCX and XLSX, delimiter and CSV formula safety, visible tables, Word/Excel/PPTX/HTML reflow, invalid archive, and no external requests")
