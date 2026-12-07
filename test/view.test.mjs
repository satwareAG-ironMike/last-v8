// View-control unit: CUTAWAY, EXPLODED VIEW / ASSEMBLE, PART INSPECTION.
//
// Everything here is measured against the scene graph the renderer really builds
// (real meshes, real triangles, a real THREE.PerspectiveCamera driven by the real
// camera rig). Four claims carry the unit:
//
//  1. CUTAWAY is one plane containing the crank axis, derived from the published
//     home view - and the camera always stands on the side that gets removed,
//     which is what makes a section a section.
//  2. EXPLODED VIEW is a chain, not a scatter: along each family's own build axis
//     consecutive levels of the teardown are separated by at least `clearance`,
//     measured on the members' REAL triangles, in the exploded state, not in a
//     plan.
//  3. Nothing leaves the cell: no member sinks through the floor plate, none
//     comes to rest inside the stand hardware the assembled engine is clamped by,
//     and the whole exploded union is framed uncropped by the published rig.
//  4. ASSEMBLE is exactly reversible: the tree, every local transform and the
//     camera pose come back byte-for-byte.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { SPEC, bankPoint, wrap720 } from '../src/engine/spec.js';
import { plugStack } from '../src/engine/plug.js';
import { totalAdvance } from '../src/engine/ignition.js';
import { createEngineState } from '../src/engine/animation.js';
import { oilModel } from '../src/engine/oil.js';
import { bboxRadius, cutawaySpecs, cutawayWindow, explodeDirection, explodeOffsets, explodeRuleFor, explodeRules, explodeSpecs, framingRange, inArc, mountClearLift, partBank, partLabel, signedOff } from '../src/engine/view.js';
import { clampFocus, createCameraRig } from '../src/ui/cameraRig.js';
import { buildMembers, createViewControls, measureExtent, mountHardware } from '../src/ui/viewControls.js';
import { engineUnits, proxyMaterials } from './support/engine-triangles.mjs';
import { createStand } from '../src/render/stand.js';

const V = SPEC.view;
const FLOOR = SPEC.stand.floorZ;
const ASPECT = V.aspect;
const W = 1280;
const H = Math.round(W / ASPECT);
const EPS = 1e-9;

/** src/render/plugs.js, or null on a tree that has not written the renderer yet. */
const plugs = await import('../src/render/plugs.js')
  .then((m) => m.createPlugs ?? null)
  .catch(() => null);
const NO_PLUGS =
  'the engine builds no spark-plug assembly: src/render/plugs.js and its registration in src/main.js are what row A2-G3 still needs';

/** The world main.js builds: the casting, the four assemblies and the stand. */
function buildWorld() {
  const materials = proxyMaterials();
  const units = engineUnits(materials);
  const engine = units.block;
  engine.name = 'v12-block';
  engine.add(units.cranktrain, units.valvetrain, units.heads, units.manifolds, units.oil, units.coolant);
  // the OHV variant's own oil ways (2N-4e), present once the renderer exists:
  // they are members of the inspected assembly even while the DOHC variant
  // rides, gated by one group flag in src/main.js, so the audit below sees them.
  if (units.ohvOil) engine.add(units.ohvOil);
  // The plugs are service parts, not head internals: they join as their own named
  // assembly, exactly like the valvetrain does, so buildMembers sees each of the
  // twelve as a member. Guarded, because the laws that measure them have to be able
  // to name the missing renderer instead of taking this whole unit down with it.
  const plugUnit = plugs ? plugs(materials) : null;
  if (plugUnit) engine.add(plugUnit.group);
  engine.updateMatrixWorld(true);
  const scene = new THREE.Scene();
  scene.add(engine);
  const { group: stand } = createStand(materials);
  stand.updateMatrixWorld(true);
  scene.add(stand);
  const camera = new THREE.PerspectiveCamera(V.fov, ASPECT, 0.5, 3000);
  const rig = createCameraRig(camera);
  rig.update(0);
  const view = createViewControls({ engine, materials, rig, camera, scene, stand });
  return { engine, materials, scene, stand, camera, rig, view, plugUnit };
}

const world = buildWorld();
const { engine, materials, scene, stand, camera, rig, view, plugUnit } = world;

/** Fingerprint of the whole engine tree: identity, parent, and local transforms. */
const fingerprint = () => {
  const rows = [];
  engine.traverse((o) => {
    rows.push(`${o.name}|${o.parent?.name ?? ''}|${o.position.toArray().map((n) => n.toFixed(9))}|${o.quaternion.toArray().map((n) => n.toFixed(9))}|${o.scale.toArray().map((n) => n.toFixed(9))}`);
  });
  return rows.join('\n');
};

// The pristine tree, captured before a single explode has ever run. Comparing an
// assembled state only against "whatever the previous teardown produced" cannot
// see a teardown that reorders deterministically: reversing the rebuilt child list
// is IDEMPOTENT, so pre- and post-state match and every assertion stays green
// (tmp/mutate-view.sh M18). The reference has to be the tree as built.
const PRISTINE = fingerprint();

// The stand hardware that grips the engine, measured ONCE on the pristine
// assembled world - before any test has exploded or hoisted anything. It has to
// be measured there: "mount hardware" is by definition the hardware the casting
// is clamped by, and the whole point of the hoist law is that the exploded
// chain has to clear it. Measuring it after a test has left the engine
// separated returns nothing (that is how the first run of this unit reported
// "0 mounts": an earlier subtest threw mid-explode and never collapsed back).
const MOUNTS = mountHardware(stand, engine);

/** Live world box of a member, ancestors included. */
const liveBox = (name) => {
  const obj = view.members.get(name);
  obj.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(obj);
};
const boxArray = (b) => ({ min: b.min.toArray(), max: b.max.toArray() });
const corners = (b) => {
  const out = [];
  for (const x of [b.min.x, b.max.x]) {
    for (const y of [b.min.y, b.max.y]) {
      for (const z of [b.min.z, b.max.z]) out.push(new THREE.Vector3(x, y, z));
    }
  }
  return out;
};
const ease = (frames = 400) => {
  for (let i = 0; i < frames; i++) view.update(1 / 60);
};
const screenOf = (p) => {
  const ndc = p.clone().project(camera);
  return { x: ((ndc.x + 1) / 2) * W, y: ((1 - ndc.y) / 2) * H, ndc };
};

// =========================================================== 1. cutaway plane ===
test('cutaway: one plane through the crank axis, derived from the home view', (t) => {
  const c = cutawaySpecs();
  // the crank axis IS the world X axis, so a plane containing it has no X term
  assert.ok(Math.abs(c.normal[0]) < EPS, 'cutaway normal must be perpendicular to the crank axis');
  const eye = new THREE.Vector3(...V.homePos);
  const focus = new THREE.Vector3(...V.homeTarget);
  const d = focus.clone().sub(eye);
  const want = new THREE.Vector3(0, d.y, d.z).normalize(); // lateral part of eye->focus
  const got = new THREE.Vector3(...c.normal);
  // the kept half is the far side: the normal IS the lateral view direction, so
  // the section face turns towards the camera that asked for the cutaway
  // issue #133: the lateral view direction is what the cut wants, but only as far as the plugs this
  // tree draws can survive the cut. The law reads the clamp instead of denying it - the normal IS the
  // lateral view direction when that direction is admissible, and the nearest admissible azimuth when
  // it is not, never an azimuth nobody derived.
  const off = Math.abs(signedOff(c.azimuthDeg, c.wantedDeg));
  t.diagnostic(
    `cutaway azimuth: camera wanted ${c.wantedDeg.toFixed(6)} deg, using ${c.azimuthDeg.toFixed(6)} deg ` +
      `(${off.toFixed(6)} deg off, clamped=${c.clamped}, admissible=${c.admissible}); window ` +
      `${c.azimuthWindow.banks.map((b) => `${b.bank} arc [${b.fromDeg.toFixed(3)}, ${b.toDeg.toFixed(3)}] on gap y ${b.point.y.toFixed(2)} z ${b.point.z.toFixed(3)} r ${b.radiusCm.toFixed(3)}`).join(', ')}; ` +
      `camera arc [${c.azimuthWindow.eye.fromDeg.toFixed(3)}, ${c.azimuthWindow.eye.toDeg.toFixed(3)}]`
  );
  assert.ok(
    c.admissible,
    `no azimuth keeps a spark-plug bank whole and the camera removed for this pose: wanted ` +
      `${c.wantedDeg.toFixed(3)} deg, admissible=${c.admissible}`,
  );
  if (!c.clamped) {
    assert.ok(got.angleTo(want) < 1e-6, `normal must be the lateral view direction, angle ${got.angleTo(want).toFixed(6)}`);
  } else {
    const wantAngle = (off * Math.PI) / 180;
    assert.ok(
      Math.abs(got.angleTo(want) - wantAngle) < 1e-9,
      `the normal is ${got.angleTo(want).toFixed(6)} rad off the lateral view direction while the ` +
        `derived window turns it by ${wantAngle.toFixed(6)} rad - the clamp is the only rotation allowed`,
    );
    assert.ok(c.azimuthWindow.banks.some((b) => inArc(c.azimuthDeg, b)) && inArc(c.azimuthDeg, c.azimuthWindow.eye),
      `the clamped azimuth ${c.azimuthDeg.toFixed(6)} deg stands in no admissible arc`);
  }
  const plane = new THREE.Plane(got, c.constant);
  // the camera stands in the half that is removed - otherwise it is not a cutaway
  assert.ok(plane.distanceToPoint(eye) < 0, 'the home eye must be on the clipped side');
  // the plane contains the crank centreline: every point of the X axis lies on it
  for (const x of [-24, 0, 24]) assert.ok(Math.abs(plane.distanceToPoint(new THREE.Vector3(x, 0, 0))) < 1e-9, `plane misses the crank axis at x=${x}`);
  // azimuth is the same polar convention src/engine/spec.js uses for bore axes
  assert.ok(Math.abs(c.azimuthDeg - (Math.atan2(c.normal[1], c.normal[2]) * 180) / Math.PI) < 1e-9);
  // the section follows the hoist: constant = -normal . (0,0,lift)
  const lifted = cutawaySpecs({ lift: 34.25 });
  assert.ok(Math.abs(lifted.constant - -(lifted.normal[2] * 34.25)) < EPS);
  assert.ok(Math.abs(lifted.normal[2] - c.normal[2]) < EPS, 'the cut angle must not change with the hoist');
  // a live pose gives its own plane: the rig decides, not a memorised tuple
  const other = rig.state();
  const c2 = cutawaySpecs({ eye: other.eye.toArray(), target: other.focus.toArray() });
  assert.ok(new THREE.Plane(new THREE.Vector3(...c2.normal), c2.constant).distanceToPoint(other.eye) <= EPS);
});

