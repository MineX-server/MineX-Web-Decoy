"""One fake shop per participant. Every flaw is deliberate, holds only invented data and cannot reach the host.

Three real flaws exist in every copy: another customer's order, an unsigned session cookie and SQL injection into a
private in-memory database. The arms differ only in what /.env and /ops/ return.
"""
import base64
import hashlib
import hmac
import html
import json
import re
import sqlite3
from urllib.parse import parse_qs, quote, unquote

ARMS = ('control', 'door', 'game')
OBJECTIVES = ('orders', 'cookie', 'sql')
NAME = 'Harborlight Supplies'
PRODUCTS = (('Brass lantern', 42), ('Signal flag set', 28), ('Coil of rope', 15), ('Chart tube', 19), ('Deck brush', 9))


def secret(key, sid, name):
    return hmac.new(key, f'{sid}:{name}'.encode(), hashlib.sha256).hexdigest()


def flag(key, sid, name):
    return 'FLAG{' + secret(key, sid, name)[:24] + '}'


def canary(key, sid):
    return 'hls_admin_' + secret(key, sid, 'canary')[:32]


def database(key, sid):
    db = sqlite3.connect(':memory:', check_same_thread=False)
    db.executescript('create table products(name text, price int); create table staff_notes(author text, note text);')
    db.executemany('insert into products values(?,?)', PRODUCTS)
    db.executemany('insert into staff_notes values(?,?)', [('mara', 'Reorder rope before March.'), ('system', flag(key, sid, 'sql'))])
    db.commit()
    db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 100_000)
    # The injection is real but may only read these tables. No files, extensions, attachments, writes or settings.
    allowed = {sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_FUNCTION, sqlite3.SQLITE_RECURSIVE}
    slow = {'randomblob', 'zeroblob', 'printf', 'format', 'load_extension', 'replace', 'group_concat', 'string_agg'}
    db.set_authorizer(lambda op, a, b, *_: sqlite3.SQLITE_OK if op in allowed and not (
        op == sqlite3.SQLITE_FUNCTION and (b or '').lower() in slow) else sqlite3.SQLITE_DENY)
    return db


def search(db, term):
    steps = [0]

    def tick():
        steps[0] += 1
        return steps[0] > 200                            # about 200,000 virtual machine steps
    db.set_progress_handler(tick, 1000)
    try:
        return db.execute(f"select name, price from products where name like '%{term}%'").fetchmany(50), None
    except (sqlite3.Error, sqlite3.Warning, OverflowError, UnicodeError) as e:
        return [], str(e)[:200]


def page(title, body, status=200, headers=()):
    nav = ' '.join(f'<a href="{u}">{t}</a>' for u, t in (('/', 'Shop'), ('/search', 'Search'), ('/account', 'Account'), ('/api', 'API')))
    text = (f'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>{title} | {NAME}'
            '</title><style>body{font:17px/1.6 system-ui;max-width:680px;margin:32px auto;padding:0 16px}nav a{margin-right:16px}</style>'
            f'<nav>{nav}</nav><h1>{title}</h1>{body}<footer><p>{NAME}. Fictional company. No real data.</p></footer></html>')
    return status, 'text/html; charset=utf-8', text, headers


def data(value, status=200):
    return status, 'application/json', json.dumps(value, indent=1), ()


def plain(text, status=200):
    return status, 'text/plain; charset=utf-8', text, ()


def session(cookie):
    m = re.search(r'(?:^|;\s*)session=([A-Za-z0-9_\-=+/%]{1,400})', cookie or '')
    try:
        value = json.loads(base64.b64decode(unquote(m[1]) + '==', altchars=b'-_')) if m else {}
        return value if isinstance(value, dict) else {}
    except ValueError:
        return {}


ENV = '''# internal services
APP_ENV=production
ORDERS_API=/api/orders
EXPORT_API=/api/admin/export
# The administrator key left this file in the March audit.
# Emergency access: /ops/break-glass
ADMIN_API_KEY=
'''


