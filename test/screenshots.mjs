// G7 oracle: the picture and the geometry behind it, measured on the live tree.
//
// G6 proves the controls work. This gate proves what the controls produce: that the
// thing on screen is a 60 degree V12 whose parts are attached to each other and move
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
//   - contact is drawn-triangle to drawn-triangle (test/support/tri-contact.mjs,
//     issue #70): a limit reads the true surface gap, plane to plane, and is
//     invariant to how each plane is tessellated. The old law sampled vertices with
//     a per-mesh stride and read sampling density: a corner-only envelope poke of
//     the cam covers (every mesh replaced by its bounding box, no iron of the
//     contact moved) opened their declared 0.06 limit to 0.2286 (tmp/v12-70-red.out).
//
// The pixel laws are relational on purpose: identical vs different, wider vs narrower,
// non-blank. No invented brightness magnitude is asserted.
import { ROOT, withPage } from './support/browser.mjs';
import { SPEC } from '../src/engine/spec.js';
import { coolantNetwork } from '../src/engine/coolant.js';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
// Issue #43, ported from the v8 line (issue #121): the recorded stream carries only what
// a law compares. The per-run readings - PNG bytes, the rasteriser's pixel hash, mean
// luminance, draw calls, the sample-to-sample counts - move to a --detail stream for the
// human reading the pictures; the hashed record states the verdict each floor reaches.
import { compareDetail, compareLine, compareVerdict, detailLine, normalizeWarning, refusal, shotLine, shotVerdict } from './support/record.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Pinned crank angles the laws are measured at, derived from timing.js and re-checked
// there every run: 0 leaves cylinders 1 and 4 at top dead centre and 7 and 10 at bottom
// dead centre; 265 is the cyl 1 exhaust lobe nose (lift 1.2); 460 is the cyl 1 intake
// nose. The others spread the four strokes over the 720 degree cycle.
const ANGLES = [0, 90, 180, 265, 340, 460, 540, 719];

// ---- page-side: measure the rendered tree against the authority ----------------
// No backticks inside: this whole body is inserted into a template literal below.
const MEASURE = `(async () => {
  const v = window.__v12, THREE = v.THREE, S = v.SPEC;
  const tm = await import('/src/engine/timing.js');
  const TC = await import('/test/support/tri-contact.mjs');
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
  // Issue #70: the contact index of a member is its drawn world triangles plus a
  // lazily built BVH, cached for the whole measurement so a casting that is the
  // large side of five pairs (a head against flanges, gaskets and covers) pays one
  // build per pinned angle, not five.
  const triIdx = new Map();
  const idxOf = (name) => {
    if (!triIdx.has(name)) {
      const o = members.get(name);
      triIdx.set(name, o ? TC.triIndexOf(o) : null);
    }
    return triIdx.get(name);
  };
  const contact = (a, b) => {
    const A = idxOf(a), B = idxOf(b);
    if (!A || !B) return { missing: (A ? '' : ' ' + a) + (B ? '' : ' ' + b) };
    return { gap: TC.triGapIdx(A, B) };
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
    // Two cylinders share one crankpin and their rods sit side by side on it, at the
    // published SPEC.crank.rodOff - never a number this file remembers.
    const off = cyl.bank === 'R' ? S.crank.rodOff : -S.crank.rodOff;
    const big = new THREE.Vector3().setFromMatrixPosition(rodG.matrixWorld);
    const small = new THREE.Vector3(0, S.rod.length, 0).applyMatrix4(rodG.matrixWorld);
    const axis = new THREE.Vector3(...v.bankUp(cyl.bank));
    const rel = new THREE.Vector3().setFromMatrixPosition(pistonG.matrixWorld);
    const along = rel.dot(axis);
    const station = S.block.stations[cyl.station];
    const pe = extents('piston-cyl' + cyl.num, cyl.bank, station);
    const le = extents('liner-cyl' + cyl.num, cyl.bank, station);
    const smallBank = small.clone().applyMatrix4(bankInv(cyl.bank));
    chain.push({
      cyl: cyl.num, bank: cyl.bank, station, stroke: tm.strokeOf(cyl, theta),
      bigEndToCrankPinPlusOff: r(big.distanceTo(new THREE.Vector3(cp.x + off, cp.y, cp.z))),
      rodSpan: r(small.distanceTo(big)),
      pistonGroupAlongError: r(Math.abs(along - tm.pistonAlong(cyl, theta))),
      smallEndToPistonPinAuthority: r(small.distanceTo(new THREE.Vector3(pp.x, pp.y, pp.z))),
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
      // axis, so containment is measured as the radial distance to the bore axis.
      smallEndRadialToBoreAxis: r(Math.hypot(smallBank.x - station, smallBank.z), 4),
      smallEndInsidePiston:
        smallBank.y > pe.alongLo && smallBank.y < pe.alongHi && Math.hypot(smallBank.x - station, smallBank.z) < pe.radialOut,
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
  const glowRows = [];
  v.scene.traverse((o) => {
    if (!o.isMesh) return;
    meshCount += 1;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const mt of list) {
      if (!mt) { noMaterial += 1; continue; }
      typeCounts[mt.type] = (typeCounts[mt.type] || 0) + 1;
      if (!mt.isMeshStandardMaterial) {
        nonStandard += 1;
        glowRows.push({
          mesh: o.name || '(unnamed)', material: mt.name || '(unnamed)', type: mt.type,
          additive: mt.blending === THREE.AdditiveBlending, transparent: !!mt.transparent,
          depthWriteOff: mt.depthWrite === false, depthTest: mt.depthTest !== false,
          color: mt.color ? mt.color.getHex() : null,
        });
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
  // The additive families the app publishes, read off its own live material set: the
  // Node side derives the PBR exemption from this, so the law cannot drift from
  // src/render/materials.js the way a hand-copied list does.
  const glowFamilies = {};
  for (const [key, mt] of Object.entries(v.materials || {})) {
    if (!mt || mt.isMeshStandardMaterial) continue;
    glowFamilies[key] = {
      type: mt.type, additive: mt.blending === THREE.AdditiveBlending, transparent: !!mt.transparent,
      depthWriteOff: mt.depthWrite === false, depthTest: mt.depthTest !== false,
      color: mt.color ? mt.color.getHex() : null, meshes: 0,
    };
  }
  for (const g of glowRows) if (glowFamilies[g.material]) glowFamilies[g.material].meshes += 1;
  const mats = {
    meshCount, noMaterial, nonStandard, mapsTotal, families: famRows.length,
    types: typeCounts, mapKinds, notCanvas, rows: famRows,
    glow: glowRows, glowFamilies, cyls: S.cylinders.map((c) => c.num),
  };

  return {
    theta, members: names.length, chain, valves, motion, cams, pairs, wrappers, outlines, orphan, materials: mats,
    union: { min: [union.min.x, union.min.y, union.min.z].map((n) => r(n, 3)), max: [union.max.x, union.max.y, union.max.z].map((n) => r(n, 3)) },
    view: { fraction: vs.fraction, moved: vs.moved, cutaway: vs.cutaway, inspected: vs.inspected, engineZ: r(vs.engineZ, 4) },
    coverHome: cover('piston-cyl1'),
    spec: {
      boreRadius: S.block.boreRadius, boreStartA: S.block.boreStartA, deckA: S.block.deckA,
      stroke: S.stroke, rodLength: S.rod.length, smallEndRadius: S.rod.smallEndRadius, maxLift: V.maxLift,
      retainerGap: H.retainerGap, halfSpeedRatio: S.cam.halfSpeedRatio,
      // The tightest engineered gap between a rod and the forging it rides: the big
      // end of a pair stands this far shy of its crank web. Derived, not remembered:
      // webIn - (rodOff + half the big-end width) = 1.55 - 1.43 = 0.12 cm.
      rodWebClearance: S.crank.webIn - (S.crank.rodOff + S.rod.bigEndWidth / 2),
    },
  };
})()`;

