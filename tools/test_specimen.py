"""Check the README images and offline page without decoding a font."""
from base64 import b64encode
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from xml.etree import ElementTree as ET

from specimen import build_page, svg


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
                    rank=1 if category == "lossless" else None,
                    metric=metric, sample=["a"] * 12)

    def test_score_tables_and_preview(self):
        rows = [self.entry("lossless", "日本語", "85.93%（14.07%減）"),
                self.entry("freestyle", "Example", "85.25%（5,945 / 6,974字）")]
        build_page(self.site, self.entries, rows, {})
        self.assertEqual({f.name for f in self.site.iterdir()},
                         {"index.html", "lossless.svg", "freestyle.svg"})
        for row in rows:
            image = (self.site / f'{row["category"]}.svg').read_text(encoding="utf-8")
            labels = list(ET.fromstring(image).itertext())
            self.assertIn(row["file"][:-6], labels)
            self.assertEqual("順位" in labels, row["category"] == "lossless")
            self.assertIn(f'{row["size"]:,} bytes', labels)
            self.assertIn(row["metric"].split("（")[0], labels)
            self.assertIn(svg(row["sample"]), image)
            self.assertNotIn("data:font", image)
        html = (self.site / "index.html").read_text(encoding="utf-8")
        self.assertIn("124,677 bytes", html)
        self.assertIn("number(entry.size) + ' bytes'", html)
        preview = b64encode(svg(rows[0]["sample"]).encode()).decode()
        self.assertIn("data:image/svg+xml;base64," + preview, html)
        self.assertIn("data:font/woff2;base64," + b64encode(b"not a real font").decode(), html)

    def test_long_names_and_empty_category(self):
        name = "長い名前" * 12
        row = self.entry("freestyle", name, "10%（<test>&）")
        build_page(self.site, self.entries, [row], {})
        empty = ET.parse(self.site / "lossless.svg")
        self.assertIn("未登録", list(empty.getroot().itertext()))
        table = ET.parse(self.site / "freestyle.svg")
        self.assertEqual(table.findtext(".//{*}title"), name)
        labels = [node.text for node in table.findall(".//{*}text")]
        self.assertIn("<test>&", labels)
        self.assertTrue(any(label.endswith("…") for label in labels))


if __name__ == "__main__":
    main()
