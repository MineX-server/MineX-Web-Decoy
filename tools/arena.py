#!/usr/bin/env python3
"""Import the supplied 1.12 arena geometry without players or game logic."""
from pathlib import Path
import argparse
from collections import Counter
from hashlib import sha256
from itertools import permutations
import io
import json
import re
import zipfile
import zlib

import nbtlib

HERE = Path(__file__).resolve().parents[1]
SOURCE = "c369cc63cb3a8a39d03c1972ad856bf1df0fe370bbd2b7c900703c8c608821e4"
PALETTE = {
    (87, 0): "netherrack", (172, 0): "terracotta", (159, 14): "red_terracotta",
    (159, 11): "blue_terracotta", (112, 0): "nether_bricks", (88, 0): "soul_sand",
    (49, 0): "obsidian", (5, 3): "jungle_planks", (44, 6): "nether_brick_slab[type=bottom]",
    (44, 14): "nether_brick_slab[type=top]", (43, 6): "nether_brick_slab[type=double]",
    (35, 11): "blue_wool", (35, 14): "red_wool", (155, 0): "quartz_block",
    (95, 14): "red_stained_glass", (95, 11): "blue_stained_glass"
}
# Rotate 180 degrees. The lower metadata bits encode stair direction.
for data in range(8):
    face = ('west', 'east', 'north', 'south')[data % 4]
    half = 'top' if data & 4 else 'bottom'
    PALETTE[114, data] = f'nether_brick_stairs[facing={face},half={half}]'


def load(path):
    if sha256(path.read_bytes()).hexdigest() != SOURCE:
        raise ValueError("Expected the original The Bridge map archive (gz1de8jg.zip)")
    out = {}
    with zipfile.ZipFile(path) as archive:
        for member in archive.namelist():
            if not re.fullmatch(r'planetmc/region/r\.-?\d+\.-?\d+\.mca', member):
                continue
            region = archive.read(member)
            for k in range(0, 4096, 4):
                start = int.from_bytes(region[k:k+3], 'big') * 4096
                if start == 0:
                    continue
                end = start + 4 + int.from_bytes(region[start:start+4], 'big')
                assert region[start+4] in (1, 2)
                raw = zlib.decompress(region[start+5:end], 31 if region[start+4] == 1 else 15)
                chunk = nbtlib.File.parse(io.BytesIO(raw))['Level']
                for section in chunk['Sections']:
                    ids = section['Blocks'].tobytes()
                    metas = section['Data'].tobytes()
                    for i, block in enumerate(ids):
                        if block == 0:
                            continue
                        x = 1608 - (16*int(chunk['xPos']) + i % 16)
                        y = 13 + 16*int(section['Y']) + i//256
                        z = 1261 - (16*int(chunk['zPos']) + (i//16)%16)
                        if not (-59 <= x <= 59 and 30 <= y <= 103 and -15 <= z <= 18):
                            continue  # exclude the separate map information island
                        meta = (metas[i//2] >> (4*(i%2))) & 15
                        assert (x, y, z) not in out
                        out[x, y, z] = PALETTE[block, meta]
    # Check both three-block openings and the spawn points.
    assert len(out) == 16450
    for sign in (-1, 1):
        for x in range(43, 46):
            for z in range(-1, 2):
                assert all((sign*x, y, z) not in out for y in range(76, 81))
        for z in (0, -2, 2, 4):
            assert (sign*34, 79, z) in out
            assert all((sign*34, y, z) not in out for y in [80, 81])
    assert all((x, 79, 0) in out for x in range(-20, 21))
    return out


def cuboids(source, order):
    blocks = dict(source)
    for start in sorted(source, key=lambda p: (p[1], p[2], p[0])):
        if start not in blocks:
            continue
        block = blocks[start]
        used = [start]
        top = list(start)
        for axis in order:
            layer = used[:]
            while True:
                layer = [p[:axis] + (p[axis] + 1,) + p[axis+1:] for p in layer]
                if any(blocks.get(p) != block for p in layer):
                    break
                top[axis] += 1
                used.extend(layer)
        for cell in used:
            del blocks[cell]
        yield start, tuple(top), block
    assert not blocks


def generate(source):
    choices = [list(cuboids(source, order)) for order in permutations(range(3))]
    shapes = min(choices, key=len)
    lines = ['# The Bridge map · TragetVel. Arena imported from gz1de8jg.zip.']
    for low, high, block in shapes:
        a, b = (' '.join(map(str, coords)) for coords in (low, high))
        lines.append((f'setblock {a} ' if a == b else f'fill {a} {b} ') + 'minecraft:' + block)
    return '\n'.join(lines) + '\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zip', type=Path)
    parser.add_argument('--check', action='store_true')
    opts = parser.parse_args()
    blocks = load(opts.zip)
    emitted = generate(blocks)
    dest = HERE / 'build/imported/arena.mcfunction'
    stats = dict(source='The Bridge map · TragetVel · Minecraft 1.12',
                 sha256=SOURCE, blocks=len(blocks), commands=emitted.count('\n')-1,
                 mapping=['1608 - x', 'y + 13', '1261 - z'], palette=dict(sorted(Counter(blocks.values()).items())))
    report = HERE / 'build/imported/map.json'
    metadata = json.dumps(stats, ensure_ascii=False, indent=2) + '\n'
    if opts.check:
        assert emitted == dest.read_text() and report.read_text() == metadata
    else:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(emitted)
        report.write_text(metadata)
    print('Blocks', len(blocks), 'Commands', stats['commands'])


if __name__ == '__main__':
    main()
