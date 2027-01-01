const num = x => Math.round(x*100)/100;
const xy = (x,y) => num(x)+' '+num(y);
const pos = p => xy(p.x,p.y);

// Interpolate the sample under the nib without exposing the next bend.
function visible(line, elapsed) {
  const points = [];
  for (let p of line) {
    const a = points.at(-1);
    if (p.time > elapsed) {
      if (!a || a.time >= elapsed) break;
      const t = (elapsed-a.time)/(p.time-a.time);
      p = {x:a.x+t*(p.x-a.x), y:a.y+t*(p.y-a.y), r:a.r+t*(p.r-a.r),
        length:a.length+t*(p.length-a.length), time:elapsed};
    }
    // Fewer spline knots on gentle runs. Preserve corners and pressure spikes.
    const b = points.at(-2);
    if (b && p.length > b.length && p.length-b.length < 4.5 && a.fold < .1) {
      const t = (a.length-b.length)/(p.length-b.length);
      if (Math.hypot(a.x-b.x-t*(p.x-b.x),a.y-b.y-t*(p.y-b.y),a.r-b.r-t*(p.r-b.r)) < .09) points.pop();
    }
    if (p.x === points.at(-1)?.x && p.y === points.at(-1).y) points.pop();
    points.push(p);
    if (p.time >= elapsed) break;
  }
  return points;
}

function unit(a,b) {
  const x = b.x-a.x, y = b.y-a.y, d = Math.hypot(x,y);
  return {x:x/d, y:y/d, d};
}

// Interpolating cubic spline. SVG reflects each control point at the join.
function rail(side) {
  if (side.length === 2) return 'L'+pos(side[1]);
  let path = 'C'+pos(side[0])+' ';
  for (let i=1; i<side.length; i++) {
    const a = side[i-1], b = side[i], c = side[i+1] || b;
    if (i>1) path += 'S';
    path += xy(b.x-(c.x-a.x)/6,b.y-(c.y-a.y)/6)+' '+pos(b);
  }
  return path;
}

// At a brush landing and a full stop, one shoulder extends farther along
// the paper's diagonal. Half turns inside a stroke always use round caps.
function cap(p, v, sign, end, brush) {
  if (!p.r) return '';
  if (!brush) return 'A'+num(p.r)+' '+num(p.r)+' 0 0 1 '+pos(end);
  const x = sign*p.r*v.x, y = sign*p.r*v.y;
  const bias = .55*(v.y-v.x);
  return 'C'+xy(p.x+y+x*(.85+bias),p.y-x+y*(.85+bias))+' '+
    xy(end.x+x*(.85-bias),end.y+y*(.85-bias))+' '+pos(end);
}

// Build clockwise ribbons. Where the inner edge would fold back on itself,
// start another ribbon under the same contact disk. Their overlapping ink
// adds under nonzero fill, including at a hook or a self-crossing.
export function ink(line, elapsed = Infinity) {
  if (elapsed <= 0 || !line.length) return '';
  const points = visible(line,elapsed);
  if (!points.length) return '';
  const tip = points.at(-1), brush = line.mode === 'brush';
  if (points.length === 1) {
    const {x,y,r} = tip, arc = 'A'+num(r)+' '+num(r)+' 0 0 1 ';
    return 'M'+xy(x-r,y)+arc+xy(x+r,y)+arc+xy(x-r,y)+'Z';
  }
  const done = elapsed >= line.at(-1).time;
  // A very short brush flick (the first stroke of う) is a single dab.
  if (brush && line.ending === 'はね' && line.at(-1).length < 2*line[0].r &&
      (tip.x !== line[0].x || tip.y !== line[0].y)) {
    const r = .73*line[0].r;
    points.splice(0,points.length,{...line[0],r},{...tip,r:.83*r});
  } else if (done && (line.ending === 'はね' || line.ending?.endsWith('払い'))) {
    points[points.length-1] = {...tip,r:0};
  }
  let path = '', start = points[0], first = unit(start,points[1]), v = first;
  const top = [], bottom = [];
  function add(p,u) {
    top.push({x:p.x+p.r*u.y, y:p.y-p.r*u.x});
    bottom.push({x:p.x-p.r*u.y, y:p.y+p.r*u.x});
  }
  add(start,v);
  for (let i=1; i<points.length; i++) {
    const p = points[i], next = points[i+1] && unit(p,points[i+1]);
    if (next) {
      const dot = v.x*next.x+v.y*next.y;
      const inset = p.r*Math.sqrt(Math.max(0,(1-dot)/2));
      if (dot > .55 && inset < .8*Math.min(v.d,next.d)) {
        add(p,unit({x:-v.x,y:-v.y},next));
        v = next;
        continue;
      }
    }
    add(p,v);
    const stop = brush && !next && done && line.ending === '止め';
    path += 'M'+pos(top[0])+rail(top)+cap(p,v,1,bottom.at(-1),stop)+
      rail(bottom.reverse())+cap(start,first,-1,top[0],brush && start === points[0])+'Z';
    if (!next) break;
    top.length = bottom.length = 0;
    start = p;
    first = v = next;
    add(p,v);
  }
  return path;
}
