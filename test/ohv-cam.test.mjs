// Slice 2N-4c1 (issue #8 item 2/5, V12 form; rung split recorded on issue #8):
// the central 24-lobe cam that the housing of 2N-2b already bores a tunnel,
// seven rings and a retainer opening for, and that 2N-4c2's chain will drive.
// Adapted from the V8 slice 8C-1 contract (tmp/v8src/ohv-cam.test.mjs), never
// merged: every anchor here is a V12 engine export or a V12 drawn mesh.
//
// Written RED first: src/render/ohv-cam.js does not exist at the commit this
// file lands at, so every law below fails for the same honest reason - the
// part it measures is not drawn.
//
// The x-slice decision (measured over ohvLobeAzimuth at this head, recorded per
// owner standing instruction): the bank-pair lobes of one station stand 30 to
// 176 cam degrees apart depending on the event pair, and the half-duration is
// 60 cam degrees, so no two beyond-base spans of a station are disjoint unless
// every lobe gets its own x slice. Four slices per station, w/2 = 1.3 cm wide,
// intake pair aft of the station centre and exhaust pair fore (the 2N-2 group
// comment's pair order), L before R within each pair - no law constrains the
// L/R order and this records that it is a free choice.
//
// What this file does NOT gate, and says so: the crank-to-cam chain, sprocket
// and capture hardware (2N-4c2), the lifter gallery and its feed (2N-4d), and
// the cam's end-play faces - the retainer covers assembly (law 3), axial
// location against a thrust face arrives with the drive that loads it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SPEC, wrap360 } from '../src/engine/spec.js';
import { eventDuration } from '../src/engine/timing.js';
import {
  ohvCamAxis, ohvCamStack, ohvCamJournals, ohvCamLiftCm, ohvLobeProfileRadius,
  lifterAzimuth, ohvPushrods, ohvLift, ohvLobeAzimuth,
} from '../src/engine/ohv.js';

const LAW = 'OHV-CAM-V12';
const DEG = Math.PI / 180;
const FACET = 0.006; // the polygon step the turned parts present (2N-4b suite idiom)
const CAM = () => import('../src/render/ohv-cam.js');
const HOUSING = () => import('../src/render/ohv-block.js');
const VT = () => import('../src/render/valvetrain.js');
const fakeMats = new Proxy({}, { get: (_t, name) => ({ name: String(name) }) });
const st = ohvCamStack();

async function buildCam() {
  const m = await CAM();
  const built = m.createOhvCam(fakeMats);
  built.group.updateMatrixWorld(true, true);
  return built;
}
function meshes(root, pick) {
  const out = [];
  root.traverse((o) => { if (o.isMesh && pick(o)) out.push(o); });
  return out;
}
/** Vertices of a mesh in world space, as THREE.Vector3. */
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
/** radius off the cam axis and azimuth (src/engine/drive.js convention atan2(y,z)). */
const offAxis = (p) => ({ x: p.x, r: Math.hypot(p.y - ohvCamAxis().y, p.z - ohvCamAxis().z), az: wrap360(Math.atan2(p.y - ohvCamAxis().y, p.z - ohvCamAxis().z) / DEG) });
const azOff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

