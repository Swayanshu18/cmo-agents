# Campaign: New Year sorted

Made by following this skill on 20 December 2026. All text, posters and videos in this folder are real outputs. Nothing has been published.

**Idea.** New Year's Eve is a night when getting a group home is hard and pricing jumps elsewhere. HireAnything's passenger transport has zero surge pricing, and its providers go through identity, licence and insurance checks. Help people sort the night, and the January clear-out after it.

**Objective.** Link clicks and saves on useful posts (checklists), measured on each platform, plus visits tagged `utm_campaign=new-year-sorted`.

**Audience.** The family organiser and the office or event planner (knowledge/brand.md, personas 1 and 2); the weekend project doer for the January post.

**Why now.** Seasonal: New Year's Eve (31 Dec) and January clear-outs. Trending in tech: AI agents (Product Hunt launches, 11 to 17 Dec) for the LinkedIn angle. Full research, including what was dropped and why, in `research.md`.

**Key messages (each backed by a site fact).**
1. Zero surge pricing on passenger transport. Always. (hireanything.com)
2. Providers go through identity, licence (PHV/PSV, Gas Safe, PIPA) and insurance checks. (hireanything.com/how-it-works)
3. Cancellation terms are shown on each listing before you book. (hireanything.com/faq)
4. Many kinds of hire in one place: transport, events, trades and equipment, storage. (homepage)

**Deliverables.** 3 X posts (one a thread), 2 Threads posts, 2 LinkedIn posts, 3 Instagram pieces (2 Reels, 1 poster), 1 Facebook post, 1 YouTube Short.
6 posters and 2 videos, all in this folder. Every text with its hashtags and alt text is in `posts.json`.

## Posters (posters/, drawn by `mkt poster posters/posters.json`)

| File | Size | For |
|---|---|---|
| nye-ride-home-portrait.png | 1080x1350 | Instagram, Facebook |
| nye-ride-home-x.png | 1600x900 | X post x1 |
| four-checks-square.png | 1080x1080 | X thread x2, Instagram |
| four-checks-thumb.png | 1280x720 | YouTube thumbnail |
| january-sorted-x.png | 1600x900 | X post x3 |
| ai-plans-linkedin.png | 1200x627 | LinkedIn li1 |

## Videos (video/, made by `mkt video`)

| File | Length | Format | Made from |
|---|---|---|---|
| ride-home.mp4 + .srt | 17.5 s | 1080x1920 H.264 | HireAnything's own photos, motion text, logo end card |
| four-checks.mp4 + .srt | 19 s | 1080x1920 H.264 | same |

These are motion-graphics videos, not AI-generated footage: Grok Imagine needs `XAI_API_KEY`, which is not set, and it is billed.
With the key, `mkt imagine video` makes clips that drop into the same specs as `clip` backgrounds. No music is included (add a track from the Instagram or YouTube library when posting).

## Hashtags

| Platform | Set |
|---|---|
| X | none (one post could take #NewYearsEve) |
| Threads | topic: New Year's Eve |
| Instagram | #HireAnything #NewYearsEve #NewYearsEveParty #PartyPlanning #MinibusHire #UKEvents (Reel 2: #BouncyCastleHire #EventPlanning) |
| LinkedIn | #EventPlanning #AIAgents #CorporateEvents / #GroupTravel |
| YouTube | #Shorts #NewYearsEve #PartyPlanning |

Check each tag on the platform on the day before posting (modules/hashtags-seo.md).

## 7-day calendar (UK time)

| Day | Time | Platform | Type | Piece | Media |
|---|---|---|---|---|---|
| Mon, 21 Dec | 08:30 | linkedin | thought leadership | AI plans, people check | posters/ai-plans-linkedin.png |
| Mon, 21 Dec | 12:30 | x | post | NYE ride home | posters/nye-ride-home-x.png |
| Tue, 22 Dec | 12:00 | threads | question | Worst hire story | text only |
| Tue, 22 Dec | 18:00 | instagram | reel | Reel: The ride home | video/ride-home.mp4 |
| Wed, 23 Dec | 08:00 | x | thread | 4 checks before a hire deposit | posters/four-checks-square.png |
| Wed, 23 Dec | 08:30 | linkedin | how-to | 5 questions for a group travel operator | text only |
| Thu, 24 Dec | 11:00 | instagram | poster | Poster: Forgot the ride home? | posters/nye-ride-home-portrait.png |
| Thu, 24 Dec | 16:00 | facebook | post | Facebook: NYE transport | posters/nye-ride-home-portrait.png |
| Sat, 26 Dec | 11:00 | threads | post | Boxing Day booking | text only |
| Sat, 26 Dec | 15:00 | youtube | short | New Year's Eve party hire: 4 checks before you pay | video/four-checks.mp4, posters/four-checks-thumb.png |
| Sun, 27 Dec | 10:00 | x | post | January sorted | posters/january-sorted-x.png |
| Sun, 27 Dec | 18:00 | instagram | reel | Reel: 4 checks before you pay a deposit | video/four-checks.mp4 |

Christmas Day is left empty on purpose. Loaded into the calendar with `mkt calendar add calendar.json`; see it with `mkt calendar list`.

## Publishing

- X (x1, x2, x3): after approval, `mkt approve ID`, then `mkt schedule ID --at <time> --confirm`; the publisher routine (or X's own scheduler) posts them. See modules/publishing.md.
- Threads, Instagram, Facebook, LinkedIn, YouTube: manual. Files and captions are ready here; mark each `manual`, then `published` with its link.

## Measurement

Record numbers on day 3 with `mkt metrics ID --source ...`: impressions or views, likes, comments, shares, saves, link clicks.
Compare the two Reels (story vs checklist) and the X post vs the X thread. Run `mkt report` after the campaign. Under 5 measured posts, treat results as hints only.
