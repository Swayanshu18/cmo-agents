import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as z from 'zod';
import { chromium } from 'playwright-core';
import { findBrowser } from '../agents/x/browser.js';
import { UserError } from '../core/claude.js';
import { ROOT } from '../core/env.js';

/**
 * Posters and videos drawn in a headless Chrome from HTML, so every word, the logo and the
 * website address come out exactly as written (AI image models still misspell text).
 * Photos or AI clips can sit behind the text. Videos are frames from the same page, joined by ffmpeg.
 */
export const ASSETS = path.join(ROOT, 'skills/hireanything-marketing/assets');
export const SIZES = { square: [1080, 1080], portrait: [1080, 1350], story: [1080, 1920], x: [1600, 900], linkedin: [1200, 627], youtube: [1280, 720] };
const TEMPLATES = ['photo', 'bold', 'checklist', 'end'];

const Scene = z.object({
  template: z.enum(TEMPLATES).default('photo'),
  eyebrow: z.string().max(60).optional(),
  headline: z.string().min(1).max(160),
  body: z.string().max(400).optional(),
  points: z.array(z.string().max(120)).max(6).optional(),
  cta: z.string().max(40).optional(),
  url: z.string().max(60).default('hireanything.com'),
  photo: z.string().optional(),
  clip: z.string().optional(),
  duration: z.number().min(1).max(30).default(3),
  say: z.string().max(400).optional(), // voiceover line, also used for the subtitles file
});
export const PosterSpec = Scene.extend({ size: z.enum(Object.keys(SIZES)).default('square'), out: z.string() });
export const VideoSpec = z.object({
  size: z.enum(Object.keys(SIZES)).default('story'),
  fps: z.number().int().min(12).max(60).default(30),
  scenes: z.array(Scene).min(1).max(20),
  music: z.string().optional(),
  voiceover: z.string().optional(),
  out: z.string(),
});

const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rich = (s) => esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>').replace(/\n/g, '<br>'); // *word* is drawn in the accent colour
const fileUrl = (p) => pathToFileURL(p).href;

/** Absolute path, or relative to the spec's folder, or to the skill's assets. */
export function resolveAsset(p, dir) {
  if (!p) return undefined;
  for (const c of [path.resolve(dir, p), path.join(ASSETS, p)]) if (fs.existsSync(c)) return c;
  throw new UserError(`File not found: ${p}`);
}

function sceneHtml(s, i, dir) {
  const photo = resolveAsset(s.photo, dir), clip = resolveAsset(s.clip, dir);
  const bg = clip ? `<div class="bg"><video muted playsinline preload="auto" src="${fileUrl(clip)}"></video></div>`
    : photo ? `<div class="bg"><img src="${fileUrl(photo)}"></div>` : '';
  const logo = `<div class="logo"><img src="${fileUrl(path.join(ASSETS, 'logo.png'))}"></div>`;
  const cta = s.cta ? `<div class="cta a4"><span class="pill">${esc(s.cta)}</span><span class="url">${esc(s.url)}</span></div>` : `<div class="cta a4"><span class="url">${esc(s.url)}</span></div>`;
  const points = s.points?.length ? `<ol class="a3">${s.points.map((p, n) => `<li><b>${n + 1}</b><span>${rich(p)}</span></li>`).join('')}</ol>` : '';
  const text = `${s.eyebrow ? `<div class="eyebrow a1">${esc(s.eyebrow)}</div>` : ''}<h1 class="a2">${rich(s.headline)}</h1>${s.body ? `<p class="a3">${rich(s.body)}</p>` : ''}`;
  const inner = {
    photo: `${bg}<div class="shade"></div><div class="top">${logo}<span class="brand">HireAnything</span></div><div class="text">${text}${points}${cta}</div>`,
    bold: `<div class="glow"></div>${photo || clip ? `<div class="card">${bg}</div>` : ''}<div class="top">${logo}<span class="brand">HireAnything</span></div><div class="text">${text}${points}${cta}</div>`,
    checklist: `<div class="top">${logo}<span class="brand">HireAnything</span></div><div class="text">${text}${points}</div><div class="foot">${cta}</div>`,
    end: `<div class="glow"></div><div class="text">${logo}${text}${cta}</div>`,
  }[s.template];
  return `<section class="scene t-${s.template}" data-i="${i}">${inner}</section>`;
}

