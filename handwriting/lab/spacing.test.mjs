import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {installKanji} from '../kanji.js';
import {plan} from './plan.js';

installKanji(Uint8Array.from(readFileSync(new URL('../kanji.bin',import.meta.url))).buffer);

test('scale kanji and hiragana about their centers without scaling the pen',()=>{
  // Isolate the scale from fixed writer warps, which now persist at zero.
  const render = proportions=>plan('木のがア。',{proportions,variation:0,habits:false,memory:false,flow:0,inertia:false,
    elasticity:false,air:false,correction:false}).items;
  // Endpoints are preserved even if the scaled curve needs a different
  // number of subdivisions, so compare the chord rather than polyline length.
  const chord = line=>Math.hypot(line.at(-1).x-line[0].x,line.at(-1).y-line[0].y);
  const ordinary = render(false);
  for (const [i,item] of render(true).entries()) {
    assert.deepEqual(item.old,ordinary[i].old);
    const scale = [1.045,.865,.865,1,1][i];
    for (const [k,line] of item.lines.entries()) {
      const ref = ordinary[i].lines[k];
      assert.ok(Math.abs(chord(line)-chord(ref)*scale)<1e-8);
      // The four-unit tangent window can sample a slightly different angle.
      assert.ok(Math.abs(line[0].r/ref[0].r-1)<.01);
    }
  }
});

test('a comma fits below the long bar of 下 without touching the strokes',()=>{
  for (const mode of ['pen','quick','brush']) {
    const [a,b] = plan('下、',{mode}).items;
    const left = a.lines.flat(), right = b.lines.flat();
    assert.ok(Math.min(...right.map(p=>p.x+b.inkX-p.r))<Math.max(...left.map(p=>p.x+p.r)));
    for (const p of left) for (const q of right) {
      assert.ok(Math.hypot(q.x+b.inkX-p.x,q.y-p.y)>p.r+q.r);
    }
  }
});

test('spacing preserves spaces, line starts, blank rows and reference positions',()=>{
  const text = '木の下　日 月🎵火\n\n空の下、春の風。';
  const spaced = plan(text,{columns:6}).items;
  const fixed = plan(text,{columns:6,tuck:false}).items;
  assert.ok(spaced.some(item=>item.x>item.inkX));
  for (const [i,b] of spaced.entries()) {
    const a = spaced[i-1];
    assert.deepEqual([b.x,b.row,b.old],[fixed[i].x,fixed[i].row,fixed[i].old]);
    assert.equal(fixed[i].inkX,b.x);
    if (a?.row!==b.row) assert.equal(b.inkX,b.x);
    else if (a.index+1!==b.index) assert.ok(Math.abs(b.inkX-a.inkX-(b.x-a.x))<1e-8);
    else assert.ok(b.inkX>a.inkX && b.inkX<=b.x);
  }
});

test('only the slip demonstration forces a visible miss in the opening 日',()=>{
  const text = '日の光と木の影。';
  const demo = plan(text,{showSlip:true});
  const quiet = plan(text,{showSlip:true,mistakes:false});
  const day = demo.items[0];
  assert.deepEqual(demo.items.filter(i=>i.mistake).map(i=>i.index),[0]);
  assert.ok(quiet.items.every(i=>!i.mistake));
  assert.equal(day.mistake.kind,'手前で止まる');
  const tip = day.lines[day.mistake.index][day.mistake.point];
  assert.ok(day.lines[1].every(p=>Math.hypot(tip.x-p.x,tip.y-p.y)>tip.r+p.r));
  assert.equal(plan(text).items[0].mistake,undefined);
});
