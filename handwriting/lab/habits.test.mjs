import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {installKanji} from '../kanji.js';
import {skeleton} from './skeleton.js';
import {personalize} from './habits.js';

const data = readFileSync(new URL('../kanji.bin',import.meta.url));
installKanji(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));

// Hold the starting skeleton fixed to isolate the writer's preferences.
function sample(char,seed,options={}) {
  const state = {amount:0,size:1,tilt:0,rise:0,dx:0,dy:0};
  const lines = skeleton(char,state,()=>0,{mode:'pen',care:.58});
  if (seed!=null) personalize(char,lines,{seed,variation:.86,...options});
  return lines;
}

test('one writer carries the same preferences across takes',()=>{
  for (const char of 'きぎさざのカ木口日森鬱') {
    const before = sample(char), styled = sample(char,314);
    assert.deepEqual(sample(char,314,{variation:0}),styled);
    assert.deepEqual(sample(char,314,{variation:1}),styled);
    assert.deepEqual(sample(char,314,{take:2,pressure:1}),styled);
    assert.notDeepEqual(sample(char,2),styled);
    for (const [i,line] of styled.entries()) {
      assert.equal(line.length,before[i].length);
      assert.equal(line.ending,before[i].ending);
      let arc = 0;
      for (const [j,p] of line.entries()) {
        if (j) arc += Math.hypot(p.x-line[j-1].x,p.y-line[j-1].y);
        assert.equal(p.length,arc);
        assert.ok(Number.isFinite(p.direction+p.fold+p.length));
      }
    }
  }
  assert.deepEqual(sample('。',314),sample('。'));
});

test('the gap between the hook and bowl varies consistently in related kana',()=>{
  for (const [char,k] of [['き',2],['ぎ',2],['さ',1],['ざ',1]]) {
    const gap = seed=>{
      const lines = sample(char,seed);
      const a=lines[k].at(-1), b=lines[k+1][0];
      return Math.hypot(a.x-b.x,a.y-b.y);
    };
    assert.ok(gap(314)<gap() && gap()<gap(2));
  }
});

test('the same writer shortens the right sweep of 木 and of its component in 林',()=>{
  for (const char of '木林') {
    const reach = seed=>sample(char,seed).find(l=>l.ending==='右払い').at(-1).length;
    assert.ok(reach(314)<reach() && reach()<reach(1));
  }
});
