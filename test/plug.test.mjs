// ============ row P2-G3 / A2-G3, slices 2C + 2J: the twelve spark plugs of the V12 ============
// Written RED against `v12.0.0` + the merged ignition slice: `src/engine/plug.js` did not
// exist there (tmp/v12-2c-red-absent.out), and the axis-room law below measures the valve
// row the V12 tree actually publishes - seatOffset 2.2 with 5.4 / 4.8 discs, which lays the
// two seat inserts 0.70 cm OVER the cylinder axis (tmp/v12-plug-axis.mjs). That is the
// measurement the re-proportioning decision rests on, not an assumption carried over from
// the V8, whose row climbed the same rung at issue #11 / GATES row P1-G13.
//
// Slice 2J (issue #119) paid that debt: the row now stands 3.12 cm off the axis with
// 3.6 / 3.4 discs and src/render/heads.js casts a bored plug boss on every cylinder axis.
// The aluminium-wall law the V8 gates (test/heads.test.mjs section 13g: the head keeps
// SPEC.plug.wallCasting cm of aluminium around the bore it is machined into) is measured
// there against the drawn boss. What is gated here is the plug itself: its silhouette
// against the parts it shares air with - valve discs, towers, buckets, pistons, pipework -
// and against its own piston at TDC.
import * as THREE from 'three';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SPEC, bankPoint, bankUp, PLUG_BOSS_A, wrap720 } from '../src/engine/spec.js';
import { firingProgress, firingOrder } from '../src/engine/timing.js';
import { totalAdvance, sparkAngle } from '../src/engine/ignition.js';
import { plugStack, segRadius, stackSamples } from '../src/engine/plug.js';
import { createBlock } from '../src/render/block.js';
import { createCranktrain } from '../src/render/cranktrain.js';
import { createValvetrain } from '../src/render/valvetrain.js';
import { createHeads } from '../src/render/heads.js';
import { createManifolds } from '../src/render/manifolds.js';
import { engineUnits, engineTriangles, triDistance, distToTriangle, proxyMaterials } from './support/engine-triangles.mjs';
import { trisOf, regionTris } from './support/ray-triangles.mjs';

const P = SPEC.plug;
const H = SPEC.head;
const B = SPEC.block;
const IG = SPEC.ignition;

/** Flat-crown TDC plane up the bore axis: crank throw + rod + piston compression height. */
const TDC_CROWN = SPEC.crank.radius + SPEC.rod.length + SPEC.piston.compressionHeight;
/** The machined mouth the plug bore is entered through: head deck face over the gasket. */
const MOUTH = B.deckA + H.gasketT;
/** Segments that may stand inside the combustion chamber. */
const LIVE = ['nose', 'electrode'];

/** World-space point on cylinder `cyl`'s plug axis at bank-local height `along`. */
const onAxis = (cyl, along) => bankPoint(cyl.bank, along, 0, B.stations[cyl.station]);

test(`the published silhouette is one stack and every plug stands on the published seat plane`, () => {
  const st = plugStack();
  const by = Object.fromEntries(st.segs.map((s) => [s.name, s]));
  const order = st.segs.map((s) => s.name).join('+');
  const wanted = ['thread', 'shell', 'nose', 'electrode', 'hex', 'boot', 'terminal'].join('+');
  console.log(`plug stack: ${order}; seat face ${PLUG_BOSS_A}, silhouette ${st.bottom.toFixed(2)}..${st.top.toFixed(2)}`);
  assert.equal(order, wanted, `the published plug is seven segments in one order, this stack reads ${order}`);
  assert.equal(by.hex.a0, PLUG_BOSS_A, `the hex must seat ON the machined seat face at ${PLUG_BOSS_A}, it starts at ${by.hex.a0}`);
  assert.equal(by.thread.a1, PLUG_BOSS_A, `the threaded part must run up to the seat face, it ends at ${by.thread.a1}`);
  const inHead = ['thread', 'shell', 'nose', 'electrode'].reduce((n, k) => n + P[k].len, 0);
  assert.ok(Math.abs(st.bottom - (PLUG_BOSS_A - inHead)) < 1e-9, `the live end hangs ${inHead} cm below the seat face, this stack bottoms at ${st.bottom}`);
  assert.equal(st.segs.length, SPEC.cylinders.length > 0 ? 7 : 0, 'seven segments, one plug per cylinder axis');
});

test('the plug reaches through the machined mouth with its live end in the chamber and its tip clear of its own piston at TDC', () => {
  const st = plugStack();
  const thread = st.segs.find((s) => s.name === 'thread');
  const crossed = st.segs.filter((s) => s.a0 < MOUTH && s.a1 > MOUTH);
  console.log(`plug reach audit: bottom ${st.bottom.toFixed(4)}, TDC crown plane ${TDC_CROWN.toFixed(4)}, air ${(st.bottom - TDC_CROWN).toFixed(4)} against ${P.crownAir}; mouth ${MOUTH.toFixed(2)}, bore length ${(PLUG_BOSS_A - MOUTH).toFixed(2)}; crossing ${crossed.map((s) => s.name).join('+') || 'none'}`);
  assert.ok(st.bottom - TDC_CROWN >= P.crownAir - 1e-9, `the plug's lowest point stands ${st.bottom - TDC_CROWN} cm above its piston crown at TDC and the published floor is ${P.crownAir}`);
  assert.ok(thread.a0 > MOUTH, `the threaded part runs ${thread.a0.toFixed(2)}..${thread.a1.toFixed(2)}: it must be screwed into the casting between the mouth ${MOUTH.toFixed(2)} and the seat face ${PLUG_BOSS_A}, not stand down inside the chamber`);
  assert.ok(crossed.length > 0 && st.bottom < MOUTH, `the plug must pass through the mouth at ${MOUTH.toFixed(2)} with its live end below it (${st.bottom.toFixed(2)})`);
  const bad = crossed.filter((s) => !LIVE.includes(s.name) && s.name !== 'shell');
  assert.equal(bad.length, 0, `only the insulator nose, the electrode and the metal shell may stand in the combustion chamber, not ${bad.map((s) => s.name).join('+')}`);
});

