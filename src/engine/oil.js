// The published V12 oil network - issue #125 slice 2H, the model issue #8's v8 row A1-G10
// closes on, adapted to this engine's own geometry (test/oil.test.mjs measures every claim).
//
// One route per bored way: a centrelines polyline in WORLD coordinates plus the radius it is
// bored at. Every stand is either a published SPEC.oil row or derived from published geometry
// here; test/support/oil-iron.mjs then samples each route against the analytic map of the
// drawn casting and demands the drilling at its own radius, and test/oil.test.mjs walks the
// `from` chain of every feed back to the pump. Nothing in this file reads the render tree, and
// nothing here measures: the oracle lives in test/, which keeps the proof independent of what
// it proves.
//
// The stands themselves were measured, not typed. tmp/v12-6c-routes.out output-sha256
// 61b4b60d0224f772431ece902145e6f6e5fd209f37191f3852bea35bb3e5fb06 measured each way on its
// own against the drawn casting: gallery 321/321 samples holding its 0.50 cm bore, 7/7 main
// feeds, 12/12 flank risers from their foot up the column, 4/4 fore/aft crossovers, 4/4 head
// galleries clear of the 120 drawn head bolts by 0.83 cm, 36/36 cam risers, 4/4 sump ways, 0 of
// the sampled points standing in VOID. That record also names what was rejected: an inboard
// flank riser 0.00 cm off the opposite bank's press-fit liner, a rail gallery at along 26.30
// breaching 120 drawn fasteners, and the same gallery 0.60 cm lower with only 0.20 cm of iron
// left around the way.
//
// How a way joins the way that feeds it is measured apart from the way itself, because that is
// where a network fails and an isolated passage does not. tmp/v12-6e-flankriser.out
// output-sha256 c8ead0ce01d08d63e215f14a0cb55190ce1da5cce837dc25e1020378c5ab82dc: a straight
// drilling cannot run from the gallery's stand (r 10.50 at 150.00 deg in either bank's own
// frame) to the outboard flank column (36.02 deg) - the chord between two band points 113.98
// deg apart dips to 5.71 cm off the crank axis, inside the 9.40 cm crankcase bore, and 77 of
// its 166 samples do not hold the 0.25 cm way. Cored along the band it holds at all 12 risers
// with 0.72 cm to the nearest drawn volume, the press-fit liner. tmp/v12-6e-camfeedreach.out
// output-sha256 51279a542264da4d0f4425525166223f095e6dbe204f15d87cf890fb97df5021 marched each
// cam feed's last leg in along the azimuth its own shell is drilled at: a 0.30 cm way holds to
// 2.40 cm off the cam line (ball 0.350), only a 0.25 cm way at 2.30, and the machined 2.10 cm
// bearing bore face reads ball 0.050 - so every cam feed caps at 2.40, where its own drilling
// breaks that face at the shell's oil hole instead of stopping 0.46 cm short of it.
import {
  SPEC, MAIN_CAPS_X, STATIONS, DECK_END_X, OD, ID, camAxisBank, bankPoint, bankUp, bankOut,
  polarDir, DEG,
} from './spec.js';
import { camOilAz } from './bearings.js';

const B = SPEC.block;
const H = SPEC.head;
const C = SPEC.crank;
const CAM = SPEC.cam;
const OIL = SPEC.oil;
const BRG = SPEC.cam.bearing;

const GAL_R = OIL.galleryR;
const FEED = OIL.feedDrill;
const RISER = OIL.riserDrill;
const FACE = B.deckA + H.gasketT; // 24.25: the head deck face the block deck stands on
const CAM_A = camAxisBank('L', 'exhaust')[0]; // 35.5945: both cam lines of a bank ride this plane
const SUMP_FLOOR_Z = B.panRailZ - OIL.panDepth; // -14.6: the drawn pan floor
const CAM_BORE_R = CAM.bearingR + H.bossClr; // 2.10: the machined cam bearing bore
const VALVES = ['intake', 'exhaust'];
const BANKS = ['L', 'R'];

/** bank-local (along, out, station x) -> world [x, y, z], the frame the published routes use. */
const wp = (bank, along, out, x) => {
  const q = bankPoint(bank, along, out, x);
  return [q.x, q.y, q.z];
};

/** The nearest drawn main cap bearing to a crank station: where a rod feed is fed from. */
const mainAt = (x) => MAIN_CAPS_X.reduce((m, c) => (Math.abs(c - x) < Math.abs(m - x) ? c : m), MAIN_CAPS_X[0]);

/** A world point's azimuth in a bank's own frame: deg, 0 = the bank's up, turning outboard. */
const azOff = (bank, p) => {
  const u = bankUp(bank), o = bankOut(bank);
  const a = p[0] * u[0] + p[1] * u[1] + p[2] * u[2];
  const b = p[0] * o[0] + p[1] * o[1] + p[2] * o[2];
  return (Math.atan2(b, a) / DEG + 360) % 360;
};

