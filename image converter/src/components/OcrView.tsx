import { useEffect, useRef, useState } from 'react';
import { canUseVisionReading, readWithVision, type OcrCrop } from '../utils/visionReading';
import { arrangeOcrText, basicArrangement } from '../utils/arrangeOcrText';
import { TransactionReview } from './TransactionReview';
import type { TransactionReading } from '../utils/transactionReading';
import { canCaptureScreen, captureScreenImage } from '../utils/screenOcr';
import { Copy, Download, FileText, ImagePlus, Monitor, ScanText, Sparkles, X } from 'lucide-react';

export type OcrMode = 'standard' | 'assist';
export type OcrResult = { text: string; confidence: number | null; alternative?: string; reviewRows?: number[]; aiReviewed?: number[]; transaction?: TransactionReading; passes: number };
export type OcrOptions = { languages: string[]; mode: OcrMode; signal: AbortSignal; onProgress: (progress: number, message: string) => void; onPreview?: (reading: OcrResult) => void; crop?: OcrCrop; checkTransaction?: boolean };
type OcrPage = { name: string; text: string; needsReview: boolean; newReading?: string };
const wholeImage: OcrCrop = { left: 0, top: 0, width: 1, height: 1 };
const maxOcrImages = 8;
type Choice = { label: string; languages: string[] };
type Props = { recognize: (file: File, options: OcrOptions) => Promise<OcrResult>; languageChoices?: Choice[] };

const choices: Choice[] = [
  { label: 'English', languages: ['eng'] },
  { label: 'বাংলা (Bengali)', languages: ['ben'] },
  { label: 'বাংলা + English', languages: ['ben', 'eng'] },
  { label: 'हिन्दी (Hindi)', languages: ['hin'] },
  { label: 'हिन्दी + English', languages: ['hin', 'eng'] },
];

