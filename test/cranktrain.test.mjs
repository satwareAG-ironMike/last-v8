// Engine animation state + cranktrain renderer contract.
// The state machine is pure math; the cranktrain must place every mesh
// exactly where src/engine/timing.js says it is, and every rotating solid
// must stay clear of the block casting (counterBayHalfX, counterRadius).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SPEC, ID, MAIN_CAPS_X, wrap720 } from '../src/engine/spec.js';
import { crankPinPoint, pistonPinPoint, pistonAlong, firingOrder } from '../src/engine/timing.js';
import { totalAdvance } from '../src/engine/ignition.js';
import { DEG, REACH_DEG, drilledWay, firstIron } from './support/drilled-way.mjs';

const C = SPEC.crank;
const B = SPEC.block;
const EPS = 1e-3;

// ---- state machine --------------------------------------------------------

test('engine state: rpm default, clamping, start/stop, slow motion', async () => {
  const { createEngineState, RPM_MIN, RPM_MAX } = await import('../src/engine/animation.js');
  assert.equal(RPM_MIN, 0);
  assert.equal(RPM_MAX, 4000);

  const st = createEngineState();
  assert.equal(st.rpm, 1600);
  assert.equal(st.running, false);
  assert.equal(st.theta, 0);

  st.step(1); // stopped: nothing moves
  assert.equal(st.theta, 0);

  st.setRpm(5000);
  assert.equal(st.rpm, 4000);
  st.setRpm(-20);
  assert.equal(st.rpm, 0);
  st.setRpm(2000);

  st.start();
  st.step(0.5); // 2000 rpm = 12000 deg/s -> 6000 deg, wraps 720 -> 720%720=0? 6000/720=8.333 -> 240
  assert.ok(Math.abs(st.theta - 240) < 1e-9, `theta=${st.theta}`);

  st.setSlowmo(0.25);
  st.step(0.5); // another 1500 deg -> 240+1500=1740 -> wrap 300
  assert.ok(Math.abs(st.theta - 300) < 1e-9, `theta=${st.theta}`);

  st.setSlowmo(4); // clamped
  assert.equal(st.slowmo, 1);

  st.stop();
  const t = st.theta;
  st.step(1);
  assert.equal(st.theta, t);
});

// #8 P1-G2: the spark lands at powerTDC - totalAdvance, never at TDC. Every
// cylinder fires exactly once per 720, the eight pulses stay 90 deg apart, and
// the sequence is the cross-plane order (rotated: an advance moves cyl 1's spark
// past cyl 2's, which is exactly what an advance does).
// A crank that does not turn cannot spark, so the pulse law is measured on the
// turning range: rpm 0 is asserted separately as "no spark at all".
const SPARK_CASES = [
  [100, 100], [300, 0], [800, 0], [1000, 50], [1600, 55], [2400, 20], [3200, 100], [4000, 30], [4000, 100],
];

const isRotationOf = (seq, order) => {
  const k = order.indexOf(seq[0]);
  assert.ok(k >= 0, `pulse sequence ${seq.join('-')} does not start on a firing-order cylinder`);
  for (let i = 0; i < seq.length; i++) {
    assert.equal(seq[i], order[(k + i) % seq.length], `pulse sequence ${seq.join('-')} is not the firing order`);
  }
};

test('engine state: firing pulses are 8 exactly-90-degree events per cycle, each one at powerTDC - totalAdvance', async () => {
  const { createEngineState } = await import('../src/engine/animation.js');
  const order = firingOrder();
  const power = new Map(SPEC.cylinders.map((c) => [c.num, c.powerTDC]));

  for (const [rpm, throttle] of SPARK_CASES) {
    const st = createEngineState({ rpm, throttle });
    const fires = [];
    st.onFire((cyl, at) => fires.push({ num: cyl.num, at }));
    st.start();
    const adv = totalAdvance(rpm, throttle);
    // rpm*6 deg/s at 1/600 s per step = rpm/100 deg per step; every case is
    // chosen so this divides 7200 deg, i.e. exactly ten full 720 cycles.
    const perStep = rpm / 100;
    const steps = 7200 / perStep;
    for (let i = 0; i < steps; i++) st.step(1 / 600);
    assert.equal(fires.length, 10 * 8, `rpm ${rpm} throttle ${throttle}: expected 80 pulses in ${steps} steps, got ${fires.length}`);
    for (let cycle = 0; cycle < 10; cycle++) {
      const block = fires.slice(cycle * 8, cycle * 8 + 8);
      isRotationOf(block.map((f) => f.num), order.cyls);
      const angles = block.map((f) => f.at);
      for (const f of block) {
        const want = wrap720(power.get(f.num) - adv);
        assert.ok(Math.abs(f.at - want) < 1e-6,
          `rpm ${rpm} throttle ${throttle}: cyl ${f.num} fired at ${f.at}, powerTDC ${power.get(f.num)} - advance ${adv} = ${want}`);
        assert.notEqual(f.at, power.get(f.num), `cyl ${f.num} still fires at TDC, not ${adv} deg before it`);
      }
      const sorted = [...block].sort((a, b) => a.at - b.at).map((f) => f.at);
      for (let i = 0; i < 8; i++) {
        const gap = wrap720(sorted[(i + 1) % 8] - sorted[i]);
        assert.ok(Math.abs(gap - 90) < 1e-6, `rpm ${rpm} throttle ${throttle}: pulse gaps ${sorted.join(', ')}`);
      }
    }
  }
});

