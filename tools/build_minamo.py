"""Rebuild the outline reference and Minamo from BIZ UDGothic Regular 1.051."""
import argparse
from hashlib import sha256
from io import BytesIO
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.woff2 import WOFF2FlavorData

from block_cmap import optimize_cmap
from check import ROOT, read_reference
from outline import compare_outlines
from sizes import format_kb

SOURCE_SHA256 = "7d2b48d84ef4e65c9f85bcf65fb1fb41c92b134be641fab6a7141d597c9a92b0"


def horizontal_subset(font, codes):
    options = subset.Options()
    options.hinting = False
    options.layout_features = []
    options.drop_tables += ["GDEF", "GPOS", "GSUB", "BASE", "vhea", "vmtx", "meta"]
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=codes)
    subsetter.subset(font)
    font.flavor = "woff2"


def rename(font, family):
    """Keep the original copyright and license, giving each derivative a new name."""
    names = font["name"]
    for key in (7, 8, 11):
        names.removeNames(nameID=key)
    tag = family.replace(" ", "") + "-Regular"
    for key, value in {1: family, 3: tag + "-1.000", 4: family + " Regular",
                       5: "Version 1.000", 6: tag}.items():
        names.setName(value, key, 3, 1, 0x409)
    font["head"].fontRevision = 1.0
    font["OS/2"].achVendID = "NONE"


def pack(font):
    cmap = font.getBestCmap()
    font.reorderGlyphs([".notdef"] + [cmap[c] for c in sorted(cmap)])
    optimize_cmap(font)
    # Each left side bearing equals the glyph's xMin. WOFF2 can recover
    # these values from the outlines instead of storing a second copy.
    font.flavorData = WOFF2FlavorData(transformedTables={"glyf", "loca", "hmtx"})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original", type=Path, help="BIZUDGothic-Regular.ttf")
    parser.add_argument("--output-dir", type=Path, default=ROOT / ".preview",
                        help="write Base.woff2 and Minamo.woff2 here (default: .preview)")
    args = parser.parse_args()
    source = args.original.read_bytes()
    if sha256(source).hexdigest() != SOURCE_SHA256:
        parser.error("Expected BIZ UDGothic Regular 1.051. See entries/outline/README.md.")
    codes = read_reference(ROOT / "reference/shinonome12.txt").keys()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    with TTFont(BytesIO(source)) as original:
        for filename, family, compact in [("Base.woff2", "Minamo Base", False),
                                          ("Minamo.woff2", "Minamo", True)]:
            encoded = BytesIO()
            with TTFont(BytesIO(source), recalcTimestamp=False) as font:
                horizontal_subset(font, codes)
                rename(font, family)
                if compact:
                    pack(font)
                font.save(encoded)
            encoded.seek(0)
            with TTFont(encoded) as decoded:
                compare_outlines(original, decoded, codes)
            path = args.output_dir / filename
            size = path.write_bytes(encoded.getvalue())
            print(f"{path}  {format_kb(size)}")


if __name__ == "__main__":
    main()
