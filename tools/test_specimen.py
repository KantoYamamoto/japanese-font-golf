"""Check the README images and offline page without decoding any submitted font."""
from base64 import b64encode
import json
import re
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from xml.etree import ElementTree as ET

from outline import BASE
from specimen import build_page, outline_svg, svg


class SpecimenTest(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.site = Path(temp.name) / "site"
        self.entries = Path(temp.name) / "entries"

    def entry(self, category, name, metric, suffix=".woff2"):
        path = self.entries / category / (name + suffix)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"not a real font" if suffix == ".woff2" else b"download only")
        return dict(category=category, file=path.name, size=path.stat().st_size,
                    rank=None if category == "freestyle" else 1,
                    metric=metric, sample=None if category == "outline" else ["a"] * 12)

    def test_score_tables_and_preview(self):
        rows = [self.entry("lossless", "日本語", "85.93%（14.07%減）"),
                self.entry("outline", "Smooth", "97.58%（2.42%減）"),
                self.entry("freestyle", "Example", "85.25%（5,945 / 6,974字）")]
        build_page(self.site, self.entries, rows, {})
        self.assertEqual({f.name for f in self.site.iterdir()},
                         {"index.html", "lossless.svg", "outline.svg", "embedded.svg", "freestyle.svg"})
        html = (self.site / "index.html").read_text(encoding="utf-8")
        self.assertEqual(re.findall(r'<section id="([^"]+)"', html),
                         ["lossless", "outline", "embedded", "freestyle"])
        for row in rows:
            image = (self.site / f'{row["category"]}.svg').read_text(encoding="utf-8")
            labels = list(ET.fromstring(image).itertext())
            self.assertIn(Path(row["file"]).stem, labels)
            self.assertEqual("順位" in labels, row["category"] != "freestyle")
            self.assertIn("0.015 KB", labels)
            self.assertIn(row["metric"].split("（")[0], labels)
            preview = outline_svg() if row["category"] == "outline" else svg(row["sample"])
            self.assertIn(preview, image)
            self.assertIn("data:image/svg+xml;base64," + b64encode(preview.encode()).decode(), html)
            self.assertNotIn("data:font", image)
        self.assertIn("124.677 KB", html)
        self.assertIn("1,015.436 KB", html)
        self.assertIn("reference/OFL.txt", html)
        self.assertIn('value="180"', html)
        self.assertNotIn("{{PREVIEW_WIDTH}}", html)
        entries = json.loads(re.search(r"const entries = (.*);", html)[1])
        for entry in entries:
            self.assertEqual(entry["size"], len(b"not a real font"))
            self.assertEqual(entry["sizeLabel"], "0.015 KB")
        self.assertIn("add(file, 'strong', entry.sizeLabel)", html)
        self.assertIn("data:font/woff2;base64," + b64encode(b"not a real font").decode(), html)
        self.assertIn("const outlineReference = null;", html)

    def test_wasm_download_and_shared_reference_preview(self):
        rows = [self.entry("outline", "みなも.2", "66.00%（34.00%減）", ".wasm"),
                self.entry("outline", "Archive", "66.00%（34.00%減）", ".wasm"),
                self.entry("outline", "Smooth", "97.58%（2.42%減）")]
        build_page(self.site, self.entries, rows, {})
        html = (self.site / "index.html").read_text(encoding="utf-8")
        entries = json.loads(re.search(r"const entries = (.*);", html)[1])
        base = "data:font/woff2;base64," + b64encode(BASE.read_bytes()).decode()
        self.assertEqual(html.count(base), 1)
        self.assertIn(f'const outlineReference = "{base}";', html)
        self.assertEqual(entries[0]["name"], "みなも.2")
        for entry in entries[:2]:
            self.assertEqual(entry["sizeLabel"], "0.013 KB")
            self.assertEqual(entry["wasm"], "data:application/octet-stream;base64,"
                             + b64encode(b"download only").decode())
            self.assertNotIn("url", entry)
        self.assertNotIn("wasm", entries[2])
        self.assertTrue(entries[2]["url"].startswith("data:font/woff2;base64,"))
        self.assertNotIn("WebAssembly.", html)
        self.assertIn("基準版で試す", html)
        self.assertIn("WASMを保存", html)

        labels = list(ET.parse(self.site / "outline.svg").getroot().itertext())
        self.assertIn("みなも.2", labels)
        self.assertIn("容量", labels)
        self.assertEqual(labels.count("WASM（復元コード込み）"), 2)
        self.assertEqual(labels.count("WOFF2"), 1)

    def test_embedded_flash_score_and_reference_only_preview(self):
        row = self.entry("embedded", "Koyomi12", "74.50%（25.50%減）", ".bin")
        row["instructions"] = 12345
        base = Path(__file__).resolve().parents[1] / "entries/lossless/Sonomama12.woff2"
        url = "data:font/woff2;base64," + b64encode(base.read_bytes()).decode()
        dot = self.entry("lossless", "Sonomama12", "85.93%（14.07%減）")
        (self.entries / "lossless" / dot["file"]).write_bytes(base.read_bytes())
        for rows in ([row], [dot, row]):
            build_page(self.site, self.entries, rows, {})
            html = (self.site / "index.html").read_text(encoding="utf-8")
            entries = json.loads(re.search(r"const entries = (.*);", html)[1])
            self.assertEqual(html.count(url), 1)
            if len(rows) > 1:
                self.assertTrue(entries[0]["dotReference"])
            program = entries[-1]
            self.assertNotIn("url", program)
            self.assertEqual(program["bin"], "data:application/octet-stream;base64,"
                             + b64encode(b"download only").decode())
            self.assertEqual(program["instructions"], 12345)
            self.assertIn('id="embedded"', html)
            self.assertIn("そのまま12で試す", html)
            self.assertIn("BINを保存", html)
            self.assertIn("4 KiB", html)
        labels = list(ET.parse(self.site / "embedded.svg").getroot().itertext())
        for label in ("順位", "1", "Koyomi12", "Flash合計", "0.013 KB", "74.50%",
                      "平均12,345命令/字（参考）"):
            self.assertIn(label, labels)
        self.assertIn(svg(row["sample"]), (self.site / "embedded.svg").read_text(encoding="utf-8"))

    def test_outline_preview_uses_curves_and_matches_dot_preview_size(self):
        preview = ET.fromstring(outline_svg())
        self.assertEqual(preview.attrib, ET.fromstring(svg(["0"] * 12)).attrib)
        path = preview.find("{*}path")
        self.assertIn("Q", path.get("d"))
        self.assertNotIn("shape-rendering", path.attrib)

    def test_long_names_and_empty_category(self):
        name = "長い名前" * 12
        row = self.entry("freestyle", name, "10%（<test>&）")
        build_page(self.site, self.entries, [row], {})
        for category in ("lossless", "outline", "embedded"):
            empty = ET.parse(self.site / f"{category}.svg")
            self.assertIn("未登録", list(empty.getroot().itertext()))
        table = ET.parse(self.site / "freestyle.svg")
        self.assertEqual(table.findtext(".//{*}title"), name)
        labels = [node.text for node in table.findall(".//{*}text")]
        self.assertIn("<test>&", labels)
        self.assertTrue(any(label.endswith("…") for label in labels))


if __name__ == "__main__":
    main()
