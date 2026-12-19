import crypto from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { checkPosts, xLength, findUrls } from '../src/agents/x/checks.js';
import { pick, scoreOf } from '../src/agents/x/agent.js';
import { authHeader, publish } from '../src/agents/x/publish.js';
import { Queue, postCost } from '../src/agents/x/queue.js';
import { Store } from '../src/core/store.js';
import { cleanUrl, htmlToText, keyLinks } from '../src/core/site.js';
import { verifyFacts } from '../src/core/brand.js';

const codes = (posts, o) => checkPosts(posts, o).map((c) => `${c.level}:${c.code}`);

test('length follows X rules', () => {
  assert.equal(xLength('hello'), 5);
  assert.equal(xLength('नमस्ते'), [...'नमस्ते'].length);
  assert.equal(xLength('日本'), 4);
  assert.equal(xLength('👨‍👩‍👧'), 2);
  assert.equal(xLength('🇮🇳 ok'), 5);
  assert.equal(xLength('see https://example.com/a/very/long/path?x=1'), 27);
  assert.equal(xLength('see okara.ai now'), 31);
  assert.deepEqual(findUrls('Try https://a.com/b. Mail me@b.com'), ['https://a.com/b']);
});

test('checks stop long posts and flag unproven numbers', () => {
  assert.ok(codes(['a'.repeat(281)]).includes('block:length'));
  assert.ok(!codes(['a'.repeat(281)], { premium: true }).includes('block:length'));
  assert.ok(codes([]).includes('block:empty'));
  assert.ok(codes(['We cut churn by 30%']).includes('warn:number'));
  assert.ok(!codes(['We cut churn by 30%'], { known: 'churn fell 30% in Q2' }).includes('warn:number'));
  assert.ok(!codes(['Used by 150K teams'], { known: 'Trusted by 150,000+ businesses' }).includes('warn:number'));
  assert.ok(!codes(['2/ Do these 3 things first']).includes('warn:number'));
  assert.ok(codes(['Read it at example.com/x']).includes('warn:link'));
  assert.ok(codes(["It's not a tool, it's a teammate"]).includes('warn:tell'));
  assert.ok(codes(['Talk to five customers before you write any code'], { recent: ['Talk to five customers before you write any code at all'] }).includes('warn:repeat'));
  assert.deepEqual(codes(['Ship the boring fix first.\nYour users noticed it months ago.']), []);
});

test('scoring rewards sharing and punishes annoying posts; picks vary', () => {
  const r = (o) => ({ stop: 5, share: 5, reply: 5, quote: 5, follow: 5, like: 5, annoy: 0, ...o });
  assert.ok(scoreOf(r({ share: 9 })) > scoreOf(r({ like: 9 })));
  assert.ok(scoreOf(r({ annoy: 8 })) < scoreOf(r({})));
  const c = (id, score, format) => ({ id, score, format, pillar: 'p' });
  assert.deepEqual(pick([c(1, 80, 'take'), c(2, 78, 'take'), c(3, 75, 'list')], 2).map((x) => x.id), [1, 3]);
});

test("request signing matches X's published example", () => {
  const keys = ['xvz1evFS4wEEPTGEFPHBog', 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw', '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb', 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE'];
  const header = authHeader('POST', 'https://api.twitter.com/1.1/statuses/update.json?include_entities=true', {
    keys, nonce: 'kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg', timestamp: 1318622958, extra: { status: 'Hello Ladies + Gentlemen, a signed OAuth request!' } });
  assert.equal(decodeURIComponent(header.match(/oauth_signature="([^"]+)"/)[1]), 'hCtSmYh+iHYCEqBWrE7C7hYmtUk=');
});

function setup(publisher, now = () => 1_000_000) {
  const store = new Store(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cmo-')), 's.json'), {
    brand: { one_liner: '', facts: [] }, settings: { premium: false }, drafts: [] });
  const q = new Queue(store, { publish: publisher, connected: () => true, now });
  const [d] = q.add([{ format: 'take', pillar: 'p', posts: ['one', 'two'], checks: [] }]);
  return { store, q, id: d.id, status: () => store.data.drafts[0].status };
}

test('nothing posts without approval, and an edit cancels it', async () => {
  let sent = 0; const { q, id, status } = setup(async () => { sent++; });
  await assert.rejects(q.post(id), /is draft/);
  q.approve(id); q.edit(id, ['changed']);
  assert.equal(status(), 'draft');
  await assert.rejects(q.post(id), /is draft/);
  assert.equal(sent, 0);
});

