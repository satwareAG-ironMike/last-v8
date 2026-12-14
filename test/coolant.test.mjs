// The V12 coolant network - written RED first, issue #125 slice 2M, derived from issue #8's
// v8 row A1-G4 as it closed at 647db5d. Adapted, never merged: this tree has no SPEC.build.variant
// to switch on, no outboard feed boss for v8's three-band split (12 drawn oil flank risers stand
// in that band, tmp/v12-222-window-hardware3.out-window-hardware3.out), and none of v8's SPEC.oil.railOut /
// railBand / feedDrillR keys. What v12 does have is measured: the valley jacket band
// (tmp/v12-219-jacket-walk2.out, tmp/v12-222-window-hardware3.out, tmp/v12-223-window-inside.out), the deck-level head trough under the published head
// oil gallery (tmp/v12-250-trough-tall.out) and a 0.70 cm feed bore legal at all 12 cylinder stations
// (tmp/v12-241-riser-scan.out, tmp/v12-246-riser-mid.out).
//
// Contract these laws hold the module to:
//   - one jacket per bank side, one feed bore per cylinder, one trough per cylinder head,
//   - every window derived from a SPEC.coolant plane, never re-typed,
//   - water that leaves the jacket has to arrive in a trough: the joints are published, not implied,
//   - every passage at least SPEC.coolant.bandMinCm across in the two dimensions perpendicular to
//     the way it travels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPEC } from '../src/engine/spec.js';

const B = SPEC.block;
const H = SPEC.head;
const C = SPEC.coolant;
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const STATION_COUNT = SPEC.block.stations.length; // 6 per bank, 12 cylinders

async function network() {
  try {
    const mod = await import('../src/engine/coolant.js');
    assert.equal(typeof mod.coolantNetwork, 'function', 'src/engine/coolant.js exports no coolantNetwork()');
    return mod;
  } catch (e) {
    if (e && (e.code === 'ERR_MODULE_NOT_FOUND' || e.code === 'ERR_UNSUPPORTED_ESM_URL_SCHEME')) {
      assert.fail(`src/engine/coolant.js does not exist on this tree (${e.code}): SPEC.coolant places water and nothing routes it into a passage, so no casting is bored to it and nothing draws it (issue #125 slice 2M)`);
    }
    throw e;
  }
}

test('the V12 publishes its coolant as passages: one jacket per bank side, one feed bore and one trough per cylinder', async () => {
  const { coolantNetwork } = await network();
  const n = coolantNetwork();
  assert.equal(n.variant, 'dohc', `this tree builds one variant today, and coolantNetwork() reported ${n.variant}`);
  assert.equal(n.counts.jackets, 2, `${n.counts.jackets} jackets: one per bank side, the valley band each bank casts`);
  assert.equal(n.counts.risers, SPEC.cylinders.length, `${n.counts.risers} feed bores for ${SPEC.cylinders.length} cylinders: every cylinder head gets its own bore`);
  assert.equal(n.counts.troughs, SPEC.cylinders.length, `${n.counts.troughs} troughs for ${SPEC.cylinders.length} cylinder heads`);
  for (const bank of ['L', 'R']) {
    assert.equal(n.jackets.filter((j) => j.bank === bank).length, 1, `bank ${bank} has to carry exactly one jacket band`);
    assert.equal(n.ports.filter((p) => p.bank === bank).length, STATION_COUNT, `bank ${bank} has ${n.ports.filter((p) => p.bank === bank).length} feed bores, want ${STATION_COUNT}`);
    assert.equal(n.troughs.filter((t) => t.bank === bank).length, STATION_COUNT, `bank ${bank} has ${n.troughs.filter((t) => t.bank === bank).length} troughs, want ${STATION_COUNT}`);
  }
  const members = n.members;
  assert.equal(members.length, new Set(members).size, `${members.length} members, ${new Set(members).size} distinct: a drawn water passage cannot share a name with another`);
  for (const m of members)
    assert.ok(m.startsWith('coolant-'), `member "${m}" is not named as coolant: the census and the cutaway key off that prefix`);
  for (const p of n.ports) assert.equal(p.legs.length, 2, `feed bore ${p.id} has ${p.legs.length} legs: it is bored in the block AND in the head, one leg per casting`);
  assert.equal(n.counts.legs, n.jackets.length + n.troughs.length + n.ports.length * 2, `${n.counts.legs} legs is not ${n.jackets.length} jackets + ${n.troughs.length} troughs + 2 legs for each of ${n.ports.length} bores`);
  assert.deepEqual(n.pending, C.pending, 'the network has to carry SPEC.coolant.pending, the things this row does not model');
  const mod = await network();
  assert.throws(() => mod.coolantNetwork('ohv'), /no measured jacket/, `coolantNetwork("ohv") has to refuse: the OHV block of issue #108 puts its cam in the V, and no jacket window has been measured in that casting yet`);
});

