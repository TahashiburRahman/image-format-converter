# LocalConvert contributor notes

The app lives in `image converter/`. Run `npm ci` and `npm run check` there. Test changes to file picking, conversion and saving in both the hosted app and offline HTML. Do not add an upload endpoint, remote script, API key, analytics, or permissions to perform local conversion.
HEIC/HEIF is import-only. Preserve the pinned local decoder, dedicated worker, and distributed source/licence notices; leave AVIF import and export detection independent.

Keep the root README focused on using the app. Update the [architecture and release notes for maintainers](docs/MAINTAINING.md) when build, download, or verification steps change. Never claim a build was tested on a device if only its package was verified.
