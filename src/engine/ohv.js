// ---------------------------------------------------------------------------
// src/engine/ohv.js - the OHV variant's cam layout for V12 (issue #8 item 2,
// V12 form; GATES P2-G2/P2-G3). One central 24-lobe cam stands on the V
// bisector below the crank, turning 2:1 off the crank; the intake lifters
// ride their bank's azimuth and the exhaust bores lean outboard off it (the
// lever laws in test/ohv.test.mjs measure why), the lift reaching the
// published 1.2 cm valve travel through the published rocker ratio.
//
// Every number derives from SPEC.variants.ohv, the grinder law
// src/engine/timing.js machines at this variant's lift, and the bank
// azimuths SPEC.banks publishes - the housing and follower rungs, the
// renderer and the laws read these values and may not type their own.
// The published choices are measured, not inherited from v8: camBelowCrankCm
// 10.40 - the rod big end sweeps crank radius + bigEndRadius = 7.1 cm, wider
// than the 6.3 counterweight circle the first candidate 9.60 stood inside
// (tmp/v12-383-2n2-stack-probe.out, the 2N-2 RED/GREEN records) - and the
// grind reusing SPEC.valves.lobeNoseRadius at the OHV lift (p 1.6107, float
// floor 6.089e-9 cm, walk 1.1459 cm inside a 1.7 cm face less the 0.15 cm
// edge reserve: tmp/v12-363-2n-ohv-fit.out).
//
// 2N-1 is the data layer: SPEC.variants.ohv.drawn reads false and
// pendingHardware names every piece the housing and follower rungs still owe
// (block cam tunnel, lifters, pushrods, rockers, rocker covers).
// ---------------------------------------------------------------------------
import { SPEC, STATION_JOINTS_X, BANKS, DEG, polarDir, bankUp, bankOut, wrap360, signedAngle } from './spec.js';
import {
  camAzimuth, crankEvent, eventMid, lobeFaceDistance, lobeProfileRadius,
  lobeContactWalk, lobeContactCurvature,
} from './timing.js';

const V = SPEC.variants.ohv;
const H = SPEC.head;

/**
 * The lift this variant's cam is ground to at its followers: the published
 * valve lift divided by the published rocker ratio. A DOHC bucket rides the
 * lift directly; here a rocker lever stands between lobe and valve, so the
 * nose gets smaller and the valve lift stays what the head's crown-clearance
 * law is measured at. Derived, never typed.
 */
export const ohvCamLiftCm = () => SPEC.valves.maxLift / V.rockerRatio;

/** The flat face each lifter rides: the cam grinds against this disc. */
export const ohvLifterFace = () => V.lifterFaceRadius;

/** The cam axis: on the V bisector, camBelowCrankCm under the crank centre. */
export function ohvCamAxis() {
  return { y: 0, z: -V.camBelowCrankCm };
}

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The exhaust lean (slice 2N-3): the smallest tilt, outboard per bank, at
 * which a hub-pivoted exhaust rocker opens its valve on arms the grinder can
 * cut. The untilted bearing degenerates - the exhaust valve axis crosses the
 * solved pivot locus (arm 0.003 at plane 35.87, tmp/v12-422-2n3-sweep.out) -
 * and the same-side alternatives press the valve shut instead of opening it
 * (tmp/v12-424-2n3-lever2.out). A flat follower whose axis passes through the
 * cam axis reads the same tangent-plane support at ANY azimuth, so the lean
 * moves the lever arms and leaves the grind's 0.8 cam lift and the 1.2 valve
 * lift exactly as the merged 2N-1 laws measured them.
 */
const tiltCache = new Map();
function tiltFor(bank) {
  if (tiltCache.has(bank)) return tiltCache.get(bank);
  const solved = solveTilt(bank);
  tiltCache.set(bank, solved);
  return solved;
}
function solveTilt(bank) {
  const IRON = V.rocker;
  const up = bankUp(bank), out = bankOut(bank), cam = ohvCamAxis();
  const co = dot3([0, cam.y, cam.z], out);
  const Vd = [Math.cos(H.valveAngle * DEG), Math.sin(H.valveAngle * DEG)]; // exhaust side
  for (let t = 0; t <= IRON.tiltCapDeg + 1e-9; t += IRON.tiltStepDeg) {
    const u = polarDir(BANKS[bank].az + BANKS[bank].outSign * t);
    let d = [dot3(u, up), dot3(u, out)];
    const n = Math.hypot(d[0], d[1]); d = [d[0] / n, d[1] / n];
    const row = solveLever(bank, 'exhaust', d, t);
    if (row) return t;
  }
  throw new Error(`ohv.js: no exhaust follower tilt up to ${IRON.tiltCapDeg} deg opens the exhaust rocker on arms >= ${IRON.armMinValve}/${IRON.armMinCup} - the head rows and the published lever iron have no solution together`);
}

