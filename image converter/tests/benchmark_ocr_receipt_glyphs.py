"""Optional local stress matrix; scores synthetic ID crops, not production receipts."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from itertools import product
from io import BytesIO
from pathlib import Path
import gzip, os, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFilter, ImageFont
F=Path('/usr/share/fonts/truetype')
fonts = ['dejavu/DejaVuSans.ttf','dejavu/DejaVuSansMono.ttf','liberation/LiberationSans-Regular.ttf','liberation/LiberationSerif-Regular.ttf','open-sans/OpenSans-Regular.ttf']
fonts=[f if (F/f).exists() else f.replace('liberation/', 'liberation2/') for f in fonts]
if not all((F/f).is_file() for f in fonts):
    raise SystemExit('Install DejaVu Sans, DejaVu Sans Mono, Liberation Sans and Serif, and Open Sans.')
codes=['AB0O1I5S8B','Q2Z6G0D1L7','M00ONN8BR9','K1IlVV5S8B','T4A7T2Z9gq']
variants=['clear','small','faint','blur+jpeg']
def edits(a,b):
    # Prefer diagonal alignment when multiple equally short edit paths exist.
    rows=[[(0, []) for _ in range(len(b)+1)] for _ in range(len(a)+1)]
    for i,x in enumerate(a,1): rows[i][0]=(i,[f'{c}→∅' for c in a[:i]])
    for j,x in enumerate(b,1): rows[0][j]=(j,[f'∅→{c}' for c in b[:j]])
    for i,x in enumerate(a,1):
      for j,y in enumerate(b,1):
        d,p=rows[i-1][j-1]; q,z=rows[i-1][j]; r,w=rows[i][j-1]
        rows[i][j]=min([(d+(x!=y),p+([f'{x}→{y}'] if x!=y else [])),(q+1,z+[f'{x}→∅']),(r+1,w+[f'∅→{y}'])],key=lambda item:item[0])
    return rows[-1][-1][1]
def fixture(font,code,variant):
    size = dict(clear=34,small=15,faint=20, **{'blur+jpeg':17})[variant]
    f=ImageFont.truetype(str(F/font),size)
    im=Image.new('L',(round(f.getlength(code))+16,size+17),255)
    ImageDraw.Draw(im).text((8,4),code,font=f,fill=155 if variant=='faint' else 24)
    if variant=='blur+jpeg':
      im=im.filter(ImageFilter.GaussianBlur(.88))
      out=BytesIO(); im.save(out,'JPEG',quality=28); out.seek(0); im=Image.open(out).copy()
    return im
with tempfile.TemporaryDirectory() as tmp:
    td=Path(tmp)
    eng=Path(__file__).resolve().parents[1] / 'public/ocr/languages/eng.traineddata.gz'
    (td/'eng.traineddata').write_bytes(gzip.decompress(eng.read_bytes()))
    def read(im,mode, literal=False):
      buf=BytesIO();im.save(buf,'PNG')
      p=subprocess.run(['tesseract','stdin','stdout','--tessdata-dir',tmp,'-l','eng','--psm',str(mode),*(['-c','load_system_dawg=0','-c','load_freq_dawg=0','-c','tessedit_char_whitelist=ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'] if literal else [])],input=buf.getvalue(),capture_output=True,check=True,env={**os.environ,'OMP_THREAD_LIMIT':'1'})
      return ''.join(p.stdout.decode().strip().split())
    def sample(item):
      font,code,variant=item; im=fixture(font,code,variant)
      base=read(im,7)
      retry=read(im.resize((im.width*3,im.height*3),Image.Resampling.LANCZOS),7,True)
      return dict(font=font,expected=code,variant=variant,base=base,retry=retry,base_edits=edits(code,base),retry_edits=edits(code,retry))
    with ThreadPoolExecutor(5) as pool:
      results=list(pool.map(sample,product(fonts,codes,variants)))
    for k in ['base','retry']:
      values=Counter(edit for row in results for edit in row[k+'_edits'])
      print(k, 'N',len(results),'exact',sum(row[k]==row['expected'] for row in results),'top',values.most_common(32))
      print('by condition',[(v,sum(r[k]==r['expected'] for r in results if r['variant']==v),sum(r['variant']==v for r in results)) for v in variants])
    print('both agree wrong',sum(r['base']==r['retry']!=r['expected'] for r in results),'alternate recovered',sum(r['base']!=r['expected']==r['retry'] for r in results),'alternate harmed',sum(r['retry']!=r['expected']==r['base'] for r in results))
    pairs={''.join(sorted((x,y))):0 for x,y in [('0','O'),('1','I'),('I','l'),('1','l'),('8','B'),('5','S'),('2','Z'),('6','G'),('0','D'),('0','Q'),('9','g'),('9','q'),('4','A'),('7','T')]}
    for r in results:
      for e in r['base_edits']+r['retry_edits']:
        a,b=e.split('→'); key=''.join(sorted((a,b)))
        if key in pairs:pairs[key]+=1
    print('named pairs',pairs)
