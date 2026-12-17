import * as faceapi from './vendor/face-api.esm.js';
import { loadConfig, allowUrl } from './config.js';
import { yawRatio, isFrontal, turned, randomDirection, randomDelayMs } from './liveness.js';

const target = new URLSearchParams(location.search).get('u');
const video = document.getElementById('video');
const status = document.getElementById('status');
const back = document.getElementById('back');
const say = (text) => { status.textContent = text; };

const SAMPLES_NEEDED = 7;
const MAX_ATTEMPTS = 40; // ~8 s at 200 ms per attempt
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.6 });
const TURN_WINDOW_MS = 3000;

const FAIL_MESSAGES = {
  'no-face': 'No face found. The page stays blocked.',
  'too-early': 'You moved before the instruction. The page stays blocked.',
  'wrong-turn': 'You turned to the wrong side. The page stays blocked.',
  'no-turn': 'No head turn seen. The page stays blocked.',
  estimated: 'Could not confirm you are an adult. The page stays blocked. A parent can use the PIN.',
};

const goBack = () => location.replace(`blocked.html?u=${encodeURIComponent(target)}`);
back.onclick = goBack;

// Fewer samples than needed counts as a failure: the page stays blocked.
function decide(ages, minAge) {
  if (ages.length < SAMPLES_NEEDED) return { pass: false, reason: 'no-face' };
  return { pass: median(ages) >= minAge, reason: 'estimated' };
}

async function yaw() {
  const face = await faceapi.detectSingleFace(video, opts).withFaceLandmarks(true);
  return face ? yawRatio(face.landmarks.positions) : null;
}

// Liveness: frontal baseline, then a turn to a random side after a random wait.
async function checkLiveness() {
  say('Look straight at the camera…');
  const base = [];
  for (let i = 0; i < MAX_ATTEMPTS && base.length < 3; i++) {
    const r = await yaw();
    if (r !== null && isFrontal(r)) base.push(r);
    await wait(150);
  }
  if (base.length < 3) return 'no-face';
  const baseline = median(base);
  const direction = randomDirection();

  say('Hold still…');
  const promptAt = Date.now() + randomDelayMs();
  while (Date.now() < promptAt) {
    const r = await yaw();
    if (r !== null && (turned(r, baseline, 'left') || turned(r, baseline, 'right'))) return 'too-early';
    await wait(100);
  }

  say(`Now turn your head to the ${direction}.`);
  const other = direction === 'left' ? 'right' : 'left';
  const deadline = Date.now() + TURN_WINDOW_MS;
  while (Date.now() < deadline) {
    const r = await yaw();
    if (r !== null && turned(r, baseline, direction)) return 'ok';
    if (r !== null && turned(r, baseline, other)) return 'wrong-turn';
    await wait(100);
  }
  return 'no-turn';
}

async function estimateAges() {
  const ages = [];
  for (let i = 0; i < MAX_ATTEMPTS && ages.length < SAMPLES_NEEDED; i++) {
    const face = await faceapi.detectSingleFace(video, opts).withAgeAndGender();
    if (face) ages.push(face.age);
    say(face ? `Checking… ${ages.length}/${SAMPLES_NEEDED}` : 'Looking for a face…');
    await wait(200);
  }
  return ages;
}

async function run() {
  let stream;
  try {
    const { minEstimatedAge, unlockMinutes } = await loadConfig();
    const models = 'models'; // relative: face-api mangles chrome-extension:// URLs
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(models),
      faceapi.nets.ageGenderNet.loadFromUri(models),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(models),
    ]);

    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
    video.srcObject = stream;
    await video.play();

    const live = await checkLiveness();
    console.info('[age-gate] liveness', live);
    if (live !== 'ok') { say(FAIL_MESSAGES[live]); return; }

    say('Look back at the camera…');
    const ages = await estimateAges();
    const result = decide(ages, minEstimatedAge);
    // Frames were only held in memory; nothing above writes them anywhere.
    console.info('[age-gate] result', result.reason, result.pass,
      { median: ages.length && Math.round(median(ages)), minEstimatedAge, ages: ages.map(Math.round) });

    if (result.pass) {
      await allowUrl(target, unlockMinutes);
      say('Verified. Opening the page…');
      location.replace(target);
      return;
    }
    say(FAIL_MESSAGES[result.reason]);
  } catch (err) {
    console.error('[age-gate]', err);
    say(err.name === 'NotAllowedError'
      ? 'Camera permission was denied. The page stays blocked.'
      : 'The check failed. The page stays blocked.');
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    back.hidden = false;
  }
}

// Consent is given on the block page and is good for one check of one URL. Opening or
// reloading this page without it goes back there, with the camera off.
const consented = target !== null && sessionStorage.getItem('consent') === target;
sessionStorage.removeItem('consent');
if (consented) run(); else goBack();
