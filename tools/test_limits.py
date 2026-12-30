"""Regression tests for input limits and the per-font worker boundary."""
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from unittest import TestCase, main, skipUnless
from unittest.mock import patch

from check import MAX_ENTRY_BYTES, WORKER_MEMORY, check, metric, entry_size
from score import ENTRY_TIMEOUT, score_entry, validate_sample


class SubmissionLimitsTest(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "Sample.woff2"
        self.path.touch()

    def test_oversize_rejected_before_parsing(self):
        with self.path.open("wb") as stream:
            stream.truncate(MAX_ENTRY_BYTES)
            self.assertEqual(entry_size("outline", self.path), MAX_ENTRY_BYTES)
            stream.truncate(MAX_ENTRY_BYTES + 1)
        with patch("check.rasterize") as parse, patch("score.subprocess.run") as run:
            for operation in (check, score_entry):
                with self.assertRaisesRegex(ValueError, "1 MiB"):
                    operation("lossless", self.path, {})
            parse.assert_not_called()
            run.assert_not_called()

    def test_nonregular_file_rejected(self):
        link = self.path.with_name("Link.woff2")
        link.symlink_to(self.path)
        with self.assertRaisesRegex(ValueError, "regular"):
            entry_size("outline", link)
        self.path.unlink()
        self.path.mkdir()
        with self.assertRaisesRegex(ValueError, "regular"):
            entry_size("outline", self.path)

    def test_worker_deadline(self):
        with patch("score.subprocess.run", side_effect=subprocess.TimeoutExpired("check", 1)) as run:
            with self.assertRaisesRegex(ValueError, "time limit"):
                score_entry("lossless", self.path, {})
        self.assertEqual(run.call_args.kwargs["timeout"], ENTRY_TIMEOUT)

    @skipUnless(sys.platform == "linux", "RLIMIT_AS is applied on Linux")
    def test_worker_memory_limit(self):
        # Apply the hard limit in a child so the test runner stays unaffected.
        code = ("import check, resource; check.limit_worker_memory(); "
                "print(resource.getrlimit(resource.RLIMIT_AS)[1])")
        limit = int(subprocess.check_output([sys.executable, "-c", code], cwd=Path(__file__).parent))
        self.assertGreater(limit, 0)
        self.assertLessEqual(limit, WORKER_MEMORY)

    def test_outline_worker_must_not_supply_pixels_or_recognition(self):
        for payload in (b'{"correct":null,"sample":["abc"]}', b'{"correct":0,"sample":null}'):
            response = subprocess.CompletedProcess([], 0, stdout=payload)
            with patch("score.subprocess.run", return_value=response), self.assertRaises(ValueError):
                score_entry("outline", self.path, {})

    def test_only_expected_worker_data_is_accepted(self):
        for bad_count in (True, -1, 2, "1", None):
            with self.assertRaises(ValueError):
                metric("freestyle", 10, [65], bad_count)
        validate_sample(['1'] * 12)
        for rows in (["0"] * 11, ["x"] * 12, ["f" * 30] * 12, [1] * 12):
            with self.assertRaises(ValueError):
                validate_sample(rows)


if __name__ == "__main__":
    main()
