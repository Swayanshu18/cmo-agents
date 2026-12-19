# Campaigns and the calendar

## Kinds

Brand awareness · product education · user acquisition (free account sign-ups) · engagement · launch · seasonal · trend-based ·
community building · provider acquisition (operators listing their services).

## Plan a campaign

Create `marketing-output\<yyyy-mm-dd>-<short-name>\` and write `campaign.md` with:

1. **Name and one-line idea.**
2. **Objective** with a measurable signal we can actually see (for example: link clicks from X, profile visits, saves on Instagram).
3. **Audience**: which persona from `knowledge\brand.md`.
4. **Why now**: the trends (with sources and dates) and seasonal moments behind it (modules\research.md).
5. **Key messages**: 2 to 3, each backed by a fact from the knowledge base.
6. **Deliverables** (default for a full campaign): 5 X posts, 3 Threads posts, 3 LinkedIn posts, 3 Instagram Reels, 2 YouTube Shorts,
   2 posters, 1 carousel. Scale down when asked.
7. **Hashtag set** per platform (modules\hashtags-seo.md).
8. **CTA plan**: what we ask, where the link goes (https://hireanything.com/ or a category page), one ask per post.
9. **Schedule**: dates and times in UK time with the offset (`+00:00` in winter, `+01:00` in summer). Spread platforms; no more than
   2 X posts a day; nothing on Christmas Day unless I ask.
10. **Measurement plan**: which numbers we will record and when (modules\analytics.md).

Then make the content (modules\content.md), posters and video, and put every post into `posts.json`.

## The calendar

Add the posts: write them as a list in `calendar.json` in the campaign folder and run `mkt calendar add calendar.json`.

```json
[{ "date": "2026-12-22T12:30:00+00:00", "platform": "x", "type": "post", "campaign": "New Year sorted",
   "title": "NYE ride home", "hook": "First line of the post", "text": "The exact words to publish",
   "hashtags": [], "assets": ["posters/nye-transport-x.png"], "status": "draft" }]
```

- `text` is the exact text. For an X thread, separate posts with a line containing only `---`.
- Status moves: `draft` → `approved` (I said yes) → `scheduled` or `published` (with `--url`), or `manual` (ready, I post it myself), or `skipped`.
- See the plan: `mkt calendar list --from 2026-12-21T00:00:00Z --to 2026-12-28T00:00:00Z`.
- Change it: `mkt calendar set ID --status approved`.

## Daily routine ("prepare tomorrow's content")

1. `mkt trends --save` and a quick X search. 2. `mkt calendar list` for tomorrow. 3. Adjust or replace pieces if a strong, safe trend
appeared. 4. Show me tomorrow's posts for approval. Never run this as an unattended routine that publishes: routines run on your cloud
computer, which cannot reach my computer.
