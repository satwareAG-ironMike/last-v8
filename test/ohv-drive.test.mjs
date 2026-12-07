// Slice 2N-4c2 (issue #8 item 2/5, V12 form): the crank-to-cam chain of the
// central-cam variant. One bored 18-tooth lane on the crank nose and one
// 36-tooth sprocket on the 24-lobe cam of 2N-4c1, in one published 0.3 cm
// band, at the shared published pitch 1.20428 cm, on the published 10.4 cm
// centre distance (SPEC.variants.ohv.camBelowCrankCm).
// Adapted from the V8 slice 8C-2b contract kept in the session reference
// tree, never merged: every anchor here is a V12 engine export, and every
// number was probed on V12 geometry first - tmp/v12-443-2n4-chain-probe.out
// output-sha256=fd8fa645b24e074363919a5e2c5e0c00c954dab81197a19f6d8ddaed9a298dd7
//
// Written RED first: src/render/ohv-drive.js does not exist at the commit
// this file lands at, and src/engine/drive.js publishes no OHV layout, so
// every law fails for the same honest reason - the drive is not there.
//
// The turn-down (measured, tmp/v12-443): the crank tip 4.1726 and a 36T tip
// circle sum past the 10.4 cm centre distance - overlap 1.3952 by the
// published tipRadius law (the probe first priced the same overlap 1.4039 on
// the 6.9088 wrap circle; resolved here to the published law, the radius the
// drawn tooth tips carry). The chain clads 22 of the 36 cam teeth on the far
// side; the 14 unclad teeth facing the crank are turned down over their whole
// crown to the relief radius D - crankTip - rollerR = 5.9274 (1.6952 deep
// under the rim), which is below the gap floor 6.5088: at 10.4 cm not even a
// gap floor fits between the crank tip and the published air, so the unclad
// arc reads as a clean drum and that drum doubles as this sprocket's hub.
// The 22 clad teeth keep the full rim and capture the rollers.
//
// The as-built pose equals chainPose(lay, 0): createOhvDrive must return a
// group already posed at crank 0, like every other builder in this tree.
// Roller meshes carry userData.on = "crank" | "cam" | "span".
//
// What this file does NOT gate, and says so: the follower train (2N-4a/4b),
// the cam body itself (2N-4c1), the lifter gallery and feed (2N-4d). Tip
// air off the crank envelope and frame air off the stand follow the V8
// discipline of measuring the drawn rims at the as-built pose; this variant
// enforces free x-room by the housing-front and endDiscFace laws instead of
// a corridor export.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SPEC, endDiscFaceX } from '../src/engine/spec.js';
import { ohvCamAxis } from '../src/engine/ohv.js';

const LAW = 'OHV-DRIVE';
const DEG = Math.PI / 180;
const EPS = 1e-4; // a float32 drawn vertex holds a float64 machined value about this closely
const FACET = 0.006; // the polygon step the turned parts present (the 2N-4 suite idiom)
const C = SPEC.chain;
const CS = SPEC.crank.sprocket;
const KS = SPEC.cam.sprocket;
const VAR = SPEC.variants.ohv;
const BAND = KS.bands[0]; // the OHV chain rides the foremost published band
const fakeMats = new Proxy({}, { get: (_t, name) => ({ name: String(name) }) });

const D = () => import('../src/engine/drive.js');
const R = () => import('../src/render/ohv-drive.js');
const HOUSING = () => import('../src/render/ohv-block.js');
const DRIVE = () => import('../src/render/drive.js');