test('every coolant window is derived from a published SPEC.coolant plane, so moving water means moving the table', async () => {
  const { coolantNetwork } = await network();
  const n = coolantNetwork();
  const band = C.bands[0];
  for (const j of n.jackets) {
    const L = j.leg;
    assert.ok(near(L.a0, C.jacketFloorA) && near(L.a1, C.jacketCrownA), `jacket ${j.id} spans a ${L.a0}..${L.a1}, want the published floor ${C.jacketFloorA} to crown ${C.jacketCrownA}`);
    assert.ok(near(L.o0, band.o0) && near(L.o1, band.o1), `jacket ${j.id} spans out ${L.o0}..${L.o1}, want the ${band.id} band ${band.o0}..${band.o1}`);
    assert.ok(near(L.x0, -C.jacketXHalfCm) && near(L.x1, C.jacketXHalfCm), `jacket ${j.id} spans x ${L.x0}..${L.x1}, want +-${C.jacketXHalfCm} inside the counter bays`);
    assert.equal(j.cast, 'block', `jacket ${j.id} is cast in ${j.cast}`);
  }
  for (const p of n.ports) {
    const [blockLeg, headLeg] = p.legs;
    const x0 = p.station - C.portHalfXcm, x1 = p.station + C.portHalfXcm;
    assert.equal(blockLeg.cast, 'block', `${p.id}: the riser from the jacket crown to the deck is bored in the block`);
    assert.ok(near(blockLeg.leg.a0, C.jacketCrownA) && near(blockLeg.leg.a1, C.deckA), `${p.id} block leg spans a ${blockLeg.leg.a0}..${blockLeg.leg.a1}, want jacket crown ${C.jacketCrownA} up to the machined deck ${C.deckA}`);
    assert.equal(headLeg.cast, 'head', `${p.id}: the throat from the head deck face into the trough is bored in the head`);
    assert.ok(near(headLeg.leg.a0, C.headFloorA) && near(headLeg.leg.a1, C.headTroughFloorA), `${p.id} head leg spans a ${headLeg.leg.a0}..${headLeg.leg.a1}, want the head deck face ${C.headFloorA} up to the trough floor ${C.headTroughFloorA}`);
    for (const L of [blockLeg.leg, headLeg.leg]) {
      assert.ok(near(L.o0, band.o0) && near(L.o1, band.o1), `${p.id} leg out ${L.o0}..${L.o1} leaves the ${band.id} band ${band.o0}..${band.o1}: the bore has to line up with the jacket it is fed from`);
      assert.ok(near(L.x0, x0) && near(L.x1, x1), `${p.id} leg x ${L.x0}..${L.x1}, want station ${p.station} +-${C.portHalfXcm}`);
    }
  }
  for (const t of n.troughs) {
    const L = t.leg;
    assert.equal(t.cast, 'head', `trough ${t.id} is cast in ${t.cast}`);
    assert.ok(near(L.a0, C.headTroughFloorA) && near(L.a1, C.headCrownA), `trough ${t.id} spans a ${L.a0}..${L.a1}, want the published floor ${C.headTroughFloorA} to roof ${C.headCrownA}`);
    assert.ok(near(L.o0, band.o0) && near(L.o1, band.o1), `trough ${t.id} spans out ${L.o0}..${L.o1}, want the ${band.id} band`);
    assert.ok(near(L.x0, t.station - C.headTroughHalfXcm) && near(L.x1, t.station + C.headTroughHalfXcm), `trough ${t.id} spans x ${L.x0}..${L.x1}, want station ${t.station} +-${C.headTroughHalfXcm}`);
  }
});

