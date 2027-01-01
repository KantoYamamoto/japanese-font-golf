"""Compare kana centerline aspect ratios with pooled Handwritten Stroke LOD."""
import argparse
import json
from pathlib import Path
import subprocess

import numpy as np

from compare_kana import ENGINE, KANA, load, ordered

MEASURE = """
import {readFileSync} from 'node:fs';
import {installKanji} from './kanji.js';
import {plan} from './lab/plan.js';
installKanji(Uint8Array.from(readFileSync('kanji.bin')).buffer);
function ratio(item) {
  const p = item.lines.flat();
  const length = k=>Math.max(...p.map(q=>q[k]))-Math.min(...p.map(q=>q[k]));
  return length('x')/length('y');
}
const [alphabet,mode,method] = process.argv.slice(1);
const opts = {mode,raw:method==='raw',columns:10};
const example = 'あの日、見上げた空。\\nあの木の下で、また。';
const first = [true,false].map(habits=>ratio(plan(example,{...opts,habits}).items[0]));
const rows = {};
for(const c of alphabet) {
  rows[c] = Array.from({length:64},(_,i)=>ratio(plan(c,{...opts,seed:i+65}).items[0]));
}
const opening = Array.from({length:16},(_,i)=>ratio(plan(example,{...opts,take:i+1}).items[0]));
console.log(JSON.stringify({first,opening,rows}));
"""


def compare(engine, mode, raw, samples):
    args = ['node','--input-type=module','-e',MEASURE,KANA,mode,'raw' if raw else 'joint']
    out = json.loads(subprocess.check_output(args, cwd=engine))
    # Compare each kana with its own data. Give wide and narrow characters
    # equal weight and treat reciprocal changes symmetrically in log space.
    ratios = np.array([out['rows'][c] for c in KANA])
    assert (ratios > 0).all() and np.isfinite(ratios).all()
    actual = np.log(ratios)
    target = np.array([np.log(r).mean() for r in samples])
    bias = actual.mean(axis=1)-target
    low = np.array([min(r) for r in samples])
    high = np.array([max(r) for r in samples])
    width = ratios / low[:,None]
    print(mode,'raw' if raw else 'joint', 'seed314 first あ habits on/off',
          np.round(100*np.array(out['first']),1),'take 1..16',
          np.round(100*np.percentile(out['opening'],[0,50,100]),1))
    print('  46 kana geometric mean bias %',round(100*np.expm1(bias.mean()),2),
          'mean |log-bias|',round(np.abs(bias).mean(),4),
          'below observed min',int((width<1).sum()),'below min*0.9',int((width<.9).sum()),
          'above max*1.1',int((ratios>1.1*high[:,None]).sum()))
    print('  narrowest relative to sample min',
          ' '.join(f'{KANA[i]} {width[i].min():.2f}' for i in np.argsort(width.min(axis=1))[:6]))
    print('  あ [min,mean,max]',np.round(100*np.array([ratios[0].min(),ratios[0].mean(),ratios[0].max()]),1))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path)
    parser.add_argument('--engine', type=Path, default=ENGINE, help='handwriting directory to test')
    parser.add_argument('--raw', action='store_true')
    args = parser.parse_args()
    data = load(args.cache)
    def ratio(row):
        w,h = np.ptp(np.concatenate(ordered(*row)),axis=0)
        return w/h
    samples = [list(map(ratio,data[c])) for c in KANA]
    print('実筆のあ [min,mean,max]',np.round(100*np.array([min(samples[0]),np.mean(samples[0]),max(samples[0])]),1))
    for mode in ('pen','brush','quick'):
        compare(args.engine,mode,args.raw,samples)


if __name__ == '__main__':
    main()
