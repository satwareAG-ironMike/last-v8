// Block casting topology: every decomposed solid must mate exactly with the
// crankcase drum (no floating parts) and every junction point is pure math.
// The renderer (src/render/block.js) builds these solids from these helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPEC,
  BANKS,
  DEG,
  OD,
  ID,
  arcHalfDepth,
  arcHalfWidth,
  idHalfDepth,
  supportColumn,
  mainCapLug,
  MAIN_CAPS_X,
  STATION_JOINTS_X,
  panFlangeHalfWidth,
  endDiscFaceX,
  bankPoint,
} from '../src/engine/spec.js';

const B = SPEC.block;
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('design dimensions are the pinned real-world values', () => {
  assert.equal(OD, 11.6);
  assert.equal(ID, 9.4);
  assert.ok(near(arcHalfDepth(B.deckHalfWidth), 9.2499, 1e-3)); // column base chord depth
  assert.ok(near(idHalfDepth(B.boreWallHalf), 7.7297, 1e-3)); // web tangent at void wall
  assert.ok(near(panFlangeHalfWidth(11.15), 3.1996, 1e-3)); // pan flange half-width
  // seven caps, one per main bearing journal: five slab joints plus the fore/aft pair
  assert.deepEqual(MAIN_CAPS_X, [35.25, 22, 11, 0, -11, -22, -35.25]);
  assert.ok(near(B.deckA, 24.1) && near(B.boreStartA, 5.5) && near(B.pitch, 11));
  assert.equal(B.mainBossR, 4.6);
  assert.equal(B.aftMainBossR, 5.7);
  // crank counterweights swing only inside the drum bay, never near the end discs
  assert.equal(B.counterBayHalfX, B.stations[0] + SPEC.crank.counterLobeHalfX + 0.35);
  assert.ok(B.counterBayHalfX < endDiscFaceX(), 'the counter bay must stop inside the casting');
  assert.ok(SPEC.crank.counterRadius < ID, 'counterweights must clear the drum shell');
});

test('chord helpers land exactly on the OD circle', () => {
  // deck-corner column base: out = deckHalfWidth on the OD
  const d = arcHalfDepth(B.deckHalfWidth);
  assert.ok(near(Math.hypot(d, B.deckHalfWidth), OD), `hypot=${Math.hypot(d, B.deckHalfWidth)} OD=${OD}`);
  // pan flange chord at z = -11.15 on the OD
  const w = arcHalfWidth(11.15);
  assert.ok(near(Math.hypot(w, 11.15), OD), `hypot=${Math.hypot(w, 11.15)}`);
});

test('support columns mate the OD and clear the crankcase void', () => {
  const col = supportColumn('L');
  assert.ok(near(col.rOuterBottom, OD), 'outer bottom corner must sit on the OD cylinder');
  // inner bottom corner must be inside the casting annulus, never in the void
  assert.ok(col.rInnerBottom > ID, `inner corner ${col.rInnerBottom} intrudes into the void`);
  assert.ok(col.rInnerBottom < OD, 'inner corner pokes out of the casting');
  assert.ok(near(col.along1, B.deckA), 'column top is the deck face');
  assert.ok(near(col.out1, B.deckHalfWidth), 'column outboard face is the deck edge');
  // bore tunnel wall must leave metal between liner OD and column inner face
  assert.ok(B.boreWallHalf > B.boreShellRadius, 'no wall metal between tunnel and column');
});

test('inboard webs bridge the banks with exact tangency at the void edge', () => {
  const aWeb = idHalfDepth(B.boreWallHalf); // where the web inner corner touches ID
  assert.ok(near(Math.hypot(aWeb, B.boreWallHalf), ID), 'web inner corner must ride the void wall');
  // the same bottom face, at the outboard corner, is embedded in the drum annulus
  const rOut = Math.hypot(aWeb, B.deckHalfWidth);
  assert.ok(rOut > ID && rOut < OD, `web outer corner r=${rOut} not embedded in casting`);
  // web reaches up to the deck on both banks (mirrored world corners)
  const pL = bankPoint('L', B.deckA, -B.deckHalfWidth);
  const pR = bankPoint('R', B.deckA, -B.deckHalfWidth);
  assert.ok(near(pL.y, -pR.y, 1e-9) && near(pL.z, pR.z, 1e-9), 'web deck corners must mirror');
  // deck corner world position, from the 60 deg bank azimuth: y = a sin az + o cos az
  const az = BANKS.R.az * DEG;
  assert.ok(near(pR.y, B.deckA * Math.sin(az) - B.deckHalfWidth * Math.cos(az), 1e-9));
  assert.ok(near(pR.z, B.deckA * Math.cos(az) + B.deckHalfWidth * Math.sin(az), 1e-9));
});

