// node lab/variation-metrics.mjs [pen|brush|quick] [joint|raw] [path/to/handwriting]
// Group by writer AND character before measuring drift. Opposite shifts
// would cancel if all occurrences were first pooled into a single mean.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const [mode='pen',method='joint',directory] = process.argv.slice(2);
if (!['pen','brush','quick'].includes(mode) || !['joint','raw'].includes(method)) {
  throw Error('Expected pen, brush or quick, followed by joint or raw');
}
const base = directory ? pathToFileURL(resolve(directory)+'/') : new URL('../',import.meta.url);
const {installKanji} = await import(new URL('kanji.js',base));
const {plan} = await import(new URL('lab/plan.js',base));
const {characters} = await import(new URL('model.js',base));
installKanji(Uint8Array.from(readFileSync(new URL('kanji.bin',base))).buffer);

const seeds = [314,65,66,67,68,69,70,71];
const takes = 16;
const mean = a=>a.reduce((s,x)=>s+x,0)/a.length;
function sd(values) {
  const center = mean(values);
  return Math.sqrt(mean(values.map(x=>(x-center)**2)));
}
function width({lines}) {
  const points = lines.flat();
  const extent = k=>Math.max(...points.map(p=>p[k]))-Math.min(...points.map(p=>p[k]));
  const value = 100*extent('x')/extent('y');
  if (!Number.isFinite(value) || value<=0) throw Error('Invalid stroke bounds');
  return value;
}

console.log(mode,method,'writers',seeds.join(','),takes,'takes,',characters.length,'letters');
console.log('level |mean shift| within SD between SD opening あ mean / SD (128 takes)');
let baseline;
for (const variation of [0,.5,.86,1]) {
  const options = {mode,raw:method==='raw',columns:10,variation};
  const groups = seeds.map(seed=>{
    const rows = Array.from(characters,()=>[]);
    for (let take=1;take<=takes;take++) {
      const {items,missing} = plan(characters,{...options,seed,take});
      if (missing.length || items.length!==rows.length) throw Error('Missing letter');
      items.forEach((item,k)=>rows[k].push(width(item)));
    }
    return rows;
  });
  const means = groups.flat().map(mean);
  baseline ??= means;
  const drift = mean(means.map((x,i)=>Math.abs(x-baseline[i])));
  const within = mean(groups.flat().map(sd));
  const between = mean(Array.from(characters,(_,k)=>sd(groups.map(g=>mean(g[k])))));
  const opening = Array.from({length:128},(_,i)=>
    width(plan('あの日',{...options,seed:314,take:i+1}).items[0]));
  console.log(variation*100,...[drift,within,between,mean(opening),sd(opening)].map(x=>x.toFixed(3)));
}
