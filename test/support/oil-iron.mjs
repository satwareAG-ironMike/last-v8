// The analytic casting map the oil ways are measured against (slice 2H, issue #125).
//
// Why not the drawn triangles: three probes signed a point against drawn mesh shells and
// all three were wrong on this casting. src/render/heads.js merges each cam column into ONE
// mesh (crossbar + two legs), so a point inside the crossbar sits inside two overlapping
// shells - ray parity calls it air, and nearest-face signing invents hosts outside a solid.
// A point on a coincident mating face (the end disc bore 4.6 against the pressed main bush
// OD 4.7) reads as the neighbour's air. Measured: tmp/oil-irutes placeholders ->
// tmp/v12-4d-columns.out reported 0 of 36 cam drillings clean while tmp/v12-4d-camways.out
// found iron 2..5 cm wide one row over, and tmp/v12-4e-routes2.out called the two outer main
// feeds 0.14/0.06 cm short although the iron is continuous.
//
// So each drawn casting solid is described ONCE here, from the published SPEC values the
// renderer itself uses, the union is tested exactly, and warrant() proves the map against the
// drawn tree: every analytic solid's world bbox against that mesh's own Box3.
import * as THREE from 'three';
import {
  SPEC, MAIN_CAPS_X, STATIONS, DECK_END_X, OD, ID, bankPoint, camAxisBank,
  supportColumn, mainCapLug, panFlangeHalfWidth, idHalfDepth,
} from '../../src/engine/spec.js';
import { bankFrame } from '../../src/render/parts.js';
import { bearingStack } from '../../src/engine/bearings.js';
import { engineUnits, proxyMaterials } from './engine-triangles.mjs';

const B = SPEC.block;
const H = SPEC.head;
const C = SPEC.cam;
const CR = SPEC.crank;
export const FACE = B.deckA + H.gasketT; // 24.25 head deck face
export const RAIL = H.railTopA; // 27.0 machined clamping plane
export const SHELL_OUT = CR.mainRadius + 0.05 + 0.7; // 3.45: the bore the block machines for a main shell
export const CAM_A = camAxisBank('L', 'intake')[0];
// The one published cam bearing wall set (src/engine/bearings.js): every radius of a
// cam bearing column in this map comes from it, so the map cannot drift from what
// src/render/heads.js draws.
export const ST = bearingStack();
export const TUNNEL_R = ST.tunnelR; // 2.10 machined cam tunnel line bore
export const CAST_OD = ST.castOdR; // 2.85 column outboard face
export const LINER_OD = B.boreShellRadius + B.linerWallCm; // 5.45 press-fit liner OD
const BAND = CR.sprocket.x0;
const EDGE = BAND - 0.05;
const WEB_TOP = CAM_A - 2.55; // heads.js: the cam column top
const PORT_TOP = CAM_A - 3.4; // heads.js: the port bulkhead top
const STAY_TOP = 30.0;
const CAP_TOP = CAM_A + 3.095; // heads.js: the machined cam cover bolt-on row (warrant() proves it against the drawn mesh)

const wp = (bank, a, o, x) => { const q = bankPoint(bank, a, o, x); return [q.x, q.y, q.z]; };
const xClamp = (x0, x1) => [Math.max(x0, -BAND), Math.min(x1, BAND)];

// ---- bank frame inverse: world point -> bank-local (along, out, station x) ----
const TO_LOCAL = {};
for (const bank of ['L', 'R']) {
  const { m, right } = bankFrame(bank);
  const inv = m.clone().transpose();
  TO_LOCAL[bank] = (p) => {
    const v = new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(inv);
    return right ? { x: v.x, out: v.y, along: v.z } : { x: v.x, along: v.y, out: v.z };
  };
}

/** True when p's azimuth off (aC, oC) lies inside the arc psi0..psi1 (deg, 0 crown-ward). */
function inArc(dA, dO, psi0, psi1) {
  let a = (Math.atan2(dO, dA) * 180 / Math.PI + 360) % 360;
  const start = ((psi0 % 360) + 360) % 360, end = start + (psi1 - psi0);
  if (a < start) a += 360;
  return a <= end;
}

