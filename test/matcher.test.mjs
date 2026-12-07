import assert from 'node:assert/strict';
import { findBlockedWord, findBlockedSite } from '../matcher.js';

const words = ['porn', 'aposta', 'bet', 'suicidio'];

assert.equal(findBlockedWord('https://www.google.com/search?q=site+de+aposta', words), 'aposta');
assert.equal(findBlockedWord('https://www.google.com/search?q=suic%C3%ADdio', words), 'suicidio');
assert.equal(findBlockedWord('https://example.com/PORN/video', words), 'porn');
assert.equal(findBlockedWord('https://bet.example.com/', words), 'bet');
assert.equal(findBlockedWord('https://www.google.com/search?q=alfabeto', words), null);
assert.equal(findBlockedWord('https://www.google.com/search?q=apostila', words), null);
assert.equal(findBlockedWord('https://example.com/%E0%A4%A', words), null); // malformed escape
// Variants
assert.equal(findBlockedWord('https://www.bet365.com/', words), 'bet');
assert.equal(findBlockedWord('https://365bet.example/', words), 'bet');
assert.equal(findBlockedWord('https://www.google.com/search?q=b3t', words), 'bet');
assert.equal(findBlockedWord('https://www.google.com/search?q=p0rn', words), 'porn');
assert.equal(findBlockedWord('https://www.google.com/search?q=%40posta', words), 'aposta');
assert.equal(findBlockedWord('https://www.google.com/search?q=beta+mp3', words), null);
assert.equal(findBlockedWord('https://www.google.com/search?q=between+2024', words), null);
// Sites
const sites = ['betano.com'];
assert.equal(findBlockedSite('https://betano.com/', sites), 'betano.com');
assert.equal(findBlockedSite('https://www.BETANO.com/casino', sites), 'betano.com');
assert.equal(findBlockedSite('https://notbetano.com/', sites), null);
assert.equal(findBlockedSite('https://betano.com.evil.example/', sites), null);
assert.equal(findBlockedSite('https://www.google.com/search?q=betano.com', sites), null);
assert.equal(findBlockedSite('not a url', sites), null);
console.log('matcher ok');
