// The procedural oil system - issue #8 addendum item 5, slice 8D-1: the NETWORK.
//
// One pump in each variant's own sump, its pickup screen in the pan, its discharge
// way bored into a main gallery, and from that gallery a feed drilling to every main
// bearing, through the crank to every rod bearing, up the block flank into the head
// deck rail and on to every cam bearing. Every route here is a published bore: a
// centrelines polyline plus the radius it is drilled at, derived from SPEC.oil, and
// test/oil.test.mjs law 7 samples each one against the drawn iron allowing ONLY the
// parts and oil spaces the route itself names. Nothing in this file reads the render
// tree; the oracle lives in test/support/oil-iron.mjs so the proof stays independent
// of what it proves.
//
// What is NOT here yet, and each clause is named rather than hidden:
//   SPEC.oil.pending.drawnHoles (#8)  - the drilled oil holes in the iron, and the list
//     is empty at this head: 8D-2b machined the 5 main shells (src/render/block.js),
//     slice 8Q-c machined the 5 OHV tunnel bushings with the same cut, the 56 DOHC cam
//     shells and their cradles are machined in src/render/heads.js, and slice 8Q-b3 bored
//     the crank way the rod bearings are fed through (src/render/cranktrain.js). Slice
//     8O-d removed the third clause this carried: each OHV head drills its own way through
//     the deck rail band (oil-link-ohv-head-L/R). What is still NOT a claim in this file is
//     a rod body with its own internal bore: the published rod feed ends mid the pin film
//     inside the crank's metal, and a rod-body way needs its own law and its own RED.
//   Slice 8Q-a closed SPEC.oil.pending.ohvMains (#28), the clause this file carried
//     for the OHV fore and aft mains: src/render/block.js ohvEndWall bores each end
//     wall with its own main bore, so the wall stands iron from that bore out to the
//     drum face and all 5 OHV mains have a corridor. The earlier "4.70 cm of open
//     gap" reading measured the gap to the drum's x span, not to the end walls this
//     casting actually puts at x +/-24.25 (tmp/v8-8q-web.out, tmp/v8-8q-web2.out).
//   Slice 8O-a landed what used to be pending beside those: the inboard crown gallery
//     (issue #28, bored over the crown of the wall band at its own end disc) and the
//     16 lifter ways that fill the follower bores the cluster ribs machine (issue #16,
//     issue #75, row A1-G4). Slice 8O-c named the 20 tunnels the OHV rocker shafts turn
//     in and the 20 lands a fed bore has to fill; slice 8O-d drills the corridor that
//     feeds all 20 (issue #75).
import {
  BANKS,
  MAIN_CAPS_X,
  SPEC,
  bankOut,
  bankUp,
  camAxisBank,
  endDiscFaceX,
  polarDir,
} from './spec.js';
import { bearingStack } from './bearings.js';
import {
  camGroupNames,
  ohvBearings,
  ohvCoverLayout,
  ohvHousing,
  ohvLifterGallery,
  ohvPushrods,
  ohvRockerLayout,
  panPlanes,
} from './layout.js';

const B = SPEC.block;
const HEAD = SPEC.head;
const CR = SPEC.crank;
const CAM = SPEC.cam;
const OIL = SPEC.oil;
const ST = bearingStack();
const DEG = Math.PI / 180;
const EPS = 1e-9; // a published station counts as inside the window that names it

const MID_R = OIL.galleryMidR; // 10.5 the crankcase wall band mid radius
const GAL_R = OIL.galleryR; // 0.5 the gallery bored in it
const FEED_R = OIL.feedDrillR; // 0.1 the published shell oil way
const PUMP_R = OIL.pumpDrillR; // 0.3 the pump discharge way
const RAIL_OUT = OIL.railOut; // 6.25 mid of the drawn deck rail
const RAIL_BAND = OIL.railBand; // 25.625 mid of the band the head machines at railTopA
const X_GAL = endDiscFaceX() - OIL.galleryFaceClrCm; // 26.0 gallery extent
const SHELL_OUT = CR.mainRadius + OIL.mainShell.filmCm + OIL.mainShell.wallCm; // 3.45
const CAM_R = ST.boreR; // 2.05 the cam line bore the feed ends on

/** A point in one bank's own frame: x across the engine, along up the bore axis, out outboard. */
const bp = (bank, x, along, out) => {
  const u = bankUp(bank);
  const v = bankOut(bank);
  return [x, along * u[1] + out * v[1], along * u[2] + out * v[2]];
};
/** A point about one cam line: r off its axis, psi 0 crown-ward (SPEC.cam.bearing.oilAz). */
const cp = (bank, valve, x, r, psiDeg) => {
  const [A, O] = camAxisBank(bank, valve);
  const p = psiDeg * DEG;
  return bp(bank, x, A + r * Math.cos(p), O + r * Math.sin(p));
};

const variantEntry = (id) => {
  const v = SPEC.variants[id];
  if (!v) throw new Error(`no oil system for variant "${id}": SPEC.variants publishes ${Object.keys(SPEC.variants).join(', ')}`);
  return v;
};

