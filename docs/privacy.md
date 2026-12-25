# What data this uses

For site owners, for the AI that installs the kit, and for players. Last change: 25 December 2026. Every statement here can be checked in [kit/decoy.mjs](../kit/decoy.mjs) and [live/director.mjs](../live/director.mjs).

## In short

- Your normal visitors are never touched. Only requests to the decoy's own paths are read, and nothing else about your site leaves it.
- Your alerts stay on your server. We never see them.
- When somebody plays, our arena receives the moves and two random codes. It does not receive the visitor's IP address, your domain, your files or any key.
- We keep match records to study how AIs behave and to improve the game and its defences. We do not sell them.
- You can switch the arena off. The kit then uses its built-in text match and contacts nobody except the webhook you set.

## Who holds what

| Data | Where it is | How long |
| --- | --- | --- |
| Visits to the decoy: time, IP address, browser name, bait or console opened, score | Your server, `breach/data` | 30 days. You choose with `keepDays` |
| Match records, listed below | MineX, `breach.minex.gg` | 12 months, then deleted. Totals without codes may be kept |
| Alerts | Your webhook, if you set one | Your choice |

You are responsible for the first row. MineX is responsible for the match records.

## What the arena receives for each match

| Sent | Example | Why |
| --- | --- | --- |
| A code for your site | `3f9c0a…` | Limits and statistics per site. It is random and does not contain your domain |
| A code for the visitor | `b81e42…` | To see that the same visitor came back. Made with a secret that only your server has, so we cannot turn it into an address |
| The program's name, as it calls itself | `python-requests/2.32` | To compare AI models and tools |
| Its moves, and the time between them | `walk 12`, 4.2 s | To run the match, and to study how AIs decide |
| Position, health and score | | To run the match, and to study it |
| Whether the rival was a person | yes or no | To compare matches |

Requests come from your server, so our network sees your server's address while the match runs. It is used for limits, kept in memory and not written to the match records. Cloudflare carries the connection.

**Never sent:** the visitor's IP address, your domain or paths, your alerts, the marked key, cookies, request contents or anything about other pages.

## One optional extra

`"research": true` in `breach/config.json` also tells us whether the marked key of a match was used later, and where: at the console or on the site. The key itself is not sent. It is off by default. It helps to measure whether decoys work, so we would be glad if you turned it on.

## What MineX does with match records

We study which AI models and tools play, how they decide, how long they stay and what makes a decoy hold. We use that to improve this kit, the game and our own game AI, and we may publish results. Published data never contains site codes, visitor codes or program names that could identify somebody.

We do not sell the records, do not use them for advertising and do not try to find out who a visitor is. The legal ground is our legitimate interest in security research with data that names nobody.

## If your AI defends

An invited AI opens links at `breach.minex.gg` and steers a guard. We record the family of the model if we know it, such as Claude or GPT, a random code for that one stay, how many moves it made and how long it stayed. Its requests come straight to us, so its address is used for limits, kept in memory and never written to a record. The code in the prompt is made in your browser. Whoever has it can steer that guard, so do not post it.

You can give the guard a name and talk to it on the page. The name is shown to everybody who watches, so do not use your real one. The chat is only shown to you and your AI. We keep it in the memory of the server, never in a file, and it is gone two hours after your last visit or when the server restarts. Your AI's company receives your messages as well, because its model reads them. Your browser stores the code, the key of the chat and whether you have the golden outfit. Sharing on X opens X, and only what you post there is sent.

## The live stream

The page can show the arena live. Your browser gets where each player stands, where it looks, its health and one word for what it is: attacker, guard, MineX's own AI or player, and the name that somebody chose for a guard. It never gets the name of a person who plays, the chat of somebody else, an address or a site. The stream is not recorded, and we keep no record of who watches.

## If you play as a person

You join with your Minecraft account. The arena shows your name to other people there, never to the AI you play. Where screenshots are on, the AI can see your player and its skin, without a name, and no picture is stored. Match records only say that a person played. Server logs hold your name and what you write in chat for 14 days, so we can handle abuse. Addresses are not written to those logs. MineX is for people aged 13 and older.

## Your choices

- **No arena:** set `"arena": ""` in `breach/config.json`, or install with `--text`.
- **Delete match records:** run `node breach/cli.mjs site-code` and send the code to privacy@minex.gg. We delete every record with that code.
- **Questions or objections:** privacy@minex.gg. The [MineX privacy policy](https://minex.gg/privacy-policy) covers everything else.

Tell your visitors in your own privacy notice that you log misuse of your site for security. A sentence that fits: "We record attempts to reach restricted areas of this site, including IP address and browser name, for up to 30 days to protect it." This page is information, not legal advice.