test('liner bottom is buried in the drum wall, not floating in the bay', () => {
  const a = idHalfDepth(B.boreShellRadius + B.linerWallCm); // the liner OD slips into the walls
  // just above the ID crossing the liner OD sits inside the casting annulus
  const r = Math.hypot(a + 0.5, B.boreShellRadius + B.linerWallCm);
  assert.ok(r > ID && r < OD, `liner embed point r=${r} not in annulus`);
  // liner top is flush with the deck
  assert.ok(near(B.deckA, SPEC.head.seatA), 'liner top must end at the deck/seat plane');
});

test('main caps ride the void wall and sit at slab joints and slab centres', () => {
  const lug = mainCapLug();
  assert.ok(near(lug.rCorner, ID, 0.02), `cap corner r=${lug.rCorner} must bear on the void wall`);
  assert.ok(lug.zBottom < -ID, 'cap must protrude below the void into the pan rail zone');
  assert.ok(lug.zBottom > -OD, 'cap must stay inside the casting OD envelope');
  // interior caps at the slab joints between two cylinder stations
  assert.deepEqual(
    MAIN_CAPS_X.filter((c) => Math.abs(c) <= B.stations[0] + B.pitch / 2),
    STATION_JOINTS_X
  );
  // fore/aft caps: symmetric, each inside its own end slab
  const xFront = B.stations[0] + B.pitch / 2;
  const xRear = B.stations.at(-1) - B.pitch / 2;
  assert.equal(MAIN_CAPS_X[0], xFront + B.slabFront / 2);
  assert.ok(MAIN_CAPS_X.at(-1) < xRear && MAIN_CAPS_X.at(-1) > xRear - B.slabRear, 'aft cap inside aft slab');
  // symmetric about x = 0
  assert.equal(MAIN_CAPS_X[0], -MAIN_CAPS_X.at(-1));
  assert.equal(MAIN_CAPS_X[1], -MAIN_CAPS_X.at(-2));
});

test('pan flange width is the OD chord at the bolt plane', () => {
  const w = panFlangeHalfWidth(11.15);
  assert.ok(near(Math.hypot(w, 11.15), OD));
  assert.ok(w < B.boreWallHalf, 'pan must be narrower than the bore walls');
  // pan rails (flat pads z -11.6..-11.15) embed into the drum along their length
  assert.ok(Math.hypot(1.5, 11.4) > ID && Math.hypot(1.5, 11.4) < OD, 'rail embed point not in annulus');
});

test('union sanity: every block solid family is anchored on the drum shell', () => {
  // drum shell x range equals station-slab x range; end discs close it
  const xFront = B.stations[0] + B.pitch / 2;
  const xRear = B.stations.at(-1) - B.pitch / 2;
  assert.equal(xFront - xRear, B.stations.length * B.pitch); // six station slabs
  assert.equal(xFront + B.slabFront, 37.5); // fore end face
  assert.equal(xRear - B.slabRear, -37.5); // aft end face
  // webs stand on the void wall at the tangent along-value the renderer uses
  assert.ok(idHalfDepth(B.boreWallHalf) < arcHalfDepth(B.boreWallHalf), 'web tangent is below column tangent');
});

