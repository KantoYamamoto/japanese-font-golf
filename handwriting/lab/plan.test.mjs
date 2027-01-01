import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {installKanji} from '../kanji.js';
import {write} from '../pen.js';
import {defaults, plan} from './plan.js';

const bank = readFileSync(new URL('../kanji.bin', import.meta.url));
installKanji(bank.buffer.slice(bank.byteOffset, bank.byteOffset+bank.byteLength));
const xy = p => [p.x,p.y];
const entry = item => xy(item.lines[0][0]);
const exit = item => xy(item.lines.at(-1).at(-1));
// Ignore the wait before the next stroke when comparing marks on paper.
const samples = item => item.lines.map(line => line.map(({x,y,r,time}) => [x,y,r,time]));

test('the learned model adjusts kana and kanji while retaining both controls',()=>{
  for (const char of ['三','木','あ','き','が']) {
    const sample = opts=>samples(plan(char,opts).items[0]);
    assert.notDeepEqual(sample({}),sample({learnedAim:false}));
    assert.deepEqual(sample({flow:0}),sample({flow:0,learnedAim:false}));
    assert.deepEqual(sample({variation:0,reach:1}),sample({variation:0,reach:0}));
    assert.notDeepEqual(sample({reach:0}),sample({reach:1}));
    assert.notDeepEqual(sample({landing:0}),sample({landing:1}));
  }
});

for (const mode of ['pen','brush','quick']) {
  test(`${mode} reproduces both takes and uses the original renderer as the control`, () => {
    const text = 'あがぱっ、木永。';
    const options = {...defaults, mode, seed:927, take:2};
    const result = plan(text,options);
    assert.deepEqual(result,plan(text,options));
    assert.deepEqual(result.missing,[]);
    assert.equal(result.items.length,text.length);
    for (const item of result.items) {
      assert.deepEqual(item.old,write(item.char,item.seed,options));
      assert.equal(item.lines.length,item.old.length);
      for (const line of item.lines) {
        assert.ok(line.length > 1 && line.wait > 0);
        assert.ok(line.every((p,i) => Number.isFinite(p.x+p.y+p.r+p.time) &&
          p.r > 0 && (i ? p.time > line[i-1].time : p.time === 0)));
      }
    }
    assert.notDeepEqual(entry(result.items[0]),entry(plan(text,{...options,take:3}).items[0]));
  });

  test(`${mode} changes the entry and exit of あ through pen-up motion alone`, () => {
    for (const air of [true,false]) {
      const render = text => plan(text,{mode,air}).items;
      const compare = air ? assert.notDeepEqual : assert.deepEqual;
      compare(entry(render('いあ')[1]),entry(render('のあ')[1]));
      const pairs = render('あい');
      compare(exit(pairs[0]),exit(render('あの')[0]));
      compare(exit(pairs[0]),exit(render('あ。')[0]));
    }
  });

  test(`${mode} keeps the ink identical at zero variation even when neighbors change`, () => {
    const [a,b,c,d] = plan('ああ木木',{mode,variation:0}).items;
    assert.deepEqual(samples(a),samples(b));
    assert.deepEqual(samples(c),samples(d));
  });
}

test('paired groups start with the same seed and state as independent examples', () => {
  const {items} = plan('あい　あの　あ。',{paired:true,columns:3});
  assert.deepEqual(items.map(item => item.row),[0,0,1,1,2,2]);
  for (const [i,text] of ['あい','あの','あ。'].entries()) {
    const first = items[2*i];
    assert.equal(first.seed,items[0].seed);
    assert.deepEqual(first.old,items[0].old);
    assert.deepEqual(samples(first),samples(plan(text).items[0]));
  }
});

test('pen-up motion stops after punctuation, at spaces, and at line breaks', () => {
  const first = text => plan(text).items[0];
  const last = text => plan(text).items.at(-1);
  for (const boundary of ['、','。',' ','　','\n','🐈']) {
    const prefix = '、。'.includes(boundary) ? boundary : 'あ'+boundary;
    assert.deepEqual(samples(first(prefix+'あ')),samples(first(prefix+'い')));
    assert.deepEqual(entry(last('の'+boundary+'あ')),entry(last('い'+boundary+'あ')));
  }
  assert.deepEqual(exit(plan('あい',{columns:1}).items[0]),exit(plan('あ').items[0]));
});

