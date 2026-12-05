// Oil system contract for the V12, derived from issue #8's v8 row A1-G10 and issue #125.
//
// Written RED first, against a tree that publishes no oil system at all: `src/engine/oil.js`
// and `src/render/oil.js` do not exist on `v12` (they exist on `v8` at 647db5d, where the row
// closed). The two drawn-tree laws stay `todo` with their measurement, the way issue #119's
// plug-room laws are: node 24 reports a failing todo as `# TODO` with `fail 0`, so the gate
// stays in the suite, prints its audit, and turns into an active gate the moment the oil
// system is built here instead of being re-derived from the V8 tree.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPEC, MAIN_CAPS_X, DECK_END_X, OD, ID, bankPoint, bankUp, bankOut, camAxisBank, polarDir, signedAngle,
} from '../src/engine/spec.js';
import { camOilAz } from '../src/engine/bearings.js';
import { engineUnits, proxyMaterials } from './support/engine-triangles.mjs';
import { iron, clearance } from './support/oil-iron.mjs';

const B = SPEC.block;
const H = SPEC.head;
const C = SPEC.crank;
const CAM = SPEC.cam;
const OIL = SPEC.oil;
const EPS = 1e-4;

const OIL_NAMES = /oil|gallery|drilling|pickup|pump|pan|journal-feed|hole/i;
const valves = ['intake', 'exhaust'];

const load = async () => {
  try {
    return await import('../src/engine/oil.js');
  } catch (e) {
    assert.ok(false, `src/engine/oil.js is not importable on this tree (${e.code || e.name}): the V12 publishes no pump, no pan pickup, no main gallery and no feed drilling, so the connected path issue #8's v8 row A1-G10 closes on cannot be measured here. ${SPEC.cylinders.length} rod bearings, ${MAIN_CAPS_X.length} main caps and ${CAM.bearings.length} cam bearing stations per shaft x ${valves.length * 2} shafts are the endpoints that have to be reached`);
    throw e;
  }
};

/** Every published bored route of the network, whatever kind it is. */
function routes(oil) {
  const all = [];
  for (const key of ['gallery', 'sumpFeeds', 'mainFeeds', 'flankRisers', 'headGalleries', 'crossovers', 'camFeeds', 'rodFeeds']) {
    const v = oil[key];
    if (!v) continue;
    for (const r of Array.isArray(v) ? v : [v]) all.push({ ...r, group: key });
  }
  return all;
}

/** Walk a route's `from` chain; returns the ids it walked, or throws with the break. */
function chainTo(oil, route, targetId) {
  // the pump and the pan pickup are part of the network but are not bored ways, so they are
  // resolved here and never sampled as drillings
  const byId = new Map([...routes(oil), oil.pump, oil.pickup].map((r) => [r.id, r]));
  const seen = [];
  let cur = route;
  while (cur) {
    seen.push(cur.id);
    if (cur.id === targetId) return seen;
    cur = cur.from ? byId.get(cur.from) : null;
  }
  return null;
}

