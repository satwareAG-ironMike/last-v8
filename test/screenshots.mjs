// G7 oracle: the picture and the geometry behind it, measured on the live tree.
//
// G6 proves the controls work. This gate proves what the controls produce: that the
// thing on screen is a cross-plane V8 whose parts are attached to each other and move
// off one crank angle. Every law below is measured off the rendered meshes - live
// vertices, live group transforms - and compared against src/engine/timing.js, which is
// the authority the renderer is driven from. A mesh measured here is not a constant
// read back from the spec: the spec numbers are quoted as the expectation, the mesh is
// the evidence.
//
// Measurement discipline, each lesson bought from a wrong first answer (tmp/attach-probe.mjs):
//   - a pinned crank angle only reaches the meshes after a real animation frame, so
//     every measurement waits for frames with rpm 0 while running (state.step adds 0
//     degrees, so the angle holds and cranktrain.update(theta) still runs every frame);
//   - geometry.boundingBox is axis aligned in the MESH'S OWN frame and this renderer
//     bakes the 45 degree bank tilt into local coordinates, so extents are taken from
//     actual vertices, transformed into bank space: station, along the bore axis, out
//     of it;
//   - contact is TRIANGLE-SET to TRIANGLE-SET (issue #70): the minimum plane-to-plane
//     distance between the drawn surfaces, measured by test/support/tri-contact.mjs.
//     A part whose nearest faces stand 0.05 cm apart is detached, whatever its name
//     says - and a reading is no longer a property of how densely a face happens to
//     carry sampled vertices. The stride sampler this file used to carry read 0.1375 cm
//     against an 0.08 ceiling on a corner-only re-tessellation of the deck stay ribs that
//     moved not one coordinate: six readings moved, four went over their ceiling
//     (tmp/v8-70-red-poke.out), and the drawn planes never changed at all.
//
// The pixel laws are relational on purpose: identical vs different, wider vs narrower,
// non-blank. No invented brightness magnitude is asserted.
import { ROOT, withPage } from './support/browser.mjs';
import { compareDetail, compareLine, compareVerdict, detailLine, normalizeWarning, PINNED_BACKEND, backendVerdict, refusal, shotLine, shotVerdict } from './support/record.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SPEC } from '../src/engine/spec.js';
import { crankEvent, eventMid } from '../src/engine/timing.js';
import { firingProgress } from '../src/engine/timing.js';
import { sparkAngle, totalAdvance } from '../src/engine/ignition.js';
// The authority for the one exemption the PBR law below grants: the product's own
// published table of additive light families. Read from the module rather than
// typed here, so the gate and the renderer cannot drift apart.
import { GLOW_SPECS } from '../src/render/materials.js';
// The authorities for the second build this gate boots (row A1-G5 "in DOHC and in OHV",
// row P1-G6 "the OHV valvetrain in CUTAWAY and EXPLODED"). Read from the modules that
// publish them, so the gate never types a count the engine already owns.
import { followers, ohvBearings, ohvLifterGallery, ohvLifters, ohvPushrods, standDatums } from '../src/engine/layout.js';
import { ohvCamLayout } from '../src/engine/ohv.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Pinned crank angles the laws are measured at. 0 is TDC for cylinders 1 and 6 and BDC
// for 4 and 7; the two peak-lift angles are DERIVED from the published cam events in
// src/engine/spec.js - crankEvent(cyl, eventMid(valve)) is where a lobe nose faces its
// follower - so this audit re-derives them whenever the events are re-tuned instead of
// keeping a stale number. Cylinder 2 drives the intake pin because its peak lands at
// 389, inside cylinder 1's intake stroke (360..540), so the same pin also proves that
// the four strokes really go round. The rest spread the cycle.
const CYL1 = SPEC.cylinders.find((c) => c.num === 1);
const CYL2 = SPEC.cylinders.find((c) => c.num === 2);
const PEAK_EXH_CYL1 = crankEvent(CYL1, eventMid('exhaust'));
const PEAK_INT_CYL2 = crankEvent(CYL2, eventMid('intake'));
const ANGLES = [0, 90, 180, PEAK_EXH_CYL1, 340, PEAK_INT_CYL2, 540, 719];

// A tolerance for a reading taken off DRAWN vertices. three stores those as float32, whose step
// at the 16.5 cm station is 1.9e-6 cm, and the page reports them rounded to six decimals, so
// nothing read this way can be pinned tighter: the same read over all 64 rod poses leaves
// 4.5e-9 cm (tmp/v8-90-measure.out). Reads taken off a group transform stay at 1e-9.
const DRAWN_EPS = 1e-5;

// ---- page-side: measure the rendered tree against the authority ----------------
// No backticks inside: this whole body is inserted into a template literal below.
const MEASURE = `(async () => {
  const v = window.__v8, THREE = v.THREE, S = v.SPEC;
  const tm = await import('/src/engine/timing.js');
  // issue #70: contact is measured off the drawn triangles, through the same collector
  // the machined-void laws use (ray-triangles.mjs trisOf), so a declared contact limit
  // gates the planes of the iron and not the density of a vertex sampling.
  const tc = await import('/test/support/tri-contact.mjs');
  const r = (n, k) => +Number(n).toFixed(k === undefined ? 6 : k);
  const theta = v.state.theta;
  const members = v.view.members;
  const bankInv = (bank) => new THREE.Matrix4()
    .makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...v.bankUp(bank)), new THREE.Vector3(...v.bankOut(bank)))
    .invert();

  // tight bank-space vertex extents: (station, along the bore axis, out of it)
  const extents = (name, bank, station) => {
    const o = members.get(name);
    if (!o) return null;
    o.updateWorldMatrix(true, true);
    const inv = bankInv(bank);
    const p = new THREE.Vector3();
    let alongLo = Infinity, alongHi = -Infinity, radialIn = Infinity, radialOut = 0, verts = 0;
    o.traverse((m) => {
      if (!m.isMesh || !m.geometry.attributes || !m.geometry.attributes.position) return;
      const a = m.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) {
        p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv);
        if (p.y < alongLo) alongLo = p.y;
        if (p.y > alongHi) alongHi = p.y;
        const d = Math.hypot(p.x - station, p.z);
        if (d < radialIn) radialIn = d;
        if (d > radialOut) radialOut = d;
        verts += 1;
      }
    });
    return { alongLo, alongHi, radialIn, radialOut, verts };
  };
  const boxOf = (name) => {
    const o = members.get(name);
    if (!o) return null;
    o.updateWorldMatrix(true, true);
    return new THREE.Box3().setFromObject(o);
  };
  // Triangle shells are rebuilt for every measurement (parts move between pins) but
  // shared between the nineteen pairs of one measurement, so a member's triangles are
  // hashed once per angle. triSetDistance is exact for gaps under the radius it
  // stopped under, so what a limit compares is the planes of the iron.
  const shellMemo = new Map();
  const shellOf = (name) => {
    if (!shellMemo.has(name)) {
      const o = members.get(name);
      if (!o) return null;
      o.updateWorldMatrix(true, true);
      shellMemo.set(name, tc.triShell(o));
    }
    return shellMemo.get(name);
  };
  const contact = (a, b) => {
    const A = shellOf(a), B = shellOf(b);
    if (!A || !B) return { missing: (A ? '' : ' ' + a) + (B ? '' : ' ' + b) };
    return { gap: tc.triSetDistance(A, B).d };
  };

  // ---- the crank chain: rod on its crankpin, rod on its piston, piston on the authority
  const chain = [];
  for (const cyl of S.cylinders) {
    const rodG = members.get('rod-cyl' + cyl.num);
    const pistonG = members.get('piston-cyl' + cyl.num);
    rodG.updateWorldMatrix(true, true);
    pistonG.updateWorldMatrix(true, true);
    const cp = tm.crankPinPoint(cyl, theta);
    const pp = tm.pistonPinPoint(cyl, theta);
    const off = (cyl.bank === 'R' ? 1 : -1) * S.rod.pinOffCm; // two cylinders share one crankpin: their rods sit side by side on it
    const big = new THREE.Vector3().setFromMatrixPosition(rodG.matrixWorld);
    // The DRAWN small end, off its own box. The typed canonical point (0, rod.length, 0) this
    // probe used to transform is where a straight rod's small end would be: it read the 0.7 cm
    // bank offset to 6.7e-16 while the drawn small end stood that same 0.7 cm beside the piston
    // pin, so this gate reported the rod seated through it (issue #90; tmp/v8-90-measure.out).
    const smallMesh = rodG.getObjectByName('rod-cyl' + cyl.num + '-small');
    const small = smallMesh
      ? new THREE.Box3().setFromObject(smallMesh).getCenter(new THREE.Vector3())
      : null;
    const axis = new THREE.Vector3(...v.bankUp(cyl.bank));
    const rel = new THREE.Vector3().setFromMatrixPosition(pistonG.matrixWorld);
    const along = rel.dot(axis);
    const station = S.block.stations[cyl.station];
    const pe = extents('piston-cyl' + cyl.num, cyl.bank, station);
    const le = extents('liner-cyl' + cyl.num, cyl.bank, station);
    const smallBank = small ? small.clone().applyMatrix4(bankInv(cyl.bank)) : null;
    chain.push({
      cyl: cyl.num, bank: cyl.bank, station, stroke: tm.strokeOf(cyl, theta),
      smallEndMissing: !smallMesh,
      bigEndToCrankPinPlusOff: r(big.distanceTo(new THREE.Vector3(cp.x + off, cp.y, cp.z))),
      rodSpan: small ? r(small.distanceTo(big)) : null,
      pistonGroupAlongError: r(Math.abs(along - tm.pistonAlong(cyl, theta))),
      smallEndToPistonPinAuthority: small ? r(small.distanceTo(new THREE.Vector3(pp.x, pp.y, pp.z))) : null,
      bankOffset: off,
      pistonAlong: r(pe.alongLo, 3) + '..' + r(pe.alongHi, 3),
      pistonAlongLo: r(pe.alongLo, 4), pistonAlongHi: r(pe.alongHi, 4),
      pistonRadial: r(pe.radialOut, 4),
      linerAlong: r(le.alongLo, 3) + '..' + r(le.alongHi, 3),
      linerAlongLo: r(le.alongLo, 4), linerAlongHi: r(le.alongHi, 4),
      linerHoleRadius: r(le.radialIn, 4), linerOuterRadius: r(le.radialOut, 4),
      crownToDeck: r(S.block.deckA - pe.alongHi, 4),
      skirtToBoreStart: r(pe.alongLo - S.block.boreStartA, 4),
      // piston crown radius against the liner's INNER wall: the gap the piston must
      // not run into. Measured on this build 0.07 cm, so the declared limit is 0.05.
      wallClearance: r(le.radialIn - pe.radialOut, 4),
      // bank coords: x is the crank-axis station, y is along the bore, z is out of it.
      // The side-by-side offset of two rods on one crankpin runs along the station
      // axis, so containment is measured as the radial distance to the bore axis - and
      // that distance is 0.0000, because the small end shares the piston pin, which sits
      // on the axis; issue #90 read 0.7 here with the drawn rod beside the pin.
      smallEndRadialToBoreAxis: small ? r(Math.hypot(smallBank.x - station, smallBank.z), 4) : null,
      smallEndInsidePiston:
        !!small && smallBank.y > pe.alongLo && smallBank.y < pe.alongHi && Math.hypot(smallBank.x - station, smallBank.z) < pe.radialOut,
      verts: pe.verts,
    });
  }

  // ---- the valve train: lift read out of the meshes, against the authority
  const H = S.head, V = S.valves;
  const mounted = H.stemToTip - H.retainerGap - H.guideLength;
  const valves = [];
  for (const cyl of S.cylinders) {
    for (const valve of ['intake', 'exhaust']) {
      const g = members.get('bucket-cyl' + cyl.num + '-' + valve);
      g.updateWorldMatrix(true, true);
      const d = new THREE.Vector3(...tm.valveAxisDir(cyl, valve));
      const cap = tm.camAxisPoint(cyl, valve);
      const capV = new THREE.Vector3(cap.x, cap.y, cap.z);
      const pos = new THREE.Vector3().setFromMatrixPosition(g.matrixWorld);
      const lawPoint = capV.clone().addScaledVector(d, -(H.camBaseRadius + H.bucketHeight / 2 + tm.valveLift(cyl, valve, theta)));
      const spring = members.get('spring-cyl' + cyl.num + '-' + valve);
      valves.push({
        cyl: cyl.num, valve, cycle: r(tm.cycleAngle(cyl, theta), 2), stroke: tm.strokeOf(cyl, theta),
        authority: r(tm.valveLift(cyl, valve, theta), 6),
        fromSpring: r(mounted * (1 - spring.scale.y), 6),
        bucketToPlacementLaw: r(pos.distanceTo(lawPoint)),
        noseAz: r(tm.lobeAzimuth(cyl, valve, theta), 3),
        followerAz: r(tm.followerAzimuth(cyl, valve), 3),
      });
    }
  }

  // ---- the piston really moves the way its stroke name says it does
  // measured off the live tree: bank-space along at theta-1 and theta+1.
  const motion = [];
  const live = v.state.theta;
  // A crank angle only reaches the meshes through the module that places them, so the
  // step is posed by calling it - exactly what the animation loop does every frame.
  const poseAt = (deg) => {
    v.cranktrain.update(deg);
    v.valvetrain.update(deg);
    v.engine.updateMatrixWorld(true);
  };
  const alongAt = (cyl) => {
    const o = members.get('piston-cyl' + cyl.num);
    o.updateWorldMatrix(true, true);
    return new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).dot(new THREE.Vector3(...v.bankUp(cyl.bank)));
  };
  // A dead centre cannot be measured with a short step at all: one degree before and
  // one degree after top dead centre are mirror images, so a step across one reads
  // 0 cm for a piston that is plainly on its way down (that is what this law measured
  // on its first run). The law is therefore the whole cycle: across every 20 degree
  // interval of the 720 the piston must travel the direction its stroke names, and the
  // only intervals skipped are the ones that cross a stroke boundary, where reversing
  // is exactly what a dead centre is.
  // Two grids in one sweep: the monotonicity law is measured on 20 degree intervals
  // (37 samples per cylinder), and the two ends of the stroke are found on a 5 degree
  // grid. The distinction is not cosmetic - a piston's extremes sit exactly at its dead
  // centres, and a 20 degree grid can only pass within half a step of one, so the old
  // single-grid span read 7.8785 cm for the four cylinders whose dead centres fall on odd
  // multiples of 10 while their stroke is 8.0 (tmp/g7-run9.out). Shortening the step only
  // for the extremes keeps the declared interval law byte-for-byte the same, and one
  // shared sweep costs fewer poses than the old per-cylinder loops.
  const STEP_DEG = 20;
  const END_STEP_DEG = 5;
  const st = S.cylinders.map((cyl) => ({
    cyl: cyl.num, measured: 0, skipped: 0, widest: 0, firstBad: null,
    lo: Infinity, hi: -Infinity, prevStroke: null, prevAlong: null,
  }));
  const byCyl = new Map(st.map((z) => [z.cyl, z]));
  for (let a = 0; a <= 720; a += END_STEP_DEG) {
    poseAt(a % 720);
    for (const cyl of S.cylinders) {
      const z = byCyl.get(cyl.num);
      const along = alongAt(cyl);
      if (along < z.lo) z.lo = along;
      if (along > z.hi) z.hi = along;
      if (a % STEP_DEG !== 0) continue; // the interval law keeps its own, declared grid
      const stroke = tm.strokeOf(cyl, a % 720);
      if (z.prevStroke !== null) {
        if (stroke !== z.prevStroke) {
          z.skipped += 1;
        } else {
          const d = along - z.prevAlong;
          z.measured += 1;
          const down = stroke === 'POWER' || stroke === 'INTAKE';
          const ok = down ? d < -0.05 : d > 0.05;
          if (!ok && !z.firstBad) z.firstBad = { from: a - STEP_DEG, to: a, stroke, delta: r(d, 4) };
          if (Math.abs(d) > z.widest) z.widest = Math.abs(d);
        }
      }
      z.prevStroke = stroke;
      z.prevAlong = along;
    }
  }
  for (const z of st)
    motion.push({ cyl: z.cyl, measured: z.measured, skipped: z.skipped, widest: r(z.widest, 4), span: r(z.hi - z.lo, 4), firstBad: z.firstBad });
  poseAt(live);

  // ---- camshafts: half crank speed, and the lobe nose on the follower at peak lift
  const DEG = 180 / Math.PI;
  const cams = v.valvetrain.cams.map((c) => {
    const rot = ((c.rotation.x * DEG) % 360 + 360) % 360;
    return { name: c.name, rot, want: ((theta / S.cam.halfSpeedRatio) % 360 + 360) % 360 };
  });

  const pairs = [
    ['rod-cyl1', 'crank'], ['rod-cyl5', 'crank'],
    ['headers-L', 'head-L'], ['headers-R', 'head-R'], ['intake-L', 'head-L'], ['intake-R', 'head-R'],
    ['bucket-cyl1-exhaust', 'cam-L-exhaust'], ['bucket-cyl4-intake', 'cam-R-intake'],
    ['spring-cyl1-intake', 'bucket-cyl1-intake'], ['gasket-L', 'head-L'], ['gasket-R', 'head-R'],
    ['cam-cover-L-intake', 'head-L'], ['cam-cover-R-exhaust', 'head-R'],
    ['rod-cyl1', 'piston-cyl1'], ['rod-cyl4', 'piston-cyl4'],
    ['oil-pan', 'crankcase'], ['head-bolts', 'crankcase'], ['gasket-L', 'crankcase'], ['head-bolts', 'head-L'],
  ].map(([a, b]) => {
    const c = contact(a, b);
    return c.missing ? { a, b, missing: c.missing } : { a, b, gap: r(c.gap, 4) };
  });

  // ---- assembled state: nothing left attached to a wrapper, nothing outlined
  const vs = v.viewState();
  let wrappers = 0;
  v.engine.traverse((o) => { if (o.parent && String(o.parent.name).indexOf('explode:') === 0) wrappers += 1; });
  let outlines = 0;
  v.scene.traverse((o) => { if (o.parent === v.scene && String(o.name).indexOf('selection') === 0) outlines += 1; });
  const union = new THREE.Box3();
  const names = [...members.keys()];
  for (const n of names) { const b = boxOf(n); if (b) union.union(b); }
  let orphan = 0;
  const gapOf = (a, b, k) => Math.max(0, Math.max(b.min[k] - a.max[k], a.min[k] - b.max[k]));
  const boxes = names.map((n) => boxOf(n));
  for (let i = 0; i < names.length; i++) {
    let best = Infinity;
    for (let j = 0; j < names.length; j++) {
      if (i === j || !boxes[i] || !boxes[j]) continue;
      const d = Math.hypot(gapOf(boxes[i], boxes[j], 'x'), gapOf(boxes[i], boxes[j], 'y'), gapOf(boxes[i], boxes[j], 'z'));
      if (d < best) best = d;
    }
    if (!(best < 1e-6)) orphan += 1;
  }

  // ---- screen coverage of one member, for the framing law
  const cover = (name) => {
    const b = boxOf(name);
    if (!b) return null;
    const cam = v.camera;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
      const n = new THREE.Vector3(x, y, z).project(cam);
      if (n.x < x0) x0 = n.x;
      if (n.x > x1) x1 = n.x;
      if (n.y < y0) y0 = n.y;
      if (n.y > y1) y1 = n.y;
    }
    const w = Math.max(0, Math.min(2, x1) - Math.max(-2, x0)) / 2;
    const h = Math.max(0, Math.min(2, y1) - Math.max(-2, y0)) / 2;
    return { fraction: w * h, w: r(w, 3), h: r(h, 3) };
  };

  // ---- what the assembly is really made of, read off the live meshes ----------------
  // "Realistic PBR metals" and "procedural geometry only - no downloaded models" are
  // claims about the materials the renderer hands the meshes, so they are measured there
  // instead of by grepping the source: every mesh in the scene, the material type it is
  // drawn with, the metalness/roughness of each family, and what kind of texture every
  // map on it is. A mesh left without a material gets three's default MeshBasicMaterial,
  // which is not PBR at all; a texture that came from a loader is never a CanvasTexture.
  // scene.environment is a PMREM generated from a drawn canvas (createEnvironment in
  // src/render/materials.js), not a map on a part, so it is out of this scope.
  const MAP_KINDS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'bumpMap', 'alphaMap', 'emissiveMap'];
  const textureKind = (t) => (t.isCanvasTexture ? 'canvas'
    : t.isDataTexture ? 'data'
    : t.isCompressedTexture ? 'compressed'
    : (t.constructor && t.constructor.name) || 'unknown');
  const fams = new Map();
  const typeCounts = {};
  const mapKinds = {};
  let meshCount = 0, noMaterial = 0, nonStandard = 0, mapsTotal = 0;
  const notCanvas = [];
  // Every mesh that is NOT drawn with a metal/roughness PBR material is recorded by
  // name here, so the exemption the law below grants is a named list measured off
  // the live tree - not a blind count that could hide an unfinished part.
  const glowRows = [];
  v.scene.traverse((o) => {
    if (!o.isMesh) return;
    meshCount += 1;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const mt of list) {
      if (!mt) { noMaterial += 1; continue; }
      typeCounts[mt.type] = (typeCounts[mt.type] || 0) + 1;
      let glowRow = null;
      if (!mt.isMeshStandardMaterial) {
        nonStandard += 1;
        glowRow = {
          mesh: o.name || '(unnamed mesh)',
          material: mt.name || '(unnamed)',
          type: mt.type,
          additive: mt.blending === THREE.AdditiveBlending,
          transparent: mt.transparent === true,
          depthWriteOff: mt.depthWrite === false,
          depthTest: mt.depthTest !== false,
          opacity: Number((mt.opacity ?? 1).toFixed(6)),
          color: mt.color && mt.color.getHex ? mt.color.getHex() : null,
          maps: 0,
        };
        glowRows.push(glowRow);
      }
      const key = mt.name || '(unnamed)';
      let f = fams.get(key);
      if (!f) {
        f = { name: key, type: mt.type, meshes: 0, metalness: (mt.metalness === undefined ? null : mt.metalness),
          roughness: (mt.roughness === undefined ? null : mt.roughness), maps: 0, canvasMaps: 0 };
        fams.set(key, f);
      }
      f.meshes += 1;
      for (const k of MAP_KINDS) {
        if (!mt[k]) continue;
        f.maps += 1;
        mapsTotal += 1;
        if (glowRow) glowRow.maps += 1;
        const kk = textureKind(mt[k]);
        mapKinds[kk] = (mapKinds[kk] || 0) + 1;
        if (kk === 'canvas') f.canvasMaps += 1;
        else if (notCanvas.length < 6) notCanvas.push(key + '.' + k + ' is a ' + kk);
      }
    }
  });
  const famRows = [...fams.values()].sort((a, b) => b.meshes - a.meshes).map((x) => ({
    name: x.name, type: x.type, meshes: x.meshes, metalness: x.metalness, roughness: x.roughness,
    maps: x.maps, canvasMaps: x.canvasMaps,
  }));
  const mats = {
    meshCount, noMaterial, nonStandard, mapsTotal, families: famRows.length,
    types: typeCounts, mapKinds, notCanvas, rows: famRows, glow: glowRows,
  };

  return {
    theta, members: names.length, chain, valves, motion, cams, pairs, wrappers, outlines, orphan, materials: mats,
    union: { min: [union.min.x, union.min.y, union.min.z].map((n) => r(n, 3)), max: [union.max.x, union.max.y, union.max.z].map((n) => r(n, 3)) },
    view: { fraction: vs.fraction, moved: vs.moved, cutaway: vs.cutaway, inspected: vs.inspected, engineZ: r(vs.engineZ, 4) },
    coverHome: cover('piston-cyl1'),
    spec: {
      boreRadius: S.block.boreRadius, boreStartA: S.block.boreStartA, deckA: S.block.deckA,
      stroke: S.stroke, rodLength: S.rod.length, rodSpan: S.rod.spanCm, pinOff: S.rod.pinOffCm,
      smallEndRadius: S.rod.smallEndRadius, maxLift: V.maxLift,
      retainerGap: H.retainerGap, halfSpeedRatio: S.cam.halfSpeedRatio,
    },
  };
})()`;

