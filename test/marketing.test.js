import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mkt-test-'));
process.env.MKT_OUT = tmp();
const { parseFeed, relevance, readTrends } = await import('../src/marketing/trends.js');
const { imagineImage, imagineVideo } = await import('../src/marketing/imagine.js');
const plan = await import('../src/marketing/plan.js');

const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });

test('trends: feeds are read with their source and time, a failed feed is reported, and fit is scored', async () => {
  const rss = '<rss><channel><item><title>Minibus hire prices jump for New Year&#39;s Eve</title><link>https://n.test/1</link><pubDate>Sat, 19 Dec 2026 09:00:00 GMT</pubDate><description>Coach firms busy</description></item><item><title>Minibus hire prices jump for New Year&#39;s Eve</title><link>https://n.test/1</link></item><item><title>Football result</title></item></channel></rss>';
  assert.equal(parseFeed(rss, 'rss')[0].title, "Minibus hire prices jump for New Year's Eve");
  assert.equal(relevance({ title: 'Football result' }).fit, 'none');
  assert.equal(relevance({ title: 'Skip hire and storage for your January move' }).fit, 'high');
  const fetchImpl = async (url) => (url.includes('ok') ? new Response(rss) : json({}, 503));
  const r = await readTrends({ feeds: [{ id: 'ok', name: 'OK', url: 'https://ok.test', kind: 'rss' }, { id: 'down', name: 'Down', url: 'https://down.test', kind: 'rss' }], fetchImpl, now: new Date('2026-12-20T10:00:00Z') });
  assert.equal(r.read_at, '2026-12-20T10:00:00.000Z');
  assert.deepEqual(r.sources.map((s) => [s.id, s.ok]), [['ok', true], ['down', false]]);
  assert.equal(r.items.length, 2, 'the repeated story is kept once');
  assert.equal(r.items[0].source, 'ok');
  assert.ok(r.items[0].score > r.items[1].score);
});

test('Grok Imagine: images and clips are downloaded, failures explain themselves, and no key means no call', async () => {
  const dir = tmp();
  delete process.env.XAI_API_KEY;
  await assert.rejects(imagineImage({ prompt: 'x', out: path.join(dir, 'a.png') }), /XAI_API_KEY/);
  process.env.XAI_API_KEY = 'test-key';
  process.env.XAI_IMAGINE_BASE = 'https://api.test/v1';
  const calls = [];
  let polls = 0;
  const fetchImpl = async (url, init = {}) => {
    calls.push([init.method ?? 'GET', url, init.body && JSON.parse(init.body)]);
    if (url.startsWith('https://files.test/')) return new Response(Buffer.from('media:' + url));
    assert.equal(init.headers.authorization, 'Bearer test-key');
    if (url.endsWith('/images/generations')) return json({ data: [{ url: 'https://files.test/i.png', respect_moderation: true }] });
    if (url.endsWith('/videos/generations')) return JSON.parse(init.body).prompt === 'bad' ? json({ error: 'nope' }, 401) : json({ request_id: 'r1' });
    if (url.endsWith('/videos/r1')) return json(++polls < 2 ? { status: 'pending' } : { status: 'done', video: { url: 'https://files.test/v.mp4', duration: 5, respect_moderation: true }, model: 'grok-imagine-video-1.5' });
    return json({}, 404);
  };
  const img = await imagineImage({ prompt: 'a skip on a driveway', ratio: '9:16', out: path.join(dir, 'a.png'), fetchImpl });
  assert.equal(fs.readFileSync(img.files[0], 'utf8'), 'media:https://files.test/i.png');
  assert.deepEqual(calls[0][2], { model: 'grok-imagine-image-2.0', prompt: 'a skip on a driveway', n: 1, aspect_ratio: '9:16', resolution: '1k' });
  const vid = await imagineVideo({ prompt: 'a minibus at night', duration: 5, out: path.join(dir, 'v.mp4'), fetchImpl, pollMs: 1 });
  assert.equal(vid.seconds, 5); assert.equal(polls, 2);
  assert.equal(fs.readFileSync(vid.file, 'utf8'), 'media:https://files.test/v.mp4');
  await assert.rejects(imagineVideo({ prompt: 'bad', out: path.join(dir, 'b.mp4'), fetchImpl }), /refused the API key/);
  await assert.rejects(imagineImage({ prompt: 'x', ratio: '7:3', out: path.join(dir, 'c.png'), fetchImpl }), /Ratio must be/);
  const failed = async (url) => (url.endsWith('/videos/generations') ? json({ request_id: 'r2' }) : json({ status: 'failed', error: { code: 'invalid_argument', message: 'blocked' } }));
  await assert.rejects(imagineVideo({ prompt: 'x', out: path.join(dir, 'd.mp4'), fetchImpl: failed, pollMs: 1 }), /invalid_argument.*Change the prompt/);
  delete process.env.XAI_API_KEY;
});

