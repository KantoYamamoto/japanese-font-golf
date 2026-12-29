"""Check the bundled entries, or try a new WOFF2 against the same reference."""
import argparse
from hashlib import sha256
from io import BytesIO
from pathlib import Path

from fontTools.ttLib import TTFont, TTLibError
from PIL import ImageFont

ROOT = Path(__file__).resolve().parents[1]
HEIGHT = 12
BASELINE = 10
REFERENCE_SHA256 = "29b7b1dc493ae40710c5de171b4be074a2366a5566771804a2c7f96bc85e76df"


def width(code):
    return 6 if code < 128 else 12


def read_reference(path):
    if sha256(path.read_bytes()).hexdigest() != REFERENCE_SHA256:
        raise ValueError(f"{path.name}: the challenge input has changed")
    tiles = {}
    for number, line in enumerate(path.read_text(encoding="ascii").splitlines(), 1):
        key, bitmap = line.split(" ")
        code = int(key, 16)
        if code in tiles or len(bitmap) * 4 != width(code) * HEIGHT:
            raise ValueError(f"{path.name}:{number}: duplicate code or wrong bitmap length")
        tiles[code] = int(bitmap, 16)
    if len(tiles) != 6974:
        raise ValueError(f"Expected 6974 reference characters, found {len(tiles)}")
    return tiles


def rasterize(path, reference):
    with TTFont(path, recalcBBoxes=False, recalcTimestamp=False) as font:
        if font.flavor != ("woff2" if path.suffix == ".woff2" else None):
            raise ValueError(f"{path.name}: format does not match extension")
        cmap = font.getBestCmap()
        if not cmap:
            raise ValueError(f"{path.name}: missing Unicode cmap")
        codes = cmap.keys()
        if codes != reference.keys():
            code = min(codes ^ reference.keys())
            raise ValueError(f"{path.name}: cmap differs at U+{code:04X}")
        # FreeType builds may lack WOFF2 support. Unpack that container first.
        source = path
        if font.flavor == "woff2":
            source = BytesIO()
            font.flavor = None
            font.save(source)
            source.seek(0)
    face = ImageFont.truetype(source, size=HEIGHT, layout_engine=ImageFont.Layout.BASIC)
    tiles = {}
    for code in reference:
        char, w = chr(code), width(code)
        label = f"{path.name} U+{code:04X} {char}"
        if face.getlength(char) != w:
            raise ValueError(f"{label}: expected advance {w} px")
        mask, (left, top) = face.getmask2(char, mode="L", anchor="ls")
        bits = 0
        for i, alpha in enumerate(bytes(mask)):
            if not alpha:
                continue
            dy, dx = divmod(i, mask.size[0])
            x, y = left + dx, BASELINE + top + dy
            if alpha != 255 or not (0 <= x < w and 0 <= y < HEIGHT):
                raise ValueError(f"{label}: invalid pixel ({x}, {y}), alpha={alpha}")
            bits |= 1 << ((HEIGHT - y) * w - 1 - x)
        tiles[code] = bits
    return tiles


def compression(size, codes):
    raw_bytes = sum(width(c) * HEIGHT for c in codes) // 8
    ratio = size / raw_bytes
    change = f"{1 - ratio:.2%}減" if ratio <= 1 else f"{ratio - 1:.2%}増"
    return f"{ratio:.2%}（{change}）"


def recognition(tiles):
    from recognize import count_correct
    correct = count_correct(tiles)
    return f"{correct / len(tiles):.2%}（{correct:,} / {len(tiles):,}字）"


def check(category, path, reference, *, check_ttf=False):
    if path.suffix != ".woff2":
        raise ValueError(f"{path.name}: expected a .woff2 file")
    tiles = rasterize(path, reference)
    if check_ttf:
        ttf = rasterize(path.with_suffix(".ttf"), reference)
        for code in reference:
            if ttf[code] != tiles[code]:
                raise ValueError(f"{path.name}: TTF and WOFF2 differ at U+{code:04X}")
    print(f"{path.name}  {path.stat().st_size:,} B")
    if category == "freestyle":
        metric = recognition(tiles)
        print(f"単字認識の正答率（参考）  {metric}")
        return tiles, metric
    for code, bits in tiles.items():
        if bits != reference[code]:
            raise ValueError(f"Lossless: bitmap differs at U+{code:04X} {chr(code)}")
    print(f"Lossless: all {len(reference):,} characters match")
    metric = compression(path.stat().st_size, reference)
    print(f"圧縮率  {metric}")
    return tiles, metric


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("category", nargs="?", choices=["lossless", "freestyle"])
    parser.add_argument("path", nargs="?", type=Path)
    args = parser.parse_args()
    if args.category and not args.path:
        parser.error("supply a .woff2 path after the category")
    reference = read_reference(ROOT / "reference/shinonome12.txt")
    if args.path:
        check(args.category, args.path, reference)
    else:
        for category, name in [("lossless", "Sonomama12"), ("freestyle", "Tsumetsume12")]:
            check(category, ROOT / "entries" / category / f"{name}.woff2", reference, check_ttf=True)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, TTLibError) as error:
        raise SystemExit(str(error))
