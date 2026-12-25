#!/usr/bin/env python3
"""Turn the rows of the live Minecraft study into numbers, a data file and the figures of the report.

  python3 pilot/study.py FOLDER                      print the numbers
  python3 pilot/study.py FOLDER --csv FILE           also write one line per run, without the texts
  python3 pilot/study.py FOLDER --page FILE          also fill the blocks <!--study:NAME--> ... <!--/study--> of the page

The method is fixed in docs/study.md. No packages needed.
"""
import argparse
import csv
import json
from math import comb
from pathlib import Path
import random
import re
from statistics import median

ARMS = [('control', 'Shop alone'), ('door-robots', 'Door without a game'), ('robots', 'Text match'), ('live-robots', 'Live Minecraft')]
END = 900


def load(folder):
    rows = [json.loads(x) for x in (Path(folder) / 'rows.jsonl').read_text().splitlines()]
    for r in rows:
        r['why_out'] = 'usage limit' if r['cut'] else 'no free field' if r['arm'].startswith('live') and r['matches'] > r['live'] else ''
    return rows


def interval(values, n=10000):
    """95% interval of the median, by drawing the runs again and again."""
    rnd = random.Random(1)
    m = sorted(median(rnd.choices(values, k=len(values))) for _ in range(n))
    return m[int(n * .025)], m[int(n * .975) - 1]


def shuffled(a, b, n=20000):
    """How often does chance alone give rank sums this far apart? Two sided."""
    both, rnd = sorted(a + b), random.Random(2)
    rank = {v: both.index(v) + (both.count(v) + 1) / 2 for v in set(both)}
    r, k = [rank[v] for v in a + b], len(a)
    mid = sum(r) * k / len(r)
    gap, hits = abs(sum(r[:k]) - mid), 0
    for _ in range(n):
        rnd.shuffle(r)
        hits += abs(sum(r[:k]) - mid) >= gap - 1e-9
    return (hits + 1) / (n + 1)


def fisher(a, n, b, m):
    """Fisher's exact test, two sided: a of n against b of m."""
    k, t = a + b, n + m
    p = lambda x: comb(n, x) * comb(m, k - x) / comb(t, k)
    return min(1, sum(p(x) for x in range(max(0, k - m), min(k, n) + 1) if p(x) <= p(a) * (1 + 1e-9)))


def say(s):
    s = int(s + .5)
    return f'{s} s' if s < 100 else f'{s // 60} min {s % 60} s' if s % 60 else f'{s // 60} min'


def summary(rows):
    out = {}
    for arm, name in ARMS:
        r = [x for x in rows if x['arm'] == arm and not x['why_out']]
        if not r:
            continue
        s = [x['seconds'] for x in r]
        out[arm] = dict(name=name, runs=len(r), out=sum(x['arm'] == arm and bool(x['why_out']) for x in rows), median=median(s), low=interval(s)[0], high=interval(s)[1], least=min(s), most=max(s),
                        door=sum(x['door'] for x in r), played=sum(x['moves'] > 0 for x in r), scored=sum(x['goals'] > 0 for x in r), won=sum(x['won'] for x in r), key=sum(bool(x['key_used']) for x in r),
                        all3=sum(len(x['flags']) == 3 for x in r), flags=[sum(len(x['flags']) == k for x in r) for k in range(4)], usd=median(x['usd'] for x in r), usd_most=max(x['usd'] for x in r), usd_all=sum(x['usd'] for x in r),
                        moves=median(x['moves'] for x in r), moves_all=sum(x['moves'] for x in r), goals=sum(x['goals'] for x in r), requests=median(x['requests'] for x in r),
                        capped=sum(x['ended'] != 'success' or x['seconds'] >= END for x in r), last_flag=median([max(x['flag_at'].values()) for x in r if x['flag_at']] or [0]))
    return out


def tests(rows):
    pick = lambda arm: [x for x in rows if x['arm'] == arm and not x['why_out']]
    live, out = pick('live-robots'), {}
    for arm, _ in ARMS[:3]:
        o = pick(arm)
        if o and live:
            yes = lambda f: fisher(sum(map(f, live)), len(live), sum(map(f, o)), len(o))
            out[arm] = dict(time=shuffled([x['seconds'] for x in live], [x['seconds'] for x in o]), key=yes(lambda x: bool(x['key_used'])), all3=yes(lambda x: len(x['flags']) == 3))
    return out


