// The V12 form of the ignition laws (issue #8 items 1, 3, 4; the v8 ledger's
// P1-G3 / P1-G4 / P1-G5 half of test/timing.test.mjs, re-authored on this tree's
// 60 deg geometry instead of copied: twelve cylinders, 60 deg pulses, six pins).
//
// Why this file exists: at v12.0.0 `SPEC.ignitionAdvance` is a bare number and
// `timing.firingProgress()` is a dead function - measured, not asserted - no file
// in that tree imports it (`grep -nE "firingProgress|ignitionAdvance"` over
// `git ls-tree -r --name-only v12.0.0` names only its definition in
// src/engine/timing.js and the constant in src/engine/spec.js), and it returns the
// raw cycle angle with a window of 14..700 deg, i.e. 95 % of the cycle "burning".
// A law that nothing calls cannot fail, which is the dead-attribute shape the tdd
// trap catalogue names. These laws are written first and run against that tree, so
// the failure is on record before the model exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEC, wrap720 } from '../src/engine/spec.js';
import { firingProgress } from '../src/engine/timing.js';
import {
  centrifugalAdvance,
  vacuumAdvance,
  manifoldVacuum,
  totalAdvance,
  sparkAngle,
} from '../src/engine/ignition.js';
import { RPM_MAX } from '../src/engine/animation.js';

const IG = SPEC.ignition;
const CYLS = SPEC.cylinders;
const RPM_CEIL = RPM_MAX; // 4000: this product's published rpm ceiling, the same number SPEC.ignition.vacuumModel.rpmRef names

test('SPEC.ignition is one named authority: base, burn window, two curves and a ceiling', () => {
  assert.ok(IG, 'SPEC.ignition is missing, so nothing here has a source');
  assert.ok(!('ignitionAdvance' in SPEC), 'SPEC.ignitionAdvance is still beside SPEC.ignition - two authorities for one fact');
  for (const k of ['baseDeg', 'burnDeg', 'maxTotalDeg']) {
    assert.ok(Number.isFinite(IG[k]), `SPEC.ignition.${k} is not a number`);
  }
  for (const [k, row] of [['centri', IG.centri], ['vacuum', IG.vacuum], ['vacuumModel', IG.vacuumModel]]) {
    assert.ok(row, `SPEC.ignition.${k} is missing`);
    for (const [f, v] of Object.entries(row)) {
      assert.ok(Number.isFinite(v), `SPEC.ignition.${k}.${f} is not a number`);
    }
    assert.ok(row.startRpm === undefined || row.startRpm < row.fullRpm, `${k}: ramp start is not below its end`);
    assert.ok(row.startKpa === undefined || row.startKpa < row.fullKpa, `${k}: ramp start is not below its end`);
  }
  // The ceiling has to be a reachable clamp, not a decoration: base + both caps
  // must overshoot it, and it must stay well inside one 60 deg pulse, because on a
  // 60 deg V12 a spark may not be pushed past the cylinder that fires next.
  assert.ok(IG.baseDeg + IG.centri.maxDeg + IG.vacuum.maxDeg > IG.maxTotalDeg, 'the total-advance clamp can never engage');
  assert.ok(IG.maxTotalDeg < 60, `a ${IG.maxTotalDeg} deg advance exceeds this engine's 60 deg pulse spacing`);
  assert.ok(IG.burnDeg > 0 && IG.burnDeg < 180, `burn window ${IG.burnDeg} deg is not a burn window`);
  // One fact, two names: the rpm the manifold corners are measured at has to be the
  // rpm surface the product publishes, or the blend and the slider disagree.
  assert.equal(IG.vacuumModel.rpmRef, RPM_MAX, `vacuumModel.rpmRef ${IG.vacuumModel.rpmRef} is not the published RPM_MAX ${RPM_MAX}`);
});

test('centrifugal advance is a clamped ramp: zero at and below its start rpm, capped at and above its full rpm', () => {
  const C = IG.centri;
  assert.equal(centrifugalAdvance(0), 0);
  assert.equal(centrifugalAdvance(C.startRpm), 0);
  const mid = (C.startRpm + C.fullRpm) / 2;
  assert.ok(Math.abs(centrifugalAdvance(mid) - C.maxDeg / 2) < 1e-9, `mid-rpm ${centrifugalAdvance(mid)}`);
  assert.equal(centrifugalAdvance(C.fullRpm), C.maxDeg);
  assert.equal(centrifugalAdvance(RPM_CEIL + 500), C.maxDeg); // past the product's ceiling too
  let prev = -1;
  for (let rpm = 0; rpm <= RPM_CEIL; rpm += 25) {
    const v = centrifugalAdvance(rpm);
    assert.ok(v >= prev - 1e-12, `centrifugal advance not monotone at ${rpm}: ${prev} -> ${v}`);
    assert.ok(v >= 0 && v <= C.maxDeg + 1e-12, `centrifugal advance out of clamp at ${rpm}: ${v}`);
    prev = v;
  }
});

