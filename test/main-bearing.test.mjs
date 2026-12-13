// issue #47 (v12 port): the main bearings are line-bored halves, not slid rings.
//
// GitHub issue #47 settled this on `v8` (slices 8V/8W, PRs #100/#101/#107): a closed
// 360 deg main shell cannot reach its journal along x - the crank's own webs, bosses,
// nose stub and flywheel flange stand inside the (2.75, 3.45) assembly annulus on both
// sides of every journal - so each shell is machined as two halves parted at the
// horizontal line-bore plane, and the upper half of an interior main gets a cast
// saddle because nothing stands over that bore today. This file ports those laws to
// the V12 geometry (7 mains at MAIN_CAPS_X, feeds walk in at az 180 in this tree's
// polar convention: azimuth from +Z toward +Y, so the horizontal parting plane is the
// "az 90" plane and the seat is centred at az 180), and adds ask 4: the neck's flat
// top at 3.3500 against the 3.4500 shell bore is a nominal support plane with the
// casting standing 0.1000 cm inside the bore (tmp/v12-47-room.out
// dfb55cf925668f978109f9846c940a70d54227242bbdb08f3a1051e9195d951e), so the seat is
// machined into the carrier iron as an arc at the published bore and published with a
// measured depth.
//
// Measured basis (same record): the drawn crank holds only its 2.7000 journals inside
// every shell band c +/- 0.85, and the first annulus iron that would stop a closed
// ring stands at column 37.00 nose-stub / 30.00 web-s27.5out (fore main), 24.50
// web-s27.5in / 19.00 web-s16.5out, 13.50 web-s16.5in / 8.00 web-s5.5out, 2.50
// web-s5.5in / -3.00 web-s-5.5out, -8.50 web-s-5.5in / -14.00 web-s-16.5out, -19.50
// web-s-16.5in / -25.00 web-s-27.5out, -30.50 web-s-27.5in / -37.50 flywheel-flange.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SPEC, MAIN_CAPS_X } from '../src/engine/spec.js';
import { oilModel } from '../src/engine/oil.js';
import { createBlock } from '../src/render/block.js';
import { createCranktrain } from '../src/render/cranktrain.js';
import { proxyMaterials } from './support/engine-triangles.mjs';
import { trisOf, raycast, ownTris } from './support/ray-triangles.mjs';

const SHELL = SPEC.oil.mainShell;
const SEAT = SPEC.block.mainSeat;
const SADDLE = SPEC.block.mainSaddle;
const SHELL_IN = SPEC.crank.mainRadius + SHELL.filmCm; // 2.75
const SHELL_OUT = SPEC.oil.mainShellR; //                3.45
const INTERIOR = MAIN_CAPS_X.slice(1, -1); // saddles and machined seats stand here
const DEG = Math.PI / 180;

const build = (() => {
  let cache = null;
  return () => {
    if (!cache) {
      const mats = proxyMaterials();
      const block = createBlock(mats);
      const crank = createCranktrain(mats).group.getObjectByName('crank');
      crank.updateMatrixWorld(true);
      block.updateMatrixWorld(true);
      const meshes = new Map();
      block.traverse((o) => o.isMesh && meshes.set(o.name, o));
      const ironMeshes = [];
      block.traverse((o) => {
        if (o.isMesh && ['castIronBlock', 'boreWall'].includes(o.material?.name)) ironMeshes.push(o);
      });
      cache = { block, meshes, crank, crankTris: trisOf(crank), iron: trisOf(ironMeshes) };
    }
    return cache;
  };
})();

const azOf = (v) => ((Math.atan2(v.y, v.z) / DEG) + 360) % 360;
const origin = (x) => new THREE.Vector3(x, 0, 0);
const dirOf = (az) => new THREE.Vector3(0, Math.sin(az * DEG), Math.cos(az * DEG));

