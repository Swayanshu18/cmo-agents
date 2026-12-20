import fs from 'node:fs';
import path from 'node:path';
import { UserError } from '../core/claude.js';
import { ROOT } from '../core/env.js';
import { checkPosts, xLength } from '../agents/x/checks.js';
import { OUT, addItems, approvalHash, findItem, listItems, parts, updateItem } from './plan.js';
import { parseWhen, DEFAULT_TZ, isoIn } from './when.js';
import * as x from './x.js';

/**
 * Approval, publishing and scheduling, with no server and no background process.
 *
 * - Approval records a fingerprint of the exact words and media. Any later change voids it.
 * - X posts go out through the X API when this computer is signed in (`mkt x login`). Everything else,
 *   and X without the API, becomes a "browser task": exact steps for Grok Bot to do in its cloud browser,
 *   where the person signed in once. The link is then recorded with `mkt published`.
 * - Scheduled posts are published by `mkt due`, which a Grok Bot routine runs in the cloud, or by the
 *   platform's own scheduler. `mkt due` leaves a heartbeat so it can be checked that the routine runs.
 */
export const SKILL = path.join(ROOT, 'skills', 'hireanything-marketing');
const config = () => { try { return JSON.parse(fs.readFileSync(path.join(SKILL, 'config', 'marketing.json'), 'utf8')); } catch { return {}; } };

/** Assets may be absolute, or relative to the skill folder, the output folder or the repo. */
export function assetPath(a) {
  const found = [a, path.join(SKILL, a), path.join(OUT(), a), path.join(ROOT, a), path.resolve(a)].find((p) => path.isAbsolute(p) && fs.existsSync(p));
  if (!found) throw new UserError(`Media file not found: ${a}`);
  return found;
}

