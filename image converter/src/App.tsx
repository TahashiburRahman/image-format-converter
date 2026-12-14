import { findTool } from './tools/catalog';
import { prepareLocalTranslation } from './utils/localTranslation';
import ocrLanguageList from '../ocr-languages.json';
import type { OcrOptions } from './components/OcrView';
import { flushSync } from 'react-dom';
import { BanglaGuide } from './components/BanglaGuide';
import JSZip from 'jszip';
import { uniqueArchiveName } from './utils/outputNames.mjs';
import { MAX_BATCH_FILES, MAX_IMAGE_SIDE } from './utils/imageLimits.mjs';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BatchToolbar } from './components/BatchToolbar';
import { BeforeAfterModal } from './components/BeforeAfterModal';
import { DropZone } from './components/DropZone';
import { FileSettingsModal } from './components/FileSettingsModal';
import { FormatMatrixView } from './components/FormatMatrixView';
import { type ActiveTab, Header } from './components/Header';
import { OfflineGuideView } from './components/OfflineGuideView';
import { QueueTable } from './components/QueueTable';
import type {
  BrowserCapabilities,
  ConvertSettings,
  OutputFormat,
  QueueItem,
} from './types/image';
import { detectBrowserCapabilities } from './utils/encoders';
import {
  DEFAULT_SETTINGS,
  effectiveItemSettings,
  detectInputFormat,
  formatBytes,
  isSupportedImageFile,
} from './utils/formatters';
import {
  generateSampleBatchFiles,
  computeTargetDimensions,
  loadImageFile,
  processImageItem,
} from './utils/imageProcessor';

const ToolboxView = lazy(() => import('./components/ToolboxView').then(module => ({ default: module.ToolboxView })));
const OcrView = lazy(() => import('./components/OcrView').then(module => ({ default: module.OcrView })));
const bundledOcr = ['eng', 'ben', 'hin'];
const ocrChoices = [
  { label: 'বাংলা + English', languages: ['ben', 'eng'] },
  { label: 'हिन्दी + English', languages: ['hin', 'eng'] },
  ...ocrLanguageList.map(([code, , label]) => ({ label, languages: [code] })),
];

async function runOcr(file: File, options: OcrOptions) {
  const { recognizeImage } = await import('./utils/ocrEngine');
  return recognizeImage(file, options);
}

