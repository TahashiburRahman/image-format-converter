(() => {
  'use strict';
  const promptButton = document.getElementById('lc-install-prompt');
  const help = document.getElementById('lc-install-help');
  const status = document.getElementById('lc-install-status');
  let deferredPrompt;
  let installed = matchMedia('(display-mode: standalone)').matches;

  function render(message = '') {
    const focused = document.activeElement === promptButton || help.contains(document.activeElement);
    promptButton.hidden = installed || !deferredPrompt;
    help.hidden = installed || !!deferredPrompt;
    status.textContent = installed ? 'Web app installed.' : message;
    if (focused) {
      if (installed || status.textContent) status.focus();
      else if (!help.hidden) help.querySelector('summary').focus();
      else promptButton.focus();
    }
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    if (installed) return;
    event.preventDefault();
    deferredPrompt = event;
    render();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferredPrompt = undefined;
    render();
  });
  promptButton.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    const prompt = deferredPrompt;
    deferredPrompt = undefined;
    try {
      await prompt.prompt();
      installed ||= (await prompt.userChoice).outcome === 'accepted';
      render();
    } catch {
      render('Install prompt unavailable. Try the browser menu.');
    }
  });
  render();
  if (window.isSecureContext && 'serviceWorker' in navigator) {
    const worker = new URL('../localconvert-sw.js', document.currentScript.src);
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(worker).catch(() => {
        // The browser menu may still offer installation without a worker.
      });
    }, { once: true });
  }
})();
