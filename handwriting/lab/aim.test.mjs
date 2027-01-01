import assert from 'node:assert/strict';
import test from 'node:test';
import {aim} from './aim.js';
import {measure} from './skeleton.js';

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

test('zero variation leaves the stroke untouched', () => {
  const line = structuredClone(bar);
  aim(line,[bar],0,314,{care:0,landing:1,variation:0});
  assert.deepEqual(line,bar);
});
