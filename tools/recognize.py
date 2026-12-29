"""Frozen, context-free classifier for the optional freestyle diagnostic."""
from functools import lru_cache
from hashlib import sha256
from io import BytesIO
from pathlib import Path

import numpy as np

MODEL = Path(__file__).resolve().parents[1] / "reference/ocr-v1.npz"
MODEL_SHA256 = "340b573ca5138f02e7ffedab3c34667631f362cb53e52508cf9944d7c142095d"
PRECISION = 4096


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def normalized_image(images, em):
    """Bilinear sampling into 16x16, keeping small marks small."""
    centers = []

    def coordinates(profile):
        ink = profile > .15
        left = ink.argmax(1)
        right = ink.shape[1] - ink[:, ::-1].argmax(1)
        span = np.maximum(right - left, em * .45)
        center = (left + right - 1) / 2
        centers.append((center - (ink.shape[1] - 1) / 2) / em)
        return center[:, None] + (np.arange(16) - 7.5) * span[:, None] / 16

    # Inputs have a blank margin on all sides.
    x = coordinates(images.max(axis=1))[:, None, :]
    y = coordinates(images.max(axis=2))[:, :, None]
    i, j = x.astype(int), y.astype(int)
    u, v = x - i, y - j
    batch = np.arange(len(images))[:, None, None]

    def line(r):
        return images[batch, r, i] * (1 - u) + images[batch, r, i + 1] * u

    return np.pad(line(j) * (1 - v) + line(j + 1) * v, ((0, 0), (2, 2), (2, 2))), centers


def blur(a):
    for axis in (1, 2):
        a = (np.roll(a, 1, axis) + 2 * a + np.roll(a, -1, axis)) / 4
    return a


def features(images, em):
    """Summarize four directions of intensity change on a 10x10 grid."""
    img, centers = normalized_image(images, em)
    img = blur(blur(img))
    directions = []
    for axis in (1, 2):
        delta = np.roll(img, -1, axis) - np.roll(img, 1, axis)
        for signed in (delta, -delta):
            directions.append(blur(np.maximum(signed, 0))[:, 1::2, 1::2])
    gradients = np.stack(directions, axis=1).reshape(len(img), -1)
    # Position also distinguishes marks like an apostrophe and a comma.
    edges = unit(gradients - gradients.mean(axis=1, keepdims=True))
    return np.column_stack((edges, *centers))


@lru_cache(maxsize=1)
def load_model():
    data = MODEL.read_bytes()
    if sha256(data).hexdigest() != MODEL_SHA256:
        raise ValueError("Expected the fixed OCR v1 model")
    with np.load(BytesIO(data), allow_pickle=False) as model:
        return model["codes"], model["weights"].astype(np.float64), model["bias"]


def predict(masks, width):
    """The only inputs for a prediction are a 1-bit mask and its advance."""
    labels, weights, bias = load_model()
    space = 0x20 if width == 6 else 0x3000
    candidates = ((labels < 128) == (width == 6)) & (labels != space)
    classes = labels[candidates].astype(np.int32)
    matrix = weights[candidates].T
    offsets = bias[candidates]
    results = np.full(len(masks), space, dtype=np.int32)
    nonblank = [i for i, bits in enumerate(masks) if bits]
    for start in range(0, len(nonblank), 256):
        batch = nonblank[start:start+256]
        raw = b"".join(masks[i].to_bytes(width * 12 // 8, "big") for i in batch)
        dots = np.unpackbits(np.frombuffer(raw, dtype=np.uint8)).reshape(-1, 12, width)
        pixels = np.pad(dots, ((0, 0), (6, 6), (6, 6)))
        # Integer-valued operands keep all sums exact in float64, even across BLAS builds.
        x = np.rint(features(pixels, 12) * PRECISION)
        scores = x @ matrix + offsets
        top = scores.max(axis=1, keepdims=True)
        unique = (scores == top).sum(axis=1) == 1
        results[batch] = np.where(unique, classes[scores.argmax(axis=1)], -1)
    return results


def count_correct(tiles):
    from check import width
    correct = 0
    for advance in (6, 12):
        subset = [c for c in tiles if width(c) == advance]
        predictions = predict([tiles[c] for c in subset], advance)
        correct += int(np.count_nonzero(predictions == subset))
    return correct
