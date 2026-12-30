"""Check independent glyph lookups with the trusted Thumb simulator."""
from contextlib import contextmanager
from pathlib import Path
from struct import pack, Struct
import subprocess
from tempfile import TemporaryDirectory

MAX_INSTRUCTIONS = 100_000
RESULT = Struct("<II18s")


@contextmanager
def simulator():
    # The offline scoring image has no compiler or executable scratch space.
    installed = Path("/usr/local/libexec/font-golf-thumb")
    if installed.is_file():
        yield installed
        return
    with TemporaryDirectory() as tmp:
        binary = Path(tmp) / "thumb"
        source = Path(__file__).resolve().with_name("thumb.c")
        try:
            subprocess.run(["cc", "-std=c11", "-O2", source, "-o", binary], check=True)
        except (OSError, subprocess.CalledProcessError) as exc:
            raise ValueError("Cannot build the simulator. Install a C11 compiler (cc).") from exc
        yield binary


def lookups(image, codes):
    """Send only the submitted bytes and code points, never the expected glyphs."""
    queries = pack(f"<{len(codes)}I", *codes)
    with simulator() as binary:
        try:
            result = subprocess.run([binary], input=pack("<I", len(image)) + image + queries,
                                    capture_output=True, timeout=55)
        except subprocess.TimeoutExpired as exc:
            raise ValueError("Embedded decoder timed out") from exc
    if result.returncode:
        error = result.stderr.decode("utf-8", errors="replace").strip()
        raise ValueError(error or f"Simulator exited with status {result.returncode}")
    if len(result.stdout) != len(codes) * RESULT.size:
        raise ValueError("Unexpected simulator output length")
    return RESULT.iter_unpack(result.stdout)


def check_embedded(image, reference):
    # Include every BMP scalar and a few non-BMP probes, including low-16-bit
    # aliases of valid characters. Only required characters count towards speed.
    codes = [*range(0xD800), *range(0xE000, 0x10000),
             0x10000, 0x10041, 0x13042, 0x1F600, 0x20000, 0x10FFFF]
    total = 0
    for code, (count, advance, data) in zip(codes, lookups(image, codes), strict=True):
        if code not in reference:
            if advance:
                raise ValueError(f"U+{code:04X}: expected 0 for an unsupported character")
            continue
        expected = 6 if code < 128 else 12
        if advance != expected:
            raise ValueError(f"U+{code:04X}: expected advance {expected} px, got {advance}")
        if int.from_bytes(data[:advance * 12 // 8], "big") != reference[code]:
            raise ValueError(f"U+{code:04X}: bitmap differs")
        total += count
    return (total + len(reference) // 2) // len(reference)


def main():
    """Show a single lookup without loading the reference bitmap collection."""
    import argparse
    from check import entry_size, limit_worker_memory

    parser = argparse.ArgumentParser(description=main.__doc__)
    parser.add_argument("path", type=Path)
    parser.add_argument("character", help="one Unicode character")
    args = parser.parse_args()
    if len(args.character) != 1:
        parser.error("文字を1つだけ指定してください。")
    code = ord(args.character)
    try:
        limit_worker_memory()
        entry_size("embedded", args.path)
        count, advance, data = next(lookups(args.path.read_bytes(), [code]))
    except (OSError, ValueError) as error:
        parser.error(str(error))
    if not advance:
        print(f"U+{code:04X}  未収録")
        return
    if advance not in (6, 12):
        parser.error(f"Invalid advance: {advance}")
    print(f"U+{code:04X}  送り幅 {advance}px  {count:,}命令")
    bits = "".join(f"{byte:08b}" for byte in data[:advance * 12 // 8])
    for row in range(12):
        pixels = bits[row * advance:(row + 1) * advance]
        print(pixels.replace("0", "·").replace("1", "█"))


if __name__ == "__main__":
    main()