test('calendar and numbers: dates need an offset, published needs a link, numbers need a source', () => {
  assert.throws(() => plan.addItems({ date: '2026-12-21T12:00:00', platform: 'x', type: 'post', title: 't' }), /UTC offset/);
  assert.throws(() => plan.addItems({ date: '2026-12-21T12:00:00Z', platform: 'myspace', type: 'post', title: 't' }), /platform/);
  const [a, b] = plan.addItems([
    { date: '2026-12-22T18:00:00+00:00', platform: 'instagram', type: 'reel', title: 'Reel', hook: 'The party is booked' },
    { date: '2026-12-21T12:30:00+00:00', platform: 'x', type: 'post', title: 'Post', text: 'Hello' },
  ]);
  assert.deepEqual(plan.listItems().map((x) => x.id), [b.id, a.id], 'kept in date order');
  assert.equal(plan.listItems({ platform: 'x' }).length, 1);
  assert.throws(() => plan.updateItem(a.id, { status: 'published' }), /link/);
  assert.equal(plan.updateItem(a.id, { status: 'published', url: 'https://instagram.com/p/1' }).status, 'published');
  assert.throws(() => plan.addMetrics(a.id, { likes: 5 }), /where the numbers come from/);
  assert.throws(() => plan.addMetrics(a.id, { likes: 'lots' }, 'Insights'), /must be a number/);
  plan.addMetrics(a.id, { views: 1000, likes: 50, saves: 10 }, 'Instagram Insights');
  plan.addMetrics(b.id, { impressions: 400, likes: 4 }, 'X API');
  const r = plan.report();
  assert.equal(r.measured_posts, 2);
  assert.match(r.note, /too few/);
  assert.equal(r.best_hooks[0].hook, 'The party is booked');
  assert.equal(r.by_platform[0].platform, 'instagram');
});

const chrome = (() => { try { return !!(spawnSync(process.execPath, ['-e', "import('./src/agents/x/browser.js').then(m=>m.findBrowser())"]).status === 0); } catch { return false; } })();
const ffmpeg = spawnSync(process.env.CMO_FFMPEG || 'ffmpeg', ['-version']).status === 0;

test('posters and video are drawn with the exact words, logo and size', { skip: !chrome && 'needs Chrome or Edge', timeout: 180_000 }, async () => {
  const { renderPoster, renderVideo } = await import('../src/marketing/render.js');
  const dir = tmp();
  await assert.rejects(renderPoster({ headline: '', out: 'x.png' }, dir), /headline/);
  await assert.rejects(renderPoster({ headline: 'Hi', photo: 'photos/nope.jpg', out: 'x.png' }, dir), /File not found/);
  const p = await renderPoster({ template: 'photo', size: 'portrait', photo: 'photos/live-performance.jpg', headline: 'Booked the party. *Forgot the ride home?*', cta: 'Book', out: 'p.png' }, dir);
  const png = fs.readFileSync(p.out);
  assert.equal(png.readUInt32BE(16), 1080); assert.equal(png.readUInt32BE(20), 1350); // PNG header width and height
  if (!ffmpeg) return;
  const v = await renderVideo({ size: 'square', fps: 12, scenes: [{ template: 'bold', headline: 'One', duration: 1, say: 'First line' }, { template: 'end', headline: 'Two', cta: 'Go', duration: 1 }], out: 'v.mp4' }, dir);
  assert.equal(v.frames, 24);
  assert.ok(fs.statSync(v.out).size > 1000);
  assert.match(fs.readFileSync(v.subtitles, 'utf8'), /00:00:00,000 --> 00:00:01,000\nFirst line\n\n2\n00:00:01,000 --> 00:00:02,000\nTwo/);
});
