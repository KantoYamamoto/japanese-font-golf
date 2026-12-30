"""Build both entries and an offline side-by-side specimen."""
from base64 import b64encode
import json
from pathlib import Path

from tools.fonts import make_font, serialize
from tools.sizes import format_kb
from entries.freestyle.design import redesign

ROOT = Path(__file__).resolve().parent


def load():
    glyphs = {}
    for line in (ROOT/'reference/shinonome12.txt').read_text().splitlines():
        key, hex_bits = line.split()
        code, bits = int(key, 16), int(hex_bits, 16)
        width = 6 if code < 128 else 12
        glyphs[code] = tuple((bits >> (i*width)) & ((1 << width)-1) for i in reversed(range(12)))
    return glyphs


def enter(category, family, glyphs):
    base = ROOT/'entries'/category/family.replace(' ', '')
    for web in (False, True):
        buf = serialize(make_font(glyphs, family, web), web)
        path = base.with_suffix('.woff2' if web else '.ttf')
        path.write_bytes(buf)
        print(f'{path.name}  {format_kb(len(buf))}', flush=True)
    return buf


def preview(glyphs, original, free):
    template = (ROOT/'tools/preview.html').read_text(encoding='utf-8')
    chars = json.dumps(''.join(map(chr, glyphs)), ensure_ascii=False).replace('<', r'\u003c')
    template = template.replace('{{CHARS}}', chars)
    for name, data in [('LOSSLESS', original), ('FREE', free)]:
        template = template.replace('{{'+name+'}}', b64encode(data).decode())
        template = template.replace('{{'+name+'_BYTES}}', str(len(data)))
    (ROOT/'index.html').write_text(template, encoding='utf-8')


if __name__ == '__main__':
    glyphs = load()
    original = enter('lossless', 'Sonomama 12', glyphs)
    free = enter('freestyle', 'Tsumetsume 12', redesign(glyphs))
    preview(glyphs, original, free)
