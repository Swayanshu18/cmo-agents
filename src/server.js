import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { loadEnv, ROOT, saveEnv } from './core/env.js';
import { UserError } from './core/claude.js';
import { model, provider } from './core/llm.js';
import { Store } from './core/store.js';
import { fetchPage, readSite } from './core/site.js';
import { researchBrand } from './core/brand.js';
import { knownText, learnFromEdit, rewrite, writeDrafts } from './agents/x/agent.js';
import { Queue, postCost } from './agents/x/queue.js';
import { connected as apiConnected, intentUrl, metrics, publish as publishByApi } from './agents/x/publish.js';
import { browserAccount, openSignIn, publishInBrowser, signInOpen, signOutBrowser } from './agents/x/browser.js';
import { callbackUrl, finishLogin, logout, session, startLogin } from './agents/x/login.js';
import { checkPosts, xLength } from './agents/x/checks.js';
import { handleMcp } from './mcp.js';

loadEnv();
const PORT = Number(process.env.PORT) || 4310;
const store = new Store(path.join(process.env.CMO_DATA || path.join(ROOT, 'data'), 'state.json'), {
  brand: null, site: '', pastPosts: '', drafts: [], spend: { usd: 0, calls: 0 }, lastDaily: '',
  settings: { tone: 'direct', lines: [], language: '', premium: false, postTimes: ['09:00', '13:00', '18:00'], daily: false, dailyAt: '08:00', want: 3 },
});
// Two ways to post: the agent's own browser, or X's paid API.
const connected = () => !!browserAccount() || apiConnected();
const publish = (...args) => (browserAccount() ? publishInBrowser : publishByApi)(...args);
const queue = new Queue(store, { publish, connected });
queue.recover();

let xError = ''; // why the last X sign-in failed, shown once in Settings
let job = null; // one AI job at a time
const onCost = (usd) => store.update((d) => { d.spend.calls++; d.spend.usd += usd ?? 0; });

