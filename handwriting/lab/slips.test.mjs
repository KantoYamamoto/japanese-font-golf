import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {installKanji} from '../kanji.js';
import {defaults, plan} from './plan.js';
import {ink} from './ink.js';
import {allowSlip} from './slips.js';

installKanji(Uint8Array.from(readFileSync(new URL('../kanji.bin',import.meta.url))).buffer);
const sample = (char, opts={}) => plan(char,{...opts,mistakes:false}).items[0];
const demo = {...defaults,showSlip:true};

test('one small change at a join or in a free run, with unchanged playback times', () => {
  const kinds = new Set();
  for (const mode of ['pen','brush','quick']) for (const char of '日三') {
    for (let take=1; take<=6; take++) {
      const item = sample(char,{mode,take}), copy = structuredClone(item);
      const hit = allowSlip(item,{...demo,mode});
      assert.ok(hit);
      kinds.add(hit.kind);
      for (const [i,line] of item.lines.entries()) {
        const old = copy.lines[i];
        if (i!==hit.index) { assert.deepEqual(line,old); continue; }
        const delta = line.map((p,j)=>Math.hypot(p.x-old[j].x,p.y-old[j].y));
        const bound = hit.kind==='手前で止まる' ? Math.min(8.5,old.at(-1).length*.24) : 4.25;
        assert.ok(delta[hit.point]>0 && Math.max(...delta)<=bound+1e-9);
        assert.ok(line.every((p,j)=>p.time===old[j].time && p.r===old[j].r));
        for (const t of [.5,1]) assert.doesNotMatch(ink(line,line.at(-1).time*t),/NaN|Infinity/);
      }
      assert.deepEqual(allowSlip(copy,{...demo,mode}),hit);
      assert.deepEqual(copy,item);
    }
  }
  assert.deepEqual(kinds,new Set(['はみ出し','手前で止まる','曲がり']));
});

test('the demonstration also respects zero variation, marks and short strokes', () => {
  for (const char of '日、。っゃュ') {
    const item=sample(char), before=structuredClone(item);
    assert.equal(allowSlip(item,{...demo,variation:char==='日' ? 0 : 1}),undefined);
    assert.deepEqual(item,before);
  }
  for (const char of 'がぱ永') {
    const item=sample(char), before=structuredClone(item);
    allowSlip(item,demo);
    for (const [k,line] of item.lines.entries()) {
      if (line.ending==='点' || line.at(-1).length<29) assert.deepEqual(line,before.lines[k]);
    }
  }
});

test('lower care changes the frequency of missed stops, not mid-stroke slips', () => {
  const glyph = sample('日'), bars = sample('三');
  function count(mode,care,item=glyph) {
    let n=0;
    for (let seed=1; seed<=256; seed++) {
      if (allowSlip({...structuredClone(item),seed},{...defaults,mode,care})) n++;
    }
    return n;
  }
  const normal = count('pen',defaults.care);
  assert.ok(normal>5 && normal<55);
  assert.ok(count('pen',1)<normal && normal<count('pen',0));
  assert.ok(count('quick',defaults.care)>normal);
  const bends = count('pen',1,bars);
  assert.ok(bends>0);
  assert.equal(count('pen',0,bars),bends);
});
