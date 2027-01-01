import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {installKanji} from '../kanji.js';
import {plan} from './plan.js';

installKanji(Uint8Array.from(readFileSync(new URL('../kanji.bin',import.meta.url))).buffer);

test('turns divide a movement without lifting the pen or restarting its clock',()=>{
  const strong = {care:0,reach:1,flow:1,variation:1,structure:1};
  for (const mode of ['pen','brush','quick']) for (const raw of [false,true]) {
    for (const settings of [{},strong]) {
      const {items} = plan('れる日',{mode,raw,...settings});
      assert.deepEqual(items.map(item=>item.lines.length),[2,1,4]);
      const [re,ru,hi] = items.map(item=>item.lines);
      for (const [line,count] of [[re[1],5],[ru[0],6],[hi[1],2]]) {
        assert.equal(line.cuts.length,count+1);
        assert.equal(line.cuts[0],0);
        assert.equal(line.cuts.at(-1),line.length-1);
        assert.ok(line.cuts.every((k,i)=>!i || k>line.cuts[i-1]));
        assert.ok(line.wait>0 && line.every((p,i)=>Number.isFinite(p.x+p.y+p.r+p.time)
          && p.r>0 && (i ? p.time>line[i-1].time : p.time===0)));
      }
    }
  }
});

test('reach redistributes arc length among turns, with a repeatable draw per take',()=>{
  // Disable subsequent corrections so uniform scaling preserves every arc share.
  for (const char of 'れる') {
    const draw = (gestures,reach,take=1)=>plan(char,{gestures,reach,take,
      air:false,correction:false,inertia:false,mistakes:false}).items[0].lines.at(-1);
    function changes(gestures,take) {
      const a = draw(gestures,0,take), b = draw(gestures,1,take);
      assert.deepEqual(a.cuts,b.cuts);
      const cuts = a.cuts ?? draw(true,0,take).cuts;
      const share = (line,i)=>(line[cuts[i+1]].length-line[cuts[i]].length)/line.at(-1).length;
      return cuts.slice(1).map((_,i)=>share(b,i)-share(a,i));
    }
    assert.ok(changes(false,1).every(v=>Math.abs(v)<1e-10));
    const first = changes(true,1);
    assert.ok(first.some(v=>v>.001) && first.some(v=>v<-.001));
    assert.deepEqual(first,changes(true,1));
    assert.notDeepEqual(first,changes(true,2));
  }
});

test('straight bars and disabled controls retain the original stroke model',()=>{
  assert.deepEqual(plan('三'),plan('三',{gestures:false}));
  for (const settings of [{flow:0},{variation:0},{learnedAim:false}]) {
    const {items} = plan('れる日',settings);
    assert.ok(items.every(item=>item.lines.every(line=>!line.cuts)));
    assert.deepEqual(items,plan('れる日',{...settings,gestures:false}).items);
  }
});
