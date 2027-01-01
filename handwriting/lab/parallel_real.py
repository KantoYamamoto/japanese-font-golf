"""Measure neighboring straight runs in tomoe_data and isolated kana records.

Run with NumPy, Node.js, all.tdic and the local train.py cache. Positions use
screen coordinates and the longer side of each glyph is 100. Pooled samples
describe neither individual writers' repeatability nor perceived naturalness.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

import numpy as np

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))
from train import KANA, load, ordered, resample

# Stroke and segment, both one-based. The last digit identifies the segment.
# The top edges in 日, 目 and 書 precede a turn. 川's left sweep turns halfway.
GROUPS = {
    '三': [('横', '11 21 31')],
    '二': [('横', '11 21')],
    '日': [('横', '21 31 41'), ('縦', '11 22')],
    '目': [('横', '21 31 41 51'), ('縦', '11 22')],
    '川': [('縦', '11 21 31')],
    '書': [('横', '11 21 31 51 61'), ('横', '81 91 101')],
}

EXTRACT = """
import {readFileSync} from 'node:fs';
import {installKanji} from './kanji.js';
import {plan} from './lab/plan.js';
installKanji(Uint8Array.from(readFileSync('kanji.bin')).buffer);
const trial = (c,opts)=>{
  const item = plan(c,opts).items[0];
  if (!item) return [];
  const points = item.lines.flat();
  const range = k=>{
    const v = points.map(p=>p[k]), min = Math.min(...v), max = Math.max(...v);
    return [(min+max)/2,max-min];
  };
  const [x,w] = range('x'), [y,h] = range('y'), scale = 100/Math.max(w,h);
  return item.lines.map(line=>{
    let length=0;
    for (let i=1;i<line.length;i++)
      length+=Math.hypot(line[i].x-line[i-1].x,line[i].y-line[i-1].y);
    const a=line[0], b=line.at(-1);
    // Only the neutral trial uses this straightness cutoff.
    if (opts.variation===0 && Math.hypot(b.x-a.x,b.y-a.y)<.97*length) return [];
    return [a,b].map(p=>[(p.x-x)*scale,(p.y-y)*scale]);
  });
};
const out = {};
const seed = Number(process.argv[2]);
let take = 1;
for (const c of process.argv[1]) {
  out[c]=[{variation:0},{flow:0},{parallel:0},{},{parallel:1}].map(opts=>trial(c,{...opts,seed,take}));
  if (process.argv[3]==='series') take++;
}
console.log(JSON.stringify(out));
"""


def records(path):
    # Same snapshot as train_kanji.py, without requiring the KanjiVG build tools.
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != '41d50c6ae4df24bac0c53f9ddc8a3d1eb96e436c4ab544b8c5b9b61dc267e8f4':
        raise ValueError('Expected the pinned tomoe_data all.tdic file')
    rows = data.decode().splitlines()
    for i, c in enumerate(rows):
        if len(c) == 1 and '一' <= c <= '\u9fff':
            count = int(rows[i+1][1:])
            paths = [np.array(re.findall(r'\((-?\d+) (-?\d+)\)', row), float)
                     for row in rows[i+2:i+2+count]]
            points = np.concatenate(paths)
            size = np.ptp(points, axis=0).max()
            yield c, [p*100/size for p in paths]


def line(p):
    x, y = p.mean(axis=0)
    u = p[-1]-p[0] if len(p) == 2 else np.linalg.svd(p-[x, y], full_matrices=False)[2][0]
    slope = u[1]/u[0]
    return p[:, 0].min(), p[:, 0].max(), slope, y-slope*x


def stats(lines):
    lo, hi = max(r[0] for r in lines), min(r[1] for r in lines)
    m, b = np.array(lines)[:, 2:].T
    return np.degrees(np.arctan(m)), np.diff(m*(.5*(lo+hi))+b), hi-lo


def fmt(values):
    return '/'.join(f'{v:.2f}' for v in values)


def examples(c, strokes):
    for direction, names in GROUPS[c]:
        group = []
        for name in names.split():
            i, j = int(name[:-1])-1, int(name[-1])-1
            p = strokes[i][j:j+2]
            group.append(line(p[:, ::-1] if direction == '縦' else p))
        angles, gaps, span = stats(group)
        assert span > 0 and min(gaps) > 0
        print(c, direction, '角度', fmt(angles), '隣接角度差', fmt(abs(np.diff(angles))),
              '中央の間隔', fmt(gaps), '間隔の比率', fmt(gaps/gaps.sum()*100))


def survey(paths):
    # Whole two-point strokes spanning at least 20 units and within 15° of
    # the axis. Keep noncrossing neighbors with substantial overlap.
    runs = {}
    for i, p in enumerate(paths):
        if len(p) != 2:
            continue
        x, y = abs(p[1]-p[0])
        if x >= 20 and y <= .268*x:
            runs[i] = line(p)
    for i, a in runs.items():
        for j, b in runs.items():
            if j >= i:
                break
            lo, hi = max(a[0], b[0]), min(a[1], b[1])
            if hi-lo < .5*min(a[1]-a[0], b[1]-b[0]):
                continue
            x = (lo+hi)/2
            u, v = sorted((a[2]*x+a[3], b[2]*x+b[3]))
            if not 5 <= v-u <= 50:
                continue
            if any(r[0] <= x <= r[1] and u < r[2]*x+r[3] < v for r in runs.values()):
                continue
            if abs((a[2]-b[2])*(hi-lo)) < 2*(v-u):
                yield i, j


def metrics(a, b):
    # Measure the same endpoint chords even when a trial bends a little.
    if a[0, 0] == a[1, 0] or b[0, 0] == b[1, 0]:
        return None
    first, second = line(a), line(b)
    angles, gaps, span = stats([first, second])
    if span <= 0 or gaps[0] == 0:
        return None
    drift = 100*abs((first[2]-second[2])*span/gaps[0])
    return abs(angles[1]-angles[0]), drift


def compare(candidates, seed, series):
    chars = ''.join(sorted(set(c for c, _, _ in candidates)))
    command = ['node', '--input-type=module', '-e', EXTRACT, chars, str(seed), 'series' if series else 'first']
    rendered = json.loads(subprocess.check_output(command, cwd=ENGINE))
    rows, seen, missing = [], set(), 0
    for c, real, pairs in candidates:
        neutral, *trials = [[np.array(p) for p in group] for group in rendered[c]]
        if len(neutral) != len(real):
            continue
        points = np.concatenate(real)
        center = (points.max(0) + points.min(0))/2
        # Match stroke indices once, using only the reference and the neutral
        # drawing. Reject ambiguous stroke order or shifted components.
        for i, j in pairs.intersection(survey(neutral)):
            if any(np.linalg.norm(real[k]-center-neutral[k], axis=1).max() > 25 for k in (i, j)):
                continue
            row = [metrics(s[i], s[j]) for s in [real, *trials]]
            if None in row:
                missing += 1
                continue
            rows.append(row)
            seen.add(c)
    runs = '字ごとに回数を進める' if series else '全て1回目'
    print(f'対応する横画 {len(seen)}字 {len(rows)}組。硬筆、書き手{seed}、{runs}。測定不可 {missing}組。')
    print('実筆と基準形の両方で選んだ同じ画順の組を比較。各画の始点と終点を直線で結びます。')
    print('角度差は絶対値。間隔差は横画の重なる範囲で、左右の端の間隔の差の絶対値を中央の間隔で割った値です。')
    print('| 条件 | 角度差 中央値（度） | 90%点 | 間隔差 中央値（%） | 90%点 |')
    print('| --- | ---: | ---: | ---: | ---: |')
    labels = ['実筆', '前の試作', 'ずれ 0', 'ずれ 65', 'ずれ 100']
    for name, values in zip(labels, np.array(rows).transpose(1, 2, 0), strict=True):
        numbers = [q for x in values for q in np.percentile(x, [50, 90])]
        print('| ' + name + ' | ' + ' | '.join(f'{v:.2f}' for v in numbers) + ' |')


def kana(source):
    data = load(source)
    for c, start in [('き', 0), ('ほ', 1), ('ま', 0)]:
        rows = []
        for row in data[c]:
            # Fit to the middle 80% to attenuate entry and exit. train.py
            # already normalized the long side to 80.
            paths = ordered(*row)[start:start+2]
            lines = [line(resample(p, 21)[2:-2]*1.25) for p in paths]
            angles, gaps, span = stats(lines)
            assert span > 0 and min(gaps) > 0
            rows.append([*angles, gaps[0]])
        a, b, gap = np.array(rows).T
        print(c, len(rows), '例 角度差p25/50/75/90', fmt(np.percentile(abs(a-b), [25, 50, 75, 90])),
              '下−上平均', fmt([(b-a).mean()]), '角度の相関', fmt([np.corrcoef(a, b)[0, 1]]),
              '中央の間隔 平均/SD', fmt([gap.mean(), gap.std(ddof=1)]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('tdic', type=Path, help='tomoe_data all.tdic')
    parser.add_argument('cache', type=Path, help='Local Handwritten Stroke LOD cache from train.py')
    parser.add_argument('--seed', type=int, default=314)
    parser.add_argument('--first', action='store_true', help='Repeat take 1 for every character')
    args = parser.parse_args()
    if not all((args.cache/f'{ord(c):04x}.json').is_file() for c in KANA):
        parser.error('Run train.py to populate the local cache first.')
    groups, seen, candidates = [[], []], [set(), set()], []
    for c, paths in records(args.tdic):
        if c in GROUPS:
            examples(c, paths)
        for axis, lines in enumerate([paths, [p[:, ::-1] for p in paths]]):
            pairs = set(survey(lines))
            if pairs:
                seen[axis].add(c)
                groups[axis].extend(metrics(lines[i], lines[j]) for i, j in pairs)
                if not axis:
                    candidates.append((c, paths, pairs))
    for direction, rows, chars in zip('横縦', groups, seen):
        angles, drift = np.array(rows).T
        print(direction, len(chars), '字', len(rows), '組 角度差p25/50/75/90',
              fmt(np.percentile(angles, [25, 50, 75, 90])), '両端での間隔差÷中央間隔(%)p50/90',
              fmt(np.percentile(drift, [50, 90])))
    kana(args.cache)
    compare(candidates, args.seed, not args.first)


if __name__ == '__main__':
    main()