async function buildDrive() {
  const r = await R();
  const built = r.createOhvDrive(fakeMats);
  built.group.updateMatrixWorld(true, true);
  return built;
}
function meshes(root, pick) {
  const out = [];
  root.traverse((o) => { if (o.isMesh && pick(o)) out.push(o); });
  return out;
}
function named(root, re) {
  const out = [];
  root.traverse((o) => { if (re.test(o.name)) out.push(o); });
  return out;
}
function worldVerts(mesh) {
  const pos = mesh.geometry.attributes.position;
  const v = new THREE.Vector3();
  const out = [];
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    out.push(v.clone());
  }
  return out;
}
const centreOf = (mesh) => {
  const vs = worldVerts(mesh);
  return { y: vs.reduce((s, p) => s + p.y, 0) / vs.length, z: vs.reduce((s, p) => s + p.z, 0) / vs.length };
};
const azOf = (y, z, axis) => ((Math.atan2(y - axis.y, z - axis.z) / DEG) % 360 + 360) % 360;
const azOff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const angDelta = (a) => ((a + 540) % 360) - 180;
/** Max vertex radius per azimuth bin around an axis (the V8 land-instrument idiom). */
function radiusBins(mesh, axis, bins = 720) {
  const b = new Array(bins).fill(-Infinity);
  for (const p of worldVerts(mesh)) {
    const r = Math.hypot(p.y - axis.y, p.z - axis.z);
    const i = Math.floor((azOf(p.y, p.z, axis) / 360) * bins) % bins;
    b[i] = Math.max(b[i], r);
  }
  return b;
}
/** The tip each machined tooth presents, k indexed from the gap at gapPhaseDeg. */
function landTips(mesh, axis, gapPhaseDeg, teeth, bins = 720) {
  const b = radiusBins(mesh, axis, bins);
  const step = 360 / teeth, half = step / 2, per = bins / 360;
  return Array.from({ length: teeth }, (_, k) => {
    const centre = (gapPhaseDeg + k * step + half + 360) % 360;
    const span = Math.round(half * per) - 1;
    let max = -Infinity;
    for (let i = -span; i <= span; i++) max = Math.max(max, b[(Math.round(centre * per) + i + bins * 2) % bins]);
    return { k, az: centre, tipR: max };
  });
}
/** Mean azimuth of the vertices in a radius window: a rigid machined feature's direction. */
function patternAngle(mesh, axis, lo, hi) {
  let sy = 0, sz = 0, n = 0;
  for (const p of worldVerts(mesh)) {
    const r = Math.hypot(p.y - axis.y, p.z - axis.z);
    if (r < lo || r > hi) continue;
    sy += p.y - axis.y; sz += p.z - axis.z; n += 1;
  }
  return { az: ((Math.atan2(sy, sz) / DEG) % 360 + 360) % 360, mag: Math.hypot(sy, sz), n };
}

test(`${LAW}: the layout engine publishes the chain - shared pitch, published centre distance, whole-tooth wrap 7+22 closing 360, and a turn-down radius that answers the tip-circle overlap`, async () => {
  const d = await D();
  assert.equal(typeof d.ohvChainLayout, 'function', 'src/engine/drive.js publishes no ohvChainLayout: the OHV chain was never solved');
  assert.equal(typeof d.ohvSprocketTipR, 'function', 'src/engine/drive.js publishes no ohvSprocketTipR: the tip circles were never checked against the centre distance');
  const lay = d.ohvChainLayout();
  const pitch = d.chainPitch();
  assert.ok(Math.abs(lay.pitch - pitch) < 1e-12, 'the OHV frame and the published chain disagree on pitch');
  assert.ok(Math.abs(pitch - (2 * Math.PI * CS.pitchR) / CS.teeth) < 1e-9 && Math.abs(pitch - (2 * Math.PI * KS.pitchR) / KS.teeth) < 1e-9,
    'the two published sprockets must share one chain pitch');
  assert.ok(Math.abs(lay.D - VAR.camBelowCrankCm) < 1e-9, `the frame stands ${lay.D} cm from the crank axis; the variant publishes ${VAR.camBelowCrankCm}`);
  assert.ok(Math.abs(lay.cam.z - ohvCamAxis().z) < 1e-9 && Math.abs(lay.cam.y) < 1e-9,
    'the frame cam plane is not the axis 2N-4c1 built the cam on');
  const w = d.wrapTeeth(VAR.camBelowCrankCm);
  assert.ok(Math.abs(lay.wrap.crank * lay.step.crank + lay.wrap.cam * lay.step.cam - 360) < 1e-9,
    `wrap ${lay.wrap.crank}+${lay.wrap.cam} turns ${lay.wrap.crank * lay.step.crank + lay.wrap.cam * lay.step.cam} deg, not the 360 the two spans must leave over`);
  assert.equal(lay.wrap.crank, w.crank, `the frame crank wrap ${lay.wrap.crank} is not the whole-tooth solution ${w.crank} nearest the smooth ${w.smoothCrank.toFixed(2)}`);
  assert.equal(lay.wrap.cam, w.cam, `the frame cam wrap ${lay.wrap.cam} is not the whole-tooth solution ${w.cam} nearest the smooth ${w.smoothCam.toFixed(2)}`);
  assert.equal(lay.wrap.crank, 7); assert.equal(lay.wrap.cam, 22); // probe census, tmp/v12-443
  assert.ok(Math.abs(((lay.phi % 360) + 360) % 360 - 180) < 1e-9, 'the cam stands straight below the crank on the bisector; phi must read 180');
  assert.equal(lay.band, BAND, `the OHV chain rides band ${lay.band}; this rung pins it to the foremost published band ${BAND}`);
  const smoothRun = Math.sqrt(lay.D * lay.D - (KS.pitchR - CS.pitchR) ** 2);
  assert.ok(Math.abs(smoothRun - 9.808) < 0.01, `the tangent run probes 9.808 cm (tmp/v12-443), the frame geometry gives ${smoothRun.toFixed(4)}`);
  for (const k of ['A', 'B']) {
    const links = lay.spansFixed[k];
    assert.ok(Number.isInteger(links) && links * pitch >= smoothRun - 1e-9, `span ${k} takes ${links} links, not whole links over the ${smoothRun.toFixed(4)} cm run`);
    assert.ok(links * pitch - smoothRun <= C.tensionerTravel, `span ${k} leaves ${links * pitch - smoothRun} cm for a ${C.tensionerTravel} cm tensioner at design pose`);
  }
  assert.equal(lay.spansFixed.A, 9); assert.equal(lay.spansFixed.B, 9); // probe census: 9 whole links per run
  const crankTip = d.tipRadius(CS.pitchR), fullTip = d.tipRadius(KS.pitchR);
  const overlap = crankTip + fullTip - lay.D;
  assert.ok(Math.abs(overlap - 1.3951) < 0.0005, `the tip circles overlap by ${overlap.toFixed(4)} cm priced on the published tipRadius law (the wrap-circle pricing first probed 1.4039, tmp/v12-443) - if this changed, re-probe before trusting the relief`);
  const relief = lay.D - crankTip - C.rollerR;
  assert.ok(Math.abs(d.ohvSprocketTipR() - relief) < 1e-9,
    `the OHV cam sprocket tip reads ${d.ohvSprocketTipR().toFixed(6)}; the centre distance less the ${crankTip.toFixed(4)} crank tip less one roller radius gives ${relief.toFixed(6)}`);
  assert.ok(relief < d.rootRadius(KS.pitchR),
    `relief ${relief.toFixed(4)} sits above the gap floor ${d.rootRadius(KS.pitchR).toFixed(4)}: at 10.4 cm even a gap floor would crowd the crank tip - the unclad teeth must be turned clean, not partly`);
  assert.ok(relief > KS.bore / 2, `relief ${relief.toFixed(4)} under the sprocket bore ${KS.bore}: the drum is already inside its own shaft hole`);
});

