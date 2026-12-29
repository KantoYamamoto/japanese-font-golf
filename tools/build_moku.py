"""Build an OpenType/CFF2 font from the 64 possible 1×6 pixel columns."""
import argparse
from pathlib import Path

from fontTools.cffLib import SubrsIndex
from fontTools.fontBuilder import FontBuilder
from fontTools.misc.psCharStrings import T2CharString

from block_cmap import optimize_cmap
from check import ROOT, read_reference, width
from fonts import UNIT, serialize

# Type 2 adds a bias of 107 to a subroutine operand. IDs 0..214 take
# one byte each. Using the upper 192 IDs for tiles compresses well.
BIAS = 107
FIRST_COLUMN = 215 - 3 * 64
# Adjacent positions share the same range but alternate local/global calls.
# Each of the six positions therefore invokes a different set of routines.
POSITION = (128, 128, 0, 0, 64, 64)


def column(bits):
    """Draw one column from top to bottom, ending one pixel to the right."""
    program = []
    y = last = 0
    while y < 6:
        if not bits & (32 >> y):
            y += 1
            continue
        top = y
        while y < 6 and bits & (32 >> y):
            y += 1
        if top != last:
            program.extend([(last - top) * UNIT, 'vmoveto'])
        program.extend([UNIT, (top - y) * UNIT, -UNIT, 'hlineto'])
        last = y
    return program + [UNIT, last * UNIT, 'rmoveto']


def add_subroutines(font):
    cff = font['CFF2'].cff
    private = cff.topDictIndex[0].FDArray[0].Private
    private.Subrs = SubrsIndex()
    # The deepest call selects the start of a strip. The six column calls
    # unwind one at a time, leaving no tile operands on the drawing stack.
    starts = [[], [-12 * UNIT, -6 * UNIT, 'rmoveto'], [10 * UNIT, 'vmoveto']]
    for bank, call in ((private.Subrs, 'callgsubr'), (cff.GlobalSubrs, 'callsubr')):
        for i in range(FIRST_COLUMN):
            program = starts[i] if i < len(starts) else []
            bank.append(T2CharString(program=program))
        for _ in range(3):
            for bits in reversed(range(64)):
                bank.append(T2CharString(program=[call] + column(bits)))


def compose(rows, width):
    """Four 6×6 strips, each encoded as seven operands and a call."""
    program = []
    rows = [row << (12 - width) for row in rows]
    for top in (0, 6):
        for left in (0, 6):
            start = 0 if left else (1 if top else 2)
            program.append(start - BIAS)
            for i, offset in enumerate(POSITION):
                bits = 0
                for row in rows[top:top+6]:
                    bits = (bits << 1) | ((row >> (11 - left - i)) & 1)
                program.append(FIRST_COLUMN + offset + (63 - bits) - BIAS)
            program.append('callgsubr')
    return T2CharString(program=program)


def make_font(tiles, family):
    names = {code: f'uni{code:04X}' for code in sorted(tiles)}
    missing = (0, 0x7fe) + (0x402,) * 8 + (0x7fe, 0)
    glyphs = {'.notdef': compose(missing, 12)}
    metrics = {'.notdef': (12 * UNIT, UNIT)}
    for code, name in names.items():
        advance = width(code)
        rows = tiles[code]
        glyphs[name] = compose(rows, advance)
        left = advance - max(rows).bit_length() if any(rows) else 0
        metrics[name] = (advance * UNIT, left * UNIT)

    builder = FontBuilder(12 * UNIT, isTTF=False)
    builder.setupGlyphOrder(list(glyphs))
    builder.setupCharacterMap(names)
    builder.setupCFF2(glyphs)
    add_subroutines(builder.font)
    builder.setupHorizontalMetrics(metrics)
    builder.setupHorizontalHeader(ascent=10 * UNIT, descent=-2 * UNIT,
                                  advanceWidthMax=12 * UNIT, xMaxExtent=12 * UNIT)
    stem = family.replace(' ', '')
    builder.setupNameTable(dict(familyName=family, styleName='Regular', fullName=family + ' Regular',
                                uniqueFontIdentifier=stem + '-Regular-1.000', psName=stem + '-Regular',
                                version='Version 1.000', description='12 pixel conversion from Shinonome by Yasuyuki Furukawa and /efont/.'))
    builder.setupOS2(sTypoAscender=10 * UNIT, sTypoDescender=-2 * UNIT, usWinAscent=10 * UNIT,
                     usWinDescent=2 * UNIT, fsType=0, fsSelection=0x40)
    builder.setupPost(keepGlyphNames=False)
    builder.setupMaxp()
    font = builder.font
    head = font['head']
    head.created = head.modified = 3800000000
    head.yMin, head.xMax, head.yMax = -2 * UNIT, 12 * UNIT, 10 * UNIT
    font.recalcTimestamp = font.recalcBBoxes = False
    optimize_cmap(font)
    return font


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, nargs='?',
                        default=ROOT / 'entries/lossless/Moku12.woff2')
    args = parser.parse_args()
    reference = read_reference(ROOT / 'reference/shinonome12.txt')
    tiles = {}
    for code, bits in reference.items():
        w = width(code)
        tiles[code] = tuple((bits >> (y * w)) & ((1 << w) - 1) for y in reversed(range(12)))
    args.output.write_bytes(serialize(make_font(tiles, 'Moku 12'), True))
