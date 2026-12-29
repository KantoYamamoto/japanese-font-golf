"""Check the bundled entries, or try a new WOFF2 against the same reference."""
import argparse
from collections import defaultdict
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


def report_freestyle(tiles, reference):
    changes = [(bits ^ reference[c]).bit_count() for c, bits in tiles.items()]
    changed = len(changes) - changes.count(0)
    print(f"Freestyle: changed characters = {changed:,}, changed pixels = {sum(changes):,}")
    groups = defaultdict(list)
    for code, bits in tiles.items():
        # JIS X 0208 kanji occupy rows 16–84, offset by 0xA0 in EUC-JP.
        if 0xB0 <= chr(code).encode("euc_jp")[0] <= 0xF4:
            groups[bits].append(chr(code))
    count = sum(map(len, groups.values()))
    if count != 6355:
        raise ValueError(f"Expected 6355 JIS kanji, found {count}")
    duplicates = ["".join(chars) for chars in groups.values() if len(chars) > 1]
    print(f"JIS kanji: distinct masks = {len(groups):,}, duplicate groups = {len(duplicates)}")
    if duplicates:
        print("Examples:", ", ".join(duplicates[:5]))
    return changed, sum(changes), len(duplicates)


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
        return tiles, report_freestyle(tiles, reference)
    for code, bits in tiles.items():
        if bits != reference[code]:
            raise ValueError(f"Lossless: bitmap differs at U+{code:04X} {chr(code)}")
    print(f"Lossless: all {len(reference):,} characters match")
    return tiles, None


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
