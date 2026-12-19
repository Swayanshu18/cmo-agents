import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../core/env.js';
import { UserError } from '../../core/claude.js';

/**
 * "Sign in with X" (OAuth 2.0 with PKCE). New X apps can only connect this way.
 * Tokens live in data/x-login.json, not .env, because X replaces them every two hours.
 */
const SCOPES = 'tweet.read tweet.write users.read offline.access';
const api = () => process.env.X_API_BASE || 'https://api.x.com';
const web = () => process.env.X_WEB_BASE || 'https://x.com';
const file = () => path.join(process.env.CMO_DATA || path.join(ROOT, 'data'), 'x-login.json');
// X wants 127.0.0.1 here, not localhost, and compares the address letter by letter.
export const callbackUrl = () => `http://127.0.0.1:${Number(process.env.PORT) || 4310}/x/callback`;

export function session() {
  try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return null; }
}
function save(s) {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(`${file()}.tmp`, JSON.stringify(s), { mode: 0o600 });
  fs.renameSync(`${file()}.tmp`, file());
}

let pending = null; // the one sign-in that is under way
export function startLogin(now = Date.now()) {
  if (!process.env.X_CLIENT_ID) throw new UserError('Set up the X app first, in Settings.');
  const verifier = crypto.randomBytes(48).toString('base64url');
  pending = { state: crypto.randomBytes(24).toString('base64url'), verifier, until: now + 10 * 60_000 };
  const query = { response_type: 'code', client_id: process.env.X_CLIENT_ID, redirect_uri: callbackUrl(), scope: SCOPES, state: pending.state, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' };
  return `${web()}/i/oauth2/authorize?${Object.entries(query).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

async function oauth(endpoint, fields) {
  const { X_CLIENT_ID: id, X_CLIENT_SECRET: secret } = process.env;
  const headers = { 'content-type': 'application/x-www-form-urlencoded', ...(secret && { authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}` }) };
  let res;
  try { res = await fetch(`${api()}/2/oauth2/${endpoint}`, { method: 'POST', signal: AbortSignal.timeout(30_000), headers, body: new URLSearchParams({ ...fields, client_id: id }) }); }
  catch { throw new UserError('No answer from X. Check the internet connection and try again.', 502); }
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
}
const tokens = (d, now) => ({ access: d.access_token, refresh: d.refresh_token, expires: now + (d.expires_in ?? 7200) * 1000 });

/** X sends the browser back here. Nothing is posted. */
export async function finishLogin(params, now = Date.now()) {
  const p = pending;
  if (!p || p.until < now || params.get('state') !== p.state) throw new UserError('This sign-in is old or was not started here. Press Sign in with X again.');
  pending = null;
  if (params.get('error') || !params.get('code')) throw new UserError('X did not connect, because the request was cancelled or refused.');
  const r = await oauth('token', { grant_type: 'authorization_code', code: params.get('code'), redirect_uri: callbackUrl(), code_verifier: p.verifier });
  if (!r.ok || !r.data.access_token) throw new UserError(r.status === 401 || /client/.test(r.data.error) ? 'X does not accept the Client ID and Client Secret of this app. Copy both again under “Use a different X app”.' : `X did not finish the sign-in (error ${r.status}). Press Sign in with X again.`, 502);
  if (r.data.scope && !r.data.scope.split(' ').includes('tweet.write')) throw new UserError('X did not give permission to post. Set the app to Read and write, then sign in again.');
  const s = { ...tokens(r.data, now), id: '', username: '' };
  save(s);
  // Only to show the name. Without API credits X refuses this, and the sign-in is still good.
  const me = await fetch(`${api()}/2/users/me`, { signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${s.access}` } }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (me?.data) save({ ...s, id: me.data.id, username: me.data.username });
}

let refreshing = null; // a refresh token works once, so two requests must share one refresh
export async function accessToken(now = Date.now()) {
  const s = session();
  if (!s) throw new UserError('Sign in with X first.');
  if (s.expires - now > 120_000) return s.access;
  return refreshing ??= (async () => {
    const r = s.refresh ? await oauth('token', { grant_type: 'refresh_token', refresh_token: s.refresh }) : { status: 400, data: {} };
    if (r.ok && r.data.access_token) { save({ ...s, ...tokens({ refresh_token: s.refresh, ...r.data }, now) }); return r.data.access_token; }
    if (r.status === 400 || r.status === 401) { fs.rmSync(file(), { force: true }); throw new UserError('You are signed out of X. Sign in with X again.', 502); }
    throw new UserError(`X could not renew the sign-in (error ${r.status}). Try again in a minute.`, 502);
  })().finally(() => { refreshing = null; });
}

export async function logout() {
  const s = session();
  fs.rmSync(file(), { force: true });
  if (s) await oauth('revoke', { token: s.refresh || s.access }).catch(() => {});
}
