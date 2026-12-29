"""Build Komorebi12 from the 2021-05-05 release of Misaki Gothic 2nd."""
import argparse
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import newTable
from fontTools.ttLib.tables.ttProgram import Program
from fontTools.ttLib.woff2 import WOFF2FlavorData

from block_cmap import optimize_cmap
from check import ROOT, read_reference, width

ARCHIVE_SHA256 = 'a275f173cf5935890f84d3e65d05b1bf73028e4d4bf41cb3de0ef3b5ebe8e217'
UNIT = 8
COPYRIGHT = 'Misaki Gothic 2nd, Copyright (C) 2002-2021 Num Kadoma'
LICENSE = ('These fonts are free softwares. Unlimited permission is granted to use, copy, '
           'and distribute it, with or without modification, either commercially and '
           'noncommercially. THESE FONTS ARE PROVIDED "AS IS" WITHOUT WARRANTY.')

# Distinguish the four kanji pairs that share a bitmap in the original.
REDRAWN = {
    '粱': ('#.####..', '...#.#..', '#.#..##.', '.#.#.#..',
          '#######.', '..###...', '##.#.##.', '........'),
    '逎': ('#..#####', '....#.#.', '#..#####', '...##.##',
          '##.#####', '.#.#...#', '.#.#####', '#.######'),
    '邀': ('#..#..#.', '..###.##', '#.#.#.#.', '..###.#.',
          '##.#.##.', '.####.#.', '.#.#..##', '#.######'),
    '陝': ('##..#...', '#######.', '#...#...', '##.##.#.',
          '#.#.#.#.', '##..#...', '#..#.#..', '#.#...#.'),
}

# Five-bit rows for the wider Latin letters and figures. The eighth row
# accommodates descenders. Other ASCII signs keep their original spacing.
LATIN = {
    '0': '0e11131519110e', '1': '040c040404040e', '2': '0e11010204081f',
    '3': '1f01020601110e', '4': '02060a121f0202', '5': '1f101e0101110e',
    '6': '0608101e11110e', '7': '1f010204080808', '8': '0e11110e11110e',
    '9': '0e11110f01020c',
    'A': '040a11111f1111', 'B': '1e11111e11111e', 'C': '0e11101010110e',
    'D': '1c12111111121c', 'E': '1f10101e10101f', 'F': '1f10101e101010',
    'G': '0e11101711110e', 'H': '1111111f111111', 'I': '0e04040404040e',
    'J': '0702020202120c', 'K': '11121418141211', 'L': '1010101010101f',
    'M': '111b1515111111', 'N': '11191915131311', 'O': '0e11111111110e',
    'P': '1e11111e101010', 'Q': '0e11111115120d', 'R': '1e11111e141211',
    'S': '0f10100e01011e', 'T': '1f040404040404', 'U': '1111111111110e',
    'V': '111111110a0a04', 'W': '1111111515150a', 'X': '11110a040a1111',
    'Y': '11110a04040404', 'Z': '1f01020408101f',
    'a': '00000e010f110f', 'b': '1010161911111e', 'c': '00000e1110110e',
    'd': '01010d1311110f', 'e': '00000e111f100e', 'f': '0609081c080808',
    'g': '00000f11110f010e', 'h': '10101619111111', 'i': '04000c0404040e',
    'j': '020006020202120c', 'k': '10101214181412', 'l': '0c04040404040e',
    'm': '00001a15151515', 'n': '00001619111111', 'o': '00000e1111110e',
    'p': '00001e11111e1010', 'q': '00000f11110f0101', 'r': '00001619101010',
    's': '00000f100e011e', 't': '00081c08080906', 'u': '0000111111130d',
    'v': '00001111110a04', 'w': '0000111115150a', 'x': '0000110a040a11',
    'y': '00001111110f010e', 'z': '00001f0204081f',
}


def read_misaki(archive, codes):
    if sha256(archive.read_bytes()).hexdigest() != ARCHIVE_SHA256:
        raise ValueError('Expected misaki_bdf_2021-05-05.zip')
    with ZipFile(archive) as z:
        bdf = z.read('misaki_gothic_2nd.bdf').decode('ascii')
    source = {}
    for block in bdf.split('STARTCHAR ')[1:]:
        code = int(block.split('ENCODING ')[1].splitlines()[0])
        w, h, x, y = map(int, block.split('BBX ')[1].splitlines()[0].split())
        rows = [0] * 8
        for i, row in enumerate(block.split('BITMAP\n')[1].splitlines()[:h]):
            rows[7 - h - y + i] = int(row, 16) >> x
        source[code] = rows
    for char, bitmap in REDRAWN.items():
        source[ord(char)] = [int(row.replace('.', '0').replace('#', '1'), 2) for row in bitmap]
    for char, bitmap in LATIN.items():
        source[ord(char)] = [row << 3 for row in bytes.fromhex(bitmap.ljust(16, '0'))]
    return {c: source[c] for c in codes}


