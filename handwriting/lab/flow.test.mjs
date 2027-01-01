import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {installKanji} from '../kanji.js';
import {characters} from '../model.js';
import {defaults,plan} from './plan.js';
import {retime} from './dynamics.js';
import {varyParallel} from './parallel.js';

installKanji(Uint8Array.from(readFileSync(new URL('../kanji.bin',import.meta.url))).buffer);
const draw = (t,options)=>plan(t,options).items.map(i=>i.lines);

test('both kana methods replay one take and vary the next',()=>{
  const text = 'あの木、あの木。';
  for (const raw of [false,true]) {
    const a = draw(text,{raw});
    assert.deepEqual(a,draw(text,{raw}));
    assert.notDeepEqual(a[0],draw(text,{raw,take:2})[0]);
    assert.notDeepEqual(a[0],a[4]);
    assert.deepEqual(draw(text,{flow:0}),draw(text,{flow:0,parallel:1,raw,pulse:false}));
    // Each decoder keeps its writer's own baseline, even with no noise.
    for (const pulse of [true,false]) {
      const settings = {variation:0,raw,pulse};
      assert.deepEqual(draw(text,settings),draw(text,{...settings,take:2}));
      assert.notDeepEqual(draw(text,settings),draw(text,{...settings,seed:15}));
    }
  }
  assert.notDeepEqual(draw('あ',{}),draw('あ',{raw:true}));
  assert.deepEqual(draw('目',{}),draw('目',{raw:true}));
});

test('all kana, small letters and marks have finite endpoints and ordered timing',()=>{
  const text = Array.from(characters).join('')+'がぱっょ。';
  const counts = draw(text,{flow:0}).map(lines=>lines.length);
  for (const mode of ['pen','brush','quick']) for (const raw of [false,true]) {
    for (const flow of [.01,.75,1]) {
      const {items,missing} = plan(text,{mode,raw,flow});
      assert.deepEqual(missing,[]);
      assert.deepEqual(items.map(item=>item.lines.length),counts);
      for (const item of items) for (const line of item.lines) {
        assert.ok(line.length>=2);
        for (const [i,p] of line.entries()) {
          assert.ok(Number.isFinite(p.x+p.y+p.time+p.r) && p.r>0,item.char);
          if (i) assert.ok(p.time>=line[i-1].time,item.char);
        }
      }
    }
  }
});

test('a gesture accelerates and brakes while preserving contact and fold times',()=>{
  const line = Array.from({length:41},(_,i)=>({time:10*i,length:i,fold:i===20 ? .9 : 0}));
  line.ending = '止め';
  retime(line,1);
  for (const i of [0,20,40]) assert.equal(line[i].time,10*i);
  const dt = i=>line[i+1].time-line[i].time;
  assert.ok(line.slice(1).every((_,i)=>dt(i)>0));
  for (const i of [0,20]) assert.ok(dt(i)>dt(i+8) && dt(i+19)>dt(i+8));
});

test('parallel strokes change opening and gaps without detaching from a shared stem',()=>{
  const rows = [20,50,80].map(y=>[20,50,80].map(x=>({x,y})));
  const original = [...rows,rows.map(row=>({...row[1]}))];
  const isolated = structuredClone([original[0],original[3]]);
  varyParallel(isolated,1,defaults);
  assert.deepEqual(isolated,[original[0],original[3]]);
  for (let key=1; key<=64; key++) {
    const lines = structuredClone(original);
    varyParallel(lines,key,{...defaults,care:0,flow:1,parallel:1,variation:1});
    const [a,b,c,stem] = lines;
    assert.deepEqual(stem,lines.slice(0,3).map(line=>line[1]));
    assert.notEqual(a[2].y-a[0].y,b[2].y-b[0].y);
    for (const bar of [a,b,c]) assert.ok(Math.abs(bar[0].y+bar[2].y-2*bar[1].y)<1e-9);
    for (let i=0;i<3;i++) assert.ok(a[i].y<b[i].y && b[i].y<c[i].y);
  }
});
