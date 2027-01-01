"""Bundle the writing lab into one HTML file that opens without a server."""
import argparse
from base64 import b64encode
import json
from pathlib import Path
import re


LAB = Path(__file__).resolve().parent
STYLE = '<link rel="stylesheet" href="lab.css">'
MAIN = '<script type="module" src="main.js"></script>'
# Static imports, side effects and re-exports in the lab's ES modules.
RELATIVE = re.compile(
    r"""(?m)(?:^|(?<=;))([ \t]*(?:import|export)\b\s*(?:[^;'"]*?\bfrom\s*)?['"])(\.\.?/[^'"\n]+)"""
)


def module(path, imports):
    # Data URLs have no base for relative imports. Give each source file
    # a stable bare name so shared modules keep a single instance.
    name = "handwriting/" + path.relative_to(LAB.parent).as_posix()
    if name in imports:
        return name
    imports[name] = None  # Break cycles before following dependencies.

    def rewrite(match):
        target = (path.parent / match[2]).resolve()
        return match[1] + module(target, imports)

    source = RELATIVE.sub(rewrite, path.read_text(encoding="utf-8"))
    imports[name] = "data:text/javascript;base64," + b64encode(source.encode()).decode()
    return name


def bundle():
    html = (LAB / "index.html").read_text(encoding="utf-8")
    if html.count(STYLE) != 1 or html.count(MAIN) != 1:
        raise ValueError("Expected lab.css and main.js in index.html")
    css = (LAB / "lab.css").read_text(encoding="utf-8")
    bank = b64encode((LAB.parent / "kanji.bin").read_bytes()).decode()
    imports = {}
    entry = module(LAB / "main.js", imports)
    mapping = json.dumps({"imports": imports})
    scripts = f'''<script id="bank" type="application/octet-stream">{bank}</script>
<script type="importmap">{mapping}</script>
<script type="module">import "{entry}";</script>'''
    return html.replace(STYLE, f"<style>{css}</style>").replace(MAIN, scripts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Destination HTML file")
    args = parser.parse_args()
    args.output.write_text(bundle(), encoding="utf-8")