// ---- page-side: pixel stats over the drawing buffer, rendered in this call ------
const PIXELS = `(() => {
  const v = window.__v8;
  v.renderer.render(v.scene, v.camera);
  const gl = v.renderer.getContext();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let hash = 2166136261;
  const feed = (byte) => { hash ^= byte; hash = (hash * 16777619) >>> 0; };
  // A fingerprint of the TREE, on an accumulator of its own and deliberately read
  // AFTER the pixels: the two questions are separate - "did the assembly move" and
  // "did the rasteriser reproduce the same picture". Sharing one number here makes a
  // rasteriser event look like a moving assembly.
  let treeHash = 2166136261;
  const mix = (num) => {
    const str = String(Math.round(num * 1e6));
    for (let i = 0; i < str.length; i++) { treeHash ^= str.charCodeAt(i); treeHash = (treeHash * 16777619) >>> 0; }
  };
  const fingerprint = (o) => {
    o.updateWorldMatrix(true, true);
    const e = o.matrixWorld.elements;
    for (let i = 0; i < 16; i++) mix(e[i]);
  };
  let lit = 0, n = 0, sum = 0, min = 255, max = 0;
  let r0 = h, r1 = -1, c0 = w, c1 = -1;
  const stride = 3;
  const samples = [];
  for (let y = 0; y < h; y += stride) {
    for (let x = 0; x < w; x += stride) {
      const i = (y * w + x) * 4;
      feed(px[i]); feed(px[i + 1]); feed(px[i + 2]);
      const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
      samples.push(Math.round(l));
      n += 1; sum += l;
      if (l < min) min = l;
      if (l > max) max = l;
      if (l > 40) {
        lit += 1;
        if (y < r0) r0 = y;
        if (y > r1) r1 = y;
        if (x < c0) c0 = x;
        if (x > c1) c1 = x;
      }
    }
  }
  fingerprint(v.camera);
  fingerprint(v.engine);
  for (const o of v.view.members.values()) fingerprint(o);
  const tree = treeHash;
  // One sample-to-sample distance over this read's grid against any reference the caller
  // holds. maxDelta alone would hide how much the picture moved everywhere else, and a
  // mean over ALL samples would hide it in the 98% that did not move: meanDelta is the
  // mean over the pixels that changed.
  const distance = (ref) => {
    let differing = 0, maxDelta = 0, sumDelta = 0;
    for (let i = 0; i < samples.length && i < ref.length; i++) {
      const d = Math.abs(samples[i] - ref[i]);
      if (d > 0) differing += 1;
      if (d > maxDelta) maxDelta = d;
      sumDelta += d;
    }
    return {
      differing, of: samples.length, pct: +((100 * differing) / samples.length).toFixed(4), maxDelta,
      meanDelta: differing ? +(sumDelta / differing).toFixed(2) : 0,
    };
  };
  // The rolling reference: this read against the one that immediately preceded it.
  const diff = window.__pixelRef ? distance(window.__pixelRef) : null;
  // The held reference (issue #85): this read against the crank 0 cutaway picture the gate
  // published into window.__pixelHome. The round trip's return frame is measured against
  // the picture IT LEFT, not against the crank 180 picture it visited in between.
  const homeDiff = window.__pixelHome ? distance(window.__pixelHome) : null;
  window.__pixelRef = samples;
  return {
    hash, tree, w, h, samples: n, litFraction: lit / n, min: +min.toFixed(1), max: +max.toFixed(1),
    contrast: +(max - min).toFixed(1), mean: +(sum / n).toFixed(3), diff, homeDiff,
    litSpan: { rows: r1 - r0, cols: c1 - c0, area: (r1 - r0) * (c1 - c0) },
    drawCalls: v.renderer.info.render.calls,
  };
})()`;

/**
 * Row A1-G5's three named things, read in the live page: the coolant network
 * src/engine/coolant.js publishes, the oil network src/engine/oil.js publishes and the
 * chain src/engine/drive.js lays out. The gate compares the published list with the
 * members the scene really holds - the authority is the network, never a typed list.
 */
const FLUIDS = `(async () => {
  const v = window.__v8, THREE = v.THREE;
  const { coolantNetwork } = await import('/src/engine/coolant.js');
  const { oilNetwork } = await import('/src/engine/oil.js');
  const { chainPitch } = await import('/src/engine/drive.js');
  const r = (n, k) => +Number(n).toFixed(k === undefined ? 6 : k);
  const net = (n) => (typeof n === 'string' ? n : n && (n.member || n.name || n.id));

  const cn = coolantNetwork(v.variant());
  const coolantNames = (cn.members || []).map(net).filter(Boolean);
  const oilNet = oilNetwork(v.variant());
  const oilNames = [oilNet.supply, ...oilNet.galleries, ...oilNet.camGalleries, ...oilNet.links,
    ...oilNet.bridges, ...oilNet.feeds].map((b) => b && b.id).filter(Boolean);
  const pendingOil = (oilNet.pendingGalleries || []).map(net).filter(Boolean);

  const inspectable = new Set(v.view.inspectables().map((i) => i.name));
  const drawn = (name) => {
    const o = v.view.members.get(name);
    if (!o) return null;
    let meshes = 0, verts = 0;
    o.traverse((x) => {
      if (!x.isMesh) return;
      meshes += 1;
      const pos = x.geometry && x.geometry.attributes && x.geometry.attributes.position;
      verts += pos ? pos.count : 0;
    });
    return { meshes, verts };
  };
  const census = (names) => {
    const missing = [], empty = [], offMenu = [];
    for (const n of names) {
      const d = drawn(n);
      if (!d) { missing.push(n); continue; }
      if (d.verts === 0) empty.push(n);
      if (!inspectable.has(n)) offMenu.push(n);
    }
    return { want: names.length, drawn: names.length - missing.length, missing, empty, offMenu };
  };

  const chains = [];
  v.scene.traverse((o) => {
    if (!o.isGroup || !o.userData || !o.userData.chain) return;
    const rollers = [];
    o.traverse((x) => { if (x.isMesh && /-roller-/.test(x.name)) rollers.push(x); });
    let plates = 0, guide = false, tensioner = false;
    o.traverse((x) => {
      if (x.isInstancedMesh && /-plates-/.test(x.name)) plates += 1;
      if (x.isGroup && /-guide$/.test(x.name)) guide = true;
      if (x.isGroup && /-tensioner$/.test(x.name)) tensioner = true;
    });
    let loop = 0;
    for (let i = 0; i < rollers.length; i++) {
      const a = new THREE.Vector3(), b = new THREE.Vector3();
      a.setFromMatrixPosition(rollers[i].matrixWorld);
      b.setFromMatrixPosition(rollers[(i + 1) % rollers.length].matrixWorld);
      loop += a.distanceTo(b);
    }
    const pitch = chainPitch();
    chains.push({
      name: o.name, rollers: rollers.length, plates, guide, tensioner,
      loop: r(loop, 3), pitch: r(pitch, 4), linksAtPitch: r(loop / pitch, 3),
    });
  });

  const half = v.SPEC.cam.halfSpeedRatio;
  const sp = v.SPEC.cam.sprocket, csp = v.SPEC.crank.sprocket;

  // where the published fluids actually are, so the capture frames them instead of a
  // typed point: the union of every drawn coolant member and oil bore
  const box = new THREE.Box3();
  for (const n of [...coolantNames, ...oilNames]) {
    const o = v.view.members.get(n);
    if (!o) continue;
    o.updateWorldMatrix(true, false);
    box.union(new THREE.Box3().setFromObject(o));
  }
  const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
  return {
    variant: v.variant(),
    fluidBounds: {
      min: box.min.toArray().map((x) => +x.toFixed(3)),
      max: box.max.toArray().map((x) => +x.toFixed(3)),
      center: c.toArray().map((x) => +x.toFixed(3)),
      size: sz.toArray().map((x) => +x.toFixed(3)),
    },
    coolant: census(coolantNames),
    coolantPublished: (cn.counts && cn.counts.members) || coolantNames.length,
    headCrossing: {
      links: coolantNames.filter((n) => /coolant-headlink-/.test(n)).length,
      galleries: coolantNames.filter((n) => /coolant-headgallery-/.test(n)).length,
    },
    oil: census(oilNames),
    oilPending: pendingOil,
    oilHardware: ['oil-pump', 'oil-pan-pickup', 'oil-pressure-gauge'].map((n) => ({ name: n, drawn: !!drawn(n), inspectable: inspectable.has(n) })),
    inspectables: v.view.inspectables().length,
    chains,
    half,
    sprockets: { crankTeeth: csp && csp.teeth, camTeeth: sp.teeth, crankPitchR: csp && csp.pitchR, camPitchR: sp.pitchR },
  };
})()`;