test(`${LAW}: every link keeps the published pitch at every pose of the 720 deg cycle, the runs keep their whole-link counts, and the loop closes on exactly its link count`, async () => {
  const d = await D();
  const lay = d.ohvChainLayout();
  let samples = 0, infeasible = 0, worstLink = 0, worstTake = 0, worstLoop = 0;
  for (let theta = 0; theta <= 720; theta += 5) {
    const pose = d.chainPose(lay, theta);
    samples += 1;
    if (!pose.engagement.feasible) infeasible += 1;
    worstTake = Math.max(worstTake, pose.spans.A.takeUp, pose.spans.B.takeUp);
    assert.ok(pose.spans.A.links === lay.spansFixed.A && pose.spans.B.links === lay.spansFixed.B,
      `crank ${theta}: the runs took ${pose.spans.A.links}/${pose.spans.B.links} links instead of the fixed ${lay.spansFixed.A}/${lay.spansFixed.B}`);
    for (const link of pose.links) worstLink = Math.max(worstLink, Math.abs(link.chord - lay.pitch));
    const n = pose.rollers.length;
    let loop = 0;
    for (let i = 0; i < n; i++) {
      const p = pose.rollers[i], q = pose.rollers[(i + 1) % n];
      loop += Math.hypot(q.y - p.y, q.z - p.z);
    }
    worstLoop = Math.max(worstLoop, Math.abs(loop - n * lay.pitch));
  }
  assert.equal(infeasible, 0, `${infeasible} of ${samples} crank positions leave no engagement inside the ${C.tensionerTravel} cm travel`);
  assert.ok(worstTake <= C.tensionerTravel, `worst span closure ${worstTake.toFixed(4)} exceeds the published ${C.tensionerTravel} cm travel`);
  assert.ok(worstLink < 1e-9, `a link strayed ${worstLink.toExponential(2)} cm from the pitch - a chain does not stretch`);
  assert.ok(worstLoop < 1e-9, `the roller loop sum strays ${worstLoop.toExponential(2)} cm off its whole-link length: the path does not close on whole links`);
  const pose0 = d.chainPose(lay, 0);
  assert.equal(pose0.rollers.length, lay.wrap.crank + 1 + lay.wrap.cam + 1 + (pose0.spans.A.links - 1) + (pose0.spans.B.links - 1),
    'the loop must close: wrap seats plus span interiors, no doubled corner roller');
  console.log(`${LAW} cycle: ${samples} poses, ${pose0.rollers.length} links, worst closure ${worstTake.toFixed(4)} against ${C.tensionerTravel}, worst link error ${worstLink.toExponential(2)}`);
});