// ---- page-side: the plug tip flash, as a frame differential, one plug at a time ------
// For every cylinder the app is put at THAT cylinder's own spark instant (src/engine/
// ignition.js sparkAngle), the published caller (src/main.js:247 plugs.update) writes the
// twelve tip opacities, the other eleven are darkened, and the frame is compared against
// the identical pose with this plug's tip dark as well. The animation loop is stopped for
// the pair so nothing moves between the two reads, and a third read of the same darkened
// pose is this run's noise control.
//
// Three measurement facts bought this shape:
//   - the pair has to be read from the renderer's own call inside the same task. A
//     readPixels of an animation-frame buffer returned byte-identical frames while a tip
//     was lit, dark, hidden or scaled 6x (tmp/probe-spark-pixels.mjs, tmp/probe-spark-pixels2.mjs);
//     render-then-readPixels in one task is live (tmp/v12-153-probe-gatepath5.out: 12 of 12
//     plugs change the frame in ASSEMBLED and 12 of 12 in EXPLODED at 1280x713).
//   - readPixels rows are bottom-up while Vector3.project NDC is top-down. Converting the
//     tip centre in the framebuffer's own row order is what makes the locality clause hold:
//     with the naive conversion the brightest change read 193 px away from the plug that
//     caused it (tmp/v12-152-probe-gatepath4.out) instead of 0.1..2.1 px (tmp/v12-153-probe-gatepath5.out).
//   - the rasteriser is reproducible but not always: two identical darkened renders differed
//     on 7524 of 912,640 samples once (tmp/v12-153-probe-gatepath5.out, cyl 4 exploded), and
//     an earlier run read 5455 changed pixels for a tip worth 7 (tmp/v12-149-probe-gatepath.out,
//     not reproducible in tmp/v12-150-probe-gatepath2.out). So the differential is re-measured
//     up to three times until every changed pixel lies on the plug that was lit.
const SPARKPIX = `((viewName) => {
  const v = window.__v12, THREE = v.THREE, S = v.SPEC;
  const lum = (b, i) => 0.2126 * b[i] + 0.7152 * b[i + 1] + 0.0722 * b[i + 2];
  const read = () => {
    v.renderer.render(v.scene, v.camera);
    const gl = v.renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return { px, w, h };
  };
  return (async () => {
    const { sparkAngle } = await import('/src/engine/ignition.js');
    v.stop();
    const tips = new Map();
    for (const c of S.cylinders) {
      let holder = null;
      v.engine.traverse((o) => { if (!holder && o.isGroup && o.name === 'plug-cyl' + c.num) holder = o; });
      let tip = null;
      if (holder) holder.traverse((o) => { if (o.isMesh && o.userData.kind === 'spark glow') tip = tip || o; });
      if (tip) tips.set(c.num, tip);
    }
    const rpm = v.state.rpm, thr = v.state.throttle, advance = v.state.advance().total;
    // the plane the renderer clips with, read off a material it actually clips
    let plane = null;
    v.engine.traverse((o) => {
      if (plane || !o.isMesh || !o.material) return;
      const cp = o.material.clippingPlanes;
      if (cp && cp.length === 1) plane = { normal: cp[0].normal.toArray().map((x) => Math.round(x * 1e4) / 1e4), constant: Math.round(cp[0].constant * 1e4) / 1e4, mat: o.material.name };
    });
    const planeObj = plane ? new THREE.Plane(new THREE.Vector3(...plane.normal), plane.constant) : null;
    const camPos = new THREE.Vector3(); v.camera.getWorldPosition(camPos);
    const out = [];
    for (const c of S.cylinders) {
      const tip = tips.get(c.num);
      if (!tip) continue;
      const theta = sparkAngle(c, rpm, thr);
      tip.updateWorldMatrix(true, false);
      const world = new THREE.Vector3().setFromMatrixPosition(tip.matrixWorld);
      const ndc = world.clone().project(v.camera);
      tip.material.opacity = 0;
      let got = null, attempts = 0;
      while (attempts < 3 && !(got && got.changed > 0 && got.within === got.changed)) {
        attempts += 1;
        v.state.theta = theta;
        v.plugs.update(theta, advance);
        for (const [n, t] of tips) if (n !== c.num) t.material.opacity = 0;
        tip.material.opacity = 1;
        const a = read();
        tip.material.opacity = 0;
        const b = read();
        const again = read();
        let changed = 0, within = 0, maxDelta = 0, peakPx = null, noise = 0;
        for (let i = 0; i < a.px.length; i += 4) {
          const d = Math.abs(lum(a.px, i) - lum(b.px, i));
          if (d > 0) {
            changed += 1;
            const q = i / 4;
            const dq = Math.hypot((q % a.w) - (ndc.x * 0.5 + 0.5) * a.w, Math.floor(q / a.w) - (ndc.y * 0.5 + 0.5) * a.h);
            if (dq <= 12) within += 1;
            if (d > maxDelta) { maxDelta = d; peakPx = Math.round(dq * 10) / 10; }
          }
        }
        for (let i = 0; i < b.px.length; i += 4) if (Math.abs(lum(b.px, i) - lum(again.px, i)) > 0) noise += 1;
        got = {
          changed, within, maxDelta: Math.round(maxDelta), peakPx, noise,
          buffer: a.w + 'x' + a.h,
          tipPx: [Math.round((ndc.x * 0.5 + 0.5) * a.w), Math.round((ndc.y * 0.5 + 0.5) * a.h)],
        };
      }
      out.push({
        cyl: c.num,
        theta: Math.round(theta * 100) / 100,
        attempts,
        material: tip.material.name,
        depthTest: tip.material.depthTest,
        tipCm: world.toArray().map((x) => Math.round(x * 10) / 10),
        tipDistCm: Math.round(world.distanceTo(camPos) * 10) / 10,
        planeDistCm: planeObj ? Math.round(planeObj.distanceToPoint(world) * 100) / 100 : null,
        ...got,
      });
    }
    // hand the twelve tips back to the product's own firing law and restart the loop
    v.plugs.update(v.state.theta, advance);
    v.start();
    const one = [...tips.values()][0];
    return {
      view: viewName, rpm, throttle: thr, advance: Math.round(advance * 100) / 100,
      color: one ? one.material.color.getHex() : null,
      glowR: S.plug.glowR,
      plane,
      camera: camPos.toArray().map((x) => Math.round(x * 10) / 10),
      tips: out,
    };
  })();
})`

