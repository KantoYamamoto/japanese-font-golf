"""Refresh CI hashes from PyPI after editing requirements.txt. Review the diff."""
import json
from pathlib import Path
from urllib.request import urlopen

CI = Path(__file__).resolve().parent


def lock(requirement):
    package, version = requirement.split("==")
    with urlopen(f"https://pypi.org/pypi/{package}/{version}/json", timeout=30) as response:
        files = json.load(response)["urls"]
    options = ""
    if package.lower() == "pillow":
        candidates = [f for f in files if f["packagetype"] == "sdist"]
        options = " --config-settings=jpeg=disable --config-settings=freetype=enable"
    else:
        tags = ("-cp311-cp311-manylinux", "-py3-none-manylinux")
        candidates = [f for f in files if any(tag in f["filename"] for tag in tags)
                      and f["filename"].endswith("_x86_64.whl")]
    if len(candidates) != 1 or candidates[0]["yanked"]:
        raise ValueError(f"Check the available distributions for {requirement}")
    return f"{requirement} --hash=sha256:{candidates[0]['digests']['sha256']}{options}\n"


if __name__ == "__main__":
    pins = (CI.parents[1] / "requirements.txt").read_text(encoding="utf-8").splitlines()
    (CI / "requirements.lock").write_text("".join(map(lock, pins)), encoding="utf-8")
