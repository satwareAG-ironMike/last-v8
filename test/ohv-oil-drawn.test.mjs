// 2N-4e (issue #8 items 2/5, V12 form): the OHV variant's drawn oil network.
//
// src/engine/oil.js publishes the variant's ways since 2N-4d (two wall
// galleries, two pan risers, seven journal feeds, twenty-four lifter feeds);
// this file's laws measure the DRAWN half: src/render/ohv-oil.js must draw
// every published route as exactly one named solid standing on the published
// polyline at the published radius, gathered into ONE group so src/main.js
// gates the variant with one visibility flag, and every way must reach the
// inspector with a human label naming its own drilling - the trap the 2H run
// recorded in test/view.test.mjs (a drawn way with no partLabel branch
// silently leaves the menu; viewControls drops it with no other law
// noticing). Counts are never typed here: every expected count is the live
// length of the published collection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { oilModel } from '../src/engine/oil.js';
import { partLabel } from '../src/engine/view.js';
import { proxyMaterials } from './support/engine-triangles.mjs';

const NO_RENDERER =
  'src/render/ohv-oil.js is not importable on this tree: the OHV variant publishes its wall galleries, risers and feeds in src/engine/oil.js (2N-4d) and nothing draws them, so the variant shows no oil iron at all';

const createOhvOil = await import('../src/render/ohv-oil.js')
  .then((m) => m.createOhvOil ?? null)
  .catch(() => null);

/** every OHV way the model publishes, live lengths, nothing typed. */
const net = oilModel();
const OHV_WAYS = [
  ...net.ohvGalleries, ...net.ohvRisers, ...net.ohvCamFeeds, ...net.ohvLifterFeeds,
];

/** distance from a point to a polyline (the tube axis of a drawn drilling). */
function distToPath(p, path) {
  let best = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1];
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / len2));
    const d = [p[0] - a[0] - t * ab[0], p[1] - a[1] - t * ab[1], p[2] - a[2] - t * ab[2]];
    best = Math.min(best, Math.hypot(d[0], d[1], d[2]));
  }
  return best;
}

test(`the OHV oil renderer draws exactly one solid per published way (${OHV_WAYS.length} ways, counted live)`, () => {
  if (!createOhvOil) assert.ok(false, NO_RENDERER);
  const { group } = createOhvOil(proxyMaterials());
  const drawn = group.children.filter((m) => m.isMesh);
  const want = OHV_WAYS.map((r) => r.id).sort();
  const got = drawn.map((m) => m.name).sort();
  assert.deepEqual(got, want, `the drawn group holds ${got.length} meshes, the model publishes ${want.length} ways (diff: ${got.filter((n, i) => n !== want[i]).slice(0, 4).join(', ')})`);
  const bad = [];
  for (const r of OHV_WAYS) {
    const m = drawn.find((x) => x.name === r.id);
    if (m.userData.drillR !== r.drillR) bad.push(`${r.id}: mesh drills ${m.userData.drillR}, route publishes ${r.drillR}`);
    if (m.userData.route !== r.kind) bad.push(`${r.id}: mesh kind ${m.userData.route}, route publishes ${r.kind}`);
    if (r.from && m.userData.from !== r.from) bad.push(`${r.id}: mesh fed from ${m.userData.from}, route says ${r.from}`);
  }
  assert.equal(bad.length, 0, `${bad.length} drawn solid(s) copied their numbers wrong:\n  ${bad.slice(0, 5).join('\n  ')}`);
});

