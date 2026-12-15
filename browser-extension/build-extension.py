"""Package LocalConvert's Chromium OCR extension with only pinned local assets."""
import json
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
MODULES = ROOT.parent / "image converter" / "node_modules"
MANIFEST = json.loads((ROOT / "manifest.json").read_text())
DEST_NAME = f"LocalConvert-Chromium-Extension-v{MANIFEST['version']}.zip"

def main(destination):
    if any(MANIFEST.get(key) for key in ("permissions", "host_permissions", "content_scripts")):
        raise SystemExit("The scanner must not read tabs, other sites, or files not supplied by the user.")
    if MANIFEST.get("background") or MANIFEST.get("action", {}).get("default_popup") != "popup.html":
        raise SystemExit("The toolbar action must open the local popup without a background tab launcher.")
    assets = {
        key: ROOT / key
        for key in ("manifest.json", "popup.html", "popup.css", "popup.js", "receipt.mjs", "line-reader.mjs", "README.txt")
    }
    assets.update({f"icons/{n}.png": ROOT / "icons" / f"{n}.png" for n in (16, 32, 48, 128)})
    assets.update({
        "vendor/tesseract.min.js": MODULES / "tesseract.js/dist/tesseract.min.js",
        "vendor/worker.min.js": MODULES / "tesseract.js/dist/worker.min.js",
        "vendor/tesseract-core-lstm.wasm.js": MODULES / "tesseract.js-core/tesseract-core-lstm.wasm.js",
        "vendor/TESSERACT-LICENSE.md": MODULES / "tesseract.js/LICENSE.md",
        "vendor/CORE-LICENSE.txt": MODULES / "tesseract.js-core/LICENSE",
        "vendor/LANGUAGE-LICENSE.txt": ROOT.parent / "image converter/public/ocr/LICENSE.txt",
    })
    for lang in ("eng", "ben"):
        assets[f"vendor/lang/{lang}.traineddata.gz"] = MODULES / f"@tesseract.js-data/{lang}/4.0.0_best_int/{lang}.traineddata.gz"
    image = ROOT.parent / "image converter"
    assets["vendor/rereader/alphabet.json"] = image / "src/assets/ocr-rereader-alphabet.json"
    for name in ("inference.onnx", "ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs",
                 "ort-wasm-simd-threaded.wasm", "ORT-LICENSE.txt", "ORT-NOTICES.txt", "PADDLE-LICENSE.txt"):
        assets[f"vendor/rereader/{name}"] = image / "public/ocr/rereader" / name
    destination.mkdir(parents=True, exist_ok=True)
    output = destination / DEST_NAME
    with ZipFile(output, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for key, file in sorted(assets.items()):
            item = ZipInfo(key, date_time=(2000, 1, 1, 0, 0, 0))
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            item.compress_type = ZIP_DEFLATED
            archive.writestr(item, file.read_bytes())
    with ZipFile(output) as archive:
        if set(archive.namelist()) != set(assets) or archive.testzip() is not None:
            raise SystemExit("The extension ZIP is incomplete or damaged.")
    print(f"Verified {output}: {len(assets)} files")
    return output

if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