// One finding list and one shot table for every build this gate boots - the default and
// `/?variant=ohv` - because rows A1-G5 ("... in DOHC and in OHV") and P1-G6 ("the OHV
// valvetrain in CUTAWAY and EXPLODED") pin their CHECK string with
// gate-sig=c5527127c3f7ff77: the OHV pass cannot be a second script. That sig is
// sha256(CHECK + "\n" + EXPECT) per the GATES.md recipe, so it survives wording changes here;
// what a wording change moves is the output-sha256 of the records those rows cite, so a
// changed verdict line has to be re-recorded. Slice 8P-2 declares exactly one such change:
// the spark pair line now states its floors as a distance above this run's own pose-noise
// control (PIXEL_FLOORS.sparkPair) instead of an absolute ceiling.
const bad = [];
const shots = {};

// ---- the floors, written once (slice 8P-2, issue #58 defect 1) -------------------------
// Every number this gate holds a rendered picture to sits here, so the line a record hashes,
// the refusal it triggers and the numbers a refusal quotes all come from one evaluation of the
// same floors. Before this, 1, 40, 0.5, 60, 0.5, 40, 0.5, 60, 1000 and 0.05 were written in
// fifteen separate `if (...)` lines and formatter arguments, and tmp/v8-8od-shots-r1.out is
// what that produced: line 48 printed `clears the published floors (at most 0.5% ... worst
// luminance delta at most 60)` for a comparison the gate had never evaluated, and line 60
// refused the same measurement at a delta of 146.
//
// The frame-rate defect - a flash that lands on the wall clock instead of the crank angle - is
// NOT owned by these floors. It is owned by SPARK_DISC_TOLERANCE below, on the plug's measured
// light: a picture-only law would be answering it with rasteriser noise.
const PIXEL_FLOORS = {
  // the discriminating pair: the same section at the two opposite dead centres, measured far
  // apart. Declared from tmp/g7-pair-probe.out (1745 of 101626 samples / 1.7171% / delta 232);
  // steady at 1619 samples / 1.5931% / delta 201 in every run of this gate since.
  cutawayPair: { pctMin: 1, maxDeltaMin: 40 },
  // the trip back to crank 0, measured against the crank 0 cutaway picture it LEFT (the
  // held window.__pixelHome read in this gate), not against the crank 180 picture it
  // visited in between. issue #85 replaced the old { pctSlack: 0.5, slack: 40 } form,
  // which paired the return frame's distance to the crank 180 picture with the forward
  // pair's distance: by the triangle inequality |d(B,A0') - d(B,A0)| <= d(A0,A0'), that
  // projection moves by at most the distance between the picture left and the picture
  // returned, so it could refuse an excursion it could only bound, never name, while a
  // return that stopped a few degrees off zero stayed inside its band.
  // The bound is measured on both sides, on this line only, on the #169 head. A
  // legitimate run's return stands at 0 of 101626 samples / 0% / delta 0 against the
  // picture it left (tmp/v8-85-green-r2.out, tmp/v8-85-green2-r2.out). The nearest
  // measured non-return: a crank stopping 5 deg off zero on the return leg stands 1323
  // samples / 1.3018% / delta 198 from the picture it left (tmp/v8-85-red-r2.out). The
  // same perturbed engine PASSES the old paired law: its distance to the crank 180
  // picture, 2132 samples / 2.0979% / delta 206, sits 0.4487 points and 11 lumens from
  // the pair's 1676 samples / 1.6492% / delta 195 - inside both the 0.5-point and the
  // 40-lumen slack (tmp/v8-85-nc-r2.out). Comfortably under half that non-return
  // distance: 0.6% / delta 95 - every legitimate measured run clears it outright, and
  // the measured non-return misses it in both dimensions (1.3018 against 0.6, 198
  // against 95). It stays under the distance the pair itself travels on this line: a
  // frame that stayed at the opposite dead centre stands 1.6492 points from the picture
  // it left (tmp/v8-85-green-r2.out).
  roundTrip: { pctMax: 0.6, maxDeltaMax: 95 },
  // the control: one pinned pose re-posed and read twice. This is a measured render-noise
  // budget, not an engine tolerance - the distance belongs to this machine's render pass, which
  // issue #58 defect 2 measured: 0 samples (tmp/v8-8f-shots-fix3.out), 120 samples / delta 23
  // (tmp/v8-8f2-shots2.out), 194 samples / 0.1909% / delta 48 (tmp/v8-8od-blocks-h4.out), 596
  // samples / 0.5865% / delta 191 (tmp/v8-8i-shots.out at load average 8) and 244 samples /
  // delta 220 across four renders of one pinned theta with identical state, draw calls and
  // shader programs (tmp/v8-8p-invoke.out, tmp/v8-8p-rest.out, tmp/v8-8p-noise.out,
  // tmp/v8-8p-shadow.out). The old 0.5% / delta 60 came from the two quiet runs and sits INSIDE
  // that spread, so it refused correct builds at random. 0.75% / delta 260 is the worst measured
  // distance plus headroom, and pose determinism itself stays gated exactly by the tree hash
  // above this line (tmp/v8-8i-shots.out refused pixels while its tree matched 2529566940).
  // What separates signal from noise here is the percentage, not the luminance delta: worst
  // measured noise 0.5865% against the cutaway pair's steady 1.5931%, while noise delta 220
  // already exceeds that pair's delta floor of 40 - read the 40 as a floor to clear, never as a
  // noise separation.
  // Slice 8R (issue #91) names what that noise actually was: the harness did not pin a
  // rasteriser, so a "same pose" control could compare one read on ANGLE-on-GL against one on
  // ANGLE-on-SwiftShader. With test/support/browser.mjs pinning --use-angle=swiftshader the
  // same-pose distance measures 0 of 101626 samples, worst luminance delta 0, in both recorded
  // launches (tmp/v8-8r-swift-1.out, tmp/v8-8r-swift-2.out), so the load that produced the 596
  // samples / 0.5865% of tmp/v8-8i-shots.out no longer changes the answer. The ceilings stay
  // as published upper bounds, and the root cause is named here so nobody widens them again.
  samePose: { pctMax: 0.75, maxDeltaMax: 260 },
  // a pair of frame rates at one pose may not travel further than this run's own control did,
  // by more than the published margin. An absolute ceiling of the same size as the control's
  // own noise is a coin toss, not a law (issue #58 defect 2).
  sparkPair: { pctMargin: 0.5, maxDeltaMargin: 40 },
};

const SHOT_FLOORS = { samplesMin: 1000, litMin: 0.05 };

// Why each floor matters, so a refusal says what the machine failed instead of what the code
// compared. Keyed on compareVerdict's/shotVerdict's floor keys.
const PIXEL_WHY = {
  pctMin: 'the pistons did not travel to the opposite dead centres',
  maxDeltaMin: 'the picture did not change where the pistons are',
  pctMax: 'this machine did not reproduce one pinned pose within its published render noise',
  maxDeltaMax: 'this machine did not reproduce one pinned pose within its published render noise',
  pctMargin: 'the picture depends on the frame rate and not on the crank angle, further than this run\'s own pose control travelled',
  maxDeltaMargin: 'a flash that decays on the wall clock would land at a different point of its burn window here',
};
const SHOT_WHY = {
  samplesMin: 'the shot sampled too few pixels to measure a picture',
  litMin: 'the view covers almost nothing lit',
  contrastAboveZero: 'every sampled pixel of the shot is the same luminance',
};

/** One pixel measurement, evaluated once: the printed verdict line, the --detail numbers and
 *  the refusals all come from the same `compareVerdict` call on the same floors object
 *  (slice 8P-2). `paired` is the measurement the floors are distances to or from. */
const pixelGate = (label, cmp, floors, paired = null, why = {}) => {
  if (!cmp) {
    bad.push(`pixels ${label}: never measured sample to sample, so its floors were never run`);
    return null;
  }
  const verdict = compareVerdict(cmp, floors, paired);
  console.log(compareLine(label, cmp, verdict));
  if (process.argv.includes('--detail')) console.log(compareDetail(label, cmp));
  for (const m of verdict.missed)
    bad.push(`pixels ${label}: ${refusal(m)} - ${why[m.floor] || PIXEL_WHY[m.floor]}`);
  return verdict;
};

/** One shot, evaluated once against SHOT_FLOORS, for the same reason as pixelGate. */
const shotGate = (name, s) => {
  const verdict = shotVerdict(s, SHOT_FLOORS);
  console.log(shotLine(name, s, verdict));
  if (process.argv.includes('--detail')) console.log(detailLine(name, s));
  for (const m of verdict.missed)
    bad.push(`shot ${name}: ${refusal(m)} - ${SHOT_WHY[m.floor]}`);
  return verdict;
};
const takeShot = (capture) => async (file) => {
  const png = await capture();
  const path = join(ROOT, 'shots', file);
  writeFileSync(path, png);
  return { path, bytes: png.length };
};
// The rasteriser every pixel floor in this file is measured on, named because the floors are
// distances between rendered frames and a frame is only comparable with a floor if the reader
// knows what drew it. test/support/browser.mjs launches chromium with --use-angle=swiftshader,
// which is the backend a GitHub runner has. Measured (issue #91): one pinned pose, one camera
// pose (84.4, -117.6, 104.5) and one sample anchor (748, 391) read spark disc 187.92 on
// ANGLE-on-GL (tmp/v8-8r-w3-default.out) and 183.91 on SwiftShader (tmp/v8-8r-w3-soft.out).
const RASTER_BACKEND = PINNED_BACKEND;
const READ_BACKEND = `(() => {
  const gl = window.__v8.renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
})()`;
/** The backend each pin measured, cleared once per gate session by reportBackend(). */
const backendReads = [];
/**
 * One record line per gate session. It carries the published token and the read count, not the
 * driver string: the driver text is per-launch and per-process, which is the volatile field
 * issue #43 keeps out of a hashable line. The raw string reaches the record only inside a
 * refusal, where it is the evidence.
 */
const reportBackend = () => {
  const v = backendVerdict(backendReads, RASTER_BACKEND);
  console.log(`webgl backend ${RASTER_BACKEND}: ${v.reads} pinned reads, ${v.ok ? 'all taken on the rasteriser these floors derive from' : 'not all taken on it'}`);
  if (!v.ok)
    bad.push(`webgl backend: ${v.reads} pinned reads were taken on ${v.distinct.join(' | ')}${v.off.length ? `, and ${v.off.length === 1 ? 'one of them is' : 'several of them are'} not the ${RASTER_BACKEND} backend these floors were measured on` : ', so the session never read a backend at all'} - a run like this compares frames drawn by different rasterisers against one published floor (issue #91)`);
  backendReads.length = 0;
};
/**
 * The frame budget a pin gets, published because the wait it bounds is a measurement
 * (issue #96). `frames` is how many repaints a pose needs; `pollMs` x `polls` is the wall
 * the page is allowed to need them on the pinned rasteriser. The landing times below come
 * from tmp/8r-pinwait-probe.mjs, which replays this gate's own prefix (resetView, stop(),
 * `state.theta = 0`, start()) and stamps when each frame lands on the pinned SwiftShader
 * backend (tmp/v8-8r-pinwait-serial-1.out, tmp/v8-8r-pinwait-conc-2.out).
 */
const SETTLE = {
  frames: 4, // the pose reads need one full loop pass, and the frame law samples at 4
  pollMs: 120, // how often the frame counter is read; unchanged from the clause this replaces
  polls: 150, // 150 x 120 = 18 000 ms; see `measured` and `coverage`
  coverage: 2, // the budget has to sit at least this far above the slowest landing recorded
  measured: [
    { probe: 'one launch, 1 min load 2.02', landingMs: 3073, record: 'tmp/v8-8r-pinwait-serial-1.out' },
    { probe: 'one launch, 1 min load 5.20', landingMs: 3103, record: 'tmp/v8-8r-pinwait-serial-2.out' },
    { probe: 'one launch, 1 min load 7.32', landingMs: 3058, record: 'tmp/v8-8r-pinwait-serial-3.out' },
    { probe: 'three rasterisers racing, load 20.69', landingMs: 6718, record: 'tmp/v8-8r-pinwait-conc-1.out' },
    { probe: 'three rasterisers racing, load 20.69', landingMs: 7112, record: 'tmp/v8-8r-pinwait-conc-2.out' },
    { probe: 'three rasterisers racing, load 20.69', landingMs: 6916, record: 'tmp/v8-8r-pinwait-conc-3.out' },
  ],
};
/**
 * Pin the crank angle and let the loop repaint the poses from it. The wait is a measured
 * frame count, never a wall clock: the OHV home shot printed `lit 27.7%` in one run and
 * `lit 27.2%` in the next (tmp/v8-8f3-shots3.out against tmp/v8-8f3-shots4.out) while every
 * other line matched, because the capture followed `sleep(1400)` on a page measured at 1.6
 * fps under software rasterisation - the number of repaints that had landed varied, which is
 * exactly the stopwatch dependency issue #43 is about. The ceiling on that count is the
 * SETTLE budget above, and the refusal states what it counted (issue #96): the third launch
 * of row P1-G6's CHECK died here on a busy box with a message that claimed zero frames
 * (tmp/v8-8r-plain-3.out) when the clause had only run out of polls.
 */
const takePin = (evalJs) => async (theta) => {
  const from = await evalJs('window.__v8.frameCount()');
  await evalJs('window.__v8.setRpm(0); window.__v8.start(); "ok"');
  await evalJs('window.__v8.state.theta = ' + theta + '; window.__v8.settleView(); "ok"');
  const t0 = Date.now();
  let landed = 0;
  for (let i = 0; i < SETTLE.polls; i++) {
    await sleep(SETTLE.pollMs);
    landed = (await evalJs('window.__v8.frameCount()')) - from;
    if (landed >= SETTLE.frames) {
      // The floors below are distances between rendered frames, so every read that follows a
      // pin has to be taken on the rasteriser those floors were measured on. Chromium picks a
      // backend per launch unless test/support/browser.mjs pins one, and issue #91 measured
      // what that costs: one pinned pose read 187.92 on ANGLE-on-GL and 183.91 on SwiftShader.
      const raw = String(await evalJs(READ_BACKEND) ?? '');
      const v = backendVerdict([raw], RASTER_BACKEND);
      if (!v.ok)
        bad.push(`webgl backend: after pinning crank ${theta} the page renders on "${raw}", not on the ${RASTER_BACKEND} rasteriser these floors derive from, so the readings that follow this pin cannot be compared with them (issue #91)`);
      backendReads.push(raw);
      return;
    }
  }
  throw new Error(
    `the page landed ${landed} of ${SETTLE.frames} animation frames inside ${SETTLE.polls * SETTLE.pollMs} ms ` +
    `(${SETTLE.polls} polls of ${SETTLE.pollMs} ms) after pinning crank ${theta}; ${Date.now() - t0} ms elapsed, ` +
    `and the slowest landing SETTLE derives its budget from measured 7112 ms with three software rasterisers ` +
    `sharing the cores (tmp/v8-8r-pinwait-conc-2.out), so a box busier than that is what this refusal names ` +
    `rather than a build whose poses stopped moving (issue #96)`
  );
};
/**
 * Wait for a view transition to reach its published goal, and prove it did. The cutaway
 * section is a function of that transition: src/ui/viewControls.js:296 builds it from
 * `cutawaySpecs({ lift: lift * fraction })` and :525 re-derives `plane.constant` from the
 * same product, while :511-513 walk `fraction` toward its goal one frame at a time. A
 * section captured mid-transition therefore stands at a height set by elapsed wall clock -
 * measured as `lit 26.7%` against `lit 26.8%` for one CUTAWAY pose (tmp/v8-8f3-shots5.out
 * against tmp/v8-8f3-shots6.out), same buffer, same samples, same lit span.
 */
const takeSettle = (evalJs) => async () => {
  const settled = await evalJs('window.__v8.settleView()');
  const st = JSON.parse(await evalJs('JSON.stringify(window.__v8.viewState())'));
  if (Math.abs(st.goal - settled) > 1e-6)
    throw new Error(`the view transition did not reach its goal: settleView() returned fraction ${settled} against goal ${st.goal}`);
  return st;
};
const distinctPairs = [];
let viewsAlike = 0;
/** Two shots taken at different poses must not come out as the same picture. Every pair this
 *  gate compares is recorded, so the verdict the comparisons reach - not the lit span that used
 *  to stand in for it - is what lands in the record (slice 8F-5b). */
