import { PDFDocument, PDFName } from 'pdf-lib';

// Keep all parsing, copying, serializing and verification off the UI thread.
const maxPages = 60;
const dropPageKeys = ['Annots', 'AA', 'PresSteps', 'B'].map(key => PDFName.of(key));

type InputFile = { name: string; size: number };
type WorkerInput = { files: InputFile[] } | { fileIndex: number; bytes: ArrayBuffer };
let started = false;
let waiting: { index: number; size: number; resolve: (bytes: ArrayBuffer) => void; reject: (error: Error) => void } | undefined;

function getFileBytes(index: number, size: number): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    waiting = { index, size, resolve, reject };
    self.postMessage({ fileIndex: index });
  });
}

self.onmessage = async ({ data }: MessageEvent<WorkerInput>) => {
  if ('fileIndex' in data) {
    const request = waiting;
    waiting = undefined;
    if (request && data.fileIndex === request.index && data.bytes instanceof ArrayBuffer &&
      data.bytes.byteLength === request.size) request.resolve(data.bytes);
    else if (request) request.reject(new Error('The local PDF merge received invalid input bytes.'));
    else self.postMessage({ error: 'The local PDF merge received unexpected input.' });
    return;
  }
  if (started) { self.postMessage({ error: 'The local PDF merge job was already started.' }); return; }
  started = true;
  try {
    const target = await PDFDocument.create();
    for (const [index, file] of data.files.entries()) {
      let source: PDFDocument;
      try {
        source = await PDFDocument.load(await getFileBytes(index, file.size), {
          updateMetadata: false,
          throwOnInvalidObject: true,
        });
      } catch {
        throw new Error(`Could not read ${file.name}. Choose an unencrypted, valid PDF.`);
      }
      const count = source.getPageCount();
      if (count < 1) throw new Error(`${file.name} does not contain any pages.`);
      if (target.getPageCount() + count > maxPages) {
        throw new Error(`Merge supports at most ${maxPages} pages in total.`);
      }
      // Copy page content, not document-level actions. Detach page annotations,
      // actions, presentation steps and article links from the copied graph.
      for (const page of source.getPages()) {
        for (const key of dropPageKeys) page.node.delete(key);
      }
      for (const page of await target.copyPages(source, source.getPageIndices())) target.addPage(page);
    }
    const output = await target.save();
    const verified = await PDFDocument.load(output, { updateMetadata: false, throwOnInvalidObject: true });
    if (verified.getPageCount() !== target.getPageCount()) {
      throw new Error('The output PDF did not pass a page count check.');
    }
    const bytes = new Uint8Array(output).buffer;
    self.postMessage({ bytes }, { transfer: [bytes] });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Could not merge these PDFs.' });
  }
};
