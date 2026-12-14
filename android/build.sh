#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
: "${ANDROID_JAR:?Set ANDROID_JAR to Android SDK platforms/android-35/android.jar}"
: "${ANDROID_BUILD_TOOLS:?Set ANDROID_BUILD_TOOLS to Android SDK build-tools/35.0.0}"
: "${LOCALCONVERT_KEYSTORE:?Set LOCALCONVERT_KEYSTORE to a private app-signing keystore}"
: "${LOCALCONVERT_KEY_PASSWORD:?Set LOCALCONVERT_KEY_PASSWORD in the build environment}"
if [[ $# -lt 1 ]]; then echo "Usage: $0 standalone-web.zip [output.apk]" >&2; exit 2; fi
input="$(realpath "$1")"
output="$(realpath -m "${2:-$PWD/LocalConvert-Android-1.1.3.apk}")"
[[ ! -e "$output" ]] || { echo "Refusing to replace existing output" >&2; exit 2; }
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work"/{assets,classes,dex}
python3 - "$input" "$here/web/download-bridge.js" "$work/assets/LocalConvert-Offline.html" <<'PY'
import sys
from pathlib import Path
from zipfile import ZipFile
source, bridge, target = map(Path, sys.argv[1:])
with ZipFile(source) as archive:
    html = archive.read("LocalConvert-Offline.html").decode("utf-8")
    for name in sorted(archive.namelist()):
        parts = name.split("/")
        if len(parts) == 2 and parts[0] == "third-party" and parts[1] not in ("", ".", ".."):
            notice = target.parent / name
            notice.parent.mkdir(exist_ok=True)
            notice.write_bytes(archive.read(name))
assert html.count("</head>") == 1
script = bridge.read_text(encoding="utf-8")
assert "</script" not in script.lower()
addition = """
<style>a[href="./LocalConvert-Offline-Standalone.zip"]{display:none!important}</style>
<script>
""" + script + """
</script>
"""
Path(target).write_text(html.replace("</head>", addition + "</head>"), encoding="utf-8")
PY
tools="$ANDROID_BUILD_TOOLS"
"$tools/aapt2" compile --dir "$here/res" -o "$work/resources.zip"
"$tools/aapt2" link -o "$work/resources.apk" -I "$ANDROID_JAR" --manifest "$here/AndroidManifest.xml" -A "$work/assets" "$work/resources.zip"
source="$here/src/dev/localconvert/app/MainActivity.java"
if [[ -n "${ECJ_JAR:-}" ]]; then
  java -jar "$ECJ_JAR" -8 -proc:none -bootclasspath "$ANDROID_JAR" -d "$work/classes" "$source"
else
  javac -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d "$work/classes" "$source"
fi
python3 - "$work" <<'PY'
import sys
from pathlib import Path
from zipfile import ZipFile
folder = Path(sys.argv[1])
with ZipFile(folder / "classes.jar", "w") as archive:
    for item in sorted((folder / "classes").rglob("*.class")):
        archive.write(item, item.relative_to(folder / "classes"))
PY
"$tools/d8" --release --min-api 26 --lib "$ANDROID_JAR" --output "$work/dex" "$work/classes.jar"
python3 - "$work" <<'PY'
import sys
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
folder = Path(sys.argv[1])
assert (folder / "dex/classes.dex").is_file()
with ZipFile(folder / "resources.apk", "a", compression=ZIP_DEFLATED) as archive:
    archive.write(folder / "dex/classes.dex", "classes.dex")
PY
"$tools/zipalign" -f 4 "$work/resources.apk" "$work/aligned.apk"
"$tools/apksigner" sign --ks "$LOCALCONVERT_KEYSTORE" --ks-key-alias "${LOCALCONVERT_KEY_ALIAS:-localconvert}" \
  --ks-pass env:LOCALCONVERT_KEY_PASSWORD --key-pass env:LOCALCONVERT_KEY_PASSWORD \
  --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true --out "$output" "$work/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$output"
"$tools/zipalign" -c 4 "$output"
"$tools/aapt2" dump badging "$output"
sha256sum "$output"
