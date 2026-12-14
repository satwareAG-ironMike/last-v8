// Triangle-set contact measurement (issue #70).
//
// The pixel gate used to measure a contact pair vertex-set to vertex-set with a
// per-mesh stride (vertsOf(name, 900)), so every declared contact limit read how
// densely a face happened to carry vertices, not the iron: a corner-only re-
// tessellation of the deck stay ribs - an ExtrudeGeometry outline stripped of its
// 0.25 cm edge pitch, not one coordinate moved - put the headers/head pairs over
// their limits (0.1375 cm against 0.08, tmp/v8-70-red-poke.out) while the drawn
// surface stayed the same planes.
//
// This module measures what the limits claim to gate: the minimum distance between
// the DRAWN TRIANGLES of two members. Triangles come from ray-triangles.mjs
// `trisOf`, the same baked-world collector the machined-void laws use; one member's
// AABBs are hashed into grid levels, and the set-to-set minimum is exact: a pair
// closer than the search radius always has AABBs within it, always lands in a
// queried cell of the level that radius picks, and is examined exactly.
import { trisOf } from './ray-triangles.mjs';

const LEVELS = [0.5, 4, 32]; // cm per cell; r picks the level with 2r <= 4 * cell
const R0 = 0.1; // first search radius; quadrupled until the answer settles under it
const R_MAX = 128; // beyond this, in a 60 cm engine, nothing is in contact anyway

/**
 * The hashed triangle shell of a mesh, group or list of them: `tris` are the
 * baked-world triangles of ray-triangles.mjs extended with their AABB `bb` slots,
 * and `grids` maps each level's cell key to the indices whose AABB overlaps that
 * cell (the overlap-hash of engine-triangles.mjs, so a triangle is findable from
 * every cell its AABB reaches at every level).
 */
export function triShell(roots) {
  const tris = trisOf(roots);
  const bb = new Float64Array(tris.length * 6);
  const grids = LEVELS.map(() => new Map());
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i];
    const o = i * 6;
    bb[o] = Math.min(t.a.x, t.b.x, t.c.x); bb[o + 1] = Math.max(t.a.x, t.b.x, t.c.x);
    bb[o + 2] = Math.min(t.a.y, t.b.y, t.c.y); bb[o + 3] = Math.max(t.a.y, t.b.y, t.c.y);
    bb[o + 4] = Math.min(t.a.z, t.b.z, t.c.z); bb[o + 5] = Math.max(t.a.z, t.b.z, t.c.z);
    for (let li = 0; li < LEVELS.length; li++) {
      const cell = LEVELS[li];
      const grid = grids[li];
      for (let cx = Math.floor(bb[o] / cell); cx <= Math.floor(bb[o + 1] / cell); cx++) {
        for (let cy = Math.floor(bb[o + 2] / cell); cy <= Math.floor(bb[o + 3] / cell); cy++) {
          for (let cz = Math.floor(bb[o + 4] / cell); cz <= Math.floor(bb[o + 5] / cell); cz++) {
            const k = cx + ',' + cy + ',' + cz;
            const list = grid.get(k);
            if (list) list.push(i); else grid.set(k, [i]);
          }
        }
      }
    }
  }
  return { tris, bb, grids };
}

/**
 * Exact squared distance from a point to a triangle's closed region. Projection
 * argument: split the offset into the plane normal and the plane. The in-plane
 * closest point of a convex triangle is the projection itself when the projection
 * lands inside (barycentric test on the two edge vectors) and otherwise lies on
 * one of the three edges, so the answer is normal distance^2 or the best squared
 * 3D point-to-edge distance - no region-table transcription to get wrong.
 */
export function ptTriDist2(px, py, pz, t) {
  const { a, b, c, nrm } = t;
  const nn = nrm.lengthSq(); // trisOf dropped degenerate triangles, so > 1e-12
  const vpx = px - a.x, vpy = py - a.y, vpz = pz - a.z;
  const dn = vpx * nrm.x + vpy * nrm.y + vpz * nrm.z;
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const acx = c.x - a.x, acy = c.y - a.y, acz = c.z - a.z;
  const d00 = abx * abx + aby * aby + abz * abz;
  const d01 = abx * acx + aby * acy + abz * acz;
  const d11 = acx * acx + acy * acy + acz * acz;
  const d02 = abx * vpx + aby * vpy + abz * vpz;
  const d12 = acx * vpx + acy * vpy + acz * vpz;
  const den = d00 * d11 - d01 * d01; // = nn by Lagrange
  const v = (d11 * d02 - d01 * d12) / den;
  const w = (d00 * d12 - d01 * d02) / den;
  if (v >= 0 && w >= 0 && v + w <= 1) return (dn * dn) / nn;
  let d = Infinity;
  for (const [u, q] of [[a, b], [b, c], [c, a]]) {
    const ex = q.x - u.x, ey = q.y - u.y, ez = q.z - u.z;
    const ee = ex * ex + ey * ey + ez * ez;
    let s = ee > 0 ? ((px - u.x) * ex + (py - u.y) * ey + (pz - u.z) * ez) / ee : 0;
    s = s < 0 ? 0 : s > 1 ? 1 : s;
    const qx = px - (u.x + s * ex), qy = py - (u.y + s * ey), qz = pz - (u.z + s * ez);
    d = Math.min(d, qx * qx + qy * qy + qz * qz);
  }
  return d;
}

