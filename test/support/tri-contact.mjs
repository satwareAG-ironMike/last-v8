// Drawn-triangle contact measurement (issue #70).
//
// The pixel gate's contact laws used to measure vertex-set to vertex-set with a
// per-mesh sampling stride (vertsOf(name, 900)), so every declared limit was a
// reading of how densely a surface happened to be sampled, not of the iron: a pure
// tessellation change (v8: filleted rib -> corner-only extrusion) opened a declared
// 0.08 gap to 0.1375 with nothing moved (issue #70). This module measures the
// minimum distance between the DRAWN TRIANGLES of two member trees, so a limit
// reads plane-to-plane and is invariant to how each plane was tessellated.
//
// Exactness per triangle pair: the closest feature pair of two triangles that do
// not cross is a vertex-face pair or an edge-edge pair, so the distance is the min
// of point-triangle (both directions) and segment-segment distances. Two triangles
// that cross transversally are reported as 0 by an edge-pierce test (an edge of one
// strictly pierces the interior of the other); coplanar overlap already reads 0
// through the vertex/edge features. So the reported gap is the true surface-to-
// surface gap: 0 exactly when the surfaces touch or cross.
//
// Scale: a BVH over one member's triangles (median split on the longest axis) with
// branch-and-bound pruning by the triangle-pair AABB gap; every triangle of the
// other member is queried, so the sweep is exact, not a sampling. Baked to world
// space through test/support/ray-triangles.mjs trisOf(), the same bake the ray
// laws use.
import { trisOf } from './ray-triangles.mjs';

const PIERCE_EPS = 1e-9;

