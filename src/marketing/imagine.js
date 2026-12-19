import fs from 'node:fs';
import path from 'node:path';
import { UserError } from '../core/claude.js';

/**
 * AI images and video clips from Grok Imagine (xAI API). Needs XAI_API_KEY in .env, which is
 * billed per image and per second of video by xAI. Results come back as temporary links, so
 * they are downloaded at once.
 * Docs: https://docs.grok.com/developers/model-capabilities/imagine.md
 */
const base = () => (process.env.XAI_IMAGINE_BASE || 'https://api.grok.com/v1').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const IMAGE_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '2:1', '1:2', '21:9', '5:2', 'auto'];
export const VIDEO_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9', '5:2'];

function key() {
  const k = process.env.XAI_API_KEY;
  if (!k) throw new UserError('Grok Imagine needs XAI_API_KEY in the .env file (from console.x.ai, API keys). It is billed by xAI. Without it, posters and videos are still made from the HireAnything photos.');
  return k;
}

async function call(method, url, body, { fetchImpl = fetch, tries = 4 } = {}) {
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetchImpl(url, { method, headers: { authorization: `Bearer ${key()}`, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
    } catch (e) {
      if (e instanceof UserError) throw e;
      if (attempt >= tries) throw new UserError('Could not reach Grok Imagine. Check the internet connection and try again.');
      await sleep(2000 * attempt); continue;
    }
    if (res.ok) return res.json();
    const text = (await res.text().catch(() => '')).slice(0, 300);
    if ((res.status === 429 || res.status >= 500) && attempt < tries) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || 3000 * 2 ** attempt;
      await sleep(Math.min(wait, 60_000)); continue;
    }
    if (res.status === 401 || res.status === 403) throw new UserError('xAI refused the API key. Check XAI_API_KEY, and that the key\'s team has Grok Imagine and credit.');
    if (res.status === 429) throw new UserError('Grok Imagine is rate limited right now. Try again in a few minutes.');
    throw new UserError(`Grok Imagine said no (${res.status}): ${text}`);
  }
}

async function download(url, out, fetchImpl = fetch) {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new UserError(`Could not download the result (${res.status}). The link may have expired; generate again.`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  return out;
}

export async function imagineImage({ prompt, ratio = '1:1', resolution = '1k', model = 'grok-imagine-image-2.0', out, n = 1, fetchImpl = fetch }) {
  if (!IMAGE_RATIOS.includes(ratio)) throw new UserError(`Ratio must be one of ${IMAGE_RATIOS.join(', ')}.`);
  const r = await call('POST', `${base()}/images/generations`, { model, prompt, n, aspect_ratio: ratio, resolution }, { fetchImpl });
  const files = [];
  for (const [i, img] of (r.data ?? []).entries()) {
    if (img.respect_moderation === false) continue; // filtered by xAI's moderation
    const file = n > 1 ? out.replace(/(\.[^.]+)?$/, `-${i + 1}$1`) : out;
    if (img.url) files.push(await download(img.url, file, fetchImpl));
    else if (img.b64_json) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(img.b64_json, 'base64')); files.push(file); }
  }
  if (!files.length) throw new UserError('Grok Imagine returned no usable image (it may have been filtered). Change the prompt.');
  return { files, model };
}

export async function imagineVideo({ prompt, duration = 6, ratio = '9:16', resolution = '720p', model = 'grok-imagine-video-1.5', audio = false, out, fetchImpl = fetch, pollMs = 5000, timeoutMs = 10 * 60_000, onProgress }) {
  if (!VIDEO_RATIOS.includes(ratio)) throw new UserError(`Ratio must be one of ${VIDEO_RATIOS.join(', ')}.`);
  if (!(duration >= 1 && duration <= 15)) throw new UserError('Duration must be 1 to 15 seconds.');
  const { request_id: id } = await call('POST', `${base()}/videos/generations`, { model, prompt, duration, aspect_ratio: ratio, resolution, generate_audio: audio }, { fetchImpl });
  if (!id) throw new UserError('Grok Imagine did not start the video.');
  const until = Date.now() + timeoutMs;
  for (;;) {
    const r = await call('GET', `${base()}/videos/${id}`, undefined, { fetchImpl });
    if (r.status === 'done') {
      if (r.video?.respect_moderation === false || !r.video?.url) throw new UserError('The video was filtered by xAI\'s moderation. Change the prompt.');
      return { file: await download(r.video.url, out, fetchImpl), seconds: r.video.duration, model: r.model, request_id: id };
    }
    if (r.status === 'failed') {
      const code = r.error?.code, retry = ['service_unavailable', 'internal_error'].includes(code);
      throw new UserError(`The video failed (${code}): ${r.error?.message ?? ''}${retry ? ' Try again later.' : ' Change the prompt or settings.'}`);
    }
    if (Date.now() > until) throw new UserError(`The video is still not ready after ${timeoutMs / 60_000} minutes (request ${id}).`);
    onProgress?.('Still generating');
    await sleep(pollMs);
  }
}
