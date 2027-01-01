import {gripChange} from './pressure.js';

// Movement timings in the 109-unit drawing space are design parameters.

// Invert the cumulative distance of a truncated lognormal speed pulse.
// A short uniform component keeps the inverse finite at the two contacts.
function pulseClock() {
  const n = 128, distance = [0];
  for (let i=1; i<=n; i++) {
    const t = .12+i/n;
    const speed = Math.exp(-.5*(Math.log(t/.46)/.43)**2)/t;
    distance.push(distance.at(-1)+speed+.19);
  }
  let j=1;
  return Float64Array.from({length:n+1},(_,i)=>{
    const d = distance[n]*i/n;
    while (j<n && distance[j]<d) j++;
    return (j-1+(d-distance[j-1])/(distance[j]-distance[j-1]))/n;
  });
}
const clock = pulseClock();

function detectedTurns(line) {
  const end = line.length-1, breaks = [0];
  for (let i=1; i<end; i++) {
    const p = line[i], previous = breaks.at(-1);
    if (p.fold<.12 || p.fold<line[i-1].fold || p.fold<line[i+1].fold ||
        p.length<9 || line[end].length-p.length<9) continue;
    if (p.length-line[previous].length>=12) breaks.push(i);
    else if (previous && p.fold>line[previous].fold) breaks[breaks.length-1] = i;
  }
  breaks.push(end);
  return breaks;
}

// Reuse the planned movement boundaries for timing, without stopping at a
// turn. With no learned segmentation fall back to the strongest local bends.
export function retime(line, strength) {
  if (!strength || line.length<4) return;
  const end = line.length-1, breaks = line.cuts ?? detectedTurns(line);
  for (let k=1; k<breaks.length; k++) {
    const a = line[breaks[k-1]], b = line[breaks[k]];
    const flick = b===line[end] && line.ending!=='止め';
    const blend = strength*(flick ? .47 : .79);
    for (let i=breaks[k-1]+1; i<breaks[k]; i++) {
      const p = line[i], t = (p.length-a.length)/(b.length-a.length)*(clock.length-1);
      const j = Math.min(clock.length-2,Math.floor(t));
      const time = clock[j]+(clock[j+1]-clock[j])*(t-j);
      p.time += blend*(a.time + time*(b.time-a.time) - p.time);
    }
  }
}

function track(line, care) {
  const quick = line.mode === 'quick';
  const limit = quick ? 2.7 : 1.8;
  const omega = .085 + .05*care;
  const maxAccel = quick ? .09 : .055;
  const tip = line.at(-1);
  let {x, y} = line[0], vx = 0, vy = 0;
  let tx = x, ty = y;
  let dx = 0, dy = 0;
  for (let i = 1; i < line.length; i++) {
    const p = line[i];
    const dt = p.time - line[i-1].time;
    if (dt > 256) {
      // After a long pause, the hand has settled.
      x = p.x;
      y = p.y;
      vx = vy = 0;
    } else if (dt > 0) {
      const ux = (p.x-tx)/dt, uy = (p.y-ty)/dt;
      // Damped spring following a moving target. Anticipate most of its
      // velocity to avoid excessive lag along a long straight line.
      const steps = Math.ceil(dt/2), h = dt/steps;
      for (let j = 0; j < steps; j++) {
        const ax = omega**2*(tx + j*h*ux - x) + 1.7*omega*(.88*ux - vx);
        const ay = omega**2*(ty + j*h*uy - y) + 1.7*omega*(.88*uy - vy);
        const kick = h * maxAccel / Math.max(maxAccel, Math.hypot(ax, ay));
        vx += kick*ax;
        vy += kick*ay;
        x += h*vx;
        y += h*vy;
      }
    }
    const step = Math.hypot(p.x-tx, p.y-ty);
    tx = p.x;
    ty = p.y;
    // Blend back into the planned path at corners and at both contacts.
    // Keep the original length parameter for the animation and pen lifts.
    const exit = Math.hypot(tip.x-tx, tip.y-ty);
    const end = Math.min(1, p.length/7, exit/7);
    const f = end * (1 - .8*(p.fold || 0)) * limit / Math.hypot(limit, x-tx, y-ty);
    // Tiny samples near a fold can otherwise turn back on themselves.
    const sx = (x-tx)*f - dx, sy = (y-ty)*f - dy;
    const blend = Math.min(1, .42*step / Math.max(1e-9, Math.hypot(sx, sy)));
    // Reserve enough distance to arrive at the exact planned exit.
    const remaining = .42*exit;
    const norm = Math.hypot(dx, dy);
    if (norm > remaining) {
      dx *= remaining/norm;
      dy *= remaining/norm;
    } else {
      dx += sx*blend;
      dy += sy*blend;
    }
    p.x += dx;
    p.y += dy;
  }
}

function press(line, pressure, phase, variation, elasticity, pressureMotion) {
  const brush = line.mode === 'brush';
  const total = line.at(-1).length;
  const lift = line.ending === 'はね' || line.ending?.endsWith('払い');
  let contact, previous;
  for (const [i,p] of line.entries()) {
    // Grip is a separate command along the planned stroke, independent of speed.
    const t = p.length / (total || 1);
    const prior = .11*Math.sin(phase + 4*t) + .04*Math.cos(phase + 9*t);
    const change = pressureMotion ? prior+pressureMotion*(gripChange(t,phase)-prior) : prior;
    const grip = 1 + variation*change;
    const load = Math.max(.01, p.r * pressure * grip);
    const dt = i ? p.time - line[i-1].time : 0;
    if (elasticity && dt > 0) {
      // Integrate a first-order response to a linearly changing load.
      // A soft tip springs back more slowly than it spreads.
      const tau = (brush ? 8 : 2) * (load < contact ? 2 : 1);
      const decay = Math.exp(-dt/tau);
      contact = load + (contact-previous)*decay + (previous-load)*(1-decay)*tau/dt;
    } else {
      contact = load;
    }
    previous = load;
    // Preserve a sharp lift even if the tip is still deformed.
    const mix = lift ? Math.min(1, (total-p.length)/5) : 1;
    const bound = .28*load;
    p.r = load + mix*bound*Math.tanh((contact-load)/bound);
  }
}

// Mutate one traced stroke. The caller controls the gaps between strokes.
export function follow(line, {
  pressure=1, tempo=1, phase=0, variation=0, care=.56, inertia=true, elasticity=true, pressureMotion=0,
}={}) {
  if (!line.length) return;
  if (!(tempo > 0 && Number.isFinite(tempo))) throw RangeError('Invalid tempo');
  for (const p of line) p.time /= tempo;
  if (inertia) track(line, care);
  press(line, pressure, phase, variation, elasticity, pressureMotion);
}
