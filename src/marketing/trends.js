/**
 * What is being searched and talked about now, from public feeds that need no key.
 * Every item keeps its source and the time it was read, so a trend is never passed off as
 * current when it is not. X and Reddit are not read here: Grok Bot searches them itself.
 */
export const FEEDS = [
  { id: 'google-trends-uk', name: 'Google Trends, UK daily searches', url: 'https://trends.google.com/trending/rss?geo=GB', kind: 'rss' },
  { id: 'bbc-business', name: 'BBC News, Business', url: 'https://feeds.bbci.co.uk/news/business/rss.xml', kind: 'rss' },
  { id: 'product-hunt', name: 'Product Hunt, today', url: 'https://www.producthunt.com/feed', kind: 'atom' },
  { id: 'hacker-news', name: 'Hacker News, top stories', url: 'https://hacker-news.firebaseio.com/v0/topstories.json', kind: 'hn' },
];

/** Words that tie a headline to what HireAnything offers. Weighted: services count most. */
export const TOPICS = {
  service: ['hire', 'rental', 'rent', 'minibus', 'coach', 'chauffeur', 'taxi', 'airport', 'transfer', 'venue', 'wedding', 'party', 'dj', 'catering', 'bouncy castle', 'marquee', 'photographer',
    'skip', 'storage', 'removal', 'moving', 'tradesperson', 'plumber', 'electrician', 'builder', 'tool', 'van', 'motorhome', 'campervan', 'boat', 'holiday let', 'staycation', 'airbnb', 'spare room', 'tutor', 'tutoring', 'beauty', 'spa', 'funeral'],
  moment: ['christmas', 'new year', 'nye', 'bank holiday', 'half term', 'school holiday', 'easter', 'summer', 'festival', 'graduation', 'prom', 'black friday', 'january', 'resolution', 'strike', 'rail', 'train', 'storm', 'snow', 'flood'],
  money: ['surge pricing', 'price', 'cost of living', 'inflation', 'fees', 'hidden fee', 'deposit', 'scam', 'refund', 'consumer', 'small business', 'self-employed', 'gig economy', 'marketplace'],
  tech: ['ai agent', 'ai agents', 'automation', 'booking', 'app', 'startup', 'uber', 'airbnb'],
};
const WEIGHT = { service: 3, moment: 2, money: 2, tech: 1 };

const decode = (s = '') => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/<[^>]+>/g, '').trim();
const tag = (xml, name) => decode(xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1]);

export function parseFeed(text, kind) {
  if (kind === 'atom') {
    return [...text.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({ title: tag(e, 'title'), link: e.match(/<link[^>]*href="([^"]+)"/)?.[1], published: tag(e, 'published') || tag(e, 'updated'), summary: tag(e, 'content').slice(0, 240) }));
  }
  return [...text.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, e]) => ({
    title: tag(e, 'title'), link: tag(e, 'link'), published: tag(e, 'pubDate'), summary: tag(e, 'description').slice(0, 240),
    traffic: tag(e, 'ht:approx_traffic') || undefined, news: [...e.matchAll(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/g)].map((m) => decode(m[1])).slice(0, 2),
  }));
}

export function relevance(item) {
  const text = ` ${[item.title, item.summary, ...(item.news ?? [])].join(' ').toLowerCase()} `;
  const matched = {};
  let score = 0;
  for (const [group, words] of Object.entries(TOPICS)) {
    const hits = words.filter((w) => new RegExp(`[^a-z]${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?[^a-z]`).test(text));
    if (hits.length) { matched[group] = hits; score += WEIGHT[group] * hits.length; }
  }
  return { score, matched, fit: score >= 5 ? 'high' : score >= 2 ? 'medium' : score > 0 ? 'low' : 'none' };
}

async function get(url, { fetchImpl = fetch, timeout = 20_000 } = {}) {
  const res = await fetchImpl(url, { headers: { 'user-agent': 'hireanything-marketing-research/0.1' }, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

async function readFeed(feed, opts) {
  if (feed.kind === 'hn') {
    const ids = (await (await get(feed.url, opts)).json()).slice(0, 30);
    const items = await Promise.all(ids.map(async (id) => {
      try { const s = await (await get(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, opts)).json(); return { title: s.title, link: s.url || `https://news.ycombinator.com/item?id=${id}`, published: new Date(s.time * 1000).toUTCString(), points: s.score, comments: s.descendants }; } catch { return null; }
    }));
    return items.filter(Boolean);
  }
  return parseFeed(await (await get(feed.url, opts)).text(), feed.kind);
}

/** Reads every feed; a feed that fails is reported, not hidden. */
export async function readTrends({ feeds = FEEDS, now = new Date(), ...opts } = {}) {
  const results = await Promise.all(feeds.map(async (f) => {
    try { return { feed: f, items: await readFeed(f, opts) }; } catch (e) { return { feed: f, error: e.name === 'TimeoutError' ? 'timed out' : e.message }; }
  }));
  const seen = new Set();
  const items = results.flatMap((r) => (r.items ?? []).map((i) => ({ source: r.feed.id, ...i, ...relevance(i) })))
    .filter((i) => i.title && !seen.has(i.source + i.title) && seen.add(i.source + i.title)); // feeds repeat stories
  items.sort((a, b) => b.score - a.score);
  return {
    read_at: now.toISOString(),
    note: 'Live feeds read at read_at. Only these items may be called trending now; anything else is evergreen. X and Reddit are not included: search them separately.',
    sources: results.map((r) => ({ id: r.feed.id, name: r.feed.name, url: r.feed.url, ok: !r.error, items: r.items?.length ?? 0, error: r.error })),
    items,
  };
}