test('the valve row leaves room on every cylinder axis for the plug and for the bore it is screwed through', () => {
  const st = plugStack();
  // What the plug needs, read off its own silhouette rather than named: the widest
  // material AT and below the seat plane is what must pass between the two valve discs;
  // the widest material above the machined mouth is what the casting must clear.
  const at = (lo, hi) => Math.max(...st.segs.flatMap((sg) => {
    const hs = [];
    for (let a = Math.max(lo, sg.a0); a <= Math.min(hi, sg.a1) + 1e-9; a += 0.05) hs.push(segRadius(sg, a));
    return hs;
  }));
  const liveWidest = at(st.bottom, H.seatA);
  // The bore is the region the plug is screwed THROUGH: mouth to seat face, not the hex,
  // which stands above the face.
  const boreWidest = at(MOUTH, PLUG_BOSS_A - 1e-6);
  const liveNeed = 2 * liveWidest + 2 * P.clr;
  const boreNeed = 2 * boreWidest + 2 * P.clr;
  // What the valve row offers, read off its published row.
  const band = 2 * H.seatOffset - (H.headDia.intake + H.headDia.exhaust) / 2;
  const land = 2 * (H.seatOffset - H.bucketBoreR);
  const reach = Math.max(
    ...['intake', 'exhaust'].map((v) => H.seatOffset + (H.headDia[v] / 2) * Math.cos(H.valveAngle * Math.PI / 180)),
  );
  const msg =
    `seatOffset ${H.seatOffset}, discs ${H.headDia.intake} / ${H.headDia.exhaust}, bucket bores ${H.bucketBoreR}: the row offers ${band.toFixed(4)} cm of disc band and ${land.toFixed(4)} cm of bore land on the axis, the plug needs ${liveNeed.toFixed(4)} and ${boreNeed.toFixed(4)}; seat reach ${reach.toFixed(4)} against boreRadius ${B.boreRadius}`;
  console.log(`axis room audit: ${msg}`);
  assert.ok(band >= liveNeed - 1e-9, `the two valve discs of a cylinder leave ${band.toFixed(4)} cm of band on its axis; the plug's live end is ${liveWidest.toFixed(4)} cm wide there and needs ${liveNeed.toFixed(4)} cm (its own width plus ${P.clr} of air on each side). A negative band means the two discs sit ACROSS the cylinder axis and no spark plug can enter the combustion chamber at all - ${msg}`);
  assert.ok(land >= boreNeed - 1e-9, `the two bucket bores of a cylinder leave ${land.toFixed(4)} cm of land on its axis for the machined plug bore; the plug is ${boreWidest.toFixed(4)} cm wide above the mouth and needs ${boreNeed.toFixed(4)} cm there - ${msg}`);
  assert.ok(reach <= B.boreRadius, `the wider seat insert of a cylinder reaches out ${reach.toFixed(4)} cm from its axis at the seat plane and the bore tunnel is ${B.boreRadius} cm: a seat that overhangs its own bore is not a seat`);
});

test('every plug silhouette keeps SPEC.plug.clr cm of air against the engine it stands inside', async () => {
  const shell = engineTriangles();
  const st = plugStack();
  const samples = stackSamples(st, PLUG_BOSS_A - 1);
  let worst = { m: Infinity, at: null, who: null, need: 0, d: 0 };
  let probes = 0;
  for (const cyl of SPEC.cylinders) {
    for (const along of samples) {
      const r = st.segs
        .filter((sg) => sg.a0 - 1e-9 <= along && along <= sg.a1 + 1e-9)
        .reduce((m, sg) => Math.max(m, segRadius(sg, along)), 0);
      if (r === 0) continue;
      const q = onAxis(cyl, along);
      const { d, who } = triDistance(shell, [q.x, q.y, q.z]); // the probe takes a world triple; the neighbour is named by its own mesh label
      probes++;
      const m = d - r - P.clr;
      if (m < worst.m) worst = { m, at: [cyl.num, +along.toFixed(2)], who, need: r + P.clr, d };
    }
  }
  console.log(`plug air audit: ${SPEC.cylinders.length} axes x ${samples.length} heights = ${probes} probes against ${shell.stats.tris} engine triangles; tightest air ${worst.m.toFixed(4)} cm (axis point ${worst.d.toFixed(4)} from ${worst.who} at cyl ${worst.at[0]} along ${worst.at[1]}, silhouette radius ${worst.need.toFixed(2)})`);
  assert.ok(worst.m >= 0, `the plug silhouette stands ${worst.d.toFixed(4)} cm from ${worst.who} at cyl ${worst.at[0]} along ${worst.at[1]} and needs ${worst.need.toFixed(2)} cm, leaving ${worst.m.toFixed(4)} cm against the published ${P.clr}`);
});

