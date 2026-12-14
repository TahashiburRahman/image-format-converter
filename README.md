# LocalConvert

![LocalConvert: convert and resize images without uploading them](docs/images/banner.svg)

**Convert and resize. Keep your images yours.**

Free image converter and resizer. No uploads, no account, no daily quota.

[**Open the converter →**](https://tahashiburrahman.github.io/image-format-converter/) · [Animation demo](#animated-gif--webp) · [Offline downloads](#downloads) · [বাংলা গাইড](https://tahashiburrahman.github.io/image-format-converter/?guide=bn)

## Why use LocalConvert?

| When you need to… | What LocalConvert does |
| --- | --- |
| Convert photos you'd rather keep private | Processes files on your device instead of sending them to a conversion server. |
| Get through a folder without a daily quota | Converts up to 20 files per batch, one at a time, and downloads results as a ZIP. Start another batch whenever you need. |
| Open an iPhone photo on another device | Converts HEIC/HEIF to JPG or PNG. You can also export to HEIC. |
| Keep an animation moving | Converts GIF to animated WebP and back while preserving frame order, timing within format limits, and loops. |

Drop one image or a batch into **Convert & Resize**. Choose **Save as** and resize or convert in the same workspace. **Target KB** caps each still image at up to **4 MB (4,000 KB)**. Works with JPG, PNG, ICO, WebP, AVIF, and HEIC. The converter may reduce dimensions to fit. Large images are limited by your device and browser.

Use each image’s **W / H** fields for different output sizes. The lock preserves each image’s own ratio; unlock for independent dimensions and transparent padding in compatible formats.

Need a specific batch width and height **and** a maximum file size? Use **Batch Size → Limit file size too**. Choose **Pad** to keep exact dimensions without cropping. If the file cannot meet the limit at those dimensions, LocalConvert won’t silently shrink it.

## Animated GIF ↔ WebP

**v1.2:** Both the original and converted animation play in the comparison window. Use **Replay animation** to restart them.

![Looping screen recording: LocalConvert converts an animated GIF to WebP, then converts that WebP back to GIF. Both the original and converted previews animate.](docs/images/animation-demo.gif)

[Watch the MP4 with playback controls](https://tahashiburrahman.github.io/image-format-converter/animation-demo/). Convert one animation at a time in a recent Chrome or Edge browser. Exporting an animation to other formats keeps only its first frame.

**Formats:** JPG, PNG, WebP, AVIF, HEIC/HEIF, GIF, BMP, ICO, TIFF, and SVG. SVG export wraps pixels rather than tracing editable vectors.

[Workspace screenshot](docs/images/converter.jpg) · [HEIC to JPG](https://tahashiburrahman.github.io/image-format-converter/heic-to-jpg/) · [JPG to HEIC](https://tahashiburrahman.github.io/image-format-converter/jpg-to-heic/) · [AVIF to PNG](https://tahashiburrahman.github.io/image-format-converter/avif-to-png/)

## Downloads

| Edition | How to use it |
| --- | --- |
| [Windows x64 ZIP](https://github.com/TahashiburRahman/image-format-converter/releases/download/v1.2.0/LocalConvert-Windows-x64.zip) | Extract the whole ZIP. The unsigned EXE opens the bundled converter in your browser. |
| [Android 8+ APK](https://github.com/TahashiburRahman/image-format-converter/releases/download/v1.2.0/LocalConvert-Android-1.2.0.apk) | Signed preview for sideloading; not on Google Play. |
| [Offline HTML ZIP](https://tahashiburrahman.github.io/image-format-converter/LocalConvert-Offline-Standalone.zip) | Extract and open the HTML in a modern browser; no install. |

[Developer setup and tests](image%20converter/README.md) · [Changelog](CHANGELOG.md) · [Download the source ZIP](https://github.com/TahashiburRahman/image-format-converter/raw/refs/heads/main/image%20converter.zip)
