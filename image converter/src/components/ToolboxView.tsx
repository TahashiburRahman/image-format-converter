import { ArrowLeft, ArrowRight, Barcode, Clipboard, Download, FileImage, FileSpreadsheet, FileText, ImagePlus, Layers3, LockKeyhole, ScanText, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { findTool, groups, runTool, tools, type Tool } from '../tools/catalog';

const icons = { 'PDF': Layers3, 'Office & text': FileText, 'Tables & data': FileSpreadsheet, 'Images & codes': Barcode };
const buttons = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-50';
const surface = 'rounded-2xl border border-slate-200 bg-white';
type Props = { selected: string; onSelect: (id: string) => void; openConverter: (jpeg?: boolean) => void; openOcr: () => void };

export function ToolboxView({ selected, onSelect, openConverter, openOcr }: Props) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const tool = findTool(selected);
  const q = search.trim().toLowerCase();
  const visible = tools.filter(item => (category === 'All' || category === item.group) &&
    (!q || q.split(/\s+/).every(word => `${item.title} ${item.description} ${item.id}`.toLowerCase().includes(word))));
  function select(id: string) { onSelect(id); window.scrollTo(0,0); }
  if (tool) return <ToolRunner key={tool.id} tool={tool} onBack={() => select('all')} />;
  return <section className="space-y-6 pb-8" aria-labelledby="toolbox-title">
    <div className="workspace-intro flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <p className="workspace-kicker">LOCALCONVERT / V1.0 TOOLBOX</p>
        <h1 id="toolbox-title" className="text-3xl font-bold tracking-tight text-slate-900 font-display sm:text-4xl">All Tools</h1>
        <p className="mt-2 max-w-xl text-sm text-slate-600 sm:text-base">Work with images, PDFs and documents without uploading your files. Every tool is free, with no account required.</p>
      </div>
      <p className="inline-flex w-fit items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"><LockKeyhole className="h-4 w-4" aria-hidden="true" /> Runs on your device</p>
    </div>

    <section aria-labelledby="primary-tools" className="space-y-3">
      <h2 id="primary-tools" className="text-base font-bold text-slate-900">Quick access</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          {icon: FileImage, name:'Convert & Resize', desc:'Change formats or resize one image or a batch.', open: () => openConverter()},
          {icon: ScanText, name:'Image to Text (OCR)', desc:'Read and translate your images, then edit or copy the text.', open: openOcr},
        ].map(({icon: Icon,name,desc,open}) => <button type="button" key={name} onClick={open} aria-label={name} className={surface + ' flex min-w-0 items-center gap-3 p-4 text-left hover:border-red-300 focus-visible:outline-2 focus-visible:outline-red-700'}>
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-red-50 text-red-800"><Icon className="h-5 w-5" aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-slate-900">{name}</span><span className="mt-1 block text-xs leading-5 text-slate-600">{desc}</span></span>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        </button>)}
      </div>
    </section>

    <div className={surface + ' space-y-3 p-3 sm:p-4'}>
      <label className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-slate-600 focus-within:ring-2 focus-within:ring-red-700">
        <Search className="h-5 w-5 shrink-0" aria-hidden="true" />
        <input className="min-h-11 min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none" type="search" placeholder="Search tools, e.g. merge or CSV" aria-label="Search tools" value={search} onChange={e=>setSearch(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tool category">
        {['All', ...groups].map(group => <button type="button" key={group} aria-pressed={group===category} className={buttons + ' aria-pressed:border-red-300 aria-pressed:bg-red-50 aria-pressed:text-red-900'} onClick={()=>setCategory(group)}>{group}</button>)}
      </div>
    </div>

    {groups.map(group => {
      const entries = visible.filter(t=>t.group===group);
      if (!entries.length) return null;
      const Icon=icons[group];
      return <section className="space-y-3" key={group} aria-label={group}>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Icon className="h-5 w-5 text-red-700" aria-hidden="true" />{group}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map(item => <button type="button" key={item.id} aria-label={item.title} className={surface + ' flex min-w-0 flex-col items-start gap-1.5 p-4 text-left hover:border-red-300 focus-visible:outline-2 focus-visible:outline-red-700'} onClick={()=>select(item.id)}>
            <span className="flex w-full items-start justify-between gap-3 text-sm font-semibold text-slate-900">{item.title}<ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" /></span>
            <span className="text-xs leading-5 text-slate-600">{item.description}</span>
          </button>)}
        </div>
      </section>;
    })}
    {!visible.length && <p className={surface + ' p-5 text-sm text-slate-600'} role="status">No matching tools. Try another word or category.</p>}
    <div className="flex flex-wrap gap-2 text-xs">
      <button type="button" className={buttons} onClick={()=>openConverter(true)}>HEIC to JPG</button>
      <button type="button" className={buttons} onClick={openOcr}>Batch Image to Text</button>
      <button type="button" className={buttons} onClick={openOcr}>Image Translator</button>
    </div>
  </section>;
}

