import { isAllowed } from './config.js';

async function check({ tabId, frameId, documentLifecycle, url }) {
  if (!url.startsWith('http')) return;
  const isFrame = frameId !== 0;
  if (isFrame && documentLifecycle === 'prerender') return; // not on screen
  // Frames: host only. Ad URLs carry random ids that would match a word by chance.
  if (await isAllowed(isFrame ? new URL(url).origin : url)) return;
  const blocked = chrome.runtime.getURL(`blocked.html?u=${encodeURIComponent(url)}`);
  chrome.tabs.update(tabId, { url: blocked });
}

chrome.webNavigation.onBeforeNavigate.addListener(check);
// Server redirects only reveal their final URL here.
chrome.webNavigation.onCommitted.addListener(check);
// Search pages that update the URL without reloading (SPA navigation).
chrome.webNavigation.onHistoryStateUpdated.addListener(check);