test(`${LAW}: the switch builds exactly one central cam on the published axis, and leaves the DOHC build alone`, async () => {
  const built = await buildCam();
  assert.equal(built.group.name, 'ohv-cam', `the group is named "${built.group.name}"`);
  assert.equal(typeof built.update, 'function', 'the cam must carry its own crank-clock update, the valvetrain idiom');
  const journals = meshes(built.group, (o) => o.userData.kind === 'journal');
  const lobes = meshes(built.group, (o) => o.userData.kind === 'lobe');
  assert.equal(journals.length, 7, `${journals.length} journals drawn, not the seven ohvCamJournals rows`);
  assert.equal(lobes.length, 24, `${lobes.length} lobes drawn, not one per cylinder-valve (12 x 2)`);
  const ids = [...journals, ...lobes].map((m) => m.userData.id);
  assert.equal(new Set(ids).size, 31, 'ids must be unique');
  for (const m of [...journals, ...lobes]) {
    assert.ok(m.name === m.userData.id, `${m.userData.id}: mesh.name is the inspectable key (2N-4a lesson)`);
    assert.ok(typeof m.userData.materialName === 'string' && m.userData.materialName.length > 0, `${m.userData.id}: material named`);
  }
  // on the published axis: every journal vertex keeps st.journalR off ohvCamAxis
  for (const m of journals) {
    for (const p of worldVerts(m)) {
      const { r } = offAxis(p);
      assert.ok(r <= st.journalR + FACET, `${m.userData.id}: vertex ${r.toFixed(4)} cm off the cam axis, past the ground journal ${st.journalR.toFixed(4)}`);
    }
  }
  // the DOHC build: its own four cams, and nothing named for the OHV variant
  const vt = (await VT()).createValvetrain(fakeMats);
  vt.group.updateMatrixWorld(true, true);
  assert.equal(meshes(vt.group, (o) => /cam-OHV/.test(o.name)).length, 0, 'the DOHC build grew an OHV cam mesh');
  let dohcCams = 0;
  vt.group.traverse((o) => { if (o.isGroup && /^cam-(L|R)-(intake|exhaust)$/.test(o.name)) dohcCams += 1; });
  assert.equal(dohcCams, 4, 'the DOHC build lost a camshaft');
});

test(`${LAW}: every drawn journal stands in its drawn ring at exactly the published film`, async () => {
  const built = await buildCam();
  const hous = (await HOUSING()).createOhvHousing(fakeMats);
  hous.updateMatrixWorld(true, true);
  const { journals } = ohvCamJournals();
  const drawn = meshes(built.group, (o) => o.userData.kind === 'journal');
  assert.equal(drawn.length, journals.length, 'journal count disagrees with the published rows');
  for (const [i, row] of journals.entries()) {
    const jm = drawn.find((m) => m.userData.id === row.name);
    assert.ok(jm, `no drawn journal carries the published row name ${row.name}`);
    const vs = worldVerts(jm).map(offAxis);
    const rMax = Math.max(...vs.map((q) => q.r));
    assert.ok(Math.abs(rMax - st.journalR) <= FACET, `${row.name}: outer face ${rMax.toFixed(4)} cm, ground journal is ${st.journalR.toFixed(4)}`);
    const x0 = Math.min(...worldVerts(jm).map((p) => p.x));
    const x1 = Math.max(...worldVerts(jm).map((p) => p.x));
    assert.ok(Math.abs(x0 - row.x0) < 1e-6 && Math.abs(x1 - row.x1) < 1e-6, `${row.name}: spans x ${x0.toFixed(4)}..${x1.toFixed(4)}, the published window is ${row.x0.toFixed(4)}..${row.x1.toFixed(4)}`);
    // its ring: same window, inner face is the bore this journal turns in
    const ring = meshes(hous, (o) => o.name === `ohv-cam-ring-${i + 1}`)[0];
    assert.ok(ring, `housing has no ring ${i + 1} for ${row.name}`);
    const rv = worldVerts(ring).map(offAxis);
    const rIn = Math.min(...rv.map((q) => q.r));
    assert.ok(Math.abs(rIn - st.ringId) < 1e-6, `ring ${i + 1} bore ${rIn.toFixed(4)} cm, published ring id is ${st.ringId.toFixed(4)}`);
    const film = rIn - rMax;
    assert.ok(Math.abs(film - (st.ringId - st.journalR)) < FACET, `${row.name}: rides ${film.toFixed(4)} cm of film, the published grind stack gives ${(st.ringId - st.journalR).toFixed(4)}`);
    assert.ok(film > 0, `${row.name}: a journal cannot be bigger than the bore it turns in`);
  }
});

