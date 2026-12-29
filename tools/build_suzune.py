"""Build Suzune12 from Misaki Gothic 2nd, Misaki Mincho and Shinonome."""
import argparse
from pathlib import Path
from zipfile import ZipFile

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen, TTGlyphPointPen
from fontTools.ttLib import newTable
from fontTools.ttLib.tables.ttProgram import Program
from fontTools.ttLib.woff2 import WOFF2FlavorData

from block_cmap import optimize_cmap
from build_komorebi import LICENSE, UNIT, read_misaki
from check import ROOT, read_reference, width

COPYRIGHT = "Misaki Gothic 2nd and Misaki Mincho, Copyright (C) 2002-2021 Num Kadoma"


def insert_line(rows, index):
    """Grow a 7-dot band by one, continuing vertical and diagonal strokes."""
    first, second = rows[index:index + 2]
    bridge = []
    for col, pixel in enumerate(first):
        # A diagonal crosses the gap when a new pixel appears next to this one.
        diagonal = any(second[k] and not first[k] for k in (col-1, col+1)
                       if 0 <= k < len(first))
        bridge.append(pixel and (second[col] or diagonal))
    return rows[:index+1] + [bridge] + rows[index+1:]


def mincho_kana(archive):
    with ZipFile(archive) as z:
        bdf = z.read('misaki_mincho.bdf').decode('ascii')
    result = {}
    for block in bdf.split('STARTCHAR ')[1:]:
        code = int(block.split('ENCODING ')[1].splitlines()[0])
        if not 0x3040 <= code < 0x3100:
            continue
        _, h, x, y = map(int, block.split('BBX ')[1].splitlines()[0].split())
        rows = [0] * 8
        for i, row in enumerate(block.split('BITMAP\n')[1].splitlines()[:h]):
            rows[6 - h - y + i] = int(row, 16) >> x
        result[code] = rows
    return result


def components(rows, diagonal=True):
    """Count connected strokes, including diagonals."""
    dots = {(y, x) for y, row in enumerate(rows) for x, ink in enumerate(row) if ink}
    count = 0
    while dots:
        group = [dots.pop()]
        count += 1
        while group:
            y, x = group.pop()
            for a in (y-1, y, y+1):
                for b in (x-1, x, x+1):
                    if (diagonal or a == y or b == x) and (a, b) in dots:
                        group.append((a, b))
                        dots.remove((a, b))
    return count


# Keep the lower curves joined at pixel edges and distinguish the tops of ら and る.
REDRAWN_KANA = {
    'も': (0x10, 0xfc, 0x20, 0xf8, 0x22, 0x22, 0x36, 0x1c),
    'に': (0x80, 0x9e, 0x80, 0x80, 0x90, 0x90, 0x9e, 0x80),
    'ら': (0x38, 0x0c, 0x40, 0x5c, 0x76, 0x02, 0x06, 0x3c),
    'る': (0x7e, 0x0c, 0x18, 0x3e, 0x63, 0xb1, 0x2b, 0x3e),
}


def enlarge_kana(code, drawings, reference):
    """Compare 36 row and column insertions from each source drawing."""
    if chr(code) in REDRAWN_KANA:
        return REDRAWN_KANA[chr(code)]

    # Area sampling on a common 24×24 grid. Each output row spans three units,
    # overlapping two source rows by either 2:1 or 1:2.
    pairs = []
    for i in range(8):
        start = 3 * i // 2
        pairs.append([(start, 2 - i % 2), (start + 1, 1 + i % 2)])
    target = [[sum(v * w for i, v in ys for j, w in xs
                   if reference & (1 << (143 - 12*i - j))) for xs in pairs] for ys in pairs]
    best = None
    # Prefer the Gothic source to match the kanji when scores are close.
    for rows, weight in zip(drawings, (11, 10)):
        source = [[row >> (7-x) & 1 for x in range(7)] for row in rows[:7]]
        strokes = components(source)
        runs = components(source, diagonal=False)
        for y in range(6):
            columns = list(zip(*insert_line(source, y)))
            for x in range(6):
                candidate = list(zip(*insert_line(columns, x)))
                dots = [(a, b) for a, row in enumerate(candidate) for b, bit in enumerate(row) if bit]
                # Maximize cosine similarity without floating-point tie breaking.
                match = weight * sum(target[a][b] for a, b in dots) ** 2
                if best is not None and match * best_count <= best_match * len(dots):
                    continue
                if (components(candidate) == strokes
                        and components(candidate, diagonal=False) <= runs):
                    best, best_match, best_count = candidate, match, len(dots)
    if best is None:
        return drawings[0]
    return [sum(bit << (7-i) for i, bit in enumerate(row)) for row in best]


