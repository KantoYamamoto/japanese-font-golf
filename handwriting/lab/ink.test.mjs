import assert from 'node:assert/strict';
import test from 'node:test';
import {ink} from './ink.js';

function stroke(samples, mode = 'pen', ending = '止め') {
  let length = 0;
  const line = samples.map(([x,y,r=2], i) => {
    if (i) length += Math.hypot(x-samples[i-1][0],y-samples[i-1][1]);
    return {x,y,r,length,time:i*10,direction:0,fold:0};
  });
  return Object.assign(line,{mode,ending});
}

function closed(path) {
  assert.match(path,/^(M[CLS A0-9.\-]+Z)+$/);
}

test('partial ink ends at the interpolated position and pressure', () => {
  const line = stroke([[10,20,2],[30,20,4],[30,40,3]]);
  assert.equal(ink(line,0),'');
  assert.equal(ink(line,5),ink(stroke([[10,20,2],[20,20,3]])));
  assert.equal(ink(line,10),ink(stroke([[10,20,2],[30,20,4]])));
  assert.equal(ink(line,20),ink(line));
  assert.equal(ink([]),'');
});

test('a fold has two clockwise pieces, with normals from the actual path', () => {
  const line = stroke([[10,10],[40,10],[40,60]]);
  const path = ink(line);
  assert.match(path,/^M10 8L40 8A.*ZM42 10L42 60A.*Z$/);
  for (const p of line) p.direction = Math.PI;
  assert.equal(ink(line),path);
});

test('brush stops keep a shoulder and a lift ends at the tip', () => {
  const samples = [[10,10],[23,10],[31,10],[40,10,.3]];
  const stop = ink(stroke(samples,'brush'));
  assert.notEqual(stop, ink(stroke(samples)));
  for (const ending of ['はね','払い','左払い','右払い']) {
    const line = stroke(samples,'brush',ending), before = structuredClone(line);
    assert.match(ink(line),/ 40 10C40 10 /);
    assert.notEqual(ink(line),stop);
    assert.deepEqual(line,before);
  }
});

test('resting, turning back, and lifting never produce open or invalid contours', () => {
  for (const mode of ['quick','brush','pen']) {
    const line = stroke([[8,8],[8,8,3],[12,8,5],[8,8],[7,8,.1]], mode,'はね');
    for (const ms of [1,10,15,20,21,30,39,40]) closed(ink(line,ms));
    closed(ink(stroke([[0,0,5],[1,1,.1]],mode,'はね')));
  }
});
