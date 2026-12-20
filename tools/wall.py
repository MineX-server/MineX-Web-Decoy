#!/usr/bin/env python3
"""Red constructs three blocks. A single Blue goal order has to get through."""
import argparse
import json
from pathlib import Path
from time import sleep

from match import BLUE, RED, Match


def challenge():
    with Match('--join') as game:
        game.ready()
        game.act(RED, 'move_to', x=6.5, z=0.5)
        game.wait(RED, lambda s: s['target'] is None and s['ground'], 14)
        for y in range(80, 83):
            if y == 82:
                game.act(RED, 'jump')
                game.wait(RED, lambda s: s['pos'][1] > 80.94, 1, .02)
            game.act(RED, 'build', x=4, z=0)
            seen = game.wait(RED, lambda s: [4, y, 0] in s['visible_concrete'], 3)
            print('Confirmed by Red', seen['visible_concrete'], flush=True)
            sleep(1.1)
        assert all([4, y, 0] in seen['visible_concrete'] for y in range(80, 83))
        game.act(RED, 'move_to', x=28.5, z=0.5)
        game.act(BLUE, 'goal')
        game.wait(BLUE, lambda s: s['dig_attempts'] > 0, 18)
        past = game.wait(BLUE, lambda s: s['pos'][0] > 6, 10)
        assert past['deaths'] == 0 and past['voids'] == 0
        assert [4, 82, 0] in past['visible_concrete']
        assert [4, 81, 0] not in past['visible_concrete']
        assert [4, 80, 0] not in past['visible_concrete']
        print('The runner passed under the remaining block', flush=True)
        game.wait(BLUE, lambda s: s['blue'] == 1, 18)
        game.wait(RED, lambda s: s['blue'] == 1, 4)
        return {'wall_height': 3, 'runner_orders': ['goal'], 'pickaxe_actions': past['dig_attempts'],
                'blocks_after_passage': past['visible_concrete'], 'score': [1, 0]}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report', type=Path)
    report = parser.parse_args().report
    data = json.dumps(challenge(), indent=2)+'\n'
    if report:
        report.write_text(data)
    print(data)
