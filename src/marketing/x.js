import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UserError } from '../core/claude.js';

/**
 * X through its official API, from a command line, with no server.
 *
 * Sign-in is OAuth 2.0 with PKCE. `mkt x login` prints X's sign-in address. The person signs in there
 * (in Grok Bot's cloud browser, or any browser on the same computer). X then sends the browser to the
 * callback address on 127.0.0.1, where nothing is listening: the page fails to load, and the full address
 * in the address bar is passed to `mkt x login --finish`. The code in it works once, for a few minutes,
 * and only together with the secret kept in x-pending.json on this computer.
 *
 * Tokens are kept in ~/.config/hireanything-mkt (MKT_HOME), readable only by this user, never in the repo.
 */
export const home = () => process.env.MKT_HOME || path.join(os.homedir(), '.config', 'hireanything-mkt');
const api = () => process.env.X_API_BASE || 'https://api.x.com';
const web = () => process.env.X_WEB_BASE || 'https://x.com';
const SCOPES = () => process.env.X_SCOPES || 'tweet.read tweet.write users.read media offline.access';
const f = (name) => path.join(home(), name);
const readJson = (name) => { try { return JSON.parse(fs.readFileSync(f(name), 'utf8')); } catch { return null; } };
function writeJson(name, data) {
  fs.mkdirSync(home(), { recursive: true, mode: 0o700 });
  const tmp = `${f(name)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, f(name));
}
const remove = (name) => fs.rmSync(f(name), { force: true });

/** The X developer app. The Client ID is not a secret, but it is kept out of the public repo. */
export function app() {
  const saved = readJson('x-app.json') || {};
  return {
    clientId: process.env.X_CLIENT_ID || saved.clientId || '',
    redirect: process.env.X_REDIRECT_URI || saved.redirect || 'http://127.0.0.1:4310/x/callback',
    // Only for X apps of the "Web App" type. Given as an environment variable, never saved to a file.
    secret: process.env.X_CLIENT_SECRET || '',
  };
}
export function setup({ clientId, redirect }) {
  if (!clientId || !/^[A-Za-z0-9_-]{10,}$/.test(clientId)) throw new UserError('Give the OAuth 2.0 Client ID from the X developer portal (Keys and tokens).');
  if (redirect && !/^https?:\/\/[^\s]+$/.test(redirect)) throw new UserError('The callback must be a full address, like http://127.0.0.1:4310/x/callback.');
  writeJson('x-app.json', { clientId, ...(redirect && { redirect }) });
  return { saved: true, callback_to_register: app().redirect };
}

export const session = () => readJson('x-token.json');

export function startLogin(now = Date.now()) {
  const a = app();
  if (!a.clientId) throw new UserError('The X app is not set up. Run: mkt x setup --client-id YOUR_CLIENT_ID');
  const verifier = crypto.randomBytes(48).toString('base64url'), state = crypto.randomBytes(24).toString('base64url');
  writeJson('x-pending.json', { state, verifier, redirect: a.redirect, until: now + 15 * 60_000 });
  const q = { response_type: 'code', client_id: a.clientId, redirect_uri: a.redirect, scope: SCOPES(), state, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' };
  return {
    open: `${web()}/i/oauth2/authorize?${new URLSearchParams(q)}`,
    callback: a.redirect,
    expires_in_minutes: 15,
    next: `Open "open" in the browser, sign in to X and press Authorize. The browser then goes to ${a.redirect}?... and shows that the page cannot be reached. That is expected. Copy the whole address from the address bar and run: mkt x login --finish "ADDRESS"`,
  };
}

async function oauth(endpoint, fields) {
  const { clientId, secret } = app();
  const headers = { 'content-type': 'application/x-www-form-urlencoded', ...(secret && { authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString('base64')}` }) };
  let res;
  try { res = await fetch(`${api()}/2/oauth2/${endpoint}`, { method: 'POST', signal: AbortSignal.timeout(30_000), headers, body: new URLSearchParams({ ...fields, client_id: clientId }) }); }
  catch { throw new UserError('No answer from X. Check the internet connection and try again.'); }
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
}
const tokens = (d, now) => ({ access: d.access_token, refresh: d.refresh_token, expires: now + (d.expires_in ?? 7200) * 1000, scope: d.scope || '' });

