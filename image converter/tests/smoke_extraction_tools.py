"""Verify extraction through the production Toolbox with synthetic files."""
import csv
import os
from functools import partial
from http.server import ThreadingHTTPServer
from io import BytesIO, StringIO
from pathlib import Path
from threading import Thread
import sys
from zipfile import ZipFile
import re

from openpyxl import load_workbook
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import expect, sync_playwright
from reportlab.pdfgen.canvas import Canvas

from smoke_toolbox import Quiet, choose, click_run, file, inputs, tool_output

DIST = Path(os.getenv('LOCALCONVERT_TEST_DIST', Path(__file__).resolve().parents[1] / 'dist'))

def bank_pdf(header=True):
    buf=BytesIO()
    c=Canvas(buf,pagesize=(560,360))
    c.setFont('Helvetica',10)
    xs=(20,142,360,460)
    first=('Date','Description','Amount','Balance') if header else ('When','Unrecognized layout','Amount','Balance')
    for y,row in [(310,first),(284,('2026-12-03','Market purchase','-12.30','1,987.70')),
                  (258,('2026-12-04','=1+1','+8.00','1,995.70'))]:
        for x,word in zip(xs,row):
            c.drawString(x,y,word)
    c.drawString(250,26,'Page 1 of 1')
    c.showPage()
    c.save()
    return buf.getvalue()

def blank_pdf():
    buf=BytesIO()
    c=Canvas(buf,pagesize=(400,300))
    c.showPage()
    c.save()
    return buf.getvalue()

def jpeg():
    im=Image.new('RGB',(820,200),'white')
    ImageDraw.Draw(im).text((32,50),'Stable line 007',fill='black',
        font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',50))
    buf=BytesIO()
    im.save(buf,'JPEG',quality=95)
    return buf.getvalue()

def wordxml(raw):
    with ZipFile(BytesIO(raw)) as zip:
        return zip.read('word/document.xml').decode()

def csvrows(raw):
    return list(csv.reader(StringIO(raw.decode('utf-8-sig'))))

with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=DIST)) as server, sync_playwright() as run:
    Thread(target=server.serve_forever,daemon=True).start()
    base=f'http://127.0.0.1:{server.server_port}/'
    browser=run.chromium.launch(executable_path=sys.argv[1])
    page=browser.new_page(viewport={'width':390,'height':820})
    bad=[]
    page.on('request',lambda r: bad.append((r.url,r.method)) if r.url.startswith(('http:','https:')) and (not r.url.startswith(base) or r.method!='GET') else None)
    structured=file('sample-statement.pdf','application/pdf',bank_pdf())
    name,data=tool_output(page,base,'PDF to Word',[structured])
    assert name.endswith('.docx') and 'Market purchase' in wordxml(data)
    name,data=tool_output(page,base,'PDF to Excel',[structured])
    wb=load_workbook(BytesIO(data),read_only=True)
    assert wb.active['C2'].value=='-12.30' and wb.active['C2'].data_type=='s'
    assert wb.active['B3'].value=='=1+1' and wb.active['B3'].data_type=='s'
    name,data=tool_output(page,base,'PDF to CSV',[structured])
    assert ['2026-12-03','Market purchase','-12.30','1,987.70'] in csvrows(data)
    name,data=tool_output(page,base,'Bank Statement to CSV',[structured])
    assert csvrows(data)==[['Date','Description','Amount','Balance'],
          ['2026-12-03','Market purchase','-12.30','1,987.70'],
          ['2026-12-04',"'=1+1",'+8.00','1,995.70']]
    choose(page,base,'Bank Statement to CSV')
    inputs(page,[file('unsupported.pdf','application/pdf',bank_pdf(False))])
    click_run(page)
    expect(page.get_by_text(re.compile('Other bank layouts are not supported',re.I)).last).to_be_visible()
    choose(page,base,'PDF to Word')
    inputs(page,[file('no-text.pdf','application/pdf',blank_pdf())])
    click_run(page)
    expect(page.get_by_text(re.compile('No selectable text on page',re.I)).last).to_be_visible()
    photo=file('line.jpg','image/jpeg',jpeg())
    name,data=tool_output(page,base,'JPG to Word',[photo])
    assert name.endswith('.docx') and 'Stable line 007' in wordxml(data)
    name,data=tool_output(page,base,'JPG to Excel',[photo])
    wb=load_workbook(BytesIO(data),read_only=True)
    assert wb.active['A1'].value=='Stable line 007'
    assert not bad,bad
    browser.close()
print('PASS Toolbox OCR→Word/Excel, PDF→Word/Excel/CSV, strict bank CSV, no false scanned exports or uploads')