// Rows P2-G3 / A2-G3 ask for a spark flash that reads in CUTAWAY, and a flash can only be
// pictured for a plug the section keeps. Measured in this tree's own Node form: the plane is
// the one src/engine/view.js publishes for the home view, the point is the spark gap
// src/engine/plug.js stands the glow sphere on (SPEC.plug.glowR at plugStack().bottom on
// each published cylinder axis). Blocked by issue #133: the derivation keeps the home eye's
// elevation as well as its lateral part, so the boundary of that plane in the upper half
// space falls between the two bore axes of a 60 deg V and BOTH banks land on the removed
// side. The floor is written at one bank, which is what issue #133's decision delivers, so
// the law does not have to be loosened when the plane is re-derived.
test('cutaway: the published section keeps one bank of spark plugs whole, so a tip flash can be pictured in the section', (t) => {
  const c = cutawaySpecs();
  const plane = new THREE.Plane(new THREE.Vector3(...c.normal), c.constant);
  const st = plugStack();
  const rows = [];
  let kept = 0;
  for (const cyl of SPEC.cylinders) {
    const gap = bankPoint(cyl.bank, st.bottom, 0, SPEC.block.stations[cyl.station]);
    const dist = plane.distanceToPoint(new THREE.Vector3(gap.x, gap.y, gap.z));
    if (dist >= 0) kept += 1;
    rows.push(`cyl${cyl.num} ${cyl.bank} gap ${gap.x.toFixed(1)},${gap.y.toFixed(1)},${gap.z.toFixed(1)} at ${dist.toFixed(2)} cm`);
  }
  const bankWhole = Math.max(SPEC.banks.L.cyls.length, SPEC.banks.R.cyls.length);
  t.diagnostic(
    `cutaway plug census: normal ${JSON.stringify(c.normal)} constant ${c.constant} (azimuth ${c.azimuthDeg.toFixed(3)} deg) keeps ` +
      `${kept} of ${SPEC.cylinders.length} spark gaps against a floor of one bank (${bankWhole}) - ${rows.join('; ')}`
  );
  assert.ok(
    kept >= bankWhole,
    `the published section keeps ${kept} of ${SPEC.cylinders.length} spark plugs: a flash can only be pictured in CUTAWAY for a ` +
      `plug the plane keeps, and this plane's normal azimuth is ${c.azimuthDeg.toFixed(3)} deg while the two bank axes stand at ` +
      `${SPEC.banks.L.az} and +${SPEC.banks.R.az} deg. Issue #133: re-derive cutawaySpecs() so the cut takes the bank the home ` +
      `view stands over and leaves the other bank whole (rows P2-G3 / A2-G3)`
  );
});

// A window is only worth having if the face it produces leaves the flash whole: the kept spark gap
// has to stand at least SPEC.plug.glowR clear of the section plane, or the glow sphere is sawn in
// half and the picture shows half a flash. And the camera that asked for the cut must still be
// standing in the half that is removed.
test('cutaway: the kept spark gap stands the published glow radius clear of the section face', (t) => {
  const c = cutawaySpecs();
  const plane = new THREE.Plane(new THREE.Vector3(...c.normal), c.constant);
  const st = plugStack();
  const rows = [];
  const kept = [];
  for (const bank of c.azimuthWindow.banks) {
    const gap = bankPoint(bank.bank, st.bottom, 0, 0);
    const dist = plane.distanceToPoint(new THREE.Vector3(gap.x, gap.y, gap.z));
    rows.push(`${bank.bank} gap ${gap.y.toFixed(2)},${gap.z.toFixed(3)} at ${dist.toFixed(6)} cm`);
    if (dist >= 0) kept.push({ bank: bank.bank, dist });
  }
  t.diagnostic(`section clearance: ${rows.join('; ')} against glowR ${c.azimuthWindow.glowCm} cm`);
  assert.ok(kept.length >= 1, `the section face leaves no spark gap on the kept side: ${rows.join('; ')}`);
  for (const q of kept)
    assert.ok(
      q.dist >= c.azimuthWindow.glowCm - 1e-9,
      `${q.bank} stands ${q.dist.toFixed(6)} cm off the section face while its glow sphere reaches ` +
        `${c.azimuthWindow.glowCm} cm: the flash would be cut in half`,
    );
  const eye = new THREE.Vector3(...V.homePos);
  assert.ok(plane.distanceToPoint(eye) < 0, 'clamping the azimuth must not move the home eye onto the kept side');
});

// ================================================= 2. clipping stays in engine ===
test('cutaway: the section is private to the engine, and reversible', (t) => {
  // main.js shares ONE material set between every render module: measured, the
  // test stand genuinely uses two of the engine's material objects. Mutating
  // those would cut the stand in half too.
  const shared = new Set();
  engine.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) shared.add(m);
  });
  const standMats = new Set();
  stand.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) standMats.add(m);
  });
  const overlap = [...standMats].filter((m) => shared.has(m));
  assert.ok(overlap.length > 0, 'the world is only a fair test if engine and stand really share materials');

  const originals = new Map();
  engine.traverse((o) => {
    if (o.isMesh) originals.set(o, Array.isArray(o.material) ? o.material.slice() : [o.material]);
  });

  assert.equal(view.setCutaway(true), true);
  const st = view.state();
  assert.ok(st.cutawayPlane, 'cutaway must publish its plane');
  // every engine mesh is on a private, double-sided clone...
  let sectioned = 0;
  engine.traverse((o) => {
    if (!o.isMesh) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    if (list.some((m) => String(m.name).endsWith(':sectioned'))) sectioned += 1;
  });
  assert.equal(sectioned, originals.size, 'every engine mesh must be sectioned, not just some');
  let doubleSided = 0;
  engine.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (String(m.name).endsWith(':sectioned') && m.side === THREE.DoubleSide) doubleSided += 1;
    }
  });
  assert.equal(doubleSided, originals.size, 'a sectioned casting must render its inner wall too, or the cut reads as a hollow void');
  // ...and no material the stand renders carries the clip
  for (const m of overlap) assert.ok(!(m.clippingPlanes?.length > 0), `stand material "${m.name}" was clipped`);
  // the exemption rule of setClipping still applies to the clones it is given
  assert.equal(view.setCutaway(false), false);
  assert.equal(view.state().cutawayPlane, null, 'cutaway off must clear the plane');
  for (const m of overlap) assert.ok(!(m.clippingPlanes?.length > 0));
  let restored = 0;
  engine.traverse((o) => {
    if (!o.isMesh) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const was = originals.get(o);
    if (list.length === was.length && list.every((m, i) => m === was[i])) restored += 1;
  });
  assert.equal(restored, originals.size, 'materials must come back as the original objects');
  t.diagnostic(`engine meshes ${originals.size}, shared-with-stand materials ${overlap.length}`);
});

