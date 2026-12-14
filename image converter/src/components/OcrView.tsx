import { useEffect, useRef, useState } from 'react';
import { OcrGrammarReview } from './OcrGrammarReview';
import ocrLanguages from '../../ocr-languages.json';
import { canUseVisionReading, readWithVision, type OcrCrop } from '../utils/visionReading';
import { Copy, Download, FileText, ImagePlus, ScanText, X } from 'lucide-react';

export type OcrMode = 'standard' | 'assist';
export type OcrResult = { text: string; confidence: number | null; alternative?: string; passes: number };
export type OcrOptions = { languages: string[]; mode: OcrMode; signal: AbortSignal; onProgress: (progress: number, message: string) => void; crop?: OcrCrop; singleLine?: boolean };
type Choice = { label: string; languages: string[] };
export type OcrTranslation = (text: string, options: { sourceLanguage: string; signal: AbortSignal }) => Promise<{ bangla?: string; english?: string; originalLanguage?: string }>;
type Props = { recognize: (file: File, options: OcrOptions) => Promise<OcrResult>; languageChoices?: Choice[]; translate?: OcrTranslation };

const choices: Choice[] = [
  { label: 'English', languages: ['eng'] },
  { label: 'বাংলা (Bengali)', languages: ['ben'] },
  { label: 'বাংলা + English', languages: ['ben', 'eng'] },
  { label: 'हिन्दी (Hindi)', languages: ['hin'] },
  { label: 'हिन्दी + English', languages: ['hin', 'eng'] },
];

