// The writer is stable across takes. Numbering random streams by position keeps
// comparisons paired when a suffix changes or one mechanism is disabled.
export function seedAt(seed, index) {
  let h = (seed ^ Math.imul(index+1,0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 16),0x21f0aaad);
  h = Math.imul(h ^ (h >>> 15),0x735a2d97);
  return (h ^ (h >>> 15)) >>> 0;
}

export function noise(seed) {
  let index = 0;
  return () => seedAt(seed, index++) / 2147483648 - 1;
}

export function writer(settings) {
  const {seed, variation, memory, mode} = settings;
  // Hold the handwriting style and phrase rhythm fixed while adjusting care.
  const amount = variation*.86;
  const traits = noise(seedAt(seed, 400));
  const profile = Array.from({length:6}, traits);
  const slow = Array(6).fill(0);
  let retention = 0;
  return {
    breathe(factor) { retention *= factor; },
    move(index) {
      const change = noise(seedAt(index, 350));
      const independent = noise(seedAt(index, 351));
      const a = memory ? retention : 0;
      // Six correlated-in-time channels, with the same marginal noise
      // distribution in the independent control as in the first letter.
      const values = slow.map((previous,i) => {
        const step = (change()+change()+change())/1.35;
        slow[i] = a*previous + Math.sqrt(1-a*a)*step;
        const trait = memory ? profile[i] : independent();
        return amount*Math.tanh(.78*trait + .72*slow[i]);
      });
      retention = .83;
      const [tilt, size, grip, tempo, baseline, rise] = values;
      return {
        amount, size:1+.073*size, tilt:.097*tilt, rise:.06*rise,
        pressure:1+.21*grip, tempo:1+.24*tempo,
        dx:amount*change()*1.35, dy:baseline*4.3+amount*change()*.85,
        ease:mode==='quick' ? 1.33 : mode==='brush' ? .81 : 1,
      };
    },
  };
}
