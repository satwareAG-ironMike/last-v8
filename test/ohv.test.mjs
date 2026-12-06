// ---------------------------------------------------------------------------
// test/ohv.test.mjs - the OHV variant's data layer for V12 (issue #8 item 2,
// V12 form; GATES P2-G2/P2-G3). One central 24-lobe cam on the V bisector
// below the crank, driven 2:1 from the crank; lifters on each bank's azimuth;
// the valve lift reaches the published 1.2 cm through the published rocker
// ratio. Nothing here is drawn yet - this layer publishes the numbers the
// housing and follower hardware rungs will machine, and the laws below are
// what they may not contradict.
//
// The two published choices rest on measured probes, not on v8's numbers:
// the depth (tmp/v12-364-2n-ohv-fit2.out) and the grind read at the OHV lift
// (tmp/v12-363-2n-ohv-fit.out). v8's own ohv suites are the structural model;
// every number is this tree's.
// ---------------------------------------------------------------------------
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEC, wrap720, signedAngle, polarDir, BANKS } from '../src/engine/spec.js';
import { crankEvent, eventMid, eventDuration, lobeFaceDistance } from '../src/engine/timing.js';
import {
  ohvCamLiftCm, ohvCamAxis, lifterAzimuth, ohvLobeAzimuth,
  ohvLift, ohvValveLift, ohvLifterFace,
} from '../src/engine/ohv.js';

const FACE_TOL = 2e-4; // same contact-plane tolerance test/timing.test.mjs reads at
const FLOOR = 1e-7; // the OHV grind's float64 floor measured 6.089e-9 (tmp/v12-363-2n-ohv-fit.out)
const V = SPEC.variants;

test('the variant rows are published, and honesty flags what is not yet drawn', () => {
  assert.equal(V.dohc.id, 'dohc');
  assert.equal(V.dohc.drawn, true);
  assert.equal(V.ohv.id, 'ohv');
  assert.equal(V.ohv.badgeWord, 'OHV');
  assert.equal(V.ohv.centralCam, true);
  // 2N-1 is the data layer: until the block tunnel, lifters, pushrods, rockers
  // and covers exist, drawn must read false and name every gap.
  assert.equal(V.ohv.drawn, false);
  assert.deepEqual(V.ohv.pendingHardware, ['block cam tunnel', 'lifters', 'pushrods', 'rockers', 'rocker covers']);
});

test('the cam grind is derived through the lever, never typed beside it', () => {
  assert.equal(V.ohv.rockerRatio, 1.5);
  assert.ok(Math.abs(ohvCamLiftCm() - SPEC.valves.maxLift / V.ohv.rockerRatio) < 1e-12,
    `ohvCamLiftCm ${ohvCamLiftCm()} must equal published maxLift ${SPEC.valves.maxLift} over ratio ${V.ohv.rockerRatio}`);
  // the published nose arc row grinds a clean OHV lobe: positive-curvature nose,
  // zero-lift face within the float floor (6.089e-9 measured)
  for (const valve of ['intake', 'exhaust']) {
    assert.ok(lobeFaceDistance(valve, 170, ohvCamLiftCm()) <= SPEC.head.camBaseRadius + FLOOR,
      `the ${valve} lobe at 170 cam deg off its nose must sit on the base circle at OHV lift`);
  }
});

test('the cam axis stands on the V bisector deep enough for its followers', () => {
  const ax = ohvCamAxis();
  assert.equal(ax.y, 0);
  assert.equal(ax.z, -V.ohv.camBelowCrankCm);
  const noseReach = SPEC.head.camBaseRadius + ohvCamLiftCm();
  const sweep = SPEC.crank.counterRadius;
  assert.ok(-ax.z - noseReach >= sweep + 0.3,
    `the nose circle reaches ${(-ax.z - noseReach).toFixed(3)} cm off the crank centre against a ${sweep} cm counterweight sweep: 0.3 cm minimum`);
});

