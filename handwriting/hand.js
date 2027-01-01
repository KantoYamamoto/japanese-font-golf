import {characters, shapes} from './model.js';

// A letter stores control-point counts, its mean shape and three independent
// modes of variation across the whole letter (not separate models per stroke).
const bytes = Int8Array.from(atob(shapes), code => code.charCodeAt(0));
const alphabet = new Map();
let pos = 0;
for (const char of characters) {
  const count = bytes[pos++];
  const lengths = bytes.slice(pos, pos+count);
  pos += count;
  const size = lengths.reduce((n,k) => n+2*k, 0);
  alphabet.set(char, {lengths, pos, size});
  pos += size*4;
}

// Convert sample points to cubic segments with a shared tangent at each knot.
function curve(points) {
  const d = [points[0],points[1]];
  for (let i = 0; i < points.length-2; i += 2) {
    const prev = Math.max(0,i-2), next = Math.min(points.length-2,i+4);
    for (const k of [0,1]) d.push(points[i+k]+(points[i+2+k]-points[prev+k])/6);
    for (const k of [0,1]) d.push(points[i+2+k]-(points[next+k]-points[i+k])/6);
    d.push(points[i+2],points[i+3]);
  }
  return d;
}

export function predict(char, random, amount, offsets, residual) {
  const model = alphabet.get(char);
  if (!model) return null;
  const {size, lengths} = model;
  // Bounded draws avoid combining improbable extremes into an illegible letter.
  const z = Array.from({length:3}, () => random()+random()+random());
  let strength = amount / Math.max(1, Math.hypot(...z)/2);
  // Mix in one occurrence's offsets after bounding the writer's shape,
  // then decode the three shared components just once.
  if (offsets) {
    for (let j=0; j<3; j++) z[j] = strength*z[j] + offsets[j];
    strength = 1;
  }
  let i = model.pos;
  return Array.from(lengths, (length,stroke) => {
    const points = [];
    for (let k = 0; k < 2*length; k++, i++) {
      const delta = z[0]*bytes[i+size] + z[1]*bytes[i+2*size] + z[2]*bytes[i+3*size];
      points.push(54.5 + bytes[i]/2 + strength*delta/4);
    }
    if (residual) residual(stroke,points);
    return curve(points);
  });
}