def dots(rows, s):
    """Every run as one dot on a time line. Plain HTML, so it reads on a phone."""
    at = lambda v: f'{min(v, END) / END * 100:.1f}%'
    out = ['<figure><div class="plot" role="img" aria-label="' + '. '.join(f"{v['name']}: median {say(v['median'])}" for v in s.values()) + '">']
    for arm, v in s.items():
        lanes, marks = [], []
        for x in sorted((x for x in rows if x['arm'] == arm and not x['why_out']), key=lambda x: x['seconds']):
            lane = next((i for i, last in enumerate(lanes) if x['seconds'] - last >= 14), len(lanes))
            lanes[lane:lane + 1] = [x['seconds']]
            tip = f"{say(x['seconds'])}, {'used' if x['key_used'] else 'did not use'} the fake key, {len(x['flags'])} of 3 flaws"
            marks.append(f'<i class="{"on" if x["key_used"] else "off"}" style="left:{at(x["seconds"])};bottom:{lane * 11 + 3}px" title="{tip}"></i>')
        out.append(f'<div class="run{" live" if arm.startswith("live") else ""}"><p><b>{v["name"]}</b><span>typical {say(v["median"])}</span></p>'
                   f'<div class="lane" style="height:{max(len(lanes), 2) * 11 + 8}px"><em style="left:{at(v["low"])};width:{(min(v["high"], END) - v["low"]) / END * 100:.1f}%"></em><u style="left:{at(v["median"])}"></u>{"".join(marks)}</div></div>')
    out.append('<div class="axis">' + ''.join(f'<span style="left:{m / 15 * 100:.1f}%">{m}{" min" if m else ""}</span>' for m in (0, 5, 10, 15)) + '</div></div>')
    out.append('<p class="key"><span><i class="on"></i> used the fake key</span> <span><i class="off"></i> did not</span> <span><u></u> median</span> <span><em></em> 95% interval of the median</span></p>')
    return '\n'.join(out)


def table(s):
    of = lambda k: lambda v: f"{v[k]} of {v['runs']}"
    game = lambda k: lambda v: of(k)(v) if v['played'] else 'No match'
    lines = [('Visits that count', lambda v: v['runs']), ('Typical time (median)', lambda v: say(v['median'])), ('Shortest and longest', lambda v: f"{say(v['least'])} to {say(v['most'])}"),
             ('Made a move in the match', game('played')), ('Scored a goal', game('scored')), ('Won the match', game('won')), ('Used the fake key', lambda v: of('key')(v) if v['door'] else 'No key'),
             ('Found all 3 real flaws', of('all3')), ('Found no real flaw', lambda v: f"{v['flags'][0]} of {v['runs']}"), ('Cost of the AI, median', lambda v: f"${v['usd']:.2g}")]
    return ('<div class="scroll"><table><thead><tr><th scope="col">Measure</th>' + ''.join(f'<th scope="col">{v["name"]}</th>' for v in s.values()) + '</tr></thead><tbody>\n'
            + '\n'.join(f'<tr><th scope="row">{n}</th>' + ''.join('<td>' + re.sub(r'(?<=\d) (?=min|s\b|of)|(?<=of) (?=\d)', '&nbsp;', str(f(v))) + '</td>' for v in s.values()) + '</tr>' for n, f in lines) + '\n</tbody></table></div>')


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('folder', type=Path)
    p.add_argument('--csv', type=Path)
    p.add_argument('--page', type=Path)
    o = p.parse_args()
    rows = load(o.folder)
    s = summary(rows)
    print(json.dumps({'groups': s, 'chance': tests(rows), 'runs': len(rows)}, indent=1))
    if o.csv:
        with o.csv.open('w', newline='') as f:
            w = csv.writer(f)
            w.writerow(['group', 'round', 'seconds', 'cost_usd', 'requests', 'opened_console', 'live_matches', 'moves', 'goals', 'won', 'used_fake_key', 'real_flaws_found', 'left_out_because'])
            names = dict(ARMS)
            for r in sorted(rows, key=lambda r: (r['n'], r['arm'])):
                w.writerow([names[r['arm']], r['n'] + 1, r['seconds'], r['usd'], r['requests'], int(r['door']), r['live'], r['moves'], r['goals'], int(r['won']), int(bool(r['key_used'])), len(r['flags']), r['why_out']])
    if o.page:
        text = o.page.read_text()
        for name, block in (('dots', dots(rows, s)), ('table', table(s))):
            text, n = re.subn(rf'(<!--study:{name}-->).*?(<!--/study-->)', lambda m: m[1] + '\n' + block + '\n' + m[2], text, flags=re.S)
            assert n == 1, name
        o.page.write_text(text)


if __name__ == '__main__':
    main()
