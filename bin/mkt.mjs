#!/usr/bin/env node
// Marketing tools for the HireAnything skill. Made to run on Grok Bot's cloud computer (or any computer)
// with no server: research, drafts, posters, videos, approval, publishing, scheduling and numbers.
import fs from 'node:fs';
import path from 'node:path';
import { loadEnv } from '../src/core/env.js';
import { UserError } from '../src/core/claude.js';

loadEnv();
const HELP = `mkt: marketing tools for HireAnything. Answers are JSON. No server needed.

Research
  mkt trends [--save] [--limit N]          live UK searches, business news, launches, tech, scored for fit
  mkt research [--topic WORD]              trends that fit HireAnything, saved to marketing-output/research
  mkt competitors                          who to research, and the notes saved so far
  mkt competitors note "Name" "finding" --source URL

Content (you write the words; mkt checks and keeps them)
  mkt post --platform P --text "..." [--title T] [--campaign C] [--assets a.png,b.mp4] [--type reel]
  mkt thread --platform x|threads --part "1/ ..." --part "2/ ..." [--assets ...]
  mkt hashtags "text" --platform P         count and check hashtags for that platform
  mkt drafts                               drafts, approved and scheduled posts
  mkt campaign add ITEMS.json | mkt campaign "Name"

Media
  mkt poster SPEC.json                     draw poster(s) (skill modules/posters.md)
  mkt video SPEC.json                      MP4 from scenes, with subtitles (modules/video.md)
  mkt imagine image|video "prompt" --out F [--ratio 9:16] [--n 2] [--seconds 6]   Grok Imagine (XAI_API_KEY, billed)

Approve, publish, schedule (approval mode: only after a clear yes in chat)
  mkt approve ID [ID...]                   record approval of the exact words and media
  mkt publish ID                           post now: X API if signed in, else a browser task for Grok Bot
  mkt schedule ID "tomorrow at 10 AM"      read the time back (Asia/Kolkata) to confirm; saves nothing
  mkt schedule ID --at ISO --confirm       save it; the publisher routine posts it on time
  mkt schedule ID1 ID2 ID3 "every day at 7 PM"     one post per day
  mkt published ID --url LINK              record a post made in the browser
  mkt scheduled ID --on-site               the platform's own scheduler holds it
  mkt due [--dry-run]                      run by the routine: publishes what is due
  mkt routine                              is the publisher routine running? how to set it up
  mkt check ID                             status, checks, and whether it is live on X
  mkt to-x ID                              check an X post and show it as it will appear

X account (API route; optional, the browser route needs none of this)
  mkt x setup --client-id ID [--callback URL]
  mkt x login  |  mkt x login --finish "ADDRESS"  |  mkt x status  |  mkt x logout

Calendar and numbers
  mkt calendar add ITEMS.json | list [--from D --to D --status S --platform P --campaign C]
  mkt calendar set ID [--status S] [--url U] [--notes N] [--text T] [--date ISO]
  mkt metrics ID --source "where from" --impressions N --likes N ...
  mkt metrics --from-x [ID...]             read real numbers from the X API
  mkt report                               what worked, from recorded numbers only

Files go to marketing-output/ (MKT_OUT). X sign-in and the routine heartbeat go to ~/.config/hireanything-mkt (MKT_HOME).
Times are read in Asia/Kolkata (MKT_TZ).`;

const [cmd, ...rest] = process.argv.slice(2);
const opts = {}, args = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith('--')) {
    const k = rest[i].slice(2), v = rest[i + 1] !== undefined && !rest[i + 1].startsWith('--') ? rest[++i] : true;
    opts[k] = k in opts ? [].concat(opts[k], v) : v;
  } else args.push(rest[i]);
}
const say = (x) => console.log(JSON.stringify(x, null, 2));
const need = (x, what) => { if (!x || x === true) throw new UserError(`Missing ${what}. Run mkt with no arguments for help.`); return x; };
const one = (v) => (Array.isArray(v) ? v[v.length - 1] : v === true ? undefined : v);
const list = (v) => (v && v !== true ? [].concat(v).flatMap((s) => String(s).split(',')).map((s) => s.trim()).filter(Boolean) : []);
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new UserError(e.code === 'ENOENT' ? `File not found: ${f}` : `${f} is not valid JSON: ${e.message}`); } };
const progress = (m) => console.error(m);
const P = () => import('../src/marketing/publish.js');
const plan = () => import('../src/marketing/plan.js');

