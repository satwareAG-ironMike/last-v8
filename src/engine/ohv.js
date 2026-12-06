// ---------------------------------------------------------------------------
// src/engine/ohv.js - the OHV variant's cam layout for V12 (issue #8 item 2,
// V12 form; GATES P2-G2/P2-G3). One central 24-lobe cam stands on the V
// bisector below the crank, turning 2:1 off the crank; a lifter of each bank
// rides its own bank's azimuth, and the lift reaches the published 1.2 cm
// valve travel through the published rocker ratio.
//
// Every number derives from SPEC.variants.ohv, the grinder law
// src/engine/timing.js machines at this variant's lift, and the bank
// azimuths SPEC.banks publishes - the housing and follower rungs, the
// renderer and the laws read these values and may not type their own.
// The two published choices are measured, not inherited from v8:
// camBelowCrankCm 9.60 (the lifter rim corner at full lift clears the
// counterweight sweep by +0.377 cm there and eats -0.222 cm at 9.0, water
// band untouched at 17.91 cm clear: tmp/v12-364-2n-ohv-fit2.out) and the
// grind reusing SPEC.valves.lobeNoseRadius at the OHV lift (p 1.6107, float
// floor 6.089e-9 cm, walk 1.1459 cm inside a 1.7 cm face less the 0.15 cm
// edge reserve: tmp/v12-363-2n-ohv-fit.out).
//
// 2N-1 is the data layer: SPEC.variants.ohv.drawn reads false and
// pendingHardware names every piece the housing and follower rungs still owe
// (block cam tunnel, lifters, pushrods, rockers, rocker covers).
// ---------------------------------------------------------------------------
import { SPEC, STATION_JOINTS_X, wrap360, signedAngle } from './spec.js';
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

/**
 * The axis a lifter of this bank stands on, in azimuth off the cam axis: the
 * bank's own up direction, the same polar frame SPEC.banks, drive.js and
 * timing.js use (0 = +z, toward +y). A lifter bore runs parallel to its
 * bank's deck normal.
 */
export const lifterAzimuth = (bank) => wrap360(SPEC.banks[bank].az);

/** Baked nose azimuth of one of the 24 lobes, in the cam group's own frame. */
export function ohvLobeIndexAngle(cyl, valve) {
  return wrap360(lifterAzimuth(cyl.bank) - camAzimuth(cyl.bank, crankEvent(cyl, eventMid(valve))));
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
  const psi = signedAngle(ohvLobeAzimuth(cyl, valve, theta) - lifterAzimuth(cyl.bank));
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
