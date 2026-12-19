import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import * as z from 'zod';
import { UserError } from './core/claude.js';

/**
 * The agent as a connector (MCP server), so an AI app such as Claude can use it from chat.
 * The same rules hold as in the app: nothing is posted before it is approved, and the
 * approving and posting tools are marked so that the AI app asks the person first.
 */
const GROUPS = { draft: ['draft'], approved: ['approved'], scheduled: ['scheduled'], posted: ['posted'], skipped: ['rejected'], unclear: ['check', 'posting'] };
const statusName = (s) => Object.keys(GROUPS).find((k) => GROUPS[k].includes(s)) ?? s;
const iso = (t) => (t ? new Date(t).toISOString() : undefined);

function post(d) {
  return {
    id: d.id, status: statusName(d.status), topic: d.pillar, posts: d.posts, score: d.score ?? undefined,
    problems: d.checks?.filter((c) => c.level === 'block').map((c) => c.message), warnings: d.checks?.filter((c) => c.level === 'warn').map((c) => c.message),
    scheduled_for: iso(d.scheduledFor), posted_at: iso(d.postedAt), link: d.xIds?.[0] ? `https://x.com/i/status/${d.xIds[0]}` : undefined, error: d.error || undefined, numbers: d.metrics || undefined,
  };
}