test('a slip of the bar of 木 influences later strokes only when correction is on', () => {
  for (const correction of [false,true]) {
    const draw = slip => plan('木',{slip,correction,variation:0,air:false,inertia:false}).items[0].lines;
    const original = draw(false), shifted = draw(true);
    assert.equal(shifted.length,4);
    for (const [k,line] of shifted.entries()) {
      const meanShift = axis => line.reduce((sum,p,i) => sum+p[axis]-original[k][i][axis],0)/line.length;
      for (const [axis,offset] of [['x',3],['y',2]]) {
        const delta = meanShift(axis);
        if (k && correction) assert.ok(delta > 0 && delta < offset);
        else assert.ok(Math.abs(delta-(k ? 0 : offset)) < 1e-9);
      }
    }
  }
});

test('normalize kana, preserve blank lines and report missing code points once', () => {
  const {items,missing,rows} = plan('あ🐈\r\n\nか\u3099🐈🦉');
  assert.deepEqual(items.map(({char,row}) => [char,row]),[['あ',0],['が',2]]);
  assert.deepEqual(missing,['🐈','🦉']);
  assert.equal(rows,3);
});

test('a landing shift tapers across the bar and preserves its far endpoint', () => {
  for (const mode of ['pen','quick','brush']) {
    function offsets(take, landing) {
      // Keep the full brush stroke inside the cell. Automatic placement
      // of an enlarged glyph would shift both endpoints together.
      const options = {mode,take,pressure:.1,proportions:false,inertia:false,air:false,mistakes:false};
      const base = plan('三三',{...options,landing:0}).items;
      const trial = plan('三三',{...options,landing}).items;
      return trial.flatMap((item,i)=>{
        assert.deepEqual(item.old,base[i].old);
        return item.lines.map((line,k)=>{
          const reference = base[i].lines[k];
          const dx = line[0].x-reference[0].x, dy = line[0].y-reference[0].y;
          assert.ok(Math.hypot(dx,dy) > 0);
          let previous = Infinity;
          for (let j=0; j<line.length; j++) {
            const x = line[j].x-reference[j].x, y = line[j].y-reference[j].y;
            const shift = Math.hypot(x,y);
            assert.ok(shift < previous);
            assert.ok(Math.abs(x*dy-y*dx)<1e-8);
            previous = shift;
          }
          assert.deepEqual(xy(line.at(-1)),xy(reference.at(-1)));
          return [dx,dy];
        });
      });
    }
    const first = offsets(1,1), second = offsets(2,1);
    assert.equal(new Set(first.map(String)).size,6);
    assert.deepEqual(first,offsets(1,1));
    offsets(1,.5).forEach(([x,y],i)=>{
      assert.notDeepEqual(first[i],second[i]);
      assert.ok(Math.hypot(2*x-first[i][0],2*y-first[i][1]) < 1e-9);
    });
  }
});

test('the inner bar of 日 varies in height while meeting both sides', () => {
  const touches = (tip,side) => side.some(p=>Math.hypot(p.x-tip.x,p.y-tip.y)<p.r+tip.r);
  for (const mode of ['pen','brush','quick']) {
    const heights = care => Array.from({length:32},(_,i)=>{
      const [item] = plan('日',{mode,care,take:i+1,mistakes:false,air:false}).items;
      const [left,top,bar,base] = item.lines;
      assert.ok(touches(bar[0],left) && touches(bar.at(-1),top));
      return (bar[0].y-top[0].y)/(base[0].y-top[0].y);
    });
    const range = values => Math.max(...values)-Math.min(...values);
    assert.ok(range(heights(0))>2*range(heights(1)));
  }
});

test('dots, closed loops and connected strokes stay close to their intended contacts', () => {
  for (let seed=1; seed<=16; seed++) {
    const settings = {seed,care:0,variation:1,mode:'quick',air:false,inertia:false,correction:false};
    const draw = landing => plan('がぱ木。',{...settings,landing}).items;
    const baseline = draw(0), shifted = draw(1);
    for (const [i,k] of [[0,3],[0,4],[1,3],[2,2],[2,3],[3,0]]) {
      const a = shifted[i].lines[k][0], b = baseline[i].lines[k][0];
      assert.ok(Math.hypot(a.x-b.x,a.y-b.y) < 2.6);
    }
  }
});
