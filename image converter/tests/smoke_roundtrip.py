"""Run the real upload/download workflow for every output, offline in Chromium."""
from io import BytesIO
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from PIL import Image
from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parents[1]
HOSTED = "--hosted" in sys.argv

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

CSP = ("default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; "
       "style-src 'unsafe-inline'; font-src data:; img-src blob: data:; "
       "connect-src blob:; worker-src blob:; frame-src 'none'; object-src 'none'; "
       "base-uri 'none'; form-action 'none'")
FORMATS = [
    ("png", "png", "image/png", b"\x89PNG"), ("jpeg", "jpg", "image/jpeg", b"\xff\xd8"),
    ("webp", "webp", "image/webp", b"RIFF"), ("avif", "avif", "image/avif", b"ftypavif"),
    ("heic", "heic", "image/heic", b"ftypheic"), ("gif", "gif", "image/gif", b"GIF8"),
    ("bmp", "bmp", "image/bmp", b"BM"), ("ico", "ico", "image/x-icon", b"\x00\x00\x01\x00"),
    ("tiff", "tiff", "image/tiff", b"MM"), ("svg", "svg", "image/svg+xml", b"<?xml"),
]

source = Image.new("RGB", (64, 64), (48, 95, 164))
source.paste((190, 54, 44), (0, 0, 32, 64))
buf = BytesIO()
source.save(buf, format="PNG")
source_png = buf.getvalue()


def upload_convert(page, name, mime, buffer, output):
    page.locator('input[type="file"]').first.set_input_files(
        {"name": name, "mimeType": mime, "buffer": buffer}
    )
    page.get_by_label("Output Format", exact=True).select_option(output)
    page.get_by_role("button", name="Convert Image", exact=True).click(timeout=48000)
    try:
        with page.expect_download(timeout=70000) as download:
            page.get_by_role("button", name="Download", exact=True).click(timeout=70000)
    except Exception:
        print(page.locator("body").inner_text()[-4000:], flush=True)
        raise
    name, data = download.value.suggested_filename, Path(download.value.path()).read_bytes()
    page.get_by_role("button", name="Clear All", exact=True).click()
    return name, data


with TemporaryDirectory() as directory, sync_playwright() as run:
    html = Path(directory) / "LocalConvert-Offline.html"
    with ZipFile(APP / "dist/LocalConvert-Offline-Standalone.zip") as z:
        html.write_text(z.read(html.name).decode().replace(
            "<head>", f'<head><meta http-equiv="Content-Security-Policy" content="{CSP}">', 1
        ))
    server = None
    if HOSTED:
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=APP / "dist"))
        Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/"
    else:
        url = html.as_uri()
    browser = run.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
    page = browser.new_context(offline=not HOSTED).new_page()
    http, errors, csp_errors = [], [], []
    page.on("request", lambda req: http.append(req.url) if req.url.startswith(("http:", "https:")) else None)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: csp_errors.append(msg.text) if msg.type == "error" and "Content Security Policy" in msg.text else None)
    # Force the fallback even on browsers with native AVIF, without changing the app.
    page.add_init_script("""
      const realBlobUrl = URL.createObjectURL.bind(URL);
      const blocked = new Set();
      URL.createObjectURL = blob => {
        const url = realBlobUrl(blob);
        if (blob.type === 'image/avif') blocked.add(url);
        return url;
      };
      const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
      Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src,
        set(url) { src.set.call(this, blocked.has(url) || url.startsWith('data:image/avif;') ? 'data:,' : url); }
      });
      const realToBlob = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function(callback, mime, quality) {
        return realToBlob.call(this, callback, mime === 'image/avif' ? 'image/png' : mime, quality);
      };
    """)
    page.goto(url)
    fixtures = {}
    for codec, ext, mime, magic in FORMATS:
        name, encoded = upload_convert(page, "two-colors.png", "image/png", source_png, codec)
        fixtures[ext] = (name, mime, encoded)
        assert name == f"two-colors.{ext}", name
        assert magic in encoded[:16], (codec, encoded[:16])
        _, restored = upload_convert(page, name, mime, encoded, "png")
        with Image.open(BytesIO(restored)) as frame:
            assert frame.size == ((256, 256) if codec == 'ico' else (64, 64)), (codec, frame.size)
            for coords, expected in [((.3, .4), (190, 54, 44)), ((.7, .4), (48, 95, 164))]:
                pixel = frame.convert("RGB").getpixel(tuple(int(a*b) for a,b in zip(coords,frame.size)))
                assert all(abs(x-y) < 22 for x,y in zip(pixel,expected)), (codec, pixel)
        print(f"PASS PNG → {ext} → PNG", flush=True)
    if "--all-pairs" in sys.argv:
        for origin, (filename, mime, encoded) in fixtures.items():
            for codec, ext, outmime, magic in FORMATS:
                if origin == ext:
                    continue
                name, output = upload_convert(page, filename, mime, encoded, codec)
                assert name == f"two-colors.{ext}" and magic in output[:16], (origin, ext, name)
                if ext != "png":
                    _, output = upload_convert(page, name, outmime, output, "png")
                with Image.open(BytesIO(output)) as frame:
                    assert frame.size == ((256, 256) if "ico" in (origin, ext) else (64, 64))
                    for xy, expected in [((.3, .4), (190, 54, 44)), ((.7, .4), (48, 95, 164))]:
                        pixel = frame.convert("RGB").getpixel(tuple(int(v*d) for v,d in zip(xy,frame.size)))
                        assert all(abs(x-y) < 38 for x,y in zip(pixel,expected)), (origin, ext, pixel)
                print(f"PASS {origin} → {ext}", flush=True)
    assert not errors and not csp_errors, (errors, csp_errors)
    if HOSTED:
        assert http and all(request.startswith(url) for request in http), http
    else:
        assert not http, http
    browser.close()
    if server:
        server.shutdown()
