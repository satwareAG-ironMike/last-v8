// Slice 80 (issue #80): the OHV crown gets the continuous sealing land it owes at
// ohvRockerLayout().machinedTopA - iron added along the inboard flank and along the
// outboard flank, plus fore/aft corner tabs, so the rocker cover's bottom-perimeter
// loop stands on flat land end to end.
//
// Written RED first. Against the branch base (origin/v8 at b823901) with no rim in src/
// - no ohvSealRim export, no seal-rim solid drawn, no SPEC cover.rim block - the static
// import of ohvSealRim below aborts the file: tmp/v8-80-red.out (output-sha256
// d360b60488fdc4002ab3f309dc4f73fbe4d3f60d453cfaf644b846889de1416b), exit 1, tests 1
// pass 0 fail 1.
// tmp/v8-80-loop.mjs -> tmp/v8-80-loop.out (output-sha256
// 44b99d2814d58eda26d04e32050750305ef0fdbcb6ae511c6943b6e107170403) walked the cover's
// wall centre-lines (out -7.1621 / 9.17, fore x 24.66, aft x -22.68 in bank L) over the
// drawn iron at footA 30.8013 on a 0.2 cm grid and counted, per bank: in-run land
// 35/238, out-run land 0/238, fore and aft runs 75/83 with the 8 gaps at out
// 7.8379..9.2379 - the bulkhead flat stops at its 0.30 cm cast fillet and nothing
// else stands out there. Those counts are what clause (2) flips to zero gaps here.
//
// The geometry a law may size on is published planes, not pixels:
//   - cavity faces from ohvCoverLayout(): x -22.5550..24.5350, out -7.0371..9.0450 (bank L);
//   - the cover wall footprint = cavity face +/- SPEC.variants.ohv.cover.wall 0.25;
//   - SPEC.head.railTopA 27.0 (the machined rail the rim foot stands on inboard),
//     ohvPushrods().bandA0 30.25 (the gallery band top the outboard leg starts from),
//     the gallery spine crown out1 = pushrod axis 7.6368 + guide-hub radius 0.85 = 8.4868;
//   - SPEC.head.boltOut 6.3 and the bolt head's own socket recess law from
//     src/render/primitives.js boltGeometry (recess r = hexR * 0.55, hexR = across / 2 /
//     cos 30 deg) - the rim's inboard edge stands at boltOut + cover.rim.toolAir so the
//     hex socket of the inner head-bolt row stays reachable through it;
//   - SPEC.manifold.exMergeX 11, exOutletR 2.7 and SPEC.variants.ohv.exhaust.topA 28.6:
//     the bolt-on exhaust outlet discs (slice 8L-a, issue #46) stand at out 9.45..10.35
//     centred on along 28.6 and CROSS the outboard leg band - the land is sectioned
//     there by drawn iron that exists today, so the rim publishes those two spans per
//     bank as bridges and clause (2) refuses a bridge that names no measured flange iron.
//
// The rim is drawn SHARP (boxInBank fillet 0) so its top face is flat crown at exactly
// machinedTopA; the bulkhead land this head already machines loses its own edges to a
// 0.30 cm cast fillet, and a filleted rim would put tangent points inside the probe
// window. Nothing here moves the cover, its two foot pads or its eight seats, and no
// rocker-shaft support changes, so the #164 continuous-beam model of the shafts is
// untouched. The rim foot stands above the inner head-bolt row's iron (every bolt top
// is at railTopA 27.0 by src/render/heads.js headBoltSpecs, and the rim starts there);
// the counterbore extension and the cover fastener family stay on #80.
import test from 'node:test';
import assert from 'assert/strict';
import * as THREE from 'three';
import { SPEC, bankUp, bankOut } from '../src/engine/spec.js';
import { ohvRockerLayout, ohvCoverLayout, ohvPushrods, ohvSealRim } from '../src/engine/layout.js';
import { createHeads } from '../src/render/heads.js';
import { createManifolds } from '../src/render/manifolds.js';
import { trisOf, raycast } from './support/ray-triangles.mjs';

