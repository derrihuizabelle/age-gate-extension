import assert from 'node:assert/strict';
import { allowUrl, isAllowed } from '../config.js';

// Minimal stand-ins for the browser APIs config.js uses.
let store = {};
const session = { get: async () => store, set: async (v) => { store = v; } };
globalThis.chrome = { runtime: { getURL: (p) => p }, storage: { session } };
const goodConfig = async () => ({ json: async () => ({ blockedWords: ['bet', 'porn'], blockedSites: [] }) });
globalThis.fetch = goodConfig;

assert.equal(await isAllowed('https://example.com/'), true);
assert.equal(await isAllowed('https://example.com/bet'), false);
await allowUrl('https://example.com/bet', 10);
assert.equal(await isAllowed('https://example.com/bet'), true);
assert.equal(await isAllowed('https://example.com/bet?q=porn'), false); // every match must be unlocked
await allowUrl('https://example.com/bet', -1);
assert.equal(await isAllowed('https://example.com/bet'), false); // expired

// Errors block, even a page nothing on the list matches
console.error = () => {};
globalThis.fetch = async () => { throw new Error('config unreadable'); };
assert.equal(await isAllowed('https://example.com/'), false);
globalThis.fetch = goodConfig;
session.get = async () => { throw new Error('storage unavailable'); };
assert.equal(await isAllowed('https://example.com/'), false);
console.log('config ok');
