import {noise, seedAt} from './rhythm.js';
import {localSpread} from './repeats.js';
import {strokeProfile} from './stroke-profile.js';

// Room for an endpoint to move before it disturbs another stroke or a loop.
function clearance(targets, index, tip, opposite) {
  let gap = Math.hypot(tip.x-opposite.x,tip.y-opposite.y);
  let guide;
  for (const other of targets) {
    if (other===targets[index]) continue;
    for (const p of other) {
      const x = p.x-tip.x, y = p.y-tip.y;
      if (Math.abs(x)>=9 || Math.abs(y)>=9) continue;
      const d = Math.hypot(x,y);
      if (d>=gap) continue;
      gap = d;
      // A join can slide along the middle of a transverse stroke, but
      // not past its end or around a corner.
      guide = gap<3 && p.length>10 && other.at(-1).length-p.length>10
        && p.fold<.1 && Math.abs(Math.sin(tip.direction-p.direction))>.85 ? p : null;
    }
  }
  return {freedom:.14+.86*Math.max(0,Math.min(1,(gap-2.5)/6)),guide};
}

function alongGuide(p, direction, distance) {
  const step = distance*Math.sign(Math.sin(p.direction-direction));
  return [step*Math.cos(p.direction),step*Math.sin(p.direction)];
}

// Choose a landing, a heading and a reach once per stroke.
export function aim(line, targets, index, seed, settings, char) {
  const {care,variation,landing,reach=.5} = settings;
  if (!variation) return;
  const target = targets[index], a = target[0], b = target.at(-1);
  const chord = Math.hypot(b.x-a.x,b.y-a.y);
  const straight = chord/b.length>.975;
  const settle = Math.min(20,.42*b.length,target.find(p=>p.fold>.5)?.length ?? Infinity);
  const sparse = Math.min(1, Math.sqrt(5/targets.length));
  const room = Math.min(1,b.length/34)*(line.ending==='点' ? .42 : 1);
  const miss = variation*sparse*room*(.1+1.12*(1-care)**1.2);
  const start = clearance(targets,index,a,b), finish = clearance(targets,index,b,a);

  // Isolate this stream so moving the landing slider never rerolls the angle.
  const tip = noise(seedAt(seed,180+index));
  const travel = noise(seedAt(seed,280+index));
  const x = (tip()+tip())/2, y = (tip()+tip())/2;
  const turn = travel(), z = travel();
  const weight = settings.learnedAim && char ? Math.min(1,settings.flow/.75) : 0;
  const profile = weight && strokeProfile(char,targets,index,x,y,z);
  const adjust = (n,i)=>profile ? n+weight*(Math.max(-1.6,Math.min(1.6,profile[i]))-n) : n;
  const along = 1.2*adjust(x,0), across = adjust(y,1);
  const c = Math.cos(a.direction), s = Math.sin(a.direction);
  const range = landing*Math.min(7.5*miss*start.freedom,straight ? .12*chord : .18*settle);
  let dx = range*(along*c-across*s), dy = range*(along*s+across*c);

  // A turn or closed loop has less freedom to swing than a free bar.
  const give = miss*finish.freedom*(straight ? 1 : .55)*Math.min(1,66/b.length);
  const angle = .087*give*turn;
  // A segmented stroke already got its reach from the joint movement draw.
  const error = line.cuts ? 0 : .116*give*adjust(z,2);
  const u = (1+error)*Math.cos(angle), v = (1+error)*Math.sin(angle);
  // At 50 keep the original stroke. Rescale about the actual landing so
  // moving this control never resamples or rotates the planned chord.
  const stretch = (2*reach-1)*error/(1+error);
  // A bar between two sides (e.g. the middle of 日) can change the
  // spacing without opening a gap. Let the far end follow most of it.
  let ex = 0, ey = 0;
  if (straight && start.guide && finish.guide) {
    const slide = Math.min(5,.13*chord)*miss;
    const [sx,sy] = alongGuide(start.guide,a.direction,slide*landing*across);
    dx += sx;
    dy += sy;
    [ex,ey] = alongGuide(finish.guide,a.direction,slide*(.7*across+.3*travel()));
  }
  // Share a missed landing across a whole bar so there is no kink near
  // the start. On curves settle back into the path before the first turn.
  const residual = line.kana && !straight ? .35*variation*travel() : 0;
  for (const p of line) {
    const x = p.x-a.x, y = p.y-a.y, t = p.length/b.length;
    const progress = Math.min(1,p.length/settle);
    const keep = straight ? 1-t : (1-progress)**2*(1+2*progress);
    p.x = a.x + u*x-v*y + keep*dx+t*ex;
    p.y = a.y + v*x+u*y + keep*dy+t*ey;
    if (residual) {
      // The observed kana profile controls a small, smooth change to the
      // bowl, independent of care and zero at the two ends.
      const i = Math.min(3,Math.floor(4*t));
      const width = localSpread[i]+(4*t-i)*(localSpread[i+1]-localSpread[i]);
      const shift = residual*width*4*t*(1-t);
      p.x -= shift*Math.sin(p.direction);
      p.y += shift*Math.cos(p.direction);
    }
    if (stretch) {
      p.x += stretch*(p.x-(a.x+dx));
      p.y += stretch*(p.y-(a.y+dy));
    }
  }
}
