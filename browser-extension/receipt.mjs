const LABELS = {
  transaction: /^(?:(?:transaction|transact[il1]on|trx|txn|tx)(?:id|number|no)|(?:ট্রা?ন?জে?ক?শ[নণ]|ট্রা?ন?জা?ক?শ[নণ]|ট্রানজেকসন)আই[ডড়দ][িী])$/u,
  reference: /^(?:reference(?:number|no|id)|ref(?:number|no|id)|রেফারেন্স(?:নম্বর|নং|আইডি))$/u,
};
const tidy = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, '');
const confidence = word => Number.isFinite(word.confidence) ? word.confidence : 75;
const height = box => Math.max(1, box.y1 - box.y0);

const confusableGroups = [
  ['0', 'O', 'Q'], ['1', 'I', 'l', 'L'],
  ['5', 'S', '8', 'B'], ['2', 'Z'], ['9', 'g', 'q'], ['V', 'W'], ['7', 'T'],
];
const glyphNames = {0:'zero', O:'uppercase O', 1:'one', l:'lowercase l', I:'uppercase I', L:'uppercase L'};

export function receiptIdReadings(...readings) {
  return [...new Set(readings.filter(text => typeof text === 'string' &&
    /^[A-Za-z0-9]{7,20}$/.test(text) && /\d/u.test(text)))];
}

export function idCharacterChecks(readings) {
  const first = readings[0] ?? '';
  const comparable = readings.filter(value => value.length === first.length);
  return [...first].flatMap((character, i) => {
    const observed = [...new Set(comparable.map(value => value[i]))];
    const possibilities = observed.length > 1 ? observed : confusableGroups.find(group => group.includes(character));
    return possibilities ? [{ position: i + 1, possibilities, names: possibilities.map(value => glyphNames[value] ?? value) }] : [];
  });
}

