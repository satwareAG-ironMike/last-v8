// test/ohv-oil.test.mjs - slice 2N-4d (issue #8 items 2/5, V12 form): the OHV
// variant's own oil. The published centreline gallery cannot live in this
// variant: it stands 0.100 cm off the cam axis, inside the 2.60 tunnel bore,
// and the boss-skin-clear stand on that height leaves only 0.194 cm of iron to
// the drum OD - under the 0.60 the A1-G10 row makes every bored way keep. The
// two facts solve together at one stand: mid-band radius 10.50 keeps both
// published walls, and the distance equation about the cam axis fixes the
// centre at (|y| 3.706, z -9.824), 3.750 off the cam axis at azimuth 81.17
// deg. The measurement records for those numbers are cited by the 2N-4d RED
// commit. This file is the contract that stand and its feeds must satisfy -
// the A2-G2 clause "oil paths to the OHV lifter gallery", measured against the
// same casting and the same drawn stand iron the DOHC build clamps.
//
// The skirt/stand half is measured too: 192 vertices of the drawn clamp-bolt
// line stand inside the boss skin, closest at r 2.8763 off the cam axis, so
// the variant machines relief windows into the skin at the clamp stations.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const LAW = 'OHV-OIL';
const D = async () => import('../src/engine/drive.js');
const SPEC = (await import('../src/engine/spec.js')).SPEC;
const { ID, OD } = await import('../src/engine/spec.js');
const O = await import('../src/engine/oil.js');
const OH = await import('../src/engine/ohv.js');

const bigEnd = SPEC.crank.radius + SPEC.rod.bigEndRadius; // 7.1, the 2N-2 binding circle
const camAx = () => OH.ohvCamAxis();
const azOf = (y, z) => ((Math.atan2(y, z - camAx().z) * 180) / Math.PI + 360) % 360;
const proxyMaterials = () => new Proxy({}, { get: (_t, n) => ({ name: String(n) }) });

