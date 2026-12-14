// The exactness of the contact law the pixel gate measures its declared contact
// ceilings with (issue #70, test/support/tri-contact.mjs). The gate reads a pair
// through this module, so this file pins the module against an independent
// measurement of the same quantity: three.js' own Triangle.closestPointToPoint.
// The reference here is deliberately weaker than the module (vertex-to-face plus a
// dense edge sweep), which means it can only OVER-read the truth; every case below
// therefore asserts the module never claims MORE room than the reference sees.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ptTriDist2, triSetDistance, triShell, triTriDist2 } from './support/tri-contact.mjs';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lcg = (seed) => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

/** A list of triangles as a one-mesh shell, world-posed. */
const shell = (tris) => {
  const g = [];
  for (const t of tris) g.push(t[0].x, t[0].y, t[0].z, t[1].x, t[1].y, t[1].z, t[2].x, t[2].y, t[2].z);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g, 3));
  const mesh = new THREE.Mesh(geo, null);
  mesh.updateWorldMatrix(false, false);
  return triShell(mesh);
};

/** An independent, over-reading distance between two triangles. */
const refTriTri = (t1, t2) => {
  const foot = new THREE.Vector3();
  let best = Infinity;
  for (const [x, y] of [[t1, t2], [t2, t1]]) {
    const T = new THREE.Triangle(y[0], y[1], y[2]);
    for (const p of [x[0], x[1], x[2]]) {
      T.closestPointToPoint(p, foot);
      best = Math.min(best, p.distanceTo(foot));
    }
    for (const [u, v] of [[x[0], x[1]], [x[1], x[2]], [x[2], x[0]]])
      for (let k = 0; k <= 120; k++) {
        const p = u.clone().lerp(v, k / 120);
        T.closestPointToPoint(p, foot);
        best = Math.min(best, p.distanceTo(foot));
      }
  }
  return best;
};

const measure = (p1, p2) => triSetDistance(shell(p1), shell(p2)).d;

test('point-to-triangle distance is three.js own closest-point answer', () => {
  const rnd = lcg(99);
  const rr = () => rnd() * 6 - 3;
  const foot = new THREE.Vector3();
  let checked = 0;
  for (let k = 0; k < 3000; k++) {
    const a = V(rr(), rr(), rr()), b = V(rr(), rr(), rr()), c = V(rr(), rr(), rr());
    const nrm = b.clone().sub(a).cross(c.clone().sub(a));
    if (nrm.lengthSq() < 1e-8) continue;
    // every feature of the region gets points: over a vertex, along an edge, past
    // an edge, and inside the face at a hair's distance from the plane
    let p;
    switch (k % 5) {
      case 0: p = a.clone().addScaledVector(nrm, (rnd() - 0.5) * 2); break;
      case 1: p = b.clone().lerp(c, rnd()).addScaledVector(nrm, (rnd() - 0.5) * 2); break;
      case 2: p = a.clone().lerp(b, 1 + rnd()).addScaledVector(nrm, (rnd() - 0.5) * 0.01); break;
      case 3: p = b.clone().lerp(c, -rnd()).addScaledVector(nrm, (rnd() - 0.5) * 0.01); break;
      default: p = a.clone().lerp(b, rnd()).lerp(c, rnd()).addScaledVector(nrm, (rnd() - 0.5) * 0.002); break;
    }
    const tri = new THREE.Triangle(a, b, c);
    tri.closestPointToPoint(p, foot);
    const want = p.distanceTo(foot);
    const got = Math.sqrt(ptTriDist2(p.x, p.y, p.z, { a, b, c, nrm }));
    assert.ok(Math.abs(want - got) < 1e-9, `feature ${k}: ${got} vs three.js ${want}`);
    checked++;
  }
  assert.ok(checked > 2900, `only ${checked} non-degenerate triangles were measured`);
});

