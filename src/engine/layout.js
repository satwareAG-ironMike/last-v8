// ---------------------------------------------------------------------------
// src/engine/layout.js - the ONE helper the build switch is read through
// (P1-G5 / P1-G7, issue #8 addendum item 1, issue #16).
//
// A DOHC head and an OHV block are two builds of one engine. Every count
// (cams, lobes, lifters, pushrods, rockers, covers), the 2:1 OHV cam drive,
// the OHV cam placement, the outline a cam clearance law has to read, and
// the engine NAME printed in the HUD, on the id plate and in the README are
// generated here from SPEC.build.variant / SPEC.variants plus the geometry
// SPEC already publishes. A renderer, the HTML shell or the README may not
// type any of these facts beside it.
// ---------------------------------------------------------------------------
import { SPEC, DEG, valveSide, panFlangeHalfWidth, endDiscFaceX, bankUp, bankOut } from './spec.js';
import {
  boreR as lineBoreR, boltCircumR, castOdR, noseR, housingInRel, housingOutRel,
} from './bearings.js';
import { camLiftCm, lobeProfileRadius, lobeMaxWalk, valveSeatPoint, valveAxisDir } from './timing.js';
import { chainPitch } from './drive.js';

/** the variant entry a switch value selects - unpublished names are refused by name */
export function variantEntry(id = SPEC.build.variant) {
  const v = SPEC.variants[id];
  if (!v) {
    throw new Error(`unknown build variant "${id}": SPEC.variants publishes ${Object.keys(SPEC.variants).join(', ')}`);
  }
  return v;
}

/** camshafts the variant runs: DOHC one line per bank side, OHV one central cam */
export function cams(id = SPEC.build.variant) {
  const v = variantEntry(id);
  return v.centralCam ? 1 : Object.keys(SPEC.banks).length * 2;
}

/** lobes: every valve of the engine is cam-driven in either variant */
export function lobes(id = SPEC.build.variant) {
  variantEntry(id);
  return SPEC.cylinders.length * 2;
}

/** valvetrain families the variant owes per valve: DOHC rides buckets, OHV owes lifters + pushrods + rockers;
 *  both variants owe the valves and springs their head seats (issue #51: the OHV build draws none of
 *  them, and a gap a gate counts has to be a family the spec names) */
export function followers(id = SPEC.build.variant) {
  const v = variantEntry(id);
  const valves = SPEC.cylinders.length * 2;
  if (!v.centralCam) return { lifters: 0, pushrods: 0, rockers: 0, covers: 0, valves, springs: valves };
  return {
    lifters: valves,
    pushrods: valves,
    rockers: valves,
    covers: Object.keys(SPEC.banks).length,
    valves,
    springs: valves,
  };
}

/** the camshaft group names the variant draws */
export function camGroupNames(id = SPEC.build.variant) {
  const v = variantEntry(id);
  if (v.centralCam) return ['cam-V-central'];
  const names = [];
  for (const bank of Object.keys(SPEC.banks)) {
    for (const valve of ['intake', 'exhaust']) names.push(`cam-${bank}-${valve}`);
  }
  return names;
}

/** the crank-to-cam drive: 2:1 on the two published sprockets and their shared chain pitch */
export function drive(id = SPEC.build.variant) {
  variantEntry(id);
  const CS = SPEC.crank.sprocket;
  const KS = SPEC.cam.sprocket;
  const ratio = SPEC.cam.halfSpeedRatio;
  return {
    ratio,
    crankTeeth: CS.teeth,
    crankPitchR: CS.pitchR,
    camTeeth: CS.teeth * ratio,
    camPitchR: CS.pitchR * ratio,
    camBore: KS.bore,
    pitch: chainPitch(),
  };
}

/** the published OHV cam axis position and the tunnel floor it implies (issue #16) */
export function ohvCam() {
  const v = variantEntry('ohv');
  const H = ohvHousing(); // this variant's own bored tunnel, sized by its own grind
  const C = v.belowCrankCm;
  return {
    belowCrankCm: C,
    tunnelFloorZ: H.floorZ, // bored column bore; the lobe-passage boring goes deeper still
    lobeTunnelFloorZ: -(C + H.tunnelWallR), // floor a tunnel bored wide enough for the noses needs
  };
}

/** the bored tunnel a variant's cam rides in, from the published bearing stack */
export function camTunnel(id = SPEC.build.variant) {
  variantEntry(id);
  if (id === 'ohv') {
    // This variant's tunnel is a bored cylinder in its own casting, sized by
    // ohvHousing() from this variant's own grind. The DOHC bearing radii beside
    // it are that build's cam bosses and are not this tunnel's authority.
    const H = ohvHousing();
    return { boreR: H.tunnelBoreR, faceR: H.tunnelBoreR, lobeClearBoreR: H.tunnelWallR, floorZ: H.floorZ };
  }
  return { boreR: lineBoreR, faceR: lineBoreR, lobeClearBoreR: castOdR, floorZ: null };
}

/** the ground nose the bearing stack already publishes: the widest outline the cam has */
export function noseMaxRadius(id = SPEC.build.variant) {
  variantEntry(id);
  const nose = SPEC.head.camBaseRadius + camLiftCm(id);
  if (id === 'dohc' && Math.abs(nose - noseR) > 1e-9) {
    throw new Error(`the DOHC bearing stack publishes a ${noseR} cm nose while the committed grind machines ${nose} cm`);
  }
  return nose;
}

/** the narrowest outline the cam presents: the base circle it is ground on */
export function bestOutlineR() {
  return SPEC.head.camBaseRadius;
}

/**
 * The widest outline a cam built from these lobes can present in ANY direction,
 * for the variant named: a lobe is rotationally symmetric about its own axis, so
 * the maximum over all follower directions is the maximum of the profile over cam
 * angle - its nose. A clearance law that reads the base circle instead saves
 * exactly this much centre distance the engine does not have.
 *
 * The grind is variant-scoped (issue #45 / slice 8I): the OHV cam is ground to
 * maxLift / rockerRatio, the DOHC cams to maxLift, and a clearance law has to
 * read the nose the cam it clears actually has. Callers in an OHV context name
 * 'ohv'; the default is the build the switch selects.
 */
export function worstOutlineR(id = SPEC.build.variant) {
  variantEntry(id);
  const lift = camLiftCm(id);
  const nose = Math.max(lobeProfileRadius('intake', 0, lift), lobeProfileRadius('exhaust', 0, lift));
  const published = id === 'ohv' ? SPEC.head.camBaseRadius + lift : noseR;
  if (Math.abs(nose - published) > 1e-9) {
    throw new Error(`the ${id} lobes' own profile peaks at ${nose} cm, not at the published nose ${published} cm of that variant's ${lift} cm grind`);
  }
  return nose;
}

// ---------------------------------------------------------------------------
// A1-G7 / issue #16: the casting an OHV cam has to ride in
// ---------------------------------------------------------------------------

const clamp1 = (x) => Math.min(1, Math.max(-1, x));

/**
 * Every outline that can swing past the cam between it and the crank centre, as
 * [label, reach off the crank axis, x bands it sweeps]. The bands come from the
 * published crank widths: a rod big end is confined to the web gap, a counter
 * lobe is counterLobeHalfX wide at its throw, a pin runs pinWidth through both
 * webs - so a bearing may only stand in an x window no band reaches.
 */
export function crankSwings() {
  const K = SPEC.crank;
  const bands = (half) => SPEC.block.stations.map((s) => [s - half, s + half]);
  return [
    ['connecting-rod big end', K.radius + SPEC.rod.bigEndRadius, ...bands(K.webIn)],
    ['counterweight lobe tip', K.counterRadius, ...bands(K.counterLobeHalfX)],
    ['crank pin sweep', K.radius + K.pinRadius, ...bands(K.pinWidth / 2)],
  ];
}

/**
 * What the block casting has to become for the OHV variant, all of it derived
 * from published walls (tmp/ohvdrum.mjs proves the section this describes is a
 * single closed casting):
 *
 * - the tunnel the lobes swing in is bored to the cam's widest outline plus the
 *   published lobe air: that bore IS the machined face, so the drawn casting can
 *   never stand closer than that air;
 * - the room between the crank-side swings and the cam outline is exactly the air
 *   the committed placement law demands, so no cast wall may live between them:
 *   the tunnel is open toward the crank, and the crankcase drum gives up the arc
 *   of its own wall the bore crosses;
 * - the floor the lobes swing over is the top face of a cast skirt hanging below
 *   the drum, one published cast wall thick; the skirt is as wide as the bearing
 *   stack's own housing wall outside the bolt/wrench line, and its bottom face is
 *   the plane this variant's pan rails and oil pan are cast on;
 * - a DOHC head bolts its cam cover onto a housing riser. The OHV block cannot
 *   carry that riser inside the crank-side room, so the variant refuses it by
 *   name: this variant's bearings are the front-insert rings ohvBearings()
 *   derives from this bore and the retainer that holds them, not a riser.
 */
export function ohvHousing() {
  const v = variantEntry('ohv');
  const T = v.tunnel;
  const B = SPEC.block;
  const C = v.belowCrankCm;
  const OD = B.caseOuterRadius;
  const ID = B.crankcaseRadius;
  const worst = worstOutlineR('ohv');
  const wall = SPEC.cam.bearing.housingWall;
  const railThk = B.panFlangeZ - B.panRailZ;

  const tunnelBoreR = worst + T.lobeAirCm;
  const tunnelWallR = tunnelBoreR + wall;
  const floorZ = -(C + tunnelBoreR);
  const skirtZ = floorZ - wall;
  const skirtHalfY = housingOutRel;
  const skirtInboardY = housingInRel;

  // where the bored circle meets a circle about the crank centre: half angle off
  // straight down on the meeting circle, and the angle on the bored circle itself
  const offDown = (rr) => Math.acos(clamp1((rr * rr + C * C - tunnelBoreR ** 2) / (2 * rr * C)));
  const phiAt = (rr) => {
    const a = Math.asin(clamp1((C * C + tunnelBoreR ** 2 - rr * rr) / (2 * C * tunnelBoreR)));
    return [a, Math.PI - a];
  };
  const aOD = offDown(OD);
  const aID = offDown(ID);
  const aSkirt = Math.asin(clamp1(skirtHalfY / OD));
  const psiArc = (a) => [-Math.PI / 2 + a, -Math.PI / 2 - a + 2 * Math.PI]; // retained arc, CCW
  const [phiIDLo, phiIDHi] = phiAt(ID);
  const [phiODLo, phiODHi] = phiAt(OD);

  const swings = crankSwings();
  const maxSweep = Math.max(...swings.map((s) => s[1]));
  const crankRoomR = C - maxSweep;
  return {
    belowCrankCm: C,
    lobeAirCm: T.lobeAirCm,
    crankSideAirCm: T.crankSideAirCm,
    arcStepRad: (T.arcStepDeg * Math.PI) / 180,
    castWallCm: wall,
    worstOutlineR: worst,
    tunnelBoreR,
    tunnelWallR,
    floorZ,
    skirtZ,
    skirtHalfY,
    skirtInboardY,
    panRailZ: skirtZ,
    panFlangeZ: skirtZ + railThk,
    railThkCm: railThk,
    skirtCornerZ: -Math.sqrt(OD * OD - skirtHalfY ** 2),
    skirtVoidZ: -Math.sqrt(ID * ID - skirtHalfY ** 2),
    drumOpenDeg: (2 * aOD * 180) / Math.PI,
    drumNotchDeg: (2 * aID * 180) / Math.PI,
    // the arcs the relieved casting is machined along, in each circle's own frame
    arcs: {
      drumOuter: psiArc(aOD), // the drum wall that stays: OD arc outside the bored mouth
      voidWall: psiArc(aID), // the crankcase void wall that stays
      skirtSide: psiArc(aSkirt), // where the skirt sides tie into the OD circle
      boreLeft: [phiODHi, phiIDHi], // bored face inside the wall band, -y side
      boreRight: [phiODLo, phiIDLo], // bored face inside the wall band, +y side
      boreFloor: [phiIDHi, phiIDLo + 2 * Math.PI], // the tunnel floor, the long way past the bottom
    },
    swings,
    maxSweep,
    crankRoomR,
    castOdR,
    // a riser out here leaves less than the crank-side air the swings are owed
    riserRefused: housingOutRel > crankRoomR - T.crankSideAirCm,
  };
}

