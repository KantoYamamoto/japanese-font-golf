"""Compare landmark spacing on れ and る using the local train.py cache and Node.

The windows below describe these two kana only. They locate geometric turns
on the final centerline, independently of any learned motion boundaries.
"""
import argparse
from pathlib import Path

import numpy as np

from compare_kana import KANA, load, ordered, render


def turn(s, v, lo, hi):
    """Arc position of an interior maximum. Count flat summits explicitly."""
    inside = (lo < s) & (s < hi)
    if not inside.any():
        return np.nan, False
    peak = v[inside].max()
    hits = np.flatnonzero(inside & (v == peak))
    # A window edge or two separate, equally high peaks do not define a turn.
    if (peak - max(np.interp([lo, hi], s, v)) < .02*np.ptp(v)
            or np.any(np.diff(hits) > 1)):
        return np.nan, False
    return (s[hits[0]] + s[hits[-1]]) / 2, len(hits) > 1


def crossed_tail(p, s):
    """Strict intersection of non-neighboring segments in the last 30%."""
    def cross(a, b):
        return a[0]*b[1] - a[1]*b[0]

    for i in range(np.searchsorted(s, 70)-1, len(p)-3):
        a, u = p[i], p[i+1]-p[i]
        for j in range(i+2, len(p)-1):
            b, v = p[j], p[j+1]-p[j]
            det = cross(u, v)
            if abs(det) < 1e-10:
                continue
            t, r = cross(b-a, v)/det, cross(b-a, u)/det
            if 0 < t < 1 and 0 < r < 1 and s[i] + t*(s[i+1]-s[i]) >= 70:
                return True
    return False


def measure(c, p):
    s = np.r_[0, np.linalg.norm(np.diff(p, axis=0), axis=1).cumsum()]
    s = 100*s/s[-1]
    x, y = p.T
    turns = [turn(s, x, 0, 20), turn(s, -x, 20, 50)]
    if c == 'れ':
        turns.append(turn(s, -y, 50, 85))
    else:
        turns += [turn(s, x, 50, 78), turn(s, -x, 78, 100)]
    positions, flat = zip(*turns)
    return np.diff([0, *positions, 100]), any(flat), c == 'る' and crossed_tail(p, s)


def loop_end(p):
    """Signed tip distance to the returning arc of る, long side 80.

    Positive is short of contact. Negative is past the crossing. This
    measures the centerline, not the extent of a variable-width nib.
    """
    p = p * (80 / np.ptp(p, axis=0).max())
    steps = np.diff(p, axis=0)
    s = np.r_[0, np.linalg.norm(steps, axis=1).cumsum()]
    s /= s[-1]
    # Compare against the earlier branch, never the line just drawn.
    t = np.clip(np.sum((p[-1]-p[:-1])*steps, axis=1) /
                np.maximum(1e-10, np.sum(steps**2, axis=1)), 0, 1)
    along = s[:-1] + t*np.diff(s)
    gaps = np.linalg.norm(p[-1] - (p[:-1] + t[:, None]*steps), axis=1)
    nearest = np.argmin(np.where((along > .60) & (along < .87), gaps, np.inf))
    if not .60 < along[nearest] < .87:
        raise ValueError('Missing return arc')
    return (-1 if crossed_tail(p, 100*s) else 1)*gaps[nearest]


def fmt(values):
    return ' / '.join(f'{v:.3f}' for v in values)


def report(c, label, samples):
    lengths, flat, crossed = zip(*(measure(c, row[-1]) for row in samples))
    lengths = np.array(lengths)
    ok = lengths[np.isfinite(lengths).all(axis=1)]
    print(f'{label} 全節検出 {len(ok)}/{len(samples)} 平坦部あり {sum(flat)}',
          f'末尾交差 {sum(crossed)}' if c == 'る' else '')
    if c == 'る':
        gaps = np.array([loop_end(row[-1]) for row in samples])
        print(f'  長辺80での末尾の距離 {gaps.min():.3f}〜{gaps.max():.3f}（負は交差）',
              '距離が2・3・4より大きい例', *(int(sum(gaps > d)) for d in (2, 3, 4)))
    if len(ok) >= 2:
        # Disjoint ratios avoid the automatic dependence of shares summing to 100.
        a, b = np.log(ok[:, [1, -1]] / ok[:, [0, -2]]).T
        r = np.corrcoef(a, b)[0, 1] if np.ptp(a) and np.ptp(b) else np.nan
        print('  平均', fmt(ok.mean(0)), '標本SD', fmt(ok.std(0, ddof=1)), f'r {r:.3f}')
    return lengths


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache', type=Path)
    args = parser.parse_args()
    if not all((args.cache / f'{ord(c):04x}.json').is_file() for c in KANA):
        parser.error('Expected the complete local Handwritten Stroke LOD cache.')
    data = load(args.cache)
    print('学習用の実筆は筆者不明。生成は硬筆、書き手1〜64の各1回目。自然さや同一人の反復の評価ではありません。')
    print('各区間は画の弧長に占める割合（%）。r は log(第2/第1) と log(最終/直前) の Pearson 相関。')
    print('窓の両端より画の幅または高さの2%以上突出する極値を使用。平坦な頂点は弧長の中央を採用。')
    print('離れた同率の極値や不明瞭な折返しがある例は区間集計から除外。末尾交差は最後の30%内の線分内部の交差。')
    print('reach の効果は同じ書き手の 0 と 1 で各区間の割合が変わった絶対値の平均（ポイント）。')
    previous = {'coordination': False, 'pressureMotion': False}
    runs = {(g, r): render({**previous, 'gestures': g, 'reach': r}, text='れる')
            for g in (False, True) for r in (0, .5, 1)}
    for c in 'れる':
        print(c, '第2画' if c == 'れ' else '第1画', '始点 → 右端(0–20%) → 左端(20–50%) →',
              '山の頂点(50–85%) → 終点' if c == 'れ' else '右端(50–78%) → 輪の左端(78–100%) → 終点')
        report(c, '実筆', [ordered(*row) for row in data[c]])
        for g in (False, True):
            low, _, high = [report(c, f'gestures={g} reach={r}', runs[g, r][c]) for r in (0, .5, 1)]
            delta = np.abs(high - low)
            valid = delta[np.isfinite(delta).all(axis=1)]
            print(f'  reach の効果 {len(valid)}組', fmt(valid.mean(0)) if len(valid) else '測定不可')


if __name__ == '__main__':
    main()
