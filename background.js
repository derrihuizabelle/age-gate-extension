import { loadConfig, isAllowed } from './config.js';
import { findBlockedWord } from './matcher.js';

async function check({ tabId, frameId, url }) {
  if (frameId !== 0 || !url.startsWith('http')) return;
  const { blockedWords } = await loadConfig();
  if (!findBlockedWord(url, blockedWords) || (await isAllowed(url))) return;
  const blocked = chrome.runtime.getURL(`blocked.html?u=${encodeURIComponent(url)}`);
  chrome.tabs.update(tabId, { url: blocked });
}

chrome.webNavigation.onBeforeNavigate.addListener(check);
// Search pages that update the URL without reloading (SPA navigation).
chrome.webNavigation.onHistoryStateUpdated.addListener(check);
