import {characters} from '../model.js';
import {axes,movements} from './gesture-data.js';
import {kanjiGesture} from './kanji-gestures.js';
import {noise,seedAt} from './rhythm.js';

// Only strokes with distinct turns have entries. Each row describes all
// movements of one stroke, including the two directions within each curve.
const bytes = Uint8Array.from(atob(movements),c=>c.charCodeAt(0));
const signed = new Int8Array(bytes.buffer);
const shapes = new Map();
let pos = 0;
while (pos<bytes.length) {
  const char = characters[bytes[pos++]], index = bytes[pos++], count = bytes[pos++];
  const windows = [];
  for (let i=1;i<count;i++) {
    const t = bytes[pos++]/255, a = bytes[pos++]*Math.PI/4;
    windows.push({t,x:Math.cos(a),y:Math.sin(a)});
  }
  shapes.set(char+index,{windows,pos,count});
  pos += 3*count*axes;
}
if (pos!==bytes.length) throw Error('Invalid movement model');

// Locate the same turn on this particular skeleton. Searching along the
// path avoids confusing the two branches of a crossing or an open loop.
function register(line,windows) {
  const cuts = [0], span = line.at(-1).length;
  for (const [j,{t,x,y}] of windows.entries()) {
    const lo = Math.max(t-.11,(t+(windows[j-1]?.t??0))/2);
    const hi = Math.min(t+.11,(t+(windows[j+1]?.t??1))/2);
    let best = -Infinity, index = -1;
    for (let i=cuts.at(-1)+1; i<line.length-1; i++) {
      const p = line[i], s = p.length/span;
      if (s<=lo) continue;
      if (s>=hi) break;
      const score = x*p.x+y*p.y-.85*span*(s-t)**2;
      if (score>best) { best=score; index=i; }
    }
    if (index<0 || line[index].length-line[cuts.at(-1)].length<2) return;
    cuts.push(index);
  }
  if (span-line[cuts.at(-1)].length<2) return;
  return [...cuts,line.length-1];
}

function turn(line,z) {
  const a = line[0], b = line.at(-1);
  if (b.length<16 || Math.hypot(b.x-a.x,b.y-a.y)>.98*b.length) return;
  let best = 0, index = 0;
  for (let j=1;j<line.length-1;j++) {
    const p = line[j];
    const area = Math.abs((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x));
    if (area>best) {best=area; index=j;}
  }
  const p = line[index];
  if (Math.hypot(a.x-p.x,a.y-p.y)<.94*p.length ||
      Math.hypot(b.x-p.x,b.y-p.y)<.94*(b.length-p.length)) return;
  const pair = kanjiGesture(a,p,b,z);
  if (!pair) return;
  const [l,r,u,v] = pair;
  return {cuts:[0,index,line.length-1],values:[l,r,r,u,v,v],han:true};
}

function profile(line,char,index,key,settings) {
  const base = char.normalize('NFD')[0];
  const kana = 'あいうえおやゆよつわ'['ぁぃぅぇぉゃゅょっゎ'.indexOf(base)] ?? base;
  const row = line.kana && shapes.get(kana+index);
  const han = !row && /\p{Unified_Ideograph}/u.test(char);
  if (!row && !han) return;
  // A writer varies some motion axes more than others. Modulate the
  // spread, keeping every axis centered even at maximum variation.
  const stream = 1700+32*kana.codePointAt(0)+index;
  const writer = noise(seedAt(settings.seed,stream)), fresh = noise(seedAt(key,stream));
  const stable = settings.habits && settings.memory ? .48 : 0;
  const scale = Math.sqrt(3/(1+stable*stable/3));
  const z = Array.from({length:han?4:axes},()=>scale*(1+stable*writer())*fresh());
  if (han) return turn(line,z);
  const cuts = register(line,row.windows);
  if (!cuts) return;
  const values = new Float64Array(3*row.count);
  let k = row.pos;
  for (const weight of z) {
    for (let i=0;i<values.length;i++) values[i] += weight*signed[k++]/256;
  }
  return {cuts,values,han:false};
}

// Blend velocity changes through the boundary. The existing direction
// reversal is retained, with no new pen landing, cap or pressure reset.
function integrate(line,{cuts,values,han},strength) {
  const span = line.at(-1).length;
  const field = [];
  for (let i=0; i<cuts.length-1; i++) {
    const start = line[cuts[i]].length, length = line[cuts[i+1]].length-start;
    const stretch = Math.exp(.29*Math.tanh(strength*values[3*i]/.29));
    for (let j=0; j<2; j++) {
      const angle = .22*Math.tanh(strength*values[3*i+1+j]/.22);
      field.push({s:start+length*(.25+.5*j),
        u:stretch*Math.cos(angle)-1,v:stretch*Math.sin(angle)});
    }
  }
  const offsets = new Float64Array(2*line.length);
  let dx=0, dy=0, j=0;
  for (let i=1;i<line.length;i++) {
    const p = line[i-1], q = line[i], d = (p.length+q.length)/2;
    while (j+2<field.length && d>field[j+1].s) j++;
    const a=field[j], b=field[j+1];
    const t=Math.max(0,Math.min(1,(d-a.s)/(b.s-a.s)));
    const mix=t*t*(3-2*t);
    const u=a.u+(b.u-a.u)*mix, v=a.v+(b.v-a.v)*mix;
    dx += u*(q.x-p.x)-v*(q.y-p.y);
    dy += v*(q.x-p.x)+u*(q.y-p.y);
    offsets[2*i]=dx;
    offsets[2*i+1]=dy;
  }
  // Keep joins close to their targets. Limit the entire displacement field
  // together to avoid flattening an isolated bend or tearing a short loop.
  let peak = 0;
  for (let i=1; i<line.length; i++) {
    const t = line[i].length/span*(han ? .98 : .82);
    offsets[2*i] -= dx*t;
    offsets[2*i+1] -= dy*t;
    peak = Math.max(peak,Math.hypot(offsets[2*i],offsets[2*i+1]));
  }
  const gain = Math.min(1,Math.min(han ? 3 : 7,.095*span)/Math.max(peak,1e-6));
  for (let i=1;i<line.length;i++) {
    line[i].x += gain*offsets[2*i];
    line[i].y += gain*offsets[2*i+1];
  }
}

export function shapeGesture(line,char,index,key,settings) {
  if (!settings.gestures || !settings.learnedAim || !settings.flow || !settings.variation) return;
  const motion = profile(line,char,index,key,settings);
  if (!motion) return;
  line.cuts = motion.cuts;
  const gain = settings.variation*settings.reach*Math.min(1,settings.flow/.75)*
    (1.44-.91*settings.care)*(motion.han ? .55 : 1);
  if (gain) integrate(line,motion,gain);
}