test('engine state: a crank at 0 rpm never sparks', async () => {
  const { createEngineState } = await import('../src/engine/animation.js');
  const st = createEngineState({ rpm: 0, throttle: 55 });
  const fires = [];
  st.onFire((cyl, at) => fires.push({ num: cyl.num, at }));
  st.start();
  for (let i = 0; i < 720; i++) st.step(1 / 600);
  assert.equal(fires.length, 0, `a 0 rpm engine sparked ${fires.length} times`);
  assert.equal(st.theta, 0);
});

test('engine state: the throttle control is a published surface with a live advance breakdown', async () => {
  const { createEngineState, THROTTLE_MIN, THROTTLE_MAX, RPM_MIN, RPM_MAX } = await import('../src/engine/animation.js');
  assert.equal(THROTTLE_MIN, 0);
  assert.equal(THROTTLE_MAX, 100);
  const st = createEngineState({ rpm: 1600 });
  assert.equal(st.throttle, 50, 'the product default load');
  assert.equal(st.setThrottle(140), THROTTLE_MAX);
  assert.equal(st.setThrottle(-5), THROTTLE_MIN);
  assert.equal(st.setThrottle(25), 25);
  const IG = SPEC.ignition;
  const at = (rpm, throttle) => {
    st.setRpm(rpm);
    st.setThrottle(throttle);
    return st.advance();
  };
  const a = at(1600, 55);
  assert.ok(Math.abs(a.total - totalAdvance(1600, 55)) < 1e-12, `HUD total ${a.total} != model ${totalAdvance(1600, 55)}`);
  assert.ok(a.vacuumKpa > 0 && a.vacuumKpa <= IG.vacuumModel.atmKpa, `manifold vacuum ${a.vacuumKpa}`);
  assert.ok(Math.abs(a.total - Math.min(a.base + a.centrifugal + a.vacuum, IG.maxTotalDeg)) < 1e-12,
    `HUD breakdown ${a.base} + ${a.centrifugal} + ${a.vacuum} != total ${a.total}`);
  assert.ok(Math.abs(a.base - IG.baseDeg) < 1e-12, 'the breakdown does not name the base advance');
  // part throttle at low rpm is the vacuum corner; wide open at redline is not
  const part = at(900, 15);
  const wot = at(4000, 100);
  assert.ok(part.vacuum > wot.vacuum, `vacuum advance part throttle ${part.vacuum} vs WOT ${wot.vacuum}`);
  assert.equal(wot.vacuum, 0, 'wide-open throttle still carries vacuum advance');
  assert.ok(wot.centrifugal > 0, 'redline carries no centrifugal advance');
  assert.ok(part.vacuumKpa > IG.vacuum.fullKpa, `part-throttle vacuum ${part.vacuumKpa} is not the high-vacuum corner`);
  assert.ok(RPM_MIN === 0 && RPM_MAX === 4000);
});

test('engine state: a load change mid-run never doubles a spark and never skips one per cycle', async () => {
  const { createEngineState } = await import('../src/engine/animation.js');
  const st = createEngineState({ rpm: 1500, throttle: 60 });
  const fires = [];
  st.onFire((cyl, at) => fires.push({ num: cyl.num, at }));
  st.start();
  for (let i = 0; i < 1440; i++) {
    if (i === 200) st.setThrottle(0);
    if (i === 260) st.setRpm(2800);
    if (i === 340) st.setThrottle(100);
    if (i === 420) st.setRpm(600);
    if (i === 500) st.setThrottle(35);
    st.step(1 / 600); // rpm/100 deg per step: 15, then 28, then 6
  }
  assert.ok(fires.length >= 15 * 8, `expected at least 15 cycles x 8 sparks, got ${fires.length}`);
  const power = new Map(SPEC.cylinders.map((c) => [c.num, c.powerTDC]));
  const lastAt = new Map(); // cylinder -> index of its previous spark in the emission list
  for (let i = 0; i < fires.length; i++) {
    const f = fires[i];
    assert.notEqual(f.at, power.get(f.num), `cyl ${f.num} fired at TDC, not before it (throttle ${st.throttle}%)`);
    const prev = lastAt.get(f.num);
    if (prev === undefined) continue;
    const between = new Map();
    for (const g of fires.slice(prev + 1, i)) between.set(g.num, (between.get(g.num) ?? 0) + 1);
    assert.equal(between.size, 7, `cyl ${f.num}: only ${between.size} different cylinders sparked between its own two sparks`);
    for (const [num, n] of between) assert.equal(n, 1, `cyl ${num} sparked ${n} times between two sparks of cyl ${f.num}`);
    lastAt.set(f.num, i);
  }
});

// ---- cranktrain build ------------------------------------------------------

async function buildCranktrain() {
  const { createCranktrain } = await import('../src/render/cranktrain.js');
  const mats = {};
  for (const n of ['crankShaft', 'rodSteel', 'pistonAlloy', 'ringSteel', 'chainSteel', 'fastenerDark'])
    mats[n] = new THREE.MeshStandardMaterial({ name: n });
  return createCranktrain(mats);
}

