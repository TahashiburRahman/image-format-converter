import languages from '../../ocr-languages.json';

type Pair = { sourceLanguage: string; targetLanguage: string };
type TranslatorSession = {
  translate(text: string, options?: { signal?: AbortSignal }): Promise<string>;
  destroy(): void;
};
type TranslatorAPI = { create(pair: Pair & { signal?: AbortSignal }): Promise<TranslatorSession> };
const codes = new Map(languages.map(([ocr,bcp])=>[ocr,bcp]));
const normalize = (code: string) => codes.get(code) ?? code;
const targets = ['bn', 'en'] as const;
type Target = typeof targets[number];
export type TranslationOutput = { bangla?: string; english?: string; originalLanguage?: string; limitation?: string };
export type TranslationJob = { translate(text: string, onField?: (target: Target, value: string, source: string) => void): Promise<TranslationOutput>; close(): void };

const ben = /[\p{Script=Bengali}]/u;
const hin = /[\p{Script=Devanagari}]/u;
const latin = /[\p{Script=Latin}]/u;
const filenames = /\b[\w-]+(?:\.[\w-]+)*\.(?:md|txt|json|ya?ml|html?|css|js|tsx?|py|php|csv|pdf|docx?|xlsx?|pptx?|png|jpe?g|webp|gif|svg|zip)\b/gi;
const filenameOnly = new RegExp('^(?:' + filenames.source + ')$', 'i');
const literals = new RegExp('(' + filenames.source + '|\\[(?:unreadable|illegible|missing)\\])', 'gi');

function scripts(text: string) {
  const prose = text.replace(literals,'');
  return [ben.test(prose) && 'bn', hin.test(prose) && 'hi', latin.test(prose) && 'en'].filter((v): v is string => typeof v === 'string');
}
function scriptRuns(text: string, fallback: string) {
  const words = text.match(/\p{L}[\p{L}\p{M}\u200C\u200D]*|[^\p{L}]+/gu) ?? [];
  const runs: Array<{ source: string; value: string }> = [];
  let opening = '';
  for (const word of words) {
    const source = ben.test(word) ? 'bn' : hin.test(word) ? 'hi' : latin.test(word) ? 'en' : '';
    const last = runs.at(-1);
    if (!source && !last) { opening += word; continue; }
    if (last && (!source || source === last.source)) last.value += word;
    else runs.push({ source, value: opening + word });
    opening = '';
  }
  return runs.length ? runs : [{ source: fallback, value: text }];
}
async function preserveLineStructure(text: string, convert: (value: string) => Promise<string>) {
  const lines = text.split('\n');
  const numbered = lines.some(l => /^\s*[0-9০-৯]+[.):]\s+/.test(l));
  if (lines.length > 80) return convert(text);
  const out: string[] = [];
  for (const line of lines) {
    if (!line.trim()) { out.push(line); continue; }
    const match = numbered && /^(\s*[0-9০-৯]+[.):]\s+)(.+)$/.exec(line);
    const prefix = match ? match[1] : '';
    const body = match ? match[2] : line;
    const parts = body.split(literals);
    const translated: string[] = [];
    for (const [i, part] of parts.entries()) {
      translated.push(!part.trim() || i%2 ? part : await convert(part));
    }
    out.push(prefix + translated.join(''));
  }
  return out.join('\n');
}

