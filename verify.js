import * as faceapi from './vendor/face-api.esm.js';
import { loadConfig, allowUrl, startCameraCheck, passCameraCheck } from './config.js';
import { yawRatio, isFrontal, turned, sameFace, randomDirection, randomDelayMs, TURN_DELTA } from './liveness.js';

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
const TURNS = 3;

const FAIL_MESSAGES = {
  'no-face': 'Could not see one face, the same, for long enough. The page stays blocked.',
  'too-early': 'You moved before the instruction. The page stays blocked.',
  'wrong-turn': 'You turned to the wrong side. The page stays blocked.',
  'no-turn': 'No head turn seen from the same face. The page stays blocked.',
  'no-return': 'You did not look back at the camera. The page stays blocked.',
  estimated: 'Could not confirm you are an adult. The page stays blocked. A parent can use the PIN.',
};

const goBack = () => location.replace(`blocked.html?u=${encodeURIComponent(target)}`);
back.onclick = goBack;

// Fewer samples than needed counts as a failure: the page stays blocked.
function decide(ages, minAge) {
  if (ages.length < SAMPLES_NEEDED) return { pass: false, reason: 'no-face' };
  return { pass: median(ages) >= minAge, reason: 'estimated' };
}

// The face in view: { yaw, descriptor, age }, or null. Once there is a reference, any
// other face counts as no face, so nobody can step in for part of the check.
async function look(reference) {
  const face = await faceapi.detectSingleFace(video, opts)
    .withFaceLandmarks(true).withAgeAndGender().withFaceDescriptor();
  if (!face || (reference && !sameFace([...face.descriptor], reference))) return null;
  return { yaw: yawRatio(face.landmarks.positions), descriptor: [...face.descriptor], age: face.age };
}

// Polls until `test` returns something or the time is up. Frames without the face are skipped.
async function watch(ms, reference, test) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const face = await look(reference);
    const result = face && test(face);
    if (result) return result;
    await wait(100);
  }
  return null;
}

// Liveness: frontal baseline, then turns to random sides after random waits, looking back
// at the camera after each. Returns { result, reference }.
async function checkLiveness() {
  say('Look straight at the camera…');
  let reference = null;
  const base = [];
  for (let i = 0; i < MAX_ATTEMPTS && base.length < 3; i++) {
    const face = await look(reference);
    if (face && isFrontal(face.yaw)) {
      reference ??= face.descriptor;
      base.push(face.yaw);
    }
    await wait(150);
  }
  if (base.length < 3) return { result: 'no-face' };
  const baseline = median(base);

  for (let turn = 0; turn < TURNS; turn++) {
    say('Hold still…');
    const early = await watch(randomDelayMs(), reference, ({ yaw }) =>
      turned(yaw, baseline, 'left') || turned(yaw, baseline, 'right'));
    if (early) return { result: 'too-early' };

    const direction = randomDirection();
    const other = direction === 'left' ? 'right' : 'left';
    say(`Now turn your head to the ${direction}.`);
    const result = await watch(TURN_WINDOW_MS, reference, ({ yaw }) =>
      (turned(yaw, baseline, direction) && 'ok') || (turned(yaw, baseline, other) && 'wrong-turn'));
    if (result !== 'ok') return { result: result ?? 'no-turn' };

    say('Look back at the camera…');
    const back = await watch(TURN_WINDOW_MS, reference, ({ yaw }) => Math.abs(yaw - baseline) < TURN_DELTA / 2);
    if (!back) return { result: 'no-return' };
  }
  return { result: 'ok', reference };
}

async function estimateAges(reference) {
  const ages = [];
  for (let i = 0; i < MAX_ATTEMPTS && ages.length < SAMPLES_NEEDED; i++) {
    const face = await look(reference);
    if (face) ages.push(face.age);
    say(face ? `Checking… ${ages.length}/${SAMPLES_NEEDED}` : 'Looking for the same face…');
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
      faceapi.nets.faceRecognitionNet.loadFromUri(models),
    ]);

    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
    video.srcObject = stream;
    await video.play();

    const { refused, lockedUntil } = await startCameraCheck();
    if (refused) {
      const minutes = Math.ceil((lockedUntil - Date.now()) / 60_000);
      say(`Too many camera checks. Try again in ${minutes} min, or use the parent PIN.`);
      return;
    }

    const { result: live, reference } = await checkLiveness();
    console.info('[age-gate] liveness', live);
    if (live !== 'ok') { say(FAIL_MESSAGES[live]); return; }

    const ages = await estimateAges(reference);
    const result = decide(ages, minEstimatedAge);
    // Frames and face descriptors were only held in memory; nothing above writes them anywhere.
    console.info('[age-gate] result', result.reason, result.pass,
      { median: ages.length && Math.round(median(ages)), minEstimatedAge, ages: ages.map(Math.round) });

    if (result.pass) {
      await passCameraCheck();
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