test(`${LAW}: the drawn chain follows the solved pose - the same roller count, every drawn link exactly the pitch, world rollers on the solved points`, async () => {
  const d = await D();
  const lay = d.ohvChainLayout();
  const built = await buildDrive();
  const chain = built.group.getObjectByName('ohv-chain');
  assert.ok(chain, 'the OHV drive draws no chain named "ohv-chain"');
  for (const theta of [0, 45, 137, 360, 541, 719]) {
    built.update(theta);
    built.group.updateMatrixWorld(true, true);
    const rollers = meshes(chain, (o) => o.userData.on !== undefined);
    const pose = d.chainPose(lay, theta);
    assert.equal(rollers.length, pose.rollers.length, `crank ${theta}: ${rollers.length} drawn rollers for a ${pose.rollers.length}-link chain`);
    // the roller mesh origin IS the roller centre (the DOHC A1-G5 idiom): float32
    // vertex centroids quantise a few hundredths off and are not the contract
    const centres = rollers.map((m) => ({ y: m.position.y, z: m.position.z }));
    let worstPos = 0;
    for (const [i, c] of centres.entries()) worstPos = Math.max(worstPos, Math.hypot(c.y - pose.rollers[i].y, c.z - pose.rollers[i].z));
    assert.ok(worstPos < 1e-4, `crank ${theta}: a drawn roller stands ${worstPos.toFixed(5)} cm off the solved point`);
    let worstLink = 0;
    for (let i = 0; i < centres.length; i++) {
      const a = centres[i], b = centres[(i + 1) % centres.length];
      worstLink = Math.max(worstLink, Math.abs(Math.hypot(a.y - b.y, a.z - b.z) - lay.pitch));
    }
    assert.ok(worstLink < 1e-4, `crank ${theta}: a drawn link measures ${worstLink.toExponential(2)} cm off the ${lay.pitch.toFixed(5)} pitch - links are not stretched to make a path close`);
  }
});

