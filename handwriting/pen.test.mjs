import assert from 'node:assert/strict';
import test from 'node:test';
import {kana, outline, supported, write} from './pen.js';
import {STROKES} from './strokes.js';

const brush = {care:0.54, pressure:0.47, variation:0.8};
const paths = (char, seed, opts = {}) =>
  write(char, seed, {...brush, ...opts}).map(line => outline(line));

test('the compressed data preserves the 46 basic kana and all 104 strokes', () => {
  assert.equal(kana.join(''), 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん');
  assert.equal(Object.values(STROKES).flat().length,104);
  assert.deepEqual(STROKES.あ.map(path => path.split('C')[0]), ['M31 33', 'M49.75 17.5', 'M65.75 44']);
});

test('a seed is repeatable, and variation zero removes the effect of the seed', () => {
  for (const char of kana) {
    assert.deepEqual(paths(char,7),paths(char,7));
    assert.notDeepEqual(paths(char,7),paths(char,8));
    assert.deepEqual(paths(char,7,{variation:0}),paths(char,8,{variation:0}));
  }
});

test('the pen draws finite, closed shapes even at extreme slider settings', () => {
  for (const char of [...kana, ...'がぞぴっゃ、。ー！']) {
    for (const care of [0,1]) for (const pressure of [0,1]) {
      const strokes = write(char, 0x54ab83, {care, pressure, variation:1});
      assert.ok(strokes.length);
      for (const stroke of strokes) {
        assert.ok(stroke.every(p => Number.isFinite(p.x+p.y+p.r) && p.r>0));
        assert.equal(outline(stroke,0),'');
        for (const f of [0.08,0.5,1]) {
          const path = outline(stroke, f*stroke.at(-1).length);
          assert.match(path,/^M.+Z$/);
          assert.doesNotMatch(path,/NaN|Infinity/);
        }
      }
    }
  }
});

test('voicing marks follow the base strokes and unsupported characters are flagged', () => {
  assert.equal(paths('が',1).length, STROKES.か.length+2);
  assert.equal(paths('ぴ',1).length, STROKES.ひ.length+1);
  for (const c of 'ぁぃぅぇぉっゃゅょゎ、。！？ー \n') assert.ok(supported(c));
  for (const c of '永AB🐈') assert.equal(supported(c),false);
});
