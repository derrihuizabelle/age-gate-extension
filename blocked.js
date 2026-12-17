import { loadConfig, checkPin, allowUrl } from './config.js';
import { blockScopes } from './matcher.js';

const target = new URLSearchParams(location.search).get('u');
const $ = (id) => document.getElementById(id);
const consent = $('consent');
const pin = $('pin');

// Back would land on the blocked URL again, so leave to a blank tab instead.
const leave = () => location.replace('about:blank');

$('url').textContent = target;

// Without settings every page is blocked, and neither the PIN nor the camera can unlock it.
loadConfig().then((config) => {
  // A scope is "site" or "host word": say it in words, so the parent knows what the PIN opens.
  $('scope').textContent = blockScopes(target, config)
    .map((scope) => scope.split(' '))
    .map(([host, word]) => (word ? `“${word}” on ${host}` : host))
    .join(', ') || 'nothing';
  $('minutes').textContent = config.unlockMinutes;
}).catch((err) => {
  console.error('[age-gate] settings unreadable', err);
  document.title = $('title').textContent = 'Age Gate is not working';
  $('reason').textContent = 'The settings could not be read, so all pages are blocked. Ask a parent to reload or reinstall the extension.';
  $('check').hidden = $('pin-open').hidden = true;
});

$('check').onclick = () => consent.showModal();
$('decline').onclick = () => { consent.close(); leave(); };
$('accept').onclick = () => {
  sessionStorage.setItem('consent', target); // verify.js starts the camera only with this
  location.replace(`verify.html?u=${encodeURIComponent(target)}`);
};
$('leave').onclick = leave;
$('pin-open').onclick = () => pin.showModal();
$('pin-cancel').onclick = () => pin.close();

$('pin-form').onsubmit = async (e) => {
  e.preventDefault();
  const { unlockMinutes } = await loadConfig();
  const { ok, lockedUntil } = await checkPin($('pin-input').value);
  if (!ok) {
    const minutes = Math.ceil((lockedUntil - Date.now()) / 60_000);
    $('pin-status').textContent = minutes > 0 ? `Too many wrong PINs. Try again in ${minutes} min.` : 'Wrong PIN.';
    $('pin-input').select();
    return;
  }
  await allowUrl(target, unlockMinutes);
  location.replace(target);
};
