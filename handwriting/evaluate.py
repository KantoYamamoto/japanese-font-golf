"""Hold out the highest capture ID for each kana and evaluate the actual JS renderer."""
import argparse
import json
from pathlib import Path
from shutil import copyfile
import subprocess
from tempfile import TemporaryDirectory

import numpy as np

from train import KANA, load, ordered, resample, save

RENDER = """
import {kana, write} from './pen.js';
const result = {};
for (const style of ['guide', 'hand']) {
  const brush = {style, care:0.56, pressure:0.4, variation:0};
  result[style] = kana.map(c => write(c, 1, brush).map(line => line.map(p => [p.x, p.y])));
}
console.log(JSON.stringify(result));
"""


def scaled(paths):
    paths = [np.asarray(line) for line in paths]
    all_points = np.concatenate(paths)
    center = (all_points.min(0) + all_points.max(0))/2
    scale = 100 / np.ptp(all_points, axis=0).max()
    result = []
    for p in paths:
        line = (p-center)*scale
        length = np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
        result.append(resample(line, int(np.ceil(length*2))+1))
    return result


def distance(reference, result):
    # Symmetric nearest-point distance in matching strokes, weighted by arc length.
    forward, backward = [], []
    for a,b in zip(scaled(reference), scaled(result), strict=True):
        squared = ((a[:,None] - b[None])**2).sum(2)
        forward.extend(np.sqrt(squared.min(1)))
        backward.extend(np.sqrt(squared.min(0)))
    return (np.mean(forward)+np.mean(backward))/2


def evaluate(data):
    with TemporaryDirectory() as folder:
        temp = Path(folder)
        for name in ('hand.js', 'pen.js', 'strokes.js', 'endings.js', 'motion.js', 'kanji.js', 'kanji-model.js'):
            copyfile(Path(__file__).with_name(name), temp/name)
        save({c:rows[:-1] for c,rows in data.items()}, temp/'model.js')
        demo = json.loads(subprocess.check_output(
            ['node', '--input-type=module', '-e', RENDER], cwd=temp))
    held_out = [ordered(*data[c][-1]) for c in KANA]
    guide, hand = [np.array([distance(ref, result) for ref,result in zip(
        held_out, demo[style], strict=True)]) for style in ('guide', 'hand')]
    print(f"Mean same-stroke distance: guide {guide.mean():.3f}, hand {hand.mean():.3f}")
    print(f"Decrease: {1-hand.mean()/guide.mean():.2%}, closer for {sum(hand<guide)} of {len(KANA)} kana.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    evaluate(load(parser.parse_args().cache))