test(`${LAW}: every seated roller stands on its wrap polygon with the published floor air across the whole cycle, and at the as-built pose it stands in a machined gap of the drawn sprocket it rides`, async () => {
  const d = await D();
  const lay = d.ohvChainLayout();
  // Engine side, whole cycle: the lattice seats every roller on the wrap
  // polygon, and the roller's underside keeps the published gap air off the
  // machined floor. (During the cycle the turned run rides through the wrap
  // zone with the rotating sprocket - the same behaviour the V8 drive ships
  // with - and the drum stands 0.68 cm below the roller underside, so nothing
  // interpenetrates at any pose; the drawn metal is measured where the
  // machined geometry and the chain are aligned, the design pose.)
  for (let theta = 0; theta < 720; theta += 5) {
    const pose = d.chainPose(lay, theta);
    for (const r of pose.rollers) {
      if (r.on === 'span') continue;
      const axis = r.on === 'cam' ? lay.cam : { y: 0, z: 0 };
      const centreR = Math.hypot(r.y - axis.y, r.z - axis.z);
      const wrapR = d.wrapRadius(r.on === 'crank' ? CS.teeth : KS.teeth, lay.pitch);
      assert.ok(Math.abs(centreR - wrapR) < 1e-6, `crank ${theta}: the ${r.on} roller called gap ${r.gap} stands ${centreR.toFixed(6)} cm off the crank axis, off its ${wrapR.toFixed(6)} wrap polygon`);
      const floorR = d.rootRadius(r.on === 'crank' ? CS.pitchR : KS.pitchR);
      const floorAir = centreR - C.rollerR - floorR;
      assert.ok(floorAir >= C.gapClr * 0.9, `crank ${theta}: the roller in the ${r.on} gap ${r.gap} leaves ${floorAir.toFixed(4)} cm to the gap floor; the published gap air is ${C.gapClr}`);
    }
  }
  // Drawn side, as-built pose: machined floors, clocking and seat air on the
  // metal this chain actually rides. The two wrap-end rollers engage the ends
  // of the relief shoulder (the boundary gaps between drum and clad rim are
  // machined flat, no root floor exists there), so they keep polygon and air,
  // not the gap clock.
  const built = await buildDrive();
  const chain = built.group.getObjectByName('ohv-chain');
  const lane = built.group.getObjectByName('crank-OHV-lane');
  const sprocket = built.group.getObjectByName('cam-OHV-sprocket');
  assert.ok(lane && sprocket, `drawn drive is missing its ${lane ? '' : 'crank lane '}${sprocket ? '' : 'cam sprocket'}`);
  {
    let worstPoly = 0, worstClock = 0, seatAir = Infinity, leaveAir = Infinity;
    const laneFloors = new Set(worldVerts(lane)
      .filter((p) => Math.abs(Math.hypot(p.y, p.z) - d.rootRadius(CS.pitchR)) < 1e-6)
      .map((p) => azOf(p.y, p.z, { y: 0, z: 0 }).toFixed(6)));
    const sprFloors = new Set(worldVerts(sprocket)
      .filter((p) => Math.abs(Math.hypot(p.y - ohvCamAxis().y, p.z - ohvCamAxis().z) - d.rootRadius(KS.pitchR)) < 1e-6)
      .map((p) => azOf(p.y, p.z, ohvCamAxis()).toFixed(6)));
    assert.equal(laneFloors.size, CS.teeth, `the lane presents ${laneFloors.size} machined gap floors for ${CS.teeth} teeth`);
    // floor census: the 21 gaps between neighbouring clad teeth keep their cutter
    // floor; the 13 gaps the deep drum swallowed are gone entirely, and the 2
    // boundary gaps end on the base of a surviving clad flank (6.888 cm), not on
    // the root circle - so exactly wrap.cam - 1 machined floors must read root
    assert.equal(sprFloors.size, lay.wrap.cam - 1, `the cam sprocket presents ${sprFloors.size} gap floors; the ${lay.wrap.cam} clad teeth leave ${lay.wrap.cam - 1} floors between them, the drum's 13 swallowed gaps have none, and the 2 boundary gaps end on a flank base (next law)`);
    const laneMetal = worldVerts(lane), sprMetal = worldVerts(sprocket);
    const camSeats = meshes(chain, (o) => o.userData.on === 'cam');
    const shoulderEnds = new Set([camSeats[0], camSeats[camSeats.length - 1]]);
    let seatedN = 0;
    for (const m of meshes(chain, (o) => o.userData.on !== undefined)) {
      const y = m.position.y, z = m.position.z; // mesh origin is the roller centre
      const kind = m.userData.on;
      if (kind === 'span') {
        for (const metal of [laneMetal, sprMetal]) {
          for (const q of metal) leaveAir = Math.min(leaveAir, Math.hypot(q.y - y, q.z - z) - C.rollerR);
        }
        continue;
      }
      seatedN += 1;
      const axis = kind === 'cam' ? ohvCamAxis() : { y: 0, z: 0 };
      const centreR = Math.hypot(y - axis.y, z - axis.z);
      const wrapR = d.wrapRadius(kind === 'crank' ? CS.teeth : KS.teeth, lay.pitch);
      worstPoly = Math.max(worstPoly, Math.abs(centreR - wrapR));
      const metal = kind === 'crank' ? laneMetal : sprMetal;
      seatAir = Math.min(seatAir, Math.min(...metal.map((q) => Math.hypot(q.y - y, q.z - z))) - C.rollerR);
      if (!shoulderEnds.has(m)) {
        const floors = kind === 'crank' ? laneFloors : sprFloors;
        worstClock = Math.max(worstClock, Math.min(...[...floors].map((a) => azOff(azOf(y, z, axis), Number(a)))));
      }
    }
    assert.ok(seatedN > 0, 'no seated rollers drawn at the built pose');
    assert.ok(worstPoly < 1e-6, `seated rollers stand up to ${worstPoly.toExponential(2)} cm off their wrap polygon`);
    assert.ok(worstClock < 1e-4, `the machined gaps are clocked up to ${worstClock.toExponential(2)} deg away from the chain that rides them`);
    assert.ok(seatAir >= C.gapClr * 0.9, `a seated roller is ${seatAir.toFixed(4)} cm from drawn metal, against the ${C.gapClr} cm its gap was cut with`);
    assert.ok(leaveAir > 0, `a link climbing out of the wrap crosses drawn metal by ${(-leaveAir).toFixed(4)} cm`);
    console.log(`${LAW} seating: ${seatedN} seated rollers at the design pose, worst drawn polygon error ${worstPoly.toExponential(2)}, worst clock ${worstClock.toExponential(2)}, seat air ${seatAir.toFixed(4)} against ${C.gapClr}, climbing-out air ${leaveAir.toFixed(4)}`);
  }
});