// ---- the plugs as drawn parts (row P2-G3 / A2-G3) ----------------------------------
// Everything above measures the PUBLISHED silhouette. These two laws measure the
// renderer: the engine has to actually stand a plug on each of the twelve axes, and
// the twelve glow materials must be twelve separate objects, because src/ui/
// viewControls.js builds its cutaway clones keyed on a material's NAME - twelve
// plugs sharing one material object or one name share one opacity, so every plug
// on the engine lights when any one of them fires.
//
// Float32 buffers again: a drawn vertex is a hair off the radius the geometry was
// asked for (the heads tests measure 1.7e-7 cm at these radii), so the drawn-vs-
// published comparison runs on GEO_EPS, still ~1000x under the shortest published
// plug segment (electrode 0.5 cm).
const GEO_EPS = 1e-5;

/** src/render/plugs.js, or null on a tree that has not written the renderer yet. */
const createPlugs = await import('../src/render/plugs.js')
  .then((m) => m.createPlugs ?? null)
  .catch(() => null);
const NO_RENDERER =
  'the engine has no spark-plug renderer: src/render/plugs.js and its registration in src/main.js are the part of row A2-G3 that has to be written';

const up = (bank) => new THREE.Vector3().fromArray(bankUp(bank));
/** Bank-local height off the bore axis and radial distance from it. */
const plugLocal = (cyl, world) => {
  const base = onAxis(cyl, 0);
  const o = new THREE.Vector3(base.x, base.y, base.z);
  const d = up(cyl.bank);
  const q = world.clone().sub(o);
  const along = q.dot(d);
  return { along, radial: q.addScaledVector(d, -along).length() };
};

test('twelve spark plugs stand on the twelve published axes, each drawing every published segment at its published radius', (t) => {
  assert.ok(createPlugs, NO_RENDERER);
  const materials = proxyMaterials();
  const unit = createPlugs(materials);
  assert.ok(unit.group?.isGroup, 'the plug unit has to hand back a THREE.Group, or buildMembers cannot see the plugs as members of an assembly');
  assert.equal(unit.group.name, 'plugs', 'the plug assembly needs a name: an unnamed group joins the engine as loose children and its plugs are not members');
  const st = plugStack();
  const v = new THREE.Vector3();
  let worstHeight = 0, worstRadius = 0, verts = 0, solids = 0;
  const reach = new Map();
  for (const cyl of SPEC.cylinders) {
    const holder = unit.group.children.find((c) => c.name === `plug-cyl${cyl.num}`);
    assert.ok(holder, `no plug-cyl${cyl.num} in the plug assembly: SPEC.cylinders publishes ${SPEC.cylinders.length} axes and a plug on each of them`);
    assert.equal(holder.userData.kind, 'spark plug', `plug-cyl${cyl.num} publishes userData.kind "${holder.userData.kind}"; the inspection menu and the teardown table sort parts by that kind`);
    const bodies = [];
    holder.traverse((o) => {
      if (!o.isMesh) return;
      if (o.userData.kind === 'spark glow') return;
      bodies.push(o);
    });
    assert.equal(bodies.length, st.segs.length, `plug-cyl${cyl.num} draws ${bodies.length} solids where SPEC.plug publishes ${st.segs.length} segments (${st.segs.map((s) => s.name).join(', ')})`);
    solids += bodies.length;
    for (const o of bodies) {
      const segName = /^plug-cyl\d+-(\w+)$/.exec(o.name)?.[1];
      assert.ok(segName, `mesh "${o.name}" is not named after a plug segment of its own cylinder`);
      const seg = st.segs.find((s) => s.name === segName);
      assert.ok(seg, `mesh "${o.name}" is named after segment "${segName}", which SPEC.plug does not publish`);
      assert.equal(o.userData.segment, seg.name, `mesh "${o.name}" publishes segment "${o.userData.segment}" while its name says "${seg.name}": a law that measures a drawn part has to be told which published row it is reading`);
      o.updateWorldMatrix(true, false);
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        const { along, radial } = plugLocal(cyl, v);
        assert.ok(seg.a0 - GEO_EPS <= along && along <= seg.a1 + GEO_EPS, `plug-cyl${cyl.num} mesh "${o.name}" has a vertex at along ${along.toFixed(7)} cm outside the published band ${seg.a0}..${seg.a1} cm of segment "${seg.name}": the drawn plug is longer, shorter or placed elsewhere than the stack the clearance laws above measure`);
        const need = segRadius(seg, Math.min(Math.max(along, seg.a0), seg.a1));
        assert.ok(radial <= need + GEO_EPS, `plug-cyl${cyl.num} mesh "${o.name}" stands ${radial.toFixed(7)} cm off the cylinder axis at along ${along.toFixed(7)} cm, where its own segment "${seg.name}" is published ${need.toFixed(4)} cm wide: the drawn plug is fatter than the bore it is screwed through`);
        worstHeight = Math.max(worstHeight, Math.max(seg.a0 - along, along - seg.a1));
        worstRadius = Math.max(worstRadius, radial - need);
        reach.set(seg.name, Math.max(reach.get(seg.name) ?? 0, radial));
        verts++;
      }
    }
    for (const s of st.segs) {
      const got = reach.get(s.name);
      assert.ok(got !== undefined, `segment "${s.name}" (${s.a0.toFixed(2)}..${s.a1.toFixed(2)} cm) is published but nothing was drawn in its height band on cyl ${cyl.num}`);
      assert.ok(got >= s.r - GEO_EPS, `cyl ${cyl.num} drew segment "${s.name}" ${got.toFixed(7)} cm wide against its published ${s.r.toFixed(4)} cm`);
    }
    reach.clear();
  }
  const widest = Math.max(...[...unit.group.children].flatMap((h) => {
    const out = [];
    h.traverse((o) => {
      if (!o.isMesh || o.userData.kind === 'spark glow') return;
      const cyl = SPEC.cylinders.find((c) => c.num === o.userData.cyl);
      o.updateWorldMatrix(true, false);
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) out.push(plugLocal(cyl, v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)).radial);
    });
    return out;
  }));
  assert.ok(Math.abs(widest - P.hex.r) <= GEO_EPS, `the widest drawn plug point is ${widest.toFixed(7)} cm; the published hex corner radius ${P.hex.r} has to be the widest part of a spark plug, because it is what the counterbore SPEC.plug.wellR is bored for`);
  t.diagnostic(`${SPEC.cylinders.length} plug holders, ${solids} segment solids, ${verts} plug vertices measured: worst vertex ${worstHeight.toExponential(3)} cm of height and ${worstRadius.toExponential(3)} cm of radius off the published stack, inside the ${GEO_EPS} cm geometry tolerance; widest ${widest.toFixed(4)} cm (hex corner) against counterbore ${P.wellR}`);
});

