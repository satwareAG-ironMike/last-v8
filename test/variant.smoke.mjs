// Slice 2N-5 (issue #8 item 2): the door measured on the live page. The pure
// laws of src/engine/variant.js are one thing; that the app actually swaps
// iron - shows the OHV build the 2N rungs drew and hides the DOHC carrier
// family it replaces - is only true on a rendered page. Rows P2-G3 ("screenshot
// evidence for ... the OHV variant") and A2-G3 ("... in DOHC and OHV") read
// this census and its two pictures. Counts are live member-map facts, never
// typed; the same harness and buffer as the picture gate.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, withPage } from './support/browser.mjs';
import { SPEC } from '../src/engine/spec.js';

const bad = [];
const expect = (cond, why) => { if (!cond) bad.push(why); };

const CENSUS = `(() => {
  const v = window.__v12;
  const on = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const members = v.view.members;
  const vis = (re) => { let n = 0; for (const [k, o] of members) if (re.test(k) && on(o)) n++; return n; };
  const off = (re) => { let n = 0; for (const [k, o] of members) if (re.test(k) && !on(o)) n++; return n; };
  const live = (re) => { let n = 0; for (const k of members.keys()) if (re.test(k)) n++; return n; };
  return {
    variant: v.variant(), rejected: v.variantRejected(),
    lifters: vis(/^lifter-cyl\\d+-(intake|exhaust)$/),
    pushrods: vis(/^pushrod-cyl\\d+-(intake|exhaust)$/),
    rockers: vis(/^rocker-cyl\\d+-(intake|exhaust)$/),
    covers: vis(/^rocker-cover-[LR]$/),
    oilWays: vis(/^oil-ohv-/),
    plugs: vis(/^plug-cyl\\d+$/),
    bucketsLive: live(/^bucket-cyl\\d+-(intake|exhaust)$/),
    bucketsHidden: off(/^bucket-cyl\\d+-(intake|exhaust)$/),
    camgroupsLive: live(/^cam-[LR]-(intake|exhaust)$/),
    camgroupsHidden: off(/^cam-[LR]-(intake|exhaust)$/),
    camCoversHidden: off(/^cam-cover-[LR]-(intake|exhaust)$/),
    valvesLive: vis(/^valve-cyl\\d+-(intake|exhaust)$/),
    springsLive: vis(/^spring-cyl\\d+-(intake|exhaust)$/),
  };
})()`;

