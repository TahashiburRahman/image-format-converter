<p align="center">
  <a href="https://tahashiburrahman.github.io/image-format-converter/"><img src="docs/images/banner.svg" alt="LocalConvert Toolbox: free image, PDF, Office, OCR and QR tools"></a>
</p>

<h1 align="center">LocalConvert Toolbox v2.5.5</h1>

<p align="center"><strong>Convert and resize. Keep your images yours.</strong></p>
<p align="center">Free browser tools for images, OCR, PDFs, documents and QR codes.<br>No uploads. No account. No daily quota.</p>

## [Open LocalConvert Toolbox →](https://tahashiburrahman.github.io/image-format-converter/)

[**Convert &amp; Resize**](https://tahashiburrahman.github.io/image-format-converter/) · [**Image to Text**](https://tahashiburrahman.github.io/image-format-converter/?tool=ocr) · [**Extension ZIP ↓**](https://tahashiburrahman.github.io/image-format-converter/downloads/LocalConvert-Chromium-Extension.zip) · [**All Tools**](https://tahashiburrahman.github.io/image-format-converter/?tool=all) · [**Animation demo**](#a-little-bonus-animated-gif--webp) · [**Offline downloads**](#downloads) · [**বাংলা গাইড**](https://tahashiburrahman.github.io/image-format-converter/?guide=bn)

> **Current downloads:** [LocalConvert on GitHub Pages](https://tahashiburrahman.github.io/image-format-converter/downloads/) is the official download page. The web app is v2.5.5, the Chromium extension is v2.5.6, and the Windows, Android and Offline HTML packages are v2.2.0. The v2.0.0 entry under GitHub Releases is historical.

> [!TIP]
> **Image to Text:** Turn images into editable text, then try **Clean up text** for a separate cleanup draft. The recognized text stays unchanged unless you choose to apply the draft.

## Receipt Scanner for Chromium

[**Download the v2.5.6 extension**](https://tahashiburrahman.github.io/image-format-converter/downloads/LocalConvert-Chromium-Extension.zip). Extract the ZIP, open `chrome://extensions` (or `edge://extensions`), enable Developer mode and select **Load unpacked**. Pin the extension if you like. Click its toolbar icon to open the scanner right under it, without a new tab. Keep the popup open until you copy the ID; closing it clears the scan.

**Updating an installed copy?** If you extract into a new folder, remove the old unpacked entry, then choose **Load unpacked** and select the new folder containing `manifest.json`. **Reload** alone still uses the old folder. Check that Chrome or Edge shows **2.5.6** before testing.

Use the large **Choose image file** button, or **Take a screenshot** to see how to snip and paste only a receipt area. It reads the whole image in Bangla and English, highlights a labeled **Transaction ID** or **Reference Number** when it can, and keeps a separate editable **Arrange receipt** draft with grouped Bangla and English fields under **Full OCR text and Arrange receipt**. Compare the zoomed ID and highlighted look-alike characters against the screenshot, then check the confirmation box to enable **Copy ID**. This does not verify payment. The scanner does not upload receipts, read other tabs or fill customer forms automatically.

On Windows, **Take a screenshot** asks Windows to open its Rectangle Snipping Tool. Use optional **Auto-paste next copied image**, then reopen the popup after your snip; or paste manually. A saved-only image still requires **Choose image file**. No background clipboard reading or automatic screen capture.

For a direct app install, use **Install web app** on the site when Chrome or Edge offers it. That installs the website as an app, not the toolbar extension.

## Convert & Resize

Convert an iPhone photo to JPG, or resize up to 20 images and download them together in one ZIP.

[![Featured tools: iPhone HEIC to JPG or PNG, bulk resize and file-size limit, JPG to PNG, and image to ICO](docs/images/featured-conversions.svg)](https://tahashiburrahman.github.io/image-format-converter/)

### iPhone HEIC → JPG or PNG

Open iPhone photos in apps, on devices, or in forms that don’t accept HEIC.

### Bulk resize with a file-size limit

Resize up to 20 images at once, set a per-image 2 MB or 4 MB cap, and download the batch as a ZIP.

### JPG → PNG

Save a PNG copy when a tool requires it. This does not restore detail lost to JPEG compression.

### Image → ICO

Turn a logo or image into a favicon or Windows icon, with one size or multiple sizes in the same file.

Drop one image or a batch into **Convert & Resize**. Choose **Save as** and resize or convert in the same workspace. **Target KB** caps each still image at up to **4 MB (4,000 KB)**. Works with JPG, PNG, ICO, WebP, AVIF, and HEIC. The converter may reduce dimensions to fit. Large images are limited by your device and browser.

Use each image’s **W / H** fields for different output sizes. The lock preserves each image’s own ratio; unlock for independent dimensions and transparent padding in compatible formats.

Need a specific batch width and height **and** a maximum file size? Use **Batch Size → Limit file size too**. Choose **Pad** to keep exact dimensions without cropping. If the file cannot meet the limit at those dimensions, LocalConvert won’t silently shrink it.

**Camera RAW → image:** Open ARW, CR3, NEF, or DNG in the existing converter when the file has an embedded JPEG preview. Resize that preview to JPG, PNG, WebP, or another supported still output. Large previews are limited to 8 MP to reduce memory use. This is not full sensor development or RAW export.

## Image to Text

[**Open Image to Text →**](https://tahashiburrahman.github.io/image-format-converter/?tool=ocr)

1. **Read:** Select or drop images, or use **Take a screenshot** to snip and paste only the area you want. LocalConvert does not capture your screen or tab. File batches keep their original order.
2. **Check receipt IDs:** For a single receipt with a recognizable label, compare the zoomed ID with the OCR readings. Confirm the characters before copying the ID. For Bengali receipts, choose **বাংলা + English**.
3. **Arrange:** Try **Clean up text** for a separate editable draft. It uses on-device AI for English only when the browser already has it ready; otherwise, basic cleanup works locally for Bangla and English. The button does not download an AI model or translate text.
4. **Review and export:** Check suggested changes before applying the draft. Edit individual results, combine pages into one editor, copy the text, or save a TXT file.

**50 OCR language packs** are available on the web, including Bangla, English, Hindi, Arabic, Japanese, and Simplified and Traditional Chinese. Packs load on demand, with download progress on first use. The Offline ZIP includes Bangla, English and Hindi.

<details>
<summary>Reading Assist, handwriting and OCR limits</summary>

**Reading Assist** can take an extra pass on faint or tiny text. On the website, a second on-device OCR model checks uncertain English entries in numbered screenshots when needed; the offline HTML uses its bundled reader. Compatible desktop browsers can offer an optional on-device handwriting candidate for selected languages without overwriting the original result. Review difficult handwriting, missing text and uncertain matches against the original image.

</details>

## What’s in the Toolbox

**Convert & Resize** and **Image to Text** stay at the top. **All Tools** groups the newer tools so the main converter stays uncluttered.

| Group | Try |
| --- | --- |
| PDF | Image → PDF, Merge PDF, PDF → JPG, PDF → Text |
| Office & text | Text → Word, Word → Text, editable text from an image or PDF |
| Tables & data | CSV ↔ Excel, Word tables → Excel, PDF tables → CSV |
| Images & codes | Invert Image, Text → Image, QR generator, QR/barcode/Wi-Fi scanning |

PDF text tools read the existing text layer. Use **PDF → JPG**, then **Image to Text**, for scanned pages. Office printouts use a basic reflow rather than the original Office layout. XLSX exports omit hidden rows, columns and formula results; they are not a redaction tool. Review inferred table columns and bank-statement figures before using them. Wi-Fi scans never connect to a network, and their downloadable result may contain a password.

## A little bonus: animated GIF ↔ WebP

Both previews move, so you can see the animation survived the conversion.

![Looping screen recording: LocalConvert converts an animated GIF to WebP, then converts that WebP back to GIF. Both the original and converted previews animate.](docs/images/animation-demo.gif)

[Watch the MP4 with playback controls](https://tahashiburrahman.github.io/image-format-converter/animation-demo/). Convert one animation at a time in a recent Chrome or Edge browser. Exporting an animation to other formats keeps only its first frame.

**Formats:** JPG, PNG, WebP, AVIF, HEIC/HEIF, GIF, BMP, ICO, TIFF, and SVG. SVG export wraps pixels rather than tracing editable vectors.

[Workspace screenshot](docs/images/converter.jpg) · [HEIC to JPG](https://tahashiburrahman.github.io/image-format-converter/heic-to-jpg/) · [JPG to HEIC](https://tahashiburrahman.github.io/image-format-converter/jpg-to-heic/) · [AVIF to PNG](https://tahashiburrahman.github.io/image-format-converter/avif-to-png/)

## Downloads

**The web app is v2.5.5 and the Chromium extension is v2.5.6. The Windows, Android, and Offline HTML packages remain v2.2.** [Pick a download](https://tahashiburrahman.github.io/image-format-converter/downloads/) or [check package hashes](https://tahashiburrahman.github.io/image-format-converter/SHA256SUMS.txt).

| Edition | How to use it |
| --- | --- |
| [Windows x64 ZIP](https://tahashiburrahman.github.io/image-format-converter/downloads/LocalConvert-Windows-v2.2.0-x64.zip) | Extract the whole ZIP. The unsigned EXE opens the bundled converter in your browser. |
| [Android 8+ APK](https://tahashiburrahman.github.io/image-format-converter/downloads/LocalConvert-Android-v2.2.0.apk) | Signed APK for direct installation; not on Google Play. |
| [Offline HTML ZIP](https://tahashiburrahman.github.io/image-format-converter/LocalConvert-Offline-Standalone.zip) | Extract and open the HTML in a modern browser; no install. |

[Developer setup and tests](image%20converter/README.md) · [Changelog](CHANGELOG.md) · [Release validation](docs/RELEASE-VALIDATION.md) · [Download the source ZIP](https://github.com/TahashiburRahman/image-format-converter/archive/refs/heads/main.zip)