test('every plug lights through its own material, cloned and named per plug', (t) => {
  assert.ok(createPlugs, NO_RENDERER);
  const materials = proxyMaterials();
  const unit = createPlugs(materials);
  const seen = new Map();
  const names = new Set();
  for (const cyl of SPEC.cylinders) {
    const holder = unit.group.children.find((c) => c.name === `plug-cyl${cyl.num}`);
    assert.ok(holder, `no plug-cyl${cyl.num}: there is no glow to name`);
    const flashes = [];
    holder.traverse((o) => {
      if (o.isMesh && o.userData.kind === 'spark glow') flashes.push(o);
    });
    assert.equal(flashes.length, 1, `plug-cyl${cyl.num} carries ${flashes.length} glow solids; the row asks for exactly one additive tip per cylinder`);
    const flash = flashes[0];
    assert.ok(flash.castShadow === false && flash.receiveShadow === false, `plug-cyl${cyl.num}-flash casts or receives shadows: an additive tip is light, and a glowing sphere that shades the piston beside it is not a spark`);
    // The flash family is the one the app hands the renderer under the key "spark"
    // (src/render/materials.js:396 publishes it as an additive MeshBasicMaterial).
    // What a Node test can measure is that the renderer cloned THAT object instead of
    // inventing one, so every property is compared against the family that was handed
    // in. The properties of the published family itself are not reachable through this
    // harness: proxyMaterials() fabricates a MeshStandardMaterial per key
    // (test/support/engine-triangles.mjs:20-21), and createMaterials() builds canvas
    // textures and so refuses headless with "document is not defined" (materials.js:45
    // and 7 further canvas call sites). They are gated where they exist -
    // test/render.smoke.mjs boots the real app over CDP and reads the live materials.
    const handed = materials.spark;
    assert.equal(flash.material.type, handed.type, `plug-cyl${cyl.num}'s glow is a ${flash.material.type} while the family handed to the renderer under "spark" is a ${handed.type}: the renderer invented its own material instead of cloning the published one`);
    assert.equal(flash.material.blending, handed.blending, `plug-cyl${cyl.num}'s glow blends as ${flash.material.blending} against the handed family's ${handed.blending}: a clone that re-decides blending is no longer the published flash family`);
    assert.equal(flash.material.transparent, handed.transparent, `plug-cyl${cyl.num}'s glow is transparent=${flash.material.transparent} against the handed family's ${handed.transparent}`);
    assert.equal(flash.material.depthWrite, handed.depthWrite, `plug-cyl${cyl.num}'s glow has depthWrite=${flash.material.depthWrite} against the handed family's ${handed.depthWrite}`);
    assert.equal(flash.material.color.getHex(), handed.color.getHex(), `plug-cyl${cyl.num}'s glow colour ${flash.material.color.getHex().toString(16)} is not the handed family's ${handed.color.getHex().toString(16)}`);
    // A freshly built plug is dark: the flash is a reading of the firing law, and a
    // tip that inherits whatever default its family happens to carry can stand lit at
    // boot. The published M.spark does publish opacity 0 (src/render/materials.js:396),
    // but the stand-in family this harness injects defaults to 1 - measured, it is what
    // made this clause refuse before src/render/plugs.js wrote opacity 0 itself.
    assert.equal(flash.material.opacity, 0, `plug-cyl${cyl.num} was built reading opacity ${flash.material.opacity} (the handed family's default is ${handed.opacity}): a spark tip has to be dark until update(theta, advance) says otherwise`);
    assert.ok(Number.isFinite(P.glowR), 'SPEC.plug.glowR is not published, so a tip glow would be a radius the renderer invented');
    assert.equal(flash.material.name, `spark-cyl${cyl.num}`, `plug-cyl${cyl.num}-flash draws on a material named "${flash.material.name}": the cutaway clones materials by NAME (src/ui/viewControls.js), so plugs sharing a name share one opacity and every plug lights when any one fires`);
    assert.notEqual(flash.material, materials.spark, `plug-cyl${cyl.num} draws on the shared M.spark object itself: writing its opacity would write all ${SPEC.cylinders.length} plugs at once`);
    assert.ok(!seen.has(flash.material), `plug-cyl${cyl.num} shares one material object with plug-cyl${seen.get(flash.material)}`);
    seen.set(flash.material, cyl.num);
    names.add(flash.material.name);
  }
  assert.equal(names.size, SPEC.cylinders.length, `${names.size} distinct glow names for ${SPEC.cylinders.length} plugs`);
  // The independence has to be observable, not just structural: light one tip and
  // read every other one back.
  const first = seen.keys().next().value;
  first.opacity = 0.5;
  const others = [...seen.keys()].filter((m) => m !== first).map((m) => m.opacity);
  assert.ok(others.every((o) => o === 0), `writing 0.5 into one plug's glow left the others reading ${JSON.stringify(others)}: a plug that lights with a neighbour is not a firing indicator`);
  first.opacity = 0;
  t.diagnostic(`${seen.size} cloned glow materials, each named spark-cylN, all starting at opacity 0 (dark until the engine says otherwise)`);
});

