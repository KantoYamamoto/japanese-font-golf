import {characters} from '../model.js';
import {aspects,codes,knots,clusters} from './flow-data.js';
import {seedAt,noise,reference} from './rhythm.js';

const bytes = Int8Array.from(atob(codes),c=>c.charCodeAt(0));
const ratios = Uint8Array.from(atob(aspects),c=>c.charCodeAt(0));
const directory = new Map();
let pos = clusters*knots*2, start = 0;
for (const c of characters) {
  const count = bytes[pos++], strokes = bytes[pos++], stride = strokes+3;
  const widths = ratios.subarray(start,start+count);
  const mean = widths.reduce((x,y)=>x+y,0)/count;
  directory.set(c,{count,strokes,stride,pos,widths,mean,minRatio:Math.min(...widths)/100});
  start += count;
  pos += count*stride;
}
if (pos!==bytes.length || ratios.length!==start) throw Error('Invalid kana variation table');

// Share the choice of observations across the shape, proportions and
// full-trace models. The second row is uniform over the remaining rows.
export function examples(char,shape,settings) {
  const {count} = directory.get(char);
  const random = noise(seedAt(shape.key,702));
  const fixed = settings.memory && settings.habits;
  const writer = fixed ? seedAt(settings.seed,char.codePointAt(0)+710) : seedAt(shape.key,711);
  const anchor = writer%count;
  const other = (anchor+1+Math.floor((1+random())*.5*(count-1)))%count;
  return {fixed,anchor,other,mix:random()};
}

// The second example is drawn from all rows except the writer's. Summing
// the quantized model once lets us center both the axes and the stroke
// residuals over this exact set, even for letters with only four examples.
function sums(entry) {
  if (entry.sums) return entry.sums;
  const {pos,count,stride,strokes} = entry;
  const sum = new Int16Array(3+strokes*knots*2);
  for (let i=0; i<count; i++) {
    const row = pos+i*stride;
    for (let j=0;j<3;j++) sum[j] += bytes[row+j];
    for (let k=0;k<strokes;k++) {
      const start = bytes[row+3+k]*knots*2;
      for (let j=0;j<knots*2;j++) sum[3+k*knots*2+j] += bytes[start+j];
    }
  }
  entry.sums = sum;
  return sum;
}

// The share attributed to the writer is a design choice. Observations
// have no writer ID. A narrow writer has less room to vary downwards:
// limit that tail, then balance the positive deviations to keep mean zero.
function proportion(entry,choice,variation) {
  const {widths,mean,count,minRatio} = entry;
  const {fixed,anchor,other} = choice;
  if (!fixed) return (mean+variation*(widths[anchor]-mean))/100;
  const base = mean+.68*(widths[anchor]-mean);
  const others = (count*mean-widths[anchor])/(count-1);
  const delta = w=>Math.max(100*minRatio-base,.70*(w-others));
  let up = 0, down = 0;
  for (let i=0;i<count;i++) if (i!==anchor) {
    const d = delta(widths[i]);
    if (d>0) up += d;
    else down -= d;
  }
  const change = delta(widths[other]);
  return (base+variation*(change>0 ? change*down/up : change))/100;
}

// Averaging point coordinates does not preserve the mean bounding box:
// the outermost point on a loop can change between takes. Decode the
// observed proportions separately, before the slant and the moving hand.
export function protectAspect(char,lines,shape,settings) {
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
  const width = right-left, height = bottom-top;
  if (height<=0 || width<=0) return;
  let ratio = width/height;
  if (shape?.offsets && settings.flow) {
    const target = proportion(entry,examples(char,shape,settings),settings.variation);
    ratio += Math.min(1,shape.structure/.8,settings.flow/.75)*(target-ratio);
  }
  if (ratio<entry.minRatio) {
    const gap = entry.minRatio-ratio;
    ratio += gap*gap/(gap+.05*entry.minRatio);
  }
  if (ratio===width/height) return;
  // Keep the long side as in the training data. The accent follows the
  // right edge without changing the size of its own strokes.
  const span = Math.max(width,height);
  const newWidth = span*Math.min(1,ratio), newHeight = span/Math.max(1,ratio);
  const cx = (left+right)/2, cy = (top+bottom)/2;
  for (let i=0;i<count;i++) for (const p of lines[i]) {
    p.x = cx+(p.x-cx)*newWidth/width;
    p.y = cy+(p.y-cy)*newHeight/height;
  }
  for (let i=count;i<lines.length;i++) for (const p of lines[i]) p.x += (newWidth-width)/2;
}

// Choose two whole-glyph observations. All strokes use the same mixture,
// including the residuals that were lost when fitting three principal axes.
export function variationFor(char,shape,settings) {
  const entry = directory.get(char);
  if (!entry || !shape?.offsets || !settings.flow) return;
  const {pos,count,stride} = entry;
  const {fixed,anchor,other,mix:draw} = examples(char,shape,settings);
  const a = pos+stride*anchor, b = pos+stride*other;
  const {flow:f,variation} = settings;
  const scale = shape.structure*f*(1.57-.24*f);
  const mix = .14*draw;
  const bias = fixed && settings.coordination ? .24*Math.min(1,f/.75) : 0;
  // Add the writer's expected shape plus a zero-mean draw around it.
  // Without a persistent writer both examples are fresh.
  const style = fixed ? reference : variation;
  const u = scale*(style*(.83+bias)+variation*mix);
  const v = scale*variation*(.97-bias-mix);
  const center = scale*(style-variation)*(.97-bias)/(count-1);
  const sum = center && sums(entry);
  const combine = (i,j,k) => u*bytes[i] + v*bytes[j] + (center ? center*(sum[k]-bytes[i]) : 0);
  const offsets = shape.offsets.map((x,j)=>x*(1-.84*f)+combine(a+j,b+j,j)/32);
  const residual = (stroke,points)=>{
    const first = bytes[a+3+stroke]*2*knots, second = bytes[b+3+stroke]*2*knots;
    for (let j=0; j<points.length; j++) {
      const t = (j>>1)*(knots-1)/(points.length/2-1);
      const i = Math.min(knots-2,Math.floor(t)), q = t-i;
      const p = i*2+(j&1);
      const index = 3+stroke*knots*2+p;
      const x = combine(first+p,second+p,index);
      const y = combine(first+p+2,second+p+2,index+2);
      points[j] += 1.2*(x+(y-x)*q)/8;
    }
  };
  return {offsets,residual};
}