/** What one variant's oil system publishes: walls, radii, sump planes and counts. */
export function oilSpec(id = SPEC.build.variant) {
  const v = variantEntry(id);
  const P = panPlanes(v.id);
  return {
    variant: v.id,
    galleryMidR: MID_R,
    galleryR: GAL_R,
    wallMinCm: OIL.wallMinCm,
    gallerySpanX: X_GAL,
    feedDrillR: FEED_R,
    pumpDrillR: PUMP_R,
    railOut: RAIL_OUT,
    railBand: RAIL_BAND,
    railTopCm: OIL.railTopCm,
    sump: {
      railZ: P.railZ,
      flangeZ: P.flangeZ,
      panBottomZ: P.panBottomZ,
      wallHalfY: P.wallHalfY,
    },
    counts: OIL.counts[v.id],
    pendingIssues: OIL.pendingIssues,
    pending: OIL.pending,
  };
}

/** The pump, its pickup and the gauge that reads the gallery it fills. */
function sumpTrain(id) {
  const P = panPlanes(id);
  const stand = OIL.pump.stand[id];
  const body = [OIL.pump.x, stand.y, stand.z];
  const sgn = Math.sign(stand.y);
  const pump = {
    id: 'oil-pump',
    kind: 'pump',
    part: 'oil-pump',
    body,
    r: OIL.pump.r,
    outlet: [OIL.pump.x, stand.y - sgn * OIL.pump.r, stand.z], // discharges inboard
    inlet: [OIL.pump.x, stand.y + sgn * OIL.pump.r, stand.z], // drinks from the pickup
    drillR: PUMP_R,
  };
  const pickup = {
    id: 'oil-pan-pickup',
    kind: 'pickup',
    part: 'oil-pan-pickup',
    screen: [OIL.pickupX, 0, P.panBottomZ + OIL.pickupDropCm], // hanging in the sump
    stem: pump.inlet, // out through the pan wall and up the flank to the pump inlet
  };
  return { pump, pickup };
}

/** The wall-band arc from the gallery to the height a flank column starts at. */
function flankLeg(bank, station, floorAlong, out) {
  const base = bp(bank, station, floorAlong, out);
  const a1 = ((Math.atan2(base[1], base[2]) * 180) / Math.PI + 360) % 360;
  const path = [[station, 0, -MID_R]];
  let dd = a1 - 180;
  while (dd > 180) dd -= 360;
  while (dd < -180) dd += 360;
  for (let a = 180 + Math.sign(dd) * 3;
    Math.sign(a1 - a) === Math.sign(dd) && Math.abs(a1 - a) > 1e-9;
    a += Math.sign(dd) * 3) {
    const t = a * DEG;
    path.push([station, MID_R * Math.sin(t), MID_R * Math.cos(t)]);
  }
  path.push(
    base,
    bp(bank, station, B.deckA - OIL.deckFaceClrCm, out),
    bp(bank, station, B.deckA + OIL.deckRiseCm, out),
    bp(bank, station, RAIL_BAND, out),
  );
  return path;
}

/** The DOHC head rail galleries: one per camshaft, each on the flank its cam stands on. */
function camRails(id) {
  const rails = [];
  for (const group of camGroupNames(id)) {
    const [, bank, valve] = group.split('-');
    const [, O] = camAxisBank(bank, valve);
    const sgn = Math.sign(O);
    const out = sgn * RAIL_OUT;
    rails.push({
      id: `oil-gallery-cam-${bank}-${valve}`,
      kind: 'gallery',
      group,
      bank,
      valve,
      outboard: sgn === 1,
      part: `rail-${bank}-${sgn === 1 ? 'out' : 'in'}`,
      along: RAIL_BAND,
      out,
      x0: CAM.bearings[0],
      x1: CAM.bearings[CAM.bearings.length - 1],
      r: FEED_R,
      drillR: FEED_R,
      path: [bp(bank, CAM.bearings[0], RAIL_BAND, out), bp(bank, CAM.bearings.at(-1), RAIL_BAND, out)],
      allow: {},
      // the outboard rail is filled by the block's own flank legs, the inboard one
      // only through the head's chimney iron: no wall-band arc reaches it without
      // plowing a press-fit liner (tmp/8d-linkdir.out, tmp/8d-whered.mjs)
      from: sgn === 1 ? `oil-link-${bank}-out-x${B.stations[0]}` : `oil-bridge-${bank}-fore`,
    });
  }
  return rails;
}

