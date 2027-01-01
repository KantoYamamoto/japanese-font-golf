// A lifted pen follows a cubic in the page plane. Only its endpoint velocities
// and travel time affect ink. No control points from the flight are rendered.
export function flight(from, to, dx, tempo) {
  const a = from.at(-1), b = to[0];
  const x = b.x+dx-a.x, y = b.y-a.y;
  const length = Math.hypot(x,y);
  const reach = Math.min(28,length*.3);
  const sx = x*.24 + reach*(.38*Math.cos(a.direction)-.33*Math.cos(b.direction));
  const sy = y*.24 + reach*(.38*Math.sin(a.direction)-.33*Math.sin(b.direction)) - .12*length;
  const ex = x*.25 + reach*.63*Math.cos(b.direction);
  const ey = y*.25 + reach*.63*Math.sin(b.direction) + .09*length;
  const arc = Math.hypot(sx,sy) + Math.hypot(x-sx-ex,y-sy-ey) + Math.hypot(ex,ey);
  const rate = from.mode==='brush' ? 1.4 : from.mode==='quick' ? .62 : 1;
  const ms = rate * (18 + 10*Math.sqrt((length+arc)/2) + (dx ? 32 : 0))/tempo;
  const velocity = (x,y) => {
    const gain = 3 / Math.hypot(ms,2*x,2*y);
    return {x:gain*x, y:gain*y};
  };
  return {out:velocity(sx,sy), into:velocity(ex,ey), ms};
}

export function anticipate(line, velocity, strength, entering) {
  const span = line.at(-1).length;
  const braking = entering ? -.76 : line.ending==='止め' ? .48 : 1;
  const gain = braking*strength*Math.min(5, span*.17);
  for (const p of line) {
    const distance = entering ? p.length : span-p.length;
    const taper = Math.max(0,1-distance/Math.min(span,28));
    p.x += gain*velocity.x*taper**2;
    p.y += gain*velocity.y*taper**2;
  }
}