function eachVertex(mesh, fn) {
  const pos = mesh.geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    fn(v);
  }
}

// Reads a drawn part's centre off its own vertices. A law that aims a part at a pin has to
// read the part that lands on the pin, not the point the group transform is built from: a
// rod's typed canonical small end at (0, rod.length, 0) sat exactly on the piston pin while
// the DRAWN small end stood 0.7000 cm beside it, and two gates reported it seated (issue #90;
// tmp/v8-90-measure.out reads both probes side by side).
const drawnCentre = (group, name) => {
  const m = group.getObjectByName(name);
  assert.ok(m, `the drawn tree has no ${name} to measure`);
  m.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());
};

// Issue #90's aim laws: AIM_EPS is 1e-5 cm. A mesh point is stored as a float32, whose step at
// the 16.5 cm station is 1.9e-6 cm, so nothing read off the drawn tree can be pinned closer;
// the worst residual over the 64 rod poses these laws walk is 4.5e-9 cm (tmp/v8-90-measure.out),
// and the defect they refuse is 0.7000 cm - five orders above the bound they hold to.
// AIM_THETAS spreads the cycle: 0 and 180 are cyl 1/6 TDC and BDC, 90 and 271 sit mid-stroke
// on the cross-plane throws, 37/123/315/359 are not multiples of 90 at all.
const AIM_EPS = 1e-5;
const AIM_THETAS = [0, 37, 90, 123, 180, 271, 315, 359];

test('crank solids: counterweights inside the bay at r <= counterRadius, mains at r <= mainRadius', async () => {
  const { group } = await buildCranktrain();
  const crank = group.getObjectByName('crank');
  assert.ok(crank, 'crank group missing');

  // Counterweights are integral with the web slabs (like a real cross-plane
  // crank): each web reaches r = counterRadius, and none straddles the rod
  // gap s +/- 1.4 - a rod cap must never sweep through counter material.
  const meshes = [];
  crank.traverse((o) => o.isMesh && meshes.push(o));
  let sawWeb = 0;
  for (const m of meshes) {
    let maxR = 0;
    let maxAbsX = 0;
    let minZ = Infinity;
    eachVertex(m, (v) => {
      maxR = Math.max(maxR, Math.hypot(v.y, v.z));
      maxAbsX = Math.max(maxAbsX, Math.abs(v.x));
      minZ = Math.min(minZ, v.z);
    });
    if (m.name.startsWith('web-')) {
      sawWeb += 1;
      const s = Number(m.name.match(/s(-?[\d.]+)/)[1]);
      m.updateWorldMatrix(true, false);
      const bb = new THREE.Box3().setFromObject(m);
      const cx = (bb.min.x + bb.max.x) / 2;
      const half = (bb.max.x - bb.min.x) / 2;
      assert.ok(Math.abs(cx - s) >= 1.4 - 0.15 && Math.abs(cx - s) <= 1.95 + 0.01,
        `${m.name}: slab centre ${cx} not outboard of the rod gap at station ${s}`);
      assert.ok(Math.abs(cx) + half <= Math.abs(s) + 2.5 + EPS, `${m.name} slab beyond station span`);
      assert.ok(maxR <= C.counterRadius + EPS, `${m.name} r=${maxR} exceeds counterRadius`);
      assert.ok(maxR >= C.counterRadius - 0.06, `${m.name} counter arc too small (${maxR})`);
      assert.ok(maxAbsX < SPEC.block.counterBayHalfX, `${m.name} enters end-disc territory`);
      assert.ok(minZ > -C.counterRadius - EPS, 'counter z floor');
      assert.ok(minZ > -8.8, `${m.name} reaches main cap lugs`);
    }
    if (m.name.startsWith('main-')) {
      assert.ok(maxR <= C.mainRadius + EPS, `${m.name} r=${maxR} binds the 2.75 bearing shell`);
    }
  }
  assert.equal(sawWeb, 8, 'two counterweight webs per throw expected');

  // everything inside the drum bay stays clear of the void wall (ID 9.4)
  let maxBayR = 0;
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    eachVertex(m, (v) => {
      const r = Math.hypot(v.y, v.z);
      if (Math.abs(v.x) < SPEC.block.counterBayHalfX) maxBayR = Math.max(maxBayR, r);
    });
  }
  assert.ok(maxBayR <= ID - 0.2, `rotating parts reach r=${maxBayR} into the void wall ${ID}`);
});

test('crank train rotates the throws by pinAzimuth(cyl, theta) (sense verified in pixels later)', async () => {
  const { group, update } = await buildCranktrain();
  update(90);
  const crank = group.getObjectByName('crank');
  const pin = crank.getObjectByName('pin-s16.5');
  assert.ok(pin, 'pin-s16.5 missing');
  pin.updateWorldMatrix(true, false);
  const bb = new THREE.Box3().setFromObject(pin);
  const c = bb.getCenter(new THREE.Vector3());
  const az = (315 - 90) * (Math.PI / 180);
  assert.ok(Math.abs(c.x - 16.5) < 1e-4, `pin x=${c.x}`);
  assert.ok(Math.abs(c.y - 4 * Math.sin(az)) < EPS, `pin y=${c.y}`);
  assert.ok(Math.abs(c.z - 4 * Math.cos(az)) < EPS, `pin z=${c.z}`);
});

