// Slice 2N-3c (issue #8 item 2, V12 form): the crank-sweep re-solve of the
// follower lines. The 2N-4a run declared by todo (test/ohv-followers.test.mjs)
// that the bank-azimuth bucket cannot clear the 7.1 cm big-end circle at full
// lift, and the decision record on issue #8 (probes tmp/v12-556-2n3c-lean-sweep.out,
// tmp/v12-557/558) measured the deeper clause: at psi 30 the whole pushrod line
// stands D sin psi = 5.200 cm off the crank axis, so the ROD - not just the
// flange - lives inside the big-end sweep for its middle ten centimetres at
// the shared-pin stations. Pure lean (no gallery outside psi 39.5, the drawn
// flange needing psi >= ~50) and deeper D (pan floor, skin laws) are exhausted;
// the design lands as offset-and-lean bores: a flat-tappet bore need not pass
// over the cam axis - the face plane stays tangent to the lobe for any
// perpendicular offset - and the line's perpendicular from the crank axis
// becomes P = D sin psi + rho.
//
// Laws here, in the tree's own idiom: (1) the exact point law calibrated to
// the 2N-4a drawn audit - a point at support s and inboard radius rho_c of the
// line stands sqrt((P - rho_c)^2 + (s - D cos psi)^2) from the crank axis;
// (2) the DRAWN bucket and pushrod surfaces, re-posed through the whole 720°
// cycle, stay outside the published clearance envelope; (3) the gallery keeps
// its drum band and its wall over the bucket's travel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPEC, polarDir, bankUp, bankOut, ID, OD } from '../src/engine/spec.js';
import { lifterAzimuth, ohvGalleryStand } from '../src/engine/ohv.js';
import * as OHV from '../src/engine/ohv.js';

const LAW = 'OHV-SWEEP';
const V = SPEC.variants.ohv;
const F = V.follower;
const D = V.camBelowCrankCm;
const bigEnd = SPEC.crank.radius + SPEC.rod.bigEndRadius; // 7.1
const DEG = Math.PI / 180;
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const fakeMats = new Proxy({}, { get: (_t, name) => ({ name: String(name) }) });
const followers = await import('../src/render/ohv-followers.js')
  .then((m) => m.createOhvFollowers ?? null)
  .catch(() => null);

const bankFrame = (bank) => {
  const up = bankUp(bank), out = bankOut(bank), cam = OHV.ohvCamAxis();
  return {
    ca: dot3([0, cam.y, cam.z], up),
    co: dot3([0, cam.y, cam.z], out),
    up, out,
  };
};

/** The 2N-3c line: lean psi AND the published perpendicular offset rho. */
const boreLine = (bank, valve) => {
  const f = bankFrame(bank);
  const u = polarDir(lifterAzimuth(bank, valve));
  const d = [dot3(u, f.up), dot3(u, f.out)];
  const n = Math.hypot(d[0], d[1]);
  const dd = [d[0] / n, d[1] / n];
  // the normal that ADDS to the line's perpendicular from the crank axis,
  // P = D sin psi + rho - it stands the bore toward its drum wall, away from
  // the crank line and the coolant valley (measured against the sweep probe)
  const perp = [-dd[1], dd[0]];
  const off = typeof F.boreOffCm === 'number' ? F.boreOffCm : null;
  return {
    psi: lifterAzimuth(bank, valve), off, d: dd,
    p: off === null ? null : [f.ca + off * perp[0], f.co + off * perp[1]],
    f,
  };
};

/** The crank axis point in the bank frame: the cam axis plus D up the world z. */
const crankIn = (f) => {
  const zUp = [dot3([0, 0, 1], f.up), dot3([0, 0, 1], f.out)];
  const cam = OHV.ohvCamAxis();
  const camAbs = [0, cam.y, cam.z];
  const crankAbs = [0, camAbs[1], camAbs[2] + D];
  return [dot3(crankAbs, f.up), dot3(crankAbs, f.out)];
};

test(`${LAW}: every bore line's perpendicular from the crank axis clears the big-end circle plus the pushrod`, () => {
  const missing = [];
  const offenders = [];
  for (const bank of ['L', 'R']) for (const valve of ['intake', 'exhaust']) {
    const L = boreLine(bank, valve);
    if (L.off === null) { missing.push(`${bank}/${valve}: SPEC.variants.ohv.follower.boreOffCm is not published - the line still passes over the cam axis and its pushrod stands only ${(D * Math.sin(30 * DEG)).toFixed(3)} cm off the crank axis (the 2N-3c decision on issue #8: lean alone cannot clear, the bore must stand off)`); continue; }
    const C = crankIn(L.f);
    const P = Math.abs((C[0] - L.p[0]) * L.d[1] - (C[1] - L.p[1]) * L.d[0]);
    const need = bigEnd + F.rodR + 0.25;
    if (P < need) offenders.push(`${bank}/${valve} psi ${L.psi}: perp ${P.toFixed(3)} < ${need} (P = D sin psi + rho, tmp/v12-558-2n3c-offset3.out)`);
  }
  assert.equal(missing.length, 0, missing.join('\n  '));
  assert.equal(offenders.length, 0, offenders.join('\n  '));
});

