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
import * as OHV from '../src/engine/ohv.js';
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

test('the cam axis stands on the V bisector below the crank', () => {
  const ax = ohvCamAxis();
  assert.equal(ax.y, 0);
  assert.equal(ax.z, -V.ohv.camBelowCrankCm);
  // the depth ITSELF is judged by the crank-circle laws below - the big-end
  // circle, not the counterweight circle, is what a shallow cam collides with.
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

test('no lifter face corner ever enters the crank turning circle', () => {
  // The binding circle is NOT the published counterweight radius: at this stroke
  // the rod big end sweeps SPEC.crank.radius + SPEC.rod.bigEndRadius = 7.1 cm
  // through a full 360 deg at every station, and it is what a shallow OHV cam
  // hits first (tmp/v12-383-2n2-stack-probe.out).
  const envelope = SPEC.crank.radius + SPEC.rod.bigEndRadius;
  const faceR = ohvLifterFace();
  const D = V.ohv.camBelowCrankCm;
  const noseReach = SPEC.head.camBaseRadius + ohvCamLiftCm();
  for (const bank of ['L', 'R']) {
    const dir = polarDir(BANKS[bank].az);
    const fy = dir[1] * noseReach, fz = -D + dir[2] * noseReach;
    const pa = fy * dir[1] + fz * dir[2];
    const py = fy - pa * dir[1], pz = fz - pa * dir[2];
    const pm = Math.hypot(py, pz);
    const uy = pm > 1e-12 ? py / pm : 1, uz = pm > 1e-12 ? pz / pm : 0;
    const corner = Math.hypot(fy - faceR * uy, fz - faceR * uz);
    assert.ok(corner >= envelope + 0.15,
      `the bank ${bank} lifter at FULL lift puts its rim corner ${corner.toFixed(3)} cm off the crank centre, inside the ${envelope} cm big-end circle plus the 0.15 cm edge reserve (tmp/v12-383-2n2-stack-probe.out)`);
  }
});

test('the lobe nose clears the crank turning circle by a work margin', () => {
  const envelope = SPEC.crank.radius + SPEC.rod.bigEndRadius;
  const noseReach = SPEC.head.camBaseRadius + ohvCamLiftCm();
  const clr = V.ohv.camBelowCrankCm - noseReach - envelope;
  assert.ok(clr >= 0.3,
    `the nose circle stands ${clr.toFixed(3)} cm clear of the ${envelope} cm big-end circle - a cam grinder needs 0.3 cm to work under here (tmp/v12-383-2n2-stack-probe.out)`);
});

test('the front-insert tunnel stack: a nose passes every ring it will slide through', () => {
  const S = OHV.ohvCamStack;
  assert.equal(typeof S, 'function', 'ohv.js must publish ohvCamStack() for the housing rung');
  const st = OHV.ohvCamStack();
  const nose = SPEC.head.camBaseRadius + ohvCamLiftCm();
  // A1-G7 reading, V12 form: the journal is ground to the cam's own widest
  // outline, so the nose passes its own AND every other ring - no load-bearing
  // bore in this tunnel may be smaller than a nose.
  assert.ok(st.journalR >= nose + 0.05, `journal ${st.journalR} must stand ground-clearance above the ${nose} nose`);
  assert.ok(st.ringId >= nose + 0.05, `ring ID ${st.ringId} is the retainer opening: a nose of ${nose} must slide through it`);
  assert.ok(st.tunnelBore >= st.ringId, `tunnel bore ${st.tunnelBore} must press the ${st.ringId} ring`);
  const envelope = SPEC.crank.radius + SPEC.rod.bigEndRadius;
  const clr = V.ohv.camBelowCrankCm - st.skinEnv - envelope;
  assert.ok(clr >= 0.3,
    `the tunnel skin reaches to ${st.skinEnv} cm of the cam axis, leaving ${clr.toFixed(3)} cm against the ${envelope} cm big-end circle (needs 0.3)`);
  assert.ok(Math.abs(st.towerR - Math.ceil((V.ohv.camBelowCrankCm + st.skinEnv) / 0.05) * 0.05) < 1e-9,
    `the variant tower radius ${st.towerR} must be the 0.05-stepped extent of depth + skin envelope`);
});

test('seven journals stand the six lobe groups with no axial overlap', () => {
  const J = OHV.ohvCamJournals;
  assert.equal(typeof J, 'function', 'ohv.js must publish ohvCamJournals() for the housing rung');
  const { journals, groups } = OHV.ohvCamJournals();
  assert.equal(groups.length, SPEC.block.stations.length, 'one lobe group per cylinder station');
  assert.equal(journals.length, SPEC.block.stations.length + 1, 'front-insert stack: a journal between and beside every group');
  for (const g of groups) {
    assert.ok(Math.abs(g.lobeCount - 2) < 1e-9, `group at ${g.centre} carries ${g.lobeCount} lobes, a station carries intake+exhaust`);
    for (const j of journals) {
      assert.ok(j.x1 <= g.x0 + 1e-9 || j.x0 >= g.x1 - 1e-9, `journal [${j.x0.toFixed(2)},${j.x1.toFixed(2)}] overlaps the lobe group [${g.x0.toFixed(2)},${g.x1.toFixed(2)}]`);
      const gap = j.x1 <= g.x0 + 1e-9 ? g.x0 - j.x1 : j.x0 - g.x1;
      if (gap < 3) assert.ok(gap >= 0.2 - 1e-9, `journal-face to group-face gap ${gap.toFixed(3)} at x ${g.centre} is under the 0.2 cm fillet room`);
    }
  }
  const sorted = [...journals].sort((a, b) => a.x0 - b.x0);
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(sorted[i - 1].x1 <= sorted[i].x0 + 1e-9, 'journals must not overlap each other');
  }
});
