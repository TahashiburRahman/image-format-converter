import { Check, Minus } from 'lucide-react';
import type { BrowserCapabilities } from '../types/image';
import { FORMAT_LIST } from '../utils/formatters';

interface FormatMatrixViewProps {
  capabilities: BrowserCapabilities;
}

export function FormatMatrixView({ capabilities }: FormatMatrixViewProps) {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-xl font-bold text-slate-900 font-display">
          Local Codec &amp; Format Matrix
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
          Import and export support can differ. The checks below reflect this browser; your images never leave your device.
        </p>

        <div className="mt-6 overflow-x-auto" tabIndex={0} role="region" aria-label="Image format support table">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-3 pr-4">Format</th>
                <th className="py-3 px-4">Extension</th>
                <th className="py-3 px-4">Transparency</th>
                <th className="py-3 px-4">Quality Control</th>
                <th className="py-3 px-4">Import / Export</th>
                <th className="py-3 pl-4">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {FORMAT_LIST.map((fmt) => {
                const workerFormat = ['heic', 'avif', 'gif'].includes(fmt.id);
                const supported = fmt.id === 'avif'
                  ? capabilities.avif || capabilities.localExport
                  : workerFormat ? capabilities.localExport : fmt.id !== 'webp' || capabilities.webp;
                return (
                  <tr key={fmt.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 pr-4 font-semibold text-slate-900">
                      {fmt.label}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-600">
                      .{fmt.ext}{fmt.id === 'heic' && ', .heif (input)'}
                    </td>
                    <td className="py-3.5 px-4">
                      {fmt.supportsTransparency ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <Check className="w-3.5 h-3.5" />
                          <span>{fmt.id === 'gif' ? 'Binary' : 'Alpha'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-700">
                          <Minus className="w-3.5 h-3.5" />
                          <span>Opaque</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700">
                      {fmt.supportsQuality ? 'Lossy / Target KB' : ['png', 'ico'].includes(fmt.id) ? 'Lossless / Target KB' : fmt.id === 'gif' ? '256 colors' : 'Lossless / Container'}
                    </td>
                    <td className="py-3.5 px-4">
                      {workerFormat ? (
                        <div className="space-y-1 text-xs font-medium whitespace-nowrap">
                          <div>Import: {fmt.id === 'avif' && !capabilities.avifDecode ? 'local codec' : 'available'}</div>
                          <div className={supported ? 'text-emerald-700' : 'text-amber-800'}>
                            Export: {fmt.id === 'avif' && capabilities.avif ? 'browser'
                              : supported ? 'local codec' : 'unavailable'}
                          </div>
                        </div>
                      ) : supported ? (
                        <span className="text-xs font-medium text-emerald-700">Ready locally</span>
                      ) : (
                        <span className="text-xs font-medium text-amber-700">Encode unavailable in this browser</span>
                      )}
                    </td>
                    <td className="py-3.5 pl-4 text-xs text-slate-600">
                      {fmt.description}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="text-base font-semibold text-slate-900 font-display">
          Supported Input Formats
        </h3>
        <p className="mt-1.5 text-sm text-slate-600">
          Choose HEIC, HEIF, PNG, JPG/JPEG, WebP, AVIF, GIF, BMP, ICO, SVG, or TIFF. GIF and WebP keep animation in compatible browsers when you export to either of those formats. Other exports from an animated GIF or WebP use the first frame. Source EXIF and GPS metadata are not copied. Camera RAW (.ARW, .NEF, .DNG, .CR3) is input-only when a readable embedded JPEG preview is present; this is not full RAW sensor development. Large RAW previews are reduced to at most 8 MP for processing.
        </p>
      </div>
    </div>
  );
}
