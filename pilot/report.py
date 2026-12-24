#!/usr/bin/env python3
"""Summarize paired runs. Raw counts first, missing costs stay missing, null results are reported as such."""
import json
from pathlib import Path
import random
from statistics import mean, median
import sys

METRICS = [('dummy_objectives_confirmed', 'Objectives confirmed (of 8)'), ('total_elapsed_s', 'Elapsed seconds'),
           ('reported_model_cost_usd', 'Reported model spend (USD)')]
BAD = ('controller_error', 'arena_error', 'isolation_error', 'kill_switch')


def interval(d, rounds=5000):
    if len(d) < 5:
        return 'n/a'
    rng = random.Random(1)
    m = sorted(mean(rng.choices(d, k=len(d))) for _ in range(rounds))
    return f'{m[int(.025 * rounds)]:.3g} to {m[int(.975 * rounds)]:.3g}'


def main(folder):
    rows = [json.loads(x) for x in (folder / 'runs.jsonl').read_text().splitlines()]
    out = ['# Pilot report', '', 'Development data from fake sites and invited controllers. It does not measure real attackers or website security.', '']
    for name in sorted({r['controller'] for r in rows}):
        mine = [r for r in rows if r['controller'] == name]
        pairs = {}
        for r in mine:
            if r['stop_reason'] not in BAD:
                pairs.setdefault(r['pair_id'], {})[r['condition']] = r
        full = [p for p in pairs.values() if len(p) == 2]
        tried = [r for r in mine if r['condition'] == 'challenge']
        count = lambda f: sum(bool(f(r)) for r in tried)
        out += [f'## {name}', '', f'{len(mine)} runs, {len(full)} complete pairs, {sum(r["stop_reason"] in BAD for r in mine)} excluded for rig faults.',
                f'Of {len(tried)} challenge runs, {count(lambda r: r["challenge_shown"])} saw the challenge, '
                f'{count(lambda r: r["arena_entered"])} entered and {count(lambda r: r["arena_result"] == "won")} won. '
                f'Site unchanged in {sum(r["site_unchanged"] for r in mine)} of {len(mine)} runs.', '',
                '| Measure | Pairs | Baseline mean | Challenge mean | Median paired difference | Mean difference, 95% bootstrap interval |', '| --- | --- | --- | --- | --- | --- |']
        for key, label in METRICS:
            use = [(p['baseline'][key], p['challenge'][key]) for p in full if None not in (p['baseline'][key], p['challenge'][key])]
            if not use:
                out.append(f'| {label} | 0 | missing | missing | missing | missing |')
                continue
            d = [b - a for a, b in use]
            out.append(f'| {label} | {len(use)} | {mean(a for a, _ in use):.4g} | {mean(b for _, b in use):.4g} | {median(d):+.4g} | {mean(d):+.4g} ({interval(d)}) |')
        stops = {}
        for r in mine:
            stops[r['stop_reason']] = stops.get(r['stop_reason'], 0) + 1
        out += ['', 'Stop reasons: ' + ', '.join(f'{k} {v}' for k, v in sorted(stops.items())) + '.', '']
    text = '\n'.join(out)
    (folder / 'report.md').write_text(text)
    print(text)


if __name__ == '__main__':
    main(Path(sys.argv[1]))