const viewsDiffer = (a, b, samePicture) => {
  distinctPairs.push(`${a} vs ${b}`);
  if (shots[a].pixels.hash === shots[b].pixels.hash) { viewsAlike += 1; samePicture(); }
};
const finish = () => {
  console.log(`views distinct: ${distinctPairs.length} pairs of this gate's pictures compared, ${viewsAlike} came out the same picture`);
  if (bad.length) {
    console.log('\nSHOTS INCOMPLETE:');
    for (const b of bad) console.log('  ' + b);
    console.log(`shots: ${Object.keys(shots).length} written, laws sampled at ${ANGLES.length} pinned crank angles`);
    process.exitCode = 1;
    return;
  }
  console.log(
    '\nSHOTS OK: the rendered assembly is driven by one crank angle - rods on their crankpins, rods on their pistons, ' +
      'pistons in their bores, cams at half crank speed, lobes lifting the valves the timing module says, ' +
      'nothing left floating apart, and the same pose gives the same picture'
  );
};

// Same watchdog reasoning as the control gate: the box is not idle (a local inference
// server measured at 273% CPU), the page runs at 1.6 fps under software rasterisation
// (tmp/hud-fps-probe.out), and the hang guard has to sit above the measured wall time
// of the gate rather than below it. No measured threshold in any law changed.
await withPage({ minFrames: 6, watchdogMs: 900000, window: '1280,800' }, async ({ evalJs, capture, errors, warnings }) => {
  const shot = takeShot(capture);
  const pin = takePin(evalJs);
  const settle = takeSettle(evalJs);
  // The measurement walks live vertices of 136 members plus 8 cylinders x 37 piston
  // poses inside one evaluate, which is heavier than any other call this gate makes.
  // It gets a per-call timeout instead of the harness default, so a slow SwiftShader
  // host cannot make a law look like it failed (tmp/g7-run6.out: the fixed 30 s CDP
  // ceiling cut this call off mid-flight while every law was intact).
  const measure = async () => await evalJs(`(async () => (${MEASURE}))()`, { timeoutMs: 120000 });

  const resetView = async () => {
    await evalJs('window.__v8.clearInspect(); window.__v8.assemble(); window.__v8.cutaway(false); window.__v8.rig.reset(); "ok"');
    await evalJs('window.__v8.settleView(); "ok"');
  };

  // ---- the surfaces of this engine, measured off the live meshes ------------------
  // The objective asks for realistic PBR metals and for procedural geometry only, with
  // visible pistons, rods, a crankshaft, camshafts and valves. All of that is a claim
  // about what the renderer hands the meshes, so it is measured there: the material each
  // mesh actually carries, its metalness/roughness, the kind of every texture map on it,
  // and how many meshes each named part family really has. Thresholds below are floors
  // declared from tmp/g7-run12.out, which measured 790 meshes drawn by 31 families, 0 meshes
  // with no material, 0 meshes drawn by anything but a metal/roughness PBR material, and 847
  // texture maps of which 847 were drawn by src/render/materials.js (0 from anywhere else).
  // Those counts moved on this branch: the eight spark plugs (row P1-G5, 51271b9) draw 64
  // more meshes from 9 more families, and 8 of them are the additive tip glows, which are
  // light and not surfaces. The live audit line prints what the scene measures now.
  // Three groups because a sand-cast block and a rubber mount are not polished steel and
  // a law that pretends otherwise would be false by construction: machined and driven
  // metal (measured 0.95..1.0 metalness, 0.12..0.45 roughness), as-cast metal and anodised
  // hardware (0.62..0.88, 0.44..0.62), and the painted/rubber finishes of the stand, which
  // must NOT read as metal (0.05..0.35).
  const SURFACE_GROUPS = [
    {
      name: 'machined and driven metal',
      families: ['crankShaft', 'camShaft', 'camLobe', 'rodSteel', 'pistonAlloy', 'ringSteel', 'bearingShell', 'boreWall',
        'valveIntake', 'valveExhaust', 'springSteel', 'bucket', 'headerSteel', 'weldBead', 'fastenerSteel', 'fastenerDark',
        'chainSteel', 'copperGasket', 'aluTube', 'brass', 'standSteel'],
      metalAtLeast: 0.9, roughAtMost: 0.5,
    },
    {
      name: 'as-cast metal',
      families: ['castIronBlock', 'castAluminumHead', 'castAluminumIntake', 'anodized', 'heatShield'],
      metalAtLeast: 0.5, roughAtMost: 0.7,
    },
    {
      name: 'painted and rubber finishes',
      families: ['paintedYellow', 'paintedOrange', 'paintedGraphite', 'rubberMount', 'floorPlate'],
      metalAtMost: 0.5,
    },
  ];
  // The parts the objective names, and how many meshes each of them must be drawn from:
  // eight pistons, eight rods, two banks x two camshafts, 16 valves, eight buckets,
  // eight springs, eight headers. Declared under the measured counts (pistonAlloy 8,
  // rodSteel 32, crankShaft 29, camShaft 32, camLobe 32, valveIntake 24, valveExhaust 24,
  // bucket 32, springSteel 32, ringSteel 24, headerSteel 32).
  const NAMED_METAL_MESHES = { pistonAlloy: 8, rodSteel: 8, crankShaft: 1, camShaft: 4, camLobe: 4, valveIntake: 8, valveExhaust: 8, bucket: 8, springSteel: 8, ringSteel: 8, headerSteel: 8 };
  // The only thing in this engine that is not a surface is light, so the PBR law
  // grants exactly one exemption and it is a NAMED list measured off the live tree
  // (mm.glow above), never a blind count: each non-PBR mesh must be a published
  // spark-plug tip, its material must come from the product's own GLOW_SPECS table
  // (or that family's per-cylinder clone the cutaway renames), and it must really
  // behave like a glow. A MeshBasicMaterial standing in for an unfinished metal part
  // fails here, and it fails by name.
  const GLOW_TIP = /^plug-cyl(\d+)-flash$/;
  // Which material names count as a published glow is derived from GLOW_SPECS itself:
  // the families it publishes, each in its per-cylinder clone form
  // <family>-cyl<N> (plus the cutaway's `<name>:sectioned` rename). So the law
  // cannot drift from the renderer, and a plug tip sharing one material object with
  // another plug is not exempt: src/ui/viewControls.js keys its cutaway clones by
  // material NAME, so a shared name means one plug's flash drives every plug's
  // opacity.
  const GLOW_CLONE = new RegExp('^(' + Object.keys(GLOW_SPECS).join('|') + ')-cyl(\\d+)$');
  const glowFamily = (material) => {
    const spec = GLOW_CLONE.exec(String(material).replace(/:sectioned$/, ''));
    return spec ? { family: spec[1], cyl: Number(spec[2]) } : null;
  };
  const materialLaw = (mm, theta) => {
    if (mm.noMaterial !== 0)
      bad.push(`crank ${theta}: ${mm.noMaterial} meshes carry no material at all - three draws those with its default MeshBasicMaterial, which is not PBR`);
    const tips = mm.glow;
    const wantTips = SPEC.cylinders.length; // one published tip per published cylinder
    if (tips.length !== wantTips)
      bad.push(`crank ${theta}: ${mm.nonStandard} of ${mm.meshCount} meshes are drawn with something that is not a metal/roughness PBR material, and the exemption covers exactly ${wantTips} spark-plug tips: ${JSON.stringify(tips.map((g) => `${g.mesh}=${g.material}/${g.type}`))}`);
    for (const g of tips) {
      const tip = GLOW_TIP.exec(g.mesh);
      const spec = tip && glowFamily(g.material);
      const litBy = Object.keys(GLOW_SPECS).map((f) => `${f}-cyl<N>`).join(' or ');
      if (!tip || !spec) {
        bad.push(`crank ${theta}: ${mm.types['MeshStandardMaterial'] ?? 0} meshes are drawn with PBR metals and ${g.mesh} (${g.material}/${g.type}) is drawn with something else - the only exempt parts are the ${wantTips} additive plug tips named plug-cyl<N>-flash and lit by ${litBy}, and this one is not exempt`);
        continue;
      }
      const cyl = Number(tip[1]);
      if (!SPEC.cylinders.some((c) => c.num === cyl))
        bad.push(`crank ${theta}: the glow mesh ${g.mesh} names cylinder ${cyl}, which this engine does not publish`);
      if (spec.cyl !== cyl)
        bad.push(`crank ${theta}: ${g.mesh} is lit by ${g.material}, a glow cloned for cylinder ${spec.cyl}: one plug's flash would drive another plug's opacity`);
      const s = GLOW_SPECS[spec.family];
      if (!(g.additive && g.transparent && g.depthWriteOff))
        bad.push(`crank ${theta}: ${g.mesh} carries the glow family ${g.material} but does not behave like a glow (additive=${g.additive}, transparent=${g.transparent}, depthWrite off=${g.depthWriteOff}) - a glow that writes depth hides the parts behind it, which is what CUTAWAY and EXPLODED are for`);
      // The depth behaviour is read off the material the PRODUCT built, not off the
      // table: src/render/materials.js:277 glowMaterial spreads GLOW_SPECS into a
      // MeshBasicMaterial and src/render/plugs.js:92 clones it per tip, and only this
      // page renders with it. The spark family is published depth-test-free because its
      // sphere stands on the spark gap inside the plug's own nose and electrode
      // (tmp/spark-probe17.out: 3 of 8 tips read in EXPLODED with the test on, 8 of 8 off).
      if (g.depthTest !== (s.depthTest !== false))
        bad.push(`crank ${theta}: ${g.mesh} answers the depth test as ${g.depthTest} while the published ${spec.family} says depthTest ${JSON.stringify(s.depthTest)} - the light would be culled by the metal it emits from (test/view.test.mjs names the measured EXPLODED numbers)`);
      if (g.maps !== 0)
        bad.push(`crank ${theta}: the glow ${g.mesh} carries ${g.maps} texture map(s) - ${spec.family} is published as flat additive light (${JSON.stringify(s)}), not as a surface`);
      if (g.color !== s.color)
        bad.push(`crank ${theta}: ${g.mesh} glows as 0x${g.color.toString(16).padStart(6, '0')} while ${spec.family} is published as 0x${s.color.toString(16).padStart(6, '0')}`);
    }
    if (mm.notCanvas.length !== 0)
      bad.push(`crank ${theta}: ${mm.notCanvas.length} texture maps were not drawn by this codebase (${mm.notCanvas.join(', ')}) - the objective forbids downloaded models and image assets`);
    if (!(mm.mapsTotal > 0))
      bad.push(`crank ${theta}: the assembly carries ${mm.mapsTotal} texture maps - the procedural-surface claim has nothing to measure`);
    if (!(mm.meshCount >= 500))
      bad.push(`crank ${theta}: only ${mm.meshCount} meshes were found in the scene (measured 790 on this build) - the audit is looking at a partial assembly`);
    if (!(mm.families >= 20))
      bad.push(`crank ${theta}: only ${mm.families} material families are in use (measured 31 on this build) - the parts are not distinguished from each other`);
    if (!(mm.mapsTotal >= 400))
      bad.push(`crank ${theta}: only ${mm.mapsTotal} procedural maps are carried (measured 847 on this build) - the surfaces are not being drawn, they are being typed`);
    for (const g of SURFACE_GROUPS) {
      for (const name of g.families) {
        const row = mm.rows.find((r) => r.name === name);
        if (!row || row.meshes === 0) {
          bad.push(`crank ${theta}: no mesh carries the ${g.name} family ${name} - ${name} is not being drawn`);
          continue;
        }
        if (g.metalAtLeast !== undefined && !(row.metalness >= g.metalAtLeast))
          bad.push(`crank ${theta}: ${name} (${row.meshes} meshes) has metalness ${row.metalness}, below the ${g.metalAtLeast} this group measures 0.62..1.0 at`);
        if (g.roughAtMost !== undefined && !(row.roughness <= g.roughAtMost))
          bad.push(`crank ${theta}: ${name} (${row.meshes} meshes) has roughness ${row.roughness}, above the ${g.roughAtMost} this group measures 0.12..0.62 at most`);
        if (g.metalAtMost !== undefined && !(row.metalness <= g.metalAtMost))
          bad.push(`crank ${theta}: ${name} is a painted/rubber finish and must not read as metal: metalness ${row.metalness} exceeds ${g.metalAtMost}`);
      }
    }
    for (const [name, want] of Object.entries(NAMED_METAL_MESHES)) {
      const row = mm.rows.find((r) => r.name === name);
      if (!row || row.meshes < want)
        bad.push(`crank ${theta}: the objective names ${name} and at least ${want} of them must be drawn; the scene carries ${row ? row.meshes : 0} meshes with that material`);
    }
  };

  // ---- the eight pinned angles: every law measured on the live tree ------------
  const runs = [];
  await resetView();
  for (const theta of ANGLES) {
    await pin(theta);
    const m = await measure();
    runs.push({ theta, m });
    if (Math.abs(m.theta - theta) > 1e-9) bad.push(`crank ${theta} was not held for the measurement (state says ${m.theta})`);
    if (m.view.fraction !== 0 || m.view.moved !== 0) bad.push(`crank ${theta}: the measurement ran on a separated view (${JSON.stringify(m.view)})`);
    if (m.wrappers !== 0) bad.push(`crank ${theta}: ${m.wrappers} engine meshes parented to an explode wrapper`);
    if (m.outlines !== 0) bad.push(`crank ${theta}: ${m.outlines} selection outlines in the scene`);
    if (m.orphan !== 0) bad.push(`crank ${theta}: ${m.orphan} members have no other member touching their box - something is floating apart`);
    materialLaw(m.materials, theta);

    for (const c of m.chain) {
      if (c.smallEndMissing)
        bad.push(`cyl ${c.cyl}: its rod group draws no small-end boss, so its small end cannot be measured against the piston pin it shares at all (issue #90)`);
      if (!(c.bigEndToCrankPinPlusOff < 1e-9))
        bad.push(`cyl ${c.cyl}: its rod's big end is ${c.bigEndToCrankPinPlusOff} cm off its crankpin at crank ${theta}`);
      if (Math.abs(c.rodSpan - m.spec.rodSpan) > DRAWN_EPS)
        bad.push(`cyl ${c.cyl}: the distance between its rod's own eyes is ${c.rodSpan} cm, the published span from its big end to the piston pin it shares is ${m.spec.rodSpan} cm = hypot(rod.length ${m.spec.rodLength}, rod.pinOffCm ${m.spec.pinOff}) - a rod is a rigid part`);
      if (!(c.pistonGroupAlongError < 1e-9))
        bad.push(`cyl ${c.cyl}: its piston stands ${c.pistonGroupAlongError} cm from where timing.js puts the pin at crank ${theta}`);
      if (c.smallEndToPistonPinAuthority > DRAWN_EPS)
        bad.push(`cyl ${c.cyl}: its rod's drawn small end stands ${c.smallEndToPistonPinAuthority} cm off the piston pin it shares at crank ${theta}; the two cylinders on one crankpin sit side by side, so the rod has to reach from its own big end back to the pin at the station (issue #90)`);
      if (Math.abs(c.bankOffset) > m.spec.smallEndRadius)
        bad.push(`the ${c.bankOffset} cm side-by-side offset exceeds the ${m.spec.smallEndRadius} cm rod bush radius on cyl ${c.cyl}`);
      if (!c.smallEndInsidePiston)
        bad.push(`cyl ${c.cyl}: its rod's small end is outside its piston - the rod is not attached to the piston it drives`);
      if (c.pistonAlongLo < m.spec.boreStartA || c.pistonAlongHi > m.spec.deckA)
        bad.push(`cyl ${c.cyl}: its piston spans ${c.pistonAlong} cm along the bore, the tunnel is ${m.spec.boreStartA}..${m.spec.deckA} cm at crank ${theta}`);
      if (c.crownToDeck < 1.6)
        bad.push(`cyl ${c.cyl}: crown clearance to the deck is ${c.crownToDeck} cm at crank ${theta}; the tightest position measured on this build is 1.7 cm`);
      if (c.skirtToBoreStart < 0.9)
        bad.push(`cyl ${c.cyl}: skirt clearance to the bottom of the bore is ${c.skirtToBoreStart} cm at crank ${theta}; the tightest position measured on this build is 1.0 cm`);
      if (c.wallClearance < 0.05)
        bad.push(`cyl ${c.cyl}: ${c.wallClearance} cm between its piston outer diameter and its liner wall at crank ${theta}`);
      if (c.linerAlongLo > m.spec.boreStartA + 1e-2 || c.linerAlongHi < m.spec.deckA - 1e-2)
        bad.push(`cyl ${c.cyl}: its liner runs ${c.linerAlong} cm, the block tunnel is ${m.spec.boreStartA}..${m.spec.deckA} cm`);
    }

    let lifting = 0;
    for (const x of m.valves) {
      if (Math.abs(x.authority - x.fromSpring) > 1e-6)
        bad.push(`cyl ${x.cyl} ${x.valve}: timing.js says ${x.authority} cm of lift, the rendered spring is compressed by ${x.fromSpring} cm at crank ${theta}`);
      if (!(x.bucketToPlacementLaw < 1e-9))
        bad.push(`cyl ${x.cyl} ${x.valve}: its bucket sits ${x.bucketToPlacementLaw} cm from where the cam lift puts it at crank ${theta}`);
      if (x.authority > 0.05) lifting += 1;
    }
    if (lifting === 0) bad.push(`no valve is lifting at crank ${theta}: the four-stroke sequence is not running`);

    for (const c of m.cams) {
      if (Math.abs(c.rot - c.want) > 1e-9)
        bad.push(`${c.name} has turned ${c.rot} cam degrees at crank ${theta}; half crank speed says ${c.want}`);
    }
    for (const mo of m.motion) {
      if (mo.firstBad)
        bad.push(`cyl ${mo.cyl}: between crank ${mo.firstBad.from} and ${mo.firstBad.to} the authority says ${mo.firstBad.stroke} but its rendered piston moved ${mo.firstBad.delta} cm`);
      if (mo.measured < 30)
        bad.push(`cyl ${mo.cyl}: only ${mo.measured} of ${mo.measured + mo.skipped} intervals of its 720 degree cycle were measurable - the piston is not running through its strokes`);
      if (mo.skipped > 6)
        bad.push(`cyl ${mo.cyl}: ${mo.skipped} intervals had to be skipped as stroke boundaries; a four-stroke cycle has four of them`);
      if (!(mo.widest > 0.2))
        bad.push(`cyl ${mo.cyl}: its piston moved at most ${mo.widest} cm across a 20 degree crank step anywhere in the cycle - it is not travelling its ${m.spec.stroke} cm stroke`);
      if (Math.abs(mo.span - m.spec.stroke) > 0.05)
        bad.push(`cyl ${mo.cyl}: its piston travelled ${mo.span} cm between the ends of its own cycle, the published stroke is ${m.spec.stroke} cm`);
    }
    for (const q of m.pairs) {
      if (q.missing) bad.push(`contact pair ${q.a} <-> ${q.b}: member${q.missing} does not exist`);
    }
  }

  const mo0 = runs[0].m.motion.map((z) => `cyl${z.cyl} ${z.measured} intervals, ${z.skipped} dead centres, widest ${z.widest} cm, span ${z.span} cm`).join(', ');
  console.log(`piston motion at ${mo0}`);
  const det0 = runs[0].m.cams.map((z) => `${z.name} ${z.rot} cam deg`).join(', ');
  console.log(`cam rot at crank 0: ${det0}`);
  const v0 = runs[0].m.valves.filter((z) => z.authority > 0.01).map((z) => `cyl${z.cyl}-${z.valve} ${z.authority}`).join(', ');
  console.log(`valves lifting at crank 0: ${v0 || 'none'}`);

  // The material audit: identical at every pinned angle (the view is assembled at all of
  // them), so it is printed once and measured at all eight. Printed in full because the
  // objective asks for PBR metals and for procedural-only surfaces, and a claim about the
  // surfaces of this engine is only worth what its measured family table shows.
  const mm = runs[0].m.materials;
  console.log(
    `material audit at crank 0: ${mm.meshCount} meshes drawn by ${mm.families} material families, ` +
    `${mm.nonStandard} not metal/roughness PBR, ${mm.noMaterial} with no material at all, ` +
    `${mm.mapsTotal} texture maps (${JSON.stringify(mm.mapKinds)}), types ${JSON.stringify(mm.types)}`
  );
  console.log('material families: ' + mm.rows.map((r) => `${r.name} ${r.metalness}/${r.roughness} x${r.meshes}${r.maps ? ` maps ${r.canvasMaps}/${r.maps}` : ''}`).join(', '));
  // The named exemption, printed by name: which meshes are the non-PBR ones and what
  // they are drawn with. The law above reads the family authority out of
  // src/render/materials.js (GLOW_SPECS), so this line is the audit trail of the
  // exemption rather than a second place where a count is written down.
  console.log('non-PBR meshes (named exemption): ' + mm.glow.map((g) => `${g.mesh} ${g.material}/${g.type} additive=${g.additive} transparent=${g.transparent} depthWrite off=${g.depthWriteOff} maps=${g.maps}`).join(', '));

  // cam speed measured as a rate, not only as an absolute reading
  for (let i = 1; i < runs.length; i++) {
    const dTheta = runs[i].theta - runs[i - 1].theta;
    for (const c of runs[i].m.cams) {
      const prev = runs[i - 1].m.cams.find((z) => z.name === c.name);
      const turned = ((c.rot - prev.rot + 540) % 360) - 180;
      if (Math.abs(turned - dTheta / 2) > 1e-9)
        bad.push(`${c.name} turned ${turned} cam degrees while the crank moved ${dTheta}: the cam chain is not 2:1`);
    }
  }

  // peak lift lands with the lobe nose facing the follower
  const peak = runs.find((z) => z.theta === PEAK_EXH_CYL1).m.valves.find((x) => x.cyl === 1 && x.valve === 'exhaust');
  if (Math.abs(peak.authority - SPEC.valves.maxLift) > 1e-9)
    bad.push(`cyl 1 exhaust at cycle ${peak.cycle} is ${peak.authority} cm off its seat; the published maxLift is ${SPEC.valves.maxLift} and crank ${PEAK_EXH_CYL1} is this lobe's nose`);
  if (Math.abs(peak.noseAz - peak.followerAz) > 1e-6)
    bad.push(`at peak lift the cyl 1 exhaust lobe nose is at ${peak.noseAz} degrees and the follower is at ${peak.followerAz}`);
  const closed = runs.find((z) => z.theta === 90).m.valves.filter((x) => x.cyl === 1 && x.valve === 'intake')[0];
  if (closed.authority !== 0)
    bad.push(`cyl 1 intake reads ${closed.authority} cm of lift at cycle ${closed.cycle}, where the intake lobe is on its base circle`);

  // four strokes genuinely go round: every stroke name appears for cylinder 1
  const seen = new Set(runs.flatMap((z) => z.m.chain.filter((c) => c.cyl === 1).map((c) => c.stroke)));
  for (const stroke of ['POWER', 'EXHAUST', 'INTAKE', 'COMPRESSION'])
    if (!seen.has(stroke)) bad.push(`cylinder 1 never showed the ${stroke} stroke across the sampled crank angles`);

  // ---- shots, and what the pixels say about them ------------------------------
  await resetView();
  await evalJs('window.__v8.stop(); window.__v8.state.theta = 0; "ok"');
  await pin(0);
  shots.home = { ...(await shot('07-home.png')), pixels: await evalJs(`(${PIXELS})`) };

  await evalJs('window.__v8.cutaway(true); "ok"');
  await settle();
  await pin(0);
  shots.cutaway = { ...(await shot('08-cutaway.png')), pixels: await evalJs(`(${PIXELS})`), theta: 0 };
  // Publish this crank 0 cutaway read as the picture the round trip has to come back to
  // (issue #85): a copy of just this read's samples, held in the page for the session.
  await evalJs('window.__pixelHome = window.__pixelRef.slice(); "ok"');
  viewsDiffer('home', 'cutaway', () => bad.push('CUTAWAY changed no pixel: the section is not visible in the picture'));

  // The same section at the OPPOSITE dead centres: at crank 0 cylinder 1 is at top dead
  // centre and cylinder 4 at bottom dead centre; at crank 180 they swap. Two shots of the
  // same pose prove nothing (tmp/g7-run5.out produced one identical pixel hash for both,
  // because this shot was pinned at 0 like its neighbour), so it is pinned where the name
  // claims it is - and the pair is compared only after both pictures exist.
  await pin(180);
  shots.bdc = { ...(await shot('09-cutaway-tdc-bdc.png')), pixels: await evalJs(`(${PIXELS})`), theta: 180 };
  viewsDiffer('cutaway', 'bdc', () => bad.push('the two cutaway shots at crank 0 and crank 180 produced the same picture: the pistons did not travel to the opposite dead centres'));

  // How far apart the two dead centres are IN THE PICTURE, measured sample to sample
  // against the crank 0 cutaway read that immediately preceded this one (PIXELS keeps
  // the previous read as its reference). Declared against tmp/g7-pair-probe.out, which
  // measured 1745 of 101626 sampled pixels differing (1.7171%), worst luminance delta
  // 232, mean delta 15.98 where a pixel moved at all: the floors sit under the
  // measurement and above the determinism ceiling of 0.5%, so the same pose stays under
  // it and the opposite dead centres must clear it.
  const pair = shots.bdc.pixels.diff;
  pixelGate('cutaway pair crank 0 vs crank 180', pair, PIXEL_FLOORS.cutawayPair);

  // Round trip: pin the FIRST pose again - the picture standing there must be the one this
  // session LEFT at crank 0, measured sample against sample against the held crank 0 read
  // (window.__pixelHome). Issue #85 replaced the old form, which compared the return
  // frame's distance to the crank 180 picture against the forward pair's with 0.5 points
  // of slack: by the triangle inequality |d(B,A0') - d(B,A0)| <= d(A0,A0'), that
  // projection could refuse a legitimate run over an excursion it could only bound, never
  // name (tmp/v8-8od-pair-h4.out, 1.6797 points), and it cannot SEE a return that stopped
  // a few degrees off zero - such a frame moves the distance to B by at most its distance
  // to A0, the very quantity the law was blind to. The distance back to the picture it
  // left is now measured directly, and its bound is PIXEL_FLOORS.roundTrip below.
  await pin(0);
  const back = await evalJs(`(${PIXELS})`);
  if (!back.homeDiff) bad.push('the trip back to crank 0 was never compared with the crank 0 picture it left: the held reference was not read');
  else pixelGate('round trip crank 0 -> 180 -> 0', back.homeDiff, PIXEL_FLOORS.roundTrip, null, {
    pctMax: 'the engine did not come back to the picture it left',
    maxDeltaMax: 'the worst luminance distance to the crank 0 picture it left changed across the round trip',
  });

  await evalJs('window.__v8.cutaway(false); "ok"');
  await settle();

  // Cylinders 1 and 4 are the pair the gate pinned: crank 0 leaves 1 at top dead centre
  // and 4 at bottom dead centre (measured off the meshes, not assumed), and crank 180 must
  // swap them. Their crowns are the topmost vertex of each piston.
  const stroke = runs[0].m.spec.stroke;
  const at0 = runs[0].m.chain;
  const at180 = runs.find((z) => z.theta === 180).m.chain;
  const swap = [1, 4].map((cyl) => {
    const a = at0.find((c) => c.cyl === cyl);
    const b = at180.find((c) => c.cyl === cyl);
    return { cyl, crown0: a.pistonAlongHi, crown180: b.pistonAlongHi, travel: +(a.pistonAlongHi - b.pistonAlongHi).toFixed(4) };
  });
  for (const sw of swap)
    if (Math.abs(Math.abs(sw.travel) - stroke) > 0.3)
      bad.push(`cyl ${sw.cyl}: its crown stands ${sw.crown0} cm up the bore at crank 0 and ${sw.crown180} cm at crank 180, a travel of ${sw.travel} cm where the published stroke is ${stroke} cm`);
  if (!(swap[0].travel > 0 && swap[1].travel < 0))
    bad.push(`cyl 1 moved ${swap[0].travel} cm and cyl 4 ${swap[1].travel} cm between crank 0 and crank 180: the two cylinders the gate pinned are not at opposite dead centres`);
  console.log('dead centres at crank 0 vs 180: ' + swap.map((sw) => `cyl${sw.cyl} crown ${sw.crown0} -> ${sw.crown180} cm (travel ${sw.travel})`).join(', '));

  // determinism: the same pose twice must be the same picture, byte for byte in the
  // sampled pixels; a scene that jitters between frames is not driven by the crank
  const twice = await evalJs(`(${PIXELS})`);
  const thrice = await evalJs(`(${PIXELS})`);
  if (twice.tree !== thrice.tree)
    bad.push(`the rendered tree changed between two reads of the same pinned pose (${twice.tree} -> ${thrice.tree}): the assembly is not a function of the crank angle`);
  const px = thrice.diff;
  // The verdict against the published tolerances, not the counts: issue #43's contract
  // is that a recorded line states what a law compares. Measured on this gate, two runs
  // of one pinned pose printed `0 differing, worst luminance delta 0`
  // (tmp/v8-8f-shots-fix3.out) against `120 differing, worst luminance delta 23`
  // (tmp/v8-8f2-shots2.out) - both inside the floors, so the counts are a stopwatch
  // reading and belong in the --detail stream, not in the record a row cites.
  console.log(`determinism at one pose: tree ${twice.tree} == ${thrice.tree}`);
  pixelGate('same pose twice', px, PIXEL_FLOORS.samePose);

  // ---- row A1-G5's capture pass: the fluids and the drive, measured live ----------
  // The gate has always measured the cranktrain, the valve train and the castings at
  // eight pinned angles; it has never asked what the coolant network, the oil network
  // and the chain drive publish against what the scene holds - grepping this file for
  // coolant/jacket/gallery/oil returned one contact pair, ['oil-pan', 'crankcase'].
  // The networks are read in the page, so the authority is the published list.
  await evalJs('window.__v8.cutaway(true); "ok"');
  await settle();
  const fluids = JSON.parse(await evalJs(`(async () => JSON.stringify(await (${FLUIDS})))()`, { timeoutMs: 120000 }));
  console.log(`coolant: ${fluids.coolant.drawn} of ${fluids.coolant.want} published members drawn in the sectioned casting, ${fluids.coolant.offMenu.length} off the inspection menu, ${fluids.coolant.empty.length} without vertices, ${fluids.headCrossing.links} head links + ${fluids.headCrossing.galleries} head galleries beyond the gasket`);
  if (fluids.coolant.missing.length)
    bad.push(`coolant: ${fluids.coolant.missing.length} published members are not in the live tree (${fluids.coolant.missing.slice(0, 6).join(', ')})`);
  if (fluids.coolant.offMenu.length)
    bad.push(`coolant: ${fluids.coolant.offMenu.length} drawn members are not on the inspection menu (${fluids.coolant.offMenu.slice(0, 6).join(', ')})`);
  if (fluids.coolant.empty.length)
    bad.push(`coolant: ${fluids.coolant.empty.length} drawn members carry no vertices (${fluids.coolant.empty.slice(0, 6).join(', ')})`);
  if (!(fluids.headCrossing.links > 0 && fluids.headCrossing.galleries > 0))
    bad.push(`coolant: the passages stop at the gasket - ${fluids.headCrossing.links} head links and ${fluids.headCrossing.galleries} head galleries are published`);

  console.log(`oil: ${fluids.oil.drawn} of ${fluids.oil.want} published bores drawn, ${fluids.oil.offMenu.length} off the inspection menu, ${fluids.inspectables} inspectables on the menu, hardware ${fluids.oilHardware.map((h) => `${h.name} ${h.drawn && h.inspectable ? 'drawn+inspectable' : 'MISSING'}`).join(', ')}`);
  if (fluids.oil.missing.length)
    bad.push(`oil: ${fluids.oil.missing.length} published bores are not in the live tree (${fluids.oil.missing.slice(0, 6).join(', ')})`);
  if (fluids.oil.offMenu.length)
    bad.push(`oil: ${fluids.oil.offMenu.length} published bores are not on the inspection menu (${fluids.oil.offMenu.slice(0, 6).join(', ')})`);
  for (const h of fluids.oilHardware)
    if (!h.drawn || !h.inspectable)
      bad.push(`oil: ${h.name} is ${h.drawn ? 'not on the inspection menu' : 'not drawn'} - the pump and its pickup have to be parts a reader can select`);

  console.log(`drive: ${fluids.chains.length} chains, cams at half crank (SPEC.cam.halfSpeedRatio ${fluids.half}), sprockets ${fluids.sprockets.crankTeeth}/${fluids.sprockets.camTeeth} teeth at pitch radii ${fluids.sprockets.crankPitchR}/${fluids.sprockets.camPitchR} cm`);
  for (const c of fluids.chains) {
    console.log(`  chain ${c.name}: ${c.rollers} rollers, ${c.plates} plate layers, guide ${c.guide ? 'yes' : 'no'}, tensioner ${c.tensioner ? 'yes' : 'no'}, closed roller loop ${c.loop} cm = ${c.linksAtPitch} links at the published ${c.pitch} cm pitch`);
    if (c.rollers === 0) bad.push(`drive: chain ${c.name} draws no rollers`);
    if (!c.guide) bad.push(`drive: chain ${c.name} has no guide it runs on`);
    if (!c.tensioner) bad.push(`drive: chain ${c.name} has no tensioner`);
    if (!(c.loop > 0)) bad.push(`drive: chain ${c.name}'s roller loop measures ${c.loop} cm`);
    // The loop a reader can walk must be the published pitch times the rollers the
    // chain actually draws: measured 105.976 cm / 1.2043 cm = 87.998 links against 88
    // rollers on all four DOHC chains (tmp/v8-8f2-shots3.out), so the floor of 0.02
    // links sits far under the measurement and catches a loop that overlaps or stretches.
    if (Math.abs(c.linksAtPitch - c.rollers) > 0.02)
      bad.push(`drive: chain ${c.name}'s closed roller loop of ${c.loop} cm is ${c.linksAtPitch} links at the published ${c.pitch} cm pitch, but the chain draws ${c.rollers} rollers - those links would overlap or stretch`);
  }
  // the half-speed law itself is already measured at every pinned angle above
  // (line "has turned N cam degrees at crank T"), so this pass adds what that law
  // cannot see: the chains that carry it and the sprocket pair they run on.
  if (fluids.chains.length < 4)
    bad.push(`drive: the DOHC build publishes four cam chains and the live tree holds ${fluids.chains.length}`);
  if (fluids.half !== 2)
    bad.push(`drive: SPEC.cam.halfSpeedRatio is ${fluids.half}, the cam drive has to turn the cams at half crank`);
  if (fluids.sprockets.camTeeth !== 2 * fluids.sprockets.crankTeeth)
    bad.push(`drive: the cam sprocket's ${fluids.sprockets.camTeeth} teeth are not 2x the crank sprocket's ${fluids.sprockets.crankTeeth}`);
  if (fluids.sprockets.camPitchR !== 2 * fluids.sprockets.crankPitchR)
    bad.push(`drive: the pitch radii ${fluids.sprockets.crankPitchR}/${fluids.sprockets.camPitchR} cm are not the published 2:1 pair`);

  // the picture the row asks for: the fluids, sectioned in the casting they are bored in,
  // framed on the bounds the published networks themselves report
  const fb = fluids.fluidBounds;
  const span = Math.max(...fb.size);
  console.log(`fluid bounds: ${fb.min.join(',')} .. ${fb.max.join(',')} (${fb.size.join(' x ')} cm), framed at centre ${fb.center.join(',')} range ${(span * 1.35).toFixed(2)} cm`);
  await evalJs(`window.__v8.focusCameraOn(new window.__v8.THREE.Vector3(${fb.center.join(',')}), ${(span * 1.35).toFixed(2)}); "ok"`);
  await settle();
  shots.fluids = { ...(await shot('13-cutaway-fluids.png')), pixels: await evalJs(`(${PIXELS})`) };
  viewsDiffer('fluids', 'cutaway', () => bad.push('the fluid capture produced the same picture as the plain cutaway: the framing never reached the galleries'));
  await resetView();
  await settle();

  await evalJs('window.__v8.setRpm(1800); window.__v8.setSlowmo(1); window.__v8.start(); "ok"');
  await sleep(700);
  shots.running = { ...(await shot('10-running.png')), pixels: await evalJs(`(${PIXELS})`) };
  await evalJs('window.__v8.stop(); "ok"');
  // src/ui/viewControls.js:477-490 frames the camera on explodedBounds(), and :440-462
  // builds that box from worldBox(engine) plus every member's live worldBox - the pistons,
  // rods and valves stand where the crank angle puts them. Pinning first is what makes the
  // EXPLODED framing a measurement of a pose instead of the angle this page's 1800 rpm run
  // happened to stop at (measured on two runs: lit 17.1% against 17.0%, same buffer, same
  // samples, same luminance ceiling, same lit span - tmp/nc8f3b-restored-a.out against
  // tmp/nc8f3b-restored-b.out).
  await pin(0);
  await evalJs('window.__v8.explode(); "ok"');
  await settle();
  const vs = JSON.parse(await evalJs('JSON.stringify(window.__v8.viewState())'));
  if (vs.moved === 0) bad.push('EXPLODED VIEW moved 0 members');
  await pin(0);
  shots.exploded = { ...(await shot('11-exploded.png')), pixels: await evalJs(`(${PIXELS})`) };
  const apart = JSON.parse(
    await evalJs(`JSON.stringify((() => {
      const v = window.__v8, THREE = v.THREE;
      const u = new THREE.Box3();
      for (const o of v.view.members.values()) { o.updateWorldMatrix(true, true); u.union(new THREE.Box3().setFromObject(o)); }
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, worst = 0;
      for (const x of [u.min.x, u.max.x]) for (const y of [u.min.y, u.max.y]) for (const z of [u.min.z, u.max.z]) {
        const n = new THREE.Vector3(x, y, z).project(v.camera);
        worst = Math.max(worst, Math.abs(n.x), Math.abs(n.y));
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      void x0; void x1; void y0; void y1; void z0; void z1;
      return { span: [+(x1 - x0).toFixed(3), +(y1 - y0).toFixed(3), +(z1 - z0).toFixed(3)], worstNdc: +worst.toFixed(3), moved: v.viewState().moved, engineZ: +v.viewState().engineZ.toFixed(3) };
    })())`)
  );
  // runs[0] is the measurement taken at crank 0 while the engine is assembled; reading
  // the union a second time here would read the exploded tree and compare it to itself
  const assembledBox = runs[0].m.union;
  const home = [
    +(assembledBox.max[0] - assembledBox.min[0]).toFixed(3),
    +(assembledBox.max[1] - assembledBox.min[1]).toFixed(3),
    +(assembledBox.max[2] - assembledBox.min[2]).toFixed(3),
  ];
  for (let k = 0; k < 3; k++)
    if (!(apart.span[k] > home[k]))
      bad.push(`EXPLODED VIEW spans ${apart.span[k]} cm on axis ${'xyz'[k]}, the assembled engine already spans ${home[k]} cm - the parts did not move apart`);
  if (!(apart.worstNdc <= 1))
    bad.push(`the separated assembly is cropped on screen: its farthest corner projects to ${apart.worstNdc} in ndc`);
  if (apart.moved === 0) bad.push('EXPLODED VIEW moved 0 members');
  viewsDiffer('exploded', 'home', () => bad.push('the separated assembly produced the same picture as the assembled one'));
  console.log(`spread law: assembled ${home.join(' x ')} cm -> exploded ${apart.span.join(' x ')} cm, worst corner ndc ${apart.worstNdc}, ${apart.moved} members hoisted ${apart.engineZ} cm`);
  await evalJs('window.__v8.assemble(); "ok"');
  await settle();

  await evalJs('window.__v8.inspect("piston-cyl1"); "ok"');
  // src/ui/cameraRig.js:151-152 snaps focus to its goal on focusCameraOn, so the framing
  // is settled the moment the call returns; what still has to land is the pose.
  await settle();
  await pin(0);
  shots.inspect = { ...(await shot('12-inspect-piston.png')), pixels: await evalJs(`(${PIXELS})`) };
  const framed = await measure();
  if (!framed.coverHome || !framed.coverHome.fraction) bad.push('the inspected piston covers no area on screen');
  else if (!(framed.coverHome.fraction > runs[0].m.coverHome.fraction))
    bad.push(`PART INSPECTION framed piston-cyl1 to ${(framed.coverHome.fraction * 100).toFixed(1)}% of the frame, the home view already showed ${(runs[0].m.coverHome.fraction * 100).toFixed(1)}%`);
  console.log(
    `framing law: piston-cyl1 covers ${(runs[0].m.coverHome.fraction * 100).toFixed(1)}% of the frame assembled, ` +
    `${(framed.coverHome.fraction * 100).toFixed(1)}% when inspected`
  );
  await evalJs('window.__v8.clearInspect(); window.__v8.rig.reset(); "ok"');
  await settle();

  // The recorded stream carries only what the shot's floors compare (issue #43): the PNG byte
  // count, the rasteriser's own pixel hash, the mean luminance and the draw-call count moved
  // between two runs of one pose, so a row citing a record of this gate would cite a snapshot
  // of a rasteriser. They stay readable behind --detail.
  for (const [name, s] of Object.entries(shots)) shotGate(name, s);

  // contact numbers measured here, printed so the ceilings below are auditable
  const last = runs[0].m.pairs.map((q) => (q.missing ? `${q.a}<->${q.b} MISSING` : `${q.gap}cm ${q.a}<->${q.b}`));
  console.log('contacts at crank 0: ' + last.join('  '));

  // Contact ceilings, re-pinned by issue #70 onto what the triangle law measures: each row
  // is the plane-to-plane reading this gate prints at crank 0 plus a stated allowance
  // (tmp/v8-70-measure-real.out), not the stride-sample reading the vertex law used to
  // report. That one moved six readings by up to 0.1394 cm on a corner-only re-tessellation
  // that moved no coordinate (tmp/v8-70-red-poke.out), so four ceilings were crossed by a
  // redraw and two more were only saved by their own looseness. A joint meant to sit ON its
  // mating face now carries reading + 0.05 cm, which is 500 times the 4-decimal rounding the
  // readings come in at. The two running pairs are not contact joints and keep the ceiling
  // they were already carrying: rod<->crank is big-end side clearance (measured 0.04 inside
  // the 0.06 the crank stack allows), and rod<->piston reads 0.0000 because the drawn beam
  // stands inside the piston body, so its 2.0 ceiling catches a rod that left its piston
  // rather than policing the pin height.
  for (const [lim, pair] of [
    [0.06, 'rod-cyl1<->crank'], [0.06, 'rod-cyl5<->crank'],
    [2.0, 'rod-cyl1<->piston-cyl1'], [2.0, 'rod-cyl4<->piston-cyl4'],
    [0.05, 'headers-L<->head-L'], [0.05, 'headers-R<->head-R'],
    [0.05, 'intake-L<->head-L'], [0.05, 'intake-R<->head-R'],
    [0.05, 'bucket-cyl1-exhaust<->cam-L-exhaust'], [0.05, 'bucket-cyl4-intake<->cam-R-intake'],
    [0.25, 'spring-cyl1-intake<->bucket-cyl1-intake'],
    [0.05, 'cam-cover-L-intake<->head-L'], [0.05, 'cam-cover-R-exhaust<->head-R'],
    [0.05, 'gasket-L<->head-L'], [0.05, 'gasket-R<->head-R'],
  ]) {
    const q = runs[0].m.pairs.find((z) => `${z.a}<->${z.b}` === pair);
    if (q && !q.missing && !(q.gap <= lim)) bad.push(`${pair} are ${q.gap} cm apart, the declared contact limit is ${lim} cm`);
  }

  const u0 = runs[0].m.union;
  console.log(`assembled union at crank 0: ${u0.min.join(',')} .. ${u0.max.join(',')}`);
  console.log(`chain at crank 0: cyl1 big-end error ${runs[0].m.chain[0].bigEndToCrankPinPlusOff}, rod span ${runs[0].m.chain[0].rodSpan}, piston along ${runs[0].m.chain[0].pistonAlong} in liner ${runs[0].m.chain[0].linerAlong}, radial ${runs[0].m.chain[0].pistonRadial} against hole ${runs[0].m.chain[0].linerHoleRadius} (liner outer ${runs[0].m.chain[0].linerOuterRadius})`);
  console.log(`valves at crank ${PEAK_EXH_CYL1}: cyl1 exhaust authority ${runs.find((z) => z.theta === PEAK_EXH_CYL1).m.valves[1].authority} spring ${runs.find((z) => z.theta === PEAK_EXH_CYL1).m.valves[1].fromSpring}`);

  // A picture rendered by a page that logged an error is not a working simulation: the
  // harness (test/support/browser.mjs) collects every console.error, page exception, CDP
  // log entry of level error and target crash, and this gate reads them into a law too.
  // A driver warning carries a per-process handle: the same warning in two runs of
  // one gate printed different text (issue #43), so the handles are normalized
  // before the line reaches a record.
  if (warnings.length) console.log(`warnings: ${warnings.length} (${warnings.map(normalizeWarning).slice(0, 3).join(' | ')})`);
  console.log(`console/CDP errors: ${errors.length}${errors.length ? '\n  ' + errors.join('\n  ') : ''}`);
  if (errors.length) bad.push(`${errors.length} console/CDP error(s) while the gate rendered its pictures`);
  reportBackend();

});

