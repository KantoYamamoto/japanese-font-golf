// Decode only the stroke assets and learned shape models shared by the two writers.
import {getKanji} from '../kanji.js';
import {makeWarp} from '../kanji-model.js';
import {predict} from '../hand.js';
import {ending} from '../endings.js';
import {reshape} from './structure.js';
import {protectAspect,variationFor} from './variations.js';
import {blendTraces} from './trace-blend.js';
import {varyParallel} from './parallel.js';
import {balanceKana} from './stroke-profile.js';
import {coordinateKana} from './coordination.js';
import {reference} from './rhythm.js';

const small = 'ぁぃぅぇぉゃゅょっゎ';
const marks = {
  '\u3099': [[78,16,81,16,86,21,88,25], [89,10,93,11,96,15,99,19]],
  '\u309a': [[93,12,82,9,79,25,89,26,100,28,103,14,93,12]],
  '〇': [[59,13,5,6,0,92,49,95,106,100,107,12,59,13]],
};
const alias = {',':'、','.':'。','！':'!','？':'?'};
const dist = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);

function curves(char, random, amount, shape, settings) {
  const [base, mark] = char.normalize('NFD');
  const tiny = small.indexOf(base);
  const key = 'あいうえおやゆよつわ'[tiny] ?? base;
  const paths = blendTraces(key,shape,settings);
  const sample = !paths && variationFor(key,shape,settings);
  const mix = paths ? Math.min(1,2*settings.structure*settings.flow*
    (settings.memory && settings.habits ? reference : settings.variation)) : 0;
  const guide = mix<1 && predict(key,random,amount,sample?.offsets ?? shape?.offsets,sample?.residual);
  const learned = paths || guide;
  if (learned) {
    const strokes = learned.map((points,i) => ({points, key, kana:true, tiny:tiny>=0, accent:!!mark,
      guide:paths && guide && guide[i],mix}));
    for (const points of marks[mark] ?? []) strokes.push({points, key:mark, dot:true});
    return strokes;
  }
  if (marks[char]) return marks[char].map(points => ({points, key:char, dot:char!=='〇'}));
  const symbol = alias[char] ?? (/[Ａ-Ｚａ-ｚ０-９]/u.test(char) ? char.normalize('NFKC') : char);
  return (getKanji(symbol) ?? []).map(stroke => ({...stroke, key:symbol}));
}

// Keep the original knots. Use shorter chords on bends so the hand can slow
// before a turn even when there are only two knots in a long stroke.
function flatten(points, project) {
  const result = [project(points[0], points[1])];
  function subdivide(a,b,c,d,depth) {
    const span = dist(a,b) + dist(b,c) + dist(c,d);
    if (depth < 9 && (span > 2.5 || span-dist(a,d) > .05)) {
      const mid = (p,q) => ({x:(p.x+q.x)*.5, y:(p.y+q.y)*.5});
      const ab = mid(a,b), bc = mid(b,c), cd = mid(c,d);
      const u = mid(ab,bc), v = mid(bc,cd), m = mid(u,v);
      subdivide(a,ab,u,m,depth+1);
      subdivide(m,v,cd,d,depth+1);
    } else if (dist(result.at(-1),d) > .06) result.push(d);
  }
  for (let i=0; i+7<points.length; i+=6) {
    const p = k => project(points[i+k], points[i+k+1]);
    subdivide(p(0),p(2),p(4),p(6),0);
  }
  return result;
}

export function measure(line) {
  let length = 0, back = 0, ahead = 0;
  for (let i=0; i<line.length; i++) {
    if (i) length += dist(line[i-1],line[i]);
    line[i].length = length;
  }
  for (const p of line) {
    while (back+1<line.length && line[back+1].length < p.length-4) back++;
    while (ahead+1<line.length && line[ahead].length < p.length+4) ahead++;
    const a = line[back], b = line[ahead];
    p.direction = Math.atan2(b.y-a.y,b.x-a.x);
    const bend = (p.x-a.x)*(b.x-p.x) + (p.y-a.y)*(b.y-p.y);
    const denom = dist(p,a)*dist(b,p);
    p.fold = denom ? Math.min(1, Math.max(0, .94-bend/denom)) : 0;
  }
}

