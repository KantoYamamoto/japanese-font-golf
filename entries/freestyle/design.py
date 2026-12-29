"""Look for tiny changes to corners and stroke ends that increase tile reuse."""
from collections import Counter


def is_kanji(code):
    # JIS rows 16–84. The symbol 仝 is outside the 6,355 competition kanji.
    return 0xB0 <= chr(code).encode('euc_jp')[0] <= 0xF4


def block(rows, x, y):
    """The 4x2 tile containing a proposed change."""
    shift = 8 - (x // 4) * 4
    top = y - y % 2
    return (((rows[top] >> shift) & 15) << 4) | ((rows[top+1] >> shift) & 15)


def corner(rows, x, y):
    """Keep the number of ink runs on every horizontal and vertical line."""
    def ink(dx, dy):
        return rows[y+dy] >> (11-x-dx) & 1

    if ink(-1, 0) == ink(1, 0) or ink(0, -1) == ink(0, 1):
        return False
    # The opposite diagonal must be blank. The two white neighbours can
    # then stay connected around the corner without opening a closed pocket.
    dx = 1 if ink(1, 0) else -1
    dy = 1 if ink(0, 1) else -1
    if ink(-dx, -dy):
        return False
    # Don't fill a corner if that would make a solid 2x2 blot.
    return ink(0, 0) or not ink(dx, dy)


def long_stroke_end(rows, x, y):
    """Allow shortening a straight run of four or more dots by one."""
    def ink(dx, dy):
        u, v = x + dx, y + dy
        return 0 <= u < 12 and 0 <= v < 12 and rows[v] >> (11-u) & 1

    if not ink(0, 0):
        return False
    neighbours = [(dx, dy) for dx, dy in [(1, 0), (-1, 0), (0, 1), (0, -1)] if ink(dx, dy)]
    if len(neighbours) != 1:
        return False
    dx, dy = neighbours[0]
    # Don't sever a diagonal stroke past this endpoint.
    if ink(-dx+dy, -dy+dx) or ink(-dx-dy, -dy-dx):
        return False
    return ink(2*dx, 2*dy) and ink(3*dx, 3*dy)


def candidates(rows, counts, ratio):
    for y in range(1, 11):
        for x in range(1, 11):
            if not (corner(rows, x, y) or long_stroke_end(rows, x, y)):
                continue
            old = block(rows, x, y)
            new = old ^ (1 << (7 - 4*(y%2) - x%4))
            if counts[new] >= counts[old]*ratio:
                yield counts[new] / counts[old], x, y


def redesign(glyphs, ratio=2, limit=3):
    """Greedy search. Keep kana, punctuation and all half-width glyphs intact."""
    counts = Counter(block(rows, x, y) for c, rows in glyphs.items() if is_kanji(c)
                     for y in range(0, 12, 2) for x in range(0, 12, 4))
    used = set(glyphs.values())
    result = glyphs.copy()
    if limit == 0:
        return result
    for c, rows in glyphs.items():
        if not is_kanji(c):
            continue
        edited = list(rows)
        changes = []
        for _, x, y in sorted(candidates(rows, counts, ratio), reverse=True):
            if any((abs(x-u) <= 1 and abs(y-v) <= 1) or
                   (x//4 == u//4 and y//2 == v//2) for u, v in changes):
                continue
            edited[y] ^= 1 << (11-x)
            if tuple(edited) in used:
                edited[y] ^= 1 << (11-x)
                continue
            changes.append((x, y))
            if len(changes) == limit:
                break
        result[c] = tuple(edited)
        used.add(result[c])
    return result