/**
 * Exact squared distance between two segments (Ericson 5.1.9), degenerate
 * point/segment cases clamped, so an edge shared by both triangles reads 0.
 */
function segSegDist2(p, q, r, s) {
  const d1x = q.x - p.x, d1y = q.y - p.y, d1z = q.z - p.z;
  const d2x = s.x - r.x, d2y = s.y - r.y, d2z = s.z - r.z;
  const rx = p.x - r.x, ry = p.y - r.y, rz = p.z - r.z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  const clamp = (x) => Math.min(1, Math.max(0, x));
  let sc = 0, tc = 0;
  if (a <= 1e-12 && e <= 1e-12) return rx * rx + ry * ry + rz * rz;
  if (a <= 1e-12) {
    tc = clamp(f / e);
  } else {
    const g = d1x * rx + d1y * ry + d1z * rz;
    if (e <= 1e-12) {
      sc = clamp(-g / a);
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const den = a * e - b * b;
      sc = den !== 0 ? clamp((b * f - e * g) / den) : 0;
      tc = (b * sc + f) / e;
      if (tc < 0) { tc = 0; sc = clamp(-g / a); }
      else if (tc > 1) { tc = 1; sc = clamp((b - g) / a); }
      if (sc < 0) { sc = 0; tc = clamp(f / e); }
      else if (sc > 1) { sc = 1; tc = clamp((b + f) / e); }
    }
  }
  const cx = rx + sc * d1x - tc * d2x, cy = ry + sc * d1y - tc * d2y, cz = rz + sc * d1z - tc * d2z;
  return cx * cx + cy * cy + cz * cz;
}

/** True where segment p->q crosses the closed triangle t (both orders). */
function segHitsTri(p, q, t) {
  const n = t.nrm;
  const den = n.x * (q.x - p.x) + n.y * (q.y - p.y) + n.z * (q.z - p.z);
  if (Math.abs(den) < 1e-12) return false; // parallel: a coplanar overlap is an edge-edge or vertex-face hit
  const s = (n.x * (t.a.x - p.x) + n.y * (t.a.y - p.y) + n.z * (t.a.z - p.z)) / den;
  // the SEGMENT must reach the plane: an endpoint 2 cm off a huge near-parallel
  // face has its projection inside the silhouette and must NOT read as a hit
  if (s < -1e-9 || s > 1 + 1e-9) return false;
  const u = s < 0 ? 0 : s > 1 ? 1 : s;
  const x = p.x + u * (q.x - p.x), y = p.y + u * (q.y - p.y), z = p.z + u * (q.z - p.z);
  // x lies in t's plane by construction: it is on t exactly when its distance
  // to t is at float noise, which ptTriDist2 answers without a region table
  return ptTriDist2(x, y, z, t) <= 1e-24;
}

/**
 * Exact squared distance between two triangles: intersecting triangles read 0 (the
 * closest point is then interior to both, which no vertex or edge sees); otherwise
 * the closest feature pair of two convex polygons is vertex-to-face or edge-to-edge,
 * so the minimum of the six point-to-triangle distances and the nine edge-to-edge
 * distances IS the triangle distance.
 */
export function triTriDist2(t1, t2) {
  const e1 = [t1.a, t1.b, t1.b, t1.c, t1.c, t1.a];
  const e2 = [t2.a, t2.b, t2.b, t2.c, t2.c, t2.a];
  for (let i = 0; i < 6; i += 2) {
    if (segHitsTri(e1[i], e1[i + 1], t2) || segHitsTri(e2[i], e2[i + 1], t1)) return 0;
  }
  let d = Infinity;
  for (const v of [t1.a, t1.b, t1.c]) d = Math.min(d, ptTriDist2(v.x, v.y, v.z, t2));
  for (const v of [t2.a, t2.b, t2.c]) d = Math.min(d, ptTriDist2(v.x, v.y, v.z, t1));
  if (d > 0) {
    for (let i = 0; i < 6; i += 2) for (let j = 0; j < 6; j += 2) {
      d = Math.min(d, segSegDist2(e1[i], e1[i + 1], e2[j], e2[j + 1]));
      if (d === 0) return 0;
    }
  }
  return d;
}

