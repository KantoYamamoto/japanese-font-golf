import {localSpread} from './repeats.js';
import {follow} from './dynamics.js';
import {correct} from './correction.js';
import {anticipate, flight} from './flight.js';
import {measure} from './skeleton.js';
import {noise, seedAt} from './rhythm.js';
import {allowSlip} from './slips.js';

function spread(t) {
  const k = Math.min(3,Math.floor(4*t));
  return localSpread[k] + (4*t-k)*(localSpread[k+1]-localSpread[k]);
}

function deviations(line, scale, random) {
  const dx = random(), dy = random(), tilt = random();
  const phase = random()*Math.PI;
  const span = line.at(-1).length;
  for (const p of line) {
    const t = p.length/span;
    const wave = .63*Math.sin(phase+p.length/17) + .95*tilt*(t-.5);
    const normal = wave*(line.kana ? spread(t) : 1);
    p.x += scale*(dx-normal*Math.sin(p.direction));
    p.y += scale*(dy+normal*Math.cos(p.direction));
  }
}

// Vary the point of contact without translating the rest of the stroke.
// A new stream keeps the grip, timing commands and other strokes reproducible.
function placeTip(line, targets, index, seed, strength) {
  if (!strength) return;
  const target = targets[index], start = target[0], end = target.at(-1);
  const turn = target.find(p => p.fold > .5);
  const reach = Math.min(20, .42*end.length, turn?.length ?? Infinity);
  // Limit motion at joins and where a closed loop meets its own start.
  let near = Math.hypot(start.x-end.x, start.y-end.y);
  for (const other of targets) {
    if (other === target) continue;
    for (const p of other) {
      const x = p.x-start.x, y = p.y-start.y;
      if (Math.abs(x)<7 && Math.abs(y)<7) near = Math.min(near,Math.hypot(x,y));
    }
  }
  const room = Math.min(1,.18+.82*near/7) * (line.ending==='点' ? .45 : 1);
  const radius = strength*room*.14*reach;
  const random = noise(seedAt(seed, 180+index));
  // Pooled kana starts spread about 1.2 times more along the stroke.
  const along = 1.2*(random()+random())/2, across = (random()+random())/2;
  const c = Math.cos(start.direction), s = Math.sin(start.direction);
  for (const p of line) {
    if (p.length >= reach) break;
    const t = p.length/reach;
    const shift = radius*(1-t)**2*(1+2*t);
    p.x += shift*(along*c-across*s);
    p.y += shift*(along*s+across*c);
  }
}

// Pressure here follows the stroke's intent, independent of the speed plan.
function command(line, settings, density, phase) {
  const {mode, pressure, care, variation} = settings;
  const brush = mode==='brush', quick = mode==='quick';
  const tip = line.ending;
  const stop = tip==='止め', dot = tip==='点', hook = tip==='はね';
  const width = density * (brush ? 2.55+4.45*pressure : quick ? 1.35+2.87*pressure : 1+2.75*pressure);
  const span = line.at(-1).length;
  let heel = line.at(-1);
  if (hook) for (const p of line) if (span-p.length < 17 && p.y > heel.y) heel = p;
  const hookLength = Math.max(4,span-heel.length);
  const duration = (quick ? 43+span*1.12 : brush ? 105+span*3.08 : 78+span*1.97) * (.85+.32*care);
  for (let i=0; i<line.length; i++) {
    const p = line[i], t = p.length/span;
    const entry = (1-t)**6, exit = t**6;
    const corner = p.fold;
    const angle = Math.sin(p.direction);
    let finish = 1;
    if (hook) {
      const left = (span-p.length)/hookLength;
      finish = (.04+.96*Math.min(1,left)**.78)*(1+.21*Math.exp(-5*(left-1)**2));
    } else if (dot) finish = .58+.52*Math.sin(t*1.96);
    else if (stop) finish = 1 + exit*(brush ? .20 : quick ? -.33 : .09);
    else if (tip==='右払い') finish = (.67+.75*t)*(1-.96*t**6);
    else finish = 1-.96*t**(tip==='左払い' ? 2.05 : 2.85);
    const load = brush ? .72+.31*angle*angle+.24*entry+.23*corner
      : quick ? .91+.12*angle-.41*entry : .96+.04*angle-.17*entry+.08*corner;
    p.r = Math.max(.03,width*load*finish);
    const dwell = 1 + .5*entry + 1.6*corner + (stop ? .88 : -.35)*exit;
    const pulse = 1 + .12*variation*Math.cos(phase+5*t);
    p.time = i ? line[i-1].time + (p.length-line[i-1].length)/span*duration*dwell*pulse : 0;
  }
}

function fit(lines, advance, brush) {
  let l=Infinity, r=-Infinity, top=Infinity, bottom=-Infinity;
  for (const line of lines) for (const p of line) {
    const extra = p.r*(brush ? 1.45 : 1.1);
    l=Math.min(l,p.x-extra);
    r=Math.max(r,p.x+extra);
    top=Math.min(top,p.y-extra);
    bottom=Math.max(bottom,p.y+extra);
  }
  const scale = Math.min(1,(advance-2)/(r-l),116/(bottom-top));
  const dx = Math.max(1-l*scale,Math.min(0,advance-1-r*scale));
  const dy = Math.max(-3-top*scale,Math.min(0,113-bottom*scale));
  for (const line of lines) for (const p of line) {
    p.x = p.x*scale+dx;
    p.y = p.y*scale+dy;
    p.r *= scale;
  }
}

// Finish each stroke before measuring how much it missed a planned junction.
export function execute(items, settings) {
  const {care, mode, air, correction, inertia, elasticity, slip} = settings;
  let arrival;
  for (const [i,item] of items.entries()) {
    const {targets, state, advance, char, seed} = item;
    const lines = item.lines = [];
    const density = Math.min(1,Math.sqrt(6.2/targets.length));
    const strength = state.amount*state.ease*density;
    const next = items[i+1];
    const connects = next && next.row===item.row && next.index===item.index+1 && !item.rest;
    for (const [k,target] of targets.entries()) {
      const line = target.map(p=>({...p}));
      Object.assign(line, {mode, ending:target.ending, kana:target.kana});
      lines.push(line);
      const random = noise(seedAt(seed, k+85));
      deviations(line, strength*(line.kana ? 1.23 : .86), random);
      if (slip && char==='木' && !k) for (const p of line) { p.x += 3; p.y += 2; }
      if (arrival) anticipate(line, arrival, strength, true);
      const last = k===targets.length-1;
      const dest = last ? (connects && next.targets[0]) : targets[k+1];
      const path = air && dest && flight(line, dest, last ? next.inkX-item.inkX : 0, state.tempo);
      if (path) anticipate(line, path.out, strength, false);
      if (correction) correct(targets,lines,k,care);
      placeTip(line,targets,k,seed,strength*settings.landing);
      measure(line);
      command(line,settings,density,Math.PI*random());
      follow(line,{
        pressure:state.pressure, tempo:state.tempo, phase:Math.PI*random(),
        variation:state.amount, care, inertia, elasticity,
      });
      const gap = (last ? 142 : 62)/(state.ease*state.tempo);
      line.wait = (path ? path.ms : gap) + (last ? item.rest : 0);
      arrival = path?.into;
    }
    if (settings.mistakes && (!settings.showSlip || i===0)) {
      item.mistake = allowSlip(item,settings);
    }
    fit(lines,advance,mode==='brush');
    delete item.targets;
  }
}
