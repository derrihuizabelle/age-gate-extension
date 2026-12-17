import assert from 'node:assert/strict';
import { allowUrl, checkPin, isAllowed, passCameraCheck, sha256, startCameraCheck } from '../config.js';

// Minimal stand-ins for the browser APIs config.js uses.
let store = {};
const session = { get: async () => store, set: async (v) => { store = v; } };
let localStore = {};
const local = {
  get: async () => ({ ...localStore }),
  set: async (v) => { Object.assign(localStore, v); },
  remove: async (key) => { delete localStore[key]; },
};
let frameRules = [];
const declarativeNetRequest = { updateSessionRules: async ({ addRules }) => { frameRules = addRules; } };
globalThis.chrome = { runtime: { getURL: (p) => p }, storage: { session, local }, declarativeNetRequest };
// One at a time, like the browser's lock.
let queue = Promise.resolve();
const locks = { request: (_, fn) => { const run = queue.then(fn); queue = run.catch(() => {}); return run; } };
Object.defineProperty(globalThis, 'navigator', { value: { locks }, configurable: true });
const pinSha256 = await sha256('4321');
const goodConfig = async () => ({ json: async () => ({ pinSha256, blockedWords: ['bet', 'porn'], blockedSites: [] }) });
globalThis.fetch = goodConfig;

assert.equal(await isAllowed('https://example.com/'), true);
assert.equal(await isAllowed('https://example.com/bet'), false);
await allowUrl('https://example.com/bet', 10);
assert.equal(await isAllowed('https://example.com/bet'), true);
assert.deepEqual(frameRules[0].condition.requestDomains, ['example.com']); // its frames load too
assert.equal(await isAllowed('https://example.com/bet?q=porn'), false); // every match must be unlocked
await allowUrl('https://example.com/bet', -1);
assert.equal(await isAllowed('https://example.com/bet'), false); // expired
assert.deepEqual(frameRules, []);

// PIN: five wrong tries lock it, even for the right one, until the time passes
for (let i = 0; i < 4; i++) assert.deepEqual(await checkPin('0000'), { ok: false, refused: false, lockedUntil: 0 });
assert.equal((await checkPin('4321')).ok, true); // a right PIN resets the count
await Promise.all(Array.from({ length: 5 }, () => checkPin('0000'))); // parallel tries all count
const locked = await checkPin('4321');
assert.equal(locked.ok, false);
assert.ok(locked.lockedUntil > Date.now() + 4 * 60_000);
localStore.pinTries.lockedUntil = Date.now() - 1;
assert.equal((await checkPin('4321')).ok, true);

// Camera: three checks, then locked; a pass resets the count
for (let i = 0; i < 2; i++) assert.equal((await startCameraCheck()).refused, false);
await passCameraCheck();
for (let i = 0; i < 3; i++) assert.equal((await startCameraCheck()).refused, false);
assert.equal((await startCameraCheck()).refused, true);

// Errors block, even a page nothing on the list matches
console.error = () => {};
globalThis.fetch = async () => { throw new Error('config unreadable'); };
assert.equal(await isAllowed('https://example.com/'), false);
globalThis.fetch = goodConfig;
session.get = async () => { throw new Error('storage unavailable'); };
assert.equal(await isAllowed('https://example.com/'), false);
console.log('config ok');
