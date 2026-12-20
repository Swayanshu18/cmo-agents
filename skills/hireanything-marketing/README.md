# HireAnything marketing skill for Grok Bot

This skill turns Grok Bot into a marketing team for [HireAnything](https://hireanything.com/). It runs entirely on **Grok Bot's cloud computer**:
no server, no `npm start`, no app on your PC. Open Grok Bot, give it a marketing request, sign in to your social accounts once, and it does the rest,
asking you before anything is published.

It can:

- research what is trending now, with the source of each trend;
- write separate posts for X, Threads, Instagram, LinkedIn, Facebook and YouTube;
- make posters and short videos, and AI images or clips with Grok Imagine;
- show you a preview, ask **when** to publish (in your time, Asia/Kolkata), and wait for your yes;
- publish now, or schedule so it publishes while your PC is off;
- read back real post numbers and learn what works.

![Sample poster](examples/sample-campaign/posters/nye-ride-home-x.png)

## How it works

```
You ── chat ──> Grok Bot
                  │  (its cloud computer: Debian Linux, /workspace, a browser, shell)
                  ▼
        /workspace/cmo-agents/bin/mkt
          research · trends · competitors
          post · thread · hashtags · drafts           (checks every word before saving)
          poster · video · imagine                     (Chromium + ffmpeg on the cloud computer)
          approve · publish · schedule · due           (approval fingerprint, no repeats)
          x login · metrics · report
                  │
      ┌───────────┴─────────────┐
      ▼                         ▼
  X API (optional)       Grok Bot's cloud browser
  posts, media,          X, Threads, Instagram, LinkedIn,
  numbers                Facebook, YouTube, signed in once
                  ▲
                  │ every 15 minutes, in the cloud
      Grok Bot routine "HireAnything publisher": bin/mkt due
```

## Where everything is

| Path (inside the repo) | What it is |
|---|---|
| [`SKILL.md`](SKILL.md) | **The skill.** Grok Bot loads this file. |
| [`modules/`](modules) | Steps for each kind of work: [research](modules/research.md), [content](modules/content.md), [hashtags and SEO](modules/hashtags-seo.md), [posters](modules/posters.md), [video](modules/video.md), [campaigns](modules/campaigns.md), [**publishing and scheduling**](modules/publishing.md), [analytics](modules/analytics.md), [brand](modules/brand.md) |
| [`knowledge/brand.md`](knowledge/brand.md) | Facts about HireAnything with their sources, what we must not claim, voice, personas, colours |
| [`knowledge/competitors.md`](knowledge/competitors.md) | Which competitors to research and what to record |
| [`config/marketing.json`](config/marketing.json) | Time zones, approval or autonomous mode, how each platform is published, limits |
| [`examples/commands.md`](examples/commands.md) | Common requests and the steps for each |
| [`examples/sample-campaign/`](examples/sample-campaign) | A finished campaign: 12 posts, 6 posters, 2 videos, a 7-day calendar |
| [`assets/`](assets) | HireAnything's logo, its own photos from the website, and the Manrope font |
| [`../../bin/mkt`](../../bin/mkt) | The command Grok Bot runs (Linux). It reinstalls Node and packages by itself after a computer update. |
| [`../../scripts/cloud-setup.sh`](../../scripts/cloud-setup.sh) | Installs Node 22, the packages, Chromium and ffmpeg on the cloud computer, each checked against its official checksum |
| [`../../src/marketing/`](../../src/marketing) | The code: `publish.js` (approval, publishing, scheduling), `x.js` (X API), `when.js` (times), `trends.js`, `render.js`, `imagine.js`, `plan.js` |
| `../../marketing-output/` | Created on first use: calendar, numbers, research, campaigns. Not in git. |
| `~/.config/hireanything-mkt/` | On the cloud computer: the X sign-in token and the routine heartbeat. Not in git. |

## Setup (once)

You need Grok Bot (with its cloud computer). Nothing is installed on your PC.

### 1. Put the code on the cloud computer

Start a chat with Grok Bot and send:

> On your cloud computer, run: `git clone https://github.com/Swayanshu18/cmo-agents.git /workspace/cmo-agents && cd /workspace/cmo-agents && bash scripts/cloud-setup.sh`. Then run `bin/mkt trends --limit 5` and show me the answer.

The setup takes a few minutes the first time. It installs only what is missing, so it is safe to run again.

### 2. Save the skill

> Save a skill called "HireAnything marketing" from /workspace/cmo-agents/skills/hireanything-marketing/SKILL.md on your cloud computer. It refers to the other files in that folder; read them from there when the skill needs them.

### 3. Sign in to your social accounts, once

> Use the HireAnything marketing skill. Check which of X, Instagram, LinkedIn, Threads, Facebook and YouTube are signed in on your browser, and open the sign-in page for the ones that are not.

Grok Bot uses a login saved in **Settings → Vault** if you have one; otherwise it hands you the computer and you sign in yourself (passwords, codes and checks are yours to type).
Sign-ins stay on the cloud computer. **Never paste a password or code into the chat.**

### 4. Turn on the publisher (for scheduled posts)

> Create a routine called "HireAnything publisher" that runs every 15 minutes with this instruction: In /workspace/cmo-agents run: bin/mkt due. It publishes only approved posts whose time has come. If its answer lists browser_tasks, do each one in the browser exactly as written, then run the "after" command it gives. If anything fails or asks for a person, report it in this chat and stop. Never post anything the command did not list.

Open the routine (click the Bot's name → **Details**), check **When to run**, and press **Test**. Then ask: "run bin/mkt routine". It should say `"running": true`.
Routines run in xAI's cloud while your laptop is closed.

### 5. Optional: post on X through the API

The browser route works without this. The API route adds reliable unattended posting, video upload, and real numbers. X charges API credits for it.

1. At [developer.x.com](https://developer.x.com/), in your app's **User authentication settings**: OAuth 2.0, **Read and write**, Type of App **Native App**,
   Callback URI `http://127.0.0.1:4310/x/callback` (already there if you used the X agent app).
2. Tell Grok Bot your **Client ID** (an identifier, not a password): "Run bin/mkt x setup --client-id <ID>, then bin/mkt x login and open the address in your browser."
3. Sign in to X in the cloud browser and press **Authorize**. The next page fails to load: that is expected, nothing listens on 127.0.0.1.
   Grok Bot copies that address and runs `bin/mkt x login --finish "<address>"`. Check with `bin/mkt x status`.

If your app is the "Web App" type, it also needs `X_CLIENT_SECRET`: give it through Grok Bot's **secure secret card** as that environment variable, never in chat.

### 6. Optional: AI images and clips (Grok Imagine)

Posters and videos use HireAnything's own photos and work free. For AI backgrounds and clips, create a key at [console.x.ai](https://console.x.ai/) and give it
through the **secure secret card** as `XAI_API_KEY`. xAI bills per image and per second of video, so the skill asks before generating.

### 7. Permissions

In Grok Bot **Settings → Permissions**, add an **Ask first** rule: `Any mkt command that approves, publishes or schedules`.

## Using it

> Research today's UK trends that fit HireAnything and write 3 X posts with a poster for the best one.

Grok Bot researches, writes, draws, shows you the preview, and asks **"When would you like me to publish this?"** Answer in your own words:

| You say | What happens |
|---|---|
| "Now" | It asks for a final yes, then posts and gives you the link |
| "After 30 minutes", "today at 6 PM", "tomorrow at 10 AM", "Monday at 9 AM", "24 Dec at 7 PM" | It reads the exact date back in IST (and UK time), asks for your yes, then schedules |
| "Every day at 7 PM" | One approved post per day, each on its own day |
| "This campaign over the next 7 days" | It gives each post a date, shows you the week, then schedules each one you approve |

Scheduled posts are published by X's own scheduler (when the browser composer offers it) or by the publisher routine. Grok Bot tells you which, and only calls a post
scheduled when one of those holds it.

## Commands

`bin/mkt` with no arguments lists them all. The main ones:

| Area | Commands |
|---|---|
| Research | `mkt research [--topic WORD]` · `mkt trends` · `mkt competitors` · `mkt competitors note "Name" "finding" --source URL` |
| Content | `mkt post --platform P --text "..."` · `mkt thread --platform x --part "..." --part "..."` · `mkt hashtags "text" --platform P` · `mkt drafts` · `mkt campaign add FILE` · `mkt campaign "Name"` · `mkt calendar ...` |
| Media | `mkt poster SPEC.json` · `mkt video SPEC.json` · `mkt imagine image\|video "prompt" --out F` |
| Publishing | `mkt approve ID` · `mkt publish ID` · `mkt published ID --url LINK` · `mkt schedule ID "when"` · `mkt schedule ID --at ISO --confirm` · `mkt scheduled ID --on-site` · `mkt due` · `mkt routine` · `mkt check ID` · `mkt to-x ID` |
| X API | `mkt x setup --client-id ID` · `mkt x login` · `mkt x login --finish "ADDRESS"` · `mkt x status` · `mkt x logout` |
| Numbers | `mkt metrics ID --source "..." --likes N ...` · `mkt metrics --from-x` · `mkt report` |

## What works and what is limited

| Works | Limited |
|---|---|
| Live trends (Google Trends UK, BBC Business, Product Hunt, Hacker News) plus Grok Bot's own X search | Reddit blocks automated reading; Grok Bot can read it in its browser |
| Posters and 9:16 / 16:9 MP4 videos with subtitles, on the cloud computer | AI clips only with `XAI_API_KEY`. No music is added: pick it in the app when posting |
| X: posts, threads, images, video, links, numbers through the API; or posting through the cloud browser | The API needs a developer app and credits. Grok Bot's own X access reads only |
| Threads, Instagram, LinkedIn, Facebook, YouTube through the cloud browser, with exact browser tasks | No API access is set up for them. Browser posting can stop for a site check, and then you take over. Numbers come from the platform's insights, entered with `mkt metrics` |
| Scheduling through the platform's own scheduler or the 15-minute publisher routine, checked by `mkt routine` | Routine posts go out up to 15 minutes after their time. Posts more than 6 hours late are marked `missed`, not posted |
| Approval: any change after your yes cancels it; a post with an unclear answer from X is never sent twice | Approval cards inside routines expire after 30 minutes, so everything is approved before it is scheduled |

## Troubleshooting

| Message | Fix |
|---|---|
| `No Chrome or Chromium found` / `ffmpeg is not installed` | `bash scripts/cloud-setup.sh` (after a computer update or Reset) |
| `is not approved in its current form` | The text or media changed after approval. Look at the preview again and approve. |
| `Not persistent yet` / `mkt routine` says not running | Create the routine in step 4, press **Test**, check it is not paused |
| `may already be on x` (status `uncertain`) | Check the profile. If the post is there: `mkt published ID --url LINK` |
| `The X sign-in has expired` | `mkt x login` again |
| `out of API credits` | Top up in the X developer portal, or post through the browser (`mkt publish ID --via browser`) |
| A site asks for a code or a check | Open the computer from the chat, take control, finish that step, tell Grok Bot to continue |

## On your own PC (optional)

The same tools run on Windows, macOS or Linux for testing: `npm install`, then `node bin/mkt.mjs` (Windows) or `bin/mkt`. Tests: `npm test`.
The X agent web app (`npm start`) is a separate, optional dashboard; this skill does not use it.
