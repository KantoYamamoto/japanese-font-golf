import {characters} from '../model.js';
import {factors,balance} from './aim-data.js';
import {kanjiAim} from './kanji-aim.js';

// One lower triangular 3x3 factor per stroke. A voiced or small kana uses
// the corresponding base character; its added accent has no measured row.
const data = Int8Array.from(atob(factors),c=>c.charCodeAt(0));
const offsets = Int8Array.from(atob(balance),c=>c.charCodeAt(0));
const kana = new Map();
let pos = 0, offset = 0;
for (const char of characters) {
  const count = data[pos++];
  kana.set(char,{pos,count,offset});
  pos += 6*count;
  offset += 7*count;
}
if (pos!==data.length || offset!==offsets.length) throw Error('Invalid pen-down model');

// The two skeleton generators already vary the start and chord. Reduce
// excess variation or recover missing variation around each stroke's
// measured center, before the hand aims and adjusts for nearby contacts.
export function balanceKana(char,lines,settings) {
  const row = kana.get(char);
  const weight = Math.min(1,settings.flow/.75,settings.variation/.86,settings.structure/.8);
  if (!row || !settings.learnedAim || !weight) return;
  const body = lines.slice(0,row.count);
  let l=Infinity, r=-Infinity, top=Infinity, bottom=-Infinity;
  for (const line of body) for (const p of line) {
    l = Math.min(l,p.x); r = Math.max(r,p.x);
    top = Math.min(top,p.y); bottom = Math.max(bottom,p.y);
  }
  const unit = Math.max(r-l,bottom-top)/80;
  const limit = n=>weight*Math.max(-3*unit,Math.min(3*unit,n));
  for (const [index,line] of body.entries()) {
    const i = row.offset+7*index, j = i+(settings.raw ? 5 : 3);
    const {x,y} = line[0], b = line.at(-1);
    const dx = limit((x-(l+r)/2-unit*offsets[i]/2)*offsets[j]/100);
    const dy = limit((y-(top+bottom)/2-unit*offsets[i+1]/2)*offsets[j]/100);
    const chord = Math.hypot(b.x-x,b.y-y);
    const mean = unit*(offsets[i+2]&255)/2;
    const stretch = limit((chord-mean)*offsets[j+1]/100)/Math.max(28*unit,chord);
    for (const p of line) {
      p.x += dx+stretch*(p.x-x);
      p.y += dy+stretch*(p.y-y);
    }
  }
}

export function strokeProfile(char,targets,index,x,y,z) {
  if (/\p{Unified_Ideograph}/u.test(char)) {
    const {start,reach} = kanjiAim(targets,index);
    return [x*start,y*start,z*reach];
  }
  const base = char.normalize('NFD')[0];
  const small = 'ぁぃぅぇぉゃゅょっゎ'.indexOf(base);
  const row = kana.get('あいうえおやゆよつわ'[small] ?? base);
  if (!row || index>=row.count) return;
  const p = row.pos+6*index;
  // The tip's two draws each average two uniforms. Match their variance
  // to that of the single reach draw before applying the joint factor.
  return [
    data[p]*x/48,
    (data[p+1]*x+data[p+2]*y)/48,
    (Math.SQRT2*(data[p+3]*x+data[p+4]*y)+data[p+5]*z)/48,
  ];
}
