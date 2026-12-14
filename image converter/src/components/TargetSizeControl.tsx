import { useState } from 'react';
import { MAX_TARGET_KB, MIN_TARGET_KB, normalizeTargetKb } from '../utils/formatters';

export function TargetSizeControl({ id, value, onChange }: {
  id: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor={id} className="text-xs font-medium text-slate-600">Max per image (KB)</label>
      <input id={id} type="number" min={MIN_TARGET_KB} max={MAX_TARGET_KB} step={1}
        value={draft ?? value}
        onChange={(e) => {
          const next = e.currentTarget.value;
          setDraft(next);
          const kb = Number(next);
          if (Number.isInteger(kb) && kb >= MIN_TARGET_KB && kb <= MAX_TARGET_KB) onChange(kb);
        }}
        onBlur={() => {
          if (draft !== null && draft !== '') onChange(normalizeTargetKb(Number(draft)));
          setDraft(null);
        }}
        className="h-9 w-24 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm" />
      <div className="flex flex-wrap items-center gap-1.5">
        {[50, 100, 250, 500, 1000, 2000, MAX_TARGET_KB].map((kb) => (
          <button key={kb} type="button" aria-pressed={value === kb} onClick={() => { setDraft(null); onChange(kb); }}
            className={`h-8 rounded-md border px-2.5 font-mono text-xs ${value === kb ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
            {kb >= 1000 ? `${kb / 1000} MB` : `${kb} KB`}
          </button>
        ))}
      </div>
    </div>
  );
}

export function DimensionsSizeLimit({ id, enabled, value, supported, onToggle, onChange }: {
  id: string;
  enabled: boolean;
  value: number;
  supported: boolean;
  onToggle: (enabled: boolean) => void;
  onChange: (value: number) => void;
}) {
  return (
    <div className="min-w-0 space-y-2 rounded-lg border border-slate-200 bg-white p-3">
      <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
        <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)}
          className="h-4 w-4 accent-red-700" />
        Limit file size too
      </label>
      {enabled && <>
        {supported ? <TargetSizeControl id={id} value={value} onChange={onChange} /> :
          <p role="status" className="text-xs text-amber-800">Choose JPG, PNG, WebP, AVIF, or HEIC to combine Dimensions with a size limit.</p>}
        <p className="text-xs text-slate-600">Use Pad for exact dimensions without cropping. If the file cannot fit, it won’t be saved at a smaller size.</p>
      </>}
    </div>
  );
}
