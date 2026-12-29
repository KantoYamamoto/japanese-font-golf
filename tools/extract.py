"""Recreate the fixed challenge input from the upstream Shinonome sources."""
from pathlib import Path
import sys
from zipfile import ZipFile

DEST = Path(__file__).resolve().parents[1] / 'reference'


def extract(archive):
    tiles = {}
    with ZipFile(archive) as z:
        root = z.namelist()[0].split('/')[0]
        for name in ('LICENSE', 'AUTHORS'):
            (DEST / (name + '.txt')).write_bytes(z.read(f'{root}/{name}'))
        for family, width in [('kanjic', 12), ('latin1', 6)]:
            source = z.read(f'{root}/12/{family}/font_src.bit').decode()
            for block in source.split('STARTCHAR ')[1:]:
                code = int(block.split('ENCODING ')[1].splitlines()[0])
                if width == 12:
                    code = ord((code+0x8080).to_bytes(2, 'big').decode('euc_jp'))
                elif not 32 <= code <= 126:
                    continue
                grid = block.split('BITMAP\n')[1].split('ENDCHAR')[0].strip().splitlines()
                assert len(grid) == 12 and all(len(s) == width and set(s) <= {'.','@'} for s in grid)
                bits = ''.join(grid).replace('.', '0').replace('@', '1')
                tiles[code] = int(bits, 2).to_bytes(width*12//8, 'big').hex()
    assert len(tiles) == 6879 + 95
    text = ''.join(f'{c:04X} {tiles[c]}\n' for c in sorted(tiles))
    (DEST/'shinonome12.txt').write_bytes(text.encode('ascii'))


if __name__ == '__main__':
    extract(sys.argv[1])
