"""Package LocalConvert's Chromium OCR extension with only pinned local assets."""
import gzip
import io
import json
import struct
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
MODULES = ROOT.parent / "image converter" / "node_modules"
MANIFEST = json.loads((ROOT / "manifest.json").read_text())
DEST_NAME = f"LocalConvert-Chromium-Extension-v{MANIFEST['version']}.zip"

# The bundled Bengali best-int package carries two options for Tesseract's
# legacy classifier. Our packaged core is LSTM-only and cannot use them.
LEGACY_BENGALI_CONFIG = {
    b"segsearch_max_futile_classifications",
    b"classify_misfit_junk_penalty",
}

def clean_bengali_config(compressed):
    data = gzip.decompress(compressed)
    # Tesseract traineddata: a count followed by signed 64-bit offsets.
    # Component 0 is config; absent components have an offset of -1.
    count, = struct.unpack_from("<i", data)
    if not 1 < count <= 64:
        raise ValueError("Unexpected Bengali traineddata directory")
    directory = f"<{count}q"
    offsets = struct.unpack_from(directory, data, 4)
    header_end = 4 + struct.calcsize(directory)
    present = [offset for offset in offsets if offset != -1]
    if (len(present) < 2 or offsets[0] != header_end or present != sorted(set(present))
            or present[-1] >= len(data)):
        raise ValueError("Unexpected Bengali traineddata component layout")
    start, end = present[:2]
    kept, removed = [], set()
    for line in data[start:end].splitlines(keepends=True):
        words = line.split(maxsplit=1)
        key = words[0] if words else None
        if key in LEGACY_BENGALI_CONFIG:
            removed.add(key)
        else:
            kept.append(line)
    if removed != LEGACY_BENGALI_CONFIG:
        raise ValueError("Bengali model config changed; review the LSTM compatibility patch")
    config = b"".join(kept)
    difference = end - start - len(config)
    patched = (data[:4] +
               struct.pack(directory, *(offset - difference if offset >= end else offset for offset in offsets)) +
               config + data[end:])
    output = io.BytesIO()
    with gzip.GzipFile(filename="", fileobj=output, mode="wb", compresslevel=9, mtime=0) as archive:
        archive.write(patched)
    return output.getvalue()

def main(destination):
    if (MANIFEST.get("permissions") != ["storage"] or MANIFEST.get("optional_permissions") != ["clipboardRead"]
            or any(MANIFEST.get(key) for key in ("host_permissions", "optional_host_permissions", "content_scripts"))):
        raise SystemExit("Only session storage and optional clipboard reading are allowed; no tab or host permissions.")
    if MANIFEST.get("background") or MANIFEST.get("action", {}).get("default_popup") != "popup.html":
        raise SystemExit("The toolbar action must open the local popup without a background tab launcher.")
    assets = {
        key: ROOT / key
        for key in ("manifest.json", "popup.html", "popup.css", "popup.js", "snip-clipboard.mjs", "receipt.mjs", "line-reader.mjs", "README.txt")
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
            content = file.read_bytes()
            if key == "vendor/lang/ben.traineddata.gz":
                content = clean_bengali_config(content)
            archive.writestr(item, content)
    with ZipFile(output) as archive:
        if set(archive.namelist()) != set(assets) or archive.testzip() is not None:
            raise SystemExit("The extension ZIP is incomplete or damaged.")
    print(f"Verified {output}: {len(assets)} files")
    return output

if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