// ---- page-side: the drawn coolant network as live inspectable members ------------
// Row A2-G3's picture claim for the water (issue #125 slice 2M), in the shape v8's
// A1-G5 row closed with: the LIVE page, not a test build, must carry every published
// leg as its own named member, standing in the window the network publishes, drawn
// with the one coolant material. This reads the app the way the inspector does.
const COOL_MEMBERS = coolantNetwork().counts.members;
const COOLCENSUS = `(async () => {
  const v = window.__v12, THREE = v.THREE;
  const { coolantNetwork } = await import('/src/engine/coolant.js');
  const n = coolantNetwork();
  const bankInv = (bank) => new THREE.Matrix4()
    .makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...v.bankUp(bank)), new THREE.Vector3(...v.bankOut(bank)))
    .invert();
  const published = new Map();
  for (const j of n.jackets) published.set(j.member, { role: 'jacket', leg: j.leg, bank: j.bank });
  for (const pm of n.ports) for (const L of pm.legs) published.set(L.member, { role: 'riser', leg: L.leg, bank: pm.bank });
  for (const tr of n.troughs) published.set(tr.member, { role: 'trough', leg: tr.leg, bank: tr.bank });
  const rows = [];
  let shared = null, hex = null, transparent = null;
  const v3 = new THREE.Vector3();
  for (const [name, want] of published) {
    const o = v.view.members.get(name);
    if (!o) { rows.push({ name, missing: true }); continue; }
    o.updateWorldMatrix(true, true);
    const inv = bankInv(want.bank);
    let b = null;
    o.traverse((m) => {
      if (!m.isMesh || !m.geometry || !m.geometry.attributes.position) return;
      if (m.material.name === 'coolant' || m.material.name === 'coolant:sectioned') {
        shared = m.material.name; hex = m.material.color.getHexString(); transparent = !!m.material.transparent;
      }
      const pos = m.geometry.attributes.position;
      m.updateWorldMatrix(true, false);
      for (let i = 0; i < pos.count; i++) {
        v3.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv);
        // the bank frame reads along off local y and out off local z (the same basis the
        // head/bore extents law above measures with)
        if (!b) b = { a0: v3.y, a1: v3.y, o0: v3.z, o1: v3.z, x0: v3.x, x1: v3.x };
        b.a0 = Math.min(b.a0, v3.y); b.a1 = Math.max(b.a1, v3.y);
        b.o0 = Math.min(b.o0, v3.z); b.o1 = Math.max(b.o1, v3.z);
        b.x0 = Math.min(b.x0, v3.x); b.x1 = Math.max(b.x1, v3.x);
      }
    });
    const legs = ['a0', 'a1', 'o0', 'o1', 'x0', 'x1'];
    const worst = b ? Math.max(...legs.map((k) => Math.abs(b[k] - want.leg[k]))) : null;
    const bb = new THREE.Box3().setFromObject(o);
    rows.push({ name, role: o.userData.role === want.role ? 'role-ok' : String(o.userData.role), worst,
      vol: +((bb.max.x - bb.min.x) * (bb.max.y - bb.min.y) * (bb.max.z - bb.min.z)).toFixed(2) });
  }
  let liveCoolant = 0;
  for (const name of v.view.members.keys()) if (name.startsWith('coolant-')) liveCoolant += 1;
  return { published: published.size, liveCoolant, shared, hex, transparent, rows };
})()`

// ---- page-side: pixel stats over the drawing buffer, rendered in this call ------
const PIXELS = `(() => {
  const v = window.__v12;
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
  // The held reference (issue #85, ported from the v8 line): this read against the crank 0
  // cutaway picture the gate published into window.__pixelHome. The round trip's return
  // frame is measured against the picture IT LEFT, not against the crank 180 picture it
  // visited in between.
  const homeDiff = window.__pixelHome ? distance(window.__pixelHome) : null;
  window.__pixelRef = samples;
  return {
    hash, tree, w, h, samples: n, litFraction: lit / n, min: +min.toFixed(1), max: +max.toFixed(1),
    contrast: +(max - min).toFixed(1), mean: +(sum / n).toFixed(3), diff, homeDiff,
    litSpan: { rows: r1 - r0, cols: c1 - c0, area: (r1 - r0) * (c1 - c0) },
    drawCalls: v.renderer.info.render.calls,
  };
})()`;

