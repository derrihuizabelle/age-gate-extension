import assert from 'node:assert/strict';
import { findBlockedWord } from '../matcher.js';

const words = ['porn', 'aposta', 'bet', 'suicidio'];

assert.equal(findBlockedWord('https://www.google.com/search?q=site+de+aposta', words), 'aposta');
assert.equal(findBlockedWord('https://www.google.com/search?q=suic%C3%ADdio', words), 'suicidio');
assert.equal(findBlockedWord('https://example.com/PORN/video', words), 'porn');
assert.equal(findBlockedWord('https://bet.example.com/', words), 'bet');
assert.equal(findBlockedWord('https://www.google.com/search?q=alfabeto', words), null);
assert.equal(findBlockedWord('https://www.google.com/search?q=apostila', words), null);
assert.equal(findBlockedWord('https://example.com/%E0%A4%A', words), null); // malformed escape
console.log('matcher ok');