function identify(token) {
  const text = token.trim().replace(/^[([{:*#]+|[)\]}:*,;•]+$/gu, '');
  if (!/^[A-Za-z0-9]{7,20}$/.test(text) || !/\d/.test(text)) return null;
  // Don't relabel a Bangladeshi phone number or a date-like number as an ID.
  if (/^01\d{9}$/.test(text) || /^(?:19|20)\d{6}$/.test(text)) return null;
  return text;
}
function boxOf(words) {
  return {x0:Math.min(...words.map(w=>w.bbox.x0)), x1:Math.max(...words.map(w=>w.bbox.x1)),
    y0:Math.min(...words.map(w=>w.bbox.y0)), y1:Math.max(...words.map(w=>w.bbox.y1))};
}
function labelType(text) {
  const n = tidy(text);
  return Object.keys(LABELS).find(type => LABELS[type].test(n));
}
export function findTransaction(lines) {
  const usable = lines.map(row=>row.filter(w=>w?.bbox && typeof w.text === 'string'));
  const words = usable.flat();
  const anchors = [];
  for (const row of usable) {
    for (let start=0; start<row.length; start++) {
      for (let end=start+1; end<=Math.min(row.length,start+4); end++) {
        const group = row.slice(start,end);
        const kind = labelType(group.map(w=>w.text).join(' '));
        if (kind) anchors.push({kind, box:boxOf(group)});
      }
    }
  }
  const possible = [];
  for (const {kind, box} of anchors) {
    const h = height(box);
    for (const word of words) {
      const value = identify(word.text);
      if (!value || confidence(word) < 20) continue;
      const b = word.bbox;
      const overlaps = Math.max(0, Math.min(box.y1,b.y1)-Math.max(box.y0,b.y0));
      const right = overlaps >= Math.min(h,height(b))*.50 && b.x0 >= box.x1-h*.25;
      const below = b.y0 >= box.y1-h*.1 && b.y0-box.y1 <= h*4 &&
        b.x0 >= box.x0-h && b.x0 <= box.x1+h*.65;
      if (!right && !below) continue;
      // A numeric reference is possible, but only accept it close to the label.
      if (/^\d+$/.test(value) && (value.length < 8 || (below && b.y0-box.y1>h*1.6))) continue;
      const distance = right ? Math.max(0,b.x0-box.x1)/h*.05 :
        1.25 + (b.y0-box.y1)/h*.35 + Math.abs(b.x0-box.x0)/h*.15;
      possible.push({kind,value,score:10-distance+(confidence(word)-90)*.018,confidence:confidence(word),bbox:b});
    }
  }
  const best = kind => {
    const byValue = new Map();
    for (const item of possible.filter(item=>item.kind===kind)) {
      if (!byValue.has(item.value) || byValue.get(item.value).score < item.score) byValue.set(item.value,item);
    }
    return [...byValue.values()].sort((a,b)=>b.score-a.score);
  };
  for (const kind of ['transaction','reference']) {
    const list = best(kind);
    if (!list.length) continue;
    if (list[1] && list[0].score-list[1].score < .60) return {ambiguous:true,candidate:null};
    const top = list[0];
    return top.confidence < 55 ?
      {ambiguous:false,candidate:null,review:top} : {ambiguous:false,candidate:top};
  }
  return {ambiguous:false,candidate:null};
}

export function receiptLines(text) {
  return text.split(/\r?\n/u).map(line=>line.trim().replace(/[\t ]+/gu,' ')).filter(Boolean);
}

const receiptFields = [
  ['Receipt ID fields', /^(?:(?:transaction|trx|txn|tx)\s*(?:id|no\.?|number)|ref(?:erence)?\s*(?:id|no\.?|number)|ট্রা?ন?জ[ো]ক?শ[নণ]\s*(?:আই[ডড়দ][িী]|নম্বর|নং)|রেফারেন্স(?:\s*(?:নম্বর|নং|আইডি))?)(?=$|[\s:#।])/iu],
  ['Date / time', /^(?:(?:transaction\s+)?(?:date(?:\s*(?:&|and)\s*time)?|time)|তারিখ(?:\s*ও\s*সম(?:য়|য়))?|সময়|সময়)(?=$|[\s:।])/iu],
  ['Fees / charges', /^(?:(?:transaction|service)\s+fees?|fees?|charges?|commission|সার্ভিস\s*চার্জ|চার্জ|ফি|খরচ|কমিশন)(?=$|[\s:।])/iu],
  ['Amount / balance', /^(?:(?:transfer|paid|payment|transaction|total|received)\s+(?:amount|debit|credit)|amount|total|balance|(?:টাকার\s*)?পরিমাণ|মোট(?:\s*টাকা)?|সর্বমোট|ব্যালেন্স|অবশিষ্ট)(?=$|[\s:।])/iu],
  ['Account / contact', /^(?:(?:from|to)\s+(?:account|mobile|number)|account(?:\s*(?:no\.?|number))?|recipient|sender|customer|mobile(?:\s*(?:no\.?|number))?|প্রাপক|প্রেরক|গ্রাহক|মোবাইল(?:\s*নম্বর)?|অ্যাকাউন্ট|একাউন্ট)(?=$|[\s:।])/iu],
  ['Status', /^(?:status|transaction\s+status|স্ট্যাটাস|অবস্থা)(?=$|[\s:।])/iu],
];

function matchField(line) {
  // NFC for matching only. Draft values always use the original text.
  const comparable = line.normalize('NFC');
  for (const [label, pattern] of receiptFields) {
    const match = pattern.exec(comparable);
    if (match) return { label, onlyLabel: /^\s*[:#।]?\s*$/u.test(comparable.slice(match[0].length)) };
  }
  return null;
}

function validContinuation(section, line) {
  if (section === 'Receipt ID fields') {
    return !!identify(line) || line === '[unconfirmed ID omitted]';
  }
  if (section === 'Amount / balance' || section === 'Fees / charges') {
    return /^(?:(?:BDT|TK|৳)\s*)?[+\-]?[\p{Nd},]+(?:\.[\p{Nd}]{1,2})?(?:\s*(?:BDT|TK|৳|টাকা))?$/iu.test(line);
  }
  if (section === 'Date / time') {
    return /^(?:\p{Nd}{1,4}[-/.]\p{Nd}{1,2}[-/.]\p{Nd}{1,4}|\p{Nd}{1,2}:[\p{Nd}]{2}(?::[\p{Nd}]{2})?)(?:[\s,]+[\p{L}\p{M}\p{Nd}:/.\- ]+)?$/u.test(line);
  }
  return false;
}

function partitionReceipt(lines) {
  const sections = new Map(receiptFields.map(([heading])=>[heading,[]]));
  const other = [];
  for (let i=0;i<lines.length;i++) {
    const line=lines[i], field=matchField(line);
    if (!field) { other.push(line); continue; }
    sections.get(field.label).push(line);
    // Do not move an unrelated line into a labeled section. Join only the
    // next line, only for a label without a value, and only for that type.
    if (field.onlyLabel && lines[i+1] && !matchField(lines[i+1]) && validContinuation(field.label,lines[i+1])) {
      sections.get(field.label).push(lines[++i]);
    }
  }
  return {sections,other};
}

export function otherReceiptLines(lines) {
  return partitionReceipt(lines).other;
}

export function arrangedDraft(lines, id, order) {
  const {sections,other} = partitionReceipt(lines);
  const originalOther = Array.isArray(order) && order.length === other.length &&
    new Set(order).size === other.length && order.every(i=>Number.isInteger(i)&&i>=0&&i<other.length)
    ? order.map(i=>other[i]) : other;
  const heading = id ? `ID / reference (review): ${id}` : 'ID / reference: not confirmed';
  return [heading, ...[...sections].flatMap(([name,values])=> values.length ? ['',name,...values] : []),
    ...(originalOther.length ? ['', 'Other receipt text', ...originalOther] : [])].join('\n');
}

export function protectReceiptIdText(rawText, observed, checkedId) {
  const values = new Set(observed.filter(value=>value && value!==checkedId));
  const token = /(?<![\p{L}\p{N}])[A-Za-z0-9]{7,24}(?![\p{L}\p{N}])/gu;
  const lines = rawText.split(/\r?\n/u);
  for (let i=0;i<lines.length;i++) {
    const field = matchField(lines[i]);
    const mayBeId = field?.label === 'Receipt ID fields' ||
      (i > 0 && matchField(lines[i-1])?.label === 'Receipt ID fields' && matchField(lines[i-1])?.onlyLabel && validContinuation('Receipt ID fields',lines[i].trim()));
    lines[i] = lines[i].replace(token, value => values.has(value) || (mayBeId && value !== checkedId && identify(value))
      ? '[unconfirmed ID omitted]' : value);
  }
  return lines.join('\n');
}

export function validatedOrder(output, length) {
  try {
    const value = JSON.parse(output);
    if (Array.isArray(value) && value.length === length && new Set(value).size === length &&
        value.every(i=>Number.isInteger(i)&&i>=0&&i<length)) return value;
  } catch {}
  return null;
}