test('water has a continuous path: jacket into the feed bore, across the gasket hole, into its trough', async () => {
  const { coolantNetwork } = await network();
  const n = coolantNetwork();
  for (const p of n.ports) {
    const jacket = n.jackets.find((j) => j.bank === p.bank);
    assert.ok(jacket, `feed bore ${p.id} has no jacket on bank ${p.bank}`);
    assert.ok(near(p.legs[0].leg.a0, jacket.leg.a1), `${p.id} starts at a ${p.legs[0].leg.a0}, the ${p.bank} jacket crowns at ${jacket.leg.a1}: the bore would not be fed`);
    assert.ok(p.legs[0].leg.x0 >= jacket.leg.x0 - 1e-9 && p.legs[0].leg.x1 <= jacket.leg.x1 + 1e-9, `${p.id} spans x ${p.legs[0].leg.x0}..${p.legs[0].leg.x1}, outside the jacket end walls ${jacket.leg.x0}..${jacket.leg.x1}`);
    const [blockLeg, headLeg] = p.legs;
    assert.ok(near(blockLeg.leg.a1 + H.gasketT, headLeg.leg.a0), `${p.id} crosses the gasket over ${headLeg.leg.a0 - blockLeg.leg.a1} cm, the published gasket is ${H.gasketT} thick`);
    assert.ok(near(blockLeg.leg.o0, headLeg.leg.o0) && near(blockLeg.leg.o1, headLeg.leg.o1) && near(blockLeg.leg.x0, headLeg.leg.x0) && near(blockLeg.leg.x1, headLeg.leg.x1), `${p.id}: the block hole and the head hole do not line up, so the gasket would be clamped over a half-open passage`);
    const trough = n.troughs.find((t) => t.bank === p.bank && near(t.station, p.station));
    assert.ok(trough, `feed bore ${p.id} at station ${p.station} lands nowhere: bank ${p.bank} has no trough at that station`);
    assert.ok(near(headLeg.leg.a1, trough.leg.a0), `${p.id} tops out at a ${headLeg.leg.a1}, its trough floor is ${trough.leg.a0}`);
    assert.ok(near(headLeg.leg.o0, trough.leg.o0) && near(headLeg.leg.o1, trough.leg.o1), `${p.id} throat out ${headLeg.leg.o0}..${headLeg.leg.o1} does not match its trough out ${trough.leg.o0}..${trough.leg.o1}`);
    assert.ok(headLeg.leg.x0 >= trough.leg.x0 - 1e-9 && headLeg.leg.x1 <= trough.leg.x1 + 1e-9, `${p.id} throat x ${headLeg.leg.x0}..${headLeg.leg.x1} is not inside its trough x ${trough.leg.x0}..${trough.leg.x1}`);
  }
  for (const t of n.troughs) {
    const port = n.ports.find((p) => p.bank === t.bank && near(p.station, t.station));
    assert.ok(port, `trough ${t.id} is fed by nothing: no bore at station ${t.station} on bank ${t.bank}`);
  }
});

test('every coolant passage is at least bandMinCm across, measured perpendicular to the way the water travels', async () => {
  const { coolantNetwork } = await network();
  const n = coolantNetwork();
  const extent = (L, d) => Math.abs(L[d === 'x' ? 'x1' : d === 'a' ? 'a1' : 'o1'] - L[d === 'x' ? 'x0' : d === 'a' ? 'a0' : 'o0']);
  const PERP = { jacket: ['a', 'o'], riser: ['o', 'x'], trough: ['a', 'o'] };
  const all = [
    ...n.jackets.map((j) => [j.id, 'jacket', j.leg]),
    ...n.ports.map((p) => [p.id, 'riser', p.legs[0].leg]),
    ...n.troughs.map((t) => [t.id, 'trough', t.leg]),
  ];
  for (const [id, kind, L] of all) {
    const dims = PERP[kind];
    const sizes = dims.map((d) => extent(L, d));
    assert.ok(Math.min(...sizes) + 1e-9 >= C.bandMinCm, `${id} (${kind}) is ${sizes.map((s, i) => `${dims[i]} ${s.toFixed(3)}`).join(', ')} across perpendicular to its travel: below the ${C.bandMinCm} cm this row calls a passage`);
  }
});

