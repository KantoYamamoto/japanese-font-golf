import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {getKanji, installKanji} from './kanji.js';
import test from 'node:test';
import {kana, outline, supported, write} from './pen.js';
import {STROKES} from './strokes.js';

const bank = readFileSync(new URL('./kanji.bin',import.meta.url));
const count = installKanji(bank.buffer.slice(bank.byteOffset,bank.byteOffset+bank.length));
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
  for (const c of '🐈🍎') assert.equal(supported(c),false);
});

test('both styles cover the same kana and the learned model changes the skeleton', () => {
  for (const c of kana) {
    const hand = paths(c,12,{style:'hand',variation:0});
    const guide = paths(c,12,{style:'guide',variation:0});
    assert.equal(hand.length,STROKES[c].length);
    assert.equal(guide.length,STROKES[c].length);
    assert.notDeepEqual(hand,guide);
    assert.deepEqual(guide,paths(c,77,{style:'guide',variation:0}));
    assert.deepEqual(paths(c,42),paths(c,42,{style:'hand'}));
  }
});

test('pressure does not change the sampled centerline of the handwritten あ', () => {
  const xy = pressure => write('あ',1234,{...brush,pressure}).map(s=>s.map(p=>[p.x,p.y]));
  assert.deepEqual(xy(0),xy(1));
});

test('every reference kanji is available, along with kana, numbers and Latin letters', () => {
  assert.equal(count,6702);
  const table = readFileSync(new URL('../reference/shinonome12.txt', import.meta.url),'utf8');
  const kanji = table.trim().split('\n').map(row => String.fromCodePoint(parseInt(row,16)))
    .filter(c => /\p{Unified_Ideograph}/u.test(c));
  assert.equal(kanji.length,6356);
  for (const char of [...kanji, ...'〇々〆カタカナガパヴＡＢＣab1２𠮟']) {
    assert.ok(supported(char),char);
  }
  assert.equal(getKanji('🍎'),null);
});

test('the exit of a stroke controls the tip width and preserves its direction', () => {
  for (const style of ['guide','hand']) {
    const draw = c => write(c,82,{...brush,style});
    const water = draw('永'), wood = draw('木');
    assert.deepEqual(water.map(s => s.ending),['点','はね','左払い','左払い','右払い']);
    assert.deepEqual(wood.map(s => s.ending),['止め','止め','左払い','右払い']);
    for (const [char,i] of [['氷',0],['心',1],['手',3],['水',0],['か',0]]) {
      assert.equal(draw(char)[i].ending,'はね',char);
    }
    const tip = s => s.at(-1).r / Math.max(...s.map(p=>p.r));
    for (const line of [water[0],wood[0],wood[1]]) assert.ok(tip(line)>.65);
    for (const line of [...water.slice(1),...wood.slice(2)]) assert.ok(tip(line)<.1);
    const hook = water[1];
    assert.ok(hook.at(-1).y < Math.max(...hook.map(p => p.y))-1);
    assert.ok(wood[2].at(-1).x < wood[2][0].x);
    assert.ok(wood[3].at(-1).x > wood[3][0].x);
  }
});

test('kanji use a repeatable learned shape and remain drawable at maximum variation', () => {
  for (const c of '一永水木春風東京晴鬱龍𠮟') {
    const hand = paths(c,1,{variation:0});
    assert.deepEqual(hand,paths(c,2,{variation:0}));
    assert.notDeepEqual(hand,paths(c,1,{variation:0,style:'guide'}));
    assert.notDeepEqual(paths(c,1),paths(c,2));
    for (const care of [0,1]) for (const pressure of [0,1]) {
      const strokes = write(c,42,{care,pressure,variation:1});
      assert.equal(strokes.length,getKanji(c).length);
      for (const stroke of strokes) {
        assert.ok(stroke.every(p => Number.isFinite(p.x+p.y+p.r) && p.r>0));
        assert.doesNotMatch(outline(stroke),/NaN|Infinity/);
      }
    }
  }
});
