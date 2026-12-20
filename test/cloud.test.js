// The marketing skill with no server: times read back in Asia/Kolkata, X sign-in by pasted address,
// media upload, approval fingerprints, browser tasks, scheduling through `mkt due`, and the CLI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mkt-cloud-'));
Object.assign(process.env, { MKT_OUT: tmp(), MKT_HOME: tmp(), MKT_TZ: 'Asia/Kolkata', X_CLIENT_ID: 'test-client-id-123', X_API_BASE: 'https://api.x.test', X_WEB_BASE: 'https://x.test' });
delete process.env.X_CLIENT_SECRET;
const { parseWhen } = await import('../src/marketing/when.js');
const x = await import('../src/marketing/x.js');
const pub = await import('../src/marketing/publish.js');
const plan = await import('../src/marketing/plan.js');

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** A stand-in for the X API. Records every call. */
function fakeX({ fail } = {}) {
  const calls = []; let n = 100;
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url), key = `${init.method || 'GET'} ${u.pathname}`;
    const body = typeof init.body === 'string' ? (init.headers?.['content-type'] === 'application/json' ? JSON.parse(init.body) : Object.fromEntries(new URLSearchParams(init.body))) : init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : init.body;
    calls.push({ key, body, auth: init.headers?.authorization, query: u.search });
    if (fail?.(key)) throw new TypeError('fetch failed');
    if (key === 'POST /2/oauth2/token') return json({ access_token: `at-${calls.length}`, refresh_token: `rt-${calls.length}`, expires_in: 7200, scope: 'tweet.read tweet.write users.read media offline.access' });
    if (key === 'POST /2/oauth2/revoke') return json({ revoked: true });
    if (key === 'GET /2/users/me') return json({ data: { id: '42', username: 'hireanything' } });
    if (key === 'POST /2/media/upload/initialize') return json({ data: { id: 'm1' } });
    if (key === 'POST /2/media/upload/m1/append') return json({});
    if (key === 'POST /2/media/upload/m1/finalize') return json({ data: { id: 'm1', processing_info: { state: 'pending', check_after_secs: 1 } } });
    if (key === 'GET /2/media/upload') return json({ data: { id: 'm1', processing_info: { state: 'succeeded' } } });
    if (key === 'POST /2/tweets') return json({ data: { id: String(++n), text: body.text } });
    if (key === 'GET /2/tweets') return json({ data: u.searchParams.get('ids').split(',').map((id) => ({ id, created_at: '2026-12-21T04:30:00Z', public_metrics: { impression_count: 900, like_count: 12, reply_count: 2, retweet_count: 3, quote_count: 1, bookmark_count: 4 } })) });
    return json({ title: `unexpected ${key}` }, 404);
  };
  return calls;
}
const NOW = new Date('2026-12-20T10:00:00Z'); // Sunday, 3:30 PM in India

test('times are read in Asia/Kolkata and read back exactly', () => {
  const at = (s) => parseWhen(s, { now: NOW }).iso;
  assert.equal(at('tomorrow at 10 AM'), '2026-12-21T10:00:00+05:30');
  assert.equal(at('publish today at 6 PM'), '2026-12-20T18:00:00+05:30');
  assert.equal(parseWhen('after 30 minutes', { now: NOW }).utc, '2026-12-20T10:30:00.000Z');
  assert.equal(at('Monday at 9 AM'), '2026-12-21T09:00:00+05:30');
  assert.equal(at('next Sunday at 9 AM'), '2026-12-27T09:00:00+05:30');
  assert.equal(at('24 Dec at 7pm'), '2026-12-24T19:00:00+05:30');
  assert.equal(at('6 PM'), '2026-12-20T18:00:00+05:30');
  assert.equal(at('2027-01-02 18:30'), '2027-01-02T18:30:00+05:30');
  assert.match(parseWhen('tomorrow at 10 AM', { now: NOW }).uk, /04:30 GMT|4:30 am GMT/i);
  assert.deepEqual((({ recurring, time, day }) => ({ recurring, time, day }))(parseWhen('every day at 7 PM', { now: NOW })), { recurring: true, time: '19:00', day: 'day' });
  assert.throws(() => parseWhen('today at 9 AM', { now: NOW }), /has passed/);
  assert.throws(() => parseWhen('tomorrow at 5', { now: NOW }), /could not read the time/);
  assert.throws(() => parseWhen('over the next 7 days', { now: NOW }), /its own date/);
  assert.throws(() => parseWhen('whenever', { now: NOW }), /Try: now/);
  assert.equal(parseWhen('tomorrow at 10 AM', { now: NOW, tz: 'Europe/London' }).iso, '2026-12-21T10:00:00+00:00');
});

