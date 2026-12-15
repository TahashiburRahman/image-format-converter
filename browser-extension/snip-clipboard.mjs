export const RECTANGLE_SNIP = 'ms-screenclip://capture/image?rectangle&enabledModes=RectangleSnip';
const KEY = 'nextReceiptSnip';
const MAX_BYTES = 12 * 1024 * 1024;
const WINDOW_MS = 75_000;
const types = ['image/png', 'image/jpeg', 'image/webp'];

export function validSnipSession(session, now = Date.now()) {
  return !!session && typeof session === 'object' &&
    Number.isSafeInteger(session.expires) && session.expires > now && session.expires - now <= WINDOW_MS &&
    typeof session.token === 'string' && /^[0-9a-f-]{36}$/u.test(session.token) &&
    (session.previous === null || /^[0-9a-f]{64}$/u.test(session.previous));
}

export async function clipboardImage(clipboard) {
  const items = await clipboard.read();
  for (const item of items) {
    const type = types.find(format => item.types.includes(format));
    if (!type) continue; // Never read clipboard text or a non-image format.
    const blob = await item.getType(type);
    if (!blob.size || blob.size > MAX_BYTES || blob.type !== type) throw new Error('Unsupported clipboard image.');
    const bytes = await blob.arrayBuffer();
    const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return {blob, digest: [...sum].map(byte => byte.toString(16).padStart(2, '0')).join('')};
  }
  return null;
}

export function installSnipClipboard({take, help, open, auto, cancel, status, onImage}) {
  const windows = /Win/i.test(navigator.userAgentData?.platform || navigator.platform);
  const input = navigator.clipboard;
  const session = chrome.storage.session;
  let polling, checking = false, generation = 0, approved = false;
  const permission = {permissions: ['clipboardRead']};
  const explain = message => { status.textContent = message; status.hidden = !message; };
  const reveal = () => {help.hidden=false; take.setAttribute('aria-expanded','true');};
  const stopChecking = () => { clearTimeout(polling); polling = undefined; };
  async function disarm() {
    generation++;
    stopChecking();
    cancel.hidden = true;
    await session.remove(KEY).catch(()=>{});
  }
  async function check() {
    if (checking || !windows || !input?.read || !document.hasFocus()) return;
    checking = true;
    const run = generation;
    let pending;
    try {
      pending = (await session.get(KEY))[KEY];
      if (pending && !validSnipSession(pending)) { await disarm(); explain('Auto-paste expired. Paste the image or arm it again.'); return; }
      if (!pending || run !== generation || !await chrome.permissions.contains(permission)) return;
      reveal();
      cancel.hidden = false;
      explain('Waiting for a new copied picture. Reopen the scanner after your Rectangle snip.');
      const image = await clipboardImage(input);
      if (run !== generation || !document.hasFocus() || !validSnipSession(pending)) return;
      if (image && image.digest !== pending.previous) {
        const current = (await session.get(KEY))[KEY];
        if (current?.token !== pending.token || run !== generation) return;
        await disarm();
        if (run + 1 !== generation) return;
        explain('New clipboard image received. Check the receipt before copying its ID.');
        const ext = image.blob.type.split('/')[1];
        onImage(new File([image.blob], 'copied-receipt.' + ext, {type: image.blob.type}));
        return;
      }
    } catch {
      await disarm();
      explain('Could not read the clipboard image. Use Ctrl + V or Choose image file.');
      return;
    } finally {
      checking = false;
    }
    if (validSnipSession(pending) && run === generation && document.hasFocus()) {
      stopChecking();
      polling = setTimeout(()=>void check(), 1000);
    }
  }
  take.href = open.href = RECTANGLE_SNIP;
  take.addEventListener('click', event => {
    if (!windows) {
      event.preventDefault();
      help.hidden = !help.hidden;
      take.setAttribute('aria-expanded', String(!help.hidden));
      return;
    }
    reveal();
    if (!approved) return; // The actual anchor launches without clipboard access.
    event.preventDefault();
    void arm(false).then(ready => {
      if (ready && navigator.userActivation?.isActive) {
        // Let Windows launch its own Rectangle UI. Do not pass a callback,
        // request auto-save, or capture pixels from the tab/window ourselves.
        try { window.location.assign(RECTANGLE_SNIP); } catch { open.focus(); }
      }
    });
  });
  if (!windows) {
    take.removeAttribute('href');
    take.setAttribute('role', 'button');
    take.tabIndex = 0;
    take.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); take.click(); } });
  }
  auto.hidden = !windows || !input?.read;
  open.hidden = !windows;
  async function arm(askPermission) {
    reveal();
    auto.disabled = true;
    const run = ++generation;
    stopChecking();
    try {
      // The permission request must run directly in a user-initiated handler.
      const granted = askPermission ? await chrome.permissions.request(permission) : await chrome.permissions.contains(permission);
      approved = granted;
      if (run !== generation) return;
      if (!granted) { await disarm(); explain('Clipboard access not granted. Use Ctrl + V or Choose image file.'); return; }
      const previous = await clipboardImage(input);
      if (run !== generation) return;
      await session.set({[KEY]: {token:crypto.randomUUID(),expires:Date.now() + WINDOW_MS,previous:previous?.digest ?? null}});
      if (run !== generation) return;
      reveal();
      cancel.hidden = false;
      explain('Auto-paste armed for 75 seconds. Open Snipping Tool, select the rectangle, then reopen the scanner.');
      open.focus();
      return true;
    } catch {
      if (run === generation) { await disarm(); explain('Could not arm auto-paste. Use Ctrl + V or Choose image file.'); }
    } finally {
      auto.disabled = false;
    }
    return false;
  }
  auto.addEventListener('click',()=>{ void arm(true); });
  cancel.addEventListener('click',async ()=>{await disarm();explain('Auto-paste cancelled.');});
  window.addEventListener('focus',()=>void check());
  document.addEventListener('visibilitychange',()=>{if (document.hidden) stopChecking(); else void check();});
  window.addEventListener('blur',stopChecking);
  window.addEventListener('pagehide',stopChecking);
  if (windows) {
    void chrome.permissions.contains(permission).then(value=>{approved=value;}).catch(()=>{});
    void check();
  }
  return () => { void disarm(); explain(''); };
}