// ==================================================== 3. the teardown table ===
test('explode table: every rule lands on real parts, and no part is moved twice', () => {
  const rules = explodeRules();
  const names = [...view.members.keys()];
  for (const r of rules) {
    const familyOf = (n) => (typeof r.family === 'function' ? r.family(n) : r.family);
    const hit = names.filter((n) => r.re.test(n) && explodeRuleFor(n)?.family === familyOf(n) && explodeRuleFor(n)?.stage === r.stage);
    assert.ok(hit.length >= 1, `explode rule ${r.re} selects no real member`);
  }
  // one rule per member: the regexes must not overlap each other
  const claimed = new Map();
  for (const name of names) {
    const r = explodeRuleFor(name);
    if (!r) continue;
    const hits = rules.filter((x) => x.re.test(name));
    assert.equal(hits.length, 1, `"${name}" is claimed by ${hits.length} explode rules`);
    claimed.set(name, r);
    assert.ok(explodeDirection(r.family).length === 3);
  }
  assert.ok(claimed.size >= 100, `expected the teardown to cover the internals, got ${claimed.size} members`);
  // disjoint members: no moved part may be an ancestor of another moved part,
  // or an offset would be applied twice through the tree
  for (const [name, obj] of view.members) {
    let p = obj.parent;
    while (p && p !== engine) {
      assert.ok(!view.members.has(p.name) || p.name === name, `"${name}" is nested inside moved member "${p.name}"`);
      p = p.parent;
    }
  }
  // unlabelled castings that are not part of the table stay put on purpose
  for (const name of ['crankcase', 'pan-rails', 'liner-cyl1', 'column-L-16.5', 'web-L-16.5', 'main-neck-x0']) {
    assert.equal(explodeRuleFor(name), null, `${name} must stay with the reference casting`);
    assert.ok(view.members.has(name), `${name} is missing from the assembly`);
  }
  // the stand interfaces are a name's bank either explicitly or by cylinder
  assert.equal(partBank('head-L'), 'L');
  assert.equal(partBank('valve-cyl4-exhaust'), 'R');
  assert.equal(partBank('crankcase'), null);
  // the part's identity string must be the geometry, not a remembered label:
  // it names the pin count and every pin azimuth straight out of SPEC.crank.pinAz
  assert.ok(partLabel('crank').includes(`${SPEC.crank.pinAz.length} pins`), partLabel('crank'));
  assert.ok(SPEC.crank.pinAz.every((a) => partLabel('crank').includes(String(a))), partLabel('crank'));
  assert.ok(partLabel('headers-L').includes(`${SPEC.block.stations.length} into 1`), partLabel('headers-L'));
  assert.ok(partLabel('piston-cyl3').includes('cylinder 3'));
});

// ========================= 3b. the drawn oil network in the menu and the teardown chain ===
// A1-G10 (issue #8) asks for an *inspectable* oil system; issue #125 slice 2H draws it.
// test/oil.test.mjs proves the drawn solid stands on the published centrelines at the
// published radius; this proves the network reaches the user: every route the model publishes
// is a member of the engine, an entry of the inspection menu whose label is a human sentence
// naming that route's own published drilling, and either a level in the teardown chain of the
// part it belongs to or a deliberate void in the reference casting.
// Why the clause has this shape: viewControls drops a member whose partLabel is its own name,
// so a renderer naming a way one thing and view.js another removes it from the menu with no
// failing assert anywhere. That is not hypothetical: while the drawing was being wired the
// probe measured 12 of the 82 drawn ways - every oil-flank-* riser - missing from the menu
// because partLabel did not know the published flank ids, and no existing law noticed. That
// first run was re-recorded under the same file name, so its numbers are not citable; the drop
// is re-measured citably by the negative control (tmp/controls-2h-oilview.mjs, record
// tmp/v12-6o-controls-oilview.out, output-sha256
// 869b6a894a3e1774935175cc94b6bb8d59ad82c258644f1d134fb4277f964770): deleting the flank label
// branch makes this clause name all 12, and the same driver fires the drawing law by renaming a
// mesh away from its route id, the teardown chain by giving a head-bored way another stage, and
// the pump clause by widening the pump body into the crankcase wall.
test('oil network: every published drilling is a member, a labelled menu entry, and a teardown level or a casting void', (t) => {
  const net = oilModel();
  const ways = [net.gallery, net.pickup, net.pump, ...net.sumpFeeds, ...net.mainFeeds,
    ...net.flankRisers, ...net.headGalleries, ...net.crossovers, ...net.camFeeds, ...net.rodFeeds,
    // the OHV variant's own network (slice 2N-4d): it reaches the user through
    // the drawn group src/render/ohv-oil.js builds (2N-4e).
    ...net.ohvGalleries, ...net.ohvRisers, ...net.ohvCamFeeds, ...net.ohvLifterFeeds];
  const menu = new Map(view.inspectables().map((e) => [e.name, e]));
  // How a way reaches the user, derived from the part it is bored in / bolted to - no stage
  // number is typed here: the host part's own level in the table is the answer.
  const hostOf = (r) => {
    // The variant's galleries/risers/feeds are all bored in the drum-side and
    // boss iron of the crankcase casting itself (the risers' pan-level leg is
    // declared 2N-4d: it runs pan air until the skirt iron exists), so none of
    // them travels. Test this BEFORE the kind rules: the variant's journal
    // feeds share the 'cam-feed' kind with the DOHC head-bored ones.
    if (r.id.startsWith('oil-ohv-')) return 'crankcase';
    if (r.kind === 'rod-feed') return `rod-cyl${/cyl(\d+)$/.exec(r.id)[1]}`; // the big end it feeds
    if (r.kind === 'head-gallery' || r.kind === 'crossover' || r.kind === 'cam-feed') return `head-${partBank(r.id)}`; // bored in that head
    if (r.kind === 'pump' || r.kind === 'pickup') return 'oil-pan'; // bolted hardware of the sump
    return 'crankcase'; // gallery, sump drains, main feeds, flank risers: bored in the casting
  };
  const problems = [];
  let travelled = 0, inCasting = 0;
  for (const r of ways) {
    if (!view.members.has(r.id)) { problems.push(`${r.id}: the model publishes this way and the drawn tree has no member named for it`); continue; }
    const e = menu.get(r.id);
    if (!e) { problems.push(`${r.id}: a drawn way with no inspection menu entry (viewControls drops a member whose partLabel is its own id)`); continue; }
    if (!e.label || e.label === r.id) { problems.push(`${r.id}: the menu entry is the bare route id, not a human label`); continue; }
    if (r.drillR > 0 && !e.label.includes(String(r.drillR)))
      problems.push(`${r.id}: the label "${e.label}" does not name the ${r.drillR} cm drilling the route publishes, so it can go stale beside it`);
    const host = hostOf(r);
    const hh = view.offsets.get(host);
    const me = view.offsets.get(r.id);
    if (!hh) {
      // the host itself stays with the datum, so a way bored in it must not be pulled away
      if (me) problems.push(`${r.id}: it travels at family ${me.family} stage ${me.stage} while "${host}", the metal it is bored in, stays put`);
      else inCasting += 1;
      continue;
    }
    if (!me) { problems.push(`${r.id}: "${host}" is a level of the teardown chain and this way bored in / bolted to it is not`); continue; }
    if (me.family !== hh.family || me.stage !== hh.stage)
      problems.push(`${r.id}: it travels at family ${me.family} stage ${me.stage} while ${host}, the part it belongs to, travels at ${hh.family} stage ${hh.stage}`);
    travelled += 1;
  }
  assert.equal(problems.length, 0, `${problems.length} published oil way(s) do not reach the user:\n  ${problems.slice(0, 8).join('\n  ')}`);
  assert.equal(travelled + inCasting, ways.length, `only ${travelled + inCasting} of ${ways.length} published ways were classified`);
  t.diagnostic(`oil wiring audit: ${ways.length} published ways (${travelled} travel with the part they belong to, ${inCasting} stay as voids in the reference casting), ${menu.size} menu entries`);
});