const LIMITS = { threads: 500, instagram: 2200, linkedin: 3000, facebook: 63206, youtube: 5000 };
const TAGS = { x: 2, threads: 1, instagram: 8, linkedin: 3, youtube: 3, facebook: 2 };
export function hashtagCheck(text, platform) {
  const tags = [...String(text).matchAll(/(?:^|\s)(#[\p{L}\p{N}_]+)/gu)].map((m) => m[1]);
  const max = TAGS[platform] ?? 3, issues = [];
  if (tags.length > max) issues.push({ level: 'warn', code: 'hashtags', message: `${tags.length} hashtags; ${platform} works best with at most ${max}.` });
  const dup = tags.filter((t, i) => tags.findIndex((u) => u.toLowerCase() === t.toLowerCase()) !== i);
  if (dup.length) issues.push({ level: 'warn', code: 'hashtags', message: `Repeated: ${[...new Set(dup)].join(', ')}.` });
  if (tags.some((t) => /\d{4,}|[A-Z]{12,}/.test(t))) issues.push({ level: 'warn', code: 'hashtags', message: 'A hashtag looks spammy or unreadable.' });
  return { hashtags: tags, max, issues };
}

/** The checks for one item. "block" means it cannot be approved. */
export function check(item) {
  const list = parts(item), out = [];
  if (item.platform === 'x') out.push(...checkPosts(list, { premium: !!config().x_premium }).filter((c) => c.code !== 'hashtag'));
  else {
    if (!list.length && !['reel', 'short', 'poster', 'video'].includes(item.type)) out.push({ level: 'block', code: 'empty', message: 'There is no text.' });
    list.forEach((p, i) => { if (p.length > LIMITS[item.platform]) out.push({ level: 'block', code: 'length', message: `${p.length - LIMITS[item.platform]} characters over the ${LIMITS[item.platform]} limit.`, ...(list.length > 1 && { post: i + 1 }) }); });
  }
  out.push(...hashtagCheck(item.text || '', item.platform).issues);
  for (const a of item.assets || []) { try { assetPath(a); } catch (e) { out.push({ level: 'block', code: 'media', message: e.message }); } }
  if (item.platform === 'x') {
    const kinds = (item.assets || []).map((a) => { try { return x.mediaKind(a)[1]; } catch { return 'bad'; } });
    if (kinds.includes('bad')) out.push({ level: 'block', code: 'media', message: 'X takes PNG, JPG, WEBP, GIF, MP4 or MOV.' });
    if (kinds.length > 4 || (kinds.some((k) => k !== 'tweet_image') && kinds.length > 1)) out.push({ level: 'block', code: 'media', message: 'An X post takes up to 4 images, or 1 video or GIF.' });
  }
  return out;
}

const preview = (i) => ({ id: i.id, platform: i.platform, type: i.type, title: i.title, status: i.status, date: i.date || null, parts: parts(i), assets: i.assets || [], ...(i.platform === 'x' && { characters: parts(i).map(xLength) }), ...(i.url && { url: i.url }) });

/** Saves a post or thread written in chat as a draft, after the checks. */
export function addDraft({ platform, text, type, title, campaign, assets = [], hashtags = [], date, hook }) {
  if (!platform) throw new UserError('Say which platform (--platform x|threads|instagram|linkedin|facebook|youtube).');
  const item = { platform, text, type: type || (text && /\n-{3,}\n/.test(text) ? 'thread' : 'post'), title: title || String(text || '').split('\n')[0].slice(0, 80) || 'Untitled', campaign, assets, hashtags, hook, status: 'draft', ...(date && { date }) };
  const issues = check(item);
  const blocks = issues.filter((c) => c.level === 'block');
  if (blocks.length) throw new UserError(`Not saved: ${blocks.map((b) => `${b.post ? `post ${b.post}: ` : ''}${b.message}`).join(' ')}`);
  const [made] = addItems(item);
  return { draft: preview(made), checks: issues, next: 'Show the preview, ask when to publish, then get a clear yes before mkt approve.' };
}

export const drafts = () => listItems().filter((i) => ['draft', 'approved', 'scheduled', 'uncertain', 'missed'].includes(i.status)).map(preview);

/** Run only after the person said yes to this exact piece in chat. */
export function approve(id, { note } = {}) {
  const item = findItem(id);
  if (item.status === 'published') throw new UserError(`${id} is already published: ${item.url}`);
  const blocks = check(item).filter((c) => c.level === 'block');
  if (blocks.length) throw new UserError(`Cannot approve ${id}: ${blocks.map((b) => b.message).join(' ')}`);
  const approval = { at: new Date().toISOString(), hash: approvalHash(item), ...(note && { note }) };
  return preview(updateItem(id, { status: item.status === 'scheduled' ? 'scheduled' : 'approved', approval }));
}

function approved(item) {
  if (item.status === 'published') throw new UserError(`${item.id} is already published: ${item.url}`);
  if (item.status === 'uncertain') throw new UserError(`${item.id} may already be on ${item.platform}: the last attempt got no clear answer. Check the profile, then record it with mkt published ID --url LINK, or set it back with mkt calendar set ID --status draft.`);
  if (!item.approval || item.approval.hash !== approvalHash(item)) throw new UserError(`${item.id} is not approved in its current form. Show it to the person and run mkt approve ${item.id} only after a clear yes.`);
}

const COMPOSE = {
  x: 'https://x.com/compose/post', threads: 'https://www.threads.com/', instagram: 'https://www.instagram.com/',
  linkedin: 'https://www.linkedin.com/feed/?shareActive=true', facebook: 'https://www.facebook.com/', youtube: 'https://studio.youtube.com/',
};
const STEPS = {
  x: ['Open the address. If X asks to sign in, use the saved Vault login or hand the computer to the person; never type a password from chat.', 'Paste part 1 exactly. Attach the files with the media button.', 'For a thread, press + and paste each next part exactly, in order.', 'Press Post (Post all for a thread). Open the post and copy its link.'],
  threads: ['Open Threads, signed in as the HireAnything account. Start a new thread.', 'Paste part 1 exactly and attach the files. Use "Add to thread" for each next part.', 'Post, open the post and copy its link.'],
  instagram: ['Open Instagram, signed in as the HireAnything account. Press Create (+), then Post or Reel.', 'Upload the files, crop to the ratio they were made in, add the caption exactly, and alt text from the item notes if there is one.', 'Share, open the post and copy its link.'],
  linkedin: ['Open LinkedIn as the person or the HireAnything page they chose. Start a post.', 'Paste the text exactly and add the files.', 'Post, open it from the activity list and copy its link.'],
  facebook: ['Open the HireAnything Facebook Page (switch to the Page profile). Create a post.', 'Paste the text exactly and add the files.', 'Post, open it and copy its link.'],
  youtube: ['Open YouTube Studio, signed in to the HireAnything channel. Press Create, then Upload videos.', 'Upload the video. Title is part 1, description is the rest. Upload the .srt as subtitles if there is one.', 'Set visibility to Public and publish. Copy the video link.'],
};
function browserTask(item, when) {
  const tz = DEFAULT_TZ();
  return {
    route: 'browser', platform: item.platform, id: item.id, open: COMPOSE[item.platform], parts: parts(item), files: (item.assets || []).map(assetPath),
    steps: [...STEPS[item.platform], ...(when ? [`Schedule, do not post: use the site's own Schedule option if the composer has one. The cloud browser may show another time zone, so read the zone it shows and enter this moment in it: ${when.utc} (UTC), which is ${isoIn(new Date(when.utc), tz)} in ${tz}. If there is no Schedule option, stop: the post stays on the routine (mkt due).`] : [])],
    after: when ? `When the site confirms the schedule: mkt scheduled ${item.id} --on-site` : `mkt published ${item.id} --url LINK`,
    rules: 'Use exactly these words and files. Do not post anything else. If the site asks for a check you cannot pass, hand the computer to the person.',
  };
}

const sameDay = (a, b, tz) => isoIn(new Date(a), tz).slice(0, 10) === isoIn(new Date(b), tz).slice(0, 10);
function underLimit(item, now) {
  const max = config().limits?.[`max_${item.platform}_posts_per_day`];
  if (!max) return;
  const tz = config().audience_timezone || 'Europe/London';
  const today = listItems({ platform: item.platform, status: 'published' }).filter((i) => i.published_at && sameDay(i.published_at, now, tz)).length;
  if (today >= max) throw new UserError(`${today} ${item.platform} posts already published today; the limit in config/marketing.json is ${max}.`);
}

/** Publishes now: through the X API when signed in, otherwise returns a browser task. */
export async function publish(id, { now = new Date(), via, onProgress } = {}) {
  const item = findItem(id);
  approved(item);
  const route = via || (item.platform === 'x' && x.session() ? 'api' : 'browser');
  if (route === 'browser') return browserTask(item);
  if (item.platform !== 'x') throw new UserError(`Only X has API publishing set up. ${item.platform} goes through the browser (leave out --via).`);
  underLimit(item, now);
  const mediaIds = item.media_ids && item.media_ids.length ? item.media_ids : [];
  if (!mediaIds.length && (item.assets || []).length && !(item.posted_ids || []).length) {
    for (const a of item.assets) mediaIds.push(await x.uploadMedia(assetPath(a), { onProgress }));
    updateItem(id, { media_ids: mediaIds, approval: item.approval });
  }
  try {
    const ids = await x.postThread(parts(item), { mediaIds, done: item.posted_ids || [], onPosted: (got) => updateItem(id, { posted_ids: got, approval: item.approval }) });
    const done = updateItem(id, { status: 'published', url: x.postUrl(ids[0]), published_at: now.toISOString(), posted_ids: ids, approval: item.approval });
    return { route: 'api', published: true, url: done.url, ids, item: preview(done) };
  } catch (e) {
    if (e.uncertain) updateItem(id, { status: 'uncertain', notes: `${new Date().toISOString()}: ${e.message}`, approval: item.approval });
    throw e;
  }
}

/** For a post made through the browser, or by the person. */
export async function published(id, { url, now = new Date() }) {
  if (!url || !/^https:\/\//.test(url)) throw new UserError('Give the link of the post (--url https://...).');
  const item = findItem(id);
  const out = updateItem(id, { status: 'published', url, published_at: item.published_at || now.toISOString(), approval: item.approval });
  let live = null;
  const tid = item.platform === 'x' && x.idFromUrl(url);
  if (tid && x.session()) live = !!(await x.lookup([tid]).catch(() => ({})))[tid];
  return { item: preview(out), ...(live !== null && { live_on_x: live }) };
}

/** Step 1 reads the time back for confirmation and saves nothing. Step 2 (confirm) saves it. */
export function schedule(ids, { when, at, confirm, via, now = new Date(), tz = DEFAULT_TZ() } = {}) {
  if (!ids.length) throw new UserError('Give the item ID.');
  const items = ids.map(findItem);
  let times;
  if (at) {
    const list = String(at).split(',');
    if (list.length !== items.length) throw new UserError('Give one --at time for each item, separated by commas.');
    times = list.map((s) => { if (!/([+-]\d\d:?\d\d|Z)$/i.test(s) || Number.isNaN(Date.parse(s))) throw new UserError(`--at needs a time with its offset, like 2026-12-21T10:00:00+05:30, not ${s}.`); return new Date(s); });
  } else {
    const w = parseWhen(need(when), { now, tz });
    if (w.recurring) times = occurrences(w, items.length, now, tz);
    else if (items.length > 1) throw new UserError('One time for several posts would post them together. Give a repeat like "every day at 7 PM", or schedule each one.');
    else times = [w.at];
  }
  if (times.some((t) => t.getTime() < now.getTime() - 60_000)) throw new UserError('A time is in the past.');
  const plan = items.map((i, k) => ({ id: i.id, platform: i.platform, title: i.title, at: isoIn(times[k], tz), local: say(times[k], tz), uk: say(times[k], 'Europe/London'), utc: times[k].toISOString() }));
  if (!confirm) {
    return { confirm_first: true, plan, ask: `Confirm with the person: ${plan.map((p) => `${p.title} on ${p.local}`).join('; ')}.`, then: `mkt schedule ${ids.join(' ')} --at ${plan.map((p) => p.at).join(',')} --confirm` };
  }
  for (const i of items) approved(i);
  const heartbeat = dueHeartbeat();
  const saved = items.map((i, k) => {
    const it = updateItem(i.id, { date: plan[k].at, status: 'scheduled', schedule: { at: plan[k].utc, via: via || 'routine', set_at: new Date().toISOString() }, browser_task_at: null, approval: i.approval });
    return { ...preview(it), local: plan[k].local, uk: plan[k].uk, publishes_through: i.platform === 'x' && x.session() ? 'X API from the routine' : 'the routine, in the cloud browser', on_site_option: i.platform !== 'x' || !x.session() ? browserTask(it, plan[k]) : undefined };
  });
  return {
    scheduled: saved,
    persistent: !!heartbeat.last_run && Date.now() - Date.parse(heartbeat.last_run) < 2 * 3600_000,
    publisher_routine: heartbeat.last_run ? `mkt due last ran ${heartbeat.last_run}` : 'mkt due has never run on this computer: the publisher routine is not set up or has not run yet.',
    routine: ROUTINE,
    warning: heartbeat.last_run ? undefined : 'Not persistent yet. Until the routine below exists and has run once, nothing will publish these at their time. Set it up, press Test, and check mkt routine.',
  };
}
const need = (w) => { if (!w) throw new UserError('Say when, for example "tomorrow at 10 AM" or "every day at 7 PM".'); return w; };
const say = (d, tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short' }).format(d);

function occurrences(w, count, now, tz) {
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const out = [];
  for (let d = 0; out.length < count && d < 400; d++) {
    const day = new Date(now.getTime() + d * 86400_000);
    const t = parseWhen(`${isoIn(day, tz).slice(0, 10)} ${w.time}`, { now: new Date(0), tz }).at;
    const dow = DAYS[new Date(isoIn(t, tz).slice(0, 10) + 'T12:00:00Z').getUTCDay()];
    if (t <= now) continue;
    if (w.day === 'day' || w.day === dow || (w.day === 'weekday' && !['saturday', 'sunday'].includes(dow))) out.push(t);
  }
  return out;
}

/** The person confirmed the platform itself holds the post. Nothing needs to run here any more. */
export function scheduledOnSite(id) {
  const item = findItem(id);
  if (item.status !== 'scheduled') throw new UserError(`${id} is not scheduled.`);
  return preview(updateItem(id, { schedule: { ...item.schedule, via: 'site' }, approval: item.approval }));
}

export const ROUTINE = {
  name: 'HireAnything publisher',
  when: 'every 15 minutes',
  instruction: 'In /workspace/cmo-agents run: bin/mkt due. It publishes only approved posts whose time has come. If its answer lists browser_tasks, do each one in the browser exactly as written, then run the "after" command it gives. If anything fails or asks for a person, report it in this chat and stop. Never post anything the command did not list.',
  how: 'Ask Grok Bot: "Create a routine called HireAnything publisher that runs every 15 minutes with this instruction: ..." Then open it, check When to run, and press Test.',
};
const heartbeatFile = () => path.join(x.home(), 'due.json');
export const dueHeartbeat = () => { try { return JSON.parse(fs.readFileSync(heartbeatFile(), 'utf8')); } catch { return {}; } };

/** Run by the routine. Publishes what is due, lists browser work, marks posts that were missed. */
export async function due({ now = new Date(), dryRun = false, late = 6 * 3600_000 } = {}) {
  const items = listItems({ status: 'scheduled' }).filter((i) => i.schedule?.via !== 'site');
  const out = { checked_at: now.toISOString(), published: [], browser_tasks: [], missed: [], failed: [], waiting: 0 };
  for (const i of items) {
    const at = Date.parse(i.schedule?.at || i.date);
    if (at > now.getTime() + 60_000) { out.waiting++; continue; }
    if (now.getTime() - at > late) { if (!dryRun) updateItem(i.id, { status: 'missed', approval: i.approval }); out.missed.push({ id: i.id, title: i.title, was_due: i.schedule?.at }); continue; }
    try {
      approved(i);
      if (dryRun) { out.published.push({ id: i.id, would_publish: true }); continue; }
      if (i.platform === 'x' && x.session()) out.published.push(await publish(i.id, { now }));
      else if (i.browser_task_at) out.failed.push({ id: i.id, title: i.title, error: `Handed to the browser at ${i.browser_task_at} but no link was recorded. Check the ${i.platform} profile: if it is there, run mkt published ${i.id} --url LINK; if not, schedule it again. It is not handed out twice, to avoid a double post.` });
      else { out.browser_tasks.push(browserTask(i)); updateItem(i.id, { browser_task_at: now.toISOString(), approval: i.approval }); }
    } catch (e) { out.failed.push({ id: i.id, title: i.title, error: e.message }); }
  }
  if (!dryRun) { fs.mkdirSync(x.home(), { recursive: true }); fs.writeFileSync(heartbeatFile(), JSON.stringify({ last_run: now.toISOString(), last_result: { published: out.published.length, browser_tasks: out.browser_tasks.length, missed: out.missed.length, failed: out.failed.length } })); }
  return out;
}

export function routineStatus(now = new Date()) {
  const h = dueHeartbeat(), age = h.last_run ? now - Date.parse(h.last_run) : null;
  return {
    last_run: h.last_run || null, last_result: h.last_result || null,
    running: age !== null && age < 2 * 3600_000,
    scheduled_waiting: listItems({ status: 'scheduled' }).map((i) => ({ id: i.id, title: i.title, at: i.date, via: i.schedule?.via })),
    advice: age === null ? 'No run seen. Create the routine below and press Test.' : age < 2 * 3600_000 ? 'The publisher routine is running.' : 'The publisher routine has not run for over 2 hours. Check it is not paused.',
    routine: ROUTINE,
  };
}

/** Status of one item, with a live check on X when possible. */
export async function status(id) {
  const item = findItem(id);
  const out = { item: preview(item), approved_as_is: !!item.approval && item.approval.hash === approvalHash(item), schedule: item.schedule || null, checks: check(item) };
  const tid = item.platform === 'x' && x.idFromUrl(item.url);
  if (tid && x.session()) { const r = await x.lookup([tid]).catch((e) => ({ error: e.message })); out.live_on_x = r.error ? `unknown: ${r.error}` : !!r[tid]; if (r[tid]) out.numbers = r[tid]; }
  return out;
}

/** Real numbers from X for published X posts, recorded with their source. */
export async function xMetrics(ids, add) {
  const items = (ids.length ? ids.map(findItem) : listItems({ platform: 'x', status: 'published' })).filter((i) => x.idFromUrl(i.url));
  if (!items.length) throw new UserError('No published X posts with links to read.');
  const got = await x.lookup(items.map((i) => x.idFromUrl(i.url)));
  return items.map((i) => { const m = got[x.idFromUrl(i.url)]; if (!m) return { id: i.id, error: 'X no longer has this post, or cannot show it.' }; const { created_at, ...nums } = m; return add(i.id, Object.fromEntries(Object.entries(nums).filter(([, v]) => v !== undefined)), 'X API'); });
}

export function competitors() {
  const md = fs.readFileSync(path.join(SKILL, 'knowledge', 'competitors.md'), 'utf8');
  const rows = [...md.matchAll(/^\| ([^|]+) \| ([^|]+) \|$/gm)].map((m) => [m[1].trim(), m[2].trim()]).filter(([a]) => !/^(Category|Field|-+)$/.test(a));
  const notes = (() => { try { return JSON.parse(fs.readFileSync(path.join(OUT(), 'competitors.json'), 'utf8')).notes; } catch { return []; } })();
  const cats = rows.slice(0, rows.findIndex(([a]) => a === 'Positioning line') + 1 || rows.length).filter(([a]) => a !== 'Positioning line');
  return { candidates: cats.map(([category, names]) => ({ category, names })), notes, rule: 'Candidates only. Open their site or profile, keep the link and date, never state their prices or ratings without that link, never name them in posts.' };
}
export function competitorNote(name, finding, source, now = new Date()) {
  if (!name || !finding) throw new UserError('Use: mkt competitors note "Name" "what you found" --source https://...');
  if (!source || !/^https?:\/\//.test(source)) throw new UserError('Every competitor note needs the link it came from (--source).');
  const f = path.join(OUT(), 'competitors.json');
  let data = { notes: [] }; try { data = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
  const note = { name, finding, source, at: now.toISOString() };
  data.notes.push(note); fs.mkdirSync(OUT(), { recursive: true }); fs.writeFileSync(f, JSON.stringify(data, null, 2));
  return note;
}
