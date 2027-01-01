"""Fit correlated pen-down position and chord length for each kana stroke."""
import argparse
from base64 import b64encode
from pathlib import Path
import sys

import numpy as np

LAB = Path(__file__).resolve().parent
sys.path.insert(0, str(LAB.parent))
from train import KANA, load, ordered, resample
from compare_kana import render

PRIOR = 5
LOWER = np.tril_indices(3)


def groups(data):
    for char in KANA:
        strokes = [ordered(*row) for row in data[char]]
        for i,paths in enumerate(zip(*strokes, strict=True)):
            # One translation and scale for the entire glyph (ordered).
            # Retain pen-down position and the straight distance to pen-up.
            pen = np.stack([resample(p, 11) for p in paths])
            start = pen[:, 0]
            length = np.linalg.norm(pen[:, -1]-start, axis=1)
            yield char, i, np.column_stack([start, length]), pen[:, 1]-start


def basis(tangents):
    x,y = tangents.mean(0)
    size = np.hypot(x,y)
    return np.array([[x,-y,0],[y,x,0],[0,0,size]])/size


def scatter(x):
    d = x-x.mean(0)
    return d.T @ d


def encode(cov, pooled):
    scale = np.sqrt(pooled.diagonal())
    root = np.linalg.cholesky(cov)/scale[:,None]
    return np.rint(root[LOWER]*48).clip(-127,127).astype('i1')


def loss(errors, cov):
    # Gaussian negative log likelihood, omitting the common constant.
    return (np.linalg.slogdet(cov)[1] + errors @ np.linalg.solve(cov,errors)) / 2


def train(data):
    rows = list(groups(data))
    count = sum(len(x)-1 for _,_,x,_ in rows)
    samples = [scatter(x @ basis(t)) for _,_,x,t in rows]
    total = np.sum(samples,axis=0)
    result = bytearray()
    labels = []
    scores = []
    for (char,i,x,t),ss in zip(rows,samples,strict=True):
        if i==0:
            result.append(0)
            header = len(result)-1
        result[header] += 1
        pooled = total/count
        cov = (ss + PRIOR*pooled)/(len(x)-1+PRIOR)
        result.extend(encode(cov,pooled).tobytes())
        labels.append((char,i+1,np.sqrt(cov[0,0]+cov[1,1]),np.sqrt(cov[2,2]),
                       cov[0,2]/np.sqrt(cov[0,0]*cov[2,2])))
        # Hold out the entire recording: all its strokes are excluded
        # from the shared prior by omitting this character there.
        others = [k for k,row in enumerate(rows) if row[0]!=char]
        base = sum(samples[k] for k in others)/sum(len(rows[k][2])-1 for k in others)
        for j in range(len(x)):
            keep = np.arange(len(x))!=j
            rotate = basis(t[keep])
            local = x[keep] @ rotate
            residual = x[j] @ rotate - local.mean(0)
            shrunk = (scatter(local)+PRIOR*base)/(len(local)-1+PRIOR)
            root = np.zeros((3,3))
            root[LOWER] = encode(shrunk,base)/48
            root *= np.sqrt(base.diagonal())[:,None]
            scores.append([loss(residual,c*(1+1/len(local))) for c in
                           [base,np.diag(shrunk.diagonal()),root @ root.T]])
    print('Strokes, observations, bytes:',len(rows),len(scores),len(result))
    print('Leave-one-recording-out loss (pooled, diagonal, joint):',np.mean(scores,axis=0))
    print('Pen-down spread, chord SD, correlation along entry vs. length:')
    for char,i,s,l,r in labels:
        print(f'{char}{i} {s:.2f} {l:.2f} {r:.2f}')
    return result


def statistics(data):
    center, spread = [], []
    for c in KANA:
        xy = np.array([[resample(p,17) for p in row] for row in data[c]])
        lo,hi = (op(xy,axis=(1,2),keepdims=True) for op in (np.min,np.max))
        xy = (xy-(lo+hi)/2)*80/(hi-lo).max(axis=-1,keepdims=True)
        starts = xy[:,:,0]
        lengths = np.linalg.norm(xy[:,:,-1]-starts,axis=-1)
        center.extend(np.column_stack([starts.mean(0),lengths.mean(0)]))
        spread.extend(np.column_stack([np.linalg.norm(starts.std(0,ddof=1),axis=1),
                                       lengths.std(0,ddof=1)]))
    return np.array(center),np.array(spread)


def calibrate(data):
    # Compensate only for variation still missing after skeleton generation.
    # Reproduce the unconditioned renderer using the shipped JS modules.
    real = {c:[ordered(*r) for r in rows] for c,rows in data.items()}
    center,target = statistics(real)
    factors = []
    for raw in [False,True]:
        _,baseline = statistics(render({'raw':raw,'learnedAim':False,'coordination':False,'pressureMotion':False}))
        factors.append((target/baseline-1).clip(-.40,.40))
    # Signed x and y, unsigned chord, then four signed percentages.
    packed = np.rint(np.column_stack([center*2, np.hstack(factors)*100]))
    if np.any(abs(packed[:, :2])>127) or np.any(packed[:,2]>255):
        raise ValueError('Kana center outside the half-unit grid')
    return (packed%256).astype('u1').tobytes()


def evaluate(data):
    real = {c:[ordered(*r) for r in rows] for c,rows in data.items()}
    _,target = statistics(real)
    for raw in [False,True]:
        for learned in [False,True]:
            _,spread = statistics(render({'raw':raw,'learnedAim':learned,'gestures':False,
                                          'coordination':False,'pressureMotion':False},first=65))
            print('raw',raw,'learned',learned,'mean absolute spread errors, start and chord',
                  np.abs(spread-target).mean(axis=0).round(4))


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache',type=Path)
    parser.add_argument('--out',type=Path,default=LAB/'aim-data.js')
    parser.add_argument('--evaluate', action='store_true',help='Check the installed model on synthetic writer IDs 65–128')
    args = parser.parse_args()
    records = load(args.cache)
    if args.evaluate:
        evaluate(records)
        sys.exit()
    data = train(records)
    balance = calibrate(records)
    print('Calibration bytes:',len(balance))
    args.out.write_text(
        '// Generated by fit_aim.py from Handwritten Stroke LOD.\n'
        '// © Wataru Naotsuka and contributors, https://strokelod.watneru.com/export\n'
        '// Adapted under CC BY 4.0, https://creativecommons.org/licenses/by/4.0/\n'
        f'export const factors = "{b64encode(data).decode()}";\n'
        f'export const balance = "{b64encode(balance).decode()}";\n')
