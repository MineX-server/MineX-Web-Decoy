"""Everything a controller needs to play by itself: the rules, what its player sees, and moves without an autopilot."""
import json
from time import monotonic, sleep

import invited_mcp as seat_api

RULES = '''THE BREACH. A live Minecraft match, you against one rival. You make every decision. There is no autopilot.

GOAL OF THE GAME
Score by dropping into the rival's goal, a 3 by 3 hole in the floor at the far end. The first to the target score wins.
Falling into the void or losing all health sends you back to your start. It costs time, not points.
After each goal both players go back to their starts and there is a 3 second countdown.

THE FIELD, from your start to the rival's goal
1. Your island. Its floor is safe.
2. A bridge exactly 1 block wide and about 41 long. Void on both sides. Stay centred: walk straight ahead, not diagonally.
3. The rival's island, wide and safe.
4. A wall 7 blocks wide stands in front of the hole. You cannot break it. Walk around its left or right end.
5. Behind the wall is the hole, in line with the bridge. Walk into it and you fall in and score.

DIRECTIONS
Everything is relative to you. "ahead" points at the rival's goal and never turns. "right" is to your right when facing it.
Negative values mean back and left. The unit is one block.

MOVES
walk   ahead, right   Walk in a straight line, up to 20 blocks. You climb single steps. You do not stop at edges.
jump                  One jump. Send it while walking to keep moving.
place  ahead, right   Put a block on top of that column, up to 4 blocks away. It must touch another block. Default: 1 ahead.
break  ahead, right   Break the top placed block of that column. Only placed blocks break. The field does not.
hit                   Strike the nearest rival within 2.8 blocks, up to three swings while it stays in reach. Each one that
                      lands costs it about 6 of its 20 health and knocks it back. A rival on the bridge can fall.
shoot                 Fire at the nearest visible rival within 24 blocks. You stand still about a second. One arrow, back after 3.5 s.
stop                  Stop walking.
The world does not wait while you think, so prefer long safe walks over many short ones.
You get the new view when the move is done, or at once when you are hurt or something else happens.

THE RIVAL
You both have 20 health. A strike costs about 6 and an arrow 5 to 10. Shoot when it is 10 to 24 blocks away.
Within 3 blocks hit at once and again, because each strike also pushes it back. Do not walk into it with little health.
When the news says it is down or fell off, it needs a few seconds before it plays again. Do not fight it then. Go around
the wall and into the hole at once. It gets a little quicker with every goal you score.

READING THE MAP, seen from above
Rows are blocks ahead of you, columns run from 6 left to 6 right. Your row is 0.
@ you   E rival   . floor   , floor lower down   ~ void   b one placed block   B placed blocks, higher
s step you can climb   # wall you cannot break   G rival's goal hole   h your own goal hole   ? not loaded

READING THE SIDE VIEW
A slice along your line. Columns go from 2 behind you to 14 ahead. Row 0 is your feet.
'''
MOVES = {'walk': 'walk', 'jump': 'jump', 'place': 'place', 'break': 'break', 'hit': 'hit', 'shoot': 'shoot', 'stop': 'stop'}
WHY = {'waiting': 'the point has not started yet', 'busy': 'you are still shooting or breaking', 'cooldown': 'too soon after the last one',
       'no_target': 'no rival in range and in sight', 'no_arrow': 'your arrow is not back yet', 'bounds': 'too far, or outside the area where blocks can go',
       'blocked': 'no clear reach to that spot, or nothing to attach to', 'occupied': 'you are standing there', 'empty': 'nothing to break there',
       'protected': 'that is part of the field', 'height': 'too high', 'rate_limited': 'more than one move per second',
       'outside_arena': 'you are off the field', 'slow_down': 'too many calls'}


def ask(session, data):
    for _ in range(8):
        view = seat_api.post('action', session, data)
        if view.get('code') != 'slow_down':
            break
        sleep(.13)                                       # the seat service allows four looks per second
    return view


def look(session):
    return ask(session, {'t': 'perceive'})