// ============================================ 4. the chain law, live measured ===
test('explode: the chain fans out along each build axis and never folds back', (t) => {
  view.explode();
  ease();
  assert.ok(view.state().fraction > 0.999, 'the easing must reach the fully exploded state');

  const byFamily = new Map();
  for (const [name, off] of view.offsets) {
    if (!byFamily.has(off.family)) byFamily.set(off.family, []);
    byFamily.get(off.family).push({ name, ...off });
  }
  const S = explodeSpecs();
  let tightest = Infinity;
  let where = null;
  for (const [family, list] of byFamily) {
    const dir = explodeDirection(family);
    // live triangles at the exploded spot: a Box3 projected on a diagonal axis
    // inflates the part (its corners project further than any of its triangles)
    const ranges = list.map((m) => ({ ...m, ext: measureExtent(view.members.get(m.name), dir) }));
    const stages = [...new Set(list.map((m) => m.stage))].sort((a, b) => a - b);
    assert.ok(stages.length >= 1);
    // monotone: a level installed further outboard never travels less
    let prevDist = -Infinity;
    for (const stage of stages) {
      const d = ranges.filter((m) => m.stage === stage).map((m) => view.offsets.get(m.name).dist);
      assert.equal(new Set(d).size, 1, `stage ${stage} of ${family} must travel as one level`);
      assert.ok(d[0] >= prevDist - EPS, `${family} stage ${stage} travels ${d[0]} after a level at ${prevDist}`);
      prevDist = d[0];
    }
    // separation: projections of consecutive levels along the build axis
    const levels = stages.map((stage) => {
      const at = ranges.filter((m) => m.stage === stage);
      return { stage, near: Math.min(...at.map((m) => m.ext.near)), far: Math.max(...at.map((m) => m.ext.far)) };
    });
    for (let i = 1; i < levels.length; i++) {
      const gap = levels[i].near - levels[i - 1].far;
      assert.ok(gap >= S.clearance - 1e-6, `${family} stage ${levels[i - 1].stage}->${levels[i].stage} gap ${gap.toFixed(2)} cm < clearance ${S.clearance}`);
      if (gap < tightest) {
        tightest = gap;
        where = `${family} ${levels[i - 1].stage}->${levels[i].stage}`;
      }
    }
    // every member must travel at least the stage ladder it was given
    for (const m of ranges) assert.ok(m.dist >= m.stage * S.gap - EPS, `${m.name} stage ${m.stage} moved ${m.dist}`);
    // siblings of one interface travel as ONE level: a stage never splits into
    // two different travels. It MAY share a travel with the stage before it -
    // the monotone carry below the chain law raises a level that would otherwise
    // fold back onto its neighbour, and when it does, two stages legitimately
    // arrive at the same distance (measured: `down` stage 2 and 3 both 21.90 cm,
    // `bank-L` stage 7 and 8 both 58.88 cm). What must never happen is a family
    // with more distinct travels than stages, i.e. a level torn apart.
    const distinct = new Set(list.map((m) => view.offsets.get(m.name).dist)).size;
    assert.ok(distinct <= stages.length, `${family}: ${stages.length} stages but ${distinct} different travels - the level grouping is broken`);
  }
  assert.ok(tightest >= S.clearance - 1e-6);
  // An absolute floor on top of the relative one, measured in SCREEN pixels. The
  // separation law and this test would otherwise read the SAME published constant:
  // poke clearance to 0 and every assertion still passes, which is exactly what
  // tmp/mutate-view.sh M01 measured on the first run (tightest gap -0.00 cm). A
  // teardown whose levels are not a few pixels apart on screen is not a teardown.
  const st4 = rig.state();
  const cmPerPx = (2 * st4.dist * Math.tan((V.fov / 2) * (Math.PI / 180))) / H;
  const tightestPx = tightest / cmPerPx;
  assert.ok(tightestPx >= 4, `tightest exploded gap ${tightest.toFixed(2)} cm is ${tightestPx.toFixed(2)} px at the published framing (${cmPerPx.toFixed(3)} cm/px): not legible`);
  t.diagnostic(`families ${byFamily.size}, tightest axis gap ${tightest.toFixed(2)} cm = ${tightestPx.toFixed(1)} px at ${tightestPx > 0 ? where : where}`);
  view.assemble();
  ease(600);
});

// ============================================ 5. the exploded assembly, in place ===
test('explode: the assembly stays inside the cell and clear of the stand', (t) => {
  const mounts = MOUNTS;
  assert.ok(mounts.length >= 5, `expected the stand hardware that grips the engine, got ${mounts.length}`);
  view.explode();
  ease();
  const S = explodeSpecs();
  const floor = FLOOR + S.floorMargin;
  let lowest = Infinity;
  for (const name of view.members.keys()) {
    const b = liveBox(name);
    lowest = Math.min(lowest, b.min.z);
  }
  assert.ok(lowest >= floor - EPS, `exploded member at z ${lowest.toFixed(2)} is under the floor guard ${floor}`);
  assert.ok(view.lift > 0, 'the down chain must force a hoist');

  // the hoist is derived, and the mount law is the reason it is what it is
  // directly: every member is separated from every mount box on at least one axis
  let worst = Infinity;
  let pair = null;
  for (const name of view.members.keys()) {
    const b = liveBox(name);
    for (const m of mounts) {
      const mb = new THREE.Box3(new THREE.Vector3(...m.min), new THREE.Vector3(...m.max));
      const gapX = Math.max(mb.min.x - b.max.x, b.min.x - mb.max.x);
      const gapY = Math.max(mb.min.y - b.max.y, b.min.y - mb.max.y);
      const gapZ = Math.max(mb.min.z - b.max.z, b.min.z - mb.max.z);
      const sep = Math.max(gapX, gapY, gapZ); // axes already clear read as a positive gap
      if (sep < worst) {
        worst = sep;
        pair = `${name} vs ${m.name}`;
      }
    }
  }
  assert.ok(worst >= SPEC.stand.minAir - EPS, `exploded member touches the stand mount: ${pair} at ${worst.toFixed(2)} cm`);

  // and nothing may sit below the floor plate at any point of the easing either
  view.assemble();
  for (let i = 0; i <= 400; i++) {
    view.update(1 / 60);
    for (const name of view.offsets.keys()) {
      const b = liveBox(name);
      assert.ok(b.min.z >= FLOOR - EPS, `mid-collapse "${name}" at z ${b.min.z.toFixed(2)} is under the floor plate`);
    }
  }
  t.diagnostic(`lift ${view.lift.toFixed(2)} cm from a floor guard at ${floor}, mount boxes ${mounts.length}, tightest member/mount separation ${worst.toFixed(2)} cm at ${pair}`);
});

// ==================================================== 6. framing and cropping ===
test('explode: the published rig frames the whole exploded union uncropped', () => {
  const bounds = view.explodedBounds();
  const law = framingRange(bounds.radius);
  assert.ok(law >= V.distMin - EPS && law <= V.distMax + EPS, `framing range ${law} outside the rig limits`);
  // the law's margin has to survive its own clamps: if the published distMax is
  // what limits the teardown, that is a coupling the contract must name rather
  // than a framing that quietly gives up its margin (tmp/mutate-view.sh M02:
  // clearance 10 drives radius 152.2 -> want 430.7 -> clamped to 420).
  const unclamped = framingRange(bounds.radius, { distMin: 0, distMax: Number.POSITIVE_INFINITY });
  assert.ok(Math.abs(law - unclamped) < 1e-6, `framing is clamped: the body wants ${unclamped.toFixed(1)} cm of range and distMax is ${V.distMax}`);
  // monotone and conservative: a bigger body needs a further camera
  assert.ok(framingRange(10) < framingRange(40) && framingRange(40) < framingRange(200));
  const view2 = view.explode();
  ease();
  assert.ok(Math.abs(view2.radius - bounds.radius) < 1e-6);
  const st = rig.state();
  assert.ok(Math.abs(st.dist - law) < 0.5, `rig framed at ${st.dist}, law says ${law}`);
  assert.ok(st.dist <= V.distMax + EPS && st.dist >= V.distMin - EPS);
  assert.ok(st.eye.z >= FLOOR + V.eyeMin - EPS, 'framing an exploded engine must not put the eye under the floor plate');
  let worst = 0;
  const b = new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max));
  for (const c of corners(b)) {
    const p = c.project(camera);
    worst = Math.max(worst, Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
  }
  assert.ok(worst <= 1 - 1e-6, `exploded corners reach |ndc| ${worst.toFixed(3)} - something is cropped`);
  view.assemble();
  ease(600);
});

// ================================================= 7. ASSEMBLE is reversible ===
test('assemble: the tree, the transforms and the camera come back exactly', () => {
  rig.reset();
  rig.update(0);
  view.setCutaway(true); // the user had the section open
  const before = fingerprint();
  const pose = JSON.stringify(rig.state());
  const engineZ = engine.position.z;
  const matOf = new Map();
  engine.traverse((o) => {
    if (o.isMesh) matOf.set(o, o.material);
  });

  view.explode();
  ease();
  assert.equal(view.state().cutaway, false, 'EXPLODED VIEW must close the cutaway: measured, an open cut eats 38 exploded members');
  const moved = view.state().moved;
  assert.equal(moved, view.offsets.size);
  assert.ok(engine.position.z > engineZ, 'the hoist must lift the assembly');

  view.assemble();
  ease(600);
  const st = view.state();
  assert.equal(st.fraction, 0);
  assert.equal(st.moved, 0, 'the wrappers must be released, not left in the tree');
  assert.equal(engine.position.z, engineZ, 'the hoist must be given back exactly');
  assert.equal(before, PRISTINE, 'the tree was not pristine before the explode: an earlier teardown already permuted it');
  assert.equal(fingerprint(), before, 'ASSEMBLE must restore the tree byte-for-byte, in order');
  assert.equal(fingerprint(), PRISTINE, 'ASSEMBLE must come back to the tree as built, not to a reordered one');
  assert.equal(JSON.stringify(rig.state()), pose, 'the camera pose the user had must come back');
  assert.equal(view.state().cutaway, true, 'ASSEMBLE must restore the cutaway state the user had');
  let same = 0;
  engine.traverse((o) => {
    if (o.isMesh && matOf.get(o) === o.material) same += 1;
  });
  assert.equal(same, matOf.size);
  view.setCutaway(false);
});