test('triangle-to-triangle distance never claims more room than the reference', () => {
  const cases = [
    [[V(0, 0, 0), V(4, 0, 0), V(0, 4, 0)], [V(1, 1, 1), V(5, 1, 1), V(1, 1, 5)]],
    [[V(0, 0, 0), V(4, 0, 0), V(0, 4, 0)], [V(1, 1, 0.25), V(5, 1, 0.25), V(1, 1, 4.25)]],
    [[V(-2, 0, 1), V(2, 0, 1), V(0, 4, 1)], [V(0, -2, -1), V(0, 2, -1), V(0, 0, 3)]],
    [[V(0, 0, 0), V(0.2, 0, 0), V(0, 0.2, 0)], [V(0, 1, 0), V(3, 1, 0), V(1.5, 1, 3)]],
  ];
  const rnd = lcg(7);
  for (let k = 0; k < 300; k++) {
    const t = () => [V(rnd() * 8 - 4, rnd() * 8 - 4, rnd() * 8 - 4), V(rnd() * 8 - 4, rnd() * 8 - 4, rnd() * 8 - 4), V(rnd() * 8 - 4, rnd() * 8 - 4, rnd() * 8 - 4)];
    const a = t();
    let b = t();
    if (k % 3 === 1) b = b.map((p) => V(p.x, p.y, p.z + 0.01)); // a hair of air
    if (k % 3 === 2) b = [V(b[0].x, b[0].y, -b[0].z), V(b[1].x, b[1].y, -b[1].z), V(b[2].x, b[2].y, -b[2].z)]; // crossing
    cases.push([a, b]);
  }
  let over = 0;
  for (const [p1, p2] of cases) {
    const got = measure([p1], [p2]);
    const want = refTriTri(p1, p2);
    if (got > want + 1e-4) over++;
    assert.ok(got <= want + 1e-4, `module ${got.toFixed(6)} exceeds reference ${want.toFixed(6)} on ${JSON.stringify(p1.map((p) => p.toArray()))}`);
  }
  assert.equal(over, 0);
});

test('crossing and touching triangles read zero', () => {
  const cross = measure([[V(-1, -1, 0), V(1, -1, 0), V(0, 1, 0)]], [[V(0, 0, -1), V(2, 0, 1), V(0, 2, 1)]]);
  assert.equal(cross, 0, 'an edge passing through a face is a contact, not a gap');
  const touch = measure([[V(0, 0, 0), V(4, 0, 0), V(0, 4, 0)]], [[V(1, 1, 0), V(3, 1, 0), V(1, 3, 0)]]);
  assert.equal(touch, 0, 'a coplanar triangle inside another is a contact');
});

test('a mesh of many triangles finds the pair that wins, not the first candidate', () => {
  // Regression: the grid walk dedups a candidate per WALKING triangle. A candidate
  // first compared against one walking triangle must still be compared against the
  // next one, or a closer pair hidden behind an already-seen candidate is lost and
  // the reading is too generous by the width of the winner.
  const patch = (z) => {
    const g = [];
    for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) g.push(i, j, z);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g, 3));
    geo.setIndex([0, 1, 3, 1, 4, 3, 1, 2, 4, 2, 5, 4, 3, 4, 6, 4, 7, 6, 4, 5, 7, 5, 8, 7]);
    const mesh = new THREE.Mesh(geo, null);
    mesh.updateWorldMatrix(false, false);
    return triShell(mesh);
  };
  for (const off of [0.001, 0.1849, 0.5, 2]) {
    const got = triSetDistance(patch(0), patch(off)).d;
    assert.ok(Math.abs(got - off) < 1e-6, `a 3x3 patch offset ${off} read ${got.toFixed(6)}`);
  }
});

