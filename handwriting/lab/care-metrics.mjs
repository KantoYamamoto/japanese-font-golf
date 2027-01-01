// Compare the motion of individual bars of 三 across repeated takes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {installKanji} from '../kanji.js';
import {plan as render} from './plan.js';

// Keep the historical comparison in README reproducible.
const plan = (text,options)=>render(text,{...options,flow:0});

installKanji(Uint8Array.from(readFileSync(new URL('../kanji.bin',import.meta.url))).buffer);
const mean = xs => xs.reduce((sum,x)=>sum+x,0)/xs.length;
const variance = xs => {
  const center = mean(xs);
  return mean(xs.map(x=>(x-center)**2));
};

// Fit one similarity transform to all six endpoints. Never align each stroke
// individually: doing so would remove precisely the placement errors of interest.
function centered(lines) {
  const ends = lines.flatMap(line=>[line[0],line.at(-1)]);
  const x = mean(ends.map(p=>p.x)), y = mean(ends.map(p=>p.y));
  return lines.map(line=>line.map(p=>({x:p.x-x,y:p.y-y})));
}

function align(lines, reference) {
  const sample = centered(lines);
  let dot = 0, cross = 0, norm = 0;
  for (const [i,line] of sample.entries()) for (const k of [0,-1]) {
    const p = line.at(k), q = reference[i].at(k);
    dot += p.x*q.x+p.y*q.y;
    cross += p.x*q.y-p.y*q.x;
    norm += p.x*p.x+p.y*p.y;
  }
  return sample.map(line=>line.map(({x,y})=>({
    x:(dot*x-cross*y)/norm, y:(cross*x+dot*y)/norm,
  })));
}

function describe(line) {
  const a = line[0], b = line.at(-1);
  const dx = b.x-a.x, dy = b.y-a.y, length = Math.hypot(dx,dy);
  assert.ok(dx>0); // No angle wraparound for these left-to-right strokes.
  // Sample at equal distances along the rendered centerline. Express the
  // height relative to this stroke's chord, independent of the chord's angle.
  const arc = [0];
  for (let i=1; i<line.length; i++) {
    arc.push(arc[i-1]+Math.hypot(line[i].x-line[i-1].x,line[i].y-line[i-1].y));
  }
  let i = 1;
  const offsets = Array.from({length:31},(_,k)=>{
    const d = arc.at(-1)*(k+1)/32;
    while (arc[i]<d) i++;
    const t = (d-arc[i-1])/(arc[i]-arc[i-1]);
    const p = line[i-1], q = line[i];
    return (dx*(p.y+t*(q.y-p.y)-a.y)-dy*(p.x+t*(q.x-p.x)-a.x))/length;
  });
  return [a.x,a.y,Math.atan2(dy,dx)*180/Math.PI,length,...offsets];
}

function spread(takes) {
  // Center separately at every position to exclude a recurring personal bow.
  const [x,y,angle,length,...offsets] = takes[0].map((_,i)=>variance(takes.map(v=>v[i])));
  return [x+y,angle,length,mean(offsets)];
}

const count = 128;
console.log('「三」を書き手314で各128回。空筆と書き損じはオフ。距離は109単位四方。');
console.log('| 書き方 | 丁寧さ | 画 | 始点のばらつき | 角度（度） | 長さ | 線の曲がりのばらつき |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
const tools = {pen:'硬筆',brush:'毛筆',quick:'速書き'};
for (const [mode,name] of Object.entries(tools)) {
  const options = {mode,seed:314,air:false,mistakes:false};
  const ref = centered(plan('三',{...options,care:1,variation:0}).items[0].lines);
  for (const care of [0,1]) {
    const trials = Array.from({length:count},(_,i)=>{
      const lines = plan('三',{...options,care,take:i+1}).items[0].lines;
      return align(lines,ref).map(describe);
    });
    const bars = ref.map((_,k)=>spread(trials.map(trial=>trial[k])));
    const pooled = bars[0].map((_,j)=>mean(bars.map(row=>row[j])));
    for (const [index,row] of [...bars,pooled].entries()) {
      const label = index===bars.length ? '全画' : index+1;
      assert.ok(row.every(Number.isFinite));
      const values = row.map(x=>Math.sqrt(x).toFixed(3));
      console.log('| '+[name,100*care,label,...values].join(' | ')+' |');
    }
  }
}

console.log('\n「日」の左側で、上下の横画の間を100としたときの中央の横画の始点。書き手と試行条件は「三」と同じ。');
console.log('| 書き方 | 丁寧さ | 上からの平均位置 | 標準偏差 |');
console.log('| --- | ---: | ---: | ---: |');
for (const [mode,name] of Object.entries(tools)) {
  for (const care of [0,1]) {
    const heights = Array.from({length:count},(_,i)=>{
      const options = {mode,seed:314,care,take:i+1,air:false,mistakes:false};
      const [,top,bar,base] = plan('日',options).items[0].lines;
      return 100*(bar[0].y-top[0].y)/(base[0].y-top[0].y);
    });
    console.log('| '+[name,100*care,mean(heights).toFixed(2),Math.sqrt(variance(heights)).toFixed(3)].join(' | ')+' |');
  }
}
