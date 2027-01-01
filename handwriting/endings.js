// One choice of pen lift per stroke, in writing order. Handwritten kana
// sometimes round off the same turn that is pronounced in the guide.
const kana = {
  あ:'SSF', い:'HS', う:'HF', え:'HS', お:'SFS',
  か:'HSS', き:'SSHS', く:'S', け:'HSF', こ:'HS',
  さ:'SHS', し:'F', す:'SF', せ:'SHS', そ:'S',
  た:'SSHS', ち:'SF', つ:'F', て:'S', と:'SS',
  な:'SSHS', に:'HHS', ぬ:'SS', ね:'SS', の:'F',
  は:'HSS', ひ:'S', ふ:'HSHS', へ:'S', ほ:'HSSS',
  ま:'SSS', み:'SF', む:'SHS', め:'SF', も:'FSS',
  や:'FHS', ゆ:'SF', よ:'SS', ら:'HF', り:'HF',
  る:'S', れ:'SH', ろ:'F', わ:'SF', を:'SSS', ん:'F',
};
const ends = {S:'止め', H:'はね', F:'払い'};

// Measure the exit from the actual bend, including hooks on strokes that
// KanjiVG labels as simple verticals (the first stroke of 氷, for example).
export function upturn(line) {
  const tip = line.at(-1);
  let bottom = tip;
  for (let i = line.length - 2; i >= 0; i--) {
    const p = line[i];
    if (tip.length - p.length > Math.min(18, tip.length * .45)) break;
    if (p.y > bottom.y) bottom = p;
  }
  return bottom.y - tip.y > 1.1 ? tip.length - bottom.length : 0;
}

// https://kanjivg.tagaini.net/stroke-types.html
// Use the first variant in compound types such as ㇔/㇏, with the actual
// direction of the tail taking precedence for ambiguous turns.
export function ending(char, index, type, points) {
  if (kana[char]) return ends[kana[char][index]] || '点';
  const kind = type[0];
  if (!kind) {
    if (char === '、') return '点';
    if (/[ァ-ヺ]/u.test(char)) {
      const a = points[0], b = points.at(-1);
      if (b.length < 23) return '点';
      if (b.x < a.x - 9 || b.y < a.y - 18) return '払い';
      if (upturn(points)) return 'はね';
    }
    return '止め';
  }
  if ('㇁㇂㇃㇆㇈㇉㇖㇚㇟㇡'.includes(kind)) return 'はね';
  if ('㇑㇕㇒㇔'.includes(kind) && upturn(points)) return 'はね';
  if ('㇒㇓㇇㇋'.includes(kind)) return '左払い';
  if (kind === '㇏') return '右払い';
  if ('㇀㇙'.includes(kind)) return '払い';
  if (kind === '㇔') return '点';
  return '止め';
}

// Distance to release pressure, in the same 109-unit coordinates as the path.
export function penProfile(kind, points, care) {
  const length = points.at(-1).length;
  if (kind === 'はね') {
    // Hold at the corner, then leave quickly in the direction of the hook.
    const tail = upturn(points) || Math.min(9, length * .32);
    return t => {
      const u = (1-t) * length / tail;
      return (.045 + .955 * Math.min(1, u)**.82) * (1 + .24 * Math.exp(-3*(u-1)**2));
    };
  }
  if (kind === '点') return t => .73 + .45*t;
  if (kind === '止め') return t => 1 + (.08 + .15*care) * t**7;
  if (kind === '右払い') {
    // Press into the last third before releasing, unlike the gradual left sweep.
    return t => (1 + .35*Math.exp(-23*(t-.71)**2)) * (1 - .96*t**6);
  }
  return t => 1 - .96 * t**(2.1 + .7*care);
}
