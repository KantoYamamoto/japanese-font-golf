import {characters} from '../model.js';
import {adjustments,knots,rank} from './coordination-data.js';

const table = Int8Array.from(atob(adjustments),c=>c.charCodeAt(0));
const models = new Map();
let offset = 0;
for (const char of characters) {
  const count = table[offset++], size = count*knots*2;
  models.set(char,{offset,count,size});
  offset += size + rank*(1+size);
}
if (offset!==table.length) throw Error('Invalid joint stroke model');

// Read the shape in one frame for the whole character. An accent added
// to a voiced kana is not a stroke of its base character.
function sample(lines,model) {
  const lengths = [], coords = new Float64Array(model.size);
  let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity, k=0;
  for (const line of lines) {
    const arc = new Float64Array(line.length);
    for (const [i,p] of line.entries()) {
      left = Math.min(left,p.x);
      right = Math.max(right,p.x);
      top = Math.min(top,p.y);
      bottom = Math.max(bottom,p.y);
      if (i) arc[i] = arc[i-1]+Math.hypot(p.x-line[i-1].x,p.y-line[i-1].y);
    }
    if (arc.at(-1)<1) return;
    lengths.push(arc);
    let j = 1;
    for (let i=0;i<knots;i++) {
      const s = arc.at(-1)*(i/(knots-1));
      while (arc[j]<s) j++;
      const a=line[j-1], b=line[j], t=(s-arc[j-1])/(arc[j]-arc[j-1] || 1);
      coords[k++] = a.x+t*(b.x-a.x);
      coords[k++] = a.y+t*(b.y-a.y);
    }
  }
  const unit = Math.max(right-left,bottom-top)/80;
  if (unit<.01) return;
  for (let i=0;i<coords.length;i++) {
    const center = (i%2 ? top+bottom : left+right)/2;
    coords[i] = (coords[i]-center)/unit - table[model.offset+i]/2;
  }
  return {coords,lengths,unit};
}

// Move all strokes together along the learned directions. Keep the
// existing writer and occurrence draws; no new random numbers are needed.
export function coordinateKana(char,strokes,settings) {
  const model = models.get(char);
  // The fit targets the compressed skeleton only. Trace interpolation has
  // a different covariance and already includes the original vertices.
  if (!model || !settings.coordination || settings.raw) return;
  const gain = Math.min(1,settings.structure/.8,settings.flow/.75,settings.variation/.86);
  if (!gain) return;
  const lines = strokes.slice(0,model.count);
  const data = sample(lines,model);
  if (!data) return;
  const {coords,lengths,unit} = data;
  const delta = new Float64Array(model.size);
  let k = model.offset+model.size;
  for (let row=0;row<rank;row++) {
    const weight = table[k++]/64;
    let projection = 0;
    for (let i=0;i<model.size;i++) projection += table[k+i]*coords[i];
    const scale = weight*projection/(127*127);
    for (let i=0;i<model.size;i++) delta[i] += table[k++]*scale;
  }
  // Limit the correction jointly. A short mark can translate, but it
  // must not fold back on itself even if a take is far from the mean.
  let limit = gain;
  for (let i=0;i<delta.length;i+=2) {
    limit = Math.min(limit,5/Math.max(1e-6,Math.hypot(delta[i],delta[i+1])));
    if (i%(2*knots)) {
      const span = lengths[Math.floor(i/(2*knots))].at(-1)/(knots-1);
      const step = Math.hypot(delta[i]-delta[i-2],delta[i+1]-delta[i-1]);
      limit = Math.min(limit,.38*span/(unit*Math.max(1e-6,step)));
    }
  }
  for (const [index,line] of lines.entries()) {
    const arc = lengths[index];
    for (const [i,p] of line.entries()) {
      const t = arc[i]/arc.at(-1)*(knots-1);
      const j = Math.min(knots-2,Math.floor(t)), u = t-j;
      const pos = 2*(index*knots+j);
      p.x += limit*unit*(delta[pos]+u*(delta[pos+2]-delta[pos]));
      p.y += limit*unit*(delta[pos+1]+u*(delta[pos+3]-delta[pos+1]));
    }
  }
}
