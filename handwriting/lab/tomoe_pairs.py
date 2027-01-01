"""Compare paired dictionary entries with two takes of the same generated kanji.

tomoe_data has no writer or take identifiers. These paired entries describe
differences between records, not a measured within-writer distribution.
"""
import argparse
from collections import defaultdict
from itertools import combinations
import json
from pathlib import Path
import subprocess

import numpy as np

from parallel_real import ENGINE, records

EXTRACT = """
import {readFileSync} from 'node:fs';
import {installKanji} from './kanji.js';
import {plan} from './lab/plan.js';
installKanji(Uint8Array.from(readFileSync('kanji.bin')).buffer);
const options = {mode:'pen',coordination:false,pressureMotion:false};
const out = {};
for (const char of process.argv[1]) {
  function draw(seed,take,overrides={}) {
    const item = plan(char,{...options,seed,take,...overrides}).items[0];
    if (!item) return [];
    const points = item.lines.flat();
    const axis = field => {
      const x = points.map(p=>p[field]), a = Math.min(...x), b = Math.max(...x);
      return [(a+b)/2,b-a];
    };
    const [x,w] = axis('x'), [y,h] = axis('y'), scale = 100/Math.max(w,h);
    return item.lines.map(line=>{
      const a=line[0], b=line.at(-1);
      let arc=0;
      for(let i=1;i<line.length;i++)
        arc+=Math.hypot(line[i].x-line[i-1].x,line[i].y-line[i-1].y);
      return [(a.x-x)*scale,(a.y-y)*scale,(b.x-x)*scale,(b.y-y)*scale,arc*scale];
    });
  }
  out[char] = [draw(1,1,{variation:0}),Array.from({length:32},(_,i)=>
    [draw(i+1,1),draw(i+1,2)])];
}
console.log(JSON.stringify(out));
"""


def features(strokes):
    # records() already sets the longer side of each character to 100.
    p = np.vstack(strokes)
    origin = (p.max(0)+p.min(0))/2
    return np.array([[*(s[0]-origin), *(s[-1]-origin),
                      np.linalg.norm(np.diff(s, axis=0), axis=1).sum()] for s in strokes])


def chords(x):
    d = x[..., 2:4] - x[..., :2]
    return np.linalg.norm(d, axis=-1), np.arctan2(d[..., 1], d[..., 0])


def wrap(a):
    return np.degrees(np.arctan2(np.sin(a), np.cos(a)))


def changes(x):
    length, angle = chords(x)
    return np.stack([length[:, 1]-length[:, 0], wrap(angle[:, 1]-angle[:, 0])], axis=-1)


def summarize(label, data, paired):
    # Pool over the same stroke indices. Each simulator seed contributes
    # one difference for each index. Correlations are descriptive only.
    values = np.concatenate(data)
    twins = np.concatenate(paired)
    print(label, '弦長差・角度差（度）の絶対値中央値',
          np.median(abs(values), axis=0).round(3))
    print('  近い向きの画同士の差の相関（弦長・角度）',
          [round(float(np.corrcoef(twins[:, :, j].T)[0, 1]), 3) for j in range(2)])
    print('  画同士の相対角の変化の絶対値中央値（度）',
          round(float(np.median(abs(twins[:, 1, 1]-twins[:, 0, 1]))), 3))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('tdic', type=Path)
    args = parser.parse_args()
    bank = defaultdict(list)
    for c, strokes in records(args.tdic):
        bank[c].append(features(strokes))
    pairs = {c: np.stack(rows) for c, rows in bank.items()
             if len(rows) == 2 and len(rows[0]) == len(rows[1])}
    print('漢字で同じ画数の2例がある字', len(pairs))
    cmd = ['node', '--input-type=module', '-e', EXTRACT, ''.join(pairs)]
    simulated = json.loads(subprocess.check_output(cmd, cwd=ENGINE))
    strokes, neighbors = [[], []], [[], []]
    used, count, compared = [], 0, 0
    for c, pair in pairs.items():
        neutral, takes = simulated[c]
        if len(neutral) != pair.shape[1]:
            continue
        # Reject turns, short marks and likely order mismatches. Select once
        # against the neutral glyph, before inspecting either generated take.
        rows = np.vstack([pair, [neutral]])
        length, angle = chords(rows)
        match = ((length >= 18) & (length >= .97*rows[..., 4]) &
                 (abs(wrap(angle-angle[-1])) <= 25) &
                 (np.linalg.norm(rows[..., :2]-rows[-1, :, :2], axis=2) <= 25) &
                 (np.linalg.norm(rows[..., 2:4]-rows[-1, :, 2:4], axis=2) <= 25))
        ids = np.flatnonzero(match.all(axis=0))
        if not len(ids):
            continue
        used.append(c)
        count += len(ids)
        together = [(i, j) for i, j in combinations(ids, 2)
                    if abs(wrap(angle[-1, i]-angle[-1, j])) <= 15]
        compared += len(together)
        for k, x in enumerate((pair[None], np.asarray(takes))):
            delta = changes(x)
            strokes[k].append(delta[:, ids].reshape(-1, 2))
            if together:
                neighbors[k].append(delta[:, together].reshape(-1, 2, 2))
    print('比較対象', ''.join(used), len(used), '字', count, '画', compared, '組')
    summarize('Tomoe 筆者不明の2例', strokes[0], neighbors[0])
    summarize('生成 連動と筆圧の追加モデルを切った硬筆で書き手1〜32の各1回目と2回目',
              strokes[1], neighbors[1])


if __name__ == '__main__':
    main()
