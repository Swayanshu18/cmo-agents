import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';
import { UserError } from '../core/claude.js';
import { ROOT } from '../core/env.js';

/**
 * The content calendar and the numbers that came back. Plain JSON files in marketing-output,
 * so they can be read and fixed by hand. Numbers are only what a platform or a person reported:
 * nothing is estimated.
 */
export const OUT = () => process.env.MKT_OUT || path.join(ROOT, 'marketing-output');
const file = (name) => path.join(OUT(), name);
const read = (name, empty) => { try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return empty; throw new UserError(`${name} is not valid JSON. Fix or delete it.`); } };
const write = (name, data) => { fs.mkdirSync(OUT(), { recursive: true }); const tmp = `${file(name)}.tmp`; fs.writeFileSync(tmp, JSON.stringify(data, null, 2)); fs.renameSync(tmp, file(name)); };

export const PLATFORMS = ['x', 'threads', 'instagram', 'linkedin', 'facebook', 'youtube'];
export const STATUSES = ['idea', 'draft', 'approved', 'scheduled', 'published', 'manual', 'skipped', 'missed', 'uncertain'];
const Item = z.object({
  date: z.string().optional().refine((s) => s === undefined || /([+-]\d\d:?\d\d|Z)$/i.test(s) && !Number.isNaN(Date.parse(s)), 'date and time with its UTC offset, like 2026-12-22T09:00:00+00:00'),
  platform: z.enum(PLATFORMS),
  type: z.string().max(40), // post, thread, reel, carousel, short, poster, poll...
  campaign: z.string().max(80).optional(),
  title: z.string().max(200),
  text: z.string().max(25_000).optional(), // the exact words to publish
  assets: z.array(z.string()).default([]),
  hook: z.string().max(200).optional(), // the opening line, for learning what works
  hashtags: z.array(z.string()).default([]),
  status: z.enum(STATUSES).default('draft'),
  notes: z.string().max(2000).optional(),
});

export function addItems(items) {
  const list = Array.isArray(items) ? items : [items];
  const cal = read('calendar.json', { items: [] });
  const made = list.map((x, i) => {
    const r = Item.safeParse(x);
    if (!r.success) throw new UserError(`Item ${i + 1}: ${r.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ')}`);
    return { id: crypto.randomUUID().slice(0, 8), ...r.data, addedAt: new Date().toISOString() };
  });
  cal.items.push(...made);
  sortItems(cal.items);
  write('calendar.json', cal);
  return made;
}

// Undated drafts go last.
const sortItems = (list) => list.sort((a, b) => (a.date ? Date.parse(a.date) : Infinity) - (b.date ? Date.parse(b.date) : Infinity));
export const findItem = (id) => { const x = listItems().find((i) => i.id === id); if (!x) throw new UserError(`No calendar item ${id}. See them with mkt drafts or mkt calendar list.`); return x; };

export function listItems({ from, to, status, platform, campaign } = {}) {
  return read('calendar.json', { items: [] }).items.filter((x) => (!from || (x.date && Date.parse(x.date) >= Date.parse(from))) && (!to || (x.date && Date.parse(x.date) <= Date.parse(to)))
    && (!status || x.status === status) && (!platform || x.platform === platform) && (!campaign || x.campaign === campaign));
}