export function OcrView({ recognize, languageChoices = choices }: Props) {
  const [source, setSource] = useState<File | null>(null);
  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [pages, setPages] = useState<OcrPage[]>([]);
  const [preview, setPreview] = useState('');
  const [language, setLanguage] = useState(0);
  const [assist, setAssist] = useState(false);
  const visionBox = useRef<HTMLTextAreaElement>(null);
  const [vision, setVision] = useState<string | null>(null);
  const visionAbort = useRef<AbortController | null>(null);
  const chosen = languageChoices[language] ?? languageChoices[0] ?? choices[0];
  const visionCode = chosen.languages.length === 1 ? chosen.languages[0] : '';
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<{ text: string; source: string; mode: 'ai' | 'basic' } | null>(null);
  const [arranging,setArranging] = useState(false);
  const arrangeRun = useRef<AbortController | null>(null);
  const draftBox = useRef<HTMLTextAreaElement>(null);
  const [output, setOutput] = useState('');
  const [checkedOutput, setCheckedOutput] = useState<string | null>(null);
  const [result, setResult] = useState<OcrResult | null>(null);
  const [dragging, setDragging] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const active = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const screenCapture = useRef<AbortController | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [captureStatus, setCaptureStatus] = useState('');
  const resultBox = useRef<HTMLTextAreaElement>(null);
  const outputRef = useRef('');
  const outputRevision = useRef(0);
  const autoRevision = useRef(0);
  const sourceRevision = useRef(0);
  const manualPages = useRef(new Map<number, string>());

  useEffect(() => () => {
    const run = active.current;
    active.current = null;
    run?.abort();
    screenCapture.current?.abort();
    visionAbort.current?.abort();
    arrangeRun.current?.abort();
    sourceRevision.current++;
  }, []);
  useEffect(() => {
    setPreviewError(false);
    if (!source) { setPreview(''); return; }
    const url = URL.createObjectURL(source);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [source]);

  function changeText(value: string) {
    outputRef.current = value;
    outputRevision.current += 1;
    setOutput(value);
  }
  function cancel() {
    const run = active.current;
    active.current = null;
    run?.abort();
    const previousVision = visionAbort.current;
    visionAbort.current = null;
    previousVision?.abort();
    setLoading(false);
    setStatus('Cancelled. Your image and text are still here.');
  }
  function openPicker() {
    fileInput.current?.click();
  }
  async function readScreen() {
    if (screenCapture.current) return;
    const capture = new AbortController();
    screenCapture.current = capture;
    setCapturing(true);
    setCaptureStatus('Choose a tab, window or screen in the browser prompt.');
    try {
      const image = await captureScreenImage(capture.signal);
      if (screenCapture.current === capture) choose([image]);
    } catch (error) {
      if (capture.signal.aborted) return;
      const cancelled = error instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(error.name);
      setCaptureStatus(cancelled
        ? 'No screen was shared. You can try again or paste a screenshot.'
        : 'Screen capture did not work. Try sharing a visible tab or paste a screenshot instead.');
    } finally {
      if (screenCapture.current === capture && !capture.signal.aborted) {
        screenCapture.current = null;
        setCapturing(false);
      }
    }
  }
  function choose(input: ArrayLike<File> | null) {
    const files = Array.from(input ?? []);
    if (!files.length) return;
    if (files.length > maxOcrImages) { setError('Images were not replaced. Choose up to 8 per batch.'); return; }
    if (files.some(file => !/\.(png|jpe?g|webp|avif|heic|heif|gif|bmp|ico|tiff?|arw|nef|dng|cr3)$/i.test(file.name) &&
        !/^image\/(png|jpeg|webp|avif|hei[cf]|gif|bmp|x-icon|vnd\.microsoft\.icon|tiff)$/i.test(file.type))) {
      setError('Images were not replaced. Choose a raster image, such as PNG, JPG or WebP.');
      return;
    }
    const previousCapture = screenCapture.current;
    screenCapture.current = null;
    previousCapture?.abort();
    setCapturing(false);
    setCaptureStatus('');
    const previousRead = active.current;
    active.current = null;
    previousRead?.abort();
    sourceRevision.current++;
    manualPages.current.clear();
    changeText('');
    autoRevision.current = outputRevision.current;
    setLoading(false);
    setProgress(0);
    setError('');
    setResult(null);
    setCheckedOutput(null);
    const previousArrange = arrangeRun.current;
    arrangeRun.current = null;
    previousArrange?.abort();
    setArranging(false);
    setDraft(null);
    setVision(null);
    setPreview('');
    setPreviewError(false);
    const previousVision = visionAbort.current;
    visionAbort.current = null;
    previousVision?.abort();
    setSource(files[0]);
    setBatchFiles(files);
    setPages([]);
    void start(files[0], files);
  }
  async function start(file = source, files = batchFiles) {
    if (!file || active.current || visionAbort.current) return;
    const selected = languageChoices[language] ?? languageChoices[0] ?? choices[0];
    const run = new AbortController();
    const revisionBeforeRun = outputRevision.current;
    const canReplace = autoRevision.current === revisionBeforeRun;
    const isSameSource = file === source;
    const preserveUntilComplete = isSameSource && !!outputRef.current.trim();
    active.current = run;
    if (!isSameSource) setResult(null);
    setError('');
    setLoading(true);
    setProgress(0);
    setStatus('Preparing text recognition…');
    let previewRevision: number | null = null;
    try {
      const readPage = (image: File, index: number, count: number) => recognize(image, {
        languages: selected.languages,
        mode: assist ? 'assist' : 'standard',
        signal: run.signal,
        crop: wholeImage,
        checkTransaction: count === 1,
        onPreview: (previewReading) => {
          if (count !== 1 || active.current !== run || preserveUntilComplete || !canReplace || outputRevision.current !== revisionBeforeRun ||
              !previewReading.text.trim() || (previewReading.confidence !== null && previewReading.confidence < 45)) return;
          changeText(previewReading.text);
          previewRevision = outputRevision.current;
          autoRevision.current = outputRevision.current;
          setResult(previewReading);
        },
        onProgress: (p, message) => {
          if (active.current !== run) return;
          setProgress((previous) => Math.max(previous, Number.isFinite(p) ? (index + Math.min(1, Math.max(0, p))) / count : 0));
          setStatus((previous) => message ? (count > 1 ? `Image ${index + 1} of ${count}: ${message}` : message) : previous);
        },
      });
      let reading: OcrResult;
      let skipped = 0;
      let keptPageEdits = false;
      if (files.length <= 1) reading = await readPage(file, 0, 1);
      else {
        const approved: string[] = [];
        let passes = 0;
        for (const [index, image] of files.entries()) {
          if (active.current !== run) return;
          let text = '', needsReview = true;
          try {
            const r = await readPage(image, index, files.length);
            if (active.current !== run) return;
            passes += r.passes;
            text = r.text;
            needsReview = !text.trim() || (r.confidence !== null && r.confidence < 45);
          } catch {
            if (active.current !== run) return;
          }
          const edited = manualPages.current.get(index);
          const page: OcrPage = {
            name: image.name,
            text: edited ?? text,
            needsReview: edited === undefined ? needsReview : !edited.trim(),
            newReading: edited !== undefined && edited !== text ? text : undefined,
          };
          if (edited !== undefined) keptPageEdits = true;
          if (page.needsReview) skipped++;
          else approved.push(page.text.trim());
          // Update only the completed page; cancelling a reread leaves the
          // other same-source fields exactly as they were.
          setPages(items => [...items.slice(0, index), page, ...items.slice(index + 1)]);
        }
        reading = { text: approved.join('\n\n'), confidence: null, passes };
      }
      if (active.current !== run) return;
      setResult(reading);
      if (!reading.text.trim()) {
        setStatus(isSameSource && (outputRef.current.trim() || keptPageEdits)
          ? 'No new readable text found. The text you already have for these images was kept.'
          : 'No readable text found. Try a sharper or better-lit image, or turn on Reading Assist.');
      } else if (reading.confidence !== null && reading.confidence < 45) {
        setStatus('Low-confidence reading. Check it against the image before using it.' +
          (isSameSource && outputRef.current.trim() ? ' The editor still shows your previous text.' : ''));
      } else if (!canReplace || (previewRevision ?? revisionBeforeRun) !== outputRevision.current) {
        setStatus(reading.text === outputRef.current ? 'Reread complete. Your edits were kept.' : 'New reading ready below. Your edits were kept.');
      } else {
        changeText(reading.text);
        autoRevision.current = outputRevision.current;
        const message = skipped ? `Reading complete. ${skipped} image(s) need review and were skipped in the combined result.` : 'Reading complete. Review uncertain words against the image.';
        setStatus(message + (keptPageEdits ? ' Your edits under Text by image were kept.' : ''));

      }
    } catch (failure) {
      if (active.current !== run) return;
      setError(failure instanceof Error ? failure.message : 'Could not read this image. Try a smaller PNG or JPG.');
      setStatus(isSameSource && outputRef.current.trim() ? 'The reread failed. The previous text for these images was kept.' : '');
    } finally {
      if (active.current === run) {
        active.current = null;
        setLoading(false);
      }
    }
  }
  async function visionPass() {
    if (!source || visionAbort.current || active.current) return;
    const run = new AbortController();
    visionAbort.current = run;
    setStatus('Preparing the browser’s optional on-device handwriting model…');
    setError('');
    setLoading(true);
    try {
      const text = await readWithVision(source, visionCode, wholeImage, run.signal);
      if (visionAbort.current === run && !run.signal.aborted) {
        setVision(text);
        setStatus('AI candidate ready. Compare it with the image before copying.');
      }
    } catch (failure) {
      if (visionAbort.current === run && !run.signal.aborted) setError(failure instanceof Error ? failure.message : 'The on-device AI model was unavailable.');
    } finally {
      if (visionAbort.current === run) {
        visionAbort.current = null;
        setLoading(false);
      }
    }
  }

  async function copy(value = outputRef.current, box = resultBox) {
    if (!value.trim()) return;
    const revision = sourceRevision.current;
    const report = (message: string) => { if (sourceRevision.current === revision) setStatus(message); };
    try {
      await navigator.clipboard.writeText(value);
      report('Text copied.');
    } catch {
      if (sourceRevision.current !== revision) return;
      const selected = box.current;
      if (selected && selected.value === value) {
        selected.focus();
        selected.select();
        try {
          if (document.execCommand('copy')) { report('Text copied.'); return; }
        } catch { /* Selection remains available. */ }
        report('Text selected. Press Ctrl+C or ⌘C, or choose Copy on mobile.');
      } else {
        report('Clipboard unavailable. Select the candidate text and copy it manually.');
      }
    }
  }
  async function arrange() {
    if (arrangeRun.current || active.current || visionAbort.current || !outputRef.current.trim()) return;
    const source = outputRef.current;
    const run = new AbortController();
    arrangeRun.current = run;
    setArranging(true);
    const timer = setTimeout(() => run.abort(), 12_000);
    try {
      const arranged = await Promise.race([
        arrangeOcrText(source, run.signal, { language: chosen.languages.length === 1 ? chosen.languages[0] : undefined }),
        new Promise<Awaited<ReturnType<typeof arrangeOcrText>>>(resolve => run.signal.addEventListener('abort',()=>{
          resolve({text:basicArrangement(source),mode:'basic'});
        },{once:true})),
      ]);
      if (arrangeRun.current === run) setDraft({ ...arranged, source });
    } finally {
      clearTimeout(timer);
      if (arrangeRun.current === run) { arrangeRun.current = null; setArranging(false); }
    }
  }

  function updatePageText(index: number, text: string) {
    manualPages.current.set(index, text);
    setPages(items => items.map((page, i) => i === index ? { ...page, text, needsReview: !text.trim() } : page));
  }
  function combinePages() {
    const text = pages.map(page => page.text.trim()).filter(Boolean).join('\n\n');
    if (!text) return;
    acceptReading(text);
    setStatus('Combined the image text in the order shown. Check any pages marked for review.');
  }
  function acceptReading(text: string) {
    changeText(text);
  }
  function download() {
    if (!outputRef.current.trim()) return;
    const url = URL.createObjectURL(new Blob([outputRef.current], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    const name = source?.name.replace(/\.[^.]+$/, '') || 'localconvert';
    link.href = url;
    link.download = name + '-text.txt';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const field = 'rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700';
  const button = field + ' inline-flex min-h-11 items-center justify-center gap-2 py-2 font-semibold hover:bg-slate-50 disabled:opacity-50';
  const confidence = result?.confidence;
  const transaction = result?.transaction;
  const transactionUnchecked = !!transaction && checkedOutput !== output &&
    [transaction.original, transaction.alternate, transaction.independent].some(id => id && output.includes(id));
  const canExport = !!output.trim() && !transactionUnchecked;
  function applyCheckedId(code: string) {
    if (!transaction) return false;
    const text = outputRef.current;
    const sources = [...new Set([transaction.original, code])].map(value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const matches = [...text.matchAll(new RegExp('(?<![\\p{L}\\p{N}])(?:' + sources.join('|') + ')(?![\\p{L}\\p{N}])', 'gu'))];
    if (matches.length !== 1) return false;
    const match = matches[0];
    const next = text.slice(0, match.index) + code + text.slice(match.index + match[0].length);
    if (next !== text) changeText(next);
    setCheckedOutput(next);
    setDraft(null);
    return true;
  }
  return (
    <section aria-labelledby="ocr-heading" className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      <header className="rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-white to-red-50 p-5 sm:p-8">
        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-red-700">LocalConvert / OCR</p>
        <h1 id="ocr-heading" className="text-3xl font-bold tracking-tight text-slate-950">Image to Text</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-700">Extract text from a photo, scan or screenshot, then edit, copy or download it. Select the languages already written in your image. Files stay on your device; first use may download a recognition pack.</p>
      </header>
      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className={'rounded-xl border border-dashed p-4 text-center ' + (dragging ? 'border-red-600 bg-red-50' : 'border-slate-300 bg-slate-50')}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
            onDrop={(event) => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files); }}>
            <input ref={fileInput} type="file" multiple hidden accept=".png,.jpg,.jpeg,.webp,.avif,.heic,.heif,.gif,.bmp,.ico,.tif,.tiff,.arw,.nef,.dng,.cr3,image/png,image/jpeg,image/webp,image/avif,image/heic,image/heif,image/gif,image/bmp,image/x-icon,image/tiff"
              onChange={(event) => { choose(event.currentTarget.files); event.currentTarget.value = ''; }} />
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className={button} onClick={openPicker}><ImagePlus aria-hidden="true" size={18} />{source ? 'Replace images' : 'Choose images'}</button>
              {canCaptureScreen() && <button type="button" className={button} disabled={capturing} onClick={() => void readScreen()}><Monitor aria-hidden="true" size={18} />Read screen</button>}
            </div>
            <p className="mt-2 break-all text-xs text-slate-600">{batchFiles.length > 1 ? `${batchFiles.length} images, in the order received from your picker` : source ? source.name : 'Choose or drop up to 8 images.'}</p>
            <input type="text" aria-label="Paste a screenshot" placeholder="Paste a screenshot here" className={field + ' mt-3 min-h-11 w-full max-w-xs py-2 placeholder:text-slate-600'} value="" onChange={() => {}}
              onPaste={(event) => {
                event.preventDefault();
                const images = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));
                if (images.length) choose(images);
                else setCaptureStatus('Copy an image or take a screenshot to the clipboard, then paste it here.');
              }} />
            {canCaptureScreen() && <p className="mt-2 text-xs text-slate-600">Read screen takes one image of your chosen tab, window or screen, then stops sharing.</p>}
            {captureStatus && <p role="status" className="mt-2 text-sm text-slate-700">{captureStatus}</p>}
          </div>
          {preview && !previewError && <img src={preview} onError={() => setPreviewError(true)} alt="Selected image for text recognition" className="mx-auto max-h-56 w-full rounded-lg bg-slate-50 object-contain" />}
          {previewError && <p className="text-sm text-slate-600">This browser cannot show the preview. You can still try recognition.</p>}
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-slate-900">Language
            <select className={field + ' min-h-11 py-2'} disabled={loading || capturing} value={language} onChange={(event) => setLanguage(Number(event.target.value))}>
              {languageChoices.map((choice, index) => <option key={choice.languages.join('+')} value={index}>{choice.label}</option>)}
            </select>
          </label>
          <p className="text-xs text-slate-600">For an English-only screenshot, choose English. Use বাংলা + English only when both are in the image.</p>
          <label className="flex min-h-11 items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            <input type="checkbox" checked={assist} disabled={loading || capturing} onChange={(event) => setAssist(event.target.checked)} className="mt-1 h-4 w-4 accent-red-700" />
            <span><strong className="block text-slate-900">Reading Assist (experimental)</strong>Tries a second pass for small, faint or handwritten text. It can misread characters and cannot recover missing detail. Verify the result against your image.</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void start()} disabled={!source || loading} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"><ScanText size={18} aria-hidden="true" />{source ? 'Read images again' : 'Extract Text'}</button>
            {canUseVisionReading(visionCode) && <button type="button" disabled={!source || loading || batchFiles.length > 1} onClick={visionPass} className={button}>AI handwriting pass</button>}
            {loading && <button type="button" onClick={cancel} className={button}><X size={16} aria-hidden="true" />Cancel</button>}
          </div>
          {!canUseVisionReading(visionCode) && <p className="text-xs text-slate-600">
            The optional AI handwriting pass needs a compatible desktop browser and a supported single language. Reading Assist still works locally.
          </p>}
          {loading && <progress aria-label="Text recognition progress" max={1} value={progress} className="h-2 w-full accent-red-700" />}
          <p role="status" className="min-h-5 text-sm text-slate-700">{status}</p>
          {error && <p role="alert" className="text-sm font-medium text-red-800">{error}</p>}
        </div>
        <div className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="ocr-editable-text" className="inline-flex items-center gap-2 font-bold text-slate-950"><FileText size={18} aria-hidden="true" />Editable text</label>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!canExport} onClick={() => copy()} className={button}><Copy size={16} aria-hidden="true" />Copy Text</button>
              <button type="button" disabled={!canExport} onClick={download} className={button}><Download size={16} aria-hidden="true" />Download .txt</button>
            </div>
          </div>
          {transaction && <TransactionReview key={`${sourceRevision.current}:${transaction.original}`} reading={transaction}
            button={button} field={field} onApply={applyCheckedId} />}
          {transactionUnchecked && <p className="text-xs text-amber-950">Apply the checked ID to enable copying or downloading the full OCR text.</p>}
          <textarea id="ocr-editable-text"  ref={resultBox} value={output} onChange={(event) => changeText(event.target.value)} placeholder="Extracted text will appear here." className={field + ' block min-h-64 w-full resize-y py-3 leading-relaxed font-bangla'} spellCheck={false} dir="auto" />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={loading || arranging || !canExport} onClick={() => void arrange()} className={button}>
              <Sparkles size={16} aria-hidden="true" />{arranging ? 'Cleaning up…' : 'Clean up text'}
            </button>
            <p className="text-xs text-slate-600">Basic cleanup by default. If this browser’s English AI is ready and Language is English, it may suggest edits with no model download. Review a separate draft; your original stays untouched.</p>
          </div>
          {draft && <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3" aria-labelledby="ocr-arranged-label">
            <label id="ocr-arranged-label" htmlFor="ocr-arranged-text" className="block font-semibold">Arranged draft</label>
            <p className="text-xs text-slate-700">{draft.mode === 'ai'
              ? 'On-device AI suggestion. Review any words added in brackets.'
              : 'Basic local cleanup: spacing and a few common corrections. No AI model used or downloaded.'} Unreadable words still need review.</p>
            <textarea id="ocr-arranged-text" ref={draftBox} value={draft.text} onChange={event => setDraft({...draft,text:event.currentTarget.value})}
              className={field + ' font-bangla block min-h-44 w-full resize-y py-2'} dir="auto" spellCheck={false} />
            {output !== draft.source && <p className="text-xs text-amber-900">The original changed. Run Clean up text again before replacing it.</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!draft.text.trim() || output !== draft.source} onClick={() => {
                changeText(draft.text);
                setDraft(null);
              }} className={button}>Use arranged draft</button>
              <button type="button" disabled={!draft.text.trim() || transactionUnchecked} onClick={() => void copy(draft.text,draftBox)} className={button}>Copy arranged draft</button>
              <button type="button" onClick={() => setDraft(null)} className={button}>Discard draft</button>
            </div>
          </section>}
          {result && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
              <p>{typeof confidence === 'number' && Number.isFinite(confidence) ? 'OCR confidence: ' + Math.round(confidence) + '%. ' : ''}Confidence describes text OCR found, not how much it found. Check small text and missing lines against the image.</p>
              {!!result.aiReviewed?.length && <p>On-device AI refined numbered {result.aiReviewed.length === 1 ? 'entry' : 'entries'} {result.aiReviewed.join(', ')}. Verify against the image.</p>}
              {!!result.reviewRows?.length && <p>Check numbered {result.reviewRows.length === 1 ? 'entry' : 'entries'} {result.reviewRows.join(', ')} against the image.</p>}
              {result.text.trim() && result.text !== output &&
                <details><summary className="cursor-pointer font-semibold">View extracted reading</summary>
                  <pre dir="auto" className="my-2 max-h-44 overflow-auto whitespace-pre-wrap break-words font-sans">{result.text}</pre>
                  <div className="flex flex-wrap gap-2">
                    {output.trim() && <button type="button" onClick={() => { changeText(outputRef.current.trimEnd() + '\n' + result.text); setResult({ ...result, text: '' }); }} className={button}>Append reading</button>}
                    <button type="button" onClick={() => acceptReading(result.text)} className={button}>{output.trim() ? 'Replace editor with this reading' : 'Use extracted reading'}</button>
                  </div>
                </details>}
              {result.alternative?.trim() && result.alternative.trim() !== result.text.trim() &&
                <details><summary className="cursor-pointer font-semibold">View alternate reading</summary>
                  <pre dir="auto" className="my-2 max-h-44 overflow-auto whitespace-pre-wrap break-words font-sans">{result.alternative}</pre>
                  <p className="mb-2 text-xs">Compare this reading with the image. For screenshots, the alternate pass can omit colored text along with decorative icons.</p>
                  <button type="button" disabled={result.alternative.trim() === output.trim()} onClick={() => acceptReading(result.alternative!)} className={button}>Use alternate reading</button>
                </details>}
            </div>
          )}
          {vision !== null && <section className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
            <label htmlFor="ocr-vision-text" className="font-semibold">AI reading candidate · review before use</label>
            <textarea id="ocr-vision-text" ref={visionBox} value={vision} onChange={event => setVision(event.currentTarget.value)}
              className={field + ' min-h-24 w-full resize-y py-2 font-bangla'} dir="auto" />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void copy(vision ?? '', visionBox)} className={button}>Copy AI candidate</button>
              {!output.trim() && <button type="button" onClick={() => changeText(vision ?? '')} className={button}>Use candidate in editor</button>}
            </div>
          </section>}
          {!!pages.length && <section aria-labelledby="ocr-pages-heading" className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="ocr-pages-heading" className="font-semibold">Text by image</h2>
              <button type="button" className={button} disabled={loading || !pages.some(page => page.text.trim())} onClick={combinePages}>Combine all into editor</button>
            </div>
            {pages.map((page, index) => <div className="space-y-1" key={index}>
              <label htmlFor={`ocr-page-${index}`} className="break-all text-sm font-semibold">{index + 1}. {page.name}</label>
              {page.needsReview && <p className="text-xs text-amber-900">Needs review. Check or enter the text for this image before combining.</p>}
              <textarea id={`ocr-page-${index}`} value={page.text} onChange={e => updatePageText(index, e.currentTarget.value)} className={field + ' font-bangla min-h-20 w-full resize-y py-2'} dir="auto" readOnly={loading} />
              {page.newReading !== undefined && <details className="text-sm text-slate-700">
                <summary className="cursor-pointer font-semibold">Compare reread for image {index + 1}</summary>
                {page.newReading.trim() ? <div className="space-y-2">
                  <pre dir="auto" className="max-h-44 overflow-auto whitespace-pre-wrap break-words font-sans">{page.newReading}</pre>
                  <button type="button" disabled={loading || page.text === page.newReading} onClick={() => updatePageText(index, page.newReading!)} className={button}>Use reread for image {index + 1}</button>
                </div> : <p>No new readable text detected.</p>}
              </details>}
            </div>)}
          </section>}
        </div>
      </div>
    </section>
  );
}
