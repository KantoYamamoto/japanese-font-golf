import assert from 'node:assert/strict';
import test from 'node:test';
import {gripChange} from './pressure.js';

test('grip modulation varies continuously through a stroke and stays bounded',()=>{
  for (let i=0;i<48;i++) {
    const phase = i*Math.PI/24;
    for (let k=0;k<16;k++) {
      const a = gripChange(k/16,phase), b = gripChange((k+1)/16,phase);
      const mid = gripChange((k+.5)/16,phase);
      assert.ok(Math.abs(mid-(a+b)/2)<1e-12);
      assert.ok(Math.max(Math.abs(a),Math.abs(b))<.16);
      assert.ok(Math.abs(mid+gripChange((k+.5)/16,phase+Math.PI))<1e-12);
    }
    assert.equal(gripChange(-.01,phase),gripChange(0,phase));
    assert.equal(gripChange(1.01,phase),gripChange(1,phase));
  }
});

test('the new modes redistribute grip without increasing its RMS scale',()=>{
  let oldPower=0, newPower=0, error=0;
  // Orthogonal phases span both modes of each model.
  for (const phase of [0,Math.PI/2]) for (let k=0;k<=16;k++) {
    const t = k/16;
    const original = .11*Math.sin(phase+4*t)+.04*Math.cos(phase+9*t);
    const fitted = gripChange(t,phase);
    oldPower += original**2;
    newPower += fitted**2;
    error += (fitted-original)**2;
  }
  assert.ok(error>.05*oldPower);
  assert.ok(Math.abs(Math.sqrt(newPower/oldPower)-1)<.01);
});