// ---- L1: the published rows ----
test('the split and the seat are published numbers derived from the existing rows', () => {
  assert.ok(SHELL, 'SPEC.oil.mainShell: the film and wall of a main shell are published nowhere');
  assert.ok(Math.abs(SPEC.crank.mainRadius + SHELL.filmCm + SHELL.wallCm - SPEC.oil.mainShellR) < 1e-9,
    'SPEC.oil.mainShellR must be journal + film + wall from SPEC.oil.mainShell');
  assert.ok(SEAT, 'SPEC.block.mainSeat: the main seat is published nowhere');
  assert.equal(SEAT.boreCm, SPEC.oil.mainShellR, 'the seat bore is the shell outer diameter the carrier is line-bored at');
  assert.ok(SEAT.castTopCm < SEAT.boreCm, 'the casting stood under the bore line before the seat was machined');
  assert.equal(SEAT.interferenceCm, 0, 'after machining, the carrier stands interferenceCm inside the seat bore');
  assert.ok(Math.abs(SEAT.measuredDepthCm - (SEAT.boreCm - SEAT.castTopCm)) < 1e-9,
    'the seat depth is the measured drop from the unmachined casting face to the bore line');
  assert.equal(SEAT.splitPlaneAzDeg, 90, 'the line-bore plane is the horizontal z = 0 plane: az 90 in this tree');
  assert.ok(SEAT.partGapDeg > 0 && SEAT.partGapDeg < 180, 'the parting gap is an angular gap, not a saw cut');
  assert.ok(SADDLE, 'SPEC.block.mainSaddle: the upper-half carrier is published nowhere');
  assert.equal(SADDLE.housingWallCm, SPEC.cam.bearing.castWall, 'the saddle housing wall is the house bearing-wall thickness');
  assert.ok(SADDLE.ribOutR >= SPEC.block.crankcaseRadius + 0.5, 'a rib must reach into the crankcase drum wall, not stop in air');
  assert.ok(SADDLE.ribOutR <= SPEC.block.caseOuterRadius, 'a rib must stay inside the casting skin');
  const upper = { lo: SEAT.splitPlaneAzDeg + 180 + SEAT.partGapDeg / 2, hi: SEAT.splitPlaneAzDeg + 360 - SEAT.partGapDeg / 2 };
  for (const [lo, hi] of SADDLE.ribWindowsDeg) {
    const rel = (a) => ((a - upper.lo) % 360 + 360) % 360;
    assert.ok(rel(hi) <= upper.hi - upper.lo + 1e-9 && hi > lo,
      `rib window ${lo}..${hi} deg stands outside the upper half of the bore - a rib across the parting plane would machine the two halves of a split bearing into one ring (issue #47 ask 1)`);
  }
});

// ---- L2: the census of the split ----
test('every main shell is drawn as two halves and nothing spans the line-bore plane', () => {
  const { meshes } = build();
  const shells = [...meshes.keys()].filter((n) => /^main-shell-x/.test(n));
  for (const c of MAIN_CAPS_X) {
    assert.ok(shells.includes(`main-shell-x${c}+`), `main-shell-x${c}+: the upper half of station ${c} is not drawn`);
    assert.ok(shells.includes(`main-shell-x${c}-`), `main-shell-x${c}-: the lower half of station ${c} is not drawn`);
    assert.ok(!shells.includes(`main-shell-x${c}`), `main-shell-x${c}: a closed 360 deg ring stands at station ${c} - issue #47 Measured 1 refuses it (see the assembly-path law)`);
  }
  assert.equal(shells.length, MAIN_CAPS_X.length * 2, 'the shell family must be exactly the parted halves');
  const gap = SEAT.partGapDeg / 2;
  for (const name of shells) {
    const box = new THREE.Box3().setFromObject(meshes.get(name));
    const upper = name.endsWith('+');
    if (upper) assert.ok(box.min.z >= -1e-9, `${name} dips below the line-bore plane`);
    else assert.ok(box.max.z <= 1e-9, `${name} rises above the line-bore plane`);
    const pos = meshes.get(name).geometry.attributes.position;
    let lo = Infinity, hi = -Infinity;
    const v = new THREE.Vector3();
    if (upper) {
      // the upper half wraps az 0: fold az > 180 below 0 to measure its span across the seam
      for (let i = 0; i < pos.count; i++) {
        const a = azOf(v.fromBufferAttribute(pos, i));
        const f = a > 180 ? a - 360 : a;
        lo = Math.min(lo, f); hi = Math.max(hi, f);
      }
      assert.ok(Math.abs(lo - (-90 + gap)) < 1e-3 && Math.abs(hi - (90 - gap)) < 1e-3,
        `${name} spans ${lo.toFixed(3)}..${hi.toFixed(3)} deg, not the ${180 - SEAT.partGapDeg} deg upper half the parting gap leaves`);
    } else {
      for (let i = 0; i < pos.count; i++) {
        const a = azOf(v.fromBufferAttribute(pos, i));
        lo = Math.min(lo, a); hi = Math.max(hi, a);
      }
      assert.ok(Math.abs(lo - (90 + gap)) < 1e-3 && Math.abs(hi - (270 - gap)) < 1e-3,
        `${name} spans ${lo.toFixed(3)}..${hi.toFixed(3)} deg, not the ${180 - SEAT.partGapDeg} deg lower half the parting gap leaves`);
    }
  }
});

