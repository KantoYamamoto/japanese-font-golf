"""Produce the inline README samples and the standalone, editable leaderboard."""
from base64 import b64encode
import json
from pathlib import Path
import re

SAMPLE = "朝6時、芝に光る露。"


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
    width = sum(6 if ord(c) < 128 else 12 for c in SAMPLE)
    runs = []
    for y, row in enumerate(rows):
        line = format(int(row, 16), f"0{width}b")
        for match in re.finditer("1+", line):
            runs.append(f"M{match.start()+5} {y+4}h{len(match[0])}v1H{match.start()+5}Z")
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{(width+10)*2}" height="40" '
        f'viewBox="0 0 {width+10} 20">\n'
        f'<rect width="100%" height="100%" rx="2" fill="#f2f6ef"/>\n'
        f'<path fill="#142c24" shape-rendering="crispEdges" d="{"".join(runs)}"/>\n'
        '</svg>\n'
    )


def build_page(destination, entries, rows, reference):
    fonts = []
    for row in rows:
        data = (entries / row["category"] / row["file"]).read_bytes()
        font = {k: v for k, v in row.items() if k != "sample"}
        font["url"] = "data:font/woff2;base64," + b64encode(data).decode("ascii")
        fonts.append(font)

    template = Path(__file__).with_name("leaderboard.html").read_text(encoding="utf-8")
    values = {"ENTRIES": fonts, "CHARS": "".join(map(chr, reference)), "SAMPLE": SAMPLE}
    for key, value in values.items():
        payload = json.dumps(value, ensure_ascii=False).replace("<", r"\u003c")
        template = template.replace("{{" + key + "}}", payload)
    destination.mkdir(parents=True, exist_ok=True)
    (destination / "index.html").write_text(template, encoding="utf-8")
