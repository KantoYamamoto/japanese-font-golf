"""Encode twelve-dot type as shared TrueType components."""
from collections import Counter
from io import BytesIO
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import newTable
from fontTools.ttLib.tables.ttProgram import Program
from fontTools.ttLib.woff2 import WOFF2FlavorData

UNIT = 8  # 96 units per em keeps all component offsets within signed bytes.


def parts(rows, width):
    # Place nonempty 4x4 pieces on the baseline, with two pixels for descenders.
    padding = (-width) % 4
    for top in range(0, len(rows), 4):
        for left in range(0, width, 4):
            tile = tuple(((v << padding) >> (width+padding-left-4)) & 15 for v in rows[top:top+4])
            if any(tile):
                yield tile, left, len(rows)-6-top


def outline(rows):
    """Emit clockwise rectangles, merging adjacent filled cells within each row."""
    pen = TTGlyphPen(None)
    for y, row in enumerate(reversed(rows)):
        x = 0
        while x < 4:
            if not (row & (8 >> x)):
                x += 1
                continue
            a = x
            while x < 4 and (row & (8 >> x)):
                x += 1
            pen.moveTo((a*UNIT, y*UNIT))
            pen.lineTo((a*UNIT, (y+1)*UNIT))
            pen.lineTo((x*UNIT, (y+1)*UNIT))
            pen.lineTo((x*UNIT, y*UNIT))
            pen.closePath()
    return pen.glyph()


def split_rare(items, counts, threshold):
    for tile, x, y in items:
        if threshold and counts[tile] >= threshold:
            yield tile, x, y
        else:
            if any(tile[:2]):
                yield tile[:2], x, y+2
            if any(tile[2:]):
                yield tile[2:], x, y


def make_font(tiles, family, web):
    size = 12
    threshold = None if web else 12
    stem = family.replace(" ", "")
    names = {c: f'uni{c:04X}' for c in tiles}
    pieces = {c: list(parts(rows, size//2 if c < 128 else size)) for c, rows in tiles.items()}
    # A visible missing glyph marker. Keep internal tile glyphs out of the cmap.
    bar = (1 << (size-1))-2
    missing = (0, bar) + ((1 << (size-2)) + 2,)*(size-4) + (bar, 0)
    pieces[None] = list(parts(missing, size))
    frequency = Counter(t for items in pieces.values() for t, x, y in items)
    pieces = {c: list(split_rare(items, frequency, threshold)) for c, items in pieces.items()}
    # Snake down/up/down. Similar radicals then produce repeated runs of IDs.
    if web:
        def column_order(part):
            _, x, y = part
            return x, y if x == 4 else -y
        pieces = {c: sorted(items, key=column_order) for c, items in pieces.items()}
    frequency = Counter(t for items in pieces.values() for t, x, y in items)
    patterns = sorted(frequency) if web else [t for t, _ in frequency.most_common()]
    ids = {t: f'tile{i}' for i, t in enumerate(patterns)}
    glyphs = {s: outline(t) for t, s in ids.items()}
    for glyph in glyphs.values():
        glyph.recalcBounds(glyphs)
    metrics = {s: (4*UNIT, g.xMin) for s, g in glyphs.items()}
    for c, items in pieces.items():
        pen = TTGlyphPen(glyphs)
        for t, x, y in items:
            pen.addComponent(ids[t], (1, 0, 0, 1, x*UNIT, y*UNIT))
        name = names[c] if c is not None else '.notdef'
        glyphs[name] = pen.glyph()
        lsb = min((x*UNIT + glyphs[ids[t]].xMin for t,x,y in items), default=0)
        metrics[name] = (UNIT*(size//2 if c is not None and c < 128 else size), lsb)

    font = FontBuilder(size*UNIT, isTTF=True)
    # With 4x2 tiles, all non-blank patterns fit in glyph IDs 1 through 255.
    order = [*ids.values(), *names.values()] if web else [*names.values(), *ids.values()]
    font.setupGlyphOrder(['.notdef', *order])
    font.setupCharacterMap(names)
    font.setupGlyf(glyphs)
    font.setupHorizontalMetrics(metrics)
    font.setupHorizontalHeader(ascent=(size-2)*UNIT, descent=-2*UNIT)
    font.setupNameTable(dict(familyName=family, styleName='Regular', fullName=family+' Regular',
                             uniqueFontIdentifier=stem+'-Regular-1.000', psName=stem+'-Regular',
                             version='Version 1.000', description=f'{size} pixel conversion from Shinonome by Yasuyuki Furukawa and /efont/.'))
    font.setupOS2(sTypoAscender=(size-2)*UNIT, sTypoDescender=-2*UNIT, usWinAscent=(size-2)*UNIT,
                  usWinDescent=2*UNIT, fsType=0, fsSelection=0x40)
    font.setupPost(keepGlyphNames=False)
    font.setupMaxp()
    # Pixel-aligned outlines must not be moved by automatic grid fitting.
    # Register the instruction as function 0, then invoke it at size setup.
    for tag, instructions in (
        ('fpgm', ['PUSHB[ ]', '0', 'FDEF[ ]', 'PUSHB[ ]', '1', '1', 'INSTCTRL[ ]', 'ENDF[ ]']),
        ('prep', ['PUSHB[ ]', '0', 'CALL[ ]']),
    ):
        font.font[tag] = newTable(tag)
        font.font[tag].program = Program()
        font.font[tag].program.fromAssembly(instructions)
    font.font['maxp'].maxStackElements = 2
    font.font['maxp'].maxFunctionDefs = 1
    font.font['head'].created = font.font['head'].modified = 3800000000
    font.font.recalcTimestamp = False
    if web:
        font.font.flavorData = WOFF2FlavorData(transformedTables={'glyf', 'loca', 'hmtx'})
    return font.font


def serialize(font, web):
    stream = BytesIO()
    font.flavor = "woff2" if web else None
    font.save(stream)
    return stream.getvalue()
