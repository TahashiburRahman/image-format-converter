"""Check guide, file/folder intake, and option effects through production offline UI."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import base64
import sys

from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

APP = Path(__file__).resolve().parents[1]


def sample():
    img = Image.new("RGB", (80, 40))
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, 0, 39, 19), fill="red")
    draw.rectangle((40, 0, 79, 19), fill="lime")
    draw.rectangle((0, 20, 39, 39), fill="blue")
    draw.rectangle((40, 20, 79, 39), fill="yellow")
    out = BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


with TemporaryDirectory() as temp, sync_playwright() as pw:
    html = Path(temp) / "LocalConvert-Offline.html"
    with ZipFile(APP / "dist/LocalConvert-Offline-Standalone.zip") as package:
        html.write_bytes(package.read(html.name))
    browser = pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
    page = browser.new_context(offline=True, viewport={"width": 320, "height": 790}).new_page()
    errors, network = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: network.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    page.goto(html.as_uri())
    guide_button = page.get_by_role("button", name="বাংলা গাইড", exact=True)
    guide_button.click()
    guide = page.get_by_role("region", name="বাংলা গাইড")
    expect(guide).to_be_visible()
    assert guide.get_attribute("lang") == "bn"
    assert guide.evaluate("""async () => (await document.fonts.load('16px "LocalConvert Bangla"', 'বাংলা')).some(f => f.status === 'loaded')""")
    guide.get_by_text("১ · ছবি যোগ ও Convert", exact=True).click()
    expect(guide.get_by_text("Select Images / Add Files", exact=True)).to_be_visible()
    guide.get_by_text("২ · Resize, Fit Behavior ও ফাইলের মাপ", exact=True).click()
    expect(guide.get_by_text("৪,০০০,০০০ bytes", exact=False)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    page.get_by_role("button", name="Convert & Resize", exact=True).click()
    expect(guide).to_have_count(0)
    page.set_viewport_size({"width": 1180, "height": 900})

    # The offline header picker must still open from a non-workspace view.
    page.get_by_role("button", name="Format Support", exact=True).click()
    with page.expect_file_chooser() as choosing:
        page.get_by_role("button", name="Add Images", exact=True).click()
    data = sample()
    choosing.value.set_files({"name": "quadrants.png", "mimeType": "image/png", "buffer": data})
    page.get_by_role("button", name="Convert Image", exact=True).wait_for()
    page.get_by_label("Output Format", exact=True).select_option("png")
    page.get_by_role("button", name="Batch Size", exact=True).click()
    page.get_by_role("button", name="Unlock aspect ratio", exact=True).click()
    page.get_by_label("Width (px)", exact=True).fill("100")
    page.get_by_label("Height (px)", exact=True).fill("100")
    fit = page.get_by_label("Fit Behavior")
    no_upscale = page.get_by_label("Do not enlarge smaller images")

    def convert():
        page.get_by_role("button", name="Convert Image", exact=True).click()
        with page.expect_download() as transfer:
            page.get_by_role("button", name="Download", exact=True).click()
        return Image.open(transfer.value.path()).convert("RGBA"), transfer.value.suggested_filename

    fit.select_option("contain")
    assert convert()[0].size == (80, 40)
    no_upscale.uncheck()
    assert convert()[0].size == (100, 50)
    fit.select_option("cover")
    assert convert()[0].size == (100, 100)
    fit.select_option("stretch")
    assert convert()[0].size == (100, 100)
    fit.select_option("pad")
    assert convert()[0].getpixel((0, 0)) == (255, 255, 255, 255)
    page.get_by_role("button", name="Transforms & Options").click()
    page.get_by_role("button", name="Black", exact=True).click()
    assert convert()[0].getpixel((0, 0)) == (0, 0, 0, 255)
    page.get_by_label("Matte background color").fill("#123456")
    assert convert()[0].getpixel((0, 0)) == (18, 52, 86, 255)
    page.get_by_role("button", name="Transparent", exact=True).click()
    assert convert()[0].getpixel((0, 0))[3] == 0
    output = page.get_by_label("Output Format", exact=True)
    output.select_option("jpeg")
    expect(page.get_by_role("button", name="Transparent", exact=True)).to_have_count(0)
    assert all(c > 245 for c in convert()[0].getpixel((0, 0))[:3])
    output.select_option("png")
    page.get_by_role("button", name="Original Size", exact=True).click()
    page.get_by_role("button", name="Flip horizontally", exact=True).click()
    assert convert()[0].getpixel((0, 0))[:3] == (0, 255, 0)
    page.get_by_role("button", name="Flip horizontally", exact=True).click()
    page.get_by_role("button", name="Flip vertically", exact=True).click()
    assert convert()[0].getpixel((0, 0))[:3] == (0, 0, 255)
    page.get_by_role("button", name="Flip vertically", exact=True).click()
    for angle, dimensions in [(0, (40, 80)), (90, (80, 40)), (180, (40, 80)), (270, (80, 40))]:
        page.get_by_role("button", name=f"Rotate image; current angle {angle} degrees").click()
        assert convert()[0].size == dimensions
    page.get_by_label("Filename Suffix").fill("_{width}x{height}_{format}")
    assert convert()[1] == "quadrants_80x40_png.png"
    page.get_by_role("button", name="Percentage (%)", exact=True).click()
    assert convert()[0].size == (40, 20)
    page.get_by_role("button", name="Max Edge", exact=True).click()
    page.locator("#resize-max-edge").fill("32")
    assert convert()[0].size == (32, 16)
    page.get_by_label("Resampling Filter").select_option("pixelated")
    assert set(convert()[0].getdata()) == {(255,0,0,255),(0,255,0,255),(0,0,255,255),(255,255,0,255)}
    page.get_by_title("Customize resize and format settings for this file").click()
    custom = page.get_by_role("dialog", name="Custom settings for quadrants.png")
    custom.get_by_label("Output Format", exact=True).select_option("bmp")
    custom.get_by_role("button", name="Apply to File").click()
    assert convert()[1].endswith(".bmp")
    page.get_by_title("Customize resize and format settings for this file").click()
    custom.get_by_role("button", name="Use Global Batch Settings").click()
    assert convert()[1].endswith(".png")
    page.get_by_label("Filter filenames").fill("unlikely text")
    page.get_by_role("button", name="Clear All", exact=True).click()

    # Simulate browser drag data losing access immediately after event dispatch.
    page.get_by_text("Drop images or entire folders to convert and resize", exact=True).evaluate(
        """(el, b64) => {
          let live = true;
          const make = n => {
            const f = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], n, {type:'image/png'});
            const entry = {isFile:true, file: cb => setTimeout(() => cb(f), 10)};
            return {webkitGetAsEntry: () => live ? entry : null, getAsFile: () => live ? f : null};
          };
          const event = new Event('drop', {bubbles:true, cancelable:true});
          Object.defineProperty(event, 'dataTransfer', {value:{items:[make('a.png'), make('b.png')], files:[]}});
          el.dispatchEvent(event);
          live = false;
        }""", base64.b64encode(data).decode())
    page.get_by_role("button", name="Convert All (2)", exact=True).wait_for()
    expect(page.get_by_text("a.png", exact=True)).to_be_visible()
    expect(page.get_by_text("b.png", exact=True)).to_be_visible()
    page.get_by_role("button", name="Clear All", exact=True).click()
    folder = Path(temp) / "folder"
    folder.mkdir()
    (folder / "inside.png").write_bytes(data)
    page.locator('input[webkitdirectory]').set_input_files(folder)
    expect(page.get_by_text("inside.png", exact=True)).to_be_visible()
    page.get_by_role("button", name="Clear All", exact=True).click()
    page.get_by_role("button", name="Load Sample Batch", exact=True).click()
    expect(page.get_by_role("button", name="Convert All (3)", exact=True)).to_be_visible()
    assert not errors and not network, (errors, network)
    browser.close()
print("PASS guide and focus, pickers, multi-drop, samples, resize/fit, matte and transparency, transforms, naming, overrides, reset, and offline behavior")
