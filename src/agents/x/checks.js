// Deterministic checks. These run on every draft and after every edit.

const URL_RE = /\bhttps?:\/\/[^\s<>"']+|\b(?:[a-z0-9-]+\.)+(?:com|ai|io|co|org|net|app|dev|so|in|xyz|me|gg|tv|ly)\b(?:\/[^\s<>"']*)?/gi;
const LIGHT = [[0, 4351], [8192, 8205], [8208, 8223], [8242, 8247]];
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

export const findUrls = (text) => [...text.matchAll(URL_RE)]
  .filter((m) => text[m.index - 1] !== '@').map((m) => m[0].replace(/[.,!?;:)]+$/, ''));

/** X's count: a link is 23, an emoji is 2, CJK characters are 2 each, the rest 1. */
export function xLength(text) {
  let n = 0, rest = text.normalize('NFC');
  for (const url of findUrls(rest)) { rest = rest.replace(url, ''); n += 23; }
  for (const { segment } of segmenter.segment(rest)) {
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u.test(segment) && !/^[©®™]$/.test(segment)) { n += 2; continue; }
    for (const ch of segment) { const c = ch.codePointAt(0); n += LIGHT.some(([a, b]) => c >= a && c <= b) ? 1 : 2; }
  }
  return n;
}

const TELLS = [
  [/\b(it'?s|this is|that'?s) not (just |only |about )?[^.\n]{2,50}[.,;—-]+ ?(it'?s|this is|that'?s)\b/i, '"It’s not X, it’s Y"'],
  [/\b(game.?changer|unlock(s|ing)?|unleash|supercharge|elevate|seamless(ly)?|delve|revolutioni[sz]e|cutting.edge|next.level|skyrocket)\b/i, 'marketing filler'],
  [/\b(here'?s the (thing|kicker)|let that sink in|read that again|the result\?|hot take:|unpopular opinion:|thoughts\?|agree\?)/i, 'a worn-out phrase'],
  [/—/, 'an em dash'],
];

const SCALE = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, billion: 1e9 };
/** "150,000", "150K" and "150 thousand" all come out as 150000. */
const numbersIn = (s) => [...s.replace(/https?:\/\/\S+/g, ' ').matchAll(/(\d[\d,]*(?:\.\d+)?)(?:\s?(thousand|million|billion)\b|([kmb])\b)?/gi)]
  .map(([, n, word, letter]) => String(Math.round(+n.replace(/,/g, '') * (SCALE[(word ?? letter)?.toLowerCase()] ?? 1) * 1000) / 1000));

function similarity(a, b) {
  const grams = (s) => { const w = s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []; return new Set(w.slice(0, -2).map((_, i) => w.slice(i, i + 3).join(' '))); };
  const A = grams(a), B = grams(b);
  if (!A.size || !B.size) return a.trim().toLowerCase() === b.trim().toLowerCase() ? 1 : 0;
  let hit = 0; for (const g of A) if (B.has(g)) hit++;
  return hit / Math.min(A.size, B.size);
}

/**
 * level "block": cannot be approved. level "warn": the person should look.
 * `known` is every text a number may come from (facts, the owner's request).
 */
export function checkPosts(posts, { known = '', recent = [], premium = false } = {}) {
  const out = [];
  const add = (level, code, message, post) => out.push({ level, code, message, ...(posts.length > 1 && post != null ? { post: post + 1 } : {}) });
  const limit = premium && posts.length === 1 ? 25_000 : 280;
  const allowed = new Set(numbersIn(known));
  if (!posts.length) add('block', 'empty', 'There is no text.');
  posts.forEach((text, i) => {
    const n = xLength(text);
    if (!text.trim()) add('block', 'empty', 'This post is empty.', i);
    if (n > limit) add('block', 'length', `${n - limit} characters over the ${limit} limit.`, i);
    // List markers ("1." or "3/") and small counts are structure, not claims.
    const body = text.replace(/^\s*\d{1,2}[.)/](?=\s|$)/gm, '');
    const loose = [...new Set(numbersIn(body))].filter((x) => !allowed.has(x) && !(Number.isInteger(+x) && +x <= 10));
    if (loose.length) add('warn', 'number', `Not in your facts: ${loose.join(', ')}. Check it is true.`, i);
    const tags = text.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? [];
    if (tags.length) add('warn', 'hashtag', 'Hashtags make posts look like ads.', i);
    if (/(^|[^\w@])@\w{2,15}\b/.test(text)) add('warn', 'mention', 'This tags someone. They will be notified.', i);
    if (findUrls(text).length) add('warn', 'link', 'Posting a link through the X API costs $0.20, not $0.015.', i);
    for (const [re, label] of TELLS) if (re.test(text)) add('warn', 'tell', `Reads as AI-written: ${label}.`, i);
  });
  const joined = posts.join('\n');
  if (recent.some((r) => similarity(joined, r) > 0.5)) add('warn', 'repeat', 'Very close to something already in your queue or posted.');
  return out;
}