test(`${LAW}: the 36-tooth cam sprocket is turned down over the 14-tooth arc that faces the crank, and keeps its full rim where the chain clads it`, async () => {
  const d = await D();
  const lay = d.ohvChainLayout();
  const fullTip = d.tipRadius(KS.pitchR), crankTip = d.tipRadius(CS.pitchR);
  const relief = d.ohvSprocketTipR();
  const built = await buildDrive();
  const sprocket = built.group.getObjectByName('cam-OHV-sprocket');
  assert.ok(sprocket, 'no drawn 36-tooth cam sprocket to measure the turn-down on');
  const tips = landTips(sprocket, ohvCamAxis(), lay.phase.cam, KS.teeth);
  const turned = tips.filter((t) => Math.abs(t.tipR - relief) <= FACET);
  const rimmed = tips.filter((t) => Math.abs(t.tipR - fullTip) <= FACET);
  assert.equal(tips.length, KS.teeth, `this sprocket presents ${tips.length} machined teeth, not ${KS.teeth}`);
  assert.equal(turned.length, KS.teeth - lay.wrap.cam, `${turned.length} teeth read the relieved ${relief.toFixed(4)}; exactly the ${KS.teeth - lay.wrap.cam} unclad teeth may be turned and no more`);
  assert.equal(rimmed.length, lay.wrap.cam, `${rimmed.length} teeth read the full rim ${fullTip.toFixed(4)}; the chain clads ${lay.wrap.cam}`);
  assert.equal(turned.length + rimmed.length, KS.teeth, `${KS.teeth - turned.length - rimmed.length} teeth read some third radius: a machined sprocket presents its relief drum or its rim, nothing between`);
  const facing = 0; // the crank stands at azimuth 0 seen from a cam 10.4 cm below it
  const step = 360 / KS.teeth;
  const nonWrapDeg = (KS.teeth - lay.wrap.cam) * step;
  for (const t of turned) {
    assert.ok(Math.abs(angDelta(t.az - facing)) <= nonWrapDeg / 2 - step / 2 + 0.5,
      `tooth ${t.k} turned at azimuth ${t.az.toFixed(1)} lies outside the ${nonWrapDeg.toFixed(0)} deg unclad arc facing the crank`);
  }
  const run = turned.map((t) => t.k).sort((a, b) => a - b);
  const contiguous = run.every((k, i) => i === 0 || run[i] - run[i - 1] === 1)
    || run[0] + KS.teeth - run.at(-1) === run.length; // the run may wrap tooth 0
  assert.ok(contiguous, `the turned teeth ${run.join(',')} are not one contiguous arc: a machined relief is a run, not a scatter`);
  assert.ok(relief + crankTip + C.rollerR <= lay.D + 1e-9,
    `turned tip ${relief.toFixed(4)} + crank tip ${crankTip.toFixed(4)} + roller ${C.rollerR} = ${(relief + crankTip + C.rollerR).toFixed(4)} against ${lay.D} of centre distance`);
  console.log(`${LAW} relief: ${turned.length} teeth turned to ${relief.toFixed(4)} over the ${nonWrapDeg.toFixed(0)} deg crank-facing arc, ${rimmed.length} rimmed at ${fullTip.toFixed(4)} against the ${crankTip.toFixed(4)} crank tip, overlap was ${crankTip.toFixed(4)} + ${fullTip.toFixed(4)} - ${lay.D} = ${(crankTip + fullTip - lay.D).toFixed(4)}`);
});

