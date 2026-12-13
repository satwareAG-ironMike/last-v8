// Slice 8N (issue #46): the OHV head closes its rocker train with bolt-on rocker covers
// instead of the cam bosses the DOHC build carries.
//
// Written RED first. At the commit this file is committed at, no part of src/ names a
// rocker cover: `grep -c rocker-cover src/render/heads.js` reads 0, src/engine/layout.js
// exports no ohvCoverLayout, SPEC.variants.ohv.cover does not exist, and
// SPEC.variants.ohv.pendingHardware still names this family (issue #16). The whole file
// therefore aborts at its import of ohvCoverLayout - tmp/v8-8n-red2.out (output-sha256
// 8300e025f1b8135fb1f837cbec5c4ce6d28c03bfcedfbdf81b5c642c1871fde2), recorded as
// `node --test test/ohv-covers.test.mjs` -> exit 1, tests 1 pass 0 fail 1.
//
// WHAT THE COVER HAS TO HOLD is measured, not guessed. src/engine/layout.js
// ohvRockerSweep() turns every published lever centreline point about its own shaft line
// through the lift SPEC.valves.maxLift / SPEC.variants.ohv.rockerRatio allows. The derived
// box is checked against the drawn iron by tmp/8n-true.mjs + tmp/8n-sweepsound.mjs:
// tmp/v8-8n-true.out (output-sha256 52c34ea2ec7a4de46ba82d9e009e135665f0a617a5774a13663701af79cbe1b1)
// turns every authored vertex of every drawn lever mesh by the renderer's own pose law and
// reads bank L x -17.0500..19.9446 along 30.6505..34.9313 out -5.5864..8.3173, bank R x
// -19.9442..17.0500 along 30.6461..34.9313 out -5.5864..8.2797; tmp/v8-8n-sweepsound.out
// (output-sha256 54e0b3b30f9ef46dd49ad57173b207f2b15f1bee3cdee29b4d3b825f13d379e3) compares
// the two box by box: 18 of 18 checks read "contains", 0 fail, tightest margin 0.0049 cm.
// The first law below re-derives that inside the suite.
//
// RE-SCOPE, measured before any cover iron was drawn (the intermediate tmp/v8-8n-red3.out is
// superseded by tmp/v8-8n-red5.out and cites nothing). Three probes had to change: (a) frameBox
// measures the union of the DRAWN meshes under a part - a Group carries no geometry of its own,
// and an InstancedMesh's own vertices say nothing about where its instances stand; (b) the drawn
// swept iron is the authored rest solid turned about the lever's published hub line, which IS
// src/render/valvetrain.js buildOhvRockers' own pose law (quaternion = turn about x, position =
// hub - turn(hub)) and is asserted mesh by mesh here - a first version compounded a second turn
// onto the crank-0 pose and read 0.4496 cm of iron no swing reaches; (c) every cover wall stands
// on the OUTSIDE of the cavity face it publishes, so the face a wall owes is its inner face.
// tmp/v8-8n-red5.out reads tests 9 pass 1 fail 8 at exit 1: the pass is clause (1), because
// ohvRockerSweep() landed with this law at 3cf5b58, and its negative control
// tmp/v8-8n-negctl-sweep.out (output-sha256
// 275a4cb285f8a53e0273ffd277b5047d1ae97dca85d093a5789cc4f4fb487b3e) drops
// SPEC.variants.ohv.rocker.tipFoot out of the arm-end padding and watches clause (1) fail at
// rocker-cyl7-intake out0 by 0.0123 cm. The 8 failures are the cover itself.
//
// WHERE THE COVER CAN BOLT is measured too. tmp/8n-land.mjs -> tmp/v8-8n-land.out
// (output-sha256 873e0911be8e8ea49470814ba31cb67df7c1f2486b1a7e1b8965d46126906b0a) ray-casts
// the drawn head's crown on a 0.5 cm grid in both bank frames and names the owner of every
// land cell. The crown face ohvRockerLayout().machinedTopA 30.7513 is land
//   - on the fore/aft bulkhead crowns (chimney-<bank>-fore / -aft) for |x| past 20.5 at out
//     -7.6..7.6, 1148 cells per bulkhead per bank,
//   - on the pushrod gallery's outboard spine bar crown (pushrod-gallery-<bank>) for x
//     -16.5..19.8 at out 8.2..8.4, 266 cells (bank L) / 270 (bank R),
//   - and nowhere else: at out -5.0..6.6 between x -20.5 and 20.5 the crown is open and the
//     iron there tops at 27.00..30.45. The hub bores are tunnels along `along`, so their
//     mouths open straight through the gallery crown at every published lifter axis.
// A refined 0.25 cm pass, tmp/8n-crown2.mjs -> tmp/v8-8n-crown2.out (output-sha256
// 0d04c03a4d7da368456a6f3d0c1c7059366f4a6c3a2c9b41db1f74b0020eb3eb), sharpens that bulkhead land
// to x 20.30..28.24 at out -7.64..7.64 (1791 cells fore, 1814 aft on bank L, mirrored on bank R)
// and reads the outboard gallery crown at out 8.20..8.44. Every one of those edges is the probe
// stepping inward of a published casting plane, so this law sizes on the planes: SPEC.head.edgeX
// 28.55, the deck end less SPEC.head.bulkheadInset 2.0, and SPEC.head.webOut1 7.95, each less
// the 0.30 cm cast fillet src/render/parts.js boxInBank builds those bulkheads with - published
// here as SPEC.variants.ohv.cover.landFillet.
// That missing inboard sealing land, and the 0.30 cm width of the one outboard strip, was
// issue #80 - the cover was footed on two named bulkhead pads because nothing else stood
// at machinedTopA. Slice 80 machined the continuous rim (src/engine/layout.js ohvSealRim,
// drawn as seal-rim-<bank>-* solids, gated by test/ohv-crown-land.test.mjs); this cover's
// pads, seats and walls are unchanged, and the land now runs under its whole footprint.
import test from 'node:test';
import assert from 'assert/strict';
import * as THREE from 'three';
import { SPEC, bankUp, bankOut } from '../src/engine/spec.js';
import { valveAxisDir } from '../src/engine/timing.js';
import { ohvRockerLayout, ohvRockerSweep, ohvCoverLayout, ohvSealRim } from '../src/engine/layout.js';
import { createHeads } from '../src/render/heads.js';
import { createValvetrain } from '../src/render/valvetrain.js';
import { createPlugs } from '../src/render/plugs.js';
import { partLabel, explodeRuleFor } from '../src/engine/view.js';
import { trisOf, raycast } from './support/ray-triangles.mjs';
import { closestToShell, newShell, shellAdd } from './support/surface-clearance.mjs';

