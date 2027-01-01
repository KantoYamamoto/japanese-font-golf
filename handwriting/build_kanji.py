"""Build the random-access KanjiVG stroke bank with Python 3.11+.

    curl -fLO https://github.com/KanjiVG/kanjivg/releases/download/r20250816/kanjivg-20250816.xml.gz
    python3 build_kanji.py kanjivg-20250816.xml.gz

kanji.bin adapts KanjiVG © 2009–2013 Ulrich Apel (https://kanjivg.tagaini.net/)
under CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/).
"""
import argparse
from collections import defaultdict
import gzip
import hashlib
from pathlib import Path
import re
from statistics import median
import struct
from xml.etree import ElementTree

from build_strokes import SHA256


def points(path):
    """Expand the pinned archive's M/m, C/c and S/s to absolute cubic points."""
    xy = []
    for command, body in re.findall(r"([A-Za-z])([^A-Za-z]*)", path):
        values = [float(n) for n in re.findall(r"-?(?:\d+\.?\d*|\.\d+)", body)]
        if command in "Mm" and len(values) == 2 and not xy:
            xy.extend(values)
            continue
        step = 6 if command in "Cc" else 4
        if command not in "CcSs" or not xy or len(values) % step:
            raise ValueError(f"Unexpected path: {path}")
        for i in range(0, len(values), step):
            x, y = xy[-2:]
            curve = values[i:i + step]
            if command.islower():
                curve = [a + (y if j % 2 else x) for j, a in enumerate(curve)]
            if step == 4:
                # S reflects the preceding control point across its endpoint.
                xy.extend([x, y] if len(xy) == 2 else [2*x - xy[-4], 2*y - xy[-3]])
            xy.extend(curve)
    return xy


def load(archive):
    if hashlib.sha256(archive).hexdigest() != SHA256:
        raise ValueError("Expected the official kanjivg-20250816.xml.gz archive")
    glyphs = {}
    for node in ElementTree.fromstring(gzip.decompress(archive)).iter("kanji"):
        name = node.attrib["id"].removeprefix("kvg:kanji_")
        if "-" in name:  # Skip named variants.
            continue
        strokes = []
        for i, stroke in enumerate(node.iter("path"), 1):
            if stroke.attrib["id"] != f"kvg:{name}-s{i}":
                raise ValueError(f"Unexpected stroke order for {name}")
            kind = stroke.get("{http://kanjivg.tagaini.net}type", "")
            strokes.append((kind, points(stroke.attrib["d"])))
        glyphs[int(name, 16)] = strokes
    return glyphs


def zigzag(n):
    return 2 * abs(n) - (n < 0)


def predictor(column):
    """Choose the Rice parameter minimizing bits for one control coordinate."""
    center = int(median(column))
    values = [zigzag(n - center) for n in column]
    costs = [(k+1) * len(values) + sum(n >> k for n in values) for k in range(8)]
    return center * 8 + costs.index(min(costs))


def pack(strokes, models):
    # Low k bits, then a unary quotient. Each character starts on a byte boundary.
    bits = length = 0

    def rice(n, k):
        nonlocal bits, length
        quotient, low = divmod(n, 1 << k)
        bits |= (low | ((1 << quotient) - 1) << k) << length
        length += k + 1 + quotient

    for key, deltas in strokes:
        index, params = models[key]
        rice(index, 3)
        for n, param in zip(deltas, params, strict=True):
            rice(zigzag(n - (param >> 3)), param & 7)
    return bytes([len(strokes)]) + bits.to_bytes((length + 7) // 8, "little")


def encode(glyphs):
    # Similar stroke types with the same curve count share a predictor.
    groups = defaultdict(list)
    entries = {}
    for code, strokes in sorted(glyphs.items()):
        entries[code] = []
        for kind, xy in strokes:
            key = kind, len(xy)
            # Quantize absolute positions first, so delta errors never accumulate.
            coords = [round(v * 4) for v in xy]
            deltas = [a - b for a, b in zip(coords, [0, 0] + coords)]
            groups[key].append(deltas)
            entries[code].append((key, deltas))

    header = bytearray(b"KVG1") + struct.pack("<BH", len(groups), len(entries))
    models = {}
    for key in sorted(groups, key=lambda key: -len(groups[key])):
        kind, count = key
        label = kind.encode("utf-8")
        params = [predictor(col) for col in zip(*groups[key])]
        models[key] = len(models), params
        header += bytes([len(label), count]) + label + struct.pack(f"<{count}h", *params)

    payload = bytearray()
    for code, strokes in entries.items():
        data = pack(strokes, models)
        header += code.to_bytes(3, "little") + len(data).to_bytes(2, "little")
        payload += data
    return header + payload


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    glyphs = load(args.archive.read_bytes())
    data = encode(glyphs)
    Path(__file__).with_name("kanji.bin").write_bytes(data)
    print(f"{len(glyphs):,} characters, {sum(map(len, glyphs.values())):,} strokes, {len(data):,} bytes")
