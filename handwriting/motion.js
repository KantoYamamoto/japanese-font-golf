// Time is measured along the sampled path, in milliseconds. These are
// drawing rules, independent of the model used to choose the centerline.
import {penProfile, upturn} from './endings.js';

const pace = {
  pen:   {start:92, step:2.15, pause:55, gap:145},
  brush: {start:133, step:3.5, pause:88, gap:204},
  quick: {start:48, step:1.23, pause:24, gap:76},
};

// Compare tangent directions over a fixed distance. KanjiVG uses the same
// stroke class for the sharp fold in 山 and the gradual curve in 七.
function turns(line) {
  let a = 0, b = 0;
  for (let i = 0; i < line.length; i++) {
    const p = line[i];
    while (a < i && line[a+1].length <= p.length-5) a++;
    while (b < line.length-1 && line[b].length < p.length+5) b++;
    const back = line[a], front = line[b];
    const incoming = Math.atan2(p.y-back.y, p.x-back.x);
    const outgoing = Math.atan2(front.y-p.y, front.x-p.x);
    const span = Math.min(p.length-back.length, front.length-p.length);
    const turn = Math.min(1, span/4) * (1 - Math.cos(outgoing-incoming));
    p.fold = Math.min(1, Math.max(0, (turn-.37)*2.4));
    p.bend = Math.min(1, turn*2.6);
    p.direction = Math.atan2(front.y-back.y, front.x-back.x);
    // In rapid writing the nib takes a shorter route around a corner.
    if (line.mode === 'quick' && span > 0) {
      const t = (p.length-back.length)/(front.length-back.length);
      const ease = p.bend * .52;
      p.smoothX = ease*(back.x + t*(front.x-back.x) - p.x);
      p.smoothY = ease*(back.y + t*(front.y-back.y) - p.y);
    }
  }
}

// Give a lifted tip clearance from the broad vertical stroke. Stretch
// only the existing return, without drawing a second, artificial hook.
function extendHook(line) {
  const tail = upturn(line);
  if (tail < 3) return;
  const tip = line.at(-1);
  const bottom = line.find(p => p.length >= tip.length-tail-.01);
  const extra = Math.min(5.8, tail*.68, tip.length*.095);
  const dx = (tip.x-bottom.x)*extra/tail;
  const dy = (tip.y-bottom.y)*extra/tail;
  for (const p of line) {
    if (p.length <= bottom.length) continue;
    const u = (p.length-bottom.length)/tail;
    p.x += dx*u**1.25;
    p.y += dy*u**1.25;
  }
}

// The distance parameter is shared by all three modes. Pressure determines
// the width, while the time spent near each sample drives the animation.
export function trace(line, {mode, care, weight, phase, drift}) {
  line.mode = mode;
  if (mode === 'brush' && line.ending === 'はね') extendHook(line);
  turns(line);
  const {start, step, pause, gap} = pace[mode];
  const total = line.at(-1).length;
  const profile = penProfile(line.ending, line, care);
  const stop = line.ending === '止め', dot = line.ending === '点', hook = line.ending === 'はね';
  const brush = mode === 'brush', quick = mode === 'quick';
  const rate = (start/total + step) * (.85 + .27*care);
  let previousRate = 0;
  for (const [i,p] of line.entries()) {
    const t = p.length/total;
    const entry = (1-t)**6;
    const lift = profile(t);
    const press = hook ? Math.max(0, lift-1)*4 : 0;
    const fold = hook && total-p.length < 12 ? 0 : p.fold;
    const angle = p.direction;
    const pulse = drift*.067*Math.cos(p.length/13 + phase);
    let load;
    if (brush) {
      // Enter from the upper left. A horizontal stroke rides on the tip,
      // a vertical stroke uses more of the belly of the brush.
      const vertical = Math.sin(angle)**2;
      const nib = .70 + .33*vertical + .055*Math.sin(2*angle);
      const shoulder = .29*entry + (stop ? .24*t**8 : 0);
      load = (nib + shoulder + .31*fold + .10*press + pulse) * lift;
      if (dot) load *= .33 + .83*Math.sin(t*1.68);
      if (hook) load *= 1 - .12*press;
      if (line.ending === '右払い') load *= .49 + .82*t;
      if (line.ending === '左払い') load *= 1.02 - .25*t;
    } else if (quick) {
      p.x += p.smoothX || 0;
      p.y += p.smoothY || 0;
      load = (.87 + .18*Math.sin(angle) + pulse + .17*p.bend)
        * (1 - .4*entry) * lift * (stop ? 1 - .49*t**4 : 1);
    } else {
      load = (.94 + .063*Math.sin(angle) + pulse + .08*fold)
        * (1 - .21*entry) * lift;
    }
    p.r = Math.max(.035, weight * load);
    // Dwell at a fold or before releasing a hook. Smooth turns only slow
    // slightly. Accelerate into a sweep as its contact area decreases.
    const dwell = .55*entry + .24*p.bend + 1.8*fold + 2*press + (stop ? 1.3*t**6 : 0);
    const timePerUnit = rate * (1 + dwell*(quick ? .27 : brush ? 1.16 : .72))
      * (stop || dot ? 1 : .56 + .44*Math.min(1,lift));
    const prev = line[i-1];
    p.time = prev ? prev.time + (p.length-prev.length)*(timePerUnit+previousRate)/2 : 0;
    previousRate = timePerUnit;
  }
  line.pause = pause * (stop ? 1.5 : 1);
  line.gap = gap;
}

export function distanceAt(line, elapsed) {
  if (elapsed <= 0) return 0;
  const end = line.at(-1);
  if (elapsed >= end.time) return end.length;
  const i = line.findIndex(p => p.time >= elapsed);
  const a = line[i-1], b = line[i];
  return a.length + (b.length-a.length)*(elapsed-a.time)/(b.time-a.time);
}