const LAW = 'OHV-COVER';
const banks = ['L', 'R'];
const valves = ['intake', 'exhaust'];
const STEPS = 48;
const EPS = 1e-6;

const mats = () => new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshStandardMaterial({ name: String(k) })) });
const V3 = (a) => (a instanceof THREE.Vector3 ? a : new THREE.Vector3(a[0], a[1], a[2]));
const XHAT = new THREE.Vector3(1, 0, 0);
const box = () => ({ x0: Infinity, x1: -Infinity, along0: Infinity, along1: -Infinity, out0: Infinity, out1: -Infinity });
const eat = (b, f) => {
  b.x0 = Math.min(b.x0, f.x); b.x1 = Math.max(b.x1, f.x);
  b.along0 = Math.min(b.along0, f.along); b.along1 = Math.max(b.along1, f.along);
  b.out0 = Math.min(b.out0, f.out); b.out1 = Math.max(b.out1, f.out);
  return b;
};
const union = (a, b) => eat(eat({ ...a }, { x: b.x0, along: b.along0, out: b.out0 }), { x: b.x1, along: b.along1, out: b.out1 });
const holds = (outer, inner, pad = 0) =>
  outer.x0 <= inner.x0 - pad && outer.x1 >= inner.x1 + pad &&
  outer.along0 <= inner.along0 - pad && outer.along1 >= inner.along1 + pad &&
  outer.out0 <= inner.out0 - pad && outer.out1 >= inner.out1 + pad;
// A cover cannot send its cavity below the crown face it stands on: iron a lever dips under
// that plane belongs to the pocket the head casting machines for it, not to the cover volume.
const holdsCavity = (cav, inner, pad, footA) =>
  cav.x0 <= inner.x0 - pad && cav.x1 >= inner.x1 + pad &&
  cav.out0 <= inner.out0 - pad && cav.out1 >= inner.out1 + pad &&
  cav.along0 <= Math.max(inner.along0, footA) + EPS && cav.along1 >= inner.along1 + pad;
const fmt = (b) => `x ${b.x0.toFixed(4)}..${b.x1.toFixed(4)} along ${b.along0.toFixed(4)}..${b.along1.toFixed(4)} out ${b.out0.toFixed(4)}..${b.out1.toFixed(4)}`;
// Two DERIVED boxes compared for coincidence: a drawn solid posed through the bank-frame matrix
// reads its own planes at 1e-6 cm off where they were authored (tmp/8n-bootsdiag.mjs measured
// 9.607e-7 cm worst over the five boots of a bank), so a face may stand no further out than
// this. Not air: cover air is gated by holdsCavity with the published number as the pad.
const FIT = 1e-4;
const fits = (outer, inner) =>
  outer.x0 <= inner.x0 + FIT && outer.x1 >= inner.x1 - FIT &&
  outer.along0 <= inner.along0 + FIT && outer.along1 >= inner.along1 - FIT &&
  outer.out0 <= inner.out0 + FIT && outer.out1 >= inner.out1 - FIT;
const stationsOf = (bank) => SPEC.cylinders.filter((c) => c.bank === bank).map((c) => SPEC.block.stations[c.station]);

const build = (variant = 'ohv') => {
  const m = mats();
  const heads = createHeads(m, variant).group;
  const valvetrain = createValvetrain(m, variant).group;
  const plugs = createPlugs(m).group;
  for (const g of [heads, valvetrain, plugs]) g.updateMatrixWorld(true);
  return { heads, valvetrain, plugs };
};

const meshesOf = (root, keep, skip) => {
  const out = [];
  // the root is never skipped: laws call this with a Group whose own name is the family they
  // are measuring, and they want what hangs under it.
  const walk = (o, isRoot) => {
    if (!isRoot && skip && skip.test(String(o.name))) return;
    if (o.isMesh && keep.test(String(o.name))) out.push(o);
    for (const kid of o.children) walk(kid, false);
  };
  walk(root, true);
  return out;
};

/**
 * Bank-frame box of what the meshes under `o` actually reach once posed: a mesh measures
 * itself, a Group measures the union of the meshes it holds. Instanced sets are skipped on
 * purpose - an InstancedMesh's own geometry says nothing about where its instances stand
 * (src/render/primitives.js instancedBolts poses each one), and the laws that care about a
 * bolt measure the instance matrices directly (clause 6 reads getMatrixAt).
 */
function frameBox(o, bank) {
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
  if (!solids) throw new Error(`frameBox(${o.name}, ${bank}): no drawn mesh under it to measure`);
  return b;
}

/**
 * The drawn swept iron of one bank's levers: every authored vertex of every drawn lever
 * mesh, turned about its own shaft line through the full 0..maxLift swing at STEPS angles.
 *
 * src/render/valvetrain.js buildOhvRockers bakes each lever at rest and poses it by
 * `quaternion = turn about world x` plus `position = hub - turn(hub)`, which is a rotation
 * about the published shaft LINE - not about the mesh's own origin. So the authored
 * vertices ARE the rest solid, and the sweep below is exactly the range that pose law can
 * put it through. It is deliberately NOT the crank-0 pose (test/ohv-head.test.mjs measures
 * that one): a lever whose valve happens to be open at crank 0 is already mid-swing, and
 * sweeping from there would turn it twice. The law this file checks against is asserted
 * here mesh by mesh, so the measurement cannot drift away from the renderer.
 */
