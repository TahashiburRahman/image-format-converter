---
name: localconvert-maintenance
description: Use when changing or checking LocalConvert formats, comparison previews, offline packages, or GitHub Pages discoverability.
---

# Maintain LocalConvert

1. Read the root `AGENTS.md` and [maintainer guide](../../../docs/MAINTAINING.md). Keep processing in the browser, without uploads, accounts, external codecs at runtime, or analytics.
2. Keep actual downloads separate from display fallbacks. Animate real GIF/WebP files in the inspector, keep still exports on the first frame, and label previews that show pixels before encoding.
3. From `image converter/`, run `npm run check` and the relevant Chromium smoke tests. For preview changes, run `python tests/smoke_preview.py /path/to/chromium`; for animation codecs, also run `python tests/smoke_animation.py /path/to/chromium --stress`.
4. Keep README, changelog, source ZIP and download links consistent with what shipped. For GitHub Pages, check the live project URL, self-canonical routes, sitemap, media URLs, and offline ZIP after deployment. Report only platform tests actually run.

For file-size caps, run `python tests/smoke_target_size.py /path/to/chromium` after building and verify every file in the batch independently.

When changing user-facing text, keep the Convert & Resize workspace label, README screenshots, and website share metadata in sync.

Update the Bengali-script guide when converter controls change. Keep control names in English as shown in the app.

For OCR changes, run `smoke_ocr.py` and `smoke_ocr_browser_adapters.py`. The adapter test checks stubbed APIs, not actual AI recognition or translation accuracy. For RAW changes, run `smoke_raw_preview.py` with real compatible ARW, NEF, DNG, and CR3 files. Check the Bangla Guide as a page and make sure switching workspace modes preserves the queue and OCR edits.