test(`${LAW}: the wall gallery stands where two published walls hold - mid of the band, clear of the boss skin, derived not typed`, async () => {
  assert.ok(SPEC.oil.ohv, 'SPEC.oil.ohv is not published: no skin wall, no relief cut and no feed stand-off exist for this variant');
  const st = OH.ohvCamStack();
  const g = OH.ohvGalleryStand();
  assert.equal(g.r, (ID + OD) / 2, `the gallery must ride the mid of the ${ID}..${OD} casting wall band - the A1-G10 row pins it there and demands ${SPEC.oil.galleryWallMin} cm of wall to each face`);
  for (const [face, left] of [['the drum OD', OD - (g.r + SPEC.oil.galleryDrill)], ['the crankcase ID', g.r - SPEC.oil.galleryDrill - ID]])
    assert.ok(left >= SPEC.oil.galleryWallMin - 1e-9, `the ${SPEC.oil.galleryDrill} wall gallery leaves ${left.toFixed(4)} cm to ${face}, under the published ${SPEC.oil.galleryWallMin}`);
  const dist = Math.hypot(g.y, g.z - camAx().z);
  assert.ok(dist >= st.skinEnv + SPEC.oil.galleryDrill + SPEC.oil.ohv.skinWallCm - 1e-9, `the gallery centre stands ${dist.toFixed(4)} off the cam axis, inside the boss skin ${st.skinEnv} plus the ${SPEC.oil.galleryDrill} drilling plus the published ${SPEC.oil.ohv.skinWallCm} skin wall - the 2N-3c slide grows this distance along the band, it never takes it under the floor`);
  // The third wall the 2N-3c slide solves for: the followers' travel envelope
  // leans toward this band, so the gallery surface keeps the published
  // galleryFollowerAirCm from every travel band of both rows - measured here
  // from the published rows, not trusted back to the solver that used it.
  {
    const F = SPEC.variants.ohv.follower;
    const base = SPEC.head.camBaseRadius;
    const top = base + SPEC.valves.maxLift / SPEC.variants.ohv.rockerRatio;
    for (const valve of ['intake', 'exhaust']) {
      const az = (OH.lifterAzimuth('R', valve) * Math.PI) / 180;
      const u = { y: Math.sin(az), z: Math.cos(az) };
      const o = OH.ohvFollowerLine('R', valve).origin;
      for (const sFace of [base, top]) {
        for (const b of [
          { lo: sFace, hi: sFace + F.flangeH, r: F.bodyR },
          { lo: sFace + F.flangeH, hi: sFace + F.bodyHeight, r: F.skirtR },
        ]) {
          const g0 = { y: g.y - o.y, z: g.z - o.z };
          const gs = g0.y * u.y + g0.z * u.z;
          const gp = Math.abs(g0.y * u.z - g0.z * u.y);
          const sCl = Math.min(Math.max(gs, b.lo), b.hi);
          const air = Math.hypot(gs - sCl, gp) - SPEC.oil.galleryDrill - b.r;
          assert.ok(air >= SPEC.oil.ohv.galleryFollowerAirCm - 1e-9, `the slid gallery leaves only ${air.toFixed(4)} cm of air off the ${valve} bucket travel band [${b.lo.toFixed(2)}..${b.hi.toFixed(2)} r ${b.r}], under the published ${SPEC.oil.ohv.galleryFollowerAirCm} - the slide stopped too early`);
        }
      }
    }
  }
  assert.equal(g.yL, -g.yR, 'the two wall galleries must mirror about the V bisector');
  assert.ok(g.r - SPEC.oil.galleryDrill >= bigEnd, `the gallery's inboard face stands ${g.r - SPEC.oil.galleryDrill} off the crank axis, inside the ${bigEnd} rod big-end circle it would be bored through`);
  console.log(`${LAW} gallery: centre (|y| ${g.y.toFixed(3)}, z ${g.z.toFixed(3)}), r ${g.r.toFixed(2)} mid of ${ID}..${OD}, ${dist.toFixed(3)} off the cam axis at azimuth ${Math.abs(azOf(g.y, g.z)).toFixed(2)} deg; walls ${(OD - g.r - SPEC.oil.galleryDrill).toFixed(3)}/${(g.r - SPEC.oil.galleryDrill - ID).toFixed(3)}, skin wall ${(dist - st.skinEnv - SPEC.oil.galleryDrill).toFixed(3)}, big-end room ${(g.r - SPEC.oil.galleryDrill - bigEnd).toFixed(3)}`);
});

const worstClear = (m) => {
  let w = Infinity;
  for (const r of m.ohvRisers) for (let t = 0; t <= 1.0001; t += 0.01) {
    const p = r.path[0].map((v, i) => v + (r.path[1][i] - v) * t);
    w = Math.min(w, Math.hypot(p[1], p[2] - camAx().z) - r.drillR);
  }
  return w.toFixed(3);
};

test(`${LAW}: the pump reaches both wall galleries by two risers that never touch the boss skin`, async () => {
  const m = O.oilModel();
  assert.ok(m.ohvRisers && m.ohvGalleries, 'the oil network publishes no OHV risers or wall galleries');
  assert.equal(m.ohvRisers.length, 2, `two wall galleries need their own riser each, the model publishes ${m.ohvRisers.length}`);
  const st = OH.ohvCamStack();
  const g = OH.ohvGalleryStand();
  for (const r of m.ohvRisers) {
    assert.equal(r.from, m.pickup.id, `${r.id} must run back to the pump's pickup, not hang off the centreline gallery this variant cannot bore`);
    assert.equal(r.path[0][0], SPEC.oil.pickupX, `${r.id} leaves the pump at its own x ${SPEC.oil.pickupX}`);
    const end = r.path[r.path.length - 1];
    assert.ok(Math.abs(Math.abs(end[1]) - g.y) < 1e-9 && Math.abs(end[2] - g.z) < 1e-9, `${r.id} ends at (${end[1]}, ${end[2]}), not on the gallery centre (|y| ${g.y.toFixed(3)}, z ${g.z.toFixed(3)}): the riser feeds nothing`);
    let worst = Infinity;
    for (let g = 0; g + 1 < r.path.length; g++)
      for (let t = 0; t <= 1.0001; t += 0.01) {
        const p = r.path[g].map((v, i) => v + (r.path[g + 1][i] - v) * t);
        worst = Math.min(worst, Math.hypot(p[1], p[2] - camAx().z) - r.drillR);
      }
    assert.ok(worst >= st.skinEnv, `${r.id} cuts the boss skin: its legs stand ${worst.toFixed(3)} off the cam axis at closest approach against the ${st.skinEnv} skin envelope`);
  }
  console.log(`${LAW} risers: 2 chords from the pump at x ${SPEC.oil.pickupX} to the wall galleries, closest approach ${worstClear(m)} off the cam axis against the ${st.skinEnv} skin`);
});

