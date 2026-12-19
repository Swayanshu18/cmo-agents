#!/usr/bin/env node
// Command line for the X agent, for AI apps that run commands on this computer (such as the
// Grok Bot desktop app) and for people. It talks to the running app through its connector, so the
// same rules hold: nothing is posted before it is approved.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const HELP = `x-agent: the X agent from the command line. The app must be running.

  x-agent overview                        the business, topics, facts, counts, X account
  x-agent list [stage] [how-many]         stage: draft (default), approved, scheduled, posted, skipped, unclear, all
  x-agent write [topic or link ...]       write new drafts (1 to 2 minutes). Options: --thread, --count N
  x-agent rewrite ID "what to change"
  x-agent edit ID "new text" ["post 2" ...]   several texts make a thread
  x-agent skip ID
  x-agent add "text" ["post 2" ...] [--topic T]   add your own text as a draft (several texts make a thread)
  x-agent add-fact "a fact about the business"
  x-agent approve ID                      only after the person read the full text and said yes
  x-agent schedule ID 2026-12-18T09:00:00+05:30
  x-agent post ID                         posts to X now; only when the person asked for it

Answers are JSON. Set X_AGENT_URL to use another address (default http://127.0.0.1:4310/mcp).`;

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name) => { const i = rest.indexOf(name); if (i < 0) return undefined; const [, v] = rest.splice(i, 2); return v ?? true; };
const need = (x, what) => { if (!x) { console.error(`Missing ${what}.\n\n${HELP}`); process.exit(2); } return x; };

function plan() {
  switch (cmd) {
    case 'overview': return ['get_overview', {}];
    case 'list': return ['list_posts', { status: rest[0] ?? 'draft', limit: Number(rest[1] ?? 10) }];
    case 'write': {
      const thread = rest.includes('--thread'); if (thread) rest.splice(rest.indexOf('--thread'), 1);
      const count = flag('--count'), text = rest.join(' ').trim(), link = text.match(/https?:\/\/\S+/)?.[0];
      return ['write_posts', { kind: thread ? 'thread' : 'post', ...(count && { count: Number(count) }), ...(link && { link }), ...(text.replace(link ?? '', '').trim() && { topic: text.replace(link ?? '', '').trim() }) }];
    }
    case 'rewrite': return ['rewrite_post', { id: need(rest[0], 'the post ID'), instruction: need(rest.slice(1).join(' '), 'what to change') }];
    case 'edit': return ['edit_post', { id: need(rest[0], 'the post ID'), posts: rest.slice(1).length ? rest.slice(1) : need(null, 'the new text') }];
    case 'add': { const topic = flag('--topic'); return ['add_draft', { posts: rest.length ? rest : need(null, 'the text'), ...(topic && { topic }) }]; }
    case 'skip': return ['skip_post', { id: need(rest[0], 'the post ID') }];
    case 'add-fact': return ['add_fact', { fact: need(rest.join(' '), 'the fact') }];
    case 'approve': return ['approve_post', { id: need(rest[0], 'the post ID') }];
    case 'schedule': return ['schedule_post', { id: need(rest[0], 'the post ID'), when: need(rest[1], 'the time, like 2026-12-18T09:00:00+05:30') }];
    case 'post': return ['post_now', { id: need(rest[0], 'the post ID') }];
    default: console.log(HELP); process.exit(cmd && !['help', '--help', '-h'].includes(cmd) ? 2 : 0);
  }
}

const [name, args] = plan();
const url = process.env.X_AGENT_URL || 'http://127.0.0.1:4310/mcp';
const client = new Client({ name: 'x-agent-cli', version: '0.1.0' });
try {
  await client.connect(new StreamableHTTPClientTransport(new URL(url)));
} catch {
  console.error(`The X agent app is not running at ${url}. Start it with: npm start (in the cmo-agents folder).`);
  process.exit(3);
}
try {
  const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 300_000, resetTimeoutOnProgress: true, onprogress: (p) => p.message && console.error(p.message) });
  const text = r.content?.[0]?.text ?? '';
  if (r.isError) { console.error(text); process.exitCode = 1; } else console.log(text);
} finally { await client.close(); }
