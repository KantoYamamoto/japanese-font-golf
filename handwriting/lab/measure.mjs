// Paired tests of the simulator. No scores for legibility or naturalness.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {installKanji} from '../kanji.js';
import {plan as render} from './plan.js';

// Keep the historical comparison in README reproducible.
const plan = (text,options)=>render(text,{...options,flow:0});

const bank = readFileSync(new URL('../kanji.bin', import.meta.url));
installKanji(bank.buffer.slice(bank.byteOffset, bank.byteOffset + bank.byteLength));
const seeds = Array.from({length:128}, (_,i) => i+1);
const modes = {pen:'硬筆', brush:'毛筆', quick:'速書き'};
const contexts = ['あい', 'あの', 'あ。'];
const comparisons = [[0,1], [0,2], [1,2]];
const repeated = 'あ'.repeat(24);

function median(values) {
  values.sort((a,b) => a-b);
  const mid = Math.floor(values.length/2);
  return (values[mid] + values[values.length-1-mid])/2;
}

function endpoints(options) {
  let firstSeed;
  const tips = contexts.map(text => {
    const item = plan(text, options).items[0];
    const control = plan(text, {...options, air:false}).items[0];
    firstSeed ??= item.seed;
    assert.equal(item.seed, firstSeed);
    assert.equal(item.seed, control.seed);
    return [item.old, control.lines, item.lines].map(lines => lines.at(-1).at(-1));
  });
  return comparisons.map(([a,b]) =>
    tips[a].map((p,i) => Math.hypot(p.x-tips[b][i].x, p.y-tips[b][i].y)));
}

// Integrate the radius along the actual path so denser sampling cannot
// overweight a turn. Size is the geometric mean of centerline width and height.
function measures(lines) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  let length = 0, ink = 0, contact = 0;
  for (const line of lines) {
    contact += line.at(-1).time - line[0].time;
    for (const [i,p] of line.entries()) {
      left = Math.min(left,p.x);
      right = Math.max(right,p.x);
      top = Math.min(top,p.y);
      bottom = Math.max(bottom,p.y);
      if (i === 0) continue;
      const q = line[i-1], d = Math.hypot(p.x-q.x,p.y-q.y);
      length += d;
      ink += d*(p.r+q.r)/2;
    }
  }
  return [ink/length, Math.sqrt((right-left)*(bottom-top)), contact];
}

function sequence(options) {
  const {items} = plan(repeated, options);
  const control = plan(repeated, {...options, memory:false}).items;
  assert.equal(items.length, repeated.length);
  return items.map((item,i) => {
    assert.equal(item.seed, control[i].seed);
    return [item.old, control[i].lines, item.lines].map(measures);
  });
}

// Remove the mean of each 24-character sequence before pooling adjacent pairs.
// Otherwise stable differences between writers alone would raise correlation.
function adjacent(series) {
  let n = 0, x = 0, y = 0, xx = 0, yy = 0, xy = 0;
  for (const values of series) {
    const mean = values.reduce((a,b) => a+b,0) / values.length;
    for (let i=1; i<values.length; i++) {
      const a = values[i-1]-mean, b = values[i]-mean;
      n++;
      x += a;
      y += b;
      xx += a*a;
      yy += b*b;
      xy += a*b;
    }
  }
  return (xy-x*y/n)/Math.sqrt((xx-x*x/n)*(yy-y*y/n));
}

function table(measure, labels, control, collect, summarize) {
  console.log(`\n| 書き方 | ${measure} | 従来 | ${control} | 試作 |`);
  console.log('| --- | --- | ---: | ---: | ---: |');
  for (const [mode,name] of Object.entries(modes)) {
    const data = seeds.map(seed => collect({seed, mode, columns:80, air:true, memory:true}));
    labels.forEach((label,i) => {
      const row = [0,1,2].map(j => summarize(data,i,j));
      assert.ok(row.every(Number.isFinite));
      console.log(`| ${name} | ${label} | ${row.map(x => x.toFixed(3)).join(' | ')} |`);
    });
  }
}

console.log(`乱数の種 1〜${seeds.length}、各条件で同じ種を使用`);
table('「あ」の終点間の距離の中央値（109単位四方）',
  comparisons.map(([a,b]) => contexts[a]+'／'+contexts[b]), '空筆なし', endpoints,
  (data,i,j) => median(data.map(row => row[i][j])));
table(`「あ」${repeated.length}字の隣接相関（文内平均を除く）`,
  ['平均半径', '字の大きさ', '接紙時間'], '記憶なし', sequence,
  (data,i,j) => adjacent(data.map(row => row.map(item => item[j][i]))));

