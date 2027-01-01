"""Compare isolated kana with the local Handwritten Stroke LOD training cache.

Requires NumPy and Node.js. Single-character records have no writer IDs. These
in-sample measurements describe pooled shapes, not variation within one writer,
pen-up trajectories, pressure, legibility, or perceived naturalness.
"""
import argparse
import json
from pathlib import Path
import subprocess
import sys

import numpy as np

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))
from train import KANA, load, ordered, resample

EXTRACT = """
import {plan} from './lab/plan.js';
const [text,value,first] = process.argv.slice(1);
const options = JSON.parse(value);
const out = {};
for (const c of text) {
  out[c] = Array.from({length:64},(_,i)=>{
    const page = plan(c,{seed:i+Number(first),take:1,mode:'pen',...options});
    return page.items[0].lines.map(l=>l.map(p=>[p.x,p.y]));
  });
}
console.log(JSON.stringify(out));
"""


def render(options, first=1, text=KANA):
    command = ['node', '--input-type=module', '-e', EXTRACT, text, json.dumps(options),str(first)]
    data = json.loads(subprocess.check_output(command, cwd=ENGINE))
    return {c: [[np.asarray(p) for p in row] for row in rows] for c, rows in data.items()}


def norm(x):
    return np.linalg.norm(x, axis=-1)


def spread(x):
    # Root mean of the summed x and y sample variances at corresponding points.
    return np.mean(x.var(axis=0, ddof=1).sum(axis=-1))**.5


def correlations(x, y):
    # A separate Pearson coefficient over samples for each stroke pair.
    return [np.corrcoef(a, b)[0, 1] for a, b in zip(x.T, y.T, strict=True)]


def report(dataset):
    letters, multi = [], []
    pairs = {'隣接画の長さ同士': [], '隣接画の横幅同士': [], '前画の長さと画間距離': []}
    for c in KANA:
        # Same arc-length grid regardless of recording density. Preserve aspect
        # and orientation. The longest side of the resampled box is 80 units.
        xy = np.array([[resample(p, 17) for p in row] for row in dataset[c]])
        left = xy.min(axis=(1, 2), keepdims=True)
        size = xy.max(axis=(1, 2), keepdims=True) - left
        xy = (xy - left - size/2) * 80 / size.max(axis=-1, keepdims=True)
        center = xy.mean(axis=2, keepdims=True)
        a, b = xy[:, :, 0], xy[:, :, -1]
        arc = norm(np.diff(xy, axis=2)).sum(axis=2)
        width = np.ptp(xy[..., 0], axis=2)
        letters.append({
            '始点': spread(a),
            '終点': spread(b),
            '弧長の中点': spread(xy[:, :, 8]),
            '画の重心': spread(center),
            '画の重心を引いた画内の位置': spread(xy - center),
            '全点の位置': spread(xy),
            '画の長さ': arc.std(axis=0, ddof=1).mean(),
            '弦長 / 弧長': (norm(a - b)/arc).std(axis=0, ddof=1).mean(),
            'log(幅 / 高さ)': np.log(size[..., 0]/size[..., 1]).std(ddof=1),
        })
        if xy.shape[1] > 1:
            # The cache records the points either side of a pen lift. Only
            # their displacement is known, not the path followed between them.
            gap = a[:, 1:] - b[:, :-1]
            multi.append({
                '前画の終点から次画の始点への変位': spread(gap),
                '画間距離（上記変位の大きさ）': norm(gap).std(axis=0, ddof=1).mean(),
                '隣接画の重心間の変位': spread(np.diff(center, axis=1)),
            })
            pairs['隣接画の長さ同士'] += correlations(arc[:, :-1], arc[:, 1:])
            pairs['隣接画の横幅同士'] += correlations(width[:, :-1], width[:, 1:])
            pairs['前画の長さと画間距離'] += correlations(arc[:, :-1], norm(gap))
    assert len(letters) == 46 and len(multi) == 35 and all(len(v) == 58 for v in pairs.values())
    out = {name: np.mean([r[name] for r in group]) for group in (letters, multi) for name in group[0]}
    out.update({name: np.mean(values) for name, values in pairs.items()})
    if not np.isfinite(list(out.values())).all():
        raise ValueError('A shape statistic is undefined. Check for zero-length strokes or zero variance.')
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path, help='Complete Handwritten Stroke LOD cache from train.py')
    args = parser.parse_args()
    if not all((args.cache/f'{ord(c):04x}.json').is_file() for c in KANA):
        parser.error('Run train.py to populate the local cache first.')
    real = {c: [ordered(*row) for row in rows] for c, rows in load(args.cache).items()}
    variants = [{'flow': 0}, {}, {'raw': True}, {'raw': True, 'restore': False}, {'flow': 1}]
    runs = [report(real), *(report(render(option)) for option in variants)]
    print('学習用の実筆462例と、硬筆の書き手1〜64の各1回目を比較。各画を弧長で17点、字の長辺を80に正規化。')
    print('位置は座標ごとの不偏分散の和を平均した平方根、長さと比率は標本標準偏差。46字の平均、画間は35字の平均。')
    print('末尾3項目は隣り合う2画ごとの相関係数を58組で平均。')
    print('| 指標 | 実筆 | 前の試作 | 画の連動75 | 実筆の補間75 | 補間・補正なし | 画の連動100 |')
    print('| --- | ---: | ---: | ---: | ---: | ---: | ---: |')
    for name in runs[0]:
        print('| ' + name + ' | ' + ' | '.join(f'{r[name]:.3f}' for r in runs) + ' |')


if __name__ == '__main__':
    main()