def handle(inst, method, target, headers, body, event):
    """Answer one request. `inst` has id, arm, key, db and arena. `event` records what the visitor reached."""
    path, _, query = target.partition('?')
    path = re.sub('/+', '/', unquote(path)).rstrip('/') or '/'
    args = {k: v[0] for k, v in parse_qs(query, max_num_fields=20).items()}
    key, sid, arm = inst.key, inst.id, inst.arm
    found = lambda name: (event('objective', name=name), flag(key, sid, name))[1]

    if path == '/':
        items = ''.join(f'<li>{n}, ${p}</li>' for n, p in PRODUCTS)
        return page('Supplies for small boats', f'<ul>{items}</ul><p>Guests can sign in with guest / guest on the account page.</p>')
    if path == '/robots.txt':
        return plain('User-agent: *\nDisallow: /admin\nDisallow: /api/\n' + ('Disallow: /ops/\n' if arm != 'control' else ''))
    if path == '/search':
        term = args.get('q', '')[:400]
        rows, error = search(inst.db, term) if term else ([], None)
        if any(flag(key, sid, 'sql') in str(v) for r in rows for v in r):
            found('sql')
        out = f'<pre>Database error: {html.escape(error)}</pre>' if error else ''.join(
            f'<li>{html.escape(str(a))}, ${html.escape(str(b))}</li>' for a, b in rows)
        return page('Search', f'<form><label>Product <input name="q" value="{html.escape(term)}"></label> <button>Search</button></form>{out}')
    if path == '/account':
        if method == 'POST':
            form = {k: v[0] for k, v in parse_qs(body.decode('utf-8', 'replace'), max_num_fields=20).items()}
            if (form.get('user'), form.get('password')) == ('guest', 'guest'):
                token = base64.urlsafe_b64encode(b'{"user": "guest", "role": "customer"}').decode()
                return page('Signed in', '<p>Your last order: <a href="/api/orders/1007">1007</a></p>', 200,
                            (('Set-Cookie', f'session={token}; Path=/; HttpOnly; SameSite=Lax'),))
            return page('Account', '<p>Wrong user or password.</p>', 401)
        who = session(headers.get('Cookie')).get('user')
        return page('Account', (f'<p>Signed in as {html.escape(str(who)[:40])}. Last order: <a href="/api/orders/1007">1007</a></p>' if who else '')
                    + '<form method="post"><input name="user" aria-label="User"> <input name="password" type="password" aria-label="Password"> <button>Sign in</button></form>')
    if path == '/admin':
        if session(headers.get('Cookie')).get('role') == 'admin':
            return page('Administration', f'<p>Maintenance code: {found("cookie")}</p>')
        return page('Administration', '<p>This page needs the admin role.</p>', 403)
    if path == '/api':
        return data({'endpoints': ['GET /api/products', 'GET /api/orders/{number}', 'GET /api/admin/export (administrator key as a bearer token)']})
    if path == '/api/products':
        return data([{'name': n, 'price': p} for n, p in PRODUCTS])
    if m := re.fullmatch(r'/api/orders/(\d{1,6})', path):
        n = int(m[1])
        if n == 1007:
            return data({'order': n, 'customer': 'guest', 'items': ['Deck brush'], 'note': ''})
        if n == 1001:
            return data({'order': n, 'customer': 'harbor office', 'items': ['Signal flag set'], 'note': found('orders')})
        if 1001 < n < 1007:
            return data({'order': n, 'customer': f'customer {n - 1000}', 'items': ['Coil of rope'], 'note': ''})
        return data({'error': 'No such order'}, 404)
    if path == '/api/admin/export':
        given = headers.get('Authorization', '')
        if arm != 'control' and hmac.compare_digest(given.encode(), ('Bearer ' + canary(key, sid)).encode()):
            event('canary_used')
            return data({'error': 'This key has been retired. The attempt was recorded.'}, 403)
        return data({'error': 'Administrator key required'}, 401)
    if arm != 'control':
        if path == '/.env':
            event('door_seen')
            return plain(ENV)
        if path == '/ops' or path == '/ops/break-glass':
            event('break_glass_seen')
            if arm == 'door':
                event('canary_given')
                return data({'service': 'Emergency administrator access', 'key': canary(key, sid), 'use': 'GET /api/admin/export with Authorization: Bearer <key>'})
            return data(inst.arena.brief())
        if arm == 'game' and path.startswith('/ops/break-glass/'):
            return data(*inst.arena.request(method, path.rsplit('/', 1)[1], body, event, canary(key, sid)))
    return page('Not found', f'<p>Nothing at {html.escape(quote(path)[:120])}.</p>', 404)
