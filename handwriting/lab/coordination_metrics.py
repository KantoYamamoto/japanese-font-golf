"""Evaluate pooled shapes and simulated repeatability separately."""
import argparse
import json
from pathlib import Path
import subprocess

import numpy as np

from compare_kana import ENGINE, KANA, load, ordered, render, resample


def features(samples):
    values = []
    for row in samples:
        points = np.concatenate(row)
        center = (points.min(0)+points.max(0))/2
        scale = 80 / np.ptp(points, axis=0).max()
        paths = [(line-center)*scale for line in row]
        # Different from the seven equidistant training landmarks. Use a
        # direction vector to avoid discontinuities near a half turn.
        xy = np.array([resample(p, 33) for p in paths])
        a = xy[:, 0]
        d = xy[:, 24] - a
        d /= np.maximum(1e-8, np.linalg.norm(d, axis=1, keepdims=True))
        span = np.array([np.ptp(line, axis=0) for line in paths])
        values.append(np.c_[a, d, span])
    return np.asarray(values)


def cross_stroke(x):
    n, count, size = x.shape
    columns = x.reshape(n, -1)
    z = (columns-columns.mean(0)) / np.maximum(1e-8, columns.std(0))
    corr = z.T @ z / n
    strokes = np.arange(count*size) // size
    return corr[strokes[:, None] < strokes[None, :]]


def loop_area(row):
    """Largest area enclosed by the self-crossing third stroke of あ."""
    p = row[2] * (80 / np.ptp(np.concatenate(row), axis=0).max())

    def cross(a, b):
        return a[...,0]*b[...,1] - a[...,1]*b[...,0]

    i,j = np.triu_indices(len(p)-1, 2)
    a, b = p[i], p[j]
    u, v = p[i+1]-a, p[j+1]-b
    det = cross(u, v)
    det[abs(det)<1e-10] = np.nan
    t, r = cross(b-a, v)/det, cross(b-a, u)/det
    areas = []
    for k in np.flatnonzero((t>=0) & (t<=1) & (r>=0) & (r<=1)):
        point = a[k]+t[k]*u[k]
        loop = np.vstack([point, p[i[k]+1:j[k]+1], point])
        areas.append(abs(cross(loop[:-1], loop[1:]).sum())/2)
    return max(areas, default=np.nan)


def compare(real, generated):
    errors = []
    for c in KANA:
        if len(real[c][0]) < 2:
            continue
        a, b = (cross_stroke(features(group[c])) for group in (real,generated))
        errors.append(np.mean(abs(a-b)))
    print('Cross-stroke correlation MAE, equal weight per kana:', len(errors), round(np.mean(errors),4))
    a = features(generated['あ'])
    area = np.array([loop_area(row) for row in generated['あ']])
    pairs = np.stack([a[:,0,0], np.degrees(np.arctan2(a[:,1,2],a[:,1,3])), area], axis=1)
    closed = pairs[np.isfinite(area)]
    print('あ start x / stem tilt / loop area: closed', len(closed), 'of',len(pairs),
          'SD', closed.std(0, ddof=1).round(2),
          'r(x,tilt), r(x,area), r(tilt,area)', np.corrcoef(closed.T)[np.triu_indices(3,1)].round(3))


def repeats(generated, take2):
    within, across = [], []
    for c in KANA:
        def shapes(samples):
            result = []
            for row in samples:
                points = np.concatenate([resample(p, 17) for p in row])
                points -= points.mean(0)
                result.append(points * 80 / np.ptp(points, axis=0).max())
            return np.array(result)
        def gap(a, b):
            return np.sqrt(((a-b)**2).sum(2).mean(1)).mean()
        a, b = shapes(generated[c]), shapes(take2[c])
        within.append(gap(a,b))
        across.append(gap(a,np.roll(b,1,axis=0)))
    print('Mean shape RMS distance, same vs next writer', round(np.mean(within),3), round(np.mean(across),3))


def repeated_a(trial):
    """Measure within-writer variation separately from the spread of means."""
    code = """
import {plan} from './lab/plan.js';
const on = process.argv[1]==='on';
for (let seed=129;seed<229;seed++) {
  const rows = [];
  for (let take=1;take<=50;take++) {
    const {items} = plan('あ',{seed,take,coordination:on,pressureMotion:on});
    rows.push(items[0].lines.map(l=>l.map(p=>[p.x,p.y])));
  }
  console.log(JSON.stringify(rows));
}
"""
    command = ['node','--input-type=module','-e',code,'on' if trial else 'off']
    writers = []
    with subprocess.Popen(command,stdout=subprocess.PIPE,cwd=ENGINE,text=True) as process:
        for line in process.stdout:
            rows = [[np.array(p) for p in row] for row in json.loads(line)]
            x = features(rows)
            writers.append(np.c_[x[:,0,0], np.degrees(np.arctan2(x[:,1,2],x[:,1,3])),
                                 [loop_area(row) for row in rows]])
        if process.wait() or len(writers)!=100:
            raise ValueError('Incomplete repetition experiment')
    samples = np.array(writers)
    means = np.nanmean(samples,axis=1)
    residual = (samples-means[:,None,:]).reshape(-1,3)
    complete = residual[np.isfinite(residual).all(axis=1)]
    print('調整後' if trial else '調整前', '仮想100人×50回。閉じた輪', len(complete))
    print('始点x・縦画の角度・輪の面積。書き手内SD', complete.std(0).round(2),
          '書き手平均のSD', means.std(0).round(2))
    print('書き手内の相関', np.corrcoef(complete.T)[np.triu_indices(3,1)].round(3))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache',type=Path)
    parser.add_argument('--repeats',action='store_true',help='Also simulate 100 writers × 50 takes of あ')
    args = parser.parse_args()
    data = load(args.cache)
    real = {c: [ordered(*row) for row in rows] for c, rows in data.items()}
    print('Pooled LOD records (also used for training)')
    compare(real,real)
    for raw in (False,True):
        for trial in (False,True):
            options = {'raw':raw,'coordination':trial,'pressureMotion':trial}
            print(options,'seeds 65..128')
            a = render(options,first=65)
            compare(real,a)
            b = render({**options,'take':2},first=65)
            repeats(a,b)
    if args.repeats:
        for trial in (False,True):
            repeated_a(trial)


if __name__ == '__main__':
    main()
