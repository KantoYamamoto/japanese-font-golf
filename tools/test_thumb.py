"""Exercise the Thumb runner with tiny hand-coded functions independent of a cross compiler."""
from struct import iter_unpack, pack
import subprocess
from unittest import TestCase

from embedded import simulator


class ThumbTest(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.exe = cls.enterClassContext(simulator())

    def execute(self, *words, codes=(0x3042,)):
        image = pack(f"<{len(words)}H", *words)
        data = pack("<I", len(image)) + image + pack(f"<{len(codes)}I", *codes)
        return subprocess.run([self.exe], input=data, capture_output=True, timeout=5)

    def test_fresh_registers_and_memory_for_each_call(self):
        # Read the previous output, then store the current Unicode and the read value.
        # Set r2 to a nonzero value before returning to detect leaked register state.
        result = self.execute(0x604A, 0x680A, 0x6008, 0x608A, 0x2201, 0x200C, 0x4770,
                              codes=(0x3042, 0x3044, 0x3042))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(list(iter_unpack("<II18s", result.stdout)),
                         [(7, 12, pack("<I14x", code)) for code in (0x3042, 0x3044, 0x3042)])

    def test_bl_counts_once_and_pop_returns(self):
        # push {lr}, bl subroutine, pop {pc}, subroutine: movs r0, #6, bx lr
        result = self.execute(0xB500, 0xF000, 0xF801, 0xBD00, 0x2006, 0x4770)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, pack("<II18x", 5, 6))

    def test_carry_and_signed_overflow(self):
        # LSLS r0, #16, ADDS r0, r0, r0. BVC selects V in r2, then ADCS returns 2V+C.
        result = self.execute(0x0400, 0x1800, 0x2200, 0xD700, 0x2201, 0x4152, 0x4610, 0x4770,
                              codes=(0, 0x4000, 0x8000, 0xFFFF))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual([r0 for _, r0, _ in iter_unpack("<II18s", result.stdout)], [0, 2, 3, 1])

    def test_faults_stop_execution(self):
        for words, message in [
            ((0xE7FE,), b"instruction limit"),
            ((0xDF00,), b"unsupported"),                       # SVC
            ((0xF000,), b"instruction fetch"),                 # truncated BL
            ((0x3101, 0x4708), b"instruction fetch"),          # BX into RAM
            ((0x4708,), b"Thumb branch target"),               # even BX target
            ((0x4800, 0x4770, 0x1234), b"load outside"),       # partial literal
            ((0x466A, 0x6810), b"load outside"),               # load at SP
            ((0x4679, 0x6008), b"store outside"),              # store to Flash
            ((0x3101, 0x6808), b"unaligned load"),
            ((0x3101, 0x6008), b"unaligned store"),
            ((0xB001,), b"invalid stack pointer"),
            ((0xB081, 0x4770), b"SP not restored"),
            ((0x2400, 0x4770), b"callee-saved register"),
        ]:
            with self.subTest(words=words):
                result = self.execute(*words)
                self.assertEqual(result.returncode, 1)
                self.assertIn(b"U+3042", result.stderr)
                self.assertIn(message, result.stderr)
                self.assertEqual(result.stdout, b"")