test('pistons and rods track timing.js exactly at an arbitrary crank angle', async () => {
  const { group, update } = await buildCranktrain();
  const theta = 37; // deliberately not a multiple of 90
  update(theta);

  const upR = new THREE.Vector3();
  for (const cyl of SPEC.cylinders) {
    const piston = group.getObjectByName(`piston-cyl${cyl.num}`);
    const rod = group.getObjectByName(`rod-cyl${cyl.num}`);
    assert.ok(piston && rod, `missing meshes for cyl ${cyl.num}`);

    const along = pistonAlong(cyl, theta);
    const pp = pistonPinPoint(cyl, theta);
    // piston group position is the along-axis displacement from the bank axis origin
    assert.ok(
      Math.abs(piston.position.length() - along) < 1e-6,
      `cyl ${cyl.num}: |pos|=${piston.position.length()} along=${along}`
    );
    upR.fromArray([0, 0, 0]).copy(new THREE.Vector3(0, pp.y, pp.z).normalize());
    const pn = piston.position.clone().normalize();
    assert.ok(pn.dot(upR) > 0.999999, `cyl ${cyl.num}: piston not on its bore axis`);

    // rod big end exactly on the crankpin (plus its lateral offset on the shared pin)
    const cp = crankPinPoint(cyl, theta);
    assert.ok(Math.abs(rod.position.y - cp.y) < 1e-6 && Math.abs(rod.position.z - cp.z) < 1e-6,
      `cyl ${cyl.num}: rod big end off the crankpin`);
    const off = rod.position.x - cp.x;
    assert.ok(Math.abs(Math.abs(off) - 0.7) < 1e-6, `cyl ${cyl.num}: rod offset on pin = ${off}`);
    assert.ok((cyl.bank === 'R') === (off > 0), `cyl ${cyl.num}: rod sits on the wrong side`);

    // rod small end sits ON the piston pin it shares, read off the drawn small-end boss.
    // The probe here used to transform the typed canonical point (0, rod.length, 0) and
    // expected it at pp.x + off, which is how a small end standing 0.7000 cm beside the pin
    // was reported seated through two gates (issue #90; tmp/v8-90-measure.out).
    const small = drawnCentre(group, `rod-cyl${cyl.num}-small`);
    const xyz = (v) => v.map((n) => n.toFixed(4)).join(', ');
    assert.ok(
      Math.abs(small.x - pp.x) < EPS && Math.abs(small.y - pp.y) < EPS && Math.abs(small.z - pp.z) < EPS,
      `cyl ${cyl.num}: small end ${xyz(small.toArray())} off the piston pin ${xyz([pp.x, pp.y, pp.z])}`
    );
  }
});

test('rod big/small end BOSS MESHES physically sit on the crankpin and piston pin', async () => {
  const { group, update } = await buildCranktrain();
  const theta = 123;
  update(theta);
  for (const cyl of SPEC.cylinders) {
    const big = group.getObjectByName(`rod-cyl${cyl.num}-big`);
    const small = group.getObjectByName(`rod-cyl${cyl.num}-small`);
    assert.ok(big && small, `cyl ${cyl.num}: rod boss meshes missing`);
    big.updateWorldMatrix(true, true);
    small.updateWorldMatrix(true, true);
    const cp = crankPinPoint(cyl, theta);
    const pp = pistonPinPoint(cyl, theta);
    const bbB = new THREE.Box3().setFromObject(big);
    const cB = bbB.getCenter(new THREE.Vector3());
    const rB = Math.hypot(cB.y - cp.y, cB.z - cp.z);
    assert.ok(rB < 0.02, `cyl ${cyl.num}: big-end boss centre r=${rB.toFixed(3)} off crankpin`);
    const bbS = new THREE.Box3().setFromObject(small);
    const cS = bbS.getCenter(new THREE.Vector3());
    const rS = Math.hypot(cS.y - pp.y, cS.z - pp.z);
    assert.ok(rS < 0.02, `cyl ${cyl.num}: small-end boss centre r=${rS.toFixed(3)} off piston pin`);
    // and along the pin: the pin is a bore through the piston at this cylinder's station, so a
    // boss centre stood off in x is beside it, not on it. The +/- 2.9 pin-width window this law
    // used to allow is exactly the blindness issue #90 names - it passed a 0.7000 cm miss.
    assert.ok(Math.abs(cS.x - pp.x) < 0.02,
      `cyl ${cyl.num}: small-end boss centre x=${cS.x.toFixed(4)} stands ${(cS.x - pp.x).toFixed(4)} cm off its piston pin at x ${pp.x} - beside the pin, not on it`);
  }
});

