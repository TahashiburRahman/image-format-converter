# LocalConvert 1.1.1

A static image converter and batch resizer. The browser processes local files using its image decoders and Canvas plus local HEIC/HEIF decoding and BMP, TIFF and ICO helpers. HEIC/HEIF is input only; AVIF import and export are detected separately. There is no server, Gemini integration, or API key.

## Develop

Requires Node.js 22.14 or newer. Node.js 24 is used for deployment.

```sh
cd "image converter"  # from the repository root; skip if you extracted the source ZIP
npm ci
npm run dev
```

`npm run check` runs the type check, regression tests, and production build. Serve `dist/` for production or run `npm run preview`; the build also places `LocalConvert-Offline-Standalone.zip` there. For the optional offline browser smoke test, install Python packages Playwright and Pillow, then run `python tests/smoke_chromium.py /path/to/chromium` after building. The test opens file:// with networking disabled and checks converted pixels, all ZIP entries, 320px layout, and target-size feedback.

[HEIF decoder source and licence notices](THIRD-PARTY.md).

## Limits

- Inputs over 64 MiB or dimensions over 8,192 px on a side or 40 megapixels are rejected. Very large batches can still exceed browser memory; use smaller batches.
- Animation and multi-page inputs produce a single raster image. SVG output embeds PNG pixels rather than reconstructing editable vectors.
- Browser codec support varies. Target size adjusts encoding quality, not dimensions; an output above the target is labelled.
- Use trusted inputs. Re-encoding does not preserve source EXIF, GPS, or color profiles; this is not a forensic metadata audit.