def pieces(code, rows, reference):
    if code is not None and code < 128:
        # Keep the taller half-width letters, figures and punctuation intact.
        for y in (0, 6):
            for x in range(6):
                bits = sum(((reference[code] >> (71 - 6*(y+i) - x)) & 1) << (5-i)
                           for i in range(6))
                if bits:
                    yield bits, x, 4-y
        return
    # Keep blank columns. Most characters have the same seven positions.
    count = 8 if any(row & 1 for row in rows) else 7
    for x in range(count):
        bits = sum(((row >> (7-x)) & 1) << (7-i) for i, row in enumerate(rows))
        yield bits, x+2, 0


def column_outline(bits):
    pen = TTGlyphPointPen(None)

    def contour(*points):
        pen.beginPath()
        for x, y in points:
            pen.addPoint((x * UNIT, y * UNIT), segmentType='line')
        pen.endPath()

    # The two isolated points add no ink. They keep column bounds constant
    # and make the composite bounding boxes highly repetitive in WOFF2.
    contour((0, 0))
    contour((1, 8))
    y = 0
    while y < 8:
        if not bits & (1 << y):
            y += 1
            continue
        start = y
        while bits & (1 << y):
            y += 1
        contour((0, start), (0, y), (1, y), (1, start))
    return pen.glyph()


def build(tiles, reference):
    names = {c: f'uni{c:04X}' for c in tiles}
    missing = [254, 130, 130, 130, 130, 130, 254, 0]
    columns = {c: list(pieces(c, rows, reference)) for c, rows in tiles.items()}
    columns[None] = list(pieces(None, missing, reference))
    # Group the common seven-row shapes first, then the taller ones.
    patterns = {t for items in columns.values() for t, _, _ in items}
    patterns = sorted(patterns, key=lambda t: (t & 1, t))
    ids = {t: f'col{t}' for t in patterns}
    glyphs = {name: column_outline(t) for t, name in ids.items()}
    metrics = {name: (UNIT, 0) for name in glyphs}
    for c, items in columns.items():
        name = names.get(c, '.notdef')
        pen = TTGlyphPen(glyphs)
        for t, x, y in items:
            pen.addComponent(ids[t], (1, 0, 0, 1, x * UNIT, y * UNIT))
        glyphs[name] = pen.glyph()
        advance = width(c) if c is not None else 12
        left = min((x for _, x, _ in items), default=0)
        metrics[name] = (advance * UNIT, left * UNIT)
    b = FontBuilder(12 * UNIT, isTTF=True)
    b.setupGlyphOrder(['.notdef', *ids.values(), *names.values()])
    b.setupCharacterMap(names)
    b.setupGlyf(glyphs)
    b.setupHorizontalMetrics(metrics)
    b.setupHorizontalHeader(ascent=10 * UNIT, descent=-2 * UNIT)
    b.setupNameTable(dict(familyName='Suzune 12', styleName='Regular',
                          fullName='Suzune 12 Regular', psName='Suzune12-Regular',
                          uniqueFontIdentifier='Suzune12-Regular-1.000', version='Version 1.000',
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
                        default=ROOT / 'entries/freestyle/Suzune12.woff2')
    args = parser.parse_args()
    reference = read_reference(ROOT / 'reference/shinonome12.txt')
    tiles = read_misaki(args.archive, reference)
    mincho = mincho_kana(args.archive)
    for code, drawing in tiles.items():
        if code in mincho:
            tiles[code] = enlarge_kana(code, (drawing, mincho[code]), reference[code])
    build(tiles, reference).save(args.output)