// ---- the iron ----
// The two laws above read the table; these two read the casting. test/support/coolant-iron.mjs
// describes the drawn iron once through the analytic map (the same map the oil laws use) and
// samples every published leg in it, so a coolant change that walks into the liner, a valve, a head
// bolt or a published oil way fails here instead of in the drawings. The fine-grained evidence for
// these windows is recorded outside the suite (tmp/v12-219-jacket-walk2.out six-face walk at
// 0.02 cm, tmp/v12-223-window-inside.out 65340 interior samples, tmp/v12-250-trough-tall.out every
// trough four ways); what runs here every `npm test` is the durable gate: 38 legs, the same claims,
// the same walk step.
let warrantRun = null;
const warrant = async () => (warrantRun ??= (async () => {
  const { coolantNetwork } = await network();
  const { coolantWarrant } = await import('./support/coolant-iron.mjs');
  return coolantWarrant(coolantNetwork());
})());

test('every coolant passage is bored in casting iron, clear of the liners, the drawn hardware and the oil the casting already carries', async () => {
  const w = await warrant();
  assert.ok(w.samples > 10000, `the warrant sampled ${w.samples} points across ${w.legs.length} legs: under 10000 the lattice is too thin to say anything about a 0.70 cm band`);
  for (const l of w.legs) {
    assert.equal(l.openAir, 0, `${l.id} [${l.cast}]: ${l.openAir} of ${l.samples} interior samples are open air - a passage cast in nothing is a hole in the outside of the engine`);
    assert.equal(l.offLimits, 0, `${l.id} [${l.cast}]: ${l.offLimits} samples sit inside an off-limits volume (a press-fit liner or a main shell): the water would be bored straight through the thing the bore is lined with`);
    assert.equal(l.oilCuts, 0, `${l.id} [${l.cast}]: ${l.oilCuts} samples cut a published oil way: water and oil would share one hole`);
    assert.deepEqual(l.intruders, [], `${l.id} [${l.cast}]: drawn functional hardware stands inside the passage: ${l.intruders.join(', ')}`);
  }
});

test('every wall a coolant passage claims stands in iron behind the face it claims', async () => {
  const w = await warrant();
  let faces = 0;
  for (const l of w.legs) {
    assert.ok(l.walls.length > 0, `${l.id} publishes no wall claim at all: a cavity with no closed face is not a passage`);
    for (const f of l.walls) {
      faces += 1;
      assert.ok(f.measured + 1e-9 >= f.claim, `${l.id} [${l.cast}]: the ${f.face} wall claims ${f.claim} cm and the walk leaves the iron at ${f.measured.toFixed(3)} cm${f.exit ? ` (${f.exit.why} at a ${f.exit.at.a.toFixed(2)} o ${f.exit.at.o.toFixed(2)} x ${f.exit.at.x.toFixed(2)})` : ''}`);
    }
  }
  // the trough roofs are the tight faces on this tree: the published head oil gallery is what caps
  // them, so a roof claim that grew past railClrCm has to be refused here, not in the drawings
  const roofs = w.legs.filter((l) => l.id.startsWith('coolant-trough')).flatMap((l) => l.walls.filter((f) => f.face === 'crown'));
  assert.equal(roofs.length, SPEC.cylinders.length, `${roofs.length} trough roofs measured, want one per cylinder`);
  for (const r of roofs)
    assert.ok(r.claim <= C.railClrCm + 1e-9, `a trough roof claims ${r.claim} cm to the head oil gallery cavity while SPEC.coolant.railClrCm says ${C.railClrCm}`);
  assert.ok(faces >= 38 * 4, `${faces} wall faces walked across ${w.legs.length} legs: every leg is closed on at least four faces (the other two are the joints the water travels through)`);
});