/**
 * A1-G7 / issue #8 addendum item 4 (slice 8B): the bearings this variant's cam
 * runs in, derived from the tunnel 8A already bored (tmp/ohvbrg.mjs,
 * tmp/ohvbrg3.mjs read every number below off the drawn casting and the drawn
 * crank hardware).
 *
 * The face 8A machined through the drum wall IS this variant's line bore, so the
 * stack reads outward-in from it rather than from the DOHC head's published
 * bore: the bore is the shell's outside, the shell is bought to the journal plus
 * a film, and the journal is ground to this cam's own widest outline so every
 * nose turns in its own bearing AND passes every other one on the way in - the
 * front-insert reading A1-G7 names, and the reason no load-bearing full-ring
 * boss here has a bore smaller than a lobe nose.
 *
 * The shells are installed before that bore is cut, so the cutter grips them:
 * the bore and the shell outside are the same cylinder, the same press fit this
 * tree's liners use. One retainer plate bolts to the machined fore face over the
 * mouth: it retains the fore shell and takes the cam's thrust, and its opening
 * is the shell inside, so the whole cam slides through it.
 */
export function ohvBearings() {
  const H = ohvHousing();
  const T = variantEntry('ohv').tunnel;
  const CAM = SPEC.cam;
  const P = CAM.bearing;
  const B = SPEC.block;
  const C = H.belowCrankCm;
  const BH = CAM.bearingHalf;

  // the stack, off the face the casting already has. The journal is ground to the
  // cam's own widest outline (front insert: the nose has to pass every ring on the
  // way in), so it is derived FROM the published nose, not back-computed off the
  // bore - the subtractions boreR - shellWall - oilFilm land on 3.0999999999999996
  // and the identity journalR === noseR then fails on float noise instead of on
  // geometry. The stack still has to close: shell inside minus journal IS film.
  const noseR = H.worstOutlineR;
  const boreR = H.tunnelBoreR;
  const shellIdR = boreR - P.shellWall;
  const journalR = noseR;
  const runningClearance = shellIdR - journalR;
  if (Math.abs(runningClearance - P.oilFilm) > 1e-9) {
    throw new Error(`the OHV journal ${journalR} inside the shell bore ${shellIdR} leaves ${runningClearance} cm of running clearance, not the published oil film ${P.oilFilm} cm (${boreR} bore less ${P.shellWall} shell wall less ${P.oilFilm} film)`);
  }
  const insertAirCm = shellIdR - noseR;

  // five stations: the two machined tunnel faces plus the three gaps between the
  // published cylinder stations. Every window is the published bearing width
  // wide and each one abuts a cast face, so the bushings are located: the fore
  // one by the retainer, the aft one by the aft end wall, and the three mid ones
  // by the press fit into the line bore at their own windows. This repo carries no
  // load model, so the press fit is gated as a measured state (the capture band,
  // the seat coverage) and never claimed as a holding force.
  // issue #23 (slice 8Y) replaced the earlier note here, which claimed the mid
  // rings were located by cam-side collars: 8C-1 measured a collar cannot stand
  // on this cam (tmp/nc-8c-collar.out), and tmp/8y-locator.mjs measures that no
  // stop can be machined inside this bore either. The located state is the press
  // fit into the line bore plus the two drawn faces, published as `locator` below.
  const foreFaceX = B.stations[0] + B.pitch / 2 + B.slabFront;
  const aftFaceX = B.stations[3] - B.pitch / 2 - B.slabRear;
  const mids = B.stations.slice(1).map((s, i) => (s + B.stations[i]) / 2);
  const stations = [foreFaceX - BH, ...mids, aftFaceX + BH];
  const windows = stations.map((s) => [s - BH, s + BH]);

  // this variant's own lobe width: 16 lobes and 5 bearings share one span
  const lobeWidthCm = (B.pitch / 2 - BH - T.lobeAxialAirCm) / 2;
  const groupHalfCm = 2 * lobeWidthCm;
  const spanCm = foreFaceX - aftFaceX;
  const fillCm = SPEC.cylinders.length * 2 * lobeWidthCm + stations.length * 2 * BH;
  const bands = [
    ...windows.map(([a, b]) => [a, b, 'bearing']),
    ...B.stations.map((s) => [s - groupHalfCm, s + groupHalfCm, 'lobes']),
  ].sort((p, q) => p[0] - q[0]);
  let minAxialAir = Infinity;
  for (let i = 1; i < bands.length; i++) minAxialAir = Math.min(minAxialAir, bands[i][0] - bands[i - 1][1]);

  // the loaded cradle is the retained bored arc's own mid: the tunnel floor
  const cradleArc = H.arcs.boreFloor;
  const cradleMidDeg = ((cradleArc[0] + cradleArc[1]) / 2) * 180 / Math.PI;
  const oilBand = [cradleMidDeg - P.oilBandDeg / 2, cradleMidDeg + P.oilBandDeg / 2];

  // the fore retainer plate (A1-G7: "front-insert cam tunnel ... caps"): a plate
  // standing proud of the machined fore face over the loaded half of the mouth,
  // from the published rail plane up to the cam axis - the split plane every
  // bearing cap of this tree splits at. Its opening is the shell inside, so the
  // whole cam slides through it, and its back face is what the fore bushing
  // abuts. Jane: the plate is as wide as its own bolt chain demands (mid-wall
  // bolt line + head + published wrench clearance); the skirt flange alone
  // (skirtHalfY) would put a bolt head outside the plate.
  const plateThkCm = P.housingWall;
  const plateInR = shellIdR;
  const plateBottomZ = H.skirtZ;
  const plateTopZ = -C;
  const plateForeX = foreFaceX + plateThkCm;

  // the bolt line stands in the skirt's own wall band, on the flanks of the
  // loaded cradle: its radius off the cam axis is the published chain outside
  // the line bore, and its depression below the axis follows from the published
  // skirt wall it threads into. The published DOHC chain (boltOutRel = the mean
  // of boreR and tabR) cannot be used here: this variant has no cap tab, and its
  // line bore is 3.4000, so a bolt on that mean would sit INSIDE the bore.
  const boltOutRel = boreR + boltCircumR + P.wrenchClr;
  const boltLocalY = (H.skirtInboardY + H.skirtHalfY) / 2;
  const boltDropCm = Math.sqrt(boltOutRel * boltOutRel - boltLocalY * boltLocalY);
  const boltSpreadDeg = (Math.asin(boltLocalY / boltOutRel) * 180) / Math.PI - (cradleMidDeg - 270);
  const boltAzDeg = [cradleMidDeg - boltSpreadDeg, cradleMidDeg + boltSpreadDeg];
  const plateHalfY = boltLocalY + boltCircumR + P.wrenchClr;
  // the plate's own corner: its widest point stands on the rail plane, so the
  // radius a law reads off the cam axis is the corner, not the half width
  const plateCornerR = Math.hypot(plateHalfY, plateBottomZ + C);
  // the bolt reaches tabStand deep into the machined fore face and its head
  // stands 2 x tabInset proud of the plate: both are published tab walls
  const boltEngageCm = P.tabStand;
  const boltHeadCm = 2 * P.tabInset;

  // what the bore and the plate keep off the drawn crank hardware
  const crownAirCm = H.crankRoomR - boreR;
  const noseAirCm = plateInR - noseR;
  // no bearing stands in a band any throw sweeps: every window sits in the gap
  // between two published stations, so the air off the nearest band is the half
  // pitch less the widest throw half, less the bearing half that reaches into it
  const swungIn = windows.map(([a, b]) =>
    H.swings.flatMap((sw) => sw.slice(2)).filter(([u, v]) => u < b && a < v));
  const throwAirCm = B.pitch / 2 - SPEC.crank.pinWidth / 2 - BH;

  return {
    boreR, shellWall: P.shellWall, shellIdR, oilFilm: P.oilFilm, journalR, noseR,
    insertAirCm, runningClearance: shellIdR - journalR,
    lobeWidthCm, groupHalfCm, lobeAxialAirCm: T.lobeAxialAirCm, bearingHalf: BH,
    foreFaceX, aftFaceX, stations, windows, spanCm, fillCm, minAxialAir,
    cradleArc, cradleMidDeg, oilBand, oilHoleR: P.oilHoleR,
    plateThkCm, plateInR, plateHalfY, plateBottomZ, plateTopZ, plateForeX,
    boltOutRel, boltLocalY, boltDropCm, boltAzDeg, boltSpreadDeg, boltEngageCm, boltHeadCm,
    plateCornerR, throwAirCm,
    boltHoleR: P.boltHoleR, boltAcrossR: P.boltAcrossR, boltCircumR,
    crownAirCm, noseAirCm, swungIn,
    // issue #23 (slice 8Y): the axial contract, derived from the published stack.
    // captureBandCm is the shell's own wall - the annulus between the line bore it
    // is pressed into and the journal bore it leaves, which is the shell-to-bore
    // contact an axial reaction crosses. coverageCm is the published bearing width
    // each ring owes its journal. pressInOrder / endPlayCm / seatDeg are the states
    // tmp/8y-locator.mjs measured and SPEC published.
    locator: {
      pressInOrder: T.locator.pressInOrder,
      endPlayCm: T.locator.endPlayCm,
      seatDeg: T.locator.seatDeg,
      captureBandCm: P.shellWall,
      coverageCm: 2 * BH,
    },
  };
}

