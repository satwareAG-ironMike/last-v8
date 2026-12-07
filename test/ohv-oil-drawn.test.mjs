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

test('every drawn vertex stands on the published polyline at the published radius', () => {
  if (!createOhvOil) assert.ok(false, NO_RENDERER);
  const { group } = createOhvOil(proxyMaterials());
  const offenders = [];
  for (const r of OHV_WAYS) {
    const m = group.children.find((x) => x.name === r.id);
    const pos = m.geometry.getAttribute('position');
    let worst = 0;
    for (let i = 0; i < pos.count; i++) {
      const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      if (p.some((c) => !Number.isFinite(c))) { offenders.push(`${r.id}: a non-finite vertex`); break; }
      worst = Math.max(worst, Math.abs(distToPath(p, r.path) - r.drillR));
    }
    if (worst > 1e-4) offenders.push(`${r.id}: a vertex stands ${worst.toFixed(4)} cm off the ${r.drillR} cm tube of its own published polyline`);
    // the solid must reach every published endpoint and no further
    const bb = m.geometry.boundingBox ?? m.geometry.computeBoundingBox() ?? m.geometry.boundingBox;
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
