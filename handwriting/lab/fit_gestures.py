"""Learn joint movement profiles from pen-down traces, without inferring timestamps."""
import argparse
import base64
from pathlib import Path
import sys

import numpy as np

LAB = Path(__file__).resolve().parent
sys.path.insert(0, str(LAB.parent))
from train import KANA, load, ordered, resample

# Centers of search windows and outward directions, not fixed cut positions.
# For れ find the hook, lower reversal, crown and heel. For る the last
# two windows describe a loop even when the pen lifts before it closes.
WINDOWS = {
    ('れ', 1): [(.08, -1), (.32, 3), (.67, -1), (.88, 3)],
    ('る', 0): [(.10, -1), (.36, 3), (.55, -2), (.83, 3), (.94, -2)],
}
GRID = 192
AXES = 3


def landmarks(path):
    # Split prominent turns on the typical path, leaving short marks alone.
    span = np.linalg.norm(np.diff(path, axis=0), axis=1).sum()
    if span<29:
        return []
    knots = [0,GRID]
    margin = max(8,round(11*GRID/span))
    while len(knots)<8:
        best = 4.5
        chosen = None
        for a,b in zip(knots,knots[1:]):
            if b-a < 2*margin:
                continue
            # Deviation from a constant-velocity chord detects U-turns too.
            errors = np.linalg.norm(path[a:b+1]-np.linspace(path[a],path[b],b-a+1),axis=1)
            j = np.argmax(errors[margin:b-a-margin+1])+margin
            if errors[j]>best and errors[j]>.085*span*(b-a)/GRID:
                chosen,best = a+j,errors[j]
        if chosen is None:
            break
        knots.append(chosen)
        knots.sort()
    out = []
    for a,b,c in zip(knots,knots[1:],knots[2:]):
        u = path[b]-path[a]
        v = path[c]-path[b]
        normal = u/max(np.linalg.norm(u),1e-6)-v/max(np.linalg.norm(v),1e-6)
        if np.linalg.norm(normal)>.48:
            out.append((b/GRID,round(4*np.arctan2(normal[1],normal[0])/np.pi)))
    return out


def register(path,windows):
    # Match the same outward extremum in each example, allowing the
    # turning point to move. Mirror the runtime's weak positional prior.
    s = np.arange(GRID+1)/GRID
    length = np.linalg.norm(np.diff(path,axis=0),axis=1).sum()
    times = [0]+[t for t,_ in windows]+[1]
    cuts = [0]
    for j,(t,axis) in enumerate(windows,1):
        lo = max(t-.11, (t+times[j-1])/2)
        hi = min(t+.11, (t+times[j+1])/2)
        direction = np.array([np.cos(axis*np.pi/4),np.sin(axis*np.pi/4)])
        score = path@direction - .85*length*(s-t)**2
        cuts.append(np.argmax(np.where((s>lo)&(s<hi),score,-np.inf)))
    return np.array([*cuts,GRID])


def encode(paths,windows):
    knots = np.array([register(p,windows) for p in paths])
    selected = paths[np.arange(len(paths))[:,None],knots]
    # Two half-chords retain the change of direction on a broad curve.
    middle = paths[np.arange(len(paths))[:,None],(knots[:,1:]+knots[:,:-1])//2]
    halves = np.stack([middle-selected[:,:-1],selected[:,1:]-middle],axis=2)
    phi = np.arctan2(halves[...,1],halves[...,0])
    avg = np.angle(np.exp(1j*phi).sum(axis=0))
    residual = np.angle(np.exp(1j*(phi-avg)))
    shares = np.diff(knots,axis=1)/GRID
    # Remove overall size and orientation, which belong to the writer.
    residual -= (residual.mean(2)*shares).sum(1)[:,None,None]
    values = np.concatenate([np.log(shares)[:,:,None],residual],axis=2)
    x = values.reshape(len(paths),-1)
    x = np.clip(x-np.median(x,axis=0),-.65,.65)
    x -= x.mean(0)
    _,s,v = np.linalg.svd(x,full_matrices=False)
    basis = v[:AXES]*s[:AXES,None]/np.sqrt(len(paths)-1)
    for mode in basis:
        if mode[np.argmax(abs(mode))]<0:
            mode *= -1
    packed = np.rint(basis*256).clip(-127,127).astype('i1')
    observed = x.T@x/(len(x)-1)
    restored = packed.astype(float)/256
    predicted = restored.T@restored
    # Cross-interval entries only. Independent movements predict zero.
    ids = np.arange(x.shape[1])//3
    mask = ids[:,None]!=ids[None,:]
    return packed.tobytes(), np.sum((observed[mask]-predicted[mask])**2), np.sum(observed[mask]**2)


def train(cache):
    records = load(cache)
    payload = bytearray()
    errors = []
    counts = []
    for code,c in enumerate(KANA):
        rows = [ordered(*row) for row in records[c]]
        for i,lines in enumerate(zip(*rows,strict=True)):
            paths = np.array([resample(line,GRID+1) for line in lines])
            windows = WINDOWS.get((c,i)) or landmarks(np.median(paths,axis=0))
            if not windows:
                continue
            windows = [(round(t*255)/255,d%8) for t,d in windows]
            basis,error,total = encode(paths,windows)
            size = len(windows)+1
            payload.extend([code,i,size])
            for t,d in windows:
                payload.extend([round(t*255),d])
            payload.extend(basis)
            counts.append((c,i+1,size))
            errors.append([error,total])
    print(' '.join(f'{c}{i}→{n}' for c,i,n in counts))
    print(len(set(c for c,_,_ in counts)),'kana,',len(counts),'strokes,',
          sum(n for _,_,n in counts),'movements,',len(payload),'bytes')
    error,total = np.sum(errors,axis=0)
    print('Training cross-interval covariance error / independent baseline (Frobenius):',
          round(np.sqrt(error/total),4))
    return payload


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache',type=Path)
    parser.add_argument('--out',type=Path,default=LAB/'gesture-data.js')
    args = parser.parse_args()
    data = train(args.cache)
    args.out.write_text(
        '// Generated by fit_gestures.py from Handwritten Stroke LOD.\n'
        '// © Wataru Naotsuka and contributors, https://strokelod.watneru.com/export\n'
        '// Adapted under CC BY 4.0, https://creativecommons.org/licenses/by/4.0/\n'
        f'export const axes = {AXES};\n'
        f'export const movements = "{base64.b64encode(data).decode()}";\n')