// ---- issue #90: a drawn rod reaches the piston pin its own big end stands on -------------
//
// Two rods share one crank pin, each stood off the pin centre by SPEC.rod.pinOffCm along that
// pin, and each small end runs on its own piston pin, which stands on the throw's own plane at
// the cylinder station. So one rod's own axis is the line from its big end centre to that
// piston pin, and the geometry says what that line has to be: hypot(length, pinOffCm) =
// 14.5169 cm long, asin(pinOffCm / span) = 2.7639 deg off the bore axis. tmp/v8-90-measure.mjs
// -> tmp/v8-90-measure.out reads exactly that off the drawn tree, on all 8 rods at all 8 angles
// below; tmp/v8-90-red.out is the same tree before the fix, where the small end stood 0.7000 cm
// off its piston pin while the old typed probe reported it seated - the issue's table,
// re-measured here. The published span is SPEC.rod.spanCm, derived from the same length and
// offset in src/engine/spec.js, so the renderer draws a rod the engine owns instead of
// inventing a second length.
test('rods: every drawn rod lands its own small end on the piston pin it shares, at the published span', async () => {
  const { group, update } = await buildCranktrain();
  for (const theta of AIM_THETAS) {
    update(theta);
    for (const cyl of SPEC.cylinders) {
      const pp = pistonPinPoint(cyl, theta);
      const pin = new THREE.Vector3(pp.x, pp.y, pp.z);
      const rod = group.getObjectByName(`rod-cyl${cyl.num}`);
      assert.ok(rod, `cyl ${cyl.num}: the tree draws no rod group`);
      rod.updateWorldMatrix(true, true);
      const big = new THREE.Vector3().setFromMatrixPosition(rod.matrixWorld); // the big-end bore centre
      const small = drawnCentre(group, `rod-cyl${cyl.num}-small`);
      const gap = small.distanceTo(pin);
      assert.ok(gap < AIM_EPS,
        `cyl ${cyl.num} (${cyl.bank} bank) at crank ${theta}: its drawn small end stands ${gap.toFixed(4)} cm off the piston pin it shares at x ${pp.x}, y ${pp.y.toFixed(4)}, z ${pp.z.toFixed(4)}; its own big end is at x ${(pp.x + (cyl.bank === 'R' ? 1 : -1) * SPEC.rod.pinOffCm).toFixed(4)}, so the rod was aimed from the pin axis instead of from that big end (issue #90)`);
      const span = big.distanceTo(pin);
      assert.ok(Math.abs(span - SPEC.rod.spanCm) < AIM_EPS,
        `cyl ${cyl.num} at crank ${theta}: its big-end centre to piston-pin span measures ${span.toFixed(4)} cm, not the published SPEC.rod.spanCm ${SPEC.rod.spanCm.toFixed(4)} = hypot(rod.length ${SPEC.rod.length}, rod.pinOffCm ${SPEC.rod.pinOffCm})`);
      assert.ok(Math.abs(small.distanceTo(big) - span) < AIM_EPS,
        `cyl ${cyl.num} at crank ${theta}: the distance between its own two eyes is ${small.distanceTo(big).toFixed(4)} cm while its big end to its piston pin measures ${span.toFixed(4)} cm - a rod is a rigid part, so it cannot reach both as the crank turns`);
    }
  }
});

// The rod reaches its pin by skewing, the way a side-by-side rod does: its eyes stay bored
// along the pin axes, because a bore that runs on a pin cannot stand at an angle to it. The
// transverse terms of a rotation about world X are exactly 0 (tmp/v8-90-measure.out reads
// 0.000e+0 deg), so 1e-12 of the unit axis refuses the 2.7639 deg (4.8e-2) tilt that aiming
// the whole rod at the piston pin with one free quaternion would draw.
test('rods: a rod reaches its piston pin by skew, not by tilting its bores off the pins they run on', async () => {
  const { group, update } = await buildCranktrain();
  for (const theta of AIM_THETAS) {
    update(theta);
    for (const cyl of SPEC.cylinders) {
      for (const eye of ['big', 'small']) {
        const m = group.getObjectByName(`rod-cyl${cyl.num}-${eye}`);
        assert.ok(m, `cyl ${cyl.num}: the tree draws no ${eye}-end boss`);
        m.updateWorldMatrix(true, true);
        const e = m.matrixWorld.elements;
        const transverse = Math.hypot(e[1], e[2]); // the image of local +X off world X
        assert.ok(transverse < 1e-12,
          `cyl ${cyl.num} at crank ${theta}: its ${eye}-end bore stands ${transverse.toExponential(3)} of a unit vector off world X, the pin axis it runs on; only the beam skews (issue #90)`);
      }
    }
  }
});

