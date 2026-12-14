import languages from '../../ocr-languages.json';

type Pair = { sourceLanguage: string; targetLanguage: string };
type TranslatorSession = {
  translate(text: string, options?: { signal?: AbortSignal }): Promise<string>;
  destroy(): void;
};
type TranslatorAPI = {
  availability(pair: Pair): Promise<string>;
  create(pair: Pair & { signal?: AbortSignal }): Promise<TranslatorSession>;
};
const codes = new Map(languages.map(([ocr,bcp])=>[ocr,bcp]));

export function translationAvailable() {
  return typeof (globalThis as typeof globalThis & { Translator?: TranslatorAPI }).Translator?.create === 'function';
}

export async function translateLocally(
  text: string, options: { sourceLanguage: string; signal: AbortSignal },
): Promise<{ bangla?: string; english?: string; originalLanguage?: string }> {
  const browser = (globalThis as typeof globalThis & { Translator?: TranslatorAPI }).Translator;
  if (!browser) throw new Error('On-device translation is unavailable in this browser. Try a supported Chrome browser; you can still edit both boxes.');
  if (!text.trim() || text.length > 12000) throw new Error('Select or enter 1–12,000 characters to translate at a time.');
  const { signal } = options;
  signal.throwIfAborted();
  let source = codes.get(options.sourceLanguage) ?? options.sourceLanguage;
  if (source === 'auto') {
    // Mixed OCR choices aren't a reliable source-language flag. For scripts
    // with mutually shared letters (e.g. Latin), ask for an explicit language.
    if (/[\u0980-\u09FF]/.test(text)) source = 'bn';
    else if (/[\u0900-\u097F]/.test(text)) source = 'hi';
    else throw new Error('Choose the source language before translating mixed or Latin-script text.');
  }
  async function translate(targetLanguage: string) {
    if (source === targetLanguage) return text;
    const pair = { sourceLanguage: source, targetLanguage };
    // The call is tied to the click; the browser controls any model download.
    const translator = await browser!.create({ ...pair, signal });
    try {
      return await translator.translate(text, { signal });
    } finally { translator.destroy(); }
  }
  const [bn, en] = await Promise.allSettled([translate('bn'), translate('en')]);
  signal.throwIfAborted();
  if (bn.status === 'rejected' && en.status === 'rejected') {
    throw new Error('This browser could not load the selected translation models. Your text was not uploaded.');
  }
  return { originalLanguage: source, bangla: bn.status === 'fulfilled' ? bn.value : undefined, english: en.status === 'fulfilled' ? en.value : undefined };
}
