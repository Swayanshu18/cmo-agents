import crypto from 'node:crypto';
import { UserError } from '../../core/claude.js';
import { accessToken, session } from './login.js';

const KEYS = ['X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_SECRET'];
/** X apps made before OAuth 1.0a was closed can still use four keys in .env. X ends that on March 31, 2027. */
const oldKeys = () => KEYS.every((k) => process.env[k]);
export const connected = () => !!session() || oldKeys();
const base = () => process.env.X_API_BASE || 'https://api.x.com';
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** OAuth 1.0a. Query parameters are signed, JSON bodies are not. */
export function authHeader(method, href, { nonce = crypto.randomBytes(16).toString('hex'), timestamp = Math.floor(Date.now() / 1000), keys = KEYS.map((k) => process.env[k]), extra = {} } = {}) {
  const [key, secret, token, tokenSecret] = keys;
  const url = new URL(href);
  const oauth = { oauth_consumer_key: key, oauth_nonce: nonce, oauth_signature_method: 'HMAC-SHA1', oauth_timestamp: String(timestamp), oauth_token: token, oauth_version: '1.0' };
  const params = [...url.searchParams, ...Object.entries(extra), ...Object.entries(oauth)].map(([k, v]) => [enc(k), enc(v)])
    .sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : 1)).map((p) => p.join('=')).join('&');
  const signature = crypto.createHmac('sha1', `${enc(secret)}&${enc(tokenSecret)}`)
    .update([method.toUpperCase(), enc(url.origin + url.pathname), enc(params)].join('&')).digest('base64');
  return 'OAuth ' + Object.entries({ ...oauth, oauth_signature: signature }).map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(', ');
}

/** `uncertain` means X may have acted on the request, so it must not be repeated. */
async function call(method, pathname, body) {
  const url = base() + pathname;
  // Outside the try below: if this fails, nothing was sent.
  const authorization = !session() && oldKeys() ? authHeader(method, url) : `Bearer ${await accessToken()}`;
  let res;
  try {
    res = await fetch(url, { method, signal: AbortSignal.timeout(30_000), headers: { authorization, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
  } catch { throw Object.assign(new UserError('No answer from X.', 502), { uncertain: true }); }
  const data = await res.json().catch(() => null);
  if (res.ok && data) return data;
  const detail = data?.detail || data?.errors?.[0]?.detail || data?.errors?.[0]?.message || data?.title || '';
  const hint = { 401: 'X rejected the sign-in. Sign out of X in Settings, then sign in again.', 402: 'The X account is out of API credits.', 403: 'X refused this post. Check that the app has Read and write permission.', 429: 'X rate limit reached.' }[res.status] || `X answered with error ${res.status}.`;
  throw Object.assign(new UserError(`${hint} ${detail}`.trim(), 502), { uncertain: res.ok || res.status >= 500 });
}

/** Posts in order. `done` holds ids already posted, so a thread can resume. */
export async function publish(posts, { done = [], onPosted } = {}) {
  const ids = [...done];
  for (let i = ids.length; i < posts.length; i++) {
    const data = await call('POST', '/2/tweets', { text: posts[i], ...(i > 0 && { reply: { in_reply_to_tweet_id: ids[i - 1] } }) });
    if (!data.data?.id) throw Object.assign(new UserError('X did not confirm the post.', 502), { uncertain: true });
    ids.push(data.data.id);
    onPosted?.([...ids]);
  }
  return ids;
}

export async function metrics() {
  const id = session()?.id || (await call('GET', '/2/users/me')).data.id;
  const { data = [] } = await call('GET', `/2/users/${id}/tweets?max_results=100&tweet.fields=public_metrics,created_at`);
  return Object.fromEntries(data.map((t) => [t.id, t.public_metrics]));
}

export const intentUrl = (text) => `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
