import assert from 'node:assert/strict';
import test from 'node:test';
import {aim} from './aim.js';
import {measure} from './skeleton.js';
import {strokeProfile} from './stroke-profile.js';

const bar = Array.from({length:31},(_,i)=>({x:20+2*i,y:44}));
measure(bar);

test('a less precise aim changes landing, angle and length while a straight bar stays straight', () => {
  function errors(care) {
    const totals = [0,0,0];
    for (let seed=1; seed<=64; seed++) {
      const line = structuredClone(bar);
      aim(line,[bar],0,seed,{care,landing:.6,variation:1});
      const a = line[0], b = line.at(-1), x = b.x-a.x, y = b.y-a.y;
      for (const p of line) {
        assert.ok(Math.abs((p.x-a.x)*y-(p.y-a.y)*x)<1e-9);
      }
      totals[0] += Math.hypot(a.x-20,a.y-44);
      totals[1] += Math.abs(Math.atan2(y,x));
      totals[2] += Math.abs(Math.hypot(x,y)-60);
    }
    return totals;
  }
  const careful = errors(1), middle = errors(.5), loose = errors(0);
  for (let i=0; i<3; i++) {
    assert.ok(careful[i]>0 && careful[i]<middle[i] && middle[i]<loose[i]);
  }
});

test('reach changes length without rerolling the landing or heading', () => {
  function draw(seed,options={}) {
    const line = structuredClone(bar);
    aim(line,[bar],0,seed,{care:0,variation:1,landing:0,...options});
    const a = line[0], b = line.at(-1), x = b.x-a.x, y = b.y-a.y;
    return {start:a,angle:Math.atan2(y,x),length:Math.hypot(x,y)};
  }
  const normal = [], strong = [];
  for (let seed=1; seed<=64; seed++) {
    const off = draw(seed,{reach:0}), mid = draw(seed), max = draw(seed,{reach:1});
    assert.deepEqual(mid,draw(seed,{reach:.5}));
    assert.ok(Math.abs(off.length-60)<1e-9);
    for (const stroke of [off,mid,max]) {
      assert.deepEqual(stroke.start,bar[0]);
      assert.ok(Math.abs(stroke.angle-off.angle)<1e-9);
    }
    normal.push(mid.length);
    strong.push(max.length);
  }
  function variance(xs) {
    const mean = xs.reduce((a,b)=>a+b,0)/xs.length;
    return xs.reduce((s,x)=>s+(x-mean)**2,0)/xs.length;
  }
  assert.ok(variance(strong)>variance(normal) && variance(normal)>0);
  const landed = draw(314,{reach:0,landing:1});
  assert.notEqual(draw(314,{reach:0}).angle,0);
  assert.notDeepEqual(landed.start,bar[0]);
  assert.deepEqual(landed.start,draw(314,{reach:1,landing:1}).start);
  assert.ok(Math.abs(landed.angle-draw(314,{reach:1,landing:1}).angle)<1e-9);
});

test('zero variation leaves the stroke untouched', () => {
  const line = structuredClone(bar);
  aim(line,[bar],0,314,{care:0,landing:1,variation:0});
  assert.deepEqual(line,bar);
});

test('joint draws differ by stroke and kana, while marks retain their own aim',()=>{
  const first = (c,i=0)=>strokeProfile(c,[],i,.5,0,0);
  assert.ok(first('あ')[2]<0 && first('か')[2]>0);
  assert.notDeepEqual(first('あ'),first('あ',1));
  assert.deepEqual(first('ぁ'),first('あ'));
  assert.deepEqual(first('が'),first('か'));
  assert.equal(first('が',3),undefined);
  assert.equal(first('。'),undefined);
});