export async function finishLogin(address, now = Date.now()) {
  const p = readJson('x-pending.json');
  if (!p) throw new UserError('No sign-in is under way. Run mkt x login first.');
  let url;
  try { url = new URL(String(address).trim()); } catch { throw new UserError('That is not a full address. Copy everything from the address bar, starting with http.'); }
  const expected = new URL(p.redirect);
  if (url.origin !== expected.origin || url.pathname !== expected.pathname) throw new UserError(`That address is not the callback ${p.redirect}. Copy the address X sent the browser to after Authorize.`);
  if (p.until < now) { remove('x-pending.json'); throw new UserError('This sign-in is older than 15 minutes. Run mkt x login again.'); }
  if (url.searchParams.get('state') !== p.state) throw new UserError('This address belongs to a different sign-in. Run mkt x login again and use the newest address.');
  if (url.searchParams.get('error') || !url.searchParams.get('code')) { remove('x-pending.json'); throw new UserError('X did not connect: the request was cancelled or refused.'); }
  const r = await oauth('token', { grant_type: 'authorization_code', code: url.searchParams.get('code'), redirect_uri: p.redirect, code_verifier: p.verifier });
  remove('x-pending.json');
  if (!r.ok || !r.data.access_token) {
    const why = r.status === 401 || /client/.test(r.data.error || '') ? 'X does not accept this app. Check the Client ID, and for a "Web App" type app give X_CLIENT_SECRET as a secret.' : `X did not finish the sign-in (error ${r.status}${r.data.error_description ? `: ${r.data.error_description}` : ''}).`;
    throw new UserError(`${why} Run mkt x login again.`);
  }
  const s = { ...tokens(r.data, now), id: '', username: '' };
  if (s.scope && !s.scope.split(' ').includes('tweet.write')) throw new UserError('X did not give permission to post. In the developer portal set App permissions to "Read and write", then run mkt x login again.');
  writeJson('x-token.json', s);
  const me = await call('GET', '/2/users/me').catch(() => null); // needs API credits; the sign-in is good without it
  if (me?.data) writeJson('x-token.json', { ...s, id: me.data.id, username: me.data.username });
  return status();
}

let refreshing = null; // a refresh token works once, so parallel calls share one refresh
async function accessToken(now = Date.now()) {
  const s = session();
  if (!s) throw new UserError('Not signed in to X through the API. Run mkt x login, or post through the browser instead.');
  if (s.expires - now > 120_000) return s.access;
  return refreshing ??= (async () => {
    const r = s.refresh ? await oauth('token', { grant_type: 'refresh_token', refresh_token: s.refresh }) : { status: 400, data: {} };
    if (r.ok && r.data.access_token) { writeJson('x-token.json', { ...s, ...tokens({ refresh_token: s.refresh, ...r.data }, now) }); return r.data.access_token; }
    if (r.status === 400 || r.status === 401) { remove('x-token.json'); throw new UserError('The X sign-in has expired or was revoked. Run mkt x login again.'); }
    throw new UserError(`X could not renew the sign-in (error ${r.status}). Try again in a minute.`);
  })().finally(() => { refreshing = null; });
}

export function status() {
  const a = app(), s = session();
  return {
    app_set_up: !!a.clientId,
    callback: a.redirect,
    signed_in: !!s,
    username: s?.username || null,
    can_upload_media: s ? !s.scope || s.scope.split(' ').some((x) => x === 'media' || x === 'media.write') : null,
    token_file: s ? f('x-token.json') : null,
  };
}

export async function logout() {
  const s = session();
  remove('x-token.json');
  if (s) await oauth('revoke', { token: s.refresh || s.access }).catch(() => {});
  return { signed_in: false };
}

/** `uncertain`: X may have acted on the request, so it must not be repeated automatically. */
async function call(method, pathname, { json, form } = {}) {
  const authorization = `Bearer ${await accessToken()}`; // outside the try: if this fails, nothing was sent
  let res;
  try {
    res = await fetch(api() + pathname, { method, signal: AbortSignal.timeout(120_000), headers: { authorization, ...(json && { 'content-type': 'application/json' }) }, body: json ? JSON.stringify(json) : form });
  } catch { throw Object.assign(new UserError('No answer from X.'), { uncertain: method !== 'GET' }); }
  const data = await res.json().catch(() => null);
  if (res.ok) return data ?? {};
  const detail = data?.detail || data?.errors?.[0]?.detail || data?.errors?.[0]?.message || data?.title || '';
  const hint = { 401: 'X rejected the sign-in. Run mkt x login again.', 402: 'The X developer account is out of API credits.', 403: 'X refused this. Check that the app has "Read and write" permission and the media scope.', 429: 'X rate limit reached. Try later.' }[res.status] || `X answered with error ${res.status}.`;
  throw Object.assign(new UserError(`${hint} ${detail}`.trim()), { status: res.status, uncertain: method !== 'GET' && res.status >= 500 });
}