function createItemId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `img-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const route = new URLSearchParams(window.location.search);
    const tool = route.get('tool') ?? '';
    return route.get('guide') === 'bn' ? 'guide' : tool === 'all' || findTool(tool) ? 'tools' : 'converter';
  });
  const [toolId, setToolId] = useState(() => new URLSearchParams(window.location.search).get('tool') ?? 'all');
  const [workspaceMode, setWorkspaceMode] = useState<'convert' | 'ocr'>(() => new URLSearchParams(window.location.search).get('tool') === 'ocr' ? 'ocr' : 'convert');
  const [ocrOpened, setOcrOpened] = useState(() => new URLSearchParams(window.location.search).get('tool') === 'ocr');
  const [globalSettings, setGlobalSettings] =
    useState<ConvertSettings>(() => {
      const to = new URLSearchParams(window.location.search).get('to');
      return to === 'jpeg' || to === 'heic' || to === 'png'
        ? { ...DEFAULT_SETTINGS, format: to }
        : DEFAULT_SETTINGS;
    });
  const [items, setItems] = useState<QueueItem[]>([]);
  const [capabilities, setCapabilities] = useState<BrowserCapabilities>({
    webp: true,
    avif: false,
    localExport: false,
  });
  const [isProcessing, setIsProcessing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const queueLock = useRef(false);
  const [isZipping, setIsZipping] = useState(false);
  const [isLoadingSamples, setIsLoadingSamples] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [inspectorItemId, setInspectorItemId] = useState<string | null>(null);
  const [settingsItemId, setSettingsItemId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const itemsRef = useRef<QueueItem[]>([]);
  itemsRef.current = items;

  const isOfflineFileProtocol =
    typeof window !== 'undefined' && window.location.protocol === 'file:';

  useEffect(() => {
    detectBrowserCapabilities().then(setCapabilities);
  }, []);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
      }
    };
  }, []);

  const handleTabChange = (tab: ActiveTab) => {
    if (queueLock.current) return;
    setActiveTab(tab);
    if (tab === 'tools') setToolId('all');
    window.scrollTo(0,0);
  };

  const handleFilesAdded = useCallback(
    async (rawFiles: File[]) => {
      if (queueLock.current) return;
      setNotice(null);
      const valid = rawFiles.filter(isSupportedImageFile);
      const skipped = rawFiles.length - valid.length;

      if (valid.length === 0) {
        setNotice(
          'No supported image files found. Try PNG, JPG, WebP, AVIF, HEIC/HEIF, GIF, BMP, ICO, TIFF, SVG, or a supported camera RAW preview.'
        );
        return;
      }

      const remaining = MAX_BATCH_FILES - itemsRef.current.length;
      if (remaining <= 0) {
        setNotice(`This batch is full (${MAX_BATCH_FILES} images). Download and clear it, or remove an image before adding more.`);
        return;
      }

      queueLock.current = true;
      setIsImporting(true);
      const loaded: QueueItem[] = [];
      const errors: string[] = [];
      let skippedAtLimit = 0;
      let hasAnimation = itemsRef.current.some(item => Boolean(item.animation));

      for (const [index, file] of valid.entries()) {
        if (loaded.length >= remaining) {
          skippedAtLimit = valid.length - index;
          break;
        }
        try {
          const info = await loadImageFile(file);
          if (hasAnimation && info.animation) {
            URL.revokeObjectURL(info.previewUrl);
            throw new Error('Add only one animated GIF or WebP at a time.');
          }
          hasAnimation ||= Boolean(info.animation);
          loaded.push({
            id: createItemId(),
            file,
            name: file.name,
            originalFormat: detectInputFormat(file),
            originalSize: file.size,
            originalWidth: info.width,
            animation: info.animation,
            originalHeight: info.height,
            previewUrl: info.previewUrl,
            status: 'pending',
            useCustomSettings: false,
            customSettings: { ...globalSettings },
          });
        } catch (error) {
          errors.push(error instanceof Error ? error.message : 'Could not decode the image.');
        }
      }

      if (loaded.length > 0) {
        setItems((prev) => [...prev, ...loaded]);
      }

      if (skipped > 0 || errors.length > 0 || skippedAtLimit > 0) {
        const parts: string[] = [];
        if (skippedAtLimit) parts.push(`Batch limit: ${MAX_BATCH_FILES} images. ${skippedAtLimit} not added. Download and clear this batch before adding more.`);
        if (skipped > 0) parts.push(`${skipped} non-image file(s) skipped`);
        if (errors.length > 0)
          parts.push(`${errors.length} file(s) not added. ${errors[0]}`);
        setNotice(parts.join(' · '));
      }
      queueLock.current = false;
      setIsImporting(false);
    },
    [globalSettings]
  );

  const handleLoadSamples = async () => {
    setIsLoadingSamples(true);
    try {
      const sampleFiles = await generateSampleBatchFiles();
      await handleFilesAdded(sampleFiles);
    } finally {
      setIsLoadingSamples(false);
    }
  };

  const handleGlobalSettingsChange = (next: ConvertSettings) => {
    setGlobalSettings(next);
    setItems((prev) =>
      prev.map((item) => {
        if (item.useCustomSettings || item.status !== 'done') return item;
        if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
        return {
          ...item,
          status: 'pending',
          outputBlob: undefined,
          outputUrl: undefined,
          outputSize: undefined,
          outputWidth: undefined,
          outputHeight: undefined,
          outputFormat: undefined,
          outputFilename: undefined,
          processingMs: undefined,
        };
      })
    );
  };

  const convertItemById = async (
    id: string,
    overrideSettings?: ConvertSettings
  ) => {
    const targetItem = itemsRef.current.find((i) => i.id === id);
    if (!targetItem) return;

    const effective = overrideSettings ?? effectiveItemSettings(targetItem, globalSettings);

    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
        return {
          ...item,
          status: 'processing',
          errorMessage: undefined,
          outputBlob: undefined,
          outputUrl: undefined,
        };
      })
    );

    try {
      const result = await processImageItem(targetItem, effective);
      setItems((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                status: 'done',
                outputBlob: result.blob,
                outputUrl: result.url,
                outputSize: result.size,
                outputWarning: result.warning,
                outputWidth: result.width,
                outputHeight: result.height,
                outputFormat: effective.format,
                outputFilename: result.filename,
                processingMs: result.processingMs,
              }
            : item
        )
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unexpected conversion error.';
      setItems((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, status: 'error', errorMessage: msg }
            : item
        )
      );
    }
  };

  const runConversion = async (ids: string[]) => {
    if (!ids.length || queueLock.current) return;
    queueLock.current = true;
    setProgress({ current: 0, total: ids.length });
    setIsProcessing(true);
    setNotice(null);
    try {
      for (const [index, id] of ids.entries()) {
        setProgress({ current: index + 1, total: ids.length });
        await convertItemById(id);
      }
    } finally {
      queueLock.current = false;
      setIsProcessing(false);
    }
  };

  const handleUpdateItemFormat = (id: string, format: OutputFormat) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
        return {
          ...item,
          status: 'pending',
          rowFormat: format,
          errorMessage: undefined,
          outputBlob: undefined,
          outputUrl: undefined,
          outputSize: undefined,
        };
      })
    );
  };

  const handleRowDimension = (id: string, axis: 'width' | 'height', value: number) => {
    if (!Number.isFinite(value) || value < 1) return;
    setItems((prev) => prev.map((item) => {
      if (item.id !== id) return item;
      const effective = effectiveItemSettings(item, globalSettings);
      if (effective.format === 'ico') return item;
      const target = computeTargetDimensions(item.originalWidth, item.originalHeight, effective);
      const previous = item.rowDimensions ?? { width: target.width, height: target.height };
      const whole = (n: number) => Math.max(1, Math.min(MAX_IMAGE_SIDE, Math.round(n)));
      const dimensions = { ...previous, [axis]: whole(value) };
      if (!item.rowAspectUnlocked) {
        const ratio = effective.rotate === 90 || effective.rotate === 270
          ? item.originalHeight / item.originalWidth : item.originalWidth / item.originalHeight;
        // Bound the edited axis if needed so its paired dimension can still fit.
        if (axis === 'width') {
          dimensions.width = whole(Math.min(dimensions.width, Math.floor(MAX_IMAGE_SIDE * ratio)));
          dimensions.height = whole(dimensions.width / ratio);
        } else {
          dimensions.height = whole(Math.min(dimensions.height, Math.floor(MAX_IMAGE_SIDE / ratio)));
          dimensions.width = whole(dimensions.height * ratio);
        }
      }
      if (item.rowDimensions && item.rowDimensions.width === dimensions.width && item.rowDimensions.height === dimensions.height) return item;
      if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
      return {
        ...item,
        rowDimensions: dimensions,
        status: 'pending',
        errorMessage: undefined,
        outputBlob: undefined,
        outputUrl: undefined,
        outputSize: undefined,
      };
    }));
  };

  const handleToggleRowAspect = (id: string) => setItems((prev) => prev.map((item) => {
    if (item.id !== id) return item;
    const rowAspectUnlocked = !item.rowAspectUnlocked;
    if (!item.rowDimensions) return { ...item, rowAspectUnlocked };
    if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
    return {
      ...item, rowAspectUnlocked, status: 'pending', errorMessage: undefined,
      outputBlob: undefined, outputUrl: undefined, outputSize: undefined,
    };
  }));

  const handleResetRowDimensions = (id: string) => setItems((prev) => prev.map((item) => {
    if (item.id !== id) return item;
    if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
    return {
      ...item, rowDimensions: undefined, rowAspectUnlocked: false,
      status: 'pending', errorMessage: undefined, outputBlob: undefined, outputUrl: undefined, outputSize: undefined,
    };
  }));

  const handleSaveCustomItemSettings = (
    id: string,
    customSettings: ConvertSettings
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
        return {
          ...item,
          status: 'pending',
          useCustomSettings: true,
          customSettings,
          rowFormat: undefined,
          rowDimensions: undefined,
          rowAspectUnlocked: false,
          outputBlob: undefined,
          outputUrl: undefined,
          outputSize: undefined,
        };
      })
    );
  };

  const handleResetItemToGlobal = (id: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
        return {
          ...item,
          status: 'pending',
          useCustomSettings: false,
          customSettings: { ...globalSettings },
          rowFormat: undefined,
          rowDimensions: undefined,
          rowAspectUnlocked: false,
          outputBlob: undefined,
          outputUrl: undefined,
          outputSize: undefined,
        };
      })
    );
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        if (target.previewUrl) URL.revokeObjectURL(target.previewUrl);
        if (target.outputUrl) URL.revokeObjectURL(target.outputUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const handleClearAll = () => {
    for (const item of items) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
    }
    setItems([]);
    setNotice(null);
  };

  const handleDownloadSingle = (item: QueueItem) => {
    if (!item.outputBlob || !item.outputFilename) return;
    triggerBrowserDownload(item.outputBlob, item.outputFilename);
  };

  const handleDownloadZip = async () => {
    const completed = items.filter(
      (i) => i.status === 'done' && i.outputBlob && i.outputFilename
    );
    if (completed.length === 0) return;

    setIsZipping(true);
    try {
      const zip = new JSZip();
      const usedNames = new Set<string>();

      for (const item of completed) {
        zip.file(uniqueArchiveName(usedNames, item.outputFilename!), item.outputBlob!);
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const dateStr = new Date().toISOString().slice(0, 10);
      triggerBrowserDownload(zipBlob, `localconvert-images-${dateStr}.zip`);
    } catch {
      setNotice('The ZIP could not be created. Try a smaller batch or download files individually.');
    } finally {
      setIsZipping(false);
    }
  };

  const doneItems = useMemo(
    () => items.filter((i) => i.status === 'done'),
    [items]
  );

  const totalSavedBytes = useMemo(() => {
    let orig = 0;
    let out = 0;
    for (const item of doneItems) {
      orig += item.originalSize;
      out += item.outputSize ?? 0;
    }
    return { orig, out, saved: orig - out };
  }, [doneItems]);

  const referenceAspect = useMemo(() => {
    if (items.length > 0 && items[0].originalHeight > 0) {
      return items[0].originalWidth / items[0].originalHeight;
    }
    return 16 / 9;
  }, [items]);

  const inspectorItem = useMemo(
    () => items.find((i) => i.id === inspectorItemId) ?? null,
    [items, inspectorItemId]
  );

  const settingsItem = useMemo(
    () => items.find((i) => i.id === settingsItemId) ?? null,
    [items, settingsItemId]
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <a href="#workspace" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-3 focus:bg-white">Skip to workspace</a>
      <Header
        activeTab={activeTab}
        onTabChange={handleTabChange}
        isOfflineFileProtocol={isOfflineFileProtocol}
        onOpenGuide={() => handleTabChange('guide')}
        onAddFilesClick={() => {
          if (queueLock.current) return;
          if (activeTab !== 'converter' || workspaceMode !== 'convert') flushSync(() => { setActiveTab('converter'); setWorkspaceMode('convert'); });
          fileInputRef.current?.click();
        }}
      />

      <main id="workspace" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-8 space-y-4 sm:space-y-6">
        {activeTab === 'converter' && (
          <div className="grid grid-cols-2 gap-2 sm:flex" role="group" aria-label="Workspace tool">
            <button type="button" aria-pressed={workspaceMode === 'convert'} onClick={() => setWorkspaceMode('convert')}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold sm:px-3 sm:text-sm aria-pressed:bg-slate-900 aria-pressed:text-white">Convert &amp; Resize Images</button>
            <button type="button" aria-pressed={workspaceMode === 'ocr'} onClick={() => { setOcrOpened(true); setWorkspaceMode('ocr'); }}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold sm:px-3 sm:text-sm aria-pressed:bg-slate-900 aria-pressed:text-white">Image to Text (OCR)</button>
          </div>
        )}
        {activeTab === 'converter' && workspaceMode === 'convert' && (
          <>
            {/* Compact Hero Lead */}
            <div className="workspace-intro flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <p className="workspace-kicker hidden sm:block">LOCALCONVERT / IMAGE WORKSPACE</p>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-display text-balance">
                  Convert and resize. Keep your images yours.
                </h1>
                <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
                  Convert or resize one image or a batch. Download the results as files or a ZIP.
                </p>
                <ul aria-label="LocalConvert benefits" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-600">
                  <li><span aria-hidden="true" className="text-red-700">✓ </span> No uploads</li>
                  <li><span aria-hidden="true" className="text-red-700">✓ </span> No daily quota</li>
                  <li><span aria-hidden="true" className="text-red-700">✓ </span> No account</li>
                </ul>
              </div>

              {doneItems.length > 0 && (
                <div className="text-left md:text-right shrink-0">
                  <div className="text-xs text-slate-500">
                    {items.length === 1 ? 'Output summary' : 'Batch output summary'}
                  </div>
                  <div className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                    {formatBytes(totalSavedBytes.orig)} →{' '}
                    {formatBytes(totalSavedBytes.out)}
                    {totalSavedBytes.saved > 0 && (
                      <span className="text-emerald-700 ml-1.5">
                        (-{formatBytes(totalSavedBytes.saved)})
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {notice && (
              <div
                role="status"
                className="px-4 py-3 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900 flex items-center justify-between gap-3"
              >
                <span>{notice}</span>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className="text-amber-800 hover:text-amber-950 underline cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div role="status" aria-live="polite" className={isImporting || isProcessing ? 'text-sm font-medium text-slate-700' : 'sr-only'}>
              {isImporting ? 'Reading images…' : isProcessing ? `Converting image ${progress.current} of ${progress.total}` : ''}
            </div>
            <fieldset disabled={isProcessing || isImporting} className="min-w-0 space-y-6" aria-label="Convert and resize images">
            {/* DropZone (Full when empty, compact bar when populated) */}
            <DropZone
              onFilesAdded={handleFilesAdded}
              onLoadSamples={handleLoadSamples}
              isLoadingSamples={isLoadingSamples}
              compact={items.length > 0}
              fileInputRef={fileInputRef}
            />

            {/* Batch Settings & Controls */}
            <BatchToolbar
              settings={globalSettings}
              onChange={handleGlobalSettingsChange}
              capabilities={capabilities}
              totalCount={items.length}
              inputFormats={[...new Set(items.map(item => item.originalFormat))]}
              doneCount={doneItems.length}
              isProcessing={isProcessing}
              onConvertAll={() => void runConversion(itemsRef.current.map((item) => item.id))}
              onDownloadZip={handleDownloadZip}
              isZipping={isZipping}
              referenceAspect={referenceAspect}
            />

            {/* Conversion Queue */}
            <QueueTable
              items={items}
              globalSettings={globalSettings}
              capabilities={capabilities}
              onUpdateItemFormat={handleUpdateItemFormat}
              onRowDimensionChange={handleRowDimension}
              onToggleRowAspect={handleToggleRowAspect}
              onResetRowDimensions={handleResetRowDimensions}
              onOpenItemSettings={(item) => setSettingsItemId(item.id)}
              onOpenInspector={(item) => setInspectorItemId(item.id)}
              onConvertSingle={(id) => void runConversion([id])}
              onDownloadSingle={handleDownloadSingle}
              onRemoveItem={handleRemoveItem}
              onClearAll={handleClearAll}
            />
            </fieldset>
          </>
        )}

        {ocrOpened && <div hidden={activeTab !== 'converter' || workspaceMode !== 'ocr'}>
          <Suspense fallback={<p role="status">Opening OCR workspace…</p>}>
            <OcrView visible={activeTab === 'converter' && workspaceMode === 'ocr'} recognize={runOcr} translate={prepareLocalTranslation} languageChoices={
              isOfflineFileProtocol ? ocrChoices.filter(choice => choice.languages.every(code => bundledOcr.includes(code))) : ocrChoices
            } />
          </Suspense>
        </div>}

        {activeTab === 'tools' && <Suspense fallback={<p role="status">Opening tools…</p>}>
          <ToolboxView selected={toolId} onSelect={setToolId}
            openConverter={(jpeg) => { if (jpeg) setGlobalSettings(previous=>({...previous,format:'jpeg'})); setWorkspaceMode('convert'); handleTabChange('converter'); }}
            openOcr={() => { setOcrOpened(true); setWorkspaceMode('ocr'); handleTabChange('converter'); }} />
        </Suspense>}
        {activeTab === 'guide' && <BanglaGuide />}
        {activeTab === 'formats' && (
          <FormatMatrixView capabilities={capabilities} />
        )}

        {activeTab === 'offline' && (
          <OfflineGuideView isOfflineFileProtocol={isOfflineFileProtocol} />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        {import.meta.env.MODE !== 'standalone' && !isOfflineFileProtocol && (
          <nav aria-label="Conversion guides" className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <span className="font-semibold text-slate-600">Conversion guides</span>
            <a href="./heic-to-jpg/" className="text-red-800 hover:underline">HEIC to JPG</a>
            <a href="./jpg-to-heic/" className="text-red-800 hover:underline">JPG to HEIC</a>
            <a href="./avif-to-png/" className="text-red-800 hover:underline">AVIF to PNG</a>
            <a href="./animation-demo/" className="text-red-800 hover:underline">Animated GIF ↔ WebP demo</a>
          </nav>
        )}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            LocalConvert Toolbox v1.0 Full · Runs on your device
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => handleTabChange('formats')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Supported Codecs
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('offline')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Offline Standalone Setup
            </button>
          </div>
        </div>
      </footer>

      {/* Modals */}
      {inspectorItem && <BeforeAfterModal
        key={inspectorItem.id}
        item={inspectorItem}
        onClose={() => setInspectorItemId(null)}
        onDownload={handleDownloadSingle}
      />}

      {settingsItem && <FileSettingsModal
        key={settingsItem.id}
        item={settingsItem}
        globalSettings={globalSettings}
        capabilities={capabilities}
        onClose={() => setSettingsItemId(null)}
        onSaveCustom={handleSaveCustomItemSettings}
        onResetToGlobal={handleResetItemToGlobal}
      />}
    </div>
  );
}