/**
 * A1-G6 / issue #16 option B (slice 8C-3a): the gallery this variant's block
 * casts for its 16 lifters, and the bore each lifter runs in.
 *
 * Option B (issue #16): the gallery is cast per bank and the bore is machined
 * through that iron, so it is block geometry, not a sleeve pressed into a hole.
 * Nothing here is typed. Four published facts decide every number:
 *
 * 1. A lifter stands over the lobe that drives it, so the lifter pitch IS this
 *    variant's own lobe band width (ohvBearings derives it from
 *    tunnel.lobeAxialAirCm). The bands abut: 16 lobes fill each cylinder group
 *    edge to edge, so the pitch is one band wide and the bores come in pairs,
 *    one per valve of a cylinder, 3 bands apart between neighbouring cylinders.
 * 2. Two adjacent bores owe each other the published cast wall
 *    (SPEC.cam.bearing.housingWall), which caps the bore at
 *    (pitch - wall) / 2. The lifter body is that bore less the published oil
 *    film, so the running clearance of a lifter in its gallery is the same film
 *    every bearing shell of this tree runs on.
 * 3. lifterAzimuth(bank) = SPEC.banks[bank].az (src/engine/ohv.js), so a lifter
 *    bore runs PARALLEL to its own cylinder bore and THROUGH the cam axis: in
 *    bank-local terms the line out = C|sin az|, crossing the cam axis at
 *    along = -C cos az, for both banks. Distance off the crank axis along that
 *    line is hypot(along + t, out) and it varies with the travel t; the tangent
 *    minimum C|sin az| is not a clearance, and deriving a lifter size from it
 *    was withdrawn on issue #16.
 * 4. The room the crank-side swings are owed is measured off the CRANK axis:
 *    no cast iron nearer than maxSweep + tunnel.crankSideAirCm (the same law
 *    ohvHousing publishes off the cam axis as crankRoomR, and
 *    test/block.test.mjs gates as castOdR <= crankRoomR - crankSideAirCm).
 *    That room opens the gallery inboard at the bored tunnel face and closes it
 *    outboard where the bore surface meets it, and it is what limits how long a
 *    lifter body may be.
 *
 * The rib this leaves ties into the casting at its inboard end - the iron at
 * the bore mouth stands outside the crankcase void wall - and stands in the
 * open crankcase bay outboard, the precedent the interior main cap towers set.
 */
export function ohvLifterGallery() {
  const H = ohvHousing();
  const BR = ohvBearings();
  const T = variantEntry('ohv').tunnel;
  const P = SPEC.cam.bearing;
  const BL = SPEC.block;
  const C = H.belowCrankCm;
  const wall = H.castWallCm;
  const reliefR = H.maxSweep + T.crankSideAirCm; // off the CRANK axis
  const pitchCm = BR.lobeWidthCm;
  const boreRadius = (pitchCm - wall) / 2;
  const stemRadius = boreRadius - P.oilFilm;
  // Issue #108: the contact patch of a flat-face follower does not stand still - the
  // lobe's own contact law walks it off the follower ray, and at the lift this cam
  // grinds (its widest outline over the base circle the followers ride) the published
  // profile derives lobeMaxWalk() cm of it - more than twice the 0.4850 cm the bore
  // leaves for a round face. So this gallery machines the contact face as a
  // rectangular shoe across the walk direction, not a bore-cut circle: the half the
  // shoe owes across is the walk the lobes derive plus the same 0.15 cm face margin
  // the DOHC bucket law applies (test/timing.test.mjs gates the DOHC walk at
  // bucketRadius - 0.15); the other half stays the follower radius the bore is
  // machined for, and the shoe is kept out of the guide below its mouth. The swept
  // corner has to stay inside the machined tunnel and outside the room the crank
  // swings are owed - both are refused here, not deferred to a law.
  const baseR = SPEC.head.camBaseRadius;
  const grindCm = H.worstOutlineR - baseR;
  const walkMaxCm = Math.max(lobeMaxWalk('intake', grindCm), lobeMaxWalk('exhaust', grindCm));
  const faceMarginCm = 0.15; // the DOHC bucket's face margin, applied to this face
  const faceAcrossHalfCm = walkMaxCm + faceMarginCm;
  const shoeCornerR = Math.hypot(faceAcrossHalfCm, H.worstOutlineR); // full-lift corner, off the cam axis
  if (shoeCornerR > H.tunnelBoreR)
    throw new Error(`the #108 shoe corner sweeps ${shoeCornerR.toFixed(4)} cm off the cam axis at full lift, outside the ${H.tunnelBoreR.toFixed(4)} cm machined tunnel bore - this walk cannot be shod in this tunnel`);
  const shoeCrankR = C - shoeCornerR; // closest a swept corner could ever stand to the crank axis
  if (shoeCrankR < reliefR)
    throw new Error(`the #108 shoe corner comes within ${shoeCrankR.toFixed(4)} cm of the crank axis, inside the ${reliefR.toFixed(4)} cm room the crank-side swings are owed`);
  const lines = ['R', 'L'].flatMap((bank) => ['intake', 'exhaust'].map((valve) => ({ bank, valve })));
  const banks = {};
  for (const [bank, b] of Object.entries(SPEC.banks)) {
    const az = b.az * DEG;
    const axisOut = C * Math.abs(Math.sin(az));
    const axisAlong = -C * Math.cos(az);
    const rAxis = (t) => Math.hypot(axisAlong + t, axisOut);
    const guideFrom = H.tunnelBoreR; // the bore opens at the machined tunnel face
    const disc = (reliefR + boreRadius) ** 2 - axisOut ** 2;
    if (disc < 0) {
      throw new Error(`a lifter axis ${axisOut.toFixed(4)} cm outboard of the crank in bank ${bank} never comes clear of the ${reliefR.toFixed(4)} cm room the crank swings are owed, so this variant cannot bore a lifter gallery at all (cam ${C} cm under the crank, bore radius ${boreRadius.toFixed(4)})`);
    }
    const guideTo = axisOut - Math.sqrt(disc); // bore surface stands on the room
    const bodyTop = axisOut - Math.sqrt((reliefR + stemRadius) ** 2 - axisOut ** 2);
    const bodyLength = bodyTop - H.worstOutlineR; // from the swept nose to the room it stops at
    // The room does not stop at the bore: it also eats the iron the bore stands in.
    // The published cast wall outside the bore (ribIn) stays clear of the room only
    // up to the station where the room's own arc crosses it; past that the gallery
    // iron has to stand on the arc itself, which is where the rib's outboard guide
    // wall is machined. Both numbers derive from the same arc.
    const ribIn = axisOut - boreRadius - wall;
    const stepT = axisOut - Math.sqrt(reliefR ** 2 - ribIn ** 2);
    const wallIn = Math.sqrt(reliefR ** 2 - (axisAlong + guideTo) ** 2);
    const bores = [];
    BL.stations.forEach((st, si) => {
      const fore = st - BR.groupHalfCm;
      lines.forEach((line, k) => {
        if (line.bank !== bank) return;
        const cyl = SPEC.cylinders.find((c) => c.bank === line.bank && c.station === si);
        const x = fore + k * pitchCm + pitchCm / 2; // the lobe centre this lifter rides
        bores.push({ name: `lifter-cyl${cyl.num}-${line.valve}`, cyl: cyl.num, valve: line.valve, x });
      });
    });
    bores.sort((p, q) => p.x - q.x);
    const clusters = [];
    for (const bore of bores) {
      const last = clusters.at(-1);
      if (last && Math.abs(bore.x - last.at(-1) - pitchCm) < 1e-9) last.push(bore.x);
      else clusters.push([bore.x]);
    }
    banks[bank] = {
      bank, axisOut, axisAlong, guideFrom, guideTo, bodyTop, bodyLength, bores,
      clusters: clusters.map((xs) => [xs[0] - boreRadius - wall, xs.at(-1) + boreRadius + wall]),
      clusterBores: clusters,
      ribIn, stepT, wallIn,
      ribOut: axisOut + boreRadius + wall, // the rib's outboard machined face
      mouthIron: rAxis(guideFrom) - reliefR - boreRadius,
      tieR: rAxis(guideFrom) + boreRadius + wall,
      rAxis,
    };
  }
  return {
    pitchCm, boreRadius, stemRadius, oilFilm: P.oilFilm, castWallCm: wall,
    reliefR, maxSweep: H.maxSweep, crankSideAirCm: T.crankSideAirCm,
    tunnelBoreR: H.tunnelBoreR, worstOutlineR: H.worstOutlineR, belowCrankCm: C,
    arcStepRad: H.arcStepRad, banks,
    // issue #108: the shoe this gallery's followers are cut with
    grindCm, walkMaxCm, faceMarginCm, faceAcrossHalfCm, shoeCornerR, shoeCrankR,
  };
}

/**
 * The 16 followers the bores above hold (issue #16 option B, slice 8C-3b): one
 * flat-tappet lifter per valve, standing in its own bore, riding its own lobe.
 * Nothing here is a choice either - the body radius is the bore less the oil
 * film the bore is machined for, the length is the station where a body that
 * wide stops on the room the crank swings are owed, and the travel is the
 * ground base circle to the outline the cam sweeps.
 *
 * The contact face is a PLANE across the bore axis at the distance the lobe's
 * tangent plane stands from the cam axis (src/engine/timing.js lobeFaceDistance,
 * read through src/engine/ohv.js ohvLift), so a lifter face is never cut by the
 * profile it rides - the outline is the envelope of those planes.
 */
export function ohvLifters(G = ohvLifterGallery(), H = ohvHousing()) {
  const baseR = SPEC.head.camBaseRadius; // the circle a follower sits on at zero lift
  const liftMax = H.worstOutlineR - baseR; // the ground nose over that circle
  if (liftMax <= 0) {
    throw new Error(`the cam's widest outline ${H.worstOutlineR} cm is not wider than the ${baseR} cm base circle its followers ride, so this variant has no lift to give them`);
  }
  const lifters = [];
  for (const [bank, g] of Object.entries(G.banks)) {
    for (const bore of g.bores) {
      const faceMin = baseR; // at zero lift the face stands on the base circle
      const faceMax = baseR + liftMax; // at full lift it stands on the swept outline
      // issue #108: the shoe that carries the contact walk below the guide mouth.
      const shoeHeightCm = g.guideFrom - faceMax - G.oilFilm;
      if (shoeHeightCm <= 0)
        throw new Error(`${bore.name}: the #108 shoe needs ${(-shoeHeightCm).toFixed(4)} cm more than the room from the full-lift face to the guide mouth leaves after the oil film, so this follower cannot be shod and guided at once`);
      lifters.push({
        name: bore.name, cyl: bore.cyl, valve: bore.valve, bank, x: bore.x,
        radius: G.stemRadius, boreRadius: G.boreRadius, oilFilm: G.oilFilm,
        length: g.bodyLength,
        faceMin, faceMax,
        faceAcrossHalfCm: G.faceAcrossHalfCm, faceXHalfCm: G.stemRadius, shoeHeightCm,
        topMin: faceMin + g.bodyLength, topMax: faceMax + g.bodyLength,
        axisOut: g.axisOut, axisAlong: g.axisAlong,
        guideFrom: g.guideFrom, guideTo: g.guideTo,
        engagementMin: faceMin + g.bodyLength - g.guideFrom,
        engagementMax: g.guideTo - g.guideFrom,
        // the closest the body's own surface ever comes to the crank axis: the
        // outboard end, measured across the film the room is owed by
        crankClearR: Math.hypot(g.axisAlong + g.bodyTop, g.axisOut - G.stemRadius),
        linerClearR: g.axisOut - G.stemRadius, // off its own cylinder's bore axis line
      });
    }
  }
  return {
    lifters,
    baseRadius: baseR,
    liftMaxCm: liftMax,
    bodyRadius: G.stemRadius,
    boreRadius: G.boreRadius,
    oilFilm: G.oilFilm,
    bodyLengthCm: G.banks.L.bodyLength,
    engagementMinCm: Math.min(...lifters.map((l) => l.engagementMin)),
    engagementMaxCm: Math.max(...lifters.map((l) => l.engagementMax)),
    crankClearCm: Math.min(...lifters.map((l) => l.crankClearR)),
    reliefR: G.reliefR,
    crankSideAirCm: G.crankSideAirCm,
    maxSweep: G.maxSweep,
    tunnelBoreR: G.tunnelBoreR,
    // issue #108: the published shoe, per follower and as the row's own facts
    faceAcrossHalfCm: G.faceAcrossHalfCm,
    faceMarginCm: G.faceMarginCm,
    walkMaxCm: G.walkMaxCm,
    grindCm: G.grindCm,
    shoeHeightCm: Math.min(...lifters.map((l) => l.shoeHeightCm)),
  };
}