// ---- rows A1-G5 "in DOHC and in OHV" and P1-G6 "the OHV valvetrain in CUTAWAY and
// EXPLODED": the same gate, the other build, reached the way a reader reaches it - the
// address. Every count below is read from the modules that publish it.
const OHV_READ = `(() => {
  const v = window.__v8, THREE = v.THREE;
  const names = { lifters: [], journals: [], lobes: [], necks: [], valves: [], springs: [], buckets: [], camshafts: [], gallery: [], chains: [], pushrods: [], rockers: [], covers: [], coverIron: [], camCovers: [] };
  const rows = { valves: new Set() };
  let rollers = 0, meshes = 0;
  v.engine.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const n = String(o.name);
    if (/^lifter-cyl/.test(n)) names.lifters.push(n);
    if (/^cam-V-journal/.test(n)) names.journals.push(n);
    if (/^lobe-cyl/.test(n)) names.lobes.push(n);
    if (/^cam-V-neck/.test(n)) names.necks.push(n);
    if (/^valve-cyl/.test(n)) { names.valves.push(n); rows.valves.add(n.replace(/-(head|stem|retainer)$/, '')); }
    if (/^spring-cyl/.test(n)) names.springs.push(n);
    if (/^bucket-/.test(n)) names.buckets.push(n);
    if (/^camshaft-/.test(n)) names.camshafts.push(n);
    if (/^gallery-/.test(n)) names.gallery.push(n);
  });
  for (const [name, o] of v.view.members) {
    if (!/^cam-chain/.test(name)) continue;
    names.chains.push(name);
    o.traverse((x) => { if (x.isMesh && /-roller-/.test(x.name)) rollers++; });
  }
  // the families this variant still owes are counted over every object, mesh or
  // group: an owed family drawn as a group is still drawn. "covers" is the variant's own rocker
  // closure drawn by src/render/heads.js since slice 8N (issue #16); the DOHC cam covers the
  // shared head casting would carry are counted apart from it, because the OHV variant's cams
  // stand in the block's valley tunnel and have no head housing to close.
  v.engine.traverse((o) => {
    const n = String(o.name);
    // The rods are named pushrod-cyl(N)-(valve), the tree's per-valve part
    // convention (lifter-, spring-, valve-). The head's pushrod GALLERY casting is
    // named pushrod-gallery-(bank): iron, not a rod, and a census of drawn rods
    // that counted it measured 18 for a 16-rod train - the first run of this law.
    // This block is injected into the page as a string, so no backticks here.
    if (/^pushrod-cyl/.test(n)) names.pushrods.push(n);
    // A cover is one member: its walls, feet and roof plate are the iron of that one
    // part and are counted apart from it (slice 8N, issue #46). Counted together the family read
    // 16 objects for a 2-cover contract.
    if (/^rocker-cover-[LR]$/.test(n)) names.covers.push(n);
    else if (/rocker-cover|^cover-/.test(n)) names.coverIron.push(n);
    else if (/^rocker-/.test(n)) names.rockers.push(n);
    if (/^cam-cover-/.test(n)) names.camCovers.push(n);
  });
  const inspectable = new Set(v.view.inspectables().map((i) => i.name));
  let lowest = Infinity;
  v.engine.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
    o.updateWorldMatrix(true, false);
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).z;
      if (z < lowest) lowest = z;
    }
  });
  return {
    variant: v.variant(),
    rejected: v.variantRejected(),
    meshes,
    counts: {
      lifters: names.lifters.length, journals: names.journals.length, lobes: names.lobes.length,
      necks: names.necks.length, valves: names.valves.length, valveRows: rows.valves.size,
      springs: names.springs.length, pushrods: names.pushrods.length, rockers: names.rockers.length,
      covers: names.covers.length, coverIron: names.coverIron.length, camCovers: names.camCovers.length,
      buckets: names.buckets.length, camshafts: names.camshafts.length, gallery: names.gallery.length,
      chains: names.chains.length,
    },
    offMenu: names.lifters.filter((n) => !inspectable.has(n)),
    pushrodsOffMenu: names.pushrods.filter((n) => !inspectable.has(n)),
    galleryOffMenu: names.gallery.filter((n) => !inspectable.has(n)),
    coversOffMenu: names.covers.filter((n) => !inspectable.has(n)),
    rollers,
    inspectables: v.view.inspectables().length,
    lowestEngineZ: +lowest.toFixed(4),
  };
})()`;