const LAW = 'OHV-CROWN-LAND';
const banks = ['L', 'R'];
const EPS = 1e-6;
const PLANE = 1e-3; // the house land window: flat crown means |crown - footA| < 1e-3

const mats = () => new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshStandardMaterial({ name: String(k) })) });
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const XHAT = new THREE.Vector3(1, 0, 0);
const box = () => ({ x0: Infinity, x1: -Infinity, along0: Infinity, along1: -Infinity, out0: Infinity, out1: -Infinity });
const eat = (b, f) => {
  b.x0 = Math.min(b.x0, f.x); b.x1 = Math.max(b.x1, f.x);
  b.along0 = Math.min(b.along0, f.along); b.along1 = Math.max(b.along1, f.along);
  b.out0 = Math.min(b.out0, f.out); b.out1 = Math.max(b.out1, f.out);
  return b;
};
const fmt = (b) => `x ${b.x0.toFixed(4)}..${b.x1.toFixed(4)} along ${b.along0.toFixed(4)}..${b.along1.toFixed(4)} out ${b.out0.toFixed(4)}..${b.out1.toFixed(4)}`;
// a drawn solid posed through the bank-frame matrix reads its authored planes at 1e-4 off
const FIT = 1e-4;
const fits = (a, b) =>
  Math.abs(a.x0 - b.x0) <= FIT && Math.abs(a.x1 - b.x1) <= FIT &&
  Math.abs(a.along0 - b.along0) <= FIT && Math.abs(a.along1 - b.along1) <= FIT &&
  Math.abs(a.out0 - b.out0) <= FIT && Math.abs(a.out1 - b.out1) <= FIT;

const headsOf = () => {
  const variant = 'ohv'; // these laws gate the OHV head whatever the tree build says (issue #46)
  const g = createHeads(mats(), variant).group;
  g.updateMatrixWorld(true);
  return g;
};
function frameBoxOf(o, bank) {
  const up = V3(bankUp(bank)), ou = V3(bankOut(bank));
  const b = box();
  let solids = 0;
  o.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh) return;
    m.updateWorldMatrix(true, false);
    const pos = m.geometry.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const w = v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      eat(b, { x: w.x, along: w.dot(up), out: w.dot(ou) });
    }
    solids += 1;
  });
  if (!solids) throw new Error(`frameBoxOf(${o.name}, ${bank}): no drawn mesh under it to measure`);
  return b;
}
const meshesOf = (root, keep, skip) => {
  const out = [];
  const walk = (o, isRoot) => {
    if (!isRoot && skip && skip.test(String(o.name))) return;
    if (o.isMesh && keep.test(String(o.name))) out.push(o);
    for (const kid of o.children) walk(kid, false);
  };
  walk(root, true);
  return out;
};

const rim = ohvSealRim('ohv');
const lay = ohvCoverLayout('ohv', 48);

/**
 * (1) The rim is DERIVED. Every face of every published segment resolves to a plane
 * this tree already publishes - the cavity faces, the wall thickness, the rail top,
 * the gallery band top, the spine crown, the bolt row and the outlet flange - and the
 * bridges are exactly the spans the exhaust outlet discs carve through the leg band.
 */