type LocalBangla = { translate(text: string): Promise<string>; close(): void };
export function prepareLocalTranslation(sourceLanguage: string, hints: string[], signal: AbortSignal, localBangla?: LocalBangla): TranslationJob {
  const browser = (globalThis as typeof globalThis & { Translator?: TranslatorAPI }).Translator;
  const src = normalize(sourceLanguage);
  const hintLanguages = [...new Set(hints.map(normalize))];
  const sessions = new Map<string, Promise<TranslatorSession | null>>();
  let closed = false;
  function session(source: string, target: Target) {
    const key = source + ':' + target;
    if (!sessions.has(key)) {
      let pending: Promise<TranslatorSession | null>;
      try {
        // Call create directly from the user's click so first-time model downloads can start.
        pending = (browser && !signal.aborted && !closed
          ? browser.create({ sourceLanguage: source, targetLanguage: target, signal })
          : Promise.resolve(null)).catch(() => null);
      } catch { pending = Promise.resolve(null); }
      sessions.set(key, pending);
    }
    return sessions.get(key)!;
  }
  const warm = src === 'auto' && hintLanguages.length > 1 ? hintLanguages : src === 'auto' ? ['en', 'bn'] : [src];
  for (const source of warm) for (const target of targets) if (source !== target && !(localBangla && source==='en' && target==='bn')) void session(source,target);
  return {
    async translate(text, onField) {
      signal.throwIfAborted();
      if (!text.trim() || text.length > 12000) throw new Error('Translate 1–12,000 characters at a time.');
      const detected = scripts(text);
      const selected = src === 'auto' ? detected : [src];
      if (!selected.length) {
        if (text.split('\n').every(line => !line.trim() || filenameOnly.test(line.trim().replace(/^\d+[.):]\s+/,'')) ))
          return { limitation: 'Only filenames were found. They are kept in the original OCR text.' };
        throw new Error('Choose the source language before translating this text.');
      }
      const mixed = src === 'auto' && selected.length > 1;
      const source = mixed ? 'mixed' : selected[0];
      async function convertRun(from: string, target: Target, value: string) {
        const core = value.trim();
        if (from === target || !core || !/\p{L}/u.test(core)) return value;
        let translated: string;
        if (localBangla && from==='en' && target==='bn') {
          translated = (await localBangla.translate(core)).trim();
        } else {
          const engine = await session(from,target);
          signal.throwIfAborted();
          if (!engine) throw new Error('Missing language model');
          translated = (await engine.translate(core, { signal })).trim();
        }
        signal.throwIfAborted();
        if (!translated) throw new Error('Empty translation');
        // A missing/no-op English→Bangla model must not fill the Bangla box
        // with the English source. Exact filenames have already been bypassed.
        if (target === 'bn' && latin.test(core) && !ben.test(translated)) throw new Error('Bangla model did not return Bangla text');
        if (target === 'en' && (ben.test(core) || hin.test(core)) && !latin.test(translated)) throw new Error('English model did not return English text');
        return (value.match(/^\s*/)?.[0] ?? '') + translated + (value.match(/\s*$/)?.[0] ?? '');
      }
      async function convert(target: Target) {
        if (source === target) return text;
        const result = await preserveLineStructure(text, async value => {
          const runs = mixed ? scriptRuns(value,selected[0]) : [{ source, value }];
          const translated: string[] = [];
          for (const run of runs) translated.push(await convertRun(run.source,target,run.value));
          return translated.join('');
        });
        return result.trim() || undefined;
      }
      async function publish(target: Target) {
        const value = await convert(target);
        if (value && !signal.aborted) onField?.(target, value, source);
        return value;
      }
      const [bn, en] = await Promise.allSettled([publish('bn'), publish('en')]);
      signal.throwIfAborted();
      if (localBangla && bn.status==='rejected') throw bn.reason;
      const bangla = bn.status === 'fulfilled' ? bn.value : undefined;
      const english = en.status === 'fulfilled' ? en.value : undefined;
      return {
        originalLanguage: source, bangla, english,
        limitation: !bangla || !english ? (browser
          ? 'A local language model was unavailable or did not produce the requested language. Try again after allowing the first model download.'
          : 'On-device translation is unavailable in this browser. The original OCR text is still available to copy.') : undefined,
      };
    },
    close() {
      if (closed) return;
      closed = true;
      localBangla?.close();
      for (const pending of sessions.values()) void pending.then(value => { try { value?.destroy(); } catch { /* Already destroyed by cancellation. */ } });
    },
  };
}
