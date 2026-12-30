"""Exercise the submission boundary with small standalone Wasm fixtures."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

import wasmtime
from fontTools.ttLib import TTFont

from check import ROOT, MAX_ENTRY_BYTES, measure_entry, read_reference
from decoder import decode_module
from outline import BASE, check_outlines
from score import score_entry, standings, submissions, table


def module(*, prefix="", memory="1", decode="i32.const 0", size="i32.const 4",
           result="i32", data=b"wOF2"):
    literal = "".join(f"\\{value:02x}" for value in data)
    return bytes(wasmtime.wat2wasm(f'''(module {prefix}
        (memory (export "memory") {memory})
        (data (i32.const 0) "{literal}")
        (func (export "decode") (result {result}) {decode})
        (func (export "size") (result i32) {size}))'''))


class DecoderTest(TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.root = Path(root.name)
        self.path = self.root / "outline" / "Fixture.2.wasm"
        self.path.parent.mkdir()

    def test_whole_file_scored_including_program_and_payload(self):
        # Wrap a full valid font to exercise the real worker independently of
        # any particular compressor. The wrapper must increase its score.
        base = BASE.read_bytes()
        program = module(memory="16", data=base, size=f"i32.const {len(base)}")
        self.path.write_bytes(program)
        reference = read_reference(ROOT / "reference/shinonome12.txt")
        row = score_entry("outline", self.path, reference)
        self.assertEqual(row["size"], len(program))
        self.assertGreater(row["size"], len(base))
        original = dict(row, file="Base.woff2", size=len(base), metric="100.00%（0.00%減）")
        rows = standings([row, original])
        self.assertEqual(row["rank"], 2)
        self.assertIn("`Fixture.2` | WASM（復元コード込み）", table(rows))
        self.assertIn("増", row["metric"])

    def test_ttf_path_requires_the_same_outlines_and_never_overwrites(self):
        output = BytesIO()
        with TTFont(BASE, recalcTimestamp=False) as font:
            font.flavor = None
            font.save(output)
            glyph = font["glyf"][font.getBestCmap()[ord("永")]]
            x, y = glyph.coordinates[0]
            glyph.coordinates[0] = (x + 1, y)
            modified = BytesIO()
            font.save(modified)
        reference = read_reference(ROOT / "reference/shinonome12.txt")
        self.path.write_bytes(module())
        destination = self.root / "saved.ttf"
        with patch("decoder.decode_module", return_value=modified.getvalue()):
            with self.assertRaisesRegex(ValueError, "Outline differs"):
                measure_entry("outline", self.path, reference, restore=destination)
        self.assertFalse(destination.exists())
        with patch("decoder.decode_module", return_value=output.getvalue()):
            measure_entry("outline", self.path, reference, restore=destination)
            self.assertEqual(destination.read_bytes(), output.getvalue())
            with self.assertRaises(FileExistsError):
                measure_entry("outline", self.path, reference, restore=destination)
        with self.assertRaisesRegex(ValueError, "WOFF2"):
            check_outlines(BytesIO(output.getvalue()), reference)

    def test_invalid_output_never_saved(self):
        self.path.write_bytes(module())
        destination = self.root / "bad.woff2"
        with self.assertRaises(ValueError):
            measure_entry("outline", self.path, {}, restore=destination)
        self.assertFalse(destination.exists())

    def test_disallow_other_categories_duplicate_stems_and_oversized_modules(self):
        self.path.write_bytes(module())
        for category in ("lossless", "freestyle"):
            with self.assertRaises(ValueError):
                measure_entry(category, self.path, {})
        self.assertEqual(list(submissions(self.root)), [("outline", self.path)])
        self.path.with_suffix(".woff2").touch()
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            list(submissions(self.root))
        with self.path.open("wb") as stream:
            stream.truncate(MAX_ENTRY_BYTES + 1)
        with patch("score.subprocess.run") as worker:
            with self.assertRaisesRegex(ValueError, "1 MiB"):
                score_entry("outline", self.path, {})
            worker.assert_not_called()

    def test_required_exports_and_no_host_access(self):
        for invalid in (b"(module)", b"\0asm\1\0\0\0invalid",
                        wasmtime.wat2wasm("(module)"),
                        module(prefix='(import "env" "get_font" (func))'),
                        module(decode="i64.const 0", result="i64"),
                        module(data=b"not a font")):
            with self.subTest(invalid=invalid[:24]), self.assertRaises(ValueError):
                decode_module(bytes(invalid))

    def test_range_and_resource_limits(self):
        for kwargs in (dict(size="i32.const 0"), dict(decode="i32.const -1"),
                       dict(size="i32.const -1"), dict(size="i32.const 8388609"),
                       dict(decode="i32.const 65534"), dict(memory="2049"),
                       dict(decode="unreachable")):
            with self.subTest(**kwargs), self.assertRaises(ValueError):
                decode_module(module(**kwargs))
        with patch("decoder.FUEL", 50), self.assertRaisesRegex(ValueError, "trap"):
            decode_module(module(decode="(loop br 0) i32.const 0"))