export const solids = [];
function box(label, x0, x1, y0, y1, z0, z1) {
  solids.push({ label, f: (p) => (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1 || p[2] < z0 || p[2] > z1) ? null
    : Math.min(p[0] - x0, x1 - p[0], p[1] - y0, y1 - p[1], p[2] - z0, z1 - p[2]),
  corners: [[x0, y0, z0], [x1, y1, z1]] });
}
function ringX(label, rOut, rIn, x0, x1) {
  solids.push({ label, f: (p) => { const r = Math.hypot(p[1], p[2]);
    return p[0] < x0 || p[0] > x1 || r < rIn || r > rOut ? null : Math.min(p[0] - x0, x1 - p[0], r - rIn, rOut - r); },
  corners: [[x0, rOut, 0], [x0, -rOut, 0], [x0, 0, rOut], [x0, 0, -rOut], [x1, rOut, 0], [x1, -rOut, 0], [x1, 0, rOut], [x1, 0, -rOut]] });
}
function boxBank(label, bank, a0, a1, o0, o1, x0, x1) {
  const lo = [o0, o1].sort((p, q) => p - q);
  const corners = [];
  for (const a of [a0, a1]) for (const o of lo) for (const x of [x0, x1]) corners.push(wp(bank, a, o, x));
  solids.push({ label, f: (p) => { const q = TO_LOCAL[bank](p);
    if (q.x < x0 || q.x > x1 || q.along < a0 || q.along > a1 || q.out < lo[0] || q.out > lo[1]) return null;
    return Math.min(q.x - x0, x1 - q.x, q.along - a0, a1 - q.along, q.out - lo[0], lo[1] - q.out); }, corners });
}
function ringLine(label, bank, aC, oC, rOut, rIn, x0, x1) {
  const corners = [];
  for (const ang of Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8)) {
    const da = Math.cos(ang) * rOut, dbo = Math.sin(ang) * rOut;
    for (const x of [x0, x1]) corners.push(wp(bank, aC + da, oC + dbo, x));
  }
  solids.push({ label, f: (p) => { const q = TO_LOCAL[bank](p);
    if (q.x < x0 || q.x > x1) return null;
    const r = Math.hypot(q.along - aC, q.out - oC);
    if (r < rIn || r > rOut) return null;
    return Math.min(q.x - x0, x1 - q.x, r - rIn, rOut - r); }, corners });
}
/**
 * An arc-limited ring about a bank cam axis line: the containment AND the corners are
 * the arc psi0..psi1 only, so half of a split tunnel is described as the half that is
 * drawn and warrant() compares it against that mesh's own box.
 */
function ringLineArc(label, bank, aC, oC, rOut, rIn, x0, x1, psi0, psi1) {
  const corners = [];
  for (let i = 0; i <= 12; i++) {
    const psi = (psi0 + (psi1 - psi0) * i / 12) * Math.PI / 180;
    for (const r of [rOut, rIn]) for (const x of [x0, x1])
      corners.push(wp(bank, aC + Math.cos(psi) * r, oC + Math.sin(psi) * r, x));
  }
  solids.push({ label, f: (p) => { const q = TO_LOCAL[bank](p);
    if (q.x < x0 || q.x > x1) return null;
    const dA = q.along - aC, dO = q.out - oC, r = Math.hypot(dA, dO);
    if (r < rIn || r > rOut || !inArc(dA, dO, psi0, psi1)) return null;
    return Math.min(q.x - x0, x1 - q.x, r - rIn, rOut - r); }, corners });
}