test('pistons: skirt clears the bore bottom and the counter tips at BDC', async () => {
  const { group } = await buildCranktrain();
  const cyl1 = SPEC.cylinders[0];
  const bdcAlong = pistonAlong(cyl1, 180); // throwOffset = 180 at theta 180
  assert.ok(Math.abs(bdcAlong - 10.5) < 1e-9, `BDC along=${bdcAlong}`);
  const skirtBottom = bdcAlong - SPEC.piston.skirtLength; // 6.5
  assert.ok(skirtBottom > C.counterRadius + 0.15, `skirt bottom ${skirtBottom} hits counter r=${C.counterRadius}`);
  assert.ok(skirtBottom > SPEC.block.boreStartA + 0.5, 'skirt leaves the bore liner');

  // TDC crown stays under the deck (head gasket gap 1.7)
  const tdcAlong = pistonAlong(cyl1, 315 + 45); // throwOffset 0
  assert.ok(Math.abs(tdcAlong - 18.5) < 1e-9, `TDC along=${tdcAlong}`);
  assert.ok(tdcAlong + SPEC.piston.compressionHeight < SPEC.block.deckA - 1.6, 'crown breaches the deck');

  // 8 piston groups (body mesh + 3 ring band meshes), 8 rod groups
  let pistons = 0;
  let rods = 0;
  let rings = 0;
  group.traverse((o) => {
    if (o.isGroup && o.name.startsWith('rod-cyl')) rods += 1;
    if (!o.isMesh) return;
    if (o.name.startsWith('piston-cyl')) pistons += 1;
    if (o.name.startsWith('ring-cyl')) rings += 1;
  });
  assert.equal(pistons, 8);
  assert.equal(rods, 8);
  assert.equal(rings, 24);
});

test('flywheel and sprocket sit outside the casting envelope', async () => {
  const { group } = await buildCranktrain();
  const fw = group.getObjectByName('crank').getObjectByName('flywheel');
  const sp = group.getObjectByName('crank').getObjectByName('sprocket');
  assert.ok(fw && sp, 'flywheel/sprocket missing');
  const fbb = new THREE.Box3().setFromObject(fw);
  assert.ok(Math.abs(fbb.min.x + 30.0) < 1e-3 && Math.abs(fbb.max.x + 26.4) < 0.15, `flywheel x ${fbb.min.x}..${fbb.max.x}`);
  assert.ok(Math.max(fbb.max.y, fbb.max.z) <= C.flywheel.radius + 0.56, 'flywheel radial');
  const sbb = new THREE.Box3().setFromObject(sp);
  assert.ok(Math.abs(sbb.min.x - 28.6) < 1e-3 && Math.abs(sbb.max.x - 29.8) < 1e-3, `sprocket x ${sbb.min.x}..${sbb.max.x}`);
});

// ---- the crank's own internal oil way (slice 8Q-b3, issue #8, GATES row A1-G4) ----
//
// A rod bearing is fed through the crank's own metal: the crankcase gallery enters a main
// journal, the journal carries it along its axis to the one window where its iron and the
// pin's iron stand together, a branch drilling turns out through that window, and the pin's
// own bore runs it out to one exit drilling per rod. Warrant tmp/8qb3-warrant.mjs ->
// tmp/v8-8qb3-warrant.out: the window is 0.45 cm of x at the pin end past its branch-side
// web and nowhere else. The branch-side web fills the line that bore has to run along: unbored
// it crossed the pin's own axis at 1.400 and 2.500 cm from x s - its two faces, the whole
// 1.10 cm slab (tmp/8qb3-web-before-after.mjs -> tmp/v8-8qb3-web-before-after.out, the
// pre-slice crank read out of git beside the drawn one), so the web is bored at the bore too.
// And a radial drilling is only bored where the band stands wider than the drilling itself: a
// 0.18 cm band reads 2 wall crossings and a 0.0000 cm implied hole, identical to the same band
// with no drilling, where a 0.30 cm band reads open at 0.1011 cm (tmp/8qb3-band-host.mjs ->
// tmp/v8-8qb3-band-host.out). That is why SPEC.oil.crankThrow.branchDrillR is the published
// 0.10 cm way and not the 0.50 cm gallery it feeds from: a 0.5 cm hole would need a 1.0 cm
// band, and the branch window is 0.45.
const LAW = 'crank internal oil way';
const OIL = SPEC.oil;
const T = OIL.crankThrow;
const mainFor = (s) => MAIN_CAPS_X.find((c) => Math.abs(c - s) <= B.pitch / 2 + EPS);
const pinAxis = (s, x = s) => {
  const a = C.pinAz[B.stations.indexOf(s)] * DEG;
  return [x, C.radius * Math.sin(a), C.radius * Math.cos(a)];
};
const psiOut = (s) => {
  const [, y, z] = pinAxis(s);
  return (Math.atan2(z, y) / DEG + 360) % 360; // crank axis -> this pin's axis
};
const psiIn = (s) => (psiOut(s) + 180) % 360; // every drilling on this throw stands at this
const branchX = (s) => s + Math.sign(mainFor(s) - s) * T.branchStandCm;
const band = (mesh, axis) => {
  const [, ay, az] = axis;
  let lo = Infinity;
  let hi = -Infinity;
  eachVertex(mesh, (v) => {
    const r = Math.hypot(v.y - ay, v.z - az);
    lo = Math.min(lo, r);
    hi = Math.max(hi, r);
  });
  return { lo, hi };
};

async function crankParts() {
  const { group } = await buildCranktrain();
  const crank = group.getObjectByName('crank');
  assert.ok(crank, 'crank group missing');
  const get = (name) => {
    const m = crank.getObjectByName(name);
    assert.ok(m, `the crank draws no ${name}`);
    return m;
  };
  const oil = await import('../src/engine/oil.js');
  return { crank, get, net: oil.oilNetwork('dohc') };
}

