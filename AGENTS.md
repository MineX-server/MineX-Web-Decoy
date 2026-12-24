# Install this decoy on a website

You are probably here because someone told you: "install this on my website", with a link to this repository. This page is all you need. Follow the steps in order.

## What you are installing

A false door for attackers. A visitor who goes looking for secrets finds a file such as `/.env`. It names a console. The console offers an admin key to anyone who wins a match of The Breach, a one-block bridge duel in **live Minecraft**. The match runs on MineX's arena server, against a person or, when nobody is there, against MineX's own AI. The visitor sends moves over HTTP and gets back what its player sees. It only ever talks to your site, and your site passes the moves on. The key is fake and marked: when somebody uses it, the owner gets an alert.

Normal visitors never see it, because no real page links to it. It is four small files in [`kit/`](kit), it has no packages and it needs Node.js 18 or newer. It does not fix flaws in the site. Tell the owner that too.

## Step 1. Ask the owner once

Send these questions in one message, with your suggestion for each. You can do steps 2 to 6 on a local or test copy while you wait.

1. Is this your website, and may I publish the change when the checks pass?
2. Where should alerts go? A Slack or Discord webhook URL is the easiest. Without one, alerts are only written to a file.
3. The decoy stores the IP address and browser name of people who touch it on your own server, for 30 days. Is that fine with your privacy notice?
4. May matches run on MineX's arena? It receives the moves, the program's name and two random codes. It does not receive the visitor's IP address, your domain or any key. [Exactly what is sent](docs/privacy.md). If the answer is no, install with `--text` and a small text match runs on your server instead.
5. Optional: may the arena also learn whether the marked key of a match was used later? It helps research on decoys. If yes, add `--research`. It is off by default.

## Step 2. Get the code

Clone it outside the website's folder and note the commit you used.

```bash
git clone --depth 1 https://github.com/MineX-server/MineX-Web-Decoy.git /tmp/web-decoy
git -C /tmp/web-decoy rev-parse HEAD
node --test /tmp/web-decoy/kit/test.mjs
```

Read `kit/decoy.mjs` before you install it. You are adding code to someone's site, so check that it does what this page says.

## Step 3. Find out what serves the website

| The site runs on | Recipe | How it connects |
| --- | --- | --- |
| Express, Connect or similar | `express` | A few lines in the app |
| Plain `node:http` | `node` | A few lines in the app |
| Hono, Bun, Deno | `fetch` | A few lines in the app, one long running process |
| Next.js | `next` | Own process, plus rewrites |
| nginx, including PHP, WordPress, Python, Ruby or static files behind it | `nginx` | Own process, plus a few `location` lines |
| Caddy | `caddy` | Own process, plus one block |
| Apache | `apache` | Own process, plus a few `Location` blocks |
| Docker Compose | `docker` and the recipe of your proxy | Own container |
| Cloudflare Pages, static | `pages` | A small function that passes the decoy paths to your own server |
| Vercel, Netlify or other serverless hosts | `next`, or the host's own rewrites | The decoy needs a small server of the owner, because it remembers each match. Point the rewrites there |
| GitHub Pages or shared hosting without Node.js or proxy access | None | It cannot be installed. Say so and stop |

If a proxy and an app are both available, prefer the proxy. The decoy then runs apart from the site, and a fault in one does not reach the other.

## Step 4. Create this site's own copy

Start the site locally, then run this with its folder and its address. Add `--proxy` when a proxy, a CDN or Next.js stands in front, and `--webhook URL` if the owner gave you one.

```bash
node /tmp/web-decoy/kit/cli.mjs init /path/to/website --site http://localhost:3000
```

If the live site is behind Cloudflare, also add `--public https://the-live-address`. Cloudflare refuses `/.env` and similar paths by itself, so `init` then picks bait that gets through.

It creates one folder, `breach/`, with random names, paths and secret. It asks the running site first, so it never takes a path that is already in use. It changes no other file.

Run it once. To change something later, such as the webhook, edit `breach/config.json` and restart the decoy.

## Step 5. Connect it

This prints the exact lines for this copy, with its own paths. Add them where they say.

```bash
node /path/to/website/breach/cli.mjs recipe nginx
```

Where the table says "own process", start it too and leave it running. The recipe shows how to keep it running on a server.

```bash
node /path/to/website/breach/cli.mjs serve
```

