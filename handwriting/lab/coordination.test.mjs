import assert from 'node:assert/strict';
import test from 'node:test';
import {plan} from './plan.js';
import {coordinateKana} from './coordination.js';
import {characters} from '../model.js';

const draw = (text,options={})=>plan(text,options).items.map(i=>i.lines);
const xy = lines=>lines.map(line=>line.map(({x,y})=>[x,y]));

test('the whole-kana fit preserves the selected writer and pen-down count',()=>{
  const one = draw('あていがゃ');
  assert.deepEqual(one,draw('あていがゃ'));
  const old = draw('あていがゃ',{coordination:false});
  const next = draw('あていがゃ',{take:2});
  for (const [i,lines] of one.entries()) {
    assert.equal(lines.length,old[i].length);
    assert.notDeepEqual(xy(lines),xy(old[i]));
    assert.notDeepEqual(xy(lines),xy(next[i]));
  }
  const accent = structuredClone(one[3]);
  coordinateKana('か',accent,{coordination:true,flow:1,structure:1,variation:1});
  assert.deepEqual(accent.slice(-2),one[3].slice(-2));
});

test('only the compressed kana mode uses the extra shape correction',()=>{
  for (const settings of [{raw:true},{structure:0},{flow:0}]) {
    assert.deepEqual(draw('あてい',settings),draw('あてい',{...settings,coordination:false}));
  }
  const prior = {coordination:false,pressureMotion:false};
  assert.deepEqual(draw('あてい',{flow:0}),draw('あてい',{flow:0,...prior}));
  // Calibration now applies to the writer's base shape too.
  const fixed = draw('あてい',{variation:0});
  assert.notDeepEqual(fixed,draw('あてい',{variation:0,...prior}));
  assert.deepEqual(fixed,draw('あてい',{variation:0,take:2}));
});

test('grip changes the width inside a stroke without resampling the path',()=>{
  const glyph = p=>draw('て',{pressureMotion:p,air:false})[0][0];
  const a = glyph(false), b = glyph(true);
  const trajectory = line=>line.map(({x,y,time})=>[x,y,time]);
  assert.deepEqual(trajectory(a),trajectory(b));
  assert.ok(a.some(({r},i)=>Math.abs(r-b[i].r)>.02));
});

test('repeating a writer retains more of the shape than changing writers',()=>{
  const normalized = lines=>{
    const points = lines.flatMap(line=>[line[0],line[Math.floor(line.length/2)],line.at(-1)]);
    const x = points.map(p=>p.x), y = points.map(p=>p.y);
    const scale = Math.max(Math.max(...x)-Math.min(...x),Math.max(...y)-Math.min(...y));
    return points.flatMap(p=>[(p.x-Math.min(...x))/scale,(p.y-Math.min(...y))/scale]);
  };
  const gap = (a,b)=>a.reduce((sum,x,i)=>sum+(x-b[i])**2,0);
  let same=0, different=0;
  for (let seed=1;seed<=8;seed++) {
    const first = draw(characters,{seed}).map(normalized);
    const next = draw(characters,{seed,take:2}).map(normalized);
    const other = draw(characters,{seed:seed+1,take:2}).map(normalized);
    for (const [i,a] of first.entries()) {
      same += gap(a,next[i]);
      different += gap(a,other[i]);
    }
  }
  assert.ok(same>0 && same<different);
});
