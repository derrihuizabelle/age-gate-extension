const normalize = (s) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function decode(url) {
  try {
    return decodeURIComponent(url.replace(/\+/g, ' '));
  } catch {
    return url;
  }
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
// "www.betano.com" but not "notbetano.com".
export function findBlockedSite(url, sites) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return null; }
  return sites.find((s) => host === s || host.endsWith(`.${s}`)) ?? null;
}
