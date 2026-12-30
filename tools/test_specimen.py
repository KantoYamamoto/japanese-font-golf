"""Check the README images and offline page without decoding any submitted font."""
from base64 import b64encode
import json
import re
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from xml.etree import ElementTree as ET

from specimen import build_page, outline_svg, svg


class SpecimenTest(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.site = Path(temp.name) / "site"
        self.entries = Path(temp.name) / "entries"

    def entry(self, category, name, metric):
        path = self.entries / category / f"{name}.woff2"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"not a real font")
        return dict(category=category, file=path.name, size=path.stat().st_size,
                    rank=None if category == "freestyle" else 1,
                    metric=metric, sample=None if category == "outline" else ["a"] * 12)

    def test_score_tables_and_preview(self):
        rows = [self.entry("lossless", "日本語", "85.93%（14.07%減）"),
                self.entry("outline", "Smooth", "97.58%（2.42%減）"),
                self.entry("freestyle", "Example", "85.25%（5,945 / 6,974字）")]
        build_page(self.site, self.entries, rows, {})
        self.assertEqual({f.name for f in self.site.iterdir()},
                         {"index.html", "lossless.svg", "outline.svg", "freestyle.svg"})
        html = (self.site / "index.html").read_text(encoding="utf-8")
        for row in rows:
            image = (self.site / f'{row["category"]}.svg').read_text(encoding="utf-8")
            labels = list(ET.fromstring(image).itertext())
            self.assertIn(row["file"][:-6], labels)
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
        for category in ("lossless", "outline"):
            empty = ET.parse(self.site / f"{category}.svg")
            self.assertIn("未登録", list(empty.getroot().itertext()))
        table = ET.parse(self.site / "freestyle.svg")
        self.assertEqual(table.findtext(".//{*}title"), name)
        labels = [node.text for node in table.findall(".//{*}text")]
        self.assertIn("<test>&", labels)
        self.assertTrue(any(label.endswith("…") for label in labels))


if __name__ == "__main__":
    main()