function sweptDrawn(valvetrain, bank) {
  const L = ohvRockerLayout();
  const camLift = SPEC.valves.maxLift / SPEC.variants.ohv.rockerRatio;
  const out = [];
  for (const o of meshesOf(valvetrain, /^rocker-cyl\d+-(intake|exhaust)$/)) {
    const m = /rocker-cyl(\d+)-(\w+)/.exec(o.name);
    const C = SPEC.cylinders.find((c) => c.num === Number(m[1]));
    if (!C || C.bank !== bank) continue;
    const side = m[2];
    const s = L.sides[side];
    const rk = s.rockers.find((r) => r.cyl === C.num);
    const at = (f) => XHAT.clone().multiplyScalar(f.x).addScaledVector(V3(bankUp(bank)), f.along).addScaledVector(V3(bankOut(bank)), f.out);
    const hub = at({ x: rk.x, along: s.along, out: s.pivotOut });
    const tip = at(rk.route.arm.at(-1));
    const dir = V3(valveAxisDir(C, side));
    const sgn = dir.dot(XHAT.clone().cross(tip.clone().sub(hub))) > 0 ? -1 : 1;
    const turn = sgn * camLift / s.armPushrod;
    o.updateWorldMatrix(true, false);
    // (a) the mesh is a child of an unposed group, so its authored vertices are bank-frame
    // iron; (b) its live pose is the published rotation about this lever's own shaft line.
    const parent = o.parent;
    assert.ok(parent, `${o.name} is drawn outside any group, so its authored vertices have no frame`);
    const id = new THREE.Matrix4();
    assert.ok(parent.matrixWorld.equals(id), `${o.name} hangs off a posed group; its authored vertices are no longer the rest solid this law turns`);
    const q0 = o.quaternion.clone();
    const wanted = hub.clone().add(hub.clone().applyQuaternion(q0).multiplyScalar(-1));
    assert.ok(wanted.distanceTo(o.position) < 1e-9,
      `${o.name} is posed at ${o.position.toArray().map((n) => n.toFixed(4))} instead of the hub-line compensation ${wanted.toArray().map((n) => n.toFixed(4))} src/render/valvetrain.js buildOhvRockers poses a lever with`);
    const pos = o.geometry.attributes.position;
    const up = V3(bankUp(bank)), ou = V3(bankOut(bank));
    const q = new THREE.Quaternion();
    const b = box();
    for (let k = 0; k <= STEPS; k++) {
      q.setFromAxisAngle(XHAT, turn * (k / STEPS));
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        const w = v.fromBufferAttribute(pos, i).sub(hub).applyQuaternion(q).add(hub);
        eat(b, { x: w.x, along: w.dot(up), out: w.dot(ou) });
      }
    }
    out.push({ name: o.name, cyl: C.num, valve: side, box: b });
  }
  return out;
}

/** (1) The envelope law: a cover owes the train the iron the train sweeps. */
test(`${LAW} sweep: the derived envelope holds the drawn swept iron of all 16 levers and both banks`, () => {
  const { valvetrain } = build();
  const S = ohvRockerSweep('ohv', STEPS);
  assert.equal(S.levers.length, SPEC.cylinders.length * valves.length,
    `ohvRockerSweep published ${S.levers.length} lever envelopes for the ${SPEC.cylinders.length * valves.length} levers the OHV build draws`);
  const margins = [];
  let checked = 0;
  for (const bank of banks) {
    const drawn = sweptDrawn(valvetrain, bank);
    assert.equal(drawn.length, SPEC.cylinders.filter((c) => c.bank === bank).length * valves.length,
      `bank ${bank}: only ${drawn.length} drawn lever meshes were swept, expected ${SPEC.cylinders.filter((c) => c.bank === bank).length * valves.length}`);
    const all = S.banks[bank];
    for (const d of drawn) {
      const der = S.levers.find((r) => r.cyl === d.cyl && r.valve === d.valve && r.bank === bank);
      assert.ok(der, `bank ${bank} ${d.valve} cyl ${d.cyl}: no derived lever envelope to check ${d.name} against`);
      for (const face of ['x0', 'x1', 'along0', 'along1', 'out0', 'out1']) {
        // a face margin is how far the DERIVED box stands outside the drawn iron it has to
        // hold: on a low face (x0, along0, out0) that is drawn minus derived, on a high face
        // the other way round. Read the other way this law fails on the padding it adds.
        const m = face.endsWith('0') ? d.box[face] - der.box[face] : der.box[face] - d.box[face];
        margins.push({ m, at: `${d.name} ${face}` });
        assert.ok(m >= -EPS, `${d.name} ${face}: the drawn swept iron reaches ${(-m).toFixed(4)} cm past the derived box face ${der.box[face].toFixed(4)} - a cover sized on the derived box would not contain that iron`);
      }
      assert.ok(holds(all, d.box), `bank ${bank}: the derived bank envelope ${fmt(all)} does not contain ${d.name} ${fmt(d.box)}`);
      checked += 1;
    }
    const u = drawn.reduce((acc, d) => union(acc, d.box), box());
    assert.ok(holds(all, u), `bank ${bank}: the derived bank envelope ${fmt(all)} does not contain the drawn swept union ${fmt(u)}`);
  }
  assert.equal(checked, SPEC.cylinders.length * valves.length, `this law cleared ${checked} of the ${SPEC.cylinders.length * valves.length} drawn lever sweeps`);
  const worst = margins.reduce((a, b) => (b.m < a.m ? b : a));
  console.log(`${LAW} sweep: ${checked} drawn levers contained at all 6 faces, tightest margin ${worst.m.toFixed(4)} cm at ${worst.at} (steps ${STEPS})`);
});