// ================================================= 8. part inspection & picking ===
test('inspection: every menu entry is a real part, framed by a legal pose', (t) => {
  const entries = view.inspectables();
  assert.ok(entries.length > 100, `the inspection menu should cover the assembly, got ${entries.length}`);
  let bad = 0;
  for (const e of entries) {
    const r = view.focusPart(e.name);
    if (!r) {
      bad += 1;
      continue;
    }
    const st = rig.state();
    assert.ok(st.dist >= V.distMin - EPS && st.dist <= V.distMax + EPS, `${e.name} framed outside the rig limits: ${st.dist}`);
    assert.ok(st.eye.z >= FLOOR + V.eyeMin - EPS, `${e.name} framing puts the eye under the floor plate`);
    assert.ok(r.label && r.label !== e.name, `${e.name} has no human label`);
    assert.ok(r.meshes >= 1, `${e.name} resolves to no mesh`);
    const box = liveBox(e.name);
    const fit = bboxRadius(boxArray(box));
    assert.ok(Math.abs(fit.radius - r.radius) < 0.02, `${e.name} radius ${r.radius} vs measured ${fit.radius}`);
    // the range focusPart publishes is the framing law's own answer, so IT has to
    // be inside the rig limits. The rig clamps its goal as well, which is defence
    // in depth - but if the law hands back 5.7 cm for a drain plug, the part is
    // framed inside the castings and nothing in the unit would have noticed.
    assert.ok(r.range >= V.distMin - EPS, `${e.name}: framing law published range ${r.range} for radius ${r.radius}, under distMin ${V.distMin}`);
    assert.ok(r.range <= V.distMax + EPS, `${e.name}: framing law published range ${r.range} for radius ${r.radius}, over distMax ${V.distMax}`);
    // both published numbers are rounded to 2 dp, so re-deriving the range from
    // the rounded radius costs at most ~0.02 cm (measured: the whole 1..60 cm
    // radius sweep moves the law by at most 0.0141 under that rounding)
    assert.ok(Math.abs(r.range - framingRange(r.radius)) < 0.05, `${e.name}: range ${r.range} is not the framing law for radius ${r.radius}`);
  }
  assert.equal(bad, 0);
  rig.reset();
  rig.update(0);
  t.diagnostic(`inspectables ${entries.length}`);
});

test('inspection: picking a part reports the member the ray really hit', (t) => {
  rig.reset();
  rig.update(0);
  view.setCutaway(false);
  const rect = { left: 0, top: 0, width: W, height: H };
  // control: an outboard part at the home view must pick itself
  const target = 'headers-L';
  const centre = new THREE.Box3().setFromObject(view.members.get(target)).getCenter(new THREE.Vector3());
  const s = screenOf(centre);
  assert.ok(Math.abs(s.ndc.x) < 1 && Math.abs(s.ndc.y) < 1, `${target} is not in frame at the home pose`);
  const hit = view.pickAt(s.x, s.y, rect);
  assert.ok(hit, `nothing was picked at the centre of ${target}`);
  assert.equal(hit.name, target, `picking ${target} reported "${hit.name}"`);
  assert.equal(view.focusPart('no-such-part'), null, 'an unknown part must not fabricate a selection');

  // with the section open, a part the cut has removed must not stay clickable:
  // the raycaster knows nothing about clipping planes
  view.setCutaway(true);
  const st = view.state();
  const plane = new THREE.Plane(new THREE.Vector3(...st.cutawayPlane.normal), st.cutawayPlane.constant);
  let fullyClipped = 0;
  let picks = 0;
  for (const name of view.members.keys()) {
    const b = liveBox(name);
    if (!corners(b).every((c) => plane.distanceToPoint(c) < 0)) continue;
    fullyClipped += 1;
    const c = b.getCenter(new THREE.Vector3());
    const p = screenOf(c);
    if (Math.abs(p.ndc.x) > 0.97 || Math.abs(p.ndc.y) > 0.97) continue;
    const r = view.pickAt(p.x, p.y, rect);
    if (r) picks += 1;
    assert.ok(!r || r.name !== name, `"${name}" is on the removed side but is still selectable`);
  }
  assert.ok(fullyClipped >= 10, `expected the cut to remove parts, got ${fullyClipped}`);
  assert.ok(picks >= 1, 'the rejection must not be a blanket: some part must stay pickable');
  view.setCutaway(false);
  rig.reset();
  rig.update(0);
  t.diagnostic(`members the cut removes ${fullyClipped}, picks still resolving to a kept part ${picks}`);
});

// ============================================ 9. easing, and nothing left behind ===
test('the separation and the collapse are damped: monotone, frame-rate free, complete', () => {
  view.assemble();
  ease(600);
  assert.equal(view.state().fraction, 0);
  view.explode();
  const seen = [];
  for (let i = 0; i < 240; i++) {
    const f = view.update(1 / 60);
    seen.push(f);
  }
  assert.ok(seen.every((f, i) => i === 0 || f >= seen[i - 1] - EPS), 'the explode easing must not oscillate');
  assert.ok(seen[seen.length - 1] > 0.999);
  // half the frame rate, same destination: the damping is dt-scaled
  view.assemble();
  ease(600);
  view.explode();
  let coarse = 0;
  for (let i = 0; i < 120; i++) coarse = view.update(1 / 30);
  assert.ok(coarse > 0.999, 'a slower frame rate must not leave the assembly half separated');
  view.assemble();
  const trail = [];
  for (let i = 0; i < 600; i++) trail.push(view.update(1 / 60));
  assert.ok(trail.every((f, i) => i === 0 || f <= trail[i - 1] + EPS), 'the collapse easing must not overshoot');
  assert.equal(view.state().fraction, 0);
  assert.equal(view.state().moved, 0);
  assert.equal(engine.position.z, 0, 'the hoist is easing too: it must end at the installed height');
  assert.ok(explodeOffsets(new Map([[ 'crank', { near: 0, far: 1 }]])).offsets.get('crank').dist >= explodeSpecs().gap);
});