/**
 * Issue #46 (slice 8K): the rocker train this variant's head has to carry, derived
 * from the lever slice 8J published (SPEC.variants.ohv.rockerRatio, the seat law in
 * SPEC.head and the lifter axes ohvLifterGallery/ohvLifters cut) - never typed.
 *
 * Each side's shaft stands on a plane `iron.pad + iron.shaftR` above the highest the
 * valve tip ever reaches (the plane test/ohv-valve.test.mjs measures its interface law
 * against); the intake shaft is raised `iron.stagger` further along the bore axis,
 * because on one plane an intake rocker's pushrod arm cuts the same cylinder's exhaust
 * valve (tmp/8k-fit.mjs). A support stands each side of every rocker, at the midpoint
 * of each gap between them, so no lever and no support share a plane on one shaft.
 */
export function ohvRockerLayout(id = 'ohv') {
  const v = variantEntry(id);
  const iron = v.rocker;
  const R = v.rockerRatio;
  const H = SPEC.head;
  const G = ohvLifterGallery();
  const F = ohvLifters(G);
  const plane = H.seatA + Math.cos(H.valveAngle * DEG) * (H.stemToTip - SPEC.valves.maxLift) + iron.pad + iron.shaftR;
  const sides = {};
  for (const valve of ['intake', 'exhaust']) {
    const s = valveSide(valve);
    const tipOut = s * (H.seatOffset + Math.sin(H.valveAngle * DEG) * H.stemToTip);
    const along = plane + (valve === 'intake' ? iron.stagger : 0);
    const rockers = [];
    const supports = [];
    for (const bank of ['L', 'R']) {
      const lifterOut = G.banks[bank].axisOut;
      const bankRockers = SPEC.cylinders.filter((c) => c.bank === bank).map((c) => {
        const l = F.lifters.find((x) => x.cyl === c.num && x.valve === valve);
        const stationX = SPEC.block.stations[c.station];
        return { cyl: c.num, bank, x: (R * l.x + stationX) / (R + 1), lifterX: l.x, stationX };
      }).sort((a, b) => a.x - b.x);
      rockers.push(...bankRockers);
      // one support each side of every rocker: the midpoint of each gap, plus the two
      // outboard ends at half the adjacent gap
      const xs = bankRockers.map((r) => r.x);
      const at = [...xs.slice(1).map((x, i) => (x + xs[i]) / 2), xs[0] - (xs[1] - xs[0]) / 2, xs.at(-1) + (xs.at(-1) - xs.at(-2)) / 2];
      at.sort((a, b) => a - b).forEach((x, index) => supports.push({ bank, valve, index, x }));
    }
    // Slice 8M-e (issue #16, the option B decision posted on issue #77): the line this row
    // publishes is the one whose in-plane perpendicular arms to the valve axis and to the
    // lifter bore axis ARE SPEC.variants.ohv.rockerRatio. The line published here before -
    // pivotOut = (R * lifterOut + tipOut) / (R + 1), intake out 2.5724 / exhaust 6.5917 -
    // reads the ratio off out coordinates and is exact only in the "out" projection: measured
    // against the axes the lever presses, tmp/8me-pivot.mjs -> tmp/v8-8me-pivot.out found it
    // carrying 7.8391 / 5.0643 = 1.5479 (intake) and 1.5304 / 1.0451 = 1.4644 (exhaust).
    // Solving armValve = R * armPushrod for the pivot gives the closed form below, and both
    // rows then read 1.500000 (intake arms 7.7441 / 5.1627, exhaust 1.5450 / 1.0300).
    // test/support/ohv-lever.mjs re-derives the same form from SPEC.head alone so the laws
    // never measure against the number they are gating.
    const leverOf = (bank) => {
      const C = SPEC.cylinders.find((c) => c.bank === bank);
      const seat = valveSeatPoint(C, valve);
      const dir = valveAxisDir(C, valve);
      const up = bankUp(bank), ou = bankOut(bank);
      const dirAlong = dir[0] * up[0] + dir[1] * up[1] + dir[2] * up[2];
      const dirOut = dir[0] * ou[0] + dir[1] * ou[1] + dir[2] * ou[2];
      const c = (seat.along - along) * dirOut - seat.out * dirAlong;
      const pivot = (R * G.banks[bank].axisOut - c) / (dirAlong + R);
      return {
        pivot,
        armValve: Math.abs((along - seat.along) * dirOut - (pivot - seat.out) * dirAlong),
        armPushrod: Math.abs(G.banks[bank].axisOut - pivot),
        seat, dir, dirAlong, dirOut,
        tipAlong: seat.along + H.stemToTip * dirAlong,
        tipOut: seat.out + H.stemToTip * dirOut,
      };
    };
    const leverL = leverOf('L'), leverR = leverOf('R');
    if (Math.abs(leverL.pivot - leverR.pivot) > 1e-9)
      throw new Error(`ohvRockerLayout(): the ${valve} row's lever solves to out ${leverL.pivot.toFixed(4)} on bank L and ${leverR.pivot.toFixed(4)} on bank R while this row publishes one shaft line for both banks: the head cannot bore one pair of tunnels for two different lines`);
    // Slice 8M-e (issue #16): the route of one lever's valve arm, in the plane the plug
    // stands in. The hub is on the shaft line, the tip is on the cylinder axis at out
    // tipOut; the plug axis of that same cylinder is the line x = stationX, out = 0 - so an
    // arm drawn straight between them crosses it (intake 0.3310 cm left bank / 0.9761 cm
    // right bank, tmp/8me-elbow.mjs). The arm is a round bar of iron.armHalfWidth, so its
    // centreline has to keep SPEC.plug.hex.r + armHalfWidth + iron.plugAir off that axis -
    // hex.r because the hex corner is the plug's widest silhouette - and where the straight
    // line would cut the plug the route walks the shorter tangent arc around that keep
    // circle: tangents from both ends, then the arc between them. The shorter arc is the
    // side that also clears the shaft bearing boots; the longer one comes 0.7912 cm against
    // a boot (same run). `along` walks from the shaft plane down to this valve's tip while
    // the route turns, which is the way the arm actually leans off the shaft.
    // The circle is published (SPEC.variants.ohv.rocker.plugKeep), not derived from plugAir
    // alone: a lever turning about its own shaft line moves the arc relative to the plug axis,
    // and at hex.r + armHalfWidth + plugAir = 2.6000 cm the rest arm keeps 1.2731 cm of
    // surface air while its own swing carries it to 0.8883 cm against a plug hex
    // (tmp/8me-keep.mjs -> tmp/v8-8me-keep.out). plugKeep is the circle whose swept arm still
    // clears the published air; a smaller one is refused here rather than discovered by a law.
    const keepR = iron.plugKeep;
    if (keepR < SPEC.plug.hex.r + iron.armHalfWidth + iron.plugAir)
      throw new Error(`ohvRockerLayout(): SPEC.variants.ohv.rocker.plugKeep ${keepR} is less than SPEC.plug.hex.r + armHalfWidth + plugAir = ${(SPEC.plug.hex.r + iron.armHalfWidth + iron.plugAir).toFixed(4)}: an arm of that bar radius walking that circle is already inside the air this variant publishes`);
    const routeOf = (bank, rk, lv) => {
      const S = { u: rk.x - rk.stationX, v: lv.pivot };
      const T = { u: 0, v: lv.tipOut };
      const abx = T.u - S.u, aby = T.v - S.v;
      const t = Math.max(0, Math.min(1, -(S.u * abx + S.v * aby) / (abx * abx + aby * aby)));
      const cross = Math.hypot(S.u + abx * t, S.v + aby * t);
      const lin = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
      let pts, arcDeg = 0;
      if (cross >= keepR) {
        pts = lin([S.u, S.v], [T.u, T.v], 32);
      } else {
        const dS = Math.hypot(S.u, S.v), dT = Math.hypot(T.u, T.v);
        const aS = Math.atan2(S.v, S.u), aT = Math.atan2(T.v, T.u);
        // The tangent half-angle at an end point that already stands inside the keep circle
        // (the hub does: it is 2.5235 cm off its own plug axis against a 2.6000 cm keep
        // circle) is 0, so its tangent point is the keep circle in the hub's own direction -
        // the arm steps outboard from the shaft before it turns. That is the honest route,
        // not a shortcut through the plug.
        const alS = Math.acos(Math.min(1, keepR / dS));
        const alT = Math.acos(Math.min(1, keepR / dT));
        let best = null;
        for (const sgn of [1, -1]) {
          const th1 = aS - sgn * alS, th2 = aT + sgn * alT;
          let da = th2 - th1;
          while (da > Math.PI) da -= 2 * Math.PI;
          while (da < -Math.PI) da += 2 * Math.PI;
          if (!best || Math.abs(da) < Math.abs(best.da))
            best = { da, th1, p1: [keepR * Math.cos(th1), keepR * Math.sin(th1)] };
        }
        const n = Math.max(2, Math.round((Math.abs(best.da) / (2 * Math.PI)) * 96));
        const arc = Array.from({ length: n + 1 }, (_, i) => {
          const th = best.th1 + (best.da * i) / n;
          return [keepR * Math.cos(th), keepR * Math.sin(th)];
        });
        pts = [...lin([S.u, S.v], best.p1, 16).slice(0, -1), ...arc, ...lin(arc.at(-1), [T.u, T.v], 16)];
        arcDeg = Math.abs(best.da) / DEG;
      }
      // Put the (u, v) route back on the lever: `x` off the plug axis, `out`, and `along`
      // walking from this row's shaft plane down to this valve's tip.
      const at = pts.map((p, i) => ({
        x: rk.stationX + p[0],
        out: p[1],
        along: along + (lv.tipAlong - along) * (i / (pts.length - 1)),
      }));
      // Slice 8M-e (issue #16): the arm's round bar starts where it can stand without crossing
      // the bore its hub is machined in. An arm whose centreline starts on the shaft line
      // carries bar iron inside the bore the journal turns in - tmp/8me-diag.mjs measured
      // 0.2300 cm of it at the section published then - and that iron is where the shaft has to
      // turn. So the drawn arm is trimmed to the first point at
      // armRootR = shaftBoreR + armHalfWidth, and `arm` is the published path from there on:
      // the bar's iron then stands at armRootR - armHalfWidth = shaftBoreR at the deepest and
      // never inside it. A radial stub from the hub face closes the gap the
      // trimmed start would leave (src/render/valvetrain.js).
      const rootR = iron.shaftR + iron.shaftClear + iron.armHalfWidth;
      const rho = (p) => Math.hypot(p.along - along, p.out - lv.pivot);
      let cut = 1;
      while (cut < at.length && rho(at[cut]) < rootR) cut += 1;
      if (cut >= at.length)
        throw new Error(`ohvRockerLayout(): the ${bank} ${valve} arm route stays inside armRootR ${rootR} cm about its shaft line, so this lever has no arm to draw - its tip stands ${rho(at.at(-1)).toFixed(4)} cm off the line`);
      const c0 = at[cut - 1], c1 = at[cut];
      const a0 = c0.along - along, o0 = c0.out - lv.pivot;
      const da = c1.along - c0.along, dv = c1.out - c0.out;
      const qa = da * da + dv * dv;
      const qb = 2 * (a0 * da + o0 * dv);
      const qc = a0 * a0 + o0 * o0 - rootR * rootR;
      const step = qa < 1e-12 ? 0 : (-qb + Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc))) / (2 * qa);
      const root = { x: c0.x + (c1.x - c0.x) * step, along: a0 + da * step + along, out: o0 + dv * step + lv.pivot };
      return {
        pts: at, arm: [root, ...at.slice(cut)], root, rootR,
        kind: cross >= keepR ? 'straight' : 'walked', arcDeg, cross, keepR,
      };
    };
    for (const rk of rockers) rk.route = routeOf(rk.bank, rk, leverOf(rk.bank));
    sides[valve] = {
      valve, along, pivotOut: leverL.pivot, tipOut,
      armValve: leverL.armValve, armPushrod: leverL.armPushrod,
      lifterOut: G.banks.L.axisOut, rockers, supports,
    };
  }
  const shafts = [];
  for (const valve of ['intake', 'exhaust']) {
    for (const bank of ['L', 'R']) {
      const xs = sides[valve].supports.filter((s) => s.bank === bank).map((s) => s.x).sort((a, b) => a - b);
      shafts.push({
        bank, valve,
        r: iron.shaftR, // the machined journal: the bore less the published running clearance
        boreR: iron.shaftR + iron.shaftClear,
        along: sides[valve].along, pivotOut: sides[valve].pivotOut,
        journals: xs,
        // The shaft ends flush with the outermost bearing lands: the land IS the bore band,
        // so a shaft that stops short leaves that land's bore empty and one that runs past it
        // sticks out of the last bore into the cover volume with no journal behind it.
        x0: xs[0] - iron.supportHalfWidth,
        x1: xs.at(-1) + iron.supportHalfWidth,
        oilR: SPEC.oil.feedDrillR, // the internal way, at the published radial-feed radius
      });
    }
  }
  return {
    stagger: iron.stagger,
    pad: iron.pad,
    shaftR: iron.shaftR,
    shaftBoreR: iron.shaftR + iron.shaftClear,
    armHalfWidth: iron.armHalfWidth,
    supportHalfWidth: iron.supportHalfWidth,
    castWall: iron.castWall,
    // the radius a lever's arm bar is trimmed to: the bore it rides plus the bar itself
    armRootR: iron.shaftR + iron.shaftClear + iron.armHalfWidth,
    plugKeep: iron.plugKeep,
    plane, // the slice 8J interface plane the exhaust shaft stands on
    // the highest any of this variant's casting may stand without eating the room a
    // shaft bore and its wall need (issue #46: the DOHC port plane does not clear it)
    castingTopA: Math.min(...Object.values(sides).map((r) => r.along)) - (iron.shaftR + iron.shaftClear + iron.castWall),
    // Slice 8M-e (issue #16): the face this head actually machines its rocker guide hubs
    // and rocker-shaft boots to. castingTopA is a ceiling, not a face: it is the highest the
    // iron may stand and still leave a shaft bore and its wall room, and the bores are
    // machined into it from below.
    //
    // The face itself is driven by the rocker arms that pass over this band. A follower arm
    // is a round bar of iron.armHalfWidth whose centreline ends at the pad plane - the top
    // of the pushrod it presses - so the bar's iron reaches iron.armHalfWidth below that
    // plane, and the guide rail it passes over has to keep iron.castWall under that iron:
    // the crown is the tightest pad plane less the bar radius less the cast wall.
    // Measured, not remembered - tmp/nc-8me.py control c1 restores exactly the face this
    // comment supersedes (the pad plane less only the cast wall, 31.3013) and the clearance
    // law then reports the left-bank cyl7 exhaust follower arm centreline 0.3363 cm off the
    // drawn pushrod-gallery rail, i.e. 0.2137 cm of bar iron INSIDE that rail, since the bar
    // reaches iron.armHalfWidth 0.5500 below its own centreline end (tmp/v8-8me-nc-c1.out,
    // output-sha256 c1ea146d4954e6bd496236032785825703b05d85e8677b987ca6e03d6538e448).
    // Control c1b restores the face before that - castingTopA used as a face rather than a
    // ceiling - and the same centreline reads 0.2673 cm (tmp/v8-8me-nc-c1b.out,
    // output-sha256 62547e22d3ba2a38946b52a01d7d3a7d691ecd6643d84ea453a6371d996e67e1). The
    // floor both violate is armHalfWidth + castWall = 0.8500 cm, which is exactly what the
    // face below subtracts. tmp/8me-pad.mjs -> tmp/v8-8me-pad.out (output-sha256
    // 1285b252a3469a990ae913dc2260bec3760f11c2732d25439f44fa51f80b9f90) read the same
    // conflict the other way round - pad point to a crown at castingTopA: 0.2596 cm (left
    // bank) / 0.2851 cm (right bank) of air. The exhaust row is the binding one; that run
    // read it at along 32.1513 and the intake pad at 33.6013, and both stand 0.0500 higher
    // at issue #74's 0.5000 journal (32.2013 / 33.6513, tmp/v8-74-geom.out), because iron.pad
    // is measured from the shaft's own surface.
    //
    // Superseded twice here, in order: one face at castingTopA, then one face at the pad
    // plane less only the cast wall (31.3013). Neither leaves the arm bar its radius.
    machinedTopA: Math.min(
      Math.min(...Object.values(sides).map((r) => r.along)) - (iron.shaftR + iron.shaftClear + iron.castWall),
      Math.min(...Object.values(sides).map((r) => r.along)) - iron.pad - iron.armHalfWidth - iron.castWall,
    ),
    sides,
    // slice 8M-d (issue #69): one turned shaft per line per bank, the solid that turns in
    // the ten boots slice 8M-c bored. Derived from the supports the head casts a land at.
    shafts,
    supports: Object.values(sides).flatMap((r) => r.supports),
  };
}

