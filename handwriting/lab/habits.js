import {noise, seedAt} from './rhythm.js';
import {measure} from './skeleton.js';

// In き and さ the hook can reach back towards the start of the lower bowl.
// Move both tips, keeping the pen lift and leaving both far ends in place.
function bowlGap(hook, bowl, amount) {
  const a = hook.at(-1), b = bowl[0];
  const dx = b.x-a.x, dy = b.y-a.y, span = bowl.at(-1).length;
  const pull = amount * Math.min(.23,.20*Math.min(a.length,span)/Math.max(1,Math.hypot(dx,dy)));
  for (const p of hook) {
    const t = pull*(p.length/a.length)**2;
    p.x += dx*t;
    p.y += dy*t;
  }
  for (const p of bowl) {
    const t = pull*(1-p.length/span)**2;
    p.x -= dx*t;
    p.y -= dy*t;
  }
}

// These are design rules. Each writer uses the same preferences across
// letters, tools and takes, including when a component recurs in a kanji.
export function personalize(char, lines, {seed, variation}) {
  const kanji = /\p{Unified_Ideograph}/u.test(char);
  if (!variation || !lines.length || !(kanji || /[ぁ-ゖァ-ヺ]/u.test(char))) return;
  const random = noise(seedAt(seed,900));
  const [roundness,close,bow,flare,sweep] = Array.from({length:5},()=>variation*random());
  const base = char.normalize('NFD')[0];
  const i = base==='き' ? 2 : base==='さ' ? 1 : -1;
  if (i>=0 && lines[i+1]) bowlGap(lines[i],lines[i+1],close);

  // Let the writer round the interior without changing the bounding box.
  let left=Infinity, right=-Infinity;
  if (!kanji) for (const line of lines) for (const p of line) {
    left = Math.min(left,p.x);
    right = Math.max(right,p.x);
  }
  for (const line of lines) {
    const end = line.at(-1);
    const dx = end.x-line[0].x, dy = end.y-line[0].y;
    const reach = line.ending==='右払い' ? .18*sweep*Math.min(1,8/lines.length) : 0;
    for (const p of line) {
      const u = p.x-54.5, v = p.y-54.5;
      if (kanji) {
        // Taper the sides and bow the horizontals with a single spatial
        // warp so that the edges of enclosed shapes keep meeting.
        const tail = reach*(p.length/end.length)**2;
        p.x += .15*flare*u*Math.tanh(v/31) + dx*tail;
        p.y += .0022*bow*(u*u-440) + dy*tail;
      } else {
        const span = right-left;
        const t = span ? 2*(p.x-left)/span-1 : 0;
        p.x += .06*roundness*span*t*(1-t*t)/(1+(v/40)**2);
      }
    }
    measure(line);
  }
}