// Displace the first bar by (3,2). At each planned join, compare how much
// the two endpoints of that constraint moved relative to each other.
console.log('\n| 書き方 | 木の交点での平均変位差 | 補正なし | 補正あり |');
console.log('| --- | --- | ---: | ---: |');
for (const [mode,name] of Object.entries(modes)) {
  const setup = {mode, variation:0, air:false, inertia:false};
  const target = plan('木',setup).items[0].lines;
  const results = [false,true].map(correction => {
    const actual = plan('木',{...setup,slip:true,correction}).items[0].lines;
    const errors = [];
    for (let k=1; k<target.length; k++) {
      let best = Infinity, error;
      for (const [i,p] of target[0].entries()) for (const [j,q] of target[k].entries()) {
        const d = Math.hypot(p.x-q.x,p.y-q.y);
        if (d>=best) continue;
        best = d;
        const a = actual[0][i], b = actual[k][j];
        error = Math.hypot((a.x-p.x)-(b.x-q.x),(a.y-p.y)-(b.y-q.y));
      }
      errors.push(error);
    }
    return errors.reduce((x,y)=>x+y,0)/errors.length;
  });
  assert.ok(results[1] < results[0]);
  console.log('| '+name+' | 縦画と左右の払い | '+results.map(n=>n.toFixed(3)).join(' | ')+' |');
}

// Compare different takes of the same phrase. Arc-length registration avoids
// scoring the speed, sampling density, or the amount of time spent in the air.
function signature(seed,take,mode) {
  const points = [];
  for (const {lines} of plan('春の風、花がゆれる。',{seed,take,mode}).items) {
    for (const line of lines) {
      const arc = [0];
      for (let i=1; i<line.length; i++) {
        arc.push(arc[i-1]+Math.hypot(line[i].x-line[i-1].x,line[i].y-line[i-1].y));
      }
      let i=1;
      for (let k=0; k<=8; k++) {
        const l=arc.at(-1)*k/8;
        while (arc[i]<l) i++;
        const t=(l-arc[i-1])/(arc[i]-arc[i-1]);
        const a=line[i-1], b=line[i];
        points.push(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
      }
    }
  }
  return points;
}

function rms(a,b) {
  assert.equal(a.length,b.length);
  return Math.sqrt(a.reduce((sum,p,i)=>sum+(p-b[i])**2,0)/(a.length/2));
}
console.log('\n| 書き方 | 2回の筆跡の距離の中央値 | 同じ番号 | 別の番号 |');
console.log('| --- | --- | ---: | ---: |');
for (const [mode,name] of Object.entries(modes)) {
  const second = seeds.map(seed=>signature(seed,2,mode));
  const same=[], other=[];
  for (const [i,seed] of seeds.entries()) {
    const first=signature(seed,1,mode);
    same.push(rms(first,second[i]));
    other.push(rms(first,second[(i+1)%seeds.length]));
  }
  assert.ok(median(same)>0 && median(same)<median(other));
  console.log('| '+name+' | 春の風、花がゆれる。 | '+median(same).toFixed(3)+' | '+median(other).toFixed(3)+' |');
}

// In each pair the writing conditions match except for the extra landing shift.
console.log('\n| 書き方 | 始点の移動量の中央値 | 三の全画 | がの濁点 |');
console.log('| --- | --- | ---: | ---: |');
for (const [mode,name] of Object.entries(modes)) {
  const bars=[], dots=[];
  for (const seed of seeds) {
    const sample = plan('三が',{mode,seed}).items;
    const base = plan('三が',{mode,seed,landing:0}).items;
    for (const [i,item] of sample.entries()) {
      for (const [k,line] of item.lines.entries()) {
        const a = line[0], b = base[i].lines[k][0];
        const distance = Math.hypot(a.x-b.x,a.y-b.y);
        if (i===0) bars.push(distance);
        else if (k>=3) dots.push(distance);
      }
    }
  }
  assert.ok(median(bars)>median(dots) && median(dots)>0);
  console.log('| '+name+' | ずれ 0 と 60 | '+median(bars).toFixed(3)+' | '+median(dots).toFixed(3)+' |');
}

const passage = '春の風、花がゆれる。今日の空は、本当に青い。日曜日は公園で走る。';
console.log('\n| 書き方 | 書き損じのある字 | 合計（句読点込み） | 割合 |');
console.log('| --- | ---: | ---: | ---: |');
for (const [mode,name] of Object.entries(modes)) {
  let slips=0, total=0;
  for (const seed of seeds) {
    const page=plan(passage,{seed,mode,columns:10});
    assert.deepEqual(page.missing,[]);
    slips += page.items.filter(item=>item.mistake).length;
    total += page.items.length;
  }
  console.log('| '+name+' | '+slips+' | '+total+' | '+(100*slips/total).toFixed(1)+'% |');
}