async function main() {
  switch (cmd) {
    case 'trends':
    case 'research': {
      const { readTrends } = await import('../src/marketing/trends.js');
      const { OUT } = await plan();
      const r = await readTrends();
      if (cmd === 'research') {
        const topic = one(opts.topic)?.toLowerCase();
        r.items = r.items.filter((i) => i.fit !== 'none' && (!topic || `${i.title} ${i.summary || ''}`.toLowerCase().includes(topic)));
        r.next = 'Add what people say on X now (search X yourself), keep source and date for each trend, and drop anything that fails the fit test in modules/research.md.';
      }
      if (opts.save || cmd === 'research') {
        const f = path.join(OUT(), cmd === 'research' ? 'research' : 'trends', `${r.read_at.slice(0, 10)}.json`);
        fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(r, null, 2)); r.saved = f;
      }
      return say({ ...r, items: r.items.slice(0, Number(one(opts.limit)) || 40) });
    }
    case 'competitors': {
      const p = await P();
      if (args[0] === 'note') return say(p.competitorNote(args[1], args[2], one(opts.source)));
      return say(p.competitors());
    }
    case 'post':
    case 'thread': {
      const p = await P();
      const text = cmd === 'thread' ? (list(opts.part).length ? [].concat(opts.part).join('\n---\n') : need(one(opts.text), '--part texts')) : need(one(opts.text), '--text');
      return say(p.addDraft({ platform: one(opts.platform), text, type: one(opts.type) || (cmd === 'thread' ? 'thread' : undefined), title: one(opts.title), campaign: one(opts.campaign), assets: list(opts.assets), hashtags: list(opts.hashtags), hook: one(opts.hook), date: one(opts.date) }));
    }
    case 'hashtags': {
      const { hashtagCheck } = await P();
      return say(hashtagCheck(need(args[0], 'the text'), need(one(opts.platform), '--platform')));
    }
    case 'drafts': return say({ items: (await P()).drafts() });
    case 'campaign': {
      const c = await plan();
      if (args[0] === 'add') return say({ added: c.addItems(readJson(path.resolve(need(args[1], 'the items file')))) });
      const items = c.listItems({ campaign: need(args[0], 'the campaign name') });
      return say({ campaign: args[0], items: items.map((i) => ({ id: i.id, date: i.date, platform: i.platform, type: i.type, title: i.title, status: i.status, url: i.url })), by_status: items.reduce((g, i) => ({ ...g, [i.status]: (g[i.status] || 0) + 1 }), {}) });
    }
    case 'poster': {
      const { renderPoster } = await import('../src/marketing/render.js');
      const f = path.resolve(need(args[0], 'the spec file')), spec = readJson(f), specs = Array.isArray(spec) ? spec : [spec], made = [];
      for (const s of specs) { progress(`Drawing ${s.out}`); made.push(await renderPoster(s, path.dirname(f))); }
      return say({ made });
    }
    case 'video': {
      const { renderVideo } = await import('../src/marketing/render.js');
      const f = path.resolve(need(args[0], 'the spec file'));
      return say(await renderVideo(readJson(f), path.dirname(f), { onProgress: progress }));
    }
    case 'imagine': {
      const { imagineImage, imagineVideo } = await import('../src/marketing/imagine.js');
      const prompt = need(args[1], 'the prompt'), out = path.resolve(need(one(opts.out), '--out file'));
      if (args[0] === 'image') return say(await imagineImage({ prompt, out, ratio: one(opts.ratio) || '1:1', n: Number(one(opts.n)) || 1, resolution: one(opts.resolution) || '1k' }));
      if (args[0] === 'video') return say(await imagineVideo({ prompt, out, ratio: one(opts.ratio) || '9:16', duration: Number(one(opts.seconds)) || 6, resolution: one(opts.resolution) || '720p', onProgress: progress }));
      throw new UserError('Use: mkt imagine image|video "prompt" --out file');
    }
    case 'approve': {
      const p = await P();
      if (!args.length) throw new UserError('Give the item ID(s) the person approved.');
      return say({ approved: args.map((id) => p.approve(id, { note: one(opts.note) })), next: 'Publish now with mkt publish ID, or schedule with mkt schedule ID "when".' });
    }
    case 'publish': return say(await (await P()).publish(need(args[0], 'the item ID'), { via: one(opts.via), onProgress: progress }));
    case 'published': return say(await (await P()).published(need(args[0], 'the item ID'), { url: one(opts.url) }));
    case 'schedule': {
      const p = await P(), { listItems } = await plan();
      const known = new Set(listItems().map((i) => i.id));
      const ids = args.filter((a) => known.has(a)), words = args.filter((a) => !known.has(a)).join(' ');
      if (!ids.length) throw new UserError(`No calendar item among: ${args.join(' ')}. See IDs with mkt drafts.`);
      return say(p.schedule(ids, { when: words || one(opts.when), at: one(opts.at), confirm: !!opts.confirm, via: one(opts.via) }));
    }
    case 'scheduled': if (!opts['on-site']) throw new UserError('Use: mkt scheduled ID --on-site'); return say((await P()).scheduledOnSite(need(args[0], 'the item ID')));
    case 'due': return say(await (await P()).due({ dryRun: !!opts['dry-run'] }));
    case 'routine': return say((await P()).routineStatus());
    case 'check': return say(await (await P()).status(need(args[0], 'the item ID')));
    case 'to-x': {
      const p = await P(), { findItem } = await plan();
      const item = findItem(need(args[0], 'the item ID'));
      if (item.platform !== 'x' || !item.text) throw new UserError('Only X items with text.');
      const s = await p.status(item.id);
      return say({ ...s, next: s.checks.some((c) => c.level === 'block') ? 'Fix the blocking checks first (mkt calendar set ID --text ...).' : 'Show it, ask when to publish, get a clear yes, then mkt approve and mkt publish or mkt schedule.' });
    }
    case 'x': {
      const x = await import('../src/marketing/x.js');
      if (args[0] === 'setup') return say(x.setup({ clientId: one(opts['client-id']), redirect: one(opts.callback) }));
      if (args[0] === 'login') return say(opts.finish ? await x.finishLogin(need(one(opts.finish), 'the address')) : x.startLogin());
      if (args[0] === 'status') return say(x.status());
      if (args[0] === 'logout') return say(await x.logout());
      throw new UserError('Use: mkt x setup|login|status|logout');
    }
    case 'calendar': {
      const c = await plan();
      if (args[0] === 'add') return say({ added: c.addItems(readJson(path.resolve(need(args[1], 'the items file')))) });
      if (args[0] === 'list') return say({ items: c.listItems(Object.fromEntries(Object.entries(opts).map(([k, v]) => [k, one(v)]))) });
      if (args[0] === 'set') return say(c.updateItem(need(args[1], 'the item ID'), { status: one(opts.status), url: one(opts.url), notes: one(opts.notes), text: one(opts.text), date: one(opts.date) }));
      throw new UserError('Use: mkt calendar add|list|set');
    }
    case 'metrics': {
      const c = await plan();
      if (opts['from-x']) return say({ recorded: await (await P()).xMetrics(args, c.addMetrics) });
      const { source, ...values } = Object.fromEntries(Object.entries(opts).map(([k, v]) => [k, one(v)]));
      return say(c.addMetrics(need(args[0], 'the item ID'), values, source));
    }
    case 'report': return say((await plan()).report());
    default:
      console.log(HELP);
      process.exitCode = cmd && !['help', '--help', '-h'].includes(cmd) ? 2 : 0;
  }
}

main().catch((e) => {
  console.error(e instanceof UserError ? e.message : `Something went wrong: ${e.stack || e}`);
  process.exitCode = 1;
});