test('text changed behind the approval is refused', async () => {
  let sent = 0; const { q, id, store } = setup(async () => { sent++; });
  q.approve(id); store.update((d) => { d.drafts[0].posts = ['tampered']; });
  await assert.rejects(q.post(id), /Approve it again/);
  assert.equal(sent, 0);
});

test('a double click posts once', async () => {
  let sent = 0; const { q, id, status } = setup(async () => { sent++; await new Promise((r) => setTimeout(r, 20)); });
  q.approve(id);
  const r = await Promise.allSettled([q.post(id), q.post(id)]);
  assert.deepEqual(r.map((x) => x.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(sent, 1); assert.equal(status(), 'posted');
});

test('an unclear answer from X is never retried', async () => {
  const { q, id, status } = setup(async () => { throw Object.assign(new Error('No answer.'), { uncertain: true }); });
  q.approve(id);
  await assert.rejects(q.post(id)); assert.equal(status(), 'check');
  await assert.rejects(q.post(id), /is check/);
  q.markNotPosted(id); assert.equal(status(), 'approved');
});

test('a crash while posting becomes "check" on restart', () => {
  const { q, id, store, status } = setup(async () => {});
  q.approve(id); store.update((d) => { d.drafts[0].status = 'posting'; });
  q.recover(); assert.equal(status(), 'check');
});

test('a half-posted thread resumes and its text is locked', async () => {
  const calls = []; let fail = true;
  const { q, id, status } = setup(async (posts, { done, onPosted }) => {
    calls.push(done.length);
    if (fail) { onPosted(['id1']); throw new Error('rate limit'); }
    onPosted(['id1', 'id2']);
  });
  q.approve(id); await assert.rejects(q.post(id));
  assert.throws(() => q.edit(id, ['x']), /locked/);
  fail = false; await q.post(id);
  assert.deepEqual(calls, [0, 1]); assert.equal(status(), 'posted');
});

test('the schedule posts on time and skips what is over an hour late', async () => {
  let t = 1_000_000, sent = 0; const { q, id, status, store } = setup(async () => { sent++; }, () => t);
  q.approve(id); q.schedule(id, t + 60_000);
  await q.tick(); assert.equal(sent, 0);
  t += 2 * 3_600_000; await q.tick();
  assert.equal(sent, 0); assert.equal(status(), 'approved'); assert.match(store.data.drafts[0].error, /Missed/);
  q.schedule(id, t + 60_000); t += 61_000; await q.tick();
  assert.equal(sent, 1); assert.equal(status(), 'posted');
});

test('threads are sent as a reply chain through the X API', async () => {
  const bodies = [];
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    assert.match(req.headers.authorization, /^OAuth .*oauth_signature=/);
    bodies.push(JSON.parse(raw)); res.writeHead(201, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data: { id: String(bodies.length) } }));
  }).listen(0);
  await new Promise((r) => server.once('listening', r));
  Object.assign(process.env, { X_API_BASE: `http://127.0.0.1:${server.address().port}`, X_API_KEY: 'a', X_API_SECRET: 'b', X_ACCESS_TOKEN: 'c', X_ACCESS_SECRET: 'd' });
  assert.deepEqual(await publish(['first', 'second']), ['1', '2']);
  assert.deepEqual(bodies, [{ text: 'first' }, { text: 'second', reply: { in_reply_to_tweet_id: '1' } }]);
  server.close();
});

test('cost reflects links', () => assert.equal(postCost(['hi', 'see https://a.com']).toFixed(3), '0.215'));

test('website reading', () => {
  for (const bad of ['http://localhost:3000', '127.0.0.1', 'http://[::1]/', 'file:///etc/passwd', 'http://169.254.169.254/', 'router.local']) assert.throws(() => cleanUrl(bad), undefined, bad);
  assert.equal(cleanUrl('okara.ai').href, 'https://okara.ai/');
  const p = htmlToText('<head><title>A &amp; B</title><meta name="description" content="It\'s good"></head><body><script>bad()</script><p>Hello&nbsp;there</p><p>Hello there</p></body>');
  assert.deepEqual(p, { title: 'A & B', description: "It's good", text: 'Hello there' });
  const links = keyLinks({ url: 'https://a.com/', html: '<a href="/blog/1"><a href="/blog/2"><a href="/pricing"><a href="https://b.com/pricing"><a href="/about#x"><a href="/about">' });
  assert.deepEqual(links, ['https://a.com/blog/1', 'https://a.com/pricing', 'https://a.com/about', 'https://a.com/blog/2']);
});

