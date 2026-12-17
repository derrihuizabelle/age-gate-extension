import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findBlockedWord, findBlockedSite, blockScopes } from '../matcher.js';

const words = ['porn', 'aposta', 'bet', 'suicidio'];

assert.equal(findBlockedWord('https://www.google.com/search?q=site+de+aposta', words), 'aposta');
assert.equal(findBlockedWord('https://www.google.com/search?q=suic%C3%ADdio', words), 'suicidio');
assert.equal(findBlockedWord('https://example.com/PORN/video', words), 'porn');
assert.equal(findBlockedWord('https://bet.example.com/', words), 'bet');
assert.equal(findBlockedWord('https://www.google.com/search?q=alfabeto', words), null);
assert.equal(findBlockedWord('https://www.google.com/search?q=apostila', words), null);
assert.equal(findBlockedWord('https://example.com/%E0%A4%A', words), null); // malformed escape
assert.equal(findBlockedWord('https://www.google.com/search?q=suic%C3%ADdio&x=%', words), 'suicidio'); // stray % elsewhere
assert.equal(findBlockedWord('https://www.google.com/search?q=%61posta%FF', words), 'aposta'); // invalid byte next to a word
// Variants
assert.equal(findBlockedWord('https://www.bet365.com/', words), 'bet');
assert.equal(findBlockedWord('https://365bet.example/', words), 'bet');
assert.equal(findBlockedWord('https://www.google.com/search?q=b3t', words), 'bet');
assert.equal(findBlockedWord('https://www.google.com/search?q=p0rn', words), 'porn');
assert.equal(findBlockedWord('https://www.google.com/search?q=%40posta', words), 'aposta');
assert.equal(findBlockedWord('https://www.google.com/search?q=beta+mp3', words), null);
assert.equal(findBlockedWord('https://www.google.com/search?q=between+2024', words), null);
// Disguises: lookalike letters, invisible characters, full-width forms
for (const q of ['p\u043ern', 'b\u200Bet', 'b\u00ADet', '\uFF42\uFF45\uFF54', '\u0430p\u043Est\u0430', 'p\u00F8rn', '\u03B2et']) {
  assert.ok(findBlockedWord(`https://www.google.com/search?q=${encodeURIComponent(q)}`, words), q);
}
assert.equal(findBlockedWord(`https://example.com/?q=${encodeURIComponent('привет как дела')}`, words), null);
assert.equal(findBlockedWord('https://example.com/?q=a%0Abet', words), 'bet'); // a line break still separates words
assert.equal(findBlockedWord('https://example.com/page#bet', words), 'bet');
// Sites
const sites = ['betano.com'];
assert.equal(findBlockedSite('https://betano.com/', sites), 'betano.com');
assert.equal(findBlockedSite('https://www.BETANO.com/casino', sites), 'betano.com');
assert.equal(findBlockedSite('https://www.betano.com./', sites), 'betano.com'); // fully qualified host
assert.equal(findBlockedSite('https://notbetano.com/', sites), null);
assert.equal(findBlockedSite('https://betano.com.evil.example/', sites), null);
assert.equal(findBlockedSite('https://www.google.com/search?q=betano.com', sites), null);
assert.equal(findBlockedSite('not a url', sites), null);
// Unlock scopes
const scopes = (url) => blockScopes(url, { blockedWords: words, blockedSites: sites });
assert.deepEqual(scopes('https://betano.com/'), ['betano.com']);
assert.deepEqual(scopes('https://www.betano.com/bet?x=1'), ['betano.com']); // site wins over word
assert.deepEqual(scopes('https://bet365.com/'), ['bet365.com bet']);
assert.deepEqual(scopes('https://www.bet365.com/pt'), ['bet365.com bet']);
assert.deepEqual(scopes('https://www.google.com/search?q=bet+porn'), ['google.com porn', 'google.com bet']);
assert.deepEqual(scopes('https://example.com/'), []);
// Sites opened through another one
assert.deepEqual(scopes('https://www-betano-com.translate.goog/pt?_x_tr_sl=auto'), ['betano.com']);
assert.deepEqual(scopes('https://my--site-com.translate.goog/'), []);
assert.deepEqual(scopes('https://translate.google.com/translate?tl=pt&u=https%3A%2F%2Fbetano.com%2F'), ['betano.com']);
assert.deepEqual(scopes('https://web.archive.org/web/2024/https://www.betano.com/'), ['betano.com']);
assert.deepEqual(scopes('https://example.com/?u=https://notbetano.com'), []);
// One unlocked site must not carry another blocked site or word along
assert.deepEqual(blockScopes('https://web.archive.org/web/2024/https://pornhub.com/?x=https://betano.com',
  { blockedWords: [], blockedSites: ['betano.com', 'pornhub.com'] }), ['betano.com', 'pornhub.com']);
assert.deepEqual(scopes('https://www.google.com/search?q=porn+https://betano.com'), ['betano.com', 'google.com porn']);
// Shipped list covers plurals
const { blockedWords } = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)));
for (const w of ['apostas', 'cassinos', 'bets']) {
  assert.equal(findBlockedWord(`https://www.google.com/search?q=${w}`, blockedWords), w);
}
console.log('matcher ok');
