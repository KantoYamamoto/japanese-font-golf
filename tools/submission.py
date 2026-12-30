"""Validate a fork's entire merge diff before mounting any fonts."""
from pathlib import Path
import re
import subprocess
import sys


CATEGORIES = ("lossless", "outline", "freestyle")


def valid_entry(relative):
    return (len(relative.parts) == 2 and relative.parts[0] in CATEGORIES
            and re.fullmatch(r"[\w .-]+\.woff2", relative.name) is not None)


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
        raise SystemExit("提出用の PR では entries/lossless/、entries/outline/、entries/freestyle/ のいずれかに"
                         "通常の .woff2 ファイルを1件だけ追加してください。")


if __name__ == "__main__":
    main()
