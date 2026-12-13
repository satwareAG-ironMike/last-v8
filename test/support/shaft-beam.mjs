// Independent re-solve of the rocker-shaft beam for test/ohv-head.test.mjs (issue #74).
//
// src/engine/stiffness.js publishes the deflection of a shaft continuous over its
// bearing lands by the FORCE method (Mohr integral of unit-load moment diagrams). This
// file solves the same beam by the STIFFNESS method - cubic Hermite beam elements,
// each node carrying (w, w'), pinned at every published land, Cholesky on the reduced
// system - so the law can hold two derivations against each other instead of trusting
// one. They share no formula, no assembly and no integration rule.
//
// Measured agreement: tmp/74-beam.mjs -> tmp/v8-74-beam.out (output-sha256
// 0fc1832ff3f4e38443de3812ea1dbfad9cedbcc2e011979aa518560c71c8941f) compared both over the
// full 4x4 flexibility matrix of the four published shaft lines at 1.1e-10 worst relative, at
// 1.4e-10 with two bays' stations moved off mid-span, and at 5.9e-11 re-solving every
// published bay's own worst-cycle load vector - all of it on the 0.4500 section issue #74
// filed against. The isolated 11.0000 cm span under 122.2278 kgf reads 0.05024 cm there
// against the closed form's 0.05024 cm, the figure issue #74 filed as 0.0501. The gate in
// test/ohv-head.test.mjs re-runs this comparison at whatever section is published, so the
// agreement below is not a one-time measurement of a superseded radius.
import { SPEC } from '../../src/engine/spec.js';

/**
 * Deflection at each of `points` under point loads `loads` at the same stations, for a
 * prismatic beam pinned at every station of `supports`.
 */
export function shaftBeamDeflection({ supports, points, loads, EI, segments = 64 }) {
  return shaftBeam({ supports, points, EI, segments }).deflect(loads);
}

/** Flexibility matrix: entry [i][j] = deflection at points[i] per unit load at points[j]. */
export function shaftBeamFlexibility({ supports, points, EI, segments = 64 }) {
  return shaftBeam({ supports, points, EI, segments }).flexibility();
}

function shaftBeam({ supports, points, EI, segments }) {
  // Node grid that lands exactly on every land and every load station.
  const marks = [...new Set([...supports, ...points].map((x) => +x.toFixed(9)))].sort((a, b) => a - b);
  const total = marks.at(-1) - marks[0];
  const nodes = [];
  for (let i = 0; i < marks.length - 1; i++) {
    const n = Math.max(8, Math.round(((marks[i + 1] - marks[i]) / total) * segments * 4));
    for (let j = 0; j < n; j++) nodes.push(marks[i] + ((marks[i + 1] - marks[i]) * j) / n);
  }
  nodes.push(marks.at(-1));
  const N = nodes.length, half = 2 * N;
  const indexOf = (x) => {
    const i = nodes.findIndex((n) => Math.abs(n - x) < 1e-6);
    if (i < 0) throw new Error(`shaftBeam(): no node at x ${x}`);
    return i;
  };
  // Assemble the reduced stiffness matrix: every land pins w, rotations stay free.
  const K = new Float64Array(half * half);
  for (let e = 0; e < N - 1; e++) {
    const h = nodes[e + 1] - nodes[e], c = EI / h ** 3;
    const ke = [[12, 6 * h, -12, 6 * h], [6 * h, 4 * h * h, -6 * h, 2 * h * h],
      [-12, -6 * h, 12, -6 * h], [6 * h, 2 * h * h, -6 * h, 4 * h * h]];
    const dof = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3];
    for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) K[dof[p] * half + dof[q]] += ke[p][q] * c;
  }
  const pinned = new Set(supports.map(indexOf));
  const free = [];
  for (let i = 0; i < N; i++) for (let s = 0; s < 2; s++) if (!(pinned.has(i) && s === 0)) free.push(2 * i + s);
  const m = free.length;
  const A = new Float64Array(m * m);
  free.forEach((di, p) => free.forEach((dj, q) => { A[p * m + q] = K[di * half + dj]; }));
  const L = new Float64Array(m * m);
  for (let i = 0; i < m; i++) for (let j = 0; j <= i; j++) {
    let s = A[i * m + j];
    for (let p = 0; p < j; p++) s -= L[i * m + p] * L[j * m + p];
    if (i === j && !(s > 0)) throw new Error('shaftBeam(): the reduced stiffness is not positive definite');
    L[i * m + j] = i === j ? Math.sqrt(s) : s / L[j * m + j];
  }
  const solve = (full) => {
    const y = new Float64Array(m);
    for (let i = 0; i < m; i++) { let s = full[free[i]]; for (let p = 0; p < i; p++) s -= L[i * m + p] * y[p]; y[i] = s / L[i * m + i]; }
    const z = new Float64Array(m);
    for (let i = m - 1; i >= 0; i--) { let s = y[i]; for (let p = i + 1; p < m; p++) s -= L[p * m + i] * z[p]; z[i] = s / L[i * m + i]; }
    const u = new Float64Array(half);
    free.forEach((d, p) => { u[d] = z[p]; });
    return u;
  };
  const pn = points.map(indexOf);
  const run = (lds) => {
    const f = new Float64Array(half);
    pn.forEach((n, c) => { f[n * 2] = lds[c]; });
    return solve(f);
  };
  return {
    nodes,
    deflect: (lds) => { const u = run(lds); return pn.map((n) => u[n * 2]); },
    flexibility: () => points.map((_, c) => { const u = run(points.map((__, i) => (i === c ? 1 : 0))); return pn.map((n) => u[n * 2]); }),
  };
}

/**
 * The published section the beam is solved with: the turned shaft bored for its own oil
 * way. Read here from SPEC so the support file cannot be handed a typed second moment.
 */
export function publishedShaftEI(r = SPEC.variants.ohv.rocker.shaftR, boreR = SPEC.oil.feedDrillR, E) {
  const I = (Math.PI * (r ** 4 - boreR ** 4)) / 4;
  return { I, EI: E * I };
}