// ---- the block casting, as src/render/block.js draws it ----
const W_RAIL = panFlangeHalfWidth(B.panFlangeZ);
const LUG = mainCapLug();
ringX('crankcase', OD, ID, -DECK_END_X, DECK_END_X);
ringX('end-disc-fore', OD, B.mainBossR, DECK_END_X, DECK_END_X + B.slabFront);
ringX('end-disc-aft', OD, B.aftMainBossR, -DECK_END_X - B.slabRear, -DECK_END_X);
ringX('main-bush-fore', B.mainBossR + 0.1, SHELL_OUT - 0.05, MAIN_CAPS_X[0] - 1.1, MAIN_CAPS_X[0] + 1.1);
ringX('main-bush-aft', B.aftMainBossR + 0.1, SHELL_OUT - 0.05, MAIN_CAPS_X[6] - 1.1, MAIN_CAPS_X[6] + 1.1);
box('pan-rails', -DECK_END_X, DECK_END_X, -W_RAIL, W_RAIL, B.panRailZ, B.panFlangeZ);
for (const c of MAIN_CAPS_X.slice(1, -1)) box(`main-neck-x${c}`, c - 0.8, c + 0.8, -3.1, 3.1, LUG.zBottom, -SHELL_OUT + 0.1);
for (const bank of ['L', 'R']) {
  const col = supportColumn(bank);
  const aWeb = idHalfDepth(B.boreWallHalf);
  for (const s of STATIONS) {
    boxBank(`column-${bank}-${s}`, bank, col.along0, B.deckA, B.boreWallHalf, B.deckHalfWidth, s - 5.5, s + 5.5);
    boxBank(`web-${bank}-${s}`, bank, aWeb, B.deckA, -B.deckHalfWidth, -B.boreWallHalf, s - 5.5, s + 5.5);
  }
}

// ---- the head casting, as src/render/heads.js draws it ----
const MERGE_X = STATIONS.filter((_, i) => i % 2 === 1).map((s) => s + B.pitch / 2);
for (const bank of ['L', 'R']) {
  boxBank(`rail-${bank}-out`, bank, FACE, RAIL, H.gasketId, H.gasketOd, -DECK_END_X, DECK_END_X);
  boxBank(`rail-${bank}-in`, bank, FACE, RAIL, -H.gasketOd, -H.gasketId, -DECK_END_X, DECK_END_X);
  for (const s of STATIONS) {
    boxBank(`stay-${bank}-out-${s}`, bank, FACE, STAY_TOP, H.gasketId, H.gasketOd, s - 1.7, s + 1.7);
    boxBank(`stay-${bank}-in-${s}`, bank, FACE, STAY_TOP, -H.gasketOd, -H.gasketId, s - 1.7, s + 1.7);
  }
  boxBank(`chimney-${bank}-fore`, bank, FACE, PORT_TOP, -7.95, 7.95, DECK_END_X - 2.0, EDGE);
  boxBank(`chimney-${bank}-aft`, bank, FACE, PORT_TOP, -7.95, 7.95, -EDGE, -DECK_END_X + 2.0);
  for (const mx of MERGE_X) boxBank(`chimney-${bank}-m${mx}`, bank, FACE, PORT_TOP, 6.45, 7.95, mx - 2.0, mx + 2.0);
  for (const valve of ['intake', 'exhaust']) {
    const O = camAxisBank(bank, valve)[1];
    for (const bx of C.bearings) {
      const [x0, x1] = xClamp(bx - ST.tunnelHalf, bx + ST.tunnelHalf);
      boxBank(`bossweb-${bank}-${valve}-${bx}-bar`, bank, FACE, WEB_TOP, O - ST.tunnelHalf, O + ST.tunnelHalf, x0, x1);
      boxBank(`bossweb-${bank}-${valve}-${bx}-leg1`, bank, STAY_TOP, WEB_TOP, O + 0.6, O + 1.25, x0, x1);
      boxBank(`bossweb-${bank}-${valve}-${bx}-leg2`, bank, STAY_TOP, WEB_TOP, O - 1.25, O - 0.6, x0, x1);
      // The column is a split tunnel: a cradle half on the deck side of the plane
      // through the cam axis, a cap half on the crown side plus the machined cover
      // foot it is topped by. Two drawn meshes bore the one 2.10 line; the pair's
      // union is what a drilling sees, so each half is described at its own radii.
      // Each half is three axial bands: the running width at the tunnel line and an
      // endClamp band machined at the shell's inside face at each window end - the
      // axial shoulder a pressed shell locates against (SPEC.cam.bearing.endClamp).
      for (const [half, psi0, psi1] of [['cradle', 90, 270], ['cap', -90, 90]]) {
        const p = `${half}-${bank}-${valve}-${bx}`;
        ringLineArc(`${p}-ring`, bank, CAM_A, O, CAST_OD, TUNNEL_R, x0 + ST.endClamp - ST.clampFuse, x1 - ST.endClamp + ST.clampFuse, psi0, psi1);
        ringLineArc(`${p}-clampaft`, bank, CAM_A, O, CAST_OD, ST.clampFaceR, x0, x0 + ST.endClamp, psi0, psi1);
        ringLineArc(`${p}-clampfore`, bank, CAM_A, O, CAST_OD, ST.clampFaceR, x1 - ST.endClamp, x1, psi0, psi1);
        if (half === 'cap') boxBank(`${p}-foot`, bank, CAP_TOP - 0.95, CAP_TOP, O - 2.75, O + 2.75, x0, x1);
      }
      // The cap bolt tabs: fused into the column OD band (tabIn) and standing out to
      // tabR, one pair on each side of the bore and one on each side of the split
      // plane. They are iron a cam feed or a cam riser has to clear.
      for (const half of ['cap', 'cradle']) {
        const a0 = half === 'cap' ? CAM_A + ST.tabInset : CAM_A - (ST.tabInset + ST.tabH);
        const a1 = half === 'cap' ? CAM_A + ST.tabInset + ST.tabH : CAM_A - ST.tabInset;
        for (const [io, side] of [['o', 1], ['i', -1]])
          boxBank(`tab-${bank}-${valve}-${bx}-${half}-${io}`, bank, a0, a1,
            O + side * ST.tabIn, O + side * ST.tabR, bx - ST.tabHalf, bx + ST.tabHalf);
      }
    }
  }
}

