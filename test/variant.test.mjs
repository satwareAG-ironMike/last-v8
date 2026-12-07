// Slice 2N-5 (issue #8 item 2, the v12 form of v8 decision 2C): the page
// address is a door to a build. src/engine/variant.js is the authority the
// boot read goes through; the live half of this contract (the app actually
// swapping iron) is measured by test/variant.smoke.mjs on the real page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPEC } from '../src/engine/spec.js';
import { VARIANT_PARAM, variantEntry, variantFromSearch } from '../src/engine/variant.js';

test(`${'OHV-VARIANT'}: the parameter word is published and the default is the build this tree draws`, () => {
  assert.equal(VARIANT_PARAM, 'variant');
  const c = variantFromSearch('');
  assert.deepEqual(c, { id: 'dohc', source: 'default', rejected: null });
});

test(`${'OHV-VARIANT'}: a published id on the address is answered with that build, not the default`, () => {
  const c = variantFromSearch('?variant=ohv');
  assert.equal(c.id, 'ohv');
  assert.equal(c.source, 'url');
  assert.equal(c.rejected, null);
});

test(`${'OHV-VARIANT'}: an unpublished id answers with the default plus the rejected word - never a silent fallback`, () => {
  const c = variantFromSearch('?variant=twin-cam&rpm=1');
  assert.equal(c.id, 'dohc');
  assert.equal(c.source, 'default');
  assert.equal(c.rejected, 'twin-cam');
});

test(`${'OHV-VARIANT'}: variantEntry names the published list when asked for iron this tree does not have`, () => {
  assert.equal(variantEntry('ohv').badgeWord, 'OHV');
  assert.throws(() => variantEntry('flat-6'), /flat-6[\s\S]*dohc, ohv/);
});
