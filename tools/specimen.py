"""Publish README score tables and the standalone, editable leaderboard."""
from base64 import b64encode
from functools import cache
from html import escape
import json
from pathlib import Path
import re
from unicodedata import east_asian_width

from sizes import format_kb
from submission import CATEGORIES

SAMPLE = "朝6時、芝に光る露。"
SAMPLE_WIDTH = sum(6 if ord(c) < 128 else 12 for c in SAMPLE)


def sample_rows(tiles):
    """Reuse the FreeType render from the scorer, including the advance widths."""
    lines = [""] * 12
    for char in SAMPLE:
        width = 6 if ord(char) < 128 else 12
        bits = format(tiles[ord(char)], f"0{12 * width}b")
        for y in range(12):
            lines[y] += bits[y * width:(y + 1) * width]
    return [f"{int(row, 2):x}" for row in lines]


def svg(rows):
    """Use integer coordinates so GitHub needs no fonts or scripts to display the dots."""
    width = SAMPLE_WIDTH
    runs = []
    for y, row in enumerate(rows):
        line = format(int(row, 16), f"0{width}b")
        for match in re.finditer("1+", line):
            runs.append(f"M{match.start()+5} {y+4}h{len(match[0])}v1H{match.start()+5}Z")
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{(width+10)*2}" height="40" '
        f'viewBox="0 0 {width+10} 20">\n'
        f'<rect width="{width+10}" height="20" rx="2" fill="#f2f6ef"/>\n'
        f'<path fill="#142c24" shape-rendering="crispEdges" d="{"".join(runs)}"/>\n'
        '</svg>\n'
    )


@cache
def outline_svg():
    """The checked outlines are identical. Only parse the trusted reference here."""
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    from fontTools.ttLib import TTFont

    from outline import BASE

    with TTFont(BASE) as font:
        cmap = font.getBestCmap()
        glyphs = font.getGlyphSet()
        pen = SVGPathPen(glyphs)
        advance = 0
        for char in SAMPLE:
            glyph = glyphs[cmap[ord(char)]]
            glyph.draw(TransformPen(pen, (1, 0, 0, 1, advance, 0)))
            advance += glyph.width
        scale = 12 / font["head"].unitsPerEm
        baseline = 4 + font["hhea"].ascent * scale
        width = advance * scale + 10
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width*2:g}" height="40" '
        f'viewBox="0 0 {width:g} 20">\n'
        f'<rect width="{width:g}" height="20" rx="2" fill="#f2f6ef"/>\n'
        f'<path fill="#142c24" transform="translate(5 {baseline}) scale({scale} {-scale})" '
        f'd="{pen.getCommands()}"/>\n'
        '</svg>\n'
    )


def preview_svg(row):
    return outline_svg() if row["category"] == "outline" else svg(row["sample"])


def short_name(name, cells):
    """Reserve two monospace cells for Japanese characters and the ellipsis."""
    widths = [2 if east_asian_width(c) in "WFA" else 1 for c in name]
    if sum(widths) <= cells:
        return name
    for i, width in enumerate(widths):
        cells -= width
        if cells < 2:
            return name[:i] + "…"


