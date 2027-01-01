import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {correct} from './correction.js';
import {installKanji} from '../kanji.js';
import {write} from '../pen.js';

const bank = readFileSync(new URL('../kanji.bin', import.meta.url));
installKanji(bank.buffer.slice(bank.byteOffset, bank.byteOffset+bank.length));
const sample = (char, mode = 'pen') =>
  write(char, 1, {mode, style:'guide', care:1, pressure:.4, variation:0});
const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
const arc = line => line.slice(1).reduce((sum,p,i) => sum+distance(p,line[i]), 0);

test('木 compensates for a displaced bar at the stem and both sweeps', t => {
  for (const mode of ['pen','brush','quick']) {
    const targets = sample('木', mode), written = structuredClone(targets);
    for (const p of written[0]) {
      p.x += 3;
      p.y += 2;
    }
    const errors = [];
    for (let i = 1; i < 4; i++) {
      const line = targets[i], before = structuredClone(written);
      // Measure displacement at the original join, retaining its natural gap.
      const gaps = line.map(p => Math.min(...targets[0].map(q => distance(p,q))));
      const k = gaps.indexOf(Math.min(...gaps));
      const goal = {x:line[k].x+3, y:line[k].y+2};
      correct(targets, written, i);
      const error = distance(written[i][k],goal);
      errors.push(error);
      assert.ok(error < .7*distance(line[k],goal));
      assert.ok(distance(written[i].at(-1),line.at(-1)) < .4);
      assert.ok(Math.abs(arc(written[i])-arc(line)) > .1);
      for (const [j,stroke] of written.entries()) {
        if (j !== i) assert.deepEqual(stroke,before[j]);
      }
    }
    assert.deepEqual(targets,sample('木', mode));
    t.diagnostic(mode+' mean join error '+Math.hypot(3,2).toFixed(3)+' → '+
      (errors.reduce((a,b) => a+b)/errors.length).toFixed(3));
  }
});

test('matching strokes and detached marks need no correction', () => {
  for (const char of 'あが木書') {
    const targets = sample(char), written = structuredClone(targets);
    for (let i = 0; i < targets.length; i++) correct(targets, written, i);
    assert.deepEqual(written,targets);
  }
  const targets = sample('！'), written = structuredClone(targets);
  for (const p of written[0]) p.y += 16;
  correct(targets, written, 1);
  assert.deepEqual(written[1],targets[1]);
});

test('opposite displacements at separate joins change the reach within bounds', () => {
  const bar = y => Array.from({length:21}, (_,x) => ({x, y, length:x, direction:0}));
  const stem = Array.from({length:51}, (_,y) => ({x:10, y, length:y, direction:Math.PI/2}));
  const targets = [bar(0), bar(50), stem], written = structuredClone(targets);
  for (const p of written[0]) p.y -= 20;
  for (const p of written[1]) p.y += 20;
  correct(targets, written, 2, 1);
  assert.ok(written[2][0].y < -1 && written[2].at(-1).y > 51);
  for (const [i,p] of written[2].entries()) assert.ok(distance(p,stem[i]) <= 3);
});
