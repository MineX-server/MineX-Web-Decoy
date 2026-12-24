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
* Each address gets about 12 requests a second. The page stops for the day after 600 MB (`DAY_MB`).

## What the numbers mean

Programs name themselves in the user agent. "Claude" is what a visitor claims to be. An AI that drives a normal browser
counts as a person. Matches count from the first move to the last, and a pause counts as one minute at most.

Visitors appear as a number. The page never shows an address, a match id or free text that a visitor wrote.

## Check

    node showcase/test.mjs

## The pictures

`arena.webp` and `sunset.webp` are real pictures of the arena, taken with our own client in a private copy of the field.
The big one is exactly side-on, so one block has the same width all along the bridge and the page can put both fighters
where they stand in the match. `fighters.webp` holds the two players cut out of real frames, and `front.webp` the pillars
that stand in front of them.
