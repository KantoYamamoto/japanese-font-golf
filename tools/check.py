"""Check the bundled entries, or try a submission against the same reference."""
from dataclasses import dataclass
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import stat
import sys

from fontTools.ttLib import TTFont, TTLibError
from PIL import ImageFont

from outline import BASE_BYTES, check_outlines
from sizes import format_kb
from submission import CATEGORIES, valid_format

ROOT = Path(__file__).resolve().parents[1]
HEIGHT = 12
BASELINE = 10
MAX_ENTRY_BYTES = 1024 * 1024
WORKER_MEMORY = 1024 * 1024 * 1024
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
    return ratio_label(size, raw_bytes)


def ratio_label(size, base):
    ratio = size / base
    change = f"{1 - ratio:.2%}減" if ratio <= 1 else f"{ratio - 1:.2%}増"
    return f"{ratio:.2%}（{change}）"


def metric(category, size, codes, correct):
    if category in ("lossless", "embedded") and correct is None:
        return compression(size, codes)
    if category == "outline" and correct is None:
        return ratio_label(size, BASE_BYTES)
    if category == "freestyle" and type(correct) is int and 0 <= correct <= len(codes):
        return f"{correct / len(codes):.2%}（{correct:,} / {len(codes):,}字）"
    raise ValueError("Invalid recognition count")


def entry_size(category, path):
    info = path.lstat()
    if not valid_format(category, path.suffix) or not stat.S_ISREG(info.st_mode):
        raise ValueError(f"{path.name}: expected a regular file supported by {category}")
    if info.st_size > MAX_ENTRY_BYTES:
        raise ValueError(f"{path.name}: submission exceeds 1 MiB ({MAX_ENTRY_BYTES:,} bytes)")
    return info.st_size


@dataclass
class Measurement:
    tiles: dict | None = None
    correct: int | None = None
    instructions: int | None = None


def measure_entry(category, path, reference, *, check_ttf=False, restore=None):
    entry_size(category, path)
    if path.suffix == ".wasm":
        from decoder import decode_module

        font = decode_module(path.read_bytes())
        check_outlines(BytesIO(font), reference, allow_ttf=True)
        if restore is not None:
            suffix = ".woff2" if font.startswith(b"wOF2") else ".ttf"
            if restore.suffix != suffix:
                raise ValueError(f"Use a {suffix} path for this decoder")
            with restore.open("xb") as output:
                output.write(font)
        return Measurement()
    if restore is not None:
        raise ValueError("--restore requires an outline .wasm file")
    if category == "outline":
        check_outlines(path, reference)
        return Measurement()
    if category == "embedded":
        from embedded import check_embedded

        instructions = check_embedded(path.read_bytes(), reference)
        return Measurement(tiles=reference, instructions=instructions)
    tiles = rasterize(path, reference)
    if check_ttf:
        ttf = rasterize(path.with_suffix(".ttf"), reference)
        for code in reference:
            if ttf[code] != tiles[code]:
                raise ValueError(f"{path.name}: TTF and WOFF2 differ at U+{code:04X}")
    if category == "freestyle":
        from recognize import count_correct
        return Measurement(tiles=tiles, correct=count_correct(tiles))
    for code, bits in tiles.items():
        if bits != reference[code]:
            raise ValueError(f"Lossless: bitmap differs at U+{code:04X} {chr(code)}")
    return Measurement(tiles=tiles)


def check(category, path, reference, *, check_ttf=False, restore=None):
    data = measure_entry(category, path, reference, check_ttf=check_ttf, restore=restore)
    size = path.stat().st_size
    result = metric(category, size, reference, data.correct)
    print(f"{path.name}  {format_kb(size)}")
    if category == "freestyle":
        print(f"単字認識の正答率（参考）  {result}")
    else:
        print(f"Lossless: all {len(reference):,} characters match")
        print(f"圧縮率  {result}")
    if data.instructions is not None:
        print(f"Flash  {format_kb(size)}  /  作業RAM上限  4 KiB  /  平均 {data.instructions:,} 命令/字（参考）")
    return data.tiles, result


def limit_worker_memory():
    if sys.platform == "linux":
        import resource
        soft, hard = resource.getrlimit(resource.RLIMIT_AS)
        limit = min(n for n in (soft, hard, WORKER_MEMORY) if n != resource.RLIM_INFINITY)
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("category", nargs="?", choices=CATEGORIES)
    parser.add_argument("path", nargs="?", type=Path)
    parser.add_argument("--json", action="store_true", help="return the count and sample for one entry")
    parser.add_argument("--restore", type=Path, help="save the verified font from an outline .wasm")
    args = parser.parse_args()
    if args.restore and (args.json or args.category != "outline"):
        parser.error("--restore is only available for an outline .wasm")
    if (args.category or args.json) and not args.path:
        parser.error("supply a submission path after the category")
    reference = read_reference(ROOT / "reference/shinonome12.txt")
    if args.json:
        from specimen import sample_rows
        limit_worker_memory()
        data = measure_entry(args.category, args.path, reference)
        sample = sample_rows(data.tiles) if data.tiles is not None else None
        print(json.dumps({"correct": data.correct, "sample": sample, "instructions": data.instructions}))
    elif args.path:
        if args.path.suffix in (".wasm", ".bin"):
            limit_worker_memory()
        check(args.category, args.path, reference, restore=args.restore)
    else:
        for category, name in [("lossless", "Sonomama12"), ("freestyle", "Tsumetsume12")]:
            check(category, ROOT / "entries" / category / f"{name}.woff2", reference, check_ttf=True)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, TTLibError) as error:
        raise SystemExit(str(error))
