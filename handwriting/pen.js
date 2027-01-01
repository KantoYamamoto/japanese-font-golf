// One centerline per stroke, many possible outlines. All geometry is in a 109-unit square.
import { ending } from './endings.js';
import { trace } from './motion.js';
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

// Give closely stacked horizontal strokes (as in 書) room for white
// space. Compare at the center of the overlap, even on rising baselines.
function spaceHorizontals(lines) {
  const bars = [];
  for (const line of lines) {
    const a = line[0], b = line.at(-1);
    if (b.x-a.x < 12 || Math.abs(b.y-a.y) > .35*(b.x-a.x) || b.length > 1.2*(b.x-a.x)) continue;
    const y = x => a.y + (b.y-a.y)*(x-a.x)/(b.x-a.x);
    const bar = {line, a, b, y, radius:line[Math.floor(line.length/2)].r, scale:1};
    for (const other of bars) {
      const l = Math.max(a.x,other.a.x), r = Math.min(b.x,other.b.x);
      if (r-l < 8) continue;
      const mid = (l+r)/2;
      const space = Math.abs(y(mid)-other.y(mid));
      const scale = Math.max(.65, .76*space/(bar.radius+other.radius));
      bar.scale = Math.min(bar.scale,scale);
      other.scale = Math.min(other.scale,scale);
    }
    bars.push(bar);
  }
  for (const {line,scale} of bars) for (const p of line) p.r *= scale;
}

export function write(char, seed, {care, pressure, variation, style = 'hand', mode = 'pen'}) {
  const random = noises(seed);
  const quick = mode === 'quick', brush = mode === 'brush';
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
  const drift = amount * (kanji ? .17 : hand ? .34 : 1) * (quick ? 1.24 : brush ? .68 : 1);
  const angle = random() * 0.119 * drift - rush * 0.051 - (quick ? .07 : 0);
  const slant = (hand ? 0.12 : 0.18) * rush + random() * 0.13 * drift + (quick ? .17 + .08*rush : brush ? -.045 : 0);
  const width = 1 - 0.09 * rush + random() * 0.105 * drift - (quick ? .085 : 0);
  const height = 1 + random() * 0.105 * drift;
  const ox = 54.5 + random() * 3.6 * amount;
  const oy = 54.5 + random() * 5.6 * amount;
  const waveX = random() * PI, waveY = random() * PI;
  const density = kanji ? Math.min(1, Math.sqrt(6.5 / strokes.length)) : 1;
  const thickness = brush ? 2.45 + 4.78*pressure : quick ? 1.13 + 3.08*pressure : 1.08 + 2.7*pressure;
  const nib = density * thickness * (1 + random() * .105 * amount);

  const lines = strokes.map(({points:curve, type = '', fit = []}, index) => {
    const points = sample(curve, ...fit);
    const kind = ending(source.letter, index, type, points);
    const flick = kanji ? 0 : rush * (quick ? 1.6 : brush ? .4 : 1);
    const dx = random() * drift * 2.25, dy = random() * drift * 2.25;
    const bend = random() * drift * 2.9, bow = random() * drift * 3.6;
    const phase = random() * PI;
    const fine = brush && ('.。゚'.includes(char) || (source.accent && !fit.length));
    const weight = nib * (fine ? .6 : 1) * (1 + random() * amount * 0.11);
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
    trace(line, {mode, care, weight, phase, drift});
    return line;
  });
  // A rapid lift leads into the next stroke without joining separate lines.
  if (quick) {
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i-1], tip = line.at(-1), next = lines[i][0];
      const x = next.x-tip.x, y = next.y-tip.y;
      const pull = (kanji ? .85 : 2.45) * (1.25-care*.56) / Math.max(16,hypot(x,y));
      for (const p of line) {
        const lead = pull * (p.length/tip.length)**5;
        p.x += lead*x;
        p.y += lead*y;
      }
    }
  }
  if (kanji) spaceHorizontals(lines);
  // Center heavy, asymmetric kanji by their ink distribution. A small
  // residual offset preserves the writer's baseline and deliberate margins.
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  let mass = 0, mx = 0, my = 0;
  for (const line of lines) {
    let previous = 0;
    for (const p of line) {
      const radius = p.r * (brush ? 1.38 : 1);
      left = Math.min(left,p.x-radius);
      right = Math.max(right,p.x+radius);
      top = Math.min(top,p.y-radius);
      bottom = Math.max(bottom,p.y+radius);
      const area = (p.length-previous)*p.r;
      mass += area;
      mx += p.x*area;
      my += p.y*area;
      previous = p.length;
    }
  }
  const center = kanji ? .17*care : 0;
  const limit = '、。？！,.?!'.includes(char) ? 56 : 108;
  const scale = Math.min(1, (limit-1)/(right-left), 117/(bottom-top));
  const dx = Math.max(1-left*scale, Math.min(center*(ox-mx/mass), limit-right*scale));
  const dy = Math.max(-4-top*scale, Math.min(center*(oy-my/mass), 113-bottom*scale));
  for (const line of lines) {
    for (const p of line) {
      p.x = p.x*scale + dx;
      p.y = p.y*scale + dy;
      p.r *= scale;
    }
  }
  return lines;
}