test(`${LAW}: ohvSealRim() derives the sealing rim from the anchors this head already publishes`, () => {
  const C = SPEC.variants.ohv.cover;
  for (const key of ['lip', 'toolAir', 'shelf', 'tabEmbed', 'bridgeAir'])
    assert.equal(typeof C.rim?.[key], 'number', `SPEC.variants.ohv.cover.rim.${key} is not published: the rim may not carry typed numbers the layout has to re-read`);
  const P = ohvPushrods();
  const RL = ohvRockerLayout();
  const E = SPEC.variants.ohv.exhaust;
  const M = SPEC.manifold;
  const wall = C.wall;
  for (const bank of banks) {
    const cav = lay.banks[bank].cavity;
    const r = rim.banks[bank];
    const axisOut = P.rods.filter((q) => q.bank === bank)[0].out;
    const bossR = P.boreRadius + SPEC.variants.ohv.pushrod.castWall;

    // inboard band: from bulkhead to bulkhead under the cover's inboard wall footprint,
    // standing on the machined rail, its inboard edge clear of the bolt row's socket.
    assert.ok(r.inband, `bank ${bank} rim publishes no inband`);
    assert.ok(Math.abs(r.inband.x0 - (cav.x0 - wall)) < EPS && Math.abs(r.inband.x1 - (cav.x1 + wall)) < EPS,
      `bank ${bank} rim inband x ${r.inband.x0.toFixed(4)}..${r.inband.x1.toFixed(4)} is not the cover wall span ${(cav.x0 - wall).toFixed(4)}..${(cav.x1 + wall).toFixed(4)}`);
    assert.ok(Math.abs(r.inband.out0 - (cav.out0 - wall - C.rim.lip)) < EPS,
      `bank ${bank} rim inband out0 ${r.inband.out0.toFixed(4)} is not the cover outer face ${(cav.out0 - wall).toFixed(4)} less the published lip ${C.rim.lip}`);
    assert.ok(Math.abs(Math.abs(r.inband.out1) - (SPEC.head.boltOut + C.rim.toolAir)) < EPS,
      `bank ${bank} rim inband out1 ${r.inband.out1.toFixed(4)} does not stand at bolt row ${SPEC.head.boltOut} + tool air ${C.rim.toolAir}`);
    assert.ok(r.inband.out0 <= cav.out0 - wall + EPS && r.inband.out1 >= cav.out0 - EPS,
      `bank ${bank} rim inband ${fmt(r.inband)} does not carry the cover wall footprint out ${cav.out0 - wall}..${cav.out0}`);
    assert.ok(Math.abs(r.inband.along0 - SPEC.head.railTopA) < EPS && Math.abs(r.inband.along1 - RL.machinedTopA) < EPS,
      `bank ${bank} rim inband along ${r.inband.along0.toFixed(4)}..${r.inband.along1.toFixed(4)} is not rail top ${SPEC.head.railTopA} to machinedTopA ${RL.machinedTopA.toFixed(4)}`);

    // outboard leg: spine crown face out to past the cover's outboard wall, from the
    // gallery band top to the land plane.
    assert.ok(r.leg, `bank ${bank} rim publishes no leg`);
    assert.ok(Math.abs(r.leg.out0 - (axisOut + bossR)) < EPS,
      `bank ${bank} rim leg out0 ${r.leg.out0.toFixed(4)} is not the gallery spine crown face ${axisOut.toFixed(4)} + ${bossR.toFixed(4)}: the leg butts that face and may not stand further in - the swept lever clearance of the spine is law already`);
    assert.ok(Math.abs(r.leg.out1 - (cav.out1 + wall + C.rim.shelf)) < EPS,
      `bank ${bank} rim leg out1 ${r.leg.out1.toFixed(4)} is not the cover outer face ${(cav.out1 + wall).toFixed(4)} plus shelf ${C.rim.shelf}`);
    assert.ok(Math.abs(r.leg.along0 - P.bandA0) < EPS && Math.abs(r.leg.along1 - RL.machinedTopA) < EPS,
      `bank ${bank} rim leg along ${r.leg.along0.toFixed(4)}..${r.leg.along1.toFixed(4)} is not gallery band top ${P.bandA0} to machinedTopA`);
    assert.ok(r.leg.out0 <= cav.out1 + EPS && r.leg.out1 >= cav.out1 + wall - EPS,
      `bank ${bank} rim leg ${fmt(r.leg)} does not carry the outboard wall footprint ${cav.out1.toFixed(4)}..${(cav.out1 + wall).toFixed(4)}`);

    // bridges: the outlet discs carve them, so they derive from the disc geometry.
    const half = Math.sqrt(M.exOutletR ** 2 - (P.bandA0 - E.topA) ** 2) + C.rim.bridgeAir;
    const want = [M.exMergeX - half, M.exMergeX + half, -M.exMergeX - half, -M.exMergeX + half].sort((a, b) => a - b);
    assert.equal(r.bridges.length, 2, `bank ${bank} rim publishes ${r.bridges.length} land bridges; two outlet discs cross the leg band at x +/-${M.exMergeX}`);
    const got = r.bridges.flatMap((b) => [b.x0, b.x1]).sort((a, b) => a - b);
    for (let i = 0; i < 4; i++)
      assert.ok(Math.abs(got[i] - want[i]) < EPS,
        `bank ${bank} rim bridge edge ${got[i].toFixed(4)} is not the outlet chord ${want[i].toFixed(4)} (disc r ${M.exOutletR} about along ${E.topA}, chord at the leg floor ${P.bandA0}, plus ${C.rim.bridgeAir} air)`);
    for (const b of r.bridges)
      assert.ok(b.out0 <= r.leg.out0 + EPS && b.out1 >= r.leg.out1 - EPS,
        `bank ${bank} bridge ${fmt(b)} does not span the leg band it cuts`);

    // leg segments: the leg x span less the bridges, every segment real, the row tiling it.
    assert.ok(Array.isArray(r.legSegments) && r.legSegments.length === 3,
      `bank ${bank} rim publishes ${Array.isArray(r.legSegments) ? r.legSegments.length : 'no'} leg segments; two bridges inside one span cut three`);
    for (const s of r.legSegments) {
      assert.ok(s.x1 > s.x0, `bank ${bank} rim leg segment x ${s.x0.toFixed(4)}..${s.x1.toFixed(4)} is empty`);
      assert.ok(!r.bridges.some((b) => s.x1 > b.x0 + EPS && s.x0 < b.x1 - EPS),
        `bank ${bank} rim leg segment x ${s.x0.toFixed(4)}..${s.x1.toFixed(4)} overlaps a bridge`);
    }
    const spanX = [cav.x0 - wall, cav.x1 + wall];
    assert.ok(Math.abs(r.legSegments[0].x0 - spanX[0]) < EPS && Math.abs(r.legSegments[2].x1 - spanX[1]) < EPS,
      `bank ${bank} rim leg segments ${r.legSegments.map((s) => `${s.x0.toFixed(2)}..${s.x1.toFixed(2)}`).join(' ')} do not tile the cover wall span ${spanX[0].toFixed(4)}..${spanX[1].toFixed(4)}`);

    // corner tabs: over the fore/aft wall footprint from the bulkhead flat out to the leg.
    assert.equal(r.tabs.length, 2, `bank ${bank} rim publishes ${r.tabs.length} corner tabs; the fore and aft walls each need one outboard of the bulkhead fillet`);
    for (const t of r.tabs) {
      assert.ok(Math.abs(t.out0 - (SPEC.head.webOut1 - C.landFillet - C.rim.tabEmbed)) < EPS,
        `bank ${bank} rim tab out0 ${t.out0.toFixed(4)} is not the bulkhead flat edge ${(SPEC.head.webOut1 - C.landFillet).toFixed(4)} embedded ${C.rim.tabEmbed} into the flat`);
      assert.ok(Math.abs(t.out1 - r.leg.out1) < EPS, `bank ${bank} rim tab out1 ${t.out1.toFixed(4)} does not meet the leg at ${r.leg.out1.toFixed(4)}`);
      assert.ok(Math.abs(t.along0 - P.bandA0) < EPS && Math.abs(t.along1 - RL.machinedTopA) < EPS,
        `bank ${bank} rim ${t.end} tab along ${t.along0.toFixed(4)}..${t.along1.toFixed(4)} is not band top ${P.bandA0} to machinedTopA`);
      const want0 = t.end === 'fore' ? cav.x1 : cav.x0 - wall;
      assert.ok(Math.abs(t.x0 - want0) < EPS && Math.abs(t.x1 - (want0 + wall)) < EPS,
        `bank ${bank} rim ${t.end} tab x ${t.x0.toFixed(4)}..${t.x1.toFixed(4)} is not the cover ${t.end} wall footprint ${want0.toFixed(4)}..${(want0 + wall).toFixed(4)}`);
    }
    console.log(`${LAW} derive ${bank}: inband out ${r.inband.out0.toFixed(4)}..${r.inband.out1.toFixed(4)} on rail ${SPEC.head.railTopA}; leg ${r.leg.out0.toFixed(4)}..${r.leg.out1.toFixed(4)} on band ${P.bandA0}; bridges ${r.bridges.map((b) => `x ${b.x0.toFixed(3)}..${b.x1.toFixed(3)}`).join(' ')}`);
  }
});