/**
 * Slice 8N (issue #46): the iron an OHV rocker lever carries through the whole lift its
 * published ratio allows, boxed per bank in the frame the layout already works in.
 *
 * A lever turns about its own shaft line, so the envelope it owes a cover is not the rest pose
 * plus a guess. Every centreline point ohvRockerLayout() publishes for the valve arm
 * (`rockers[].route.arm`), plus the pad end that arm's lever presses on (ohvPushrods().rods),
 * is rotated about that line from 0 to camLift / armPushrod and boxed, each bar point padded by
 * SPEC.variants.ohv.rocker.armHalfWidth because the route is a centreline and the iron is the
 * pipe src/render/valvetrain.js buildOhvRockers() draws around it. The hub is the disc that
 * renderer draws - shaftBoreR + castWall across, 2 * supportHalfWidth wide along x - and a disc
 * whose axis IS the turn axis is invariant under the turn, so it enters the box unmoved.
 * camLift = SPEC.valves.maxLift / SPEC.variants.ohv.rockerRatio is the follower-side lift the
 * published ratio allows (slice 8I, issue #45), and the sign of the turn is the one that carries
 * this valve's tip down its own published axis, which is how src/render/valvetrain.js poses it.
 *
 * MEASURED AGAINST THE SCENE, both banks (tmp/8n-true.mjs -> tmp/v8-8n-true.out, output-sha256
 * 52c34ea2ec7a4de46ba82d9e009e135665f0a617a5774a13663701af79cbe1b1): every authored vertex of
 * every drawn lever mesh, turned about its own shaft line in the bank frame through 48 steps by
 * the renderer's own pose law, reads bank L x -17.0500..19.9446 along 30.6505..34.9313 out
 * -5.5864..8.3173, bank R x -19.9442..17.0500 along 30.6461..34.9313 out -5.5864..8.2797. The
 * two banks are not mirror images: the plug-keep arc routeOf() solves per bank, and the arc the
 * left bank takes swings 0.6051 cm lower and 0.6065 cm higher in `along` than the right bank's
 * does. An envelope mirrored from one bank onto the other would miss that much swept iron, which
 * is why the box is solved per bank here. (An earlier probe turned the meshes by their
 * `matrixWorld` on top of the turn and read bank L along 29.7704..35.5378 out -5.5864..8.3171 -
 * that record, tmp/v8-8n-fit.out, double-poses the iron and is superseded.)
 *
 * AND CHECKED LEVER BY LEVER (tmp/8n-sweepsound.mjs -> tmp/v8-8n-sweepsound.out, output-sha256
 * 54e0b3b30f9ef46dd49ad57173b207f2b15f1bee3cdee29b4d3b825f13d379e3): the 16 derived boxes contain
 * the 16 drawn swept boxes at every one of the six faces - 18 of 18 checks read "contains", 0
 * fail, the tightest margin 0.0049 cm at an intake tip foot and the loosest 0.2398 cm.
 *
 * AND MEASURED AGAINST THE HEAD (tmp/8n-pen.mjs -> tmp/v8-8n-pen.out, output-sha256
 * 5a9ee760dd869ca42110a55e501a819223294116a3111908b8e9714dc1a5f194): 214,113 swept lever points
 * tested by ray parity against the 95,032 triangles of the head's own iron, 0 of them inside -
 * the room this sweep needs is machined already (slices 8K and 8M-c), which is what a rocker
 * cover may be stood on.
 */
