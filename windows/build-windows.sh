#!/usr/bin/env bash
set -euo pipefail
version=2.2.0
src=$(cd -- "$(dirname -- "$0")" && pwd)
offline=$(realpath "${1:?Usage: build-windows.sh path/to/offline.zip [output.zip]}")
out=$(realpath -m -- "${2:-$src/LocalConvert-Windows-v$version-x64.zip}")
mkdir -p -- "$(dirname -- "$out")"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
as --64 "$src/launcher.s" -o launcher.o
ld -Ttext=0x1000 -Tdata=0x2000 -e start launcher.o -o launcher.elf
objcopy -O binary -j .text launcher.elf launcher-code.bin
objcopy -O binary -j .data launcher.elf launcher-data.bin
python3 "$src/make_pe.py" "$version"
python3 - "$offline" "$src/README.txt" "$out" "$version" <<'PY'
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

source_path, readme_path, output_path = map(Path, sys.argv[1:4])
version = sys.argv[4]
web_version = version.removesuffix(".0")
readme = readme_path.read_bytes()
if f"(version {version})".encode() not in readme:
    raise SystemExit("Windows package README and launcher versions differ")

with ZipFile(source_path) as source:
    html = source.read("LocalConvert-Offline.html")
    if b"Content-Security-Policy" not in html or f"LocalConvert Toolbox v{web_version}:".encode() not in html:
        raise SystemExit("Expected the secured LocalConvert v2.2 offline bundle")
    with NamedTemporaryFile(prefix=".windows-release-", suffix=".zip", dir=output_path.parent, delete=False) as tmp:
        output_temp = Path(tmp.name)
    try:
        with ZipFile(output_temp, "w", ZIP_DEFLATED, compresslevel=9) as archive:
            def write(name, data):
                archive.writestr(ZipInfo(name, (2000, 1, 1, 0, 0, 0)), data,
                                 compress_type=ZIP_DEFLATED, compresslevel=9)
            write("LocalConvert.exe", Path("LocalConvert.exe").read_bytes())
            write("LocalConvert-Offline.html", html)
            write("README.txt", readme)
            for name in sorted(source.namelist()):
                parts = name.split("/")
                if len(parts) == 2 and parts[0] == "third-party" and parts[1] not in ("", ".", ".."):
                    write(name, source.read(name))
        output_temp.chmod(0o644)
        output_temp.replace(output_path)
    finally:
        output_temp.unlink(missing_ok=True)
PY