/**
 * (2) THE LAW. Walk the cover's bottom-perimeter loop over the DRAWN meshes at
 * machinedTopA: every sample stands on flat land, or sits in a published bridge whose
 * outlet iron is measured in the leg band it cuts. A gap that is neither is a cover
 * foot floating over open crown - what issue #80 filed.
 */
test(`${LAW}: the crown under the cover's bottom-perimeter loop is land or a measured exhaust bridge`, () => {
  const C = SPEC.variants.ohv.cover;
  const wall = C.wall;
  for (const bank of banks) {
    const cav = lay.banks[bank].cavity;
    const footA = lay.banks[bank].footA;
    const r = rim.banks[bank];
    const heads = headsOf();
    const iron = heads.children.filter((o) => String(o.name) !== `rocker-cover-${bank}` && o.name !== `gasket-${bank}`);
    const tris = trisOf(iron);
    const up = V3(bankUp(bank)), ou = V3(bankOut(bank));
    const crownAt = (x, out) => {
      const o = XHAT.clone().multiplyScalar(x).addScaledVector(up, footA + 6).addScaledVector(ou, out);
      const h = raycast(tris, o, up.clone().negate(), 0, 6 + PLANE);
      return h.length ? { along: footA + 6 - h[0].t, owner: h[0].label } : null;
    };
    const inOut = cav.out0 - wall / 2;
    const outOut = cav.out1 + wall / 2;
    const xLo = cav.x0 - wall / 2;
    const xHi = cav.x1 + wall / 2;
    const NX = Math.round((xHi - xLo) / 0.2);
    const NO = Math.round((outOut - inOut) / 0.2);
    const runs = [
      ['in', Array.from({ length: NX + 1 }, (_, i) => ({ x: xLo + (i / NX) * (xHi - xLo), out: inOut }))],
      ['out', Array.from({ length: NX + 1 }, (_, i) => ({ x: xLo + (i / NX) * (xHi - xLo), out: outOut }))],
      ['fore', Array.from({ length: NO + 1 }, (_, i) => ({ x: xHi, out: inOut + (i / NO) * (outOut - inOut) }))],
      ['aft', Array.from({ length: NO + 1 }, (_, i) => ({ x: xLo, out: inOut + (i / NO) * (outOut - inOut) }))],
      // the wall-footprint edges of the flank runs, 0.05 inside each face
      ['in-edge0', Array.from({ length: NX + 1 }, (_, i) => ({ x: xLo + (i / NX) * (xHi - xLo), out: cav.out0 - 0.05 }))],
      ['in-edge1', Array.from({ length: NX + 1 }, (_, i) => ({ x: xLo + (i / NX) * (xHi - xLo), out: cav.out0 - wall + 0.05 }))],
      ['out-edge0', Array.from({ length: NX + 1 }, (_, i) => ({ x: xLo + (i / NX) * (xHi - xLo), out: cav.out1 + 0.05 }))],
      ['out-edge1', Array.from({ length: NX + 1 }, (_, i) => ({ x: xLo + (i / NX) * (xHi - xLo), out: cav.out1 + wall - 0.05 }))],
    ];
    const inBridge = (x) => r.bridges.find((b) => x >= b.x0 - EPS && x <= b.x1 + EPS);
    const per = {};
    let gapsTotal = 0;
    const gaps = [];
    for (const [name, samples] of runs) {
      let land = 0, bridged = 0, gap = 0;
      for (const s of samples) {
        const c = crownAt(s.x, s.out);
        if (c && Math.abs(c.along - footA) < PLANE) land += 1;
        else if (inBridge(s.x) && s.out >= cav.out1 - EPS && s.out <= cav.out1 + wall + EPS) bridged += 1;
        else {
          gap += 1;
          gapsTotal += 1;
          if (gaps.length < 12) gaps.push(`${name} x ${s.x.toFixed(2)} out ${s.out.toFixed(4)} -> ${c ? `crown ${c.along.toFixed(3)} (${c.owner})` : 'no iron'}`);
        }
      }
      per[name] = `${land} land${bridged ? ` + ${bridged} bridged` : ''}${gap ? ` + ${gap} GAP` : ''} / ${samples.length}`;
    }
    assert.equal(gapsTotal, 0,
      `bank ${bank}: ${gapsTotal} loop samples stand over no land at machinedTopA ${footA.toFixed(4)} and no published bridge covers them (first twelve): ${gaps.join('; ')} - issue #80: a cover wall foot that floats over open crown cannot seal (${Object.entries(per).map(([k, v]) => `${k}: ${v}`).join('; ')})`);
    const bridgedOut = per.out.match(/\+ (\d+) bridged/);
    assert.ok(bridgedOut && Number(bridgedOut[1]) > 0,
      `bank ${bank}: the out run walked 0 bridge samples - the published bridges at x ${r.bridges.map((b) => `${b.x0.toFixed(2)}..${b.x1.toFixed(2)}`).join(' ')} cover nothing the loop walks, so they are declared for iron the walk does not pass (${per.out})`);
    // every bridge must be REASONED by drawn outlet iron inside the leg band it cuts
    const manifolds = createManifolds(mats(), 'ohv').group;
    manifolds.updateMatrixWorld(true);
    for (const b of r.bridges) {
      let inBand = 0;
      const flanges = meshesOf(manifolds, new RegExp(`^ex-outlet-${bank}-`));
      assert.equal(flanges.length, 2, `bank ${bank} draws ${flanges.length} ex-outlet meshes; two collectors outlet this bank, and both are what the ${r.bridges.length} bridges measure`);
      for (const o of flanges) {
        o.updateWorldMatrix(true, false);
        const pos = o.geometry.attributes.position;
        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          const w = v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          const along = w.dot(up), out = w.dot(ou);
          if (w.x >= b.x0 && w.x <= b.x1 && along >= r.leg.along0 - EPS && along <= r.leg.along1 + EPS && out >= r.leg.out0 && out <= r.leg.out1 + 0.1)
            inBand += 1;
        }
      }
      assert.ok(inBand > 0,
        `bank ${bank} bridge x ${b.x0.toFixed(3)}..${b.x1.toFixed(3)} names no drawn exhaust outlet iron in the leg band ${fmt(r.leg)}: a bridge may only excuse iron that is actually there (issue #46's outlet), not an arbitrary hole in the rim`);
    }
    console.log(`${LAW} loop ${bank}: ${Object.entries(per).map(([k, v]) => `${k} ${v}`).join(', ')} at footA ${footA.toFixed(4)} - 0 gaps`);
  }
});

