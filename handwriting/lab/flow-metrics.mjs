// A controlled comparison of synthetic writers. The classifier sees only
// centerlines, never the seed, timing, pen width or simulator state.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {installKanji} from '../kanji.js';
import {plan} from './plan.js';

installKanji(Uint8Array.from(readFileSync(new URL('../kanji.bin',import.meta.url))).buffer);
const sentence = 'あの日、木の下で見た空。';
const run = '木'.repeat(8);
const series = (n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const mean = xs=>xs.reduce((sum,x)=>sum+x,0)/xs.length;
const average = rows=>rows[0].map((_,i)=>mean(rows.map(row=>row[i])));
const distance = (p,q)=>Math.hypot(p.x-q.x,p.y-q.y);

// Recompute arc lengths after the final fit. Each stroke has equal weight.
function sample(line) {
  const arc = [0];
  for (let i=1; i<line.length; i++) arc.push(arc[i-1]+distance(line[i-1],line[i]));
  let j = 1;
  return series(17,k=>{
    const d = arc.at(-1)*k/16;
    while (arc[j]<d) j++;
    const a = line[j-1], b = line[j], t = (d-arc[j-1])/(arc[j]-arc[j-1]);
    return [a.x+t*(b.x-a.x),a.y+t*(b.y-a.y)];
  });
}

function shapes(options) {
  const {items} = plan(sentence,options);
  assert.equal(items.map(item=>item.char).join(''),sentence);
  return items.filter(item=>!'、。'.includes(item.char)).map(({lines})=>{
    const points = lines.flatMap(sample), [cx,cy] = average(points);
    return points.map(([x,y])=>[x-cx,y-cy]);
  });
}

// All conditions use the same neutral template, independent of the test set.
// Match each letter's rotation and RMS radius. Divide by sqrt(n) so the
// squared Euclidean distance is a mean squared distance for this letter.
const reference = shapes({flow:0,variation:0});
function align(points,i) {
  let dot=0, cross=0, size=0, target=0;
  assert.equal(points.length,reference[i].length);
  for (const [j,[x,y]] of points.entries()) {
    const [a,b] = reference[i][j];
    dot += x*a+y*b;
    cross += x*b-y*a;
    size += x*x+y*y;
    target += a*a+b*b;
  }
  const scale = Math.sqrt(target/(size*points.length))/Math.hypot(dot,cross);
  return points.flatMap(([x,y])=>[scale*(dot*x-cross*y),scale*(cross*x+dot*y)]);
}
const squared = (a,b)=>a.reduce((s,x,i)=>s+(x-b[i])**2,0);

function rhythm(options) {
  const {items,rows} = plan(run+'。'+run,options);
  assert.equal(rows,1);
  return items.filter(item=>item.char==='木').map(({lines})=>{
    const a = lines[0][0], b = lines[0].at(-1);
    let width = 0, length = 0;
    for (const line of lines) for (let i=1; i<line.length; i++) {
      const p = line[i-1], q = line[i], d = distance(p,q);
      width += d*(p.r+q.r);
      length += d;
    }
    return [Math.atan2(a.y-b.y,b.x-a.x),width/length];
  });
}

// Each position is already centered across takes of that writer. Pool
// matching pairs across the writers, separating the pause from other pairs.
function correlation(rows,pause) {
  let xx=0, yy=0, xy=0;
  for (const row of rows) for (let i=1; i<row.length; i++) {
    if ((i===run.length)!==pause) continue;
    const x=row[i-1], y=row[i];
    xx+=x*x; yy+=y*y; xy+=x*y;
  }
  return xy/Math.sqrt(xx*yy);
}

function measure(options) {
  const tests = [], changes = [], channels = [[],[]];
  const prototypes = series(32,writer=>{
    const takes = series(8,i=>({...options,mode:'pen',columns:20,seed:writer+1,take:i+1}));
    const letters = takes.map(opts=>shapes(opts).map(align));
    for (let i=4; i<8; i++) {
      tests.push({writer,points:letters[i].flat()});
      if (i%2) letters[i].forEach((p,j)=>changes.push(Math.sqrt(squared(p,letters[i-1][j]))));
    }
    const repeats = takes.map(rhythm);
    channels.forEach((rows,k)=>{
      const values = repeats.map(row=>row.map(pair=>pair[k]));
      const baseline = average(values);
      for (const row of values) rows.push(row.map((x,i)=>x-baseline[i]));
    });
    return average(letters.slice(0,4).map(row=>row.flat()));
  });
  const correct = tests.filter(({writer,points})=>{
    const scores = prototypes.map(p=>squared(points,p));
    return scores.indexOf(Math.min(...scores))===writer;
  }).length;
  assert.equal(changes.length,32*2*10);
  const values = [mean(changes),...channels.flatMap(rows=>[correlation(rows,false),correlation(rows,true)])];
  assert.ok(values.every(Number.isFinite));
  return [correct+'/'+tests.length+' ('+(100*correct/tests.length).toFixed(1)+'%)',...values.map(v=>v.toFixed(3))];
}

const results = [{flow:0},{},{raw:true},{flow:1}].map(measure);
console.log('硬筆、架空の書き手1〜32。実筆や自然さを評価する試験ではありません。');
console.log('「'+sentence+'」の句読点を除く10字を位置・回転・大きさでそろえ、1〜4回の平均に最も近い書き手を5〜8回で判定。');
console.log('各画17点。字形の差は5・6回目と7・8回目の対応点のRMS距離を640字で平均。一文字109単位。');
console.log('「木」8字、句点、さらに8字。書き手・位置ごとの8回平均を引き、隣接3,584組と句点を挟む256組で相関を計算。');
console.log('| 指標 | 前の試作 | 画の連動75 | 実筆の補間75 | 画の連動100 |');
console.log('| --- | ---: | ---: | ---: | ---: |');
const labels = ['書き手の正解数','字形の差','横画の角度・隣接','横画の角度・句点越し','平均線幅・隣接','平均線幅・句点越し'];
labels.forEach((label,i)=>console.log('| '+[label,...results.map(row=>row[i])].join(' | ')+' |'));