test(`${LAW}: the OHV build draws exactly one chain in the foremost published band with pilot, sprocket, collar and one crank lane, and the DOHC build keeps its four chains untouched`, async () => {
  const built = await buildDrive();
  assert.equal(named(built.group, /^ohv-chain$/).length, 1, 'the OHV drive does not draw exactly one chain named "ohv-chain"');
  const chain = built.group.getObjectByName('ohv-chain');
  const bb = new THREE.Box3().setFromObject(chain);
  assert.ok(bb.min.x >= BAND - EPS && bb.max.x <= BAND + KS.width + EPS,
    `the chain spans x ${bb.min.x.toFixed(3)}..${bb.max.x.toFixed(3)}, outside the band ${BAND.toFixed(3)}..${(BAND + KS.width).toFixed(3)} it is published on`);
  for (const name of ['cam-OHV-pilot', 'cam-OHV-collar', 'cam-OHV-sprocket', 'crank-OHV-lane']) {
    const hits = named(built.group, new RegExp(`^${name}$`));
    assert.equal(hits.length, 1, `drawn OHV drive has ${hits.length} objects named "${name}"`);
    const mesh = hits[0].isMesh ? hits[0] : hits[0].children.find((c) => c.isMesh);
    assert.ok(mesh, `${name}: nothing drawn`);
    const ud = hits[0].userData.materialName ?? mesh.userData.materialName;
    assert.ok(typeof ud === 'string' && ud.length > 0, `${name}: material named on the part or its mesh`);
  }
  const lbb = new THREE.Box3().setFromObject(built.group.getObjectByName('crank-OHV-lane'));
  assert.ok(lbb.min.x >= BAND - EPS && lbb.max.x <= BAND + KS.width + EPS,
    `the crank lane spans x ${lbb.min.x.toFixed(3)}..${lbb.max.x.toFixed(3)}: the lane that carries this chain stands in this chain's band`);
  const dv = (await DRIVE()).createDrive(fakeMats);
  dv.group.updateMatrixWorld(true, true);
  assert.equal(named(dv.group, /^cam-chain-[LR]-(intake|exhaust)$/).length, 4, 'the DOHC drive lost a chain to this rung');
  assert.equal(named(dv.group, /OHV/).length, 0, 'the DOHC build grew an OHV drive part');
  const dc = (await D()).driveContract();
  assert.equal(dc.chainCount, KS.bands.length, 'the DOHC drive contract changed shape');
});