/**
 * Solve one shaft row: hub plane/out such that
 *   d(hub, valve axis) = rockerRatio * d(hub, follower line)
 * exactly, the two lines on OPPOSITE sides of the hub (the lever opens), the
 * arms on or above the published minima, the plane above the tip's reach plus
 * its iron. For the exhaust row the follower line must also stand outboard of
 * the untilted bearing at the shaft plane - the valley is the coolant
 * jacket's band. Returns null when this tilt admits no row; the caller then
 * steps the tilt.
 */
function solveLever(bank, valve, d) {
  const IRON = V.rocker;
  const up = bankUp(bank), out = bankOut(bank), cam = ohvCamAxis();
  const ca = dot3([0, cam.y, cam.z], up), co = dot3([0, cam.y, cam.z], out);
  const s = valve === 'intake' ? -1 : 1;
  const Sv = [H.seatA, s * H.seatOffset];
  const Vd = [Math.cos(H.valveAngle * DEG), s * Math.sin(H.valveAngle * DEG)];
  const tipReach = H.seatA + H.stemToTip * Vd[0];
  const plane0 = tipReach + IRON.padClr + IRON.shaftR;
  for (let pl = plane0; pl <= plane0 + IRON.planeSearchCm; pl += IRON.planeStepCm) {
    const K1 = (pl - Sv[0]) * Vd[1] + Sv[1] * Vd[0];
    const K2 = (pl - ca) * d[1] + co * d[0];
    for (const b1 of [1, -1]) for (const b2 of [1, -1]) {
      const den = V.rockerRatio * b2 * d[0] - b1 * Vd[0];
      if (Math.abs(den) < 1e-12) continue;
      const q = (V.rockerRatio * b2 * K2 - b1 * K1) / den;
      const dv = Math.abs(K1 - q * Vd[0]), dp = Math.abs(K2 - q * d[0]);
      if (Math.abs(dv - V.rockerRatio * dp) > 1e-9) continue;
      const sideV = Math.sign((pl - Sv[0]) * Vd[1] - (q - Sv[1]) * Vd[0]) || 1;
      const sideP = Math.sign((pl - ca) * d[1] - (q - co) * d[0]) || 1;
      if (sideV === sideP) continue; // the lever would press its valve shut
      if (dv < IRON.armMinValve || dp < IRON.armMinCup) continue;
      const outAt = co + ((pl - ca) / d[0]) * d[1];
      if (valve === 'exhaust' && outAt <= co + IRON.outboardMinCm) continue;
      return { plane: pl, out: q, armValve: dv, armCup: dp };
    }
  }
  return null;
}

const followerDir = (bank, valve) => {
  const u = polarDir(lifterAzimuth(bank, valve));
  const up = bankUp(bank), out = bankOut(bank);
  const d = [dot3(u, up), dot3(u, out)];
  const n = Math.hypot(d[0], d[1]);
  return [d[0] / n, d[1] / n];
};

/**
 * The axis a lifter stands on, in azimuth off the cam axis, in the same polar
 * frame SPEC.banks, drive.js and timing.js use (0 = +z, toward +y). The
 * intake bore runs parallel to its bank's deck normal; the exhaust bore leans
 * outboard by the tilt tiltFor() solves for (slice 2N-3).
 */
export function lifterAzimuth(bank, valve) {
  const b = BANKS[bank];
  if (valve === 'intake') return wrap360(b.az);
  return wrap360(b.az + b.outSign * tiltFor(bank));
}

/**
 * The four shaft rows (bank x side) the rocker rung will bore: hub plane and
 * out, the perpendicular arms the laws re-measure, the follower azimuth each
 * row's pushrod line runs on. Derived by the solver above from the published
 * iron - typed by no one.
 */