const ptTriDist = (p, t) => {
  const ab = t.b.clone().sub(t.a), ac = t.c.clone().sub(t.a), ap = p.clone().sub(t.a);
  const d1 = ab.dot(ap), d2 = ac.dot(ap);
  if (d1 <= 0 && d2 <= 0) return p.distanceTo(t.a);
  const bp = p.clone().sub(t.b);
  const d3 = ab.dot(bp), d4 = ac.dot(bp);
  if (d3 >= 0 && d4 <= d3) return p.distanceTo(t.b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return p.distanceTo(t.a.clone().addScaledVector(ab, d1 / (d1 - d3)));
  const cp = p.clone().sub(t.c);
  const d5 = ab.dot(cp), d6 = ac.dot(cp);
  if (d6 >= 0 && d5 <= d6) return p.distanceTo(t.c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return p.distanceTo(t.a.clone().addScaledVector(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0)
    return p.distanceTo(t.b.clone().addScaledVector(t.c.clone().sub(t.b), (d4 - d3) / (d4 - d3 + (d5 - d6))));
  const denom = 1 / (va + vb + vc);
  return p.distanceTo(t.a.clone().addScaledVector(ab, vb * denom).addScaledVector(ac, vc * denom));
};

const segSegDist = (p1, q1, p2, q2) => {
  const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r);
  const EPS = 1e-12;
  if (a <= EPS && e <= EPS) return p1.distanceTo(p2);
  if (a <= EPS) { const s = Math.min(Math.max(f / e, 0), 1); return p1.distanceTo(p2.clone().addScaledVector(d2, s)); }
  const c = d1.dot(r);
  if (e <= EPS) { const s = Math.min(Math.max(-c / a, 0), 1); return p2.distanceTo(p1.clone().addScaledVector(d1, s)); }
  const b = d1.dot(d2), denom = a * e - b * b;
  let sc = 0;
  if (denom > EPS) sc = Math.min(Math.max((b * f - c * e) / denom, 0), 1);
  let tc = (b * sc + f) / e;
  if (tc < 0) { tc = 0; sc = Math.min(Math.max(-c / a, 0), 1); }
  else if (tc > 1) { tc = 1; sc = Math.min(Math.max((b - c) / a, 0), 1); }
  return p1.clone().addScaledVector(d1, sc).distanceTo(p2.clone().addScaledVector(d2, tc));
};

/** Strict interior test of a point on the triangle's plane, winding-agnostic. */
const insideTri = (p, t) => {
  const e1 = t.b.clone().sub(t.a).cross(p.clone().sub(t.a));
  if (e1.dot(t.nrm) < -PIERCE_EPS) return false;
  const e2 = t.c.clone().sub(t.b).cross(p.clone().sub(t.b));
  if (e2.dot(t.nrm) < -PIERCE_EPS) return false;
  const e3 = t.a.clone().sub(t.c).cross(p.clone().sub(t.c));
  return e3.dot(t.nrm) >= -PIERCE_EPS;
};

/** True when an edge of `a` strictly pierces the interior of `b`. */
const edgePierces = (a, b) => {
  const nb = b.nrm;
  const edges = [[a.a, a.b], [a.b, a.c], [a.c, a.a]];
  for (const [p, q] of edges) {
    const sp = nb.dot(p.clone().sub(b.a));
    const sq = nb.dot(q.clone().sub(b.a));
    if (sp > PIERCE_EPS !== sq > PIERCE_EPS && Math.abs(sp - sq) > PIERCE_EPS) {
      const t = sp / (sp - sq);
      if (t > 0 && t < 1 && insideTri(p.clone().lerp(q, t), b)) return true;
    }
  }
  return false;
};

/** Exact surface distance between two triangles (0 when they cross). */
const triTriDist = (ta, tb) => {
  if (edgePierces(ta, tb) || edgePierces(tb, ta)) return 0;
  let best = Infinity;
  for (const v of [ta.a, ta.b, ta.c]) best = Math.min(best, ptTriDist(v, tb));
  for (const v of [tb.a, tb.b, tb.c]) best = Math.min(best, ptTriDist(v, ta));
  const ea = [[ta.a, ta.b], [ta.b, ta.c], [ta.c, ta.a]];
  const eb = [[tb.a, tb.b], [tb.b, tb.c], [tb.c, tb.a]];
  for (const [p1, q1] of ea) for (const [p2, q2] of eb) best = Math.min(best, segSegDist(p1, q1, p2, q2));
  return best;
};

const wrapTri = (t) => {
  const mn = [
    Math.min(t.a.x, t.b.x, t.c.x), Math.min(t.a.y, t.b.y, t.c.y), Math.min(t.a.z, t.b.z, t.c.z)];
  const mx = [
    Math.max(t.a.x, t.b.x, t.c.x), Math.max(t.a.y, t.b.y, t.c.y), Math.max(t.a.z, t.b.z, t.c.z)];
  return { a: t.a, b: t.b, c: t.c, nrm: t.nrm, mn, mx, ct: [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2] };
};

const bbBbGap = (amn, amx, bmn, bmx) => {
  let d = 0;
  for (let ax = 0; ax < 3; ax++) {
    const g = Math.max(amn[ax] - bmx[ax], bmn[ax] - amx[ax]);
    if (g > 0) d += g * g;
  }
  return Math.sqrt(d);
};

const buildNode = (index, lo, hi) => {
  const { tris, order } = index;
  let mnx = Infinity, mny = Infinity, mnz = Infinity, mxx = -Infinity, mxy = -Infinity, mxz = -Infinity;
  for (let i = lo; i < hi; i++) {
    const t = tris[order[i]];
    if (t.mn[0] < mnx) mnx = t.mn[0];
    if (t.mn[1] < mny) mny = t.mn[1];
    if (t.mn[2] < mnz) mnz = t.mn[2];
    if (t.mx[0] > mxx) mxx = t.mx[0];
    if (t.mx[1] > mxy) mxy = t.mx[1];
    if (t.mx[2] > mxz) mxz = t.mx[2];
  }
  const node = { mn: [mnx, mny, mnz], mx: [mxx, mxy, mxz], l: null, r: null, lo, hi };
  if (hi - lo <= 8) return node;
  const ext = [mxx - mnx, mxy - mny, mxz - mnz];
  const ax = ext[0] >= ext[1] && ext[0] >= ext[2] ? 0 : ext[1] >= ext[2] ? 1 : 2;
  const s = order.slice(lo, hi).sort((p, q) => tris[p].ct[ax] - tris[q].ct[ax]);
  for (let i = 0; i < s.length; i++) order[lo + i] = s[i];
  const m = (lo + hi) >> 1;
  node.l = buildNode(index, lo, m);
  node.r = buildNode(index, m, hi);
  return node;
};

const queryNode = (index, node, t, best) => {
  if (bbBbGap(node.mn, node.mx, t.mn, t.mx) >= best[0]) return;
  if (node.l === null) {
    for (let i = node.lo; i < node.hi; i++) {
      const tb = index.tris[index.order[i]];
      if (bbBbGap(tb.mn, tb.mx, t.mn, t.mx) >= best[0]) continue;
      const d = triTriDist(t, tb);
      if (d < best[0]) best[0] = d;
      if (best[0] <= PIERCE_EPS) return;
    }
    return;
  }
  const dl = bbBbGap(node.l.mn, node.l.mx, t.mn, t.mx), dr = bbBbGap(node.r.mn, node.r.mx, t.mn, t.mx);
  if (dl < dr) { queryNode(index, node.l, t, best); queryNode(index, node.r, t, best); }
  else { queryNode(index, node.r, t, best); queryNode(index, node.l, t, best); }
};

/**
 * Index one member's world triangles for gap queries: the baked triangles plus a
 * BVH built lazily on first use, so a member that is the large side of five pairs
 * (a head casting against its flanges, gaskets and covers) pays one build.
 */
export function triIndexOf(roots) {
  const tris = trisOf(roots).map(wrapTri);
  return { tris, order: tris.map((_, i) => i), root: null };
}
const ensureTree = (index) => {
  if (index.root === null && index.tris.length) index.root = buildNode(index, 0, index.tris.length);
  return index.root;
};

/** Minimum surface gap between two indexed members (0 when they touch or cross). */
export function triGapIdx(indexA, indexB) {
  if (!indexA.tris.length || !indexB.tris.length) return Infinity;
  const [q, bv] = indexA.tris.length <= indexB.tris.length ? [indexA, indexB] : [indexB, indexA];
  const root = ensureTree(bv);
  const best = [Infinity];
  if (!root) {
    for (const ta of q.tris) for (const tb of bv.tris) best[0] = Math.min(best[0], triTriDist(ta, tb));
    return best[0];
  }
  for (const ta of q.tris) {
    queryNode(bv, root, ta, best);
    if (best[0] <= PIERCE_EPS) return 0;
  }
  return best[0];
}

/** One-call form for trees that are queried once: bake, index and measure. */
export function triContactGap(rootsA, rootsB) {
  return triGapIdx(triIndexOf(rootsA), triIndexOf(rootsB));
}

/** Reference O(n*m) sweep for the laws to pin the BVH against (small sets). */
export function triGapNaive(indexA, indexB) {
  let best = Infinity;
  for (const ta of indexA.tris) for (const tb of indexB.tris) best = Math.min(best, triTriDist(ta, tb));
  return best;
}
