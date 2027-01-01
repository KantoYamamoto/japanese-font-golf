import assert from 'node:assert/strict';
import test from 'node:test';
import {follow} from './dynamics.js';
import {outline, write} from '../pen.js';

function straight(mode, opts, radius = () => 2) {
  const line = Array.from({length:20}, (_,i) =>
    ({x:2*i, y:0, length:2*i, r:radius(i), time:5*i}));
  line.mode = mode;
  follow(line, opts);
  return line;
}

test('tempo affects inertia and elapsed time independently of the grip command', () => {
  const opts = {variation:1, phase:2, elasticity:false};
  const slow = straight('pen', opts);
  const fast = straight('pen', {...opts, tempo:2});
  const fixed = straight('pen', {...opts, inertia:false});
  const radii = line => line.map(p => p.r);
  assert.deepEqual(radii(slow), radii(fast));
  assert.deepEqual(radii(slow), radii(fixed));
  assert.ok(new Set(radii(slow)).size > 1);
  assert.ok(fast[10].x < slow[10].x && slow[10].x < fixed[10].x);
  assert.ok(fixed.every((p,i) => p.x === 2*i && p.y === 0));
  assert.deepEqual(straight('pen', {phase:1}), straight('pen', {phase:7}));
  assert.throws(() => straight('pen', {tempo:0}), RangeError);
});

test('after pressure drops the brush recovers more slowly than the pen', () => {
  const load = i => i < 6 ? 3 : 2;
  const brush = straight('brush', {}, load);
  const pen = straight('pen', {}, load);
  const rigid = straight('brush', {elasticity:false}, load);
  assert.equal(brush[5].r, 3);
  assert.equal(rigid[6].r, 2);
  assert.ok(brush[8].r > pen[8].r && pen[8].r > rigid[8].r);
  assert.ok(brush.at(-1).r < brush[8].r && brush.at(-1).r > 2);
  assert.deepEqual(brush.map(p => p.x), rigid.map(p => p.x));
});

test('tight turns and hooks keep the planned direction, contacts and lift', () => {
  for (const mode of ['pen','brush','quick']) for (const c of 'あいかえそちひのん。') {
    const lines = write(c, 8, {care:.56, pressure:.5, variation:.85, mode});
    for (const line of lines) {
      const before = line.map(p => ({...p}));
      follow(line, {tempo:1.3});
      for (const [i,p] of line.entries()) {
        const q = before[i];
        assert.equal(p.time, q.time/1.3);
        assert.equal(p.length, q.length);
        assert.ok(Math.hypot(p.x-q.x,p.y-q.y) <= (mode === 'quick' ? 2.7 : 1.8));
        if (i === 0 || i === line.length-1) {
          assert.deepEqual([p.x,p.y], [q.x,q.y]);
          if (line.ending !== '止め') assert.equal(p.r, q.r);
        }
        if (i) {
          const a = before[i-1], b = line[i-1];
          assert.ok((q.x-a.x)*(p.x-b.x) + (q.y-a.y)*(p.y-b.y) > 0);
        }
      }
      assert.doesNotMatch(outline(line), /NaN|Infinity|undefined/);
    }
  }
});