test(`${LAW}: both wall galleries run the published span and every way of the variant network feeds from them`, async () => {
  const m = O.oilModel();
  const g = OH.ohvGalleryStand();
  assert.equal(m.ohvGalleries.length, 2, 'the variant bores its gallery into both drum side walls');
  for (const gal of m.ohvGalleries) {
    assert.equal(gal.drillR, SPEC.oil.galleryDrill, `${gal.id} must carry the published gallery drilling, not a thinner promise`);
    assert.equal(gal.from, `oil-ohv-riser-${gal.id.slice(-1)}`, `${gal.id} is fed by its own riser`);
    const [a, b] = gal.path;
    assert.ok(Math.abs(a[1] - b[1]) < 1e-9 && Math.abs(a[2] - b[2]) < 1e-9, `${gal.id} must run straight along x at its stand`);
    assert.ok(Math.abs(Math.abs(a[1]) - g.y) < 1e-9 && Math.abs(a[2] - g.z) < 1e-9, `${gal.id} stands off the solved centre`);
    assert.ok(Math.abs(a[0]) <= SPEC.oil.galleryHalfX + 1e-9 && Math.abs(b[0]) >= SPEC.oil.galleryHalfX - 1e-9, `${gal.id} must run the published +-${SPEC.oil.galleryHalfX} span`);
  }
  const jn = OH.ohvCamJournals();
  for (const j of jn.journals) assert.ok(Math.abs(j.centre) <= SPEC.oil.galleryHalfX, `journal ${j.name} at x ${j.centre} stands outside the gallery span`);
  for (const rod of OH.ohvPushrods()) assert.ok(Math.abs(rod.x) <= SPEC.oil.galleryHalfX, `lifter bore at x ${rod.x} stands outside the gallery span`);
  console.log(`${LAW} spans: 2 galleries along +-${SPEC.oil.galleryHalfX}, covering all ${jn.journals.length} journals and ${OH.ohvPushrods().length} lifter bores`);
});

test(`${LAW}: every cam journal stands fed from the wall band - seven feeds along the gallery azimuth line, breaking the ring bore face`, async () => {
  const m = O.oilModel();
  const st = OH.ohvCamStack();
  const g = OH.ohvGalleryStand();
  const jn = OH.ohvCamJournals();
  assert.equal(m.ohvCamFeeds.length, jn.journals.length, `${m.ohvCamFeeds.length} journal feeds for ${jn.journals.length} journals`);
  for (let i = 0; i < m.ohvCamFeeds.length; i++) {
    const f = m.ohvCamFeeds[i];
    const j = jn.journals[i];
    assert.equal(f.drillR, SPEC.oil.feedDrill, `${f.id} is bored at the published feed drilling`);
    assert.match(f.from, /^oil-ohv-gallery-[LR]$/, `${f.id} must feed from a wall gallery`);
    const s = f.from.endsWith('R') ? 1 : -1;
    if (i > 0) assert.notEqual(s, m.ohvCamFeeds[i - 1].from.endsWith('R') ? 1 : -1, `${j.name}: successive journals must alternate the two walls - a chain hung all on one gallery drills one wall full of crossings`);
    assert.ok(Math.abs(f.path[0][0] - j.centre) < 1e-9, `${f.id} starts at its journal's x ${j.centre}, not ${f.path[0][0]}`);
    assert.ok(Math.abs(f.path[0][1] - s * g.y) < 1e-9 && Math.abs(f.path[0][2] - g.z) < 1e-9, `${f.id} must leave the gallery centreline (|y| ${g.y.toFixed(3)}, z ${g.z.toFixed(3)})`);
    const end = f.path[f.path.length - 1];
    const endR = Math.hypot(end[1], end[2] - camAx().z);
    assert.ok(Math.abs(endR - (st.tunnelBore + SPEC.oil.feedDrill)) < 1e-9, `${f.id} caps ${endR.toFixed(4)} off the cam axis; its ${SPEC.oil.feedDrill} drilling must just break the ${st.tunnelBore} ring bore face, so the cap centre stands at ${(st.tunnelBore + SPEC.oil.feedDrill).toFixed(4)}`);
    assert.ok(Math.abs(azOf(end[1], end[2]) - azOf(s * g.y, g.z)) < 1e-6, `${f.id} arrives at azimuth ${azOf(end[1], end[2]).toFixed(3)} instead of straight at its gallery (${azOf(s * g.y, g.z).toFixed(3)} deg) - a feed bored off the azimuth line misses the shell's oil band`);
  }

  console.log(`${LAW} journal feeds: ${m.ohvCamFeeds.length} alternating side feeds, each on its gallery's azimuth line, caps breaking the ${st.tunnelBore} ring face at r ${(st.tunnelBore + SPEC.oil.feedDrill).toFixed(2)}`);
});

