# LocalConvert maintenance

## How it works

React manages a queue of files selected by the user. `src/utils/imageProcessor.ts` reads the browser image or TIFF decoder, calculates bounded canvas dimensions, then applies rotation, crop, resize and encoding. ZIP exports reserve output names case-insensitively to avoid overwrites when extracted. Inputs and outputs stay on the device; there is no backend, database, or API.

HEIC/HEIF stills and non-native AVIF inputs use a lazy-loaded local decoder; HEIC, AVIF and GIF output uses a disposable local worker when required. The Android wrapper allows local blob workers and WASM without enabling general JavaScript evaluation. The [codec notices and relinking instructions](../image%20converter/THIRD-PARTY.md) ship alongside all editions.

## Build, test, and publish

- Run `npm ci`, then `npm run check` from `image converter/`. Vite builds the static site under `dist/`, including the single-file offline ZIP.
- Run the [offline Chromium smoke test](../image%20converter/README.md#develop) after building. For a native release, also try file picking, one conversion, and a saved output on the actual platform before claiming native runtime support.
- Also run `python tests/smoke_heif.py /path/to/chromium` in the app directory after building. It exercises real synthetic HEIC/HEIF bytes, corrupt-file handling, offline downloads, and the Android-style content security policy.
- Run `python tests/smoke_roundtrip.py /path/to/chromium` to verify the 10-format round trip in the offline UI without native AVIF.
- For animation changes, run `python tests/smoke_animation.py /path/to/chromium --stress`. Inspect frame counts, timing and repeats in both output formats.
- GitHub Actions deploys the web app to this repository's GitHub Pages project path. It does not touch other GitHub Pages repositories.
- The root `image converter.zip` is the app source snapshot, not a runtime. Rebuild it from the tracked files under `image converter/` with those paths relative to that directory. Never include dependencies, generated builds, or signing keys.
- The Windows launcher is intentionally thin and opens the adjacent offline HTML in the default browser. On Linux x64, run `bash windows/build-windows.sh 'image converter/dist/LocalConvert-Offline-Standalone.zip'` with GNU binutils, unzip and Python 3. The package is unsigned; use the browser version if your device doesn't trust it.
- Build Android from the same web bundle using the [Android wrapper instructions](../android/README.md). Keep the signing key and its credentials outside the repository. Publish the verified APK, Windows ZIP, offline HTML ZIP, and checksums as separate release assets.

## Preview and discovery checks

- After building, run `python tests/smoke_preview.py /path/to/chromium` to confirm both animation directions move in the inspector, the TIFF preview fallback displays, and the downloaded still preserves the first frame.
- The only canonical site root is [the GitHub Pages project URL](https://tahashiburrahman.github.io/image-format-converter/). Keep root and guide titles, social cards, canonical links, demo metadata, and the [sitemap](https://tahashiburrahman.github.io/image-format-converter/sitemap.xml) aligned. New guides should answer a different conversion question, not duplicate existing pages.
- Check the home page with JavaScript disabled as well as enabled. The static summary and guide links should remain available without JavaScript; conversion itself needs it. Search indexing and ranking are not guaranteed by a successful deployment.

- When changing Target KB, run `python tests/smoke_target_size.py /path/to/chromium` after building. Check actual per-file bytes in a ZIP, not file-size labels. Test the one-file action and the ZIP action in the same Convert & Resize workspace.

- Keep the top-left বাংলা গাইড in sync with the available controls. Run `python tests/smoke_workspace_options.py /path/to/chromium` for guide navigation, input and drop handling, fit behavior, transparent padding, transforms, and per-file overrides.

- When Dimensions and a size limit are combined, run `python tests/smoke_dimensions_limit.py /path/to/chromium`. Check the downloaded raster dimensions and byte count together; impossible limits must not create smaller or oversized files.

- Check inline sizing with `python tests/smoke_row_dimensions.py /path/to/chromium`: locked ratios are per source, unlocked PNG padding is transparent, JPG padding is opaque, and untouched batch limits remain in effect.

- Use `python tests/smoke_roundtrip.py /path/to/chromium --all-pairs` for all 90 directional still-format pairs. This validates synthetic fixtures, not every possible input variant.

- Run the hosted responsive smoke test at phone, tablet and desktop widths. It checks that control edges are hit-testable, not just that the document has no horizontal scroll.
- The hosted entry point enforces a Content Security Policy. TIFF metadata and pixel decoding run inside a disposable worker with a time limit; parsers and platform memory still impose limits, so only open trusted input. Folder drag-and-drop has a scan budget as well as a batch limit.

- OCR loads only the selected language packs. Run the smoke_ocr.py test after building to verify sample recognition, offline packs, editable/copyable output, and that user files are not uploaded. OCR_LANG_CACHE points to an optional local folder of verified raw model files for offline builds.
- Camera RAW input converts an embedded rendered JPEG preview, not sensor data. The worker enforces file limits and rejects containers with no readable preview.

### OCR stress cases

The Chromium smoke test covers Bangla–English and Hindi–English in one image, a blank image, and preserving edits when retrying a multiscale page as a whole image. Whole-page OCR can omit tiny rows despite high reported confidence. A separate real-handwritten MNIST digit sample was misread; erased and handwritten text are not reliably recoverable. AI grammar and translation adapters are checked with test doubles; no actual local model accuracy is asserted. The Bangla grammar draft is translated from the English suggestion, not a native Bangla proofread.

The OCR picker accepts up to eight images; it processes files sequentially in the order received from the browser. If the on-device Translator is supported, the picker click starts language-model preparation before OCR completes. Translation results do not replace original OCR text. An English copy of English source text is labeled Original text, not AI translated. Bangla grammar drafts are generated via English on supported browsers, not by proofing Bangla directly. Keep real user images out of source and test only with their local copy.

## Toolbox v1.0 Full web edition

Use `?tool=all` for the directory or a tool ID (for example `?tool=image-to-pdf`) for a direct link. `src/tools/catalog.ts` lists scope and limitations; implementations load only when selected. Keep local file caps and the hosted CSP. Never enable PDF JavaScript or insert user HTML into a live DOM. Office reflow is not a fidelity-preserving export, and bank statement parsing must refuse unknown layouts instead of guessing amounts. Run `tests/smoke_toolbox.py` and the focused tool smokes after a production build. Toolbox versioning does not rename the GitHub Pages project or replace old native release assets.

### OCR on slow connections

Standard hosted OCR uses the verified fast language set and a compressed engine asset, retaining the more accurate Bangla model in mixed Bangla and English mode; Reading Assist can use the bundled higher-accuracy language models. The standalone edition continues to use bundled English, Bangla and Hindi without a download. Asset loading, the first reading and optional checks have separate deadlines. A completed reading is shown immediately and kept if an optional check fails, unless the user intentionally replaces it. The larger rereader is skipped on slow connections and data saver. Run tests/smoke_ocr_speed.py with --slow to exercise a cold Android-like Chromium profile at roughly 0.56 Mbps, as well as blocked asset recovery.

### Optional English-to-Bangla model

The hosted site lets users explicitly download the model when their browser lacks native translation. Never start this download while opening OCR or reading an image. A worker runs quantized inference with remote models disabled; existing OCR and native translation remain independent. The browser may cache model assets, but the Offline ZIP excludes them. Run tests/smoke_bangla_download.py against the production build to test real translation with native Translator disabled. The browser build does not use the Node CUDA backend; use ONNXRUNTIME_NODE_INSTALL_CUDA=skip with npm ci.