// ---- the spark one of them shows (row A2-G3, the V12 form of P1-G5) ----------------
/** All twelve tip opacities after one drive of the plug unit at this crank pose. */
const flashMap = (unit, theta, advance) => {
  unit.update(theta, advance);
  const out = new Map();
  for (const cyl of SPEC.cylinders) {
    const holder = unit.group.children.find((c) => c.name === `plug-cyl${cyl.num}`);
    let flash = null;
    holder?.traverse((o) => {
      if (o.isMesh && o.userData.kind === 'spark glow') flash = o;
    });
    assert.ok(flash, `plug-cyl${cyl.num} has no glow solid for update(theta, advance) to pose, so no reading of it means anything`);
    assert.equal(flash.material.name, `spark-cyl${cyl.num}`, `update(theta, advance) wrote through "${flash.material.name}": a glow material that is not named per plug is shared, and a shared glow cannot show twelve separate sparks`);
    out.set(cyl.num, flash.material.opacity);
  }
  return out;
};
/** One tip's opacity at `cyc` crank degrees off its own cylinder's power TDC. */
const tipAt = (unit, cyl, cyc, advance) => flashMap(unit, wrap720(cyl.powerTDC + cyc), advance).get(cyl.num);
const LIT = (v) => (v ?? 0) > 1e-12;
/**
 * Bisection on the DRAWN flash: the cycle position where one tip crosses between
 * dark and lit. 60 halvings land far under a thousandth of a degree, so the arc the
 * law compares against the published window is a measured crank width and not a
 * count of samples.
 */
const tipEdge = (unit, cyl, advance, lo, hi) => {
  let a = lo, b = hi;
  const la = LIT(tipAt(unit, cyl, a, advance));
  assert.notEqual(la, LIT(tipAt(unit, cyl, b, advance)), `cyl ${cyl.num} reads ${la ? 'lit' : 'dark'} at both ${lo} and ${hi} degrees off its power TDC, so its burn window does not cross this bracket`);
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2;
    if (LIT(tipAt(unit, cyl, m, advance)) === la) a = m;
    else b = m;
  }
  return (a + b) / 2;
};
const tipArc = (unit, cyl, advance) => {
  const open = tipEdge(unit, cyl, advance, -advance - 1, -advance + 1);
  const close = tipEdge(unit, cyl, advance, IG.burnDeg - 1, IG.burnDeg + 1);
  return { open, close, arc: close - open };
};
/** One plug from each bank, read off SPEC.cylinders rather than named here. */
const onePerBank = ['L', 'R'].map((bank) => SPEC.cylinders.find((c) => c.bank === bank));

test('the tip flash is 1 - firingProgress across the published burn window: it opens at the spark, runs through power TDC and closes burnDeg after it', (t) => {
  assert.ok(createPlugs, NO_RENDERER);
  const unit = createPlugs(proxyMaterials());
  assert.ok(typeof unit.update === 'function', 'the plug unit has to hand back update(theta, advance): src/main.js is the caller this row names, and it poses the tips through it');
  const rows = [];
  for (const [rpm, throttle] of [[100, 100], [3200, 100], [100, 0], [4000, 0]]) {
    const adv = totalAdvance(rpm, throttle);
    const want = adv + IG.burnDeg;
    for (const cyl of onePerBank) {
      const { open, close, arc } = tipArc(unit, cyl, adv);
      assert.ok(Math.abs(arc - want) <= 1e-6, `cyl ${cyl.num} at ${rpm} rpm at ${throttle} % throttle keeps its tip lit for ${arc.toFixed(4)} crank degrees; the published window is total advance ${adv.toFixed(4)} + burn ${IG.burnDeg} = ${want.toFixed(4)}`);
      assert.ok(Math.abs(open + adv) <= 1e-6, `cyl ${cyl.num} opens its flash ${open.toFixed(4)} degrees off power TDC; the window opens at the spark instant, ${adv.toFixed(4)} degrees before TDC`);
      assert.ok(Math.abs(close - IG.burnDeg) <= 1e-6, `cyl ${cyl.num} closes its flash at ${close.toFixed(4)} degrees off power TDC; it has to close ${IG.burnDeg} crank degrees after power TDC`);
      // The grid stands on the PUBLISHED window, not on the bisected edges: a
      // bisection converges onto the flip from the dark side, so a sample sitting
      // exactly on its `open` is legitimately dark. The edges above gate where the
      // tip really flips; this grid gates what it reads at the poses the ignition
      // law publishes.
      const seen = [];
      for (let i = 0; i <= 40; i++) {
        const cyc = -adv + (i / 40) * arc;
        const got = tipAt(unit, cyl, cyc, adv);
        const need = 1 - firingProgress(cyl, wrap720(cyl.powerTDC + cyc), adv);
        assert.ok(Math.abs(got - (need < 0 ? 0 : need)) <= 1e-12, `cyl ${cyl.num} at ${Math.round((i / 40) * 100)} % of its window (${cyc.toFixed(4)} deg off power TDC): the material reads ${got} and firingProgress says ${need}; the contract is opacity = 1 - progress`);
        seen.push(got);
      }
      assert.ok(Math.abs(seen[0] - 1) <= 1e-9, `at the instant its spark fires cyl ${cyl.num} reads ${seen[0]}; firingProgress is 0 there, so the tip owes full brightness`);
      assert.ok(seen[seen.length - 1] <= 1e-9, `at the end of its window cyl ${cyl.num} still reads ${seen[seen.length - 1]}; progress is 1 there, so the tip has to be dark again`);
      for (let i = 1; i < seen.length; i++) assert.ok(seen[i] <= seen[i - 1] + 1e-12, `cyl ${cyl.num} does not decay monotonically inside its window: ${seen[i - 1]} followed by ${seen[i]}`);
      for (const cyc of [open - 0.25, close + 0.25, 90, 180, 300, 450, 600])
        assert.equal(tipAt(unit, cyl, cyc, adv), 0, `cyl ${cyl.num} shows flash at ${cyc.toFixed(2)} degrees off its power TDC, outside its window: firingProgress is -1 there, and a glow that never goes dark is not a spark`);
      rows.push(`${rpm} rpm at ${throttle} %: advance ${adv.toFixed(3)} -> ${arc.toFixed(3)} deg lit (cyl ${cyl.num})`);
    }
  }
  t.diagnostic(`burn window measured off the drawn tips: ${rows.join('; ')}; published base ${IG.baseDeg}, burn ${IG.burnDeg}, total-advance clamp ${IG.maxTotalDeg}`);
});