/** (2) The hardware exists, it replaces the cam bosses, and it is built from published numbers. */
test(`${LAW} covers: the OHV head draws one rocker cover per bank and no cam cover at all`, () => {
  const C = SPEC.variants.ohv.cover;
  assert.ok(C, 'SPEC.variants.ohv.cover does not exist: issue #16 owes this variant rocker covers in place of its cam bosses, and hardware built from numbers the SPEC does not publish is not inspectable');
  for (const [key, v] of Object.entries(C)) {
    if (key === 'pendingLand') continue;
    if (key === 'rim') {
      // issue #80: the machined rim block - same hygiene, one level down
      for (const [rk, rv] of Object.entries(v))
        assert.ok(typeof rv === 'number' && rv > 0, `SPEC.variants.ohv.cover.rim.${rk} is ${rv}: every rim length has to be a positive number in cm`);
      continue;
    }
    assert.ok(typeof v === 'number' && v > 0, `SPEC.variants.ohv.cover.${key} is ${v}: every cover length has to be a positive number in cm`);
  }
  const { heads } = build();
  assert.equal(meshesOf(heads, /^cam-cover-/).length, 0, 'the OHV head still draws a cam cover: this variant has no cam boss to close');
  for (const bank of banks) {
    const cover = heads.getObjectByName(`rocker-cover-${bank}`);
    assert.ok(cover, `rocker-cover-${bank} missing from the OHV head`);
    const named = meshesOf(cover, /.*/, /^rocker-cover-[LR]$/).map((o) => String(o.name));
    for (const piece of ['plate', 'wall-fore', 'wall-aft', 'wall-in', 'wall-out'])
      assert.ok(named.includes(`rocker-cover-${bank}-${piece}`), `rocker-cover-${bank} carries no ${piece} (it draws ${named.join(', ')})`);
    // No fastener is drawn on this cover today, and that is the honest shape of the slice:
    // ohvCoverLayout publishes the 8 seats per bank and clause (6) gates every one of them onto
    // crown land, and slice 80 machined the rim that closes the sealing land - but no roof or
    // rim drilling exists yet, so a cap screw long enough to thread into this crown would end up
    // cast inside the iron it is supposed to bolt to.
    const drawnBolts = named.filter((n) => /bolt/.test(n));
    assert.equal(drawnBolts.length, 0,
      `rocker-cover-${bank} draws ${drawnBolts.join(', ')} while neither this cover's flanges nor the crown it stands on carries the drillings issue #80 says they need`);
    const feet = named.filter((n) => /-foot-/.test(n));
    assert.equal(feet.length, 2, `rocker-cover-${bank} foots on ${feet.length} pads; tmp/v8-8n-land.out measured crown land only on the fore and aft bulkheads and the 0.30 cm gallery spine, so this cover was built with exactly a fore pad and an aft pad. Slice 80 machined the seal rim under the flank walls without moving the feet: the flank land is a sealing face, not a bolted joint (issue #80)`);
    const lay = ohvCoverLayout('ohv', STEPS).banks[bank];
    const top = frameBox(cover, bank);
    assert.ok(Math.abs(top.along1 - (lay.ceilingA + C.wall)) < 1e-3,
      `rocker-cover-${bank} tops at along ${top.along1.toFixed(4)} against its published roof plane ohvCoverLayout().banks.${bank}.ceilingA ${lay.ceilingA.toFixed(4)} plus the ${C.wall} cm plate`);
    assert.ok(Math.abs(top.along0 - lay.footA) < 1e-3,
      `rocker-cover-${bank} stands at along ${top.along0.toFixed(4)} against its published foot plane ohvCoverLayout().banks.${bank}.footA ${lay.footA.toFixed(4)}: cover iron starts on the crown face it bolts onto`);
    assert.ok(cover.userData.ceilingA !== undefined, `rocker-cover-${bank} publishes no userData.ceilingA for the viewer to name its roof plane`);
  }
});

/** (3) The cavity holds what the cover closes, at the published air on every face. */
test(`${LAW} cavity: the cover encloses the swept lever iron, the shaft boots and the plug iron at cover air`, () => {
  const C = SPEC.variants.ohv.cover;
  const lay = ohvCoverLayout('ohv', STEPS);
  const { heads, valvetrain, plugs } = build();
  for (const bank of banks) {
    const cav = lay.banks[bank].cavity;
    const cover = heads.getObjectByName(`rocker-cover-${bank}`);
    assert.ok(cover, `rocker-cover-${bank} missing`);
    // the published cavity is the void the drawn wall iron bounds: every wall stands on the
    // OUTSIDE of its cavity face, so the face each one publishes is the wall's inner face.
    for (const [piece, face, want] of [
      ['wall-fore', 'x0', cav.x1], ['wall-aft', 'x1', cav.x0],
      ['wall-out', 'out0', cav.out1], ['wall-in', 'out1', cav.out0],
    ]) {
      const o = cover.getObjectByName(`rocker-cover-${bank}-${piece}`);
      assert.ok(o, `rocker-cover-${bank} has no ${piece} to bound the cavity face ${face}`);
      const b = frameBox(o, bank);
      assert.ok(Math.abs(b[face] - want) < 1e-3,
        `rocker-cover-${bank}-${piece} bounds the cavity at ${face} ${b[face].toFixed(4)} while ohvCoverLayout publishes ${want.toFixed(4)}`);
    }
    const S = ohvRockerSweep('ohv', STEPS);
    const need = [{ at: 'the derived swept lever envelope', box: S.banks[bank] }];
    for (const d of sweptDrawn(valvetrain, bank)) need.push({ at: d.name, box: d.box });
    const drawnBoots = meshesOf(heads, new RegExp(`^shaft-boss-${bank}-`));
    assert.equal(drawnBoots.length, 5, `bank ${bank} draws ${drawnBoots.length} rocker-shaft boots to hold the cover against`);
    let bootBox = box();
    for (const o of drawnBoots) bootBox = union(bootBox, frameBox(o, bank));
    need.push({ at: `the ${bank} rocker-shaft boots as drawn`, box: bootBox });
    assert.ok(fits(lay.banks[bank].boots, bootBox), `ohvCoverLayout().banks.${bank}.boots ${fmt(lay.banks[bank].boots)} does not hold the drawn boot iron ${fmt(bootBox)}: the cover would be sized on an envelope that misses cast iron`);
    // The spring row: the inboard-most iron this cover stands over. Its upper coils reach past
    // the lever sweep inboard, so a cavity sized on the sweep alone puts the inboard wall through
    // them (test/heads.test.mjs caught 24 vertices of spring-cyl1-intake inside such a wall).
    const bankCyls = SPEC.cylinders.filter((k) => k.bank === bank).map((k) => k.num);
    const drawnSprings = meshesOf(valvetrain, /^spring-cyl\d+-(intake|exhaust)$/)
      .filter((o) => bankCyls.includes(Number(/cyl(\d+)/.exec(String(o.name))[1])));
    assert.equal(drawnSprings.length, bankCyls.length * valves.length,
      `bank ${bank} draws ${drawnSprings.length} valve springs; the cover's inboard wall is sized on this row and has to see all of it`);
    let rowBox = box();
    for (const o of drawnSprings) {
      const b = frameBox(o, bank);
      rowBox = union(rowBox, { ...b, along0: Math.max(b.along0, cav.footA) });
    }
    assert.ok(fits(lay.banks[bank].valveRow, rowBox), `ohvCoverLayout().banks.${bank}.valveRow ${fmt(lay.banks[bank].valveRow)} does not hold the drawn spring row ${fmt(rowBox)}: the cover would be sized on an envelope that misses valve iron`);
    need.push({ at: 'the bank spring row as drawn', box: rowBox });
    // The plug hex and boot stand above the crown; the thread and nose below it belong to
    // the combustion chamber, and no cover has to hold them.
    for (const c of SPEC.cylinders.filter((k) => k.bank === bank)) {
      for (const o of meshesOf(plugs, new RegExp(`^plug-cyl${c.num}-`)).filter((q) => /-(hex|boot)$/.test(String(q.name)))) {
        const b = frameBox(o, bank);
        need.push({ at: `${o.name} above the cover foot plane`, box: { ...b, along0: Math.max(b.along0, cav.footA) } });
      }
    }
    for (const q of need) {
      assert.ok(holdsCavity(cav, q.box, C.air, cav.footA),
        `rocker-cover-${bank}: ${q.at} ${fmt(q.box)} is outside the cavity ${fmt(cav)} at the ${C.air} cm SPEC.variants.ohv.cover.air this cover publishes for the train it closes`);
    }
    const tight = need.reduce((a, q) => {
      const m = Math.min(cav.x1 - q.box.x1, q.box.x0 - cav.x0, cav.out1 - q.box.out1, q.box.out0 - cav.out0, cav.along1 - q.box.along1);
      return m < a.m ? { m, at: q.at } : a;
    }, { m: Infinity, at: '' });
    console.log(`${LAW} cavity ${bank}: ${fmt(cav)}, foot plane ${cav.footA.toFixed(4)}, ${need.length} solids held at ${C.air} cm air, tightest face gap ${tight.m.toFixed(4)} cm at ${tight.at}`);
  }
});