test('X sign-in works by pasting the callback address: no server listens', async () => {
  const calls = fakeX();
  await assert.rejects(x.finishLogin('http://127.0.0.1:4310/x/callback?code=a&state=b'), /No sign-in is under way/);
  const start = x.startLogin(NOW.getTime());
  const q = new URL(start.open).searchParams;
  assert.equal(q.get('redirect_uri'), 'http://127.0.0.1:4310/x/callback');
  assert.match(q.get('scope'), /tweet\.write.*media.*offline\.access/);
  assert.equal(q.get('code_challenge_method'), 'S256');
  await assert.rejects(x.finishLogin(`https://evil.test/x/callback?code=c&state=${q.get('state')}`, NOW.getTime()), /not the callback/);
  await assert.rejects(x.finishLogin('http://127.0.0.1:4310/x/callback?code=c&state=wrong', NOW.getTime()), /different sign-in/);
  const s = await x.finishLogin(`http://127.0.0.1:4310/x/callback?state=${q.get('state')}&code=good`, NOW.getTime());
  assert.equal(s.signed_in, true); assert.equal(s.username, 'hireanything'); assert.equal(s.can_upload_media, true);
  const exchange = calls.find((c) => c.key === 'POST /2/oauth2/token');
  assert.equal(exchange.body.code, 'good'); assert.ok(exchange.body.code_verifier.length > 40); assert.equal(exchange.auth, undefined, 'a public client sends no secret');
  assert.ok(!fs.existsSync(path.join(process.env.MKT_HOME, 'x-pending.json')), 'the one-time secret is gone');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(process.env.MKT_HOME, 'x-token.json')).mode & 0o777, 0o600);
  await assert.rejects(x.finishLogin(`http://127.0.0.1:4310/x/callback?state=${q.get('state')}&code=again`), /No sign-in is under way/);
});

test('media are uploaded in chunks and a thread is posted as a reply chain, only after approval', async () => {
  const calls = fakeX();
  const img = path.join(process.env.MKT_OUT, 'poster.png'); fs.writeFileSync(img, Buffer.alloc(25, 1));
  assert.equal(await x.uploadMedia(img, { chunk: 10, sleep: async () => {} }), 'm1');
  assert.equal(calls.filter((c) => c.key === 'POST /2/media/upload/m1/append').length, 3);
  assert.deepEqual(calls.find((c) => c.key === 'POST /2/media/upload/initialize').body, { media_type: 'image/png', total_bytes: 25, media_category: 'tweet_image' });
  assert.match(calls.find((c) => c.key === 'GET /2/media/upload').query, /command=STATUS&media_id=m1/);

  assert.throws(() => pub.addDraft({ platform: 'x', text: 'x'.repeat(300) }), /Not saved: 20 characters over/);
  assert.throws(() => pub.addDraft({ platform: 'x', text: 'Hi', assets: ['nope.png'] }), /Media file not found/);
  const { draft } = pub.addDraft({ platform: 'x', text: 'Book the ride home now.\n---\n2/ Zero surge pricing.', assets: [img], campaign: 'NYE' });
  assert.equal(draft.type, 'thread'); assert.deepEqual(draft.parts, ['Book the ride home now.', '2/ Zero surge pricing.']);
  await assert.rejects(pub.publish(draft.id), /not approved/);
  pub.approve(draft.id);
  calls.length = 0;
  const r = await pub.publish(draft.id, { now: new Date('2026-12-21T05:00:00Z') });
  assert.equal(r.route, 'api'); assert.equal(r.url, 'https://x.test/hireanything/status/101');
  const tweets = calls.filter((c) => c.key === 'POST /2/tweets').map((c) => c.body);
  assert.deepEqual(tweets[0], { text: 'Book the ride home now.', media: { media_ids: ['m1'] } });
  assert.deepEqual(tweets[1], { text: '2/ Zero surge pricing.', reply: { in_reply_to_tweet_id: '101' } });
  await assert.rejects(pub.publish(draft.id), /already published/);
  const live = await pub.status(draft.id);
  assert.equal(live.live_on_x, true); assert.equal(live.numbers.reposts, 4);
  const [rec] = await pub.xMetrics([draft.id], plan.addMetrics);
  assert.equal(rec.source, 'X API'); assert.equal(rec.impressions, 900); assert.equal(rec.saves, 4);
});

