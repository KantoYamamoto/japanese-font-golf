import {traces} from './traces.js';
import {characters} from '../model.js';
import {seedAt,noise} from './rhythm.js';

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
function blend(a,b,w,reference,gain) {
  const indices = reference?.map(()=>1);
  const out=[];
  let i=1,j=1;
  for (let t=0; ; t=Math.min(a[i][2],b[j][2])) {
    if (reference) for (let h=0; h<reference.length; h++) {
      while (reference[h][indices[h]][2]<t) indices[h]++;
    }
    const point = k=>{
      const q=(1-w)*sample(a,i,t,k)+w*sample(b,j,t,k);
      if (!reference) return 54.5+q;
      let mean=0;
      for (let h=0; h<reference.length; h++) mean+=sample(reference[h],indices[h],t,k);
      mean/=reference.length;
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
  lookup ??= buildIndex();
  const rows = lookup.get(char);
  if (!rows) return;
  const random = noise(seedAt(shape.key,702));
  const writer = settings.memory && settings.habits ? seedAt(settings.seed,char.codePointAt(0)+710) : seedAt(shape.key,711);
  const anchor = writer%rows.length;
  const other = (anchor+1+Math.floor((1+random())*.5*(rows.length-1)))%rows.length;
  const weight = shape.amount*settings.flow*(.8-.20*random());
  // Weighted means shrink variation. Approximate the inverse shrinkage
  // around the character mean. Finite samples are not independent draws.
  const gain = settings.restore===false ? 1 : 1/Math.hypot(1-weight,weight);
  return rows[anchor].map((a,k)=>blend(a,rows[other][k],weight,
    gain===1 ? null : rows.map(r=>r[k]),gain));
}
