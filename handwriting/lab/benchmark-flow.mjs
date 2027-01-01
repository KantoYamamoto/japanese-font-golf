// Warm end-to-end plan() time. Includes the legacy control used by the app.
// Excludes initial loading, SVG geometry, document layout and painting.
import {readFileSync} from 'node:fs';
import {installKanji} from '../kanji.js';
import {plan} from './plan.js';

installKanji(Uint8Array.from(readFileSync(new URL('../kanji.bin',import.meta.url))).buffer);
const text = 'あの日、木の下で見た空。';
const variants = [
  ['筆の流れ0',{flow:0}],['字形・筆圧の調整前',{coordination:false,pressureMotion:false}],
  ['画の連動',{}],['実筆の補間',{raw:true}],
];
const times = variants.map(()=>[]);
const batch = 48;
for (let round=-3; round<12; round++) {
  for (let index=0; index<variants.length; index++) {
    const k = (index+round+3)%variants.length;
    const options = variants[k][1];
    const start = performance.now();
    for (let n=0; n<batch; n++) plan(text,{seed:n%16+1,take:1+Math.floor(n/16),...options});
    if (round>=0) times[k].push((performance.now()-start)/batch);
  }
}
console.log(process.version,process.platform,process.arch,text);
for (const [i,[name]] of variants.entries()) {
  const a=times[i].sort((a,b)=>a-b);
  console.log(name,((a[5]+a[6])/2).toFixed(3),'ms');
}
