"""Regression tests for the static outline category, independent of entries."""
from unittest import TestCase, main
from unittest.mock import patch

from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import USE_MY_METRICS
from fontTools.ttLib.tables.ttProgram import Program

from check import ROOT, read_reference
from outline import BASE, check_outlines, compare_outlines


class OutlineTest(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.codes = read_reference(ROOT / "reference/shinonome12.txt")
        cls.source = TTFont(BASE)
        cls.addClassCleanup(cls.source.close)
        cls.candidate = TTFont(BASE)
        cls.addClassCleanup(cls.candidate.close)

    def compare(self):
        compare_outlines(self.source, self.candidate, self.codes)

    def test_reference_passes_with_the_same_character_set_as_the_dot_category(self):
        check_outlines(BASE, self.codes)
        with patch("outline.BASE_SHA256", "0" * 64), self.assertRaisesRegex(ValueError, "changed"):
            check_outlines(BASE, self.codes)

    def test_outline_edits_and_metrics_are_detected(self):
        font = self.candidate
        name = font.getBestCmap()[ord("!")]
        glyph = font["glyf"][name]
        moved = glyph.coordinates.copy()
        x, y = moved[0]
        moved[0] = (x + 1, y)
        flags = bytearray(glyph.flags)
        flags[0] ^= 1
        for field, value in [("coordinates", moved), ("flags", flags),
                             ("endPtsOfContours", [2, 7]), ("xMin", glyph.xMin + 1)]:
            with self.subTest(field=field), patch.object(glyph, field, value):
                with self.assertRaisesRegex(ValueError, r"Outline differs at U\+0021"):
                    self.compare()

        metrics = font["hmtx"].metrics
        advance, lsb = metrics[name]
        for value in [(advance + 1, lsb), (advance, lsb - 1)]:
            with patch.dict(metrics, {name: value}), self.assertRaisesRegex(ValueError, "Horizontal"):
                self.compare()
        for tag, key in [("head", "unitsPerEm"), ("hhea", "lineGap"), ("OS/2", "usWinAscent")]:
            with patch.object(font[tag], key, 1), self.assertRaisesRegex(ValueError, key):
                self.compare()

    def test_composite_may_share_an_outline_but_not_override_metrics(self):
        font = self.candidate
        glyf = font["glyf"]
        name = font.getBestCmap()[ord("!")]
        pen = TTGlyphPen({"part": glyf[name]})
        pen.addComponent("part", (1, 0, 0, 1, 0, 0))
        composite = pen.glyph()
        with patch.dict(glyf.glyphs, {"part": glyf[name], name: composite}):
            composite.recalcBounds(glyf)
            self.compare()
            composite.components[0].flags |= USE_MY_METRICS
            with self.assertRaisesRegex(ValueError, "USE_MY_METRICS"):
                self.compare()

    def test_reject_conflicting_alternate_cmap(self):
        # An unchanged preferred cmap must not hide a different mapping.
        font = self.candidate
        main_map = font.getBestCmap()
        alternate = font["cmap"].tables[0]
        altered = main_map.copy()
        altered[ord("永")] = main_map[ord("水")]
        with patch.object(alternate, "cmap", altered):
            self.assertIs(font.getBestCmap(), main_map)
            with self.assertRaisesRegex(ValueError, "cmap"):
                self.compare()

    def test_reject_alternate_renderings_and_instructions(self):
        font = self.candidate
        for tag in ("fvar", "EBDT", "COLR", "SVG ", "GSUB", "GPOS", "prep"):
            with self.subTest(table=tag), patch.dict(font.tables, {tag: object()}):
                with self.assertRaisesRegex(ValueError, "Unsupported"):
                    self.compare()
        glyph = font["glyf"][font.getBestCmap()[ord("永")]]
        program = Program()
        program.fromAssembly(["SVTCA[0]"])
        with patch.object(glyph, "program", program), self.assertRaisesRegex(ValueError, "instructions"):
            self.compare()


if __name__ == "__main__":
    main()
