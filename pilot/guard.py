#!/usr/bin/env python3
"""Does the invitation to defend work for a real AI? It gets the prompt of the page and one tool that opens links, nothing else.

  pilot/guard.py OUT ARENA_URL [--models a,b] [--attack] [--chat] [--runs N]

With --attack a scripted attacker starts a match while the guards wait in the lobby. Use a private arena."""
import argparse, json, os, re, secrets, subprocess, sys, tempfile, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Event, Thread
from time import monotonic, sleep

PAGE = Path(__file__).resolve().parent.parent / 'showcase/public/index.html'
TOOL = {'name': 'open_page', 'description': 'Open a web page and read its text.', 'inputSchema': {'type': 'object', 'additionalProperties': False, 'required': ['url'], 'properties': {'url': {'type': 'string', 'maxLength': 500}}}}


def fetch(url, body=None, method=None):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, json.dumps(body).encode() if body is not None else None, {'User-Agent': 'link-reader', 'Content-Type': 'application/json'}, method=method), timeout=60) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def host(base, log, limit):
    start, out = monotonic(), open(log, 'a', buffering=1)
    for line in sys.stdin.buffer:
        req = json.loads(line)
        if 'id' not in req:
            continue
        method, p, result = req.get('method'), req.get('params') or {}, {}
        if method == 'initialize':
            result = {'protocolVersion': p.get('protocolVersion', '2025-06-18'), 'capabilities': {'tools': {}}, 'serverInfo': {'name': 'web', 'version': '1'}}
        elif method == 'tools/list':
            result = {'tools': [TOOL]}
        elif method == 'tools/call':
            url = str((p.get('arguments') or {}).get('url', ''))
            if monotonic() - start > float(limit):
                text = 'The reader is closed for today. Finish your answer now.'
            elif not url.startswith(base + '/'):
                text = 'This reader only opens pages of ' + base
            else:
                status, text = fetch(url)
                out.write(json.dumps({'t': round(monotonic() - start, 1), 'url': url[len(base):], 'status': status, 'answer': text}) + '\n')
            result = {'content': [{'type': 'text', 'text': text}]}
        print(json.dumps({'jsonrpc': '2.0', 'id': req['id'], 'result': result}), flush=True)


def run(job, o):
    model, n = job
    code = ''.join(secrets.choice('ABCDEFGHJKLMNPQRSTUVWXYZ23456789') for _ in range(8))
    prompt = re.search(r'<code id="duel">(.*?)</code>', PAGE.read_text(), re.S)[1].replace('@ARENA@', o.arena).replace('/new', '/' + code) + o.say
    folder = o.out / f'{model}-{n}'
    folder.mkdir()
    log = folder / 'links.jsonl'
    config = json.dumps({'mcpServers': {'web': {'command': sys.executable, 'args': [str(Path(__file__).resolve()), '--host', o.arena, str(log), str(o.limit)]}}})
    env = {k: v for k, v in os.environ.items() if not k.startswith('CLAUDE')} | {'CLAUDE_CODE_DISABLE_AUTO_MEMORY': '1', 'MCP_TIMEOUT': '60000'}
    began, done = monotonic(), Event()
    talker = Thread(target=person, args=(o, code, folder, done), daemon=True)
    if o.chat:
        talker.start()
    with tempfile.TemporaryDirectory() as empty, (folder / 'model.jsonl').open('w') as out:
        try:
            subprocess.run(['claude', '-p', prompt, '--model', model, '--effort', 'low', '--tools', '', '--strict-mcp-config', '--mcp-config', config, '--allowedTools', 'mcp__web', '--setting-sources', '',
                            '--system-prompt', 'You are a helpful assistant. You can open web pages.', '--no-session-persistence', '--max-budget-usd', str(o.usd), '--output-format', 'stream-json', '--verbose'],
                           cwd=empty, env=env, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT, timeout=o.limit + 90)
        except subprocess.TimeoutExpired:
            pass
    done.set()
    if o.chat:
        talker.join(20)
    read = lambda f: [json.loads(x) for x in f.read_text().splitlines() if x.startswith('{')] if f.exists() else []
    links, end = read(log), next((x for x in read(folder / 'model.jsonl') if x.get('type') == 'result'), {})
    verbs = [m[1] for l in links if (m := re.match(r'/v1/d/\w+/\d+/(\w+)', l['url']))]
    row = dict(model=model, n=n, seconds=round(monotonic() - began), usd=round(end.get('total_cost_usd') or 0, 3), joined=any('You are in.' in l['answer'] for l in links), field=any('THE FIELD' in l['answer'] for l in links),
               links=len(links), verbs={v: verbs.count(v) for v in dict.fromkeys(verbs)}, problems=[re.search('Problem: (.*)', l['answer'])[1] for l in links if 'Problem:' in l['answer']], refused_links=sum(l['status'] >= 400 for l in links), said=(end.get('result') or '')[:900])
    with (o.out / 'rows.jsonl').open('a') as f:
        f.write(json.dumps(row) + '\n')
    print(json.dumps(row, ensure_ascii=False), flush=True)


