# Publishing and scheduling

## What can be published from here, today

| Platform | How | Status |
|---|---|---|
| X | The X agent app on my computer: `mkt to-x ID` adds the post as a draft, then it is approved and posted or scheduled there (`x-agent approve`, `x-agent post` or `x-agent schedule`, or in the app). | Works once I have signed in to X in the app |
| Threads, Instagram, Facebook | Meta's APIs need a Meta developer app, a business account and app review. Not set up. | **Manual**: you prepare the files, I post |
| LinkedIn | LinkedIn's posting API needs an approved developer app. Not set up. | **Manual** |
| YouTube | YouTube Data API needs a Google Cloud project and OAuth. Not set up. | **Manual** |

`config\marketing.json` lists this. If a platform later gets access, it will say `"publish": "api"` there with the command to use.
Never claim something was published unless the tool returned a link, or I told you I posted it.

For manual platforms, make a ready-to-post folder for each piece: the image or video, `caption.txt` (caption with hashtags),
`alt.txt`, and for YouTube `title.txt` and the `.srt`. Mark the calendar item `manual`. When I say I posted it, ask for the link and run
`mkt calendar set ID --status published --url LINK`.

## Approval mode (default)

1. Show me each piece in full (text and media) with its date.
2. I approve, change or skip each one. Only approved pieces move on: `mkt calendar set ID --status approved`.
3. For approved X posts: `mkt to-x ID`, then `x-agent approve DRAFT_ID` and either `x-agent schedule DRAFT_ID <time with offset>` or
   `x-agent post DRAFT_ID` only if I asked to post now. The X agent posts scheduled items while its app is running.

## Autonomous mode (off unless I switch it on)

It is on only when `config\marketing.json` has `"mode": "autonomous"` **and** I switched it on in this chat. Even then:

- Only platforms listed in `autonomous.platforms` (today only `x` is possible), only at times in `autonomous.windows`, at most
  `autonomous.max_per_day` posts.
- Only content types in `autonomous.allowed_types`, built only from facts in `knowledge\brand.md`.
- Never: announcements, prices or offers, anything about competitors, news or tragedies, politics, replies to people, anything the X agent flags.
- Every autonomous post is logged in the calendar with its link, and I get a summary at the end of the day.
- If anything is unclear, fall back to approval mode for that piece.

## The X agent in short

`x-agent overview` (account, counts) · `x-agent list draft` · `x-agent add "text" ["post 2" ...] --topic T` · `x-agent approve ID` ·
`x-agent schedule ID 2026-12-22T12:30:00+00:00` · `x-agent post ID` · `x-agent list posted` (with links and numbers when available).
