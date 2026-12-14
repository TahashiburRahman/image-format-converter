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

function detectScript(text: string) {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[A-Za-z]/.test(text)) return 'en';
}
function preserveLineStructure(text: string, convert: (value: string) => Promise<string>) {
  const lines = text.split('\n');
  const numbered = lines.filter(l => /^\s*\d+[.):]\s+/.test(l)).length;
  if (numbered < 2 || lines.length > 60) return convert(text);
  return (async () => {
    const out: string[] = [];
    for (const line of lines) {
      const match = /^(\s*\d+[.):]\s+)(.+)$/.exec(line);
      if (!line.trim()) out.push(line);
      else if (!match) out.push(await convert(line));
      else {
        const [, prefix, body] = match;
        // Keep literal filenames intact and translate only visible list labels.
        out.push(prefix + (/^[\w.-]+\.[A-Za-z0-9]{1,8}$/.test(body) ? body : await convert(body)));
      }
    }
    return out.join('\n');
  })();
}

export function prepareLocalTranslation(sourceLanguage: string, hints: string[], signal: AbortSignal): TranslationJob {
  const browser = (globalThis as typeof globalThis & { Translator?: TranslatorAPI }).Translator;
  const src = normalize(sourceLanguage);
  const planned = src === 'auto' ? [...new Set(hints.map(normalize))] : [src];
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
  for (const source of planned) for (const target of targets) if (source !== target) void session(source,target);
  return {
    async translate(text, onField) {
      signal.throwIfAborted();
      if (!text.trim() || text.length > 12000) throw new Error('Translate 1–12,000 characters at a time.');
      const detected = detectScript(text);
      // Latin-only readings from Bangla+English and Hindi+English OCR are English.
      // Do not assume arbitrary Latin-script OCR catalogs are English.
      const source = src !== 'auto' ? src : detected && planned.includes(detected) ? detected : undefined;
      if (!source) throw new Error('Choose the source language before translating this text.');
      async function convert(target: Target) {
        if (source === target) return text;
        const engine = await session(source!,target);
        signal.throwIfAborted();
        if (!engine) return undefined;
        const result = await preserveLineStructure(text, value => {
          signal.throwIfAborted();
          return engine.translate(value, { signal });
        });
        return result.trim() || undefined;
      }
      async function publish(target: Target) {
        const value = await convert(target);
        if (value && !signal.aborted) onField?.(target, value, source!);
        return value;
      }
      const [bn, en] = await Promise.allSettled([publish('bn'), publish('en')]);
      signal.throwIfAborted();
      const bangla = bn.status === 'fulfilled' ? bn.value : undefined;
      const english = en.status === 'fulfilled' ? en.value : undefined;
      return {
        originalLanguage: source, bangla, english,
        limitation: !bangla || !english ? (browser
          ? 'A language model was unavailable. Try Translate to Bangla & English again to allow a first-time download.'
          : 'On-device translation is unavailable in this browser. Any same-language text is shown unchanged.') : undefined,
      };
    },
    close() {
      if (closed) return;
      closed = true;
      for (const pending of sessions.values()) void pending.then(value => { try { value?.destroy(); } catch { /* Already destroyed by cancellation. */ } });
    },
  };
}