// ---- L3: why a closed ring is refused, and how a half arrives ----
test('assembly path: a closed ring is blocked on both sides of every journal, and each half arrives radially over a journal-only band', () => {
  const { crankTris } = build();
  const band = 0.85;
  const minR = (t) => {
    const P = [[t.a.y, t.a.z], [t.b.y, t.b.z], [t.c.y, t.c.z]];
    const sign = (p, q, r) => (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1]);
    const d1 = sign([0, 0], P[0], P[1]), d2 = sign([0, 0], P[1], P[2]), d3 = sign([0, 0], P[2], P[0]);
    if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) return 0;
    let rmin = Infinity;
    for (let i = 0; i < 3; i++) {
      const p = P[i], q = P[(i + 1) % 3];
      const ey = q[0] - p[0], ez = q[1] - p[1];
      const len2 = ey * ey + ez * ez || 1;
      const s = Math.max(0, Math.min(1, -(p[0] * ey + p[1] * ez) / len2));
      rmin = Math.min(rmin, Math.hypot(p[0] + s * ey, p[1] + s * ez));
    }
    return rmin;
  };
  const { meshes } = build();
  for (const c of MAIN_CAPS_X) {
    let bandMax = 0, bandMesh = '';
    let fore = null, aft = null;
    for (const t of crankTris) {
      const xs = Math.min(t.a.x, t.b.x, t.c.x), xe = Math.max(t.a.x, t.b.x, t.c.x);
      const rmax = Math.max(Math.hypot(t.a.y, t.a.z), Math.hypot(t.b.y, t.b.z), Math.hypot(t.c.y, t.c.z));
      const rmin = minR(t);
      if (xe > c - band + 1e-9 && xs < c + band - 1e-9) {
        if (rmax > bandMax) { bandMax = rmax; bandMesh = t.label; }
      }
      const blocks = rmin < SHELL_OUT - 1e-9 && rmax > SHELL_IN + 1e-9;
      if (blocks) {
        if (xs >= c + band - 1e-9 && (!fore || xs < fore.x)) fore = { x: xs, mesh: t.label };
        if (xe <= c - band + 1e-9 && (!aft || xe > aft.x)) aft = { x: xe, mesh: t.label };
      }
    }
    assert.ok(fore && aft,
      `station ${c}: the assembly annulus (${SHELL_IN}, ${SHELL_OUT}) is open to one crank end - a closed ring should be slid on there instead of parted`);
    assert.ok(bandMax <= SPEC.crank.mainRadius + 1e-6,
      `station ${c}: drawn crank iron ${bandMesh} at r ${bandMax.toFixed(4)} stands inside the shell band - a split half would not arrive radially either`);
    // the half's own bore opening clears the journal it arrives over: the inner face of
    // the drawn halves (facet closest approach, not vertex radius) vs the journal's own vertices
    const shellTris = ownTris(
      [...meshes.values()].filter((m) => new RegExp(`^main-shell-x${c}[+-]$`).test(m.name)).flatMap((m) => trisOf(m)),
      [`main-shell-x${c}+`, `main-shell-x${c}-`],
    );
    let openMin = Infinity;
    for (const t of shellTris) openMin = Math.min(openMin, minR(t));
    assert.ok(openMin >= SPEC.crank.mainRadius + 0.03,
      `station ${c}: the halves' bore opening reads r ${openMin.toFixed(4)} against the journal at r ${SPEC.crank.mainRadius} - the opening must clear the journal it drops over`);
  }
});

