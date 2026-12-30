"""Exercise the whole scoring path with an independent uncompressed Thumb image."""
from pathlib import Path
from struct import pack_into
from tempfile import TemporaryDirectory
from unittest import TestCase

from check import ROOT, read_reference, width
from embedded import check_embedded
from score import score_entry, standings, table


def raw_image(reference):
    # Reject non-BMP inputs, look up a pointer, read the advance, copy 18
    # bytes backwards, then return. A null pointer means no such character.
    # The instruction bytes keep these tests independent of an ARM compiler.
    code = bytes.fromhex(
        "020c 0ed1 08a2 8000 1358 002b 09d0"   # r3 = lookup[r0]
        "1878 0133 10b4 1122"                  # r0 = *r3++, push r4, r2 = 17
        "9c5c 8c54 013a fbd5 10bc 7047"        # copy loop, pop r4, bx lr
        "0020 7047 c046"                       # missing: return 0, alignment
    )
    image = bytearray(code) + bytearray(65536 * 4)
    for char, bits in reference.items():
        pack_into("<I", image, len(code) + 4 * char, 0x08000000 + len(image))
        image.append(width(char))
        image.extend(bits.to_bytes(width(char) * 12 // 8, "big").ljust(18, b"\0"))
    return image


class EmbeddedTest(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reference = read_reference(ROOT / "reference/shinonome12.txt")
        cls.image = raw_image(cls.reference)

    def test_full_flash_including_code_and_unused_bytes(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "Raw.bin"
            path.write_bytes(self.image + b"padding")
            row = score_entry("embedded", path, self.reference)
        self.assertEqual(row["size"], len(self.image) + 7)
        self.assertEqual(row["instructions"], 85)
        self.assertIn("増", row["metric"])
        self.assertIn("| 85 |", table(standings([row])))

    def test_wrong_pixel_advance_or_coverage_rejected(self):
        code = ord("月")
        wrong = self.reference.copy()
        wrong[code] ^= 1
        with self.assertRaisesRegex(ValueError, "U\\+6708: bitmap"):
            check_embedded(self.image, wrong)
        wrong = self.image.copy()
        wrong[-19] = 6
        with self.assertRaisesRegex(ValueError, "expected advance"):
            check_embedded(wrong, self.reference)
        wrong = self.reference.copy()
        del wrong[ord(" ")]
        with self.assertRaisesRegex(ValueError, "unsupported character"):
            check_embedded(self.image, wrong)

    def test_speed_does_not_change_flash_rank(self):
        rows = [dict(category="embedded", size=size, instructions=count, file=name)
                for name, size, count in [("Tiny.bin", 100, 9000), ("Fast.bin", 110, 20),
                                          ("Slow.bin", 110, 8000)]]
        self.assertEqual([(r["file"], r["rank"]) for r in standings(rows)],
                         [("Tiny.bin", 1), ("Fast.bin", 2), ("Slow.bin", 2)])