// ---- derived from issue #8 row A1-G4 (closed water jackets, coolant through the heads)
// Slice 2M (issue #125) closes the todo: every plane below was measured on the drawn tree first -
// the jacket band and its six walls in tmp/v12-219-jacket-walk2.out, tmp/v12-222-window-hardware3.out, tmp/v12-223-window-inside.out, the head troughs and
// their feed bores in tmp/v12-240-leg-open.out, tmp/v12-241-riser-scan.out, tmp/v12-246-riser-mid.out, tmp/v12-247.
test('A1-G4 derived for V12: SPEC publishes the walls a water jacket is cast in, so a jacket has a land, a skin, a web, a floor plane and a crown plane', () => {
  const C = SPEC.coolant;
  const H = SPEC.head;
  const OIL = SPEC.oil;
  assert.ok(C, `SPEC.coolant is ${JSON.stringify(C)} on this tree: a closed water jacket has no land, skin, web, jacket floor or crown plane to be cast to, and no coolant passage to carry through the heads. Issue #8's v8 row A1-G4 closes on exactly this row plus the block and head casting built to it (measured here: grep -niE "jacket|coolant|water" src/ hits nothing in src/engine or src/render but a gauge label)`);
  for (const k of ['landInCm', 'waterOutCm', 'waterInCm', 'floorClrCm', 'floorWallCm', 'deckBandCm', 'jacketFloorA', 'jacketCrownA'])
    assert.ok(typeof C[k] === 'number' && C[k] > 0, `SPEC.coolant.${k} is ${JSON.stringify(C[k])}: a casting wall a jacket is closed by has to be a positive number`);
  assert.ok(C.waterOutCm - C.waterInCm > 0.5, `the jacket would be ${C.waterOutCm - C.waterInCm} cm wide between land and skin: no water`);
  // Every plane is a published casting plane plus a published cast wall, so the jacket cannot be
  // moved by editing one number into a place the drawn iron does not have.
  assert.ok(near(B.linerWallCm, 0.15), `SPEC.block.linerWallCm is ${B.linerWallCm}: the drawn liner wall this tree presses into the bore wall columns is 0.15 (src/render/block.js, test/support/oil-iron.mjs)`);
  assert.ok(near(C.linerOdCm, B.boreShellRadius + B.linerWallCm), `the water land has to start at the press-fit liner OD: boreShellRadius ${B.boreShellRadius} + linerWallCm ${B.linerWallCm} = ${B.boreShellRadius + B.linerWallCm}, SPEC says ${C.linerOdCm}`);
  assert.ok(near(C.waterInCm, C.linerOdCm + C.landInCm), `water starts ${C.waterInCm} off the bore axis, the liner OD is ${C.linerOdCm} and the cast land claims ${C.landInCm}`);
  assert.ok(near(C.waterOutCm, B.deckHalfWidth - C.skinCm), `water stops at ${C.waterOutCm} out, the deck face is ${B.deckHalfWidth} wide and the casting skin claims ${C.skinCm}`);
  assert.ok(near(C.jacketFloorA, B.caseOuterRadius + C.floorClrCm), `the jacket floor plane is ${C.jacketFloorA}, the crankcase drum stands ${B.caseOuterRadius} and the clearance under the jacket claims ${C.floorClrCm}`);
  assert.ok(near(C.jacketCrownA, B.deckA - C.deckBandCm), `the jacket crown is ${C.jacketCrownA}, the machined deck face is ${B.deckA} and the deck band claims ${C.deckBandCm}`);
  assert.ok(near(C.jacketXHalfCm, B.counterBayHalfX - C.bayClrCm), `the jacket ends at x ${C.jacketXHalfCm}, the counter bay mouth opens at ${B.counterBayHalfX} and the end wall claims ${C.bayClrCm}`);
  // the closure claims the row measures: each one thinner than the iron the walk found behind it
  // (tmp/v12-219-jacket-walk2.out: land 0.41, skin 0.47, crown 1.01, floor 1.95 min, ends >= 0.45)
  assert.ok(C.wallMinCm > 0 && C.wallMinCm < C.landInCm && C.wallMinCm < C.skinCm, `wallMinCm ${C.wallMinCm} has to stand under both the land (${C.landInCm}) and the skin (${C.skinCm}) it is the closure claim for`);
  assert.ok(C.floorWallCm > 0 && C.floorWallCm < 1.95, `the jacket floor walk measured 1.95 cm of iron as its thinnest point (tmp/v12-219-jacket-walk2.out), so the row may not claim ${C.floorWallCm} of wall below the floor plane`);
  assert.ok(C.bandMinCm > 0 && C.bandMinCm <= C.waterOutCm - C.waterInCm, `a way narrower than ${C.bandMinCm} is not called a passage, and the jacket band is ${C.waterOutCm - C.waterInCm} wide`);
  assert.ok(C.railWallCm > 0 && C.railWallCm < 0.37, `the trough's rail-side wall is claimed at ${C.railWallCm}: tmp/v12-250-trough-tall.out walked 0.37 cm of iron between the water and the machined inboard face of the head rail, so the row may not claim more`);
  // the head half: a deck-level trough per cylinder, bored under the published head oil gallery
  assert.ok(near(C.headFloorA, B.deckA + H.gasketT), `the head's own deck face is ${B.deckA} + ${H.gasketT} of gasket = ${B.deckA + H.gasketT}, SPEC says ${C.headFloorA}`);
  assert.ok(near(C.headCrownA, OIL.headGalleryA - OIL.feedDrill - C.railClrCm), `the trough roof is ${C.headCrownA}: the head gallery axis sits at ${OIL.headGalleryA} bored at radius ${OIL.feedDrill}, so its cavity floor is ${OIL.headGalleryA - OIL.feedDrill} and the roof clearance claims ${C.railClrCm}`);
  assert.ok(near(C.headTroughFloorA, C.headFloorA + C.throatCm), `the trough floor is ${C.headTroughFloorA}: it is the head deck face ${C.headFloorA} plus the ${C.throatCm} cm feed throat bored down from it`);
  // Both walls that bound the trough in `a` are the 0.125 cm walk target this slice measured
  // against everywhere: tmp/v12-250-trough-tall.out-trough-tall.out reads 0.125 cm of iron from the floor down to
  // the head's own deck face and 0.125 cm from the roof up to the gallery cavity. So the passage is
  // exactly as tall as the published oil layout allows, which is what the pending line names.
  assert.ok(near(C.railClrCm, 0.125) && near(C.throatCm, 0.125), `the trough is closed by a ${C.throatCm} cm floor wall and a ${C.railClrCm} cm roof wall: the walk measured 0.125 cm of iron on both faces (tmp/v12-250-trough-tall.out), so the row may not claim more`);
  const troughHeight = C.headCrownA - C.headTroughFloorA;
  assert.ok(troughHeight + 1e-9 >= C.bandMinCm, `the trough would be ${troughHeight} cm tall between its floor ${C.headTroughFloorA} and its roof ${C.headCrownA}: below the ${C.bandMinCm} cm way this row is willing to call a passage`);
  assert.ok(C.pending.open.some((l) => /headGalleryA/.test(l)), `SPEC.coolant.pending.open has to name the published plane that caps the trough depth (${JSON.stringify(C.pending.open)})`);
  assert.ok(C.headTroughHalfXcm > C.portHalfXcm, `a trough ${C.headTroughHalfXcm} cm half-wide has to be wider than the ${C.portHalfXcm} cm half-width of the bore that feeds it`);
  // the valley side only: the outboard band carries the 12 drawn oil flank risers (tmp/v12-222-window-hardware3.out)
  assert.equal(C.bands.length, 1, `this build casts one jacket band per bank side; the outboard band is in SPEC.coolant.pending, not in the network`);
  assert.equal(C.bands[0].id, 'valley', `the band has to be the valley side, measured free of drawn hardware in tmp/v12-222-window-hardware3.out`);
  assert.ok(near(C.bands[0].o0, -C.waterOutCm) && near(C.bands[0].o1, -C.waterInCm), `the valley band spans out ${C.bands[0].o0}..${C.bands[0].o1}, want ${-C.waterOutCm}..${-C.waterInCm}`);
  assert.ok(Array.isArray(C.pending.open) && C.pending.open.length > 0, `SPEC.coolant.pending.open is ${JSON.stringify(C.pending.open)}: what this row does not model has to be stated in the table that places the water`);
});

