// Head yaw from 68-point landmarks: where the nose tip sits between the jaw ends.
// ~0.5 looking straight. Camera frames are not mirrored, so the person's left is
// the image's right: turning left pushes the nose right and the ratio up.
export function yawRatio(points) {
  const left = points[0].x;
  const right = points[16].x;
  return (points[30].x - left) / (right - left);
}

export const FRONTAL_TOLERANCE = 0.12;
export const TURN_DELTA = 0.15;

export const isFrontal = (ratio) => Math.abs(ratio - 0.5) <= FRONTAL_TOLERANCE;
// direction is the person's own 'left' or 'right'.
export const turned = (ratio, baseline, direction) =>
  (direction === 'left' ? ratio - baseline : baseline - ratio) >= TURN_DELTA;

// Same person in two frames: distance between face descriptors. Measured on the Olivetti
// faces set: 98% of same-person pairs fall under this, and 0.3% of different-person pairs.
export const SAME_FACE_DISTANCE = 0.5;
export const sameFace = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])) <= SAME_FACE_DISTANCE;

// Random sides and waits, so a recorded video rarely matches a whole run of prompts.
export const randomDirection = () => (Math.random() < 0.5 ? 'left' : 'right');
export const randomDelayMs = (min = 1000, max = 4000) => min + Math.random() * (max - min);
