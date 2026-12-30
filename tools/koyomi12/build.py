"""Pack each Shinonome glyph into its own arithmetic code for Cortex-M0."""
import argparse
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from check import ROOT, read_reference, width


def pixels(code, bitmap):
    """Yield the 11-bit context and pixel under the cursor, in display order."""
    w = width(code)
    previous = above = 0
    for y in range(12):
        current = 0
        row = bitmap >> (w * (11 - y))
        for x in reversed(range(w)):
            context = (current & 3) | (((previous >> x) & 31) << 2)
            context |= ((above >> (x + 1)) & 7) << 7
            context |= (x == 0) << 10
            bit = (row >> x) & 1
            yield context, bit
            current = (current << 1) | bit
        above, previous = previous, current << 2


def model(tiles):
    """Estimate the chance of a white pixel from the complete reference set."""
    counts = [[0, 0] for _ in range(2048)]
    for code, bitmap in tiles.items():
        for context, bit in pixels(code, bitmap):
            counts[context][bit] += 1
    return bytes(min(255, max(1, round(256 * white / (white + black)))) if white + black else 128
                 for white, black in counts)


def encode(code, bitmap, probabilities):
    lo, hi = 0, 0xffffffff
    output = bytearray()
    for context, bit in pixels(code, bitmap):
        mid = lo + ((hi - lo) >> 8) * probabilities[context]
        if bit:
            lo = mid + 1
        else:
            hi = mid
        while lo >> 24 == hi >> 24:
            output.append(lo >> 24)
            lo = (lo << 8) & 0xffffffff
            hi = ((hi << 8) | 255) & 0xffffffff

    # Outside this glyph the decoder supplies zeros. Choose the shortest
    # prefix whose zero-padded value is in the final inclusive interval.
    for size in range(5):
        shift = 32 - 8 * size
        prefix = (lo + (1 << shift) - 1) >> shift
        if prefix << shift <= hi:
            return bytes(output) + prefix.to_bytes(size, 'big')
    raise AssertionError("Empty arithmetic interval")


def pack(tiles):
    probabilities = model(tiles)
    pages = bytearray(256)
    records = bytearray()
    starts = bytearray()
    lengths = bytearray()
    data = bytearray()
    for i, (code, bitmap) in enumerate(sorted(tiles.items())):
        page = code >> 8
        if not pages[page]:
            pages[page] = 1 + len(records) // 34
            records += i.to_bytes(2, 'little') + bytes(32)
        # The last 32 bytes hold the presence bits for this Unicode page.
        records[-32 + ((code & 255) >> 3)] |= 1 << (code & 7)

        if i % 64 == 0:
            starts += len(data).to_bytes(3, 'little')
        raw = bitmap.to_bytes(width(code) * 12 // 8, 'big')
        # Four bits hold sizes 3..18. The original size signals a raw bitmap.
        encoded = encode(code, bitmap, probabilities).ljust(3, b'\0')
        chunk = encoded if len(encoded) < len(raw) else raw
        if i % 2 == 0:
            lengths.append(0)
        lengths[-1] |= (len(chunk) - 3) << (4 * (i % 2))
        data += chunk

    if (len(records), len(starts), len(lengths)) != (93 * 34, 109 * 3, 3487):
        raise ValueError('Table dimensions do not match the Font layout in decode.c')
    print(f'Unicode {len(pages) + len(records):,}, index {len(starts) + len(lengths):,}, '
          f'model {len(probabilities):,}, glyphs {len(data):,} bytes')
    return pages + records + starts + lengths + probabilities + data


def text_section(obj):
    """Copy the complete relocation-free .text section from Clang's ARM ELF32."""
    if obj[:6] != b'\x7fELF\x01\x01' or obj[18:20] != b'\x28\0':
        raise ValueError('Expected 32-bit little-endian ARM ELF')
    table = struct.unpack_from('<I', obj, 32)[0]
    stride, count, strings = struct.unpack_from('<HHH', obj, 46)
    sections = [struct.unpack_from('<10I', obj, table + i * stride) for i in range(count)]
    names = sections[strings][4]
    index, = [i for i, section in enumerate(sections)
              if obj.startswith(b'.text\0', names + section[0])]
    # A SHT_RELA or SHT_REL section naming .text in sh_info means a
    # linker would have to resolve addresses before we could use the code.
    if any(s[1] in (4, 9) and s[7] == index for s in sections):
        raise ValueError('The decoder needs linking. Check for external calls or data.')
    start, size = sections[index][4:6]
    return obj[start:start + size]


def decoder(compiler):
    # The decoder's literal pool includes the table addresses. A first pass
    # gives the exact size needed, so the tables follow it without padding.
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / 'decode.o'
        size = 0
        for _ in range(4):
            subprocess.run([compiler, '--target=arm-none-eabi', '-mcpu=cortex-m0', '-mthumb',
                            '-Oz', '-ffreestanding', '-fomit-frame-pointer',
                            f'-DTABLE_BASE={0x08000000 + size}', '-c', HERE / 'decode.c',
                            '-o', path], check=True)
            code = text_section(path.read_bytes())
            if len(code) == size:
                return code
            size = len(code)
    raise ValueError('Decoder layout did not stabilize')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--clang', default='clang')
    parser.add_argument('--output', type=Path, default=ROOT / '.preview/Koyomi12.bin')
    args = parser.parse_args()
    code = decoder(args.clang)
    tables = pack(read_reference(ROOT / 'reference/shinonome12.txt'))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(code + tables)
    print(f'Decoder {len(code):,}, total {len(code) + len(tables):,} bytes')


if __name__ == '__main__':
    main()
