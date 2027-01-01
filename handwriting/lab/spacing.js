// Take horizontal slices of the ink, including room for the tip to pass.
// Outward strokes at different heights can share the same horizontal space.
function silhouette(lines, settings) {
  const left = new Float64Array(80).fill(Infinity);
  const right = new Float64Array(80).fill(-Infinity);
  const brush = settings.mode==='brush';
  const pad = (settings.mode==='quick' ? 4 : 5) + 3*settings.care;
  const nominal = (brush ? 2.55+4.45*settings.pressure : 1.15+2.9*settings.pressure)
    * Math.min(1,Math.sqrt(6.2/lines.length));
  for (const line of lines) for (const p of line) {
    const r = (p.r ?? nominal)*(brush ? 1.35 : 1.08) + pad;
    const center = p.y + 24;
    const low = Math.max(0,Math.ceil((center-r)/2));
    const high = Math.min(right.length-1,Math.floor((center+r)/2));
    for (let i=low; i<=high; i++) {
      const dx = Math.sqrt(Math.max(0,r*r-(center-2*i)**2));
      left[i] = Math.min(left[i],p.x-dx);
      right[i] = Math.max(right[i],p.x+dx);
    }
  }
  return {left,right};
}

// Keep the control's line breaks. Plan the pen-up distance on skeletons,
// then refine placement with the actual pressure, endpoints and corrections.
export function placeLetters(items, settings, source) {
  let previous, edge;
  for (const item of items) {
    const shape = settings.tuck ? silhouette(item[source],settings) : null;
    if (!shape || previous?.row!==item.row) {
      item.inkX = item.x;
    } else {
      let step = item.x-previous.x;
      if (previous.index+1===item.index) {
        // A comma still leaves a pause. A narrow pair of kana can sit closer.
        let required = step*(previous.rest ? .78 : .51);
        for (let j=0; j<edge.length; j++) required = Math.max(required,edge[j]-shape.left[j]);
        step = Math.min(step, .9*required+.1*step);
      }
      item.inkX = previous.inkX + step;
    }
    previous = item;
    edge = shape?.right;
  }
}