export function ohvRockerSweep(id = 'ohv', steps = 24) {
  const v = variantEntry(id);
  const L = ohvRockerLayout(id);
  const P = ohvPushrods();
  const iron = v.rocker;
  const camLift = SPEC.valves.maxLift / v.rockerRatio;
  const hubR = L.shaftBoreR + iron.castWall;
  const hubHalfX = iron.supportHalfWidth;
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const banks = {};
  const levers = [];
  for (const valve of ['intake', 'exhaust']) {
    const s = L.sides[valve];
    for (const rk of s.rockers) {
      const bank = rk.bank;
      const up = bankUp(bank), ou = bankOut(bank);
      const k = dot3([1, 0, 0], cross3(up, ou)); // +1 or -1: this bank's turn sense in (along, out)
      const C = SPEC.cylinders.find((c) => c.num === rk.cyl);
      const rod = P.rods.find((r) => r.cyl === rk.cyl && r.valve === valve);
      const tip = rk.route.arm.at(-1);
      const maxTurn = camLift / s.armPushrod;
      // The turn that OPENS this valve: of the two ways the lever can swing, the one whose tip
      // displacement has a negative component along this valve's own published axis. src/render/
      // valvetrain.js buildOhvRockers() picks the same one off the world cross product; picking it
      // here off the displacement instead of off a hand-derived (along, out) sign keeps the two
      // in step - a signed (along, out) turn picked from bank handedness alone put the exhaust tip
      // on the wrong side of its hub and read the swept `out` 0.5429 cm short of the drawn iron.
      const dir = valveAxisDir(C, valve);
      const rot = (p, th) => {
        const a = p.along - s.along, o = p.out - s.pivotOut;
        const c = Math.cos(th), si = Math.sin(th);
        return { x: p.x, along: s.along + (a * c - k * o * si), out: s.pivotOut + (k * a * si + o * c) };
      };
      const opens = (th) => {
        const q = rot(tip, th);
        const da = q.along - tip.along, do2 = q.out - tip.out;
        return dir[0] * (da * up[0] + do2 * ou[0]) + dir[1] * (da * up[1] + do2 * ou[1]) + dir[2] * (da * up[2] + do2 * ou[2]) < 0;
      };
      if (!opens(maxTurn) && !opens(-maxTurn))
        throw new Error(`ohvRockerSweep(): neither swing moves cyl ${rk.cyl} ${valve} down its valve axis`);
      const swing = opens(maxTurn) ? maxTurn : -maxTurn;
      // The two arm ends carry a foot each (SPEC.variants.ohv.rocker.tipFoot): a boss of the
      // arm's own radius standing ON the follower's axis with its outer face at the contact
      // point. A foot can reach no further from its end point than its radius plus its height,
      // so the two end points are padded by armHalfWidth + tipFoot and the interior points by
      // armHalfWidth - conservative by construction, and it is why the derived box stands
      // 0.1077 cm of extra air in `out` at the intake tips against the drawn iron measured below.
      const tipR = iron.armHalfWidth + iron.tipFoot;
      const pts = [...rk.route.arm.map((p) => ({ ...p, r: iron.armHalfWidth })),
        { x: rod.x, along: rod.to, out: rod.out, r: tipR }];
      pts[pts.length - 2] = { ...pts[pts.length - 2], r: tipR }; // this arm's tip
      const box = { x0: Infinity, x1: -Infinity, along0: Infinity, along1: -Infinity, out0: Infinity, out1: -Infinity };
      const eat = (aLo, aHi, oLo, oHi, xLo, xHi) => {
        box.x0 = Math.min(box.x0, xLo); box.x1 = Math.max(box.x1, xHi);
        box.along0 = Math.min(box.along0, aLo); box.along1 = Math.max(box.along1, aHi);
        box.out0 = Math.min(box.out0, oLo); box.out1 = Math.max(box.out1, oHi);
      };
      // Every bar point is carried through the opening turn at `steps` samples and its iron is
      // padded by armHalfWidth on all three axes. Sampling the angle - rather than only the ends
      // of the turn - is what catches an arc that crosses one of the frame's axes: the exhaust
      // row's tip side crosses the -along axis inside its 40.794 deg turn, and at `steps` the
      // sag left unmeasured is rho * (1 - cos(swing / 2 / steps)) = 0.0087 cm at this row's
      // largest rho 7.9342, which is what the drawn meshes are checked against below.
      for (const p of pts) {
        for (let i = 0; i <= steps; i++) {
          const q = rot(p, swing * (i / steps));
          eat(q.along - p.r, q.along + p.r, q.out - p.r, q.out + p.r, p.x - p.r, p.x + p.r);
        }
      }
      // the hub disc itself: its axis IS the turn axis, so it enters the box unmoved
      eat(s.along - hubR, s.along + hubR, s.pivotOut - hubR, s.pivotOut + hubR, rk.x - hubHalfX, rk.x + hubHalfX);
      const b = (banks[bank] ??= { x0: Infinity, x1: -Infinity, along0: Infinity, along1: -Infinity, out0: Infinity, out1: -Infinity });
      for (const key of ['x0', 'along0', 'out0']) b[key] = Math.min(b[key], box[key]);
      for (const key of ['x1', 'along1', 'out1']) b[key] = Math.max(b[key], box[key]);
      levers.push({ cyl: rk.cyl, bank, valve, x: rk.x, maxTurnDeg: maxTurn / DEG, box });
    }
  }
  return { camLift, steps, banks, levers };
}

/**
 * Slice 8N (issue #46): the bolt-on rocker cover that closes this variant's rocker train in
 * place of the cam bosses the DOHC build carries (SPEC.variants.ohv.pendingHardware named the
 * family; SPEC.variants.ohv.cover publishes the iron and the air).
 *
 * WHAT THE COVER HAS TO HOLD is derived, not typed. The cavity is the union of
 *   - ohvRockerSweep()'s swept lever envelope for this bank,
 *   - the five rocker-shaft boots the head casts at the published journal pairs (the same
 *     bands src/render/heads.js draws: support x +/- SPEC.variants.ohv.rocker.supportHalfWidth,
 *     sole at ohvRockerLayout().machinedTopA, top at the intake shaft plane plus the
 *     shaftBoreR + castWall room each bore needs), and the four turned shafts riding in them,
 *   - the plug hex and boot iron above that crown face, standing on SPEC.head.stayTopA +
 *     SPEC.plug.bossOff and stacked by the published segment lengths,
 *   - the valve row's own upper iron: the 8 coil tubes this bank's springs stand in, from the
 *     head's fixed spring seat up to the retainer underside, sized on SPEC.valves.springRadius +
 *     SPEC.valves.springWireRadius around each published valve axis. They reach further inboard
 *     than the lever sweep does, and they are what the inboard wall is sized against.
 * grown by SPEC.variants.ohv.cover.air on the four side faces and the roof. The cavity floor is
 * the crown face itself: iron a lever dips under that plane (the derived swept box reads
 * along 30.4988 against machinedTopA 30.8013 at the issue #74 section, 30.4945 against
 * 30.7513 at the 0.4500 journal before it - tmp/v8-74-geom.out) belongs to the pockets the
 * head casting machines for it, and a cover cannot carry a floor through them.
 *
 * WHERE IT BOLTS is measured, not assumed. tmp/8n-crown2.mjs -> tmp/v8-8n-crown2.out ray-cast
 * the drawn head's crown on a 0.25 cm grid and named the owner of every cell that tops at
 * machinedTopA: the fore/aft bulkhead crowns carry land x 20.30..28.24 / out -7.64..7.64
 * (1791 cells fore, 1814 aft on bank L), the pushrod gallery carries two 0.3000 cm spine-bar
 * crowns at out 6.7868..7.0868 (under the five shaft boots, so not land a cover may use) and
 * 8.1868..8.4868, and between them at |x| under 20.3 there is no crown at all - the rails and
 * deck ribs top at 27.00 and 30.00 and the spring tubes at 30.2235. That was the land issue #80
 * found missing. So this
 * cover is footed on exactly two flanges, fore and aft, each inside the bulkhead land by
 * cover.landInset, its in/out flank walls cantilevered off them; every bolt seat stands on a
 * flange at cover.seatInset from its edge, which puts all of them on bulkhead iron and none of
 * them on a 0.30 cm gallery strip no hex could straddle.
 *
 * Slice 80 closed that shortfall without moving this cover: ohvSealRim() below derives the
 * machined rim the head now carries at machinedTopA (inboard band on the rail top, outboard leg
 * on the gallery band with two measured exhaust-outlet bridges per bank, fore/aft corner tabs),
 * src/render/heads.js draws it as seal-rim-<bank>-* solids, and test/ohv-crown-land.test.mjs
 * walks the cover wall loop over the drawn iron. The cover keeps its two footed flanges: the
 * rim is sealing land, not a bolted joint.
 *
 * The land edges come from published planes less the fillet those bulkhead boxes carry:
 * SPEC.head.edgeX - landFillet and (block deck end - SPEC.head.bulkheadInset) + landFillet in x,
 * SPEC.head.webOut1 - landFillet in out. tmp/v8-8n-crown2.out read 28.24 and 20.30 against
 * 28.25 and 20.30 for a 0.02 cm probe step, and 7.64 against 7.65 - the probe steps inward, so
 * the published edges are the casting's own.
 */
