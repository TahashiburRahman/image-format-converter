# LocalConvert contributor notes

The app lives in `image converter/`. Run `npm ci` and `npm run check` there. Test changes to file picking, conversion and saving in both the hosted app and offline HTML. Do not add an upload endpoint, remote script, API key, analytics, or permissions to perform local conversion.
Preserve two-way still-image conversion, the bounded local decoder and workers, and the distributed source/licence notices. AVIF import and export must work without native browser AVIF support.

Keep the root README focused on using the app. Update the [architecture and release notes for maintainers](docs/MAINTAINING.md) when build, download, or verification steps change. Never claim a build was tested on a device if only its package was verified.

For repeatable preview, packaging, and GitHub Pages checks, use the [LocalConvert maintenance skill](.agents/skills/localconvert-maintenance/SKILL.md). Keep the original animated source and downloaded output distinct from any still preview. Use the project site at `https://tahashiburrahman.github.io/image-format-converter/`; do not change the account's portfolio or root Pages settings.

Target KB is a hard per-image cap in decimal bytes. Never export an oversized file as a successful capped conversion.

Keep LocalConvert Toolbox as the web edition name and Convert & Resize as the unified workspace label. Keep public titles and share cards consistent with the site.

Update the Bengali-script guide when converter controls change. Keep control names in English as shown in the app.

For Image to Text, keep the original image and extracted text local. Load OCR languages only as needed, keep low-confidence and AI readings separate from accepted text, and do not overwrite manual edits. RAW input is an embedded preview, not sensor decoding or RAW export.

Toolbox modules live in src/tools/. Keep new tools in All Tools, and preserve the main converter and OCR entry points. Never claim Office reflows preserve exact layout or parse an unknown financial statement by guessing.
