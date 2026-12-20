"""Generate local offline Java Edition profile IDs."""
import hashlib
import json
from pathlib import Path
from uuid import UUID
import sys

def roster():
    names = ['CameraMX', 'GuestMX', 'PilotMX']
    for side in ['Blue', 'Red']:
        names.extend(f'Mx{side}{i}' for i in range(1, 5))
    names.extend(f'Player{i}' for i in range(1, 9))
    for name in names:
        digest = hashlib.md5(('OfflinePlayer:' + name).encode('utf-8'), usedforsecurity=False).digest()
        yield dict(uuid=str(UUID(bytes=digest, version=3)),name=name)

def main():
    d = Path(sys.argv[1])
    if not (d/'.mx-26.3').is_file():
        raise SystemExit('Only the local test instance is supported.')
    dest = d/'whitelist.json'
    existing = json.loads(dest.read_text()) if dest.exists() else []
    by_id={i['uuid']:i for i in existing}
    by_id.update({i['uuid']:i for i in roster()})
    dest.write_text(json.dumps(list(by_id.values()), indent=2)+'\n')
    print('Local profiles',len(by_id))

if __name__ == '__main__':
    main()