// Build the two sides of a variable-width pen trace. Quadratic joins and
// round caps stay smooth at any zoom, including in the standalone SVG.
const num = n => +n.toFixed(2);
const point = p => num(p.x) + ' ' + num(p.y);
// If the brush is wider than a bend, its inside edge runs backwards
// and crosses itself. Trim the local loop at the intersection before
// smoothing the outline, keeping intentional loops in letters like の.
function trimLoop(side) {
  const d = side.at(-1), c = side.at(-2);
  const dx = d.x-c.x, dy = d.y-c.y;
  for (let j = side.length-4; j >= 0; j--) {
    const a = side[j], b = side[j+1];
    if (d.length - a.length > 4*(d.r+a.r)) break;
    const x = b.x-a.x, y = b.y-a.y;
    const det = x*dy-y*dx;
    if (Math.abs(det) < .0001) continue;
    const t = ((c.x-a.x)*dy-(c.y-a.y)*dx)/det;
    const u = ((c.x-a.x)*y-(c.y-a.y)*x)/det;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      side.splice(j+1, side.length-j-2, {...c, x:a.x+x*t, y:a.y+y*t});
      return;
    }
  }
}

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
    pts.push({length, x:a.x + t*(b.x-a.x), y:a.y + t*(b.y-a.y), r:a.r + t*(b.r-a.r)});
  }
  const left = [], right = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i-1)], next = pts[Math.min(pts.length-1, i+1)];
    const p = pts[i];
    const a = Math.atan2(next.y-prev.y, next.x-prev.x);
    const dx = p.r*sin(a), dy = p.r*cos(a);
    left.push({x:p.x + dx, y:p.y - dy, length:p.length, r:p.r});
    right.push({x:p.x - dx, y:p.y + dy, length:p.length, r:p.r});
    if (line.mode === 'brush' && i >= 3) {
      trimLoop(left);
      trimLoop(right);
    }
  }
  // An oblique brush contact leaves one longer shoulder and a short heel.
  // Keep the moving tip round until it reaches the end of the stroke.
  function cap(p, from, to, atStart) {
    const r = num(p.r);
    if (line.mode !== 'brush' || (!atStart && (pts !== line || line.ending !== '止め'))) {
      return 'A' + r + ' ' + r + ' 0 0 1 ' + point(to);
    }
    const dx = (to.y-from.y)/2, dy = (from.x-to.x)/2;
    const slant = .64 * Math.cos(2*p.direction);
    const shoulder = (a,d) => point({x:a.x + dx*d, y:a.y + dy*d});
    return 'C' + shoulder(from, .74-slant) + ' ' + shoulder(to, .74+slant) + ' ' + point(to);
  }
  right.reverse();
  return 'M' + point(left[0]) + edge(left) + cap(pts.at(-1),left.at(-1),right[0],false)
    + edge(right) + cap(pts[0],right.at(-1),left[0],true) + 'Z';
}
