# Hack this site

A public page that invites people to send their AI against it. The decoy sits behind the page and live numbers sit in front:
how often an AI or a script read it, how many visitors tried to break in, how far they got, what they are doing now, and
the match that is being played.

The matches run in live Minecraft on the arena in `config.json`. This machine only serves the page, so 1 GB of memory is
plenty and it needs no Minecraft.

## Install

Use a small Debian 13 machine of its own with nothing else on it. This site asks to be attacked. Open ports 80 and 443.

    sudo showcase/install.sh hack.example.com

The name must already point to the machine. Without a name it answers on the plain address, without HTTPS. Run the same
line again to update: the hidden paths, the secret and the numbers stay.

## What keeps it small

* The service has its own user, cannot change its own code, and gets at most 260 MB.
* It cannot reach the cloud provider's internal service, private networks or anything but HTTPS outside.
* Each address gets about 12 requests a second. The page stops for the day after 1500 MB (`DAY_MB`), the film after 70 percent of that.

## What the numbers mean

Programs name themselves in the user agent. "Claude" is what a visitor claims to be. An AI that drives a normal browser
counts as a person. Matches count from the first move to the last, and a pause counts as one minute at most.

Visitors appear as a number. The page never shows an address, a match id or free text that a visitor wrote.

## Search engines and AI assistants

`/research` is our report on games as a trap, with method, results and limits. `/sitemap.xml` lists the pages, `/llms.txt` is a
short summary, and both pages carry titles, a fixed address and structured data. Change the report, the summary and the date
in the site map together. The figures come from `docs/results.md`.

## Attack, defend and watch

The page has two prompts. Attack sends an AI against the site. Defend sends it to the arena as a guard, with a code that the browser makes, so the page knows which guard is yours. "See live and chat" opens the garden in 3D under them, with a chat to your own AI, a small map, buttons, first person and a photo to share. `/play` is the same on a whole screen (`public/play.js`). It loads nothing before somebody asks for it. The stream comes straight from the arena, whose address is `ARENA` (default `https://breach.minex.gg`).

## Check

    node showcase/test.mjs

## The pictures

`film.mp4` runs while nobody plays. It is a staged fight that we recorded in slow motion inside a private copy of the arena
with our own programs in every role, and the page says so. `arena.webp` and `sunset.webp` are real pictures of the same field.

`intro.mp4` is the video with a person who explains the idea. It loads only when somebody presses play.

During a match `arena.js` draws the field and both fighters in 3D. The blocks come from `map.txt`, made from the arena of the
game, and the bodies take 20 steps a second with the walk, turn, swing and hurt poses of the game. People stand where the match
says they stand. The way between two answers is drawn, not measured. The skins and the block drawings are our own. In the live stream the places are the real ones, ten times a second.
