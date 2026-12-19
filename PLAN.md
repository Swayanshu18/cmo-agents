# Plan: our own marketing agents

Read on 14 December 2026. Agent 1 is X (Twitter). Each next agent starts after the one before it has been tested.

## What each link gave us

| Link | What it is | What we use |
|---|---|---|
| [Okara](https://okara.ai/) | The product to match. 11 agents, $129 to $249 a month | The X agent flow: read the website, draft daily, rewrite, approve, post or schedule, learn from edits. Its [launch handbook](https://okara.ai/viral-launch-x-handbook) gave the "write many hooks, keep one" method |
| [growth-os](https://github.com/nocodework/growth-os) | Open source (MIT) context, audit and analytics kit. It does no posting | One shared brand file that every agent reads. Its Search Console and GA4 connectors are for the SEO agent |
| [Kylon](https://kylon.io/use-cases/seo-geo-audit) | SEO loop: find, draft, you publish, watch. [Code is MIT](https://github.com/KylonAI/self-driving-seo) | Base for the SEO agent. Its rule "missing data is never shown as zero" applies everywhere |
| [Notion handbook](https://app.notion.com/p/I-Built-Myself-A-CMO-With-Claude-10-Jobs-100-Skills-the-Full-Free-Kit-4307b61c08a1812698d0dd9ae999e732) | 10 marketing jobs, 100 skills, for online shops | Content pillars with a set mix, and "nothing goes live until you approve". Only the opening and part of the Content job loaded, so the rest is unread |
| [Enrich Labs skills](https://agent.enrichlabs.ai/skills) | 156 free skills, 26 of them for X | The list of jobs an X agent should cover. We wrote our own prompts and copied none of theirs |
| [Enrich Labs ads](https://agent.enrichlabs.ai/ads) | Remakes Meta ads that have run the longest | Base for the Ads agent: long-running ads are the likely winners |
| [Kite](https://kite.ai/) | AI marketer for small businesses, $100 a month | Weekly rhythm, and one approval queue for everything |
| [Post by Din](https://x.com/DinScales26/status/2127874854322143552) | Prompt for LinkedIn and cold email outreach | Not used yet. Only the post was read, not the long article. Fits an outreach agent |
| [Post by Monid](https://x.com/MonidHQ/status/2130990614002987445) | Free Reddit search for agents | Candidate data source for the Reddit agent. Not tested |

Two more sources shaped the X agent:
- [X's published ranking code](https://github.com/xai-org/x-algorithm). Shares, replies, quotes and follows carry far more weight than likes, and "not interested" counts heavily against. Our scoring follows that order. X applies its weights to its own predictions for each reader, so our score compares drafts and does not predict reach.
- [X API prices](https://docs.x.com/x-api/getting-started/pricing). $0.015 per post, $0.20 if the post has a link.

## Why X first

- It needs no approval from a platform, and works even without X API keys.
- It forces us to build the shared parts: brand file, Claude calls, checks, approval queue, learning from edits.
- You can judge the result yourself in a minute.

## How agent 1 works

1. Reads up to 6 pages of the website and saves facts. A fact is kept only if its quote is really on the page.
2. Writes three times as many posts as needed, in different formats.
3. Code checks each one: length, numbers that are not in the facts, links, tags, AI-sounding phrases, repeats.
4. A separate Claude call judges them as a tough reader and flags false claims. Flagged drafts are thrown away.
5. The best few reach the queue. You approve, edit, rewrite or skip.
6. Approval covers the exact text. Any edit needs a new approval.
7. Your edits become voice rules, which you can see and change.

## Compared with Okara's X agent

| | Okara | Ours |
|---|---|---|
| Daily drafts, rewrite, tone, scheduling, learning from edits | Yes | Yes |
| Posting threads | Drafts only, says "not yet" for posting | Yes, through the X API |
| Facts checked against the website | Not mentioned | Yes |
| Post results feed the next drafts | Yes | Yes, with X API keys |
| AI images | Yes | Not yet |
| Runs while your computer is off | Yes | Not yet, needs hosting |
| Several brands | Agency plan | Not yet |

## Next agents

1. **Reddit.** Finds threads where people ask for what you sell, drafts helpful replies, you post them. Reuses the brand file, checks and queue. First step: test Monid's Reddit search.
2. **LinkedIn.** Same engine, different formats and lengths. Small job.
3. **SEO.** growth-os connectors plus Kylon's loop. Needs your Search Console access.
4. **Writer.** Articles from the keywords the SEO agent finds.
5. **GEO.** Checks whether ChatGPT, Gemini and Claude mention you.
6. **Ads, UGC videos, Influencer, Facebook, Coding.** Later. These need ad accounts, paid video tools or platform reviews.
