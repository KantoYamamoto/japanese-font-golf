import {characters} from '../model.js';
import {aspectMin,codes,knots,clusters} from './flow-data.js';
import {seedAt,noise} from './rhythm.js';

const bytes = Int8Array.from(atob(codes),c=>c.charCodeAt(0));
const ratios = atob(aspectMin);
const directory = new Map();
let pos = clusters*knots*2;
for (const c of characters) {
  const count = bytes[pos++], strokes = bytes[pos++], stride = strokes+3;
  directory.set(c,{count,strokes,stride,pos,minRatio:ratios.charCodeAt(directory.size)/128});
  pos += count*stride;
}
if (pos!==bytes.length || ratios.length!==directory.size) throw Error('Invalid kana variation table');

// Several individually plausible movements may combine into a much
// narrower letter than any source. Leave the observed range untouched.
export function protectAspect(char,lines) {
  const entry = directory.get(char);
  if (!entry) return;
  const count = entry.strokes;
  let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
  for (let i=0;i<count;i++) for (const p of lines[i]) {
    left = Math.min(left,p.x);
    right = Math.max(right,p.x);
    top = Math.min(top,p.y);
    bottom = Math.max(bottom,p.y);
  }
  const width = right-left, reference = (bottom-top)*entry.minRatio;
  if (width>=reference || width<=0) return;
  // A soft limit lets narrow samples remain distinct. The 5% allowance
  // is a design choice because the smallest observation is uncertain.
  const gap = reference-width;
  const extra = gap*gap/(gap+.05*reference);
  const center = (left+right)/2;
  for (let i=0;i<count;i++) for (const p of lines[i]) p.x += (p.x-center)*extra/width;
  // Move the accent with the right edge, preserving its own proportions.
  for (let i=count;i<lines.length;i++) for (const p of lines[i]) p.x += extra/2;
}

// Choose two whole-glyph observations. All strokes use the same mixture,
// including the residuals that were lost when fitting three principal axes.
export function variationFor(char,shape,settings) {
  const entry = directory.get(char);
  if (!entry || !shape?.offsets || !settings.flow) return;
  const {pos,count,stride} = entry;
  const random = noise(seedAt(shape.key,702));
  const fixed = settings.memory && settings.habits;
  const writer = fixed ? seedAt(settings.seed,char.codePointAt(0)+710) : seedAt(shape.key,711);
  const anchor = writer%count;
  const other = (anchor+1+Math.floor((1+random())*.5*(count-1)))%count;
  const a = pos+stride*anchor, b = pos+stride*other;
  const f = settings.flow, s = shape.amount*f*(1.57-.24*f);
  const mix = .14*random();
  // Give the persistent observation a larger share than the changing one
  // without adding an extra source of noise or changing the chosen pair.
  const bias = fixed && settings.coordination ? .24*Math.min(1,f/.75) : 0;
  const u = s*(.83+mix+bias), v = s*(.97-mix-bias);
  const offsets = shape.offsets.map((x,j)=>x*(1-.84*f)+(u*bytes[a+j]+v*bytes[b+j])/32);
  const residual = (stroke,points)=>{
    const first = bytes[a+3+stroke]*2*knots, second = bytes[b+3+stroke]*2*knots;
    for (let j=0; j<points.length; j++) {
      const t = (j>>1)*(knots-1)/(points.length/2-1);
      const i = Math.min(knots-2,Math.floor(t)), q = t-i;
      const p = i*2+(j&1);
      const x = u*bytes[first+p]+v*bytes[second+p];
      const y = u*bytes[first+p+2]+v*bytes[second+p+2];
      points[j] += 1.2*(x+(y-x)*q)/8;
    }
  };
  return {offsets,residual};
}
