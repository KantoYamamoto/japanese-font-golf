import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {predict} from '../hand.js';
import {installKanji} from '../kanji.js';
import {skeleton} from './skeleton.js';
import {personalize} from './habits.js';
import {plan} from './plan.js';
import {protectAspect} from './variations.js';

installKanji(Uint8Array.from(readFileSync(new URL('../kanji.bin',import.meta.url))).buffer);

function box(lines) {
  const x = lines.flat().map(p=>p.x), y = lines.flat().map(p=>p.y);
  return [Math.min(...x),Math.max(...x),Math.min(...y),Math.max(...y)];
}

function ratio(lines) {
  const [l,r,t,b] = box(lines);
  return (r-l)/(b-t);
}

test('each pen preserves both axes of the decoded kana before slant and rise',()=>{
  const shape = predict('あ',()=>0,0);
  for (const [mode,slant,rise] of [['pen',.045,.035],['brush',.006,.035],['quick',.19,.104]]) {
    const state = {size:1,amount:0,tilt:-slant,rise:-rise,dx:0,dy:0};
    const lines = skeleton('あ',state,()=>0,{mode,proportions:false});
    for (const [i,line] of lines.entries()) {
      assert.deepEqual([line[0].x,line[0].y],shape[i].slice(0,2));
      assert.deepEqual([line.at(-1).x,line.at(-1).y],shape[i].slice(-2));
    }
  }
});

test('writer roundness changes the inside of a kana without squeezing its bounds',()=>{
  const state = {size:1,amount:0,tilt:0,rise:0,dx:0,dy:0};
  for (const c of 'あのていカ') {
    const lines = skeleton(c,state,()=>0,{mode:'pen'});
    const original = structuredClone(lines);
    personalize(c,lines,{seed:314,variation:.86});
    assert.deepEqual(box(lines),box(original));
    assert.notDeepEqual(lines,original);
  }
});

test('only undersized widths ease back towards the letter’s observed range',()=>{
  function sample(width) {
    const line = [{x:0,y:0},{x:width,y:100}];
    const mark = [{x:79,y:8},{x:85,y:14}];
    const lines = [line,mark];
    protectAspect('て',lines);
    assert.ok(Math.abs(mark[1].x-mark[0].x-6)<1e-9);
    assert.equal((line[0].x+line[1].x)/2,width/2);
    return ratio([line]);
  }
  assert.equal(sample(68),.68);
  assert.equal(sample(100),1);
  assert.ok(.55<sample(40) && sample(40)<sample(50) && sample(50)<sample(60));
  const slender = [[{x:0,y:0},{x:40,y:100}]];
  protectAspect('し',slender);
  assert.equal(ratio(slender),.4);
});

test('the opening あ keeps the narrow writer’s proportions and varies across takes',()=>{
  for (const mode of ['pen','brush','quick']) {
    const widths = Array.from({length:16},(_,i)=>
      ratio(plan('あの日、見上げた空。',{mode,take:i+1,columns:10}).items[0].lines));
    // The narrowest of the ten original examples has a ratio of 0.569.
    assert.ok(widths[0]>.54 && widths[0]<.66);
    assert.ok(Math.max(...widths)-Math.min(...widths)>.06);
  }
});

test('zero spread keeps the writer but never samples a new letter',()=>{
  const text = 'あきがっれるの。三木日';
  for (const raw of [false,true]) for (const memory of [false,true]) {
    for (const habits of [false,true]) {
      const draw = (take,seed=314)=>plan(text,{raw,variation:0,take,seed,memory,habits})
        .items.map(item=>item.lines);
      const first = draw(1);
      assert.deepEqual(first,draw(2));
      if (memory && habits) {
        const other = draw(1,11);
        for (const i of [0,4,9]) assert.notDeepEqual(first[i],other[i]);
      }
    }
  }
});

test('the slider changes the spread around a writer, keeping the mean close',()=>{
  const mean = values=>values.reduce((a,b)=>a+b,0)/values.length;
  for (const mode of ['pen','brush','quick']) for (const raw of [false,true]) {
    const sample = (variation,take)=>ratio(plan('あの',{mode,variation,take,raw}).items[0].lines);
    const base = sample(0,1);
    let previous = 0;
    for (const variation of [.5,1]) {
      const widths = Array.from({length:48},(_,i)=>sample(variation,i+1));
      const center = mean(widths);
      const sd = Math.sqrt(mean(widths.map(w=>(w-center)**2)));
      assert.ok(Math.abs(center-base)<.035,mode+' mean drift '+(center-base));
      assert.ok(sd>previous+.005,mode+' spread '+sd);
      previous = sd;
    }
  }
});
