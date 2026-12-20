# Analytics and learning

Only real numbers count. Never estimate, guess or round up reach, clicks or sign-ups. If we have no numbers, say so.

## Get the numbers

| Platform | Where they come from |
|---|---|
| X | With the X API signed in: `mkt metrics --from-x` reads the real numbers of every published X post and records them (source "X API"). Without it, open each post's analytics on x.com in your browser and record what it shows with `mkt metrics ID --source "X post analytics" ...`. |
| Instagram, Threads, Facebook | I read Insights in the app and give them to you, or send screenshots. |
| LinkedIn | Post analytics on linkedin.com. |
| YouTube | YouTube Studio. |
| Website visits and sign-ups | Only from HireAnything's own analytics. Use links with UTM tags so they can be told apart: `https://hireanything.com/?utm_source=x&utm_medium=social&utm_campaign=new-year-sorted` |

Record them against the calendar item:
`mkt metrics ID --source "Instagram Insights" --impressions 1200 --reach 950 --likes 48 --comments 6 --saves 21 --shares 4`

Known fields: impressions, reach, likes, comments, shares, reposts, saves, clicks, views, watch_seconds, followers_gained, signups.
Record a few days after posting (day 3 is a fair point to compare posts), and again at day 7 if you like; the latest record counts.

## Learn from them

`mkt report` gives the best hooks, and average engagement rate by platform, by type and by hour (UTC), from recorded numbers only.
It says when there are too few posts to conclude (under 5).

When asked "what should we post next":

1. Run `mkt metrics --from-x` (if X API is signed in), then `mkt report`.
2. Name what worked and what did not, with the numbers and the number of posts behind each claim.
3. Recommend the next 3 to 5 pieces: repeat the winning format or hook style with a new topic, test one new thing, drop what failed twice.
4. Say how sure you are. Two posts are an anecdote, not a pattern.
