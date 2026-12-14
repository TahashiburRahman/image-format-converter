import { useEffect, useRef, useState } from 'react';
import { canSuggestGrammar, suggestGrammar, translateGrammarToBangla } from '../utils/grammarSuggestion';

export function OcrGrammarReview({ english, field, button }: { english: string; field: string; button: string }) {
  const [proposal, setProposal] = useState('');
  const [hasProposal, setHasProposal] = useState(false);
  const [bangla, setBangla] = useState('');
  const [hasBangla, setHasBangla] = useState(false);
  const [source, setSource] = useState('');
  const [banglaSource, setBanglaSource] = useState('');
  const [edited, setEdited] = useState(false);
  const [banglaEdited, setBanglaEdited] = useState(false);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const enBox = useRef<HTMLTextAreaElement>(null);
  const bnBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => { active.current?.abort(); active.current = null; }, []);

  function stop() {
    active.current?.abort();
    active.current = null;
    setBusy(false);
    setStatus('Cancelled. Your text was kept.');
  }
  async function run(kind: 'grammar' | 'bangla') {
    if (active.current) return;
    const value = kind === 'grammar' ? english : proposal;
    if (!value.trim()) return;
    const controller = new AbortController();
    active.current = controller;
    const timer = setTimeout(() => controller.abort(new Error('The on-device model timed out. Your text was kept.')), 120_000);
    setBusy(true);
    setStatus(kind === 'grammar' ? 'Checking English grammar…' : 'Translating the suggestion to Bangla…');
    try {
      if (kind === 'grammar') {
        const revised = await suggestGrammar(value, controller.signal);
        if (active.current !== controller) return;
        if (revised === value.trim()) { setStatus('AI did not suggest a grammar change. Existing text was kept.'); return; }
        setSource(value);
        setProposal(revised);
        setHasProposal(true);
        setEdited(false);
        setStatus('English suggestion ready. Compare it with the image before using it.');
      } else {
        const translated = await translateGrammarToBangla(value, controller.signal);
        if (active.current !== controller) return;
        setBanglaSource(value);
        setBangla(translated);
        setHasBangla(true);
        setBanglaEdited(false);
        setStatus('Bangla suggestion ready. Check it against the source.');
      }
    } catch (error) {
      if (active.current === controller) setStatus(error instanceof Error ? error.message : 'The local model was unavailable.');
    } finally {
      clearTimeout(timer);
      if (active.current === controller) { active.current = null; setBusy(false); }
    }
  }
  async function copy(box: HTMLTextAreaElement | null) {
    if (!box?.value) return;
    try { await navigator.clipboard.writeText(box.value); setStatus('Text copied.'); }
    catch { box.focus(); box.select(); setStatus('Text selected. Use your device’s Copy command.'); }
  }

  return (
    <section aria-labelledby="ocr-grammar-title" className="space-y-2 border-t border-slate-200 pt-3">
      <h3 id="ocr-grammar-title" className="font-semibold text-slate-900">AI grammar suggestions</h3>
      <p className="text-xs text-slate-600">Uses the English text above. Review any changes before copying. Bangla is translated from the English suggestion. These tools cannot recover missing handwriting and never replace your original OCR or translation boxes.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={!canSuggestGrammar() || !english.trim() || busy} onClick={() => void run('grammar')}>Suggest English grammar</button>
        {busy && <button type="button" className={button} onClick={stop}>Cancel suggestion</button>}
      </div>
      {!canSuggestGrammar() && <p className="text-xs text-slate-600">AI grammar suggestions are unavailable in this browser. You can still edit and copy each result.</p>}
      {hasProposal && <div className="space-y-2">
        {source !== english && <p className="text-xs text-amber-900">This suggestion was made from an earlier version of the English text.</p>}
        <label htmlFor="ocr-grammar-en" className="text-sm font-semibold">English suggestion · {edited ? 'Edited' : 'AI suggested'}</label>
        <textarea id="ocr-grammar-en" ref={enBox} value={proposal} onChange={e => { setEdited(true); setProposal(e.target.value); }}
          className={field + ' min-h-24 w-full resize-y py-2'} lang="en" readOnly={busy} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => void copy(enBox.current)}>Copy English suggestion</button>
          <button type="button" className={button} disabled={!proposal.trim() || busy} onClick={() => void run('bangla')}>Translate suggestion to Bangla</button>
        </div>
      </div>}
      {hasBangla && <div className="space-y-2">
        {banglaSource !== proposal && <p className="text-xs text-amber-900">This suggestion was translated from an earlier English draft.</p>}
        <label htmlFor="ocr-grammar-bn" className="text-sm font-semibold">Bangla suggestion · {banglaEdited ? 'Edited' : 'AI translated'}</label>
        <textarea id="ocr-grammar-bn" ref={bnBox} value={bangla} onChange={e => { setBanglaEdited(true); setBangla(e.target.value); }}
          className={field + ' font-bangla min-h-24 w-full resize-y py-2'} lang="bn" readOnly={busy} />
        <button type="button" className={button} onClick={() => void copy(bnBox.current)}>Copy Bangla suggestion</button>
      </div>}
      <p role="status" className="text-sm text-slate-700">{status}</p>
    </section>
  );
}