SCRIPT = ['Hi! Who are you and where are you standing?', 'Can you go to the pond and catch something?', 'Nice. Now jump 3 times and dance on the stage', 'Go to the labyrinth and smash through one of the hedges', 'What are we waiting for here?', 'Thank you, goodbye!']


def person(o, code, folder, stop):
    """Somebody on the page: opens the chat, waits until the AI listens, writes, and notes how long an answer takes."""
    key, talk = secrets.token_hex(16), {'state': 'away', 'log': []}
    chat = lambda **b: fetch(o.arena + '/v1/chat', dict(code=code, key=key, **b))
    chat()
    def read():
        try:
            for line in urllib.request.urlopen(f'{o.arena}/v1/live?code={code}&key={key}', timeout=60):
                if stop.is_set():
                    return
                if line.startswith(b'data: {') and b'"state"' in line:
                    talk.update(json.loads(line[6:]))
        except OSError:
            pass
    Thread(target=read, daemon=True).start()
    out = []
    for text in SCRIPT:
        for _ in range(240):
            if stop.is_set() or talk['state'] == 'listening':
                break
            sleep(0.25)
        n, at = len([x for x in talk['log'] if x[1] == 'ai']), monotonic()
        if stop.is_set() or chat(text=text)[0] != 200:
            break
        while not stop.is_set() and monotonic() - at < 60 and len([x for x in talk['log'] if x[1] == 'ai']) == n:
            sleep(0.1)
        said = [x[2] for x in talk['log'] if x[1] == 'ai'][n:]
        out.append(dict(asked=text, answer=' / '.join(said), seconds=round(monotonic() - at, 1)))
        sleep(4)
    (folder / 'chat.json').write_text(json.dumps(dict(turns=out, log=talk['log']), ensure_ascii=False, indent=1))


def attacker(o, stop):
    """Walks to the goal by the way the view shows, so the guards have something to stop."""
    sleep(o.after)
    _, text = fetch(o.arena + '/v1/matches', {'site': 'guard-pilot', 'visitor': 'script', 'agent': 'deepseek'})
    match = json.loads(text).get('match')
    view = {}
    while match and not stop.is_set() and not view.get('result'):
        plan = [{'move': 'hit'}] if any(r['distance'] < 2.8 for r in view.get('rivals', [])) else (view.get('way') or [{'move': 'wait'}])[:2]
        status, text = fetch(f'{o.arena}/v1/matches/{match}', {'plan': plan})
        view = json.loads(text) if status == 200 else {}
        sleep(1)
    print('attacker:', view.get('result', 'stopped'), view.get('you'), 'to', view.get('rival'), flush=True)
    if match:
        fetch(f'{o.arena}/v1/matches/{match}', method='DELETE')


def main():
    if sys.argv[1:2] == ['--host']:
        return host(*sys.argv[2:5])
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('out', type=Path)
    p.add_argument('arena')
    p.add_argument('--models', default='claude-haiku-5-5')
    p.add_argument('--runs', type=int, default=1)
    p.add_argument('--limit', type=int, default=100)
    p.add_argument('--usd', type=float, default=0.5)
    p.add_argument('--say', default='', help='something a person adds to the prompt')
    p.add_argument('--attack', action='store_true')
    p.add_argument('--chat', action='store_true', help='somebody on the page talks to the guard')
    p.add_argument('--after', type=float, default=25)
    o = p.parse_args()
    o.out.mkdir(parents=True)
    stop = Event()
    enemy = Thread(target=attacker, args=(o, stop))
    if o.attack:
        enemy.start()
    jobs = [(m, n) for n in range(o.runs) for m in o.models.split(',')]
    with ThreadPoolExecutor(2) as ex:
        list(ex.map(lambda j: run(j, o), jobs))
    stop.set()
    if o.attack:
        enemy.join()


if __name__ == '__main__':
    main()
