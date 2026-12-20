import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { ROOT } from '../../core/env.js';
import { UserError } from '../../core/claude.js';

/**
 * The agent's own browser. The owner signs in to X in it once, by hand, and the agent
 * then posts approved text through the website, where it can be watched.
 *
 * It is a normal, visible Chrome or Edge with its own profile in data/x-browser. It never
 * touches the owner's own browser, never sees the password, does not hide that it is
 * automated, and stops for a person when X asks for a check.
 */
const web = () => process.env.X_WEB_BASE || 'https://x.com';
const data = () => process.env.CMO_DATA || path.join(ROOT, 'data');
const profile = () => path.join(data(), 'x-browser');
const file = () => path.join(data(), 'x-browser.json');

export function browserAccount() { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return null; } }
const remember = (a) => fs.writeFileSync(file(), JSON.stringify(a));
const forget = () => fs.rmSync(file(), { force: true });

export function findBrowser() {
  const { ProgramFiles: a, 'ProgramFiles(x86)': b, LOCALAPPDATA: c, CMO_BROWSER } = process.env;
  const list = process.platform === 'win32'
    ? [a, b, c].filter(Boolean).flatMap((d) => [path.join(d, 'Google/Chrome/Application/chrome.exe'), path.join(d, 'Microsoft/Edge/Application/msedge.exe')])
    : ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium', '/usr/bin/microsoft-edge', ...playwrightChromes()];
  // The same program every time: a Chrome profile cannot be read by Edge.
  const found = [CMO_BROWSER, ...list.filter((p) => /chrom/i.test(p)), ...list].find((p) => p && fs.existsSync(p));
  if (!found) throw new UserError(process.platform === 'linux' ? 'No Chrome or Chromium found. Run bash scripts/cloud-setup.sh to install one.' : 'This needs Google Chrome or Microsoft Edge on this computer.');
  return found;
}

/** Chromium that `npx playwright-core install chromium` put in its cache (the cloud setup does this). */
function playwrightChromes() {
  const dir = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(process.env.HOME || '', '.cache', 'ms-playwright');
  try { return fs.readdirSync(dir).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse().flatMap((d) => [path.join(dir, d, 'chrome-linux64', 'chrome'), path.join(dir, d, 'chrome-linux', 'chrome')]); } catch { return []; }
}

let window_ = null; // the sign-in window, while the owner has it open
export const signInOpen = () => !!window_;

