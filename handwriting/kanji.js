// kanji.bin adapts KanjiVG © 2009–2013 Ulrich Apel · https://kanjivg.tagaini.net/
// https://github.com/KanjiVG/kanjivg/releases/tag/r20250816
// CC BY-SA 3.0 · https://creativecommons.org/licenses/by-sa/3.0/
// build_kanji.py converts standard glyphs to cubic curves on a 0.25-unit grid.
let bank;

export function installKanji(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  if (utf8.decode(bytes.subarray(0, 4)) !== "KVG1") throw Error("Invalid KanjiVG data");
  const modelCount = bytes[4];
  const count = view.getUint16(5, true);
  const models = [];
  let offset = 7;
  for (let i = 0; i < modelCount; i++) {
    const size = bytes[offset++];
    const length = bytes[offset++];
    if (length < 8 || (length - 2) % 6 !== 0) throw Error("Invalid stroke length");
    const type = utf8.decode(bytes.subarray(offset, offset + size));
    offset += size;
    const params = [];
    for (let j = 0; j < length; j++, offset += 2) params.push(view.getInt16(offset, true));
    models.push({ type, params });
  }

  // The directory stores a 24-bit code point and a 16-bit byte count per glyph.
  const index = new Map();
  let start = offset + count * 5;
  for (let i = 0; i < count; i++, offset += 5) {
    const char = String.fromCodePoint(view.getUint32(offset, true) & 0xffffff);
    const end = start + view.getUint16(offset + 3, true);
    if (end <= start || !bytes[start]) throw Error("Invalid glyph length");
    index.set(char, { start, end });
    start = end;
  }
  if (index.size !== count || start !== bytes.length) throw Error("Invalid KanjiVG index");
  bank = { bytes, models, index };
  return count;
}

export function getKanji(char) {
  const entry = bank?.index.get(char);
  if (!entry) return null;
  const { bytes, models } = bank;
  let offset = entry.start;
  let buffer = 0, bits = 0;

  function read(k) {
    if (bits < k) {
      if (offset >= entry.end) throw Error("Truncated KanjiVG stroke");
      buffer |= bytes[offset++] << bits;
      bits += 8;
    }
    const n = buffer & ((1 << k) - 1);
    buffer >>>= k;
    bits -= k;
    return n;
  }

  function rice(k) {
    let n = read(k);
    while (read(1)) n += 1 << k;
    return n;
  }

  const count = bytes[offset++];
  const strokes = [];
  for (let i = 0; i < count; i++) {
    const { type, params } = models[rice(3)];
    const points = [];
    for (const param of params) {
      // The low three bits select the Rice code, the rest predict the delta.
      const n = rice(param & 7);
      const delta = (param >> 3) + ((n >>> 1) ^ -(n & 1));
      const previous = points.length < 2 ? 0 : points[points.length - 2];
      points.push(previous + delta / 4);
    }
    strokes.push({ points, type });
  }
  return strokes;
}

export const hasKanji = char => !!bank?.index.has(char);