function bbGap(bb, o, q) { // AABB distance between two boxes held in one flat array
  let dx = 0, dy = 0, dz = 0;
  if (bb[o + 1] < bb[q]) dx = bb[q] - bb[o + 1]; else if (bb[o] > bb[q + 1]) dx = bb[o] - bb[q + 1];
  if (bb[o + 3] < bb[q + 2]) dy = bb[q + 2] - bb[o + 3]; else if (bb[o + 2] > bb[q + 3]) dy = bb[o + 2] - bb[q + 3];
  if (bb[o + 5] < bb[q + 4]) dz = bb[q + 4] - bb[o + 5]; else if (bb[o + 4] > bb[q + 5]) dz = bb[o + 4] - bb[q + 5];
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Minimum distance between two triangle shells, exact for every gap the search
 * reaches: the smaller shell is walked, the larger one's grid is queried with the
 * walking triangle's AABB grown by the radius, and the radius quadruples until the
 * best answer lies under it - at which point any closer pair would have had AABBs
 * within the radius and was examined. The grid level follows the radius so a far
 * pair is scanned on coarse cells instead of millions of fine ones. Returns
 * { d, a, b }: the gap and the labels of the two triangles that realise it.
 */
export function triSetDistance(sa, sb) {
  const [small, large] = sa.tris.length <= sb.tris.length ? [sa, sb] : [sb, sa];
  const { tris, bb } = large;
  const sbb = small.bb;
  const seen = new Int32Array(tris.length);
  let stamp = 0;
  let best = Infinity, who = null;
  for (let r = R0; !(best <= r) && r <= R_MAX; r *= 4) {
    const li = LEVELS.findIndex((cell) => 2 * r <= 4 * cell);
    const lvl = li < 0 ? LEVELS.length - 1 : li;
    const cell = LEVELS[lvl];
    const grid = large.grids[lvl];
    for (let i = 0; i < small.tris.length; i++) {
      // one stamp per walking triangle: a hashed candidate may repeat across the
      // cells of THIS window, but a different walking triangle must still compare
      // against it - distance is a property of the PAIR, not of the candidate
      if (stamp > 2_000_000_000) { seen.fill(0); stamp = 1; }
      stamp++;
      const o = i * 6;
      const ax0 = sbb[o], ax1 = sbb[o + 1], ay0 = sbb[o + 2], ay1 = sbb[o + 3], az0 = sbb[o + 4], az1 = sbb[o + 5];
      for (let cx = Math.floor((ax0 - r) / cell); cx <= Math.floor((ax1 + r) / cell); cx++) {
        for (let cy = Math.floor((ay0 - r) / cell); cy <= Math.floor((ay1 + r) / cell); cy++) {
          for (let cz = Math.floor((az0 - r) / cell); cz <= Math.floor((az1 + r) / cell); cz++) {
            const list = grid.get(cx + ',' + cy + ',' + cz);
            if (!list) continue;
            for (const j of list) {
              if (seen[j] === stamp) continue;
              seen[j] = stamp;
              const q = j * 6;
              // AABB-to-AABB gap of the two RAW boxes: further apart than the
              // radius, or unable to beat the current best, this pair cannot win.
              let dx = 0, dy = 0, dz = 0;
              if (bb[q + 1] < ax0) dx = ax0 - bb[q + 1]; else if (bb[q] > ax1) dx = bb[q] - ax1;
              if (bb[q + 3] < ay0) dy = ay0 - bb[q + 3]; else if (bb[q + 2] > ay1) dy = bb[q + 2] - ay1;
              if (bb[q + 5] < az0) dz = az0 - bb[q + 5]; else if (bb[q + 4] > az1) dz = bb[q + 4] - az1;
              const bg = dx * dx + dy * dy + dz * dz;
              if (bg > r * r || bg >= best * best) continue;
              const d2 = triTriDist2(small.tris[i], tris[j]);
              if (d2 < best * best) {
                best = Math.sqrt(d2);
                who = [small.tris[i].label, tris[j].label, i, j];
              }
            }
          }
        }
      }
    }
  }
  return { d: best, a: who ? who[0] : null, b: who ? who[1] : null, i: who ? who[2] : -1, j: who ? who[3] : -1 };
}

/** Convenience: the plane-to-plane gap between two roots (mesh, group or list). */
export function triContact(rootsA, rootsB) {
  return triSetDistance(triShell(rootsA), triShell(rootsB));
}