test(`${LAW}: the cam is insertable through its own retainer opening: its widest outline is the turned journal, and no ring bore is smaller than a lobe nose`, async () => {
  const built = await buildCam();
  const hous = (await HOUSING()).createOhvHousing(fakeMats);
  hous.updateMatrixWorld(true, true);
  let widest = 0;
  for (const m of meshes(built.group, (o) => true)) {
    for (const p of worldVerts(m)) widest = Math.max(widest, offAxis(p).r);
  }
  assert.ok(Math.abs(widest - st.journalR) <= FACET,
    `the cam's widest outline is ${widest.toFixed(4)} cm; the A1-G7 reading grinds the journal to the widest thing the cam presents (${st.journalR.toFixed(4)}), or insertion through the retainer fails`);
  assert.ok(st.journalR > st.nose, `journal ${st.journalR} must clear the nose ${st.nose} - the whole point of the grind reading`);
  for (const m of meshes(hous, (o) => /^ohv-cam-(ring|retainer)/.test(o.name))) {
    const rIn = Math.min(...worldVerts(m).map((p) => offAxis(p).r));
    assert.ok(rIn >= st.nose, `${m.name}: bore ${rIn.toFixed(4)} cm is smaller than the lobe nose ${st.nose.toFixed(4)} - a nose cannot be assembled past it (no load-bearing bore under a nose)`);
  }
});

test(`${LAW}: 24 lobes stand in the published groups, ground to the machined profile with base circle, ramps, flanks and nose`, async () => {
  const built = await buildCam();
  const lobes = meshes(built.group, (o) => o.userData.kind === 'lobe');
  const lines = ohvPushrods();
  const { groups } = ohvCamJournals();
  const w = SPEC.head.camLobeWidth;
  assert.equal(lobes.length, SPEC.cylinders.length * 2);
  for (const m of lobes) {
    const { cyl, valve, bank } = m.userData;
    assert.ok(['intake', 'exhaust'].includes(valve), `${m.userData.id}: bad valve side`);
    const line = lines.find((l) => l.cyl === cyl && l.valve === valve && l.bank === bank);
    assert.ok(line, `${m.userData.id}: no published rod line for cyl ${cyl} ${valve}`);
    const vs = worldVerts(m).map(offAxis);
    const x0 = Math.min(...vs.map((q) => q.x)), x1 = Math.max(...vs.map((q) => q.x));
    const grp = groups.find((g) => Math.abs((x0 + x1) / 2 - g.centre) < g.x1 - g.x0);
    assert.ok(grp, `${m.userData.id}: lobe centre ${(x0 + x1) / 2} outside every published group`);
    assert.ok(x1 - x0 <= 2 * w + FACET && x0 >= grp.x0 - FACET && x1 <= grp.x1 + FACET,
      `${m.userData.id}: spans x ${x0.toFixed(3)}..${x1.toFixed(3)}, wider or outside the group ${grp.x0.toFixed(3)}..${grp.x1.toFixed(3)}`);
    // the pair order: intake aft, exhaust fore of the station centre (ohv.js 2N-2 comment)
    const mid = (x0 + x1) / 2;
    if (valve === 'intake') assert.ok(mid <= grp.centre + FACET, `${m.userData.id}: intake lobe forward of the station centre`);
    else assert.ok(mid >= grp.centre - FACET, `${m.userData.id}: exhaust lobe aft of the station centre`);
    // the ground OUTLINE: at every sampled azimuth off the nose, the outermost
    // drawn metal equals the contact-law profile (hub metal under the base
    // circle is the grinder's shaft core and not the outline), and the outline
    // actually presents its base circle, ramps, flanks and nose
    const nose = m.userData.noseAzDeg;
    assert.ok(Number.isFinite(nose), `${m.userData.id}: must publish noseAzDeg (pose at crank 0)`);
    const base = SPEC.head.camBaseRadius;
    for (const q of vs) {
      if (q.r > base + 0.001) {
        const d = azOff(q.az, nose);
        assert.ok(q.r <= ohvLobeProfileRadius(valve, d) + FACET,
          `${m.userData.id}: metal ${q.r.toFixed(4)} cm at ${d.toFixed(2)} deg off the nose rises past the grind law ${ohvLobeProfileRadius(valve, d).toFixed(4)}`);
      }
      assert.ok(q.r <= st.nose + FACET, `${m.userData.id}: vertex past the ground nose radius ${st.nose.toFixed(4)}`);
    }
    const halfDur = eventDuration(valve) / 4; // cam degrees: crank duration / 2 / 2
    const env = (d) => {
      const target = wrap360(nose + d);
      const band = vs.filter((q) => azOff(q.az, target) <= 0.5);
      return band.length ? Math.max(...band.map((q) => q.r)) : -1;
    };
    for (const d of [0, halfDur * 0.6, halfDur * 0.9, halfDur]) {
      const want = ohvLobeProfileRadius(valve, d);
      const got = env(d);
      assert.ok(Math.abs(got - want) <= FACET + 0.004,
        `${m.userData.id}: outline reads ${got.toFixed(4)} cm at ${d.toFixed(2)} cam deg off the nose; the grind gives ${want.toFixed(4)} (base ${base}, nose ${st.nose.toFixed(4)}, half-duration ${halfDur.toFixed(1)} cam deg)`);
    }
  }
});