/** (4) The plugs reach through the roof: one hole per cylinder, on the plug axis, drilled through. */
test(`${LAW} access: every cover roof carries one drilled plug hole per cylinder, on the plug axis, clear of the plug iron`, () => {
  const C = SPEC.variants.ohv.cover;
  const lay = ohvCoverLayout('ohv', STEPS);
  const { plugs, heads } = build();
  for (const bank of banks) {
    const holes = lay.banks[bank].holes;
    const stations = stationsOf(bank);
    assert.equal(holes.length, stations.length,
      `rocker-cover-${bank} roof carries ${holes.length} plug holes for the ${stations.length} plugs of bank ${bank}`);
    const want = SPEC.plug.boot.r + C.accessAir;
    const plate = heads.getObjectByName(`rocker-cover-${bank}-plate`);
    assert.ok(plate, `rocker-cover-${bank} has no plate to drill`);
    const up = V3(bankUp(bank)), ou = V3(bankOut(bank));
    const worldOf = (f) => XHAT.clone().multiplyScalar(f.x).addScaledVector(up, f.along).addScaledVector(ou, f.out);
    const plateTris = trisOf(plate);
    const ceilingA = lay.banks[bank].ceilingA;
    for (const c of SPEC.cylinders.filter((k) => k.bank === bank)) {
      const st = SPEC.block.stations[c.station];
      const h = holes.find((q) => Math.abs(q.x - st) < EPS);
      assert.ok(h, `rocker-cover-${bank} has no hole over the cyl ${c.num} plug axis at x ${st.toFixed(4)}`);
      assert.ok(Math.abs(h.out) < EPS, `the cyl ${c.num} hole sits at out ${h.out}, not on the plug axis at out 0`);
      assert.ok(h.r >= want - EPS,
        `the cyl ${c.num} hole radius ${h.r.toFixed(4)} is under SPEC.plug.boot.r ${SPEC.plug.boot.r.toFixed(4)} plus cover accessAir ${C.accessAir} = ${want.toFixed(4)}: the boot could not pass through the roof`);
      assert.ok(Math.abs(h.along - ceilingA) < 1e-3,
        `the cyl ${c.num} hole is machined from along ${h.along.toFixed(4)} while the roof plate's underside is at ceilingA ${ceilingA.toFixed(4)}`);
      // The hole is a void through the plate: a ray up the plug axis crosses nothing, and a
      // ray half a centimetre off it hits the plate's underside at exactly ceilingA. Without
      // the second half, "no hits" would only prove the plate was never cast.
      const reach = C.wall + 2;
      const through = raycast(plateTris, worldOf({ x: h.x, out: h.out, along: ceilingA - 1 }), up, 0, reach);
      assert.equal(through.length, 0, `a ray up the cyl ${c.num} plug axis crosses ${through.length} face(s) of the roof plate between along ${(ceilingA - 1).toFixed(4)} and ${(ceilingA - 1 + reach).toFixed(4)} (first at ${through[0]?.p.dot(up).toFixed(4)} on ${through[0]?.label}): the hole is not drilled through the plate`);
      const beside = raycast(plateTris, worldOf({ x: h.x + h.r + 0.5, out: h.out, along: ceilingA - 1 }), up, 0, reach);
      assert.ok(beside.length >= 1, `a ray 0.5 cm off the cyl ${c.num} hole crosses no plate iron at all: the roof plate is not standing where ohvCoverLayout publishes it`);
      assert.ok(Math.abs(ceilingA - 1 + beside[0].t - ceilingA) < 1e-3,
        `the plate iron beside the cyl ${c.num} hole is met at along ${(ceilingA - 1 + beside[0].t).toFixed(4)}, not at the published roof plane ${ceilingA.toFixed(4)}`);
      for (const o of meshesOf(plugs, new RegExp(`^plug-cyl${c.num}-`)).filter((q) => /-(boot|terminal)$/.test(String(q.name)))) {
        const b = frameBox(o, bank);
        const air = h.r - Math.max(-b.out0, b.out1);
        assert.ok(air >= C.accessAir - EPS,
          `the cyl ${c.num} hole leaves ${air.toFixed(4)} cm against ${o.name} (${fmt(b)}), inside the ${C.accessAir} cm cover accessAir`);
      }
    }
  }
});

