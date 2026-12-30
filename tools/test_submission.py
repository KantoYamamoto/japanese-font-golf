from unittest import TestCase

from submission import single_addition


class SubmissionTest(TestCase):
    def test_single_font(self):
        for path in ["entries/lossless/A.woff2", "entries/outline/B.woff2", "entries/outline/B.wasm",
                     "entries/freestyle/作品 1.woff2", "entries/embedded/Test.bin"]:
            self.assertTrue(single_addition(b":000000 100644 0000000 7654321 A\0" + path.encode() + b"\0"))

    def test_other_changes_are_not_submissions(self):
        path = b"entries/lossless/A.woff2\0"
        addition = b":000000 100644 0000000 7654321 A\0"
        for diff in [
            b"", addition + path + addition + b"README.md\0",
            addition + b"entries/outline/B.woff2\0" + addition + path,
            addition + b"reference/Base.woff2\0",
            addition + b"entries/lossless/deeper/A.woff2\0",
            addition + b"entries/freestyle/Forbidden.wasm\0",
            addition + b"entries/lossless/Forbidden.wasm\0",
            addition + b"entries/lossless/Forbidden.bin\0",
            addition + b"entries/outline/Forbidden.bin\0",
            addition + b"entries/freestyle/Forbidden.bin\0",
            addition + b"entries/embedded/Forbidden.wasm\0",
            addition + b"entries/embedded/Forbidden.woff2\0",
            addition + b"entries/outline/Extra.wasm\0" + addition + b"entries/outline/data.bin\0",
            addition + b"entries/other/A.woff2\0", addition + b"entries/lossless/A.py\0",
            addition + b"entries/lossless/A\n.woff2\0",
            b":100644 100644 1234567 7654321 M\0" + path,
            b":100644 000000 1234567 0000000 D\0" + path,
            b":000000 120000 0000000 7654321 A\0" + path,
            b":000000 100755 0000000 7654321 A\0" + path,
        ]:
            with self.subTest(diff=diff):
                self.assertFalse(single_addition(diff))
