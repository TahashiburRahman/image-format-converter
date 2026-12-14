import { useEffect, useRef, useState } from 'react';
import { prepareLocalTranslation, type TranslationJob } from '../utils/localTranslation';
import { createBanglaModel } from '../utils/banglaModel';
import { OcrGrammarReview } from './OcrGrammarReview';
import ocrLanguages from '../../ocr-languages.json';
import { canUseVisionReading, readWithVision, type OcrCrop } from '../utils/visionReading';
import { Copy, Download, FileText, ImagePlus, Languages, ScanText, X } from 'lucide-react';

export type OcrMode = 'standard' | 'assist';
export type OcrResult = { text: string; confidence: number | null; alternative?: string; reviewRows?: number[]; aiReviewed?: number[]; passes: number };
export type OcrOptions = { languages: string[]; mode: OcrMode; signal: AbortSignal; onProgress: (progress: number, message: string) => void; onPreview?: (reading: OcrResult) => void; crop?: OcrCrop };
type OcrPage = { name: string; text: string; needsReview: boolean };
const wholeImage: OcrCrop = { left: 0, top: 0, width: 1, height: 1 };
const maxOcrImages = 8;
const autoBanglaKey = 'localconvert-auto-bangla-paused';
type BrowserModels = { Translator?: { availability?: (options: {sourceLanguage: string; targetLanguage: string}) => Promise<string> } };
function pauseBanglaByDefault() {
  const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (net?.saveData || ['slow-2g', '2g'].includes(net?.effectiveType ?? '') || !navigator.onLine) return true;
  try { return localStorage.getItem(autoBanglaKey) === '1'; } catch { return false; }
}

type Choice = { label: string; languages: string[] };
export type OcrTranslation = (sourceLanguage: string, hints: string[], signal: AbortSignal) => TranslationJob;
type Props = { visible?: boolean; recognize: (file: File, options: OcrOptions) => Promise<OcrResult>; languageChoices?: Choice[]; translate?: OcrTranslation };

const choices: Choice[] = [
  { label: 'English', languages: ['eng'] },
  { label: 'বাংলা (Bengali)', languages: ['ben'] },
  { label: 'বাংলা + English', languages: ['ben', 'eng'] },
  { label: 'हिन्दी (Hindi)', languages: ['hin'] },
  { label: 'हिन्दी + English', languages: ['hin', 'eng'] },
];

