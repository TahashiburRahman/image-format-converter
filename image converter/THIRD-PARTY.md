# Codec notices and source

LocalConvert uses the unmodified `heif-dec` JavaScript loader and WebAssembly from [@ai-ecoverse/wasm-libheif 1.23.7-1](https://registry.npmjs.org/@ai-ecoverse/wasm-libheif/-/wasm-libheif-1.23.7-1.tgz). It runs for HEIC/HEIF input and AVIF decoding when native decode fails and does not upload the source. That package contains libheif 1.23.7 and libde265 1.1.3 (LGPL-3.0-or-later), dav1d (BSD-2-Clause), and components listed in the distributed notice files. This notice describes the decoder components, not a licence grant for unrelated project code.

- [Exact pinned npm distribution with licences and relinkable objects](https://registry.npmjs.org/@ai-ecoverse/wasm-libheif/-/wasm-libheif-1.23.7-1.tgz)
- [Upstream build recipe, pinned input tarballs, and patches](https://github.com/ai-ecoverse/homescoop/tree/main/packages/libheif)
- [libheif 1.23.7 source](https://github.com/strukturag/libheif/tree/v1.23.7) and [libde265 1.1.3 source](https://github.com/strukturag/libde265/tree/v1.1.3)

To use a modified decoder: follow the dependency's README and run its `share/libheif/relink/relink.sh` against your rebuilt libraries. Replace `bin/heif-dec` and `bin/heif-dec.wasm` in the pinned local package, then run `npm run build` from the app source without reinstalling dependencies. The hosted and standalone builds use those replacement files. The Windows ZIP opens the same standalone HTML. Build a separate signed APK from the replacement HTML if you want to load it in the Android wrapper.


## Local HEIC and AVIF encoder

The export worker uses [Heifer at faad851](https://github.com/HarpeLm/Heifer/tree/faad851bc885b5aa0d0b6ddcd1d30b317eccb52e), 1.5.0, MIT or Apache-2.0, with a small Rust wrapper and wasm-bindgen 0.2.129 (MIT or Apache-2.0). Source, exact dependency lock, build script and licence files are in `codecs/heif-avif/`. Run `bash codecs/heif-avif/rebuild.sh` with the pinned Rust toolchain and CLI to rebuild the browser assets, then run `npm run build`. HEVC may be subject to patents; open-source licence terms do not grant universal patent clearance.

Single-frame GIF output uses [gifenc 1.0.3](https://registry.npmjs.org/gifenc/-/gifenc-1.0.3.tgz), MIT, with its licence distributed alongside the build.

## Bengali guide font

The Bengali guide includes two locally bundled WOFF2 subsets of [Noto Sans Bengali](https://github.com/google/fonts/tree/b9b4b56be4f67f120752a756f39299b47366223c/ofl/notosansbengali), licensed under the SIL Open Font License 1.1. The original font is `NotoSansBengali[wdth,wght].ttf` (SHA-256 `dcd42978094e584a849c84a51450eeac40c8826057d566ea6d4b9627a403a05a`). Both subsets retain Bengali shaping tables. The 600-weight header subset contains only the letters needed for “বাংলা গাইড” and is inlined in the hosted CSS. The full guide subset includes U+0980–09FF, U+200C–200D, and U+25CC at weights 400–700. The hosted browser downloads the latter when the guide opens; both fonts are inlined in the offline HTML. The licence is in `src/assets/fonts/NotoSansBengali-OFL.txt` in source and `third-party/NOTO-SANS-BENGALI-OFL.txt` in hosted and offline packages.

## OCR

Tesseract.js 7.0.0, Tesseract.js Core 7.0.0, and the Tesseract language data are Apache-2.0. Bengali, English, and Hindi come from pinned @tesseract.js-data npm packages. Additional language files are verified SHA-256 downloads from [Tesseract tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast/tree/87416418657359cb625c412a48b6e1d6d41c29bd) and are hosted with the app. Browser-provided Translator and Prompt models are not distributed by LocalConvert.

### Optional second OCR model

The hosted English screenshot rereader uses [PaddlePaddle en_PP-OCRv5_mobile_rec ONNX](https://huggingface.co/PaddlePaddle/en_PP-OCRv5_mobile_rec_onnx/tree/3fafbc3b5dcf93dd72add9f48368be8a3a2cd33b), Apache-2.0, with [ONNX Runtime Web 1.24.3](https://github.com/microsoft/onnxruntime/tree/v1.24.3), MIT. The public build includes the pinned licenses and runtime third-party notices under the OCR model assets. The app downloads those assets from its own site and runs inference locally with WebAssembly. It does not send images to the model publisher. The generated alphabet is from the pinned model's inference configuration. The standalone ZIP does not bundle this additional model.

## Toolbox PDF and code libraries

[PDF.js](https://mozilla.github.io/pdf.js/) (Apache-2.0) parses and renders PDFs. [pdf-lib](https://pdf-lib.js.org/) (MIT) creates and merges PDFs. [node-qrcode](https://github.com/soldair/node-qrcode) (MIT) encodes QR codes. [ZXing for JavaScript](https://github.com/zxing-js/library) is distributed with an Apache-2.0 license; it decodes codes from local image pixels without opening URL results. The exact versions are pinned in the lockfile and the license texts ship with the web and standalone builds.

### Optional English-to-Bangla translation

[Paar-en-bn by Udgam Labs](https://huggingface.co/udgamlabs/Paar-en-bn/tree/7ead4df9382146546848c13c3c17fcc5d42a27d4) is Apache-2.0. The browser worker uses [Transformers.js 3.8.1](https://github.com/huggingface/transformers.js/tree/3.8.1) (Apache-2.0) and its ONNX Runtime Web 1.22 preview (MIT; runtime notices included). The build pins the model revision and verifies artifact hashes, and distributes the model license and notices beside the assets. This option is downloaded from the app's own origin, not a remote translation API, and does not send text or images to the model publisher. It is not bundled in the standalone ZIP.