test(`${LAW}: every nose stands on its own lifter axis at exactly that valve's measured max lift, at half crank speed`, async () => {
  const built = await buildCam();
  for (const cyl of SPEC.cylinders) {
    for (const valve of ['intake', 'exhaust']) {
      // measure this cylinder's own event rather than borrowing an eventMid
      let peak = { th: -1, lift: -1 };
      for (let th = 0; th < 720; th += 1) {
        const l = ohvLift(cyl, valve, th);
        if (l > peak.lift) peak = { th, lift: l };
      }
      assert.ok(peak.lift > 0.3, `cyl${cyl.num} ${valve}: published peak ${peak.lift.toFixed(3)} - the probe cannot see a real event`);
      assert.ok(Math.abs(peak.lift - ohvCamLiftCm()) < 1e-9, `cyl${cyl.num} ${valve}: peak ${peak.lift.toFixed(4)} disagrees with the published cam lift ${ohvCamLiftCm().toFixed(4)}`);
      built.update(peak.th);
      built.group.updateMatrixWorld(true, true);
      const lobe = meshes(built.group, (o) => o.userData.kind === 'lobe'
        && o.userData.cyl === cyl.num && o.userData.valve === valve)[0];
      assert.ok(lobe, `no lobe for cyl${cyl.num} ${valve}`);
      const noseV = worldVerts(lobe).reduce((a, p) => (Math.hypot(p.y - ohvCamAxis().y, p.z - ohvCamAxis().z) > Math.hypot(a.y - ohvCamAxis().y, a.z - ohvCamAxis().z) ? p : a));
      const nAz = wrap360(Math.atan2(noseV.y - ohvCamAxis().y, noseV.z - ohvCamAxis().z) / DEG);
      // polarDir(azDeg) = [0, sin, cos], so the published lifter azimuth IS the
      // atan2(y, z) world azimuth convention this file reads noses in.
      const lAz = wrap360(lifterAzimuth(cyl.bank, valve));
      assert.ok(azOff(nAz, lAz) < 0.5,
        `cyl${cyl.num} ${valve}: at its own max lift the nose stands ${azOff(nAz, lAz).toFixed(2)} deg off the lifter axis - the lobe is timed wrong or the profile is asymmetric`);
    }
  }
});

test(`${LAW}: the central cam turns at exactly half crank speed in the crank's own sense and stays on its axis through the 720 deg cycle`, async () => {
  const built = await buildCam();
  const axisBefore = [built.group.position.y, built.group.position.z];
  const noseAt = (cylObj, valve, th) => {
    built.update(th);
    built.group.updateMatrixWorld(true, true);
    const lobe = meshes(built.group, (o) => o.userData.kind === 'lobe'
      && o.userData.cyl === cylObj.num && o.userData.valve === valve)[0];
    const nv = worldVerts(lobe).reduce((a, p) => (Math.hypot(p.y - ohvCamAxis().y, p.z - ohvCamAxis().z) > Math.hypot(a.y - ohvCamAxis().y, a.z - ohvCamAxis().z) ? p : a));
    return wrap360(Math.atan2(nv.y - ohvCamAxis().y, nv.z - ohvCamAxis().z) / DEG);
  };
  // half speed AND sense AND phase all follow from one published law: the nose
  // stands at ohvLobeAzimuth(cyl, valve, theta), which is camAzimuth(bank,
  // theta) - a half-crank-sense clock - plus the baked index angle.
  let worst = 0;
  for (const cyl of [SPEC.cylinders[0], SPEC.cylinders[6]]) {
    for (const valve of ['intake', 'exhaust']) {
      for (const th of [0, 30, 90, 180, 359, 360, 541, 719]) {
        const err = azOff(noseAt(cyl, valve, th), ohvLobeAzimuth(cyl, valve, th));
        worst = Math.max(worst, err);
        assert.ok(err < 1e-6, `cyl${cyl.num} ${valve} at crank ${th}: nose ${err.toFixed(6)} deg off the published lobe azimuth - not half crank speed in the crank's sense`);
      }
    }
  }
  assert.ok(Math.abs(built.group.position.y - axisBefore[0]) < 1e-9 && Math.abs(built.group.position.z - axisBefore[1]) < 1e-9,
    'the cam walked off its axis');
  console.log(`${LAW} clock: 8 poses x 4 lobes follow ohvLobeAzimuth over the 720 deg cycle, worst nose error ${worst.toExponential(2)} deg`);
});

