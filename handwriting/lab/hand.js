import {aim} from './aim.js';
import {follow,retime} from './dynamics.js';
import {correct} from './correction.js';
import {anticipate, flight} from './flight.js';
import {measure} from './skeleton.js';
import {noise, reference, seedAt} from './rhythm.js';
import {allowSlip} from './slips.js';
import {shapeGesture} from './gestures.js';

// Pressure here follows the stroke's intent, independent of the speed plan.
function command(line, settings, density, phase, rhythm) {
  const {mode, pressure, variation} = settings;
  const brush = mode==='brush', quick = mode==='quick';
  const tip = line.ending;
  const stop = tip==='止め', dot = tip==='点', hook = tip==='はね';
  const width = density * (brush ? 2.55+4.45*pressure : quick ? 1.35+2.87*pressure : 1+2.75*pressure);
  const span = line.at(-1).length;
  let heel = line.at(-1);
  if (hook) for (const p of line) if (span-p.length < 17 && p.y > heel.y) heel = p;
  const hookLength = Math.max(4,span-heel.length);
  const duration = (quick ? 43+span*1.12 : brush ? 105+span*3.08 : 78+span*1.97);
  const flow = rhythm?.flow || 0;
  const impulse = rhythm ? .46*rhythm.release + .32*rhythm.drive + .22*variation/reference*Math.sin(phase) : 0;
  // A hard point leaves most of a long kana stroke at full width. Changing
  // the lift onset preserves the writer's release while allowing a short flick.
  const release = flow*((brush ? 1.7 : quick ? 3.1 : 5.8) - 1.6*impulse);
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
    else if (tip==='右払い') finish = (.67+.75*t)*(1-.96*t**(6-2*flow*impulse));
    else finish = 1-.96*t**(tip==='左払い' ? 2.05+.32*release : 2.85+release);
    const load = brush ? .72+.31*angle*angle+.24*entry+.23*corner
      : quick ? .91+.12*angle-.41*entry : .96+.04*angle-.17*entry+.08*corner;
    const touch = 1+flow*(.11*impulse*(exit-entry)+.06*corner-.055*entry);
    p.r = Math.max(.03,width*load*finish*touch);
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
    // Travel between two strokes of one letter belongs to its basic
    // form. An adjacent letter only perturbs the exit and next landing.
    const within = reference*.86*state.ease*density;
    const between = .5*state.amount*state.ease*density;
    const next = items[i+1];
    const connects = next && next.row===item.row && next.index===item.index+1 && !item.rest;
    for (const [k,target] of targets.entries()) {
      const line = target.map(p=>({...p}));
      Object.assign(line, {mode, ending:target.ending, kana:target.kana});
      lines.push(line);
      const random = noise(seedAt(seed, k+85));
      shapeGesture(line,char,k,seed,settings);
      aim(line,targets,k,seed,settings,char);
      if (slip && char==='木' && !k) for (const p of line) { p.x += 3; p.y += 2; }
      if (arrival) anticipate(line, arrival, k ? within : between, true);
      const last = k===targets.length-1;
      const dest = last ? (connects && next.targets[0]) : targets[k+1];
      const path = air && dest && flight(line, dest, last ? next.inkX-item.inkX : 0, state.tempo);
      if (path) anticipate(line, path.out, last ? between : within, false);
      if (correction) correct(targets,lines,k,care);
      measure(line);
      command(line,settings,density,Math.PI*random(),state.rhythm);
      if (settings.pulse && state.rhythm) retime(line,state.rhythm.flow);
      follow(line,{
        pressure:state.pressure, tempo:state.tempo, phase:Math.PI*random(),
        variation:state.amount, inertia, elasticity,
        pressureMotion:settings.pressureMotion ? state.rhythm?.flow ?? 0 : 0,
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