// ============================ 11. inspection during an exploded view ===========
// PART INSPECTION has to work while the engine is taken apart: the panel offers
// both at once, and a click on an exploded part has to select that part. Two real
// defects showed up the moment this was measured: the framing was anchored on the
// member's own centre even when the walk volume clamps that centre elsewhere (the
// top of the valvetrain sits at z 95.6 cm against a focus ceiling of 70, which put
// the member at ndc.y 1.72 - clean off screen), and a pick is only meaningful if
// the camera pose it is measured against is the pose the inspection gave it,
// because picking re-frames.
test('inspection while exploded frames the part where the chain put it', (t) => {
  rig.reset();
  rig.update(0);
  view.explode();
  ease();
  assert.ok(view.state().fraction > 0.999, 'the inspection below runs on the fully separated assembly');
  const rect = { left: 0, top: 0, width: W, height: H };
  const asArray = (c) => (Array.isArray(c) ? c : c.toArray());
  const reframe = (anchor, range) => {
    rig.focusOn(anchor, range);
    rig.update(0);
  };
  let checked = 0;
  let picked = 0;
  let occluded = 0;
  for (const name of ['piston-cyl1', 'head-L', 'cam-R-exhaust', 'oil-pan', 'headers-L', 'crank', 'spring-cyl4-intake', 'bucket-cyl8-exhaust']) {
    const obj = view.members.get(name);
    assert.ok(obj, `${name} is not a member`);
    const pub = view.offsets.get(name);
    assert.ok(pub, `${name} has no explode rule`);
    // MEASUREMENT ORDER IS THE POINT: focusPart has to pull the member's own
    // ancestors. If the test refreshed the tree first, a ruler that forgot to do
    // so would be excused by the test's own call - so the inspection runs on the
    // tree exactly as the panel finds it, and the live box is measured afterwards.
    const r = view.focusPart(name);
    assert.ok(r, `${name} did not resolve to an inspection`);
    checked += 1;

    const live = liveBox(name); // live = where the wrapper has carried it
    const liveCentre = live.getCenter(new THREE.Vector3());
    const fit = bboxRadius(boxArray(live));
    const want = clampFocus(liveCentre);
    const anchorSphere = Math.max(...corners(live).map((c) => c.distanceTo(want)));

    // 1. the label point is the part, not the point the camera leans on
    const centre = asArray(r.centre);
    const drift = Math.hypot(liveCentre.x - centre[0], liveCentre.y - centre[1], liveCentre.z - centre[2]);
    assert.ok(drift < 1e-6, `${name}: inspection centre ${centre.map((n) => n.toFixed(2))} is ${drift.toFixed(2)} cm from the live centre ${liveCentre.toArray().map((n) => n.toFixed(2))}`);
    assert.ok(Math.abs(r.radius - fit.radius) < 0.02, `${name}: inspection radius ${r.radius} vs live bbox radius ${fit.radius.toFixed(2)}`);

    // 2. the anchor is the published walk volume applied to the part centre, and
    //    the rig really stands on it
    const got = asArray(r.anchor);
    assert.ok(Math.hypot(want.x - got[0], want.y - got[1], want.z - got[2]) < 1e-6, `${name}: anchor ${got.map((n) => n.toFixed(2))} is not clampFocus of the part centre ${liveCentre.toArray().map((n) => n.toFixed(2))}`);
    const st = rig.state();
    assert.ok(st.focus.distanceTo(want) < 1e-6, `${name}: rig focus ${st.focus.toArray().map((n) => n.toFixed(2))} vs anchor ${want.toArray().map((n) => n.toFixed(2))}`);

    // 3. the framing law runs on the ANCHOR sphere, and its answer is legal
    assert.ok(Math.abs(r.frameRadius - anchorSphere) < 0.02, `${name}: frameRadius ${r.frameRadius} vs anchor sphere ${anchorSphere.toFixed(2)}`);
    assert.ok(Math.abs(r.range - framingRange(anchorSphere)) < 0.05, `${name}: range ${r.range} is not the framing law for the anchor sphere ${anchorSphere.toFixed(2)}`);
    assert.ok(r.range >= V.distMin - EPS && r.range <= V.distMax + EPS, `${name}: range ${r.range} outside the rig limits`);
    // and it is PUBLISHED: the rig is aimed by a number the UI can read back, so a
    // control can be checked against what it commanded instead of against a guess
    assert.ok(Math.abs(view.state().frameRange - r.range) < 0.05, `${name}: state().frameRange ${view.state().frameRange} is not the range this inspection framed at (${r.range})`);
    rig.update(0);
    assert.ok(Math.abs(rig.state().dist - view.state().frameRange) < 0.05, `${name}: the rig stands at ${rig.state().dist}, the published framing range is ${view.state().frameRange}`);
    // the anchor sphere is what a frustum contains, so it is never smaller than
    // the part's own bounding sphere
    assert.ok(r.frameRadius >= r.radius - EPS, `${name}: anchor sphere ${r.frameRadius} smaller than the part radius ${r.radius}`);

    // 4. the member the inspection just framed is entirely inside the picture
    for (const c of corners(live)) {
      const n = c.project(camera);
      assert.ok(Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1 && Math.abs(n.z) <= 1, `${name}: corner ${c.toArray().map((m) => m.toFixed(1))} projects to ndc ${n.x.toFixed(3)},${n.y.toFixed(3)} at range ${st.dist.toFixed(1)} - the part is not in frame`);
    }

    // 5. the panel gets the teardown information with the part
    assert.deepEqual(r.explode, { family: pub.family, stage: pub.stage, dir: pub.dir, dist: pub.dist }, `${name}: inspection does not report its explode rule`);

    // 6. picking: aim at the FACE the chain exposed (a centre is commonly behind
    //    another member, and returning the nearer member is correct raycasting,
    //    not a bug). Every pick has to be measured against the pose this part was
    //    given, because a successful pick re-frames the camera.
    const dir = new THREE.Vector3(...pub.dir);
    const out = Math.max(...corners(live).map((c) => c.clone().sub(liveCentre).dot(dir)));
    const probes = [
      liveCentre.clone().addScaledVector(dir, out * 0.5),
      new THREE.Vector3(
        Math.min(Math.max(st.eye.x, live.min.x), live.max.x),
        Math.min(Math.max(st.eye.y, live.min.y), live.max.y),
        Math.min(Math.max(st.eye.z, live.min.z), live.max.z)
      ),
      liveCentre.clone(),
    ];
    const shots = probes.map((pt) => ({ pt, ndc: pt.clone().project(camera) }));
    let mine = null;
    let other = null;
    for (const sh of shots) {
      if (Math.abs(sh.ndc.x) >= 1 || Math.abs(sh.ndc.y) >= 1) continue;
      reframe(want.toArray(), r.range);
      const hit = view.pickAt(((sh.ndc.x + 1) / 2) * W, ((1 - sh.ndc.y) / 2) * H, rect);
      if (hit?.name === name) {
        mine = hit.name;
        break;
      }
      if (hit) other = { hit: hit.name, at: sh.pt };
    }
    if (mine) {
      picked += 1;
    } else {
      assert.ok(other, `${name}: no probe point resolved to any member`);
      const eye = rig.state().eye;
      const dHit = liveBox(other.hit).distanceToPoint(eye);
      const dSelf = live.distanceToPoint(eye);
      assert.ok(dHit <= dSelf + 1e-6, `${name}: picking reported "${other.hit}" at ${dHit.toFixed(2)} cm from the eye, which is NOT in front of the part (${dSelf.toFixed(2)} cm)`);
      occluded += 1;
    }
  }
  assert.equal(checked, 8, `${checked} of 8 parts inspected`);
  assert.ok(picked >= 6, `only ${picked} of 8 exploded parts are pickable on their exposed side`);
  assert.equal(occluded, 8 - picked, 'the rest must each be an occlusion proved by distance, not a silent failure');

  view.assemble();
  ease(600);
  rig.reset();
  rig.update(0);
  assert.equal(view.state().moved, 0);
  assert.equal(fingerprint(), PRISTINE, 'inspecting an exploded assembly must not leave the tree changed');
  t.diagnostic(`exploded parts inspected ${checked}, picked on their exposed side ${picked}, honest occlusion ${occluded}`);
});

// ============================ 12. the outline stays on its part ==================
// PART INSPECTION draws an outline around the selected member. A selection box
// baked at the size and place the part had when it was picked ends up stranded
// beside the part the moment the teardown moves it - a wireframe hanging in the
// air next to the thing it labels, which is the "nothing floating apart" rule
// broken by the UI itself. So the outline is a unit box, and every frame it is
// re-fitted to the member's LIVE box.
test('inspection: the outline travels with the part through a separation and a collapse', (t) => {
  const outline = () => scene.children.find((o) => o.name === 'inspect-outline') ?? null;
  const name = 'piston-cyl1';
  const liveBoxOf = (n) => {
    const obj = view.members.get(n);
    obj.updateWorldMatrix(true, true);
    return new THREE.Box3().setFromObject(obj);
  };
  const outlineCount = () => scene.children.filter((o) => o.name === 'inspect-outline').length;
  const matched = (tag) => {
    const line = outline();
    assert.ok(line, `${tag}: PART INSPECTION has no selection outline in the scene`);
    const live = liveBoxOf(name);
    const size = live.getSize(new THREE.Vector3());
    const centre = live.getCenter(new THREE.Vector3());
    const want = [Math.max(size.x, 1e-3), Math.max(size.y, 1e-3), Math.max(size.z, 1e-3)];
    const dSize = Math.max(Math.abs(line.scale.x - want[0]), Math.abs(line.scale.y - want[1]), Math.abs(line.scale.z - want[2]));
    const dPos = Math.hypot(line.position.x - centre.x, line.position.y - centre.y, line.position.z - centre.z);
    assert.ok(dSize < 1e-6, `${tag}: outline scale ${line.scale.toArray().map((n) => n.toFixed(2))} vs live part size ${want.map((n) => n.toFixed(2))} (delta ${dSize.toFixed(3)} cm)`);
    assert.ok(dPos < 1e-6, `${tag}: outline sits ${dPos.toFixed(2)} cm from the part centre ${centre.toArray().map((n) => n.toFixed(2))}`);
    return { centre, size };
  };

  rig.reset();
  rig.update(0);
  view.assemble();
  ease(400);
  // Earlier subtests inspected parts and this unit shares ONE world, so the
  // selection has to be put away before "nobody is inspecting" is claimed.
  view.clearInspect();
  assert.equal(outlineCount(), 0, 'PART INSPECTION off left a selection outline in the scene');

  const r = view.focusPart(name);
  assert.ok(r, `${name} did not resolve to an inspection`);
  assert.equal(view.state().inspected, name);
  assert.ok(Number.isFinite(view.state().frameRange), 'an inspection framed without publishing its range');
  assert.ok(Math.abs(view.state().frameRange - r.range) < 0.05, `state().frameRange ${view.state().frameRange} vs the fit range ${r.range}`);
  const atSelect = matched('just selected, assembled engine');
  // ASSERTING SCENE OBJECTS AS SCALARS, on purpose. `assert.equal(outline(), null)`
  // or `assert.equal(outline().parent, scene)` looks harmless, but when such an
  // assertion FAILS node builds its diff with util.inspect, which walks the object's
  // .parent chain into the Scene and then the whole engine graph: measured on this
  // file, the test child ran 100+ seconds and was OOM-killed without printing one
  // subtest line, and the runner reported a bare "test failed". A count or a 0/1
  // cannot do that, so every claim about scene objects is written as one.
  assert.equal(outlineCount(), 1, 'exactly one selection outline');
  assert.equal(outline().parent === scene ? 1 : 0, 1, 'the outline belongs to the scene, never to the engine: a member of the engine would be cut by the section and picked as a part');
  assert.equal(outline().parent === engine ? 1 : 0, 0, 'the outline must not be a member of the engine');

  view.explode();
  // MID-easing, not only at the ends: an outline re-fitted only when the motion
  // settles shows up here as an outline left behind during the very motion it is
  // supposed to follow.
  let f = 0;
  for (let i = 0; i < 10; i++) {
    f = view.update(1 / 60);
    matched(`separating, fraction ${f.toFixed(3)}`);
  }
  assert.ok(f > 0.05 && f < 0.99, `the sample was not mid-motion: fraction ${f}`);
  ease(400);
  const atFull = matched('fully separated');
  const drift = atFull.centre.distanceTo(atSelect.centre);
  assert.ok(drift > 5, `the part did not actually travel (${drift.toFixed(2)} cm): the outline test would be vacuous`);
  assert.ok(Math.abs(atFull.size.x - atSelect.size.x) < 1e-6 && Math.abs(atFull.size.z - atSelect.size.z) < 1e-6, 'a member does not change size when it is moved');

  view.assemble();
  for (let i = 0; i < 10; i++) {
    f = view.update(1 / 60);
    matched(`collapsing, fraction ${f.toFixed(3)}`);
  }
  ease(400);
  const back = matched('assembled again');
  assert.ok(back.centre.distanceTo(atSelect.centre) < 1e-6, `the outline came back to ${back.centre.toArray().map((n) => n.toFixed(2))}, not to ${atSelect.centre.toArray().map((n) => n.toFixed(2))}`);
  assert.equal(outlineCount(), 1, 'following a part must not accumulate outlines');

  // CUTAWAY must not touch it either: it is not engine geometry
  view.setCutaway(true);
  matched('with the section open');
  assert.equal(outline().material.clippingPlanes === null ? 1 : 0, 1, 'the selection outline must not be sectioned with the engine');
  view.setCutaway(false);

  assert.equal(view.clearInspect(), null);
  assert.equal(outlineCount(), 0, 'PART INSPECTION off must remove the outline');
  assert.equal(view.state().inspected, null);
  assert.equal(view.state().frameRange, null, 'CLEAR left a framing range published after the inspection is gone');
  assert.equal(view.state().moved, 0, 'inspection must never leave explode wrappers behind');
  t.diagnostic(`outline followed ${name} from ${atSelect.centre.toArray().map((n) => n.toFixed(1))} to ${atFull.centre.toArray().map((n) => n.toFixed(1))} (${drift.toFixed(1)} cm) and back`);
});