// ---- hardware that is not casting iron: the volumes no drilling may be bored in ----
export const forbidden = [];
for (const c of MAIN_CAPS_X) forbidden.push({ label: `main-shell-x${c}`, ring: 'x', rIn: CR.mainRadius + 0.05, rOut: SHELL_OUT, x0: c - 0.85, x1: c + 0.85 });
for (const cyl of SPEC.cylinders)
  forbidden.push({ label: `liner-cyl${cyl.num}`, ring: 'line', bank: cyl.bank, rIn: B.boreRadius, rOut: LINER_OD, xc: B.stations[cyl.station], oC: 0, a0: B.boreStartA, a1: B.deckA });

for (const s of solids) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const c of s.corners) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], c[i]); max[i] = Math.max(max[i], c[i]); }
  s.bb = { min, max };
}
const CELL = 2.0;
const cells = new Map();
for (const s of solids) {
  for (let cx = Math.floor(s.bb.min[0] / CELL); cx <= Math.floor(s.bb.max[0] / CELL); cx++)
    for (let cy = Math.floor(s.bb.min[1] / CELL); cy <= Math.floor(s.bb.max[1] / CELL); cy++)
      for (let cz = Math.floor(s.bb.min[2] / CELL); cz <= Math.floor(s.bb.max[2] / CELL); cz++) {
        const k = `${cx},${cy},${cz}`;
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(s);
      }
}
const DIRS = [];
for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
  if (!dx && !dy && !dz) continue;
  const L = Math.hypot(dx, dy, dz);
  DIRS.push([dx / L, dy / L, dz / L]);
}
const near = (p) => cells.get(`${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)},${Math.floor(p[2] / CELL)}`) || [];
/** Every analytic solid holding p, with the wall to that solid's own face. */
export function hosts(p) {
  const out = [];
  for (const s of near(p)) { const w = s.f(p); if (w !== null) out.push([s.label, w]); }
  return out;
}
/**
 * Iron around p. `wall` is the least distance to a single host's own face - exact for a point
 * in one solid, deliberately too small where two drawn solids mate. `ball` is the radius of
 * the largest ball that stays inside the UNION, marched along 26 directions: what a bored
 * passage needs.
 */