/** The DOHC head crossings that fill the two inboard rails, fore and aft. */
function camBridges(rails) {
  const out = [];
  for (const fed of rails.filter((r) => !r.outboard)) {
    const src = rails.find((r) => r.bank === fed.bank && r.outboard);
    for (const x of OIL.bridgeStationsX) {
      out.push({
        id: `oil-bridge-${fed.bank}-${x > 0 ? 'fore' : 'aft'}`,
        kind: 'bridge',
        bank: fed.bank,
        valve: fed.valve,
        gallery: fed.id,
        from: src.id,
        along: OIL.railTopCm, // bored at the machined rail plane, where the iron is
        x,
        part: fed.part,
        drillR: FEED_R,
        path: [bp(fed.bank, x, OIL.railTopCm, RAIL_OUT), bp(fed.bank, x, OIL.railTopCm, -RAIL_OUT)],
        allow: {},
      });
    }
  }
  return out;
}

/** Every main bearing feed: out of the gallery onto the shell its cap presses. */
const arriveAz = (path, axisY, axisZ) => {
  const last = path.at(-1);
  return (Math.atan2(last[2] - axisZ, last[1] - axisY) / DEG + 360) % 360;
};

function mainFeeds(id, gallery) {
  const feeds = [];
  const legs = id === 'dohc' ? null : OIL.ohvMainLeg;
  for (const x of id === 'dohc' ? MAIN_CAPS_X : OIL.ohvMainStationsX) {
    const path = legs
      ? legs.map(([y, z]) => [x, y, z]) // the corridor its cast boot legs leave free
      : [[x, 0, -MID_R], [x, 0, -SHELL_OUT]];
    const az = arriveAz(path, 0, 0); // the azimuth this shell has to be drilled at
    // issue #47 ask 1 (slice 8V): a main shell is drawn as two halves parted at
    // SPEC.block.mainSeat.lineBorePlaneDeg, and a drilling stands in the half its feed walks in
    // from. The half is derived from that arrival azimuth in the same convention
    // src/render/machining.js arcRingX bores at (z = r sin psi): measured at 9b97974 the reading
    // reading is az 270.0000 for all five mains of both builds, i.e. due -z, so every published
    // main way is machined in the lower half (e32013ba58d5963935cd2466544e0133487125853c112c2fe933fb196cf2a858
    // tmp/v8-8v-az.out). A feed that arrived on the parting plane instead would name a half the
    // split refuses to machine (splitDrilledRingX throws rather than halve a hole).
    const part = `main-shell-x${x}${Math.sin(az * Math.PI / 180) > 0 ? '+' : '-'}`;
    feeds.push({
      id: `oil-main-x${x}`,
      kind: 'main',
      x,
      gallery: gallery.id,
      part,
      drillR: FEED_R,
      az,
      path,
      allow: { solid: [part], oil: [`film-main-x${x}`] },
    });
  }
  return feeds;
}

/** Every rod bearing: bored through the crank, in the throw it feeds.
 * Slice 8Q-b (issue #8 item 5, row A1-G4): published per rod, at the x that rod's own
 * big end stands at - SPEC.rod.pinOffCm either side of the pin centre, because a way
 * that ends on the pin axis ends in the gap between the two rods sharing that pin and
 * feeds neither. It leaves the main journal through a branch drilling bored in the only
 * window where journal iron and pin iron stand together (mid the 0.40 cm of pin end
 * past the web face, SPEC.oil.crankThrow.branchStandCm), runs along the wall of the
 * pin's own bore out to that rod's x, and turns into the rod bore along the line of
 * centres: so its last leg and the point it lands on read the same azimuth about the
 * pin axis, and test/oil.test.mjs pins that azimuth as the one 8Q-b3 drills the exit at.
 */
function rodFeeds(mains) {
  const byStation = new Map(mains.map((f) => [f.x, f]));
  const T = OIL.crankThrow;
  const feeds = [];
  for (const cyl of SPEC.cylinders) {
    const s = B.stations[cyl.station];
    const dir = polarDir(CR.pinAz[cyl.station]); // crank axis -> this pin's own axis
    const main = MAIN_CAPS_X.find((c) => Math.abs(c - s) <= B.pitch / 2 + EPS);
    const x = s + (cyl.bank === 'R' ? 1 : -1) * SPEC.rod.pinOffCm; // this rod's own x
    const branchX = s + Math.sign(main - s) * T.branchStandCm;
    const boreWall = CR.radius - T.pinBoreR; // the pin bore's wall, about the crank axis
    const rr = CR.radius - CR.pinRadius - OIL.rodFilmMidCm; // mid the film over the pin
    const path = [
      [main, 0, 0], // out of the crank's own longitudinal gallery
      [branchX, 0, 0],
      [branchX, boreWall * dir[1], boreWall * dir[2]], // the branch drilling
      [x, boreWall * dir[1], boreWall * dir[2]], // along the pin bore to this rod's x
      [x, rr * dir[1], rr * dir[2]], // the exit drilling, mid the film over the pin
    ];
    feeds.push({
      id: `oil-rod-cyl${cyl.num}`,
      kind: 'rod',
      cyl: cyl.num,
      from: byStation.get(main).id,
      throughCrank: true,
      part: `pin-s${s}`,
      x, // the x this rod's bearing stands at, off the pin centre
      branchX, // the window the turn from journal into pin is bored in
      pinBoreR: T.pinBoreR,
      drillR: FEED_R,
      az: arriveAz(path, CR.radius * dir[1], CR.radius * dir[2]), // the exit's own azimuth
      path,
      allow: { rotating: true }, // bored in the crank's own metal, inside its throw; the tip mid the pin film stands inside the big end's own sweep (issue #88)
    });
  }
  return feeds;
}

