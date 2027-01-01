// One centerline per stroke, many possible outlines. All geometry is in a 109-unit square.
import { ending, penProfile } from './endings.js';
import { getKanji, hasKanji } from './kanji.js';
import { makeWarp } from './kanji-model.js';
import { predict } from './hand.js';
import { STROKES } from './strokes.js';

export const kana = Object.keys(STROKES);
const small = 'ぁぃぅぇぉゃゅょっゎ';
const large = 'あいうえおやゆよつわ';
const marks = {
  '゙': ['M79 14C82 15 86 20 88 23', 'M89 9C92 10 96 14 98 18'],
  '゚': ['M94 10C85 6 80 18 86 22C94 28 103 15 94 10'],
  '〇': ['M55 13C1 13 1 96 55 96C107 96 107 13 55 13'],
  '、': ['M13 74C18 76 26 83 29 90'],
  '。': ['M24 76C14 72 8 89 18 93C29 98 37 80 24 76'],
  'ー': ['M12 56C23 59 72 51 96 53'],
  '！': ['M31 15C30 29 28 45 27 67', 'M27 83C27 84 27 86 27 87'],
  '？': ['M9 31C12 1 60 12 43 39C37 47 25 48 26 66', 'M26 83C26 84 26 86 26 87'],
};
const aliases = {',':'、', '.':'。', '!':'！', '?':'？'};

const { sin, cos, hypot, PI } = Math;

// Subdivide each cubic according to its control polygon. Length, not the
// number of control points, drives both pen movement and pressure changes.
function sample(d, scale = 1, dx = 0, dy = 0) {
  const data = typeof d === 'string' ? d.match(/-?[\d.]+/g).map(Number) : d;
  let [x0, y0] = data;
  const points = [];
  let length = 0;
  function add(x, y) {
    x = x * scale + dx;
    y = y * scale + dy;
    const prev = points.at(-1);
    if (prev) {
      const distance = hypot(x - prev.x, y - prev.y);
      if (distance < 0.12) return;
      length += distance;
    }
    points.push({x, y, length});
  }
  add(x0, y0);
  for (let k = 2; k < data.length; k += 6) {
    const [x1, y1, x2, y2, x3, y3] = data.slice(k, k + 6);
    const span = hypot(x1-x0, y1-y0) + hypot(x2-x1, y2-y1) + hypot(x3-x2, y3-y2);
    const steps = Math.max(5, Math.ceil(span / 1.9));
    for (let i = 1; i <= steps; i++) {
      const t = i/steps, u = 1-t;
      add(u**3*x0 + 3*u*u*t*x1 + 3*u*t*t*x2 + t**3*x3,
          u**3*y0 + 3*u*u*t*y1 + 3*u*t*t*y2 + t**3*y3);
    }
    x0 = x3;
    y0 = y3;
  }
  return points;
}

function glyph(char) {
  const [base, accent] = (aliases[char] || char).normalize('NFD');
  const index = small.indexOf(base);
  const letter = large[index] || base;
  if (STROKES[letter] || marks[base]) {
    const fit = index >= 0 ? [0.72, 16, 25] : accent ? [0.9, 1, 8] : [];
    return {letter, accent, fit};
  }
  const key = /[Ａ-Ｚａ-ｚ０-９]/u.test(char) ? char.normalize('NFKC') : char;
  return hasKanji(key) ? {letter:key, bank:true} : null;
}

export const supported = char => /[ 　\n]/.test(char) || !!glyph(char);
export const usesBank = char => !!glyph(char)?.bank;
export const isKanji = char => /\p{Unified_Ideograph}/u.test(char);

function skeleton({bank, letter, accent, fit}, random, amount) {
  if (bank) return getKanji(letter);
  const paths = (random && predict(letter, random, amount)) ?? STROKES[letter] ?? marks[letter];
  const strokes = paths.map(points => ({points, fit}));
  if (accent) strokes.push(...marks[accent].map(points => ({points})));
  return strokes;
}

function noises(seed) {
  // Stable for a particular letter, independent of redraws or slider changes.
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
}