export function updateItem(id, change) {
  const cal = read('calendar.json', { items: [] });
  const x = cal.items.find((i) => i.id === id);
  if (!x) throw new UserError(`No calendar item ${id}.`);
  if (change.status && !STATUSES.includes(change.status)) throw new UserError(`Status must be one of ${STATUSES.join(', ')}.`);
  if (change.status === 'published' && !change.url && !x.url) throw new UserError('Give the link of the published post (--url), so its numbers can be tracked.');
  if (change.status === 'approved' && !x.approval && !change.approval) throw new UserError('Approve with mkt approve ID, so the approved words are recorded.');
  if (change.date !== undefined && change.date !== null && !(/([+-]\d\d:?\d\d|Z)$/i.test(change.date) && !Number.isNaN(Date.parse(change.date)))) throw new UserError('The date needs its UTC offset, like 2026-12-22T09:00:00+05:30.');
  const before = approvalHash(x);
  Object.assign(x, Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)), { updatedAt: new Date().toISOString() });
  // Changed words or media after approval: the approval no longer covers them.
  if (x.approval && approvalHash(x) !== before && !change.approval) { delete x.approval; delete x.schedule; if (['approved', 'scheduled'].includes(x.status)) x.status = 'draft'; }
  sortItems(cal.items);
  write('calendar.json', cal);
  return x;
}

/** What an approval covers: the platform, the exact words and the media files. */
export const approvalHash = (x) => crypto.createHash('sha256').update(JSON.stringify([x.platform, x.type, x.text || '', x.assets || []])).digest('hex').slice(0, 16);
export const parts = (x) => (x.text || '').split(/\n-{3,}\n/).map((p) => p.trim()).filter(Boolean); // thread parts are separated by a line of ---

const METRICS = ['impressions', 'reach', 'likes', 'comments', 'shares', 'reposts', 'saves', 'clicks', 'views', 'watch_seconds', 'followers_gained', 'signups'];
export function addMetrics(id, values, source) {
  findItem(id);
  if (!source) throw new UserError('Say where the numbers come from (--source, for example "Instagram Insights" or "X API").');
  const nums = Object.fromEntries(Object.entries(values).filter(([k, v]) => METRICS.includes(k) && v !== undefined).map(([k, v]) => {
    const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new UserError(`${k} must be a number.`); return [k, n];
  }));
  if (!Object.keys(nums).length) throw new UserError(`Give at least one of: ${METRICS.join(', ')}.`);
  const log = read('analytics.json', { records: [] });
  const rec = { item: id, at: new Date().toISOString(), source, ...nums };
  log.records.push(rec);
  write('analytics.json', log);
  return rec;
}

/** What has worked, from real numbers only. The latest record of each item counts. */
export function report() {
  const items = new Map(listItems().map((i) => [i.id, i]));
  const latest = new Map();
  for (const r of read('analytics.json', { records: [] }).records) latest.set(r.item, r);
  const rows = [...latest.values()].filter((r) => items.has(r.item)).map((r) => {
    const x = items.get(r.item), seen = r.impressions || r.views || r.reach;
    const engaged = (r.likes ?? 0) + (r.comments ?? 0) * 3 + (r.shares ?? 0) * 3 + (r.reposts ?? 0) * 2 + (r.saves ?? 0) * 3 + (r.clicks ?? 0) * 2;
    return { id: x.id, platform: x.platform, type: x.type, hook: x.hook || x.title, hour: new Date(x.published_at || x.date || r.at).getUTCHours(), seen, engagement_rate: seen ? +(engaged / seen).toFixed(4) : null, clicks: r.clicks, signups: r.signups, source: r.source };
  });
  const group = (key) => Object.entries(rows.filter((r) => r.engagement_rate !== null).reduce((g, r) => ((g[r[key]] ??= []).push(r.engagement_rate), g), {}))
    .map(([k, v]) => ({ [key]: k, posts: v.length, avg_engagement_rate: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(4) })).sort((a, b) => b.avg_engagement_rate - a.avg_engagement_rate);
  return {
    measured_posts: rows.length,
    note: rows.length < 5 ? 'Fewer than 5 measured posts: too few to draw conclusions yet.' : 'Engagement rate weights comments, shares and saves above likes. Hours are UTC.',
    best_hooks: [...rows].filter((r) => r.engagement_rate !== null).sort((a, b) => b.engagement_rate - a.engagement_rate).slice(0, 5),
    by_platform: group('platform'), by_type: group('type'), by_hour_utc: group('hour'),
  };
}