/** (5) The cover's own iron keeps its published air off the train and never dips under its foot plane. */
test(`${LAW} clearance: cover iron keeps its published air off the train it closes and never dips under its foot plane`, () => {
  const C = SPEC.variants.ohv.cover;
  const lay = ohvCoverLayout('ohv', STEPS);
  const { heads, valvetrain, plugs } = build();
  for (const bank of banks) {
    const footA = lay.banks[bank].footA;
    const cover = heads.getObjectByName(`rocker-cover-${bank}`);
    assert.ok(cover, `rocker-cover-${bank} missing`);
    // Iron the cover encloses (it reaches above the crown face the cover stands on) owes the
    // full cover air; iron that stays under the crown is gated by castAir, because there the
    // head's own crown and pockets sit between the two.
    const enclosed = newShell();
    const under = newShell();
    for (const o of meshesOf(valvetrain, /^rocker-|^pushrod-|^lifter-/))
      shellAdd(frameBox(o, bank).along1 > footA + EPS ? enclosed : under, o);
    for (const o of meshesOf(plugs, /^plug-cyl/)) shellAdd(under, o);
    const iron = meshesOf(cover, /.*/, /^rocker-cover-[LR]$/).filter((o) => !o.isInstancedMesh);
    let dipped = 0;
    let worstTrain = { d: Infinity, at: '', who: '' };
    let worstPlug = { d: Infinity, at: '', who: '' };
    for (const o of iron) {
      const b = frameBox(o, bank);
      if (b.along0 < footA - EPS) dipped += 1;
      const a = closestToShell(o, enclosed);
      if (a.d < worstTrain.d) worstTrain = { d: a.d, at: o.name, who: a.into ?? '' };
      const p = closestToShell(o, under);
      if (p.d < worstPlug.d) worstPlug = { d: p.d, at: o.name, who: p.into ?? '' };
    }
    assert.equal(dipped, 0, `rocker-cover-${bank} carries ${dipped} solid(s) below its published foot plane ${footA.toFixed(4)}: cover iron cannot pass through the crown face it stands on`);
    assert.ok(worstTrain.d >= C.air - 1e-3,
      `rocker-cover-${bank} part ${worstTrain.at} stands ${worstTrain.d.toFixed(4)} cm off ${worstTrain.who}, inside the ${C.air} cm SPEC.variants.ohv.cover.air this cover publishes for the train it closes`);
    assert.ok(worstPlug.d >= C.accessAir - 1e-3,
      `rocker-cover-${bank} part ${worstPlug.at} stands ${worstPlug.d.toFixed(4)} cm off ${worstPlug.who}, inside the ${C.accessAir} cm SPEC.variants.ohv.cover.accessAir this cover publishes for the plugs it lets through its roof`);
    console.log(`${LAW} clearance ${bank}: ${iron.length} cover solids, tightest air ${worstTrain.d.toFixed(4)} cm off ${worstTrain.at} -> ${worstTrain.who}, ${worstPlug.d.toFixed(4)} cm off ${worstPlug.at} -> ${worstPlug.who}`);
  }
});

/** (6) The cover is footed on land this head really machines, and every bolt seats on it. */
test(`${LAW} foot: every cover foot pad and every bolt seat stands on crown land at machinedTopA`, () => {
  const C = SPEC.variants.ohv.cover;
  const lay = ohvCoverLayout('ohv', STEPS);
  const { heads } = build();
  for (const bank of banks) {
    const lay2 = lay.banks[bank];
    const cover = heads.getObjectByName(`rocker-cover-${bank}`);
    assert.ok(cover, `rocker-cover-${bank} missing`);
    const up = V3(bankUp(bank)), ou = V3(bankOut(bank));
    const headIron = heads.children.filter((o) => String(o.name) !== `rocker-cover-${bank}`);
    const headTris = trisOf(headIron);
    const worldOf = (f) => XHAT.clone().multiplyScalar(f.x).addScaledVector(up, f.along).addScaledVector(ou, f.out);
    const crownAt = (f, reach = 6) => {
      // The window runs 1e-3 cm BELOW the plane it probes, exactly as far as this law's own
      // acceptance band |crown - footA| < 1e-3. A chimney crown's top face and the cover's
      // foot plane ARE the same published number, ohvRockerLayout().machinedTopA, so two
      // independently tessellated members meet only within float dust: tmp/74-crown.mjs ->
      // tmp/v8-74-crown.out (output-sha256
      // 8065f63ee8b9e909f5990c5ebd6f93fcffd9286c4133bc6de6122e70848f8925) reads all four
      // foot centres on chimney iron standing -4.19e-7 cm under the plane at the 10 mm shaft
      // issue #74 sizes to, which a window ending at the plane reports as "no iron". Widening
      // the search does not widen what the law accepts: the 1e-3 check below is unchanged.
      const sink = 1e-3;
      const o = worldOf({ ...f, along: f.along + reach });
      const h = raycast(headTris, o, up.clone().negate(), 0, reach + sink);
      return h.length ? { along: f.along + reach - h[0].t, owner: h[0].label } : null;
    };
    const feet = meshesOf(cover, /-foot-/, /^rocker-cover-[LR]$/);
    assert.equal(feet.length, 2, `rocker-cover-${bank} foots on ${feet.length} pads; the joint this cover was built on stands on the fore and aft bulkhead crowns, and slice 80's rim adds sealing land under the flanks without adding a foot (issue #80)`);
    // The joint this cover publishes: 4 seats in the corners of each footed leg. They are
    // published, not drawn - issue #80 carries the drilled holes a fastener stands in, and a cap
    // screw long enough to thread into this crown would end up inside iron neither the flanges
    // nor the crown has machined. Gating every seat onto crown land is the law a drawn bolt has
    // to satisfy first, so the seats are measured here exactly as drawn iron would be.
    const seats = lay2.seats;
    assert.equal(seats.length, feet.length * 4,
      `bank ${bank} publishes ${seats.length} cover seats for ${feet.length} footed legs: 4 per leg is the joint this cover is built on`);
    for (const s of seats)
      assert.ok(Math.abs(s.along - (lay2.footA + C.foot)) < EPS,
        `bank ${bank} seat x ${s.x.toFixed(4)} out ${s.out.toFixed(4)} stands at along ${s.along.toFixed(4)}, not on the cover foot top face ${lay2.footA.toFixed(4)} + ${C.foot}`);
    for (const o of feet) {
      const b = frameBox(o, bank);
      const foot = lay2.feet.find((q) => q.name === o.name);
      assert.ok(foot, `${o.name} is drawn but ohvCoverLayout().banks.${bank}.feet does not publish it`);
      for (const face of ['x0', 'x1', 'along0', 'along1', 'out0', 'out1'])
        assert.ok(Math.abs(b[face] - foot[face]) < 1e-3, `${o.name} reads ${face} ${b[face].toFixed(4)} against the published pad ${foot[face].toFixed(4)}`);
      const land = lay2.land.find((q) => q.name === foot.land);
      assert.ok(land, `${o.name} names land "${foot.land}" that ohvCoverLayout().banks.${bank}.land does not publish`);
      assert.ok(foot.x0 >= land.x0 - EPS && foot.x1 <= land.x1 + EPS && foot.out0 >= land.out0 - EPS && foot.out1 <= land.out1 + EPS,
        `${o.name} ${fmt(foot)} reaches past the ${land.owner} land patch ${fmt(land)} it stands on`);
      let on = 0, total = 0;
      const misses = [];
      for (let x = foot.x0; x <= foot.x1 + EPS; x += 0.5) {
        for (let v = foot.out0; v <= foot.out1 + EPS; v += 0.5) {
          const f = { x, out: v, along: lay2.footA };
          total += 1;
          const c = crownAt(f);
          if (c && Math.abs(c.along - lay2.footA) < 1e-3) on += 1;
          else if (misses.length < 3) misses.push(`x ${x.toFixed(2)} out ${v.toFixed(2)} -> ${c ? `crown at ${c.along.toFixed(2)} (${c.owner})` : 'no iron'}`);
        }
      }
      assert.equal(on, total, `${o.name} stands on land at ${on} of ${total} sampled points; misses: ${misses.join('; ')} - a cover pad that floats over open crown cannot seal (the rim slice 80 machined is what this pad and its neighbours stand on)`);
      const onPad = seats.filter((s) => s.x >= foot.x0 - EPS && s.x <= foot.x1 + EPS && s.out >= foot.out0 - EPS && s.out <= foot.out1 + EPS);
      assert.ok(onPad.length >= 2, `${o.name} carries ${onPad.length} bolt seats on it: a footed leg has to be held down at more than one point`);
      for (const s of onPad) {
        const c = crownAt({ ...s, along: lay2.footA });
        assert.ok(c && Math.abs(c.along - lay2.footA) < 1e-3,
          `a bolt at x ${s.x.toFixed(4)} out ${s.out.toFixed(4)} on ${o.name} seats on ${c ? `iron crowned at ${c.along.toFixed(4)} (${c.owner})` : 'no iron'}, not at the cover's foot plane ${lay2.footA.toFixed(4)}`);
        assert.ok(String(c.owner).startsWith(`chimney-${bank}-`),
          `a bolt at x ${s.x.toFixed(4)} out ${s.out.toFixed(4)} seats on ${c.owner}: only the fore/aft bulkhead crowns carry land wide enough for a bolt hex (issue #80 measures the gallery spine crown at 0.3000 cm, narrower than any hex)`);
      }
    }
    const spineLand = lay2.land.find((q) => /gallery/.test(q.owner));
    assert.ok(spineLand, `bank ${bank} publishes no gallery land patch to keep bolt seats off`);
    const spine = seats.filter((s) => s.out >= spineLand.out0 - EPS && s.out <= spineLand.out1 + EPS && s.x >= spineLand.x0 - EPS && s.x <= spineLand.x1 + EPS);
    assert.equal(spine.length, 0, `bank ${bank}: ${spine.length} bolt seat(s) stand over the pushrod gallery spine crown, which tmp/v8-8n-land.out measured 0.3000 cm wide - no bolt hex fits on it (issue #80)`);
    const legs = seats.filter((s) => Math.abs(s.x) > 22);
    assert.equal(legs.length, seats.length, `bank ${bank}: ${seats.length - legs.length} of ${seats.length} seats stand inboard of the footed legs, where tmp/v8-8n-land.out measured no crown land when this joint was designed; slice 80's rim seals that band but carries no bolt (issue #80)`);
    console.log(`${LAW} foot ${bank}: ${feet.length} pads, ${seats.length} bolt seats all on the fore/aft bulkhead crowns, foot plane ${lay2.footA.toFixed(4)}, land out to ${Math.max(...lay2.land.map((q) => q.out1)).toFixed(4)} against cavity out ${lay2.cavity.out1.toFixed(4)}`);
  }
});