export function OcrView({ recognize, languageChoices = choices, translate }: Props) {
  const [source, setSource] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [language, setLanguage] = useState(0);
  const [bangla, setBangla] = useState('');
  const [english, setEnglish] = useState('');
  const [banglaOrigin, setBanglaOrigin] = useState('');
  const [englishOrigin, setEnglishOrigin] = useState('');
  const [translationStatus, setTranslationStatus] = useState('');
  const [translationSource, setTranslationSource] = useState('ocr');
  const [translating, setTranslating] = useState(false);
  const activeTranslation = useRef<AbortController | null>(null);
  const banglaBox = useRef<HTMLTextAreaElement>(null);
  const englishBox = useRef<HTMLTextAreaElement>(null);
  const banglaRevision = useRef(0);
  const englishRevision = useRef(0);
  const [assist, setAssist] = useState(false);
  const [line, setLine] = useState(false);
  const [region, setRegion] = useState({ left: 0, top: 0, right: 100, bottom: 100 });
  const visionBox = useRef<HTMLTextAreaElement>(null);
  const [vision, setVision] = useState<string | null>(null);
  const visionAbort = useRef<AbortController | null>(null);
  const chosen = languageChoices[language] ?? languageChoices[0] ?? choices[0];
  const visionCode = chosen.languages.length === 1 ? chosen.languages[0] : '';
  const crop: OcrCrop = { left: region.left / 100, top: region.top / 100, width: (region.right - region.left) / 100, height: (region.bottom - region.top) / 100 };
  const goodCrop = crop.width >= .01 && crop.height >= .01;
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

  useEffect(() => () => {
    const run = active.current;
    active.current = null;
    run?.abort();
    const translation = activeTranslation.current;
    activeTranslation.current = null;
    translation?.abort();
    visionAbort.current?.abort();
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
    visionAbort.current?.abort();
    visionAbort.current = null;
    setLoading(false);
    setStatus('Cancelled. Your image and text are still here.');
  }
  function choose(file?: File) {
    if (!file) return;
    if (!/\.(png|jpe?g|webp|avif|heic|heif|gif|bmp|ico|tiff?|arw|nef|dng|cr3)$/i.test(file.name) &&
        !/^image\/(png|jpeg|webp|avif|hei[cf]|gif|bmp|x-icon|vnd\.microsoft\.icon|tiff)$/i.test(file.type)) {
      setError('Choose a raster image, such as PNG, JPG or WebP.');
      return;
    }
    active.current?.abort();
    active.current = null;
    setLoading(false);
    setProgress(0);
    setError('');
    setResult(null);
    setVision(null);
    visionAbort.current?.abort();
    setRegion({ left: 0, top: 0, right: 100, bottom: 100 });
    setSource(file);
    setStatus(outputRef.current ? 'New image selected. Your existing text was kept.' : '');
  }
  async function start() {
    if (!source || active.current || !goodCrop) return;
    const selected = languageChoices[language] ?? languageChoices[0] ?? choices[0];
    const run = new AbortController();
    const outputBeforeRun = outputRef.current;
    const revisionBeforeRun = outputRevision.current;
    active.current = run;
    setResult(null);
    setError('');
    setLoading(true);
    setProgress(0);
    setStatus('Preparing text recognition…');
    try {
      const reading = await recognize(source, {
        languages: selected.languages,
        mode: assist ? 'assist' : 'standard',
        signal: run.signal,
        crop,
        singleLine: line,
        onProgress: (p, message) => {
          if (active.current !== run) return;
          setProgress((previous) => Math.max(previous, Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0));
          setStatus((previous) => message || previous);
        },
      });
      if (active.current !== run) return;
      setResult(reading);
      if (!reading.text.trim()) {
        setStatus('No readable text found. Try cropping closer, using better lighting, or turning on Reading Assist.');
      } else if (reading.confidence !== null && reading.confidence < 45) {
        setStatus('Low-confidence reading. Check it against the image before using it.');
      } else if (outputBeforeRun.trim() || revisionBeforeRun !== outputRevision.current) {
        setStatus('New reading ready below. Your existing text was kept.');
      } else {
        changeText(reading.text);
        setStatus('Reading complete. Review uncertain words against the image.');
      }
    } catch (failure) {
      if (active.current !== run) return;
      setError(failure instanceof Error ? failure.message : 'Could not read this image. Try a smaller PNG or JPG.');
      setStatus('');
    } finally {
      if (active.current === run) {
        active.current = null;
        setLoading(false);
      }
    }
  }
  async function visionPass() {
    if (!source || visionAbort.current || !goodCrop) return;
    const run = new AbortController();
    visionAbort.current = run;
    setStatus('Preparing the browser’s optional on-device handwriting model…');
    setError('');
    setLoading(true);
    try {
      const text = await readWithVision(source, visionCode, crop, run.signal);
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
  async function startTranslation() {
    if (!translate || !outputRef.current.trim() || activeTranslation.current) return;
    const sourceText = outputRef.current;
    const bnRevision = banglaRevision.current;
    const enRevision = englishRevision.current;
    const run = new AbortController();
    activeTranslation.current = run;
    setTranslating(true);
    setTranslationStatus('Translating the current text…');
    try {
      const selected = languageChoices[language] ?? languageChoices[0] ?? choices[0];
      const { bangla: translatedBn, english: translatedEn, originalLanguage } = await translate(sourceText, { sourceLanguage: translationSource === 'ocr' ? (selected.languages.length === 1 ? selected.languages[0] : 'auto') : translationSource, signal: run.signal });
      if (activeTranslation.current !== run) return;
      if (sourceText !== outputRef.current) {
        setTranslationStatus('The source text changed. Translate again to use the latest edit.');
        return;
      }
      if (translatedBn?.trim() && banglaRevision.current === bnRevision) { setBangla(translatedBn); setBanglaOrigin(originalLanguage === 'bn' ? 'Original text' : 'AI translated'); }
      if (translatedEn?.trim() && englishRevision.current === enRevision) { setEnglish(translatedEn); setEnglishOrigin(originalLanguage === 'en' ? 'Original text' : 'AI translated'); }
      const edited = banglaRevision.current !== bnRevision || englishRevision.current !== enRevision;
      setTranslationStatus(edited ? 'Your edits made during translation were kept.' : translatedBn?.trim() && translatedEn?.trim() ? 'Translations ready. Review names and unclear words.' : translatedBn?.trim() || translatedEn?.trim() ? 'Only one translation was available. Any existing text in the other box was kept.' : 'No translations were returned. Your text was kept.');
    } catch (failure) {
      if (activeTranslation.current === run) setTranslationStatus(failure instanceof Error ? failure.message : 'Translation was unavailable. Your text was kept.');
    } finally {
      if (activeTranslation.current === run) {
        activeTranslation.current = null;
        setTranslating(false);
      }
    }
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
  return (
    <section aria-labelledby="ocr-heading" className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      <header className="rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-white to-red-50 p-5 sm:p-8">
        <p className="mb-2 text-xs font-bold uppercase tracking-widest text-red-700">LocalConvert / OCR</p>
        <h1 id="ocr-heading" className="text-3xl font-bold tracking-tight text-slate-950">Image to Text</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-700">Extract text from a photo or scan, edit it, then copy or download it. Images stay on your device. The first use of a language may need an internet connection.</p>
      </header>
      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className={'rounded-xl border border-dashed p-4 text-center ' + (dragging ? 'border-red-600 bg-red-50' : 'border-slate-300 bg-slate-50')}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
            onDrop={(event) => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files[0]); }}>
            <input ref={fileInput} type="file" hidden accept=".png,.jpg,.jpeg,.webp,.avif,.heic,.heif,.gif,.bmp,.ico,.tif,.tiff,.arw,.nef,.dng,.cr3,image/png,image/jpeg,image/webp,image/avif,image/heic,image/heif,image/gif,image/bmp,image/x-icon,image/tiff"
              onChange={(event) => { choose(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
            <button type="button" className={button} onClick={() => fileInput.current?.click()}><ImagePlus aria-hidden="true" size={18} />{source ? 'Replace image' : 'Choose image'}</button>
            <p className="mt-2 break-all text-xs text-slate-600">{source ? source.name : 'Or drop an image here.'}</p>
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
          {source && <details className="rounded-lg border border-slate-200 p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Focus on a small area or line</summary>
            <p className="my-2 text-xs text-slate-600">Enter the crop edges from 0–100% of the image. For small or faint text, crop around one line, select One text line, then append the reading to keep the rest.</p>
            <div className="grid grid-cols-2 gap-2">
              {(['left', 'top', 'right', 'bottom'] as const).map(edge => (
                <label key={edge} className="capitalize">{edge} (%)
                  <input type="number" min={0} max={100} step={1} value={region[edge]} disabled={loading}
                    onChange={event => setRegion({ ...region, [edge]: Math.max(0, Math.min(100, Number(event.target.value))) })}
                    className="block h-10 w-full rounded-md border border-slate-300 px-2" />
                </label>
              ))}
            </div>
            {!goodCrop && <p role="alert" className="mt-2 text-xs text-red-800">Right must be after Left, and Bottom after Top.</p>}
            <label className="mt-3 flex items-center gap-2"><input type="checkbox" checked={line} disabled={loading} onChange={event => setLine(event.target.checked)} /> One text line</label>
          </details>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={start} disabled={!source || loading || !goodCrop} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"><ScanText size={18} aria-hidden="true" />Extract Text</button>
            {canUseVisionReading(visionCode) && <button type="button" disabled={!source || loading || !goodCrop} onClick={visionPass} className={button}>AI handwriting pass</button>}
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
              <p>{typeof confidence === 'number' && Number.isFinite(confidence) ? 'OCR confidence: ' + Math.round(confidence) + '%. ' : ''}Confidence describes text OCR found, not how much it found. Check small text and missing lines against the image. If needed, crop around the missing line and retry.</p>
              {result.text.trim() && result.text !== output &&
                <details><summary className="cursor-pointer font-semibold">View extracted reading</summary>
                  <pre dir="auto" className="my-2 max-h-44 overflow-auto whitespace-pre-wrap break-words font-sans">{result.text}</pre>
                  <div className="flex flex-wrap gap-2">
                    {output.trim() && <button type="button" onClick={() => { changeText(outputRef.current.trimEnd() + '\n' + result.text); setResult({ ...result, text: '' }); }} className={button}>Append reading</button>}
                    <button type="button" onClick={() => changeText(result.text)} className={button}>{output.trim() ? 'Replace editor with this reading' : 'Use extracted reading'}</button>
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
          <section aria-labelledby="ocr-translate-heading" className="space-y-3 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="ocr-translate-heading" className="font-bold text-slate-950">Translate</h2>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!translate || !output.trim() || translating} onClick={startTranslation} className={button}>Translate to Bangla &amp; English</button>
                {translating && <button type="button" onClick={cancelTranslation} className={button}>Cancel translation</button>}
              </div>
            </div>
            <label className="flex max-w-xs flex-col gap-1 text-sm font-medium text-slate-700">
              Translation source
              <select value={translationSource} onChange={event => setTranslationSource(event.currentTarget.value)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3">
                <option value="ocr">Use OCR language</option>
                <option value="auto">Detect Bengali or Hindi script</option>
                {ocrLanguages.map(([code, , label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
            <p className="text-xs leading-relaxed text-slate-600">Translation uses compatible browsers’ on-device language models, which may require a download. Language pairs vary. Your text is not uploaded.{!translate && ' Automatic translation is not available here.'}</p>
            <div className="grid min-w-0 gap-3 xl:grid-cols-2">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="ocr-bangla-text" className="font-semibold text-slate-900"><span>বাংলা (Bangla)</span></label>
                  {bangla && banglaOrigin && <span className="text-xs text-slate-600">{banglaOrigin}</span>}
                  <button type="button" aria-label="Copy Bangla translation" disabled={!bangla} onClick={() => copy(bangla, banglaBox, setTranslationStatus)} className={button}><Copy size={16} aria-hidden="true" />Copy</button>
                </div>
                <textarea id="ocr-bangla-text" lang="bn" dir="auto" ref={banglaBox} value={bangla} onChange={(event) => { banglaRevision.current += 1; setBangla(event.target.value); setBanglaOrigin('Edited'); }} className={field + ' font-bangla min-h-32 w-full resize-y py-2'} />
              </div>
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="ocr-english-text" className="font-semibold text-slate-900">English</label>
                  {english && englishOrigin && <span className="text-xs text-slate-600">{englishOrigin}</span>}
                  <button type="button" aria-label="Copy English translation" disabled={!english} onClick={() => copy(english, englishBox, setTranslationStatus)} className={button}><Copy size={16} aria-hidden="true" />Copy</button>
                </div>
                <textarea id="ocr-english-text" lang="en" dir="auto" ref={englishBox} value={english} onChange={(event) => { englishRevision.current += 1; setEnglish(event.target.value); setEnglishOrigin('Edited'); }} className={field + ' min-h-32 w-full resize-y py-2'} />
              </div>
            </div>
            <p role="status" className="min-h-5 text-sm text-slate-700">{translationStatus}</p>
            <OcrGrammarReview english={english || (chosen.languages.length === 1 && chosen.languages[0] === 'eng' ? output : '')} field={field} button={button} />
          </section>
        </div>
      </div>
    </section>
  );
}