def write_table(out, category, rows):
    """Stream one SVG for the README, with static paths and no font files."""
    ranked = category != "freestyle"
    outline = category == "outline"
    embedded = category == "embedded"
    name_x = 66 if ranked else 18
    height = 36 + max(1, len(rows)) * 64
    size_heading = {"outline": "容量", "embedded": "Flash合計"}.get(category, "WOFF2")
    metric = "圧縮率" if ranked else "正答率（参考）"
    out.write(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="848" height="{height}" '
        f'viewBox="0 0 848 {height}" font-family="system-ui, sans-serif" fill="#142c24">\n'
        f'<rect width="848" height="{height}" fill="#fffef8"/>\n'
        '<rect width="848" height="36" fill="#e4eddc"/>\n'
        '<g font-size="14" font-weight="bold" fill="#124b39">\n'
    )
    if ranked:
        out.write('<text x="31" y="24" text-anchor="middle">順位</text>\n')
    out.write(
        f'<text x="{name_x}" y="24">作品</text>\n'
        '<text x="374" y="24" text-anchor="middle">書体見本</text>\n'
        f'<text x="674" y="24" text-anchor="end">{size_heading}</text>\n'
        f'<text x="830" y="24" text-anchor="end">{metric}</text>\n</g>\n'
    )
    if not rows:
        out.write('<text x="424" y="74" text-anchor="middle">未登録</text>\n')
    for i, row in enumerate(rows):
        name = Path(row["file"]).stem
        label = short_name(name, 17 if ranked else 22)
        percent, _, detail = row["metric"].partition("（")
        out.write(f'<g transform="translate(0 {36 + 64*i})"><title>{escape(name)}</title>\n'
                  '<path stroke="#c2d0c2" d="M0 .5h848"/>\n')
        if ranked:
            out.write(f'<text x="31" y="38" text-anchor="middle" font-weight="bold" '
                      f'fill="#124b39">{escape(str(row["rank"]))}</text>\n')
        out.write(f'<text x="{name_x}" y="{28 if outline or embedded else 38}" '
                  f'font-family="monospace" font-weight="bold">{escape(label)}</text>\n')
        if outline:
            kind = "WASM（復元コード込み）" if row["file"].endswith(".wasm") else "WOFF2"
            out.write(f'<text x="{name_x}" y="48" font-size="13" fill="#51685e">{kind}</text>\n')
        if embedded:
            out.write(f'<text x="{name_x}" y="48" font-size="13" fill="#51685e">'
                      f'平均{row["instructions"]:,}命令/字（参考）</text>\n')
        out.write(
            f'<g transform="translate(250 12)">{preview_svg(row)}</g>\n'
            '<g text-anchor="end" font-weight="bold">\n'
            f'<text x="674" y="38">{format_kb(row["size"])}</text>\n'
            f'<text x="830" y="28" font-size="18">{escape(percent)}</text>\n</g>\n'
            f'<text x="830" y="48" text-anchor="end" font-size="14" fill="#51685e">'
            f'{escape(detail.removesuffix("）"))}</text>\n</g>\n'
        )
    out.write('</svg>\n')


def share_dot_reference(fonts):
    """Mark the matching WOFF2 for reuse, or embed it separately in a BIN-only build."""
    if not any("bin" in font for font in fonts):
        return None
    path = Path(__file__).resolve().parents[1] / "entries/lossless/Sonomama12.woff2"
    url = "data:font/woff2;base64," + b64encode(path.read_bytes()).decode("ascii")
    for font in fonts:
        if font.get("url") == url:
            font["dotReference"] = True
            return None
    return url


def build_page(destination, entries, rows, reference):
    fonts = []
    outline_reference = None
    for row in rows:
        path = entries / row["category"] / row["file"]
        data = b64encode(path.read_bytes()).decode("ascii")
        font = {k: v for k, v in row.items() if k != "sample"}
        font["name"] = path.stem
        font["sizeLabel"] = format_kb(row["size"])
        preview = preview_svg(row).encode("utf-8")
        font["preview"] = "data:image/svg+xml;base64," + b64encode(preview).decode("ascii")
        if path.suffix == ".bin":
            font["bin"] = "data:application/octet-stream;base64," + data
        elif path.suffix == ".wasm":
            # Submitted programs are for download only. All verified outlines
            # match the same font, so embed the trusted reference just once.
            if outline_reference is None:
                from outline import BASE

                outline_reference = "data:font/woff2;base64," + b64encode(BASE.read_bytes()).decode("ascii")
            font["wasm"] = "data:application/octet-stream;base64," + data
        else:
            font["url"] = "data:font/woff2;base64," + data
        fonts.append(font)

    dot_reference = share_dot_reference(fonts)
    template = Path(__file__).with_name("leaderboard.html").read_text(encoding="utf-8")
    values = {"ENTRIES": fonts, "OUTLINE_REFERENCE": outline_reference,
              "DOT_REFERENCE": dot_reference,
              "CHARS": "".join(map(chr, reference)),
              "SAMPLE": SAMPLE, "PREVIEW_WIDTH": SAMPLE_WIDTH + 10}
    for key, value in values.items():
        payload = json.dumps(value, ensure_ascii=False).replace("<", r"\u003c")
        template = template.replace("{{" + key + "}}", payload)
    destination.mkdir(parents=True, exist_ok=True)
    (destination / "index.html").write_text(template, encoding="utf-8")
    for category in CATEGORIES:
        with (destination / f"{category}.svg").open("w", encoding="utf-8") as out:
            write_table(out, category, [r for r in rows if r["category"] == category])
