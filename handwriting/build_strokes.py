"""Extract the 46 basic hiragana in stroke order from KanjiVG r20250816.

Run in this directory with Python 3.11 or later:
    curl -fLO https://github.com/KanjiVG/kanjivg/releases/download/r20250816/kanjivg-20250816.xml.gz
    python3 build_strokes.py kanjivg-20250816.xml.gz
"""
import argparse
from base64 import b64encode
import gzip
import hashlib
from pathlib import Path
import re
from xml.etree import ElementTree


SHA256 = "b36579789775ea912d5e98356bf243f54fb953fa3b58a16c2d6995f252e2a3e2"
KANA = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん"
MODULE = """// KanjiVG © 2009–2013 Ulrich Apel · https://kanjivg.tagaini.net/
// https://github.com/KanjiVG/kanjivg/releases/tag/r20250816
// CC BY-SA 3.0 · https://creativecommons.org/licenses/by-sa/3.0/
// build_strokes.py extracts 46 hiragana, rounds to 0.25 and encodes control point deltas.
const data = atob("PAYLOAD");
let offset = 0;

function read(count) {
  let n = 0;
  while (count--) {
    const byte = data.charCodeAt(offset >> 3);
    n = 2 * n + ((byte >> (offset++ & 7)) & 1);
  }
  return n;
}

function delta() {
  let n = read(5);
  while (read(1)) n += 32;
  return (n >> 1) ^ -(n & 1);
}

export const STROKES = {};
for (const char of "HIRAGANA") {
  const paths = STROKES[char] = [];
  do {
    const curves = read(4);
    let x = read(9), y = read(9);
    let path = `M${x / 4} ${y / 4}`;
    for (let i = 0; i < curves * 3; i++) {
      x += delta();
      y += delta();
      path += (i % 3 ? " " : "C") + `${x / 4} ${y / 4}`;
    }
    paths.push(path);
  } while (read(1));
}
"""


def points(path):
    # In the pinned archive all 104 paths use M followed by explicit relative
    # cubics. Round only absolute positions so errors never accumulate.
    start, *curves = path.removeprefix("M").split("c")
    x, y = map(float, start.split(","))
    yield round(x * 4), round(y * 4)
    for curve in curves:
        dx1, dy1, dx2, dy2, dx, dy = map(float, re.findall(r"-?\d+(?:\.\d+)?", curve))
        yield round((x + dx1) * 4), round((y + dy1) * 4)
        yield round((x + dx2) * 4), round((y + dy2) * 4)
        x, y = x + dx, y + dy
        yield round(x * 4), round(y * 4)


def rice(delta):
    """Fold signed values around zero, then emit 5 low bits and a unary quotient."""
    n = 2 * abs(delta) - (delta < 0)
    return f"{n % 32:05b}" + "1" * (n // 32) + "0"


def encode(strokes):
    bits = []
    for ch in KANA:
        for i, path in enumerate(strokes[ch]):
            x, y = path[0]
            curves = (len(path) - 1) // 3
            if not (1 <= curves <= 15 and 0 <= x < 512 and 0 <= y < 512):
                raise ValueError(f"Invalid stroke header for {ch}")
            bits.append(f"{curves:04b}{x:09b}{y:09b}")
            for a, b in path[1:]:
                bits.extend((rice(a - x), rice(b - y)))
                x, y = a, b
            bits.append("1" if i + 1 < len(strokes[ch]) else "0")
    stream = "".join(bits)
    # Bit 0 of a byte is read first. Unused bits of the final byte are zero.
    packed = bytes(int(stream[i : i + 8][::-1], 2) for i in range(0, len(stream), 8))
    return b64encode(packed).decode("ascii")


def generate(archive):
    if hashlib.sha256(archive).hexdigest() != SHA256:
        raise ValueError("Expected the official kanjivg-20250816.xml.gz archive")
    root = ElementTree.fromstring(gzip.decompress(archive))
    ids = {f"kvg:kanji_{ord(c):05x}": c for c in KANA}
    strokes = {}
    for glyph in root.iter("kanji"):
        char = ids.get(glyph.get("id"))
        if char is None:
            continue
        paths = []
        for i, path in enumerate(glyph.iter("path"), 1):
            if path.get("id") != f"kvg:{ord(char):05x}-s{i}":
                raise ValueError(f"Unexpected stroke order for {char}")
            paths.append(list(points(path.attrib["d"])))
        strokes[char] = paths
    if set(strokes) != set(KANA) or sum(map(len, strokes.values())) != 104:
        raise ValueError("Expected 46 hiragana and 104 strokes")
    return MODULE.replace("HIRAGANA", KANA).replace("PAYLOAD", encode(strokes))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Regenerate the KanjiVG hiragana paths.")
    parser.add_argument("archive", type=Path, help="kanjivg-20250816.xml.gz")
    args = parser.parse_args()
    text = generate(args.archive.read_bytes())
    Path(__file__).with_name("strokes.js").write_text(text, encoding="utf-8")