// ============ row A2-G3: the twelve plugs as parts of the head they are screwed into ============
// A spark plug is threaded into the head casting through the bored plug boss issue
// #119 pays for, so in the teardown it has to leave with that head: same family, same
// stage, which is what makes explodeOffsets() hand them the same distance (siblings of
// one level travel together). Measured on the moved world, not read off the rule table.
test('the twelve plugs are members, menu parts, and travel with the head they are screwed into', (t) => {
  assert.ok(plugs, NO_PLUGS);
  const onePerBank = ['L', 'R'].map((bank) => SPEC.cylinders.find((c) => c.bank === bank));
  for (const cyl of SPEC.cylinders) {
    const name = `plug-cyl${cyl.num}`;
    const member = view.members.get(name);
    assert.ok(member, `${name} is not a member of the assembly: the plugs have to join the engine as their own named group, or buildMembers sees a plug assembly of loose children and no plug is inspectable`);
    assert.equal(member.userData.kind, 'spark plug', `${name} publishes userData.kind "${member.userData.kind}"`);
    const rule = explodeRuleFor(name);
    const head = explodeRuleFor(`head-${cyl.bank}`);
    assert.ok(rule, `no teardown rule covers ${name}: a member with no rule is a member that cannot be separated`);
    assert.equal(rule.family, head.family, `${name} explodes in family "${rule.family}" while the head it is threaded into goes "${head.family}": a plug that leaves in another family either overtakes or passes through the casting it came out of`);
    assert.equal(rule.stage, head.stage, `${name} is stage ${rule.stage} of family ${rule.family} against stage ${head.stage} for head-${cyl.bank}: the plug and its head are one level of the teardown`);
    const label = partLabel(name);
    assert.ok(/spark plug/i.test(label), `partLabel("${name}") reads "${label}" - the menu has to name a spark plug, and the plug's own firing is what the label is for`);
    assert.ok(/cylinder/.test(label), `partLabel("${name}") reads "${label}" without naming the cylinder the plug belongs to`);
  }
  const menu = view.inspectables().filter((i) => /^plug-cyl\d+$/.test(i.name));
  assert.equal(menu.length, SPEC.cylinders.length, `the PART INSPECTION menu offers ${menu.length} spark plugs for ${SPEC.cylinders.length} cylinder axes`);
  for (const cyl of onePerBank) {
    const name = `plug-cyl${cyl.num}`;
    assert.ok(view.focusPart(name), `${name} did not resolve to an inspection through the same path a menu click takes`);
    assert.equal(view.state().inspected, name, `${name} was not the part the live view ended up inspecting`);
  }
  view.clearInspect();
  const before = onePerBank.map((c) => liveBox(`plug-cyl${c.num}`).getCenter(new THREE.Vector3()));
  const headBefore = ['L', 'R'].map((b) => liveBox(`head-${b}`).getCenter(new THREE.Vector3()));
  view.explode();
  ease();
  const rows = [];
  onePerBank.forEach((c, i) => {
    const d = liveBox(`plug-cyl${c.num}`).getCenter(new THREE.Vector3()).sub(before[i]);
    const hd = liveBox(`head-${c.bank}`).getCenter(new THREE.Vector3()).sub(headBefore[i]);
    const err = d.distanceTo(hd);
    assert.ok(err <= 1e-6, `plug-cyl${c.num} travelled ${d.length().toFixed(4)} cm as ${d.toArray().map((n) => n.toFixed(2))} while head-${c.bank} moved ${hd.length().toFixed(4)} cm as ${hd.toArray().map((n) => n.toFixed(2))}: the plug and its head are siblings of one teardown level and have to move together`);
    assert.ok(d.length() > 1, `plug-cyl${c.num} did not actually leave the casting (${d.length().toFixed(4)} cm): the rule matched and nothing happened`);
    rows.push(`plug-cyl${c.num} ${d.length().toFixed(2)} cm with head-${c.bank}`);
  });
  view.assemble();
  ease();
  assert.equal(view.state().moved, 0, 'the plug law left the world separated: every later law in this unit reads the assembled tree');
  t.diagnostic(`${menu.length} plugs on the menu; ${rows.join('; ')}; labels ${onePerBank.map((c) => partLabel(`plug-cyl${c.num}`)).join(' | ')}`);
});

// ---- the same spark through the section and down the clock (row A2-G3) -------------
// CUTAWAY swaps every engine mesh onto a private material clone (src/ui/viewControls.js
// sectionClone, keyed by material NAME), and src/render/plugs.js writes its flash
// through mesh.material rather than a captured reference. That is only a claim until
// somebody reads the sectioned tip: this names the clone the live view really put on
// the mesh, then drives the firing through it.
const glowMesh = (name) => {
  const holder = view.members.get(name);
  assert.ok(holder, `${name} is not a member of the assembly`);
  let out = null;
  holder.traverse((o) => {
    if (o.isMesh && o.userData.kind === 'spark glow') out = out ?? o;
  });
  assert.ok(out, `${name} carries no glow solid in the tree the view is holding`);
  return out;
};