test(`${LAW}: the drive runs in free air in front of every casting face, the two sprockets keep the published gap off each other's drawn rims, and the cam drive turns at exactly half crank speed all cycle`, async () => {
  const d = await D();
  const lay = d.ohvChainLayout();
  const built = await buildDrive();
  const hous = (await HOUSING()).createOhvHousing(fakeMats);
  hous.updateMatrixWorld(true, true);
  const housX = new THREE.Box3().setFromObject(hous).max.x;
  const standAir = SPEC.stand.minAir;
  // The pilot runs in the retainer bore the casting machines for it (the V8
  // discipline); every other free-running part keeps the frame air off it.
  const pilot = built.group.getObjectByName('cam-OHV-pilot');
  assert.ok(pilot, 'no cam-side pilot: the sprocket hangs on nothing');
  for (const o of [built.group.getObjectByName('ohv-chain'), built.group.getObjectByName('cam-OHV-collar')]) {
    const minX = new THREE.Box3().setFromObject(o).min.x;
    assert.ok(minX >= housX + standAir - FACET,
      `${o.name} starts at x ${minX.toFixed(3)} against the housing face ${housX.toFixed(3)}: a free-running drive keeps the published ${standAir} cm frame air off the casting`);
  }
  const retainer = named(hous, /^ohv-cam-retainer/)[0];
  assert.ok(retainer, 'the OHV casting draws no retainer plate to run the pilot through');
  const ret = worldVerts(retainer);
  let pilotAir = Infinity;
  for (const p of worldVerts(pilot)) {
    const pr = Math.hypot(p.y - ohvCamAxis().y, p.z - ohvCamAxis().z);
    for (const q of ret) {
      const qr = Math.hypot(q.y - ohvCamAxis().y, q.z - ohvCamAxis().z);
      if (qr > pr + 1) continue; // only the bore wall beside this vertex can touch it
      pilotAir = Math.min(pilotAir, p.distanceTo(q));
    }
  }
  assert.ok(pilotAir >= C.gapClr - FACET,
    `the pilot stands ${pilotAir.toFixed(4)} cm off the retainer bore it runs in: the published running fit is ${C.gapClr} cm - closer and the drive seizes, and the free parts beside it need the frame air they just measured`);
  const chainMinX = new THREE.Box3().setFromObject(built.group.getObjectByName('ohv-chain')).min.x;
  assert.ok(chainMinX > endDiscFaceX(), `the chain reaches aft of the crank end face at ${endDiscFaceX()}`);
  const lane = built.group.getObjectByName('crank-OHV-lane');
  const sprocket = built.group.getObjectByName('cam-OHV-sprocket');
  const lv = worldVerts(lane), sv = worldVerts(sprocket);
  let rim = Infinity;
  for (const p of lv) for (const q of sv) rim = Math.min(rim, p.distanceTo(q));
  assert.ok(rim >= C.gapClr - FACET,
    `the drawn cam sprocket rim stands ${rim.toFixed(4)} cm off the drawn crank lane: issue #8 item 3 rejects interpenetrating teeth, the published tooth air is ${C.gapClr}, and the unrelieved tip circles would sum to ${(d.tipRadius(KS.pitchR) + d.tipRadius(CS.pitchR)).toFixed(4)} against ${lay.D}`);
  // the engine lattice first: gap k of each sprocket turns one tooth per 20
  // crank degrees on the crank and half that on the cam - 18 driving 36
  const seatMap = (theta, which) => new Map(d.chainPose(lay, theta).rollers.filter((r) => r.on === which).map((r) => [r.gap, r.at]));
  const swept = (which) => {
    const a = seatMap(0, which), b = seatMap(20, which);
    return [...a.keys()].filter((g) => b.has(g)).map((g) => angDelta(b.get(g) - a.get(g)));
  };
  for (const delta of swept('crank')) {
    assert.ok(Math.abs(angDelta(delta + 360 / CS.teeth)) <= 1e-9, `crank gap swept ${delta.toFixed(6)} over 20 crank degrees, not the lane's own ${(-360 / CS.teeth).toFixed(2)}`);
  }
  const camSweeps = swept('cam');
  for (const delta of camSweeps) {
    assert.ok(Math.abs(angDelta(delta + 360 / KS.teeth)) <= 1e-9, `cam gap swept ${delta.toFixed(6)} over 20 crank degrees; a 2:1 drive on ${KS.teeth} teeth presents ${(-360 / KS.teeth).toFixed(2)}`);
  }
  const rate = camSweeps[0] / 20;
  assert.ok(Math.abs(rate + 1 / 2) <= 1e-9, `this drive turns the cam at ${rate.toFixed(6)} cam degrees per crank degree: 18 driving 36 is one half`);
  // the drawn sprocket follows: its turned drum is a rigid asymmetric feature
  const reliefTip = d.ohvSprocketTipR();
  const first = patternAngle(sprocket, ohvCamAxis(), reliefTip - 0.01, reliefTip + 0.01);
  assert.ok(first.n > 3 && first.mag > 1e-3, `the drawn turn-down writes no trackable direction (${first.n} points, sum ${first.mag.toFixed(6)}): a symmetric drum cannot carry the clock`);
  let worst = 0, worstAt = 0;
  for (let theta = 10; theta <= 720; theta += 10) {
    built.update(theta);
    built.group.updateMatrixWorld(true, true);
    const got = patternAngle(sprocket, ohvCamAxis(), reliefTip - 0.01, reliefTip + 0.01);
    assert.equal(got.n, first.n, `at crank ${theta} the sprocket presents ${got.n} vertices in its turned band, not ${first.n}: the part changed its profile as it turned`);
    const err = azOff(got.az, (first.az + rate * theta + 720) % 360);
    if (err > worst) { worst = err; worstAt = theta; }
    assert.ok(err <= 0.25, `at crank ${theta} the drawn cam drive turned ${angDelta(got.az - first.az).toFixed(3)} deg where the lattice puts ${(rate * theta).toFixed(3)} deg (off ${err.toFixed(3)}): issue #8 item 3 wants 2:1`);
  }
  built.update(0);
  built.group.updateMatrixWorld(true, true);
  const back = patternAngle(sprocket, ohvCamAxis(), reliefTip - 0.01, reliefTip + 0.01);
  assert.ok(Math.abs(angDelta(back.az - first.az)) <= 0.25, `after 720 crank degrees the drawn cam drive sits ${angDelta(back.az - first.az).toFixed(3)} deg off its start: two crank turns land this cam back on its own start`);
  console.log(`${LAW} air+clock: chain aft face ${chainMinX.toFixed(3)} vs housing ${housX.toFixed(3)} (+${standAir}) and end face ${endDiscFaceX()}, pilot air in its bore ${pilotAir.toFixed(4)} against ${C.gapClr}, rim-to-rim ${rim.toFixed(4)} against ${C.gapClr}, rate ${rate.toFixed(4)} cam deg per crank deg tracked over 72 poses, worst ${worst.toFixed(3)} at crank ${worstAt}`);
});
