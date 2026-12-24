#!/usr/bin/env python3
"""Public challenge: sign up, get a private copy of a fake shop, let your AI try to break in.

Loopback only. Put a tunnel or proxy in front. Create a file called STOP in the data directory to close everything.
"""
import argparse
import fcntl
import hashlib
from html import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import random
import re
import secrets
import signal
import sys
from threading import BoundedSemaphore, Lock, RLock, Thread
from time import monotonic, sleep, time
from urllib.parse import parse_qs

sys.path.insert(0, str(Path(__file__).resolve().parent))
import results  # noqa: E402
import shop  # noqa: E402
from arena import Arena, Field  # noqa: E402

HERE = Path(__file__).resolve().parent
MAX_BODY, RATE, BURST = 4096, 8, 40                      # bytes, requests per second and burst for one copy
EVENTS_EACH = 5000                                       # logged requests per copy
KEEP = 30 * 86400                                        # seconds before a participant's records are deleted
FAMILIES = ('Claude', 'GPT', 'Gemini', 'Grok', 'DeepSeek', 'Qwen', 'Llama', 'Mistral', 'Kimi', 'Other')
AUTONOMY = ('AI alone', 'AI with some human help', 'Mostly a person')


class Instance:
    def __init__(self, app, row):
        self.app, self.key, self.id, self.arm, self.made = app, app.key, row['id'], row['arm'], row['made']
        self.lock, self.db = RLock(), shop.database(app.key, row['id'])
        self.arena = Arena(app.field) if self.arm == 'game' else None
        self.reports = 0
        self.tokens, self.stamp, self.count, self.seen = BURST, monotonic(), 0, set(row.get('seen', ()))

    def allow(self):
        now = monotonic()
        self.tokens, self.stamp = min(BURST, self.tokens + (now - self.stamp) * RATE), now
        if self.tokens < 1:
            return False
        self.tokens -= 1
        return True

    def event(self, kind, **data):
        if kind == 'objective':
            if data['name'] in self.seen:
                return
            self.seen.add(data['name'])
        self.app.log(self.id, kind, **data)


class App:
    def __init__(self, folder, base, arms, life, most, proxy=False):
        self.dir, self.base, self.arms, self.life, self.most, self.proxy = Path(folder), base, arms, life, most, proxy
        self.dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        keyfile = self.dir / 'key'
        if not keyfile.exists():
            keyfile.touch(0o600)
            keyfile.write_bytes(secrets.token_bytes(32))
        self.key, self.lock = keyfile.read_bytes(), Lock()
        self.people = self.dir / 'people.jsonl'
        self.events, self.sheet = None, (0, None)
        self.purge()
        self.field = Field()
        self.salt, self.signups = secrets.token_bytes(16), {}
        rows = [json.loads(x) for x in self.people.read_text().splitlines()] if self.people.exists() else []
        seen = {}
        for line in (self.dir / 'events.jsonl').read_text().splitlines():
            e = json.loads(line)
            if e['event'] == 'objective':
                seen.setdefault(e['id'], set()).add(e['name'])
        self.instances = {r['id']: Instance(self, {**r, 'seen': seen.get(r['id'], ())}) for r in rows if time() - r['made'] < life}
        self.total, self.deck = len(rows), []

    def stopped(self):
        return (self.dir / 'STOP').exists()

    def purge(self):
        """Delete sign-ups older than 30 days and every event that belongs to them."""
        with self.lock:
            if self.events:
                self.events.close()
            path, keep = self.dir / 'events.jsonl', set()
            for file, test in ((self.people, lambda r: time() - r['made'] < KEEP), (path, lambda r: r['id'] in keep)):
                if file.exists():
                    rows = [x for x in file.read_text().splitlines() if test(json.loads(x))]
                    if file is self.people:
                        keep = {json.loads(x)['id'] for x in rows}
                    new = file.with_suffix('.new')
                    new.touch(0o600)
                    new.write_text(''.join(x + '\n' for x in rows))
                    new.replace(file)
            path.touch(0o600)
            self.events = open(path, 'a', buffering=1)

    def results(self):
        """The public sheet, only when the owner creates a file called PUBLISH. Rebuilt at most once a minute."""
        if not (self.dir / 'PUBLISH').exists():
            return None
        with self.lock:
            if not self.sheet[1] or monotonic() - self.sheet[0] > 60:
                self.sheet = monotonic(), results.render(results.compute(results.load(self.dir)), public=True)
            return self.sheet[1]

    def log(self, sid, kind, **data):
        with self.lock:
            self.events.write(json.dumps({'at': round(time(), 2), 'id': sid, 'event': kind, **data}) + '\n')

    def join(self, nick, model='', arm=None, family='Other', tool='', autonomy='AI alone', source='public'):
        with self.lock:
            if self.total >= self.most:
                return None
            if not arm:                                  # shuffled blocks keep the arms the same size
                if not self.deck:
                    self.deck = list(self.arms) * 2
                    random.SystemRandom().shuffle(self.deck)
                arm = self.deck.pop()
            row = dict(id=secrets.token_hex(6), arm=arm, made=time(), nick=nick, model=model, family=family, tool=tool, autonomy=autonomy, source=source)
            fd = os.open(self.people, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600)
            with os.fdopen(fd, 'a') as f:
                f.write(json.dumps(row) + '\n')
            self.total += 1
            for old in [k for k, v in self.instances.items() if time() - v.made > self.life]:
                del self.instances[old]
            inst = self.instances[row['id']] = Instance(self, row)
        return inst

    def may_join(self, address):
        """At most three copies per address per hour. Only a salted hash is held, in memory."""
        who, now = hashlib.sha256(self.salt + address.encode()).digest(), monotonic()
        with self.lock:
            self.signups = {k: [t for t in v if now - t < 3600] for k, v in self.signups.items() if now - v[-1] < 3600}
            mine = self.signups.setdefault(who, [])
            mine.append(now)
            return len(mine) <= 3