test('a huge near-parallel face does not swallow the gap under it', () => {
  // The case a float32-baked rail cap produced: a face 43 cm across whose own normal
  // is near-parallel to a small flange 2 cm away. The flange's projection falls inside
  // the cap silhouette, so a hit test that clamps instead of rejecting reads contact.
  const cap = [V(-21.7, -22.309219360351562, 12.409723281860352), V(21.700000762939453, -22.309219360351562, 12.409723281860352),
    V(21.700000762939453, -23.829498291015625, 13.930004119873047)];
  const flange = [V(14.949999809265137, -23.86485328710454, 11.136931991215771), V(15.550000190734863, -25.45584335363286, 12.727922057744092),
    V(15.564432144165039, -25.339195633295947, 12.611273383732861)];
  for (const off of [0.002, 0.02, 0.2, 2]) {
    const d = (2.828427 - off * Math.SQRT2) / 2; // the flange plane sits this far under the cap plane
    const moved = flange.map((p) => V(p.x, p.y + d, p.z + d));
    const got = measure([moved], [cap]);
    assert.ok(Math.abs(got - off) < 1e-3, `offset ${off} read ${got.toFixed(5)}`);
    assert.ok(got <= refTriTri(moved, cap) + 1e-4);
  }
  const pierce = measure([[V(14.95, -22.0, 11.14), V(15.55, -26.0, 12.73), V(15.56, -24.0, 15.0)]], [cap]);
  assert.equal(pierce, 0, 'a triangle that really crosses the cap is a contact');
});

test('the law reads a face-interior contact a vertex sampling cannot see', () => {
  // Why the gate moved off vertex-to-vertex: two faces whose nearest approach is the
  // interior of both, held 0.01 cm apart. Every corner is 4 cm away, so a reading made
  // of vertices reports 4.0 for a joint that is touching.
  const a = [V(0, 0, 0), V(40, 0, 0), V(0, 40, 0)];
  const b = [V(13, 13, 0.01), V(14, 13, 0.01), V(13, 14, 0.01)];
  const vertex = (() => {
    let best = Infinity;
    for (const p of a) for (const q of b) best = Math.min(best, p.distanceTo(q));
    return best;
  })();
  const got = measure([a], [b]);
  assert.ok(Math.abs(got - 0.01) < 1e-9, `plane-to-plane read ${got}`);
  assert.ok(vertex > 18, `the vertex reading was ${vertex}, it must not be able to see this contact`);
});

test('a far candidate does not hide the near pair behind it', () => {
  // The class of error this law had once: a hashed candidate is compared once per
  // walking triangle, and a triangle whose BOUNDING BOX overlaps the candidate while
  // its surface is 4 cm away must not be allowed to spend the candidate for the next
  // walking triangle, whose surface really stands 0.15 cm off it.
  const walker = [
    [V(8, 8, 0.05), V(9, 8, 0.05), V(8.5, 9, 0.05)], // inside the target's box, far off its iron
    [V(2, 2, 0.15), V(3, 2, 0.15), V(2, 3, 0.15)], // the real neighbour
  ];
  const target = [
    [V(0, 0, 0), V(10, 0, 0), V(0, 10, 0)],
    [V(100, 0, 0), V(110, 0, 0), V(100, 10, 0)], // fillers: the target must be the larger shell
    [V(100, 20, 0), V(110, 20, 0), V(100, 30, 0)],
  ];
  const hit = triSetDistance(shell(walker), shell(target));
  // float32 attributes: 0.15 cm is stored 1.2e-8 off, so this is the tightest pin the
  // geometry can carry, and the bug this case catches misses by 4 cm, not by microns
  assert.ok(Math.abs(hit.d - 0.15) < 1e-6, `the pair read ${hit.d.toFixed(4)} instead of 0.15`);
});

test('the pair the search names reproduces the distance it reports', () => {
  const p1 = [V(0, 0, 0), V(4, 0, 0), V(0, 4, 0)];
  const p2 = [V(1, 1, 0.3), V(5, 1, 0.3), V(1, 5, 0.3)];
  const s1 = shell([p1]), s2 = shell([p2]);
  const hit = triSetDistance(s1, s2);
  assert.ok(Math.abs(hit.d - 0.3) < 1e-6, `the gap read ${hit.d}`);
  // triSetDistance walks the SMALLER shell against the larger, so i and j index them
  // in that order; the pair they name must reproduce the reported distance exactly.
  const [small, large] = s1.tris.length <= s2.tris.length ? [s1, s2] : [s2, s1];
  assert.ok(Math.abs(Math.sqrt(triTriDist2(small.tris[hit.i], large.tris[hit.j])) - hit.d) < 1e-12,
    `winner (${hit.i},${hit.j}) does not reproduce ${hit.d}`);
});
