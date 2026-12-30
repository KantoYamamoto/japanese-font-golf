"""Reproduce Minamo.mnm from Japanese Font Golf's original Minamo.woff2."""
import argparse
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from struct import Struct, pack
from subprocess import run
import sys
from tempfile import TemporaryDirectory

from fontTools.ttLib import TTFont

SOURCE = Path(__file__).resolve().parent / "src"
FONT_SHA = "cb3e94f8489549baddf5ff9cdb263081a467b80df0a10733e2543edc56a032ba"
POINT = Struct("<hhBBBB")


def bits(flags):
    data = bytearray()
    for i, flag in enumerate(flags):
        if not i % 8:
            data.append(0)
        data[-1] |= int(flag) << (i % 8)
    return data


def metadata(font):
    """Preserve names and license, metrics and the Unicode coverage mask."""
    fixed = ("OS/2", "gasp", "head", "hhea", "maxp", "name", "post")
    data = bytearray([len(fixed)])
    for key in fixed:
        raw = font.getTableData(key)
        data += pack(">4sH", key.encode("ascii"), len(raw)) + raw

    # Minamo's widths are either half or full width. With the exception of
    # .notdef the left bearing is the glyph's minimum x coordinate.
    names = font.getGlyphOrder()
    metrics = font["hmtx"].metrics
    count = font["hhea"].numberOfHMetrics
    data += pack(">h", metrics[names[0]][1])
    data += bits(metrics[name][0] == 1024 for name in names[:count])

    # Glyphs are already in Unicode order. Start a new mask after a long gap.
    runs = []
    for code in sorted(font.getBestCmap()):
        if not runs or code - runs[-1][-1] > 32:
            runs.append([])
        runs[-1].append(code)
    data.append(len(runs))
    for codes in runs:
        active = set(codes)
        first, last = codes[0], codes[-1]
        data += pack(">HH", first, last)
        data += bits(c in active for c in range(first, last + 1))
    return data


def sign(x):
    return (x > 0) - (x < 0)


def points(font):
    """Direction at the start of each contour uses its closing edge."""
    glyf = font["glyf"]
    for name in font.getGlyphOrder():
        coords, ends, flags = glyf[name].getCoordinates(glyf)
        start = 0
        for end in ends:
            for i in range(start, end + 1):
                x, y = coords[i]
                x0, y0 = coords[end if i == start else i - 1]
                symbol = 4 + sign(x - x0) + 3 * sign(y - y0) + 9 * flags[i]
                tag = 3 if i == 0 else int(i == start)
                yield POINT.pack(x, y, symbol, tag, i == end, end == ends[-1])
            start = end + 1


def encode(data):
    if sys.byteorder != "little":
        raise RuntimeError("The native encoder requires a little-endian CPU")
    if sha256(data).hexdigest() != FONT_SHA:
        raise ValueError("Expected the Minamo.woff2 release from Japanese Font Golf")
    with TemporaryDirectory() as temp:
        work = Path(temp)
        with TTFont(BytesIO(data), recalcTimestamp=False) as font:
            meta = metadata(font)
            (work / "raw.dat").write_bytes(b"".join(points(font)))
        for program in ("search", "encoder"):
            exe = work / program
            run(["c++", "-std=c++17", "-O3", "-ffp-contract=off",
                 SOURCE / f"{program}.cpp", "-o", exe], check=True)
            run([exe], cwd=work, check=True)
        body = meta + (work / "outlines").read_bytes()
    return pack(">4sH32s", b"MNM1", len(meta), sha256(body).digest()) + body


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    encoded = encode(args.source.read_bytes())
    args.destination.parent.mkdir(exist_ok=True, parents=True)
    args.destination.write_bytes(encoded)
    print(f"{args.destination}  {len(encoded)/1000:.3f} KB  SHA-256 {sha256(encoded).hexdigest()}")
