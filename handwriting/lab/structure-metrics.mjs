// Measure shape variation in the finished centerlines, independently of ink width.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {installKanji} from '../kanji.js';
import {plan as render} from './plan.js';

// Keep the historical comparison in README reproducible.
const plan = (text,options)=>render(text,{...options,flow:0});

installKanji(Uint8Array.from(readFileSync(new URL('../kanji.bin',import.meta.url))).buffer);
const chars = 'あ木日の森';
const mean = xs => xs.reduce((a,b)=>a+b,0)/xs.length;
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

// Use the actual coordinates after fitting the letter on the page.
function sample(line) {
  const arc = [0];
  for (let i=1; i<line.length; i++) arc.push(arc[i-1]+distance(line[i],line[i-1]));
  let i = 1;
  return Array.from({length:33},(_,k)=>{
    const d = arc.at(-1)*k/32;
    while (arc[i]<d) i++;
    const p = line[i-1], q = line[i], t = (d-arc[i-1])/(arc[i]-arc[i-1]);
    return {x:p.x+t*(q.x-p.x),y:p.y+t*(q.y-p.y)};
  });
}

function shape({lines}) {
  const points = lines.flatMap(sample);
  const x = mean(points.map(p=>p.x)), y = mean(points.map(p=>p.y));
  return points.map(p=>({x:p.x-x,y:p.y-y}));
}

// Fit one rotation and uniform scale from a to b. The least-squares residual
// retains changes in the relative positions, angles and lengths of strokes.
function difference(a,b) {
  assert.equal(a.length,b.length);
  let dot = 0, cross = 0, aa = 0, bb = 0;
  for (const [i,p] of a.entries()) {
    const q = b[i];
    dot += p.x*q.x+p.y*q.y;
    cross += p.x*q.y-p.y*q.x;
    aa += p.x*p.x+p.y*p.y;
    bb += q.x*q.x+q.y*q.y;
  }
  const residual = bb-(dot*dot+cross*cross)/aa;
  return Math.sqrt(Math.max(0,residual)/a.length);
}

function adjacent(char,options) {
  const text = char.repeat(4)+'、'+char.repeat(4)+'。';
  const pairs = [];
  for (let take=1; take<=128; take++) {
    const {items} = plan(text,{...options,seed:314,take,columns:10});
    const points = items.map(shape);
    for (let i=1; i<items.length; i++) {
      if (items[i-1].char===char && items[i].char===char) {
        pairs.push(difference(points[i-1],points[i]));
      }
    }
  }
  assert.equal(pairs.length,768);
  return mean(pairs);
}

// Pair takes 1–2, 3–4, 5–6, 7–8. Each second take serves once as a
// same-writer comparison, and once as a different writer's comparison.
function writers(options) {
  const same = [], other = [];
  for (const take of [1,3,5,7]) {
    const draws = t => Array.from({length:32},(_,i)=>
      plan(chars,{...options,seed:i+1,take:t}).items.map(shape));
    const first = draws(take), second = draws(take+1);
    first.forEach((letters,i)=>letters.forEach((a,j)=>{
      same.push(difference(a,second[i][j]));
      other.push(difference(a,second[(i+1)%second.length][j]));
    }));
  }
  return [mean(same),mean(other)];
}

function sweep(seed,options) {
  const ratios = Array.from({length:128},(_,i)=>{
    const [,stem,,right] = plan('木',{...options,seed,take:i+1}).items[0].lines;
    return 100*distance(right[0],right.at(-1))/distance(stem[0],stem.at(-1));
  });
  const center = mean(ratios);
  return [center,Math.sqrt(mean(ratios.map(x=>(x-center)**2)))];
}

function compare(labels,measure) {
  const off = measure({structure:0}), on = measure({});
  for (const [i,label] of labels.entries()) {
    assert.ok(Number.isFinite(off[i]) && Number.isFinite(on[i]));
    console.log('| '+label+' | '+off[i].toFixed(3)+' | '+on[i].toFixed(3)+' |');
  }
}

console.log('硬筆・一文字109単位。字全体の位置、回転、大きさをそろえ、各画33点のRMS距離を組ごとに求めて平均。');
console.log('隣接は書き手314で「同じ字の連続」を128回、各字768組。書き直しは書き手1〜32で「あ木日の森」を各8回、同じ番号と次の番号で各640組。');
console.log('| 比較 | 字形の変化 0 | 初期設定 |');
console.log('| --- | ---: | ---: |');
for (const char of chars) compare(['隣接する「'+char+'」'],options=>[adjacent(char,options)]);
compare(['書き直し・同じ番号','書き直し・別の番号'],writers);
for (const seed of [314,1]) {
  const label = '「木」の縦画を100とした右払いの長さ（始終点間、書き手'+seed+'、128回）';
  compare([label+'の平均',label+'の標準偏差'],options=>sweep(seed,options));
}