/** Samples along a centrelines route, 0.2 cm apart. */
function samples(path) {
  const out = [];
  for (let s = 0; s + 1 < path.length; s++) {
    const a = path[s], b = path[s + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(1, Math.round(L / 0.2));
    for (let i = s ? 1 : 0; i <= n; i++) {
      const t = i / n;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return out;
}

test('A1-G10 derived for V12: the oil system is published as a model - pump, pan pickup, main gallery, feed drillings to every main bearing, through the crank to every rod bearing, on to every cam bearing', async () => {
  const mod = await load();
  const oil = mod.oilModel ? mod.oilModel() : mod;
  for (const part of ['pump', 'pickup', 'gallery', 'mainFeeds', 'rodFeeds', 'camFeeds'])
    assert.ok(oil[part], `the published oil model has no ${part}`);
  assert.equal(oil.mainFeeds.length, MAIN_CAPS_X.length, `one feed per drawn main cap (${MAIN_CAPS_X.length})`);
  assert.equal(oil.rodFeeds.length, SPEC.cylinders.length, 'one rod-bearing feed per cylinder');
  assert.equal(oil.camFeeds.length, 2 * valves.length * CAM.bearings.length, 'one cam-bearing feed per station per shaft');
  const all = routes(oil);
  assert.ok(all.length >= MAIN_CAPS_X.length + SPEC.cylinders.length + 2 * valves.length * CAM.bearings.length,
    `${all.length} published routes is fewer than the bearing endpoints they have to feed`);
  const bad = [];
  for (const r of all) {
    if (!r.id || !r.kind) bad.push(`${r.group} route with no id/kind`);
    if (!(r.drillR > 0)) bad.push(`${r.id}: drillR ${r.drillR} is not a published drilling radius`);
    if (!Array.isArray(r.path) || r.path.length < 2) bad.push(`${r.id}: a centrelines route needs at least two points`);
    if (r.group !== 'gallery' && !r.from) bad.push(`${r.id}: a feed that names no way it is fed from is not part of a network`);
  }
  assert.equal(bad.length, 0, `route contract broken:\n  ${bad.slice(0, 6).join('\n  ')}`);
  // connectivity: every route, the gallery included, walks back along its own `from` chain to
  // the pump it is fed by
  const orphans = all.filter((r) => !chainTo(oil, r, oil.pump.id));
  assert.equal(orphans.length, 0, `${orphans.length} route(s) do not walk back to the pump along their own from chain: ${orphans.slice(0, 4).map((r) => r.id).join(', ')}`);
  // a pump-side way is fed by the pickup, not by the gallery: the pump discharge is the one
  // route whose supply is on the other side of the network
  const dryFeeds = all.filter((r) => r.group !== 'gallery' && r.kind !== 'pump-discharge' && !chainTo(oil, r, oil.gallery.id));
  assert.equal(dryFeeds.length, 0, `${dryFeeds.length} feed(s) do not walk back to the main gallery: a way that reaches the pump around the gallery is not fed by it: ${dryFeeds.slice(0, 4).map((r) => r.id).join(', ')}`);
  const links = new Map();
  for (const r of all) links.set(r.group, (links.get(r.group) ?? 0) + 1);
  console.log(`oil network: ${all.length} published bored routes (${[...links].map(([k, n]) => `${n} ${k}`).join(', ')}); every one of them walks back along its own from chain to the pump at (${oil.pump.axis ? oil.pump.axis.join(',') : '-'}) through the pan pickup and the ${OIL.galleryDrill} cm gallery at r ${OIL.galleryR}`);
});

test('A1-G10 derived for V12: every bored route of the oil network is a drilling the drawn casting holds at its own radius, and every feed route ends on the bearing surface it feeds', async () => {
  const mod = await load();
  const oil = mod.oilModel ? mod.oilModel() : mod;
  const all = routes(oil);
  const offenders = [];
  const detail = [];
  for (const r of all) {
    const walk = samples(r.path);
    const entry = r.entrySamples ?? 0, terminus = r.terminusSamples ?? 0;
    const body = walk.slice(entry, walk.length - terminus);
    if (r.inCrank) {
      // Bored in the crank's own rotating metal, which the casting map does not describe:
      // these ways are gated on the drawn crank instead - they start on the main journal
      // axis they are fed from and open mid the film the drawn rod big end rides on.
      const film = SPEC.rod.bigEndRadius - C.pinRadius;
      const mid = C.pinRadius + film / 2;
      const first = r.path[0], last = r.path[r.path.length - 1];
      const onAxis = Math.hypot(first[1], first[2]);
      if (onAxis > EPS) offenders.push(`${r.id}: starts ${onAxis.toFixed(4)} cm off the crank axis, and a through-crank feed can only leave the crank from the main journal it is fed from`);
      const s = B.stations.reduce((m, st, i) => (Math.abs(st - r.x) < Math.abs(B.stations[m] - r.x) ? i : m), 0);
      const pin = polarDir(C.pinAz[s]); // crank axis -> this pin's own axis
      const offPin = Math.hypot(last[1] - C.radius * pin[1], last[2] - C.radius * pin[2]);
      if (Math.abs(offPin - mid) > 1e-3) offenders.push(`${r.id}: its exit stands ${offPin.toFixed(4)} cm off the drawn pin axis at x ${B.stations[s]} (throw ${C.pinAz[s]} deg); the film over the ${C.pinRadius} cm pin is ${film.toFixed(2)} cm wide, so the feed has to open ${mid.toFixed(2)} cm off that pin axis`);
      detail.push(`${r.id} ${r.kind}: through the crank's own metal, ${mid.toFixed(3)} cm off the axis mid the ${film.toFixed(2)} cm pin film`);
      continue;
    }
    const low = [];
    let near = { d: Infinity, who: null };
    for (const p of body) {
      const q = iron(p);
      if (!Number.isFinite(q.ball)) offenders.push(`${r.id} ${r.kind}: the iron map returns no measurement at (${p.map((c) => c.toFixed(2)).join(',')})`);
      if (q.ball < r.drillR - 1e-6) low.push(`(${p.map((c) => c.toFixed(2)).join(',')}) ball ${q.ball.toFixed(3)} in ${q.who || 'VOID'}`);
      const f = clearance(p);
      if (f.d < near.d) near = f;
    }
    if (low.length) offenders.push(`${r.id} ${r.kind}: ${low.length} of ${body.length} samples do not hold a ${r.drillR} cm drilling - ${low.slice(0, 2).join('; ')}`);
    if (near.d < r.drillR - 1e-6) offenders.push(`${r.id} ${r.kind}: stands only ${near.d.toFixed(3)} cm from ${near.who}, a volume no drilling may be bored in`);
    detail.push(`${r.id} ${r.kind}: ${body.length} samples hold ${r.drillR}, nearest forbidden ${near.d.toFixed(2)} (${near.who})`);
  }
  console.log(`oil route drilling, 4 of ${detail.length}:\n  ${detail.slice(0, 4).join('\n  ')}`);
  assert.equal(offenders.length, 0, `${offenders.length} route(s) are not the drilling the drawn V12 casting holds:\n  ${offenders.slice(0, 6).join('\n  ')}`);
});

test('A1-G10 derived for V12: each cam bearing feed opens on the drilling of its own shell, the azimuth src/engine/bearings.js derives from where the riser arrives off that cam line', async () => {
  const mod = await load();
  const oil = mod.oilModel ? mod.oilModel() : mod;
  const CAM_A = camAxisBank('L', 'intake')[0];
  const off = [], proved = [];
  for (const bank of ['L', 'R']) for (const valve of valves) {
    const O = camAxisBank(bank, valve)[1];
    const az = camOilAz(O);
    for (const bx of CAM.bearings) {
      const feed = oil.camFeeds.find((f) => f.bank === bank && f.valve === valve && f.bx === bx);
      assert.ok(feed, `no cam feed route for ${bank} ${valve} at x ${bx}: ${CAM.bearings.length} stations per shaft have to be fed`);
      const last = feed.path[feed.path.length - 1];
      const stand = feed.path[feed.path.length - 2];
      const w = bankPoint(bank, CAM_A, O, bx); // a point on this cam line at this station
      // a point off this cam line, in the same bank frame the split tunnel laws use
      const frame = (p) => {
        const d = [p[0] - w.x, p[1] - w.y, p[2] - w.z];
        const dot = (v) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
        const dAlong = dot(bankUp(bank)), dOut = dot(bankOut(bank));
        return { r: Math.hypot(dAlong, dOut), psi: (Math.atan2(dOut, dAlong) * 180 / Math.PI + 360) % 360 };
      };
      const { r, psi } = frame(last);
      const riser = frame(stand);
      // which half of the split tunnel the riser stands in decides which shell it can feed:
      // the head draws its cradle solids at psi 90..270 and its cap solids the other 180 deg
      const half = riser.psi > 90 && riser.psi < 270 ? 'cradle' : 'cap';
      const best = Math.abs(signedAngle(psi - az[half]));
      const wantR = SPEC.cam.bearing.boreR + SPEC.head.bossClr + OIL.feedDrill;
      if (!Number.isFinite(r) || !Number.isFinite(best)) off.push(`${feed.id}: its cap point is not measurable off the cam line (r ${r}, azimuth offset ${best})`);
      if (Math.abs(r - wantR) > 1e-3) off.push(`${feed.id}: its cap stands ${r.toFixed(4)} cm off the cam line, the machined ${wantR.toFixed(4)} cm tunnel bore is where a feed has to land`);
      if (Math.abs(signedAngle(riser.psi - psi)) > 1e-6) off.push(`${feed.id}: its last leg turns ${Math.abs(signedAngle(riser.psi - psi)).toFixed(4)} deg between the riser stand (${riser.psi.toFixed(4)} deg) and its cap (${psi.toFixed(4)} deg) instead of running straight in along that azimuth`);
      if (best > 1e-6) off.push(`${feed.id}: it stands in the ${half} half of the split tunnel (riser at ${riser.psi.toFixed(4)} deg) but its cap arrives at ${psi.toFixed(4)} deg off the cam line while that half's shell is drilled at ${az[half].toFixed(4)} deg - the oil would leave the riser beside a closed wall`);
      if (!chainTo(oil, feed, oil.gallery.id)) off.push(`${feed.id}: not fed from the gallery`);
      if (Math.abs(r - wantR) <= 1e-3 && best <= 1e-6) proved.push(`${feed.id} at ${psi.toFixed(4)} deg`);
    }
  }
  console.log(`cam feed coupling, 3 of ${proved.length}:\n  ${proved.slice(0, 3).join(', ')}`);
  assert.equal(off.length, 0, `${off.length} cam feed(s) do not open on their own shell's drilling:\n  ${off.slice(0, 6).join('\n  ')}`);
  assert.equal(proved.length, 2 * valves.length * CAM.bearings.length, 'every cam feed has to be proved onto its shell drilling');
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
  const bearings = 2 * valves.length * CAM.bearings.length + MAIN_CAPS_X.length + SPEC.cylinders.length;
  console.log(
    `oil audit: the drawn V12 carries ${parts} parts across ${Object.keys(units).join(', ')}; ${oiled} of them match an oil-hole name ` +
      `[${[...names].slice(0, 6).join(', ')}] against ${bearings} bearing endpoints (4 camshafts x ${CAM.bearings.length} stations, ` +
      `${MAIN_CAPS_X.length} main caps, ${SPEC.cylinders.length} rod bearings)`
  );
  assert.ok(oiled >= bearings, `${oiled} oil-hole parts beside ${bearings} bearing endpoints: a shell with no visible hole is not a bearing, and issue #8's v8 row A1-G10 closes only when every shell has one and a connected path from the pump reaches it`);
});

// Active, not todo: this law gates numbers SPEC itself publishes, and the drill stands they
// pin are not typed from a drawing - each one is the stand a sampled drilling at its own
// radius held in the drawn casting, recorded in tmp/v12-6c-routes.out (output-sha256
// 61b4b60d0224f772431ece902145e6f6e5fd209f37191f3852bea35bb3e5fb06): the same record that
// names what was rejected (an inboard flank riser 0.00 cm off the opposite bank's press-fit
// liner, a rail gallery at 26.30 or above breaching 120 drawn fasteners, and the same
// gallery 0.60 lower with only 0.20 cm of iron around the way).
test('A1-G10 derived for V12: the published oil row is derived from the casting it is bored in - gallery stand, drill radii, every feed stand inside the band it is bored in, and the wall each way leaves', () => {
  const O = SPEC.oil;
  assert.ok(O, 'SPEC.oil is not published on this tree: no gallery stand, no drill radius and no feed way is a fact of this build');
  const BAND = OD - ID; // 2.2 cm of casting wall around the crankcase
  assert.equal(O.galleryR, (ID + OD) / 2, `the main gallery must stand mid of the ${ID}..${OD} casting wall band, not off centre`);
  for (const [face, left] of [['the drum OD', OD - (O.galleryR + O.galleryDrill)], ['the crankcase ID', O.galleryR - O.galleryDrill - ID]])
    assert.ok(left >= O.galleryWallMin - 1e-9, `the ${O.galleryDrill} cm gallery bore leaves only ${left.toFixed(4)} cm to ${face} of the ${BAND.toFixed(2)} cm band: the row publishes ${O.galleryWallMin} cm of casting wall, and a way that thins its own wall is not a bored passage`);
  assert.ok(O.galleryDrill > 0 && O.feedDrill > 0 && O.riserDrill > 0, 'every way of this network is bored at a published drilling radius; a zero radius is no drilling');
  assert.ok(O.galleryHalfX > 0 && O.galleryHalfX < DECK_END_X, `the gallery must stop inside the block end faces at +/-${DECK_END_X}, it runs to +/-${O.galleryHalfX}`);
  assert.ok(B.boreWallHalf < O.flankOut && O.flankOut + O.riserDrill < B.deckHalfWidth, `the block flank riser must be bored inside the drawn support column ${B.boreWallHalf}..${B.deckHalfWidth} with its own ${O.riserDrill} cm removed, it stands at ${O.flankOut}`);
  const deckFace = B.deckA + H.gasketT;
  assert.ok(deckFace + O.feedDrill < O.headGalleryA && O.headGalleryA + O.feedDrill < H.railTopA, `the head cam gallery must be bored inside the deck rail between its machined faces ${deckFace}..${H.railTopA} with the way radius clear of both, it stands at along ${O.headGalleryA}`);
  assert.ok(H.gasketId + O.feedDrill < O.headGalleryOut && O.headGalleryOut + O.feedDrill < H.gasketOd, `the head gallery must stand inside the ${H.gasketId}..${H.gasketOd} clamping band it is bored in, clear of both faces by the way radius, it stands at out ${O.headGalleryOut}`);
  assert.ok(O.crossoverX > 0 && O.crossoverX < DECK_END_X, `the fore/aft crossover has to be bored through the port bulkhead inside the block end face at +/-${DECK_END_X}, it stands at x ${O.crossoverX}`);
  const camBore = CAM.bearingR + H.bossClr;
  const camA = camAxisBank('L', 'intake')[0];
  assert.equal(O.camFeedTopA, camA - (camBore + O.feedDrill), `the cam riser cap must land exactly on the machined ${camBore} cm cam bore at along ${camA}: ${camA} - (${camBore} + ${O.feedDrill}) is that plane, the row publishes ${O.camFeedTopA}`);
  assert.ok(O.camFeedOutOff > 0, 'the cam riser must stand off its own cam line by a published amount');
  assert.equal(O.mainShellR, SPEC.crank.mainRadius + 0.05 + 0.7, 'the main feed terminates on the bore src/render/block.js machines for a main shell, and that bore is derived from the crank main radius');
  assert.equal(O.mainStandOff, O.feedDrill, 'the main feed cap stands off the machined shell by exactly its own drill radius, so its opening face sits on the shell it feeds');
  const floorZ = B.panRailZ - O.panDepth;
  assert.ok(O.pickupClr > 0 && floorZ + O.pickupClr < B.panRailZ - O.feedDrill, `the pickup screen must hang ${O.pickupClr} cm clear of the drawn pan floor and stay under the pan-rail plane at ${B.panRailZ}`);
  const standR = Math.hypot(0, floorZ + O.pumpClr);
  assert.ok(floorZ + O.pumpClr < B.panRailZ && standR > OD + O.feedDrill, `the pump body must stand inside the sump volume under the pan rail and clear of the ${OD} cm drum iron it bores into: its axis sits at radius ${standR.toFixed(2)}`);
  console.log(`oil row audit: gallery ${O.galleryR} r bored ${O.galleryDrill} at x +/-${O.galleryHalfX} leaving ${(O.galleryR - O.galleryDrill - ID).toFixed(2)}..${(OD - O.galleryR - O.galleryDrill).toFixed(2)} cm of wall; feeds ${O.feedDrill} / risers ${O.riserDrill} at flank ${O.flankOut}, head gallery along ${O.headGalleryA} out ${O.headGalleryOut}, cam riser to along ${O.camFeedTopA} off the cam line by ${O.camFeedOutOff}, crossover at x ${O.crossoverX}; sump floor ${floorZ}, pickup ${O.pickupClr} and pump ${O.pumpClr} cm off it`);
});

// Blocked on issue #119's valve-row re-proportioning in v8 and, on this tree, on a drilled
// crank: the published rod feed ways run through the crank's own metal, and src/render/
// cranktrain.js turns the journals and pins with no bore in them, so the through-crank leg
// is a route here and not yet a drawn drilling. Kept as a todo clause printing the
// measurement, exactly as issue #119's plug-room laws are kept.
test('A1-G10 derived for V12: the crank this build turns carries the drilled way its rod bearings are fed through', { todo: true }, async () => {
  const units = engineUnits(proxyMaterials());
  const crank = units.cranktrain?.isObject3D ? units.cranktrain : units.cranktrain?.group;
  assert.ok(crank, 'no drawn cranktrain unit to measure');
  const drilled = [];
  crank.traverse((o) => { if (o.isMesh && /drill|bore-holes|oil|way/i.test(o.name)) drilled.push(o.name); });
  let journals = 0;
  const pins = [];
  crank.traverse((o) => {
    if (!o.isMesh) return;
    if (/^main-/.test(o.name)) journals += 1;
    if (/^pin-s/.test(o.name)) pins.push(o.name);
  });
  console.log(`crank drilling audit: the drawn crank turns ${journals} main journals and ${pins.length} pins with ${drilled.length} drilled/void-named solid(s) on it; ${SPEC.cylinders.length} rod feeds are published through its metal, each ending ${C.pinRadius + (SPEC.rod.bigEndRadius - C.pinRadius) / 2} cm off the axis mid the ${SPEC.rod.bigEndRadius - C.pinRadius} cm pin film`);
  assert.ok(drilled.length >= pins.length, `${drilled.length} drilled solid(s) on a crank carrying ${pins.length} pins fed by ${SPEC.cylinders.length} published rod ways: a rod bearing fed through a crank with no drilling in it is fed by promise, not by a passage`);
});

// ---- the published oil and bearing rows (slice 2H, issue #125) ----
// Active, not todo: these two laws gate numbers SPEC itself publishes, so they can be
// measured on this tree today.

test('A1-G7 derived for V12: the published cam bearing stack re-derives the head bore this tree already machines from the journal plus two published walls, and the lobe nose it has to let through is bigger than that bore', () => {
  const S = SPEC.cam.bearing;
  assert.ok(S, 'SPEC.cam.bearing is not published on this tree: the cam bearing is a cast collar with no published film, shell wall or oil way');
  assert.equal(S.journalR, H.camJournalRadius, 'the bearing surface is the camshaft journal this build already publishes');
  assert.ok(S.oilFilm > 0 && S.shellWall > 0 && S.castWall > 0, 'a shell is a film and two walls: film, shell wall, casting wall');
  assert.ok(Math.abs(S.boreR - CAM.bearingR) < 1e-12, `the bored line must be the journal ${S.journalR} plus the film ${S.oilFilm} plus the shell wall ${S.shellWall} = ${S.boreR.toFixed(4)}, and that has to re-derive the ${CAM.bearingR} cm bore src/render/heads.js machines in every boss`);
  assert.equal(S.boreClr, H.bossClr, 'the clearance the head casts around the line-bored shell is the published boss clearance');
  assert.ok(S.castWall > S.shellWall, `the head casting has to be thicker (${S.castWall}) than the replaceable shell (${S.shellWall}) it carries`);
  assert.ok(S.oilHoleR <= OIL.feedDrill, `the oil way drilled through a shell (${S.oilHoleR}) cannot be wider than the feed drilling that supplies it (${OIL.feedDrill})`);
  assert.ok(S.half === CAM.bearingHalf && S.capTabInset < S.half, `the shell is ${S.half} cm wide and its cap tab is inset ${S.capTabInset} from that width`);
  assert.ok(S.wrenchClr > 0 && S.capBoltR > 0 && S.capBoltAcrossR > S.capBoltR, 'a split cap needs a bolt, a bolt hole and the clearance a socket stands in');
  assert.equal(S.noseReach, H.camBaseRadius + SPEC.valves.maxLift, 'the lobe nose is the published base circle plus full lift');
  assert.ok(S.noseReach > S.boreR + S.boreClr, `the ${S.noseReach} cm nose is ${(S.noseReach - S.boreR - S.boreClr).toFixed(2)} cm wider than the ${(S.boreR + S.boreClr).toFixed(2)} cm bore: no shaft can be pushed through a full 360 deg collar at that station, which is why a bearing here is a shell under a split cap and not a cast ring`);
  // the drilled azimuth is derived, not typed: SPEC.cam.bearing.oilFeed is SPEC.oil's own
  // cam riser stand, and src/engine/bearings.js turns it into the azimuth of each cam line
  assert.equal(S.oilFeed.topA, OIL.camFeedTopA, 'the bearing row and the oil row have to read one measured stand, not two typed ones');
  assert.equal(S.oilFeed.outOff, OIL.camFeedOutOff, 'the same stand for the same riser');
  const az = camOilAz(camAxisBank('L', 'exhaust')[1]);
  const azIn = camOilAz(camAxisBank('L', 'intake')[1]);
  assert.ok(Math.abs(az.cradle - (180 - Math.atan2(OIL.camFeedOutOff, -(OIL.camFeedTopA - camAxisBank('L', 'intake')[0])) * 180 / Math.PI)) < 1e-9, 'the drilled azimuth is atan2 of that stand off the cam line');
  assert.ok(Math.sign(Math.sin(az.cradle * Math.PI / 180)) !== Math.sign(Math.sin(azIn.cradle * Math.PI / 180)), 'each cam line of a bank is fed from its own outboard side, so the two lines of a bank cannot share one drilled azimuth');
  console.log(`bearing stack audit: journal ${S.journalR} + film ${S.oilFilm} + shell ${S.shellWall} = line ${S.boreR} (= SPEC.cam.bearingR ${CAM.bearingR}), + boss clearance ${S.boreClr} = ${(S.boreR + S.boreClr).toFixed(2)} machined bore, + casting wall ${S.castWall} = ${(S.boreR + S.boreClr + S.castWall).toFixed(2)} column face; nose ${S.noseReach}, oil hole ${S.oilHoleR} in a ${S.oilBandDeg} deg band, drilled at ${az.cradle.toFixed(4)}/${az.cap.toFixed(4)} deg for an exhaust cam line and ${azIn.cradle.toFixed(4)}/${azIn.cap.toFixed(4)} for an intake one`);
});
