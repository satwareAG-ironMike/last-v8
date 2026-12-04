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
import { SPEC, MAIN_JOURNALS, MAIN_CAPS_X, STATIONS, DECK_END_X, OD, ID, camAxisBank } from '../src/engine/spec.js';
import { engineUnits, proxyMaterials } from './support/engine-triangles.mjs';

const B = SPEC.block;
const H = SPEC.head;
const C = SPEC.cam;
const OIL = SPEC.oil;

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

// ---- the published oil and bearing rows (slice 2H, issue #125) ----
// Active, not todo: these two laws gate numbers SPEC itself publishes, so they can be
// measured on this tree today. The drill stands they pin are not typed from a drawing -
// each one is the stand a sampled drilling at its own radius held in the drawn casting,
// recorded in tmp/v12-4m-published.out (output-sha256
// 5e2451285d93c84a63e2b5abfb1d7b30f2208f0ffb0bc6bd29086a3f01d141ac): the same record
// that names what was rejected (an inboard flank riser 0.00 cm off the opposite bank's
// press-fit liner, a rail gallery at 26.30 or above breaching 120 drawn head bolts, and
// the same gallery 0.60 lower with only 0.20 cm of iron around the way).
test('A1-G10 derived for V12: the published oil row is derived from the casting it is bored in - gallery stand, drill radii, every feed stand inside the band it is bored in, and the wall each way leaves', () => {
  const O = SPEC.oil;
  assert.ok(O, 'SPEC.oil is not published on this tree: no gallery stand, no drill radius and no feed way is a fact of this build');
  const BAND = OD - ID; // 2.2 cm of casting wall around the crankcase
  assert.equal(O.galleryR, (ID + OD) / 2, `the main gallery must stand mid of the ${ID}..${OD} casting wall band, not off centre`);
  assert.ok(O.galleryDrill > 0 && 2 * O.galleryDrill + 2 * O.galleryWallMin <= BAND + 1e-9, `a ${O.galleryDrill} cm bore with a ${O.galleryWallMin} cm wall on each side needs ${2 * O.galleryDrill + 2 * O.galleryWallMin} cm of the ${BAND} cm band this block casts`);
  for (const [face, left] of [['the drum OD', OD - (O.galleryR + O.galleryDrill)], ['the crankcase ID', O.galleryR - O.galleryDrill - ID]])
    assert.ok(left >= O.galleryWallMin - 1e-9, `the gallery bore leaves only ${left.toFixed(4)} cm to ${face}: the row publishes ${O.galleryWallMin} cm of casting wall, and a way that thins its own wall is not a bored passage`);
  assert.ok(O.galleryHalfX > 0 && O.galleryHalfX < DECK_END_X, `the gallery must stop inside the block end faces at +/-${DECK_END_X}, it runs to +/-${O.galleryHalfX}`);
  assert.ok(O.feedDrill > 0 && O.riserDrill > 0, 'the feed and riser drill radii are the contract every route is sampled at');
  assert.ok(B.boreWallHalf < O.flankOut && O.flankOut + O.riserDrill < B.deckHalfWidth, `the block flank riser must be bored inside the drawn support column ${B.boreWallHalf}..${B.deckHalfWidth} with its own ${O.riserDrill} cm removed, it stands at ${O.flankOut}`);
  const deckFace = B.deckA + H.gasketT;
  assert.ok(deckFace + O.feedDrill < O.headGalleryA && O.headGalleryA + O.feedDrill < H.railTopA, `the head cam gallery must be bored inside the deck rail between its machined faces ${deckFace}..${H.railTopA} with the way radius clear of both, it stands at along ${O.headGalleryA}`);
  assert.ok(H.gasketId + O.feedDrill < O.headGalleryOut && O.headGalleryOut + O.feedDrill < H.gasketOd, `the head gallery must stand inside the ${H.gasketId}..${H.gasketOd} clamping band it is bored in, clear of both faces by the way radius, it stands at out ${O.headGalleryOut}`);
  assert.ok(O.crossoverX > 0 && O.crossoverX < DECK_END_X, `the fore/aft crossover has to be bored through the port bulkhead inside the block end face at +/-${DECK_END_X}, it stands at x ${O.crossoverX}`);
  const camBore = C.bearingR + H.bossClr;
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

test('A1-G7 derived for V12: the published cam bearing stack re-derives the head bore this tree already machines from the journal plus two published walls, and the lobe nose it has to let through is bigger than that bore', () => {
  const S = SPEC.cam.bearing;
  assert.ok(S, 'SPEC.cam.bearing is not published on this tree: the cam bearing is a cast collar with no published film, shell wall or oil way');
  assert.equal(S.journalR, H.camJournalRadius, 'the bearing surface is the camshaft journal this build already publishes');
  assert.ok(S.oilFilm > 0 && S.shellWall > 0 && S.castWall > 0, 'a shell is a film and two walls: film, shell wall, casting wall');
  assert.ok(Math.abs(S.journalR + S.oilFilm + S.shellWall - S.boreR) < 1e-12, `the bored line ${S.boreR} must be the journal plus the film plus the shell wall, got ${(S.journalR + S.oilFilm + S.shellWall).toFixed(4)}`);
  assert.ok(Math.abs(S.boreR - C.bearingR) < 1e-12, `the published stack must re-derive the ${C.bearingR} cm bore src/render/heads.js machines in every boss, it derives ${S.boreR.toFixed(4)}`);
  assert.equal(S.boreClr, H.bossClr, 'the clearance the head casts around the line-bored shell is the published boss clearance');
  assert.ok(S.castWall > S.shellWall, `the head casting has to be thicker (${S.castWall}) than the replaceable shell (${S.shellWall}) it carries`);
  assert.ok(S.oilHoleR <= OIL.feedDrill, `the oil way drilled through a shell (${S.oilHoleR}) cannot be wider than the feed drilling that supplies it (${OIL.feedDrill})`);
  assert.ok(S.half === C.bearingHalf && S.capTabInset < S.half, `the shell is ${S.half} cm wide and its cap tab is inset ${S.capTabInset} from that width`);
  assert.ok(S.wrenchClr > 0 && S.capBoltR > 0 && S.capBoltAcrossR > S.capBoltR, 'a split cap needs a bolt, a bolt hole and the clearance a socket stands in');
  assert.equal(S.noseReach, H.camBaseRadius + SPEC.valves.maxLift, 'the lobe nose is the published base circle plus full lift');
  assert.ok(S.noseReach > S.boreR + S.boreClr, `the ${S.noseReach} cm nose is ${(S.noseReach - S.boreR - S.boreClr).toFixed(2)} cm wider than the ${(S.boreR + S.boreClr).toFixed(2)} cm bore: no shaft can be pushed through a full 360 deg collar at that station, which is why a bearing here is a shell under a split cap and not a cast ring`);
  console.log(`bearing stack audit: journal ${S.journalR} + film ${S.oilFilm} + shell ${S.shellWall} = line ${S.boreR} (= SPEC.cam.bearingR ${C.bearingR}), + boss clearance ${S.boreClr} = ${(S.boreR + S.boreClr).toFixed(2)} machined bore, + casting wall ${S.castWall} = ${(S.boreR + S.boreClr + S.castWall).toFixed(2)} boss face; nose ${S.noseReach}, oil hole ${S.oilHoleR} at az ${JSON.stringify(S.oilAz)}`);
});