test(`${LAW}: every main journal a rod rides on is bored hollow along its own axis, broken into at its own bearing cap, and plugged at its own faces`, async () => {
  const { crank, get, net } = await crankParts();
  const fed = [...new Set(B.stations.map(mainFor))];
  assert.deepEqual(fed, [11, 0, -11], `the rods ride on mains ${fed.join(', ')}: the internal way is machined in the journals that carry them`);
  const drawnMains = crank.children.filter((c) => c.name.startsWith('main-'));
  assert.equal(drawnMains.length, MAIN_CAPS_X.length, `the crank draws ${drawnMains.length} main journals, not the ${MAIN_CAPS_X.length} this casting caps`);
  for (const x of fed) {
    const m = get(`main-x${x}`);
    const bb = new THREE.Box3().setFromObject(m);
    assert.ok(Math.abs(band(m, [x, 0, 0]).hi - C.mainRadius) < 5e-3,
      `main-x${x} stands ${band(m, [x, 0, 0]).hi.toFixed(4)} from the crank axis, not the ${C.mainRadius} cm journal the shells run on: a bored journal keeps its turned OD`);
    const branches = B.stations.filter((s) => mainFor(s) === x)
      .map((s) => ({ s, x: branchX(s), psi: psiOut(s) }));
    for (const b of branches) {
      const px = x + Math.sign(b.x - x) * 1.5; // mid the bored window beside the branch way
      const iron = await firstIron([m], [px, 0, 0], b.psi + 90, C.mainRadius);
      assert.ok(Math.abs(iron - T.galleryR) < 5e-3,
        `main-x${x} presents its iron at ${iron.toFixed(4)} cm from the crank axis at x ${px}, not the ${T.galleryR} cm gallery it is bored hollow to: the gallery the rod feeds start in is not bored`);
    }
    const feed = net.feeds.find((f) => f.kind === 'main' && f.x === x);
    assert.ok(feed, `no published main feed stands at cap ${x}, so the crank gallery has no published supply`);
    const hole = await drilledWay([m], [x, 0, 0], feed.az, T.galleryR, C.mainRadius);
    assert.equal(hole.hits, 0, `main-x${x} is not broken into at its cap: at ${feed.az} deg, where the published main feed arrives, the journal presents ${hole.hits} wall crossings, so oil cannot get from its bearing into the crank`);
    assert.ok(hole.wall[0] > 0 && hole.wall[1] > 0, `main-x${x} is open at ${feed.az} deg and at +/-${REACH_DEG} deg of it: that is a sector missing from the journal, not a drilling bored in it`);
    assert.ok(Math.abs(hole.holeR - OIL.feedDrillR) < 3e-2,
      `the hole main-x${x} carries at its cap reads ${hole.holeR.toFixed(4)} cm in radius, not the published ${OIL.feedDrillR} cm feed drilling`);
    for (const fx of [bb.min.x + 0.03, bb.max.x - 0.03]) {
      const near = branches.reduce((a, b) => (Math.abs(b.x - fx) < Math.abs(a.x - fx) ? b : a));
      const iron = await firstIron([m], [fx, 0, 0], near.psi + 180, C.mainRadius);
      assert.ok(iron > C.mainRadius - 0.15, `main-x${x} presents ${iron === Infinity ? 'nothing' : `${iron.toFixed(4)} cm`} of iron across its axis at x ${fx.toFixed(3)}: the gallery runs out through the journal face instead of stopping in the iron the drill did not reach`);
    }
  }
  for (const m of drawnMains.filter((c) => {
    const bb = new THREE.Box3().setFromObject(c);
    return !fed.some((x) => Math.abs((bb.min.x + bb.max.x) / 2 - x) < 1.0);
  })) {
    const cx = (new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3())).x;
    const iron = await firstIron([m], [cx, 0, 0], 90, C.mainRadius);
    assert.ok(iron > C.mainRadius - 0.15, `${m.name} feeds no rod bearing, yet it is bored hollow: iron stands ${iron === Infinity ? 'nothing' : `${iron.toFixed(4)} cm`} out instead of the ${C.mainRadius} cm turned journal`);
  }
});

test(`${LAW}: the turn out of a main journal and into its pin is bored in the window where their iron stands together, and reads as one open channel`, async () => {
  const { get } = await crankParts();
  for (const s of B.stations) {
    const main = get(`main-x${mainFor(s)}`);
    const pin = get(`pin-s${s}`);
    const bx = branchX(s);
    const way = await drilledWay([main, pin], [bx, 0, 0], psiOut(s), 0.05, C.radius);
    assert.equal(way.hits, 0, `at x ${bx.toFixed(2)}, ${way.hits} wall crossings stand on the line of centres between the crank axis and the pin axis of throw ${s}: the branch drilling that turns the gallery into the pin bore is not bored through journal and pin`);
    assert.ok(way.wall[0] > 0 && way.wall[1] > 0, `throw ${s}: the line of centres at x ${bx.toFixed(2)} reads open at +/-${REACH_DEG} deg of its drilling too - that is a sawn gap in the journal and pin, not a branch drilling`);
    // and the window it is bored in is the measured one: journal iron and pin iron together
    const jb = new THREE.Box3().setFromObject(main);
    const pb = new THREE.Box3().setFromObject(pin);
    const lo = Math.max(jb.min.x, pb.min.x);
    const hi = Math.min(jb.max.x, pb.max.x);
    assert.ok(bx >= lo - EPS && bx <= hi + EPS, `throw ${s}: its branch drilling stands at x ${bx.toFixed(2)}, outside the ${lo.toFixed(2)}..${hi.toFixed(2)} window where journal and pin carry metal together`);
  }
});

