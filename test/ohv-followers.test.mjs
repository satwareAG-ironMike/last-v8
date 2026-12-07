// Slice 2N-4a (issue #8 item 2/5, V12 form): the DRAWN follower solids. Slice 2N-3
// published the LINES - 24 follower bores (the exhaust rows leaned outboard), four
// shaft rows, 24 pushrod lines deck-to-cup - and this file gates the solids that
// ride them: 24 lifter bodies and 24 pushrod meshes in the OHV build, standing on
// those exact lines, reading lift from the SAME engine module the laws below
// import, clear of the crank big-end circle with their real surface samples, and
// inspectable under ids a builder can read.
//
// Written RED first: `src/render/ohv-followers.js` does not exist yet and
// SPEC.variants.ohv.follower publishes no iron yet, so every law here fails
// against this head. The clearances and the crank-circle law were probed before
// the laws were written (tmp/v12-443-2n4-chain-probe.out, tmp/v12-446-2n4-oil-probe2.out,
// tmp/v12-447-2n4-envelope.out) and the laws gate them.
//
// What this file does NOT gate, and says so: rockers and rocker covers (2N-4b),
// the crank-to-cam chain (2N-4c), the lifter-gallery oil feed (2N-4d), and the
// rod segment BELOW the deck face - the published line runs deck to shaft plane;
// where the builder extends it down to its lifter is the rung's own contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPEC, polarDir, bankUp, bankOut,
} from '../src/engine/spec.js';
import * as OHV from '../src/engine/ohv.js';
import {
  lifterAzimuth, ohvPushrods, ohvLift, ohvCamAxis,
} from '../src/engine/ohv.js';

const LAW = 'OHV-FOLLOWER';
const V = SPEC.variants.ohv;
const DEG = Math.PI / 180;
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const fakeMats = new Proxy({}, { get: (_t, name) => ({ name: String(name) }) });

// the bank-frame helpers of the merged lean law, same derivation from the SPEC
// rows (test/ohv.test.mjs) - frame math, no invented numbers.
const bankFrame = (bank) => {
  const up = bankUp(bank), out = bankOut(bank), cam = ohvCamAxis();
  return {
    ca: dot3([0, cam.y, cam.z], up),
    co: dot3([0, cam.y, cam.z], out),
    up, out, cam,
  };
};
const followerLine = (bank, valve) => {
  const f = bankFrame(bank);
  const u = polarDir(lifterAzimuth(bank, valve));
  let d = [dot3(u, f.up), dot3(u, f.out)];
  const n = Math.hypot(d[0], d[1]); d = [d[0] / n, d[1] / n];
  // 2N-3c: the flat-tappet bore stands off the cam axis on the normal that
  // ADDS to the line's perpendicular from the crank axis (P = D sin psi + rho);
  // the tangent-plane support is unaffected - same re-derivation as
  // test/ohv.test.mjs and test/ohv-sweep.test.mjs.
  const off = typeof SPEC.variants.ohv.follower.boreOffCm === 'number' ? SPEC.variants.ohv.follower.boreOffCm : 0;
  return { p: [f.ca - off * d[1], f.co + off * d[0]], d };
};
/** world point on the bank frame at station-x, along a, out o (spec.bankPoint). */
const world = (bank, along, outv, x) => {
  const f = bankFrame(bank);
  return [
    x,
    along * f.up[1] + outv * f.out[1],
    along * f.up[2] + outv * f.out[2],
  ];
};
/** out-coordinate of the follower line at a given along-parameter. */
const outAt = (bank, valve, along) => {
  const L = followerLine(bank, valve);
  return L.p[1] + ((along - L.p[0]) / L.d[0]) * L.d[1];
};

async function build() {
  const mod = await import('../src/render/ohv-followers.js');
  assert.equal(typeof mod.createOhvFollowers, 'function',
    'src/render/ohv-followers.js must export createOhvFollowers(materials)');
  return mod.createOhvFollowers(fakeMats);
}

