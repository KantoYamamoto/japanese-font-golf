import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {installKanji} from '../kanji.js';
import {predict} from '../hand.js';
import {defaults,plan} from './plan.js';
import {generateStructure,reshape} from './structure.js';

installKanji(Uint8Array.from(readFileSync(new URL('../kanji.bin',import.meta.url))).buffer);

test('each occurrence has its own proportions without changing the writer or the control',()=>{
  const text = 'ああ木木のの日日カカ';
  const draw = (structure,take=1)=>plan(text,{structure,take}).items;
  const plain = draw(0), changed = draw(.8), next = draw(.8,2);
  assert.deepEqual(draw(.8),changed);
  for (const [i,item] of changed.entries()) {
    assert.deepEqual(item.old,plain[i].old);
    assert.deepEqual(item.state,plain[i].state);
    assert.notDeepEqual(item.lines,plain[i].lines);
    const code = t=>generateStructure(t.char,t.seed,defaults);
    assert.notDeepEqual(code(item),code(next[i]));
    if (i%2) assert.notDeepEqual(code(item),code(changed[i-1]));
  }
  for (const options of [{structure:0},{variation:0}]) {
    assert.equal(generateStructure('日',1,{...defaults,...options}),undefined);
  }
  for (const mark of '、。！') assert.equal(generateStructure(mark,1,defaults),undefined);
});

test('opposite kana offsets average back to the same writer even at the coefficient limit',()=>{
  const render = offsets=>predict('あ',()=>.95,.6,offsets).flat();
  const base = render(), a = render([.6,-.3,.2]), b = render([-.6,.3,-.2]);
  assert.notDeepEqual(a,b);
  assert.ok(base.every((x,i)=>Math.abs((a[i]+b[i])/2-x)<1e-10));
});

test('a shared displacement changes the junction without tearing strokes apart',()=>{
  const points = [15,35,55,75,95];
  const sample = key=>{
    const lines = [points.map(x=>({x,y:55})),points.map(y=>({x:55,y}))];
    reshape(lines,generateStructure('木',key,{...defaults,structure:1,variation:1,care:0}));
    const [bar,stem] = lines;
    assert.deepEqual(bar[2],stem[2]);
    assert.ok(bar.slice(1).every((p,i)=>p.x>bar[i].x));
    assert.ok(stem.slice(1).every((p,i)=>p.y>stem[i].y));
    return (stem[2].y-stem[0].y)/(stem.at(-1).y-stem[0].y);
  };
  const heights = Array.from({length:64},(_,i)=>sample(i+1));
  assert.ok(Math.max(...heights)-Math.min(...heights)>.15);
});

test('repeated sweeps vary in length around each writer’s characteristic reach',()=>{
  const length = line=>Math.hypot(line.at(-1).x-line[0].x,line.at(-1).y-line[0].y);
  function reach(seed,structure) {
    const ratios = Array.from({length:48},(_,i)=>{
      const [,stem,,right] = plan('木',{seed,structure,take:i+1}).items[0].lines;
      return length(right)/length(stem);
    });
    const mean = ratios.reduce((sum,x)=>sum+x,0)/ratios.length;
    return {mean,spread:Math.hypot(...ratios.map(x=>x-mean))/Math.sqrt(ratios.length)};
  }
  const short = reach(314,.8), long = reach(1,.8);
  assert.ok(short.mean+.1<long.mean);
  for (const [seed,changed] of [[314,short],[1,long]]) {
    const base = reach(seed,0);
    assert.ok(Math.abs(changed.mean-base.mean)<.03);
    assert.ok(changed.spread>base.spread);
  }
});
