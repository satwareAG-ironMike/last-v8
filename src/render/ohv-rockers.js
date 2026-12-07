// Slice 2N-4b (issue #8 item 2/5, V12 form): the drawn rocker levers, shafts and
// covers of the OHV variant - the bent iron that turns 2N-4a's rod travel into
// valve lift under the rows 2N-3 solved.
//
// The builder types NO geometry of its own. Every lever stands with its arms as
// the perpendicular feet of the published rows: the cup arm drops onto the rod
// line ohvPushrods() publishes and the valve arm onto the valve axis the solver
// used (seat, valveAngle rows), so |cup - journal| = armCup and
// |tip - journal| = armValve are the rows' own torque arms (equal to them to
// 1e-6 against the row data). The elbow opens ~170 deg because the two force
// lines meet at H.valveAngle - straight-through iron was the infeasible first
// draft of this law, and the test file carries the corrected contract.
//
// Lift poses the lever as a rigid rotation about its journal axis: the cup
// arm's bank-along travel is bisected onto the published ohvLift() (exact lift
// on the d=(1,0) intake line, the rod direction's along component elsewhere),
// and the valve arm sweeps 1.5x that along its own axis - ohvValveLift in
// geometry. Each lever mesh is ONE shared row geometry placed by a quaternion
// about the journal axis (up x out), so a frame costs 24 quaternions, not 24
// geometry rebuilds.
//
// What this file does NOT draw, and says so: the chain (2N-4c), the gallery and
// its feed (2N-4d), the valve stems - the tip publishes the contact point on
// the valve axis, the stems are head iron - and the shaft support towers,
// which the cover foot story will carry with the head bolt pattern.
import * as THREE from 'three';
import { SPEC, polarDir, bankUp, bankOut, bankPoint } from '../engine/spec.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ohvRockerRows, ohvPushrods, ohvLift, lifterAzimuth, ohvCamAxis } from '../engine/ohv.js';

const DEG = Math.PI / 180;
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const UP = new THREE.Vector3(0, 1, 0);
const XAX = new THREE.Vector3(1, 0, 0);

const wp = (bank, along, out, x) => {
  const p = bankPoint(bank, along, out, x);
  return [p.x, p.y, p.z];
};

const bankFrame = (bank) => {
  const up = bankUp(bank), out = bankOut(bank), cam = ohvCamAxis();
  return {
    ca: dot3([0, cam.y, cam.z], up),
    co: dot3([0, cam.y, cam.z], out),
    up, out,
  };
};

const followerLine = (bank, valve) => {
  const f = bankFrame(bank);
  const u = polarDir(lifterAzimuth(bank, valve));
  const d = [dot3(u, f.up), dot3(u, f.out)];
  const n = Math.hypot(d[0], d[1]);
  return { p: [f.ca, f.co], d: [d[0] / n, d[1] / n] };
};

/** the valve axis of a row, in the same bank frame: seat + t * Vd. */
const valveAxis = (valve) => {
  const H = SPEC.head;
  const s = valve === 'intake' ? -1 : 1;
  return {
    p: [H.seatA, s * H.seatOffset],
    d: [Math.cos(H.valveAngle * DEG), s * Math.sin(H.valveAngle * DEG)],
  };
};

/** foot of the perpendicular from q onto the bank-frame line (p, unit d). */
const foot = (q, line) => {
  const t = (q[0] - line.p[0]) * line.d[0] + (q[1] - line.p[1]) * line.d[1];
  return [line.p[0] + t * line.d[0], line.p[1] + t * line.d[1]];
};

const rot2 = (w, a) => [
  w[0] * Math.cos(a) - w[1] * Math.sin(a),
  w[0] * Math.sin(a) + w[1] * Math.cos(a),
];

/** rigid-rotation angle putting the cup arm's along travel at target. The
 * exhaust row's armCup (1.0413) makes its lever sweep the widest (0.782 of
 * the 0.957 along-travel reachable at the +-1 rad bracket, measured over the
 * cycle) - a 2N-3c re-solve candidate. The bracket-edge return is a guard
 * that never fires at the published 0.8 lift: a lever is never frozen. */
