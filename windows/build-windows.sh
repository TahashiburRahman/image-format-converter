#!/usr/bin/env bash
set -euo pipefail
offline=$(realpath "${1:?Usage: build-windows.sh path/to/offline.zip}")
cd "$(dirname "$0")"
unzip -p "$offline" LocalConvert-Offline.html > LocalConvert-Offline.html
test -s LocalConvert-Offline.html
as --64 launcher.s -o launcher.o
ld -Ttext=0x1000 -Tdata=0x2000 -e start launcher.o -o launcher.elf
objcopy -O binary -j .text launcher.elf launcher-code.bin
objcopy -O binary -j .data launcher.elf launcher-data.bin
python3 make_pe.py
python3 - <<'PY'
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
with ZipFile("LocalConvert-Windows-x64.zip", "w", ZIP_DEFLATED, compresslevel=9) as archive:
    for name in ("LocalConvert.exe", "LocalConvert-Offline.html", "README.txt"):
        archive.writestr(ZipInfo(name, (2000, 1, 1, 0, 0, 0)), Path(name).read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
PY