export function ohvCoverLayout(id = 'ohv', steps = undefined) {
  const v = variantEntry(id);
  const C = v.cover;
  if (!C) throw new Error(`ohvCoverLayout(): SPEC.variants.ohv.cover is not published for variant "${id}"`);
  const n = steps ?? C.sweepSteps;
  const L = ohvRockerLayout(id);
  const S = ohvRockerSweep(id, n);
  const P = ohvPushrods();
  const K = v.rocker;
  const H = SPEC.head;
  const room = L.shaftBoreR + K.castWall; // the iron each shaft bore is machined in
  const footA = L.machinedTopA; // the crown face the cover is footed on
  const empty = () => ({ x0: Infinity, x1: -Infinity, along0: Infinity, along1: -Infinity, out0: Infinity, out1: -Infinity });
  const join = (a, b) => ({
    x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1),
    along0: Math.min(a.along0, b.along0), along1: Math.max(a.along1, b.along1),
    out0: Math.min(a.out0, b.out0), out1: Math.max(a.out1, b.out1),
  });
  const banks = {};
  for (const bank of ['L', 'R']) {
    const by = (valve) => L.sides[valve].supports.filter((s) => s.bank === bank).sort((a, b) => a.x - b.x);
    const is = by('intake'), es = by('exhaust');
    if (is.length !== es.length)
      throw new Error(`ohvCoverLayout(): bank ${bank} puts ${is.length} intake and ${es.length} exhaust bearing lands on its shafts; the boots pair one of each`);
    // the boots, band by band, exactly as src/render/heads.js casts them
    const boots = is.map((s, i) => ({
      name: `shaft-boss-${bank}-${i + 1}`,
      x0: Math.min(s.x, es[i].x) - K.supportHalfWidth,
      x1: Math.max(s.x, es[i].x) + K.supportHalfWidth,
      along0: footA, along1: L.sides.intake.along + room,
      // src/render/heads.js shaftBoot() casts one L that carries BOTH shaft bores: its out
      // band runs from the intake line less room to the exhaust line plus room, and its
      // crown plane is the intake line plus room. tmp/v8-8n-crown2.out reads those planes.
      out0: L.sides.intake.pivotOut - room, out1: L.sides.exhaust.pivotOut + room,
    }));
    const shafts = L.shafts.filter((s) => s.bank === bank).map((s) => ({
      name: `shaft-${bank}-${s.valve}`,
      x0: s.x0, x1: s.x1,
      along0: s.along - s.r, along1: s.along + s.r,
      out0: s.pivotOut - s.r, out1: s.pivotOut + s.r,
    }));
    // plug iron above the crown face: the seat face stands at stayTopA + plug.bossOff and the
    // stack runs up from there at the published segment lengths. Only the hex and the boot are
    // iron the cover has to ENCLOSE; the terminal stands above the roof and reaches it through
    // the drilled plug hole (clause 4), so it sizes no cavity face.
    const bossA = H.stayTopA + SPEC.plug.bossOff;
    const plugs = SPEC.cylinders.filter((c) => c.bank === bank).map((c) => {
      const x = SPEC.block.stations[c.station];
      let a = bossA;
      const segs = ['hex', 'boot', 'terminal'].map((key) => {
        const s = SPEC.plug[key];
        const seg = { name: `plug-cyl${c.num}-${key}`, key, x0: x - s.r, x1: x + s.r, along0: a, along1: a + s.len, out0: -s.r, out1: s.r };
        a += s.len;
        return seg;
      });
      return { cyl: c.num, x, bossA, top: a, segs };
    });
    const enclosed = (key) => key === 'hex' || key === 'boot';
    const bootBox = boots.reduce(join, empty());
    // The valve row's own iron above that crown face. A spring stands on the head's fixed spring
    // seat around its own valve axis and is compressed by lift, so the pose a cover has to clear
    // is the installed one src/render/valvetrain.js builds: a coil of SPEC.valves.springRadius
    // centre radius carrying SPEC.valves.springWireRadius of wire, from the seat (SPEC.head
    // .guideLength up the axis) to the retainer underside (SPEC.head.stemToTip -
    // SPEC.head.retainerGap). Sizing the inboard wall on the lever sweep alone put it straight
    // through the intake springs: test/heads.test.mjs read 24 vertices of spring-cyl1-intake
    // inside a wall standing at out -6.5441..-6.2941 (tmp/v8-8n-suite1.out, slice 8N). The row
    // reaches out -6.4371 analytic against -6.3980 drawn (tmp/8n-springbox.mjs ->
    // tmp/v8-8n-springbox.out): the coil tube is the wider of the two, as a bound has to be.
    const coilR = SPEC.valves.springRadius + SPEC.valves.springWireRadius;
    const frameAxes = [['x', [1, 0, 0]], ['along', bankUp(bank)], ['out', bankOut(bank)]];
    const springs = SPEC.cylinders.filter((c) => c.bank === bank).flatMap((c) => ['intake', 'exhaust'].map((valve) => {
      const d = valveAxisDir(c, valve);
      const s = valveSeatPoint(c, valve);
      const at = (len) => [s.x + d[0] * len, s.y + d[1] * len, s.z + d[2] * len];
      const a0 = at(H.guideLength), a1 = at(H.stemToTip - H.retainerGap);
      // A linear functional over a tube of radius r around d takes its extremes on the end
      // circles: the reach off the axis is r times the part of the frame axis perpendicular to d.
      const reach = (n) => {
        const dn = n[0] * d[0] + n[1] * d[1] + n[2] * d[2];
        const perp = Math.hypot(n[0] - dn * d[0], n[1] - dn * d[1], n[2] - dn * d[2]);
        const f = (p) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2];
        return { lo: Math.min(f(a0), f(a1)) - perp * coilR, hi: Math.max(f(a0), f(a1)) + perp * coilR };
      };
      const r = Object.fromEntries(frameAxes.map(([key, n]) => [key, reach(n)]));
      return {
        name: `spring-cyl${c.num}-${valve}`, cyl: c.num, valve, coilR,
        box: { x0: r.x.lo, x1: r.x.hi, along0: Math.max(r.along.lo, footA), along1: r.along.hi, out0: r.out.lo, out1: r.out.hi },
      };
    }));
    const need = [{ at: 'the swept lever envelope', box: S.banks[bank] },
      { at: 'the rocker-shaft boots', box: bootBox },
      { at: 'the rocker shafts', box: shafts.reduce(join, empty()) },
      ...springs.map((s) => ({ at: s.name, box: s.box })),
      ...plugs.flatMap((p) => p.segs.filter((s) => enclosed(s.key) && s.along1 > footA)
        .map((s) => ({ at: s.name, box: { ...s, along0: Math.max(s.along0, footA) } })))];
    const inner = need.reduce((acc, q) => join(acc, q.box), empty());
    const ceilingA = inner.along1 + C.air;
    const cavity = {
      x0: inner.x0 - C.air, x1: inner.x1 + C.air,
      along0: footA, along1: ceilingA,
      out0: inner.out0 - C.air, out1: inner.out1 + C.air,
      footA,
    };
    // the land this head actually machines at that crown face
    const deckEnd = SPEC.block.stations[0] + SPEC.block.pitch / 2;
    const landX0 = deckEnd - H.bulkheadInset + C.landFillet;
    const landX1 = H.edgeX - C.landFillet;
    const landOut = H.webOut1 - C.landFillet;
    const bossR = P.boreRadius + v.pushrod.castWall; // the guide hub each gallery bore is machined in
    const own = P.rods.filter((r) => r.bank === bank);
    const axisOut = own[0].out;
    const land = [
      { name: `chimney-${bank}-fore-crown`, owner: `chimney-${bank}-fore`, x0: landX0, x1: landX1, out0: -landOut, out1: landOut, along0: footA, along1: footA },
      { name: `chimney-${bank}-aft-crown`, owner: `chimney-${bank}-aft`, x0: -landX1, x1: -landX0, out0: -landOut, out1: landOut, along0: footA, along1: footA },
      {
        name: `pushrod-gallery-${bank}-spine-crown`, owner: `pushrod-gallery-${bank}`,
        x0: Math.min(...own.map((r) => r.x)) - bossR, x1: Math.max(...own.map((r) => r.x)) + bossR,
        out0: axisOut + P.boreRadius, out1: axisOut + bossR, along0: footA, along1: footA,
      },
    ];
    // the two footed legs: each stands on one bulkhead crown, from the cover's own flank wall
    // out to inside the edge of that land
    const feet = ['fore', 'aft'].map((end, i) => {
      const l = land[i];
      const f = {
        name: `rocker-cover-${bank}-foot-${end}`, land: l.name, end,
        x0: end === 'fore' ? cavity.x1 + C.wall : l.x0 + C.landInset,
        x1: end === 'fore' ? l.x1 - C.landInset : cavity.x0 - C.wall,
        out0: l.out0 + C.landInset, out1: l.out1 - C.landInset,
        along0: footA, along1: footA + C.foot,
      };
      if (f.x0 >= f.x1 || f.out0 >= f.out1)
        throw new Error(`ohvCoverLayout(): bank ${bank} has no room for its ${end} foot flange inside the ${l.owner} land ${l.x0}..${l.x1} / ${l.out0}..${l.out1}: the cover cavity ${cavity.x0}..${cavity.x1} eats it (the footed joint still needs bulkhead iron wide enough to bolt to - slice 80's rim seals the flanks but carries no foot, issue #80)`);
      if (f.x0 < l.x0 - 1e-9 || f.x1 > l.x1 + 1e-9)
        throw new Error(`ohvCoverLayout(): the bank ${bank} ${end} flange x ${f.x0.toFixed(4)}..${f.x1.toFixed(4)} reaches past the ${l.owner} crown land ${l.x0.toFixed(4)}..${l.x1.toFixed(4)} it may stand on`);
      return f;
    });
    const seats = feet.flatMap((f) => [f.x0 + C.seatInset, f.x1 - C.seatInset]
      .flatMap((x) => [f.out0 + C.seatInset, f.out1 - C.seatInset].map((out) => ({
        x, out, along: footA + C.foot, foot: f.name, land: f.land,
      }))));
    const holes = plugs.map((p) => ({
      x: p.x, out: 0, r: SPEC.plug.boot.r + C.accessAir, along: ceilingA, cyl: p.cyl,
    }));
    // The machined sealing rim issue #80 adds at this crown face, derived from the same
    // published planes the cover is sized on: an inboard band standing on the machined rail
    // (SPEC.head.railTopA) under the cover's inboard wall footprint, an outboard leg from
    // the gallery band top (ohvPushrods().bandA0) butting the spine crown face
    // (axisOut + bossR) out past the cover's outer face, and a tab over each fore/aft wall
    // footprint from the bulkhead flat edge (webOut1 - landFillet) into the flat. The rim
    // is machined SHARP - its top face is flat land at exactly footA, no cast fillet. The
    // spans where an exhaust outlet disc (slice 8L-a, issue #46: SPEC.manifold.exOutletR
    // about along SPEC.variants.ohv.exhaust.topA at +/- SPEC.manifold.exMergeX, standing at
    // out from SPEC.head.webOut1 + (webOut1 - webOut0)) crosses the leg band are published
    // as bridges: iron drawn today that the rim cannot stand through, sealed by the port
    // flange's own joint. test/ohv-crown-land.test.mjs walks the cover wall loop over the
    // drawn meshes and refuses a gap no measured bridge excuses.
    const rim = {
      inband: {
        name: `seal-rim-${bank}-inband`,
        x0: cavity.x0 - C.wall, x1: cavity.x1 + C.wall,
        out0: cavity.out0 - C.wall - C.rim.lip,
        out1: -(SPEC.head.boltOut + C.rim.toolAir),
        along0: SPEC.head.railTopA, along1: footA,
      },
      leg: {
        name: `seal-rim-${bank}-leg`,
        x0: cavity.x0 - C.wall, x1: cavity.x1 + C.wall,
        out0: axisOut + bossR, out1: cavity.out1 + C.wall + C.rim.shelf,
        along0: P.bandA0, along1: footA,
      },
    };
    const bridgeHalf =
      Math.sqrt(SPEC.manifold.exOutletR ** 2 - (P.bandA0 - SPEC.variants.ohv.exhaust.topA) ** 2) + C.rim.bridgeAir;
    rim.bridges = [SPEC.manifold.exMergeX, -SPEC.manifold.exMergeX].sort((a, b) => a - b).map((cx) => ({
      name: `seal-rim-${bank}-bridge-${cx > 0 ? 'fore' : 'aft'}-collector`,
      x0: cx - bridgeHalf, x1: cx + bridgeHalf,
      out0: rim.leg.out0, out1: rim.leg.out1, along0: P.bandA0, along1: footA,
      cause: `the exhaust outlet flange of the collector at x ${cx} (SPEC.manifold.exOutletR ${SPEC.manifold.exOutletR} about along ${SPEC.variants.ohv.exhaust.topA}) stands through the leg band here`,
      sealedBy: `the port flange's own joint to the head's outlet face (slice 8L-a iron, issue #46)`,
    }));
    rim.legSegments = [];
    for (let cur = cavity.x0 - C.wall, i = 0; ; i++) {
      const b = rim.bridges[i];
      rim.legSegments.push({ x0: cur, x1: b ? b.x0 : cavity.x1 + C.wall });
      if (!b) break;
      cur = b.x1;
    }
    rim.tabs = ['fore', 'aft'].map((end) => ({
      name: `seal-rim-${bank}-tab-${end}`, end,
      x0: end === 'fore' ? cavity.x1 : cavity.x0 - C.wall,
      x1: end === 'fore' ? cavity.x1 + C.wall : cavity.x0,
      out0: SPEC.head.webOut1 - C.landFillet - C.rim.tabEmbed, out1: rim.leg.out1,
      along0: P.bandA0, along1: footA,
    }));
    for (const q of [rim.inband, ...rim.legSegments.map((s, i) => ({ ...rim.leg, name: `${rim.leg.name}${i + 1}`, x0: s.x0, x1: s.x1 })), ...rim.tabs])
      land.push({ name: `${q.name}-crown`, owner: q.name, x0: q.x0, x1: q.x1, out0: q.out0, out1: q.out1, along0: footA, along1: footA });
    // `boots` is the box the cavity is sized on (the clause-3 law compares it against the
    // drawn boot iron mesh by mesh); `bootBands` names the five columns it is built from.
    // `valveRow` is the same for the spring row: the union of the coil tubes the cover's inboard
    // wall has to stand clear of, and `springs` names each row member it is built from.
    banks[bank] = {
      footA, ceilingA, cavity, inner, need, boots: bootBox, bootBands: boots, shafts, plugs,
      valveRow: springs.reduce((acc, s) => join(acc, s.box), empty()), springs,
      land, feet, seats, holes, sealRim: rim,
    };
  }
  return {
    steps: n, camLift: S.camLift, footA, air: C.air, accessAir: C.accessAir,
    castAir: C.castAir, wall: C.wall, foot: C.foot, banks,
  };
}