async function run(name, fn) {
  if (job?.running) throw new UserError(`Still busy: ${job.name.toLowerCase()}.`, 409);
  const mine = job = { name, step: '', running: true, startedAt: Date.now() };
  try { const r = await fn((step) => { mine.step = step; }); mine.running = false; return r; }
  catch (err) { mine.running = false; mine.error = err instanceof UserError ? err.message : 'Something went wrong. Details are in the app window.'; if (!(err instanceof UserError)) console.error(err); throw err; }
}
const needBrand = () => { if (!store.data.brand) throw new UserError('Set up the brand first.'); return store.data.brand; };
const str = (v, max = 20_000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

async function generate({ kind = 'post', want, topic = '', url = '' }) {
  const brand = needBrand();
  return run(kind === 'thread' ? 'Writing threads' : 'Writing posts', async (step) => {
    if (url) step('Reading the page');
    const source = url ? await fetchPage(url) : undefined;
    const d = store.data;
    const text = (x) => x.posts.join('\n');
    const winners = d.drafts.filter((x) => x.metrics?.impression_count >= 100)
      .sort((a, b) => rate(b.metrics) - rate(a.metrics)).slice(0, 5).map((x) => x.posts[0]);
    const r = await writeDrafts({
      brand, settings: d.settings, kind: kind === 'thread' ? 'thread' : 'post', topic, source, winners, onCost, onStep: step,
      want: Math.min(7, Math.max(1, Number(want) || d.settings.want)),
      recent: d.drafts.filter((x) => x.status !== 'rejected').map(text), rejected: d.drafts.filter((x) => x.status === 'rejected').map(text),
    });
    if (!r.drafts.length) throw new UserError('None of the drafts passed the checks, so nothing was added. Try again, or give it a topic.', 422);
    queue.add(r.drafts, { topic, sourceText: source?.text.slice(0, 15_000) });
    return { added: r.drafts.length, written: r.written, dropped: r.dropped };
  });
}
const rate = (m) => (m.reply_count * 3 + m.quote_count * 2 + (m.bookmark_count ?? 0) * 3 + m.retweet_count * 2 + m.like_count) / m.impression_count;

const routes = {
  'POST /api/research': (b) => run('Reading the business', async (step) => {
    const site = str(b.site, 500), description = str(b.description), pastPosts = str(b.pastPosts);
    if (!site && description.length < 80) throw new UserError('Add a website, or describe the business in a few sentences.');
    step('Opening the website');
    const pages = site ? await readSite(site) : [];
    if (description) pages.push({ url: 'owner', title: 'Description from the owner', description: '', text: description });
    step(`Read ${pages.length} page${pages.length === 1 ? '' : 's'}. Writing the brand file`);
    const brand = await researchBrand({ pages, pastPosts, onCost });
    store.update((d) => { Object.assign(d, { brand: { ...brand, pages: pages.map((p) => p.url) }, site, pastPosts }); });
  }),
  'POST /api/generate': (b) => generate({ kind: b.kind, want: b.want, topic: str(b.topic, 4000), url: str(b.url, 1000) }),
  'POST /api/brand': (b) => store.update((d) => {
    needBrand();
    for (const k of ['one_liner', 'audience', 'difference']) if (typeof b[k] === 'string') d.brand[k] = str(b[k], 1000);
    if (typeof b.addFact === 'string' && b.addFact.trim()) d.brand.facts.push({ claim: str(b.addFact, 500), quote: str(b.addFact, 500), url: 'owner' });
    if (Number.isInteger(b.removeFact)) d.brand.facts.splice(b.removeFact, 1);
  }),
  'POST /api/settings': (b) => store.update((d) => {
    const s = d.settings, time = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    if (['direct', 'witty', 'authoritative'].includes(b.tone)) s.tone = b.tone;
    if (typeof b.language === 'string') s.language = str(b.language, 60);
    for (const k of ['premium', 'daily']) if (typeof b[k] === 'boolean') s[k] = b[k];
    if (time(b.dailyAt)) s.dailyAt = b.dailyAt;
    if (Array.isArray(b.postTimes) && b.postTimes.length && b.postTimes.every(time)) s.postTimes = [...new Set(b.postTimes)].sort();
    if (Array.isArray(b.lines)) s.lines = b.lines.map((l) => str(l, 300)).filter(Boolean).slice(0, 25);
    if (Number.isInteger(b.want) && b.want >= 1 && b.want <= 7) s.want = b.want;
  }),
  'POST /api/connect-x': (b) => {
    const values = {};
    for (const [k, name] of [['X_CLIENT_ID', 'Client ID'], ['X_CLIENT_SECRET', 'Client Secret']]) {
      const v = str(b[k], 400); if (!v) continue;
      if (!/^[\w-]{15,300}$/.test(v)) throw new UserError(`The ${name} has spaces or extra characters in it. Copy it again.`);
      if (v.startsWith('AAAAAAAA') || [process.env.X_API_KEY, process.env.X_API_SECRET].includes(v)) throw new UserError(`That is a Consumer Key or Bearer Token, not the ${name}. X shows the ${name} after you save User authentication settings.`);
      values[k] = v;
    }
    if (Object.keys(values).length) saveEnv(values);
    return { open: startLogin() };
  },
  'POST /api/x-browser': (b) => {
    if (b.accept !== true && !browserAccount()) throw new UserError('Tick the box first.');
    xError = '';
    openSignIn().then((account) => { if (!account) xError = 'The window was closed before you signed in to X. Try again.'; })
      .catch((err) => { xError = err instanceof UserError ? err.message : 'Something went wrong. Details are in the app window.'; if (!(err instanceof UserError)) console.error(err); });
  },
  'POST /api/disconnect-x': async () => { if (browserAccount()) signOutBrowser(); await logout(); },
  'POST /api/metrics': async () => {
    const m = await metrics();
    store.update((d) => d.drafts.forEach((x) => { if (m[x.xIds?.[0]]) x.metrics = m[x.xIds[0]]; }));
  },
};

const draftActions = {
  edit: (id, b) => queue.edit(id, b.posts),
  approve: (id) => {
    const x = queue.approve(id);
    if (JSON.stringify(x.posts) !== JSON.stringify(x.original) && x.learnedFrom !== x.approved)
      learn(x).catch((e) => console.error('Could not learn from the edit:', e.message));
  },
  reject: (id) => queue.reject(id),
  restore: (id) => queue.restore(id),
  schedule: (id, b) => queue.schedule(id, b.when),
  unschedule: (id) => queue.unschedule(id),
  post: (id) => queue.post(id),
  posted: (id) => queue.markPosted(id),
  'not-posted': (id) => queue.markNotPosted(id),
  rewrite: (id, b) => run('Rewriting', async () => {
    const x = structuredClone(queue.get(id));
    const posts = await rewrite({ brand: needBrand(), settings: store.data.settings, posts: x.posts, instruction: str(b.instruction, 1000) || 'Make it sharper.', onCost });
    queue.edit(id, posts);
    // A rewrite is the agent's own text. Only what the owner types teaches it.
    queue.change(id, ['draft'], (d) => { d.original = d.posts; d.before = { posts: x.posts, original: x.original, score: x.score, review: x.review }; });
  }),
  undo: (id) => queue.undo(id),
};

async function learn(x) {
  const lines = await learnFromEdit({ before: x.original, after: x.posts, lines: store.data.settings.lines, onCost });
  store.update((d) => {
    d.settings.lines = [...new Set([...d.settings.lines, ...lines])].slice(-25);
    const draft = d.drafts.find((o) => o.id === x.id); if (draft) { draft.learned = lines; draft.learnedFrom = x.approved; }
  });
}

const view = () => ({
  ...store.data, job, connected: connected(), xUser: (browserAccount() ?? session())?.username ?? '', xBrowser: !!browserAccount(), xOpen: signInOpen(), xClient: !!process.env.X_CLIENT_ID, xCallback: callbackUrl(), xError, model: model(), provider: provider(), now: Date.now(),
  drafts: store.data.drafts.map(({ sourceText, approved, learnedFrom, ...x }) => ({ ...x, lengths: x.posts.map(xLength), cost: postCost(x.posts), intent: intentUrl(x.posts[0] ?? '') })),
});

// What the connector (MCP) uses. Same actions and checks as the web app.
const app = {
  data: () => store.data, view, generate,
  act: (name, id, body = {}) => draftActions[name](id, body),
  addFact: (fact) => routes['POST /api/brand']({ addFact: fact }),
  // Text written elsewhere (Grok Bot, a campaign) goes through the same checks and waits for approval.
  addDraft: ({ posts, topic = '', pillar = '' }) => {
    const d = store.data, brand = needBrand();
    posts = posts.map((p) => p.trim()).filter(Boolean);
    const recent = d.drafts.filter((x) => x.status !== 'rejected').map((x) => x.posts.join('\n'));
    const checks = checkPosts(posts, { known: knownText(brand, topic), recent, premium: d.settings.premium });
    const block = checks.filter((c) => c.level === 'block');
    if (block.length) throw new UserError(`Not added: ${block.map((c) => c.message).join(' ')}`, 422);
    return queue.add([{ format: 'written elsewhere', pillar, posts, why: 'Added from a campaign or from chat.', checks, score: null }], { topic })[0];
  },
};

const TYPES = { '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const ORIGINS = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`];

const server = http.createServer(async (req, res) => {
  loadEnv(); // picks up keys added while the app is running
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  try {
    // This app can post to X, so other websites open in the browser must not reach it.
    if (!ORIGINS.includes(`http://${req.headers.host}`)) return send(403, { error: 'Forbidden' });
    const { pathname, searchParams } = new URL(req.url, ORIGINS[0]);
    if (pathname === '/mcp') {
      // AI apps call this directly and send no Origin. A web page always does, and only this app's own may.
      if (req.headers.origin && !ORIGINS.includes(req.headers.origin)) return send(403, { error: 'Forbidden' });
      let raw = '';
      for await (const c of req) { raw += c; if (raw.length > 200_000) return send(413, { error: 'Too much text.' }); }
      let body; try { body = raw ? JSON.parse(raw) : undefined; } catch { return send(400, { error: 'Bad request.' }); }
      return await handleMcp(app, req, res, body);
    }
    if (req.method === 'GET') {
      if (pathname === '/api/state') return send(200, view());
      if (pathname === '/x/callback') {
        xError = '';
        await finishLogin(searchParams).catch((err) => { xError = err instanceof UserError ? err.message : 'Something went wrong. Details are in the app window.'; if (!(err instanceof UserError)) console.error(err); });
        res.writeHead(302, { location: `${ORIGINS[0]}/#settings`, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }); // also drops the code from the address bar
        return res.end();
      }
      const file = { '/': 'index.html', '/app.js': 'app.js', '/style.css': 'style.css', '/fonts/onest.woff2': 'fonts/onest.woff2' }[pathname];
      if (!file) return send(404, { error: 'Not found' });
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; frame-ancestors 'none'" });
      return res.end(fs.readFileSync(path.join(ROOT, 'public', file)));
    }
    if (req.method !== 'POST' || !ORIGINS.includes(req.headers.origin) || !/^application\/json/.test(req.headers['content-type'] || '')) return send(403, { error: 'Forbidden' });
    let raw = '';
    for await (const c of req) { raw += c; if (raw.length > 200_000) return send(413, { error: 'Too much text.' }); }
    let body; try { body = JSON.parse(raw || '{}'); } catch { return send(400, { error: 'Bad request.' }); }
    const m = pathname.match(/^\/api\/drafts\/([\w-]+)\/([\w-]+)$/);
    const handler = m && Object.hasOwn(draftActions, m[2]) ? () => draftActions[m[2]](m[1], body) : routes[`POST ${pathname}`] && (() => routes[`POST ${pathname}`](body));
    if (!handler) return send(404, { error: 'Not found' });
    const result = await handler();
    send(200, { state: view(), result: result?.written || result?.open ? result : undefined });
  } catch (err) {
    if (!(err instanceof UserError)) console.error(err);
    send(err.status || 500, { error: err instanceof UserError ? err.message : 'Something went wrong. Details are in the app window.', state: view() });
  }
});

let ticking = false;
async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    await queue.tick();
    const { settings, lastDaily, brand } = store.data, now = new Date();
    const today = now.toLocaleDateString('en-CA'), time = now.toTimeString().slice(0, 5);
    if (settings.daily && brand && lastDaily !== today && time >= settings.dailyAt && !job?.running) {
      store.update((d) => { d.lastDaily = today; }); // once a day, even if it fails
      await generate({});
    }
  } catch (err) { console.error('Background task:', err.message); }
  finally { ticking = false; }
}

server.listen(PORT, '127.0.0.1', () => {
  console.log(`X agent is running: http://localhost:${PORT}`);
  setInterval(tick, 20_000);
});