export function iron(p) {
  const h = hosts(p);
  const wall = h.length ? Math.min(...h.map((x) => x[1])) : 0;
  const who = h.length ? h.sort((a, b) => b[1] - a[1])[0][0] : null;
  let ball = wall;
  if (h.length) {
    ball = Infinity;
    for (const d of DIRS) {
      let t = 0;
      while (t < 2.5 && near([p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t]).some((s) => s.f([p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t]) !== null)) t += 0.05;
      if (t < ball) ball = t;
    }
  }
  return { ball, wall, who, hosts: h.map((x) => x[0]) };
}
/** Distance from p to the nearest volume no drilling may be bored in. */
export function clearance(p, ring) {
  let best = Infinity, who = null;
  for (const v of forbidden) {
    if (ring && v.ring !== ring) continue;
    let dx, dr;
    if (v.ring === 'x') {
      dx = Math.max(v.x0 - p[0], p[0] - v.x1, 0);
      dr = Math.max(v.rIn - Math.hypot(p[1], p[2]), Math.hypot(p[1], p[2]) - v.rOut, 0);
    } else {
      const q = TO_LOCAL[v.bank](p);
      const radial = Math.hypot(q.out - v.oC, q.x - v.xc);
      dr = Math.max(v.rIn - radial, radial - v.rOut, 0);
      dx = Math.max(v.a0 - q.along, q.along - v.a1, 0);
    }
    const d = Math.hypot(dx, dr);
    if (d < best) { best = d; who = v.label; }
  }
  return { d: best, who };
}
/** The drawn tree's own boxes, keyed by mesh name. */
export function drawnBoxes() {
  const units = engineUnits(proxyMaterials());
  const drawn = new Map();
  for (const built of Object.values(units)) {
    const root = built.isObject3D ? built : built.group;
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry?.attributes?.position) return;
      const bb = new THREE.Box3();
      const pos = o.geometry.attributes.position;
      o.updateWorldMatrix(true, false);
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); bb.expandByPoint(v); }
      drawn.set(o.name, bb);
    });
  }
  return drawn;
}
/** Every analytic solid's world bbox against the drawn mesh of the same name. */
export function warrant(drawn = drawnBoxes()) {
  const merged = new Map();
  for (const s of solids) {
    const key = s.label.replace(/-(bar|leg1|leg2|ring|foot|clampfore|clampaft)$/, '');
    const cur = merged.get(key) || { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const c of s.corners) for (let i = 0; i < 3; i++) { cur.min[i] = Math.min(cur.min[i], c[i]); cur.max[i] = Math.max(cur.max[i], c[i]); }
    merged.set(key, cur);
  }
  let worst = 0;
  const missing = [], drift = [];
  for (const [label, a] of merged) {
    const d = drawn.get(label);
    if (!d) { missing.push(label); continue; }
    const delta = Math.max(
      Math.abs(d.min.x - a.min[0]), Math.abs(d.min.y - a.min[1]), Math.abs(d.min.z - a.min[2]),
      Math.abs(d.max.x - a.max[0]), Math.abs(d.max.y - a.max[1]), Math.abs(d.max.z - a.max[2]));
    if (delta > worst) worst = delta;
    if (delta > 0.35) drift.push(`${label} ${delta.toFixed(3)}`);
  }
  return { solids: solids.length, groups: merged.size, drawn: drawn.size, worst, missing, drift };
}
/** The bank-local <-> world conversion the published routes are written in. */
export const toWorld = wp;
export const toLocal = TO_LOCAL;
export const headConstants = {
  FACE, RAIL, CAM_A, WEB_TOP, PORT_TOP, STAY_TOP, CAP_TOP, TUNNEL_R, CAST_OD, SHELL_OUT, EDGE, BAND, ST,
};