test('facts without a matching quote are dropped', () => {
  const pages = [{ title: '', description: '', text: 'Trusted by 150,000+ businesses.\nIt’s $129 a month' }];
  const r = verifyFacts([{ claim: 'a', quote: "it's $129 a month" }, { claim: 'b', quote: 'Loved by NASA' }], pages);
  assert.deepEqual([r.kept.length, r.dropped], [1, 1]);
});

test('a key in .env beats a machine key, and Gemini answers through its own API', async () => {
  const { loadEnv } = await import('../src/core/env.js');
  const { ask, provider } = await import('../src/core/llm.js');
  const { z } = await import('zod');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'env-')), '.env');
  const write = (t) => { fs.writeFileSync(file, t); loadEnv(file); };
  let reply, seen = [];
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    seen.push({ url: req.url, key: req.headers['x-goog-api-key'], body: JSON.parse(raw) });
    const [status, body] = Array.isArray(reply[0]) ? reply.shift() : reply;
    res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body));
  }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const good = [200, { model: 'gemini-4-hydrogen', status: 'completed', usage: { total_input_tokens: 1000, total_output_tokens: 100, total_thought_tokens: 100, total_cached_tokens: 0 },
    steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: '{"a":' }, { type: 'text', text: '"hi"}' }] }] }];
  const env = `GEMINI_API_KEY= "g-key" \nGEMINI_RETRY_MS=1\nGEMINI_API_BASE=http://127.0.0.1:${server.address().port}\n`;

  process.env.ANTHROPIC_API_KEY ??= 'stale-machine-key';
  write(env); assert.equal(provider(), 'gemini');
  write(`${env}ANTHROPIC_API_KEY=c-key\n`); assert.equal(provider(), 'claude');
  write(`${env}ANTHROPIC_API_KEY=c-key\nCMO_AI=gemini\n`); assert.equal(provider(), 'gemini');

  const { askGemini } = await import('../src/core/gemini.js');
  const q = { system: 's', prompt: 'p', schema: z.object({ a: z.string() }), effort: 'high' };
  let cost; reply = [[503, {}], good];
  assert.deepEqual(await askGemini({ ...q, onCost: (c) => { cost = c; } }), { a: 'hi' });
  assert.equal(seen.length, 2); assert.equal(cost.toFixed(4), '0.0030');
  assert.equal(seen[1].url, '/v1beta/interactions'); assert.equal(seen[1].key, 'g-key');
  assert.equal(seen[1].body.store, false); assert.equal(seen[1].body.generation_config.thinking_level, 'high');
  assert.equal(seen[1].body.response_format.schema.properties.a.type, 'string');

  reply = [400, [{ error: { message: 'API key not valid.', details: [{ reason: 'API_KEY_INVALID' }] } }]];
  await assert.rejects(askGemini(q), /rejected the API key/);
  reply = [429, { error: { message: 'quota' } }]; await assert.rejects(askGemini(q), /limit/);
  reply = [200, { ...good[1], status: 'incomplete' }]; await assert.rejects(askGemini(q), /cut off/);
  server.close(); assert.equal(typeof ask, 'function');
});

test('undo puts back the text from before a rewrite, once', async () => {
  const { Queue } = await import('../src/agents/x/queue.js');
  const data = { brand: { name: 'A', one_liner: '', audience: '', difference: '', facts: [], pillars: [] }, settings: {}, drafts: [{ id: 'a', status: 'draft', posts: ['new text'], original: ['new text'], score: null, review: null, xIds: [], checks: [], before: { posts: ['old text'], original: ['old text'], score: 40, review: { fix: 'x' } } }] };
  const q = new Queue({ data, update: (fn) => fn(data) }, { publish() {}, connected: () => false });
  q.undo('a');
  assert.deepEqual(data.drafts[0].posts, ['old text']); assert.equal(data.drafts[0].score, 40);
  assert.throws(() => q.undo('a'), /no earlier text/);
});

