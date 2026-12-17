import { blockScopes } from './matcher.js';

// shortcut: reads the bundled config.json; swap for the parent admin's API when it exists.
export async function loadConfig() {
  const res = await fetch(chrome.runtime.getURL('config.json'));
  return res.json();
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Unlocks live in storage.session, keyed by scope: cleared when the browser closes.
export async function allowUrl(url, minutes) {
  const scopes = blockScopes(url, await loadConfig());
  const { allowed = {} } = await chrome.storage.session.get('allowed');
  for (const scope of scopes) allowed[scope] = Date.now() + minutes * 60_000;
  await chrome.storage.session.set({ allowed });
}

// True when nothing blocks the URL or everything that does is unlocked.
// Any error counts as not allowed, so a failure blocks the page instead of opening it.
export async function isAllowed(url) {
  try {
    const scopes = blockScopes(url, await loadConfig());
    const { allowed = {} } = await chrome.storage.session.get('allowed');
    return scopes.every((scope) => (allowed[scope] ?? 0) > Date.now());
  } catch (err) {
    console.error('[age-gate] check failed, blocking', err);
    return false;
  }
}

const MAX_WRONG_PINS = 5;
const PIN_LOCK_MS = 5 * 60_000;

// Wrong tries live in storage.local, so closing the browser does not reset them. The
// lock makes tries run one at a time, so parallel ones (several tabs) all count.
export function checkPin(pin) {
  return navigator.locks.request('pin', async () => {
    const { pinSha256 } = await loadConfig();
    const { wrongPins = 0, pinLockedUntil = 0 } = await chrome.storage.local.get(['wrongPins', 'pinLockedUntil']);
    if (pinLockedUntil > Date.now()) return { ok: false, lockedUntil: pinLockedUntil };
    const ok = (await sha256(pin)) === pinSha256;
    const wrong = ok ? 0 : wrongPins + 1;
    const lockedUntil = wrong >= MAX_WRONG_PINS ? Date.now() + PIN_LOCK_MS : 0;
    await chrome.storage.local.set({ wrongPins: lockedUntil ? 0 : wrong, pinLockedUntil: lockedUntil });
    return { ok, lockedUntil };
  });
}
