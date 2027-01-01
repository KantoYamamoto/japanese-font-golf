// Work in the 109-unit design square. A contact is an intended crossing or
// join on the nominal paths, even when a slip has left an actual gap there.
const reach = 3;
const cell = v => Math.floor(v / reach);
const key = (x, y) => x + 256*y;

function tangent(line, i) {
  if (line[i].direction != null) return line[i].direction;
  const a = line[Math.max(0,i-1)], b = line[Math.min(line.length-1,i+1)];
  return Math.atan2(b.y-a.y,b.x-a.x);
}

function contacts(targets, index) {
  // Index just the next stroke. Look up nearby samples of it as we walk
  // the earlier strokes in writing order, keeping one match per encounter.
  const line = targets[index], cells = new Map();
  for (const [i,p] of line.entries()) {
    const cx = cell(p.x), cy = cell(p.y);
    for (let x = cx-1; x <= cx+1; x++) for (let y = cy-1; y <= cy+1; y++) {
      const id = key(x,y);
      if (!cells.has(id)) cells.set(id, []);
      cells.get(id).push(i);
    }
  }
  const matches = [];
  for (let stroke = 0; stroke < index; stroke++) {
    let best, last = -Infinity;
    for (const [j,q] of targets[stroke].entries()) {
      const nearby = cells.get(key(cell(q.x),cell(q.y)));
      if (!nearby) continue;
      for (const i of nearby) {
        const p = line[i];
        const d2 = (p.x-q.x)**2 + (p.y-q.y)**2;
        if (d2 >= reach**2) continue;
        // Close parallel strokes in dense kanji need their white space.
        if (d2 > 1 && Math.abs(Math.sin(tangent(line,i)-tangent(targets[stroke],j))) < .3) continue;
        if (q.length-last > 7) {
          best = {stroke, d2:Infinity};
          matches.push(best);
        }
        last = q.length;
        if (d2 < best.d2) Object.assign(best, {i, j, d2});
      }
    }
  }
  return matches;
}

// Called before following stroke index. Measure the difference between the
// two displacements, preserving the designed offset at each join. A shared
// shift of the whole glyph needs no correction.
export function correct(targets, written, index, care = .56) {
  if (!index) return;
  const anchors = contacts(targets, index).map(({stroke, i, j, d2}) => {
    const p = targets[index][i], next = written[index][i];
    const q = targets[stroke][j], ink = written[stroke][j];
    const dx = (ink.x-q.x) - (next.x-p.x);
    const dy = (ink.y-q.y) - (next.y-p.y);
    const limit = 3 / Math.max(3, Math.hypot(dx,dy));
    return {length:p.length, dx:dx*limit, dy:dy*limit, weight:1-d2/reach**2};
  });
  if (!anchors.length) return;
  // Following the anchor more closely than the distant tip changes the
  // reach of a sweep. The original path retains a vote even at a junction.
  for (const p of written[index]) {
    let dx = 0, dy = 0, total = .3;
    for (const a of anchors) {
      const weight = a.weight * Math.exp(-.5*((p.length-a.length)/19)**2);
      dx += weight*a.dx;
      dy += weight*a.dy;
      total += weight;
    }
    const gain = (.54 + .41*care) / total;
    p.x += gain*dx;
    p.y += gain*dy;
  }
}