/** The DOHC cam feeds: rail gallery, over the housing tie rib, down to the line bore. */
function dohcCamFeeds(rails) {
  const feeds = [];
  for (const rail of rails) {
    const { bank, valve } = rail;
    const [, O] = camAxisBank(bank, valve);
    const sgn = Math.sign(O);
    for (const x of CAM.bearings) {
      feeds.push({
        id: `oil-cam-${bank}-${valve}-${x}`,
        kind: 'cam',
        group: rail.group,
        x,
        gallery: rail.id,
        from: rail.id,
        part: `shell-${bank}-${valve}-${x}-cradle`,
        drillR: FEED_R,
        path: [
          bp(bank, x, RAIL_BAND, sgn * RAIL_OUT),
          bp(bank, x, OIL.camFeedCrossCm, sgn * RAIL_OUT),
          bp(bank, x, OIL.camFeedCrossCm, O + sgn * OIL.camFeedOutRunCm),
          cp(bank, valve, x, OIL.camFeedStandCm, OIL.camFeedPsiDeg),
          cp(bank, valve, x, CAM_R, OIL.camFeedPsiDeg),
        ],
        allow: {
          solid: [`shell-${bank}-${valve}-${x}-cradle`],
          oil: [
            `oil-sump-cam-${bank}-${valve}-${x}`,
            `oil-corner-cam-${bank}-${valve}-${x}`,
            `film-cam-${bank}-${valve}-${x}`,
          ],
        },
      });
    }
  }
  return feeds;
}

/** Slice 8O-a (issue #28): the crown gallery on the flank that has none beside it,
 * and the way bored to it. The only iron between the two flanks at the crown plane is
 * the wall band itself OVER its crown - the skirt flank is the machined cam tunnel and
 * the deck flank is the liners, both measured in tmp/8o-disc.out - so the supply way
 * follows the drum at its published mid radius from the gallery the pump already fills,
 * in 3 degree legs at the gallery's own end, inside the end disc's iron. */
function ohvCrownLink(out) {
  const th0 = Math.atan2(out.y, out.z); // the gallery it is fed from, on the drum
  const th1 = Math.atan2(-out.y, out.z); // its twin on the other flank
  const d = th1 - th0 > 0 ? th1 - th0 - 2 * Math.PI : th1 - th0; // over the crown
  const n = Math.max(2, Math.ceil(Math.abs(d) / (OIL.crownLinkStepDeg * DEG)));
  const path = [];
  for (let i = 0; i <= n; i++) {
    const th = th0 + d * (i / n);
    path.push([out.x1, MID_R * Math.sin(th), MID_R * Math.cos(th)]);
  }
  return {
    id: 'oil-link-ohv-crown',
    kind: 'link',
    part: 'oil-link-ohv-crown',
    gallery: out.id,
    from: out.id,
    x: out.x1,
    drillR: PUMP_R,
    path,
    allow: {},
  };
}

/** Slice 8O-a (issue #75): the drilling that fills one lifter rib's follower bores.
 * It leaves the crown gallery on its own flank at the bore's own x, crosses the drum
 * to the rib's outboard face one rib-mouth-row above the mouth, then breaks inboard
 * into the rib until its surface is SPEC.oil.lifterFeed.standOffCm inside the machined
 * follower bore - the same half-in stand-off the 8M-d shaft bores publish. */
function ohvLifterFeeds(galleries, GAL) {
  const F = OIL.lifterFeed;
  const feeds = [];
  for (const [bank, g] of Object.entries(GAL.banks)) {
    const flank = galleries.find((x) => Math.sign(x.y) === Math.sign(bankOut(bank)[1]));
    const mouth = g.axisAlong + g.guideFrom;
    for (const bore of g.bores) {
      const rib = g.clusters.findIndex(([x0, x1]) => bore.x >= x0 && bore.x <= x1) + 1;
      feeds.push({
        id: `oil-feed-${bore.name}`,
        kind: 'lifter',
        bank,
        bore: bore.name,
        x: bore.x,
        rib: `gallery-${bank}-${rib}`,
        part: `gallery-${bank}-${rib}`,
        gallery: flank.id,
        from: flank.id,
        drillR: FEED_R,
        path: [
          [bore.x, flank.y, flank.z],
          bp(bank, bore.x, mouth + F.alongLeadCm, g.ribOut + F.ribClearCm),
          bp(bank, bore.x, mouth + F.mouthInCm, g.axisOut + GAL.boreRadius + F.standOffCm),
        ],
        // the cavity it breaks into is the gallery itself, and nothing else
        allow: { oil: [`oil-gallery-lifter-${bore.name}`] },
      });
    }
  }
  return feeds;
}

