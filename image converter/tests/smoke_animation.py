"""Stress both animation directions in the actual offline app with Chromium and Pillow."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import sys
import random
import time

from PIL import Image, ImageDraw, features
from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parents[1]
CSP = ("default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; "
       "font-src data:; img-src blob: data:; connect-src blob:; worker-src blob:; "
       "frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")

def fixture(fmt, count=3, loop=2, transparent=True, size=(72, 48), seed=113):
    rand=random.Random(seed)
    frames=[]
    palette=[(216,35,45),(22,138,90),(45,76,224)]
    for i in range(count):
        img=Image.new("RGBA",size,(0,0,0,0) if transparent else (20,25,30,255))
        draw=ImageDraw.Draw(img)
        x=6+(i%3)*18
        col=palette[i%3]
        if count>3:
            col=tuple(rand.randint(21,241) for _ in range(3))
        draw.rectangle((x,11,x+15,35),fill=(*col,255))
        frames.append(img)
    options=dict(save_all=True,append_images=frames[1:],duration=[50+i%7*10 for i in range(count)])
    if loop is not None: options["loop"]=loop
    if fmt=="GIF": options.update(disposal=[3 if i%3==1 else 2 for i in range(count)], optimize=True)
    else: options.update(lossless=True)
    buf=BytesIO()
    frames[0].save(buf,format=fmt,**options)
    return buf.getvalue()

def timings(blob):
    with Image.open(BytesIO(blob)) as im:
        times=[]
        n=im.n_frames
        loop=im.info.get("loop")
        for i in range(n):
            im.seek(i); im.load()
            times.append(im.info.get("duration"))
        return n,times,loop

def compare_pixels(src,dst):
    with Image.open(BytesIO(src)) as a, Image.open(BytesIO(dst)) as b:
        for i in range(a.n_frames):
            a.seek(i); b.seek(i)
            x=13+(i%3)*18
            pa,pb=(frame.convert('RGBA').getpixel((x,23)) for frame in (a,b))
            assert pa[3]==pb[3] and all(abs(p-q)<=38 for p,q in zip(pa[:3],pb[:3])),(i,pa,pb)
            pa,pb=(frame.convert('RGBA').getpixel((1,1)) for frame in (a,b))
            assert pa[3]==pb[3],(i,pa,pb)
            # For offset frames, areas that should be transparent may not retain a previous frame.
            if i%3:
                x=13+(i%3-1)*18
                assert a.convert('RGBA').getpixel((x,23))[3]==b.convert('RGBA').getpixel((x,23))[3]

def set_files(page,*files):
    page.locator('input[type="file"]').first.set_input_files([
        {"name":name,"mimeType":mime,"buffer":data} for name,mime,data in files])

def convert(page,blob,source,output):
    set_files(page,(f"sample.{source}",f"image/{source}",blob))
    page.get_by_label('Output Format',exact=True).select_option(output)
    page.get_by_role('button',name='Convert All (1)',exact=True).click()
    try:
        with page.expect_download(timeout=100000) as d:
            page.get_by_role('button',name='Download',exact=True).click(timeout=98000)
    except Exception:
        print(page.locator('body').inner_text()[-2500:],flush=True)
        raise
    assert d.value.suggested_filename==f"sample.{output}"
    out=Path(d.value.path()).read_bytes()
    page.get_by_role('button',name='Clear All',exact=True).click()
    return out

assert features.check('webp')
with TemporaryDirectory() as d, sync_playwright() as run:
    html=Path(d)/'LocalConvert-Offline.html'
    with ZipFile(APP/'dist/LocalConvert-Offline-Standalone.zip') as z:
        html.write_text(z.read(html.name).decode().replace('<head>',f'<head><meta http-equiv="Content-Security-Policy" content="{CSP}">',1))
    chrome=run.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None)
    page=chrome.new_context(offline=True,viewport={'width':390,'height':870}).new_page()
    requests=[]; errors=[]
    page.on('request',lambda r: requests.append(r.url) if r.url.startswith(('https:','http:')) else None)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(html.as_uri())
    assert page.evaluate("!!globalThis.ImageDecoder"), "Chromium has no ImageDecoder on file://"
    for count in (3,24,120):
        for gif_loop in (None,0,2) if count==3 else (0,):
            gulp=fixture("GIF",count=count,loop=gif_loop)
            start=timings(gulp)
            web=convert(page,gulp,'gif','webp')
            exp_loop=1 if gif_loop is None else gif_loop+1 if gif_loop else 0
            assert timings(web)==(count,start[1],exp_loop), (timings(web),start,exp_loop)
            compare_pixels(gulp,web)
            ag=convert(page,web,'webp','gif')
            assert timings(ag)==start,(timings(ag),start)
            compare_pixels(gulp,ag)
            print(f"PASS {count} frames GIF → WebP → GIF, GIF repeat={gif_loop}",flush=True)
    if '--stress' in sys.argv:
        start_time=time.monotonic()
        big=fixture("WEBP",count=50,loop=3,transparent=False,size=(1280,1080))
        large_gif=convert(page,big,'webp','gif')
        assert timings(large_gif)==(50,timings(big)[1],2)
        large_webp=convert(page,large_gif,'gif','webp')
        assert timings(large_webp)==timings(big)
        compare_pixels(big,large_webp)
        with Image.open(BytesIO(large_webp)) as out:
            assert out.size==(1280,1080)
        print(f'PASS 50 × 1280×1080 (69 MP) each way in {time.monotonic()-start_time:.1f}s',flush=True)
    original=fixture("WEBP",loop=4)
    out=convert(page,original,'webp','gif')
    assert timings(out)==(3,[50,60,70],3)
    compare_pixels(original,out)
    still=convert(page,original,'webp','png')
    with Image.open(BytesIO(still)) as im:
        assert not getattr(im,'is_animated',False)
        assert im.convert('RGBA').getpixel((13,23))==(216,35,45,255)
    set_files(page,('one.webp','image/webp',original),('two.webp','image/webp',original))
    page.get_by_text('Add only one animated GIF or WebP at a time.',exact=False).wait_for()
    page.get_by_role('button',name='Convert All (1)',exact=True).wait_for()
    page.get_by_role('button',name='Clear All',exact=True).click()
    set_files(page,('too-many.gif','image/gif',fixture("GIF",count=121)))
    page.get_by_text('Animation is too large.',exact=False).wait_for()
    set_files(page,('truncated.webp','image/webp',original[:-9]))
    page.get_by_text('Invalid or incomplete GIF/WebP data.',exact=False).wait_for()
    assert not requests and not errors,(requests,errors)
    chrome.close()
print('PASS first frame, 121-frame rejection, malformed rejection, queue cap, and zero network requests')
