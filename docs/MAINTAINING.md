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
- The public source download is GitHub’s current branch archive, including the extension source. The root `image converter.zip` is a legacy app source snapshot, not the current release or a runtime. Never include dependencies, generated builds, or signing keys in source snapshots.
- The Windows launcher is intentionally thin and opens the adjacent offline HTML in the default browser. On Linux x64, run `bash windows/build-windows.sh 'image converter/dist/LocalConvert-Offline-Standalone.zip'` with GNU binutils, unzip and Python 3. The package is unsigned; use the browser version if your device doesn't trust it.
- Build Android from the same web bundle using the [Android wrapper instructions](../android/README.md). Keep the signing key and its credentials outside the repository. Publish the verified APK, Windows ZIP, Offline HTML ZIP and checksums on the project’s download page. Pages assembles the hash-pinned v2.2 signed Android APK, restores that verified HTML into the v2.2 standalone ZIP, then builds Windows against the same bytes. A newer development build never replaces the signed v2.2 payload. Keep signed package bytes and signing credentials separate.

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

Clean up text never starts an AI model download. A ready browser English model may offer an editable suggestion; numbers, filenames and explicit unreadable markers must survive unchanged. Bangla and unsupported browsers use basic cleanup, not a generative model.

The Chromium smoke test covers Bangla–English and Hindi–English in one image, a blank image, and preserving edits when retrying a multiscale page as a whole image. Whole-page OCR can omit tiny rows despite high reported confidence. A separate real-handwritten MNIST digit sample was misread; erased and handwritten text are not reliably recoverable. A test double verifies the optional handwriting candidate stays independent of editable OCR.

The OCR picker accepts up to eight images; it processes files sequentially in the order received from the browser. Keep real user images out of source and test only with their local copy.

## Toolbox v2.2 web edition

Use `?tool=all` for the directory or a tool ID (for example `?tool=image-to-pdf`) for a direct link. `src/tools/catalog.ts` lists scope and limitations; implementations load only when selected. Keep local file caps and the hosted CSP. Never enable PDF JavaScript or insert user HTML into a live DOM. Office reflow is not a fidelity-preserving export, and bank statement parsing must refuse unknown layouts instead of guessing amounts. Run `tests/smoke_toolbox.py` and the focused tool smokes after a production build. Toolbox versioning does not rename the GitHub Pages project. Its download page is the current distribution channel.

### OCR on slow connections

Standard hosted OCR uses the verified fast language set and a compressed engine asset, retaining the more accurate Bangla model in mixed Bangla and English mode; Reading Assist can use the bundled higher-accuracy language models. The standalone edition continues to use bundled English, Bangla and Hindi without a download. Asset loading, the first reading and optional checks have separate deadlines. A completed reading is shown immediately and kept if an optional check fails, unless the user intentionally replaces it. The larger rereader is skipped on slow connections and data saver. Run tests/smoke_ocr_speed.py with --slow to exercise a cold Android-like Chromium profile at roughly 0.56 Mbps, as well as blocked asset recovery.


## v2.5.3 Chromium scanner and web install

The extension build packages pinned Tesseract browser assets and English/Bangla models from the existing npm lockfile. Keep the Manifest V3 package free of host permissions, content scripts and receipt uploads. The manifest declares a toolbar popup and no background tab launcher. Closing the popup discards its current receipt and results. Fixture receipts are synthetic. The packaged scanner identifies labeled fields but does not verify payment or fill forms automatically.

The PWA prompt, extension ZIP link and web version badge are hosted-only. Keep the v2.2 Android, Windows and standalone HTML parity check unchanged. Build the extension with `python3 browser-extension/build-extension.py 'image converter/dist/downloads'` after the normal build. Pages publishes the versioned ZIP plus the stable `downloads/LocalConvert-Chromium-Extension.zip` alias, and checksums both. Use the stable URL in the README and live download pages.

### Web screen input and receipt review

The web screenshot button explains how to use an OS rectangle snip. The Windows extension links to the rectangle-only OS handler. Optional clipboard reading is gated to a brief armed session in the focused popup; it never reads text or watches saved files. Only the input file or clipboard supplies pixels. Keep display and tab capture APIs out of these flows. Browser smoke tests exercise a synthetic paste, not the OS snipping UI. Verify real payments against a trusted source, not OCR. Personal receipts are never committed or uploaded.

The optional receipt glyph benchmark uses 100 deliberately difficult, synthetic ID crops (five fonts, five ID strings, four image conditions). With the shipped fast English model in native Tesseract, 15/100 were exact at original size and 20/100 after a 3× literal single-line reread. The reread corrected nine first-pass misses but changed four correct first readings to wrong results; both passes agreed on the same wrong string 20 times. This stress set does not estimate production receipt accuracy. It includes case, missing/added glyphs, and repeated confusions such as 0/O, 5/S, I/l, 2/Z and 9/g. To reproduce locally, build the language packs, then run `python tests/benchmark_ocr_receipt_glyphs.py` from the app directory with Tesseract, Pillow and the fonts listed in the script. Keep datasets generated and never include customer images.
