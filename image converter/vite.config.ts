import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Hosted builds only; standalone HTML has its own offline requirements.
const hostedPolicy = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  "connect-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'localconvert-hosted-content-policy',
      apply: 'build',
      enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('/src/App.tsx')) return code.replace('LocalConvert Toolbox v2.2', 'LocalConvert Toolbox v2.5.3');
      },
      transformIndexHtml(html) {
        return { html: html.replaceAll('LocalConvert Toolbox v2.2', 'LocalConvert Toolbox v2.5.3'), tags: [
          { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: hostedPolicy }, injectTo: 'head-prepend' },
          { tag: 'meta', attrs: { name: 'theme-color', content: '#241734' }, injectTo: 'head' },
          { tag: 'link', attrs: { rel: 'manifest', href: './install/localconvert.webmanifest' }, injectTo: 'head' },
          { tag: 'link', attrs: { rel: 'stylesheet', href: './install/install.css' }, injectTo: 'head' },
          { tag: 'script', attrs: { src: './install/install.js', defer: true }, injectTo: 'head' },
          {
            tag: 'aside', attrs: { class: 'lc-install', 'aria-label': 'Install LocalConvert' }, injectTo: 'body-prepend',
            children: [
              { tag: 'p', children: 'LocalConvert v2.5.3 · Scan receipts and more' },
              { tag: 'button', attrs: { id: 'lc-install-prompt', type: 'button', hidden: true }, children: 'Install web app' },
              {
                tag: 'details', attrs: { id: 'lc-install-help' },
                children: [
                  { tag: 'summary', children: 'Install web app' },
                  { tag: 'p', children: 'In Chrome or Edge, use the install icon in the address bar if available, or look for Install app in the browser menu. The web app may need internet access to load tools.' },
                ],
              },
              {
                tag: 'a',
                attrs: { class: 'lc-receipt-download', href: './downloads/LocalConvert-Chromium-Extension.zip', download: 'LocalConvert-Chromium-Extension.zip' },
                children: 'Download Receipt Scanner (.zip)',
              },
              { tag: 'a', attrs: { href: './downloads/' }, children: 'All downloads' },
              { tag: 'span', attrs: { id: 'lc-install-status', role: 'status', tabindex: '-1' } },
            ],
          },
        ] };
      },
    },
  ],
});
