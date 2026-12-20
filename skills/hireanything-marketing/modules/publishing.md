# Signing in, publishing and scheduling

Everything here runs on your cloud computer: the shell (`mkt`) and your browser. Nothing needs my PC, a local app or a server.

## Two ways to publish

| Route | Used for | Needs | Works unattended (routines) |
|---|---|---|---|
| **Browser** (default) | Every platform: X, Threads, Instagram, LinkedIn, Facebook, YouTube | I sign in once in your cloud browser | Yes, if the site does not ask for a check |
| **X API** (optional, X only) | X posts, threads, images and video, links and numbers | An X developer app and API credits, then `mkt x login` once | Yes |

`mkt publish ID` picks the route by itself: X API when `mkt x status` shows `signed_in: true`, otherwise it returns a **browser task**.
Grok Bot's own X access (search, the X plugin) is for reading; do not claim it can post.

## First use: check the sign-ins

1. `mkt x status`. If `signed_in` is true, X goes through the API.
2. For every platform I want to use, open its site in your browser and see whether HireAnything's account is signed in.
3. If not: open the sign-in page, use my saved Vault login if there is one, otherwise hand the computer to me with the page open and say "Please sign in to <site> in the computer, then tell me to continue." I complete passwords, codes, passkeys and checks myself.
4. Browser sessions stay signed in on your computer. If a site signs out later, do the same again. Never ask for a password or code in chat.

## X through the API (only if I want it)

1. I create an app at developer.x.com: User authentication settings → OAuth 2.0, App permissions **Read and write**, Type of App **Native App**
   (then there is no client secret), Callback URI `http://127.0.0.1:4310/x/callback`. The app needs API credits for posting.
2. I give you the **Client ID** (it is an identifier, not a password). Run `mkt x setup --client-id <ID>`.
3. `mkt x login`. Open the `open` address in your browser. I sign in to X there and press Authorize.
4. X sends the browser to `http://127.0.0.1:4310/x/callback?...` and the page cannot load. That is expected: nothing listens there.
   Copy the full address from the address bar and run `mkt x login --finish "<address>"`. It works once, for 15 minutes.
5. `mkt x status` should show the username and `can_upload_media: true`. The token is kept in `~/.config/hireanything-mkt`, readable only on your computer, and renews itself.
   If it expires or is revoked, `mkt` says so: run `mkt x login` again. `mkt x logout` revokes it.

## Publish now

1. The piece is saved (`mkt post` / `mkt thread`), I saw the preview, I said "now" and gave a clear yes → `mkt approve ID`.
2. `mkt publish ID`.
   - **X API**: uploads the media, posts (a thread as a reply chain), and answers with `url`. Tell me the link.
   - **Browser task**: open `open`, follow `steps` with exactly the `parts` and `files`, post, copy the link, run the `after` command
     (`mkt published ID --url LINK`). Tell me the link.
3. If `mkt` answers that X gave no clear answer, the item becomes `uncertain`: do **not** post again. Check the profile and either record the link with `mkt published` or tell me.

## Schedule

1. I give a time in my words. `mkt schedule ID "<my words>"` reads it back in Asia/Kolkata with the UK time, and saves nothing. Tell me: "That is Monday 21 December 2026, 10:00 AM IST (4:30 AM in the UK). Shall I schedule it?"
2. After my yes (and `mkt approve ID` if not done): run the `then` command it gave, `mkt schedule ID --at <time> --confirm`.
3. It must be **persistent**, meaning it publishes while my PC is off, your app is closed and nobody is watching. Two ways:
   - **The site's own scheduler** (best for browser posts, when it has one): the answer has an `on_site_option` browser task. Do it, entering the time in the time zone the site shows
     (your cloud browser may not be on Indian time; the task gives the UTC time). When the site confirms, run `mkt scheduled ID --on-site`.
   - **The publisher routine**: one Grok Bot routine runs `bin/mkt due` every 15 minutes. It posts approved items whose time has come (X through the API; others become browser tasks for that run).
     Posts go out within 15 minutes after their time. More than 6 hours late, it marks them `missed` and does not post.
4. **Check before you say it is scheduled**: `mkt routine`. `running: true` means `mkt due` ran in the last 2 hours. If not, the answer says how to create the routine:
   ask yourself to "Create a routine called HireAnything publisher that runs every 15 minutes with this instruction: …" (the instruction is in the answer),
   then I open it, check **When to run**, and press **Test**. Only after a run shows up in `mkt routine` say the post will publish on time.
5. A routine raises approval cards that expire after 30 minutes, so all approval happens before scheduling, never inside the routine.

## Repeats and campaigns

- "Every day at 7 PM" needs one approved post per day: `mkt schedule ID1 ID2 ID3 "every day at 7 PM"` gives each post its own day. Never repeat the same text.
- "This campaign over the next 7 days": give each post its date in the calendar (modules/campaigns.md), show the week, then schedule each approved post.
- `mkt drafts` shows what is waiting; `mkt check ID` shows one item's status, its checks and whether it is live on X.

## Autonomous mode (off unless I switch it on)

It is on only when `config/marketing.json` has `"mode": "autonomous"` **and** I switched it on in this chat. Even then:

- Only platforms in `autonomous.platforms`, at times in `autonomous.windows`, at most `autonomous.max_per_day` posts.
- Only content types in `autonomous.allowed_types`, built only from facts in `knowledge/brand.md`.
- Never: announcements, prices or offers, competitors, news or tragedies, politics, replies to people, anything a check flags.
- Every autonomous post is logged in the calendar with its link, and I get a summary at the end of the day.
- If anything is unclear, fall back to approval mode for that piece.