function solveAlpha(wc, armCup, target) {
  const f = (a) => armCup * (rot2(wc, a)[0] - wc[0]) - target;
  if (Math.abs(target) < 1e-15) return 0;
  let lo = -1.0, hi = 1.0;
  if (f(lo) * f(hi) > 0) return target > 0 ? hi : lo; // saturated slide
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    if (f(lo) * f(mid) <= 0) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

/** a cylinder between two points, baked into place, relative to the origin. */
function bar(a, b, r) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const g = new THREE.CylinderGeometry(r, r, A.distanceTo(B), 16, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, B.clone().sub(A).normalize());
  return g.applyMatrix4(new THREE.Matrix4().compose(
    A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
}

export function createOhvRockers(materials) {
  const group = new THREE.Group();
  group.name = 'ohv-rockers';
  const D = SPEC.variants.ohv.rockerDrawn;
  const rows = ohvRockerRows();
  const lines = ohvPushrods();

  // one shaft per bank+valve row: a real 0.85 cm journal on the row line,
  // spanning every station the rows serve (envelope tmp/v12-447)
  for (const row of rows) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(D.shaftR, D.shaftR, D.shaftFore - D.shaftAft, 16, 1),
      materials.camShaft,
    );
    mesh.name = `rocker-shaft-${row.bank}-${row.valve}`;
    mesh.quaternion.setFromUnitVectors(UP, XAX);
    const mid = wp(row.bank, row.plane, row.out, (D.shaftFore + D.shaftAft) / 2);
    mesh.position.set(...mid);
    mesh.userData = {
      kind: 'shaft',
      id: mesh.name,
      bank: row.bank,
      valve: row.valve,
      materialName: materials.camShaft.name ?? 'camShaft',
      axisFrom: wp(row.bank, row.plane, row.out, D.shaftAft),
      axisTo: wp(row.bank, row.plane, row.out, D.shaftFore),
    };
    group.add(mesh);
  }

  // per-row lever iron: rest arm directions from the perpendicular feet, plus
  // ONE shared geometry (relative to the journal, at the row's x=0 line)
  const leverData = rows.map((row) => {
    const q = [row.plane, row.out];
    const rodLine = followerLine(row.bank, row.valve);
    const axis = valveAxis(row.valve);
    const norm = (v) => { const n = Math.hypot(v[0], v[1]); return [v[0] / n, v[1] / n]; };
    const wc = norm([foot(q, rodLine)[0] - q[0], foot(q, rodLine)[1] - q[1]]);
    const wt = norm([foot(q, axis)[0] - q[0], foot(q, axis)[1] - q[1]]);
    const up = bankUp(row.bank), outv = bankOut(row.bank);
    const journalAxis = new THREE.Vector3().crossVectors(
      new THREE.Vector3(0, up[1], up[2]), new THREE.Vector3(0, outv[1], outv[2]));
    const cupRel = wp(row.bank, q[0] + row.armCup * wc[0], q[1] + row.armCup * wc[1], 0);
    const tipRel = wp(row.bank, q[0] + row.armValve * wt[0], q[1] + row.armValve * wt[1], 0);
    const geometry = mergeGeometries(
      [bar([0, 0, 0], cupRel, D.leverR), bar([0, 0, 0], tipRel, D.leverR)], false);
    return { row, q, wc, wt, rodLine, journalAxis, geometry };
  });

  const levers = [];
  for (const cyl of SPEC.cylinders) {
    for (const valve of ['intake', 'exhaust']) {
      const line = lines.find((l) => l.cyl === cyl.num && l.valve === valve);
      const data = leverData.find((d) => d.row.bank === cyl.bank && d.row.valve === valve);
      const mesh = new THREE.Mesh(data.geometry, materials.rodSteel);
      mesh.name = `rocker-cyl${cyl.num}-${valve}`;
      mesh.castShadow = true;
      mesh.userData = {
        kind: 'lever',
        id: mesh.name,
        cyl: cyl.num,
        valve,
        bank: cyl.bank,
        materialName: materials.rodSteel.name ?? 'rodSteel',
      };
      group.add(mesh);
      levers.push({ mesh, cyl, valve, line, data });
    }
  }

  const swept = { L: [], R: [] };
  const setLift = (theta) => {
    for (const e of levers) {
      const { row, q, wc, wt } = e.data;
      const lift = ohvLift(e.cyl, e.valve, theta);
      const alpha = solveAlpha(wc, row.armCup, lift * e.data.rodLine.d[0]);
      e.mesh.quaternion.setFromAxisAngle(e.data.journalAxis, alpha);
      e.mesh.position.set(...wp(row.bank, q[0], q[1], e.line.x));
      const cupB = rot2(wc, alpha);
      const tipB = rot2(wt, alpha);
      e.mesh.userData.axisFrom = wp(row.bank, q[0], q[1], e.line.x);
      e.mesh.userData.cupPoint = wp(row.bank, q[0] + row.armCup * cupB[0], q[1] + row.armCup * cupB[1], e.line.x);
      e.mesh.userData.tipPoint = wp(row.bank, q[0] + row.armValve * tipB[0], q[1] + row.armValve * tipB[1], e.line.x);
      if (setLift.collectSweep) {
        const up = bankUp(row.bank), outv = bankOut(row.bank);
        for (const p of [e.mesh.userData.axisFrom, e.mesh.userData.cupPoint, e.mesh.userData.tipPoint]) {
          swept[row.bank].push([dot3([0, p[1], p[2]], up), dot3([0, p[1], p[2]], outv), p[0]]);
        }
      }
    }
  };

  // covers: the swept box of the whole lever train plus published cast air and
  // wall, feet no lower than the block deck - the box IS the law's boxMin/boxMax.
  setLift.collectSweep = true;
  for (let th = 0; th < 720; th += 15) setLift(th);
  setLift.collectSweep = false;

  for (const bank of ['L', 'R']) {
    const s = swept[bank];
    const margin = D.castAir + D.coverWall;
    const lo = [
      Math.max(Math.min(...s.map((p) => p[0])) - margin, SPEC.head.deckA),
      Math.min(...s.map((p) => p[1])) - margin,
      Math.min(...s.map((p) => p[2])) - margin,
    ];
    const hi = [
      Math.max(...s.map((p) => p[0])) + margin,
      Math.max(...s.map((p) => p[1])) + margin,
      Math.max(...s.map((p) => p[2])) + margin,
    ];
    const up = bankUp(bank), outv = bankOut(bank);
    const up3 = new THREE.Vector3(0, up[1], up[2]);
    const out3 = new THREE.Vector3(0, outv[1], outv[2]);
    const basis = new THREE.Matrix4().makeBasis(up3, out3, up3.clone().cross(out3));
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]),
      materials.paintedGraphite,
    );
    mesh.name = `rocker-cover-${bank}`;
    mesh.quaternion.setFromRotationMatrix(basis);
    mesh.position.set(...wp(bank, (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2));
    mesh.userData = {
      kind: 'cover',
      id: mesh.name,
      bank,
      materialName: materials.paintedGraphite.name ?? 'paintedGraphite',
      boxMin: lo,
      boxMax: hi,
    };
    group.add(mesh);
  }

  group.userData.setLift = setLift;
  setLift(0);
  return group;
}