const meshes = (group, kind) => {
  const out = [];
  group.traverse((m) => { if (m.isMesh && m.userData?.kind === kind) out.push(m); });
  return out;
};

test(`${LAW}: SPEC.variants.ohv publishes the follower iron the solids are machined to`, () => {
  assert.ok(V.follower, 'SPEC.variants.ohv.follower must publish the solid iron for 2N-4a');
  const F = V.follower;
  assert.equal(F.counts.lifters, 24, '12 cylinders x 2 valves');
  assert.equal(F.counts.pushrods, 24);
  assert.ok(F.bodyR > 0 && F.bodyR <= SPEC.head.bucketRadius,
    'the lifter body cannot be wider than the published follower face');
  assert.ok(F.boreR > F.bodyR, 'the body must run inside its bore');
  assert.equal(+F.boreClr.toFixed(6), +(F.boreR - F.bodyR).toFixed(6), 'boreClr is body inside bore');
  assert.ok(F.rodR > 0 && F.rodR < 0.6, 'a pushrod stays under 1.2 cm across');
  assert.ok(F.skirtR > 0 && F.skirtR < F.bodyR, 'the barrel is thinner than its face flange');
  assert.ok(F.flangeH > 0 && F.flangeH < F.bodyHeight, 'the face flange is part of the body, not all of it');
});

test(`${LAW}: the builder draws 24 lifters and 24 rods, each rod carrying its whole published deck-to-cup segment`, async () => {
  const group = await build();
  assert.equal(meshes(group, 'lifter').length, 24, 'one lifter body per bore');
  const rods = meshes(group, 'pushrod');
  assert.equal(rods.length, 24, 'one rod mesh per lifter');
  const lines = new Map(ohvPushrods().map((l) => [`${l.bank}${l.cyl}-${l.valve}`, l]));
  for (const rod of rods) {
    const line = lines.get(rod.userData.key);
    assert.ok(line, `rod ${rod.userData.key} must name a published line`);
    const [ax, ay, az] = rod.userData.axisFrom;
    const [bx, by, bz] = rod.userData.axisTo;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    assert.ok(len > 1, 'axis endpoints cannot coincide');
    for (const along of [line.fromAlong, line.cupAlong]) {
      const p = world(line.bank, along, outAt(line.bank, line.valve, along), line.x);
      const t = ((p[0] - ax) * dx + (p[1] - ay) * dy + (p[2] - az) * dz) / (len * len);
      const qx = ax + t * dx - p[0], qy = ay + t * dy - p[1], qz = az + t * dz - p[2];
      assert.ok(Math.abs(t) <= 1 + 1e-9 && t >= -1e-9,
        `rod ${line.cyl} ${line.valve}: published point along ${along} falls outside the drawn axis segment`);
      assert.ok(Math.hypot(qx, qy, qz) < 0.01,
        `rod ${line.cyl} ${line.valve} axis passes ${Math.hypot(qx, qy, qz).toFixed(4)} cm off its published line at along ${along}`);
    }
  }
});

