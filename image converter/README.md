# LocalConvert 1.1.2

A static image converter and batch resizer. JPG, PNG, WebP, AVIF, HEIC/HEIF, GIF, BMP, ICO, TIFF and SVG work as input and output formats for still images. HEIF exports as .heic. AVIF can use a local codec when the browser cannot decode or encode it. There is no server, Gemini integration, or API key.

## Develop

Requires Node.js 22.14 or newer. Node.js 24 is used for deployment.

```sh
cd "image converter"  # from the repository root; skip if you extracted the source ZIP
npm ci
npm run dev
```

`npm run check` runs the type check, regression tests, and production build. Serve `dist/` for production or run `npm run preview`; the build also places `LocalConvert-Offline-Standalone.zip` there. For the optional offline browser smoke test, install Python packages Playwright and Pillow, then run `python tests/smoke_chromium.py /path/to/chromium` after building. The test opens file:// with networking disabled and checks converted pixels, all ZIP entries, 320px layout, and target-size feedback.

Run `python tests/smoke_roundtrip.py /path/to/chromium` to check every format offline, with the native AVIF paths disabled. [Codec source and licence notices](THIRD-PARTY.md).

## Limits

- Inputs over 64 MiB or dimensions over 8,192 px on a side or 40 megapixels are rejected. Each batch holds up to 20 images, and conversion runs one image at a time. Use smaller batches for very large files.
- Animation and multi-page inputs produce a single raster image. SVG output embeds PNG pixels rather than reconstructing editable vectors.
- Browser codec support varies. Target size adjusts encoding quality, not dimensions; an output above the target is labelled.
- Use trusted inputs. Re-encoding does not preserve source EXIF, GPS, or color profiles; this is not a forensic metadata audit.