test('exactly one tip burns at any crank pose, and each of the twelve burns once per 720 degrees', (t) => {
  assert.ok(createPlugs, NO_RENDERER);
  const unit = createPlugs(proxyMaterials());
  const order = firingOrder();
  const spacing = 720 / SPEC.cylinders.length; // crank degrees between successive sparks
  const widest = IG.maxTotalDeg + IG.burnDeg;
  // On this row the widest legal window is EXACTLY the spark spacing: 40 + 20 = 60 =
  // 720/12. That is legal, not a collision, because the window closes at progress 1 and
  // update() writes opacity 0 there - the tip is dark at its own closing instant, which
  // the burn-window law gates on its own grid, and the sweep below counts lit tips at
  // every one of the 720 poses. A window any wider would overlap its neighbour's.
  assert.ok(widest <= spacing, `the widest legal window is the total-advance clamp ${IG.maxTotalDeg} + burn ${IG.burnDeg} = ${widest} crank degrees against ${spacing} degrees of spark spacing: it may touch its neighbour's window at one instant, never run past it`);
  const sweeps = [];
  for (const [rpm, throttle] of [[4000, 0], [100, 100], [1600, 50]]) {
    const adv = totalAdvance(rpm, throttle);
    const arc = adv + IG.burnDeg;
    // Spark instants, read off the ignition law rather than assumed: every one has
    // to land inside the arc its own plug is lit for.
    const sparks = SPEC.cylinders.map((c) => sparkAngle(c, rpm, throttle));
    const sorted = [...sparks].sort((a, b) => a - b);
    const gaps = sorted.map((s, i) => wrap720(sorted[(i + 1) % sorted.length] - s + 720));
    for (const g of gaps) assert.ok(Math.abs(g - spacing) <= 1e-9, `successive sparks stand ${g.toFixed(6)} crank degrees apart; ${SPEC.cylinders.length} sparks in one 720 degree cycle stand ${spacing} apart (${order.cyls.join('-')})`);
    // seeded one pose before the sweep so a window running across the 720 seam
    // counts as the one cyclic burn it is
    const seed = flashMap(unit, 719, adv);
    const was = new Map(SPEC.cylinders.map((c) => [c.num, LIT(seed.get(c.num))]));
    const runs = new Map(SPEC.cylinders.map((c) => [c.num, 0]));
    let maxLit = 0, minLit = SPEC.cylinders.length, darkPoses = 0;
    for (let theta = 0; theta < 720; theta++) {
      const m = flashMap(unit, theta, adv);
      let lit = 0;
      for (const c of SPEC.cylinders) {
        const on = LIT(m.get(c.num));
        if (on) {
          lit++;
          if (!was.get(c.num)) runs.set(c.num, runs.get(c.num) + 1);
        }
        was.set(c.num, on);
      }
      if (lit === 0) darkPoses++;
      if (lit > maxLit) maxLit = lit;
      if (lit < minLit) minLit = lit;
    }
    assert.equal(maxLit, 1, `at ${rpm} rpm at ${throttle} % throttle ${maxLit} tips are lit at once somewhere in the cycle; a ${arc.toFixed(3)} degree window inside ${spacing} degrees of spacing leaves every pose to one plug`);
    // How many poses stand dark is arithmetic, not taste: a cylinder keeps its tip lit
    // from its spark instant up to but not including burnDeg after TDC, so twelve
    // cylinders cover 12 x arc of the 720 poses. At the total-advance clamp that is
    // 12 x 60 = 720 - the windows tile the cycle and no pose stands unlit, which is the
    // definition of twelve sparks 60 degrees apart and not the row P1-G3 failure (there
    // a neighbour's window OVERLAPPED). Below the clamp the cycle owes 720 - 12 x arc
    // unlit poses and the sweep has to show them.
    const expectMin = SPEC.cylinders.length * arc >= 720 ? 1 : 0;
    assert.equal(minLit, expectMin, `at ${rpm} rpm at ${throttle} % throttle the least-lit pose shows ${minLit} tips; ${SPEC.cylinders.length} windows of ${arc.toFixed(3)} degrees cover ${SPEC.cylinders.length * arc} of the 720 poses, so the least-lit pose owes ${expectMin}`);
    assert.ok(maxLit * 720 >= SPEC.cylinders.length * arc, `the sweep read at most ${maxLit} lit per pose while ${SPEC.cylinders.length} windows of ${arc.toFixed(3)} degrees need ${SPEC.cylinders.length * arc} lit poses in total: the cycle cannot hold them`);
    for (const c of SPEC.cylinders) assert.equal(runs.get(c.num), 1, `cyl ${c.num} lights ${runs.get(c.num)} separate times in one 720 degree cycle at ${rpm} rpm: it is fired once per cycle, so its tip burns exactly once`);
    sweeps.push(`${rpm} rpm at ${throttle} %: at most ${maxLit} tip lit, ${minLit} at the least-lit pose, ${darkPoses} unlit poses, window ${arc.toFixed(3)}`);
  }
  t.diagnostic(`tip sweeps ${sweeps.join('; ')}; published order ${order.cyls.join('-')} at ${order.angles.join('-')}, ${spacing} degrees apart`);
});

