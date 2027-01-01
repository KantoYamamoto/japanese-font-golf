import {noise, seedAt} from './rhythm.js';
import {measure} from './skeleton.js';

// Look for a pen stop at a transverse join, and keep free, nearly straight
// runs as alternatives. Judge clearance on the ink already laid down.
function sites(lines) {
  const joins = [], runs = [];
  for (const [index,line] of lines.entries()) {
    const end = line.at(-1);
    if (line.ending==='点' || end.length<29) continue;
    const other = lines.filter(l=>l!==line);
    if (line.ending==='止め') {
      const a = line.findLast(p=>p.length<=end.length-16);
      const span = Math.hypot(end.x-a.x,end.y-a.y);
      const joinsStroke = q => Math.abs(Math.sin(end.direction-q.direction))>.75
        && Math.hypot(end.x-q.x,end.y-q.y)<Math.min(2.8,end.r+q.r);
      if (span>.94*(end.length-a.length)) {
        const contact = other.map(l=>l.find(joinsStroke)).find(Boolean);
        if (contact) joins.push({index,point:line.length-1,contact});
      }
    }
    const point = line.findIndex(p=>p.length>=end.length*.5);
    const p = line[point];
    const clear = q => Math.hypot(q.x-p.x,q.y-p.y)>p.r+q.r+4;
    if (line.every(q=>Math.abs(q.length-p.length)>11 || Math.cos(q.direction-p.direction)>.9)
        && other.every(l=>l.every(clear))) runs.push({index,point});
  }
  return joins.length ? joins : runs;
}

// One small, localized lapse at most. A separate stream keeps the other
// movements identical when the effect is switched off.
export function allowSlip({char,seed,lines}, {mode,care,variation,showSlip}) {
  const han = /\p{Unified_Ideograph}/u.test(char);
  if (!variation || (!han && !/[あ-んア-ヴ]/u.test(char))) return;
  if ('ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ'.includes(char)) return;
  const random = noise(seedAt(seed,625));
  const rate = (han ? .20 : .115)*(mode==='quick' ? 1.45 : 1);
  const draw = (random()+1)/2;
  if (draw>=rate && !showSlip) return;
  const choices = sites(lines);
  if (!choices.length) return;
  const {index,point,contact} = choices[Math.floor((random()+1)*.5*choices.length)];
  // Only the precision of a stop depends on care. A rare mid-stroke
  // stumble has the same probability at either end of the slider.
  if (!showSlip && draw>=rate*(contact ? 1-.65*care : .35)) return;
  const line = lines[index], pivot = line[point];
  const stop = point===line.length-1;
  const angle = pivot.direction + (stop ? 0 : Math.PI/2);
  let amount = (random()<0 ? -1 : 1)*(stop ? 4.25 : 1.75);
  if (contact && amount<0) {
    // Clear both ink radii, including the cap. For a heavy brush, extending
    // the stop is safer than erasing a large part of a short horizontal.
    const nx = -Math.sin(contact.direction), ny = Math.cos(contact.direction);
    const dot = nx*Math.cos(angle)+ny*Math.sin(angle);
    const offset = nx*(pivot.x-contact.x)+ny*(pivot.y-contact.y);
    const back = ((pivot.r+contact.r+1.2)*Math.sign(dot)+offset)/dot;
    amount = back<=Math.min(8.5,pivot.length*.24) ? -back/.86 : 4.25;
  }
  amount *= variation*Math.min(1,Math.sqrt(9/lines.length));
  const reach = stop ? Math.max(16,2.65*Math.abs(amount)) : 11;
  for (const p of line) {
    const t = Math.abs(p.length-pivot.length)/reach;
    if (t>=1) continue;
    const shift = amount*(1-t)**2*(1+2*t);
    p.x += shift*Math.cos(angle);
    p.y += shift*Math.sin(angle);
  }
  measure(line);
  return {index,point,kind:!stop ? '曲がり' : amount>0 ? 'はみ出し' : '手前で止まる'};
}
