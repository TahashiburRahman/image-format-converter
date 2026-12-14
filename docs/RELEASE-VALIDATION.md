# Release validation

LocalConvert's public web build and the offline HTML ZIP now share a release checklist. A passing check verifies the named behavior and fixture, not every format variant or browser.

| Area | What to verify |
| --- | --- |
| OCR record safety | Replacing a scan clears the previous output, including on an empty, invalid or cancelled replacement. A same-scan reread never overwrites manual page edits or the combined editor. Verify the clipboard and downloaded file, not just labels. |
| OCR usefulness | Check clean and small/blurred Bangla and English, mixed-script lines, two ordered pages, the alternate reading, copy, TXT export and cold language-pack loading. Compare names, dates, IDs and amounts against the scan. |
| Text cleanup | English AI is optional and ready-only; other OCR language settings use basic cleanup. Keep the source editor independent. Verify that an untrustworthy draft cannot change labeled personnel fields or identifiers. Model output in routing tests is a labeled stub, not an accuracy benchmark. |
| File conversion | Check representative image decoders, all supported still-format directions, movement in both GIF/WebP directions, comparison preview, dimensions/byte caps, ZIP duplicate names and embedded DSLR preview limits. |
| PDF and Office | Verify ordered PDF merge, timeout and cancellation, page caps, expected annotation removal, and usable CSV/Office/image/PDF tools with synthetic documents. |
| Native packages | Check the Windows x64 launcher metadata and archive CRC, the Android APK signature, alignment, permissions, and source HTML parity. Smoke the bundled page separately from claiming a native install. |
| Defensive checks | Run the npm dependency audit. Test the actual distributed HTML's content policy, no network transfer of user files, responsive UI in light and dark, and safe handling of invalid files and ordinary resource limits. |

Pages deployment runs the typecheck, unit tests, production build, npm audit and focused Chromium browser gates. To rerun the larger suite, use the tests in `image converter/tests` with the Python dependencies in `tests/requirements.txt`; see [maintaining LocalConvert](MAINTAINING.md) for the individual commands and optional fixtures.

**Limits:** Chromium viewport emulation does not certify a physical Android phone, iOS Safari, or the legacy Windows and Android packages. A dependency audit only covers known advisories in its database. Use trusted files, compare OCR against the original before HR use, and do not treat Excel export as a redaction tool or PDF merge as a general-purpose PDF sanitizer.
