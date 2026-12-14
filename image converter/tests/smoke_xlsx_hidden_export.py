"""Test visible-only XLSX exports using generated, non-user workbooks.

Run against a separate production-build directory:
  python tests/smoke_xlsx_hidden_export.py /path/to/chromium [path/to/dist]
Requires Playwright, openpyxl, Pillow, pypdf.
"""
import csv
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO, StringIO
from pathlib import Path
import sys
from threading import Thread
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from openpyxl import Workbook
from PIL import Image
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

CHROMIUM = sys.argv[1] if len(sys.argv) > 1 else None
DIST = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parents[1] / "dist"
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
HIDDEN = ["HIDDEN_ROW", "HIDDEN_ZERO_ROW", "HIDDEN_GROUP", "HIDDEN_ZERO_COLUMN",
          "HIDDEN_MERGED_ANCHOR", "HIDDEN_SHEET", "HIDDEN_VERY_SHEET", "934285"]


def fixture(kind="ordinary"):
    binary = BytesIO()
    wb = Workbook()
    s = wb.active
    s.title = "Visible"
    s["A1"] = "Name"
    s["B1"] = 934285
    s["C1"] = "HIDDEN_GROUP"
    s["D1"] = "Date"
    s["E1"] = "HIDDEN_ZERO_COLUMN"
    s["F1"] = "Office"
    s["A2"] = "HIDDEN_ROW"
    s.row_dimensions[2].hidden = True
    s["A3"] = "HIDDEN_ZERO_ROW"
    s.row_dimensions[3].height = 0
    s["A4"] = "Jamie"
    s["D4"] = "2026-12-14"
    s["F4"] = "=B1"
    s["A5"] = "Spare"
    s["B5"] = "HIDDEN_MERGED_ANCHOR"
    s.merge_cells("B5:D5")
    s["A6"] = "Visible merged anchor"
    s.merge_cells("A6:D6")
    s.column_dimensions.group("B", "C", hidden=True)
    s.column_dimensions["E"].width = 1  # apply exact zero width below
    wb.create_sheet("Hidden")["A1"] = "HIDDEN_SHEET"
    wb["Hidden"].sheet_state = "hidden"
    wb.create_sheet("VeryHidden")["A1"] = "HIDDEN_VERY_SHEET"
    wb["VeryHidden"].sheet_state = "veryHidden"
    wb.save(binary)
    out = BytesIO()
    with ZipFile(binary) as archive, ZipFile(out, "w") as result:
        for item in archive.namelist():
            content = archive.read(item)
            if item == "xl/worksheets/sheet1.xml":
                root = ET.fromstring(content)
                root.find(f"./{NS}cols/{NS}col[@min='5']").set("width", "0")
                row = root.find(f"./{NS}sheetData/{NS}row[@r='3']")
                row.set("ht", "0")
                formula_cell = root.find(f".//{NS}c[@r='F4']")
                formula_cell.find(f"{NS}v").text = "934285"
                if kind == "array":
                    f = formula_cell.find(f"{NS}f")
                    f.set("t", "array")
                    f.set("ref", "F4:F5")
                if kind == "default-hidden":
                    root.find(f"{NS}sheetFormatPr").set("zeroHeight", "1")
                content = ET.tostring(root, encoding="utf-8")
            result.writestr(item, content)
    return out.getvalue()


class QuietServer(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietServer, directory=DIST))
Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}/"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROMIUM, args=["--disable-dev-shm-usage"])
    page = browser.new_page()
    external = []
    page.on("request", lambda req: external.append(req.url)
            if req.url.startswith(("http:", "https:")) and not req.url.startswith(base) else None)
    page.add_init_script("""window.printedText = [];
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
        window.printedText.push(String(text));
        return original.call(this, text, ...args);
      };""")

    def run(tool, content):
        page.goto(base + "?tool=" + tool)
        page.get_by_label("Input files").set_input_files(
            {"name": "workbook.xlsx", "mimeType": MIME, "buffer": content})
        page.get_by_role("button", name="Run tool", exact=True).click()

    def fetch_output():
        link = page.get_by_role("link", name="Download", exact=False).filter(has_text="Download workbook-")
        expect(link).to_have_count(1, timeout=20_000)
        with page.expect_download() as download:
            link.click()
        return Path(download.value.path()).read_bytes()

    run("excel-to-csv", fixture())
    rows = list(csv.reader(StringIO(fetch_output().decode("utf-8-sig"))))
    assert rows == [["Name", "Date", "Office"], ["Jamie", "2026-12-14", ""],
                    ["Spare"], ["Visible merged anchor"]], rows

    for tool in ["excel-to-pdf", "excel-to-jpg"]:
        run(tool, fixture())
        binary = fetch_output()
        if tool.endswith("-pdf"):
            assert len(PdfReader(BytesIO(binary)).pages) == 1
        else:
            assert Image.open(BytesIO(binary)).format == "JPEG"
        printed = "\n".join(page.evaluate("window.printedText"))
        assert all(token not in printed for token in HIDDEN), printed
        assert all(token in printed for token in ["Name", "Visible merged anchor", "Jamie", "Office"]), printed

    for kind, message in [("array", "multi-cell formula range"), ("default-hidden", "hides rows or columns by default")]:
        run("excel-to-csv", fixture(kind))
        expect(page.get_by_role("alert")).to_contain_text(message)
        expect(page.get_by_role("link", name="Download workbook-", exact=False)).to_have_count(0)
    assert not external, external
    browser.close()
server.shutdown()
print("PASS hidden sheets/rows/columns, zero dimensions, cached formula, merged anchors, visible alignment, PDF/JPG render inputs, unsupported layout refusal and no external requests")