test('every drawn vertex stands in the drilled volume of its published polyline, and the polyline stays drilled', () => {
  // Refinement of the RED clause (disclosed): an exact tube law on vertices is
  // physically wrong for the tree's open-drilled idiom - a ring of one leg
  // ends ON the axis of the next at an elbow, inside the drilled union, so
  // "vertex at exactly drillR from the path" fails at every honest junction.
  // What the drawing owes the model instead: no vertex outside the drilled
  // volume, every axis point drilled (a surface vertex stands near it), and
  // the solid reaches every published endpoint (bbox below).
  if (!createOhvOil) assert.ok(false, NO_RENDERER);
  const { group } = createOhvOil(proxyMaterials());
  const offenders = [];
  for (const r of OHV_WAYS) {
    const m = group.children.find((x) => x.name === r.id);
    const pos = m.geometry.getAttribute('position');
    const verts = [];
    for (let i = 0; i < pos.count; i++) {
      const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      if (p.some((c) => !Number.isFinite(c))) { offenders.push(`${r.id}: a non-finite vertex`); break; }
      verts.push(p);
      const d = distToPath(p, r.path);
      if (d > r.drillR + 1e-4) offenders.push(`${r.id}: a vertex stands ${d.toFixed(4)} cm off the axis, outside the ${r.drillR} cm drilling`);
    }
    // every axis point holds drilling: nearest vertex within a ring's reach
    // of the tube surface (rings stand every RING_CM, facets chord the rest)
    for (let leg = 0; leg + 1 < r.path.length; leg++) {
      const a = r.path[leg], b = r.path[leg + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const steps = Math.max(1, Math.round(len / 0.1));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const s = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
        let near = Infinity;
        for (const v of verts) near = Math.min(near, Math.hypot(v[0] - s[0], v[1] - s[1], v[2] - s[2]));
        if (near > r.drillR + 0.3) offenders.push(`${r.id}: an axis point (${s.map((c) => c.toFixed(2)).join(',')}) has no wall vertex nearer than ${near.toFixed(2)} cm - nothing there measures the ${r.drillR} cm drilling`);
      }
    }
    // the solid must reach every published endpoint and no further
    const bb = m.geometry.boundingBox ?? (m.geometry.computeBoundingBox(), m.geometry.boundingBox);
    for (const e of r.path) {
      if (bb.min.x > e[0] + 1e-4 || bb.max.x < e[0] - 1e-4 || bb.min.y > e[1] + 1e-4 || bb.max.y < e[1] - 1e-4
        || bb.min.z > e[2] + 1e-4 || bb.max.z < e[2] - 1e-4) offenders.push(`${r.id}: a published endpoint (${e.map((c) => c.toFixed(2)).join(',')}) lies outside the drawn solid`);
    }
  }
  assert.equal(offenders.length, 0, `${offenders.length} drawn solid(s) do not stand on their route:\n  ${offenders.slice(0, 5).join('\n  ')}`);
});

test('the variant gate is one group: all OHV oil solids sit under a single named group', () => {
  if (!createOhvOil) assert.ok(false, NO_RENDERER);
  const { group } = createOhvOil(proxyMaterials());
  assert.equal(group.name, 'oil-ohv', `the unit group is named "${group.name}", so src/main.js cannot gate it the way it gates oil/coolant/ohv-*`);
  assert.equal(group.children.length, OHV_WAYS.length, `the gate group holds ${group.children.length} children for ${OHV_WAYS.length} published ways: a nested group leaves members invisible to buildMembers`);
  assert.ok(group.children.every((m) => m.isMesh), 'the unit holds nested groups; buildMembers only sees one level under an assembly');
});

test(`every OHV way carries a human menu label naming its drilling (${OHV_WAYS.length} ids, counted live)`, () => {
  const bare = [];
  const noDrill = [];
  for (const r of OHV_WAYS) {
    const label = partLabel(r.id);
    if (label === r.id) { bare.push(r.id); continue; }
    if (!label.includes(String(r.drillR))) noDrill.push(`${r.id}: "${label}" does not name the ${r.drillR} cm drilling`);
  }
  assert.equal(bare.length, 0, `${bare.length} of ${OHV_WAYS.length} OHV oil ids have no partLabel branch - viewControls drops a member whose label is its own id, exactly the 2H flank-riser trap: ${bare.slice(0, 4).join(', ')}${bare.length > 4 ? ', ...' : ''}`);
  assert.equal(noDrill.length, 0, `${noDrill.length} label(s) do not name the published drilling:\n  ${noDrill.slice(0, 4).join('\n  ')}`);
});