test('saveEnv changes only its own lines', async () => {
  const { loadEnv, saveEnv } = await import('../src/core/env.js');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'keys-')), '.env');
  fs.writeFileSync(file, '# note\r\nGEMINI_API_KEY=keep-me\r\nX_CLIENT_ID=\r\nPORT=4310\r\n'); loadEnv(file);
  saveEnv({ X_CLIENT_ID: 'a$&b', X_CLIENT_SECRET: 'sec' }, file);
  assert.match(fs.readFileSync(file, 'utf8'), /^# note\r?\nGEMINI_API_KEY=keep-me\r?\nX_CLIENT_ID=a\$&b\r?\nPORT=4310\r?\nX_CLIENT_SECRET=sec\r?\n$/);
  assert.equal(process.env.X_CLIENT_ID, 'a$&b');
  fs.writeFileSync(file, ''); loadEnv(file);
});

test('Sign in with X: connects, renews once, posts as the user, and ends cleanly', async () => {
  const login = await import('../src/agents/x/login.js');
  const { connected, publish } = await import('../src/agents/x/publish.js');
  const old = { ...process.env }, seen = [];
  let tokenReply = [200, { access_token: 'A1', refresh_token: 'R1', expires_in: 7200, scope: 'tweet.read tweet.write users.read offline.access' }];
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    seen.push({ url: req.url, auth: req.headers.authorization, raw });
    const [status, body] = req.url === '/2/oauth2/token' ? tokenReply : req.url === '/2/users/me' ? [200, { data: { id: '7', username: 'me' } }] : [201, { data: { id: '99' } }];
    res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body));
  }).listen(0);
  await new Promise((r) => server.once('listening', r));
  for (const k of ['X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_SECRET']) delete process.env[k];
  Object.assign(process.env, { X_API_BASE: `http://127.0.0.1:${server.address().port}`, CMO_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'login-')), X_CLIENT_ID: 'cid', X_CLIENT_SECRET: 'sec', PORT: '4310' });
  try {
    assert.equal(connected(), false);
    await assert.rejects(publish(['hi']), (e) => /Sign in with X first/.test(e.message) && !e.uncertain);

    const url = new URL(login.startLogin()), q = url.searchParams;
    assert.equal(url.origin + url.pathname, 'https://x.com/i/oauth2/authorize');
    assert.equal(q.get('redirect_uri'), 'http://127.0.0.1:4310/x/callback'); assert.equal(q.get('code_challenge_method'), 'S256');
    await assert.rejects(login.finishLogin(new URLSearchParams({ state: 'forged', code: 'c' })), /not started here/);
    assert.equal(seen.length, 0);
    await login.finishLogin(new URLSearchParams({ state: q.get('state'), code: 'c' }));
    const sent = new URLSearchParams(seen[0].raw);
    assert.equal(crypto.createHash('sha256').update(sent.get('code_verifier')).digest('base64url'), q.get('code_challenge'));
    assert.equal(seen[0].auth, `Basic ${Buffer.from('cid:sec').toString('base64')}`);
    assert.equal(connected(), true); assert.equal(login.session().username, 'me');
    await assert.rejects(login.finishLogin(new URLSearchParams({ state: q.get('state'), code: 'c' })), /not started here/);

    seen.length = 0; await publish(['hi']);
    assert.deepEqual(seen.map((s) => [s.url, s.auth]), [['/2/tweets', 'Bearer A1']]);

    seen.length = 0; tokenReply = [200, { access_token: 'A2', refresh_token: 'R2', expires_in: 7200 }];
    const later = Date.now() + 7200_000;
    assert.deepEqual(await Promise.all([login.accessToken(later), login.accessToken(later)]), ['A2', 'A2']);
    assert.equal(seen.length, 1); assert.match(seen[0].raw, /refresh_token=R1/);
    assert.equal(login.session().refresh, 'R2'); assert.equal(login.session().username, 'me');

    tokenReply = [503, {}]; await assert.rejects(login.accessToken(later + 7200_000), /Try again/); assert.equal(connected(), true);
    tokenReply = [400, { error: 'invalid_request' }]; await assert.rejects(login.accessToken(later + 7200_000), /signed out of X/); assert.equal(connected(), false);
  } finally { server.close(); for (const k of Object.keys(process.env)) if (!(k in old)) delete process.env[k]; Object.assign(process.env, old); }
});
