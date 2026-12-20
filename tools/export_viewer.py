#!/usr/bin/env python3
"""Package the local replay and English guides in a self-contained, read-only HTML file."""
import argparse
from base64 import b64encode
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / 'web/public'
BUILD = ROOT / 'build'


def embed(file, mime):
    return 'data:' + mime + ';base64,' + b64encode(file.read_bytes()).decode('ascii')


def chapter(spec):
    second, sep, label = spec.partition('=')
    if not sep or not second.isdigit() or not label:
        raise argparse.ArgumentTypeError('Use SECONDS=LABEL for a chapter.')
    return int(second), label


def render(chapters):
    html = (SITE / 'index.html').read_text()
    css = (SITE / 'arena.css').read_text()
    js = (SITE / 'offline.js').read_text()
    html = html.replace('<link rel="stylesheet" href="/arena.css">', '<style>' + css + '</style>')
    html = html.replace('<script src="/arena.js" defer></script>', '')
    html = html.replace('</body>', '<script>' + js + '</script></body>')
    html = html.replace('/mark.svg', embed(SITE / 'mark.svg', 'image/svg+xml'))
    html = html.replace('poster="/poster.jpg"', 'src="' + embed(BUILD / 'replay.mp4', 'video/mp4') + '"')
    html = html.replace('href="/', 'href="#')
    html = html.replace('Open the video feed', 'Open the replay')
    html = html.replace('See the arena', 'Open the replay')
    html = html.replace('Match room', 'Match replay')
    html = html.replace('>Lobby<', '>Replay<').replace('>Connecting<', '>Offline copy<')
    html = html.replace('>Horizon<', '>Horizon recording<')
    html = html.replace('class="score"', 'hidden class="score"')
    links = ''.join(f'<button type="button" data-time="{t}"><span>{t//60}:{t%60:02d}</span> {escape(label)}</button>'
                    for t, label in sorted(chapters))
    html = html.replace('<div class="lower">', '<div class="chapters">' + links + '</div><div class="lower">')
    policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; base-uri 'none'"
    html = html.replace('<head>', f'<head>\n<meta http-equiv="Content-Security-Policy" content="{policy}">')
    return html


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('chapters', type=chapter, nargs='*')
    output = BUILD / 'MineX-Agent-Arena.html'
    output.write_text(render(parser.parse_args().chapters))
    print(output.name)
