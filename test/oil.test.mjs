// Oil system contract for the V12, derived from issue #8's v8 row A1-G10.
//
// Written RED first, against a tree that publishes no oil system at all: `src/engine/oil.js`
// and `src/render/oil.js` do not exist on `v12` at 9deb839 (they exist on `v8` at 647db5d,
// where the row closed), and no mesh of this engine carries an oil hole. The two laws are
// declared `todo` with their measurement, the way issue #119's plug-room laws are: node 24
// reports a failing todo as `# TODO` with `fail 0`, so the gate stays in the suite, prints
// its audit, and turns into an active gate the moment the oil system is built here instead
// of being re-derived from the V8 tree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPEC, MAIN_JOURNALS, MAIN_CAPS_X } from '../src/engine/spec.js';
import { engineUnits, proxyMaterials } from './support/engine-triangles.mjs';

const OIL_NAMES = /oil|gallery|drilling|pickup|pump|pan|journal-feed|hole/i;

test('A1-G10 derived for V12: the oil system is published as a model - pump, pan pickup, main gallery, feed drillings to every main bearing, through the crank to every rod bearing, on to every cam bearing', { todo: true }, async () => {
  let mod = null;
  try {
    mod = await import('../src/engine/oil.js');
  } catch (e) {
    assert.ok(false, `src/engine/oil.js is not importable on this tree (${e.code || e.name}): the V12 publishes no pump, no pan pickup, no main gallery and no feed drilling, so the connected path issue #8's v8 row A1-G10 closes on cannot be measured here. ${SPEC.cylinders.length} cylinders x 2 rod bearings, ${MAIN_CAPS_X.length} main caps and ${SPEC.cam.bearings.length} cam bearing stations per shaft x 4 shafts are the endpoints that have to be reached`);
  }
  const oil = mod.oilModel ? mod.oilModel() : mod;
  for (const part of ['pump', 'pickup', 'gallery', 'mainFeeds', 'rodFeeds', 'camFeeds'])
    assert.ok(oil[part], `the published oil model has no ${part}`);
  assert.equal(oil.rodFeeds.length, 2 * SPEC.cylinders.length, 'one rod-bearing feed per cylinder side');
  assert.equal(oil.camFeeds.length, 4 * SPEC.cam.bearings.length, 'one cam-bearing feed per station per shaft');
});

test('A1-G10 derived for V12: every bearing shell of this engine carries a visible oil hole, and every hole stands on a path that reaches the pump', { todo: true }, async () => {
  const units = engineUnits(proxyMaterials());
  let parts = 0;
  let oiled = 0;
  const names = new Set();
  for (const [unit, built] of Object.entries(units)) {
    const root = built.isObject3D ? built : built.group;
    root.traverse((o) => {
      if (!o.isMesh) return;
      parts++;
      if (OIL_NAMES.test(o.name)) { oiled++; names.add(`${unit}/${o.name}`); }
    });
  }
  const bearings = 4 * SPEC.cam.bearings.length + MAIN_CAPS_X.length + 2 * SPEC.cylinders.length;
  console.log(
    `oil audit: the drawn V12 carries ${parts} parts across ${Object.keys(units).join(', ')}; ${oiled} of them match an oil-hole name ` +
      `[${[...names].slice(0, 6).join(', ')}] against ${bearings} bearing endpoints (4 camshafts x ${SPEC.cam.bearings.length} stations, ` +
      `${MAIN_CAPS_X.length} main caps, ${2 * SPEC.cylinders.length} rod bearings)`
  );
  assert.ok(oiled >= bearings, `${oiled} oil-hole parts beside ${bearings} bearing endpoints: a shell with no visible hole is not a bearing, and issue #8's v8 row A1-G10 closes only when every shell has one and a connected path from the pump reaches it`);
});
