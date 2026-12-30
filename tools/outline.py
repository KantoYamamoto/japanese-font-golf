"""Verify unhinted, horizontal TrueType outlines against the fixed BIZ UD subset."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import USE_MY_METRICS

BASE = Path(__file__).resolve().parents[1] / "reference/Base.woff2"
BASE_BYTES = 1_015_436
BASE_SHA256 = "93f24e8902d33c979aeab64665eae201467580c01844682d058f19c9c7615743"

# Include only static horizontal outlines. Bitmap strikes, variations, shaping
# and other alternative renderings cannot be verified by comparing glyf alone.
REQUIRED = {"head", "hhea", "hmtx", "maxp", "cmap", "glyf", "loca", "name", "OS/2", "post"}
OPTIONAL = {"gasp", "DSIG", "meta", "FFTM", "PCLT"}
METRICS = {
    "head": ("unitsPerEm",),
    "hhea": ("ascent", "descent", "lineGap"),
    "OS/2": ("sTypoAscender", "sTypoDescender", "sTypoLineGap", "usWinAscent", "usWinDescent"),
}


def check_tables(reference, font, *, allow_ttf=False):
    ttf = font.flavor is None and font.sfntVersion == "\x00\x01\x00\x00"
    if font.flavor != "woff2" and not (allow_ttf and ttf):
        raise ValueError("Expected a WOFF2 file")
    tags = set(font.keys()) - {"GlyphOrder"}
    if REQUIRED - tags:
        raise ValueError(f"Missing TrueType tables: {sorted(REQUIRED - tags)}")
    other = tags - REQUIRED - OPTIONAL
    if other:
        raise ValueError(f"Unsupported outline tables: {sorted(other)}")
    for tag, attrs in METRICS.items():
        for key in attrs:
            if getattr(font[tag], key) != getattr(reference[tag], key):
                raise ValueError(f"{tag}.{key} differs from the reference")
    if "gasp" in tags and font["gasp"].gaspRange != reference["gasp"].gaspRange:
        raise ValueError("gasp settings differ from the reference")

    # Check even unmapped components. USE_MY_METRICS can override the advance
    # width declared by a composite's own hmtx record.
    glyf = font["glyf"]
    for name in font.getGlyphOrder():
        glyph = glyf[name]
        if hasattr(glyph, "program") and glyph.program.getBytecode():
            raise ValueError("TrueType glyph instructions are not allowed")
        if glyph.isComposite() and any(c.flags & USE_MY_METRICS for c in glyph.components):
            raise ValueError("Component USE_MY_METRICS is not allowed")


def outline(glyf, name):
    glyph = glyf[name]
    # Flatten composites without rounding transformed coordinates. Glyph IDs
    # and component boundaries can change; point order and contours cannot.
    coords, ends, flags = glyph.getCoordinates(glyf)
    bounds = tuple(getattr(glyph, k, 0) for k in ("xMin", "yMin", "xMax", "yMax"))
    return coords, ends, bytes(flags), bounds


def compare_outlines(reference, candidate, codes, *, allow_ttf=False):
    """The reference may be the full source TTF when rebuilding the subset."""
    check_tables(reference, candidate, allow_ttf=allow_ttf)
    src, dst = reference.getBestCmap(), candidate.getBestCmap()
    expected = set(codes)
    if not dst or dst.keys() != expected or not expected.issubset(src):
        raise ValueError("Unicode character set differs from the reference")
    for table in candidate["cmap"].tables:
        if not table.isUnicode() or table.format == 14 or table.cmap != dst:
            raise ValueError("All cmap subtables must give the same Unicode mapping")

    for code in sorted(expected):
        left, right = src[code], dst[code]
        if reference["hmtx"][left] != candidate["hmtx"][right]:
            raise ValueError(f"Horizontal metrics differ at U+{code:04X} {chr(code)}")
        if outline(reference["glyf"], left) != outline(candidate["glyf"], right):
            raise ValueError(f"Outline differs at U+{code:04X} {chr(code)}")


def check_outlines(path, codes, *, allow_ttf=False):
    data = BASE.read_bytes()
    if len(data) != BASE_BYTES or sha256(data).hexdigest() != BASE_SHA256:
        raise ValueError("Base.woff2: the outline reference has changed")
    try:
        with TTFont(BytesIO(data)) as reference, TTFont(path, checkChecksums=2 if allow_ttf else 0) as candidate:
            if reference.getBestCmap().keys() != set(codes):
                raise ValueError("Reference character sets differ")
            compare_outlines(reference, candidate, codes, allow_ttf=allow_ttf)
    except ValueError:
        raise
    except Exception as error:
        # FontTools decoders raise multiple error types for malformed tables.
        raise ValueError(f"Could not decode outlines: {type(error).__name__}") from error
