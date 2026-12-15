"""Assemble the signed Android artifact and verify the build's Pages downloads."""
from hashlib import sha256
from json import loads
from pathlib import Path
from sys import argv
from zipfile import ZIP_DEFLATED, ZipFile

version = '2.2.0'
assets = Path(__file__).resolve().parent / f'v{version}'
dist = Path(argv[1]).resolve()
downloads = dist / 'downloads'
downloads.mkdir(parents=True, exist_ok=True)
apk = downloads / f'LocalConvert-Android-v{version}.apk'
windows = downloads / f'LocalConvert-Windows-v{version}-x64.zip'
offline = dist / 'LocalConvert-Offline-Standalone.zip'

def digest(path):
    return sha256(path.read_bytes()).hexdigest()

manifest = loads((assets / 'android.json').read_text(encoding='utf-8'))
if manifest['version'] != version or not 0 < manifest['size'] < 32 * 1024 * 1024:
    raise SystemExit('Android manifest version or size is invalid.')
if not 1 <= len(manifest['parts']) <= 40:
    raise SystemExit('Android part count is invalid.')

digest_apk = sha256()
temp_apk = apk.with_suffix('.apk.tmp')
try:
    with temp_apk.open('wb') as output:
        for index, record in enumerate(manifest['parts'], 1):
            part = assets / f'android.{index:03}.part'
            data = part.read_bytes()
            if len(data) != record['size'] or len(data) > 1_200_000 or sha256(data).hexdigest() != record['sha256']:
                raise SystemExit(f'Android component {index} did not pass its checksum.')
            digest_apk.update(data)
            output.write(data)
    if temp_apk.stat().st_size != manifest['size'] or digest_apk.hexdigest() != manifest['sha256']:
        raise SystemExit('Signed Android APK does not match the verified original.')
    with ZipFile(temp_apk) as z:
        expected = {'AndroidManifest.xml','classes.dex','assets/LocalConvert-Offline.html'}
        if not expected <= set(z.namelist()) or z.testzip() is not None:
            raise SystemExit('Signed Android APK has missing or damaged components.')
        android_html = z.read('assets/LocalConvert-Offline.html')
        if b'LocalConvert Toolbox v2.2' not in android_html or b'Content-Security-Policy' not in android_html:
            raise SystemExit('Android package does not contain LocalConvert v2.2.')
    temp_apk.replace(apk)
finally:
    temp_apk.unlink(missing_ok=True)

# Web changes can rebuild a different standalone candidate. The published v2.2
# downloads must still share the HTML already embedded in the signed APK.
if len(argv) == 3 and argv[2] == '--prepare-offline':
    if sha256(android_html).hexdigest() != manifest['standalone_html_sha256']:
        raise SystemExit('Android HTML checksum is invalid.')
    offline_tmp = offline.with_suffix('.zip.tmp')
    try:
        with ZipFile(offline) as source, ZipFile(offline_tmp, 'w', ZIP_DEFLATED, compresslevel=9) as target:
            if source.testzip() is not None or source.namelist().count('LocalConvert-Offline.html') != 1:
                raise SystemExit('Offline template ZIP is damaged or ambiguous.')
            for entry in source.infolist():
                data = android_html if entry.filename == 'LocalConvert-Offline.html' else source.read(entry)
                target.writestr(entry, data)
        offline_tmp.replace(offline)
    finally:
        offline_tmp.unlink(missing_ok=True)
    print('Prepared v2.2 standalone HTML from the verified signed Android package.')
    raise SystemExit(0)

with ZipFile(offline) as z:
    if z.testzip() is not None:
        raise SystemExit('Offline HTML ZIP is damaged.')
    standalone = z.read('LocalConvert-Offline.html')
    if b'LocalConvert Toolbox v2.2' not in standalone:
        raise SystemExit('Offline HTML ZIP does not contain LocalConvert v2.2.')
    if sha256(standalone).hexdigest() != manifest['standalone_html_sha256']:
        raise SystemExit('Windows and web must use the same v2.2 HTML as the Android package.')
with ZipFile(windows) as z:
    if z.testzip() is not None or z.read('LocalConvert-Offline.html') != standalone:
        raise SystemExit('Windows package does not match the standalone build.')
    if not z.read('LocalConvert.exe').startswith(b'MZ'):
        raise SystemExit('Windows ZIP is missing its Windows launcher.')

sums = ''.join(f'{digest(path)}  {path.relative_to(dist).as_posix()}\n' for path in (apk,windows,offline))
(dist / 'SHA256SUMS.txt').write_text(sums,encoding='utf-8')
print(sums,end='')