/**
 * (3) The rim is DRAWN - one named solid per published segment - crowned exactly at
 * machinedTopA and nowhere above it, so the land the loop walks is flat iron and the
 * cover's own foot plane is the only mating face.
 */
test(`${LAW}: the rim is drawn as named solids crowned at machinedTopA and nowhere above it`, () => {
  for (const bank of banks) {
    const footA = lay.banks[bank].footA;
    const r = rim.banks[bank];
    const casting = headsOf().getObjectByName(`head-${bank}`);
    assert.ok(casting, `no head-${bank} casting to carry a rim on`);
    const solids = meshesOf(casting, new RegExp(`^seal-rim-${bank}(-|$)`));
    const want = 1 + 3 + 2; // inband + leg segments + tabs
    assert.equal(solids.length, want,
      `head-${bank} draws ${solids.length} seal-rim solids; the rim publishes ${want} segments (inband, three leg pieces between two bridges, two corner tabs)`);
    const boxes = solids.map((o) => frameBoxOf(o, bank));
    const published = [
      r.inband,
      ...r.legSegments.map((s) => ({ ...r.leg, x0: s.x0, x1: s.x1 })),
      ...r.tabs.map((t) => ({ x0: t.x0, x1: t.x1, out0: t.out0, out1: t.out1, along0: t.along0, along1: t.along1 })),
    ];
    for (const p of published) {
      const hit = boxes.find((b) => fits(b, p));
      assert.ok(hit, `head-${bank} draws no seal-rim solid at the published segment ${fmt(p)} (drawn: ${boxes.map(fmt).join(' | ')})`);
    }
    for (const b of boxes) {
      assert.ok(b.along1 <= footA + FIT, `a head-${bank} seal-rim solid tops at along ${b.along1.toFixed(4)}, above machinedTopA ${footA.toFixed(4)}: the rim would stand between the crown and the cover foot that bolts onto it (${fmt(b)})`);
      assert.ok(b.along1 >= footA - PLANE, `a head-${bank} seal-rim solid tops at along ${b.along1.toFixed(4)}, under machinedTopA by more than the land window: that face is not land (${fmt(b)})`);
    }
    // the cover foot plane and the rim top are the same plane, and nothing dips under
    const cover = headsOf().getObjectByName(`rocker-cover-${bank}`);
    const cb = frameBoxOf(cover, bank);
    assert.ok(Math.abs(cb.along0 - footA) < PLANE,
      `rocker-cover-${bank} lowest iron reads ${cb.along0.toFixed(4)} against foot plane ${footA.toFixed(4)}: the rim was machined to it, the cover still has to reach it`);
    console.log(`${LAW} drawn ${bank}: ${solids.length} rim solids (${solids.map((o) => o.name).join(', ')}), all crowned at ${footA.toFixed(4)}`);
  }
});

