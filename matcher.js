// Cyrillic, Greek and other letters that look like a Latin one ("pоrn" with a Cyrillic "о").
const LOOKALIKES = Object.fromEntries([...'аaеeоoрpсcхxуyіiѕsјjһhԁdӏlαaοoρpεeιiτtχxβbνvıiøołl'.matchAll(/(.)(.)/gu)].map(([, from, to]) => [from, to]));

// Plain lowercase Latin: no accents, full-width forms, invisible characters or lookalikes.
export const normalize = (s) =>
  s.normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '').toLowerCase().replace(/[^\x00-\x7f]/gu, (c) => LOOKALIKES[c] ?? c);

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

function hostOf(url) {
  try { return new URL(url).hostname.replace(/\.$/, ''); } catch { return null; }
}

// Google Translate serves "www.betano.com" from "www-betano-com.translate.goog".
const untranslate = (host) => (host?.endsWith('.translate.goog')
  ? host.slice(0, -'.translate.goog'.length).replace(/--?/g, (dash) => (dash === '--' ? '-' : '.'))
  : host);

// Same site or a subdomain: "betano.com" covers "www.betano.com" but not "notbetano.com".
const belongsTo = (host, site) => host === site || !!host?.endsWith(`.${site}`);

// Looks at the page's own host and at full addresses inside the URL, which is how
// translators and archives open another site ("web.archive.org/web/2024/https://betano.com").
export function findBlockedSite(url, sites) {
  const inner = decode(url).match(/https?:\/+[^/?#&\s]+/gi) ?? [];
  const hosts = [url, ...inner].map((u) => untranslate(hostOf(u)));
  return sites.find((s) => hosts.some((h) => belongsTo(h, s))) ?? null;
}

// What an unlock of this URL covers; empty when nothing blocks it. A page on a listed
// site needs that site only. Elsewhere each matched word is unlocked on that host only
// ("www." ignored). Everything matched must be unlocked: "bet" does not open "bet porn".
export function blockScopes(url, { blockedWords, blockedSites }) {
  const matched = blockedSites.filter((s) => findBlockedSite(url, [s]));
  const host = untranslate(hostOf(url));
  if (blockedSites.some((s) => belongsTo(host, s))) return matched;
  const words = blockedWords.filter((w) => findBlockedWord(url, [w]));
  return [...matched, ...words.map((w) => `${new URL(url).host.replace(/^www\./, '')} ${w}`)];
}
