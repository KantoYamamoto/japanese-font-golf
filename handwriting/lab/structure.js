import {noise, seedAt} from './rhythm.js';

// Decode a fresh set of proportions from the occurrence seed. All letters
// share the same five parameters. Kana reuse their three learned shape axes.
export function generateStructure(char, key, {structure,variation,care}) {
  if (!structure || !variation || !/[\p{L}\p{N}]/u.test(char)) return;
  const random = noise(seedAt(key,1000+char.codePointAt(0)));
  const amount = structure*variation;
  const width = .21*random(), center = .25*random(), level = .30*(1-.72*care)*random();
  const taper = .14*random(), balance = .12*random();
  const offsets = /[ぁ-ゖ]/u.test(char) ? Array.from({length:3},()=>random()*amount*1.15) : null;
  return {width,center,level,taper,balance,amount,offsets};
}

// Map all strokes together, including both sides of every intersection.
// The parabolas move the middle while leaving opposite edges in place.
export function reshape(lines, shape) {
  const {width,center,level,taper,balance,amount} = shape;
  let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
  for (const line of lines) for (const p of line) {
    left = Math.min(left,p.x);
    right = Math.max(right,p.x);
    top = Math.min(top,p.y);
    bottom = Math.max(bottom,p.y);
  }
  const w = Math.max(1,(right-left)/2), h = Math.max(1,(bottom-top)/2);
  const strength = amount*Math.min(1,Math.sqrt(7/lines.length));
  // Reserve room for the landing and the nib around tall or wide letters.
  const xRoom = Math.max(0,Math.min(1,(48-w)/10));
  const yRoom = Math.max(0,Math.min(1,(48-h)/10));
  for (const line of lines) for (const p of line) {
    const u = (p.x-left)/w-1, v = (p.y-top)/h-1;
    p.x += strength*w*(xRoom*u*(width+taper*v) + center*(1-u*u));
    p.y += strength*h*(yRoom*v*(-.65*width+balance*u) + level*(1-v*v));
  }
}
