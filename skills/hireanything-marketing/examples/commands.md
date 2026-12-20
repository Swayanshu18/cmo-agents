# Requests and what to do

| Request | Steps |
|---|---|
| "Research today's trending AI and startup topics and create 5 marketing posts" | research.md (mkt trends + X search, fit test) → content.md (X) → show 5 with sources for each trend |
| "Create a 7-day marketing calendar based on current trends" | research.md → campaigns.md (schedule) → posts.json + calendar.json → `mkt calendar add` → show the week |
| "Find a trending meme and adapt it into a poster" | research.md (a meme format that is free to use and safe) → posters.md (`bold` template; AI background only after cost OK) |
| "Create a 30-second cinematic ad" | video.md: script, 6 scenes; Grok Imagine clips after cost OK, else photos → `mkt video` |
| "Generate 3 Instagram Reels" | content.md (Reels) → video.md, 3 specs → `mkt video` ×3 → captions and hashtags |
| "Educational thread about the problem HireAnything solves" | content.md (X thread, 5 to 7 posts, link in the last) → `mkt thread --platform x` → preview → ask when → after a yes, `mkt approve` and `mkt publish` or `mkt schedule` |
| "Research competitors and find 10 opportunities" | research.md section 4 with knowledge/competitors.md → table of gaps with links → update competitors.md |
| "Product launch campaign with videos, posters, threads and posts" | campaigns.md (full deliverables) → all modules → one folder, one calendar |
| "Find trending hashtags and optimise today's content" | hashtags-seo.md (check tags on the platforms today) → edit today's calendar items |
| "LinkedIn thought-leadership post from today's startup news" | mkt trends (BBC Business, Product Hunt, Hacker News) → content.md (LinkedIn) with the source link |
| "Funny meme about finding the right person for a task" | content.md (humour about the situation) → posters.md → show text and image |
| "Analyse our previous posts and recommend what next" | analytics.md: `mkt metrics --from-x`, `mkt report` → recommendations with how sure you are |
| "Prepare tomorrow's content for approval" | campaigns.md, daily routine |
| "Run a complete campaign for the next 7 days" | campaigns.md → show everything → after approval: `mkt schedule` each post; X through the API or browser, others through the browser; check `mkt routine` |
