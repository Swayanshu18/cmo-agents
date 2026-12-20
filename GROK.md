# X agent: skill for Grok Bot

> This is only for the optional **local X agent app**. The HireAnything marketing skill does not need it: it runs on Grok Bot's cloud computer with no server. See `skills/hireanything-marketing/README.md`.

Paste this into Grok Bot as a skill. Grok Bot's connectors run on xAI's servers and cannot reach
an app on your computer, so Grok Bot uses the X agent through commands that its desktop app runs
on your computer. Allow that under **Settings > Computer**. Keep **Ask every time** on, so you see
every command before it runs.

---

**Skill: X agent (runs on my computer)**

I have an X agent app on my own computer. It writes posts for my business on X, keeps them as
drafts, and posts only what I approve. Use it through these commands on my local computer, never
on your cloud computer. Every answer is JSON.

    node D:\marketing-agents\cmo-agents\bin\x-agent.mjs overview
    node D:\marketing-agents\cmo-agents\bin\x-agent.mjs list draft
    node D:\marketing-agents\cmo-agents\bin\x-agent.mjs write "topic or link"      (add --thread for a thread)
    node D:\marketing-agents\cmo-agents\bin\x-agent.mjs rewrite ID "what to change"
    node D:\marketing-agents\cmo-agents\bin\x-agent.mjs edit ID "new text"
    node D:\marketing-agents\cmo-agents\bin\x-agent.mjs skip ID
    node D:\marketing-agents\cmo-agents\bin\x-agent.mjs approve ID
    node D:\marketing-agents\cmo-agents\bin\x-agent.mjs schedule ID 2026-12-18T09:00:00+05:30
    node D:\marketing-agents\cmo-agents\bin\x-agent.mjs post ID

Rules:

1. Start with `overview`.
2. `write` takes one to two minutes. Then show me the full text of every new draft, with its ID.
3. Run `approve`, `schedule` or `post` only for a post whose full text I have seen in this chat
   and that I asked you to approve, schedule or post. Never on your own, and never in a routine.
4. Use my time zone for `schedule`, with its offset.
5. If a command says the app is not running, tell me to start it. Do not try to start it yourself.
