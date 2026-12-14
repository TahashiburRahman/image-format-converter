"""Exercise the public LocalConvert Toolbox UI with synthetic disposable inputs.

Usage: python tests/smoke_toolbox.py /path/to/chromium
Requires the production dist and its offline ZIP, Playwright, Pillow, pypdf,
reportlab, openpyxl, and Poppler's pdftoppm. No real user files are submitted.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from zipfile import ZipFile
from xml.etree import ElementTree

from openpyxl import load_workbook
from PIL import Image
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader
from reportlab.pdfgen.canvas import Canvas

APP = Path(__file__).resolve().parents[1]
DIST = APP / "dist"
TOOLS_QUERY = "?tool=all"
TIMEOUT = 40_000


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def png(color):
    stream = BytesIO()
    Image.new("RGB", (96, 64), color).save(stream, "PNG")
    return stream.getvalue()


def pdf(*texts):
    stream = BytesIO()
    canvas = Canvas(stream, pagesize=(260, 180))
    for line in texts:
        canvas.setFont("Helvetica", 14)
        canvas.drawString(18, 124, line)
        canvas.showPage()
    canvas.save()
    return stream.getvalue()


def file(name, mime, data):
    return {"name": name, "mimeType": mime, "buffer": data}


def named(page, names, roles=("button", "link")):
    """Get a visible semantic control without counting hidden menu duplicates."""
    label = re.compile(names, re.I)
    for role in roles:
        pool = page.get_by_role(role, name=label)
        for control in pool.all():
            if control.is_visible():
                return control
    return page.get_by_role(roles[0], name=label).first


def fit_viewport(page, width):
    page.set_viewport_size({"width": width, "height": 820})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
        width, page.evaluate("document.documentElement.scrollWidth")
    )


def route(page, url):
    page.goto(url + TOOLS_QUERY, wait_until="domcontentloaded")
    expect(page.get_by_role("heading", name=re.compile("toolbox|all tools", re.I)).first).to_be_visible()
    for title in ("Image to PDF", "Merge PDF", "PDF to JPG", "PDF to Text", "QR Code Generator", "CSV to Excel"):
        expect(page.get_by_text(title, exact=True).first).to_be_visible()


def choose(page, url, title):
    route(page, url)
    label = re.compile("^" + re.escape(title) + r"(?:\b|$)", re.I)
    for role in ("button", "link"):
        candidates = page.get_by_role(role, name=label).all()
        for card in candidates:
            if card.is_visible():
                card.click()
                expect(page.get_by_role("button", name="Run tool", exact=True)).to_be_visible()
                return
    tile = page.get_by_text(title, exact=True).first
    tile.click()
    expect(page.get_by_role("button", name="Run tool", exact=True)).to_be_visible()


def inputs(page, files):
    locator = page.get_by_label("Input files", exact=True)
    if not locator.count():
        locator = page.locator("input[type=file]").last
    locator.set_input_files(files)


def click_run(page):
    action = page.get_by_role("button", name="Run tool", exact=True)
    expect(action).to_be_enabled()
    action.click()


def outputs(page):
    # Header Offline ZIP is unrelated to the current tool output.
    area = page.get_by_role("main")
    return area.locator("a[download]")


def download(page, index=0):
    controls = outputs(page)
    if not controls.count():
        controls = page.get_by_role("button", name=re.compile(r"^Download .+", re.I))
        controls = controls.filter(has_not_text=re.compile("offline", re.I))
        # Blob URL links are the preferred common renderer, but wait for those
        # first before falling back to a semantic button.
        try:
            outputs(page).nth(index).wait_for(state="visible", timeout=TIMEOUT)
            controls = outputs(page)
        except Exception:
            if not controls.count():
                raise
    trigger = controls.nth(index)
    expect(trigger).to_be_visible(timeout=TIMEOUT)
    with page.expect_download(timeout=TIMEOUT) as pending:
        trigger.click()
    item = pending.value
    assert item.failure() is None, item.failure()
    return item.suggested_filename, item.path().read_bytes()


def tool_output(page, url, tool, source_files=None, source_text=None):
    choose(page, url, tool)
    if source_files is not None:
        inputs(page, source_files)
    if source_text is not None:
        page.get_by_label("Input text", exact=True).fill(source_text)
    click_run(page)
    return download(page)


def validate_image_pdf(data, temp, order=("red", "blue")):
    assert len(PdfReader(BytesIO(data)).pages) == 2
    document = temp / "images.pdf"
    document.write_bytes(data)
    prefix = temp / "render"
    subprocess.run(
        ["pdftoppm", "-png", "-r", "40", str(document), str(prefix)],
        check=True, capture_output=True, timeout=25,
    )
    with Image.open(temp / "render-1.png") as first, Image.open(temp / "render-2.png") as second:
        for frame, expected in zip((first, second), order):
            color = frame.convert("RGB").getpixel((frame.width // 2, frame.height // 2))
            channel = 0 if expected == "red" else 2
            assert color[channel] > 220 and all(
                n < 45 for i, n in enumerate(color) if i != channel
            ), (expected, color)


def assert_image(data, format_name):
    with Image.open(BytesIO(data)) as img:
        assert img.format == format_name, img.format
        assert min(img.size) >= 96, img.size
        img.load()


def suite(page, url, temp, extended):
    route(page, url)
    picker = page.get_by_role("combobox", name="Color theme")
    for width, theme in [(320, "dark"), (390, "light"), (768, "dark"), (1024, "light"), (1280, "dark")]:
        fit_viewport(page, width)
        picker.select_option(theme)
        expect(page.locator("html")).to_have_attribute("data-theme", theme)
        for control in [
            named(page, r"^Convert & Resize$"),
            named(page, r"^All Tools$"),
            picker,
        ]:
            expect(control).to_be_visible()
            box = control.bounding_box()
            assert box and box["x"] >= 0 and box["x"] + box["width"] <= width + 1, (width, box)
        fit_viewport(page, width)

    search = page.get_by_role("searchbox", name="Search tools")
    expect(search).to_be_visible()
    search.fill("barcode")
    expect(page.get_by_role("button", name="Barcode Scanner", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="Merge PDF", exact=True)).to_have_count(0)
    search.fill("not-a-real-tool-search")
    expect(page.get_by_text("No matching tools", exact=False)).to_be_visible()
    search.fill("")
    page.get_by_role("group", name="Tool category").get_by_role("button", name="PDF", exact=True).click()
    expect(page.get_by_role("button", name="Merge PDF", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="Barcode Scanner", exact=True)).to_have_count(0)

    red = file("z-red.png", "image/png", png("red"))
    blue = file("a-blue.png", "image/png", png("blue"))
    name, merged_images = tool_output(page, url, "Image to PDF", [red, blue])
    assert name.lower().endswith(".pdf"), name
    validate_image_pdf(merged_images, temp)

    if extended:
        choose(page, url, "Image to PDF")
        inputs(page, [red, blue])
        page.get_by_role("button", name="Move a-blue.png up", exact=True).click()
        click_run(page)
        _, reordered = download(page)
        validate_image_pdf(reordered, temp, order=("blue", "red"))

        first = file("z-first.pdf", "application/pdf", pdf("First source alpha", "First source beta"))
        second = file("a-second.pdf", "application/pdf", pdf("Second source gamma"))
        name, merged = tool_output(page, url, "Merge PDF", [first, second])
        assert name.lower().endswith(".pdf"), name
        sequence = [page.extract_text().strip() for page in PdfReader(BytesIO(merged)).pages]
        assert sequence == ["First source alpha", "First source beta", "Second source gamma"], sequence
        name, extracted = tool_output(
            page, url, "PDF to Text", [file("merged.pdf", "application/pdf", merged)]
        )
        assert name.lower().endswith(".txt"), name
        text = extracted.decode("utf-8-sig")
        sequence = [text.index(label) for label in ("First source alpha", "First source beta", "Second source gamma")]
        assert sequence == sorted(sequence), text

    name, bitmap = tool_output(
        page, url, "PDF to JPG",
        [file("sample.pdf", "application/pdf", pdf("Rendered by browser"))]
    )
    assert name.lower().endswith((".jpg", ".jpeg")), name
    assert_image(bitmap, "JPEG")

    payload = "https://example.invalid/toolbox-roundtrip?a=1&b=2"
    name, qr = tool_output(page, url, "QR Code Generator", source_text=payload)
    assert name.lower().endswith(".png"), name
    assert_image(qr, "PNG")
    name, decoded = tool_output(
        page, url, "QR Code Scanner", [file("generated.png", "image/png", qr)]
    )
    assert name.lower().endswith(".txt"), name
    assert decoded.decode("utf-8-sig").strip() == payload

    source = "Item,Quantity,Notes\r\nপেয়ারা,2,\"green, ripe\"\r\nLime,1,\"has \"\"quotes\"\"\"\r\nFormula example,0,=1+1\r\n"
    name, sheet = tool_output(
        page, url, "CSV to Excel", [file("records.csv", "text/csv", source.encode("utf-8"))]
    )
    assert name.lower().endswith(".xlsx"), name
    with ZipFile(BytesIO(sheet)) as archive:
        assert {"[Content_Types].xml", "xl/workbook.xml"}.issubset(archive.namelist())
    book = load_workbook(BytesIO(sheet), read_only=True, data_only=False)
    try:
        rows = list(book.active.values)
        assert [[str(v) for v in row] for row in rows] == [
            ["Item", "Quantity", "Notes"], ["পেয়ারা", "2", "green, ripe"],
            ["Lime", "1", 'has "quotes"'], ["Formula example", "0", "=1+1"],
        ], rows
        assert book.active["C4"].data_type != "f", "CSV input became an executable spreadsheet formula"
    finally:
        book.close()

    if extended:
        sample = "বাংলা ও English\nSecond paragraph"
        name, document = tool_output(page, url, "Text to Word", source_text=sample)
        assert name.lower().endswith(".docx"), name
        with ZipFile(BytesIO(document)) as archive:
            assert {"[Content_Types].xml", "word/document.xml"}.issubset(archive.namelist())
            root = ElementTree.fromstring(archive.read("word/document.xml"))
        paragraphs = []
        for part in root.findall(".//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}p"):
            paragraphs.append("".join(node.text or "" for node in part.findall(
                ".//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t"
            )))
        assert [p for p in paragraphs if p] == sample.splitlines(), paragraphs

    route(page, url)
    named(page, r"^Convert & Resize$").click()
    expect(page.get_by_role("button", name="Select Images", exact=True)).to_be_visible()
    named(page, r"^Image to Text(?: \(OCR\))?$").click()
    expect(page.get_by_role("heading", name="Image to Text", exact=True)).to_be_visible()


def main():
    browser_path = sys.argv[1] if len(sys.argv) > 1 else None
    with TemporaryDirectory(prefix="toolbox-smoke-") as tmp, ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Quiet, directory=DIST),
    ) as server, sync_playwright() as run:
        temp = Path(tmp)
        Thread(target=server.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{server.server_port}"
        browser = run.chromium.launch(executable_path=browser_path)
        for mode in ("hosted", "standalone"):
            errors, leaked_requests, navigations = [], [], []
            context = browser.new_context(offline=mode == "standalone", viewport={"width": 390, "height": 820})
            page = context.new_page()
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("popup", lambda popup: navigations.append("new window " + popup.url))
            def collect(request):
                if request.url.startswith(("https:", "http:")) and (
                    mode == "standalone" or not request.url.startswith(origin+"/") or request.method != "GET"
                ):
                    leaked_requests.append((request.method, request.url))
            page.on("request", collect)
            if mode == "standalone":
                html = temp / "LocalConvert-Offline.html"
                with ZipFile(DIST / "LocalConvert-Offline-Standalone.zip") as archive:
                    html.write_bytes(archive.read(html.name))
                address = html.as_uri()
            else:
                address = origin + "/"
            suite(page, address, temp, extended=mode == "hosted")
            assert not errors and not leaked_requests and not navigations, (
                mode, errors, leaked_requests, navigations,
            )
            context.close()
            print(f"PASS {mode}: ordered Image to PDF, PDF rendering, QR roundtrip, CSV/XLSX, responsive dark/light and no uploads")
        browser.close()


if __name__ == "__main__":
    main()