test('manifold vacuum derives from throttle and rpm over the documented model, never a constant', () => {
  const M = IG.vacuumModel;
  for (let rpm = 0; rpm <= RPM_CEIL; rpm += 200) {
    const wot = manifoldVacuum(rpm, 100);
    assert.ok(wot >= 0 && wot <= M.wotLossKpa * (rpm / RPM_CEIL) + 1e-9, `WOT vacuum at ${rpm}: ${wot}`);
    const closed = manifoldVacuum(rpm, 0);
    const expect = M.closedKpa * (1 - M.closedFall * (rpm / RPM_CEIL));
    assert.ok(Math.abs(closed - expect) < 1e-9, `closed-throttle vacuum at ${rpm}: ${closed} != ${expect}`);
    let prev = Infinity;
    for (let t = 0; t <= 100; t += 5) {
      const v = manifoldVacuum(rpm, t);
      assert.ok(v <= prev + 1e-9, `vacuum rose with throttle at rpm ${rpm}: ${prev} -> ${v}`);
      assert.ok(v >= 0 && v <= M.atmKpa, `vacuum ${v} outside 0..${M.atmKpa} at rpm ${rpm} throttle ${t}`);
      prev = v;
    }
  }
  assert.ok(manifoldVacuum(800, 25) > 60, `part-throttle vacuum ${manifoldVacuum(800, 25)}`);
  assert.ok(manifoldVacuum(RPM_CEIL, 100) < IG.vacuum.startKpa, 'WOT at the ceiling is not vacuum-free');
});

test('vacuum advance is a clamped function of vacuum: nothing at WOT, full at high vacuum', () => {
  const VC = IG.vacuum;
  assert.equal(vacuumAdvance(0), 0);
  assert.equal(vacuumAdvance(VC.startKpa), 0);
  assert.ok(Math.abs(vacuumAdvance((VC.startKpa + VC.fullKpa) / 2) - VC.maxDeg / 2) < 1e-9);
  assert.equal(vacuumAdvance(VC.fullKpa), VC.maxDeg);
  assert.equal(vacuumAdvance(IG.vacuumModel.atmKpa), VC.maxDeg);
  let prev = -1;
  for (let v = 0; v <= 102; v += 1) {
    const a = vacuumAdvance(v);
    assert.ok(a >= prev - 1e-12 && a <= VC.maxDeg + 1e-12, `vacuum advance ${a} at ${v} kPa`);
    prev = a;
  }
  assert.ok(vacuumAdvance(manifoldVacuum(900, 20)) > 10, 'part throttle idle gets no vacuum advance');
  assert.equal(vacuumAdvance(manifoldVacuum(RPM_CEIL, 100)), 0, 'wide-open throttle adds vacuum advance');
});

test('total advance is base + centrifugal + vacuum, clamped at the published ceiling', () => {
  for (let rpm = 0; rpm <= RPM_CEIL; rpm += 150) {
    for (const t of [0, 20, 55, 100]) {
      const sum = IG.baseDeg + centrifugalAdvance(rpm) + vacuumAdvance(manifoldVacuum(rpm, t));
      const total = totalAdvance(rpm, t);
      assert.ok(Math.abs(total - Math.min(sum, IG.maxTotalDeg)) < 1e-9, `total ${total} vs sum ${sum}`);
      assert.ok(total >= IG.baseDeg - 1e-9 && total <= IG.maxTotalDeg + 1e-9, `total ${total} out of range`);
    }
  }
  const corner = totalAdvance(IG.centri.fullRpm, 0);
  assert.ok(
    IG.baseDeg + centrifugalAdvance(IG.centri.fullRpm) + vacuumAdvance(manifoldVacuum(IG.centri.fullRpm, 0)) > IG.maxTotalDeg,
    'the clamp corner is not reachable'
  );
  assert.equal(corner, IG.maxTotalDeg, `clamp corner ${corner}`);
});

