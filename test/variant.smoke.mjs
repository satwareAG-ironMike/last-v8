// Slice 2N-5 (issue #8 item 2): the DOOR measured on the live page, apart
// from the OHV iron itself. The OHV build's drawn-iron census lives inside
// test/screenshots.mjs, because rows P2-G3/A2-G3 name that gate; this file
// keeps the two door halves the pictures gate does not walk: the default
// address still builds the DOHC (the swap never leaks into the default
// build), and a mistyped address answers with the default plus the rejected
// word - never a silent fallback. The pure authority is test/variant.test.mjs.
import { ROOT, withPage } from './support/browser.mjs';
import { SPEC } from '../src/engine/spec.js';

const bad = [];
const expect = (cond, why) => { if (!cond) bad.push(why); };

const DOOR = `(() => {
  const v = window.__v12;
  const on = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const vis = (re) => { let n = 0; for (const [k, o] of v.view.members) if (re.test(k) && on(o)) n++; return n; };
  return {
    variant: v.variant(), rejected: v.variantRejected(),
    badge: (document.getElementById('badge') || {}).textContent || '',
    lifters: vis(/^lifter-cyl\\d+-(intake|exhaust)$/),
    buckets: vis(/^bucket-cyl\\d+-(intake|exhaust)$/),
    camCovers: vis(/^cam-cover-[LR]-(intake|exhaust)$/),
    valves: vis(/^valve-cyl\\d+-(intake|exhaust)$/),
  };
})()`;

// No parameter: the build this tree has drawn since v1.0.0's v12 line, untouched.
await withPage({ minFrames: 6, watchdogMs: 300000 }, async ({ evalJs, errors }) => {
  const c = await evalJs(DOOR);
  expect(c.variant === 'dohc' && c.rejected === null, `the bare address answered ${c.variant}/${c.rejected}, dohc/null owed`);
  expect(c.badge === `60 DEG V12 ${SPEC.variants.dohc.badgeWord} - MULE 01`, `the default HUD header reads "${c.badge}"`);
  expect(c.lifters === 0, `${c.lifters} OHV lifters visible on the default build, 0 owed`);
  expect(c.buckets === SPEC.cylinders.length * 2, `${c.buckets} DOHC buckets visible on the default build, ${SPEC.cylinders.length * 2} owed`);
  expect(c.camCovers === 4, `${c.camCovers} cam covers visible on the default build, 4 owed`);
  expect(c.valves === SPEC.cylinders.length * 2, `${c.valves} valves visible on the default build, ${SPEC.cylinders.length * 2} owed`);
  expect(errors.length === 0, `${errors.length} console/CDP errors while the default page rendered`);
  console.log(`door census (default): ${c.variant}, ${c.buckets} buckets + ${c.camCovers} cam covers live, ${c.lifters} OHV lifters`);
});

// A mistyped address: the default build plus the rejected word, live.
await withPage({ query: '?variant=twin-cam', minFrames: 6, watchdogMs: 300000 }, async ({ evalJs }) => {
  const c = await evalJs(DOOR);
  expect(c.variant === 'dohc' && c.rejected === 'twin-cam', `?variant=twin-cam answered ${c.variant}/${c.rejected}, dohc/twin-cam owed`);
  expect(c.buckets === SPEC.cylinders.length * 2, `the rejected word also swapped iron: ${c.buckets} buckets, ${SPEC.cylinders.length * 2} owed`);
  console.log(`door census (reject): asked twin-cam, built ${c.variant}, rejected word ${c.rejected}, ${c.buckets} buckets still live`);
});

if (bad.length) {
  console.log('VARIANT SMOKE FAIL:');
  for (const b of bad) console.log(`  ${b}`);
  process.exitCode = 1;
} else {
  console.log('VARIANT SMOKE OK: the bare address still builds the DOHC untouched, and a mistyped address is answered with the default build plus the rejected word - the door never swaps iron silently');
}
