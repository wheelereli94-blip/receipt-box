// Sharing helpers. navigator.share() must start inside the tap itself
// (iPhone Safari refuses it after a slow await), so every file passed here
// must already be built before the tap handler calls shareNow().

/** True when this browser can share these files (for example to Messages or Mail). */
export function canShareFiles(files) {
  try {
    return Boolean(files && files.length && navigator.share && navigator.canShare && navigator.canShare({ files }));
  } catch {
    return false;
  }
}

/**
 * Open the phone's share sheet right away.
 * Tries files + text, then text (+ url) only, then runs onFallback().
 * Resolves to 'shared', 'cancelled' or whatever onFallback resolves to.
 */
export function shareNow({ title = '', text = '', url = '', files = [], onFallback }) {
  const fallback = () => Promise.resolve(onFallback ? onFallback() : 'failed');
  let data = null;
  if (canShareFiles(files)) {
    data = { files, title, text };
  } else if (typeof navigator !== 'undefined' && navigator.share) {
    data = { title, text };
    if (url) data.url = url;
  }
  if (!data) return fallback();
  let p;
  try {
    p = navigator.share(data); // called synchronously, inside the tap
  } catch {
    return fallback();
  }
  return p.then(() => 'shared', (e) => (e && e.name === 'AbortError' ? 'cancelled' : fallback()));
}

/** Copy text to the clipboard. Resolves true when it worked. */
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // try the old way below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
