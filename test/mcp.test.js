import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const brand = { name: 'Acme', one_liner: 'Bike repair at home', audience: 'Commuters', difference: 'Same day', facts: [{ claim: 'Repairs start at £20', quote: 'Repairs start at £20', url: 'https://acme.test' }],
  pillars: [{ name: 'Fix it yourself', share: 100, why: 'Tips', ideas: ['How to fix a flat'] }], voice: { summary: 'Plain', do: [], avoid: [] }, unknowns: [] };
const draft = (id, posts) => ({ id, status: 'draft', createdAt: 1, format: 'tip', pillar: 'Fix it yourself', posts, original: posts, checks: [], score: 40, xIds: [] });

test('the agent works as a connector, with the same rules as the app', { timeout: 60_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-')), port = 4400 + Math.floor(Math.random() * 500);
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ brand, site: 'https://acme.test', drafts: [draft('a', ['Check tyre pressure weekly.']), draft('b', ['One', 'Two'])] }));
  const env = { ...process.env, PORT: String(port), CMO_DATA: dir, CMO_ENV: path.join(dir, 'none.env'), X_API_BASE: 'http://127.0.0.1:9', GEMINI_API_KEY: 'unused', CMO_AI: 'gemini' };
  for (const k of ['X_CLIENT_ID', 'X_CLIENT_SECRET']) delete env[k];
  const app = spawn(process.execPath, ['src/server.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => app.stdout.on('data', (d) => /running/.test(d) && r()));
  const url = `http://127.0.0.1:${port}/mcp`, client = new Client({ name: 'test', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(url)));
    const call = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }); return { error: r.isError, data: r.isError ? r.content[0].text : JSON.parse(r.content[0].text) }; };

    const { tools } = await client.listTools(), by = Object.fromEntries(tools.map((t) => [t.name, t]));
    assert.deepEqual(Object.keys(by).sort(), ['add_draft', 'add_fact', 'approve_post', 'edit_post', 'get_overview', 'list_posts', 'post_now', 'rewrite_post', 'schedule_post', 'skip_post', 'write_posts']);
    for (const t of ['approve_post', 'post_now', 'schedule_post']) assert.equal(by[t].annotations.destructiveHint, true, t);
    assert.equal(by.list_posts.annotations.readOnlyHint, true);

    const o = (await call('get_overview')).data;
    assert.equal(o.business, 'Acme'); assert.deepEqual(o.posts.draft, 2); assert.equal(o.x.connected, false); assert.deepEqual(o.topics[0].unused_ideas, ['How to fix a flat']);
    assert.deepEqual((await call('list_posts')).data.posts.map((p) => p.id), ['a', 'b']);

    assert.match((await call('post_now', { id: 'a' })).data, /Sign in with X first/); // nothing can go out yet
    assert.equal((await call('approve_post', { id: 'a' })).data.status, 'approved');
    assert.match((await call('post_now', { id: 'a' })).data, /Sign in with X first|not connected/);
    assert.match((await call('schedule_post', { id: 'a', when: '2030-01-01T09:00:00' })).data, /UTC offset/);
    assert.equal((await call('edit_post', { id: 'a', posts: ['New text'] })).data.status, 'draft'); // an edit cancels the approval
    assert.equal((await call('skip_post', { id: 'b' })).data.status, 'skipped');
    assert.equal((await call('add_fact', { fact: 'Open on Sundays' })).data.facts, 2);
    assert.match((await call('approve_post', { id: 'nope' })).data, /no longer exists/);

    // Text written elsewhere becomes a checked draft; an over-long post is refused.
    const added = (await call('add_draft', { posts: ['Repairs start at £20. Book a home visit.'], topic: 'Spring' })).data;
    assert.equal(added.status, 'draft'); assert.equal(added.topic, 'Spring');
    assert.match((await call('add_draft', { posts: ['x'.repeat(400)] })).data, /Not added/);

    // A campaign's X post goes to the X agent as a draft through mkt to-x.
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mkt-'));
    fs.writeFileSync(path.join(out, 'calendar.json'), JSON.stringify({ items: [{ id: 'c1', date: '2030-01-01T09:00:00Z', platform: 'x', type: 'thread', title: 'T', text: 'First\n---\nSecond', status: 'approved' }] }));
    const toX = spawnSync(process.execPath, ['bin/mkt.mjs', 'to-x', 'c1'], { env: { ...process.env, X_AGENT_URL: url, MKT_OUT: out }, encoding: 'utf8' });
    assert.equal(toX.status, 0, toX.stderr);
    assert.deepEqual(JSON.parse(toX.stdout).x_agent_draft.posts, ['First', 'Second']);
    assert.match(JSON.parse(fs.readFileSync(path.join(out, 'calendar.json'), 'utf8')).items[0].notes, /In the X agent as draft/);

    // The command line goes through the same connector.
    const cli = await new Promise((resolve) => { const p = spawn(process.execPath, ['bin/x-agent.mjs', 'list', 'all'], { env: { ...process.env, X_AGENT_URL: url } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.on('close', () => resolve(JSON.parse(o))); });
    assert.equal(cli.total, 4);

    // The web app sees the same posts.
    const state = await (await fetch(`http://127.0.0.1:${port}/api/state`)).json();
    assert.deepEqual(state.drafts.slice(-2).map((d) => [d.id, d.status, d.posts[0]]), [['a', 'draft', 'New text'], ['b', 'rejected', 'One']]);

    // Another website open in a browser cannot use it.
    const r = await fetch(url, { method: 'POST', headers: { origin: 'https://evil.test', 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' });
    assert.equal(r.status, 403);
  } finally { await client.close().catch(() => {}); app.kill(); }
});

test('the x-agent command shows help and explains when the app is not running', async () => {
  const run = (args, env = {}) => new Promise((resolve) => {
    const p = spawn(process.execPath, ['bin/x-agent.mjs', ...args], { env: { ...process.env, ...env } });
    let out = '', err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => resolve({ code, out, err }));
  });
  assert.match((await run([])).out, /x-agent overview/);
  const missing = await run(['approve']); assert.equal(missing.code, 2); assert.match(missing.err, /Missing the post ID/);
  const down = await run(['overview'], { X_AGENT_URL: 'http://127.0.0.1:9/mcp' }); assert.equal(down.code, 3); assert.match(down.err, /not running/);
});
