const normalize = (s) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Not decodeURIComponent: it throws on one stray "%", which would leave the whole URL undecoded.
function decode(url) {
  return url.replace(/\+/g, ' ').replace(/(?:%[0-9a-f]{2})+/gi, (run) =>
    new TextDecoder().decode(Uint8Array.from(run.slice(1).split('%'), (hex) => parseInt(hex, 16))));
}

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };

// Each URL token also counts as its leetspeak reading ("b3t" -> "bet") and as its
// letter runs ("bet365" -> "bet"), so common variants need no list entry.
function variants(token) {
  return [token, token.replace(/[0-9@$]/g, (c) => LEET[c] ?? c), ...(token.match(/[a-z]+/g) ?? [])];
}

// Whole-word match on the decoded URL (host, path and query), accents ignored,
// so "bet" blocks "bet.example.com" and "bet365" but not "alfabeto" or "beta".
export function findBlockedWord(url, words) {
  const tokens = new Set(normalize(decode(url)).split(/[^a-z0-9@$]+/).flatMap(variants));
  return words.find((w) => tokens.has(normalize(w))) ?? null;
}

// Host equal to a listed site or one of its subdomains: "betano.com" blocks
// "www.betano.com" and "betano.com." (same host, fully qualified) but not "notbetano.com".
export function findBlockedSite(url, sites) {
  let host;
  try { host = new URL(url).hostname.toLowerCase().replace(/\.$/, ''); } catch { return null; }
  return sites.find((s) => host === s || host.endsWith(`.${s}`)) ?? null;
}

// What an unlock of this URL covers; empty when nothing blocks it. A listed site is
// unlocked as a whole. Otherwise each matched word is unlocked on that host only
// ("www." ignored), so unlocking "bet" does not also open "bet porn".
export function blockScopes(url, { blockedWords, blockedSites }) {
  const site = findBlockedSite(url, blockedSites);
  if (site) return [site];
  return blockedWords
    .filter((w) => findBlockedWord(url, [w]))
    .map((w) => `${new URL(url).host.replace(/^www\./, '')} ${w}`);
}
