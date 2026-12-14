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
import { SPEC, wrap360, wrap720, signedAngle, polarDir, BANKS, bankUp, bankOut, panFlangeHalfWidth } from '../src/engine/spec.js';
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

test('through the lever the valve lift equals what the row publishes from its arc delivery', () => {
  assert.equal(typeof OHV.ohvPublishedLiftCm, 'function',
    'src/engine/ohv.js publishes no ohvPublishedLiftCm(), so this law would re-read the grind promise SPEC.valves.maxLift at the valve instead of the lever-delivered row lift (issue #168)');
  for (const cyl of SPEC.cylinders) {
    for (const valve of ['intake', 'exhaust']) {
      const pub = OHV.ohvPublishedLiftCm(valve);
      const mid = crankEvent(cyl, eventMid(valve));
      const v = ohvValveLift(cyl, valve, mid);
      assert.ok(Math.abs(v - pub) < FACE_TOL,
        `cyl ${cyl.num} ${valve} reads ${v.toFixed(5)} cm at the mid while ohvPublishedLiftCm('${valve}') publishes ${pub.toFixed(6)} cm - the lever must hand the valve exactly the lift the row publishes`);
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

// ---- issue #16: this casting must HOUSE the cam tunnel (v12 re-measurement) ----
// The title clause re-measured on this tree before any law existed
// (tmp/v12-16-probe.mjs -> tmp/v12-16-probe.out, the run this RED names): at the
// published camBelowCrankCm 10.40 the machined tunnel floor stands at z -13.00 and
// the boss skin floor at -13.35, while the only pan-rail face this tree publishes
// is the DOHC one at -11.60 - the tunnel floor stood 1.40 cm below it (the drawn
// boss reached 1.75 cm below, inside the drawn oil-pan volume). v8 measured 2.0 cm
// at C 10.8 with a 2.80 face; the defect class is identical, the number is this
// tree's. The rod big-end law above pins the depth (0.35 cm of its 0.3 floor), so
// the casting follows the issue's own prescription - the deep-skirt, Y-block kind,
// "a rail of today's own depth" (panFlangeZ - panRailZ = 0.45) hung below the
// tunnel. The pan and stand re-pin the issue lists as the follow-on stays with
// the sump-layout rung src/engine/oil.js already names.

test('issue #16: the OHV pan datum houses the machined tunnel above the variant pan rail', () => {
  const st = OHV.ohvCamStack();
  const D = V.ohv.camBelowCrankCm;
  const floorZ = -D - st.tunnelBore;
  assert.ok(typeof OHV.ohvPanDatum === 'function',
    `ohv.js publishes no ohvPanDatum(): the machined tunnel floor stands z ${floorZ.toFixed(2)}, ${(floorZ - SPEC.block.panRailZ).toFixed(2)} cm below the pan-rail face ${SPEC.block.panRailZ}, and no variant rail exists - the casting cannot house the OHV cam tunnel (issue #16, tmp/v12-16-probe.out)`);
  const pan = OHV.ohvPanDatum();
  // derived rows, not typed numbers: the stack planes and today's own rail depth
  const railDepth = SPEC.block.panFlangeZ - SPEC.block.panRailZ; // 0.45
  assert.ok(Math.abs(pan.bossFloorZ - (-D - st.skinEnv)) < 1e-9,
    `the datum boss floor ${pan.bossFloorZ.toFixed(4)} must be the cam axis less the skin envelope ${st.skinEnv}`);
  assert.ok(Math.abs(pan.tunnelFloorZ - floorZ) < 1e-9,
    `the datum tunnel floor ${pan.tunnelFloorZ.toFixed(4)} must be the cam axis less the machined bore ${st.tunnelBore}`);
  assert.ok(Math.abs((pan.panFlangeZ - pan.panRailZ) - railDepth) < 1e-9,
    `the skirt rail depth ${pan.panFlangeZ - pan.panRailZ} must equal today's own rail depth ${railDepth} (the issue's "a rail of today's own depth")`);
  const stepped = Math.floor((pan.bossFloorZ - pan.skirtRailWallCm) / 0.05) * 0.05;
  assert.ok(Math.abs(pan.panRailZ - stepped) < 1e-9,
    `the variant rail ${pan.panRailZ.toFixed(4)} must be the boss floor ${pan.bossFloorZ.toFixed(4)} minus the published ${pan.skirtRailWallCm} seal wall, stepped down to the tree's 0.05 grid`);
  assert.ok(Math.abs(pan.halfWidthCm - panFlangeHalfWidth(SPEC.block.panFlangeZ)) < 1e-9,
    `the skirt rail must stand in the flange lane the stand already bolts to (${panFlangeHalfWidth(SPEC.block.panFlangeZ).toFixed(4)}), not a lane of its own`);
  // the housing clauses the issue's title turns on:
  assert.ok(pan.panRailZ < SPEC.block.panRailZ,
    `the variant pan-rail face ${pan.panRailZ.toFixed(2)} must hang below the DOHC face ${SPEC.block.panRailZ}: the OHV build EXTENDS the casting below it, it does not move the face the DOHC build bolts to`);
  assert.ok(pan.tunnelFloorZ - pan.panRailZ >= railDepth - 1e-9,
    `the machined tunnel floor stands ${(pan.tunnelFloorZ - pan.panRailZ).toFixed(2)} cm above the variant pan-rail face ${pan.panRailZ.toFixed(2)}, a full rail depth ${railDepth} owed - this is issue #16's housing clause: the floor must stand ABOVE the rail the pan bolts to, not 1.40 cm below the DOHC face`);
  assert.ok(pan.bossFloorZ - pan.panRailZ >= pan.skirtRailWallCm - 1e-9,
    `the boss skin floor ${pan.bossFloorZ.toFixed(2)} keeps ${(pan.bossFloorZ - pan.panRailZ).toFixed(3)} cm of casting over the seal plane ${pan.panRailZ.toFixed(2)}; ${pan.skirtRailWallCm} owed (same thin-floor wall SPEC.oil.ohv.reliefFloorWallCm holds over the bore)`);
  assert.ok(pan.tunnelFloorZ - pan.panFlangeZ >= 0.05,
    `the machined tunnel floor ${pan.tunnelFloorZ.toFixed(2)} stands ${(pan.tunnelFloorZ - pan.panFlangeZ).toFixed(2)} cm above the skirt top plane ${pan.panFlangeZ.toFixed(2)} - the skirt may not intrude into the bored tunnel`);
  // the issue's constraint table against the tunnel outer face, at published planes
  const bigEnd = SPEC.crank.radius + SPEC.rod.bigEndRadius; // 7.1, the binding row
  const cw = SPEC.crank.counterRadius; // 6.3
  const pinSweep = SPEC.crank.radius + SPEC.crank.pinRadius; // 6.4
  for (const [row, sweep] of [['rod big end', bigEnd], ['counterweight', cw], ['crank pin sweep', pinSweep]]) {
    assert.ok(D - st.skinEnv - sweep >= 0.3,
      `issue #16 table: the ${row} circle ${sweep} stands ${(D - st.skinEnv - sweep).toFixed(3)} cm off the ${st.skinEnv} tunnel outer face, 0.3 owed`);
  }
  console.log(`issue #16 pan datum: variant rail ${pan.panRailZ.toFixed(2)} / flange ${pan.panFlangeZ.toFixed(2)} in the ${pan.halfWidthCm.toFixed(4)} lane; tunnel floor ${pan.tunnelFloorZ.toFixed(2)} stands ${(pan.tunnelFloorZ - pan.panRailZ).toFixed(2)} cm above the rail (DOHC face ${SPEC.block.panRailZ}, floor was 1.40 below it); big-end/counterweight/pin-sweep room ${(D - st.skinEnv - bigEnd).toFixed(3)}/${(D - st.skinEnv - cw).toFixed(3)}/${(D - st.skinEnv - pinSweep).toFixed(3)}`);
});

test('issue #16: the drawn skirt houses the boss floor and the drawn cam stands housed inside the bored tunnel', async () => {
  assert.ok(typeof OHV.ohvPanDatum === 'function',
    'ohv.js publishes no ohvPanDatum(), so the drawn housing has no datum to be measured against (issue #16, tmp/v12-16-probe.out)');
  const pan = OHV.ohvPanDatum();
  const st = OHV.ohvCamStack();
  const D = V.ohv.camBelowCrankCm;
  const THREE = await import('three');
  const fakeMats = new Proxy({}, { get: (_t, name) => ({ name: String(name) }) });
  const housing = (await import('../src/render/ohv-block.js')).createOhvHousing(fakeMats);
  housing.updateMatrixWorld(true, true);
  const wbox = (pred) => {
    const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
    housing.traverse((o) => {
      if (!o.isMesh || !pred(o.name)) return;
      const pos = o.geometry.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        b.x0 = Math.min(b.x0, v.x); b.x1 = Math.max(b.x1, v.x);
        b.y0 = Math.min(b.y0, v.y); b.y1 = Math.max(b.y1, v.y);
        b.z0 = Math.min(b.z0, v.z); b.z1 = Math.max(b.z1, v.z);
      }
      return true;
    });
    return b;
  };
  const skirt = wbox((n) => n === 'ohv-skirt');
  assert.ok(Number.isFinite(skirt.z0),
    `the variant housing casts no ohv-skirt solid: the tunnel floor ${(-D - st.tunnelBore).toFixed(2)} stands 1.40 cm below the DOHC pan-rail face with nothing cast below it (issue #16)`);
  assert.ok(Math.abs(skirt.z1 - pan.panFlangeZ) < 1e-4 && Math.abs(skirt.z0 - pan.panRailZ) < 1e-4,
    `the drawn skirt spans z ${skirt.z0.toFixed(4)}..${skirt.z1.toFixed(4)}, the published datum rails it at ${pan.panRailZ.toFixed(4)}..${pan.panFlangeZ.toFixed(4)}`);
  assert.ok(Math.abs(skirt.y1 - pan.halfWidthCm) < 1e-4 && Math.abs(skirt.y0 + pan.halfWidthCm) < 1e-4,
    `the drawn skirt stands |y| <= ${skirt.y1.toFixed(4)}, the published rail lane is ${pan.halfWidthCm.toFixed(4)}`);
  const boss = wbox((n) => /^ohv-cam-boss$/.test(n));
  assert.ok(boss.z0 < skirt.z1 - 0.2 && skirt.x0 <= boss.x0 + 1e-4 && skirt.x1 >= boss.x1 - 1e-4,
    `the skirt must run the tunnel's span and reach above the boss skin floor ${boss.z0.toFixed(2)} so the two fuse into one casting: skirt ${skirt.x0.toFixed(1)}..${skirt.x1.toFixed(1)} top ${skirt.z1.toFixed(2)}`);
  assert.ok(skirt.z1 <= -D - st.tunnelBore + 1e-4,
    `the drawn skirt top ${skirt.z1.toFixed(4)} intrudes past the machined tunnel floor ${(-D - st.tunnelBore).toFixed(4)}`);
  // the drawn cam, housed: widest outline inside the bore, lowest iron above the floor
  const cam = (await import('../src/render/ohv-cam.js')).createOhvCam(fakeMats);
  cam.group.updateMatrixWorld(true, true);
  const ax = OHV.ohvCamAxis();
  let rMax = 0; let zMin = Infinity;
  cam.group.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      rMax = Math.max(rMax, Math.hypot(v.y - ax.y, v.z - ax.z));
      zMin = Math.min(zMin, v.z);
    }
  });
  assert.ok(rMax <= st.tunnelBore + 1e-4,
    `the drawn cam's widest outline stands ${rMax.toFixed(4)} cm off its axis, outside the machined tunnel bore ${st.tunnelBore} - the tunnel does not house the cam it bored for`);
  assert.ok(zMin >= -D - st.tunnelBore - 1e-4,
    `the drawn cam's lowest iron z ${zMin.toFixed(4)} stands below the machined tunnel floor ${(-D - st.tunnelBore).toFixed(4)}`);
  // the constraint table on drawn iron: boss skin + skirt are the crank-facing faces
  // (the retainer stands in the drive's own front band, cleared by the 2N-4c laws)
  const bigEnd = SPEC.crank.radius + SPEC.rod.bigEndRadius;
  let rcMin = Infinity;
  housing.traverse((o) => {
    if (!o.isMesh || !/^ohv-(cam-boss|skirt)$/.test(o.name)) return;
    const pos = o.geometry.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      rcMin = Math.min(rcMin, Math.hypot(v.y, v.z));
    }
  });
  // float32 vertices, the same quantisation room the 2N-4d relief law reads (0.34)
  assert.ok(rcMin >= bigEnd + 0.34,
    `a drawn housing vertex stands ${rcMin.toFixed(4)} off the crank axis, inside the ${bigEnd} rod big-end circle plus the drawn-margin floor - issue #16's binding row on drawn iron`);
  assert.ok(rcMin >= SPEC.crank.counterRadius + 0.3 && rcMin >= SPEC.crank.radius + SPEC.crank.pinRadius + 0.3,
    `drawn housing reach ${rcMin.toFixed(4)} fails the counterweight ${SPEC.crank.counterRadius} / crank pin sweep ${SPEC.crank.radius + SPEC.crank.pinRadius} rows of the issue #16 table (0.3 owed)`);
  console.log(`issue #16 drawn housing: skirt z ${skirt.z0.toFixed(2)}..${skirt.z1.toFixed(2)} |y|<=${skirt.y1.toFixed(3)} spans the boss ${boss.x0.toFixed(1)}..${boss.x1.toFixed(1)}; drawn cam r ${rMax.toFixed(4)} in the ${st.tunnelBore} bore, lowest iron z ${zMin.toFixed(2)} above floor ${(-D - st.tunnelBore).toFixed(2)}; housing min crank reach ${rcMin.toFixed(4)}`);
});