export function OcrView({ recognize, languageChoices = choices, translate, visible = true }: Props) {
  const [source, setSource] = useState<File | null>(null);
  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [pages, setPages] = useState<OcrPage[]>([]);
  const [preview, setPreview] = useState('');
  const [language, setLanguage] = useState(0);
  const [bangla, setBangla] = useState('');
  const [english, setEnglish] = useState('');
  const [banglaOrigin, setBanglaOrigin] = useState('');
  const [englishOrigin, setEnglishOrigin] = useState('');
  const [translationStatus, setTranslationStatus] = useState('');
  const [translationSource, setTranslationSource] = useState('ocr');
  const [translating, setTranslating] = useState(false);
  const [downloadedBanglaEnabled,setDownloadedBanglaEnabled]=useState(false);
  const [banglaSetup,setBanglaSetup]=useState<'scheduled'|'downloading'|'paused'|'ready'|'native'|'unavailable'>('scheduled');
  const [banglaBytes,setBanglaBytes]=useState(0);
  const banglaSetupAbort=useRef<AbortController|null>(null);
  const fallbackAttempt=useRef(-1);
  const [bnGrammarTarget, setBnGrammarTarget] = useState<HTMLDivElement | null>(null);
  const [enGrammarTarget, setEnGrammarTarget] = useState<HTMLDivElement | null>(null);
  const activeTranslation = useRef<AbortController | null>(null);
  const warming = useRef<{ run: AbortController; job: TranslationJob; timer: ReturnType<typeof setTimeout> } | null>(null);
  const banglaBox = useRef<HTMLTextAreaElement>(null);
  const englishBox = useRef<HTMLTextAreaElement>(null);
  const banglaRevision = useRef(0);
  const englishRevision = useRef(0);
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
  const [output, setOutput] = useState('');
  const [result, setResult] = useState<OcrResult | null>(null);
  const [dragging, setDragging] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const active = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const resultBox = useRef<HTMLTextAreaElement>(null);
  const outputRef = useRef('');
  const outputRevision = useRef(0);
  const autoRevision = useRef(-1);

  useEffect(() => () => {
    const run = active.current;
    active.current = null;
    run?.abort();
    const translation = activeTranslation.current;
    activeTranslation.current = null;
    translation?.abort();
    visionAbort.current?.abort();
    releaseWarmup();
  }, []);
  useEffect(() => {
    const picker = fileInput.current;
    picker?.addEventListener('cancel', releaseWarmup);
    return () => picker?.removeEventListener('cancel', releaseWarmup);
  }, []);
  useEffect(() => {
    setPreviewError(false);
    if (!source) { setPreview(''); return; }
    const url = URL.createObjectURL(source);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [source]);

  useEffect(() => {
    if (!visible || location.protocol === 'file:' || downloadedBanglaEnabled) return;
    if (pauseBanglaByDefault()) { setBanglaSetup('paused'); return; }
    const run = new AbortController();
    banglaSetupAbort.current = run;
    setBanglaSetup('scheduled');
    setBanglaBytes(0);
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const start = setTimeout(async () => {
      const native = (globalThis as BrowserModels).Translator;
      if (native && !native.availability) { setBanglaSetup('native'); return; }
      if (native?.availability) {
        try {
          const mode = await native.availability({sourceLanguage:'en',targetLanguage:'bn'});
          if (run.signal.aborted) return;
          if (['available','downloadable','downloading'].includes(mode)) {
            setBanglaSetup('native');
            return;
          }
        } catch { /* Try our bundled model instead. */ }
      }
      if (run.signal.aborted) return;
      setBanglaSetup('downloading');
      const model = createBanglaModel(run.signal, event => {
        if (!run.signal.aborted && event.status === 'download') setBanglaBytes(event.bytes);
      });
      timeout = setTimeout(() => {
        if (!run.signal.aborted) { run.abort(); setBanglaSetup('unavailable'); }
      }, 420_000);
      try {
        await model.prepare();
        if (!run.signal.aborted) { setDownloadedBanglaEnabled(true); setBanglaSetup('ready'); }
      } catch {
        if (!run.signal.aborted) setBanglaSetup('unavailable');
      } finally {
        clearTimeout(timeout);
        model.close();
      }
    }, 900);
    return () => {
      clearTimeout(start);
      clearTimeout(timeout);
      run.abort();
      if (banglaSetupAbort.current === run) banglaSetupAbort.current = null;
    };
  }, [visible, downloadedBanglaEnabled]);

  // If the first scan finishes before the model download, translate that same
  // result once setup is ready, but never replace text the user has edited.
  useEffect(() => {
    if (!visible || !downloadedBanglaEnabled || loading || translating || activeTranslation.current ||
        bangla || banglaOrigin === 'Edited' || !/[A-Za-z]/.test(output) ||
        (result?.confidence != null && result.confidence < 45) ||
        outputRevision.current !== autoRevision.current || fallbackAttempt.current === outputRevision.current) return;
    const prepared = prepareTranslation(true);
    if (prepared) {
      fallbackAttempt.current = outputRevision.current;
      void finishTranslation(output, prepared);
    }
  }, [visible, downloadedBanglaEnabled, loading, translating, output, bangla, banglaOrigin, result]);

  function stopAutoBangla() {
    banglaSetupAbort.current?.abort();
    try { localStorage.setItem(autoBanglaKey,'1'); } catch { /* State still stops this download. */ }
    setBanglaSetup('paused');
  }

  function changeText(value: string) {
    outputRef.current = value;
    outputRevision.current += 1;
    setOutput(value);
  }
  function cancel() {
    if (active.current && activeTranslation.current) cancelTranslation();
    const run = active.current;
    active.current = null;
    run?.abort();
    visionAbort.current?.abort();
    visionAbort.current = null;
    setLoading(false);
    setStatus('Cancelled. Your image and text are still here.');
  }
  function releaseWarmup() {
    const next = warming.current;
    warming.current = null;
    if (next) { clearTimeout(next.timer); next.run.abort(); next.job.close(); }
  }
  function modelSource() {
    return translationSource === 'ocr' ? (chosen.languages.length === 1 ? chosen.languages[0] : 'auto') : translationSource;
  }
  function openPicker() {
    releaseWarmup();
    // The picker can consume the click's transient activation. Start any
    // first-time local model download first; no image or text is sent to it.
    if (translate && !downloadedBanglaEnabled && !activeTranslation.current && (!outputRef.current.trim() || autoRevision.current === outputRevision.current)) {
      const run = new AbortController();
      const job = translate(modelSource(), chosen.languages, run.signal);
      warming.current = { run, job, timer: setTimeout(releaseWarmup,90_000) };
    }
    fileInput.current?.click();
  }
  function choose(input: FileList | null) {
    const files = Array.from(input ?? []);
    if (!files.length) { releaseWarmup(); return; }
    if (files.length > maxOcrImages) { releaseWarmup(); setError('Choose up to 8 images per OCR batch.'); return; }
    if (files.some(file => !/\.(png|jpe?g|webp|avif|heic|heif|gif|bmp|ico|tiff?|arw|nef|dng|cr3)$/i.test(file.name) &&
        !/^image\/(png|jpeg|webp|avif|hei[cf]|gif|bmp|x-icon|vnd\.microsoft\.icon|tiff)$/i.test(file.type))) {
      releaseWarmup();
      setError('Choose a raster image, such as PNG, JPG or WebP.');
      return;
    }
    if (activeTranslation.current) cancelTranslation();
    active.current?.abort();
    active.current = null;
    setLoading(false);
    setProgress(0);
    setError('');
    setResult(null);
    setVision(null);
    visionAbort.current?.abort();
    setSource(files[0]);
    setBatchFiles(files);
    setPages([]);
    void start(files[0], files);
  }
  async function start(file = source, files = batchFiles) {
    if (!file || active.current) return;
    const selected = languageChoices[language] ?? languageChoices[0] ?? choices[0];
    const run = new AbortController();
    const outputBeforeRun = outputRef.current;
    const revisionBeforeRun = outputRevision.current;
    const canReplace = !outputBeforeRun.trim() || autoRevision.current === revisionBeforeRun;
    active.current = run;
    setResult(null);
    setError('');
    setLoading(true);
    setProgress(0);
    setStatus('Preparing text recognition…');
    // Start a model download while the Extract click is still active. Do not
    // replace user text or translate a reading that OCR has marked uncertain.
    if (activeTranslation.current) cancelTranslation();
    const prepared = canReplace ? prepareTranslation(true) : undefined;
    if (!prepared) releaseWarmup();
    let handedOff = false;
    let previewRevision: number | null = null;
    try {
      const readPage = (image: File, index: number, count: number) => recognize(image, {
        languages: selected.languages,
        mode: assist ? 'assist' : 'standard',
        signal: run.signal,
        crop: wholeImage,
        onPreview: (previewReading) => {
          if (count !== 1 || active.current !== run || !canReplace || outputRevision.current !== revisionBeforeRun ||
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
      if (files.length <= 1) reading = await readPage(file, 0, 1);
      else {
        const completed: OcrPage[] = [];
        const approved: string[] = [];
        let passes = 0;
        setPages([]);
        for (const [index, image] of files.entries()) {
          if (active.current !== run) return;
          try {
            const r = await readPage(image, index, files.length);
            if (active.current !== run) return;
            passes += r.passes;
            const needsReview = !r.text.trim() || (r.confidence !== null && r.confidence < 45);
            completed.push({ name: image.name, text: r.text, needsReview });
            if (needsReview) skipped++;
            else approved.push(r.text.trim());
          } catch {
            if (active.current !== run) return;
            skipped++;
            completed.push({ name: image.name, text: '', needsReview: true });
          }
          setPages([...completed]);
        }
        reading = { text: approved.join('\n\n'), confidence: null, passes };
      }
      if (active.current !== run) return;
      setResult(reading);
      if (!reading.text.trim()) {
        setStatus('No readable text found. Try a sharper or better-lit image, or turn on Reading Assist.');
      } else if (reading.confidence !== null && reading.confidence < 45) {
        setStatus('Low-confidence reading. Check it against the image before using it.');
      } else if (!canReplace || (previewRevision ?? revisionBeforeRun) !== outputRevision.current) {
        setStatus('New reading ready below. Your edits were kept.');
      } else {
        changeText(reading.text);
        autoRevision.current = outputRevision.current;
        setStatus(skipped ? `Reading complete. ${skipped} image(s) need review and were skipped in the combined result.` : 'Reading complete. Review uncertain words against the image.');
        if (prepared) {
          if (prepared.requestedLocal) fallbackAttempt.current = outputRevision.current;
          handedOff = true;
          void finishTranslation(reading.text, prepared);
        }
      }
    } catch (failure) {
      if (active.current !== run) return;
      setError(failure instanceof Error ? failure.message : 'Could not read this image. Try a smaller PNG or JPG.');
      setStatus('');
    } finally {
      if (prepared && !handedOff) {
        prepared.run.abort();
        prepared.job.close();
        if (activeTranslation.current === prepared.run) {
          activeTranslation.current = null;
          setTranslating(false);
          setTranslationStatus('No automatic translation was made. Review the OCR reading first.');
        }
      }
      if (active.current === run) {
        active.current = null;
        setLoading(false);
      }
    }
  }
  async function visionPass() {
    if (!source || visionAbort.current) return;
    const run = new AbortController();
    visionAbort.current = run;
    setStatus('Preparing the browser’s optional on-device handwriting model…');
    setError('');
    setLoading(true);
    try {
      const text = await readWithVision(source, visionCode, wholeImage, run.signal);
      if (!run.signal.aborted) {
        setVision(text);
        setStatus('AI candidate ready. Compare it with the image before copying.');
      }
    } catch (failure) {
      if (!run.signal.aborted) setError(failure instanceof Error ? failure.message : 'The on-device AI model was unavailable.');
    } finally {
      if (visionAbort.current === run) visionAbort.current = null;
      if (!run.signal.aborted) setLoading(false);
    }
  }

  async function copy(value = outputRef.current, box = resultBox, report = setStatus) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      report('Text copied.');
    } catch {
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
  function prepareTranslation(automatic = false, forceLocal = false) {
    if (!translate || activeTranslation.current) return;
    const requestedLocal=(forceLocal || downloadedBanglaEnabled) && location.protocol!=='file:';
    const warm = automatic && !requestedLocal ? warming.current : null;
    if (warm) { warming.current = null; clearTimeout(warm.timer); }
    else releaseWarmup();
    const run = warm?.run ?? new AbortController();
    const localBangla=requestedLocal?createBanglaModel(run.signal,(report)=>{
      if(activeTranslation.current!==run)return;
      if (report.status==='ready') {
        setDownloadedBanglaEnabled(true);
        setBanglaSetup('ready');
        setTranslationStatus('Bangla model ready. Translating on this device…');
      } else setTranslationStatus(`Downloading the optional Bangla model… ${(report.bytes/1024/1024).toFixed(1)} MB received`);
    }):undefined;
    const job = localBangla
      ? prepareLocalTranslation(forceLocal?'auto':modelSource(),chosen.languages,run.signal,localBangla)
      : warm?.job ?? translate(modelSource(), chosen.languages, run.signal);
    activeTranslation.current = run;
    setTranslating(true);
    setTranslationStatus('Preparing on-device translation…');
    return { run, job, requestedLocal, bnRevision: banglaRevision.current, enRevision: englishRevision.current,
      preserveBn: automatic && banglaOrigin === 'Edited', preserveEn: automatic && englishOrigin === 'Edited' };
  }
  async function finishTranslation(sourceText: string, prepared: NonNullable<ReturnType<typeof prepareTranslation>>) {
    const { run, job, bnRevision, enRevision, preserveBn, preserveEn } = prepared;
    const sourceRevision = outputRevision.current;
    const timeout = setTimeout(() => {
      if (activeTranslation.current === run) {
        cancelTranslation();
        setTranslationStatus('On-device translation timed out. Your text was kept.');
      }
    }, prepared.requestedLocal ? 420_000 : 120_000);
    try {
      if (activeTranslation.current !== run) return;
      if (banglaOrigin !== 'Edited' && banglaRevision.current === bnRevision) { setBangla(''); setBanglaOrigin(''); }
      if (englishOrigin !== 'Edited' && englishRevision.current === enRevision) { setEnglish(''); setEnglishOrigin(''); }
      setTranslationStatus('Translating the current text…');
      const { limitation } = await job.translate(sourceText, (target, text, originalLanguage) => {
        if (activeTranslation.current !== run || sourceRevision !== outputRevision.current) return;
        const origin = originalLanguage === target ? 'Original text' : 'AI translated';
        if (target === 'bn' && !preserveBn && banglaRevision.current === bnRevision) { setBangla(text); setBanglaOrigin(origin); }
        if (target === 'en' && !preserveEn && englishRevision.current === enRevision) { setEnglish(text); setEnglishOrigin(origin); }
      });
      if (activeTranslation.current !== run) return;
      if (sourceRevision !== outputRevision.current) {
        setTranslationStatus('The source text changed. Translate again to use the latest edit.');
        return;
      }
      const edited = preserveBn || preserveEn || banglaRevision.current !== bnRevision || englishRevision.current !== enRevision;
      setTranslationStatus(edited ? 'Your manual translation edits were kept.' : limitation ?? 'Translations ready. Review names and unclear words.');
    } catch (failure) {
      if (activeTranslation.current === run) setTranslationStatus(failure instanceof Error ? failure.message : 'Translation was unavailable. Your text was kept.');
    } finally {
      clearTimeout(timeout);
      job.close();
      if (activeTranslation.current === run) {
        activeTranslation.current = null;
        setTranslating(false);
      }
    }
  }
  function combinePages() {
    const text = pages.map(page => page.text.trim()).filter(Boolean).join('\n\n');
    if (!text) return;
    acceptReading(text);
    setStatus('Combined the image text in the order shown. Check any pages marked for review.');
  }
  function acceptReading(text: string) {
    changeText(text);
    startTranslation();
  }
  function startTranslation() {
    if (!outputRef.current.trim()) return;
    const prepared = prepareTranslation();
    if (prepared) void finishTranslation(outputRef.current, prepared);
  }
  function translateWithBanglaDownload() {
    if (!outputRef.current.trim()) return;
    banglaSetupAbort.current?.abort();
    setBanglaSetup('paused');
    const prepared = prepareTranslation(false, true);
    if (prepared) void finishTranslation(outputRef.current, prepared);
  }
  function cancelTranslation() {
    const run = activeTranslation.current;
    activeTranslation.current = null;
    run?.abort();
    setTranslating(false);
    setTranslationStatus('Translation cancelled. Your text was kept.');
  }
  function download() {
    if (!outputRef.current) return;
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
  const showBanglaModelAction = /[A-Za-z]/.test(output) && location.protocol !== 'file:' && !bangla.trim();
  return (
    <section aria-labelledby="ocr-heading" className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      <header className="rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-white to-red-50 p-5 sm:p-8">
        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-red-700">LocalConvert / OCR</p>
        <h1 id="ocr-heading" className="text-3xl font-bold tracking-tight text-slate-950">Image to Text</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-700">Extract text from a photo or scan, edit it, then copy or download it. Choose an image to read the whole page automatically. The two language boxes fill when supported. Images stay on your device. First use may need a language download.</p>
        {!downloadedBanglaEnabled && location.protocol !== 'file:' && (banglaSetup === 'scheduled' || banglaSetup === 'downloading') && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700">
            <p role="status">Preparing offline English → Bangla (~51 MB on first use){banglaBytes ? ` · ${(banglaBytes / 1e6).toFixed(1)} MB received` : ''}. You can extract text now.</p>
            <button type="button" className={button} onClick={stopAutoBangla}>Skip model download</button>
          </div>
        )}
      </header>
      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className={'rounded-xl border border-dashed p-4 text-center ' + (dragging ? 'border-red-600 bg-red-50' : 'border-slate-300 bg-slate-50')}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
            onDrop={(event) => { event.preventDefault(); setDragging(false); releaseWarmup(); choose(event.dataTransfer.files); }}>
            <input ref={fileInput} type="file" multiple hidden accept=".png,.jpg,.jpeg,.webp,.avif,.heic,.heif,.gif,.bmp,.ico,.tif,.tiff,.arw,.nef,.dng,.cr3,image/png,image/jpeg,image/webp,image/avif,image/heic,image/heif,image/gif,image/bmp,image/x-icon,image/tiff"
              onChange={(event) => { choose(event.currentTarget.files); event.currentTarget.value = ''; }} />
            <button type="button" className={button} onClick={openPicker}><ImagePlus aria-hidden="true" size={18} />{source ? 'Replace images' : 'Choose images'}</button>
            <p className="mt-2 break-all text-xs text-slate-600">{batchFiles.length > 1 ? `${batchFiles.length} images, in the order received from your picker` : source ? source.name : 'Choose or drop up to 8 images.'}</p>
          </div>
          {preview && !previewError && <img src={preview} onError={() => setPreviewError(true)} alt="Selected image for text recognition" className="mx-auto max-h-56 w-full rounded-lg bg-slate-50 object-contain" />}
          {previewError && <p className="text-sm text-slate-600">This browser cannot show the preview. You can still try recognition.</p>}
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-slate-900">Language
            <select className={field + ' min-h-11 py-2'} disabled={loading} value={language} onChange={(event) => setLanguage(Number(event.target.value))}>
              {languageChoices.map((choice, index) => <option key={choice.languages.join('+')} value={index}>{choice.label}</option>)}
            </select>
          </label>
          <label className="flex min-h-11 items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            <input type="checkbox" checked={assist} disabled={loading} onChange={(event) => setAssist(event.target.checked)} className="mt-1 h-4 w-4 accent-red-700" />
            <span><strong className="block text-slate-900">Reading Assist (experimental)</strong>Tries a second pass for small, faint or handwritten text. It can misread characters and cannot recover missing detail. Verify the result against your image.</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void start()} disabled={!source || loading} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"><ScanText size={18} aria-hidden="true" />Extract Text</button>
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
              <button type="button" disabled={!output} onClick={() => copy()} className={button}><Copy size={16} aria-hidden="true" />Copy Text</button>
              <button type="button" disabled={!output} onClick={download} className={button}><Download size={16} aria-hidden="true" />Download .txt</button>
            </div>
          </div>
          <textarea id="ocr-editable-text" ref={resultBox} value={output} onChange={(event) => changeText(event.target.value)} placeholder="Extracted text will appear here." className={field + ' block min-h-64 w-full resize-y py-3 leading-relaxed font-bangla'} spellCheck={false} dir="auto" />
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
              <textarea id={`ocr-page-${index}`} value={page.text} onChange={e => {
                const text = e.currentTarget.value;
                setPages(items => items.map((item, i) => i === index ? { ...item, text } : item));
              }} className={field + ' font-bangla min-h-20 w-full resize-y py-2'} dir="auto" readOnly={loading} />
            </div>)}
          </section>}
          <section aria-labelledby="ocr-translate-heading" className="space-y-3 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <h2 id="ocr-translate-heading" className="flex items-center gap-2 text-lg font-bold text-slate-950"><Languages size={18} aria-hidden="true" />Translate</h2>
                <p className="text-sm text-slate-700">Edit and copy either result without changing your OCR text.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!translate || !output.trim() || translating} onClick={startTranslation} className={button}>Translate to Bangla &amp; English</button>
                {translating && <button type="button" onClick={cancelTranslation} className={button}>Cancel translation</button>}
              </div>
            </div>
            <label className="flex max-w-xs flex-col gap-1 text-sm font-medium text-slate-700">
              Translation source
              <select value={translationSource} disabled={loading || translating} onChange={event => setTranslationSource(event.currentTarget.value)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3">
                <option value="ocr">Use OCR language</option>
                <option value="auto">Detect Bangla, Hindi and English text</option>
                {ocrLanguages.map(([code, , label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
            <p className="text-xs leading-relaxed text-slate-600">Translation runs on your device when supported. The retry button also translates your latest edits. Filenames like API.md stay as written.</p>
            <div className="grid min-w-0 items-start gap-3 xl:grid-cols-2">
              <div className="min-w-0 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="ocr-bangla-text" className="font-semibold text-slate-900"><span>বাংলা (Bangla)</span></label>
                  {bangla && banglaOrigin && <span className="rounded-full border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700">{banglaOrigin}</span>}
                  <button type="button" aria-label="Copy Bangla translation" disabled={!bangla} onClick={() => copy(bangla, banglaBox, setTranslationStatus)} className={button}><Copy size={16} aria-hidden="true" />Copy</button>
                </div>
                <div ref={setBnGrammarTarget} />
                <textarea id="ocr-bangla-text" lang="bn" dir="auto" ref={banglaBox} value={bangla} onChange={(event) => { banglaRevision.current += 1; setBangla(event.target.value); setBanglaOrigin('Edited'); }} placeholder={translating ? 'Waiting for translation…' : 'Bangla translation will appear here.'}
                  className={field + ' font-bangla block min-h-32 w-full resize-y py-2'} />
                {showBanglaModelAction && (
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <p id="ocr-bangla-model-help" className="text-sm leading-relaxed text-slate-700">
                      {downloadedBanglaEnabled
                        ? 'Use the on-device model to translate the English text above.'
                        : 'First use downloads about 51 MB. Wi-Fi recommended. Your image and text are not uploaded.'}
                    </p>
                    <button type="button" aria-describedby="ocr-bangla-model-help" disabled={loading || translating}
                      onClick={translateWithBanglaDownload}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-50 sm:w-auto">
                      <Languages size={16} aria-hidden="true" /><span lang="bn" className="font-bangla">বাংলায় অনুবাদ করুন</span>
                    </button>
                  </div>
                )}
                <p role="status" className="text-sm leading-relaxed text-slate-700">{translationStatus}</p>
              </div>
              <div className="min-w-0 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="ocr-english-text" className="font-semibold text-slate-900">English</label>
                  {english && englishOrigin && <span className="rounded-full border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700">{englishOrigin}</span>}
                  <button type="button" aria-label="Copy English translation" disabled={!english} onClick={() => copy(english, englishBox, setTranslationStatus)} className={button}><Copy size={16} aria-hidden="true" />Copy</button>
                </div>
                <div ref={setEnGrammarTarget} />
                <textarea id="ocr-english-text" lang="en" dir="auto" ref={englishBox} value={english} onChange={(event) => { englishRevision.current += 1; setEnglish(event.target.value); setEnglishOrigin('Edited'); }} placeholder={translating ? 'Waiting for translation…' : 'Original or translated English will appear here.'}
                  className={field + ' block min-h-32 w-full resize-y py-2'} />
              </div>
            </div>
            {output.trim() && !bangla.trim() && translationStatus && !translating && (
              <p className="text-xs text-slate-600">Need a cloud alternative? Copy the OCR text yourself, then paste it in <a className="underline" target="_blank" rel="noopener noreferrer" href="https://translate.google.com/?sl=auto&amp;tl=bn&amp;op=translate">Google Translate</a>. LocalConvert does not send your text there.</p>
            )}
            <OcrGrammarReview bnAction={bangla ? bnGrammarTarget : null} enAction={english ? enGrammarTarget : null} english={english || (chosen.languages.length === 1 && chosen.languages[0] === 'eng' ? output : '')} field={field} button={button} />
          </section>
        </div>
      </div>
    </section>
  );
}