export function write(char, seed, {care, pressure, variation, style = 'hand'}) {
  const random = noises(seed);
  const rush = 1 - care;
  const hand = style === 'hand';
  const amount = variation * (0.52 + 0.94 * rush);
  const source = glyph(char);
  if (!source) return [];
  const strength = Math.min(1.1, amount);
  const strokes = skeleton(source, hand ? random : null, strength);
  const kanji = isKanji(char);
  const warp = hand && kanji ? makeWarp(random, strength, care, strokes.length) : null;
  // The learned modes supply the main variation. Preserve shared junctions
  // in dense kanji by damping independent motion of individual strokes.
  const drift = amount * (kanji ? .17 : hand ? .34 : 1);
  const angle = random() * 0.119 * drift - rush * 0.051;
  const slant = (hand ? 0.12 : 0.18) * rush + random() * 0.13 * drift;
  const width = 1 - 0.09 * rush + random() * 0.105 * drift;
  const height = 1 + random() * 0.105 * drift;
  const ox = 54.5 + random() * 3.6 * amount;
  const oy = 54.5 + random() * 5.6 * amount;
  const waveX = random() * PI, waveY = random() * PI;
  const density = kanji ? Math.min(1, Math.sqrt(6.5 / strokes.length)) : 1;
  const nib = density * (1.16 + pressure * 3.05) * (1 + random() * 0.105 * amount);

  const lines = strokes.map(({points:curve, type = '', fit = []}, index) => {
    const points = sample(curve, ...fit);
    const kind = ending(source.letter, index, type, points);
    const profile = penProfile(kind, points, care);
    const flick = kanji ? 0 : rush;
    const dx = random() * drift * 2.25, dy = random() * drift * 2.25;
    const bend = random() * drift * 2.9, bow = random() * drift * 3.6;
    const phase = random() * PI;
    const weight = nib * (1 + random() * amount * 0.11);
    const total = points.at(-1).length;
    const line = points.map(({x, y, length}) => {
      const t = length / total;
      if (warp) [x, y] = warp(x, y);
      // Neighbouring strokes share the same smooth warp. Only small changes
      // to the endpoints and bends are independent from one stroke to the next.
      const across = width * (x - 54.5) - slant * (y - 54.5)
        + drift * (2.5*sin(y/19 + waveX) + 0.63*sin(length/9 + phase));
      const down = height * (y - 54.5)
        + drift * (2.7*sin(x/23 + waveY) + 0.55*cos(length/10 + phase));
      return {
        x: ox + cos(angle)*across - sin(angle)*down + dx + bend*sin(t*PI) + flick*2.4*t**4,
        y: oy + sin(angle)*across + cos(angle)*down + dy + bow*(2*t-1) - flick*3*t**5,
        length,
      };
    });
    line.ending = kind;
    for (let i = 0; i < line.length; i++) {
      const p = line[i], before = line[Math.max(i-1, 0)], after = line[Math.min(i+1, line.length-1)];
      const angle = Math.atan2(after.y - before.y, after.x - before.x);
      const t = p.length / total;
      const touch = (1 - 0.29*(1-t)**5) * profile(t);
      p.r = weight * touch * (0.91 + 0.15*sin(angle-0.36)
        + drift * 0.085 * cos(p.length/13 + phase) + 0.06*sin(t*PI*2));
    }
    return line;
  });
  // Keep a very loose stroke or accent from intruding on the next letter.
  const limit = '、。？！,.?!'.includes(char) ? 56 : 108;
  let min = Infinity, max = -Infinity;
  for (const line of lines) {
    for (const p of line) {
      min = Math.min(min, p.x-p.r);
      max = Math.max(max, p.x+p.r);
    }
  }
  if (min < 1 || max > limit) {
    const scale = Math.min(1, (limit-1)/(max-min));
    const shift = Math.max(1-min*scale, Math.min(0, limit-max*scale));
    for (const line of lines) {
      for (const p of line) p.x = p.x*scale + shift;
    }
  }
  return lines;
}

// Build the two sides of a variable-width pen trace. Quadratic joins and
// round caps stay smooth at any zoom, including in the standalone SVG.
const num = n => +n.toFixed(2);
const point = p => num(p.x) + ' ' + num(p.y);
function edge(points) {
  let d = '';
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i], b = points[i+1];
    d += 'Q' + point(a) + ' ' + num((a.x+b.x)/2) + ' ' + num((a.y+b.y)/2);
  }
  return d + 'L' + point(points.at(-1));
}

export function outline(line, length = Infinity) {
  let pts = line;
  if (length < line.at(-1).length) {
    if (length <= 0) return '';
    const end = line.findIndex(p => p.length >= length);
    const a = line[end-1], b = line[end];
    const t = (length - a.length) / (b.length - a.length);
    pts = line.slice(0, end);
    pts.push({x:a.x + t*(b.x-a.x), y:a.y + t*(b.y-a.y), r:a.r + t*(b.r-a.r)});
  }
  const left = [], right = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i-1)], next = pts[Math.min(pts.length-1, i+1)];
    const p = pts[i];
    const a = Math.atan2(next.y-prev.y, next.x-prev.x);
    const dx = p.r*sin(a), dy = p.r*cos(a);
    left.push({x:p.x + dx, y:p.y - dy});
    right.push({x:p.x - dx, y:p.y + dy});
  }
  const cap = (r, end) => 'A' + num(r) + ' ' + num(r) + ' 0 0 1 ' + point(end);
  right.reverse();
  return 'M' + point(left[0]) + edge(left) + cap(pts.at(-1).r, right[0])
    + edge(right) + cap(pts[0].r, left[0]) + 'Z';
}