test('renderer instantiation: block builds as one group inside the design envelope', async () => {
  const { createBlock } = await import('../src/render/block.js');
  const THREE = await import('three');
  const fakeMats = {};
  for (const name of ['castIronBlock', 'boreWall', 'bearingShell', 'fastenerDark', 'paintedGraphite', 'brass'])
    fakeMats[name] = new THREE.MeshStandardMaterial({ name });
  const block = createBlock(fakeMats);
  const meshes = [];
  block.traverse((o) => o.isMesh && meshes.push(o));
  assert.ok(meshes.length >= 60, `too few solids: ${meshes.length}`);
  const bb = new THREE.Box3().setFromObject(block);
  const az = BANKS.R.az * DEG;
  // x: the end discs; y: the outboard deck corner of a bank; z: the inboard one
  const E = {
    x: endDiscFaceX(),
    y: B.deckA * Math.sin(az) + B.deckHalfWidth * Math.cos(az),
    zLo: -15.05,
    zHi: B.deckA * Math.cos(az) + B.deckHalfWidth * Math.sin(az),
  };
  assert.ok(
    Math.abs(bb.min.x + E.x) < 0.2 && Math.abs(bb.max.x - E.x) < 0.2 &&
    Math.abs(bb.min.y + E.y) < 0.3 && Math.abs(bb.max.y - E.y) < 0.3 &&
    Math.abs(bb.min.z - E.zLo) < 0.3 && Math.abs(bb.max.z - E.zHi) < 0.35,
    `block bbox ${JSON.stringify([bb.min.x, bb.max.x, bb.min.y, bb.max.y, bb.min.z, bb.max.z])} want ${JSON.stringify([E.x, E.y, E.zLo, E.zHi])}`
  );
  for (const m of meshes) {
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i)))
        assert.fail(`${m.name}: NaN vertex`);
    }
  }
  // liners must sit at their own station x - one per bore, none stacked
  const wantX = Object.fromEntries(SPEC.cylinders.map((c) => [c.num, B.stations[c.station]]));
  assert.equal(Object.keys(wantX).length, 12);
  for (const [num, want] of Object.entries(wantX)) {
    const liner = meshes.find((m) => m.name === `liner-cyl${num}`);
    assert.ok(liner, `liner-cyl${num} missing`);
    const lbb = new THREE.Box3().setFromObject(liner);
    const cx = (lbb.min.x + lbb.max.x) / 2;
    assert.ok(Math.abs(cx - want) < 0.01, `liner-cyl${num} at x=${cx}, must be ${want}`);
  }
});