// ---- the air the lit glow has while it is lit ---------------------------------------
// A glow only exists inside a burn window, so the poses that bind are the union of
// every window the advance law can deliver: cycle 720-maxTotalDeg..720 plus
// 0..burnDeg. That is V12's own row (base 14, burn 20, clamp 40), not the V8's.
const LIT_POSES = [];
for (let c = 720 - IG.maxTotalDeg; c < 720; c += 0.25) LIT_POSES.push(c);
for (let c = 0; c <= IG.burnDeg; c += 0.25) LIT_POSES.push(c);

const gapPoint = (cyl) => {
  const p = bankPoint(cyl.bank, plugStack().bottom, 0, B.stations[cyl.station]);
  return new THREE.Vector3(p.x, p.y, p.z);
};
/** Triangle records in a mesh's OWN space, plane form precomputed once. */
const localTris = (mesh) => {
  const geo = mesh.geometry, pos = geo.attributes.position, ix = geo.index, out = [];
  const at = (k) => new THREE.Vector3().fromBufferAttribute(pos, k);
  const n = ix ? ix.count : pos.count;
  for (let j = 0; j < n; j += 3) {
    const a = at(ix ? ix.getX(j) : j), b = at(ix ? ix.getX(j + 1) : j + 1), c = at(ix ? ix.getX(j + 2) : j + 2);
    const nn = b.clone().sub(a).cross(c.clone().sub(a));
    const len2 = nn.lengthSq();
    if (len2 < 1e-12) continue; // degenerate: no surface to measure against
    out.push({ a, b, c, n: nn, len2, d0: nn.dot(a), label: mesh.name });
  }
  return out;
};
const namedMeshes = (root, name) => {
  let node = null;
  root.traverse((o) => {
    if (!node && o.name === name) node = o;
  });
  assert.ok(node, `nothing in this assembly is named "${name}": the glow law cannot measure an obstacle it cannot find`);
  const out = [];
  node.traverse((o) => {
    if (o.isMesh) out.push(o);
  });
  assert.ok(out.length > 0, `"${name}" holds no mesh: there is no surface for the glow to keep its air from`);
  return out;
};
// The descent is the point: the valve named nodes are Groups (src/render/valvetrain.js
// :127) whose meshes are named -head / -stem / -retainer, so a mesh-NAME match finds
// only the piston body, the one part named exactly after its obstacle role.

