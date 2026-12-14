(() => {
  const native = window.LocalConvertAndroid;
  if (!native || document.querySelector('[data-android-download-bridge]')) return;
  const style = document.createElement('style');
  style.dataset.androidDownloadBridge = 'true';
  style.textContent = 'a[href="./LocalConvert-Offline-Standalone.zip"]{display:none!important}';
  document.head.append(style);
  let transferring = false;
  function status(message) {
    let node = document.querySelector('[data-android-save-status]');
    if (!node) {
      node = document.createElement('div');
      node.dataset.androidSaveStatus = 'true';
      node.setAttribute('role', 'status');
      Object.assign(node.style, {
        position: 'fixed', zIndex: '100', bottom: '1rem', left: '1rem', right: '1rem',
        padding: '.75rem', background: '#0f172a', color: 'white', borderRadius: '.65rem',
        textAlign: 'center', pointerEvents: 'none',
      });
      document.body.append(node);
    }
    node.textContent = message;
    clearTimeout(status.timer);
    status.timer = setTimeout(() => node.remove(), 4000);
  }
  async function save(url, name) {
    if (transferring) { status('An export is already being prepared.'); return; }
    transferring = true;
    let token;
    try {
      const blob = await (await fetch(url)).blob();
      if (blob.size > 64 * 1024 * 1024) {
        status('This Android export exceeds 64 MiB. Download individual images or a smaller batch.');
        return;
      }
      token = native.begin(name, blob.type, blob.size);
      if (!token) throw new Error();
      for (let offset = 0; offset < blob.size; offset += 128 * 1024) {
        const part = new Uint8Array(await blob.slice(offset, offset + 128 * 1024).arrayBuffer());
        let binary = '';
        for (let i = 0; i < part.length; i += 8192) binary += String.fromCharCode(...part.subarray(i, i + 8192));
        if (!native.append(token, btoa(binary))) throw new Error();
      }
      if (!native.finish(token)) throw new Error();
      token = null;
    } catch {
      status('Could not prepare this download. Finish the current save or try a smaller file.');
    } finally {
      if (token) native.abort(token);
      transferring = false;
    }
  }
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[download]');
    if (!link || !link.href.startsWith('blob:')) return;
    event.preventDefault();
    void save(link.href, link.download);
  }, true);
})();