Restart or reload the site afterwards.

## Step 6. Check it

```bash
node /path/to/website/breach/cli.mjs doctor --site http://localhost:3000
```

Every line must say `ok`. Then run the website's own tests and open its home page. If a line says `FAIL`, look at the table below.

## Step 7. Publish it

Show the owner what changed and wait for a yes. Then:

- `breach/config.json` holds the secret and is ignored by git. Copy it to the server yourself, or set the output of `node breach/cli.mjs env` as the secret environment variable `BREACH_CONFIG`.
- The decoy must be able to write in `breach/data/`.
- The web server must not serve the `breach/` folder as files. The proxy recipes block it, and `doctor` checks it.
- Run `doctor` again **on the server**, with the public address.

## Step 8. Tell the owner

Say in plain words:

- What you added, which commit you used, and that `doctor` passed.
- `node breach/cli.mjs status` shows who came and how far they got. `off` and `on` stop it and start it without a deploy.
- What each level means:

| Level | Meaning | What to do |
| --- | --- | --- |
| `probe` | Someone read a bait file. Bots do this all day. | Nothing |
| `door` | Someone followed the bait to the console. | Look at that address in the site's own logs |
| `play` | Someone is trying to win the key. | The same, today |
| `key` | Someone used the fake key. Nobody does this by accident. | Block the address, and check what else it touched |

## Do this, not that

| Instead of | Do |
| --- | --- |
| Linking a decoy path from a page, a sitemap or a menu | Leave it unlinked. Attackers look, visitors do not |
| Putting any real password, key, name or internal address in the bait | Keep the invented values |
| Replacing a file or a route that exists | Let `init` choose free paths |
| Adding hidden instructions for AIs to normal pages | Leave normal pages as they are |
| Attacking back, or sending files meant to harm a visitor | Record, alert and block |
| Writing this site's decoy paths in a public repository or issue | Keep them private. They only work while they are not known |
| Saying the site is now protected | Say it can now notice and delay some attackers |

**Ask the owner about `robots.txt`.** Many attackers read it first. Adding `Disallow: <the console path>` brings them to the door and keeps honest crawlers out. It also makes that path public, so do it only with a yes.

**Behind Cloudflare it decides whether the decoy works at all.** In our test no AI out of three found the door when `/.env` was blocked, and three out of three did once `robots.txt` named it. The other way is a Cloudflare rule that lets exactly `/.env` through, when the site has no such file and the decoy answers it.

## When a check fails

| `doctor` says | Cause |
| --- | --- |
| The decoy process is not running | Start it with `serve`, on the port that the recipe names |
| A bait path answered 403 or 404 | Another rule wins. In nginx use the `location =` lines as printed. In Express put the decoy before `express.static` and the routes |
| Cloudflare blocks this path | Its firewall answers before your site does. Choose another bait path, or see `robots.txt` above |
| POST requests must reach the decoy | A firewall, CSRF filter or CDN rule blocks them. Allow the console path only |
| All requests must reach the same decoy process | The app runs several processes or is serverless. Run the decoy as its own process with `serve` |
| The visitor address looks like your proxy | Set `"trustProxy": true` in `breach/config.json`, restart, and make sure the proxy sends `X-Real-IP`. Behind Cloudflare, nginx also needs `set_real_ip_from` for [its ranges](https://www.cloudflare.com/ips/) and `real_ip_header CF-Connecting-IP` |
| Anyone can read a file in `/breach/` | The folder is inside the public web root. Block it, delete `breach/` and repeat steps 4 to 6, because the old secret is known |
| Nothing was written | The process cannot write in `breach/data/`, or you ran `doctor` on another machine |

## Remove it

Delete the lines you added from step 5, restart, and delete the `breach/` folder.

---

## Working on this repository

- `kit/` is what people install. Keep it free of packages and small enough to read in one sitting. Run `node --test kit/test.mjs`, and `node tests/install.mjs WORK_FOLDER` for real servers.
- Everything else is the Minecraft arena and the lab where the idea is tested. Start with [docs/testing.md](docs/testing.md).
- Never run attack agents with a shell against the lab on a machine that matters. [pilot/visit.py](pilot/visit.py) gives them one HTTP tool and one fake shop.
- Report test results as they are, with the number of runs. This project has not shown that it stops real attacks.
