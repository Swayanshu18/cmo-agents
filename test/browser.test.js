import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

/** A stand-in for x.com with the same parts the agent uses. */
export function fakeX(mode = () => 'ok') {
  const posts = [];
  const page = (body) => `<!doctype html><meta charset="utf-8"><body>${body}`;
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    let raw = ''; for await (const c of req) raw += c;
    const html = (s, extra) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...extra }); res.end(page(s)); };
    if (u.pathname === '/home') return html('<h1>Home</h1><a data-testid="AppTabBar_Profile_Link" href="/demo_account">Profile</a>');
    if (u.pathname.endsWith('/CreateTweet')) {
      if (mode() === 'silent') return; // never answers
      const { text, replyTo } = JSON.parse(raw);
      const body = mode() === 'refuse' ? { errors: [{ message: 'Whoops! You already said that.' }], data: {} } : { data: { create_tweet: { tweet_results: { result: { rest_id: String(100 + posts.push({ text, replyTo })) } } } } };
      res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(body));
    }
    if (mode() === 'login') { if (u.pathname === '/i/flow/login') return html('Sign in'); res.writeHead(302, { location: '/i/flow/login' }); return res.end(); }
    html(`<div data-testid="tweetTextarea_0" contenteditable style="white-space:pre-wrap"></div><button data-testid="tweetButton">Post</button>
      <script>const q = new URLSearchParams(location.search), box = document.querySelector('div');
      box.textContent = ${mode() === 'altered' ? "'something else'" : "q.get('text')"};
      document.querySelector('button').onclick = () => fetch('/i/api/graphql/abc/CreateTweet', { method: 'POST', body: JSON.stringify({ text: box.textContent, replyTo: q.get('in_reply_to') }) });</script>`);
  });
  return { posts, server, start: () => new Promise((r) => server.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${server.address().port}`))) };
}

const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));

test('the agent posts through its own browser, and only what was approved', { skip: !chrome && 'Chrome is not installed', timeout: 180_000 }, async () => {
  let mode = 'ok';
  const x = fakeX(() => mode), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xb-')), old = { ...process.env };
  Object.assign(process.env, { X_WEB_BASE: await x.start(), CMO_DATA: dir, CMO_HEADLESS: '1', CMO_BROWSER: chrome });
  const { publishInBrowser: publish, browserAccount, signOutBrowser } = await import('../src/agents/x/browser.js');
  try {
    await assert.rejects(publish(['hi']), /Sign in with X first/);
    // Someone who signed in earlier: the cookie is in the profile and the account is remembered.
    const c = await chromium.launchPersistentContext(path.join(dir, 'x-browser'), { executablePath: chrome, headless: true });
    await c.addCookies([{ name: 'auth_token', value: 'test', url: process.env.X_WEB_BASE, expires: Date.now() / 1000 + 86400 }]); await c.close();
    fs.writeFileSync(path.join(dir, 'x-browser.json'), '{"username":"demo_account"}');

    const text = 'Line one & 100% "quoted" 🙂\n\nLine #two'; let seen;
    assert.deepEqual(await publish([text, 'second'], { onPosted: (ids) => { seen = ids; } }), ['101', '102']);
    assert.deepEqual(x.posts, [{ text, replyTo: null }, { text: 'second', replyTo: '101' }]); assert.deepEqual(seen, ['101', '102']);

    // A thread that stopped half way carries on from the last post.
    assert.deepEqual(await publish(['a', 'b'], { done: ['77'] }), ['77', '103']); assert.equal(x.posts[2].replyTo, '77');

    // Two at once take turns.
    assert.deepEqual(await Promise.all([publish(['p']), publish(['q'])]), [['104'], ['105']]);

    mode = 'refuse'; await assert.rejects(publish(['r']), (e) => /already said that/.test(e.message) && !e.uncertain);
    mode = 'altered'; await assert.rejects(publish(['s']), (e) => /different text/.test(e.message) && !e.uncertain);
    assert.equal(x.posts.length, 5);
    mode = 'login'; await assert.rejects(publish(['t']), (e) => /sign in or pass a check/.test(e.message) && !e.uncertain);

    signOutBrowser(); assert.equal(browserAccount(), null); assert.equal(fs.existsSync(path.join(dir, 'x-browser')), false);
  } finally { x.server.closeAllConnections(); x.server.close(); for (const k of Object.keys(process.env)) if (!(k in old)) delete process.env[k]; }
});
