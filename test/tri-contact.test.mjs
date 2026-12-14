// Triangle-contact unit (issue #70). Contract of test/support/tri-contact.mjs:
// - the gap between two drawn triangle sets is the TRUE surface minimum: exact for
//   the vertex-face, edge-edge and parallel-face feature cases, and 0 when two
//   triangles cross (edge-pierce test), so a contact limit reads plane-to-plane.
// - the reading is invariant to how a plane is tessellated: a grid-subdivided face
//   and a corner-only face of the same solid measure the same gap. This is the
//   defect of issue #70 written as a law: the vertex-set contact table measured
//   sampling density, and a pure tessellation change (v8 rib rebuild) opened a
//   declared 0.08 contact limit to 0.1375 with nothing moved.
// - the BVH sweep equals the naive O(n*m) sweep on the same triangle sets.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { triIndexOf, triGapIdx, triGapNaive, triContactGap } from './support/tri-contact.mjs';

/** A mesh from a triangle soup of [Vector3,Vector3,Vector3], positioned as given. */
function soupMesh(tris, name = 'soup') {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flatMap(([p, q, r]) => [p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z]), 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  m.name = name;
  return m;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const T = (a, b, c) => [V(...a), V(...b), V(...c)];

test('parallel faces read the plane distance, not the triangulation', () => {
  // 2 x 2 square at z=0 (corner-only, 2 tris) vs the same square subdivided 5x5 at z=1.3
  const flat = soupMesh([T([-1, -1, 0], [1, -1, 0], [1, 1, 0]), T([-1, -1, 0], [1, 1, 0], [-1, 1, 0])], 'flat');
  const gridTris = [];
  const N = 5, s = 2 / N;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const x = -1 + i * s, y = -1 + j * s;
      gridTris.push([V(x, y, 1.3), V(x + s, y, 1.3), V(x + s, y + s, 1.3)]);
      gridTris.push([V(x, y, 1.3), V(x + s, y + s, 1.3), V(x, y + s, 1.3)]);
    }
  const grid = soupMesh(gridTris, 'grid');
  flat.updateWorldMatrix(true, true);
  grid.updateWorldMatrix(true, true);
  const a = triContactGap(flat, grid);
  const b = triContactGap(grid, flat);
  // geometry positions are float32, so exact assertions carry that rounding
  assert.ok(Math.abs(a - 1.3) < 1e-5, `corner-only vs grid read ${a}, expected the plane distance 1.3`);
  assert.equal(a, b, 'the measurement must not depend on which side is queried');
});

test('vertex-to-face and edge-edge closest features', () => {
  // apex of A stands 0.7 over the interior of B
  const A = soupMesh([T([0, 0, 0.7], [2, 0, 2.7], [0, 2, 2.7])], 'apex');
  const B = soupMesh([T([-1, -1, 0], [1, -1, 0], [1, 1, 0]), T([-1, -1, 0], [1, 1, 0], [-1, 1, 0])], 'floor');
  assert.ok(Math.abs(triContactGap(A, B) - 0.7) < 1e-5, 'the apex vertex to the face interior must read 0.7');
  // two triangles whose nearest features are the interiors of one edge each:
  // E1 lies in z=0 with its long edge on the x-axis, E2 in z=0.4 with its long
  // edge on the y-axis; the closest points are the two edge interiors at (0,0,*).
  const E1 = soupMesh([T([-1, 0, 0], [1, 0, 0], [0, 1, 0])], 'edge-x');
  const E2 = soupMesh([T([0, -1, 0.4], [0, 1, 0.4], [1, 0, 0.4])], 'edge-y');
  assert.ok(Math.abs(triContactGap(E1, E2) - 0.4) < 1e-5, 'edge interior to edge interior must read 0.4');
});

test('crossing triangles read 0, and only the pierce test can see it', () => {
  // B pierces the horizontal quad A through its interior: no vertex of either is
  // near the other face and no edge-edge pair meets - the surface distance is 0.
  const A = soupMesh([T([-1, -1, 0], [1, -1, 0], [1, 1, 0]), T([-1, -1, 0], [1, 1, 0], [-1, 1, 0])], 'floor');
  const B = soupMesh([T([0, 0, -1], [1, 0, 2], [-1, 0, 2])], 'sail');
  assert.equal(triContactGap(A, B), 0, 'a triangle crossed by an edge is in contact');
});

test('touching and overlapping coplanar faces read 0', () => {
  const A = soupMesh([T([0, 0, 0], [1, 0, 0], [1, 1, 0]), T([0, 0, 0], [1, 1, 0], [0, 1, 0])], 'quad');
  const B = soupMesh([T([0.5, -0.5, 0], [0.5, 0.5, 0], [1.5, 0.5, 0]), T([0.5, -0.5, 0], [1.5, 0.5, 0], [1.5, -0.5, 0])], 'cross');
  assert.equal(triContactGap(A, B), 0, 'coplanar overlap is contact');
  const apart = soupMesh([T([3, 3, 0], [4, 3, 0], [4, 4, 0])], 'far');
  assert.ok(Math.abs(triContactGap(A, apart) - 2 * Math.SQRT2) < 1e-9, 'corner to corner diagonal must read exactly');
});

test('the BVH sweep equals the naive sweep on a seeded triangle field', () => {
  let s = 7;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const field = (n, cx) => {
    const tris = [];
    for (let i = 0; i < n; i++) {
      const p = () => V(cx + rnd() * 4 - 2, rnd() * 4 - 2, rnd() * 4 - 2);
      tris.push([p(), p(), p()]);
    }
    return soupMesh(tris, 'field');
  };
  const m1 = field(120, 0), m2 = field(140, 1.5);
  m1.updateWorldMatrix(true, true); m2.updateWorldMatrix(true, true);
  const i1 = triIndexOf(m1), i2 = triIndexOf(m2);
  assert.ok(Math.abs(triGapIdx(i1, i2) - triGapNaive(i1, i2)) < 1e-12, 'BVH pruning may drop candidates, never the truth');
});

test('grid vs corner-only box read the same gap against a plate (issue #70 law)', () => {
  // the poke of issue #70 in miniature: the same solid box once as a subdivided
  // box, once corner-only, standing at a known gap below a plate. The vertex-set
  // law put 0.0743 cm between parts that were touching; this law must not move.
  const subdivided = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2, 6, 6, 6), new THREE.MeshBasicMaterial());
  subdivided.position.set(0, 0, -1 - 0.45);
  const cornerOnly = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2, 1, 1, 1), new THREE.MeshBasicMaterial());
  cornerOnly.position.set(0, 0, -1 - 0.45);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 1, 3, 3, 1), new THREE.MeshBasicMaterial());
  plate.position.set(0.7, 0.3, 0.5);
  for (const m of [subdivided, cornerOnly, plate]) m.updateWorldMatrix(true, true);
  const a = triContactGap(subdivided, plate);
  const b = triContactGap(cornerOnly, plate);
  assert.ok(Math.abs(a - b) < 1e-9, `grid box read ${a}, corner-only box read ${b}: the gap moved with the tessellation`);
  assert.ok(Math.abs(a - 0.45) < 1e-9, `a box face under the plate at 0.45 must read 0.45, got ${a}`);
});