test(`${LAW}: all 24 lifter bores are fed from their own bank's wall gallery, perpendicular to the bore, tip half in the land`, async () => {
  const m = O.oilModel();
  const g = OH.ohvGalleryStand();
  const F = SPEC.variants.ohv.follower;
  const rods = OH.ohvPushrods();
  assert.equal(m.ohvLifterFeeds.length, rods.length, `${m.ohvLifterFeeds.length} lifter feeds for ${rods.length} bores`);
  assert.ok(Math.abs(SPEC.oil.ohv.feedStandOffCm - SPEC.cam.bearing.oilHoleR / 2) < 1e-12, 'the lifter feed tip stands the 8M-d half-in stand-off: half the oil-hole drilling inside the bore it feeds');
  let worstPerp = 0;
  for (const f of m.ohvLifterFeeds) {
    const rod = rods.find((r) => f.bore === `lifter-cyl${r.cyl}-${r.valve}`);
    assert.ok(rod, `${f.id} names no published lifter bore`);
    assert.equal(f.drillR, SPEC.oil.feedDrill, `${f.id} is bored at the published feed drilling`);
    const bankSide = rod.bank === 'L' ? -1 : 1;
    assert.equal(f.from, `oil-ohv-gallery-${rod.bank}`, `${f.id} must feed from the ${rod.bank} gallery - across-bank feed spans ${(2 * g.y).toFixed(3)} cm over the boss`);
    const psi = (OH.lifterAzimuth(rod.bank, rod.valve) * Math.PI) / 180;
    const u = { y: Math.sin(psi), z: Math.cos(psi) };
    const [x0, gy, gz] = f.path[0];
    assert.equal(x0, rod.x, `${f.id} runs at its bore's own x`);
    assert.ok(Math.abs(Math.abs(gy) - g.y) < 1e-9 && Math.abs(gz - g.z) < 1e-9, `${f.id} leaves the gallery centre`);
    assert.ok(Math.sign(gy) === bankSide, `${f.id} feeds the ${rod.bank} bores from the opposite wall`);
    const o = OH.ohvFollowerLine(rod.bank, rod.valve).origin; // the 2N-3c standing-off bore axis (world cm)
    const v = { y: gy - o.y, z: gz - o.z };
    const perp = Math.abs(v.y * u.z - v.z * u.y);
    const end = f.path[f.path.length - 1];
    const e = { y: end[1] - o.y, z: end[2] - o.z };
    const axisDist = Math.abs(e.y * u.z - e.z * u.y);
    assert.ok(Math.abs(axisDist - (F.boreR - SPEC.oil.ohv.feedStandOffCm)) < 1e-9, `${f.id} ends ${axisDist.toFixed(4)} off the bore axis: the tip stands ${SPEC.oil.ohv.feedStandOffCm} inside the ${F.boreR} machined bore, so ${(F.boreR - SPEC.oil.ohv.feedStandOffCm).toFixed(4)}`);
    worstPerp = Math.max(worstPerp, perp);
    const dir = { y: e.y - v.y, z: e.z - v.z };
    assert.ok(Math.abs(dir.y * u.y + dir.z * u.z) < 1e-9, `${f.id} is not bored perpendicular to the bore it feeds`);
  }
  console.log(`${LAW} lifter feeds: ${m.ohvLifterFeeds.length} perpendicular feeds off walls standing up to ${worstPerp.toFixed(3)} cm from the bore axes, tips ${SPEC.oil.ohv.feedStandOffCm} inside the ${SPEC.variants.ohv.follower.boreR} bores`);
});