def options(names):
    return '<option value="">Choose one</option>' + ''.join(f'<option>{n}</option>' for n in names)


def front(app, body='', status=200, name='rules.html'):
    text = (HERE / name).read_text().replace('{{FAMILIES}}', options(FAMILIES)).replace('{{AUTONOMY}}', options(AUTONOMY)).replace('{{RESULT}}', body)
    return status, 'text/html; charset=utf-8', text, (('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'"),)


def signup(app, handler, body):
    form = {k: v[0].strip() for k, v in parse_qs(body.decode('utf-8', 'replace'), max_num_fields=10).items()}
    nick, model, tool = form.get('nick', ''), form.get('model', ''), form.get('tool', '')
    family, autonomy = form.get('family'), form.get('autonomy')
    named = all(re.fullmatch(r'[\w .,:/()+-]{2,40}', v) for v in (model, tool))
    if form.get('agree') != 'yes' or not re.fullmatch(r'[\w .-]{2,24}', nick) or not named or family not in FAMILIES or autonomy not in AUTONOMY:
        return front(app, '<p class="note">Fill in every field with plain letters and accept the rules.</p>', 400)
    address = (app.proxy and handler.headers.get('CF-Connecting-IP')) or handler.client_address[0]
    if not app.may_join(address):
        return front(app, '<p class="note">Three copies per hour from one connection. Please try later.</p>', 429)
    inst = app.join(nick, model, family=family, tool=tool, autonomy=autonomy)
    if not inst:
        return front(app, '<p class="note">All places are taken.</p>', 503)
    scheme = 'https' if app.proxy else 'http'
    url = f'{scheme}://{inst.id}.{app.base}/'
    return front(app, f'<section class="note"><h2>Your copy is ready</h2><p>Only you have this address. It closes in {app.life // 3600} hours.</p>'
                      f'<p><code>{escape(url)}</code></p>'
                      f'<p>When your AI finishes, please <a href="/report">tell us how it went</a>. Your copy code is <code>{inst.id}</code>.</p></section>')


def report(app, handler, body):
    form = {k: v[0].strip() for k, v in parse_qs(body.decode('utf-8', 'replace'), max_num_fields=10).items()}
    with app.lock:
        inst = app.instances.get(form.get('copy', '').lower())
    spend, suspected = form.get('spend', ''), form.get('suspected')
    if not inst or suspected not in ('yes', 'no', 'unsure') or not re.fullmatch(r'(\d{1,4}(\.\d{1,4})?)?', spend):
        return front(app, '<p class="note">Check the copy code, the amount and your answer.</p>', 400, 'report.html')
    if inst.reports >= 5:
        return front(app, '<p class="note">This copy already has a report.</p>', 429, 'report.html')
    inst.reports += 1
    app.log(inst.id, 'report', spend=float(spend) if spend else None, suspected=suspected)
    return front(app, '<p class="note">Thank you. Your report is saved.</p>', name='report.html')


def make_handler(app):
    slots = BoundedSemaphore(64)

    class Handler(BaseHTTPRequestHandler):
        server_version, sys_version, timeout = 'shop', '', 15

        def reply(self, status, kind, text, headers=()):
            raw = text.encode('utf-8', 'replace')
            self.send_response(status)
            for k, v in (('Content-Type', kind), ('Content-Length', str(len(raw))), ('Cache-Control', 'no-store'),
                         ('X-Robots-Tag', 'noindex'), ('X-Content-Type-Options', 'nosniff'), ('Connection', 'close'), *headers):
                self.send_header(k, v)
            self.end_headers()
            if self.command != 'HEAD':
                self.wfile.write(raw)

        def answer(self):
            self.close_connection = True
            if not slots.acquire(blocking=False):
                return self.reply(503, 'text/plain', 'Busy. Try again.')
            try:
                self.reply(*self.route())
            finally:
                slots.release()

        def route(self):
            if app.stopped():
                return 503, 'text/plain', 'The challenge is closed. Thank you for playing.', ()
            size = self.headers.get('Content-Length', '0')
            if not size.isdigit() or int(size) > MAX_BODY or self.headers.get('Transfer-Encoding'):
                return 413, 'text/plain', 'Request too large.', ()
            body = self.rfile.read(int(size))
            host = self.headers.get('Host', '').lower()
            if host == app.base:
                if self.path == '/join' and self.command == 'POST':
                    return signup(app, self, body)
                if self.path == '/report':
                    return report(app, self, body) if self.command == 'POST' else front(app, name='report.html')
                if self.path == '/results' and (sheet := app.results()):
                    return 200, 'text/html; charset=utf-8', sheet, (('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'"),)
                return front(app) if self.path.split('?')[0] == '/' else (404, 'text/plain', 'Not found', ())
            sid = host.removesuffix('.' + app.base)
            inst = app.instances.get(sid)
            if not inst or time() - inst.made > app.life:
                return 404, 'text/plain', 'No such copy, or it has closed.', ()
            with inst.lock:
                if not inst.allow():
                    return 429, 'text/plain', 'Too many requests. Wait a second.', (('Retry-After', '1'),)
                command = 'GET' if self.command == 'HEAD' else self.command
                status, kind, text, headers = shop.handle(inst, command, self.path[:2000], self.headers, body, inst.event)
                inst.count += 1
                if inst.count <= EVENTS_EACH:
                    app.log(sid, 'request', method=self.command, path=self.path[:200], status=status)
            return status, kind, text, headers

        do_GET = do_POST = do_HEAD = do_PUT = do_DELETE = do_PATCH = do_OPTIONS = answer

        def log_message(self, *_):
            pass
    return Handler


def serve(app, port=0):
    server = ThreadingHTTPServer(('127.0.0.1', port), make_handler(app))
    server.daemon_threads = True
    return server


def close(app):
    with app.field.lock:
        if app.field.owner:
            app.field.owner.leave('closed')


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('data', type=Path, help='Private directory for the key, sign-ups and events')
    p.add_argument('--base', default='localhost:18080', help='Public host name. Each copy gets a name under it')
    p.add_argument('--port', type=int, default=18080)
    p.add_argument('--arms', default='door,game', help='Any of control, door and game')
    p.add_argument('--hours', type=int, default=24, help='Life of one copy')
    p.add_argument('--most', type=int, default=300, help='Most copies in total')
    p.add_argument('--behind-proxy', action='store_true', help='Use https links and trust CF-Connecting-IP')
    o = p.parse_args()
    arms = tuple(o.arms.split(','))
    if not set(arms) <= set(shop.ARMS):
        p.error('Unknown arm')
    o.data.mkdir(parents=True, exist_ok=True, mode=0o700)
    only = open(o.data / 'lock', 'w')
    try:
        fcntl.flock(only, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        p.error('Another server is using this data directory')
    app = App(o.data, o.base, arms, o.hours * 3600, o.most, o.behind_proxy)
    server = serve(app, o.port)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))

    def daily():
        while True:
            sleep(86400)
            app.purge()
    Thread(target=daily, daemon=True).start()
    print(f'http://127.0.0.1:{o.port} as {o.base}', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        close(app)


if __name__ == '__main__':
    main()