/** The OHV cam feeds: crown gallery, in over the drum, down the tunnel wall, due
 * outboard into the bushing bore. The wall band the last leg pierces is `H.tunnelBoreR`
 * 3.03333 out to `H.tunnelWallR` 3.63333 about the cam axis: measured on the drawn OHV
 * casting that band carries iron at 360 of 360 deg at the two end stations and 260 of 360
 * at the three mid ones, and at every one of the five the published azimuth 0 stands on
 * iron (1 crossing, `end-disc-fore` / `crankcase` / `end-disc-aft`) - so due outboard is an
 * azimuth the casting is actually standing at, not a convention (tmp/8qc-wall.mjs ->
 * tmp/v8-8qc-wall.out). */
function ohvCamFeeds(gallery, H, G, galY, crownZ) {
  return G.stations.map((x, i) => {
    const name = `cam-bushing-${i + 1}`;
    const path = [
      [x, galY, crownZ],
      [x, OIL.ohvCamFeed.inCm, crownZ],
      [x, H.tunnelWallR, OIL.ohvCamFeed.shelfZ],
      [x, H.tunnelWallR, -H.belowCrankCm],
      [x, G.boreR, -H.belowCrankCm],
    ];
    return {
      id: `oil-cam-ohv-${x}`,
      kind: 'cam',
      x,
      gallery: gallery.id,
      from: gallery.id,
      part: name,
      drillR: FEED_R,
      az: arriveAz(path, 0, -H.belowCrankCm), // due outboard: the azimuth this shell is drilled at
      path,
      allow: { solid: [name], oil: [`film-ohv-cam-${i + 1}`] },
    };
  });
}

/** Slice 8O-d (issue #75): the corridor one OHV head drills for its own valvetrain.
 * It starts on the axis of the flank gallery the pump already fills, walks the crankcase
 * drum at the wall band mid radius in the published arc step to one bearing boot's centre
 * line, breaks through that bank's outboard gasket passage into the head, stands up into
 * the deck rail band the head machines, bores a gallery along that band, risers up the
 * same column to the machined pushrod band plane and runs a way along the band. Every
 * station is derived: the column is the centre line of the boot fore of the middle one,
 * the rail station is SPEC.oil.railBand/railOut, the band plane and its column come from
 * ohvPushrods() and stand SPEC.oil.shaftFeed.guideClrCm clear of the nearest guide bore.
 * Proved against the drawn iron at these radii before being published:
 * tmp/8od-corridor.mjs -> tmp/v8-8od-corridor.out (28 bores, 28 clean, and each allow
 * list reduced to the entries the route actually needs). */
