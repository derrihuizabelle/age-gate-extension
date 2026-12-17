# Age Gate (prototype)

Chrome extension (Manifest V3). When a URL or search contains a word from the list, the page is blocked. An adult can unlock it with an on-device age estimate from the camera, after explicit consent, or with a parent PIN. Declining keeps the page blocked.

## Run it

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick this folder.
3. Search for `site de aposta` on Google.

Default PIN: `1234`.

## Config

`config.json` stands in for the future parent admin. `config.js` → `loadConfig()` is the only place that reads it. If it cannot be read, every page is blocked and the block page says so.

| Key | Meaning |
|---|---|
| `pinSha256` | SHA-256 of the PIN (`printf '1234' \| shasum -a 256`) |
| `blockedWords` | whole words matched in the URL, case and accents ignored; plurals need their own entry; also catches leetspeak (`b3t`, `p0rn`) and digits glued on (`bet365`) |
| `blockedSites` | domains blocked with all their subdomains (`betano.com` also blocks `www.betano.com`), also inside Google Translate and the Web Archive; lowercase, no `www.` |
| `minEstimatedAge` | median estimated age needed to unlock (23 = margin over 18) |
| `unlockMinutes` | how long an unlock lasts; it covers the whole domain for a `blockedSites` entry, or the matched words on that host for `blockedWords`; cleared when the browser closes |

## Liveness check

Before the age estimate, the person looks straight at the camera. Then, three times, after a random wait, they are asked to turn their head to a random side (left or right) within 3 seconds and look back. Moving before the prompt, turning the wrong way or not turning keeps the page blocked. The turn is measured from face landmarks (`liveness.js`).

Every frame, from the first look to the age estimate, must show the same face (distance between face descriptors, limit 0.5). Three checks that do not pass lock the camera for an hour; the PIN still works.

## Privacy, as built

- Frames, and the numbers computed from the face to recognise it during the check, stay in memory, inside the extension page. Nothing writes them to disk or storage.
- The CSP limits the extension's pages to their own files: no requests, images or scripts from elsewhere. The extension has no host permissions.
- The camera starts only after **Accept** on the block page, once per check.
- The camera stops when the check ends, whether it passes, fails or errors.

## What it cannot do (yet)

- **Liveness is basic.** It stops a still photo. A pre-recorded video matches the three random sides about 1 time in 8, with three tries an hour, and someone who plays the right clip at each prompt can still pass. Also, an adult in front of the camera following the prompt for the child (or a live video call) still passes. Real liveness (skin texture, depth) needs a specialised model.
- **Age estimates are rough.** face-api.js's age model often misses by several years, and does worse on some skin tones. Treat it as a demo of the flow, not a reliable gate.
- **Matching is URL-only.** Page content and search suggestions are not checked. Words glued to other letters (`betano`, `sitedeaposta`) and spaced-out spellings (`p.o.r.n`) need their own entry, or their domain in `blockedSites`.
- **The PIN hash sits in the bundle.** Five wrong PINs lock it for 5 minutes, but a 4-digit PIN can be brute-forced from the hash in milliseconds. Never commit a real PIN here; the admin should check it server-side.
- **Frames inside other pages get a simpler check.** Only the frame is blocked, for listed sites and for words in plain spelling; leetspeak, accents and lookalike letters are not seen there.
- **Whoever controls the browser controls the extension.** It can be turned off, skipped in Incognito or edited with DevTools. No extension can prevent that; see below.

## Lock it on a managed computer

Chrome policies, set by the computer's administrator, close what the extension cannot:

| Policy | Value | Effect |
|---|---|---|
| [`ExtensionInstallForcelist`](https://chromeenterprise.google/policies/#ExtensionInstallForcelist) | the extension's ID and update URL | cannot be turned off or removed; needs a published or self-hosted package, not **Load unpacked** |
| [`DeveloperToolsAvailability`](https://chromeenterprise.google/policies/#DeveloperToolsAvailability) | `2` | no DevTools, so unlocks and locks cannot be edited |
| [`IncognitoModeAvailability`](https://chromeenterprise.google/policies/#IncognitoModeAvailability) | `1` | no Incognito windows |

The child also needs a non-administrator account, and no other browser.

## Test

```sh
node test/matcher.test.mjs && node test/liveness.test.mjs && node test/config.test.mjs
```

End to end, in a real Chromium with a fake camera (blocking, PIN, camera without a face):

```sh
pip install playwright && playwright install chromium   # once, in a venv
python test/e2e.py
```

Third-party: `vendor/face-api.esm.js` and `models/` come from [@vladmandic/face-api](https://github.com/vladmandic/face-api) 1.7.15 (MIT, see `vendor/face-api.LICENSE`).