await withPage({ query: '?variant=ohv', minFrames: 6, watchdogMs: 900000, window: '1280,800' }, async ({ evalJs, capture, errors, warnings }) => {
  const shot = takeShot(capture);
  const pin = takePin(evalJs);
  const settle = takeSettle(evalJs);
  const want = standDatums('ohv');
  const published = {
    lifters: ohvLifters().lifters,
    cam: ohvCamLayout(ohvBearings()),
    ribs: ['L', 'R'].flatMap((b) => ohvLifterGallery().banks[b].clusters).length * 2,
    pushrods: ohvPushrods().rods,
    covers: followers('ohv').covers,
  };
  const ohv = JSON.parse(await evalJs(`(async () => JSON.stringify(await (${OHV_READ})))()`, { timeoutMs: 180000 }));
  console.log(`ohv build: variant ${ohv.variant}${ohv.rejected ? ` (refused ${ohv.rejected})` : ''}, ${ohv.meshes} drawn engine meshes, ${ohv.counts.lifters} lifters, ${ohv.counts.journals} cam journals, ${ohv.counts.lobes} lobes, ${ohv.counts.necks} necks, ${ohv.counts.valves} valves, ${ohv.counts.buckets} DOHC buckets, ${ohv.counts.camshafts} DOHC camshafts, ${ohv.counts.gallery} cast gallery ribs, ${ohv.counts.chains} cam chain with ${ohv.rollers} rollers, ${ohv.inspectables} inspectables`);
  if (ohv.variant !== 'ohv') bad.push(`ohv: the page drew "${ohv.variant()}" while the address asked for ohv`);
  if (ohv.rejected) bad.push(`ohv: the page refused the variant "${ohv.rejected}" it was asked for`);
  if (ohv.counts.lifters !== published.lifters.length)
    bad.push(`ohv: the build draws ${ohv.counts.lifters} lifters while src/engine/layout.js ohvLifters() publishes ${published.lifters.length}`);
  if (ohv.offMenu.length)
    bad.push(`ohv: ${ohv.offMenu.length} drawn lifters are not on the inspection menu (${ohv.offMenu.slice(0, 6).join(', ')})`);
  // Slice 8L (issue #46): a drawn part the menu cannot show is uninspectable, and the
  // menu drops a member src/engine/view.js partLabel() cannot name.
  if (ohv.pushrodsOffMenu.length)
    bad.push(`ohv: ${ohv.pushrodsOffMenu.length} drawn pushrods are not on the inspection menu (${ohv.pushrodsOffMenu.slice(0, 6).join(', ')})`);
  if (ohv.counts.journals !== published.cam.journals.length)
    bad.push(`ohv: the central cam draws ${ohv.counts.journals} journals while ohvCamLayout() derives ${published.cam.journals.length}`);
  if (ohv.counts.lobes !== published.cam.lobes.length)
    bad.push(`ohv: the central cam draws ${ohv.counts.lobes} lobes while ohvCamLayout() derives ${published.cam.lobes.length}`);
  if (ohv.counts.necks !== published.cam.necks.length)
    bad.push(`ohv: the central cam draws ${ohv.counts.necks} necks while ohvCamLayout() derives ${published.cam.necks.length}`);
  if (ohv.counts.camshafts !== 0) bad.push(`ohv: the OHV build draws ${ohv.counts.camshafts} DOHC camshafts`);
  if (ohv.counts.buckets !== 0) bad.push(`ohv: the OHV build draws ${ohv.counts.buckets} DOHC spring buckets`);
  // Slice 8J (issue #51 option A): this pass used to print the valve gap because
  // src/render/valvetrain.js returned from its central-cam branch before the valve
  // and spring loop. The row is drawn now, so the gate measures it against the seats
  // the head machines and refuses a family pendingHardware still names while the live
  // tree draws it - the measured gap test/ohv-valve.test.mjs and the OHV build
  // contract law hold the spec to, read here off the running page.
  const pendingOhv = (SPEC.variants.ohv.pendingHardware || []).map((p) => p.family);
  const seats = SPEC.cylinders.length * 2;
  const drawnOhv = {
    valves: ohv.counts.valveRows, springs: ohv.counts.springs,
    pushrods: ohv.counts.pushrods, rockers: ohv.counts.rockers, covers: ohv.counts.covers,
  };
  console.log(`ohv valvetrain: ${ohv.counts.lifters} lifters on ${ohv.counts.gallery} cast gallery ribs under ${ohv.counts.journals} journals / ${ohv.counts.lobes} lobes / ${ohv.counts.necks} necks of one central cam; ${drawnOhv.valves} valves drawn as ${ohv.counts.valves} meshes (disc, stem, retainer) and ${drawnOhv.springs} springs for ${seats} seats; ${drawnOhv.pushrods} pushrods on the ${published.pushrods.length} lines src/engine/layout.js ohvPushrods() publishes`);
  console.log(`ohv pending hardware published by SPEC.variants.ohv.pendingHardware: ${pendingOhv.join(', ')}`);
  console.log(`ohv cam housings drawn today: ${ohv.counts.camCovers} cam covers inherited from the shared head casting, ${drawnOhv.covers} rocker covers over ${ohv.counts.coverIron} cover solids - this variant's own closure replaces that variant's cam bosses (issue #16), and the crown its feet stand on carries the machined seal rim of #80, gated by test/ohv-crown-land.test.mjs`);
  if (drawnOhv.valves !== seats)
    bad.push(`ohv: the OHV build draws ${drawnOhv.valves} valve rows for the ${seats} seats its head machines`);
  if (ohv.counts.valves !== drawnOhv.valves * 3)
    bad.push(`ohv: ${ohv.counts.valves} valve meshes answer ${drawnOhv.valves} valve rows: a row is a disc, a stem and a retainer`);
  if (drawnOhv.springs !== seats)
    bad.push(`ohv: the OHV build draws ${drawnOhv.springs} springs for the ${seats} valves they seat on`);
  for (const [family, n] of Object.entries(drawnOhv)) {
    if (pendingOhv.includes(family) && n > 0)
      bad.push(`ohv: pendingHardware names "${family}" owed while the live tree draws ${n} of them: the list has to be the measured gap`);
    if (!pendingOhv.includes(family) && n === 0)
      bad.push(`ohv: the live tree draws no "${family}" and pendingHardware does not name it either: an undeclared gap is invisible in the record`);
  }
  // Slice 8N (issue #16, #46): the closure this variant owes is gate-measured against its own
  // contract the way the lifters and the central cam are, and a cover the menu cannot name is
  // not a part anyone can take off.
  if (drawnOhv.covers !== published.covers)
    bad.push(`ohv: the live tree draws ${drawnOhv.covers} rocker covers while src/engine/layout.js followers('ohv') owes ${published.covers} - one closure per bank, in place of this variant's cam bosses`);
  if (ohv.counts.coverIron !== drawnOhv.covers * 7)
    bad.push(`ohv: ${drawnOhv.covers} rocker covers carry ${ohv.counts.coverIron} cover solids between them; each cover is a roof plate, four flank walls and two foot pads (7 solids - the fasteners its seats need are #80)`);
  if (ohv.counts.camCovers !== 0)
    bad.push(`ohv: the OHV build carries ${ohv.counts.camCovers} DOHC cam covers beside its own rocker covers - this variant's cams turn in the block's valley tunnel, so a head housing over an empty cam boss is neither`);
  if (ohv.coversOffMenu.length)
    bad.push(`ohv: ${ohv.coversOffMenu.length} drawn rocker covers are not on the inspection menu (${ohv.coversOffMenu.slice(0, 6).join(', ')}): src/engine/view.js partLabel() has to name a part src/ui/viewControls.js puts it on`);
  // Slice 8L (issue #46): the rods are gate-measured against their own published
  // lines, the same way the lifters and the cam are - the census is not a label.
  if (drawnOhv.pushrods !== published.pushrods.length)
    bad.push(`ohv: the build draws ${drawnOhv.pushrods} pushrods while ohvPushrods() publishes ${published.pushrods.length}`);
  if (ohv.counts.gallery !== published.ribs)
    bad.push(`ohv: the block casts ${ohv.counts.gallery} gallery ribs while ohvLifterGallery() publishes ${published.ribs} (rib + guide per cluster)`);
  console.log(`ohv gallery ribs on the inspection menu: ${ohv.counts.gallery - ohv.galleryOffMenu.length} of ${ohv.counts.gallery}${ohv.galleryOffMenu.length ? ` (${ohv.galleryOffMenu.slice(0, 6).join(', ')} off the menu)` : ''}`);
  if (ohv.counts.chains === 0 || ohv.rollers === 0)
    bad.push('ohv: nothing drives the central cam - the live tree holds no cam chain and no rollers');

  // the same loop-vs-published-pitch law the DOHC chains are held to, on this build's chain
  const ohvDrive = JSON.parse(await evalJs(`(async () => JSON.stringify(await (${FLUIDS})))()`, { timeoutMs: 120000 }));
  console.log(`ohv coolant: ${ohvDrive.coolant.drawn} of ${ohvDrive.coolant.want} published members drawn in the sectioned casting, ${ohvDrive.coolant.offMenu.length} off the inspection menu, ${ohvDrive.headCrossing.links} head links + ${ohvDrive.headCrossing.galleries} head galleries beyond the gasket`);
  if (ohvDrive.coolant.missing.length)
    bad.push(`ohv coolant: ${ohvDrive.coolant.missing.length} published members are not in the live tree (${ohvDrive.coolant.missing.slice(0, 6).join(', ')})`);
  if (!(ohvDrive.headCrossing.links > 0 && ohvDrive.headCrossing.galleries > 0))
    bad.push(`ohv coolant: the passages stop at the gasket - ${ohvDrive.headCrossing.links} head links and ${ohvDrive.headCrossing.galleries} head galleries are published`);
  console.log(`ohv oil: ${ohvDrive.oil.drawn} of ${ohvDrive.oil.want} published bores drawn, ${ohvDrive.oil.offMenu.length} off the inspection menu`);
  if (ohvDrive.oil.missing.length)
    bad.push(`ohv oil: ${ohvDrive.oil.missing.length} published bores are not in the live tree (${ohvDrive.oil.missing.slice(0, 6).join(', ')})`);
  for (const c of ohvDrive.chains) {
    console.log(`  chain ${c.name}: ${c.rollers} rollers, ${c.plates} plate layers, guide ${c.guide ? 'yes' : 'no'}, tensioner ${c.tensioner ? 'yes' : 'no'}, closed roller loop ${c.loop} cm = ${c.linksAtPitch} links at the published ${c.pitch} cm pitch`);
    if (c.rollers === 0) bad.push(`drive: chain ${c.name} draws no rollers`);
    if (!(c.loop > 0)) bad.push(`drive: chain ${c.name}'s roller loop measures ${c.loop} cm`);
    if (Math.abs(c.linksAtPitch - c.rollers) > 0.02)
      bad.push(`drive: chain ${c.name}'s closed roller loop of ${c.loop} cm is ${c.linksAtPitch} links at the published ${c.pitch} cm pitch, but the chain draws ${c.rollers} rollers - those links would overlap or stretch`);
  }

  // The face the census found is a live-tree reading: it walks every drawn vertex of
  // v.engine at whatever pose the animation had reached (test/screenshots.mjs:1406-1413),
  // so it moves run to run by the travel of a piston. Two back-to-back runs of this
  // gate at b48f100 printed -18.0068 cm and -17.9957 cm for one unchanged tree and
  // hashed their records 17641f2d against 684dba62 - one line of 65 apart, which is
  // issue #43's class in a line this row's record cites. The record therefore carries
  // the verdict against the published floor plate; the face itself is --detail only,
  // and the refusal below keeps naming the measured number a fix has to work from.
  const ohvClearsFloor = ohv.lowestEngineZ > want.floorZ;
  console.log(`ohv stand: every drawn engine face clears this build's floor plate at ${+want.floorZ.toFixed(4)} cm ${ohvClearsFloor ? '(lowest face - clear)' : '(lowest face - BELOW the floor)'}`);
  if (process.argv.includes('--detail')) console.log(`  ohv stand detail: lowest drawn engine face ${ohv.lowestEngineZ} cm against the ${+want.floorZ.toFixed(4)} cm floor plate`);
  if (!ohvClearsFloor)
    bad.push(`ohv: the engine reaches ${ohv.lowestEngineZ} cm, below the ${+want.floorZ.toFixed(4)} cm floor plate this build's stand is built on`);

  // Every OHV picture is taken after a measured number of repaints from a pinned crank
  // angle, the same guard the default build's shots use (see takePin above for why).
  await pin(0);
  shots.ohv = { ...(await shot('14-ohv.png')), pixels: await evalJs(`(${PIXELS})`) };
  await evalJs('window.__v8.cutaway(true); "ok"');
  await settle();
  await pin(0);
  shots['ohv-cutaway'] = { ...(await shot('15-ohv-cutaway.png')), pixels: await evalJs(`(${PIXELS})`) };
  viewsDiffer('ohv-cutaway', 'ohv', () => bad.push('ohv: the sectioned OHV build produced the same picture as the assembled one'));
  await evalJs('window.__v8.cutaway(false); window.__v8.explode(); "ok"');
  await settle();
  const ohvView = JSON.parse(await evalJs('JSON.stringify(window.__v8.viewState())'));
  if (!(ohvView.moved > 0))
    bad.push(`ohv: EXPLODED left the OHV build where it stood (${JSON.stringify(ohvView)})`);
  await pin(0);
  shots['ohv-exploded'] = { ...(await shot('16-ohv-exploded.png')), pixels: await evalJs(`(${PIXELS})`) };
  viewsDiffer('ohv-exploded', 'ohv', () => bad.push('ohv: the separated OHV build produced the same picture as the assembled one'));
  for (const [name, s] of Object.entries(shots).filter(([k]) => k.startsWith('ohv'))) shotGate(name, s);
  if (warnings.length) console.log(`ohv warnings: ${warnings.length} (${warnings.map(normalizeWarning).slice(0, 3).join(' | ')})`);
  console.log(`ohv console/CDP errors: ${errors.length}${errors.length ? '\n  ' + errors.join('\n  ') : ''}`);
  if (errors.length) bad.push(`ohv: ${errors.length} console/CDP error(s) while the gate rendered its OHV pictures`);
  reportBackend();
});

