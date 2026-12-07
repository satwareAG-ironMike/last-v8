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
import { SPEC, wrap360, wrap720, signedAngle, polarDir, BANKS, bankUp, bankOut } from '../src/engine/spec.js';
import { crankEvent, eventMid, eventDuration, lobeFaceDistance } from '../src/engine/timing.js';
import * as OHV from '../src/engine/ohv.js';
import {
  ohvCamLiftCm, ohvCamAxis, lifterAzimuth, ohvLobeAzimuth,
  ohvLift, ohvValveLift, ohvLifterFace,
} from '../src/engine/ohv.js';

const DEG = Math.PI / 180;
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const FACE_TOL = 2e-4; // same contact-plane tolerance test/timing.test.mjs reads at
const FLOOR = 1e-7; // the OHV grind's float64 floor measured 6.089e-9 (tmp/v12-363-2n-ohv-fit.out)
const V = SPEC.variants;

test('the variant rows are published, and honesty flags what is not yet drawn', () => {
  assert.equal(V.dohc.id, 'dohc');
  assert.equal(V.dohc.drawn, true);
  assert.equal(V.ohv.id, 'ohv');
  assert.equal(V.ohv.badgeWord, 'OHV');
  assert.equal(V.ohv.centralCam, true);
  // 2N-5 closes the honest gap list: the housing (2N-2), followers (2N-4a),
  // rockers and covers (2N-4b), the chain drive (2N-4c) and the oil network
  // (2N-4d/e) are all drawn, variant-gated and labelled, so drawn reads true
  // beside an empty list - and a drawn flag beside a non-empty list stays a lie.
  assert.equal(V.ohv.drawn, true);
  assert.deepEqual(V.ohv.pendingHardware, []);
  assert.ok(!(V.ohv.drawn && V.ohv.pendingHardware.length > 0),
    'SPEC.variants.ohv.drawn beside a non-empty pendingHardware would misname the build');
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
      const psi = signedAngle(ohvLobeAzimuth(cyl, valve, peak) - lifterAzimuth(cyl.bank, valve));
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
  for (const bank of ['L', 'R']) for (const valve of ['intake', 'exhaust']) {
    const dir = polarDir(lifterAzimuth(bank, valve));
    const fy = dir[1] * noseReach, fz = -D + dir[2] * noseReach;
    const pa = fy * dir[1] + fz * dir[2];
    const py = fy - pa * dir[1], pz = fz - pa * dir[2];
    const pm = Math.hypot(py, pz);
    const uy = pm > 1e-12 ? py / pm : 1, uz = pm > 1e-12 ? pz / pm : 0;
    const corner = Math.hypot(fy - faceR * uy, fz - faceR * uz);
    assert.ok(corner >= envelope + 0.15,
      `the bank ${bank} ${valve} lifter at FULL lift puts its rim corner ${corner.toFixed(3)} cm off the crank centre, inside the ${envelope} cm big-end circle plus the 0.15 cm edge reserve (tmp/v12-383-2n2-stack-probe.out)`);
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

test('the variant block housing is drawn: cam boss, seven press-fit rings, front-insert retainer', async () => {
  const mod = await import('../src/render/ohv-block.js');
  assert.equal(typeof mod.createOhvHousing, 'function', 'src/render/ohv-block.js must build the variant housing');
  const THREE = await import('three');
  const fakeMats = {};
  for (const name of ['castIronBlock', 'bearingShell', 'fastenerDark']) fakeMats[name] = new THREE.MeshStandardMaterial({ name });
  const housing = mod.createOhvHousing(fakeMats);
  const meshes = [];
  housing.traverse((o) => o.isMesh && meshes.push(o));
  const byName = new Map(meshes.map((m) => [m.name, m]));
  const st = OHV.ohvCamStack();
  const { journals } = OHV.ohvCamJournals();
  const D = V.ohv.camBelowCrankCm;

  // radial stats of a mesh about the cam axis (0, -D)
  const radial = (m) => {
    const pos = m.geometry.attributes.position;
    let lo = Infinity, hi = -Infinity, x0 = Infinity, x1 = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getY(i), pos.getZ(i) + D);
      lo = Math.min(lo, r); hi = Math.max(hi, r);
      x0 = Math.min(x0, pos.getX(i)); x1 = Math.max(x1, pos.getX(i));
    }
    return { lo, hi, x0, x1 };
  };

  const boss = byName.get('ohv-cam-boss');
  assert.ok(boss, 'the housing must carry the bored cam boss');
  const br = radial(boss);
  assert.ok(Math.abs(br.hi - st.skinEnv) < 1e-6, `boss outer ${br.hi.toFixed(4)} must be the published skin envelope ${st.skinEnv}`);
  assert.ok(Math.abs(br.lo - st.tunnelBore) < 1e-6, `boss bore ${br.lo.toFixed(4)} must be the machined tunnel bore ${st.tunnelBore}`);
  assert.ok(br.x0 <= journals[0].x0 + 1e-9 && br.x1 >= journals[journals.length - 1].x1 - 1e-9,
    'the tunnel bore must run past every journal it carries');
  const envelope = SPEC.crank.radius + SPEC.rod.bigEndRadius;
  assert.ok(D - br.hi >= envelope + 0.3 - 1e-9,
    `boss outer reaches ${br.hi.toFixed(3)} toward the crank: ${(D - br.hi).toFixed(3)} cm left against the ${envelope} cm big-end circle (needs 0.3)`);
  assert.ok(Math.abs(D + st.skinEnv - st.towerR) < 0.05 + 1e-9,
    `the boss tower extent ${D + st.skinEnv} must sit on the published ${st.towerR} within its 0.05 step`);

  const rings = journals.map((_, i) => byName.get(`ohv-cam-ring-${i + 1}`));
  assert.ok(rings.every(Boolean), `every journal needs its press-fit ring: ${rings.map((r, i) => r ? '' : i + 1).join(',')}`);
  rings.forEach((ring, i) => {
    const rr = radial(ring);
    assert.ok(Math.abs(rr.hi - st.tunnelBore) < 1e-6, `ring ${i + 1} outer ${rr.hi.toFixed(4)} must press-fit the ${st.tunnelBore} bore`);
    assert.ok(Math.abs(rr.lo - st.ringId) < 1e-6, `ring ${i + 1} ID ${rr.lo.toFixed(4)} must be the ${st.ringId} journal bore`);
    const centre = (rr.x0 + rr.x1) / 2;
    assert.ok(Math.abs(centre - journals[i].centre) < 1e-6, `ring ${i + 1} stands at x ${centre.toFixed(2)}, journal at ${journals[i].centre}`);
  });

  const retainer = byName.get('ohv-cam-retainer');
  assert.ok(retainer, 'the fore face needs the front-insert retainer plate A1-G7 names');
  const tr = radial(retainer);
  assert.ok(tr.lo >= st.nose + 0.05 - 1e-9,
    `retainer opening ${tr.lo.toFixed(4)}: a ${st.nose} cm nose must slide through it with clearance`);
  const fore = journals[journals.length - 1];
  assert.ok(Math.abs(tr.x0 - fore.x1) < 1e-6, `retainer must stand right aft of the fore journal (${fore.x1})`);
});

// ---- slice 2N-3: the follower train's lines (issue #8 item 2, V12 form) ----
// Bank-frame helpers written here - not imported - so the laws re-derive what
// the engine publishes. The frame: along/out in the bank's own plane; the cam
// axis point is the follower bore's hinge reference.
const bankFrame = (bank) => {
  const up = bankUp(bank), out = bankOut(bank), cam = ohvCamAxis();
  return {
    ca: dot3([0, cam.y, cam.z], up),
    co: dot3([0, cam.y, cam.z], out),
    up, out,
  };
};
const valveLine = (valve) => {
  const s = valve === 'intake' ? -1 : 1;
  return {
    p: [SPEC.head.seatA, s * SPEC.head.seatOffset],
    d: [Math.cos(SPEC.head.valveAngle * DEG), s * Math.sin(SPEC.head.valveAngle * DEG)],
  };
};
const followerLine = (bank, valve) => {
  const f = bankFrame(bank);
  const u = polarDir(lifterAzimuth(bank, valve));
  let d = [dot3(u, f.up), dot3(u, f.out)];
  const n = Math.hypot(d[0], d[1]);
  d = [d[0] / n, d[1] / n];
  // 2N-3c: a flat-tappet bore stands off the cam axis - the face plane stays
  // tangent to the lobe for any perpendicular offset (issue #8 decision,
  // tmp/v12-558-2n3c-offset3.out). Absent the published row the line still
  // runs through the axis, so the laws measure whatever the tree publishes.
  const off = typeof SPEC.variants.ohv.follower.boreOffCm === 'number' ? SPEC.variants.ohv.follower.boreOffCm : 0;
  const perp = [-d[1], d[0]]; // the P-increasing normal: bore stands off toward the drum wall
  return { p: [f.ca - off * d[1], f.co + off * d[0]], d };
};
const sideOf = (h, L) => Math.sign((h[0] - L.p[0]) * L.d[1] - (h[1] - L.p[1]) * L.d[0]) || 1;
const perp = (h, L) => Math.abs((h[0] - L.p[0]) * L.d[1] - (h[1] - L.p[1]) * L.d[0]);

test('both follower bores lean outboard under the cap - 2N-3c re-solves the bank-azimuth row', () => {
  const cap = V.ohv.rocker.tiltCapDeg;
  const outs = {};
  for (const bank of ['L', 'R']) {
    const sgn = SPEC.banks[bank].outSign; // outboard is the bank's outSign direction
    const leanIn = signedAngle(lifterAzimuth(bank, 'intake') - SPEC.banks[bank].az) * sgn;
    const leanEx = signedAngle(lifterAzimuth(bank, 'exhaust') - SPEC.banks[bank].az) * sgn;
    assert.ok(leanIn > 0 && leanIn < leanEx && leanEx <= cap,
      `bank ${bank} reads intake lean ${leanIn.toFixed(2)} and exhaust ${leanEx.toFixed(2)} off the bank azimuth: the 2N-4a/2N-3c sweep records (tmp/v12-456/457, tmp/v12-556..558) proved the bank-azimuth bucket AND its pushrod live inside the ${SPEC.crank.radius + SPEC.rod.bigEndRadius} cm big-end circle (line perp D sin 30 = 5.200) - both bores must lean outboard, the exhaust always further (the cup-fit search tmp/v12-422-2n3-sweep.out), all inside the ${cap} deg cap`);
    for (const valve of ['intake', 'exhaust']) {
      const Lf = followerLine(bank, valve);
      const row = typeof OHV.ohvRockerRows === 'function' ? OHV.ohvRockerRows().find((r) => r.bank === bank && r.valve === valve) : null;
      const key = `${bank}-${valve}`;
      outs[key] = row ? Lf.p[1] + ((row.plane - Lf.p[0]) / Lf.d[0]) * Lf.d[1] : NaN;
      assert.ok(outs[key] > bankFrame(bank).co,
        `bank ${bank} ${valve} follower must lean OUTBOARD (its pushrod line stands inboard of the crankcase at the shaft plane): the valley is the coolant jacket's band`);
    }
  }
  for (const valve of ['intake', 'exhaust']) {
    assert.ok(Math.abs(outs[`L-${valve}`] - outs[`R-${valve}`]) < 1e-9,
      `the ${valve} lean must mirror across the banks: L ${outs[`L-${valve}`]}, R ${outs[`R-${valve}`]}`);
  }
});

test('the rocker rows open their valves, carry the ratio on real arms, and mirror across the banks', () => {
  assert.equal(typeof OHV.ohvRockerRows, 'function', 'ohv.js must publish ohvRockerRows() for the rocker rung');
  const rows = OHV.ohvRockerRows();
  assert.equal(rows.length, 4, 'one shaft row per bank per side');
  const IRON = V.ohv.rocker;
  const tipReach = SPEC.head.seatA + SPEC.head.stemToTip * Math.cos(SPEC.head.valveAngle * DEG);
  for (const r of rows) {
    const h = [r.plane, r.out];
    const Lv = valveLine(r.valve), Lf = followerLine(r.bank, r.valve);
    assert.notEqual(sideOf(h, Lv), sideOf(h, Lf),
      `bank ${r.bank} ${r.valve}: hub out ${r.out.toFixed(3)} stands on ONE side of both the valve axis and its pushrod line - this lever would press its valve shut (tmp/v12-424-2n3-lever2.out side test)`);
    const av = perp(h, Lv), ap = perp(h, Lf);
    assert.ok(Math.abs(av - V.ohv.rockerRatio * ap) < 1e-9,
      `bank ${r.bank} ${r.valve}: arms ${av.toFixed(4)}/${ap.toFixed(4)} depart the published ratio ${V.ohv.rockerRatio}`);
    assert.ok(av >= IRON.armMinValve - 1e-9 && ap >= IRON.armMinCup - 1e-9,
      `bank ${r.bank} ${r.valve}: arms ${av.toFixed(3)}/${ap.toFixed(3)} under the published grinder minima ${IRON.armMinValve}/${IRON.armMinCup} cm`);
    assert.ok(r.plane >= tipReach + IRON.padClr + IRON.shaftR - 1e-9,
      `bank ${r.bank} ${r.valve}: shaft plane ${r.plane} stands inside the valve tip's reach ${tipReach.toFixed(3)} plus its clearance iron`);
    assert.ok(Math.abs(r.armValve - av) < 1e-9 && Math.abs(r.armCup - ap) < 1e-9,
      `bank ${r.bank} ${r.valve}: published arms ${r.armValve}/${r.armCup} disagree with the measured ${av.toFixed(4)}/${ap.toFixed(4)}`);
  }
  for (const v of ['intake', 'exhaust']) {
    const l = rows.find((r) => r.bank === 'L' && r.valve === v);
    const rr = rows.find((r) => r.bank === 'R' && r.valve === v);
    assert.ok(Math.abs(l.plane - rr.plane) < 1e-9 && Math.abs(l.out - rr.out) < 1e-9,
      `the ${v} shaft must mirror across the banks: L ${l.plane}/${l.out} vs R ${rr.plane}/${rr.out}`);
  }
});

test('one pushrod per lifter bore: 24 lines, coaxial with their followers, clear of the opposite valve', () => {
  assert.equal(typeof OHV.ohvPushrods, 'function', 'ohv.js must publish ohvPushrods() for the follower rung');
  const rods = OHV.ohvPushrods();
  assert.equal(rods.length, SPEC.cylinders.length * 2, 'one rod per lifter bore');
  const rows = OHV.ohvRockerRows();
  const w = SPEC.head.camLobeWidth / 2;
  const stemToTip = SPEC.head.stemToTip;
  for (const rod of rods) {
    const cyl = SPEC.cylinders.find((c) => c.num === rod.cyl);
    assert.equal(cyl.bank, rod.bank);
    const st = SPEC.block.stations[cyl.station];
    const wantX = rod.valve === 'intake' ? st - w : st + w;
    assert.ok(Math.abs(rod.x - wantX) < 1e-9,
      `rod ${rod.cyl} ${rod.valve} stands x ${rod.x}; its lobe half-pitch puts it at ${wantX}`);
    assert.equal(rod.psi, lifterAzimuth(rod.bank, rod.valve), 'the rod is coaxial with its follower bore');
    assert.equal(rod.fromAlong, SPEC.head.deckA, 'the rod starts at the deck face');
    const row = rows.find((r) => r.bank === rod.bank && r.valve === rod.valve);
    assert.equal(rod.cupAlong, row.plane, 'the rod ends at its shaft plane');
    assert.ok(rod.length > 1, `rod ${rod.cyl} ${rod.valve} is ${rod.length} cm long - a placement bug`);
    // clear the opposite valve: the lines' crossing must fall off the working
    // stem, and the rod's line must keep the published air off the opposite tip
    const Lf = followerLine(rod.bank, rod.valve);
    const Lopp = valveLine(rod.valve === 'intake' ? 'exhaust' : 'intake');
    const wv = [Lopp.p[0] - Lf.p[0], Lopp.p[1] - Lf.p[1]];
    const det = Lopp.d[0] * Lf.d[1] - Lf.d[0] * Lopp.d[1];
    const t = (Lf.d[0] * wv[1] - Lf.d[1] * wv[0]) / det;
    assert.ok(t < 0 || t > stemToTip,
      `rod ${rod.cyl} ${rod.valve} crosses the ${rod.valve === 'intake' ? 'exhaust' : 'intake'} axis at stem parameter ${t.toFixed(2)} - inside the working segment 0..${stemToTip}`);
    const tipPt = [Lopp.p[0] + stemToTip * Lopp.d[0], Lopp.p[1] + stemToTip * Lopp.d[1]];
    assert.ok(perp(tipPt, Lf) >= V.ohv.rocker.rodTipClr - 1e-9,
      `rod ${rod.cyl} ${rod.valve} passes ${perp(tipPt, Lf).toFixed(3)} cm off the opposite valve tip; ${V.ohv.rocker.rodTipClr} owed`);
  }
});
