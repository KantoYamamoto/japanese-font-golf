// KanjiVG © 2009–2013 Ulrich Apel · https://kanjivg.tagaini.net/
// https://github.com/KanjiVG/kanjivg/releases/tag/r20250816
// CC BY-SA 3.0 · https://creativecommons.org/licenses/by-sa/3.0/
// build_strokes.py extracts 46 hiragana, rounds to 0.25 and encodes control point deltas.
const data = atob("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");
let offset = 0;

function read(count) {
  let n = 0;
  while (count--) {
    const byte = data.charCodeAt(offset >> 3);
    n = 2 * n + ((byte >> (offset++ & 7)) & 1);
  }
  return n;
}

function delta() {
  let n = read(5);
  while (read(1)) n += 32;
  return (n >> 1) ^ -(n & 1);
}

export const STROKES = {};
for (const char of "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん") {
  const paths = STROKES[char] = [];
  do {
    const curves = read(4);
    let x = read(9), y = read(9);
    let path = `M${x / 4} ${y / 4}`;
    for (let i = 0; i < curves * 3; i++) {
      x += delta();
      y += delta();
      path += (i % 3 ? " " : "C") + `${x / 4} ${y / 4}`;
    }
    paths.push(path);
  } while (read(1));
}