test(`${LAW}: no two lobes share x metal at the same azimuth, and the swept outline keeps inside every ring bore`, async () => {
  const built = await buildCam();
  const hous = (await HOUSING()).createOhvHousing(fakeMats);
  hous.updateMatrixWorld(true, true);
  const lobes = meshes(built.group, (o) => o.userData.kind === 'lobe');
  // measured contract (tmp probe over ohvLobeAzimuth at this head): bank-pair
  // noses of one station stand 30..176 deg apart depending on the event pair,
  // so they may NOT share an x slice; the half-duration is 60 cam degrees, so
  // any two lobes closer than 120 deg in nose azimuth must not share x metal.
  const halfDur = eventDuration('intake') / 4;
  const span = lobes.map((m) => {
    const vs = worldVerts(m);
    return { id: m.userData.id, nose: m.userData.noseAzDeg,
      x0: Math.min(...vs.map((p) => p.x)), x1: Math.max(...vs.map((p) => p.x)) };
  });
  for (let i = 0; i < span.length; i += 1) {
    for (let j = i + 1; j < span.length; j += 1) {
      const a = span[i], b = span[j];
      const xOver = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      if (xOver > FACET) {
        assert.ok(azOff(a.nose, b.nose) >= 2 * halfDur - 1e-9,
          `${a.id} and ${b.id} share ${(xOver * 100).toFixed(1)} mm of x window with noses only ${azOff(a.nose, b.nose).toFixed(1)} cam deg apart - their beyond-base metal interpenetrates (each half-duration is ${halfDur} cam deg)`);
      }
    }
  }
  // four lobes to a station, so four distinct x slices per group (measured
  // slice decision: w/2 per lobe, intake pair aft, exhaust pair fore)
  for (const grp of ohvCamJournals().groups) {
    const inGrp = span.filter((s) => Math.abs((s.x0 + s.x1) / 2 - grp.centre) < 2 * SPEC.head.camLobeWidth);
    assert.equal(inGrp.length, 4, `group at ${grp.centre} carries ${inGrp.length} lobes, not the four cylinder-valve lobes of a V12 station`);
    assert.equal(new Set(inGrp.map((s) => ((s.x0 + s.x1) / 2).toFixed(3))).size, 4, `group at ${grp.centre} re-uses an x slice`);
  }
  // swept outline off the rings: no lobe metal inside a journal window at a
  // radius the ring bore would not pass (nose < ring bore is the A1-G7 pair)
  const { journals } = ohvCamJournals();
  for (const row of journals) {
    for (const m of lobes) {
      for (const p of worldVerts(m)) {
        if (p.x < row.x0 || p.x > row.x1) continue;
        assert.ok(offAxis(p).r < st.ringId, `${m.userData.id}: metal ${offAxis(p).r.toFixed(4)} cm inside ring ${row.name}'s bore ${st.ringId.toFixed(4)} - a lobe cannot pass its own ring`);
      }
    }
  }
  assert.ok(st.nose < st.ringId, `nose ${st.nose} vs ring bore ${st.ringId}: the swept outline must fit past the rings`);
});
