"""Build Ayame12 with a new numbering of Moku's 6-dot drawing routines."""
import argparse
from io import BytesIO
from pathlib import Path
import struct

import brotli
from fontTools.misc.psCharStrings import T2CharString
from fontTools.ttLib.woff2 import WOFF2Reader

from build_moku import BIAS, FIRST_COLUMN, make_font
from check import ROOT, read_reference, width
from fonts import UNIT, serialize


def new_id(old):
    """Map the three moves and 192 column routines into one-byte operands."""
    # Type 2 encodes subroutine ID 0 as byte 32. Move the three starting
    # positions to bytes 240..242, separate from the column codes.
    if old < 3:
        return 240 + old - 32
    bank, bit_index = divmod(old - FIRST_COLUMN, 64)
    bits = 63 - bit_index
    # The odd multiplier permutes all 64 patterns without collisions.
    # Group the two halves of the last bank at opposite ends of the range.
    slot = (63 * bits + 31) % 64
    if bank == 2:
        return slot if slot < 32 else slot + 128
    return 32 + 64 * bank + slot


def remap(font):
    cff = font['CFF2'].cff
    top = cff.topDictIndex[0]
    # Both banks use the same numbering. The nested calls consume operands
    # from the glyph program, so only those operands have to change.
    for bank in (top.FDArray[0].Private.Subrs, cff.GlobalSubrs):
        programs = [T2CharString(program=[]) for _ in range(new_id(2) + 1)]
        for index, charstring in enumerate(bank):
            if index < 3 or index >= FIRST_COLUMN:
                programs[new_id(index)] = charstring
        bank.items = programs
    for name in font.getGlyphOrder():
        string = top.CharStrings[name]
        string.program = [new_id(op + BIAS) - BIAS if isinstance(op, int) else op
                          for op in string.program]

    # Draw the same missing-glyph box with two rectangles. Its length also
    # determines the alignment of every subsequent offset in the CFF2 index.
    box = [1, 9, 'rmoveto', 10, -10, -10, 'hlineto', 1, 9, 'rmoveto',
           -8, 'vlineto', 8, 'hlineto', 8, 'vlineto', -8, 'hlineto']
    top.CharStrings['.notdef'] = T2CharString(
        program=[v * UNIT if isinstance(v, int) else v for v in box])


def compress(font):
    """Recompress the standard WOFF2 table stream with a tuned block boundary."""
    source = BytesIO(serialize(font, True))
    directory = WOFF2Reader(source)
    raw = directory.transformBuffer.getvalue()
    # Search results for this character set put the split 176 bytes past
    # the glyph programs, just inside the local subroutine table.
    strings = font['CFF2'].cff.topDictIndex[0].CharStrings
    last = strings[font.getGlyphOrder()[-1]].bytecode
    cut = raw.index(last) + len(last) + 176
    encoder = brotli.Compressor(mode=brotli.MODE_FONT)
    packed = encoder.process(raw[:cut]) + encoder.flush()
    packed += encoder.process(raw[cut:]) + encoder.finish()
    if brotli.decompress(packed) != raw:
        raise ValueError('WOFF2 table stream did not round-trip')

    # The font has no optional WOFF2 metadata or private data. Only the
    # container size and compressed stream size change in the header.
    start = source.tell() - directory.totalCompressedSize
    result = bytearray(source.getvalue()[:start])
    result.extend(packed)
    result.extend(bytes(-len(result) % 4))
    struct.pack_into('>I', result, 8, len(result))
    struct.pack_into('>I', result, 20, len(packed))
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, nargs='?',
                        default=ROOT / 'entries/lossless/Ayame12.woff2')
    args = parser.parse_args()
    tiles = {}
    for code, bits in read_reference(ROOT / 'reference/shinonome12.txt').items():
        w = width(code)
        tiles[code] = tuple((bits >> (y * w)) & ((1 << w) - 1) for y in reversed(range(12)))
    font = make_font(tiles, 'Ayame 12')
    remap(font)
    args.output.write_bytes(compress(font))
