# Changelog

## 2.5.6 Chromium extension

- Open Windows Snipping Tool in Rectangle mode when supported, and optionally accept one new clipboard image when the scanner is reopened. Saved-only files still use the picker.
- Remove two irrelevant legacy Bengali OCR settings and replace the unreliable Chrome draft-model call with local receipt grouping.

## 2.5.5

- Add Take a screenshot instructions and an explicit file choice. Only the selected rectangle the user pastes is read; screen and tab capture are not used.
- Keep the unchanged v2.2 downloads aligned with the verified signed Android payload while publishing web updates.

## 2.5.4

- Read one user-selected tab, window or screen frame on compatible browsers, or paste a screenshot. The sharing stream stops before local OCR.
- Double-check labeled transaction and reference fields on single images using a zoomed crop and local rereading. Show alternative characters, keep the full OCR transcript editable, and require visual confirmation for checked ID copy.
- AI Arrange groups labeled Bangla and English fields, leaves amounts, dates and checked IDs unchanged, and does not request a model download.
- The toolbar scanner preserves case and shows disagreeing readings instead of silently picking one. The website and README link directly to the updated extension ZIP. Native download labels stay at v2.2.

## 2.5.3

- Polish the toolbar scanner: a prominent screenshot button, readable light and dark layouts, and immediate ID copy feedback beside the result. Keep the original image and OCR details available on demand.
- Refresh the website and download page with clearer extension and platform links. The source ZIP now contains the current full repository; signed Android, Windows and offline HTML downloads stay on v2.2.

## 2.5.2

- Open the receipt scanner in a compact popup under the toolbar icon instead of a new tab. Review and copy the ID first; expand the full OCR text and AI Arrange when needed.
- Keep scans local and clear receipt data when the popup closes. Existing Windows, Android, and offline packages are unchanged.

## 2.5.1

- Require an explicit visual receipt check before enabling ID copy; editing the ID clears that confirmation.
- Added a Chromium Receipt Scanner with local Bangla/English OCR, editable full text, and labeled transaction/reference extraction.
- Added a separate AI Arrange draft with ready on-device assistance and a local fallback that preserves ID text.
- Added a web app install option and direct extension ZIP download on the website.
- Existing Windows, Android, and Offline HTML packages stay at v2.2.


## LocalConvert Toolbox v2.2.0

- Publish matching v2.2 Windows x64, signed Android, and Offline HTML downloads with SHA-256 checksums. The standalone bundle uses its built-in OCR packs on both desktop files and the Android app’s local WebView origin.
- A replacement scan always starts a new record. A blank, unreadable, or cancelled replacement cannot be copied or downloaded as the previous record. Rereading keeps deliberate edits per image and in the combined editor.
- Separate **Read images again** from **Clean up text**. Cleanup uses only an already-ready browser model with English selected; labeled personnel fields, numbers and identifiers must survive unchanged. Remove the obsolete Translator shortcut.
- Exclude hidden worksheet rows and columns and cached formula results from Excel export; do not interpret visual styling as redaction.
- Ship a restrictive Content Security Policy with the standalone HTML and move PDF merge to a cancellable, time-bounded worker. Merging removes page links and actions. Browser regression gates and a dependency audit run before the Pages build is published.
- Retry small English screenshot grids when the evidence supports it. Reading Assist can show a separate icon-reduced alternate without replacing the first reading.
- Add an editable AI Arrange draft with a lightweight Bangla/English cleanup fallback. Keep the extracted text unchanged unless the user applies the draft.

## Toolbox v1.0.0 Full Remastered

- Remove automatic translation, grammar suggestions, and the 51 MB translation-model download. Keep full-image OCR, editable text, and clipboard and TXT exports.
- Give the initial HTML a lightweight gradient intro.
- Refresh the README and keep the toolbox version labeled Full.
- Remove icon-only gutter noise from supported numbered screenshots in mixed-language OCR.

- Reduce first-load OCR data with compressed engine delivery and faster standard language models. Show download progress and keep the first readable result if an optional pass times out.

- Keep Convert & Resize and Image to Text up front and add a searchable All Tools directory.
- Add browser-local PDF, Office, table, image and QR/barcode tools without a paid API, account or file upload.
- Label basic Office reflows, inferred tables and supported bank-statement formats. Original LocalConvert releases remain available.

## 2.0.0

- Remove the OCR focus and crop controls. Translate recognized Bangla and English segments separately and show a clear unavailable state when local translation does not work.

- Add a local AI second pass for uncertain English text in numbered screenshots and a system-aware light/dark theme.

- Start OCR and local translation when images are selected; read the whole image by default. Add ordered OCR batches, per-image editing, and a combine button.