// ---- row P1-G6: the spark in CUTAWAY at 1/10 and 1/50, and past its burn window ----------
// The authorities this pass reads are the product's own: src/engine/timing.js:92 publishes the
// burn window (0 at the spark, 1 at `advance + burnDeg` past it), src/engine/ignition.js:62
// publishes the crank angle a cylinder sparks at, src/engine/animation.js:54-56 clamps the
// frame-rate factor to 0.02..1 so 1/50 is the slowest picture this product can draw, and
// src/render/plugs.js:119 writes opacity = progress < 0 ? 0 : 1 - progress from
// src/main.js:282 with state.advance().total, which src/engine/animation.js:68 takes from
// totalAdvance(). The measured region is the published glow sphere (SPEC.plug.glowR) projected
// through this page's own camera - radius in pixels glowR * (bufferHeight / 2) /
// (distance * tan(fov / 2)) - and the ring around it is the reference the flash has to beat.
// No pixel box is invented here.
const SPARK_RPM = 0, SPARK_THROTTLE = 50;
const TIP_NAME = /^plug-cyl(\d+)-flash$/; // src/render/plugs.js:102 names the tip mesh

const SPARK_READ = `(() => {
  const v = window.__v8, THREE = v.THREE;
  v.renderer.render(v.scene, v.camera); // no preserveDrawingBuffer: the read has to follow a render
  const gl = v.renderer.getContext();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const L = (x, y) => { const i = (y * w + x) * 4; return 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; };
  const st = v.view.state();
  const plane = st.cutawayPlane ? new THREE.Plane(new THREE.Vector3(st.cutawayPlane.normal[0], st.cutawayPlane.normal[1], st.cutawayPlane.normal[2]), st.cutawayPlane.constant) : null;
  const tanHalfFov = Math.tan((v.camera.fov * Math.PI / 180) / 2);
  const tips = [];
  for (const c of v.SPEC.cylinders) {
    const o = v.scene.getObjectByName('plug-cyl' + c.num + '-flash');
    if (!o) { tips.push({ cyl: c.num, missing: true }); continue; }
    o.updateWorldMatrix(true, false);
    const p = o.getWorldPosition(new THREE.Vector3());
    const n = p.clone().project(v.camera);
    const dist = v.camera.position.distanceTo(p);
    const r = Math.max(1, Math.round(v.SPEC.plug.glowR * (h / 2) / (dist * tanHalfFov)));
    const cx = Math.round((n.x * 0.5 + 0.5) * w), cy = Math.round((n.y * 0.5 + 0.5) * h); // row 0 is the bottom
    const box = (lo, hi) => {
      let nn = 0, sum = 0, peak = 0;
      for (let dy = -r - 3; dy <= r + 3; dy++) for (let dx = -r - 3; dx <= r + 3; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const rr = Math.hypot(dx, dy);
        if (rr < lo || rr > hi) continue;
        nn += 1; const l = L(x, y); sum += l; if (l > peak) peak = l;
      }
      return { mean: +(sum / Math.max(1, nn)).toFixed(2), peak: +peak.toFixed(2), samples: nn };
    };
    const inner = box(0, r), outer = box(r + 1, r + 3);
    tips.push({
      cyl: c.num, name: o.name,
      opacity: o.material.opacity, slowmo: v.state.slowmo, theta: v.state.theta, // unrounded: the window opens at 720 - advance exactly
      cutaway: st.cutaway, fraction: +st.fraction.toFixed(3),
      planeDist: plane ? +plane.distanceToPoint(p).toFixed(2) : null,
      clip: (o.material.clippingPlanes || []).length,
      radiusPx: r, px: [cx, cy],
      disc: {
        mean: inner.mean, peak: inner.peak, samples: inner.samples,
        ringMean: outer.mean, ringPeak: outer.peak, ringSamples: outer.samples,
      },
    });
  }
  return { tips, cutaway: st.cutaway, plane: st.cutawayPlane || null };
})()`;

