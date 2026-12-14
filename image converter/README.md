# LocalConvert Toolbox v1.0 Full Remastered

**Convert & Resize** is a single browser workspace for converting and resizing one image or a batch. JPG, PNG, WebP, AVIF, HEIC/HEIF, GIF, BMP, ICO, TIFF and SVG work as input and output formats for still images. Animated GIF and WebP can also be converted in both directions. HEIF exports as .heic. AVIF can use a local codec when the browser cannot decode or encode it. There is no server, Gemini integration, or API key.

## Develop

Requires Node.js 22.14 or newer. Node.js 24 is used for deployment.

```sh
cd "image converter"  # from the repository root; skip if you extracted the source ZIP
npm ci
npm run dev
```

`npm run check` runs the type check, regression tests, and production build. Serve `dist/` for production or run `npm run preview`; the build also places `LocalConvert-Offline-Standalone.zip` there. For the optional offline browser smoke test, install Python packages Playwright and Pillow, then run `python tests/smoke_chromium.py /path/to/chromium` after building. The test opens file:// with networking disabled and checks converted pixels, all ZIP entries, 320px layout, and target-size feedback.

Run `python tests/smoke_roundtrip.py /path/to/chromium` to check every format offline, with the native AVIF paths disabled. Run `python tests/smoke_animation.py /path/to/chromium --stress` to test both animation directions and limits. Run `python tests/smoke_preview.py /path/to/chromium` to check both previews play, deterministic still exports, and the narrow layout and keyboard controls. [Codec source and licence notices](THIRD-PARTY.md).

## Limits

- Inputs over 64 MiB or dimensions over 8,192 px on a side or 40 megapixels are rejected. Each batch holds up to 20 images, and conversion runs one image at a time. Use smaller batches for very large files.
- One animated GIF or WebP per queue. Animations are limited to 16 MiB input, 32 MiB output, 120 frames, 2.1 MP per frame, and 72 MP across all frames. Animated export requires browser ImageDecoder support and does not support Target KB.
- The GIF format has a 256-color palette, binary transparency and 10 ms timing increments; sub-10 ms delays can play differently across browsers. Other outputs from GIF/WebP animations save their first frame. The converter does not preserve animation from other formats. SVG output embeds PNG pixels rather than reconstructing editable vectors.
- Target KB limits each JPG, PNG, ICO, WebP, AVIF or HEIC still to 5–4,000 KB (1 KB = 1,000 bytes). The converter may reduce dimensions, quality, or ICO entries to fit. Nothing over the cap is exported. Run `python tests/smoke_target_size.py /path/to/chromium` after building.
- Use trusted inputs. Re-encoding does not preserve source EXIF, GPS, or color profiles; this is not a forensic metadata audit.

The top-left বাংলা গাইড explains each control in Bengali script and keeps button names in English. It is bundled in the offline HTML. After changes to available controls, run `python tests/smoke_workspace_options.py /path/to/chromium`.

**Batch Size → Limit file size too** keeps the chosen fitted dimensions under a user-entered size limit or reports an error. Use Pad for exact dimensions without cropping. This combination is available for JPG, PNG, WebP, AVIF, and HEIC stills. Run `python tests/smoke_dimensions_limit.py /path/to/chromium` after building.

Each row has independent W/H fields and an aspect lock. Unlocked rows pad instead of stretching and use transparent bars in alpha-capable formats. Test row edits with `python tests/smoke_row_dimensions.py /path/to/chromium`.

Run `python tests/smoke_responsive.py /path/to/chromium` to check the built hosted app at 320–1280 px, including the resize controls, deferred Bengali font, security policy, and export feedback.

Image to Text runs Tesseract in a browser worker. The hosted build includes 50 optional OCR languages, with Bangla, English, and Hindi baked into the offline bundle. Run the smoke_ocr.py test after building. Browser-provided handwriting recognition is optional and device-dependent. The editor returns recognized text in its original language.