/** `app` is what the web app uses: { data, view, generate, act, addFact }. */
export function createMcp(app) {
  const server = new McpServer({ name: 'x-agent', version: '0.1.0' }, {
    instructions: 'Writes posts for one business on X (Twitter) from facts on its website, keeps them as drafts, and posts only approved ones. '
      + 'Start with get_overview. Show the person the full text of a draft before approving it. Approve, schedule or post only what the person asked for in this conversation.',
  });
  const json = (x) => ({ content: [{ type: 'text', text: JSON.stringify(x, null, 1) }] });
  const tool = (name, config, fn) => server.registerTool(name, config, async (args, extra) => {
    try { return json(await fn(args, extra)); }
    catch (err) {
      if (err instanceof UserError) return { isError: true, content: [{ type: 'text', text: err.message }] };
      console.error(err);
      return { isError: true, content: [{ type: 'text', text: 'Something went wrong in the X agent. Details are in its window.' }] };
    }
  });
  const needBrand = () => { if (!app.data().brand) throw new UserError('The business is not set up yet. Open the X agent app and add the website first.'); };
  const id = z.string().describe('The post id from list_posts or write_posts.');
  const one = (x) => post(app.data().drafts.find((d) => d.id === x));
  const read = { readOnlyHint: true, openWorldHint: false };

  tool('get_overview', { title: 'Overview', description: 'The business, its topics and facts, unused post ideas, how many posts wait in each stage, and whether X is connected.', annotations: read }, () => {
    needBrand();
    const d = app.data(), v = app.view(), b = d.brand;
    const count = Object.fromEntries(Object.entries(GROUPS).map(([k, s]) => [k, d.drafts.filter((x) => s.includes(x.status)).length]));
    return {
      business: b.name, website: d.site, what_it_is: b.one_liner, audience: b.audience, voice: b.voice?.summary,
      topics: b.pillars.map((p) => ({ name: p.name, share: `${p.share}%`, unused_ideas: (p.ideas ?? []).filter((i) => !d.drafts.some((x) => x.topic === i)) })),
      facts: b.facts.map((f) => f.claim), posts: count,
      x: v.connected ? { connected: true, account: v.xUser ? `@${v.xUser}` : undefined, method: v.xBrowser ? "the agent's own browser" : "X's API" } : { connected: false, note: 'Sign in with X in the app before posting or scheduling.' },
      usual_posting_times: d.settings.postTimes, busy: v.job?.running ? v.job.name : undefined,
    };
  });

  tool('list_posts', {
    title: 'List posts', description: 'Posts in one stage, newest first, with their full text and ids.', annotations: read,
    inputSchema: { status: z.enum(['draft', 'approved', 'scheduled', 'posted', 'skipped', 'unclear', 'all']).default('draft'), limit: z.number().int().min(1).max(50).default(10) },
  }, ({ status, limit }) => {
    const list = app.data().drafts.filter((d) => status === 'all' || GROUPS[status].includes(d.status));
    return { total: list.length, posts: list.slice(0, limit).map(post) };
  });

  tool('write_posts', {
    title: 'Write posts', description: 'Writes new drafts from the business facts, judges them, and keeps the best. Takes one to two minutes. Nothing is posted.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    inputSchema: {
      topic: z.string().max(4000).optional().describe('What to write about. Leave out to let the agent pick from the topics.'),
      link: z.string().url().optional().describe('A web page to write about, such as a blog post or news story.'),
      kind: z.enum(['post', 'thread']).default('post'),
      count: z.number().int().min(1).max(7).optional().describe('How many drafts to keep. Default is the app setting.'),
    },
  }, async ({ topic = '', link = '', kind, count }, extra) => {
    needBrand();
    const token = extra?._meta?.progressToken;
    let n = 0, last = '';
    const timer = token === undefined ? null : setInterval(() => {
      const step = app.view().job?.step;
      if (step && step !== last) { last = step; extra.sendNotification({ method: 'notifications/progress', params: { progressToken: token, progress: ++n, message: step } }).catch(() => {}); }
    }, 1000);
    try {
      const before = new Set(app.data().drafts.map((d) => d.id));
      const r = await app.generate({ kind, want: count, topic, url: link });
      return { wrote: r.written, kept: r.added, drafts: app.data().drafts.filter((d) => !before.has(d.id)).map(post) };
    } finally { clearInterval(timer); }
  });

  tool('add_draft', {
    title: 'Add a draft', description: 'Adds a post or thread written elsewhere (for example in a campaign) as a draft. It gets the same checks as the agent\'s own drafts and is not posted until approved.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: { posts: z.array(z.string().min(1).max(25_000)).min(1).max(25).describe('One string for a single post, several for a thread, in order.'), topic: z.string().max(300).optional().describe('What it is about, such as the campaign name.') },
  }, ({ posts, topic }) => { needBrand(); return post(app.addDraft({ posts, topic, pillar: topic })); });

  tool('rewrite_post', {
    title: 'Rewrite a draft', description: 'Rewrites a draft as asked. The old text can be brought back in the app.',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    inputSchema: { id, instruction: z.string().max(1000).describe('What should change, for example "shorter and more casual".') },
  }, async ({ id: x, instruction }) => { await app.act('rewrite', x, { instruction }); return one(x); });

  tool('edit_post', {
    title: 'Change the text', description: 'Replaces the text of a draft or an approved post with the text given. An approved post goes back to draft.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { id, posts: z.array(z.string().max(25_000)).min(1).max(25).describe('One string for a single post, several for a thread, in order.') },
  }, async ({ id: x, posts }) => { await app.act('edit', x, { posts }); return one(x); });

  tool('approve_post', {
    title: 'Approve a post', description: 'Approves the exact text of a draft, so it may be posted or scheduled. Only for a draft whose full text the person has seen and asked to approve.',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }, inputSchema: { id },
  }, async ({ id: x }) => { await app.act('approve', x); return one(x); });

  tool('skip_post', {
    title: 'Skip a post', description: 'Moves a draft or approved post to Skipped. It can be brought back in the app.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }, inputSchema: { id },
  }, async ({ id: x }) => { await app.act('reject', x); return one(x); });

  tool('schedule_post', {
    title: 'Schedule a post', description: 'Schedules an approved post. It goes out at that time while the X agent app is running. Only when the person asked for it.',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    inputSchema: { id, when: z.string().describe('Date and time with its UTC offset, for example 2026-12-18T09:00:00+05:30.') },
  }, async ({ id: x, when }) => {
    const at = Date.parse(when);
    if (!/([+-]\d\d:?\d\d|Z)$/i.test(when.trim()) || Number.isNaN(at)) throw new UserError('Give the time with its UTC offset, for example 2026-12-18T09:00:00+05:30.');
    await app.act('schedule', x, { when: at }); return one(x);
  });

  tool('post_now', {
    title: 'Post to X now', description: 'Posts an approved post to X now. It is public at once. Only when the person asked to post this one now.',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }, inputSchema: { id },
  }, async ({ id: x }) => { await app.act('post', x); return one(x); });

  tool('add_fact', {
    title: 'Add a fact', description: 'Adds a fact about the business that posts may use. Only facts the person gave you.',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }, inputSchema: { fact: z.string().min(3).max(500) },
  }, async ({ fact }) => { needBrand(); await app.addFact(fact); return { facts: app.data().brand.facts.length }; });

  return server;
}

/** Stateless: each request gets its own server, so nothing is kept between calls. */
export async function handleMcp(app, req, res, body) {
  const server = createMcp(app);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: false });
  res.on('close', () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}
