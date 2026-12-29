"""Measure all WOFF2 submissions. Only the publish job writes to the README."""
import argparse
import json
import os
from pathlib import Path
import re
from urllib.parse import quote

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


def measure(root):
    from check import check, read_reference

    reference = read_reference(ROOT / "reference/shinonome12.txt")
    rows = []
    for category, path in submissions(root):
        print(f"Checking {category}/{path.name}", flush=True)
        try:
            stats = check(category, path, reference)
        except Exception as error:
            # Malformed inputs can fail at different stages of font decoding.
            message = " ".join(str(error).splitlines())[:300]
            raise ValueError(f"{path.name}: {type(error).__name__} {message}") from error
        rows.append((category, path.name, path.stat().st_size, stats))
    return rows


def table(rows, links=False):
    def title(category, name):
        label = f"`{name[:-6]}`"
        if links:
            return f"[{label}](entries/{category}/{quote(name)})"
        return label

    lines = ["### 可逆圧縮部門", "", "東雲の12ドット版と字形・送り幅が一致した作品を、ファイルサイズの小さい順に掲載します。", "",
             "| 順位 | 作品 | WOFF2 | 12pxでの照合 |",
             "| ---: | --- | ---: | --- |"]
    previous = None
    ranked = sorted((r for r in rows if r[0] == "lossless"), key=lambda r: (r[2], r[1]))
    for index, (category, name, size, _) in enumerate(ranked, 1):
        if size != previous:
            rank = index
            previous = size
        lines.append(f"| {rank} | {title(category, name)} | {size:,} B | 6,974字一致 |")
    if not ranked:
        lines.append("| — | 未登録 | — | — |")

    lines.extend(["", "### 自由設計部門", "", "採点方法は未定です。参考値を作品名順に表示します。", "",
                  "| 作品 | WOFF2 | 変更字数 | 変更ドット数 | 同形の漢字 |",
                  "| --- | ---: | ---: | ---: | ---: |"])
    freestyle = sorted(r for r in rows if r[0] == "freestyle")
    for category, name, size, (changed, pixels, duplicates) in freestyle:
        lines.append(f"| {title(category, name)} | {size:,} B | {changed:,}字 | {pixels:,} | {duplicates:,}組 |")
    if not freestyle:
        lines.append("| 未登録 | — | — | — | — |")
    return "\n".join(lines)


def update_readme(rows):
    path = ROOT / "README.md"
    content = path.read_text(encoding="utf-8")
    if content.count(START) != 1 or content.count(END) != 1 or content.index(END) < content.index(START):
        raise ValueError("Expected one pair of score markers in README.md")
    before, after = content.split(START)[0], content.split(END)[1]
    path.write_text(f"{before}{START}\n\n{table(rows, links=True)}\n\n{END}{after}", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--entries", type=Path, default=ROOT / "entries")
    parser.add_argument("--update-readme", action="store_true")
    args = parser.parse_args()
    if args.update_readme:
        update_readme(json.loads(os.environ["SCORES"]))
        return
    try:
        rows = measure(args.entries)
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