test('an edit voids the approval, and an unclear answer from X is never retried', async () => {
  fakeX({ fail: (k) => k === 'POST /2/tweets' });
  const { draft } = pub.addDraft({ platform: 'x', text: 'Skip hire, sorted before the January clear-out.' });
  pub.approve(draft.id);
  plan.updateItem(draft.id, { text: 'Skip hire, sorted. Different words.' });
  assert.equal(plan.findItem(draft.id).status, 'draft');
  await assert.rejects(pub.publish(draft.id), /not approved in its current form/);
  pub.approve(draft.id);
  await assert.rejects(pub.publish(draft.id), /No answer from X/);
  assert.equal(plan.findItem(draft.id).status, 'uncertain');
  await assert.rejects(pub.publish(draft.id), /may already be on x/);
});

test('other platforms become exact browser tasks, recorded with their link', async () => {
  const img = path.join(process.env.MKT_OUT, 'poster.png');
  const { draft } = pub.addDraft({ platform: 'instagram', type: 'post', text: 'Four checks before you book a minibus. #MinibusHire #HireAnything', assets: [img] });
  pub.approve(draft.id);
  const t = await pub.publish(draft.id);
  assert.equal(t.route, 'browser'); assert.deepEqual(t.files, [img]); assert.match(t.after, new RegExp(`mkt published ${draft.id} --url`));
  assert.equal(plan.findItem(draft.id).status, 'approved', 'nothing is marked published until the link comes back');
  await assert.rejects(pub.published(draft.id, { url: 'not a link' }), /Give the link/);
  assert.equal((await pub.published(draft.id, { url: 'https://www.instagram.com/p/abc/' })).item.status, 'published');
  assert.equal(pub.hashtagCheck('a #one #two #three #four', 'linkedin').issues[0].code, 'hashtags');
});