// ---- issue #163: the pan drop and the sump iron the datum owes (PR #161's disclosed follow-on) ----
// #16 cast the variant rail but left the shared oil pan and pump iron hanging from the DOHC
// rail plane: at the merged tree the ONLY pan the OHV build draws is src/render/block.js'
// oil-pan, top face z -11.60 = SPEC.block.panRailZ, floor -14.60, with the variant boss and
// its -13.35 skin floor standing inside that pan volume. The issue's acceptance names the
// plane: the OHV pan seals on ohvPanDatum().panFlangeZ (-13.10), not the DOHC rail, and the
// pickup re-hangs inside the variant sump depth so it stays submerged.

const ohvHousingBox = async (name) => {
  const THREE = await import('three');
  const fakeMats = new Proxy({}, { get: (_t, n) => ({ name: String(n) }) });
  const housing = (await import('../src/render/ohv-block.js')).createOhvHousing(fakeMats);
  housing.updateMatrixWorld(true, true);
  const o = housing.getObjectByName(name);
  if (!o) return null;
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
  const pos = o.geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
    b.x0 = Math.min(b.x0, v.x); b.x1 = Math.max(b.x1, v.x);
    b.y0 = Math.min(b.y0, v.y); b.y1 = Math.max(b.y1, v.y);
    b.z0 = Math.min(b.z0, v.z); b.z1 = Math.max(b.z1, v.z);
  }
  return b;
};

