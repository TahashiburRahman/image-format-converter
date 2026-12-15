"""Verify hardened PDF merge through hosted output and the actual offline ZIP."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from zipfile import ZipFile
import os
import sys

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader
from reportlab.pdfgen import canvas

DIST = Path(os.environ.get("LOCALCONVERT_DIST", Path(__file__).resolve().parents[1] / "dist"))


def fixture(label, count=1):
    buf = BytesIO()
    document = canvas.Canvas(buf)
    for i in range(count):
        document.drawString(40, 700, f"{label} {i + 1}")
        document.linkURL("https://example.test/ordinary-link", (40, 690, 160, 712))
        document.showPage()
    document.save()
    return buf.getvalue()


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def pdf(name, data):
    return {"name": name, "mimeType": "application/pdf", "buffer": data}


files = [pdf("one.pdf", fixture("First form")), pdf("two.pdf", fixture("Second form"))]
with TemporaryDirectory() as temp, ThreadingHTTPServer(
    ("127.0.0.1", 0), partial(Quiet, directory=DIST)
) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    root = f"http://127.0.0.1:{server.server_port}/"
    engine = getattr(pw, os.environ.get('LOCALCONVERT_ENGINE', 'chromium'))
    browser = engine.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
    offline = Path(temp) / "LocalConvert-Offline.html"
    with ZipFile(DIST / "LocalConvert-Offline-Standalone.zip") as bundle:
        offline.write_bytes(bundle.read(offline.name))
    for route in (root, offline.as_uri()):
        page = browser.new_page()
        page.add_init_script("""(() => {
            const WorkerImpl = window.Worker, timer = window.setTimeout.bind(window);
            window.__mergeTerminations = 0;
            window.setTimeout = (cb,delay,...args) =>
                timer(cb, window.__holdMerge === 'timeout' && delay === 75000 ? 400 : delay, ...args);
            window.Worker = class extends WorkerImpl {
                postMessage(...args) {
                    if (!args[0]?.files || !window.__holdMerge) return super.postMessage(...args);
                    document.documentElement.dataset.mergePending = '1';
                }
                terminate() {
                    window.__mergeTerminations++;
                    document.documentElement.dataset.mergeTerminations = String(window.__mergeTerminations);
                    super.terminate();
                }
            };
        })()""")
        external = []
        page.on("request", lambda r: external.append(r.url) if r.url.startswith(("https:", "http:")) and not r.url.startswith(root) else None)
        page.goto(route + "?tool=merge-pdf")
        input_files = page.get_by_label("Input files", exact=True)
        run = page.get_by_role("button", name="Run tool", exact=True)
        input_files.set_input_files(files)
        run.click()
        with page.expect_download(timeout=20000) as transfer:
            page.get_by_role("link", name="Download merged.pdf").click()
        merged = PdfReader(transfer.value.path())
        assert len(merged.pages) == 2
        assert [p.extract_text().strip() for p in merged.pages] == ["First form 1", "Second form 1"]
        assert all("/Annots" not in p and "/AA" not in p for p in merged.pages)

        input_files.set_input_files([files[0], pdf("invalid.pdf", b"Not a PDF file.")])
        run.click()
        expect(page.get_by_role("alert")).to_contain_text("Could not read invalid.pdf")
        expect(page.get_by_role("link", name="Download merged.pdf")).to_have_count(0)

        input_files.set_input_files([files[0], pdf("long.pdf", fixture("Page limit", 60))])
        run.click()
        expect(page.get_by_role("alert")).to_contain_text("at most 60 pages")
        expect(page.get_by_role("link", name="Download merged.pdf")).to_have_count(0)

        if route == root:
            input_files.set_input_files(files)
            page.evaluate("window.__holdMerge = 'cancel'")
            before = page.evaluate("window.__mergeTerminations")
            run.click()
            expect(page.locator("html")).to_have_attribute("data-merge-pending", "1")
            page.get_by_role("button", name="Cancel", exact=True).click()
            expect(page.locator("#root").get_by_role("status")).to_contain_text("Cancelled")
            expect(page.locator("html")).to_have_attribute("data-merge-terminations", str(before + 1))
            expect(page.get_by_role("link", name="Download merged.pdf")).to_have_count(0)
            page.evaluate("window.__holdMerge = 'timeout'")
            before = page.evaluate("window.__mergeTerminations")
            run.click()
            expect(page.get_by_role("alert")).to_contain_text("PDF merge timed out")
            expect(page.locator("html")).to_have_attribute("data-merge-terminations", str(before + 1))
        assert not external, external
        page.close()
    browser.close()

print("PASS hosted/offline ordered PDF merge, annotation exclusion, invalid and excess page rejection, no uploads; hosted worker cancellation and timeout (test double)")