test(`${LAW}: the clamp bolts clear the boss skin - machined relief windows at the clamp stations, full skin and published walls everywhere else`, async () => {
  const mats = proxyMaterials();
  const ohv = (await import('../src/render/ohv-block.js')).createOhvHousing(mats);
  const stand = (await import('../src/render/stand.js')).createStand(mats);
  const standRoot = stand.isObject3D ? stand : stand.group;
  standRoot.updateMatrixWorld(true);
  const st = OH.ohvCamStack();
  const V = SPEC.variants.ohv;
  const Or = SPEC.oil.ohv;
  const ax = { y: 0, z: -V.camBelowCrankCm };
  // The boss is one lathe: vertices sit only at its profile corners, so the
  // relief windows read as vertices at the published floor radius standing at
  // the clamp stations. The drawn clamp iron is measured against that floor:
  // every bolt vertex that today cuts into the skin (192 of them at r down to
  // 2.8763, measured in the 2N-4d stand probe cited by the RED commit) must
  // end at published air off the floor.
  assert.ok(Or && Or.reliefCutCm != null && Or.reliefFloorWallCm != null && Or.reliefAirCm != null,
    'SPEC.oil.ohv publishes no reliefCutCm / reliefFloorWallCm / reliefAirCm: the skirt/stand relief has no published cut');
  const floor = st.skinEnv - Or.reliefCutCm;
  const verts = [];
  let x0 = Infinity; let x1 = -Infinity;
  ohv.traverse((o) => {
    if (!o.isMesh || !/^ohv-cam-boss/.test(o.name)) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      verts.push({ x, r: Math.hypot(pos.getY(i), pos.getZ(i) - ax.z), rc: Math.hypot(pos.getY(i), pos.getZ(i)) });
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    }
  });
  assert.ok(verts.length > 0, 'no drawn boss to measure');
  const relieved = verts.filter((p) => Math.abs(p.r - floor) < 1e-4);
  assert.ok(relieved.length > 0, `the drawn boss carries no vertex at the relief floor ${floor.toFixed(2)} (${Or.reliefCutCm} off the skin) anywhere on its ${x0.toFixed(1)}..${x1.toFixed(1)} span: 192 clamp-bolt vertices still cut into the full skin`);
  for (const p of relieved) {
    assert.ok(SPEC.stand.mountX.some((mx) => Math.abs(p.x - mx) <= SPEC.stand.padHalf + 1e-6), `a relief vertex at x ${p.x.toFixed(2)} stands outside every clamp station - relief off the clamp line is casting lost for nothing`);
  }
  assert.ok(floor >= st.tunnelBore + Or.reliefFloorWallCm - 1e-9, `the published relief floor ${floor.toFixed(2)} leaves only ${(floor - st.tunnelBore).toFixed(2)} cm of wall over the ${st.tunnelBore} tunnel bore, under the published ${Or.reliefFloorWallCm}`);
  // every clamp station carries its window:
  for (const mx of SPEC.stand.mountX) {
    assert.ok(relieved.some((p) => Math.abs(p.x - mx) <= SPEC.stand.padHalf), `clamp station x ${mx} carries no relief window of the ${new Set(relieved.map((p) => p.x.toFixed(2))).size} station(s) drawn`);
  }
  // the drawn stand iron clears the machined floor at its own station:
  let worstAir = Infinity; let hits = 0; let nBolt = 0;
  standRoot.traverse((o) => {
    if (!o.isMesh || !/bolt/i.test(o.name)) return;
    const pos = o.geometry.attributes.position;
    const v = new THREE.Vector3(); const m = new THREE.Matrix4();
    const n = o.isInstancedMesh ? o.count : 1;
    for (let k = 0; k < n; k++) {
      if (o.isInstancedMesh) o.getMatrixAt(k, m); else m.copy(o.matrixWorld);
      m.premultiply(o.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m);
        if (v.x < x0 || v.x > x1) continue;
        const d = Math.hypot(v.y, v.z - ax.z);
        if (d >= st.skinEnv) continue; // iron outside the skin envelope never touched the boss
        nBolt += 1;
        const windowed = relieved.some((p) => Math.abs(p.x - v.x) <= SPEC.stand.padHalf);
        if (!windowed) { hits += 1; worstAir = Math.min(worstAir, d - st.skinEnv); continue; }
        if (d < floor) hits += 1;
        worstAir = Math.min(worstAir, d - floor);
      }
    }
  });
  assert.ok(nBolt > 0, 'no drawn clamp-bolt iron inside the skin envelope to measure');
  assert.equal(hits, 0, `${hits} clamp-bolt vertices stand in iron: at their station the boss still stands full skin, or they cut below the relief floor ${floor.toFixed(2)}, deepest ${worstAir.toFixed(4)} - the clamp line is the skirt/stand relief this rung machines for`);
  assert.ok(worstAir >= Or.reliefAirCm - 1e-6, `the closest clamp iron stands ${worstAir.toFixed(4)} off the relief floor, under the published ${Or.reliefAirCm} relief air`);
  // every boss vertex, relieved or not, keeps the big-end circle and its room:
  let worstBig = Infinity;
  for (const p of verts) worstBig = Math.min(worstBig, p.rc - bigEnd);
  // the published skin margin is 0.350; drawn vertices are float32, so the
  // law measures the same face the 2N-2b row does with the quantisation room
  // the tree's own vertices carry (same idiom as test/ohv.test.mjs:160)
  assert.ok(worstBig >= 0.34, `a drawn boss vertex stands ${worstBig.toFixed(4)} past the ${bigEnd} big-end circle - the 2N-2b clearance law`);
  console.log(`${LAW} relief: ${relieved.length} relieved vertices at r ${(st.skinEnv - Or.reliefCutCm).toFixed(3)} over ${new Set(relieved.map((p) => p.x.toFixed(2))).size} stations of ${SPEC.stand.mountX.length}, clamp air ${worstAir.toFixed(4)} against ${Or.reliefAirCm}, big-end room ${worstBig.toFixed(3)} over all ${verts.length} boss vertices`);
});

