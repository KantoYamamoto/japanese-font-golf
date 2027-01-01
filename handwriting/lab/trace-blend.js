import {traces} from './traces.js';
import {characters} from '../model.js';
import {reference} from './rhythm.js';
import {examples} from './variations.js';

// Index the trajectories only when full-trace interpolation is requested.
// No timestamp, device, writer information or original capture ID is stored.
let lookup;
function buildIndex() {
  const bytes = Uint8Array.from(atob(traces),c=>c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  let cursor = 0;
  function word() {
    const v = view.getUint16(cursor,true);
    cursor += 2;
    return v;
  }
  function read() {
    const lines = Array.from({length:bytes[cursor++]},()=>
      Array.from({length:word()},()=>[word()/100,word()/100]));
    const all = lines.flat();
    const x = all.map(p=>p[0]), y = all.map(p=>p[1]);
    const cx = (Math.min(...x)+Math.max(...x))/2, cy = (Math.min(...y)+Math.max(...y))/2;
    const scale = 80/Math.max(Math.max(...x)-Math.min(...x),Math.max(...y)-Math.min(...y));
    for (const line of lines) {
      let s = 0;
      for (const [i,p] of line.entries()) {
        p[0] = (p[0]-cx)*scale;
        p[1] = (p[1]-cy)*scale;
        if (i) s += Math.hypot(p[0]-line[i-1][0],p[1]-line[i-1][1]);
        p.push(s);
      }
      for (const p of line) p[2] /= s;
    }
    return lines;
  }
  const map = new Map();
  for (const c of characters) map.set(c,Array.from({length:bytes[cursor++]},read));
  if (cursor!==bytes.length) throw Error('Invalid stroke data');
  return map;
}

function sample(line,i,t,axis) {
  const p = line[i-1], q = line[i];
  return p[axis]+(q[axis]-p[axis])*(t-p[2])/(q[2]-p[2]);
}

// The union of both knot sequences reproduces either piecewise-linear input
// at weight zero or one. Cubics with collinear controls avoid overshoot.
function blend(a,b,w,rows,gain,center) {
  const indices = rows.map(()=>1);
  const out=[];
  let i=1,j=1;
  for (let t=0; ; t=Math.min(a[i][2],b[j][2])) {
    for (let h=0; h<rows.length; h++) {
      while (rows[h][indices[h]][2]<t) indices[h]++;
    }
    const point = k=>{
      const anchor = sample(a,i,t,k), other = sample(b,j,t,k);
      let mean=0;
      for (let h=0; h<rows.length; h++) mean+=sample(rows[h],indices[h],t,k);
      mean/=rows.length;
      const otherMean = (mean*rows.length-anchor)/(rows.length-1);
      const q = anchor + w*(other-anchor) + center*(otherMean-anchor);
      return 54.5+mean+gain*(q-mean);
    };
    const x = point(0), y = point(1);
    if (out.length) {
      const dx=(x-out.at(-2))/3, dy=(y-out.at(-1))/3;
      out.push(x-2*dx,y-2*dy,x-dx,y-dy);
    }
    out.push(x,y);
    if (t>=1) break;
    if (a[i][2]<=t) i++;
    if (b[j][2]<=t) j++;
  }
  return out;
}

export function blendTraces(char,shape,settings) {
  if (!settings.raw || !shape?.offsets || !settings.flow) return;
  // A discarded trace still changes the sampling points of the guide.
  if (!settings.variation && !(settings.memory && settings.habits)) return;
  lookup ??= buildIndex();
  const rows = lookup.get(char);
  if (!rows) return;
  const {fixed,anchor,other,mix} = examples(char,shape,settings);
  const scale = shape.structure*settings.flow;
  const average = .8*scale*reference;
  const weight = scale*(fixed ? settings.variation : reference)*(.8-.20*mix);
  const center = fixed ? .8*scale*(reference-settings.variation) : 0;
  // Compensate for smoothing at one fixed weight. Changing this gain
  // with the slider would also change the writer's proportions.
  const gain = settings.restore===false ? 1 : 1/Math.hypot(1-average,average);
  // At zero the knot sequence must not depend on a discarded draw.
  const second = weight ? other : anchor;
  return rows[anchor].map((a,k)=>blend(a,rows[second][k],weight,rows.map(r=>r[k]),gain,center));
}
