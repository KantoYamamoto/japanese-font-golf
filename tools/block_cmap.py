"""Use short, repeated glyph IDs in the format 4 cmap of a WOFF2 font."""
import struct

from fontTools.ttLib.tables._c_m_a_p import cmap_format_4


class BlockCmap(cmap_format_4):
    def compile(self, font):
        # Group nearby characters, leaving out the long gaps between scripts.
        blocks = []
        for code in sorted(self.cmap):
            if not blocks or len(blocks[-1]) == 64 or code - blocks[-1][-1] > 128:
                blocks.append([])
            blocks[-1].append(code)

        count = len(blocks) + 1  # Include the U+FFFF sentinel.
        starts, ends, deltas, offsets, ids = [], [], [], [], []
        for index, codes in enumerate(blocks):
            start, end = codes[0], codes[-1]
            starts.append(start)
            ends.append(end)
            # idDelta applies only to nonzero values. Each block starts at 1,
            # with zeros for unsupported characters between consecutive IDs.
            base = font.getGlyphID(self.cmap[start]) - 1
            deltas.append(base)
            # idRangeOffset counts bytes from its own position to the first ID.
            offsets.append(2 * (count - index + len(ids)))
            for code in range(start, end + 1):
                ids.append(font.getGlyphID(self.cmap[code]) - base if code in self.cmap else 0)

        length = 16 + 8 * count + 2 * len(ids)
        exponent = count.bit_length() - 1
        search_range = 2 << exponent
        header = [4, length, 0, 2 * count, search_range, exponent, 2 * count - search_range]
        words = (header + ends + [0xffff, 0] + starts + [0xffff] + deltas + [1]
                 + offsets + [0] + ids)
        return struct.pack(f'>{len(words)}H', *words)


def optimize_cmap(font):
    """Apply to FontBuilder fonts with consecutive BMP glyphs in Unicode order."""
    tables = font['cmap'].tables
    for index, old in enumerate(tables):
        if old.format != 4:
            raise ValueError('Expected a format 4 cmap')
        table = BlockCmap(4)
        table.platformID, table.platEncID = old.platformID, old.platEncID
        table.language, table.cmap = old.language, old.cmap
        tables[index] = table