// Fade in the recorded trace at low slider settings. Arc fractions let
// curves of different sampling densities meet without skipping a stroke.
function fadeTrace(line,guide,mix) {
  measure(line);
  measure(guide);
  let j = 1;
  for (const p of line) {
    const d = p.length/line.at(-1).length*guide.at(-1).length;
    while (guide[j].length<d) j++;
    const a = guide[j-1], b = guide[j], t = (d-a.length)/(b.length-a.length);
    p.x += (1-mix)*(a.x+t*(b.x-a.x)-p.x);
    p.y += (1-mix)*(a.y+t*(b.y-a.y)-p.y);
  }
}

export function skeleton(char, state, random, settings, shape, key) {
  const {mode} = settings;
  const formAmount = state.formAmount ?? state.amount;
  const strokes = curves(char, random, formAmount*.78, shape, settings);
  const han = /\p{Unified_Ideograph}/u.test(char);
  // Scale the skeleton, including dakuten, around a slightly lowered center.
  // The nib keeps its physical width across scripts.
  const scale = !settings.proportions ? 1 : han ? 1.045 : strokes[0]?.kana ? .865 : 1;
  // Keep the original model at its reference setting for all care levels.
  const warp = han && makeWarp(random, formAmount*.75, .58, strokes.length);
  const quick = mode === 'quick';
  // Both axes use the same scale. A quicker hand changes the slant
  // and the rise of the line, while the glyph supplies its proportions.
  const slant = state.tilt + (quick ? .19 : mode==='brush' ? .006 : .045);
  const rise = (quick ? .104 : .035) + state.rise;
  const kana = strokes[0]?.kana;
  const cx = 54.5 + state.dx, cy = 54.5 + state.dy + 11*(1-scale);
  const lines = strokes.map(({key,points,tiny,accent,guide,mix}) => {
    const project = (x,y) => {
      if (warp) [x,y] = warp(x,y);
      if (tiny) { x = .70*x + 15; y = .70*y + 25; }
      if (accent) { x = .87*x + 1; y = .87*y + 8; }
      if (key==='!' || key==='?') x = .65*x - 8;
      const u = x-54.5, v = y-54.5;
      return {
        x:cx + scale*(state.size*u - (kana ? 0 : slant*v)),
        y:cy + scale*(state.size*v - (kana ? 0 : rise*u)),
      };
    };
    const line = flatten(points,project);
    if (guide) fadeTrace(line,flatten(guide,project),mix);
    if (state.rhythm && (key==='。' || key==='、')) {
      const {flow,drive,lateral,vertical} = state.rhythm;
      const s = flow*settings.structure;
      const a = line[0], b = line.at(-1);
      const cx = key==='。' ? 23 : (a.x+b.x)/2, cy = key==='。' ? 84 : (a.y+b.y)/2;
      for (const p of line) {
        const x = p.x-cx, y = p.y-cy;
        p.x += s*((-.18+.16*lateral+.15*state.dx)*x + (.18*drive+.11*vertical)*y);
        p.y += s*((-.22+.08*vertical-.13*drive)*y + .08*state.dx*x);
      }
    }
    return line;
  });
  if (shape && lines.length) reshape(lines,shape);
  if (kana) {
    balanceKana(strokes[0].key,lines,settings);
    coordinateKana(strokes[0].key,lines,settings);
    protectAspect(strokes[0].key,lines,shape,settings);
    for (const line of lines) for (const p of line) {
      const x = p.x-cx, y = p.y-cy;
      p.x -= slant*y/state.size;
      p.y -= rise*x/state.size;
    }
  }
  if (han && settings.parallel) varyParallel(lines,key,settings);
  return lines.map((line,i) => {
    const {key,type='',kana,dot} = strokes[i];
    measure(line);
    line.ending = dot ? '点' : ending(key,i,type,line);
    // Leave enough paper beyond the heel for a leftward hook to taper.
    if (han && line.ending==='はね') {
      const tip = line.at(-1);
      let heel = tip;
      for (const p of line) if (tip.length-p.length<15 && p.y>heel.y) heel=p;
      const tail = tip.length-heel.length;
      if (tip.x<heel.x-1 && tail>1 && tail<14) {
        const reach = Math.min(mode==='brush' ? 5.4 : 2.8, .79*tail);
        for (const p of line) if (p.length>heel.length) {
          const u = (p.length-heel.length)/tail;
          p.x -= reach*u**1.4;
          p.y -= reach*.86*u**1.8;
        }
        measure(line);
      }
    }
    line.mode = mode;
    line.kana = !!kana;
    return line;
  }).filter(line => line.length > 1);
}