export function ohvRockerRows() {
  return ['L', 'R'].flatMap((bank) => ['intake', 'exhaust'].map((valve) => {
    const d = followerDir(bank, valve);
    const row = solveLever(bank, valve, d);
    if (!row) throw new Error(`ohvRockerRows(): no row for bank ${bank} ${valve} at its published bearing - the tilt law and the iron disagree`);
    return { bank, valve, psi: lifterAzimuth(bank, valve), ...row };
  }));
}

/**
 * One pushrod line per lifter bore, coaxial with it: deck face to shaft plane
 * on the lobe half-pitch x (intake aft of the station centre, exhaust fore -
 * the same pair order the 2N-2 lobe groups publish).
 */
export function ohvPushrods() {
  const w = H.camLobeWidth / 2;
  const rows = ohvRockerRows();
  return SPEC.cylinders.flatMap((c) => ['intake', 'exhaust'].map((valve) => {
    const st = SPEC.block.stations[c.station];
    const row = rows.find((r) => r.bank === c.bank && r.valve === valve);
    const d = followerDir(c.bank, valve);
    return {
      cyl: c.num, bank: c.bank, valve,
      x: valve === 'intake' ? st - w : st + w,
      psi: lifterAzimuth(c.bank, valve),
      fromAlong: H.deckA, cupAlong: row.plane,
      length: (row.plane - H.deckA) / d[0],
    };
  }));
}

/** Baked nose azimuth of one of the 24 lobes, in the cam group's own frame. */
export function ohvLobeIndexAngle(cyl, valve) {
  return wrap360(lifterAzimuth(cyl.bank, valve) - camAzimuth(cyl.bank, crankEvent(cyl, eventMid(valve))));
}

/** Absolute azimuth of that lobe's nose at crank angle theta. */
export function ohvLobeAzimuth(cyl, valve, theta) {
  return wrap360(camAzimuth(cyl.bank, theta) + ohvLobeIndexAngle(cyl, valve));
}

/** The outline radius of one of this variant's 24 lobes at polar angle alpha. */
export const ohvLobeProfileRadius = (valve, alpha) => lobeProfileRadius(valve, alpha, ohvCamLiftCm());

/** The tangent-plane distance of that lobe at psi cam degrees off its nose. */
export const ohvLobeFaceDistance = (valve, psiDeg) => lobeFaceDistance(valve, psiDeg, ohvCamLiftCm());

/** How far the contact patch slides off axis at psi (A1-G1 walk law, OHV grind). */
export const ohvLobeContactWalk = (valve, psiDeg) => lobeContactWalk(valve, psiDeg, ohvCamLiftCm());

/** The grind's curvature at psi: positive everywhere the DOHC grind is. */
export const ohvLobeContactCurvature = (valve, psiDeg) => lobeContactCurvature(valve, psiDeg, ohvCamLiftCm());

/**
 * The lift a lifter rides: the lobe's tangent-plane distance along the lifter
 * axis less the ground base circle. The same contact law the DOHC buckets
 * ride (timing.js valveLift), on this variant's own follower direction - so
 * no lifter face is ever cut by a lobe, because the outline is the envelope
 * of those planes (issue #8 item 3, landed on this branch as A1-G6).
 */
export function ohvLift(cyl, valve, theta) {
  const psi = signedAngle(ohvLobeAzimuth(cyl, valve, theta) - lifterAzimuth(cyl.bank, valve));
  return Math.max(0, ohvLobeFaceDistance(valve, psi) - H.camBaseRadius);
}

/**
 * The lift the valve sees: the follower's travel through the lever. Peaks at
 * exactly SPEC.valves.maxLift - the same lift the DOHC buckets produce -
 * because the grind was derived as maxLift / ratio rather than typed beside
 * it. It is NOT timing.js valveLift: that reads the DOHC buckets, and this
 * variant has neither a bucket on the cam nor a cam in its heads.
 */
export function ohvValveLift(cyl, valve, theta) {
  return ohvLift(cyl, valve, theta) * V.rockerRatio;
}

// ---- front-insert tunnel stack (slice 2N-2, issue #8 item 4, V12 form) ----

