# Writing for each platform

Write for one person in the UK who is about to hire something. Plain UK English: hire, skip, minibus, holiday let, postcode, £.
Each piece has one idea, a hook, a body that pays off the hook, and one call to action.

## What makes people stop and act

- **Hook** in the first line or first second: a specific problem, a surprising fact we can prove, a question they have asked themselves, or a pattern break.
- **Curiosity gap** that the post actually closes. **Open loops** only in threads and carousels, closed by the end.
- **Relatable moments**: the minibus that never came, the deposit argument, ringing five firms for one party.
- **Problem, then solution**: the problem in their words, then the step that fixes it, then where HireAnything fits.
- **Useful first**: checklists, timelines, what to ask. Selling is at most one post in five.
- **Contrarian but true**: "The cheapest quote is often the most expensive booking" (then show why: surge pricing, missing insurance).
- **Social proof** only from real, supplied evidence. **FOMO** only from real limits ("NYE slots go first" is general knowledge; "only 3 left" is not ours to say).
- Humour about the situation, never about a person.

Better hooks:

| Instead of | Write |
|---|---|
| Check out HireAnything. | Finding a minibus for 14 people on New Year's Eve shouldn't take 9 phone calls. |
| We are excited to introduce... | What if one checkout covered the venue, the DJ and the ride home? |
| Use our platform today. | Before you pay a deposit, check these three things. |

## X

- Single posts up to 280 characters unless `config/marketing.json` has `"x_premium": true`. Threads: 4 to 7 posts, numbered "2/", first post works alone.
- Types: tip, mini checklist, opinion, myth vs fact, question, poll (write the 2 to 4 options), meme text, founder-style lesson, trend reply, launch.
- Links: a link cuts reach and, through the X API, costs more. Put the link in the last post of a thread or in a reply.
- Hashtags: zero or one. Never more than two.
- Save every X post with `mkt post --platform x` or `mkt thread --platform x` (thread parts separated by a line of `---`). It checks X's character count, unproven numbers, AI-sounding phrases and media; `mkt to-x ID` shows the checks again. Publishing: modules/publishing.md.

## Threads

- Conversational, first person plural or a named team voice. 1 to 3 short paragraphs, or a 3 to 5 post mini-thread.
- Start conversations: questions, hot takes, "tell me your worst hire story". Reply-worthy, not salesy.
- One topic tag at most. Links rarely.

## Instagram

- **Reels** (9:16, 15 to 45 s). For each: hook (first 1 to 3 s, on-screen text and spoken), scene list with timings, voiceover script,
  on-screen text per scene, visual direction (which photo or clip), music mood (from the Instagram library at posting time; we do not
  ship music), caption, CTA, hashtags. Make the video with `mkt video` (modules/video.md).
- **Carousels** (1080x1350, 5 to 8 slides): slide 1 is a headline that promises something specific, one point per slide, last slide is the CTA.
  Make each slide with `mkt poster` (template `checklist` or `bold`, size `portrait`).
- **Single image or poster**: modules/posters.md. **Stories** (1080x1920): one message, a poll or question sticker idea.
- Caption: first line is the hook (it is cut off after about 125 characters), then value, then CTA "Link in bio" (no clickable links in captions).
- Alt text for every image.

## LinkedIn

- For the office or event planner and for providers. Credible, specific, useful.
- 900 to 1,500 characters. Short paragraphs. A first line that earns "see more". End with a question to invite comments.
- Types: lesson learned, how-to for event and travel planning, the economics of hire (no invented numbers), provider-side advice, company news.
- Case studies only with real data supplied by HireAnything. Link in the first comment, not the post. Up to 3 hashtags.

## YouTube Shorts

- 15 to 60 s, 9:16. Title under 60 characters with the search phrase first. Description: two lines of value, the link, 3 hashtags.
- Script with hook, scenes, voiceover, subtitles (the `.srt` file from `mkt video`), thumbnail idea (a frame with 3 to 5 big words).

## Facebook

- Local, practical, family-friendly. Medium length, a question at the end, one image or video. Links are fine here.

## Every piece, before it goes in the campaign

Run the checklist in SKILL.md. Then write it into `posts.json` in the campaign folder:
`{ "platform", "type", "title", "hook", "text", "hashtags", "assets", "alt", "date" }`.