const TYPES = { '.png': ['image/png', 'tweet_image'], '.jpg': ['image/jpeg', 'tweet_image'], '.jpeg': ['image/jpeg', 'tweet_image'], '.webp': ['image/webp', 'tweet_image'], '.gif': ['image/gif', 'tweet_gif'], '.mp4': ['video/mp4', 'tweet_video'], '.mov': ['video/quicktime', 'tweet_video'] };
export function mediaKind(file) {
  const t = TYPES[path.extname(file).toLowerCase()];
  if (!t) throw new UserError(`X takes PNG, JPG, WEBP, GIF, MP4 or MOV, not ${path.basename(file)}.`);
  return t;
}

/** Chunked upload (initialize, append, finalize, status), the v2 flow X documents for images and video. */
export async function uploadMedia(file, { chunk = 4 * 1024 * 1024, onProgress, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const [type, category] = mediaKind(file);
  const bytes = fs.readFileSync(file);
  if (category === 'tweet_image' && bytes.length > 5 * 1024 * 1024) throw new UserError(`${path.basename(file)} is over X's 5 MB limit for images.`);
  const init = await call('POST', '/2/media/upload/initialize', { json: { media_type: type, total_bytes: bytes.length, media_category: category } });
  const id = init.data?.id;
  if (!id) throw new UserError('X did not start the upload.');
  for (let i = 0, off = 0; off < bytes.length; i++, off += chunk) {
    const form = new FormData();
    form.append('segment_index', String(i));
    form.append('media', new Blob([bytes.subarray(off, off + chunk)], { type }), path.basename(file));
    await call('POST', `/2/media/upload/${id}/append`, { form });
    onProgress?.(`Uploaded ${Math.min(off + chunk, bytes.length)} of ${bytes.length} bytes of ${path.basename(file)}`);
  }
  let info = (await call('POST', `/2/media/upload/${id}/finalize`)).data?.processing_info;
  for (let waited = 0; info && info.state !== 'succeeded'; ) {
    if (info.state === 'failed') throw new UserError(`X could not process ${path.basename(file)}: ${info.error?.message || 'unknown reason'}.`);
    if (waited > 15 * 60) throw new UserError(`X is still processing ${path.basename(file)} after 15 minutes. Try again later.`);
    const wait = Math.max(1, info.check_after_secs ?? 2);
    await sleep(wait * 1000); waited += wait;
    info = (await call('GET', `/2/media/upload?command=STATUS&media_id=${id}`)).data?.processing_info;
  }
  return id;
}

/**
 * Posts the parts in order, each a reply to the one before. The media go on the first post.
 * `done` holds ids already posted, so a thread that stopped half way carries on without repeats.
 */
export async function postThread(parts, { mediaIds = [], done = [], onPosted } = {}) {
  const ids = [...done];
  for (let i = ids.length; i < parts.length; i++) {
    const body = { text: parts[i], ...(i === 0 && mediaIds.length && { media: { media_ids: mediaIds } }), ...(i > 0 && { reply: { in_reply_to_tweet_id: ids[i - 1] } }) };
    const data = await call('POST', '/2/tweets', { json: body });
    if (!data.data?.id) throw Object.assign(new UserError('X did not confirm the post.'), { uncertain: true });
    ids.push(data.data.id);
    onPosted?.([...ids]);
  }
  return ids;
}

export const postUrl = (id) => `${web()}/${session()?.username || 'i'}/status/${id}`;
export const idFromUrl = (url) => String(url || '').match(/\/status(?:es)?\/(\d{1,25})(?!\d)/)?.[1] || null;

/** Live check and public numbers for posts. Returns { id: {...} }; a missing id means X no longer has it. */
export async function lookup(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 100) {
    const r = await call('GET', `/2/tweets?ids=${ids.slice(i, i + 100).join(',')}&tweet.fields=public_metrics,created_at`);
    for (const t of r.data || []) {
      const m = t.public_metrics || {};
      out[t.id] = { created_at: t.created_at, impressions: m.impression_count, likes: m.like_count, comments: m.reply_count, reposts: (m.retweet_count ?? 0) + (m.quote_count ?? 0), saves: m.bookmark_count };
    }
  }
  return out;
}