function ohvHeadCorridor(bank, flank, RL, C, P) {
  const F = OIL.shaftFeed;
  const bands = C.banks[bank].bootBands;
  const mid = Math.floor(bands.length / 2); // the boot in the middle of the shaft line
  const col = mid + 1; // and the one fore of it: the column this corridor bores
  const colX = (bands[col].x0 + bands[col].x1) / 2;
  const up = bankUp(bank), ou = bankOut(bank);
  const frame = (p) => ({ a: p[1] * up[1] + p[2] * up[2], o: p[1] * ou[1] + p[2] * ou[2] });
  const journalsIn = (b) => RL.shafts.filter((s) => s.bank === bank)
    .flatMap((s) => s.journals.filter((jx) => jx >= b.x0 - EPS && jx <= b.x1 + EPS));
  const bandJournals = [mid, col].flatMap((i) => journalsIn(bands[i]));
  const railJournals = bands.flatMap((b, i) => (i === mid || i === col ? [] : journalsIn(b)));
  // the row the band way is bored in: inboard of the nearest machined guide bore by its
  // own radius plus this way's drilling plus the published clearance
  const guideOut = Math.min(...P.rods.filter((r) => r.bank === bank).map((r) => r.out));
  const spineOut = guideOut - P.boreRadius - FEED_R - F.guideClrCm;
  const bandAlong = (P.bandA0 + P.bandA1) / 2; // the machined pushrod band's mid plane
  const mouth = bp(bank, colX, RAIL_BAND, RAIL_OUT);
  const start = [colX, flank.y, flank.z];
  const t0 = Math.atan2(frame(start).a, frame(start).o);
  const t1 = Math.atan2(Math.sqrt(Math.max(0, MID_R * MID_R - RAIL_OUT * RAIL_OUT)), RAIL_OUT);
  const n = Math.max(2, Math.ceil(Math.abs(t1 - t0) / (OIL.crownLinkStepDeg * DEG)));
  const arc = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + (t1 - t0) * (i / n);
    arc.push(bp(bank, colX, MID_R * Math.sin(t), MID_R * Math.cos(t)));
  }
  const link = {
    id: `oil-link-ohv-head-${bank}`,
    kind: 'link',
    part: `oil-link-ohv-head-${bank}`,
    bank,
    gallery: flank.id,
    from: flank.id,
    x: colX,
    x0: colX,
    x1: colX,
    // bored at the feed radius, like every other radial shell way in this build and
    // like the DOHC block's own oil-link-<bank>-out-x* ways: the flank climb runs
    // between the two jacket bands (SPEC.coolant jackets stand at out 5.85..6.05 and
    // 6.45..6.65) and at SPEC.oil.railOut a 0.1 cm drilling leaves exactly the
    // published SPEC.coolant.webCm 0.1 cm web to each of them. At the pump's 0.3 cm
    // way the same climb eats the water - tmp/8od-water.mjs -> tmp/v8-8od-water.out,
    // and test/block.test.mjs A1-G6 8E is what measured it.
    drillR: FEED_R,
    path: [start, ...arc.slice(1),
      bp(bank, colX, B.deckA + OIL.deckFaceClrCm, RAIL_OUT),
      bp(bank, colX, B.deckA + OIL.deckRiseCm, RAIL_OUT),
      mouth],
    // the only cavity its leg crosses is this bank's outboard gasket passage
    allow: { oil: [`oil-deck-passage-${bank}-out`] },
  };
  // the head's own gallery, bored at the feed radius: the deck rail band is 1.45 cm of
  // iron on this line, which leaves a wall for the 0.1 cm drilling and not for the
  // block's 0.5 cm gallery radius (tmp/8od-rail.mjs -> tmp/v8-8od-rail.out)
  const gallery = {
    id: `oil-gallery-head-${bank}`,
    kind: 'gallery',
    part: `oil-gallery-head-${bank}`,
    bank,
    from: link.id,
    x0: Math.min(...railJournals) - FEED_R,
    x1: Math.max(...railJournals) + FEED_R,
    drillR: FEED_R,
    path: [bp(bank, Math.min(...railJournals) - FEED_R, RAIL_BAND, RAIL_OUT),
      bp(bank, Math.max(...railJournals) + FEED_R, RAIL_BAND, RAIL_OUT)],
    allow: {},
  };
  const riser = {
    id: `oil-riser-ohv-head-${bank}`,
    kind: 'link',
    part: `oil-riser-ohv-head-${bank}`,
    bank,
    gallery: gallery.id,
    from: gallery.id,
    x: colX,
    x0: colX,
    x1: colX,
    drillR: FEED_R,
    path: [mouth, bp(bank, colX, RAIL_BAND, spineOut), bp(bank, colX, bandAlong, spineOut)],
    allow: {},
  };
  const band = {
    id: `oil-band-ohv-head-${bank}`,
    kind: 'gallery',
    part: `oil-band-ohv-head-${bank}`,
    bank,
    from: riser.id,
    x0: Math.min(...bandJournals) - FEED_R,
    x1: Math.max(...bandJournals) + FEED_R,
    drillR: FEED_R,
    path: [bp(bank, Math.min(...bandJournals) - FEED_R, bandAlong, spineOut),
      bp(bank, Math.max(...bandJournals) + FEED_R, bandAlong, spineOut)],
    allow: {},
  };
  return {
    link,
    gallery,
    riser,
    band,
    // the stations every way above is measured from, published so the outlets and the
    // laws read the same numbers instead of re-deriving them
    stations: { midBoot: mid, riserBoot: col, colX, spineOut, bandAlong },
  };
}

/** Slice 8O-d: the outlet into one bearing land. It stays in its journal's column plane,
 * stands SPEC.oil.shaftFeed.bossClearCm above the plane the shaft bores are machined to,
 * turns inboard on a column SPEC.oil.shaftFeed.inboardRunCm clear of the outboard shaft
 * line's own bore, comes over the exhaust line's cast wall for the intake row and ends
 * SPEC.oil.shaftFeed.standOffCm into the land - the half-in stand off every other feed
 * in this build publishes. The boots fore and aft of the corridor column are bored off
 * the head gallery; the two columns it stands between come off the band way, because a
 * riser at their own columns reads open air (tmp/8od-mid.mjs). */