await withPage({ minFrames: 6, watchdogMs: 900000, window: '1280,800' }, async ({ evalJs, capture, errors, warnings }) => {
  const shot = takeShot(capture);
  const pin = takePin(evalJs);
  const settle = takeSettle(evalJs);
  const readSpark = async () => JSON.parse(await evalJs(`(async () => JSON.stringify(await (${SPARK_READ})))()`, { timeoutMs: 180000 }));
  const adv = totalAdvance(SPARK_RPM, SPARK_THROTTLE);

  /** Every live tip against the window and the decay the modules publish. */
  const poseLaw = (reads, label) => {
    let lit = 0;
    for (const t of reads.tips) {
      if (t.missing) { bad.push(`spark ${label}: the live tree has no plug-cyl${t.cyl}-flash tip to read`); continue; }
      if (!TIP_NAME.test(t.name))
        bad.push(`spark ${label}: the read came from "${t.name}", not from the name src/render/plugs.js:102 gives the tip glow`);
      const cyl = SPEC.cylinders.find((c) => c.num === t.cyl);
      const progress = firingProgress(cyl, t.theta, adv);
      const want = progress < 0 ? 0 : 1 - progress;
      if (Math.abs(t.opacity - want) > 1e-6)
        bad.push(`spark ${label}: plug-cyl${t.cyl} carries opacity ${t.opacity} at crank ${t.theta} while firingProgress() says ${progress.toFixed(6)}, so src/render/plugs.js:119 would write ${want}`);
      if (t.opacity > 0) lit += 1;
    }
    return lit;
  };
  const slowmoLaw = (got, want, label) => {
    if (Math.abs(got - want) > 1e-12)
      bad.push(`spark ${label}: the page is running slowmo ${got} although the gate asked for ${want} (src/engine/animation.js:54 clamps to 0.02..1)`);
  };
  // The two published numbers this row's spark clauses are held to, declared here because the
  // printed line states the verdict against them. Both are readings of a frame drawn by
  // RASTER_BACKEND, which is why test/support/browser.mjs pins that backend (slice 8R, issue
  // #91): one pinned pose measured 187.92 on ANGLE-on-GL and 183.91 on ANGLE-on-SwiftShader,
  // so a floor derived on one backend is not a number the other one produces, and the old
  // 185 sat between two readings of the same tree.
  //   FLOOR: the lit tip's own light, measured on the pinned backend. The lit tip reads
  //     183.91 at 1/10 and 183.91 at 1/50 in two recorded launches (tmp/v8-8r-swift-1.out,
  //     tmp/v8-8r-swift-2.out; tmp/v8-8r-w3-soft.out reads the same pose outside the gate),
  //     so the floor sits 3.91 points under that reading. Its job is the cull the ring
  //     comparison cannot do: with the issue #52 depth test put back on the published spark
  //     family the same tip reads 172.84 on this backend (tmp/v8-8r-w3-soft.out), 7.16 points
  //     under the floor, while the same tip past its burn window reads 28.78 against a 42.86
  //     ring - so "disc > ring" alone is still not a floor. The superseded value was 185, which sat
  //     2.92 points under the ANGLE-on-GL reading 187.92 it was derived from
  //     (tmp/v8-8f4-shots2.out; tmp/v8-8f4-nc-live.out showed that backend's cull at 172.6).
  //   TOLERANCE: how far the tip's measured light may move between the 1/10 and the 1/50
  //     frame of ONE pinned pose. On the pinned backend that spread measures 0.00 in both
  //     recorded launches (183.91 against 183.91) and the whole-frame pair measures 0 of
  //     101626 samples differing, so 1.0 is slack, not a measured spread. The 0.23-point
  //     spread the older records list (187.92 / 187.93 / 188.15) was the same comparison on
  //     ANGLE-on-GL. The pose itself is held to equality by the opacity and crank-angle
  //     clauses, not by this number.
  const SPARK_DISC_FLOOR = 180;
  const SPARK_DISC_TOLERANCE = 1.0;
  const tipLine = (label, t) => `${label} plug-cyl${t.cyl} op ${t.opacity} at crank ${t.theta} slowmo ${t.slowmo} plane ${String(t.planeDist).padStart(7)} r ${t.radiusPx}px | disc peak ${t.disc.peak} over ${t.disc.samples} px, ring peak ${t.disc.ringPeak} over ${t.disc.ringSamples} px | ${t.disc.mean > t.disc.ringMean ? 'READS' : 'dark'} | ${t.opacity > 0 ? (t.disc.mean >= SPARK_DISC_FLOOR ? `clears the ${SPARK_DISC_FLOOR} floor` : `BELOW the ${SPARK_DISC_FLOOR} floor`) : 'flash off, floor not applicable'}`;
  const tipDetail = (label, t) => `detail ${label}disc mean ${t.disc.mean} over ${t.disc.samples} px, ring mean ${t.disc.ringMean} over ${t.disc.ringSamples} px, disc against ring ${t.disc.mean > t.disc.ringMean}`;

  await evalJs(`window.__v8.setThrottle(${SPARK_THROTTLE}); window.__v8.setRpm(${SPARK_RPM}); "ok"`);
  await evalJs('window.__v8.setSlowmo(1 / 10); "ok"');
  slowmoLaw(await evalJs('window.__v8.state.slowmo'), 1 / 10, 'at 1/10');
  await evalJs('window.__v8.cutaway(true); "ok"');
  await settle();

  // Which plugs the published section keeps is measured off the live plane, not typed here:
  // the section is what removes the four far-side plugs, and a flash on that side is dark by
  // design (test/view.test.mjs:1332-1372 requires every tip to be clipped by the plane).
  await pin(0);
  const home = await readSpark();
  const kept = home.tips.filter((t) => !t.missing && t.planeDist !== null && t.planeDist > 0);
  const cut = home.tips.filter((t) => !t.missing && t.planeDist !== null && t.planeDist <= 0);
  console.log(`spark cutaway: the published plane keeps ${kept.length} of ${home.tips.length} plugs (${kept.map((t) => `cyl${t.cyl} +${t.planeDist}`).join(', ')}) and removes ${cut.length} (${cut.map((t) => `cyl${t.cyl} ${t.planeDist}`).join(', ')})`);
  if (kept.length === 0) {
    bad.push('spark cutaway: the published section keeps no plug, so no tip flash can be pictured in CUTAWAY at all');
    return;
  }

  const sparkCyl = SPEC.cylinders.find((c) => c.num === kept[0].cyl);
  const sparkAt = sparkAngle(sparkCyl, SPARK_RPM, SPARK_THROTTLE);
  const sparkOff = crankEvent(sparkCyl, SPEC.ignition.burnDeg + 1);
  console.log(`spark pose: cyl${sparkCyl.num} sparks at crank ${sparkAt.toFixed(4)} (totalAdvance ${adv.toFixed(6)} deg before its power TDC at ${sparkCyl.powerTDC}) and its window closes at ${sparkOff.toFixed(4)}`);

  await pin(sparkAt);
  const litRead = await readSpark();
  const litTips = poseLaw(litRead, 'lit at 1/10');
  const lit = litRead.tips.find((t) => t.cyl === sparkCyl.num);
  shots.sparkLit = { ...(await shot('17-cutaway-spark-10.png')), pixels: await evalJs(`(${PIXELS})`) };

  // The same pose at the clamp floor src/engine/animation.js:54-56 names.
  await evalJs('window.__v8.setSlowmo(1 / 50); "ok"');
  slowmoLaw(await evalJs('window.__v8.state.slowmo'), 1 / 50, 'at 1/50');
  await pin(sparkAt);
  const slowRead = await readSpark();
  const slowTips = poseLaw(slowRead, 'lit at 1/50');
  const slow = slowRead.tips.find((t) => t.cyl === sparkCyl.num);
  shots.sparkSlow = { ...(await shot('18-cutaway-spark-50.png')), pixels: await evalJs(`(${PIXELS})`) };

  // Same pinned crank pose, two frame rates, compared sample to sample - and held to the
  // distance this run's own pose control travelled, not to an absolute ceiling.
  // tmp/spark-probe20.mjs measured 21 of 101626 sampled pixels differing (worst luminance
  // delta 35) between two renders of ONE pose at ONE speed, so a hash equality would gate the
  // software rasteriser rather than the flash. The flash itself is held to equality of its
  // measured light, in SPARK_DISC_TOLERANCE below.
  const sparkPair = shots.sparkSlow.pixels.diff;
  // The control the pair is held against, taken the way the pair was taken: the same crank
  // angle through the gate's own pin helper (setRpm(0) + start + settleView) at the same slowmo
  // factor, then the same sampled grid. Issue #58 defect 2 measured why a bare second read is
  // not a control: tmp/v8-8i-shots.out refused the same-pose read at 596 of 101626 samples
  // (0.5865%) / delta 191 while that run's spark pair stayed inside the 60 ceiling, and
  // tmp/v8-8od-shots-r1.out refused the spark pair at delta 146 (tmp/v8-8od-shots-r3.out at 89)
  // while its same-pose read cleared 60. The pair re-pins, settles and repaints; a control that
  // skips that measures a framebuffer repeating, not the churn the pair pays.
  const poseControl = async (theta) => {
    await pin(theta);
    const stood = await evalJs('window.__v8.state.theta');
    if (Math.abs(stood - theta) > 1e-9)
      bad.push(`the pose control stood at crank ${stood} instead of the pair's ${theta}, so its distance is not this pair's control`);
    const read = await evalJs(`(${PIXELS})`);
    if (read.tree !== shots.sparkSlow.pixels.tree)
      bad.push(`the pose control read a different rendered tree (${read.tree}) than the 1/50 spark picture it controls (${shots.sparkSlow.pixels.tree}): the re-pin did not return to the same pose`);
    return read.diff;
  };
  const poseNoise = await poseControl(sparkAt);
  pixelGate('pose noise control, one pinned pose re-posed and read again', poseNoise, PIXEL_FLOORS.samePose);
  pixelGate('spark pair 1/10 vs 1/50 at one pinned pose', sparkPair, PIXEL_FLOORS.sparkPair, poseNoise);
  if (Math.abs(lit.disc.mean - slow.disc.mean) > SPARK_DISC_TOLERANCE)
    bad.push(`plug-cyl${sparkCyl.num} reads disc ${lit.disc.mean} at 1/10 and ${slow.disc.mean} at 1/50, ${Math.abs(lit.disc.mean - slow.disc.mean).toFixed(2)} points apart against the ${SPARK_DISC_TOLERANCE} this row publishes from the measured 0.23 spread: the flash's own light depends on the frame rate and not on the crank angle`);
  if (Math.abs(lit.theta - slow.theta) > 1e-9 || Math.abs(lit.opacity - slow.opacity) > 1e-9)
    bad.push(`plug-cyl${sparkCyl.num} sat at crank ${lit.theta} opacity ${lit.opacity} at 1/10 and crank ${slow.theta} opacity ${slow.opacity} at 1/50: the two pictures were not the same pose`);

  // The same tip past its burn window.
  await pin(sparkOff);
  const offRead = await readSpark();
  const offTips = poseLaw(offRead, 'past the window');
  const off = offRead.tips.find((t) => t.cyl === sparkCyl.num);
  shots.sparkOff = { ...(await shot('19-cutaway-spark-off.png')), pixels: await evalJs(`(${PIXELS})`) };

  console.log(`spark tips lit: ${litTips} of ${home.tips.length} at the spark instant, ${slowTips} at 1/50, ${offTips} past the window`);
  console.log('  ' + tipLine('lit 1/10 ', lit));
  console.log('  ' + tipLine('lit 1/50 ', slow));
  console.log('  ' + tipLine('off      ', off));
  if (process.argv.includes('--detail')) console.log('  ' + tipDetail('lit 1/10 ', lit));
  if (process.argv.includes('--detail')) console.log('  ' + tipDetail('lit 1/50 ', slow));
  if (process.argv.includes('--detail')) console.log('  ' + tipDetail('off      ', off));

  if (!(lit.disc.mean >= SPARK_DISC_FLOOR))
    bad.push(`plug-cyl${sparkCyl.num} at its own spark instant reads disc mean ${lit.disc.mean} against its ring mean ${lit.disc.ringMean}, below the ${SPARK_DISC_FLOOR} this row publishes from the ${RASTER_BACKEND} backend's measured 183.91: the flash is being culled by the metal it emits from (issue #52 measured 172.84 with the depth test answered on this backend)`);
  if (!(lit.disc.mean > lit.disc.ringMean))
    bad.push(`plug-cyl${sparkCyl.num} at its own spark instant reads disc mean ${lit.disc.mean} against its ring mean ${lit.disc.ringMean}: the flash is not visible in CUTAWAY`);
  if (!(lit.disc.mean > off.disc.mean))
    bad.push(`plug-cyl${sparkCyl.num} reads ${lit.disc.mean} at its spark instant and ${off.disc.mean} past its burn window: a glow that simply stands there lit would pass this row otherwise`);
  if (!(slow.disc.mean > off.disc.mean))
    bad.push(`plug-cyl${sparkCyl.num} at 1/50 reads ${slow.disc.mean} against ${off.disc.mean} past the window: the flash does not read at the clamp floor either`);
  viewsDiffer('sparkLit', 'sparkOff', () => bad.push('the lit spark frame and the frame past the burn window produced the same picture: the flash changed nothing on screen'));

  for (const [name, s] of Object.entries(shots).filter(([k]) => k.startsWith('spark'))) shotGate(name, s);
  if (warnings.length) console.log(`spark warnings: ${warnings.length} (${warnings.map(normalizeWarning).slice(0, 3).join(' | ')})`);
  console.log(`spark console/CDP errors: ${errors.length}${errors.length ? '\n  ' + errors.join('\n  ') : ''}`);
  if (errors.length) bad.push(`spark: ${errors.length} console/CDP error(s) while the gate rendered its spark pictures`);
  reportBackend();
});

finish();