// ---- L4: the parting gap never interrupts an oil way ----
test('no published main feed stands in the parting gap, and the gap stays air at every main', () => {
  const gap = SEAT.partGapDeg / 2;
  const feeds = oilModel().mainFeeds;
  assert.equal(feeds.length, MAIN_CAPS_X.length, 'every main keeps its published feed');
  for (const r of feeds) {
    for (const [x, y, z] of r.path) {
      if (Math.hypot(y, z) < 1e-9) continue;
      const az = ((Math.atan2(y, z) / DEG) + 360) % 360;
      assert.ok(Math.abs(az - 90) > gap + 1 && Math.abs(az - 270) > gap + 1,
        `${r.id} walks at az ${az.toFixed(3)} - a feed standing in the ${SEAT.partGapDeg} deg parting gap would be halved across the line-bore plane (issue #47 ask 1)`);
    }
  }
  const { meshes } = build();
  const shellNames = [...meshes.keys()].filter((n) => /^main-shell-x|^main-saddle-x/.test(n));
  const shellTris = ownTris(trisOf([...shellNames.map((n) => meshes.get(n))].flat()), shellNames);
  for (const c of MAIN_CAPS_X) {
    for (const az of [90, 270]) {
      for (const dx of [-0.4, 0, 0.4]) {
        const hits = raycast(shellTris, origin(c + dx), dirOf(az), SHELL_IN - 0.1, SHELL_OUT + 0.1);
        assert.equal(hits.length, 0,
          `station ${c}: ${hits.length ? `${hits[0].label} at r ${hits[0].t.toFixed(3)}` : 'iron'} stands in the parting gap at az ${az} - the gap is the space the halves retreat to`);
      }
    }
  }
});

// ---- L5 (ask 4): the seat is machined and measured, not nominal ----
test('the main seat is machined at the published bore: no carrier iron inside it, a measured 0.1000 depth and a 27.66 deg seat arc', () => {
  const { iron } = build();
  const seatWindow = { lo: 180 - Math.acos(SEAT.castTopCm / SEAT.boreCm) / DEG, hi: 180 + Math.acos(SEAT.castTopCm / SEAT.boreCm) / DEG };
  for (const c of INTERIOR) {
    // (a) inside the seat window the carrier must not stand inside the bore at all
    for (let az = seatWindow.lo + 0.4; az <= seatWindow.hi - 0.4; az += 0.5) {
      for (let x = c - 0.7; x <= c + 0.7 + 1e-9; x += 0.35) {
        const hits = raycast(iron, origin(x), dirOf(az), 0.1, 12.5);
        assert.ok(!hits.length || hits[0].t >= SEAT.boreCm - 1e-3,
          `station ${c}: ${hits[0]?.label} iron reads r ${hits[0]?.t.toFixed(4)} at az ${az.toFixed(2)} - the carrier stands inside the ${SEAT.boreCm} seat bore`);
      }
    }
    // (b) the machined face is exactly the published bore: measured depth from the
    //     unmachined casting plane castTopCm down to the seat face is measuredDepthCm
    const hits = raycast(iron, origin(c), dirOf(180), 0.1, 12.5);
    assert.ok(hits.length, `station ${c}: nothing stands under the crank axis - no seat at all`);
    assert.ok(Math.abs(hits[0].t - SEAT.boreCm) < 2e-3,
      `station ${c}: the seat face reads r ${hits[0].t.toFixed(4)} against the published ${SEAT.boreCm} bore (${hits[0].label})`);
    const depth = hits[0].t - SEAT.castTopCm;
    assert.ok(Math.abs(depth - SEAT.measuredDepthCm) < 2e-3,
      `station ${c}: the measured seat depth is ${depth.toFixed(4)} cm, not the published ${SEAT.measuredDepthCm} cm`);
    // (c) the machined band's edge: the seat strip is bounded by radial end faces
    //     - triangles whose vertices all stand at one azimuth - at the crossing
    //     azimuths of the 3.4500 bore with the 3.3500 casting plane. Their measured
    //     separation IS the seat arc. (Hunting "reads exactly bore" rays cannot
    //     work: the old flat converges onto the bore line at the crossing.)
    const neckTris = ownTris(iron, `main-neck-x${c}`);
    const edges = new Map();
    for (const t of neckTris) {
      if (Math.min(t.a.x, t.b.x, t.c.x) < c - 0.81 || Math.max(t.a.x, t.b.x, t.c.x) > c + 0.81) continue;
      const as = [t.a, t.b, t.c].map(azOf);
      if (Math.max(...as) - Math.min(...as) > 1e-4) continue; // not a face through the bore axis
      const rs = [t.a, t.b, t.c].map((p) => Math.hypot(p.y, p.z));
      if (Math.min(...rs) < SEAT.boreCm - 1e-6 || Math.max(...rs) > SEAT.boreCm + 0.12) continue;
      const key = as.reduce((s, a) => s + a, 0) / 3;
      edges.set(key.toFixed(4), (edges.get(key.toFixed(4)) || 0) + 1);
    }
    const at = (ea) => [...edges.keys()].find((k) => Math.abs(Number(k) - ea) < 1e-3);
    const loE = at(seatWindow.lo);
    const hiE = at(seatWindow.hi);
    assert.ok(loE && hiE,
      `station ${c}: the machined band's radial end faces stand nowhere - drawn axis faces: ${[...edges.keys()].join(', ') || 'none'}`);
    const arc = Number(hiE) - Number(loE);
    const expectArc = (2 * Math.acos(SEAT.castTopCm / SEAT.boreCm)) / DEG;
    assert.ok(Math.abs(arc - expectArc) < 0.01,
      `station ${c}: the seat arc measures ${arc.toFixed(4)} deg against the published crossing ${expectArc.toFixed(4)} deg`);
  }
});