function pageHtml(scenes, [w, h], dir) {
  const wide = w / h > 1.3;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Manrope;src:url(${fileUrl(path.join(ASSETS, 'fonts/manrope.woff2'))}) format('woff2');font-weight:200 800}
:root{--u:${Math.min(w, h) / 1080}px;--navy:#0A0E19;--green:#397554;--deep:#1C4332;--mint:#41D18A;--cyan:#38C9DB;--paper:#F3F4F6}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${w}px;height:${h}px;overflow:hidden;background:var(--navy);font-family:Manrope,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.scene{position:absolute;inset:0;overflow:hidden;color:#fff;opacity:0}
.bg{position:absolute;inset:0}.bg img,.bg video{width:100%;height:100%;object-fit:cover;display:block;transform-origin:50% 40%}
em{font-style:normal;color:var(--mint)}
.top{position:absolute;top:calc(var(--u)*56);left:calc(var(--u)*60);display:flex;align-items:center;gap:calc(var(--u)*18);z-index:2}
.logo{width:calc(var(--u)*84);height:calc(var(--u)*84);border-radius:calc(var(--u)*22);background:#fff;display:grid;place-items:center;box-shadow:0 calc(var(--u)*8) calc(var(--u)*30) rgba(0,0,0,.25)}
.logo img{width:88%;height:88%;object-fit:contain}
.brand{font-weight:800;font-size:calc(var(--u)*34);letter-spacing:-.01em}
.text{position:absolute;left:calc(var(--u)*60);right:calc(var(--u)*60);bottom:calc(var(--u)*64);top:calc(var(--u)*190);display:flex;flex-direction:column;justify-content:flex-end;gap:calc(var(--u)*26);overflow:hidden;z-index:2}
.eyebrow{align-self:flex-start;background:var(--green);color:#fff;font-weight:800;font-size:calc(var(--u)*26);letter-spacing:.08em;text-transform:uppercase;padding:calc(var(--u)*12) calc(var(--u)*22);border-radius:999px}
h1{font-weight:800;font-size:calc(var(--u)*92);line-height:1.04;letter-spacing:-.025em}
p{font-weight:500;font-size:calc(var(--u)*38);line-height:1.32;color:rgba(255,255,255,.86)}
ol{list-style:none;display:flex;flex-direction:column;gap:calc(var(--u)*20)}
li{display:flex;gap:calc(var(--u)*22);align-items:flex-start;font-size:calc(var(--u)*36);font-weight:600;line-height:1.3}
li b{flex:none;width:calc(var(--u)*54);height:calc(var(--u)*54);border-radius:50%;background:var(--green);color:#fff;display:grid;place-items:center;font-size:calc(var(--u)*28)}
.cta{display:flex;align-items:center;gap:calc(var(--u)*24);flex-wrap:wrap;margin-top:calc(var(--u)*6)}
.pill{background:var(--mint);color:var(--navy);font-weight:800;font-size:calc(var(--u)*34);padding:calc(var(--u)*20) calc(var(--u)*36);border-radius:999px}
.url{font-weight:700;font-size:calc(var(--u)*32);color:#fff;opacity:.9}
.t-photo .shade{position:absolute;inset:0;background:${wide
    ? 'linear-gradient(90deg,rgba(10,14,25,.96) 0%,rgba(10,14,25,.9) 40%,rgba(10,14,25,.35) 72%,rgba(10,14,25,.1) 100%)'
    : 'linear-gradient(180deg,rgba(10,14,25,.55) 0%,rgba(10,14,25,.1) 22%,rgba(10,14,25,.25) 42%,rgba(10,14,25,.9) 68%,#0A0E19 100%)'}}
${wide ? '.t-photo .text,.t-bold .card~.text{right:44%}.t-bold .text{justify-content:center}' : ''}
.glow{position:absolute;inset:0;background:radial-gradient(circle at 85% 10%,rgba(65,209,138,.28),transparent 45%),radial-gradient(circle at 0% 100%,rgba(56,201,219,.2),transparent 50%)}
.t-bold .card{position:absolute;${wide ? 'right:calc(var(--u)*60);top:calc(var(--u)*60);bottom:calc(var(--u)*60);width:38%' : 'left:calc(var(--u)*60);right:calc(var(--u)*60);top:calc(var(--u)*190);height:34%'};border-radius:calc(var(--u)*36);overflow:hidden}
${wide ? '' : '.t-bold .card~.top~.text,.t-bold .card+.top+.text{top:calc(34% + var(--u)*230)}'}
.t-bold:not(:has(.card)) h1{font-size:calc(var(--u)*128)}
.t-checklist{background:var(--paper);color:var(--navy)}.t-checklist p{color:#3b4252}.t-checklist .brand{color:var(--navy)}.t-checklist em{color:var(--green)}
.t-checklist .text{justify-content:flex-start;top:calc(var(--u)*200);bottom:calc(var(--u)*190)}
.t-checklist .foot{position:absolute;left:0;right:0;bottom:0;height:calc(var(--u)*150);background:var(--navy);display:flex;align-items:center;padding:0 calc(var(--u)*60)}
.t-checklist .foot .cta{margin:0}
.t-end .text{top:0;bottom:0;align-items:center;justify-content:center;text-align:center}
.t-end .logo{width:calc(var(--u)*240);height:calc(var(--u)*240);border-radius:calc(var(--u)*56);margin-bottom:calc(var(--u)*20)}
.t-end .cta{justify-content:center}
</style></head><body>${scenes.map((s, i) => sceneHtml(s, i, dir)).join('')}
<script>
const scenes=[...document.querySelectorAll('.scene')];
const spec=${JSON.stringify(scenes.map((s) => ({ duration: s.duration })))};
let at=0;spec.forEach(s=>{s.start=at;at+=s.duration});
const clamp=x=>Math.max(0,Math.min(1,x)), ease=x=>1-Math.pow(1-clamp(x),3);
// Shrink the headline (then the body) until the words fit their box.
function fit(){for(const sc of scenes){sc.style.opacity=1;const box=sc.querySelector('.text');const h=sc.querySelector('h1'),p=sc.querySelector('p, ol');
  for(let k=0;k<60&&box.scrollHeight>box.clientHeight+1;k++){h.style.fontSize=(parseFloat(getComputedStyle(h).fontSize)*0.95)+'px';if(p&&k%2)p.style.fontSize=(parseFloat(getComputedStyle(p).fontSize)*0.97)+'px'}sc.style.opacity=0}}
// One moment of the film. A poster is the moment when everything has arrived.
window.seek=async(t,still)=>{const waits=[];scenes.forEach((sc,i)=>{const s=spec[i],local=t-s.start,last=i===spec.length-1;
  let o=still?1:clamp(local/0.35)*(last?1:clamp((s.duration-local)/0.35));if(!still&&(local<0||local>s.duration))o=0;if(i===0&&!still&&local<0.35)o=1;sc.style.opacity=o;
  const m=sc.querySelector('.bg img, .bg video');if(m){m.style.transform=still?'none':'scale('+(1.02+0.08*clamp(local/s.duration))+')';
    if(m.tagName==='VIDEO'&&o>0){const want=Math.max(0,Math.min(local,(m.duration||s.duration)-0.05));if(Math.abs(m.currentTime-want)>0.001){waits.push(new Promise(r=>m.addEventListener('seeked',r,{once:true})));m.currentTime=want}}}
  sc.querySelectorAll('.a1,.a2,.a3,.a4').forEach((el,n)=>{const e=still?1:ease((local-0.15-n*0.16)/0.5);el.style.opacity=e;el.style.transform='translateY('+(1-e)*40+'px)'})});await Promise.all(waits)};
window.ready=(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
  await Promise.all([...document.querySelectorAll('video')].map(v=>v.readyState>=2?0:new Promise((r,j)=>{v.addEventListener('loadeddata',r,{once:true});v.addEventListener('error',()=>j(new Error('Chrome cannot play '+decodeURI(v.src.split('/').pop()))),{once:true})})));fit();return at})();
</script></body></html>`;
}

async function openPage(scenes, size, dir) {
  const [w, h] = SIZES[size];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mkt-'));
  const file = path.join(tmp, 'page.html');
  fs.writeFileSync(file, pageHtml(scenes, [w, h], dir));
  const browser = await chromium.launch({ executablePath: findBrowser(), headless: true, args: ['--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required',
    // Linux VMs and containers often lack the user namespaces Chrome's sandbox needs. Only our own local pages are opened.
    ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [])] });
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(file).href);
  const total = await page.evaluate(() => window.ready);
  return { page, total, close: async () => { await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); } };
}

const parse = (schema, spec) => {
  const r = schema.safeParse(spec);
  if (!r.success) throw new UserError(`The spec is not right: ${r.error.issues.map((i) => `${i.path.join('.') || 'spec'}: ${i.message}`).join('; ')}`);
  return r.data;
};

/** Draws one poster (PNG or JPEG, by the file name). Paths in the spec are relative to `dir`. */
export async function renderPoster(spec, dir = process.cwd()) {
  const s = parse(PosterSpec, spec);
  const out = path.resolve(dir, s.out);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const { page, close } = await openPage([s], s.size, dir);
  try {
    await page.evaluate(() => window.seek(0, true));
    await page.screenshot({ path: out, type: /\.jpe?g$/i.test(out) ? 'jpeg' : 'png', ...(/\.jpe?g$/i.test(out) && { quality: 92 }) });
  } finally { await close(); }
  return { out, size: SIZES[s.size] };
}

const ffmpegBin = () => process.env.CMO_FFMPEG || 'ffmpeg';
const srtTime = (t) => new Date(t * 1000).toISOString().slice(11, 23).replace('.', ',');

/** Draws the scenes frame by frame and joins them into an MP4 (H.264), with optional music and voiceover. */
export async function renderVideo(spec, dir = process.cwd(), { onProgress } = {}) {
  const s = parse(VideoSpec, spec);
  const out = path.resolve(dir, s.out);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const music = resolveAsset(s.music, dir), voice = resolveAsset(s.voiceover, dir);
  const { page, total, close } = await openPage(s.scenes, s.size, dir);
  const frames = Math.round(total * s.fps);
  const audio = [music, voice].filter(Boolean);
  const args = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(s.fps), '-c:v', 'mjpeg', '-i', '-', ...audio.flatMap((a) => ['-i', a])];
  if (audio.length) {
    const fade = `afade=t=out:st=${Math.max(0, total - 1.5)}:d=1.5`;
    const mix = music && voice ? `[1:a]volume=0.25[m];[m][2:a]amix=inputs=2:duration=first,${fade}[a]` : `[1:a]${fade}[a]`;
    args.push('-filter_complex', mix, '-map', '0:v', '-map', '[a]', '-c:a', 'aac', '-b:a', '160k', '-t', String(total));
  }
  args.push('-vf', 'scale=in_range=full:out_range=limited,format=yuv420p', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-crf', '20', '-preset', 'medium', '-movflags', '+faststart', out);
  const ff = spawn(ffmpegBin(), args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  ff.stderr.on('data', (d) => { err += d; });
  const done = new Promise((resolve, reject) => {
    ff.on('error', (e) => reject(e.code === 'ENOENT' ? new UserError('ffmpeg is not installed, or not on PATH. On Grok Bot\'s computer run bash scripts/cloud-setup.sh; elsewhere install it, or set CMO_FFMPEG to its full path.') : e));
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new UserError(`ffmpeg could not make the video: ${err.trim().slice(-400)}`))));
  });
  done.catch(() => {});
  try {
    for (let f = 0; f < frames; f++) {
      await page.evaluate((t) => window.seek(t), f / s.fps);
      const jpg = await page.screenshot({ type: 'jpeg', quality: 90 });
      if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r));
      if (f % s.fps === 0) onProgress?.(`Frame ${f} of ${frames}`);
    }
  } catch (e) { ff.kill(); throw e; } finally { ff.stdin.end(); await close(); }
  await done;
  // Subtitles: the voiceover line of each scene, or its headline.
  let at = 0;
  const srt = s.scenes.map((sc, i) => { const from = at; at += sc.duration; return `${i + 1}\n${srtTime(from)} --> ${srtTime(at)}\n${(sc.say || sc.headline).replace(/\*/g, '')}\n`; }).join('\n');
  fs.writeFileSync(out.replace(/\.[^.]+$/, '.srt'), srt);
  return { out, seconds: total, frames, size: SIZES[s.size], subtitles: out.replace(/\.[^.]+$/, '.srt') };
}
