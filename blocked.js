import { loadConfig, sha256, allowUrl } from './config.js';

const target = new URLSearchParams(location.search).get('u');
const $ = (id) => document.getElementById(id);
const consent = $('consent');
const pin = $('pin');

// Back would land on the blocked URL again, so leave to a blank tab instead.
const leave = () => location.replace('about:blank');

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
