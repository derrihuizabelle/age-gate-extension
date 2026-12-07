const normalize = (s) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function decode(url) {
  try {
    return decodeURIComponent(url.replace(/\+/g, ' '));
  } catch {
    return url;
  }
}

// Whole-word match on the decoded URL (host, path and query), accents ignored,
// so "bet" blocks "bet.example.com" but not "alfabeto" (nor "bet365": list variants explicitly).
export function findBlockedWord(url, words) {
  const tokens = new Set(normalize(decode(url)).split(/[^a-z0-9]+/));
  return words.find((w) => tokens.has(normalize(w))) ?? null;
}
