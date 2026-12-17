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
// Pages on an unlocked host may also load their frames (see syncFrameRules).
async function saveUnlocks(allowed) {
  await chrome.storage.session.set({ allowed });
  const hosts = new Set(Object.keys(allowed).map((scope) => new URL(`http://${scope.split(' ')[0]}`).hostname));
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [1],
    addRules: hosts.size ? [{
      id: 1,
      priority: 2,
      action: { type: 'allowAllRequests' },
      condition: { requestDomains: [...hosts], resourceTypes: ['main_frame'] },
    }] : [],
  });
}

export async function allowUrl(url, minutes) {
  const scopes = blockScopes(url, await loadConfig());
  const { allowed = {} } = await chrome.storage.session.get('allowed');
  for (const scope of scopes) allowed[scope] = Date.now() + minutes * 60_000;
  await saveUnlocks(allowed);
}

// True when nothing blocks the URL or everything that does is unlocked.
// Any error counts as not allowed, so a failure blocks the page instead of opening it.
export async function isAllowed(url) {
  try {
    const scopes = blockScopes(url, await loadConfig());
    const { allowed = {} } = await chrome.storage.session.get('allowed');
    const current = Object.fromEntries(Object.entries(allowed).filter(([, until]) => until > Date.now()));
    if (Object.keys(current).length < Object.keys(allowed).length) await saveUnlocks(current);
    return scopes.every((scope) => scope in current);
  } catch (err) {
    console.error('[age-gate] check failed, blocking', err);
    return false;
  }
}

// Runs `attempt` unless `kind` is locked; `max` failures in a row lock it. Counts live in
// storage.local, so closing the browser does not reset them. The lock makes attempts run
// one at a time, so parallel ones (several tabs) all count.
const limited = (kind, max, lockMs, attempt) => navigator.locks.request(kind, async () => {
  const { [kind]: state = { failures: 0, lockedUntil: 0 } } = await chrome.storage.local.get(kind);
  if (state.lockedUntil > Date.now()) return { ok: false, refused: true, lockedUntil: state.lockedUntil };
  const ok = await attempt();
  const failures = ok ? 0 : state.failures + 1;
  const lockedUntil = failures >= max ? Date.now() + lockMs : 0;
  await chrome.storage.local.set({ [kind]: { failures: lockedUntil ? 0 : failures, lockedUntil } });
  return { ok, refused: false, lockedUntil };
});

export const checkPin = (pin) => limited('pinTries', 5, 5 * 60_000, async () =>
  (await sha256(pin)) === (await loadConfig()).pinSha256);

// Counted as a failure up front, so closing the tab halfway does not give a free try.
export const startCameraCheck = () => limited('cameraTries', 3, 60 * 60_000, async () => false);
export const passCameraCheck = () => chrome.storage.local.remove('cameraTries');