test(`${LAW}: the contact patch of an offset face stays inside the flange disc`, () => {
  assert.equal(typeof F.boreOffCm, 'number', 'boreOffCm must be published (see law above)');
  const patchRow = typeof F.contactPatchCm === 'number' ? F.contactPatchCm : null;
  assert.ok(patchRow !== null, 'SPEC.variants.ohv.follower.contactPatchCm must publish how much flange radius must remain outside the contact point: the tangent point stands rho off the line centre and a patch over the rim is not a tappet (tmp/v12-558-2n3c-offset3.out patch law)');
  assert.ok(F.boreOffCm + patchRow <= F.bodyR + 1e-9,
    `offset ${F.boreOffCm} + patch ${patchRow} over the flange radius ${F.bodyR}: the lobe would grind past the rim`);
});

test(`${LAW}: the drawn bucket and pushrod surfaces clear the big-end circle through the whole 720deg cycle`, () => {
  if (!followers) assert.ok(false, 'the follower renderer is not importable; the swept law cannot be measured on drawn solids');
  const group = followers(fakeMats);
  const AIR_BUCKET = 0.3, AIR_ROD = 0.2;
  let worstB = { d: Infinity, who: '' };
  let worstR = { d: Infinity, who: '' };
  for (let th = 0; th < 720; th += 15) {
    group.userData.setLift(th);
    for (const m of group.children) {
      if (!m.isMesh || !m.userData || !m.userData.envelopePoints) continue;
      const air = m.userData.kind === 'lifter' ? AIR_BUCKET : m.userData.kind === 'pushrod' ? AIR_ROD : null;
      if (air === null) continue;
      for (const p of m.userData.envelopePoints) {
        const d = Math.hypot(p[1], p[2]); // crank-axis reference
        if (m.userData.kind === 'lifter' && d < worstB.d) worstB = { d, who: `${m.userData.key}@${th}` };
        if (m.userData.kind === 'pushrod' && d < worstR.d) worstR = { d, who: `${m.userData.key}@${th}` };
      }
    }
  }
  console.log(`${LAW} swept audit: bucket ${worstB.d.toFixed(3)} cm ${worstB.who}, pushrod ${worstR.d.toFixed(3)} cm ${worstR.who}, big-end circle ${bigEnd}`);
  assert.ok(worstB.d >= bigEnd + AIR_BUCKET,
    `the drawn bucket sweeps to ${worstB.d.toFixed(3)} cm off the crank axis (${worstB.who}), inside the ${bigEnd} cm big-end circle plus ${AIR_BUCKET} air - the bank-azimuth geometry of 2N-3; the 2N-3c re-solve (lean + offset) owns it`);
  assert.ok(worstR.d >= bigEnd + AIR_ROD,
    `the drawn pushrod sweeps to ${worstR.d.toFixed(3)} cm off the crank axis (${worstR.who}) - the middle of the rod crosses the ${bigEnd} cm big-end circle because the line stands only D sin psi off it; the offset bore line (P = D sin psi + rho) owns it`);
});

test(`${LAW}: the wall gallery keeps the mid of the drum band and the skin wall - the re-solve slides along the band, it does not escape it`, () => {
  const g = ohvGalleryStand();
  const rCrank = Math.hypot(g.y, g.z); // g is published in world cm (crank axis at 0)
  assert.ok(Math.abs(rCrank - (ID + OD) / 2) < 1e-6,
    `the gallery axis stands r ${rCrank.toFixed(3)} about the crank axis, off the mid of the ${ID}..${OD} drum band the A1-G10 row pins it to - 2N-3c slides the stand ALONG the band (its g off the cam axis grows), it does not leave it`);
  const skin = OHV.ohvCamStack().skinEnv;
  assert.ok(Math.hypot(g.y, g.z + D) >= skin + 0.5 + SPEC.oil.ohv.skinWallCm - 1e-9,
    `the gallery stands ${Math.hypot(g.y, g.z + D).toFixed(3)} off the cam axis, under the ${skin} boss skin + drill + ${SPEC.oil.ohv.skinWallCm} wall`);
});
