"""Regression tests for independent leaderboard metrics and ranks."""
from unittest import TestCase, main
from unittest.mock import patch

from check import ROOT, check, compression, metric, read_reference
from recognize import count_correct, load_model, predict
from score import standings, table
from sizes import format_kb


class MetricsTest(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reference = read_reference(ROOT / "reference/shinonome12.txt")

    def test_uncompressed_baseline(self):
        self.assertEqual(compression(124677, self.reference), "100.00%（0.00%減）")
        self.assertEqual(compression(107136, self.reference), "85.93%（14.07%減）")
        self.assertIn("増", compression(140000, self.reference))

    def test_lossless_still_rejects_one_pixel(self):
        path = ROOT / "entries/lossless/Sonomama12.woff2"
        modified = self.reference.copy()
        modified[ord("木")] ^= 1
        with patch("check.rasterize", return_value=modified), patch("builtins.print"):
            with self.assertRaisesRegex(ValueError, "U\\+6728"):
                check("lossless", path, self.reference)

    def test_no_recognition_threshold_or_label_leak(self):
        codes, _, _ = load_model()
        self.assertEqual(set(codes), set(self.reference))
        empty = dict.fromkeys(self.reference, 0)
        self.assertEqual(count_correct(empty), 2)
        path = ROOT / "entries/freestyle/Tsumetsume12.woff2"
        with patch("check.rasterize", return_value=empty), patch("builtins.print"):
            _, metric = check("freestyle", path, self.reference)
        self.assertIn("2 / 6,974", metric)
        self.assertEqual(predict([0], 6)[0], 0x20)
        self.assertEqual(predict([0], 12)[0], 0x3000)
        pixels = self.reference[ord("月")]
        predicted = predict([pixels, pixels], 12)
        self.assertEqual(predicted[0], predicted[1])
        self.assertLessEqual(count_correct({ord("月"): pixels, ord("日"): pixels}), 1)

    def test_decimal_kilobytes_keep_one_byte_differences(self):
        self.assertEqual(format_kb(999), "0.999 KB")
        self.assertEqual(format_kb(1000), "1.000 KB")
        self.assertEqual(format_kb(1001), "1.001 KB")
        self.assertEqual(format_kb(1048576), "1,048.576 KB")

    def test_leaderboard_size_units(self):
        rows = [dict(category="lossless", file="Test.woff2", size=90984,
                     rank=1, metric="72.98%（27.02%減）")]
        markdown = table(rows)
        self.assertIn("124.677 KB", markdown)
        self.assertIn("| 90.984 KB |", markdown)

    def test_category_order_in_summary(self):
        headings = [line[4:] for line in table([]).splitlines() if line.startswith("### ")]
        self.assertEqual(headings, ["ドット可逆圧縮部門", "アウトライン可逆圧縮部門",
                                    "組み込み可逆圧縮部門", "自由設計部門"])

    def test_independent_lossless_ranks(self):
        rows = [dict(category=category, file=name, size=size, rank=None,
                     metric=metric(category, size, self.reference, None))
                for category, name, size in [
                    ("outline", "B.woff2", 990868),
                    ("lossless", "Dots.woff2", 100000),
                    ("outline", "C.woff2", 1015436),
                    ("outline", "A.woff2", 990868)]]
        ordered = standings(rows)
        self.assertEqual([(r["file"], r["rank"]) for r in ordered],
                         [("Dots.woff2", 1), ("A.woff2", 1), ("B.woff2", 1), ("C.woff2", 3)])
        self.assertEqual(ordered[1]["metric"], "97.58%（2.42%減）")
        self.assertEqual(ordered[3]["metric"], "100.00%（0.00%減）")
        markdown = table(ordered)
        self.assertIn("ドット可逆圧縮部門", markdown)
        outline = markdown.split("### アウトライン可逆圧縮部門")[1].split("### ")[0]
        self.assertIn("1,015.436 KB", outline)
        self.assertIn("| 1 | `A` | WOFF2 | 990.868 KB | 97.58%（2.42%減） |", outline)
        self.assertNotIn("Dots", outline)

    def test_freestyle_sorted_only_by_name(self):
        rows = [dict(category="freestyle", file=f"{name}.woff2", size=size,
                     rank=None, metric=metric)
                for name, size, metric in [("B", 50, "99%"), ("A", 80, "0%")]]
        ordered = standings(rows)
        self.assertEqual([r["file"] for r in ordered], ["A.woff2", "B.woff2"])
        self.assertTrue(all(r["rank"] is None for r in ordered))
        freestyle = table(ordered).split("### 自由設計部門")[1].split("### ")[0]
        self.assertNotIn("| 順位 |", freestyle)


if __name__ == "__main__":
    main()