/**
 * (4) The rim does not take back what it gives: the inner head-bolt row stays
 * wrenchable through it, and the guide bores under the leg stay open.
 */
test(`${LAW}: the rim foot keeps the head-bolt row wrenchable and the gallery bores open`, () => {
  const P = ohvPushrods();
  // src/render/primitives.js boltGeometry: recess r = hexR * 0.55, hexR = across / 2 / cos 30
  const hexR = (2 * SPEC.head.deckBoltRadius) / 2 / Math.cos(Math.PI / 6);
  const socketR = hexR * 0.55;
  for (const bank of banks) {
    const r = rim.banks[bank];
    const wrenchGap = Math.abs(r.inband.out1) - SPEC.head.boltOut;
    assert.ok(wrenchGap >= socketR + 0.05,
      `bank ${bank} rim inboard edge stands ${wrenchGap.toFixed(4)} cm off the bolt axis line; the socket recess of that row is ${socketR.toFixed(4)} cm across its corners, so the rim walls off the very fastener the land is clamped by`);
    const boreGap = r.leg.out0 - (P.rods.filter((q) => q.bank === bank)[0].out + P.boreRadius);
    assert.ok(boreGap >= 0.2,
      `bank ${bank} rim leg stands ${boreGap.toFixed(4)} cm off a ${P.boreRadius} cm guide bore mouth: a leg that eats the mouth blocks the pushrod it boots (issue #16)`);
    console.log(`${LAW} access ${bank}: ${wrenchGap.toFixed(4)} cm over the ${socketR.toFixed(4)} cm socket recess at the inner bolt row, ${boreGap.toFixed(4)} cm off every guide bore mouth`);
  }
});
