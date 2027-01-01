// Strength used to fit the writer model. Keep its scale independent of
// the slider, which controls only deviations around this writer.
export const reference = .86;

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
  // Which parts of a letter are flexible, how tightly the writer spaces
  // letters, and how soon they release the nib persist across takes.
  const style = noise(seedAt(seed,804));
  const [lateral,vertical,spacing,release,lean] = Array.from({length:5},()=>settings.habits ? style() : 0);
  const flow = (settings.flow || 0)*reference;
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
        if (!memory) return amount*Math.tanh(.78*independent() + .72*slow[i]);
        // A symmetric change of tempo or size must not push a writer
        // already near the edge of the tanh curve towards the middle.
        const bias = .78*profile[i], movement = .72*slow[i];
        const deviation = (Math.tanh(bias+movement)-Math.tanh(bias-movement))/2;
        return .86*(reference*Math.tanh(.64*profile[i]) + variation*deviation);
      });
      retention = .83;
      const [tilt, size, grip, tempo, baseline, rise] = values;
      const state = {
        amount, formAmount:memory ? .86*reference : amount,
        size:1+.073*size, tilt:.097*tilt, rise:.06*rise,
        pressure:1+.21*grip, tempo:1+.24*tempo,
        dx:amount*change()*1.35, dy:baseline*4.3+amount*change()*.85,
        ease:mode==='quick' ? 1.33 : mode==='brush' ? .81 : 1,
      };
      if (flow) {
        const drive = Math.tanh(1.4*tempo-.55*grip);
        state.rhythm = {flow,drive,lateral,vertical,spacing,release};
        state.rise += flow*(.038*lean + .055*rise + .027*drive);
        state.pressure *= 1+flow*(.09*grip-.05*drive);
      }
      return state;
    },
  };
}
