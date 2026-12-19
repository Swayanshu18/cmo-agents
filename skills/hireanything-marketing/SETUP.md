# Setup

## On this computer (once)

1. **Node.js 20+** and the project: `cd D:\marketing-agents\cmo-agents` then `npm install`.
2. **Google Chrome or Microsoft Edge** (draws posters and video frames). Set `CMO_BROWSER` in `.env` if it is somewhere unusual.
3. **ffmpeg** on PATH (joins video frames). Already installed here. Otherwise set `CMO_FFMPEG` to the full path of `ffmpeg.exe`.
4. **The X agent app** for X: `npm start`, then sign in with X in its Settings. Keep it running while posts are scheduled.
5. Optional, **Grok Imagine** for AI images and clips: create an API key at console.x.ai and put `XAI_API_KEY=...` in
   `D:\marketing-agents\cmo-agents\.env` yourself. It is billed by xAI per image and per second of video.

Check it works:

```
node D:\marketing-agents\cmo-agents\bin\mkt.mjs trends --limit 5
node D:\marketing-agents\cmo-agents\bin\x-agent.mjs overview
```

## In Grok Bot

1. Settings > Permissions > This computer > "Open files and run tasks here": **Ask every time**.
2. Settings > Permissions > Ask first: add the rule "Any x-agent command that approves, schedules or posts".
3. Save the skill: in a chat, send
   > Save a skill called "HireAnything marketing" from the file D:\marketing-agents\cmo-agents\skills\hireanything-marketing\SKILL.md
   > on my computer. It refers to the other files in that folder; read them from my computer when the skill needs them.
4. Try it: "Use the HireAnything marketing skill: research today's trends and suggest 3 X posts."

## Limits to know

- Grok Bot reaches this computer only while its desktop app is open and the computer is on. Routines run in xAI's cloud and cannot use these tools.
- Threads, Instagram, Facebook, LinkedIn and YouTube are prepared as ready-to-post files; posting there is manual until their APIs are set up.
- X trends come from Grok's own X search; the `mkt trends` feeds cover Google searches, news, launches and tech.
- Analytics are only what the platforms show you; enter them with `mkt metrics`.

## Files

```
skills/hireanything-marketing/
  SKILL.md                 main instructions (load this as the Grok Bot skill)
  SETUP.md                 this file
  config/marketing.json    mode (approval or autonomous), platforms, limits
  knowledge/brand.md       facts with sources, do-not-claim list, voice, personas, visual identity
  knowledge/competitors.md where to look and what to record
  modules/                 brand, research, content, hashtags-seo, posters, video, campaigns, publishing, analytics
  examples/commands.md     requests mapped to steps
  examples/sample-campaign the finished sample campaign
  assets/                  logo, HireAnything's own photos, Manrope font
src/marketing/             trends.js, render.js (posters and video), imagine.js (Grok Imagine), plan.js (calendar, numbers)
bin/mkt.mjs                the command line for all of it
```
