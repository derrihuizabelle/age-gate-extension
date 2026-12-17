import { loadConfig, sha256, allowUrl } from './config.js';

const target = new URLSearchParams(location.search).get('u');
const $ = (id) => document.getElementById(id);
const consent = $('consent');
const pin = $('pin');

// Back would land on the blocked URL again, so leave to a blank tab instead.
const leave = () => location.replace('about:blank');

// Without settings every page is blocked, and neither the PIN nor the camera can unlock it.
loadConfig().catch((err) => {
  console.error('[age-gate] settings unreadable', err);
  document.title = $('title').textContent = 'Age Gate is not working';
  $('reason').textContent = 'The settings could not be read, so all pages are blocked. Ask a parent to reload or reinstall the extension.';
  $('check').hidden = $('pin-open').hidden = true;
});

$('check').onclick = () => consent.showModal();
$('decline').onclick = () => { consent.close(); leave(); };
$('accept').onclick = () => location.replace(`verify.html?u=${encodeURIComponent(target)}`);
$('leave').onclick = leave;
$('pin-open').onclick = () => pin.showModal();
$('pin-cancel').onclick = () => pin.close();

$('pin-form').onsubmit = async (e) => {
  e.preventDefault();
  const { pinSha256, unlockMinutes } = await loadConfig();
  if ((await sha256($('pin-input').value)) !== pinSha256) {
    $('pin-status').textContent = 'Wrong PIN.';
    $('pin-input').select();
    return;
  }
  await allowUrl(target, unlockMinutes);
  location.replace(target);
};