/**
 * The stand a bank's outboard flank column sits at on the wall band: the azimuth at which a
 * way at out OIL.flankOut crosses r GAL_R.
 */
const columnAz = (out) => Math.atan2(out, Math.sqrt(GAL_R * GAL_R - out * out)) / DEG;

/**
 * The way from the gallery to a bank's flank column, cored along the drawn wall band at
 * r GAL_R in 20 deg turns: from the gallery's own stand (150.00 deg in either bank's frame) to
 * that column (36.02 deg). It follows the band because a straight drilling cannot: the chord
 * between two band points 113.98 deg apart dips to GAL_R * cos(56.99 deg) = 5.71 cm off the
 * crank axis, inside the 9.40 cm crankcase bore. Recorded in tmp/v12-6e-flankriser.out
 * (output-sha256 c8ead0ce01d08d63e215f14a0cb55190ce1da5cce837dc25e1020378c5ab82dc) it measured
 * both -
 * 77 of 166 samples of the straight chord do not hold a RISER cm way (ball 0.150 in crankcase,
 * then ball 0.000 in VOID), while the band-following way holds it at all 12 risers with 0.72 cm
 * to the nearest drawn volume, the press-fit liner.
 */
const bandWrap = (bank, x) => {
  const from = azOff(bank, [x, 0, -GAL_R]);
  const to = columnAz(OIL.flankOut);
  const turn = ((to - from + 540) % 360) - 180;
  const step = 20, out = [];
  for (let a = from + Math.sign(turn) * step; Math.sign(turn) > 0 ? a < to : a > to; a += Math.sign(turn) * step)
    out.push(wp(bank, GAL_R * Math.cos(a * DEG), GAL_R * Math.sin(a * DEG), x));
  out.push(wp(bank, GAL_R * Math.cos(to * DEG), GAL_R * Math.sin(to * DEG), x));
  return out;
};

const gallery = {
  id: 'oil-gallery',
  kind: 'gallery',
  drillR: OIL.galleryDrill,
  from: `oil-sump-x${OIL.pickupX}`,
  boredIn: 'the crankcase wall band, bored along x at r 10.50 mid of 9.40..11.60',
  path: [[OIL.galleryHalfX, 0, -GAL_R], [-OIL.galleryHalfX, 0, -GAL_R]],
};

const pump = {
  id: 'oil-pump',
  kind: 'pump',
  drillR: 0,
  inAir: true,
  axis: [OIL.pickupX, 0, SUMP_FLOOR_Z + OIL.pumpClr],
  stands: `inside the drawn oil pan, ${(OD - (SUMP_FLOOR_Z + OIL.pumpClr)).toFixed(2)} cm below the ${OD} cm crankcase drum OD and ${Math.abs(B.panRailZ - (SUMP_FLOOR_Z + OIL.pumpClr)).toFixed(2)} cm under the pan-rail plane`,
  path: [[OIL.pickupX, 0, SUMP_FLOOR_Z + OIL.pumpClr], [OIL.pickupX, 0, -OD]],
};

const pickup = {
  id: 'oil-pickup',
  kind: 'pickup',
  drillR: 0,
  inAir: true,
  from: pump.id,
  screen: [OIL.pickupX, 0, SUMP_FLOOR_Z + OIL.pickupClr],
  path: [[OIL.pickupX, 0, SUMP_FLOOR_Z + OIL.pickupClr], [OIL.pickupX, 0, -OD]],
};

/** The pump discharge way, and the gallery drains that run back down the same bore. */
const sumpFeeds = OIL.sumpDischargeXs.map((x) => ({
  id: `oil-sump-x${x}`,
  kind: x === OIL.pickupX ? 'pump-discharge' : 'gallery-drain',
  drillR: FEED,
  from: x === OIL.pickupX ? pickup.id : gallery.id,
  entrySamples: 2, // the bore opens through a hole in the pan flange onto the drum OD
  path: [[x, 0, -OD], [x, 0, -GAL_R]],
}));

const mainFeeds = MAIN_CAPS_X.map((x) => ({
  id: `oil-main-x${x}`,
  kind: 'main-feed',
  drillR: FEED,
  from: gallery.id,
  terminusSamples: 1, // the drill cap opens onto the drawn main shell it feeds
  feeds: `main-shell-x${x}`,
  path: [[x, 0, -GAL_R], [x, 0, -(OIL.mainShellR + OIL.mainStandOff)]],
}));

/** The 12 outboard block flank risers: gallery, wall band, then up the column to the deck. */
const flankRisers = [];
for (const bank of BANKS) for (const s of STATIONS) {
  const o = OIL.flankOut; // mid of the drawn support column 5.35..7.00
  flankRisers.push({
    id: `oil-flank-${bank}-${s}`,
    kind: 'flank-riser',
    drillR: RISER,
    from: gallery.id,
    feedsBank: bank,
    boredIn: `cored at r ${GAL_R.toFixed(2)} along the crankcase wall band from the gallery to the outboard column at out ${o}, then up that column`,
    path: [
      [s, 0, -GAL_R],
      ...bandWrap(bank, s),
      wp(bank, 14, o, s),
      wp(bank, 20, o, s),
      wp(bank, B.deckA - RISER, o, s),
    ],
  });
}

