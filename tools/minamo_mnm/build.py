"""Bundle the Minamo archive, decoder and license as an import-free Wasm font."""

import argparse
import sys
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory


def read_unsigned(stream):
    value = 0
    for shift in range(0, 35, 7):
        byte = stream.read(1)[0]
        value |= (byte & 127) << shift
        if byte < 128:
            return value
    raise ValueError("Invalid WebAssembly length")


def unsigned(value):
    if value < 128:
        return bytes([value])
    return bytes([(value & 127) | 128]) + unsigned(value >> 7)


def trim_segments(data):
    """Drop implicit trailing zeros in active segments targeting fresh memory."""
    stream = BytesIO(data)
    count = read_unsigned(stream)
    result = bytearray(unsigned(count))
    for _ in range(count):
        start = stream.tell()
        # Memory 0, i32.const offset, end. Keep the original signed LEB bytes.
        if stream.read(2) != bytes([0, 65]):
            raise ValueError("Expected an active segment at a constant address")
        read_unsigned(stream)
        if stream.read(1) != bytes([11]):
            raise ValueError("Unsupported offset expression")
        result.extend(data[start:stream.tell()])
        size = read_unsigned(stream)
        content = stream.read(size)
        if len(content) != size:
            raise ValueError("Truncated segment")
        content = content.rstrip(bytes(1))
        result.extend(unsigned(len(content)) + content)
    if stream.tell() != len(data):
        raise ValueError("Unexpected data after the final segment")
    return result


def section(tag, payload):
    return bytes([tag]) + unsigned(len(payload)) + payload


def link_object(binary, license_text):
    """Provide the memory and stack normally supplied by the Clang host.

    This single translation unit uses no external functions. Replace Clang's
    three environment imports with local definitions at the same indices.
    Table and function indices therefore require no relocation.
    """
    stream = BytesIO(binary)
    result = bytearray(stream.read(8))
    if result != b"\0asm\x01\0\0\0":
        raise ValueError("Expected a WebAssembly 1.0 object")
    pages = 1024  # 64 MiB for tables, reconstructed font, and downward-growing stack
    while tag := stream.read(1):
        data = stream.read(read_unsigned(stream))
        if tag == b"\x00":
            continue  # linker and compiler metadata
        if tag == b"\x02":
            imports = BytesIO(data)
            if imports.read(23) != b"\x03\x03env\x0f__linear_memory\x02\x00":
                raise ValueError("Unexpected memory import")
            if read_unsigned(imports) >= pages or imports.read() != (
                b"\x03env\x0f__stack_pointer\x03\x7f\x01"
                b"\x03env\x19__indirect_function_table\x01\x70\x00\x00"
            ):
                raise ValueError("Unsupported object layout")
            continue
        if tag == b"\x07":
            result += section(4, b"\x01\x70\x01\x00\x00")  # empty funcref table
            result += section(5, b"\x01\x01" + unsigned(pages) * 2)
            result += section(6, b"\x01\x7f\x01\x41" + unsigned(pages * 65536) + b"\x0b")
            if data[0] != 2:
                raise ValueError("Expected exactly two exported functions")
            data = b"\x03" + data[1:] + b"\x06memory\x02\x00"
        if tag == b"\x0b":
            data = trim_segments(data)
        result += section(tag[0], data)
    result += section(0, b"\x07OFL.txt" + license_text)
    return bytes(result)


def main():
    script = Path(__file__).resolve()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Minamo.mnm from pack.py")
    parser.add_argument("--output", type=Path, default=Path("MinamoMNM.wasm"))
    args = parser.parse_args()
    sys.path.insert(0, str(script.parents[1]))
    from decoder import decode_module

    license_text = (script.parents[2] / "reference/OFL.txt").read_bytes()
    data = args.archive.read_bytes()
    if sha256(data).hexdigest() != "cb0aef2d91d9ebbb27ea34bc4f572cdf6fea4f231b2f991e4cef42e3bf56fed3":
        raise ValueError("Expected the original Minamo.mnm")
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "Minamo.mnm").write_bytes(data)
        for name in ("decoder.cpp", "model.h", "point.h"):
            (root / name).write_bytes((script.parent / "src" / name).read_bytes())
        run(["clang++", "-target", "wasm32-unknown-unknown", "-std=c++17",
             "-ffreestanding", "-fno-exceptions", "-fno-rtti", "-fwrapv", "-mbulk-memory",
             "-Wno-c23-extensions", "-Oz", "-c", "decoder.cpp", "-o", "decoder.o"],
            cwd=root, check=True)
        result = link_object((root / "decoder.o").read_bytes(), license_text)
    expected = "d5d464cad4cfeea843fb7bb2dd10cda1ea3540c7b40c6016bb912abdf70aa839"
    if sha256(decode_module(result)).hexdigest() != expected:
        raise ValueError("The decoded TTF differs from the original Minamo web font")
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_bytes(result)
    print(f"{args.output}  {len(result) / 1_000:.3f} KB")


if __name__ == "__main__":
    main()