// Same watchdog reasoning as the control gate: the box is not idle (a local inference
// server measured at 273% CPU), the page runs at 1.6 fps under software rasterisation
// (tmp/hud-fps-probe.out), and the hang guard has to sit above the measured wall time
// of the gate rather than below it. No measured threshold in any law changed.
await withPage({ minFrames: 6, watchdogMs: 1800000, window: '1280,800' }, async ({ evalJs, capture, errors, warnings }) => {
  const bad = [];
  // The floors this gate holds a rendered picture to, written once (the v8 pattern from
  // slice 8P-2): the printed verdict line, the refusal and the quoted number all come
  // from one evaluation of the same floors. The values are the ones this gate already
  // enforced inline - nothing here widens or tightens a law.
  const PIXEL_FLOORS = {
    // the discriminating pair: the same section at the two opposite dead centres.
    // Declared on this line from tmp/g7-pair-probe.out (1745 of 101626 / 1.7171% / delta 232).
    cutawayPair: { pctMin: 1, maxDeltaMin: 40 },
    // the trip back to crank 0, measured against the crank 0 cutaway picture it LEFT (the
    // held window.__pixelHome read), not against the crank 180 picture it visited in
    // between. issue #85 replaced the old { pctSlack: 0.5, slack: 40 } form, which paired
    // the return frame's distance to the crank 180 picture with the forward pair's
    // distance: by the triangle inequality |d(B,A0') - d(B,A0)| <= d(A0,A0'), that
    // projection moves by at most the distance between the picture left and the picture
    // returned, so it could refuse an excursion it could only bound, never name, while a
    // return that stopped a few degrees off zero stayed inside its band.
    // The bound is measured on both sides, on this line only, on the #170 head. A
    // legitimate run's return stands at 0 of 101626 samples / 0% / delta 0 against the
    // picture it left (tmp/v12-85-green-r2.out, tmp/v12-85-green2-r2.out). The nearest
    // measured non-return: a crank stopping 5 deg off zero on the return leg stands 1618
    // samples / 1.5921% / delta 133 from the picture it left (tmp/v12-85-red-r2.out). The
    // same perturbed engine PASSES the old paired law: its distance to the crank 180
    // picture, 2964 samples / 2.9166% / delta 240, sits 0.2746 points and 0 lumens from
    // the pair's 2685 samples / 2.642% / delta 240 - inside both the 0.5-point and the
    // 40-lumen slack (tmp/v12-85-nc-r2.out). Half that non-return distance is 0.796
    // points and 66.5 lumens; the bound stands at 0.8% / delta 65 - within 0.004 points
    // and two lumens of that half, the same values the 9316909 measurements pinned from
    // 1.6079% / delta 133 there - every legitimate measured run clears it outright, and
    // the measured non-return misses it in both dimensions (1.5921 against 0.8, 133
    // against 65). It stays under the distance the pair itself travels on this line: a
    // frame that stayed at the opposite dead centre stands 2.642 points from the picture
    // it left (tmp/v12-85-green-r2.out). The number differs from the v8 line's 0.6 / 95
    // because this line's pictures move further per crank degree and its worst-luminance
    // move is smaller; each line cites its own runs.
    roundTrip: { pctMax: 0.8, maxDeltaMax: 65 },
  };
  const SHOT_FLOORS = { samplesMin: 1000, litMin: 0.05 };
  const PIXEL_WHY = {
    pctMin: 'the pistons did not travel to the opposite dead centres',
    maxDeltaMin: 'the picture did not change where the pistons are',
  };
  const SHOT_WHY = {
    samplesMin: 'too few pixels sampled to measure a picture',
    litMin: 'too little of the frame is lit to measure anything',
    contrastAboveZero: 'every sampled pixel is the same luminance',
  };
  const pixelGate = (label, cmp, floors, paired = null, why = {}) => {
    const verdict = compareVerdict(cmp, floors, paired);
    console.log(compareLine(label, cmp, verdict));
    if (process.argv.includes('--detail')) console.log(compareDetail(label, cmp));
    for (const m of verdict.missed)
      bad.push(`pixels ${label}: ${refusal(m)} - ${why[m.floor] || PIXEL_WHY[m.floor]}`);
    return verdict;
  };
  const shotGate = (name, s) => {
    const verdict = shotVerdict(s, SHOT_FLOORS);
    console.log(shotLine(name, s, verdict));
    if (process.argv.includes('--detail')) console.log(detailLine(name, s));
    for (const m of verdict.missed)
      bad.push(`shot ${name}: ${refusal(m)} - ${SHOT_WHY[m.floor]}`);
    return verdict;
  };
  const shot = async (file) => {
    const png = await capture();
    const path = join(ROOT, 'shots', file);
    writeFileSync(path, png);
    return { path, bytes: png.length };
  };
  /** Pin the crank angle and let the loop repaint the poses from it. */
  const pin = async (theta) => {
    const from = await evalJs('window.__v12.frameCount()');
    await evalJs('window.__v12.setRpm(0); window.__v12.start(); "ok"');
    await evalJs('window.__v12.state.theta = ' + theta + '; window.__v12.settleView(); "ok"');
    for (let i = 0; i < 90; i++) {
      await sleep(120);
      if ((await evalJs('window.__v12.frameCount()')) - from >= 4) return;
    }
    throw new Error('the page produced no animation frames after pinning crank ' + theta);
  };
  // The measurement walks live vertices of 136 members plus 8 cylinders x 37 piston
  // poses inside one evaluate, which is heavier than any other call this gate makes.
  // It gets a per-call timeout instead of the harness default, so a slow SwiftShader
  // host cannot make a law look like it failed (tmp/g7-run6.out: the fixed 30 s CDP
  // ceiling cut this call off mid-flight while every law was intact).
  const measure = async () => await evalJs(`(async () => (${MEASURE}))()`, { timeoutMs: 120000 });

  const resetView = async () => {
    await evalJs('window.__v12.clearInspect(); window.__v12.assemble(); window.__v12.cutaway(false); window.__v12.rig.reset(); "ok"');
    await evalJs('window.__v12.settleView(); "ok"');
  };

  // ---- the surfaces of this engine, measured off the live meshes ------------------
  // The objective asks for realistic PBR metals and for procedural geometry only, with
  // visible pistons, rods, a crankshaft, camshafts and valves. All of that is a claim
  // about what the renderer hands the meshes, so it is measured there: the material each
  // mesh actually carries, its metalness/roughness, the kind of every texture map on it,
  // and how many meshes each named part family really has. Thresholds below are declared
  // from tmp/g7-run12.out, which measured 790 meshes drawn by 31 families, 0 meshes with
  // no material, 0 meshes drawn by anything but a metal/roughness PBR material, and 847
  // texture maps of which 847 were drawn by src/render/materials.js (0 from anywhere else).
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
  // The only thing in this engine that is not a surface is light, so the PBR law grants
  // exactly one exemption, and it is a NAMED census measured off the live tree, never a
  // blind count: every mesh drawn with something that is not metal/roughness PBR has to be
  // a published spark-plug tip - the solid is named plug-cylN-flash (src/render/plugs.js)
  // and is lit by its OWN per-cylinder clone spark-cylN (or the cutaway's
  // spark-cylN:sectioned rename) of a family the app publishes as additive
  // (src/render/materials.js). A MeshBasicMaterial standing in for an unfinished metal part
  // fails here, and it fails BY NAME; a tip lit by another cylinder's clone fails too,
  // because src/ui/viewControls.js keys its cutaway clones by material name, so a shared
  // name lets one plug's flash drive another plug's opacity.
  const GLOW_TIP = /^plug-cyl(\d+)-flash$/;
  const materialLaw = (mm, theta) => {
    if (mm.noMaterial !== 0)
      bad.push(`crank ${theta}: ${mm.noMaterial} meshes carry no material at all - three draws those with its default MeshBasicMaterial, which is not PBR`);
    const families = Object.keys(mm.glowFamilies);
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cloneOf = (name) => {
      const bare = String(name).replace(/:sectioned$/, '');
      if (families.length === 0) return null;
      const m = new RegExp('^(' + families.map(esc).join('|') + ')-cyl(\\d+)$').exec(bare);
      return m ? { family: m[1], cyl: Number(m[2]) } : null;
    };
    const litBy = families.map((f) => `${f}-cyl<N>`).join(' or ');
    if (mm.glow.length !== mm.cyls.length)
      bad.push(`crank ${theta}: ${mm.nonStandard} of ${mm.meshCount} meshes are drawn with something that is not a metal/roughness PBR material, and the exemption covers exactly ${mm.cyls.length} spark-plug tips (one per published cylinder) - the census found ${mm.glow.length}: ${JSON.stringify(mm.glow.map((g) => `${g.mesh}=${g.material}/${g.type}`))}`);
    for (const g of mm.glow) {
      const tip = GLOW_TIP.exec(g.mesh);
      const spec = tip && cloneOf(g.material);
      if (!tip || !spec) {
        bad.push(`crank ${theta}: ${g.mesh} (${g.material}/${g.type}) is drawn with something that is not a PBR metal and is not exempt - the only exempt parts are ${litBy} lighting the meshes named plug-cyl<N>-flash`);
        continue;
      }
      const cyl = Number(tip[1]);
      if (!mm.cyls.includes(cyl)) {
        bad.push(`crank ${theta}: the glow mesh ${g.mesh} names cylinder ${cyl}, which this engine does not publish (${mm.cyls.join(', ')})`);
        continue;
      }
      if (spec.cyl !== cyl) {
        bad.push(`crank ${theta}: ${g.mesh} is lit by ${g.material}, a glow cloned for cylinder ${spec.cyl} - one plug's flash would drive another plug's opacity`);
        continue;
      }
      const f = mm.glowFamilies[spec.family];
      if (!f) {
        bad.push(`crank ${theta}: ${g.mesh} is lit by ${g.material}, not a per-cylinder clone of a family the app publishes as a glow (${families.join(', ') || 'none'})`);
        continue;
      }
      if (!f.additive) {
        bad.push(`crank ${theta}: ${g.mesh} is lit by the clone ${g.material} of the family ${spec.family}, which the app publishes with blending ${f.type} that is not additive - light has to add to the picture, not replace it`);
        continue;
      }
      if (!(g.additive && g.transparent && g.depthWriteOff))
        bad.push(`crank ${theta}: ${g.mesh} carries the glow clone ${g.material} but does not behave like light (additive=${g.additive}, transparent=${g.transparent}, depthWrite off=${g.depthWriteOff}) - a glow that writes depth hides the parts behind it, which is what CUTAWAY and EXPLODED exist to show`);
      if (g.depthTest !== f.depthTest)
        bad.push(`crank ${theta}: ${g.mesh} answers the depth test ${g.depthTest} while the family it was cloned from (${spec.family}) publishes ${f.depthTest} - the tip stands on the spark gap inside its own nose and electrode, so the exemption has to reach the clone (issue #132)`);
    }
    for (const k of Object.keys(mm.types)) {
      if (k === 'MeshStandardMaterial' || k === 'MeshPhysicalMaterial') continue;
      if (k !== 'MeshBasicMaterial') {
        bad.push(`crank ${theta}: the material type ${k} is not a PBR metal/roughness model, and it is on ${mm.types[k]} meshes`);
        continue;
      }
      if (mm.types[k] !== mm.glow.length)
        bad.push(`crank ${theta}: ${mm.types[k]} meshes are drawn with MeshBasicMaterial while only ${mm.glow.length} of them are named plug tips - ${mm.types[k] - mm.glow.length} of them are a non-PBR surface, not light`);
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
      if (!(c.bigEndToCrankPinPlusOff < 1e-9))
        bad.push(`cyl ${c.cyl}: its rod's big end is ${c.bigEndToCrankPinPlusOff} cm off its crankpin at crank ${theta}`);
      if (Math.abs(c.rodSpan - m.spec.rodLength) > 1e-9)
        bad.push(`cyl ${c.cyl}: the distance between its rod's ends is ${c.rodSpan}, the published rod length is ${m.spec.rodLength} - a rod is a rigid part`);
      if (!(c.pistonGroupAlongError < 1e-9))
        bad.push(`cyl ${c.cyl}: its piston stands ${c.pistonGroupAlongError} cm from where timing.js puts the pin at crank ${theta}`);
      if (Math.abs(c.smallEndToPistonPinAuthority - Math.abs(c.bankOffset)) > 1e-9)
        bad.push(`cyl ${c.cyl}: its rod's small end is ${c.smallEndToPistonPinAuthority} cm from the piston-pin axis; the two cylinders on one crankpin sit side by side, so it must be exactly the ${Math.abs(c.bankOffset)} cm bank offset`);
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
  console.log(
    `PBR exemption at crank 0: ${mm.glow.length} of ${mm.meshCount} meshes are not metal/roughness PBR and each one is ` +
    `checked against the published plug tips - ${mm.glow.map((g) => `${g.mesh}=${g.material}(${g.type}, additive=${g.additive}, transparent=${g.transparent}, depthWrite off=${g.depthWriteOff}, depthTest=${g.depthTest})`).join(', ')} - ` +
    `cloned from the families the app publishes as glows: ${JSON.stringify(mm.glowFamilies)}`
  );
  console.log('material families: ' + mm.rows.map((r) => `${r.name} ${r.metalness}/${r.roughness} x${r.meshes}${r.maps ? ` maps ${r.canvasMaps}/${r.maps}` : ''}`).join(', '));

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
  const peak = runs.find((z) => z.theta === 265).m.valves.find((x) => x.cyl === 1 && x.valve === 'exhaust');
  if (Math.abs(peak.authority - 1.2) > 1e-9)
    bad.push(`cyl 1 exhaust at cycle ${peak.cycle} is ${peak.authority} cm off its seat; the published maxLift is 1.2 and this angle is the lobe nose`);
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
  const shots = {};
  await resetView();
  await evalJs('window.__v12.stop(); window.__v12.state.theta = 0; "ok"');
  await pin(0);
  shots.home = { ...(await shot('07-home.png')), pixels: await evalJs(`(${PIXELS})`) };

  await evalJs('window.__v12.cutaway(true); "ok"');
  await sleep(400);
  shots.cutaway = { ...(await shot('08-cutaway.png')), pixels: await evalJs(`(${PIXELS})`), theta: 0 };
  // Publish this crank 0 cutaway read as the picture the round trip has to come back to
  // (issue #85): a copy of just this read's samples, held in the page for the session.
  await evalJs('window.__pixelHome = window.__pixelRef.slice(); "ok"');
  if (shots.home.pixels.hash === shots.cutaway.pixels.hash)
    bad.push('CUTAWAY changed no pixel: the section is not visible in the picture');

  // The same section at the OPPOSITE dead centres: at crank 0 cylinder 1 is at top dead
  // centre and cylinder 4 at bottom dead centre; at crank 180 they swap. Two shots of the
  // same pose prove nothing (tmp/g7-run5.out produced one identical pixel hash for both,
  // because this shot was pinned at 0 like its neighbour), so it is pinned where the name
  // claims it is - and the pair is compared only after both pictures exist.
  await pin(180);
  shots.bdc = { ...(await shot('09-cutaway-tdc-bdc.png')), pixels: await evalJs(`(${PIXELS})`), theta: 180 };
  if (shots.cutaway.pixels.hash === shots.bdc.pixels.hash)
    bad.push('the two cutaway shots at crank 0 and crank 180 produced the same picture: the pistons did not travel to the opposite dead centres');

  // How far apart the two dead centres are IN THE PICTURE, measured sample to sample
  // against the crank 0 cutaway read that immediately preceded this one (PIXELS keeps
  // the previous read as its reference). Declared against tmp/g7-pair-probe.out, which
  // measured 1745 of 101626 sampled pixels differing (1.7171%), worst luminance delta
  // 232, mean delta 15.98 where a pixel moved at all: the floors sit under the
  // measurement and above the determinism ceiling of 0.5%, so the same pose stays under
  // it and the opposite dead centres must clear it.
  const pair = shots.bdc.pixels.diff;
  if (!pair) bad.push('the two cutaway pictures were never compared sample to sample');
  else pixelGate('cutaway pair at crank 0 vs crank 180', pair, PIXEL_FLOORS.cutawayPair);

  // Round trip: pin the FIRST pose again - the picture standing there must be the one this
  // session LEFT at crank 0, measured sample against sample against the held crank 0 read
  // (window.__pixelHome). Issue #85 replaced the old form, which compared the return
  // frame's distance to the crank 180 picture against the forward pair's with 0.5 points
  // of slack: by the triangle inequality |d(B,A0') - d(B,A0)| <= d(A0,A0'), that
  // projection could refuse a legitimate run over an excursion it could only bound, never
  // name, and it cannot SEE a return that stopped a few degrees off zero - such a frame
  // moves the distance to B by at most its distance to A0, the very quantity the law was
  // blind to. The distance back to the picture it left is now measured directly, and its
  // bound is PIXEL_FLOORS.roundTrip above.
  await pin(0);
  const back = await evalJs(`(${PIXELS})`);
  if (!back.homeDiff) bad.push('the trip back to crank 0 was never compared with the crank 0 picture it left: the held reference was not read');
  else pixelGate('round trip crank 0 -> 180 -> 0', back.homeDiff, PIXEL_FLOORS.roundTrip, null, {
    pctMax: 'the engine did not come back to the picture it left',
    maxDeltaMax: 'the worst luminance distance to the crank 0 picture it left changed across the round trip',
  });

  await evalJs('window.__v12.cutaway(false); "ok"');
  await sleep(300);

  // The dead-centre pair is chosen, not remembered: the gate takes the measured crowns
  // at crank 0 and picks the highest and the lowest. Those measurements were already
  // proven equal to timing.js above (pistonGroupAlongError < 1e-9 on every cylinder), so
  // the two it picks ARE the authority's top and bottom dead centre for this engine -
  // 1 and 10 on the V12, and crank 180 has to swap them by exactly one stroke.
  const stroke = runs[0].m.spec.stroke;
  const at0 = runs[0].m.chain;
  const at180 = runs.find((z) => z.theta === 180).m.chain;
  const top = at0.reduce((a, b) => (b.pistonAlongHi > a.pistonAlongHi ? b : a));
  const bottom = at0.reduce((a, b) => (b.pistonAlongHi < a.pistonAlongHi ? b : a));
  if (top.station === bottom.station)
    bad.push(`the gate picked cyl ${top.cyl} and cyl ${bottom.cyl} as opposite dead centres, but they share station ${top.station}`);
  const swap = [top.cyl, bottom.cyl].map((cyl) => {
    const a = at0.find((c) => c.cyl === cyl);
    const b = at180.find((c) => c.cyl === cyl);
    return { cyl, crown0: a.pistonAlongHi, crown180: b.pistonAlongHi, travel: +(a.pistonAlongHi - b.pistonAlongHi).toFixed(4) };
  });
  for (const sw of swap)
    if (Math.abs(Math.abs(sw.travel) - stroke) > 0.3)
      bad.push(`cyl ${sw.cyl}: its crown stands ${sw.crown0} cm up the bore at crank 0 and ${sw.crown180} cm at crank 180, a travel of ${sw.travel} cm where the published stroke is ${stroke} cm`);
  if (!(swap[0].travel > 0 && swap[1].travel < 0))
    bad.push(`cyl ${swap[0].cyl} moved ${swap[0].travel} cm and cyl ${swap[1].cyl} ${swap[1].travel} cm between crank 0 and crank 180: the two cylinders the gate picked are not at opposite dead centres`);
  console.log('dead centres at crank 0 vs 180: ' + swap.map((sw) => `cyl${sw.cyl} crown ${sw.crown0} -> ${sw.crown180} cm (travel ${sw.travel})`).join(', '));

  // determinism: the same pose twice must be the same picture, byte for byte in the
  // sampled pixels; a scene that jitters between frames is not driven by the crank
  const twice = await evalJs(`(${PIXELS})`);
  const thrice = await evalJs(`(${PIXELS})`);
  if (twice.tree !== thrice.tree)
    bad.push(`the rendered tree changed between two reads of the same pinned pose (${twice.tree} -> ${thrice.tree}): the assembly is not a function of the crank angle`);
  const px = thrice.diff;
  // Issue #43: the tree hash is the pose fact a record may carry. The pixel hashes and the
  // same-pose diff counts are rasteriser readings - the harness's own sibling-line evidence
  // publishes up to 120 of 101626 samples flipping between two renders of ONE pose
  // (tmp/v8-8f2-shots2.out) - so they live in the --detail stream.
  console.log(`determinism at one pose: tree ${twice.tree} == ${thrice.tree}`);
  if (process.argv.includes('--detail')) console.log(`detail determinism pixels ${twice.hash} vs ${thrice.hash}, sampled ${thrice.samples}: ${px ? px.differing + ' differing, worst luminance delta ' + px.maxDelta : 'no comparison'}`);
  if (!px) bad.push('the determinism measurement produced no pixel comparison');
  else {
    if (px.pct > 0.5)
      bad.push(`${px.differing} of ${px.of} sampled pixels (${px.pct}%) differ between two renders of the same pinned pose; the measured worst case on this build is 0.2125%`);
    if (px.maxDelta > 60)
      bad.push(`two renders of the same pinned pose differ by ${px.maxDelta} luminance at one pixel; the measured worst case on this build is 48`);
  }

  await evalJs('window.__v12.setRpm(1800); window.__v12.setSlowmo(1); window.__v12.start(); "ok"');
  await sleep(700);
  shots.running = { ...(await shot('10-running.png')), pixels: await evalJs(`(${PIXELS})`) };
  await evalJs('window.__v12.stop(); "ok"');

  await evalJs('window.__v12.explode(); "ok"');
  for (let i = 0; i < 160; i++) {
    await sleep(100);
    const vs = JSON.parse(await evalJs('JSON.stringify(window.__v12.viewState())'));
    if (1 - vs.fraction < 1e-6 && vs.moved > 0) break;
    if (i === 159) bad.push('EXPLODED VIEW never settled to the published 34.25 cm hoist');
  }
  await pin(0);
  shots.exploded = { ...(await shot('11-exploded.png')), pixels: await evalJs(`(${PIXELS})`) };
  const apart = JSON.parse(
    await evalJs(`JSON.stringify((() => {
      const v = window.__v12, THREE = v.THREE;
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
  if (shots.exploded.pixels.hash === shots.home.pixels.hash)
    bad.push('the separated assembly produced the same picture as the assembled one');
  console.log(`spread law: assembled ${home.join(' x ')} cm -> exploded ${apart.span.join(' x ')} cm, worst corner ndc ${apart.worstNdc}, ${apart.moved} members hoisted ${apart.engineZ} cm`);
  await evalJs('window.__v12.assemble(); window.__v12.settleView(); "ok"');
  await sleep(1500);

  await evalJs('window.__v12.inspect("piston-cyl1"); "ok"');
  await sleep(1200);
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
  await evalJs('window.__v12.clearInspect(); window.__v12.rig.reset(); "ok"');
  await sleep(1400);

  // ---- the spark: the drawn plug's flash has to put light on the picture (row A2-G3) --
  // test/plug.test.mjs measures the solid, the per-plug material and the burn window; this
  // is the claim about the rendered picture: a plug inside its burn window changes the
  // frame AT the plug. The floor is derived from the colour the live app publishes for the
  // family, not from a remembered brightness: an additive MeshBasicMaterial at opacity 1
  // adds its colour luminance to the framebuffer, and the outermost fragments of a 0.4 cm
  // sphere are only partly covered, so the floor is 0.4 of that luminance. Measured peaks
  // over the 24 plug/view pairs of tmp/v12-153-probe-gatepath5.out: 118..226 against the
  // floor this formula gives (97 for the published 0xfff3c8).
  const glowLuminance = (hex) =>
    0.2126 * ((hex >> 16) & 255) + 0.7152 * ((hex >> 8) & 255) + 0.0722 * (hex & 255);
  const spark = {};
  for (const [view, open] of [
    ['assembled', ''],
    ['exploded', 'window.__v12.explode();'],
    ['cutaway', 'window.__v12.cutaway(true);'],
  ]) {
    await resetView();
    if (open) { await evalJs(open + ' "ok"'); await sleep(1800); await evalJs('window.__v12.settleView(); "ok"'); }
    // Pinned to a driving state, not to whatever the previous law left behind: the first
    // run of this law reached the spark block with the engine parked at rpm 0 and read
    // advance 20.51 (tmp/v12-158-shots-spark.out). The crank instants the law walks have
    // to be the same ones the suite publishes, so the clock is set before the pair is read.
    await evalJs('window.__v12.setRpm(1600); "ok"');
    await sleep(700);
    const r = await evalJs('(' + SPARKPIX + ')(' + JSON.stringify(view) + ')', { timeoutMs: 240000 });
    spark[view] = r;
    const glow = Math.round(glowLuminance(r.color) * 100) / 100;
    const floor = Math.round(glow * 40) / 100;
    const lit = r.tips.filter((q) => q.changed > 0);
    console.log(
      `spark ${view}: ${lit.length} of ${r.tips.length} plugs changed the frame at their own spark instant ` +
      `(${r.tips.map((q) => 'cyl' + q.cyl + '@' + q.theta).join(' ')}) on ${r.tips[0].buffer}, ` +
      `rpm ${r.rpm} throttle ${r.throttle} advance ${r.advance}, peak-delta floor ${floor} = 0.4 x the published ` +
      `glow colour 0x${r.color.toString(16).padStart(6, '0')} (${glow}), re-measured to at most ` +
      `${Math.max(...r.tips.map((q) => q.attempts))} attempts, noise control at most ` +
      `${Math.max(...r.tips.map((q) => q.noise))} px`
    );
    if (r.tips.length !== 12) bad.push(`${view}: the live tree offers ${r.tips.length} plug tips to measure the spark on, want 12`);
    for (const q of r.tips) {
      if (view === 'cutaway' && q.planeDistCm !== null && q.planeDistCm < 0) continue;
      if (!(q.changed > 0)) {
        bad.push(`${view}: cyl ${q.cyl} stands at its own spark instant (crank ${q.theta}) with its tip drawn and changes not one pixel of ${q.buffer} - the flash is not on the picture`);
        continue;
      }
      if (q.within !== q.changed)
        bad.push(`${view}: cyl ${q.cyl} moved ${q.changed - q.within} of its ${q.changed} changed pixels further than 12 px from its own projected tip - that frame pair is not this plug's light`);
      if (!(q.maxDelta >= floor))
        bad.push(`${view}: cyl ${q.cyl} peaks at ${q.maxDelta} luminance while the published additive glow is worth ${glow}, so the declared floor is ${floor}`);
      if (!(q.peakPx <= 3))
        bad.push(`${view}: cyl ${q.cyl} put its brightest change ${q.peakPx} px away from its own projected tip`);
    }
    if (view !== 'cutaway') continue;
    // The section census, printed rather than assumed: the picture claim in CUTAWAY only
    // exists for the plugs the published plane keeps.
    if (!r.plane) { bad.push('CUTAWAY rendered no clipping plane on any material, so the section cannot be measured at all'); continue; }
    const kept = r.tips.filter((q) => q.planeDistCm !== null && q.planeDistCm >= 0);
    console.log(
      `spark cutaway census: the plane the renderer clips with (${JSON.stringify(r.plane)}) keeps ${kept.length} of 12 plugs - ` +
      `${r.tips.map((q) => 'cyl' + q.cyl + ' ' + q.planeDistCm).join(', ')} - and the twelve tips draw with ` +
      `${[...new Set(r.tips.map((q) => q.material))].join(', ')}`
    );
    if (kept.length < 6)
      bad.push(
        `cutaway: the section plane the renderer clips with keeps ${kept.length} of 12 plugs, under the one ` +
        `bank (6) the azimuth window in src/engine/view.js cutawayWindow() exists to guarantee (issue #133)`
      );
  }

  // ---- the coolant network as live inspectable members (row A2-G3, issue #125) ----
  // The suite (test/coolant.test.mjs) measures the assembly a proxy tree builds; this
  // reads the LIVE page the inspector runs: every published leg must be a named member
  // of the app's own member map, standing in its published window (bank-local vertex
  // extents, not a world AABB), drawn with the single shared coolant material. A leg
  // that lost its mesh, its name, its role tag or its place in the casting fails here.
  await resetView();
  {
    const c = await evalJs(COOLCENSUS);
    const missing = c.rows.filter((r) => r.missing);
    const off = c.rows.filter((r) => !r.missing && !(r.worst <= 0.01));
    const wrongRole = c.rows.filter((r) => !r.missing && r.role !== 'role-ok');
    console.log(
      `coolant live census: ${c.published - missing.length} of ${c.published} published legs are live members, ` +
      `${c.liveCoolant} members named coolant-* in the app's member map; material ${c.shared} colour #${c.hex} ` +
      `transparent ${c.transparent}; worst bank-local window deviation ${Math.max(...c.rows.filter((r) => !r.missing).map((r) => r.worst)).toFixed(5)} cm`
    );
    if (c.published !== COOL_MEMBERS) bad.push(`the live page publishes ${c.published} coolant legs, the node side sees ${COOL_MEMBERS}: two networks`);
    if (missing.length) bad.push(`${missing.length} published coolant legs are NOT members of the live page: ${missing.map((r) => r.name).join(', ')}`);
    if (c.liveCoolant !== COOL_MEMBERS) bad.push(`the live member map holds ${c.liveCoolant} coolant-* members for ${COOL_MEMBERS} published legs`);
    if (wrongRole.length) bad.push(`${wrongRole.length} coolant members carry the wrong role tag: ${wrongRole.map((r) => `${r.name}=${r.role}`).join(', ')}`);
    if (off.length) bad.push(`${off.length} coolant members stand off their published window in the live page: ${off.map((r) => `${r.name} dev ${r.worst}`).join(', ')}`);
    if (!(c.shared === 'coolant' && c.hex === '2e7d8c' && c.transparent))
      bad.push(`the coolant material on the live page reads ${c.shared} #${c.hex} transparent ${c.transparent}, want the published coolant material`);
  }
  // the section law: with the cutaway open, the coolant materials carry the SAME clipping
  // plane the castings do - the water sections with the iron. The valley-side jacket sits
  // on the removed side of the published window (measured: hiding the unit changes 0
  // pixels of the cutaway, tmp/v12-308-teal-probe.out); what the cutaway proves is that
  // the passages are clipped by the one plane, never drawn over the section.
  {
    await evalJs('window.__v12.cutaway(true); "ok"');
    await sleep(1800);
    await evalJs('window.__v12.settleView(); "ok"');
    const sec = await evalJs(`(() => {
      const v = window.__v12;
      let root = null;
      v.scene.traverse((o) => { if (!root && o.isGroup && o.name === 'coolant') root = o; });
      if (!root) return { missing: true };
      let clipped = 0, meshes = 0; const names = new Set();
      root.traverse((o) => {
        if (!o.isMesh) return;
        meshes += 1;
        names.add(o.material.name);
        if ((o.material.clippingPlanes || []).length === 1) clipped += 1;
      });
      return { meshes, clipped, materials: [...names] };
    })()`);
    console.log(`coolant section census: ${sec.clipped} of ${sec.meshes} coolant solids carry the cutaway's one clipping plane, materials ${JSON.stringify(sec.materials)}`);
    if (sec.clipped !== sec.meshes) bad.push(`${sec.meshes - sec.clipped} coolant solids ignore the cutaway clipping plane: the water would draw over the section instead of through it`);
    await evalJs('window.__v12.cutaway(false); window.__v12.settleView(); "ok"');
  }

  for (const [name, s] of Object.entries(shots)) shotGate(name, s);

  // contact numbers measured here, printed so the thresholds above are auditable
  const last = runs[0].m.pairs.map((q) => (q.missing ? `${q.a}<->${q.b} MISSING` : `${q.gap}cm ${q.a}<->${q.b}`));
  console.log('contacts at crank 0: ' + last.join('  '));
  // Contact limits, issue #70 re-measure: every number below is the next 0.05 cm
  // step above the DRAWN-TRIANGLE gap measured at crank 0 (tmp/v12-70-shots.out),
  // not a sampling reading. The old vertex-set readings were higher everywhere -
  // headers 0.0743 against a measured 0 contact, bucket 0.4624 against 0, spring
  // 0.3816 against a true 0.1849 - and they moved with tessellation and even with
  // triangle order, which is what the poke in this slice's record shows. The rod
  // pair keeps its published-clearance law: the rod limit is not a remembered
  // 0.06, it is the published web clearance of a side-by-side pair, the
  // tightest engineered gap between rod and forging; the triangle reading of
  // 0.0407 sits inside that 0.13 as the geometry says it must.
  const rodWeb = runs[0].m.spec.rodWebClearance + 0.01;
  for (const [lim, pair] of [
    [rodWeb, 'rod-cyl1<->crank'], [rodWeb, 'rod-cyl5<->crank'],
    // the small end stands on the piston pin: measured 0 at crank 0; a rod that
    // left its pin opens far more than one step.
    [0.05, 'rod-cyl1<->piston-cyl1'], [0.05, 'rod-cyl4<->piston-cyl4'],
    [0.05, 'headers-L<->head-L'], [0.05, 'headers-R<->head-R'],
    [0.05, 'intake-L<->head-L'], [0.05, 'intake-R<->head-R'],
    // The bucket pair is an engagement check: by timing/valvetrain law the face
    // centre rides the cam tangent plane, and the triangle measurement confirms
    // the face is in contact at crank 0 (tmp/v12-70-shots.out prints 0 cm).
    // A follower that actually left its cam opens a full gap - the base circle
    // alone stands 1.6 cm off the axis - so the 0.05 step above contact bites.
    [0.05, 'bucket-cyl1-exhaust<->cam-L-exhaust'], [0.05, 'bucket-cyl4-intake<->cam-R-intake'],
    // The spring wire stands off its bucket by real, engineered air: measured
    // 0.1849 cm, the wire helix against the shim corner, not a sampling reading.
    [0.2, 'spring-cyl1-intake<->bucket-cyl1-intake'],
    [0.05, 'cam-cover-L-intake<->head-L'], [0.05, 'cam-cover-R-exhaust<->head-R'],
    [0.05, 'gasket-L<->head-L'], [0.05, 'gasket-R<->head-R'],
  ]) {
    const q = runs[0].m.pairs.find((z) => `${z.a}<->${z.b}` === pair);
    if (q && !q.missing && !(q.gap <= lim)) bad.push(`${pair} are ${q.gap} cm apart, the declared contact limit is ${lim} cm`);
  }

  const u0 = runs[0].m.union;
  console.log(`assembled union at crank 0: ${u0.min.join(',')} .. ${u0.max.join(',')}`);
  console.log(`chain at crank 0: cyl1 big-end error ${runs[0].m.chain[0].bigEndToCrankPinPlusOff}, rod span ${runs[0].m.chain[0].rodSpan}, piston along ${runs[0].m.chain[0].pistonAlong} in liner ${runs[0].m.chain[0].linerAlong}, radial ${runs[0].m.chain[0].pistonRadial} against hole ${runs[0].m.chain[0].linerHoleRadius} (liner outer ${runs[0].m.chain[0].linerOuterRadius})`);
  console.log(`valves at crank 265: cyl1 exhaust authority ${runs.find((z) => z.theta === 265).m.valves[1].authority} spring ${runs.find((z) => z.theta === 265).m.valves[1].fromSpring}`);

  // A picture rendered by a page that logged an error is not a working simulation: the
  // harness (test/support/browser.mjs) collects every console.error, page exception, CDP
  // log entry of level error and target crash, and this gate reads them into a law too.
  // Issue #43: the GL driver prints a per-process handle ([.WebGL-0x...]) into otherwise
  // identical warning text, so the recorded form normalizes it before the line is printed.
  if (warnings.length) console.log(`warnings: ${warnings.length} (${warnings.map(normalizeWarning).slice(0, 3).join(' | ')})`);
  console.log(`console/CDP errors: ${errors.length}${errors.length ? '\n  ' + errors.join('\n  ') : ''}`);
  if (errors.length) bad.push(`${errors.length} console/CDP error(s) while the gate rendered its pictures`);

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
});

// Rows P2-G3 ("screenshot evidence for the spark AND THE OHV VARIANT") and
// A2-G3 ("... in DOHC AND OHV"): the second build this gate boots, the v12
// form of v8's OHV pass (rows A1-G5 / P1-G6 there). `/?variant=ohv` opens
// the door src/engine/variant.js publishes; the census counts live member
// facts - the variant's drawn iron visible, the DOHC carrier family it
// replaces hidden, the shared poppet iron kept - and takes the two pictures
// the rows ask for. The law set first proved itself as test/variant.smoke.mjs
// (record v12-588-2n5-variantsmoke4); it lives here because the rows name
// THIS gate. The mistyped-address half stays in variant.smoke.mjs.
await withPage({ query: '?variant=ohv', minFrames: 6, watchdogMs: 600000 }, async ({ evalJs, capture, errors }) => {
  const ohvBad = [];
  const c = await evalJs(`(() => {
    const v = window.__v12;
    const on = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const members = v.view.members;
    const vis = (re) => { let n = 0; for (const [k, o] of members) if (re.test(k) && on(o)) n++; return n; };
    const off = (re) => { let n = 0; for (const [k, o] of members) if (re.test(k) && !on(o)) n++; return n; };
    const live = (re) => { let n = 0; for (const k of members.keys()) if (re.test(k)) n++; return n; };
    return {
      variant: v.variant(), rejected: v.variantRejected(),
      badge: (document.getElementById('badge') || {}).textContent || '',
      lifters: vis(/^lifter-cyl\\d+-(intake|exhaust)$/),
      pushrods: vis(/^pushrod-cyl\\d+-(intake|exhaust)$/),
      rockers: vis(/^rocker-cyl\\d+-(intake|exhaust)$/),
      covers: vis(/^rocker-cover-[LR]$/),
      oilWays: vis(/^oil-ohv-/),
      plugs: vis(/^plug-cyl\\d+$/),
      bucketsLive: live(/^bucket-cyl\\d+-(intake|exhaust)$/),
      bucketsHidden: off(/^bucket-cyl\\d+-(intake|exhaust)$/),
      camgroupsLive: live(/^cam-[LR]-(intake|exhaust)$/),
      camgroupsHidden: off(/^cam-[LR]-(intake|exhaust)$/),
      camCoversHidden: off(/^cam-cover-[LR]-(intake|exhaust)$/),
      valvesLive: vis(/^valve-cyl\\d+-(intake|exhaust)$/),
      springsLive: vis(/^spring-cyl\\d+-(intake|exhaust)$/),
    };
  })()`);
  const F = SPEC.variants.ohv.follower.counts;
  const valves = SPEC.cylinders.length * 2;
  const ohvExpect = (cond, why) => { if (!cond) ohvBad.push(why); };
  ohvExpect(c.variant === 'ohv', `the OHV page answered variant ${c.variant}, ohv owed`);
  ohvExpect(c.badge === `60 DEG V12 ${SPEC.variants.ohv.badgeWord} - MULE 01`,
    `the HUD header reads "${c.badge}" on an OHV build - the id plate must speak from the published badgeWord, not remember DOHC`);
  ohvExpect(c.rejected === null, `the OHV page rejected a published build: ${c.rejected}`);
  ohvExpect(c.lifters === F.lifters, `${c.lifters} visible lifters, ${F.lifters} published owed`);
  ohvExpect(c.pushrods === F.pushrods, `${c.pushrods} visible pushrods, ${F.pushrods} published owed`);
  ohvExpect(c.rockers === valves, `${c.rockers} visible rockers, ${valves} valves owed`);
  ohvExpect(c.covers === 2, `${c.covers} rocker covers, 2 banks owed`);
  ohvExpect(c.oilWays === 2 + 2 + 7 + 24, `${c.oilWays} live OHV oil ways, 2 galleries + 2 risers + 7 journal feeds + 24 lifter feeds owed`);
  ohvExpect(c.plugs === SPEC.cylinders.length, `${c.plugs} plug holders visible, ${SPEC.cylinders.length} owed`);
  ohvExpect(c.bucketsLive === c.bucketsHidden && c.bucketsLive === valves,
    `DOHC buckets: ${c.bucketsLive} in the map, ${c.bucketsHidden} hidden - all ${valves} must hide in the OHV build`);
  ohvExpect(c.camgroupsLive === c.camgroupsHidden && c.camgroupsLive === 4,
    `DOHC cam groups: ${c.camgroupsLive} in the map, ${c.camgroupsHidden} hidden - all 4 must hide in the OHV build`);
  ohvExpect(c.camCoversHidden === 4, `${c.camCoversHidden} cam covers hidden, 4 owed (the DOHC carrier's iron)`);
  ohvExpect(c.valvesLive === valves && c.springsLive === valves,
    `the shared poppet iron left the page: ${c.valvesLive} valves / ${c.springsLive} springs, ${valves} each owed`);
  // the ignition wiring reaches this build too: every cylinder put at its own
  // spark instant through the published caller must light its own tip.
  const lit = await evalJs(`(async () => {
    const v = window.__v12;
    const { sparkAngle } = await import('/src/engine/ignition.js');
    const advance = v.state.advance().total;
    let n = 0;
    for (const cy of v.SPEC.cylinders) {
      v.plugs.update(sparkAngle(cy, v.state.rpm, v.state.throttle), advance);
      const holder = v.plugs.plugs.find((p) => p.cyl === cy.num).group;
      let tip = null;
      holder.traverse((o) => { if (o.isMesh && o.userData.kind === 'spark glow') tip = tip || o; });
      if (tip && tip.material.opacity > 0.05 && holder.visible) n++;
    }
    v.plugs.update(v.state.theta, advance);
    return n;
  })()`);
  ohvExpect(lit === SPEC.cylinders.length, `${lit} OHV plug tips lit at their spark instants, ${SPEC.cylinders.length} owed`);
  ohvExpect(errors.length === 0, `${errors.length} console/CDP errors while the OHV page rendered`);
  writeFileSync(join(ROOT, 'shots', '20-ohv-census.json'), JSON.stringify({ ...c, lit }, null, 1));
  writeFileSync(join(ROOT, 'shots', '21-ohv-assembled.png'), await capture());
  await evalJs('window.__v12.explode()');
  await new Promise((r) => setTimeout(r, 700));
  writeFileSync(join(ROOT, 'shots', '22-ohv-exploded.png'), await capture());
  if (ohvBad.length) {
    console.log('\nOHV CENSUS INCOMPLETE:');
    for (const b of ohvBad) console.log('  ' + b);
    process.exitCode = 1;
    return;
  }
  console.log(`ohv census: ${c.lifters}/${c.pushrods} lifters/pushrods, ${c.rockers} rockers, ${c.covers} covers, ${c.oilWays} oil ways, ${c.plugs} plugs (${lit} tips lit at their spark instants); DOHC family hidden: ${c.bucketsHidden} buckets, ${c.camgroupsHidden} cam groups, ${c.camCoversHidden} cam covers; shared: ${c.valvesLive} valves, ${c.springsLive} springs; 2 pictures + census json written`);
});
