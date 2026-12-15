/* Only handle navigation to the app entry. No caching, telemetry, or file interception. */
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || (url.pathname !== scope.pathname && url.pathname !== scope.pathname + 'index.html')) return;
  event.respondWith(fetch(request).catch(() => new Response(
    'LocalConvert Toolbox is offline. Reconnect to open the web app. For offline receipt OCR, use the Chromium extension if you already installed it.',
    {
      headers: { 'Content-Type': 'text/plain; charset=UTF-8', 'Cache-Control': 'no-store' },
      status: 503,
    },
  )));
});
