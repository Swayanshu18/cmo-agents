#!/usr/bin/env node
// Marketing tools for the HireAnything skill: live trends, posters, videos, Grok Imagine,
// the content calendar, sending X posts to the X agent for approval, and real numbers.
import fs from 'node:fs';
import path from 'node:path';
import { loadEnv } from '../src/core/env.js';
import { UserError } from '../src/core/claude.js';

loadEnv();
const HELP = `mkt: marketing tools for HireAnything. Answers are JSON.

  mkt trends [--save]                      live UK searches, business news, launches, tech, scored for fit
  mkt poster SPEC.json                     draw poster(s): one spec or a list (see skill modules/posters.md)
  mkt video SPEC.json                      make an MP4 from scenes, with subtitles file (modules/video.md)
  mkt imagine image "prompt" --out F [--ratio 9:16] [--n 2]      Grok Imagine image (needs XAI_API_KEY, billed)
  mkt imagine video "prompt" --out F [--ratio 9:16] [--seconds 6] Grok Imagine clip (needs XAI_API_KEY, billed)
  mkt calendar add ITEMS.json              add planned posts (one or a list)
  mkt calendar list [--from D] [--to D] [--status S] [--platform P] [--campaign C]
  mkt calendar set ID --status S [--url U] [--notes N]
  mkt to-x ID                              send a calendar X post to the X agent as a draft (still needs approval)
  mkt metrics ID --source "where from" --impressions N --likes N ...  record real numbers
  mkt report                               what worked, from recorded numbers only

Output goes to marketing-output/ (set MKT_OUT to change).`;

const [cmd, ...rest] = process.argv.slice(2);
const opts = {}, args = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith('--')) { const k = rest[i].slice(2); const v = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true; opts[k] = v; } else args.push(rest[i]);
}
const say = (x) => console.log(JSON.stringify(x, null, 2));
const need = (x, what) => { if (!x) throw new UserError(`Missing ${what}. Run mkt with no arguments for help.`); return x; };
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new UserError(e.code === 'ENOENT' ? `File not found: ${f}` : `${f} is not valid JSON: ${e.message}`); } };
const progress = (m) => console.error(m);

async function main() {
  switch (cmd) {
    case 'trends': {
      const { readTrends } = await import('../src/marketing/trends.js');
      const { OUT } = await import('../src/marketing/plan.js');
      const r = await readTrends();
      if (opts.save) { const f = path.join(OUT(), 'trends', `${r.read_at.slice(0, 10)}.json`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(r, null, 2)); r.saved = f; }
      return say({ ...r, items: r.items.slice(0, Number(opts.limit) || 40) });
    }
    case 'poster': {
      const { renderPoster } = await import('../src/marketing/render.js');
      const f = path.resolve(need(args[0], 'the spec file')), spec = readJson(f), list = Array.isArray(spec) ? spec : [spec], made = [];
      for (const s of list) { progress(`Drawing ${s.out}`); made.push(await renderPoster(s, path.dirname(f))); }
      return say({ made });
    }
    case 'video': {
      const { renderVideo } = await import('../src/marketing/render.js');
      const f = path.resolve(need(args[0], 'the spec file'));
      return say(await renderVideo(readJson(f), path.dirname(f), { onProgress: progress }));
    }
    case 'imagine': {
      const { imagineImage, imagineVideo } = await import('../src/marketing/imagine.js');
      const prompt = need(args[1], 'the prompt'), out = path.resolve(need(opts.out, '--out file'));
      if (args[0] === 'image') return say(await imagineImage({ prompt, out, ratio: opts.ratio || '1:1', n: Number(opts.n) || 1, resolution: opts.resolution || '1k' }));
      if (args[0] === 'video') return say(await imagineVideo({ prompt, out, ratio: opts.ratio || '9:16', duration: Number(opts.seconds) || 6, resolution: opts.resolution || '720p', onProgress: progress }));
      throw new UserError('Use: mkt imagine image|video "prompt" --out file');
    }
    case 'calendar': {
      const plan = await import('../src/marketing/plan.js');
      if (args[0] === 'add') return say({ added: plan.addItems(readJson(path.resolve(need(args[1], 'the items file')))) });
      if (args[0] === 'list') return say({ items: plan.listItems(opts) });
      if (args[0] === 'set') return say(plan.updateItem(need(args[1], 'the item ID'), { status: opts.status === true ? undefined : opts.status, url: opts.url, notes: opts.notes }));
      throw new UserError('Use: mkt calendar add|list|set');
    }
    case 'to-x': {
      const plan = await import('../src/marketing/plan.js');
      const x = plan.listItems().find((i) => i.id === need(args[0], 'the item ID'));
      if (!x) throw new UserError(`No calendar item ${args[0]}.`);
      if (x.platform !== 'x' || !x.text) throw new UserError('Only X items with text can go to the X agent.');
      const posts = x.text.split(/\n-{3,}\n/).map((p) => p.trim()).filter(Boolean); // a thread is separated by lines of ---
      const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
      const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
      const url = process.env.X_AGENT_URL || 'http://127.0.0.1:4310/mcp', client = new Client({ name: 'mkt', version: '0.1.0' });
      try { await client.connect(new StreamableHTTPClientTransport(new URL(url))); } catch { throw new UserError(`The X agent app is not running at ${url}. Start it with npm start.`); }
      try {
        const r = await client.callTool({ name: 'add_draft', arguments: { posts, topic: x.campaign || x.title } });
        if (r.isError) throw new UserError(r.content[0].text);
        const draft = JSON.parse(r.content[0].text);
        plan.updateItem(x.id, { status: 'draft', notes: `In the X agent as draft ${draft.id}. Approve it there or with x-agent approve.` });
        return say({ x_agent_draft: draft });
      } finally { await client.close(); }
    }
    case 'metrics': {
      const plan = await import('../src/marketing/plan.js');
      const { source, ...values } = opts;
      return say(plan.addMetrics(need(args[0], 'the item ID'), values, source === true ? undefined : source));
    }
    case 'report': { const plan = await import('../src/marketing/plan.js'); return say(plan.report()); }
    default:
      console.log(HELP);
      process.exitCode = cmd && !['help', '--help', '-h'].includes(cmd) ? 2 : 0;
  }
}

main().catch((e) => {
  console.error(e instanceof UserError ? e.message : `Something went wrong: ${e.stack || e}`);
  process.exitCode = 1;
});