// Declared, not hidden (the drawnHoles family precedent): the wall feeds arrive
// at the ring bore face at the solved azimuth; the oil hole THROUGH each press-
// fit ring to the journal it runs is the next cut, same clause style as the
// crank-drilling todo in test/oil.test.mjs.
test(`${LAW}: the press-fit rings carry the oil hole the wall feeds arrive at`, { todo: true }, async () => {
  const mats = proxyMaterials();
  const ohv = (await import('../src/render/ohv-block.js')).createOhvHousing(mats);
  let drilled = 0; let rings = 0;
  ohv.traverse((o) => { if (o.isMesh && /^ohv-cam-ring/.test(o.name)) rings += 1; if (o.isMesh && /oil/.test(o.name)) drilled += 1; });
  const st = OH.ohvCamStack();
  const g = OH.ohvGalleryStand();
  console.log(`${LAW} ring audit: ${rings} press-fit rings drawn, ${drilled} oil-drilled solid(s); the wall feeds stand at azimuth ${Math.abs(azOf(g.y, g.z)).toFixed(2)} deg off the cam line against the ${st.tunnelBore} ring bore - the through-ring hole is declared pending with the drawnHoles family`);
  assert.ok(drilled >= rings, `${drilled} drawn oil drillings for ${rings} rings: a bearing fed to its outer face and not through it is fed by promise`);
});