type DownloadRow = { name: string; url: string; size: number; text?: string; image: boolean };
function ToolRunner({ tool, onBack }: {tool: Tool; onBack: () => void}) {
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState('');
  const [outputs, setOutputs] = useState<DownloadRow[]>([]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);
  const active = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);
  const focus = useRef<HTMLHeadingElement>(null);
  const max=tool.max ?? 1;
  useEffect(() => {
    focus.current?.focus({preventScroll:true});
    return () => {
      active.current?.abort();
      active.current=null;
      urls.current.forEach(url=>URL.revokeObjectURL(url));
    };
  },[]);
  function resetOutputs() { urls.current.forEach(url=>URL.revokeObjectURL(url)); urls.current=[]; setOutputs([]); }
  function pick(list: FileList | null) {
    if (!list?.length || running) return;
    if (list.length>max || [...list].some(f=>f.size>64*1024*1024) || [...list].reduce((a,f)=>a+f.size,0)>96*1024*1024) {
      setError(`Choose up to ${max} file(s), no more than 64 MiB each or 96 MiB total.`); return;
    }
    setFiles([...list]); setError(''); setStatus(''); resetOutputs();
  }
  function move(i:number,d:number) {
    setFiles(items => {
      const next=[...items]; [next[i],next[i+d]]=[next[i+d],next[i]]; return next;
    });
    resetOutputs(); setStatus('');
  }
  function cancel() {
    active.current?.abort(); active.current=null; setRunning(false); setStatus('Cancelled. Your source was not changed.');
  }
  async function run() {
    if (active.current || (tool.accept ? !files.length : !text.trim())) return;
    if (tool.id==='merge-pdf' && files.length<2) { setError('Choose at least two PDFs.'); return; }
    const controller = new AbortController();
    active.current=controller;
    setError(''); setStatus('Processing on your device…'); setRunning(true); resetOutputs();
    try {
      const result=await runTool(tool,{files,text,signal:controller.signal});
      if (active.current!==controller || controller.signal.aborted) return;
      if (!result.length || result.some(row=>!(row.blob instanceof Blob)||!row.blob.size)) throw new Error('No output was produced.');
      const next=result.map(row=>{
        const url=URL.createObjectURL(row.blob);
        urls.current.push(url);
        return {name:row.name,url,size:row.blob.size,text:row.text,image:/^image\/(png|jpeg|webp)$/.test(row.blob.type)};
      });
      setOutputs(next); setStatus(`${next.length} output ${next.length===1?'file':'files'} ready.`);
    } catch (e) {
      if (active.current===controller && !controller.signal.aborted) { setStatus(''); setError(e instanceof Error ? e.message : 'Could not complete this conversion.'); }
    } finally {
      if (active.current===controller) { active.current=null; setRunning(false); }
    }
  }
  return <section className="mx-auto max-w-4xl space-y-5 pb-8" aria-labelledby="tool-title">
    <button type="button" onClick={onBack} className={buttons}><ArrowLeft className="h-4 w-4" aria-hidden="true"/> All Tools</button>
    <div className="workspace-intro">
      <p className="workspace-kicker">{tool.group} / LOCAL TOOL</p>
      <h1 id="tool-title" ref={focus} tabIndex={-1} className="text-3xl font-bold tracking-tight text-slate-900 font-display">{tool.title}</h1>
      <p className="mt-2 text-sm text-slate-600">{tool.description}</p>
      {tool.more && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">{tool.more}</p>}
    </div>
    <div className={surface + ' space-y-4 p-4 sm:p-6'}>
      {tool.accept ? <>
        <label onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();pick(event.dataTransfer.files)}} className="block rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm font-semibold text-slate-900">
          <span className="flex items-center gap-2"><ImagePlus className="h-5 w-5" aria-hidden="true" /> Input files</span>
          <input aria-label="Input files" className="mt-2 block min-h-11 w-full min-w-0 overflow-hidden text-xs file:mr-3 file:rounded-md file:border-0 file:bg-red-700 file:px-3 file:py-2 file:text-white" type="file" accept={tool.accept} multiple={max>1} disabled={running}
            onChange={e=>{pick(e.currentTarget.files);e.currentTarget.value=''}} />
          <span className="mt-2 block text-xs font-normal text-slate-600">Choose {max===1?'one local file':`up to ${max} local files`} or drop them here.</span>
        </label>
        {!!files.length && <ol aria-label="Selected files in output order" className="space-y-2">{files.map((file,i)=><li key={`${file.name}-${i}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm text-slate-900">
          <span className="min-w-0 flex-1 break-all">{i+1}. {file.name}</span>
          {files.length>1&&<><button type="button" className={buttons} disabled={running||i===0} onClick={()=>move(i,-1)} aria-label={`Move ${file.name} up`}>↑</button><button type="button" className={buttons} disabled={running||i===files.length-1} onClick={()=>move(i,1)} aria-label={`Move ${file.name} down`}>↓</button></>}
          <button type="button" className={buttons} disabled={running} onClick={()=>{setFiles(a=>a.filter((_,j)=>i!==j));resetOutputs();setStatus('')}} aria-label={`Remove ${file.name}`}>Remove</button>
        </li>)}</ol>}
      </> : <label className="block text-sm font-semibold text-slate-900">Input text
        <textarea value={text} onChange={e=>{setText(e.target.value);resetOutputs();setStatus('')}} disabled={running} rows={5} maxLength={32000}
          className="mt-2 block w-full resize-y rounded-lg border border-slate-300 bg-white p-3 font-bangla text-slate-900" dir="auto" />
      </label>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={()=>void run()} disabled={running || (tool.accept ? !files.length : !text.trim())} className={primary}>Run tool</button>
        {running && <button type="button" onClick={cancel} className={buttons}>Cancel</button>}
      </div>
      {status && <p role="status" className="text-sm text-slate-600">{status}</p>}
      {error && <p role="alert" className="break-words text-sm font-semibold text-red-800">{error}</p>}
    </div>
    {!!outputs.length && <section aria-label="Tool results" className={surface + ' space-y-3 p-4 sm:p-6'}>
      <h2 className="text-xl font-bold text-slate-900">Results</h2>
      {outputs.map((row,i)=><div key={row.url} className="space-y-2 rounded-lg border border-slate-200 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <a href={row.url} download={row.name} className={buttons + ' max-w-full break-all'}><Download className="h-4 w-4 shrink-0" aria-hidden="true" />Download {row.name}</a>
          <span className="text-xs text-slate-500">{Math.max(1,Math.round(row.size/1024))} KB</span>
          {row.text && <button type="button" className={buttons} onClick={async ()=>{try{await navigator.clipboard.writeText(row.text!);setStatus('Copied.')}catch{document.getElementById(`tool-result-${i}`)?.focus();setStatus('Select the result text to copy it manually.')}}}><Clipboard className="h-4 w-4" aria-hidden="true" /> Copy result</button>}
        </div>
        {row.text && <textarea id={`tool-result-${i}`} aria-label={`Result text ${i+1}`} defaultValue={row.text} dir="auto" rows={4} readOnly className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900" />}
        {row.image && i<4 && <img src={row.url} className="max-h-48 max-w-full rounded-md border border-slate-200 object-contain" alt={`Preview of ${row.name}`} />}
      </div>)}
    </section>}
  </section>;
}