await withPage({ query: '?variant=ohv', minFrames: 6, watchdogMs: 600000 }, async ({ evalJs, capture, errors }) => {
  const c = await evalJs(CENSUS);
  const F = SPEC.variants.ohv.follower.counts;
  expect(c.variant === 'ohv', `the page answered variant ${c.variant}, ohv owed`);
  expect(c.rejected === null, `the page rejected a published build: ${c.rejected}`);
  expect(c.lifters === F.lifters, `${c.lifters} visible lifters, ${F.lifters} published owed`);
  expect(c.pushrods === F.pushrods, `${c.pushrods} visible pushrods, ${F.pushrods} published owed`);
  expect(c.rockers === SPEC.cylinders.length * 2, `${c.rockers} visible rockers, ${SPEC.cylinders.length * 2} valves owed`);
  expect(c.covers === 2, `${c.covers} rocker covers, 2 banks owed`);
  expect(c.oilWays === 2 + 2 + 7 + 24, `${c.oilWays} live OHV oil ways, 2 galleries + 2 risers + 7 journal feeds + 24 lifter feeds owed`);
  expect(c.plugs === SPEC.cylinders.length, `${c.plugs} plug holders visible, ${SPEC.cylinders.length} owed`);
  expect(c.bucketsLive === c.bucketsHidden && c.bucketsLive === 24,
    `DOHC buckets: ${c.bucketsLive} in the map, ${c.bucketsHidden} hidden - all 24 must hide in the OHV build`);
  expect(c.camgroupsLive === c.camgroupsHidden && c.camgroupsLive === 4,
    `DOHC cam groups: ${c.camgroupsLive} in the map, ${c.camgroupsHidden} hidden - all 4 must hide in the OHV build`);
  expect(c.camCoversHidden === 4, `${c.camCoversHidden} cam covers hidden, 4 owed (the DOHC carrier's iron)`);
  expect(c.valvesLive === SPEC.cylinders.length * 2 && c.springsLive === SPEC.cylinders.length * 2,
    `the shared poppet iron left the page: ${c.valvesLive} valves / ${c.springsLive} springs, 24 each owed`);
  expect(errors.length === 0, `${errors.length} console/CDP errors while the OHV page rendered`);
  writeFileSync(join(ROOT, 'shots', '20-ohv-census.json'), JSON.stringify(c, null, 1));
  writeFileSync(join(ROOT, 'shots', '21-ohv-assembled.png'), await capture());
  await evalJs('window.__v12.explode()');
  await new Promise((r) => setTimeout(r, 700));
  writeFileSync(join(ROOT, 'shots', '22-ohv-exploded.png'), await capture());
  // The ignition wiring reaches the OHV build too: for every cylinder the app
  // is put at THAT cylinder's own spark instant (src/engine/ignition.js
  // sparkAngle) through the published caller plugs.update - the same idiom the
  // picture gate's spark census uses - and the tip's own material must light.
  // The walk goes through the published plugs array because a flash is a
  // nested holder child lit by opacity, not a member-map visibility toggle.
  const lit = await evalJs(`(async () => {
    const v = window.__v12;
    const { sparkAngle } = await import('/src/engine/ignition.js');
    const advance = v.state.advance().total;
    let n = 0;
    for (const c of v.SPEC.cylinders) {
      v.plugs.update(sparkAngle(c, v.state.rpm, v.state.throttle), advance);
      const holder = v.plugs.plugs.find((p) => p.cyl === c.num).group;
      let tip = null;
      holder.traverse((o) => { if (o.isMesh && o.userData.kind === 'spark glow') tip = tip || o; });
      if (tip && tip.material.opacity > 0.05 && holder.visible) n++;
    }
    v.plugs.update(v.state.theta, advance);
    return n;
  })()`);
  expect(lit === SPEC.cylinders.length, `${lit} plug tips lit over the sampled run, ${SPEC.cylinders.length} owed`);
  console.log(`ohv census: ${c.lifters}/${c.pushrods} lifters/pushrods, ${c.rockers} rockers, ${c.covers} covers, ${c.oilWays} oil ways, ${c.plugs} plugs (${lit} tips lit over the run); DOHC family hidden: ${c.bucketsHidden} buckets, ${c.camgroupsHidden} cam groups, ${c.camCoversHidden} cam covers; shared: ${c.valvesLive} valves, ${c.springsLive} springs`);
});

// The mistyped address on the same door: default build, rejected word live.
await withPage({ query: '?variant=twin-cam', minFrames: 6, watchdogMs: 300000 }, async ({ evalJs }) => {
  const c = await evalJs('({ variant: window.__v12.variant(), rejected: window.__v12.variantRejected() })');
  expect(c.variant === 'dohc' && c.rejected === 'twin-cam', `?variant=twin-cam answered ${c.variant}/${c.rejected}, dohc/twin-cam owed`);
  console.log(`variant reject census: asked twin-cam, built ${c.variant}, rejected word ${c.rejected}`);
});

if (bad.length) {
  console.log('VARIANT SMOKE FAIL:');
  for (const b of bad) console.log(`  ${b}`);
  process.exitCode = 1;
} else {
  console.log('VARIANT SMOKE OK: the address door builds the OHV variant on the live page - its drawn iron visible, the DOHC carrier family hidden, the shared poppet iron kept, and a mistyped address answered with the rejected word');
}
