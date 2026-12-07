// shortcut: reads the bundled config.json; swap for the parent admin's API when it exists.
export async function loadConfig() {
  const res = await fetch(chrome.runtime.getURL('config.json'));
  return res.json();
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Unlocks live in storage.session: cleared when the browser closes.
export async function allowUrl(url, minutes) {
  const { allowed = {} } = await chrome.storage.session.get('allowed');
  allowed[url] = Date.now() + minutes * 60_000;
  await chrome.storage.session.set({ allowed });
}

export async function isAllowed(url) {
  const { allowed = {} } = await chrome.storage.session.get('allowed');
  return (allowed[url] ?? 0) > Date.now();
}