- Label AI-translated output and allow separate, copyable and editable English grammar suggestions and their Bangla translations on compatible browsers.
- Explain that OCR confidence does not cover omitted lines. Crop and append a reading without losing text already in the editor.

- Add Image to Text in the same Convert & Resize workspace, with 50 on-demand OCR languages and three bundled offline languages.
- Add an editable OCR result, Copy Text and TXT download, crop controls, contrast-assisted retry, and an optional browser-local AI image reading candidate.
- Add editable Bangla and English translation boxes with browser-local translation when available.
- Make বাংলা গাইড a separate page instead of a popup.
- Open embedded JPEG previews from compatible ARW, NEF, DNG, and CR3 files. Full sensor decoding and RAW export are not included.

## 1.2.3

- Keep all resize options visible at narrow widths, use a shorter tablet header, and enlarge mobile touch targets.
- Flag files that grow after conversion, show full input labels, clarify the offline guide, and simplify the mobile intro.
- Load the full Bengali WOFF2 only when the guide opens, with a small inline font for the header label.
- Apply a hosted Content Security Policy, isolate TIFF decoding in a time-bounded worker, and cap folder traversal.

## 1.2.0 (v1.2)

- Update the web, offline HTML, Windows, and Android packages for v1.2.

- Edit each image’s output width and height directly in its row. Each lock follows that image’s ratio, and unlocked rows use transparent padding in compatible formats. Move shared dimensions to the **Batch Size** button and apply any active Target KB limit to inline sizes.

- Combine custom Dimensions and a per-image file-size limit for JPG, PNG, WebP, AVIF, and HEIC stills. Keep the fitted size or report that the limit cannot be met.

## 1.1.3 Full

- Add a top-left বাংলা গাইড with Bengali-script explanations and the original English control names, available offline too.
- Expose transparent padding for compatible outputs. Fix multi-file drops and the offline file picker from other tabs, align dimension limits with the processing limits, and preserve the chosen resampling filter in Target KB mode.
- Improve per-file resize controls and reset queue filters when clearing a batch.

- Use “Convert and resize. Keep your images yours.” on the site, README banner, and share card.
- Merge Bulk Resizer and Converter into **Convert & Resize**. Resize and convert in one workspace, with ZIP export for batches.
- Add 2 MB (2,000 KB) and 4 MB (4,000 KB) presets and enforce the selected decimal byte cap per image. Never produce an oversized download in Target KB mode.
- Add size caps for PNG and ICO, alongside JPG, WebP, AVIF, and HEIC. Scale down when needed while preserving the requested format. Smaller ICOs may have fewer embedded icon sizes.
- Refresh the hosted app and offline HTML ZIP. Windows and Android installers remain on the original 1.1.3 release.

## 1.1.3 Remastered

- Play both animation files in the inspector, default to Side by Side, and add a replay control. Still exports continue to use the first frame.
- Use a PNG preview for TIFF downloads. Label pre-encoding previews, show conversion warnings in the inspector, and restore keyboard focus when it closes.
- Record a fresh inline README demo and serve the Remastered offline ZIP from the website. The original Windows and Android release files are unchanged.
- Add crawlable help links to the homepage, video and social metadata for the demo, and a maintenance skill for preview and release checks.

## 1.1.3

- Convert animated GIF to animated WebP and back, including frame order, delays, transparency and loop intent. GIF rounds delays to 10 ms and reduces color and alpha precision.
- Limit animation inputs to one at a time, 16 MiB, 120 frames, 2.1 MP per frame and 72 MP total. Target KB remains still-only.
- Show whether the selected output keeps the animation or saves just the first frame. Add a browser-recorded README demo.

## 1.1.2

- Export HEIF images as .heic, and import and export AVIF with local fallbacks when the browser cannot do either natively.
- Add single-frame GIF export. All ten listed formats now accept input and produce output.
- Put detected input beside the output picker without adding a tab. Test both directions from the offline UI.

- Cap each batch at 20 images to reduce device load. There is no daily quota.
- Add three static conversion guides, a sitemap, and direct links with the output preselected.

## 1.1.1

- Import HEIC/HEIF still photos locally and convert them to JPEG, PNG, or any other supported output. No new output format.
- Report AVIF import and export separately using a decoder probe and a Canvas encoder check.
- Add a README banner, actual converter screenshot, and link-preview artwork.

## 1.1.0

- Add a browser-ready GitHub Pages build beside the offline HTML and source ZIPs.
- Make image picking the first step and keep conversion controls usable at narrow widths.
- Preserve all files in ZIP exports when filenames collide, reject unsupported encoders instead of silently writing PNG with the wrong extension, and flag outputs that miss the requested size.
- Bound image and canvas sizes, remove unused server and Gemini dependencies, and test clean source builds and offline conversions.
- Package an unsigned Windows x64 launcher and a signed Android 8+ preview. Static checks only for the native packages.