/**
 * Issue #80 (slice 80): the continuous sealing rim this head machines at
 * ohvRockerLayout().machinedTopA, per bank - the same segments ohvCoverLayout() appends
 * to `land` and src/render/heads.js draws as `seal-rim-<bank>-*` solids: the inboard
 * band on the rail top, the outboard leg (whole `leg` envelope; `legSegments` is that
 * envelope's x span less the two published exhaust-outlet `bridges`), and the fore/aft
 * corner tabs biting into the bulkhead flats. Every face derives from published planes;
 * nothing here is typed geometry.
 */
export function ohvSealRim(id = 'ohv') {
  const L = ohvCoverLayout(id);
  return { footA: L.footA, banks: { L: L.banks.L.sealRim, R: L.banks.R.sealRim } };
}

/**
 * The bolt planes each variant casts, and the sump that hangs off them. The DOHC
 * build reads the published planes; the OHV build reads its own skirt.
 */
export function panPlanes(id = SPEC.build.variant) {
  const B = SPEC.block;
  const inset = B.panInset;
  if (variantEntry(id).centralCam) {
    const H = ohvHousing();
    return {
      id,
      railZ: H.panRailZ,
      flangeZ: H.panFlangeZ,
      flangeHalfY: H.skirtHalfY,
      // the sump wall stands on the skirt's INSIDE face: the skirt wall is the
      // published housing wall, and a sump wall inside that band would be cast
      // into the block instead of hanging off it
      wallHalfY: H.skirtInboardY,
      panBottomZ: H.panRailZ - B.oilPanDepthCm,
    };
  }
  const flangeHalfY = panFlangeHalfWidth(B.panFlangeZ);
  return {
    id,
    railZ: B.panRailZ,
    flangeZ: B.panFlangeZ,
    flangeHalfY,
    wallHalfY: flangeHalfY - inset,
    panBottomZ: B.panRailZ - B.oilPanDepthCm,
  };
}

/**
 * The stand is one object defined by its offsets from the casting it carries
 * (SPEC.stand publishes them against this tree's DOHC faces). A variant whose
 * casting reaches deeper moves the assembly's datum by exactly that much, so the
 * DOHC numbers stay as the closed rows record them and every clearance the stand
 * laws gate is reproduced for the other build.
 */
export function standDatums(id = SPEC.build.variant) {
  const S = SPEC.stand;
  const P = panPlanes(id);
  const dohcBottom = panPlanes('dohc').panBottomZ;
  const delta = P.panBottomZ - dohcBottom;
  const z = (v) => v + delta;
  return {
    id,
    delta,
    ...P,
    faceX: endDiscFaceX(),
    frameZ1: z(S.frameZ1),
    floorZ: z(S.floorZ),
    padZ0: z(S.padZ0),
    colZ1: z(S.colZ1),
    jawZ0: z(S.jawZ[0]),
    jawZ1: z(S.jawZ[1]),
    braceFootZ: z(S.braceFootZ),
    braceHeadZ: z(S.braceHeadZ),
    boltZ: z(S.boltZ),
  };
}

// ---------------------------------------------------------------------------
// naming (P1-G5): generated from SPEC, never typed
// ---------------------------------------------------------------------------

const bankAngleDeg = () => Math.abs(SPEC.banks.R.az - SPEC.banks.L.az);

/** cross-plane vs flat-plane read off the crank's own throw azimuths */
function planeWord(id = SPEC.build.variant) {
  variantEntry(id);
  const az = [...SPEC.crank.pinAz].sort((a, b) => a - b);
  const diffs = az.map((a, i) => (az[(i + 1) % az.length] - a + 360) % 360);
  if (diffs.every((d) => d === 90)) return 'CROSS-PLANE';
  if (diffs.every((d) => d === 180)) return 'FLAT-PLANE';
  throw new Error(`crank pin azimuths ${az.join(', ')} describe neither a cross-plane (90 deg apart) nor a flat-plane (180 deg apart) crank`);
}

export function displacementCm3() {
  return SPEC.cylinders.length * Math.PI * SPEC.block.boreRadius ** 2 * (2 * SPEC.crank.radius);
}

export function displacementLabel() {
  return `${(displacementCm3() / 1000).toFixed(1)} L`;
}

export function badge(id = SPEC.build.variant) {
  const v = variantEntry(id);
  return `V${SPEC.cylinders.length}-${bankAngleDeg()} ${v.badgeWord}`;
}

export function hudTitle(id = SPEC.build.variant) {
  const v = variantEntry(id);
  return `${planeWord(id)} V${SPEC.cylinders.length} - ${bankAngleDeg()} DEG ${v.badgeWord} - ${SPEC.identity.serial}`;
}

/**
 * Issue #46 (slice 8L-a): the 16 pushrod lines this variant's valvetrain stands on,
 * derived once from the helpers that already own them - the lifter bores
 * ohvLifterGallery() cuts, the lifter bodies ohvLifters() sizes and the rocker planes
 * ohvRockerLayout() publishes. Every rod is coax with its own lifter bore (a pushrod
 * that is not coax with its bore is a bent rod), it ends on the pad under the shaft
 * plane its rocker presses on, and it starts on the top of the lifter body it pushes
 * on at zero lift.
 *
 * The guided band - the stretch of head iron the gallery machines bores in - is the
 * gap between the exhaust runner's crown and the casting top the shaft lines are
 * machined to. That is where tmp/8l-route.mjs measured the runner leaving the head
 * free, so the band is derived from the runner plane and the casting top rather than
 * typed: the runner cannot be moved out from under it without moving the band.
 */
export function ohvPushrods(
  G = ohvLifterGallery(), F = ohvLifters(G), R = ohvRockerLayout(),
) {
  const v = variantEntry('ohv');
  const P = v.pushrod;
  const E = v.exhaust;
  const iron = v.rocker;
  // The gallery's floor is measured off the bore the head's centre web actually
  // carries, not off the nominal port radius: `boredWeb` machines the web at
  // SPEC.manifold.exNeckR (issue #64's hollow neck), so the crown the gallery has to
  // clear is topA + exNeckR (issue #68).
  const bandA0 = E.topA + SPEC.manifold.exNeckR + P.bandClr; // under the gallery
  // Slice 8M-e (issue #16): the crown these guide hubs are machined to is the face
  // ohvRockerLayout().machinedTopA publishes - the lower of the shaft-bore ceiling and the
  // exhaust pad plane less SPEC.variants.ohv.rocker.castWall. tmp/8me-pad.mjs ->
  // tmp/v8-8me-pad.out (output-sha256
  // 1285b252a3469a990ae913dc2260bec3760f11c2732d25439f44fa51f80b9f90) measured the exhaust
  // follower arm passing over a crown at ohvRockerLayout().castingTopA with only 0.2596 cm
  // (left bank) / 0.2851 cm (right bank) of air - inside the 0.30 cm cast wall this casting
  // owes the train it guides. Superseded here: bandA1 = R.castingTopA.
  const bandA1 = R.machinedTopA; // the machined gallery crown, one face with the shaft boots
  const rods = F.lifters.map((l) => {
    const to = R.sides[l.valve].along - iron.pad;
    const from = l.axisAlong + F.baseRadius + l.length;
    return {
      cyl: l.cyl, valve: l.valve, bank: l.bank,
      x: l.x, out: G.banks[l.bank].axisOut,
      // the along-coordinate of the foot of this bore's axis off the cam axis: a
      // consumer placing a solid on the axis walks from there, not from 0
      axisAlong: G.banks[l.bank].axisAlong,
      from, to, length: to - from,
      bandFrom: (bandA0 + bandA1) / 2, bandLen: bandA1 - bandA0,
    };
  });
  return {
    rods,
    rodRadius: P.rodRadius,
    boreRadius: P.boreRadius,
    bandA0,
    bandA1,
    minLengthCm: Math.min(...rods.map((r) => r.length)),
    maxLengthCm: Math.max(...rods.map((r) => r.length)),
  };
}

export function engineName(id = SPEC.build.variant) {
  const v = variantEntry(id);
  return `${planeWord(id).toLowerCase()} ${bankAngleDeg()} degree ${v.badgeWord} V${SPEC.cylinders.length}`;
}

/** the id plate lines the shell stamps - every one of them generated here */
export function plateLines(id = SPEC.build.variant) {
  return [
    { text: SPEC.identity.cell, bold: true, size: 44 },
    { text: `${badge(id)} ${displacementLabel()}`, size: 34 },
    { text: `${SPEC.identity.serial} ${SPEC.identity.sn}`, size: 24 },
  ];
}
