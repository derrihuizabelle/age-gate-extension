import { isAllowed, loadConfig } from './config.js';
import { normalize } from './matcher.js';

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
// Changes after the "#" only.
chrome.webNavigation.onReferenceFragmentUpdated.addListener(check);

// Frames inside other pages: Chrome blocks just the frame, so an ad cannot take the page
// down. Digits next to a word count in the host ("bet365.com") but not in the path, where
// random ids would match by chance. config.js lifts these rules on unlocked hosts.
async function syncFrameRules() {
  const { blockedWords, blockedSites } = await loadConfig();
  const conditions = blockedWords.map(normalize).map((w) => ({
    regexFilter: `^https?://([^/?#]*[^a-z/?#])?${w}[^a-z]|[^a-z0-9]${w}([^a-z0-9]|$)`,
  }));
  if (blockedSites.length) conditions.push({ requestDomains: blockedSites });
  const old = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: old.map((rule) => rule.id),
    addRules: conditions.map((condition, i) => ({
      id: i + 1,
      action: { type: 'block' },
      condition: { ...condition, resourceTypes: ['sub_frame', 'object'] },
    })),
  });
}

syncFrameRules().catch((err) => console.error('[age-gate] frame rules not updated', err));
