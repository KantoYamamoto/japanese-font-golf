// Measure angles relative to the neighbouring bar in the same glyph.
import {readFileSync} from 'node:fs';
import {installKanji} from '../kanji.js';
import {plan} from './plan.js';

installKanji(Uint8Array.from(readFileSync(new URL('../kanji.bin',import.meta.url))).buffer);
const median = a => {
  const sorted = a.toSorted((a,b)=>a-b);
  return (sorted[Math.floor((a.length-1)/2)]+sorted[Math.floor(a.length/2)])/2;
};
const metrics = [
  ['前の試作',{flow:0}],['追加なし',{parallel:0}],['65',{}],
  ['100',{parallel:1}],['丁寧さ100',{care:1}],['丁寧さ0',{care:0}],
];
console.log('硬筆、書き手1〜32、各8回。隣接する横画の角度差の絶対値の中央値（度）。');
console.log('目は内側2本。田は左・中央の縦画。三の間隔差は上下の間隔の差の絶対値を全高に対する割合で表示。');
console.log('| 設定 | 二 | 三 | 目 | 田 | 三の間隔差 |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: |');
for (const [name,settings] of metrics) {
  const values = [[],[],[],[],[]];
  for (let seed=1;seed<=32;seed++) for (let take=1;take<=8;take++) {
    const lines = plan('二三目田',{...settings,seed,take}).items.map(item=>item.lines);
    const angle = l=>180/Math.PI*Math.atan2(l.at(-1).y-l[0].y,l.at(-1).x-l[0].x);
    const diff = (k,i,j)=>values[k].push(Math.abs(angle(lines[k][i])-angle(lines[k][j])));
    diff(0,0,1);
    diff(1,0,1);
    diff(1,1,2);
    diff(2,2,3);
    diff(3,0,2);
    const [a,b,c] = lines[1].map(l=>(l[0].y+l.at(-1).y)/2);
    values[4].push(100*Math.abs((b-a)-(c-b))/(c-a));
  }
  console.log('| '+name+' | '+values.map(a=>median(a).toFixed(2)).join(' | ')+'% |');
}
