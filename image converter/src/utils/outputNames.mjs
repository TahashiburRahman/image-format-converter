// Export flat filenames that remain distinct on case-insensitive systems.
export function safeFilename(name) {
  const cleaned = name.normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '_')
    .trim().replace(/^[.]+|[. ]+$/g, '');
  const stem = cleaned.split('.')[0].trimEnd();
  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(stem)) return '_' + cleaned;
  return cleaned || 'image';
}

export function uniqueArchiveName(used, rawName) {
  const filename = safeFilename(rawName);
  const dot = filename.lastIndexOf('.');
  const base = dot > 0 ? filename.slice(0, dot) : filename;
  const ext = dot > 0 ? filename.slice(dot) : '';
  let candidate = filename;
  for (let i = 2; used.has(candidate.toLowerCase()); i++) candidate = `${base} (${i})${ext}`;
  used.add(candidate.toLowerCase());
  return candidate;
}