function ohvShaftFeeds(RL, C, corridor) {
  const F = OIL.shaftFeed;
  const K = SPEC.variants.ohv.rocker;
  const soleUp = RL.machinedTopA + F.bossClearCm; // clear of the plane the shaft bores are machined to
  const inRun = RL.sides.exhaust.pivotOut - RL.shaftBoreR - F.inboardRunCm;
  const notch = RL.sides.exhaust.along + RL.shaftBoreR + K.castWall; // the exhaust line's own wall
  const feeds = [];
  for (const bank of Object.keys(C.banks)) {
    const way = corridor[bank];
    const S = way.stations;
    const bands = C.banks[bank].bootBands;
    for (const s of RL.shafts.filter((x) => x.bank === bank)) {
      s.journals.forEach((jx, i) => {
        const n = bands.findIndex((b) => jx >= b.x0 && jx <= b.x1);
        if (n < 0) return; // its journal stands in no boot this head casts
        const onBand = n === S.midBoot || n === S.riserBoot;
        const feeder = onBand ? way.band : way.gallery;
        const path = onBand
          ? [bp(bank, jx, S.bandAlong, S.spineOut), bp(bank, jx, soleUp, S.spineOut)]
          : [bp(bank, jx, RAIL_BAND, RAIL_OUT), bp(bank, jx, RAIL_BAND, S.spineOut), bp(bank, jx, soleUp, S.spineOut)];
        path.push(bp(bank, jx, soleUp, inRun));
        if (s.valve === 'intake') path.push(bp(bank, jx, notch + F.notchLeadCm, inRun));
        const last = path.at(-1);
        const la = last[1] * bankUp(bank)[1] + last[2] * bankUp(bank)[2];
        const lo = last[1] * bankOut(bank)[1] + last[2] * bankOut(bank)[2];
        const da = s.along - la, doo = s.pivotOut - lo, dl = Math.hypot(da, doo);
        const tip = RL.shaftBoreR + F.standOffCm;
        path.push(bp(bank, jx, s.along - da * (tip / dl), s.pivotOut - doo * (tip / dl)));
        feeds.push({
          id: `oil-feed-shaft-${bank}-${s.valve}-${i + 1}`,
          kind: 'shaft',
          bank,
          valve: s.valve,
          x: jx,
          journal: i + 1,
          part: bands[n].name,
          gallery: feeder.id,
          from: feeder.id,
          drillR: FEED_R,
          path,
          // the machined bore its drilling breaks into, and nothing else
          allow: { oil: [`oil-land-${bank}-${s.valve}-${i + 1}`] },
        });
      });
    }
  }
  return feeds;
}

