import { rmSync } from 'node:fs';

for (const path of ['../dist', '../dist-standalone', '../public/LocalConvert-Offline-Standalone.zip', '../public/third-party']) {
  rmSync(new URL(path, import.meta.url), { recursive: true, force: true });
}
