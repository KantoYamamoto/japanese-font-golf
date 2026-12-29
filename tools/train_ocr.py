"""Rebuild OCR v1 offline from four independent, pinned source fonts."""
import argparse
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from fontTools.ttLib import TTFont
from PIL import ImageFont

from check import ROOT, read_reference
from recognize import PRECISION, features, unit

SOURCES = [
    ("JF-Dot-K12.ttf", 12, "7f04ca4557610419c9d93dc7726dbd70ec396b18135a4b10671bc58322af444a"),
    ("JF-Dot-MPlus12.ttf", 12, "2068b050bdaeabaacff6a48187c40732cacd93a1ce45ce57ad9b0ca7eec612dd"),
    ("BIZUDGothic-Regular.ttf", 24, "7d2b48d84ef4e65c9f85bcf65fb1fb41c92b134be641fab6a7141d597c9a92b0"),
    ("DotGothic16-Regular.ttf", 16, "3ad9af88726d42b40f7f365f0dcac785af73cf20ea6f1d5b44e57cc21150b8f1"),
]


def render(data, em, codes):
    with TTFont(BytesIO(data)) as font:
        if not set(codes) <= font.getBestCmap().keys():
            raise ValueError("Training font does not cover the repertoire")
    face = ImageFont.truetype(BytesIO(data), em, layout_engine=ImageFont.Layout.BASIC)
    # Leave enough margin for overhangs and the sampling window.
    images = np.zeros((len(codes), em + 24, em + 24), dtype=np.uint8)
    for i, code in enumerate(codes):
        mask, (x, y) = face.getmask2(chr(code), mode="L", anchor="ls")
        x += 12 + (em // 4 if code < 128 else 0)
        y += 12 + round(5 * em / 6)
        w, h = mask.size
        if w and h:
            images[i, y:y+h, x:x+w] = np.asarray(mask).reshape(h, w)
    return features(images / 255., em)


def train(bank):
    # Whiten within-character variations before averaging across typefaces.
    residual = (bank - bank.mean(axis=0)).reshape(-1, bank.shape[-1])
    covariance = residual.T @ residual / len(residual)
    eigenvalues, vectors = np.linalg.eigh(covariance)
    transform = vectors / np.sqrt(np.maximum(eigenvalues, 0) + .0001)
    mean = bank.mean(axis=(0, 1))
    centers = unit(unit((bank - mean) @ transform).mean(axis=0))
    # Fold the projection and centering into a single linear classifier.
    weights = centers @ transform.T
    scale = 127 / np.abs(weights).max()
    bias = np.rint(-(weights @ mean) * scale * PRECISION)
    return np.rint(weights * scale).astype("i1"), bias.astype("<i4")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    # Only class labels are used. No reference or submission pixels enter training.
    codes = sorted(read_reference(ROOT / "reference/shinonome12.txt"))
    bank = []
    with ZipFile(args.sources / "jfdotfont.zip") as archive:
        for name, em, digest in SOURCES:
            data = archive.read(name) if name.startswith("JF-") else (args.sources / name).read_bytes()
            if sha256(data).hexdigest() != digest:
                raise ValueError(f"Unexpected version: {name}")
            print(name, flush=True)
            bank.append(render(data, em, codes))
    weights, bias = train(np.stack(bank))
    np.savez_compressed(args.output, codes=np.array(codes, dtype="<u2"), weights=weights, bias=bias)
    print(sha256(args.output.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