/** (7) The cover is cast iron and head iron occupy different space. */
test(`${LAW} stand: no cover iron is cast inside the head it bolts onto, and unseated cover iron keeps cover castAir off that head`, () => {
  const C = SPEC.variants.ohv.cover;
  const lay = ohvCoverLayout('ohv', STEPS);
  const { heads } = build();
  for (const bank of banks) {
    const footA = lay.banks[bank].footA;
    const cover = heads.getObjectByName(`rocker-cover-${bank}`);
    assert.ok(cover, `rocker-cover-${bank} missing`);
    const iron = meshesOf(cover, /.*/, /^rocker-cover-[LR]$/).filter((o) => !o.isInstancedMesh);
    // the casting this cover bolts onto, and only the casting: the instanced deck bolts and the
    // copper gasket rings are iron too but they are not the head this law keeps cover iron off
    const casting = heads.getObjectByName(`head-${bank}`);
    assert.ok(casting, `no head-${bank} casting to bolt this cover onto`);
    const headIron = meshesOf(casting, /.*/);
    const tris = trisOf(casting);
    const up = V3(bankUp(bank));
    // A mating face is coincident ON PURPOSE: the cover's foot face stands ON the crown plane
    // it bolts onto, so a probe that counted a head face at the vertex's own plane would read
    // the joint the cover exists to make as interpenetration. The probe therefore starts DELTA
    // below the point and counts only crossings from 2*DELTA up: iron a cover vertex is really
    // inside still shows up (its own plane is below DELTA deep, the enclosing face above), and
    // the cover's own foot plane (clause 5: no cover solid dips under it) keeps the seam honest.
    const DELTA = 1e-3;
    let inside = 0, tested = 0, worst = null;
    for (const o of iron) {
      o.updateWorldMatrix(true, false);
      const pos = o.geometry.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        const p = v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        const hits = raycast(tris, p.clone().addScaledVector(up, -DELTA), up, 2 * DELTA, 8);
        tested += 1;
        if (hits.length % 2 === 1) {
          inside += 1;
          if (!worst) worst = `${o.name} at along ${p.dot(up).toFixed(4)} out ${p.dot(V3(bankOut(bank))).toFixed(4)}: the first head face above it is ${hits[0].label}`;
        }
      }
    }
    assert.equal(inside, 0, `rocker-cover-${bank} carries ${inside} cover point(s) inside head iron (${worst}) - a cover cannot be cast through the casting it seals`);
    // castAir: the head iron that rises INTO the cover's volume - here the five rocker-shaft
    // boots per bank, since tmp/v8-8n-crown2.out measured every other head plane topping at or
    // under machinedTopA - keeps cover castAir off the cover's own iron.
    const coverShell = newShell();
    for (const o of iron) shellAdd(coverShell, o);
    const rising = headIron.filter((o) => frameBox(o, bank).along1 > footA + DELTA);
    assert.ok(rising.length >= 5, `bank ${bank}: only ${rising.length} drawn head meshes rise above the cover's foot plane ${footA.toFixed(4)}; the five rocker-shaft boots this cover stands between have to be measured against its iron`);
    let tightest = { d: Infinity, who: '', off: '' };
    for (const o of rising) {
      const r = closestToShell(o, coverShell);
      if (r.d < tightest.d) tightest = { d: r.d, who: o.name, off: r.into ?? '' };
      assert.ok(r.d >= C.castAir - 1e-3,
        `head part ${o.name} stands ${r.d.toFixed(4)} cm off cover iron ${r.into ?? ''} of rocker-cover-${bank}, inside the ${C.castAir} cm SPEC.variants.ohv.cover.castAir this cover publishes for head iron it does not seat on`);
    }
    // and the flank wall beside the one gallery crown this cover does not sit on
    const spine = lay.banks[bank].land.find((q) => /gallery/.test(q.owner));
    assert.ok(spine, `bank ${bank} publishes no gallery land patch to keep cover iron off`);
    const beside = lay.banks[bank].cavity.out1 - spine.out1;
    assert.ok(beside >= C.castAir - EPS,
      `rocker-cover-${bank} bounds its cavity at out ${lay.banks[bank].cavity.out1.toFixed(4)} against the pushrod gallery crown at out ${spine.out1.toFixed(4)}: ${beside.toFixed(4)} cm of iron-to-iron air is under the ${C.castAir} cm castAir this variant publishes`);
    console.log(`${LAW} stand ${bank}: ${tested} cover points probed against ${tris.length} head-iron triangles, 0 inside; ${rising.length} head meshes rise above the foot plane, tightest cover castAir ${tightest.d.toFixed(4)} cm at ${tightest.who} -> ${tightest.off}; flank wall beside the gallery crown ${beside.toFixed(4)} cm`);
  }
});