test(`${LAW}: every lifter face rides the SAME tangent-plane support the engine computes, at every probe pose`, async () => {
  const group = await build();
  const bodies = new Map(meshes(group, 'lifter').map((m) => [m.userData.key, m]));
  const cam = ohvCamAxis();
  const base = SPEC.head.camBaseRadius;
  const poses = [0, 90, 180, 265, 360, 430, 540, 719];
  for (const cyl of SPEC.cylinders) for (const valve of ['intake', 'exhaust']) {
    const key = `${cyl.bank}${cyl.num}-${valve}`;
    const body = bodies.get(key);
    assert.ok(body, `lifter ${key} missing`);
    // bearing: the drawn axis must run along lifterAzimuth's frame direction
    const L = followerLine(cyl.bank, valve);
    const [ax, ay, az] = body.userData.axisFrom;
    const [bx, by, bz] = body.userData.axisTo;
    const up = bankFrame(cyl.bank).up, outv = bankFrame(cyl.bank).out;
    const v = [0, by - ay, bz - az];
    const dAlong = dot3(v, up), dOut = dot3(v, outv);
    const dirW = Math.hypot(dAlong, dOut);
    const want = (L.d[0] * dAlong + L.d[1] * dOut) / (dirW || 1);
    assert.ok(Math.abs(Math.abs(want) - 1) < 1e-9,
      `lifter ${key} axis leaves its published bore bearing`);
  }
  for (const th of poses) {
    group.userData.setLift(th);
    for (const cyl of SPEC.cylinders) for (const valve of ['intake', 'exhaust']) {
      const key = `${cyl.bank}${cyl.num}-${valve}`;
      const p = bodies.get(key).userData.facePoint; // world surface point at this pose
      // The tangent-plane support is a statement about a PLANE: with the
      // 2N-3c stand-off the face point itself stands rho off the axis even
      // at zero support, so the plane's distance from the cam axis - the
      // projection onto the bore direction - is what equals the engine's
      // support. Same contract the untilted lines measured, measured right.
      const u = polarDir(lifterAzimuth(cyl.bank, valve));
      const s = (p[1] - cam.y) * u[1] + (p[2] - cam.z) * u[2];
      const want = base + ohvLift(cyl, valve, th);
      assert.ok(Math.abs(s - want) < 1e-6,
        `lifter ${key} at crank ${th} stands at support ${s.toFixed(5)} along its bore from the cam axis, engine support ${want.toFixed(5)} owed`);
    }
  }
});

test(`${LAW}: no drawn pushrod surface sample enters the crank big-end circle, over the 720`, async () => {
  const group = await build();
  const bigEnd = SPEC.crank.radius + SPEC.rod.bigEndRadius; // 7.1, the 2N-2 law
  let worst = { d: Infinity, who: '' };
  for (const th of [0, 90, 180, 265, 360, 540, 719]) {
    group.userData.setLift(th);
    for (const m of meshes(group, 'pushrod')) {
      const pts = m.userData.envelopePoints;
      assert.ok(Array.isArray(pts) && pts.length > 0, `${m.userData.key} must publish surface samples`);
      for (const p of pts) {
        // the big-end circle is centred on the CRANK axis: the world (y,z) origin,
        // exactly the reference the merged rim law (test/ohv.test.mjs) uses
        const d = Math.hypot(p[1], p[2]);
        if (d < worst.d) worst = { d, who: `${m.userData.key}@${th}` };
      }
    }
  }
  assert.ok(worst.d >= bigEnd,
    `${worst.who} swings ${worst.d.toFixed(3)} cm off the crank axis line, inside the ${bigEnd} cm big-end circle (tmp/v12-383-2n2-stack-probe.out law)`);
});

// The 2N-4a DECLARED collision (bank-azimuth bucket inside the big-end sweep
// at full lift) graduated to real law with the 2N-3c re-solve:
// test/ohv-sweep.test.mjs measures the exact point law, the offset bore-line
// perpendicular P = D sin psi + rho, and the drawn bucket+pushrod clearance
// through the whole 720 deg cycle. This file keeps the pose/geometry laws.

test(`${LAW}: every drawn follower is an inspectable member with a unique readable id and its material named`, async () => {
  const group = await build();
  const ids = [];
  for (const kind of ['lifter', 'pushrod']) for (const m of meshes(group, kind)) {
    assert.ok(/^(lifter|pushrod)-cyl\d+-(intake|exhaust)$/.test(m.userData.id ?? ''),
      `bad inspectable id "${m.userData.id}"`);
    assert.ok(m.userData.materialName, `${m.userData.id} must name its material`);
    ids.push(m.userData.id);
  }
  assert.equal(ids.length, 48, '24 lifters + 24 rods');
  assert.equal(new Set(ids).size, 48, 'ids unique');
});