/** Opens a plain browser window for the owner. Resolves when they close it: the account, or null. */
export function openSignIn() {
  if (window_) throw new UserError('The sign-in window is already open. Look for it on the taskbar.', 409);
  if (working) throw new UserError('The agent is using its browser right now. Try again in a minute.', 409);
  fs.mkdirSync(profile(), { recursive: true });
  const child = window_ = spawn(findBrowser(), [`--user-data-dir=${profile()}`, '--no-first-run', '--no-default-browser-check', `${web()}/home`], { stdio: 'ignore' });
  return new Promise((resolve, reject) => {
    child.once('error', () => { window_ = null; reject(new UserError('The browser did not open.')); });
    child.once('exit', () => { window_ = null; resolve(); });
  }).then(() => withBrowser(async (page, context) => {
    if (!(await signedIn(context))) { forget(); return null; }
    await page.goto(`${web()}/home`, { waitUntil: 'domcontentloaded' }).catch(() => {});
    const link = await page.waitForSelector('a[data-testid="AppTabBar_Profile_Link"]', { timeout: 20_000 }).catch(() => null);
    const account = { username: (await link?.getAttribute('href'))?.replace(/^\//, '') ?? '' };
    remember(account);
    return account;
  }));
}

// X sets this cookie once someone is signed in. Only its presence is used.
const signedIn = async (context) => (await context.cookies(web())).some((c) => c.name === 'auth_token' && c.value);

let working = 0, last = Promise.resolve();
/** One job at a time. A second post waits for the first instead of failing. */
function withBrowser(fn) {
  working++;
  const mine = last.then(() => useBrowser(fn)).finally(() => { working--; });
  last = mine.catch(() => {});
  return mine;
}
async function useBrowser(fn) {
  if (window_) throw new UserError('Close the sign-in window first. The agent needs that browser.', 409);
  let context;
  try {
    try { context = await chromium.launchPersistentContext(profile(), { executablePath: findBrowser(), headless: process.env.CMO_HEADLESS === '1', viewport: null, args: ['--no-first-run', '--no-default-browser-check'] }); }
    catch (err) { if (err instanceof UserError) throw err; console.error(err.message); throw new UserError("The agent's browser did not open. Close any window it left open, then try again."); }
    return await fn(context.pages()[0] ?? await context.newPage(), context);
  } finally { await context?.close().catch(() => {}); }
}

const unclear = (message) => Object.assign(new UserError(message, 502), { uncertain: true });
const flat = (s) => s.replace(/[\s​﻿]+/g, ' ').trim();

/** Posts in order, each as a reply to the one before. `done` holds ids already posted. */
export async function publishInBrowser(posts, { done = [], onPosted } = {}) {
  if (!browserAccount()) throw new UserError('Sign in with X first.');
  return withBrowser(async (page, context) => {
    if (!(await signedIn(context))) { forget(); throw new UserError("X signed the agent's browser out. Sign in with X again."); }
    const ids = [...done];
    for (let i = ids.length; i < posts.length; i++) {
      ids.push(await postOne(page, posts[i], ids[i - 1]));
      onPosted?.([...ids]);
    }
    return ids;
  });
}

async function postOne(page, text, replyTo) {
  // X's own "share" address: it opens the writing box with the text already in it.
  await page.goto(`${web()}/intent/post?${replyTo ? `in_reply_to=${replyTo}&` : ''}text=${encodeURIComponent(text)}`, { waitUntil: 'domcontentloaded', timeout: 45_000 })
    .catch(() => { throw new UserError('X did not open. Check the internet connection.', 502); });
  const box = page.locator('[data-testid="tweetTextarea_0"]').first(), button = page.locator('[data-testid="tweetButton"]').first();
  await box.waitFor({ timeout: 30_000 }).catch(() => {
    throw new UserError(/\/(login|i\/flow|account\/access)/.test(page.url())
      ? "X wants you to sign in or pass a check. Open the agent's browser in Settings and do it there."
      : 'X did not show the writing box. Nothing was posted.', 502);
  });
  // What goes out must be what was approved.
  for (let n = 0; flat(await box.innerText()) !== flat(text); n++) {
    if (n === 20) throw new UserError('X showed different text from what you approved, so nothing was posted.', 502);
    await page.waitForTimeout(250);
  }
  const answer = page.waitForResponse((r) => r.request().method() === 'POST' && /\/Create(Note)?Tweet\b/.test(r.url()), { timeout: 45_000 }).catch(() => null);
  try { await button.click({ timeout: 15_000 }); }
  catch { throw new UserError('The Post button on X could not be pressed. Nothing was posted.', 502); }
  const res = await answer;
  if (!res) throw unclear('X did not confirm the post.');
  const body = await res.json().catch(() => null);
  const made = body?.data?.create_tweet ?? body?.data?.notetweet_create;
  const id = made?.tweet_results?.result?.rest_id;
  if (id) return id;
  const reason = body?.errors?.[0]?.message;
  if (reason || (res.status() >= 400 && res.status() < 500)) throw new UserError(`X refused the post. ${reason ?? `Error ${res.status()}.`}`, 502);
  throw unclear('X did not confirm the post.');
}

/** Signs out by deleting the agent's browser profile. */
export function signOutBrowser() {
  if (window_ || working) throw new UserError("The agent's browser is open. Close it first.", 409);
  forget();
  fs.rmSync(profile(), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