test('the lit tip glow is the published sphere and keeps its air at every pose it can be lit at', (t) => {
  assert.ok(createPlugs, NO_RENDERER);
  const materials = proxyMaterials();
  const unit = createPlugs(materials);
  assert.ok(Number.isFinite(P.glowR), 'SPEC.plug.glowR is not published: a clearance law needs a published radius, not a renderer literal');
  const st = plugStack();
  // 1. the drawn glow really is the published sphere on the spark gap
  const glow1 = (() => {
    const holder = unit.group.children.find((c) => c.name === 'plug-cyl1');
    assert.ok(holder, 'no plug-cyl1 holder in the plug assembly');
    let out = null;
    holder.traverse((o) => {
      if (o.isMesh && o.userData.kind === 'spark glow') out = out ?? o;
    });
    return out;
  })();
  assert.ok(glow1, 'no spark glow solid on cyl 1: the additive tip row A2-G3 asks for is still undrawn');
  glow1.updateWorldMatrix(true, false);
  const c1 = SPEC.cylinders.find((c) => c.num === 1);
  const centre = gapPoint(c1);
  const gp = glow1.geometry.attributes.position;
  assert.ok(gp.count >= 40, `the glow mesh carries ${gp.count} vertices: a tip glow is a real surface or it is a sprite, and only a surface can be measured`);
  const v = new THREE.Vector3();
  let near = Infinity, far = -Infinity;
  for (let i = 0; i < gp.count; i++) {
    const d = v.fromBufferAttribute(gp, i).applyMatrix4(glow1.matrixWorld).distanceTo(centre);
    if (d < near) near = d;
    if (d > far) far = d;
  }
  assert.ok(Math.abs(near - P.glowR) <= GEO_EPS && Math.abs(far - P.glowR) <= GEO_EPS, `the drawn glow stands ${near.toFixed(9)}..${far.toFixed(9)} cm from cyl 1's spark gap at the stack bottom ${st.bottom.toFixed(2)} cm off the boss face, where SPEC.plug.glowR publishes ${P.glowR} cm`);
  // 2. the animated neighbours: its own piston body and its two valve heads, at every
  //    lit pose. Triangles stay in the mesh's own space and the probe is carried in,
  //    because a rigid transform preserves distance and the plane forms then cost
  //    nothing per pose.
  const crank = createCranktrain(materials);
  const valvetrain = createValvetrain(materials);
  const inv = new THREE.Matrix4(), lp = new THREE.Vector3();
  let anim = { d: Infinity }, obstacleSolids = 0, obstacleTris = 0;
  for (const cyl of SPEC.cylinders) {
    const obstacles = [
      ...namedMeshes(crank.group, `piston-cyl${cyl.num}-body`),
      ...namedMeshes(valvetrain.group, `valve-cyl${cyl.num}-intake`),
      ...namedMeshes(valvetrain.group, `valve-cyl${cyl.num}-exhaust`),
    ];
    assert.ok(obstacles.length >= 3, `cyl ${cyl.num} handed the glow ${obstacles.length} animated solids where its piston body plus its two valve assemblies (head, stem, retainer each) owe at least 3`);
    const sets = obstacles.map((m) => ({ mesh: m, tris: localTris(m) }));
    obstacleSolids += sets.length;
    obstacleTris += sets.reduce((s, x) => s + x.tris.length, 0);
    const g = gapPoint(cyl);
    for (const cycle of LIT_POSES) {
      const theta = wrap720(cyl.powerTDC + cycle);
      crank.update(theta); // the assemblies pose their parts exactly as src/main.js drives them
      valvetrain.update(theta);
      for (const { mesh, tris } of sets) {
        mesh.updateWorldMatrix(true, false);
        inv.copy(mesh.matrixWorld).invert();
        lp.copy(g).applyMatrix4(inv);
        for (const tr of tris) {
          const d = distToTriangle(tr, lp);
          if (d < anim.d) anim = { d, cycle: +cycle.toFixed(2), who: tr.label, cyl: cyl.num };
        }
      }
    }
  }
  // 3. the static castings the plug is screwed into and stands beside: block, heads,
  //    pipework. The plug's own triangles are never among them - a part measured
  //    against itself always reads zero.
  const cast = trisOf([createBlock(materials), createHeads(materials).group, createManifolds(materials).group]);
  assert.ok(cast.length > 20000, `the casting-only shell holds ${cast.length} triangles: the law would measure nothing`);
  let castWorst = { d: Infinity };
  const pad = P.glowR + P.clr + 1;
  for (const cyl of SPEC.cylinders) {
    const g = gapPoint(cyl);
    const cands = regionTris(cast, [g.x - pad, g.y - pad, g.z - pad], [g.x + pad, g.y + pad, g.z + pad]).map((tr) => ({ a: tr.a, b: tr.b, c: tr.c, n: tr.nrm, len2: tr.nrm.lengthSq(), d0: tr.nrm.dot(tr.a), label: tr.label }));
    for (const tr of cands) {
      const d = distToTriangle(tr, g);
      if (d < castWorst.d) castWorst = { d, who: tr.label, cyl: cyl.num };
    }
  }
  assert.ok(anim.who && castWorst.who, 'the glow sweep found no obstacle at all: it measured an empty obstacle set');
  const airAnim = anim.d - P.glowR;
  const airCast = castWorst.d - P.glowR;
  assert.ok(airAnim >= P.clr - 1e-9, `cyl ${anim.cyl}'s glow stands ${anim.d.toFixed(4)} cm from ${anim.who} at cycle ${anim.cycle} while it is lit: a sphere of radius ${P.glowR} leaves ${airAnim.toFixed(4)} cm and SPEC.plug.clr publishes ${P.clr}`);
  assert.ok(airCast >= P.clr - 1e-9, `cyl ${castWorst.cyl}'s glow stands ${castWorst.d.toFixed(4)} cm from the casting part ${castWorst.who}: a sphere of radius ${P.glowR} leaves ${airCast.toFixed(4)} cm against ${P.clr}`);
  const ceiling = Math.min(anim.d, castWorst.d) - P.clr;
  assert.ok(P.glowR >= P.electrode.rTip, `SPEC.plug.glowR ${P.glowR} is under the electrode tip radius ${P.electrode.rTip} it is meant to cover: a glow smaller than the live end does not show the spark`);
  assert.ok(P.glowR <= ceiling + 1e-9, `SPEC.plug.glowR ${P.glowR} is over the ceiling the lit poses allow: the binding air while lit is ${Math.min(anim.d, castWorst.d).toFixed(4)} cm minus clr ${P.clr} = ${ceiling.toFixed(4)} cm`);
  t.diagnostic(`glow ${P.glowR} cm on the gap point ${st.bottom.toFixed(2)} cm off the boss face, over ${LIT_POSES.length} lit poses per cylinder against ${obstacleSolids} animated obstacle solids (${obstacleTris} triangles); tightest while lit ${anim.d.toFixed(4)} cm to ${anim.who} (cyl ${anim.cyl}, cycle ${anim.cycle}) and ${castWorst.d.toFixed(4)} cm to ${castWorst.who} (cyl ${castWorst.cyl}) out of ${cast.length} casting triangles; keeps ${airAnim.toFixed(4)} cm / ${airCast.toFixed(4)} cm against clr ${P.clr}; published band ${P.electrode.rTip}..${ceiling.toFixed(4)} cm`);
});
