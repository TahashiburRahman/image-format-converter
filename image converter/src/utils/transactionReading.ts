export type ReceiptBox = { x0: number; y0: number; x1: number; y1: number };
type Word = { text: string; confidence: number; bbox: ReceiptBox };
export type TransactionReading = {
  kind: 'Transaction ID' | 'Reference number';
  original: string;
  alternate?: string;
  independent?: string;
  zoom?: string;
};
const transactionLabel = /^(?:(?:transact[il1]on|transaction|trx|txn|tx)(?:id|number|no)|(?:ট্রা?ন?জে?ক?শ[নণ]|ট্রা?ন?জা?ক?শ[নণ]|ট্রানজেকসন)আই[ডড়দ][িী])$/u;
const referenceLabel = /^(?:ref(?:erence)?(?:number|no|id)|রেফারেন্স(?:নম্বর|নং|আইডি))$/u;
const label = (raw: string) => {
  const text = raw.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, '');
  return transactionLabel.test(text) ? 'Transaction ID' : referenceLabel.test(text) ? 'Reference number' : null;
};
export function receiptToken(raw: string): string | null {
  const text = raw.trim().replace(/^[([{:*#]+|[)\]}:*,;•.]+$/gu, '');
  if (!/^[A-Za-z0-9]{7,24}$/u.test(text) || !/\d/u.test(text) ||
    /^01\d{9}$/u.test(text) || /^(?:19|20)\d{6}$/u.test(text)) return null;
  return text;
}
export function locateTransaction(lines: Word[][]) {
  const words = lines.flat();
  if (words.length > 1600) return null;
  const candidates: Array<{ kind: TransactionReading['kind']; original: string; box: ReceiptBox; rank: number }> = [];
  const regions = lines.flatMap(row => row.flatMap((word, index) => {
    const result = [word];
    const following = row[index + 1];
    const h = word.bbox.y1 - word.bbox.y0;
    if (following && h > 0 && following.bbox.x0 >= word.bbox.x1 &&
      following.bbox.x0 - word.bbox.x1 < h * 1.1 &&
      Math.abs(following.bbox.y1 - word.bbox.y1) < h * .5 &&
      word.text.length >= 4 && /^[A-Za-z0-9\]$#]+$/u.test(following.text) && following.text.length <= 4) {
      const bbox = { x0: word.bbox.x0, x1: following.bbox.x1,
        y0: Math.min(word.bbox.y0, following.bbox.y0), y1: Math.max(word.bbox.y1, following.bbox.y1) };
      result.push({ text: word.text + ' ' + following.text, bbox, confidence: word.confidence });
    }
    return result;
  }));
  for (const row of lines) {
    for (let start = 0; start < row.length; start++) {
      for (let end = start + 1; end <= Math.min(start + 4, row.length); end++) {
        const group = row.slice(start, end);
        const kind = label(group.map(word => word.text).join(' '));
        if (!kind) continue;
        const boxes = group.map(word => word.bbox);
        const x0 = Math.min(...boxes.map(b => b.x0)), x1 = Math.max(...boxes.map(b => b.x1));
        const y0 = Math.min(...boxes.map(b => b.y0)), y1 = Math.max(...boxes.map(b => b.y1));
        const h = Math.max(1, y1 - y0);
        for (const word of regions) {
          const box = word.bbox;
          const overlap = Math.min(y1, box.y1) - Math.max(y0, box.y0);
          const right = overlap >= Math.min(h, Math.max(1, box.y1 - box.y0)) * .53 &&
            box.x0 >= x1 - h * .2 && box.x0 - x1 <= h * 32;
          const below = box.y0 >= y1 - h * .1 && box.y0 - y1 <= h * 3 &&
            box.x0 >= x0 - h && box.x0 <= x1 + h * .7;
          if (!right && !below) continue;
          const original = word.text.trim();
          const value = receiptToken(original);
          if (value && /^\d+$/u.test(value) && (value.length < 8 || (below && box.y0 - y1 > h * 1.6))) continue;
          // A localized value may have split boxes, wrong script, or very low
          // confidence. Use its geometry for the zoom, not as a confirmed ID.
          const glyphs = original.match(/[\p{L}\p{N}\p{M}]/gu)?.length ?? 0;
          if (!value && (original.length < 7 || original.length > 30 || glyphs < Math.max(6, original.length * .65) ||
            /^\d{1,3}(?:,\d{3})*(?:\.\d{2})$/u.test(original) ||
            box.x1 - box.x0 < h * 2.3 || group.includes(word) ||
            /^01\d{9}$|^(?:19|20)\d{6}$/u.test(original) || (!right && !/[0-9]/u.test(original)))) continue;
          const distance = right ? Math.max(0, box.x0 - x1) / h * .065 :
            1.25 + (box.y0 - y1) / h * .40 + Math.abs(box.x0 - x0) / h * .18;
          const splits = original.includes(' ');
          const rank = (kind === 'Transaction ID' ? 10 : 0) - distance +
            Math.min(95, word.confidence) * .010 + (value ? .85 : 0) - (splits ? .10 : 0);
          candidates.push({ kind, original: value ?? original, box, rank });
        }
      }
    }
  }
  const [best, next] = [...new Map(candidates.sort((a, b) => a.rank - b.rank).map(item => [item.kind + item.original, item])).values()]
    .sort((a, b) => b.rank - a.rank);
  // Don't present one of multiple equally plausible labeled IDs as the answer.
  if (!best) return null;
  if (!next || best.rank - next.rank >= .55) return best;
  // The same poorly segmented field can yield a prefix and a longer box.
  // Prefer the complete region; do not merge genuinely separate matches.
  if (best.kind === next.kind && Math.abs(best.box.y1 - next.box.y1) <= 4 &&
    Math.abs(best.box.x0 - next.box.x0) <= 2 &&
    (best.original.startsWith(next.original) || next.original.startsWith(best.original))) {
    return best.box.x1 >= next.box.x1 ? best : next;
  }
  return null;
}