// ---- the drawing ----
// The row this slice closes (issue #125, derived from issue #8's A1-G4) asks for passages an
// inspector can look at, not only a table. The law below builds the drawn assembly the same way
// main.js does and measures every solid BACK into the bank frame its leg is published in: a mesh
// that stands anywhere other than the published window fails, so the drawing and the laws cannot
// drift into two sets of numbers.
test('the coolant network is drawn as an inspectable assembly: one solid per published leg, each standing exactly in its published window', async () => {
  const { coolantNetwork } = await network();
  const { createCoolant } = await import('../src/render/coolant.js');
  const { proxyMaterials } = await import('./support/engine-triangles.mjs');
  const { toLocal } = await import('./support/oil-iron.mjs');
  const THREE = await import('three');
  const n = coolantNetwork();
  const built = createCoolant(proxyMaterials());
  assert.equal(built.group.name, 'coolant', `the drawn coolant unit is named ${built.group.name}`);
  const published = [
    ...n.jackets.map((j) => [j.member, 'jacket', j.leg, j.bank]),
    ...n.ports.flatMap((p) => p.legs.map((L) => [L.member, 'riser', L.leg, p.bank])),
    ...n.troughs.map((t) => [t.member, 'trough', t.leg, t.bank]),
  ];
  const drawn = new Map();
  built.group.traverse((o) => { if (o.isMesh) drawn.set(o.name, o); });
  assert.equal(drawn.size, published.length, `${drawn.size} drawn coolant solids for ${published.length} published legs: one solid per leg, no merged bundles`);
  const extra = [...drawn.keys()].filter((k) => !published.some(([member]) => member === k));
  assert.deepEqual(extra, [], `${extra.length} drawn solid(s) name no published leg: ${extra.join(', ')}`);
  const v = new THREE.Vector3();
  const TOL = 1e-3;
  for (const [member, role, leg, bank] of published) {
    const m = drawn.get(member);
    assert.ok(m, `published leg ${member} has no drawn solid named for it: the inspector cannot show a passage nobody drew`);
    assert.equal(m.userData.kind, 'coolant', `${member} is drawn as ${m.userData.kind}, not as coolant`);
    assert.equal(m.userData.role, role, `${member} is drawn as a ${m.userData.role}, not as a ${role}`);
    assert.equal(m.castShadow, false, `${member} casts shadows: a cavity inside the casting does not shade the outside world`);
    const pos = m.geometry.attributes.position;
    let b = null;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const q = toLocal[bank]([v.x, v.y, v.z]);
      if (!b) b = { a0: q.along, a1: q.along, o0: q.out, o1: q.out, x0: q.x, x1: q.x };
      b.a0 = Math.min(b.a0, q.along); b.a1 = Math.max(b.a1, q.along);
      b.o0 = Math.min(b.o0, q.out); b.o1 = Math.max(b.o1, q.out);
      b.x0 = Math.min(b.x0, q.x); b.x1 = Math.max(b.x1, q.x);
    }
    for (const k of ['a0', 'a1', 'o0', 'o1', 'x0', 'x1'])
      assert.ok(Math.abs(b[k] - leg[k]) <= TOL, `${member} is drawn ${k} ${b[k].toFixed(3)} and the published leg says ${leg[k].toFixed(3)}: the tree and the table are two sets of numbers`);
  }
  // The menu law: an inspectable part with no label is dropped from the menu by
  // src/ui/viewControls.js, so a coolant passage nobody labels is invisible to the inspector
  // even though it is drawn. Every label must carry the published numbers, not a hand-typed copy.
  const { partLabel } = await import('../src/engine/view.js');
  const labelled = {
    [n.jackets[0].member]: [C.waterInCm, C.waterOutCm, C.jacketCrownA],
    [n.ports[0].legs[0].member]: [C.jacketCrownA, 2 * C.portHalfXcm],
    [n.ports[0].legs[1].member]: [C.throatCm, C.headTroughFloorA],
    [n.troughs[0].member]: [C.headTroughFloorA, C.headCrownA, SPEC.oil.headGalleryA],
  };
  for (const [member, nums] of Object.entries(labelled)) {
    const label = partLabel(member);
    assert.notEqual(label, member, `${member} has no part label: the menu would drop a drawn passage`);
    for (const q of nums)
      assert.ok(label.includes(String(q)), `${member}'s label does not carry the published ${q}: "${label}"`);
  }
});
