/* A single glyph, no mutable state or runtime library. ARMv6-M, little endian. */
#include <stdint.h>

typedef struct {
    uint8_t pages[256];       /* page number + 1, or zero if absent */
    uint8_t records[93][34];  /* first glyph ID and 256 presence bits */
    uint8_t starts[109][3];   /* byte offset of every 64th glyph */
    uint8_t lengths[3487];    /* two 4-bit lengths per byte */
    uint8_t white[2048];      /* probability of a white pixel, scaled by 256 */
    uint8_t glyphs[];
} Font;

#define FONT ((const Font *)TABLE_BASE)

uint32_t decode(uint32_t code, uint8_t *out) {
    if (code > 0xffff || !FONT->pages[code >> 8])
        return 0;
    const uint8_t *page = FONT->records[FONT->pages[code >> 8] - 1];
    unsigned index = page[0] | (page[1] << 8);
    const uint8_t *bits = page + 2;
    unsigned slot = (code & 255) >> 3;
    unsigned mask = 1u << (code & 7);
    if (!(bits[slot] & mask))
        return 0;
    for (unsigned i = 0; i <= slot; ++i) {
        unsigned set = bits[i];
        if (i == slot)
            set &= mask - 1;
        while (set) {
            set &= set - 1;
            ++index;
        }
    }

    /* Skip at most 63 lengths. No other glyph data is read. */
    const uint8_t *group = FONT->starts[index >> 6];
    unsigned offset = group[0] | (group[1] << 8) | (group[2] << 16);
    unsigned size;
    for (unsigned i = index & ~63u; ; ++i) {
        size = 3 + ((FONT->lengths[i >> 1] >> (4 * (i & 1))) & 15);
        if (i == index)
            break;
        offset += size;
    }
    const uint8_t *p = FONT->glyphs + offset;
    const uint8_t *end = p + size;
    unsigned width = code < 128 ? 6 : 12;
    if (size == width * 12 / 8) {
        while (p != end)
            *out++ = *p++;
        return width;
    }

    uint32_t lo = 0, hi = UINT32_MAX, value = 0;
    for (unsigned i = 0; i < 4; ++i)
        value = (value << 8) | (p == end ? 0 : *p++);
    unsigned previous = 0, above = 0, buffer = 0, count = 0;
    for (unsigned y = 0; y < 12; ++y) {
        unsigned current = 0;
        for (unsigned x = width; x-- > 0; ) {
            unsigned context = (current & 3) | (((previous >> x) & 31) << 2);
            context |= ((above >> (x + 1)) & 7) << 7;
            context |= (x == 0) << 10;
            uint32_t mid = lo + ((hi - lo) >> 8) * FONT->white[context];
            unsigned bit = value > mid;
            if (bit)
                lo = mid + 1;
            else
                hi = mid;
            while ((lo >> 24) == (hi >> 24)) {
                lo <<= 8;
                hi = (hi << 8) | 255;
                value = (value << 8) | (p == end ? 0 : *p++);
            }
            current = (current << 1) | bit;
            buffer = (buffer << 1) | bit;
            if ((++count & 7) == 0)
                *out++ = (uint8_t)buffer;
        }
        above = previous;
        previous = current << 2;
    }
    return width;
}