/** The 4 head cam galleries, bored along x in the deck rail between its machined faces. */
const headGalleries = [];
for (const bank of BANKS) for (const valve of VALVES) {
  const o = valve === 'exhaust' ? OIL.headGalleryOut : -OIL.headGalleryOut;
  headGalleries.push({
    id: `oil-head-${bank}-${valve}`,
    kind: 'head-gallery',
    drillR: FEED,
    from: `oil-flank-${bank}-${STATIONS[0]}`,
    path: [wp(bank, OIL.headGalleryA, o, DECK_END_X), wp(bank, OIL.headGalleryA, o, -DECK_END_X)],
  });
}

/** The fore/aft crossovers: outboard rail to inboard rail through the port bulkhead. */
const crossovers = [];
for (const bank of BANKS) for (const [end, x] of [['fore', OIL.crossoverX], ['aft', -OIL.crossoverX]]) {
  crossovers.push({
    id: `oil-cross-${bank}-${end}`,
    kind: 'crossover',
    drillR: FEED,
    from: `oil-head-${bank}-exhaust`,
    path: [wp(bank, OIL.headGalleryA, OIL.headGalleryOut, x), wp(bank, OIL.headGalleryA, -OIL.headGalleryOut, x)],
  });
}

/**
 * The 36 cam bearing feed risers. Each one stands 0.90 cm off its own cam line, inside the
 * 1.25 cm column band, runs up from the head deck face through the rail gallery it crosses,
 * and then turns onto the radial its own bearing shell is drilled at: the last leg runs in
 * along that azimuth to CAM_BORE_R + FEED off the cam line, where the way's own drilling
 * breaks the machined 2.10 cm bearing bore exactly at the shell's oil hole.
 */
const camFeeds = [];
for (const bank of BANKS) for (const valve of VALVES) {
  const O = camAxisBank(bank, valve)[1];
  const out = Math.sign(O) * (Math.abs(O) + OIL.camFeedOutOff);
  const az = camOilAz(O).cradle; // the half of the split tunnel this cam line's riser stands in
  const dir = [Math.cos(az * DEG), Math.sin(az * DEG)]; // [dAlong, dOut] off this cam line
  const capR = CAM_BORE_R + FEED; // 2.40: how deep a FEED cm way may stand, measured
  for (const bx of CAM.bearings) {
    camFeeds.push({
      id: `oil-cam-${bank}-${valve}-x${bx}`,
      kind: 'cam-feed',
      drillR: FEED,
      from: `oil-head-${bank}-${valve}`,
      bank,
      valve,
      bx,
      azimuth: az,
      entrySamples: 1, // the foot is fed through the deck by the block flank riser beneath it
      terminusSamples: 1, // the tip is the point that breaks the bearing bore
      feeds: `shell-${bank}-${valve}-${bx}`,
      path: [
        wp(bank, FACE + 0.15, out, bx),
        wp(bank, OIL.headGalleryA, out, bx),
        wp(bank, 30, out, bx),
        wp(bank, OIL.camFeedTopA, out, bx),
        wp(bank, CAM_A + capR * dir[0], O + capR * dir[1], bx),
      ],
    });
  }
}

/**
 * The 12 through-crank rod feeds. These are bored in the crank's own rotating metal, which the
 * casting map does not describe: each starts on the main journal axis it is fed from, runs out
 * its own throw to the pin bore, along that bore to the rod's own x, and opens mid the film
 * the drawn rod big end rides on.
 */
const rodFeeds = SPEC.cylinders.map((cyl) => {
  const s = STATIONS[cyl.station];
  const az = C.pinAz[cyl.station];
  const dir = polarDir(az); // crank axis -> this pin's own axis
  const main = mainAt(s);
  const x = s + (cyl.bank === 'R' ? 1 : -1) * C.rodOff;
  const film = SPEC.rod.bigEndRadius - C.pinRadius;
  const mid = C.pinRadius + film / 2;
  return {
    id: `oil-rod-cyl${cyl.num}`,
    kind: 'rod-feed',
    drillR: FEED,
    from: `oil-main-x${main}`,
    inCrank: true,
    x,
    cyl: cyl.num,
    feeds: `rod-cyl${cyl.num}`,
    path: [
      [main, 0, 0],
      [x, 0, 0],
      [x, C.radius * dir[1], C.radius * dir[2]],
      [x, (C.radius - mid) * dir[1], (C.radius - mid) * dir[2]],
    ],
  };
});

export function oilModel() {
  return {
    pump,
    pickup,
    gallery,
    sumpFeeds,
    mainFeeds,
    flankRisers,
    headGalleries,
    crossovers,
    camFeeds,
    rodFeeds,
    stands: { sumpFloorZ: SUMP_FLOOR_Z, deckFace: FACE, camPlane: CAM_A, camBoreR: CAM_BORE_R },
  };
}
