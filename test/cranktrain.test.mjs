// Engine animation state + cranktrain renderer contract.
// The state machine is pure math; the cranktrain must place every mesh
// exactly where src/engine/timing.js says it is, and every rotating solid
// must stay clear of the block casting (counterBayHalfX, counterRadius).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SPEC, ID, endDiscFaceX, wrap720 } from '../src/engine/spec.js';
import { crankPinPoint, pistonPinPoint, pistonAlong, firingOrder } from '../src/engine/timing.js';

const C = SPEC.crank;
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

test('engine state: firing pulses are 12 exactly-60-degree events per cycle', async () => {
  const { createEngineState } = await import('../src/engine/animation.js');
  const st = createEngineState({ rpm: 1000 });
  const fires = [];
  st.onFire((cyl, at) => fires.push({ num: cyl.num, at }));
  st.start();
  for (let i = 0; i < 720; i++) st.step(1 / 600); // 10 deg per step -> 7200 deg = 10 cycles
  assert.equal(fires.length, 10 * 12, `expected 120 pulses, got ${fires.length}`);
  const first = fires.slice(0, 12);
  assert.deepEqual(first.map((f) => f.num), firingOrder().cyls);
  const angles = first.map((f) => f.at);
  assert.deepEqual(angles, [0, 60, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660]);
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

test('crank solids: counterweights inside the bay at r <= counterRadius, mains at r <= mainRadius', async () => {
  const { group } = await buildCranktrain();
  const crank = group.getObjectByName('crank');
  assert.ok(crank, 'crank group missing');

  // Counterweights are integral with the web slabs (like a real one-piece crank):
  // each web reaches r = counterRadius, and none straddles the twin-rod gap
  // s +/- rodOff + bigEndWidth/2 - a rod cap must never sweep through counter
  // material.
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
      const pairOuter = C.rodOff + SPEC.rod.bigEndWidth / 2; // a rod pair reaches this far
      assert.ok(Math.abs(cx - s) >= pairOuter + 0.05 && Math.abs(cx - s) <= (C.webIn + C.webOut) * 0.5 + 0.01,
        `${m.name}: slab centre ${cx} not clear of the rod pair at station ${s}`);
      assert.ok(Math.abs(cx) + half <= Math.abs(s) + C.webOut + EPS, `${m.name} slab beyond station span`);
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
  assert.equal(sawWeb, 12, 'two counterweight webs per throw, six throws');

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
  const s0 = SPEC.block.stations[0];
  const pin = crank.getObjectByName(`pin-s${s0}`);
  assert.ok(pin, `pin-s${s0} missing`);
  pin.updateWorldMatrix(true, false);
  const bb = new THREE.Box3().setFromObject(pin);
  const c = bb.getCenter(new THREE.Vector3());
  const az = (SPEC.crank.pinAz[0] - 90) * (Math.PI / 180);
  assert.ok(Math.abs(c.x - s0) < 1e-4, `pin x=${c.x}`);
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
    assert.ok(Math.abs(Math.abs(off) - C.rodOff) < 1e-6, `cyl ${cyl.num}: rod offset on pin = ${off}`);
    assert.ok((cyl.bank === 'R') === (off > 0), `cyl ${cyl.num}: rod sits on the wrong side`);

    // rod small end sits ON the shared pin: piston pin y/z exactly, laterally
    // offset by its bank side (+/- rodOff along the pin axis)
    const small = new THREE.Vector3(0, SPEC.rod.length, 0).applyQuaternion(rod.quaternion).add(rod.position);
    assert.ok(Math.abs(small.x - (pp.x + off)) < EPS,
      `cyl ${cyl.num}: small end x=${small.x}, expected ${pp.x + off} on the pin`);
    assert.ok(Math.abs(small.y - pp.y) < EPS && Math.abs(small.z - pp.z) < EPS,
      `cyl ${cyl.num}: small end ${small.toArray()} off the piston pin axis ${[pp.y, pp.z]}`);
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
    assert.ok(cS.x >= pp.x - C.pinWidth / 2 && cS.x <= pp.x + C.pinWidth / 2, `cyl ${cyl.num}: small end off the pin span`);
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

  // TDC crown stays under the deck (head gasket gap 1.7). cyl 1's throw sits at
  // pinAz[0] = 330 with the bank at -30, so its TDC is theta = 0 (mod 360).
  const tdcAlong = pistonAlong(cyl1, 330 + 30); // throwOffset 0
  assert.ok(Math.abs(tdcAlong - 18.5) < 1e-9, `TDC along=${tdcAlong}`);
  assert.ok(tdcAlong + SPEC.piston.compressionHeight < SPEC.block.deckA - 1.6, 'crown breaches the deck');

  // 12 piston groups (body mesh + 3 ring band meshes), 12 rod groups
  let pistons = 0;
  let rods = 0;
  let rings = 0;
  group.traverse((o) => {
    if (o.isGroup && o.name.startsWith('rod-cyl')) rods += 1;
    if (!o.isMesh) return;
    if (o.name.startsWith('piston-cyl')) pistons += 1;
    if (o.name.startsWith('ring-cyl')) rings += 1;
  });
  assert.equal(pistons, 12);
  assert.equal(rods, 12);
  assert.equal(rings, 36);
});

test('flywheel and sprocket sit outside the casting envelope', async () => {
  const { group } = await buildCranktrain();
  const fw = group.getObjectByName('crank').getObjectByName('flywheel');
  const sp = group.getObjectByName('crank').getObjectByName('sprocket');
  assert.ok(fw && sp, 'flywheel/sprocket missing');
  const fbb = new THREE.Box3().setFromObject(fw);
  // disc outer face on the published x0, flange buried 0.05 into the aft end disc
  assert.ok(
    Math.abs(fbb.min.x - SPEC.crank.flywheel.x0) < 1e-3 &&
      Math.abs(fbb.max.x + endDiscFaceX() - 0.05) < 1e-3,
    `flywheel x ${fbb.min.x}..${fbb.max.x}`
  );
  assert.ok(fbb.max.x < -endDiscFaceX() + 0.1, 'flywheel must not enter the casting');
  assert.ok(Math.max(fbb.max.y, fbb.max.z) <= C.flywheel.radius + 0.56, 'flywheel radial');
  const sbb = new THREE.Box3().setFromObject(sp);
  assert.ok(
    Math.abs(sbb.min.x - C.sprocket.x0) < 1e-3 && Math.abs(sbb.max.x - C.sprocket.x1) < 1e-3,
    `sprocket x ${sbb.min.x}..${sbb.max.x}`
  );
});

// ---- the throttle surface and the live advance breakdown (Phase 2 row P2-G3 /
// A2-G3 half, the V12 form of what the v8 ledger recorded at P1-G12) -------------
// Written before the model existed in this tree, so the RED is on record: at
// v12.0.0 `createEngineState` has no `throttle`, no `setThrottle`, no `advance()`,
// and `src/engine/animation.js` publishes no load surface at all.
import { centrifugalAdvance, manifoldVacuum, vacuumAdvance, totalAdvance, sparkAngle } from '../src/engine/ignition.js';

test('engine state: the throttle control is a published surface with a live advance breakdown', async () => {
  const { createEngineState, THROTTLE_MIN, THROTTLE_MAX, RPM_MIN, RPM_MAX } = await import('../src/engine/animation.js');
  assert.equal(THROTTLE_MIN, 0, 'the closed-throttle corner of the load surface');
  assert.equal(THROTTLE_MAX, 100, 'the wide-open corner the vacuum model zeroes at');
  assert.ok(RPM_MIN === 0 && RPM_MAX === 4000, 'the rpm surface this law is measured on');
  const st = createEngineState({ rpm: 1600 });
  assert.equal(st.throttle, 50, 'the product default load');
  assert.equal(st.setThrottle(140), THROTTLE_MAX);
  assert.equal(st.setThrottle(-5), THROTTLE_MIN);
  assert.equal(st.setThrottle(25), 25);
  assert.equal(st.setThrottle(Number.NaN), THROTTLE_MIN, 'a non-number must land on the clamped corner, not on NaN');
  assert.ok(Number.isFinite(st.throttle), 'the state holds a number after a garbage write');
  st.setThrottle(50);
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
    `breakdown ${a.base} + ${a.centrifugal} + ${a.vacuum} != total ${a.total}`);
  assert.ok(Math.abs(a.base - IG.baseDeg) < 1e-12, 'the breakdown does not name the base advance');
  assert.ok(Math.abs(a.centrifugal - centrifugalAdvance(1600)) < 1e-12, 'the centrifugal term is not the curve');
  assert.ok(Math.abs(a.vacuum - vacuumAdvance(manifoldVacuum(1600, 55))) < 1e-12, 'the vacuum term is not the curve over the manifold');
  assert.equal(a.rpm, 1600);
  assert.equal(a.throttle, 55);
  // part throttle at low rpm is the vacuum corner; wide open at the ceiling is not
  const part = at(900, 15);
  const wot = at(4000, 100);
  assert.ok(part.vacuum > wot.vacuum, `vacuum advance part throttle ${part.vacuum} vs WOT ${wot.vacuum}`);
  assert.equal(wot.vacuum, 0, 'wide-open throttle still carries vacuum advance');
  assert.ok(wot.centrifugal > 0, 'the rpm ceiling carries no centrifugal advance');
  assert.ok(part.vacuumKpa > IG.vacuum.fullKpa, `part-throttle vacuum ${part.vacuumKpa} is not the high-vacuum corner`);
  // the clamp corner is reachable on this engine too: base 14 + 18 + 12 = 44 over a
  // 40 degree ceiling, and it has to stay inside the 60 degree pulse spacing
  const clamped = at(IG.centri.fullRpm, 0);
  assert.equal(clamped.total, IG.maxTotalDeg, `clamp corner ${clamped.total}`);
  assert.ok(clamped.base + clamped.centrifugal + clamped.vacuum > clamped.total, 'the clamp marker would have nothing to say');
});

test('engine state: a load change moves the spark, never the 60 degree power pulse grid', async () => {
  // The V12 decision this row rests on, measured before writing it: v12.0.0's own
  // law (test/cranktrain.test.mjs above) pins the twelve `onFire` instants at
  // [0, 60, 120, ... 660] - the power pulses of a 6-pin 60 deg crank. Row A2-G2
  // asks for exactly that grid, so the power-pulse events stay where the crank
  // puts them and the ignition advance moves the *spark*: the plug flash opens at
  // powerTDC - totalAdvance and closes burnDeg after TDC. Here both halves are
  // read from one running state, so a load change cannot quietly move one.
  const { createEngineState } = await import('../src/engine/animation.js');
  const st = createEngineState({ rpm: 1500, throttle: 60 });
  const pulses = [];
  st.onFire((cyl, at) => pulses.push({ num: cyl.num, at }));
  st.start();
  let travelled = 0;
  for (let i = 0; i < 1440; i++) {
    if (i === 200) st.setThrottle(0);
    if (i === 260) st.setRpm(2800);
    if (i === 340) st.setThrottle(100);
    travelled += st.step(1 / 600);
  }
  const byNum = new Map();
  for (const p of pulses) byNum.set(p.num, (byNum.get(p.num) ?? 0) + 1);
  assert.equal(byNum.size, 12, `${byNum.size} cylinders pulsed`);
  // The exact count each cylinder owes: the number of its own grid crossings inside
  // the angle the crank actually travelled. A load or rpm change that doubled or
  // skipped a pulse lands one off this number.
  for (const c of SPEC.cylinders) {
    const owed = travelled >= c.powerTDC ? Math.floor((travelled - c.powerTDC) / 720) + 1 : 0;
    const boundary = Math.abs(travelled - (c.powerTDC + 720 * owed)) < 1e-6;
    const got = byNum.get(c.num) ?? 0;
    if (boundary) assert.ok(Math.abs(got - owed) <= 1, `cyl ${c.num}: ${got} vs ${owed} at a grid boundary`);
    else assert.equal(got, owed, `cyl ${c.num} pulsed ${got} times over ${travelled.toFixed(1)} crank deg, owes ${owed}`);
  }
  const grid = SPEC.cylinders.map((c) => c.powerTDC).sort((x, y) => x - y);
  for (const p of pulses) assert.ok(grid.includes(wrap720(p.at)), `cyl ${p.num} pulsed at ${p.at}, off the power grid`);
  // and the spark of that same state sits `advance` degrees before the pulse
  for (const c of SPEC.cylinders) {
    const adv = st.advance().total;
    const s = sparkAngle(c, st.rpm, st.throttle);
    assert.ok(Math.abs(wrap720(pulseGap(s, c.powerTDC)) - adv) < 1e-9, `cyl ${c.num}: spark ${s} is not ${adv} deg before ${c.powerTDC}`);
    assert.ok(adv > 0 && adv <= SPEC.ignition.maxTotalDeg && SPEC.ignition.maxTotalDeg < 60,
      `advance ${adv} must stay inside the 60 deg pulse spacing`);
  }
});

/** Crank degrees from `a` to `b` forward on the 720 cycle. */
function pulseGap(a, b) {
  return wrap720(b - a);
}
