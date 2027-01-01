import {noise, reference, seedAt} from './rhythm.js';

// Decode a fresh set of proportions from the occurrence seed. All letters
// share the same five parameters. Kana reuse their three learned shape axes.
export function generateStructure(char, key, {structure,variation,care,flow=0}, rhythm) {
  if (!structure || (!variation && !rhythm) || !/[\p{L}\p{N}]/u.test(char)) return;
  const random = noise(seedAt(key,1000+char.codePointAt(0)));
  const draw = () => variation*random();
  const width = .21*draw(), center = .25*draw(), level = .30*(1-.72*care)*draw();
  const taper = .14*draw(), balance = .12*draw();
  const offsets = /[ぁ-ゖ]/u.test(char) ? Array.from({length:3},()=>draw()*structure*1.15) : null;
  const shape = {key,width,center,level,taper,balance,structure,offsets};
  // The kana shape samples already encode width relative to height.
  if (offsets) shape.width = 0;
  if (offsets && flow) {
    shape.taper *= 1-.56*flow;
    shape.balance *= 1-.56*flow;
    shape.center *= 1-.48*flow;
    shape.level *= 1-.48*flow;
  } else if (rhythm) {
    // A feature can be stable for one writer and more variable for another.
    // Keep the center and the sides coupled so shared junctions stay joined.
    const {drive,lateral,vertical} = rhythm;
    shape.center += flow*(reference*(.09*lateral+.065*drive)-(.22-.21*lateral)*center);
    shape.level += flow*(reference*(.08*vertical-.044*drive)-(.19-.16*vertical)*level);
    shape.width += flow*(reference*(.075*lateral-.048*drive)-.34*width);
    shape.taper += flow*(reference*.052*vertical-.18*taper);
    shape.balance += flow*(reference*.043*lateral-.21*balance);
  }
  return shape;
}

// Map all strokes together, including both sides of every intersection.
// The parabolas move the middle while leaving opposite edges in place.
export function reshape(lines, shape) {
  const {width,center,level,taper,balance,structure} = shape;
  let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
  for (const line of lines) for (const p of line) {
    left = Math.min(left,p.x);
    right = Math.max(right,p.x);
    top = Math.min(top,p.y);
    bottom = Math.max(bottom,p.y);
  }
  const w = Math.max(1,(right-left)/2), h = Math.max(1,(bottom-top)/2);
  const strength = structure*Math.min(1,Math.sqrt(7/lines.length));
  // Reserve room for the landing and the nib around tall or wide letters.
  const xRoom = Math.max(0,Math.min(1,(48-w)/10));
  const yRoom = Math.max(0,Math.min(1,(48-h)/10));
  for (const line of lines) for (const p of line) {
    const u = (p.x-left)/w-1, v = (p.y-top)/h-1;
    p.x += strength*w*(xRoom*u*(width+taper*v) + center*(1-u*u));
    p.y += strength*h*(yRoom*v*(-.65*width+balance*u) + level*(1-v*v));
  }
}
