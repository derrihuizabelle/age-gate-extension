import { isAllowed } from './config.js';

async function check({ tabId, frameId, url }) {
  if (frameId !== 0 || !url.startsWith('http')) return;
  if (await isAllowed(url)) return;
  const blocked = chrome.runtime.getURL(`blocked.html?u=${encodeURIComponent(url)}`);
  chrome.tabs.update(tabId, { url: blocked });
}

chrome.webNavigation.onBeforeNavigate.addListener(check);
// Server redirects only reveal their final URL here.
chrome.webNavigation.onCommitted.addListener(check);
// Search pages that update the URL without reloading (SPA navigation).
chrome.webNavigation.onHistoryStateUpdated.addListener(check);