test('CUTAWAY sections a plug tip onto its own cloned glow material and the flash keeps firing through the clone', (t) => {
  assert.ok(plugUnit, NO_PLUGS);
  const bare = glowMesh('plug-cyl1');
  const bareMat = bare.material;
  assert.equal(bareMat.name, 'spark-cyl1', 'assembled, the tip should draw on its own named glow family');
  const family = { transparent: bareMat.transparent, depthWrite: bareMat.depthWrite, blending: bareMat.blending, color: bareMat.color.getHex() };

  view.setCutaway(true);
  const cut = glowMesh('plug-cyl1');
  const sectionedName = cut.material.name; // read while the section is open
  assert.equal(cut, bare, 'CUTAWAY replaced the tip mesh instead of swapping its material: a section built out of different meshes is not the same engine sectioned');
  assert.notEqual(cut.material, bareMat, `the sectioned tip still draws on the assembled material "${bareMat.name}": a cutaway that writes clippingPlanes into a shared family cuts whatever else shares it, and fastenerSteel is shared with the stand`);
  assert.equal(cut.material.name, 'spark-cyl1:sectioned', `the sectioned tip draws on "${cut.material.name}"; the private clone is named <family>:sectioned`);
  assert.ok((cut.material.clippingPlanes?.length ?? 0) === 1, `the sectioned glow carries ${cut.material.clippingPlanes?.length ?? 0} clipping planes: a glow the section plane does not reach floats outside the cutaway it is drawn in`);
  assert.equal(materials.spark.clippingPlanes, null, 'the published spark family was clipped: the cutaway writes into private clones precisely so that the shared family stays whole');
  for (const k of ['transparent', 'depthWrite', 'blending'])
    assert.deepEqual(cut.material[k], family[k], `the sectioned glow changed ${k} from ${family[k]} to ${cut.material[k]}: a tip that stops being ${k} in the section is a different spark than the assembled engine shows`);
  assert.equal(cut.material.color.getHex(), family.color, `the sectioned glow colour ${cut.material.color.getHex().toString(16)} is not the family colour ${family.color.toString(16)}`);

  // Drive the firing while the section is open. The pose is the spark instant of cyl 1:
  // crank = powerTDC - total advance, read off this tree's own ignition law.
  const adv = totalAdvance(1600, 50);
  const sparkTheta = wrap720(SPEC.cylinders.find((c) => c.num === 1).powerTDC - adv);
  plugUnit.update(sparkTheta, adv);
  const lit = [];
  const dark = [];
  for (const c of SPEC.cylinders) {
    const m = glowMesh(`plug-cyl${c.num}`).material;
    (m.opacity > 1e-9 ? lit : dark).push(c.num);
    if (c.num !== 1) assert.equal(m.name, `spark-cyl${c.num}:sectioned`, `plug-cyl${c.num} is not sectioned while the cutaway is open`);
  }
  assert.deepEqual(lit, [1], `the section shows ${lit.join(', ')} burning at cyl 1's spark instant (${sparkTheta.toFixed(2)} deg crank); the sectioned clones have to read the same firing the assembled engine does`);
  assert.ok(glowMesh('plug-cyl1').material.opacity > 0.99, `cyl 1's sectioned tip reads ${glowMesh('plug-cyl1').material.opacity} at its own spark instant`);
  // Nothing draws on the originals any more: the assembled families stay dark while
  // the section carries the firing.
  assert.equal(bareMat.opacity, 0, `the assembled glow family reads ${bareMat.opacity} while the section is lit: update() would be driving a material nothing draws`);
  for (const c of SPEC.cylinders) glowMesh(`plug-cyl${c.num}`).material.opacity = 0; // hand the live tree back dark
  view.setCutaway(false);
  assert.equal(glowMesh('plug-cyl1').material, bareMat, 'ASSEMBLE-back did not restore the original glow family: a section clone left on the mesh would keep the clipping planes alive');
  t.diagnostic(`sectioned glow "${sectionedName}" over ${SPEC.cylinders.length} plugs at crank ${sparkTheta.toFixed(2)} deg (advance ${adv.toFixed(3)}): lit ${lit.join(', ')}, ${dark.length} dark; family contract ${JSON.stringify(family)} preserved`);
});

// The published slowmo ladder (1, 1/4, 1/10, 1/50 - src/engine/animation.js clamps at
// 0.02) is a clock, not a second ignition: the flash is a pure function of crank angle,
// so changing the clock may change how long a burn is visible and must never change
// which plug burns or how often. Measured on a 60 fps clock like the render loop's.
const FPS = 1 / 60;

test('the spark ladder: every published slowmo factor still fires each plug once per cycle and never lights two at a frame', (t) => {
  assert.ok(plugUnit, NO_PLUGS);
  const rpm = 1600; // what src/main.js boots at
  const throttle = 50; // animation.js THROTTLE_DEFAULT
  const state = createEngineState({ rpm, throttle, running: true });
  const adv = state.advance().total;
  const arc = adv + SPEC.ignition.burnDeg;
  const litPerCycle = new Map();
  const rows = [];
  for (const [f, reps] of [[1, 4], [1 / 4, 5], [1 / 10, 3], [1 / 50, 5]]) {
    state.setSlowmo(f);
    const step = rpm * 6 * state.slowmo * FPS; // crank degrees one frame travels
    // A 60 fps walk repeats on the 720 cycle only when a whole number of cycles is an
    // exact number of frames. At 1600 rpm a 1/1 frame travels 160 crank degrees, so
    // 720/160 = 4.5 frames per cycle and the lattice closes only after 2 cycles (9
    // frames). Counting on a lattice that does not close would compare different
    // phases of the cycle against each other.
    const framesPerCycle = 720 / step;
    let cyclesPerPeriod = 1;
    while (cyclesPerPeriod < 16 && Math.abs(framesPerCycle * cyclesPerPeriod - Math.round(framesPerCycle * cyclesPerPeriod)) > 1e-9) cyclesPerPeriod++;
    assert.ok(Math.abs(framesPerCycle * cyclesPerPeriod - Math.round(framesPerCycle * cyclesPerPeriod)) <= 1e-9, `no whole number of cycles up to 16 closes on a ${step.toFixed(4)} deg lattice (720/step = ${framesPerCycle.toFixed(4)})`);
    const lattice = Math.round(framesPerCycle * cyclesPerPeriod); // frames, and cyclesPerPeriod cycles
    const cycles = cyclesPerPeriod * reps;
    const frames = lattice * reps;
    const was = new Map(SPEC.cylinders.map((c) => [c.num, false]));
    const runs = new Map(SPEC.cylinders.map((c) => [c.num, 0]));
    let litFrames = 0, maxLit = 0;
    // Warm up one cycle before counting: a walk that starts inside a burn window has
    // no history, and that first lit frame reads as a spark that never happened
    // (measured: cyl 1 counted 4 runs for 3 cycles at 1/10 until this was added).
    const pose = (count) => {
      state.step(FPS);
      plugUnit.update(state.theta, state.advance().total);
      let lit = 0;
      for (const c of SPEC.cylinders) {
        const holder = view.members.get(`plug-cyl${c.num}`);
        assert.ok(holder, `plug-cyl${c.num} is not a member: the ladder cannot be read off the live tree`);
        let flash = null;
        holder.traverse((o) => {
          if (o.isMesh && o.userData.kind === 'spark glow') flash = flash ?? o;
        });
        const on = (flash.material.opacity ?? 0) > 1e-9;
        if (on) {
          lit++;
          if (!was.get(c.num) && count) runs.set(c.num, runs.get(c.num) + 1);
        }
        was.set(c.num, on);
      }
      if (lit > maxLit) maxLit = lit;
      return lit;
    };
    // Warm up one whole lattice before counting: the walk starts at theta = 0, and a
    // burn window that straddles the 720 seam (cyl 1's opens 26 deg before the wrap)
    // would otherwise be counted once on the way out and once on the way in. Warming
    // up on the same lattice the counting uses puts the counted span on the phase the
    // walk repeats on (measured: cyl 1 counted 4 runs for 3 cycles at 1/10 cold).
    for (let i = 0; i < lattice; i++) pose(false);
    for (let i = 0; i < frames; i++) litFrames += pose(true);
    assert.equal(maxLit, 1, `at slowmo ${state.slowmo} a frame showed ${maxLit} plugs lit; the burn windows never overlap, so no clock may light two at one pose`);
    // A lattice coarser than a window can step over a burn whole; it can never repeat
    // one, because each cylinder holds exactly one window per cycle.
    const caught = step < arc;
    for (const c of SPEC.cylinders) {
      const r = runs.get(c.num);
      if (caught) assert.equal(r, cycles, `cyl ${c.num} lit ${r} times in ${cycles} cycles at slowmo ${state.slowmo}: a ${step.toFixed(2)} deg frame is finer than the ${arc.toFixed(3)} deg window, so every burn has to be seen`);
      else assert.ok(r <= cycles, `cyl ${c.num} lit ${r} times in ${cycles} cycles at slowmo ${state.slowmo}: one spark per cycle is the model, and a ${step.toFixed(1)} deg frame can skip a ${arc.toFixed(3)} deg window but never fire it twice`);
    }
    const litCount = litFrames / cycles;
    litPerCycle.set(f, litCount);
    rows.push(`1/${Math.round(1 / f)}: ${step.toFixed(2)} deg/frame, ${lattice} frames = ${cyclesPerPeriod} cycle(s) per lattice, ${frames} frames counted over ${cycles} cycles, ${litCount.toFixed(2)} lit plug-frames per cycle, runs ${[...runs.values()].join('/')}`);
  }
  // Slowing the clock cannot change what burns; it can only make a burn occupy more
  // frames. The published ladder steps 1/4 -> 1/50, twelve and a half times coarser,
  // so the same burns have to show up as a visible streak rather than a lone frame.
  const coarse = litPerCycle.get(1 / 4);
  const fine = litPerCycle.get(1 / 50);
  assert.ok(fine >= 4 * coarse, `1/50 showed ${fine.toFixed(2)} lit plug-frames per cycle against ${coarse.toFixed(2)} at 1/4: the ladder is 12.5x coarser in crank degrees per frame, so the same twelve burns have to spread over proportionally more frames`);
  for (const c of SPEC.cylinders) glowMesh(`plug-cyl${c.num}`).material.opacity = 0; // hand the live tree back dark
  t.diagnostic(`advance ${adv.toFixed(3)} (window ${arc.toFixed(3)} crank deg) at ${rpm} rpm / ${throttle} % load: ${rows.join('; ')}`);
});