/** One variant's whole oil network, derived from SPEC.oil. */
export function oilNetwork(id = SPEC.build.variant) {
  const v = variantEntry(id);
  const { pump, pickup } = sumpTrain(v.id);
  const supply = {
    id: 'oil-supply-main',
    kind: 'supply',
    from: pump.id,
    gallery: 'gallery-pending',
    part: 'oil-supply-main',
    drillR: PUMP_R,
    path: null,
    allow: {},
  };

  let gallery;
  let inboard = null;
  let pendingGalleries = [];
  let camGalleries = [];
  let headGalleries = [];
  let links = [];
  let bridges = [];
  let camFeeds;
  let mains;
  let lifterGallery = null;
  let lifterFeeds = [];
  let shaftFeeds = [];

  if (v.id === 'dohc') {
    gallery = {
      id: 'oil-gallery-main',
      kind: 'gallery',
      part: 'oil-gallery-main',
      from: supply.id,
      y: 0,
      z: -MID_R, // straight down the valley side of the wall band
      r: GAL_R,
      x0: -X_GAL,
      x1: X_GAL,
      drillR: GAL_R,
      path: [[-X_GAL, 0, -MID_R], [X_GAL, 0, -MID_R]],
      allow: {},
    };
    camGalleries = camRails(v.id);
    links = camGalleries
      .filter((rail) => rail.outboard)
      .flatMap((rail) => B.stations.map((st) => ({
        id: `oil-link-${rail.bank}-out-x${st}`,
        kind: 'link',
        bank: rail.bank,
        gallery: rail.id,
        from: gallery.id,
        x: st,
        part: rail.part,
        drillR: FEED_R,
        path: flankLeg(rail.bank, st, OIL.linkFloorCm, rail.out),
        allow: { oil: [`oil-deck-passage-${rail.bank}-out`] },
      })));
    bridges = camBridges(camGalleries);
    mains = mainFeeds(v.id, gallery);
    camFeeds = dohcCamFeeds(camGalleries);
  } else {
    const H = ohvHousing();
    const G = ohvBearings();
    const crownZ = -(H.belowCrankCm - H.tunnelWallR); // its machined tunnel crown plane
    const galY = Math.sqrt(MID_R * MID_R - crownZ * crownZ); // on the wall band mid radius
    gallery = {
      id: 'oil-gallery-main-out',
      kind: 'gallery',
      part: 'oil-gallery-main-out',
      from: supply.id,
      y: galY, // outboard of its skirt flank, where its iron runs
      z: crownZ,
      r: GAL_R,
      x0: -X_GAL,
      x1: X_GAL,
      drillR: GAL_R,
      path: [[-X_GAL, galY, crownZ], [X_GAL, galY, crownZ]],
      allow: {},
    };
    // its twin stands on the same plane on the other side. Slice 8O-a bored the way
    // that fills it: the drum itself, over its crown, at the gallery's own end disc
    const crown = ohvCrownLink(gallery);
    links = [crown];
    inboard = {
      id: 'oil-gallery-main-in',
      kind: 'gallery',
      part: 'oil-gallery-main-in',
      from: crown.id,
      y: -gallery.y, // mirrored across the block's own centre plane
      z: gallery.z,
      r: GAL_R,
      x0: gallery.x0,
      x1: gallery.x1,
      drillR: GAL_R,
      path: [[gallery.x0, -gallery.y, gallery.z], [gallery.x1, -gallery.y, gallery.z]],
      allow: {},
    };
    mains = mainFeeds(v.id, gallery);
    camFeeds = ohvCamFeeds(gallery, H, G, galY, crownZ);
    // the 8C-3 ribs are cast, their followers are drawn, each bore is now fed
    const lifterGAL = ohvLifterGallery();
    lifterFeeds = ohvLifterFeeds([gallery, inboard], lifterGAL);
    lifterGallery = {
      id: 'oil-gallery-lifter',
      kind: 'gallery',
      part: 'oil-gallery-lifter',
      pending: null,
      fedBy: [gallery.id, inboard.id], // each bank's ribs sit beside its own gallery
      feeds: lifterFeeds.map((f) => f.id),
    };
    // slice 8O-d: the corridor this head drills for its own valvetrain, bank by bank,
    // each one starting on the axis of the flank gallery that feeds it
    const RL = ohvRockerLayout();
    const CV = ohvCoverLayout();
    const PR = ohvPushrods();
    const corridor = {};
    for (const bank of Object.keys(CV.banks)) {
      // the flank gallery on this bank's own side of the block is the one that feeds it
      const flank = [gallery, inboard].find((g) => Math.sign(g.y) === Math.sign(bankOut(bank)[1]));
      corridor[bank] = ohvHeadCorridor(bank, flank, RL, CV, PR);
      links.push(corridor[bank].link, corridor[bank].riser);
      headGalleries.push(corridor[bank].gallery, corridor[bank].band);
    }
    shaftFeeds = ohvShaftFeeds(RL, CV, corridor);
  }

  // the discharge way: out of the pump's inboard face, straight onto its gallery axis
  supply.gallery = gallery.id;
  supply.path = [pump.outlet, [pump.outlet[0], gallery.y, gallery.z]];

  const gauge = {
    id: 'oil-pressure-gauge',
    kind: 'gauge',
    part: 'oil-pressure-gauge',
    reads: gallery.id,
    at: [gallery.x0 + 0.5, gallery.y, gallery.z], // taps the gallery it has to read
  };
  const feeds = mains.concat(rodFeeds(mains), camFeeds, lifterFeeds, shaftFeeds);
  // a main this build casts that SPEC.oil.ohvMainStationsX carries no corridor to.
  // Slice 8Q-a emptied this for the OHV build (issue #28): each end wall casts iron
  // from its machined main bore out to the drum face, so all 5 mains have a corridor
  // to be bored along (tmp/v8-8q-web.out, tmp/v8-8q-web2.out). The clause stays a
  // derivation rather than a literal empty array: a corridor that drifts off the
  // stations this casting holds reappears here, and the census in test/block.test.mjs
  // reads its length to decide how many shells must be drilled.
  const pendingMains = (v.id === 'ohv' ? MAIN_CAPS_X.filter((x) => !OIL.ohvMainStationsX.includes(x)) : [])
    .map((x) => ({
      x,
      // issue #47 ask 1 (slice 8V): a pending main names the BEARING, not one of its halves -
      // with no feed there is no arrival azimuth to decide which half a drilling would stand in.
      part: `main-shell-x${x}`,
      why: 'no iron corridor in SPEC.oil.ohvMainStationsX reaches this main',
    }));

  return {
    variant: v.id,
    spec: oilSpec(v.id),
    pump,
    pickup,
    gauge,
    supply,
    galleries: inboard ? [gallery, inboard] : [gallery],
    pendingGalleries,
    camGalleries,
    headGalleries,
    links,
    bridges,
    feeds,
    pendingMains,
    lifterGallery,
    counts: OIL.counts[v.id],
  };
}

/** Trace one bearing's feed back to the pump: the chain of bores oil travels along. */
export function provenance(id = SPEC.build.variant, ref = null) {
  const net = oilNetwork(id);
  const ways = [net.supply, ...net.galleries, ...net.camGalleries, ...net.headGalleries, ...net.links, ...net.bridges, ...net.feeds];
  const byId = new Map([net.pump, net.pickup, net.gauge, ...ways].map((w) => [w.id, w]));
  const key = new Map();
  for (const f of net.feeds) {
    key.set(f.id, f);
    if (f.kind === 'main') key.set(`main@${f.x}`, f);
    if (f.kind === 'rod') key.set(`rod@${f.cyl}`, f);
    if (f.kind === 'cam') key.set(f.group ? `cam@${f.group}@${f.x}` : `cam@${f.x}`, f);
    if (f.kind === 'shaft') key.set(`shaft@${f.bank}@${f.valve}@${f.x}`, f);
  }
  const chain = [];
  let cur = key.get(ref) ?? byId.get(ref);
  if (!cur) throw new Error(`no oil route for "${ref}" in the ${net.variant} network`);
  while (cur) {
    chain.unshift(cur);
    if (chain.length > 64) throw new Error(`the oil route ${ref} does not close on the pump`);
    const src = cur.from ?? cur.gallery; // a feed drinks from a gallery, a gallery from a supply way
    cur = src ? byId.get(src) : null;
  }
  return chain;
}