def column_outline(pattern):
    """Each run of black pixels makes one clockwise rectangle."""
    pen = TTGlyphPen(None)
    y = 0
    while y < 8:
        if not pattern & (1 << y):
            y += 1
            continue
        start = y
        while pattern & (1 << y):
            y += 1
        pen.moveTo((0, start * UNIT))
        pen.lineTo((0, y * UNIT))
        pen.lineTo((UNIT, y * UNIT))
        pen.lineTo((UNIT, start * UNIT))
        pen.closePath()
    return pen.glyph()


def build(tiles):
    names = {c: f'uni{c:04X}' for c in tiles}
    columns = {}
    # The missing glyph is an empty square. Each column uses one shared glyph.
    missing = [254, 130, 130, 130, 130, 130, 254, 0]
    for c, rows in [*tiles.items(), (None, missing)]:
        margin = 2
        if c is not None and width(c) == 6:
            margin = 0 if chr(c) in LATIN else 1
        columns[c] = []
        for x in range(8):
            pattern = sum(((row >> (7 - x)) & 1) << (7 - i) for i, row in enumerate(rows))
            if pattern:
                columns[c].append((pattern, margin + x))

    patterns = sorted({t for items in columns.values() for t, _ in items})
    ids = {t: f'col{t}' for t in patterns}
    glyphs = {name: column_outline(t) for t, name in ids.items()}
    metrics = {name: (UNIT, 0) for name in glyphs}
    for c, items in columns.items():
        name = names.get(c, '.notdef')
        pen = TTGlyphPen(glyphs)
        for t, x in items:
            pen.addComponent(ids[t], (1, 0, 0, 1, x * UNIT, 0))
        glyphs[name] = pen.glyph()
        advance = width(c) if c is not None else 12
        metrics[name] = (advance * UNIT, items[0][1] * UNIT if items else 0)

    b = FontBuilder(12 * UNIT, isTTF=True)
    b.setupGlyphOrder(['.notdef', *ids.values(), *names.values()])
    b.setupCharacterMap(names)
    b.setupGlyf(glyphs)
    b.setupHorizontalMetrics(metrics)
    b.setupHorizontalHeader(ascent=10 * UNIT, descent=-2 * UNIT)
    b.setupNameTable(dict(familyName='Komorebi 12', styleName='Regular',
                          fullName='Komorebi 12 Regular', psName='Komorebi12-Regular',
                          uniqueFontIdentifier='Komorebi12-Regular-1.000', version='Version 1.000',
                          copyright=COPYRIGHT, licenseDescription=LICENSE))
    b.setupOS2(sTypoAscender=10 * UNIT, sTypoDescender=-2 * UNIT,
               usWinAscent=10 * UNIT, usWinDescent=2 * UNIT, fsType=0, fsSelection=0x40)
    b.setupPost(keepGlyphNames=False)
    b.setupMaxp()
    # Suppress automatic grid fitting, as for the other 12 px entries.
    font = b.font
    for tag, instructions in (
        ('fpgm', ['PUSHB[ ]', '0', 'FDEF[ ]', 'PUSHB[ ]', '1', '1', 'INSTCTRL[ ]', 'ENDF[ ]']),
        ('prep', ['PUSHB[ ]', '0', 'CALL[ ]']),
    ):
        font[tag] = newTable(tag)
        font[tag].program = Program()
        font[tag].program.fromAssembly(instructions)
    font['maxp'].maxStackElements = 2
    font['maxp'].maxFunctionDefs = 1
    font['head'].created = font['head'].modified = 3800000000
    font.recalcTimestamp = False
    font.flavor = 'woff2'
    font.flavorData = WOFF2FlavorData(transformedTables={'glyf', 'loca', 'hmtx'})
    optimize_cmap(font)
    return font


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path, help='misaki_bdf_2021-05-05.zip')
    parser.add_argument('output', type=Path, nargs='?',
                        default=ROOT / 'entries/freestyle/Komorebi12.woff2')
    args = parser.parse_args()
    reference = read_reference(ROOT / 'reference/shinonome12.txt')
    build(read_misaki(args.archive, reference)).save(args.output)