test('issue #163: the drawn OHV pan seals on ohvPanDatum().panFlangeZ, not the DOHC rail plane', async () => {
  const pan = OHV.ohvPanDatum();
  const S = SPEC.oil;
  assert.ok(Number.isFinite(pan.panSealZ) && Number.isFinite(pan.sumpFloorZ),
    `ohvPanDatum() publishes no pan drop: the OHV build hangs the shared oil-pan at the DOHC rail plane ${SPEC.block.panRailZ.toFixed(2)} (floor ${(SPEC.block.panRailZ - S.panDepth).toFixed(2)}) while #16 rails the variant flange face at ${pan.panFlangeZ.toFixed(2)} - the datum owes a variant-aware seal plane and sump floor (issue #163)`);
  assert.ok(Math.abs(pan.panSealZ - pan.panFlangeZ) < 1e-9,
    `the published seal plane ${pan.panSealZ.toFixed(4)} must be the datum flange face ${pan.panFlangeZ.toFixed(4)} - the issue names that plane, nothing beside it`);
  assert.ok(Math.abs(pan.sumpFloorZ - (pan.panSealZ - S.panDepth)) < 1e-9,
    `the published sump floor ${pan.sumpFloorZ.toFixed(4)} must hang the tree's own sump depth ${S.panDepth} below the seal ${pan.panSealZ.toFixed(4)}`);
  assert.ok(Math.abs(pan.sumpFloorZ - (SPEC.block.panRailZ - S.panDepth)) > 1e-9,
    `the variant sump floor ${pan.sumpFloorZ.toFixed(2)} is the DOHC floor ${SPEC.block.panRailZ - S.panDepth}: the pan drop was not derived from the variant datum (issue #163)`);
  const drawn = await ohvHousingBox('ohv-pan');
  const fakeMats = new Proxy({}, { get: (_t, n) => ({ name: String(n) }) });
  const block = (await import('../src/render/block.js')).createBlock(fakeMats);
  const THREE = await import('three');
  block.updateMatrixWorld(true, true);
  const dpan = new THREE.Box3().setFromObject(block.getObjectByName('oil-pan'));
  assert.ok(drawn,
    `the OHV housing draws no ohv-pan solid: the only pan this build draws is the DOHC oil-pan, sealing plane z ${dpan.max.z.toFixed(2)} = the DOHC rail ${SPEC.block.panRailZ.toFixed(2)}, and the variant boss floor ${pan.bossFloorZ.toFixed(2)} stands inside that volume; the OHV pan must seal on ohvPanDatum().panFlangeZ = ${pan.panFlangeZ.toFixed(2)} (issue #163)`);
  assert.ok(Math.abs(drawn.z1 - pan.panFlangeZ) < 1e-4,
    `the drawn OHV pan's sealing plane stands z ${drawn.z1.toFixed(2)}, ohvPanDatum().panFlangeZ ${pan.panFlangeZ.toFixed(2)} owed${Math.abs(drawn.z1 - SPEC.block.panRailZ) < 1e-4 ? ` - measured on the DOHC rail plane ${SPEC.block.panRailZ.toFixed(2)}: the pan still hangs from the other build's datum (issue #163)` : ''}`);
  assert.ok(Math.abs(drawn.z0 - pan.sumpFloorZ) < 1e-4,
    `the drawn OHV pan floor z ${drawn.z0.toFixed(2)} != the published sump floor ${pan.sumpFloorZ.toFixed(2)}`);
  const wall = pan.halfWidthCm - SPEC.block.panInset;
  assert.ok(Math.abs(drawn.y1 - wall) < 1e-4 && Math.abs(drawn.y0 + wall) < 1e-4,
    `the drawn pan wall stands |y| ${drawn.y0.toFixed(3)}..${drawn.y1.toFixed(3)}, the variant flange lane minus the published panInset ${SPEC.block.panInset} is ${wall.toFixed(4)}`);
  assert.ok(Math.abs(drawn.x0 - dpan.min.x) < 1e-4 && Math.abs(drawn.x1 - dpan.max.x) < 1e-4,
    `the variant pan spans x ${drawn.x0.toFixed(1)}..${drawn.x1.toFixed(1)}, the drawn sump span is ${dpan.min.x.toFixed(1)}..${dpan.max.x.toFixed(1)}`);
  console.log(`issue #163 pan seal: drawn OHV pan z ${drawn.z0.toFixed(2)}..${drawn.z1.toFixed(2)} |y|<=${drawn.y1.toFixed(3)} on the datum flange face ${pan.panFlangeZ.toFixed(2)} (DOHC pan seals ${dpan.max.z.toFixed(2)}, floor ${dpan.min.z.toFixed(2)}); variant sump depth ${(pan.panSealZ - pan.sumpFloorZ).toFixed(2)} at x ${drawn.x0.toFixed(0)}..${drawn.x1.toFixed(0)}`);
});

test('issue #163: the OHV pickup and pump re-hang on the variant sump - submerged, clear of the drum and the boss, risers fed from the screen', async () => {
  const pan = OHV.ohvPanDatum();
  const O = (await import('../src/engine/oil.js')).oilModel();
  const S = SPEC.oil;
  const st = OHV.ohvCamStack();
  const D = SPEC.variants.ohv.camBelowCrankCm;
  assert.ok(O.ohvPickup && O.ohvPump,
    `the oil network publishes no OHV pickup/pump row: the variant build still draws the DOHC pump stand (axis z ${O.pump.axis[2]}, ${(O.pump.axis[2] + D).toFixed(2)} off the cam line inside the ${st.skinEnv} boss skin) while the variant rail hangs its flange face at ${pan.panFlangeZ.toFixed(2)} - the pump iron owes a consistent re-hang on a sump floor of ${(pan.panFlangeZ - SPEC.oil.panDepth).toFixed(2)} (issue #163)`);
  assert.ok(Math.abs(O.ohvPickup.screen[2] - (pan.sumpFloorZ + S.pickupClr)) < 1e-9,
    `the variant pickup screen stands z ${O.ohvPickup.screen[2].toFixed(2)}, sump floor ${pan.sumpFloorZ.toFixed(2)} plus the published ${S.pickupClr} owed`);
  assert.ok(Math.abs(O.ohvPump.axis[2] - (pan.sumpFloorZ + S.pumpClr)) < 1e-9,
    `the variant pump axis stands z ${O.ohvPump.axis[2].toFixed(2)}, sump floor plus the published ${S.pumpClr} owed`);
  // submerged in the variant sump: the screen body hangs off the floor and under the seal plane
  const screenR = 1.5 * S.feedDrill;
  assert.ok(O.ohvPickup.screen[2] - screenR > pan.sumpFloorZ,
    `the variant screen body (r ${screenR}) would touch the sump floor ${pan.sumpFloorZ.toFixed(2)} at z ${O.ohvPickup.screen[2].toFixed(2)}`);
  assert.ok(O.ohvPickup.screen[2] + screenR < pan.panFlangeZ,
    `the variant screen top z ${(O.ohvPickup.screen[2] + screenR).toFixed(2)} stands at or above the seal plane ${pan.panFlangeZ.toFixed(2)} - submerged in the variant sump depth ${S.panDepth} is the clause`);
  assert.ok(O.ohvPump.axis[2] < pan.panRailZ,
    `the variant pump axis z ${O.ohvPump.axis[2].toFixed(2)} must stand inside the sump under the variant rail ${pan.panRailZ.toFixed(2)}`);
  const axisR = Math.hypot(O.ohvPump.axis[1], O.ohvPump.axis[2]);
  assert.ok(axisR > SPEC.block.caseOuterRadius + S.feedDrill,
    `the variant pump axis stands ${axisR.toFixed(2)} off the crank axis, not clear of the ${SPEC.block.caseOuterRadius} cm drum iron its discharge bores into (floor ${S.feedDrill})`);
  assert.ok(Math.abs(O.ohvPump.axis[2] + D) >= st.skinEnv + S.galleryDrill + SPEC.oil.ohv.skinWallCm,
    `the variant pump axis stands ${Math.abs(O.ohvPump.axis[2] + D).toFixed(2)} off the cam line - the 2N-4d record disclosed the published stand inside the boss skin (${(O.pump.axis[2] + D).toFixed(2)} vs ${st.skinEnv}); the re-hung stand owes at least the wall stack the wall gallery keeps, ${st.skinEnv} + ${S.galleryDrill} + ${SPEC.oil.ohv.skinWallCm}`);
  for (const r of O.ohvRisers) {
    assert.deepEqual(r.path[0], O.ohvPickup.screen,
      `${r.id} must leave the variant pickup screen (${O.ohvPickup.screen.map((c) => c.toFixed(2)).join(',')}), it starts at (${r.path[0].map((c) => c.toFixed(2)).join(',')}) - the riser is fed by the pickup it stands off`);
    let worst = Infinity;
    for (let g = 0; g + 1 < r.path.length; g++)
      for (let t = 0; t <= 1.0001; t += 0.01) {
        const p = r.path[g].map((v, i) => v + (r.path[g + 1][i] - v) * t);
        worst = Math.min(worst, Math.hypot(p[1], p[2] + D) - r.drillR);
      }
    assert.ok(worst >= st.skinEnv,
      `${r.id} cuts the boss skin on its way down to the re-hung screen: closest approach ${worst.toFixed(3)} against the ${st.skinEnv} skin`);
  }
  // the DOHC iron this change must not have touched: the same published stands as the merged tree
  assert.equal(O.pump.axis[2], SPEC.block.panRailZ - S.panDepth + S.pumpClr,
    'the DOHC pump axis moved: the pan/pump re-hang is variant-conditional or this law fails the byte-stable build');
  assert.equal(O.pickup.screen[2], SPEC.block.panRailZ - S.panDepth + S.pickupClr,
    'the DOHC pickup screen moved: the pan/pump re-hang is variant-conditional or this law fails the byte-stable build');
  // drawn: the housing draws both bodies, each reaching its published stand and bounded by the sump
  const body = await ohvHousingBox('ohv-pump');
  const scr = await ohvHousingBox('ohv-pickup');
  assert.ok(body && scr,
    `the OHV housing draws pump=${!!body} pickup=${!!scr}: the re-hung iron has to be drawn iron, not only a published row (issue #163)`);
  const inside = (b, p) => p[0] >= b.x0 - 1e-4 && p[0] <= b.x1 + 1e-4 && p[1] >= b.y0 - 1e-4 && p[1] <= b.y1 + 1e-4 && p[2] >= b.z0 - 1e-4 && p[2] <= b.z1 + 1e-4;
  assert.ok(inside(body, O.ohvPump.axis) && inside(scr, O.ohvPickup.screen),
    'a drawn sump body does not reach the published stand it is named for');
  assert.ok(body.z1 <= pan.panFlangeZ + 1e-4 && body.z0 >= pan.sumpFloorZ - 1e-4,
    `the drawn pump body spans z ${body.z0.toFixed(2)}..${body.z1.toFixed(2)} - it must stay between the sump floor ${pan.sumpFloorZ.toFixed(2)} and the seal plane ${pan.panFlangeZ.toFixed(2)}`);
  assert.ok(body.z1 <= pan.panRailZ - S.ohv.skinWallCm + 1e-4,
    `the drawn pump crown stands z ${body.z1.toFixed(2)}: it must keep the published skinWallCm ${S.ohv.skinWallCm} under the skirt rail bottom ${pan.panRailZ.toFixed(2)} - iron cannot stand inside the skirt slab or reach the ${pan.bossFloorZ.toFixed(2)} boss floor through it`);
  assert.ok(scr.z0 >= pan.sumpFloorZ - 1e-4 && scr.z1 <= pan.panFlangeZ + 1e-4,
    `the drawn pickup screen spans z ${scr.z0.toFixed(2)}..${scr.z1.toFixed(2)} - it must hang inside the sump volume ${pan.sumpFloorZ.toFixed(2)}..${pan.panFlangeZ.toFixed(2)}`);
  assert.ok(scr.z0 < body.z0,
    `the drawn pickup must hang below the pump body as the DOHC pickup does: screen floor z ${scr.z0.toFixed(2)} vs body floor ${body.z0.toFixed(2)}`);
  console.log(`issue #163 sump iron: variant screen z ${O.ohvPickup.screen[2].toFixed(2)} (submerged ${Math.abs(pan.panFlangeZ - O.ohvPickup.screen[2]).toFixed(2)} under the seal, ${S.pickupClr} off floor ${pan.sumpFloorZ.toFixed(2)}), pump axis z ${O.ohvPump.axis[2].toFixed(2)} radius ${Math.abs(O.ohvPump.axis[2] + D).toFixed(2)} off the cam line against the ${st.skinEnv} skin (DOHC iron holds axis ${O.pump.axis[2]} / screen ${O.pickup.screen[2]}), risers start at the screen`);
});