test(`${LAW}: every fed pin is bored along its own axis, fed through the web beside its branch window, and drilled once per rod at the x and azimuth its own feed names`, async () => {
  const { get, net } = await crankParts();
  for (const s of B.stations) {
    const pin = get(`pin-s${s}`);
    const sig = Math.sign(mainFor(s) - s);
    const web = get(`web-s${s}${sig > 0 ? 'out' : 'in'}`);
    const bore = await firstIron([pin], pinAxis(s), psiIn(s) + 90, C.pinRadius);
    assert.ok(Math.abs(bore - T.pinBoreR) < 5e-3, `pin-s${s} presents its iron at ${bore.toFixed(4)} cm off its own axis at x ${s}, not the ${T.pinBoreR} cm bore the published route runs along`);
    const b = band(pin, pinAxis(s));
    assert.ok(Math.abs(b.hi - C.pinRadius) < 5e-3, `pin-s${s} stands ${b.hi.toFixed(4)} off its own axis, not the ${C.pinRadius} cm pin its rod bearings run on`);
    // the passage the bore is fed through runs open along the pin axis, through the web
    const tris = await import('./support/ray-triangles.mjs');
    const own = tris.trisOf([pin, web]).filter((t) => t.label === pin.name || t.label === web.name);
    const reach = Math.abs(branchX(s) - s);
    const o = new THREE.Vector3(...pinAxis(s));
    const walk = tris.raycast(own, o, new THREE.Vector3(sig, 0, 0), 0.02, reach);
    assert.equal(walk.length, 0, `pin-s${s}: the way from its bore to its branch window at x ${branchX(s).toFixed(2)} crosses ${walk.map((h) => `${h.t.toFixed(2)} ${h.label}`).join(', ')} - the feed passage is not bored through the pin and the web it stands in`);
    const eyes = SPEC.cylinders.filter((c) => B.stations[c.station] === s);
    assert.equal(eyes.length, 2, `throw ${s} carries ${eyes.length} rod eyes, not the two a pin feeds`);
    for (const cyl of eyes) {
      const feed = net.feeds.find((f) => f.kind === 'rod' && f.cyl === cyl.num);
      assert.ok(feed, `rod ${cyl.num} on throw ${s} has no published feed to machine an exit drilling from`);
      const way = await drilledWay([pin], pinAxis(s, feed.x), feed.az, T.pinBoreR, C.pinRadius);
      assert.equal(way.hits, 0, `pin-s${s} is not drilled for rod ${cyl.num}: at its own x ${feed.x} and azimuth ${feed.az.toFixed(1)} the pin presents ${way.hits} wall crossings between the bore and its OD`);
      assert.ok(way.wall[0] > 0 && way.wall[1] > 0, `pin-s${s} is open at ${feed.az.toFixed(1)} deg and +/-${REACH_DEG} deg of it: the exit for rod ${cyl.num} is a piece missing from the pin, not a drilling`);
      assert.ok(Math.abs(way.holeR - feed.drillR) < 3e-2, `the exit drilling pin-s${s} carries for rod ${cyl.num} reads ${way.holeR.toFixed(4)} cm in radius, not the published ${feed.drillR} cm`);
    }
  }
});

test(`${LAW}: every bore in the crank is plugged - neither the pin bore nor the journal gallery runs out along its own axis`, async () => {
  const { get } = await crankParts();
  const { raycast, trisOf } = await import('./support/ray-triangles.mjs');
  for (const s of B.stations) {
    const pin = get(`pin-s${s}`);
    const sig = Math.sign(mainFor(s) - s); // toward the main that feeds this throw
    const own = trisOf([pin]).filter((t) => t.label === pin.name);
    const ends = [
      { what: 'its branch-side end face', dir: sig }, // out toward the face the branch window stands at
      { what: 'its far end face', dir: -sig },
    ];
    for (const e of ends) {
      const o = new THREE.Vector3(...pinAxis(s));
      const hits = raycast(own, o, new THREE.Vector3(e.dir, 0, 0), 0.02, C.pinWidth);
      const iron = hits.length ? hits[0].t : Infinity;
      const at = s + e.dir * iron;
      assert.ok(iron < C.pinWidth, `pin-s${s}: walking out of its ${T.pinBoreR} cm bore toward ${e.what} crosses nothing for ${C.pinWidth} cm - the bore runs out through the pin's own face and a pressurised feed would empty into the crankcase instead of the rod bearing`);
      assert.ok(at > s - C.pinWidth / 2 + 1e-6 && at < s + C.pinWidth / 2 - 1e-6,
        `pin-s${s}: its bore is stopped by iron at x ${at.toFixed(3)}, outside the pin's own faces ${s - C.pinWidth / 2}..${s + C.pinWidth / 2}: the plug is the pin face itself, not iron left short of it by the drill`);
    }
  }
});