// The clearances this tunnel is built on: 0.05 cm ground clearance on the
// journal (the DOHC convention bore = journal + 0.05, src/engine/oil.js),
// 0.05 cm shell clearance inside the ring, a 0.10 cm press-fit ring wall and
// a 0.35 cm casting skin from bore to anything outside. All four are stepped
// the way the tree turns, and the crank-circle laws re-measure the result.
const GROUND_CLR = 0.05;
const SHELL_CLR = 0.05;
const RING_WALL = 0.1;
const TUNNEL_SKIN = 0.35;

/**
 * The ring stack the OHV cam turns in, derived from the grind (A1-G7
 * reading, V12 form): the journal is ground to the cam's own widest outline
 * plus clearance, so every lobe nose passes its own AND every other ring on
 * the way in through the retainer opening - no load-bearing bore in this
 * tunnel is smaller than a nose. The variant block's cam tower radius is
 * the 0.05-stepped extent of depth + skin envelope: the DOHC crankcase drum
 * (11.6) cannot hold it, which is why the housing is this variant's own
 * casting and not a drilling of the DOHC one.
 */
export function ohvCamStack() {
  const nose = H.camBaseRadius + ohvCamLiftCm();
  const journalR = nose + GROUND_CLR;
  const ringId = journalR + SHELL_CLR; // == the retainer opening a nose slides through
  const tunnelBore = ringId + RING_WALL;
  const skinEnv = tunnelBore + TUNNEL_SKIN;
  const towerR = Math.ceil((V.camBelowCrankCm + skinEnv) / 0.05) * 0.05;
  return { nose, journalR, ringId, tunnelBore, skinEnv, towerR };
}

/**
 * The stand of the variant's wall galleries (slice 2N-4d, issue #8 item 2/5):
 * one 0.50 cm bore along x in each drum side wall. The centreline gallery the
 * DOHC build bores cannot exist here - it would stand 0.100 cm off the cam
 * axis, inside the 2.60 tunnel bore - while a gallery clear of the boss skin
 * on that height leaves 0.194 cm to the drum OD, under the 0.60 the A1-G10 row
 * makes every bored way keep. The two published walls solve together: the mid
 * of the 9.40..11.60 band (r 10.50 off the crank axis, exactly galleryWallMin
 * to each band face) meets the distance equation about the cam axis at
 * |y| = sqrt(r^2 - a^2), where a is the circle-intersection abscissa of r 10.50
 * about the crank and d = skinEnv + galleryDrill + skinWallCm about the cam.
 * The probe measured the same solution stand and its walls (2N-4d records,
 * cited by the RED commit); the laws in test/ohv-oil.test.mjs re-derive them.
 */
export function ohvGalleryStand() {
  const st = ohvCamStack();
  const OIL = SPEC.oil;
  const r = OIL.galleryR; // 10.50: mid of the casting wall band, both published walls equal
  const d = st.skinEnv + OIL.galleryDrill + OIL.ohv.skinWallCm; // 3.750 off the cam axis
  const Dv = V.camBelowCrankCm;
  const a = (r * r - d * d + Dv * Dv) / (2 * Dv); // z of the intersection chord, below the crank
  const y = Math.sqrt(r * r - a * a);
  return { r, y, z: -a, yL: -y, yR: y, d };
}

/**
 * The axial layout: one lobe group per cylinder station (intake + exhaust
 * side by side at the published lobe width) and a journal between and beside
 * every group - the slab joints carry the five mid journals, the outer two
 * stand past the end groups with the 0.2 cm fillet room the grinder leaves.
 */
export function ohvCamJournals() {
  const w = H.camLobeWidth;
  const jh = SPEC.cam.bearingHalf;
  const groups = SPEC.block.stations.map((s) => ({ centre: s, x0: s - w, x1: s + w, lobeCount: 2 }));
  const outer = Math.abs(SPEC.block.stations[0]) + w + 0.2 + jh;
  const xs = [-outer, ...STATION_JOINTS_X, outer];
  const journals = xs.map((x, i) => ({ name: `cam-OHV-journal-${i + 1}`, x0: x - jh, x1: x + jh, centre: x }));
  return { journals, groups, journalHalf: jh, lobeWidth: w };
}