test('scheduling reads the time back first, needs approval, and runs from the routine with a heartbeat', async () => {
  fakeX();
  const a = pub.addDraft({ platform: 'x', text: 'New Year minibus, booked this week.' }).draft;
  const b = pub.addDraft({ platform: 'threads', text: 'What is the one thing you always forget to book for New Year?' }).draft;
  const ask = pub.schedule([a.id], { when: 'tomorrow at 10 AM', now: NOW });
  assert.equal(ask.confirm_first, true); assert.equal(ask.plan[0].at, '2026-12-21T10:00:00+05:30');
  assert.equal(ask.then, `mkt schedule ${a.id} --at 2026-12-21T10:00:00+05:30 --confirm`);
  assert.equal(plan.findItem(a.id).status, 'draft', 'the preview saves nothing');
  assert.throws(() => pub.schedule([a.id], { at: '2026-12-21T10:00:00+05:30', confirm: true, now: NOW }), /not approved/);
  pub.approve(a.id); pub.approve(b.id);
  const done = pub.schedule([a.id, b.id], { at: '2026-12-21T10:00:00+05:30,2026-12-21T11:00:00+05:30', confirm: true, now: NOW });
  assert.equal(done.persistent, false); assert.match(done.warning, /Not persistent yet/); assert.equal(done.routine.when, 'every 15 minutes');
  assert.equal(plan.findItem(a.id).status, 'scheduled');

  const early = await pub.due({ now: new Date('2026-12-21T04:00:00Z') });
  assert.equal(early.waiting, 2); assert.equal(early.published.length, 0);
  assert.equal(pub.routineStatus(new Date('2026-12-21T04:10:00Z')).running, true);
  const at10 = await pub.due({ now: new Date('2026-12-21T04:31:00Z') });
  assert.equal(at10.published[0].url, 'https://x.test/hireanything/status/101');
  assert.equal(plan.findItem(a.id).status, 'published');
  const at11 = await pub.due({ now: new Date('2026-12-21T05:31:00Z') });
  assert.equal(at11.browser_tasks[0].platform, 'threads');
  const again = await pub.due({ now: new Date('2026-12-21T05:46:00Z') });
  assert.equal(again.browser_tasks.length, 0); assert.match(again.failed[0].error, /not handed out twice/);

  const c = pub.addDraft({ platform: 'x', text: 'Storage for the January move.' }).draft;
  pub.approve(c.id); pub.schedule([c.id], { at: '2026-12-22T10:00:00+05:30', confirm: true, now: NOW });
  assert.ok((await pub.due({ now: new Date('2026-12-22T20:00:00Z') })).missed.some((m) => m.id === c.id), 'a post many hours late is not sent');
  assert.equal(plan.findItem(c.id).status, 'missed');
});

test('a repeat gives each post its own day', () => {
  const ids = ['Tip one.', 'Tip two.', 'Tip three.'].map((t) => { const d = pub.addDraft({ platform: 'x', text: t }).draft; pub.approve(d.id); return d.id; });
  const r = pub.schedule(ids, { when: 'every day at 7 PM', now: NOW });
  assert.deepEqual(r.plan.map((p) => p.at), ['2026-12-20T19:00:00+05:30', '2026-12-21T19:00:00+05:30', '2026-12-22T19:00:00+05:30']);
  assert.throws(() => pub.schedule(ids.slice(0, 2), { when: 'tomorrow at 9 AM', now: NOW }), /post them together/);
  assert.deepEqual(pub.schedule(ids.slice(0, 2), { when: 'every weekday at 9 AM', now: new Date('2026-12-25T10:00:00Z') }).plan.map((p) => p.at.slice(0, 10)), ['2026-12-28', '2026-12-29']);
});

test('the command line needs no server and no X agent', () => {
  const env = { ...process.env, MKT_OUT: tmp(), MKT_HOME: tmp(), X_AGENT_URL: 'http://127.0.0.1:9/mcp' };
  const run = (...a) => spawnSync(process.execPath, ['bin/mkt.mjs', ...a], { env, encoding: 'utf8' });
  assert.equal(run().status, 0);
  const d = JSON.parse(run('thread', '--platform', 'x', '--part', 'First part.', '--part', 'Second part.').stdout).draft;
  assert.deepEqual(d.parts, ['First part.', 'Second part.']);
  const s = JSON.parse(run('schedule', d.id, 'tomorrow', 'at', '10', 'AM').stdout);
  assert.equal(s.confirm_first, true);
  assert.equal(JSON.parse(run('to-x', d.id).stdout).item.id, d.id);
  assert.equal(JSON.parse(run('drafts').stdout).items.length, 1);
  assert.match(run('publish', d.id).stderr, /not approved/);
  for (const f of ['bin/mkt.mjs', ...fs.readdirSync('src/marketing').map((n) => `src/marketing/${n}`)]) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/modelcontextprotocol|X_AGENT_URL|x-agent\.mjs|\/mcp\b/.test(src), `${f} must not depend on the X agent app`);
  }
});
