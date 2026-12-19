# HireAnything marketing skill for Grok Bot

This skill turns Grok Bot into a marketing team for [HireAnything](https://hireanything.com/). It can:

- research what is trending now, and say where each trend comes from;
- write separate posts for X, Threads, Instagram, LinkedIn, Facebook and YouTube;
- make posters and short videos on your computer;
- plan campaigns in a content calendar;
- send X posts to the X agent, where you approve them;
- learn from real post numbers.

Nothing is published until you approve it.

![Sample poster](examples/sample-campaign/posters/nye-ride-home-x.png)

## How it works

```
Grok Bot (chat, X search, writing)
   │  runs commands on your computer, asking you before each one
   ▼
mkt.mjs        trends · posters · videos · calendar · numbers · Grok Imagine
x-agent.mjs    the X agent app: drafts → your approval → posted on X
```

Grok Bot does the thinking and writing. The tools on your computer make the media and keep the records.
Grok Bot's own connectors run on xAI's servers and cannot reach your computer, so it uses these tools through its desktop app.

## Where everything is

| Path (inside the repo) | What it is |
|---|---|
| [`SKILL.md`](SKILL.md) | **The skill.** Grok Bot loads this file. |
| [`modules/`](modules) | Detailed steps for each kind of work: [research](modules/research.md), [content](modules/content.md), [hashtags and SEO](modules/hashtags-seo.md), [posters](modules/posters.md), [video](modules/video.md), [campaigns](modules/campaigns.md), [publishing](modules/publishing.md), [analytics](modules/analytics.md), [brand](modules/brand.md) |
| [`knowledge/brand.md`](knowledge/brand.md) | Facts about HireAnything with their sources, what we must not claim, voice, personas, colours |
| [`knowledge/competitors.md`](knowledge/competitors.md) | Which competitors to research and what to record |
| [`config/marketing.json`](config/marketing.json) | Approval or autonomous mode, how each platform is published, limits |
| [`examples/commands.md`](examples/commands.md) | Common requests and the steps for each |
| [`examples/sample-campaign/`](examples/sample-campaign) | A finished campaign: [campaign.md](examples/sample-campaign/campaign.md), 12 posts, 6 posters, 2 videos, a 7-day calendar |
| [`assets/`](assets) | HireAnything's logo, its own photos from the website, and the Manrope font |
| [`../../bin/mkt.mjs`](../../bin/mkt.mjs) | The marketing command line |
| [`../../src/marketing/`](../../src/marketing) | Its code: `trends.js`, `render.js` (posters and video), `imagine.js` (Grok Imagine), `plan.js` (calendar and numbers) |
| `../../marketing-output/` | Created on first use: your calendar, numbers, saved trends and campaigns. It is not in git. |

## Setup

### 1. What you need on your computer

| Need | Why | Check it |
|---|---|---|
| [Node.js](https://nodejs.org/) 20 or newer | runs the tools | `node -v` |
| Google Chrome or Microsoft Edge | draws posters and video frames | already installed on most PCs |
| [ffmpeg](https://www.gyan.dev/ffmpeg/builds/) on PATH | turns the frames into an MP4 | `ffmpeg -version` |
| Grok Bot desktop app | runs the skill | comes with X Premium or a higher plan |

If Chrome or ffmpeg is installed somewhere unusual, add its full path to `.env` as `CMO_BROWSER=...` or `CMO_FFMPEG=...`.

### 2. Get the code

```powershell
git clone https://github.com/Swayanshu18/cmo-agents.git D:\marketing-agents\cmo-agents
```

```powershell
cd D:\marketing-agents\cmo-agents
```

```powershell
npm install
```

```powershell
Copy-Item .env.example .env
```

Open `.env` and add a Gemini or Claude key (the X agent needs one to write drafts). Never paste keys into a chat.

**Cloned to a different folder?** `SKILL.md` uses `D:\marketing-agents\cmo-agents`. Change it to your folder (run this inside the repo):

```powershell
$f = (Resolve-Path skills\hireanything-marketing\SKILL.md).Path; [IO.File]::WriteAllText($f, [IO.File]::ReadAllText($f).Replace('D:\marketing-agents\cmo-agents', (Get-Location).Path))
```

### 3. Start the X agent app

```powershell
npm start
```

Open http://localhost:4310. The first time, enter the website `https://hireanything.com/` so it learns the brand.
To post on X, open **Settings** in the app and use **Sign in with X**. Try a spare X account first.
Leave this window open while you work with Grok Bot and while posts are scheduled.

### 4. Check the tools work

In a second terminal, inside the repo:

```powershell
node bin/mkt.mjs trends --limit 5
```

```powershell
node bin/x-agent.mjs overview
```

```powershell
node bin/mkt.mjs poster skills/hireanything-marketing/examples/sample-campaign/posters/posters.json
```

The first command prints live trends, the second prints the business and X account, and the third redraws the six sample posters.

### 5. Set up Grok Bot

1. Open **Settings** (Ctrl + , ) → **Permissions**.
2. Under **This computer**, set **Open files and run tasks here** to **Ask every time**.
3. Under **Ask first**, add this rule and press ✓:
   `Any x-agent command that approves, schedules or posts`
4. Do **not** add the X agent under **Never ask**.

### 6. Save the skill in Grok Bot

Start a new chat and send:

> Save a skill called "HireAnything marketing" from the file D:\marketing-agents\cmo-agents\skills\hireanything-marketing\SKILL.md on my computer. It refers to the other files in that folder (modules, knowledge, config, examples); read them from my computer when the skill needs them. Run all its commands on my local computer, not your cloud computer.

Grok Bot asks before it reads the file. Check the path, then click **Allow**.

### 7. First tries

These are safe to try. Nothing gets posted.

> Use the HireAnything marketing skill: run mkt trends, search X for today's UK hiring topics, and suggest 3 X posts with the source and date of each trend. Don't publish anything.

> Make a square poster for the best one with mkt poster and show it to me.

> Make a 15-second Reel about it with mkt video.

Before each command, Grok Bot shows it and asks you. Allow only commands that run `mkt.mjs` or `x-agent.mjs`.

### 8. Posting on X

When you like a post, say for example: "Post 2 is approved, send it to the X agent and schedule it for tomorrow 12:30."
Grok Bot runs `mkt to-x`, then `x-agent approve` and `x-agent schedule`. Your **Ask first** rule asks you again before the approve step.
You can also approve the post in the X agent app (Drafts).

## Optional: AI images and clips (Grok Imagine)

Without this, posters and videos use HireAnything's photos. They work now and cost nothing.
For AI backgrounds and video clips, create a key at [console.x.ai](https://console.x.ai/) and add `XAI_API_KEY=...` to `.env` yourself.
xAI bills for every image and every second of video, so the skill asks before it generates anything.

## Using it without Grok Bot

Every tool works from a terminal. Run `node bin/mkt.mjs` or `node bin/x-agent.mjs` with no arguments to see its commands.
Any AI app that can run commands on your computer can follow `SKILL.md`. Claude Code can also connect to the X agent directly:
`claude mcp add --transport http x-agent http://127.0.0.1:4310/mcp`.

## What it can and cannot do today

| Works now | Not yet |
|---|---|
| Live trends from Google Trends UK, BBC Business, Product Hunt and Hacker News. Grok Bot adds X search. | Reddit blocks automated reading. Grok Bot can read it in its browser. |
| Posters in every platform size, with exact text, the real logo and the URL | |
| 9:16 and 16:9 MP4 videos with subtitles (.srt) | AI video only with `XAI_API_KEY`. No music included: add it in the app when you post. |
| Posting and scheduling on X through the X agent, after approval | Threads, Instagram, Facebook, LinkedIn and YouTube have no API access set up. The skill prepares the files and you post them. |
| A calendar, and numbers you enter, with a report on what worked | No automatic numbers from platforms other than X |

Grok Bot reaches your computer only while its desktop app is open and the computer is on. Grok **routines** run in xAI's cloud,
so they cannot use these tools. Do not put this skill in a routine.

## Troubleshooting

| Message | Fix |
|---|---|
| `The X agent app is not running` | Run `npm start` in the repo and keep that window open. |
| `This needs Google Chrome or Microsoft Edge` | Install Chrome, or set `CMO_BROWSER` in `.env` to the path of chrome.exe or msedge.exe. |
| `ffmpeg is not installed, or not on PATH` | Install ffmpeg and add its `bin` folder to PATH, or set `CMO_FFMPEG` in `.env`. |
| `File not found: photos/...` | Use a name from `assets/photos`, or a path relative to the spec file. |
| `Grok Imagine needs XAI_API_KEY` | Expected without a key. Use photos, or add the key (see above). |
| Grok Bot runs the command on its cloud computer | Tell it: "Run it on my local computer." Check **This computer** in Permissions. |
| Grok Bot cannot find the skill | **Connect apps** in the sidebar → the connected count → enable it under **Private skills**. |

## Tests

```powershell
npm test
```

This runs the tests for the X agent and the marketing tools. The poster and video test needs Chrome and ffmpeg.