test('each of the 24 lobes points at its bank lifter exactly at the published event mid', () => {
  for (const cyl of SPEC.cylinders) {
    for (const valve of ['intake', 'exhaust']) {
      // the nose lands on the follower at the event mid; two lobes MAY share a
      // nose azimuth here (one central shaft, followers at 30 and 330 read the
      // same bearing at different instants), so no distinctness is claimed -
      // what must hold is the peak instant, which the event law below pins.
      const peak = crankEvent(cyl, eventMid(valve));
      const psi = signedAngle(ohvLobeAzimuth(cyl, valve, peak) - lifterAzimuth(cyl.bank));
      assert.ok(Math.abs(psi) < 0.01, `lobe ${cyl.num}-${valve} reads psi ${psi.toFixed(4)} cam deg at its event mid`);
    }
  }
});

test('every lifter rides exactly one lift event per 720 and peaks at the ground lift', () => {
  for (const cyl of SPEC.cylinders) {
    for (const valve of ['intake', 'exhaust']) {
      let rises = 0, prev = ohvLift(cyl, valve, 0) > FLOOR, startedUp = prev;
      let total = 0, peak = 0;
      for (let th = 0; th < 720; th += 0.25) {
        const l = ohvLift(cyl, valve, th);
        assert.ok(l >= 0, `lobe ${cyl.num}-${valve} goes negative at crank ${th}`);
        const up = l > FLOOR;
        if (up && !prev) rises++;
        prev = up;
        if (up) { total++; peak = Math.max(peak, l); }
      }
      // the leading active segment counts too; an event crossing the 720 wrap
      // shows up as BOTH that segment and a later rise and is still ONE event
      let events = rises + (startedUp ? 1 : 0);
      if (startedUp && prev) events -= 1;
      assert.equal(events, 1, `lobe ${cyl.num}-${valve} lifted ${events} times in 720 crank`);
      assert.ok(Math.abs(total * 0.25 - eventDuration(valve)) < 2,
        `lobe ${cyl.num}-${valve} held lift for ${(total * 0.25).toFixed(2)} crank deg against the published ${eventDuration(valve)}`);
      assert.ok(Math.abs(peak - ohvCamLiftCm()) < FACE_TOL,
        `lobe ${cyl.num}-${valve} peaked at ${peak.toFixed(5)}, ground lift is ${ohvCamLiftCm()}`);
      const atMid = ohvLift(cyl, valve, crankEvent(cyl, eventMid(valve)));
      assert.ok(Math.abs(atMid - peak) < FACE_TOL, `lobe ${cyl.num}-${valve} peaks off its event mid`);
    }
  }
});

test('through the lever the valve lift equals the published 1.2 cm of the DOHC', () => {
  for (const cyl of SPEC.cylinders) {
    for (const valve of ['intake', 'exhaust']) {
      const mid = crankEvent(cyl, eventMid(valve));
      const v = ohvValveLift(cyl, valve, mid);
      assert.ok(Math.abs(v - SPEC.valves.maxLift) < FACE_TOL,
        `cyl ${cyl.num} ${valve} reads ${v.toFixed(5)} cm at the mid - the lever must hand the valve exactly the published ${SPEC.valves.maxLift}`);
      assert.ok(Math.abs(ohvValveLift(cyl, valve, wrap720(mid + 240))) < FLOOR,
        `cyl ${cyl.num} ${valve} still held lift 240 crank past its mid`);
    }
  }
});

test('no lifter face corner ever enters the counterweight sweep', () => {
  const sweep = SPEC.crank.counterRadius;
  const faceR = ohvLifterFace();
  const D = V.ohv.camBelowCrankCm;
  const noseReach = SPEC.head.camBaseRadius + ohvCamLiftCm();
  for (const bank of ['L', 'R']) {
    const dir = polarDir(BANKS[bank].az);
    const fy = dir[1] * noseReach, fz = -D + dir[2] * noseReach;
    const ax = [dir[1], dir[2]];
    const pa = fy * ax[0] + fz * ax[1];
    const py = fy - pa * ax[0], pz = fz - pa * ax[1];
    const pm = Math.hypot(py, pz);
    const uy = pm > 1e-12 ? py / pm : 1, uz = pm > 1e-12 ? pz / pm : 0;
    const corner = Math.hypot(fy - faceR * uy, fz - faceR * uz);
    assert.ok(corner >= sweep + 0.15,
      `the bank ${bank} lifter at FULL lift puts its rim corner ${corner.toFixed(3)} cm off the crank centre, inside the ${sweep} cm sweep plus the 0.15 cm edge reserve (tmp/v12-364-2n-ohv-fit2.out)`);
  }
});
