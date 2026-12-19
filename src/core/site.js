import net from 'node:net';
import { UserError } from './claude.js';

const KEY_PAGES = /(pricing|about|product|feature|solution|customer|case|stories|use-?case|how-it-works|faq|blog|changelog)/i;
const MAX_BYTES = 2_000_000;

export function cleanUrl(input) {
  let url;
  try { url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`); }
  catch { throw new UserError('That does not look like a website address.'); }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!/^https?:$/.test(url.protocol) || url.username || net.isIP(host) || !host.includes('.') || /\.(local|localhost|internal|lan)$/i.test(host))
    throw new UserError('Use a public website address, like yourcompany.com.');
  url.hash = '';
  return url;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', mdash: '—', ndash: '–', hellip: '…' };
const codePoint = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
const decode = (s) => s
  .replace(/&#(\d+);/g, (_, n) => codePoint(+n))
  .replace(/&#x([\da-f]+);/gi, (_, n) => codePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);

export function htmlToText(html) {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '';
  const tag = html.match(/<meta[^>]+name=["']description["'][^>]*>/i)?.[0] ?? '';
  const description = tag.match(/content=(["'])([\s\S]*?)\1/i)?.[2] ?? '';
  const body = html
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<head\b[\s\S]*?<\/head>/i, ' ')
    .replace(/<\/?(p|div|section|article|li|ul|ol|h[1-6]|br|tr|header|footer|main|nav|button)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const seen = new Set();
  const lines = decode(body).split('\n').map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 2 && !seen.has(l) && seen.add(l));
  return { title: decode(title).trim(), description: decode(description).trim(), text: lines.join('\n') };
}

export async function fetchPage(input) {
  let url = cleanUrl(String(input));
  for (let hop = 0; hop < 5; hop++) {
    let res;
    try {
      res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; cmo-agents/0.1)', accept: 'text/html' } });
    } catch { throw new UserError(`Could not open ${url.hostname}. Check the address.`, 502); }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = cleanUrl(new URL(res.headers.get('location'), url).href); // re-checked on every hop
      continue;
    }
    if (!res.ok) throw new UserError(`${url.hostname} answered with error ${res.status}.`, 502);
    if (!/html|text/.test(res.headers.get('content-type') || '')) throw new UserError('That address is not a web page.');
    const chunks = []; let size = 0;
    for await (const c of res.body) { chunks.push(c); size += c.length; if (size > MAX_BYTES) break; }
    const html = Buffer.concat(chunks).toString('utf8');
    return { url: url.href, html, ...htmlToText(html) };
  }
  throw new UserError('That address redirects too many times.', 502);
}

export function keyLinks(home, limit = 5) {
  const origin = new URL(home.url);
  const site = (h) => h.replace(/^www\./, '');
  const found = new Map();
  for (const m of home.html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi)) {
    let u; try { u = new URL(decode(m[1]), origin); } catch { continue; }
    u.hash = ''; u.search = '';
    const depth = u.pathname.split('/').filter(Boolean).length;
    if (!/^https?:$/.test(u.protocol) || site(u.hostname) !== site(origin.hostname) || depth === 0 || depth > 2 || !KEY_PAGES.test(u.pathname)) continue;
    const kind = u.pathname.match(KEY_PAGES)[1].toLowerCase();
    const list = found.get(kind) ?? found.set(kind, []).get(kind);
    if (!list.includes(u.href)) list.push(u.href);
  }
  // One page of each kind first, so five blog posts don't crowd out pricing.
  const out = [];
  for (let i = 0; out.length < limit && [...found.values()].some((l) => l[i]); i++)
    for (const list of found.values()) if (list[i] && out.length < limit) out.push(list[i]);
  return out;
}

export async function readSite(input) {
  const home = await fetchPage(input);
  const rest = await Promise.allSettled(keyLinks(home).map(fetchPage));
  const pages = [home, ...rest.filter((r) => r.status === 'fulfilled').map((r) => r.value)]
    .map(({ url, title, description, text }) => ({ url, title, description, text: text.slice(0, 12_000) }));
  if (pages.reduce((n, p) => n + p.text.length, 0) < 300)
    throw new UserError('That site shows almost no text without a browser. Paste a short description of the business instead.');
  return pages;
}
