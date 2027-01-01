import {noise,reference,seedAt} from './rhythm.js';

// Work along the bars (u) and across the gaps (v). A folded stroke
// can contribute both the top and the right edge of a box.
function runs(lines,u,v) {
  const bars = [];
  for (const line of lines) {
    let first = line[0];
    for (let i=1; i<=line.length; i++) {
      const p = line[i-1], q = line[i];
      if (q && q[u]>p[u] && Math.abs(q[v]-p[v])<.38*(q[u]-p[u])) continue;
      const span = p[u]-first[u];
      if (span>=17) bars.push({lo:first[u],hi:p[u],span,pivot:(p[u]+first[u])/2,
        mid:(first[v]+p[v])/2,slope:(p[v]-first[v])/span});
      first = q;
    }
  }
  return bars;
}

// Offset the whole row, including crossing strokes. Interpolate between
// rows to preserve shared corners. A single isolated bar has no partner.
function vary(lines,u,v,style,fresh,strength) {
  const bars = runs(lines,u,v);
  if (bars.length<2) return;
  const mean = bars.reduce((s,b)=>s+b.slope,0)/bars.length;
  for (const b of bars) b.level = b.mid - mean*(b.pivot-54);
  const rows = [];
  for (const a of bars.sort((a,b)=>a.level-b.level)) {
    if (rows.length && a.level-rows.at(-1).level<5) continue;
    if (bars.some(b=>{
      const overlap = Math.min(a.hi,b.hi)-Math.max(a.lo,b.lo);
      const gap = Math.abs(a.level-b.level);
      return gap>=6 && gap<63 && Math.abs(a.slope-b.slope)<.18 &&
        overlap>.5*Math.min(a.span,b.span);
    })) rows.push(a);
  }
  if (rows.length<2) return;
  const opening = .7*style()+.75*fresh();
  const bias = .62*style()+.78*fresh();
  for (const [i,a] of rows.entries()) {
    const above = i ? a.level-rows[i-1].level : Infinity;
    const below = i+1<rows.length ? rows[i+1].level-a.level : Infinity;
    const order = 2*i/(rows.length-1)-1;
    const gap = Math.min(above,below);
    a.limit = Math.min(5.8,.22*gap);
    a.shift = strength*(2.3*fresh()+4.5*(1-order*order)*bias);
    // The same miss at the end of a short bar subtends a larger angle.
    // With little white space a long bar can only rotate a small amount.
    const room = Math.min(1.8,55/a.span,3.7*gap/a.span);
    a.turn = strength*room*(.045*order*opening+.046*fresh());
    const reach = Math.abs(a.shift)+Math.abs(a.turn)*a.span/2;
    const scale = Math.min(1,a.limit/(reach || 1));
    a.shift *= scale;
    a.turn *= scale;
  }
  function displacement(a,x) {
    return Math.max(-a.limit,Math.min(a.limit,a.shift+(x-a.pivot)*a.turn));
  }
  for (const line of lines) for (const p of line) {
    const x = p[u], level = p[v]-mean*(x-54);
    let j=1;
    while (j<rows.length-1 && rows[j].level<level) j++;
    const a = rows[j-1], b = rows[j];
    const t = Math.max(0,Math.min(1,(level-a.level)/(b.level-a.level)));
    p[v] += (1-t)*displacement(a,x)+t*displacement(b,x);
  }
}

export function varyParallel(lines,key,settings) {
  const {parallel,flow,variation,care,mode,seed,habits} = settings;
  const strength = parallel*flow*(.40+1.75*(1-care))*(mode==='quick' ? 1.15 : 1);
  if (!strength || lines.length<2) return;
  function stream(id,stable=false) {
    const fixed = stable && habits;
    const random = noise(seedAt(fixed ? seed : key,id));
    return ()=>(fixed ? reference : variation)*random();
  }
  vary(lines,'x','y',stream(919,true),stream(920),strength);
  vary(lines,'y','x',stream(921,true),stream(922),strength*.72);
}
