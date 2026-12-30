"""Validate a fork's entire merge diff before mounting any entries."""
from pathlib import Path
import re
import subprocess
import sys


FORMATS = {
    "lossless": (".woff2",),
    "outline": (".woff2", ".wasm"),
    "freestyle": (".woff2",),
    "embedded": (".bin",),
}
CATEGORIES = tuple(FORMATS)
EXTENSIONS = {suffix for formats in FORMATS.values() for suffix in formats}


def valid_format(category, suffix):
    return suffix in FORMATS.get(category, ())


def valid_entry(relative):
    return (len(relative.parts) == 2
            and valid_format(relative.parts[0], relative.suffix)
            and re.fullmatch(r"[\w .-]+", relative.stem) is not None)


def single_addition(diff):
    # git diff --raw -z emits one NUL-separated metadata/path pair per change.
    # With rename detection disabled, a rename includes a deletion.
    fields = diff.split(b"\0")
    if len(fields) != 3 or fields[-1] or not re.fullmatch(
            rb":000000 100644 0+ [0-9a-f]+ A", fields[0]):
        return False
    path = Path(fields[1].decode("utf-8", errors="replace"))
    return len(path.parts) == 3 and path.parts[0] == "entries" and valid_entry(Path(*path.parts[1:]))


def main():
    base = sys.argv[1]
    if not re.fullmatch(r"[0-9a-f]{40}", base):
        raise SystemExit("提出先のコミットを確認できませんでした。")
    changes = subprocess.check_output([
        "git", "-C", "submitted", "diff", "--raw", "-z", "--no-renames",
        "--no-ext-diff", "--no-textconv", base, "HEAD", "--",
    ])
    if not single_addition(changes):
        raise SystemExit("部門に対応するファイルを1件だけ追加してください。"
                         "組み込みは .bin、アウトラインは .woff2 または .wasm、ほかは .woff2 です。")


if __name__ == "__main__":
    main()
