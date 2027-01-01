"""Estimate local stroke variation from the single-kana cache made by train.py.

Each capture is a separate observation. There are no writer or sentence labels,
per-point times or pressures. The resulting profile describes pooled shapes.
"""
import argparse
from pathlib import Path

import numpy as np

from train import COMPONENTS, KANA, aligned, load, ordered, resample


def profile(paths):
    """Measure residual width along the initial tangent and across the stroke."""
    count = len(paths[0])
    matrix = np.concatenate(paths, axis=1).reshape(count, -1)
    centered = matrix - matrix.mean(0)
    basis = np.linalg.svd(centered, full_matrices=False)[2][:COMPONENTS]
    residual = centered - (centered @ basis.T) @ basis
    cuts = np.cumsum([p.shape[1] for p in paths[:-1]])
    parts = np.split(residual.reshape(count, -1, 2), cuts, axis=1)
    variances = []
    starts = []
    pairs = []
    for stroke, delta in zip(paths, parts, strict=True):
        mean = stroke.mean(0)
        distance = np.r_[0, np.cumsum(np.linalg.norm(np.diff(mean, axis=0), axis=1))]
        tangent = np.gradient(mean, axis=0)
        normal = tangent[:, ::-1] * [-1, 1] / np.linalg.norm(tangent, axis=1, keepdims=True)
        offset = (delta * normal).sum(axis=2)
        along = delta[:, 0] @ (tangent[0] / np.linalg.norm(tangent[0]))
        starts.append(along.var(ddof=1))
        # Interpolate variances, not displacements. Smoothing the latter would
        # reduce the variance at interior positions but leave both ends intact.
        variances.append(np.interp(np.linspace(0, distance[-1], 5), distance,
                                   offset.var(axis=0, ddof=1)))
        pairs.append(np.stack([offset[:, :-1].ravel(), offset[:, 1:].ravel()]))
    return np.mean(variances, axis=0), np.concatenate(pairs, axis=1), np.mean(starts)


def relative_width(variance):
    return np.sqrt(variance / variance.mean(axis=-1, keepdims=True))


def analyze(data):
    stats, controls, pairs = [], [], []
    starts, control_starts = [], []
    for rows in data.values():
        # A centered set of four samples fits entirely in three components.
        if len(rows) <= COMPONENTS + 1:
            continue
        examples = [ordered(*row) for row in rows]
        groups = list(zip(*examples, strict=True))
        paths = [aligned(g) for g in groups]
        variance, neighbors, along = profile(paths)
        starts.append(along)
        stats.append(variance)
        pairs.append(neighbors)
        # Check sensitivity to turn alignment with a simple arc-length grid.
        uniform = [np.array([resample(p, a.shape[1]) for p in g])
                   for g, a in zip(groups, paths, strict=True)]
        control, _, control_along = profile(uniform)
        controls.append(control)
        control_starts.append(control_along)

    # Give each character equal weight, and each of its strokes equal weight.
    stats = np.array(stats)
    width = relative_width(stats.mean(0))
    control = relative_width(np.mean(controls, axis=0))
    print(f"{len(stats)} kana with residual variation")
    print("Relative normal spread at stroke quarters:", width.round(3))
    print("Arc-length alignment only:", control.round(3))
    print("Start tangent/normal spread ratio:", round(np.sqrt(np.mean(starts)/stats[:, 0].mean()), 3))
    print("Arc-length alignment ratio:", round(np.sqrt(np.mean(control_starts)/np.mean(controls, axis=0)[0]), 3))
    print("Adjacent control-point correlation:", round(np.corrcoef(np.hstack(pairs))[0, 1], 3))

    # Hold out one entire kana at a time. Compare the relative profile only,
    # independent of how much the shape varies overall for that character.
    estimate = relative_width(stats.sum(0) - stats)
    actual = relative_width(stats)
    loss = np.mean((actual - estimate)**2, axis=1)
    flat = np.mean((actual - 1)**2, axis=1)
    print(f"Held-out profile RMSE: {np.sqrt(loss.mean()):.3f}, "
          f"uniform: {np.sqrt(flat.mean()):.3f}, lower for {(loss < flat).sum()}/{len(loss)} kana")
    return width


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--out", type=Path, default=Path(__file__).parent / "lab" / "repeats.js")
    args = parser.parse_args()
    if not all((args.cache / f"{ord(c):04x}.json").is_file() for c in KANA):
        parser.error("Run train.py first to populate the local cache.")
    spread = analyze(load(args.cache))
    args.out.write_text(
        "// Relative normal spread at 0, 25, 50, 75 and 100% of stroke length.\n"
        "// Fitted by analyze_repeats.py to Handwritten Stroke LOD © Wataru Naotsuka and contributors.\n"
        "// https://strokelod.watneru.com/export • CC BY 4.0 https://creativecommons.org/licenses/by/4.0/\n"
        f"export const localSpread = {spread.round(3).tolist()};\n", encoding="utf-8")
