"""Measure all submissions. Build the public site and the Actions summary."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import gettempdir

from outline import BASE_BYTES
from sizes import format_kb
from specimen import SAMPLE_WIDTH, build_page
from submission import CATEGORIES, EXTENSIONS, valid_entry

ROOT = Path(__file__).resolve().parents[1]
ENTRY_TIMEOUT = 60


def submissions(root):
    if root.is_symlink() or not root.is_dir():
        raise ValueError("Expected a regular entries/ directory")
    names = set()
    for path in sorted(root.rglob("*")):
        rel = path.relative_to(root)
        if path.is_symlink():
            raise ValueError(f"Symlinks are not submissions: {ascii(str(rel))}")
        if path.suffix.lower() not in EXTENSIONS:
            continue
        if not valid_entry(rel) or not path.is_file():
            raise ValueError(f"Invalid submission path: {ascii(str(rel))}")
        key = (rel.parts[0], rel.stem)
        if key in names:
            raise ValueError(f"Duplicate work name in category: {ascii(str(rel))}")
        names.add(key)
        yield rel.parts[0], path


def standings(rows):
    result = []
    for category in CATEGORIES:
        entries = [r for r in rows if r["category"] == category]
        if category == "freestyle":
            entries.sort(key=lambda r: r["file"])
            for row in entries:
                row["rank"] = None
        else:
            entries.sort(key=lambda r: (r["size"], r["file"]))
            for i, row in enumerate(entries):
                if i == 0 or row["size"] != entries[i-1]["size"]:
                    rank = i + 1
                row["rank"] = rank
        result.extend(entries)
    return result


def validate_sample(sample):
    if not isinstance(sample, list) or len(sample) != 12:
        raise ValueError("Expected 12 sample rows")
    for row in sample:
        if (not isinstance(row, str) or len(row) > (SAMPLE_WIDTH + 3) // 4
                or not re.fullmatch("[0-9a-f]+", row) or int(row, 16).bit_length() > SAMPLE_WIDTH):
            raise ValueError("Invalid sample pixels")


def score_entry(category, path, reference):
    from check import entry_size, metric

    size = entry_size(category, path)
    # A native decoder can block Python signal handlers. Enforce the deadline
    # in the parent and start a fresh, memory-limited process for each font.
    try:
        result = subprocess.run(
            [sys.executable, str(ROOT / "tools/check.py"), "--json", category, str(path)],
            env={"OPENBLAS_NUM_THREADS": "1", "PYTHONDONTWRITEBYTECODE": "1", "PYTHONUTF8": "1",
                 "TMPDIR": gettempdir()},
            stdin=subprocess.DEVNULL, capture_output=True, timeout=ENTRY_TIMEOUT,
        )
    except subprocess.TimeoutExpired as error:
        raise ValueError(f"Exceeded the {ENTRY_TIMEOUT} s time limit") from error
    if result.returncode:
        message = result.stderr.decode("utf-8", errors="replace").strip().splitlines()
        raise ValueError(message[-1] if message else f"Font checker exited with {result.returncode}")
    data = json.loads(result.stdout)
    if category == "outline":
        # All passing outlines have the same preview, drawn from the trusted base.
        if data["sample"] is not None:
            raise ValueError("Unexpected outline preview")
    else:
        validate_sample(data["sample"])
    row = dict(category=category, file=path.name, size=size, rank=None,
               metric=metric(category, size, reference, data["correct"]), sample=data["sample"])
    if category == "embedded":
        from embedded import MAX_INSTRUCTIONS

        instructions = data.get("instructions")
        if type(instructions) is not int or not 1 <= instructions <= MAX_INSTRUCTIONS:
            raise ValueError("Invalid instruction count")
        row["instructions"] = instructions
    return row


def measure(root):
    from check import read_reference

    reference = read_reference(ROOT / "reference/shinonome12.txt")
    rows = []
    for category, path in submissions(root):
        print(f"Checking {category}/{path.name}", flush=True)
        try:
            rows.append(score_entry(category, path, reference))
        except Exception as error:
            # Malformed inputs can fail at different stages of font decoding.
            message = "".join(c if c.isprintable() else " " for c in str(error)[:300])
            raise ValueError(f"{path.name}: {type(error).__name__} {message}") from error
    return standings(rows), reference


def table(rows):
    lines = []
    for category in CATEGORIES:
        if category == "lossless":
            lines.extend(["### ドット可逆圧縮部門", "",
                          "圧縮率は、WOFF2のサイズを非圧縮の白黒ドットデータ（124.677 KB）で割った値です。", ""])
            headers = ["順位", "作品", "WOFF2", "圧縮率"]
        elif category == "outline":
            lines.extend(["", "### アウトライン可逆圧縮部門", "",
                          f"圧縮率は、提出ファイル全体の容量をBIZ UDゴシックの基準版（{format_kb(BASE_BYTES)}）で割った値です。", ""])
            headers = ["順位", "作品", "形式", "容量", "圧縮率"]
        elif category == "embedded":
            lines.extend(["", "### 組み込み可逆圧縮部門", "",
                          "作業RAM上限は4 KiBです。復元コードを含むFlashの合計で順位を決めます。", ""])
            headers = ["順位", "作品", "Flash", "圧縮率", "平均命令数/字（参考）"]
        else:
            lines.extend(["", "### 自由設計部門", "", "元の書体は自由です。正答率は文脈を考慮しない参考値です。順位は付けず、作品名順に掲載します。", ""])
            headers = ["作品", "WOFF2", "単字認識の正答率（参考）"]
        lines.append("| " + " | ".join(headers) + " |")
        lines.append("| " + " | ".join("---" if h in ("作品", "形式") else "---:" for h in headers) + " |")
        entries = [r for r in rows if r["category"] == category]
        for row in entries:
            name = row["file"]
            cells = [f"`{Path(name).stem}`"]
            if category == "outline":
                cells.append("WASM（復元コード込み）" if name.endswith(".wasm") else "WOFF2")
            cells.append(format_kb(row["size"]))
            if category != "freestyle":
                cells.insert(0, str(row["rank"]))
            cells.append(row["metric"])
            if category == "embedded":
                cells.append(f"{row['instructions']:,}")
            lines.append("| " + " | ".join(cells) + " |")
        if not entries:
            lines.append("| " + " | ".join("未登録" if h == "作品" else "—" for h in headers) + " |")
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--entries", type=Path, default=ROOT / "entries")
    parser.add_argument("--site", type=Path, help="write a standalone leaderboard to this directory")
    args = parser.parse_args()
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


if __name__ == "__main__":
    main()
