import { FolderOpen, ImagePlus, Sparkles, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { MAX_BATCH_FILES } from '../utils/imageLimits.mjs';
import { isSupportedImageFile } from '../utils/formatters';

interface DropZoneProps {
  onFilesAdded: (files: File[]) => void;
  onLoadSamples: () => void;
  isLoadingSamples: boolean;
  compact?: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

async function collectFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<{ files: File[]; scanLimitReached: boolean }> {
  const maxEntries = 4096;
  const maxFiles = MAX_BATCH_FILES + 1; // one extra lets the queue report its batch limit
  // Capture references before awaiting: real drag data becomes protected.
  const items = Array.from(dataTransfer.items || []).slice(0, maxEntries).map((item) => ({
    entry: item.webkitGetAsEntry?.() ?? null,
    file: item.getAsFile(),
  }));
  const fallback = Array.from(dataTransfer.files || []).slice(0, maxEntries);
  const collected: File[] = [];
  let unsupported: File | undefined;
  let visited = 0;
  let scanLimitReached = (dataTransfer.items?.length ?? 0) > maxEntries || (dataTransfer.files?.length ?? 0) > maxEntries;

  const add = (file: File) => {
    if (isSupportedImageFile(file)) collected.push(file);
    else unsupported ??= file;
  };
  const traverse = async (entry: FileSystemEntry, depth: number): Promise<void> => {
    if (collected.length >= maxFiles) return;
    if (++visited > maxEntries || depth > 32) { scanLimitReached = true; return; }
    if (entry.isFile) {
      await new Promise<void>((resolve) => {
        (entry as FileSystemFileEntry).file((file) => { add(file); resolve(); }, () => resolve());
      });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      while (collected.length < maxFiles && visited < maxEntries) {
        const next = await new Promise<FileSystemEntry[]>((resolve) => reader.readEntries(resolve, () => resolve([])));
        if (!next.length) break;
        for (const child of next) {
          if (collected.length >= maxFiles || visited >= maxEntries) break;
          await traverse(child, depth + 1);
        }
      }
      if (visited >= maxEntries) scanLimitReached = true;
    }
  };

  for (const { entry, file } of items) {
    if (collected.length >= maxFiles || visited >= maxEntries) break;
    if (entry) await traverse(entry, 0);
    else if (file) { visited++; add(file); }
  }
  if (!items.length) {
    for (const file of fallback) {
      if (collected.length >= maxFiles) break;
      add(file);
    }
  }
  return { files: collected.length ? collected : unsupported ? [unsupported] : [], scanLimitReached };
}

export function DropZone({
  onFilesAdded,
  onLoadSamples,
  isLoadingSamples,
  compact = false,
  fileInputRef,
}: DropZoneProps) {
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [scanLimited, setScanLimited] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const { files, scanLimitReached } = await collectFilesFromDataTransfer(e.dataTransfer);
    setScanLimited(scanLimitReached);
    if (files.length > 0) {
      onFilesAdded(files);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setScanLimited(false);
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      onFilesAdded(files);
    }
    e.target.value = '';
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`rounded-xl border transition-colors ${
        isDragging
          ? 'border-red-600 bg-red-50/60'
          : 'border-dashed border-slate-300 bg-white hover:border-slate-400'
      } ${compact ? 'px-5 py-4' : 'px-4 py-5 sm:px-6 sm:py-10'}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.tif,.tiff,.bmp,.ico,.svg,.avif,.webp,.heic,.heif,.arw,.nef,.dng,.cr3"
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        onChange={handleFileChange}
        className="hidden"
      />

      {scanLimited && <p role="status" className="mb-3 text-sm text-amber-800">Only part of this folder was scanned. Add the remaining images in smaller groups.</p>}
      {compact ? (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-900">
                Drop more images or folders here
              </p>
              <p className="text-xs text-slate-500">
                PNG, JPG, WebP, AVIF, HEIC/HEIF, GIF, BMP, ICO, TIFF, SVG · Processed locally in your browser
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-11 items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Add Files</span>
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex min-h-11 items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Add Folder</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="max-w-xl mx-auto text-center">
          <div className="hidden w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 items-center justify-center text-slate-800 mx-auto mb-4 sm:flex">
            <Upload className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900 font-display">
            Drop images or entire folders to convert and resize
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Everything runs on your device. No files are uploaded.
          </p>

          <div className="mt-4 flex sm:mt-6 flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-11 items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
            >
              <ImagePlus className="w-4 h-4" />
              <span>Select Images</span>
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex min-h-11 items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Select Folder</span>
            </button>
            <button
              type="button"
              onClick={onLoadSamples}
              disabled={isLoadingSamples}
              className="inline-flex min-h-11 items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isLoadingSamples ? 'Generating...' : 'Load Sample Batch'}</span>
            </button>
          </div>

          <p className="mt-5 text-xs text-slate-500">
            Up to {MAX_BATCH_FILES} images per batch. Camera RAW uses the embedded JPEG preview, not full sensor data.
          </p>
        </div>
      )}
    </div>
  );
}