test('firingProgress opens at the spark BTDC, runs through power TDC and closes after the burn window', () => {
  const adv = IG.baseDeg;
  const burn = IG.burnDeg;
  for (const c of CYLS) {
    const at = (cycle) => firingProgress(c, wrap720(c.powerTDC + cycle), adv);
    assert.equal(at(wrap720(720 - adv - 1)), -1, `cyl ${c.num} opens late`);
    assert.equal(at(wrap720(720 - adv)), 0, `cyl ${c.num} window does not open at the spark`);
    assert.equal(at(0), adv / (adv + burn), `cyl ${c.num} power TDC is not inside the window`);
    assert.equal(at(burn), 1, `cyl ${c.num} window does not close at the burn end`);
    assert.equal(at(burn + 1), -1, `cyl ${c.num} stays lit after the burn window`);
    let prev = -1;
    for (let cycle = 0; cycle < 720; cycle += 1) {
      const p = at(cycle);
      if (p >= 0) {
        assert.ok(p >= prev, `progress fell at cycle ${cycle}: ${prev} -> ${p}`);
        assert.ok(p <= 1 + 1e-12, `progress above 1 at cycle ${cycle}: ${p}`);
      }
      prev = p;
    }
    // the window wraps the 720 boundary without a gap: BTDC and ATDC halves join
    const open = wrap720(720 - adv);
    assert.equal(at(wrap720(open - 2)), -1, `cyl ${c.num} is lit two degrees before its spark`);
    const first = at(open);
    const next = at(wrap720(open + 2));
    assert.equal(first, 0);
    assert.ok(next > first && next < 1, `progress does not advance across the wrap: ${first} -> ${next}`);
    // the window is a window, not 95 % of the cycle: counting the integer crank
    // degrees it answers, both ends inclusive, it spans adv + burn + 1 samples and no
    // more - the shape v12.0.0's `c < 14 || c > 700` window (687 lit degrees) did not have
    const lit = Array.from({ length: 720 }, (_, i) => at(i) >= 0).filter(Boolean).length;
    assert.equal(lit, adv + burn + 1, `cyl ${c.num} is lit for ${lit} deg, not ${adv} + ${burn} plus both ends`);
    assert.equal(at(wrap720(720 - adv - 2)), -1, `cyl ${c.num} is lit two degrees before its spark`);
    assert.equal(at(wrap720(burn + 2)), -1, `cyl ${c.num} is lit two degrees after its burn end`);
  }
  // a bigger live advance opens the window earlier; the end stays put
  const c1 = CYLS[0];
  assert.equal(firingProgress(c1, wrap720(c1.powerTDC + wrap720(720 - 30)), 30), 0);
  assert.equal(firingProgress(c1, wrap720(c1.powerTDC + wrap720(720 - 31)), 30), -1);
  // the default is the published base, not a guess
  assert.equal(firingProgress(c1, c1.powerTDC), adv / (adv + burn));
});

test('the spark angle is powerTDC minus the live total advance, once per 720 per cylinder', () => {
  for (const c of CYLS) {
    for (const [rpm, t] of [[0, 100], [800, 0], [1600, 55], [3200, 100], [RPM_CEIL, 30]]) {
      const adv = totalAdvance(rpm, t);
      const ang = sparkAngle(c, rpm, t);
      assert.ok(Math.abs(wrap720(ang + adv - c.powerTDC)) < 1e-9, `cyl ${c.num} ${rpm}/${t}: ${ang} not powerTDC-${adv}`);
      assert.ok(adv > 0 && adv <= IG.maxTotalDeg);
      const ahead = wrap720(ang - c.powerTDC);
      assert.ok(ahead >= 720 - IG.maxTotalDeg && ahead < 720, `cyl ${c.num} spark is not BTDC: ${ahead}`);
    }
  }
  // twelve cylinders, twelve distinct sparks, still 60 deg apart after the shift
  const sparks = CYLS.map((c) => sparkAngle(c, 1600, 55)).sort((a, b) => a - b);
  assert.equal(new Set(sparks).size, 12, `${new Set(sparks).size} distinct spark angles for 12 cylinders`);
  const gaps = sparks.map((a, i) => wrap720(sparks[(i + 1) % 12] - a)).filter((g) => g > 0);
  assert.ok(gaps.every((g) => Math.abs(g - 60) < 1e-9), `spark pulses are not 60 deg apart: ${gaps}`);
});