// ---- L6: the saddle carries the upper half ----
test('a cast saddle backs every interior main bore: seat-line housing across the upper half, ribs tied through open windows into the drum wall', () => {
  const { iron, crankTris } = build();
  for (const c of INTERIOR) assert.ok(build().meshes.has(`main-saddle-x${c}`), `main-saddle-x${c}: the upper half of station ${c} is held by nothing (issue #47 Measured 2)`);
  for (const c of INTERIOR) {
    for (let az = -89; az <= 89; az += 2) {
      for (const x of [c - 0.85, c, c + 0.85]) {
        const hits = raycast(iron, origin(x), dirOf(az), 0.1, 12.5);
        assert.ok(hits.length,
          `station ${c}: az ${az} x ${x.toFixed(2)} - nothing closes the upper half of the bore (issue #47 Measured 2: no cast iron stands over a central main bore)`);
        assert.ok(hits[0].t >= SEAT.boreCm - 1e-3,
          `station ${c}: ${hits[0].label} reads r ${hits[0].t.toFixed(4)} at az ${az} - carrier iron stands inside the seat bore above the parting plane`);
      }
    }
    for (const [lo, hi] of SADDLE.ribWindowsDeg) {
      for (let az = lo + 0.75; az <= hi - 0.75; az += 1.5) {
        for (const x of [c - 0.85, c, c + 0.85]) {
          // the rib's own path: nothing but drum wall between housing face and rib end
          const mid = raycast(iron, origin(x), dirOf(az), SEAT.boreCm + SADDLE.housingWallCm + 0.01, SPEC.block.crankcaseRadius - 0.01);
          assert.equal(mid.length, 0,
            `station ${c}: ${mid[0]?.label} at r ${mid[0]?.t.toFixed(3)} stands in rib window az ${az.toFixed(2)} - the rib would be cast into foreign iron, not tied to the wall`);
          const anchor = raycast(iron, origin(x), dirOf(az), SPEC.block.crankcaseRadius - 0.5, SADDLE.ribOutR - 0.05);
          assert.ok(anchor.length,
            `station ${c}: az ${az.toFixed(2)} x ${x.toFixed(2)} reaches the drum with no wall iron inside the rib's reach - a rib that touches nothing ties nothing`);
          const swing = raycast(crankTris, origin(x), dirOf(az), SEAT.boreCm + 0.01, 12.0);
          assert.equal(swing.length, 0,
            `station ${c}: drawn crank iron ${swing[0]?.label} at r ${swing[0]?.t.toFixed(3)} stands where the rib at az ${az.toFixed(2)} is cast`);
        }
      }
    }
  }
});