/** (8) The part is a service item the shell can name, label and take off. */
test(`${LAW} view: a rocker cover is an inspectable member that leaves with the head it bolts onto`, () => {
  const rule = explodeRuleFor('rocker-cover-L');
  assert.ok(rule, 'explodeRules() claims no rocker cover: src/ui/viewControls.js only puts a member with a teardown family on the PART INSPECTION menu, so a drawn cover nobody can take off is not hardware');
  assert.ok(/^(bank-L|bank-R|top)$/.test(rule.family), `rocker-cover-L explodes in family ${rule.family}; a cover bolted onto one bank's crown leaves up its own bank's build axis or the top axis`);
  for (const bank of banks) {
    const label = partLabel(`rocker-cover-${bank}`);
    assert.notEqual(label, `rocker-cover-${bank}`, `partLabel answers rocker-cover-${bank} with its own name: src/ui/viewControls.js drops unlabelled parts from the menu`);
    assert.ok(/cover/i.test(label) && label.includes(bank === 'L' ? 'left' : 'right'), `partLabel names rocker-cover-${bank} "${label}"`);
  }
});

/** (9) The ledger says what this variant still owes, and it is no longer the covers. */
test(`${LAW} ledger: the covers leave pendingHardware and the missing sealing land is named`, () => {
  const pend = SPEC.variants.ohv.pendingHardware ?? [];
  assert.ok(!pend.some((p) => /^covers$/i.test(String(p.family ?? p))),
    `SPEC.variants.ohv.pendingHardware still names ${JSON.stringify(pend.find((p) => /^covers$/i.test(String(p.family ?? p))))}: slice 8N draws one rocker cover per bank, so that entry is no longer the measured gap (test/ohv-valve.test.mjs gates the list against the drawn count)`);
  const C = SPEC.variants.ohv.cover;
  assert.ok(C?.pendingLand, 'SPEC.variants.ohv.cover names no pendingLand: slice 80 closed the sealing land, but the drilled roof/fastener holes and the cover fastener family are still owed on #80 and the spec has to say so');
  assert.ok(/#80/.test(String(C.pendingLand?.issue ?? '')), `SPEC.variants.ohv.cover.pendingLand names issue "${C.pendingLand?.issue}", not #80, which files the inboard sealing land this cover needs`);
  assert.ok(typeof C.pendingLand.why === 'string' && C.pendingLand.why.length > 40, 'pendingLand names no reason a reader can check');
  const lay = ohvCoverLayout('ohv', STEPS);
  for (const bank of banks) {
    const cav = lay.banks[bank].cavity;
    const land = lay.banks[bank].land;
    const rim = ohvSealRim('ohv').banks[bank];
    const want = 3 + 1 + rim.legSegments.length + rim.tabs.length;
    assert.equal(land.length, want,
      `ohvCoverLayout().banks.${bank}.land publishes ${land.length} patches; since slice 80 closed the land it carries the fore bulkhead crown, the aft bulkhead crown and the pushrod gallery spine crown plus the machined rim (inband, ${rim.legSegments.length} leg segments, ${rim.tabs.length} corner tabs) = ${want}`);
    const covered = land.reduce((acc, p) => Math.max(acc, p.out1), -Infinity);
    const coveredIn = land.reduce((acc, p) => Math.min(acc, p.out0), Infinity);
    assert.ok(covered >= cav.out1 + lay.wall - EPS,
      `the land patches of bank ${bank} reach out ${covered.toFixed(4)} while the cover's outboard wall outer face stands at ${(cav.out1 + lay.wall).toFixed(4)}: tmp/v8-8n-land.out filed that shortfall as issue #80 and slice 80 machined the rim to close it - the ledger may not un-close it`);
    assert.ok(coveredIn <= cav.out0 - lay.wall + EPS,
      `the land patches of bank ${bank} reach in to ${coveredIn.toFixed(4)} while the cover's inboard wall outer face stands at ${(cav.out0 - lay.wall).toFixed(4)}: the inboard flank land issue #80 filed is closed, and the layout has to carry it`);
    assert.ok(land.some((p) => /gallery/.test(p.owner)), `bank ${bank} land names no pushrod gallery crown`);
    assert.ok(land.some((p) => /^seal-rim-/.test(p.owner)),
      `bank ${bank} land names no seal-rim patch: the rim issue #80 machines has to be published by ohvCoverLayout(), not only drawn by src/render/heads.js`);
  }
});
