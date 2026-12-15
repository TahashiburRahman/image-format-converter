import { useRef, useState } from 'react';
import { receiptToken, type TransactionReading } from '../utils/transactionReading';

function DisplayCode({ value }: { value: string }) {
  return <code dir="ltr" className="inline-flex max-w-full flex-wrap gap-px font-mono text-sm font-bold">
    {[...value].map((character, index) => <span key={index}
      className={/[0OQ1lIL5S8B2Z9gqVW7T]/.test(character) ? 'rounded bg-amber-200 px-0.5 underline decoration-amber-700 decoration-2 underline-offset-2' : 'px-0.5'}>{character}</span>)}
  </code>;
}

export function TransactionReview({ reading, button, field, onApply }: {
  reading: TransactionReading; button: string; field: string; onApply: (value: string) => boolean;
}) {
  const [value, setValue] = useState(receiptToken(reading.original) ?? '');
  const [checked, setChecked] = useState(false);
  const [message, setMessage] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const candidates = [...new Set([reading.original, reading.alternate, reading.independent].filter((v): v is string => !!v))];
  const valid = /^[A-Za-z0-9]{7,24}$/u.test(value);
  function edit(next: string) { setValue(next); setChecked(false); setMessage(''); }

  return <section aria-label="Receipt ID review" className="min-w-0 space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
    <h2 className="font-bold">Check {reading.kind === 'Transaction ID' ? 'the transaction ID' : 'the reference number'}</h2>
    {reading.zoom && <img src={reading.zoom} alt="Zoomed ID area from the original image" className="block max-h-36 max-w-full rounded bg-white object-contain" />}
    <p>{candidates.length > 1 ? 'The readings differ. Compare both with the image.' :
      reading.alternate === reading.original ? 'Both readings agree, but look-alike characters can still be wrong.' :
        'This is an OCR suggestion, not a verified ID.'} Underlined characters can look alike (0/O, 1/l/I, 5/S, 8/B, 2/Z). Check for missing or extra characters too.</p>
    <div className="flex flex-wrap gap-2">
      {candidates.map((candidate, index) => <button type="button" key={candidate} aria-pressed={value === candidate}
        aria-label={`Use reading ${index + 1}: ${candidate}`} className={button + ' aria-pressed:border-amber-800'} onClick={() => edit(candidate)}>
        <DisplayCode value={candidate} />
      </button>)}
    </div>
    <label className="block font-semibold" htmlFor="checked-receipt-value">Correct ID</label>
    <input id="checked-receipt-value" ref={input} dir="ltr" value={value} onChange={event => edit(event.target.value)}
      autoComplete="off" spellCheck={false} maxLength={24} className={field + ' block min-h-11 w-full font-mono'} />
    <label className="flex min-h-11 items-center gap-2">
      <input type="checkbox" checked={checked} disabled={!valid} onChange={event => { setChecked(event.target.checked); setMessage(''); }} />
      I checked every character against the receipt.
    </label>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!valid || !checked} className={button} onClick={async () => {
        try { await navigator.clipboard.writeText(value); setMessage('Checked ID copied.'); }
        catch { input.current?.focus(); input.current?.select(); setMessage('Checked ID selected. Copy it from the field.'); }
      }}>Copy checked ID</button>
      <button type="button" disabled={!valid || !checked} className={button} onClick={() => {
        setMessage(onApply(value) ? 'Checked ID applied to the editable text.' :
          'No single matching ID in the editor. Edit it directly or use Copy checked ID.');
      }}>Apply checked ID to text</button>
    </div>
    {message && <p role="status">{message}</p>}
  </section>;
}
