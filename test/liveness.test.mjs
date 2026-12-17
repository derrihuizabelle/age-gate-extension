import assert from 'node:assert/strict';
import { yawRatio, isFrontal, turned, sameFace, randomDirection, randomDelayMs } from '../liveness.js';

// Only points 0, 16 (jaw ends) and 30 (nose tip) matter.
const face = (noseX) => Object.assign(Array(68).fill({ x: 0 }), { 0: { x: 100 }, 16: { x: 200 }, 30: { x: noseX } });

assert.equal(yawRatio(face(150)), 0.5);
assert.ok(isFrontal(yawRatio(face(150))));
assert.ok(!isFrontal(yawRatio(face(180))));
assert.ok(turned(yawRatio(face(170)), 0.5, 'left'));
assert.ok(!turned(yawRatio(face(160)), 0.5, 'left')); // small wobble is not a turn
assert.ok(!turned(yawRatio(face(120)), 0.5, 'left')); // wrong side does not count
assert.ok(turned(yawRatio(face(130)), 0.5, 'right'));
assert.ok(!turned(yawRatio(face(170)), 0.5, 'right'));
assert.deepEqual(new Set(Array.from({ length: 200 }, randomDirection)), new Set(['left', 'right']));

for (let i = 0; i < 100; i++) {
  const d = randomDelayMs();
  assert.ok(d >= 1000 && d < 4000);
}
assert.ok(sameFace([0, 0, 0], [0.3, 0, 0.3]));
assert.ok(!sameFace([0, 0, 0], [0.4, 0, 0.4]));
console.log('liveness ok');
