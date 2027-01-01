"""Fit a small statistical shape model to the public Handwritten Stroke LOD traces."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import time
from urllib.parse import quote
from urllib.request import urlopen

import numpy as np

KANA = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん"
SOURCE = "https://strokelod.watneru.com/api/export?format=jsonld&character="
LICENSE = "https://creativecommons.org/licenses/by/4.0/"
LAST_ID = 462
DIGEST = "6141def55a604df087b7d4af7f5d65057c9d4d374ea5d93f28114b75a2028c41"
COMPONENTS = 3


def load(directory):
    # Cache only the capture number and pen paths. No contributor information.
    directory.mkdir(parents=True, exist_ok=True)
    result = {}
    for c in KANA:
        path = directory / f"{ord(c):04x}.json"
        if not path.exists():
            with urlopen(SOURCE + quote(c), timeout=40) as response:
                records = json.load(response)
            rows = []
            for item in records:
                number = int(item["@id"].rsplit("/", 1)[-1])
                if number > LAST_ID:
                    continue
                if item["license"] != LICENSE or int(item["character"].split("+")[-1], 16) != ord(c):
                    raise ValueError(f"Unexpected license or label for capture {number}")
                strokes = sorted(item["strokes"], key=lambda s: s["order"])
                rows.append([number, [s["path"] for s in strokes]])
            path.write_text(json.dumps(rows))
            time.sleep(0.5)
        result[c] = sorted(json.loads(path.read_text()))
    digest = hashlib.sha256(json.dumps(result, sort_keys=True).encode()).hexdigest()
    if digest != DIGEST:
        raise ValueError("Handwritten Stroke LOD inputs changed. Check the source snapshot.")
    print("Source SHA-256", digest)
    return result


def resample(points, count, positions=None):
    if positions is None:
        positions = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    target = np.linspace(0, positions[-1], count)
    return np.stack([np.interp(target, positions, v) for v in points.T], axis=1)


def smooth(x):
    return np.concatenate([x[:1], (x[:-2] + 2*x[1:-1] + x[2:])/4, x[-1:]])


def normalize(strokes):
    paths = []
    for path in strokes:
        xy = np.fromstring(re.sub('[ML]', ' ', path), dtype=float, sep=' ').reshape(-1, 2)
        if not np.isfinite(xy).all():
            raise ValueError("Invalid coordinate")
        steps = np.linalg.norm(np.diff(xy, axis=0), axis=1)
        # One recording of す starts with a stray single point.
        if steps.sum() > 0:
            paths.append(xy[np.r_[True, steps > 0]])
    points = np.concatenate(paths)
    center = (points.min(0) + points.max(0)) / 2
    scale = 80 / np.ptp(points, axis=0).max()
    return [(p - center)*scale for p in paths]


def aligned(paths):
    """Align turns along each stroke before computing the shape statistics."""
    lengths = [np.linalg.norm(np.diff(p, axis=0), axis=1).sum() for p in paths]
    count = max(4, round(np.median(lengths)/7) + 1)
    n = count * 4 + 1
    dense = np.array([smooth(smooth(resample(p, n))) for p in paths])
    grid = np.arange(n)
    center = np.median(dense, axis=0)
    delta = grid[:, None] - grid[None, :]
    for _ in range(3):
        registered = []
        for p in dense:
            # Find a smooth, monotone time warp. Penalizing arc distance keeps
            # the two branches of a crossing from exchanging places.
            loss = ((center[:, None] - p[None])**2).sum(2) + (delta * 0.85)**2
            loss[0, 1:] = np.inf
            steps = np.zeros((n, n), dtype=np.uint8)
            for i in range(1, n):
                a = np.pad(loss[i-1], (2, 0), constant_values=np.inf)
                choices = np.stack([a[2:]+3, a[1:-1], a[:-2]+3])
                steps[i] = choices.argmin(0)
                loss[i] += choices.min(0)
            idx = grid.copy()
            for i in range(n-1, 0, -1):
                idx[i-1] = idx[i] - int(steps[i, idx[i]])
            warp = smooth(smooth(smooth(idx.astype(float))))
            registered.append(np.stack([np.interp(warp, grid, axis) for axis in p.T], axis=1))
        center = np.mean(registered, axis=0)
    return np.array([resample(p, count, grid) for p in registered])


def ordered(number, strokes):
    # In two samples of よ the writer drew the loop before the horizontal bar.
    # Put them in the same order as the other ten before aligning the paths.
    return normalize(strokes[::-1] if number in (436, 446) else strokes)


def train(rows):
    samples = [ordered(number, strokes) for number, strokes in rows]
    if len(set(map(len, samples))) != 1:
        raise ValueError("Stroke counts differ within a letter")
    # Learn joint variation across all strokes. A wider loop can move
    # the end of another stroke, even when that stroke is short.
    paths = [aligned(ps) for ps in zip(*samples, strict=True)]
    counts = [p.shape[1] for p in paths]
    mat = np.concatenate(paths, axis=1).reshape(len(samples), -1)
    center = mat.mean(0)
    _, values, basis = np.linalg.svd(mat - center, full_matrices=False)
    modes = basis[:COMPONENTS] * values[:COMPONENTS, None] / np.sqrt(len(samples)-1)
    for v in modes:
        if v[np.argmax(abs(v))] < 0:
            v *= -1
    ratio = np.sum(values[:COMPONENTS]**2) / np.sum(values**2)
    return counts, center, modes, ratio


def encode(data):
    blob = bytearray()
    ratios = []
    for c in KANA:
        counts, center, modes, ratio = train(data[c])
        ratios.append(ratio)
        blob.extend([len(counts), *counts])
        for v, scale in [(center, 2), *((m, 4) for m in modes)]:
            q = np.rint(v*scale)
            if np.max(np.abs(q)) > 127:
                raise ValueError("Quantized coordinate overflow")
            blob.extend(q.astype('int8').tobytes())
    print("Count:", sum(map(len, data.values())), "samples,", len(data), "characters")
    print("Average fraction of training variance retained:", round(float(np.mean(ratios)), 4))
    print("Model size:", len(blob), "bytes")
    return base64.b64encode(blob).decode()


def save(data, destination):
    code = encode(data)
    count = sum(map(len, data.values()))
    destination.write_text(
        f"// Statistical shape model fitted by train.py to {count} handwritten samples.\n"
        "// Handwritten Stroke LOD © Wataru Naotsuka and contributors, https://strokelod.watneru.com/export\n"
        "// Adapted under CC BY 4.0, https://creativecommons.org/licenses/by/4.0/\n"
        f'export const characters = "{KANA}";\n'
        f'export const shapes = "{code}";\n', encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--out", type=Path, default=Path(__file__).with_name("model.js"))
    args = parser.parse_args()
    save(load(args.cache), args.out)


if __name__ == "__main__":
    main()