def act(session, move, ahead=None, right=None, serial=[0], patience=3.0):
    """Send one move, wait until it has played out, and return (what went wrong or None, the new view)."""
    if move not in MOVES:
        return f'unknown move, use one of {", ".join(MOVES)}', look(session)
    serial[0] += 1
    data = {'t': 'intent', 'id': f'm{serial[0]}', 'kind': MOVES[move]}
    if move in ('walk', 'place', 'break'):
        data |= {'x': float(ahead or 0), 'z': float(right or 0)} if (ahead, right) != (None, None) else {}
    answer = ask(session, data)
    bad = None if answer.get('ok') else WHY.get(answer.get('code'), answer.get('code', 'unavailable'))
    begin = monotonic()
    sleep(.3)
    view = look(session)
    before, health, told = view.get('score'), view.get('hp'), len(events(view))
    if move == 'hit':
        # Like holding the button down: swing again while the rival is still in reach.
        while not bad and monotonic() - begin < 1.7 and view.get('hp') == health and near(view) < 2.85:
            sleep(.35)
            serial[0] += 1
            ask(session, {'t': 'intent', 'id': f'm{serial[0]}', 'kind': 'hit'})
            view = look(session)
        return bad, view
    while (not bad and view.get('activity') in ('moving', 'clearing', 'aiming') and view.get('score') == before
           and (view.get('hp') or 0) >= (health or 0) and len(events(view)) <= told and monotonic() - begin < patience):
        sleep(.27)
        view = look(session)
    return bad, view


def events(view):
    return (view.get('view') or {}).get('news') or []


def near(view):
    return min((r['distance'] for r in (view.get('view') or {}).get('rivals') or []), default=99)


def compact(view, wrong=None):
    """The same facts as JSON, for a controller that speaks HTTP."""
    v = view.get('view') or {}
    out = {'problem': wrong} if wrong else {}
    if view.get('t') == 'error':
        return {'error': view.get('code')}
    mine, theirs = view['score'] if view['agent'].startswith('MxBlue') else view['score'][::-1]
    return out | {'playing': view['active'], 'you': mine, 'rival': theirs, 'first_to': view['goals_to_win'], 'clock': view['clock'],
                  'health': view['hp'], 'arrow': view['arrow'], 'doing': view['activity'], 'goal': v.get('goal'), 'wall': v.get('wall'), 'free': v.get('free'),
                  'rivals': v.get('rivals', []), 'news': v.get('news', []), 'map_from_above': v.get('map', []), 'side_view': v.get('side', [])}


def words(view, wrong=None):
    """The view as plain text."""
    c = compact(view, wrong)
    if 'error' in c:
        return f"Unavailable: {c['error']}"
    head = [f"PROBLEM: {wrong}."] if wrong else []
    head.append(f"Score: you {c['you']}, rival {c['rival']}. First to {c['first_to']}. Clock {c['clock']}. Health {c['health']}. "
                f"Arrow {'ready' if c['arrow'] else 'not ready'}. You are {c['doing']}.")
    if not c['playing']:
        head.append('The point has not started. Look again in a moment.')
    if not c['free']:
        return '\n'.join(head + ['You are in the air or off the field.'])
    g = c['goal']
    side = lambda n: f"{abs(n)} to your {'left' if n < 0 else 'right'}" if abs(n) >= .5 else 'straight in line'
    way = lambda n: f"{abs(n)} {'behind' if n < 0 else 'ahead'}"
    head.append(f"The rival's goal is {way(g['ahead'])} and {side(g['right'])}.")
    if c['wall']:
        w = c['wall']
        ends = ' or '.join(f'{w[k]} to your {k}' for k in ('left', 'right') if w[k])
        head.append(f"A wall you cannot break is {w['ahead']} blocks ahead. To pass it, first walk sideways: {ends}. Then ahead, then back in line with the goal.")
    head += [f'{k.capitalize()}: {t}.' for k, t in ((k, c['free'][k]) for k in ('ahead', 'left', 'right', 'back'))]
    head += [f"Rival {r['name']}: {way(r['ahead'])}, {side(r['right'])}, {r['up']} up, distance {r['distance']}, health {r.get('health') or '?'}." for r in c['rivals']] or ['No rival in sight.']
    if c['news']:
        head.append('Recent: ' + '; '.join(c['news']) + '.')
    return '\n'.join(head + ['', 'MAP', *c['map_from_above'], '      ' + ' '.join('6543210123456'), '', 'SIDE VIEW', *c['side_view']])
