import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

const sections = [
  {
    title: '1 · File add ar convert',
    items: [
      ['Select Images / Add Files', 'Ekta ba onekgula image pick koro, ba drop zone-e drag kore chhere dao. File browser-er moddhei process hoy, upload hoy na.'],
      ['Select Folder / Add Folder', 'Puro folder theke supported image nao. Ek batch-e shorboccho 20 ta image.'],
      ['Load Sample Batch', 'Nijer file chara demo image diye practice koro.'],
      ['Detected Input → Save as', 'Bam-e original format dekha jay. Dan-e JPG, PNG, WebP, AVIF, HEIC, GIF, ICO, BMP, TIFF ba SVG theke output select koro.'],
      ['Compression Quality', 'Kom quality dile file chhoto hote pare, kintu detail komte pare. Ei slider shudhu quality-supported format-e dekhabe.'],
      ['ICO Size', 'Ekta icon size choose koro, ba Multi-Size diye ek file-e koyekta size rakho.'],
    ],
  },
  {
    title: '2 · Resize, fit ar file size',
    items: [
      ['Original Size', 'Shudhu format change koro, resize koro na. Rotation ba icon size alada bhabe apply hoy.'],
      ['Dimensions (px) / padlock', 'Width ar height pixel-e dao. Lock on thakle input ratio dhore ekta change korle onnota update hoy. Fit Behavior output-er final size decide kore.'],
      ['Contain', 'Ratio rekhe box-er bhitore fit kore. Crop ba bar add hoy na. Square image square-i thake.'],
      ['Cover', 'Box bhore, majh theke crop kore. Exact size proyojon hole Do not enlarge off korte hote pare.'],
      ['Pad', 'Exact canvas size rakhe, chhobi crop kore na. Khali jayga default-e white. Transforms & Options-e black, onno rong ba supported format-e Transparent dite paro.'],
      ['Stretch', 'Width ar height alada scale kore, tai shape lamba/chapta hote pare. Exact size chaile Do not enlarge off koro.'],
      ['Do not enlarge smaller images', 'Chhoto chhobi jeno boro na hoy. Pad-e canvas boro hote pare, kintu chhobi boro hoy na.'],
      ['Percentage (%)', '50% mane width ar height duita-i ordhek; 100% mane ager size.'],
      ['Max Edge', 'Longest side-er limit dao; onno side ratio rekhe change hoy.'],
      ['Target KB', '2 MB ba 4 MB (4,000,000 bytes) holo protita file-er alada cap, puro ZIP-er na. JPG, PNG, WebP, ICO, AVIF ar HEIC still image-e kaj kore. Fit korte quality, dimensions ba icon entry komte pare. Cap-er beshi file download hobe na.'],
      ['Preset', 'Social post, thumbnail, favicon ba screen-er ready-made dimensions set kore. Output format Save as theke alada select koro.'],
    ],
  },
  {
    title: '3 · Transforms & Options',
    items: [
      ['Rotate / Flip', 'Rotate button 90° kore ghuray. Horizontal flip bam-dan, vertical flip upor-nich mirror kore.'],
      ['Matte / Padding Fill', 'Pad-er khali jaygay rong dao. JPG/BMP transparency rakhte pare na, tai transparent angsho rong diye fill hoy.'],
      ['Resampling Filter', 'Photo-r jonno Smooth. Pixel art-er hard edge rakhte Nearest Neighbor.'],
      ['Filename Suffix', 'Output name-er sheshe text jog koro; _{width}x{height} dile actual dimensions name-e ashbe; {format} dile output format ashbe.'],
    ],
  },
  {
    title: '4 · Queue, preview ar download',
    items: [
      ['All / Ready / Done / Errors', 'Status diye list filter koro, ba Filter filenames-e nam search koro. Filter shudhu list-er view; Convert All puro queue-te kaj kore.'],
      ['Row format / gear', 'Ekta file-er format ba resize settings alada koro. Apply to File diye save koro. Use Global Batch Settings diye abar shobar settings-e fera jay.'],
      ['Convert Image / Convert All / Convert', 'Ekta file hole Convert Image, batch hole Convert All. Row-er Convert shudhu oi file-ta process kore.'],
      ['Thumbnail / Compare', 'Original ar output dekho. Side by Side duita pasapashi, Split Slider diye overlay compare koro. Animated GIF/WebP-er jonno Replay ache. Kichu format-e preview encoding-er ager pixels dekhay.'],
      ['Download / Download ZIP', 'Row theke ekta output nao, ba batch-er successful output gula ZIP-e nao. Remove shudhu oi file-ta soray; Clear All puro queue khali kore.'],
    ],
  },
  {
    title: '5 · Animation, support ar offline',
    items: [
      ['GIF ↔ WebP', 'Supported browser-e GIF ar WebP duidike animation rakhe. Ek shomoy ekta animation; animation export-e Target KB nei. Onno format-e shudhu first frame save hoy.'],
      ['Format Support', 'Ei browser kon format import ar export korte pare dekho. HEIC/HEIF import kora jay; HEIC output .heic. SVG output pixel wrap kore, editable vector banay na.'],
      ['Offline Guide / Offline ZIP', 'ZIP download kore extract koro, tarpor HTML file browser-e kholo. Internet charao same workspace use kora jay; codec support browser-er upor depend kore.'],
    ],
  },
];

export function BanglishGuide({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog ref={ref} aria-labelledby="banglish-guide-title" lang="bn-Latn"
      className="fixed inset-0 m-auto w-[calc(100%-1.5rem)] max-w-2xl max-h-[88vh] overflow-auto rounded-xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-950/60"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
        <div>
          <h2 id="banglish-guide-title" className="text-lg font-bold text-slate-900">Bangla Guide (Banglish)</h2>
          <p className="mt-1 text-sm text-slate-600">Kun button ki kore, shohoj Banglay dekho.</p>
        </div>
        <button type="button" autoFocus onClick={onClose} aria-label="Close Bangla Guide"
          className="rounded-md p-2 text-slate-700 hover:bg-slate-100 focus-visible:outline-red-700"><X className="h-5 w-5" /></button>
      </div>
      <div className="space-y-3 p-4 sm:p-6">
        {sections.map((section, index) => (
          <details key={section.title} open={index === 0} className="rounded-lg border border-slate-200 bg-slate-50">
            <summary className="cursor-pointer rounded-lg px-4 py-3 text-sm font-semibold text-slate-900">{section.title}</summary>
            <dl className="space-y-3 border-t border-slate-200 px-4 py-3 text-sm">
              {section.items.map(([name, description]) => (
                <div key={name}>
                  <dt className="font-semibold text-slate-900" lang="en">{name}</dt>
                  <dd className="mt-0.5 leading-relaxed text-slate-700">{description}</dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </div>
    </dialog>
  );
}
