"""Measure all WOFF2 submissions. Only the publish job writes to the README."""
import argparse
import json
import os
from pathlib import Path
import re
from urllib.parse import quote

from specimen import SAMPLE, build_page, sample_rows, svg

LEADERBOARD = "https://kantoyamamoto.github.io/japanese-font-golf/"

ROOT = Path(__file__).resolve().parents[1]
CATEGORIES = ("lossless", "freestyle")
START = "<!-- scores:start -->"
END = "<!-- scores:end -->"


def submissions(root):
    if root.is_symlink() or not root.is_dir():
        raise ValueError("Expected a regular entries/ directory")
    for path in sorted(root.rglob("*")):
        rel = path.relative_to(root)
        if path.is_symlink():
            raise ValueError(f"Symlinks are not submissions: {ascii(str(rel))}")
        if path.suffix.lower() != ".woff2":
            continue
        if (len(rel.parts) != 2 or rel.parts[0] not in CATEGORIES
                or not path.is_file() or not re.fullmatch(r"[\w .-]+\.woff2", path.name)):
            raise ValueError(f"Expected entries/(lossless|freestyle)/Name.woff2: {ascii(str(rel))}")
        yield rel.parts[0], path


def standings(rows):
    ranked = sorted((r for r in rows if r["category"] == "lossless"),
                    key=lambda r: (r["size"], r["file"]))
    for i, row in enumerate(ranked):
        if i == 0 or row["size"] != ranked[i-1]["size"]:
            rank = i + 1
        row["rank"] = rank
    free = sorted((r for r in rows if r["category"] == "freestyle"), key=lambda r: r["file"])
    return ranked + free


def measure(root):
    from check import check, read_reference

    reference = read_reference(ROOT / "reference/shinonome12.txt")
    rows = []
    for category, path in submissions(root):
        print(f"Checking {category}/{path.name}", flush=True)
        try:
            tiles, stats = check(category, path, reference)
        except Exception as error:
            # Malformed inputs can fail at different stages of font decoding.
            message = " ".join(str(error).splitlines())[:300]
            raise ValueError(f"{path.name}: {type(error).__name__} {message}") from error
        rows.append(dict(category=category, file=path.name, size=path.stat().st_size,
                         rank=None, stats=stats, sample=sample_rows(tiles)))
    return standings(rows), reference


def sample_path(row):
    return Path("specimens") / row["category"] / Path(row["file"]).with_suffix(".svg")


def table(rows, links=False):
    lines = []
    for category in CATEGORIES:
        if category == "lossless":
            lines.extend(["### 可逆圧縮部門", "",
                          "東雲の12ドット版と字形・送り幅が一致した作品を、ファイルサイズの小さい順に掲載します。", ""])
            headers = ["順位", "作品", "WOFF2", "12pxでの照合"]
        else:
            lines.extend(["", "### 自由設計部門", "", "採点方法は未定です。参考値を作品名順に表示します。", ""])
            headers = ["作品", "WOFF2", "変更字数", "変更ドット数", "同形の漢字"]
        if links:
            headers.insert(headers.index("作品") + 1, "書体見本")
        lines.append("| " + " | ".join(headers) + " |")
        lines.append("| " + " | ".join("---" if h in ("作品", "書体見本") else "---:" for h in headers) + " |")
        entries = [r for r in rows if r["category"] == category]
        for row in entries:
            name = row["file"]
            label = f"`{name[:-6]}`"
            cells = [label]
            if links:
                cells = [f"[{label}](entries/{category}/{quote(name)})",
                         f"[![{SAMPLE}]({quote(str(sample_path(row)))})]({LEADERBOARD})"]
            cells.append(f"{row['size']:,} B")
            if category == "lossless":
                cells.insert(0, str(row["rank"]))
                cells.append("6,974字一致")
            else:
                changed, dots, groups = row["stats"]
                cells.extend([f"{changed:,}字", f"{dots:,}", f"{groups:,}組"])
            lines.append("| " + " | ".join(cells) + " |")
        if not entries:
            lines.append("| " + " | ".join("未登録" if h == "作品" else "—" for h in headers) + " |")
    return "\n".join(lines)


def update_readme(rows):
    path = ROOT / "README.md"
    content = path.read_text(encoding="utf-8")
    if content.count(START) != 1 or content.count(END) != 1 or content.index(END) < content.index(START):
        raise ValueError("Expected one pair of score markers in README.md")
    for row in rows:
        image = ROOT / sample_path(row)
        image.parent.mkdir(parents=True, exist_ok=True)
        image.write_text(svg(row["sample"]), encoding="utf-8")
    before, after = content.split(START)[0], content.split(END)[1]
    path.write_text(f"{before}{START}\n\n{table(rows, links=True)}\n\n{END}{after}", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--entries", type=Path, default=ROOT / "entries")
    parser.add_argument("--site", type=Path, help="write a standalone leaderboard to this directory")
    parser.add_argument("--update-readme", action="store_true")
    args = parser.parse_args()
    if args.update_readme:
        update_readme(json.loads(os.environ["SCORES"]))
        return
    try:
        rows, reference = measure(args.entries)
        if args.site:
            build_page(args.site, args.entries, rows, reference)
    except ValueError as error:
        if "GITHUB_STEP_SUMMARY" in os.environ:
            with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
                print("### 計測できませんでした\n\n    " + str(error), file=summary)
        raise SystemExit(str(error))
    print(table(rows))
    if "GITHUB_STEP_SUMMARY" in os.environ:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
            print(table(rows), file=summary)
    if "GITHUB_OUTPUT" in os.environ:
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            print("scores=" + json.dumps(rows), file=output)


if __name__ == "__main__":
    main()
