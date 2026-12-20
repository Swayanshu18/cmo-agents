# CMO agents

Two things live here: the **HireAnything marketing skill** for Grok Bot (runs in the cloud, no server; see below), and the **X agent** web app (a local dashboard, optional).

## X agent (optional local app)

Reads a business website, writes posts for X from facts it can prove, and puts them in a queue. Nothing is posted until you approve it.

## Start

1. Copy `.env.example` to `.env`.
2. Put one AI key in `.env`. A key there wins over any key already saved on the computer.
   - Claude: create one at https://platform.claude.com/settings/keys and use `ANTHROPIC_API_KEY`.
   - Gemini: create one at https://aistudio.google.com/api-keys and use `GEMINI_API_KEY`. It has a free tier. On the free tier Google may use what you send to improve its products.
3. Run:

       npm install
       npm start

4. Open http://localhost:4310

## Posting

Without X keys, approve a draft and press **Open in X**. The post opens ready to send.

To post and schedule from the app, press **Sign in with X**. There are two ways:

- **The agent's own browser.** A separate Chrome or Edge window opens. Sign in to X there once and close it. The agent then posts approved text through the website, in a window you can watch. No keys and no charge per post. X's terms (https://x.com/en/tos) only allow access through the interfaces it publishes for apps, so X can limit or suspend an account run this way. The sign-in is kept in `data/x-browser`. Anyone who can copy that folder may be able to use your X account.
- **X's official API.** Settings walks you through registering an app at https://console.x.com once. After that, signing in is one click. X charges $0.015 per post, or $0.20 if it contains a link.

Scheduled posts and daily writing only happen while the app is running. A post more than an hour late is held back instead of being sent at the wrong time.

## Use it from Claude (connector)

While the app runs, it is also an MCP server at `http://127.0.0.1:4310/mcp`. An AI app that supports MCP can then write, list, edit, approve, schedule and post from chat. Approving, scheduling and posting are marked as actions that change things, so the AI app asks you first, and the usual rules apply: nothing is posted before it is approved.

- Claude Code: `claude mcp add --transport http x-agent http://127.0.0.1:4310/mcp`
- Grok Bot: its connectors run on xAI's servers, but its desktop app can run commands on this computer. Give it the skill in `GROK.md`; it then uses `node bin/x-agent.mjs` (run it with no arguments for help).
- Command line: `npm run x-agent -- overview`
- Claude Desktop, claude.ai, ChatGPT connect to custom connectors from the internet, so they need the app on a public HTTPS address with sign-in. That is not built yet.

Use `127.0.0.1`, not `localhost`: the app listens only on 127.0.0.1.

## Marketing skill for Grok Bot (no server)

`skills/hireanything-marketing/` turns Grok Bot into a marketing manager for HireAnything. It runs entirely on Grok Bot's cloud computer, with no server and nothing started on your PC: live trend research, platform-specific posts, posters and videos, a content calendar, publishing through the X API or Grok Bot's cloud browser, scheduling through a Grok Bot routine (`bin/mkt due`) or the platform's own scheduler, approval before anything goes out, and analytics from real numbers only. It does not use the X agent app below.

Setup, commands and limits: [its README](skills/hireanything-marketing/README.md). On the cloud computer: `bash scripts/cloud-setup.sh`, then `bin/mkt` (on Windows: `node bin/mkt.mjs`).

## Where things are

- `src/core` is shared by every agent: Claude and Gemini calls, website reading, brand file, storage.
- `src/agents/x` is this agent: `playbook.js` has the writing rules, `checks.js` the automatic checks, `agent.js` the writing and judging, `queue.js` the approvals, `publish.js` the X API.
- `data/state.json` holds your brand file and posts. It stays on this computer. Website text and drafts are sent to the AI you chose.

Run the tests with `npm test`. The plan for the next agents is in `PLAN.md`.
