// The cam bearing stack, derived from the one published wall set in
// SPEC.cam.bearing (issue #125, GATES row A1-G7 in its V12 form).
//
// A line-bored cam tunnel is built outside-in from walls, never from a typed
// diameter: the cam's own ground journal, an oil film, a replaceable shell, the
// head's machining allowance, the casting wall, then the tab a cap bolt stands on.
// `SPEC.cam.bearingR` (2.05) is the radius the walls build up to - journal + film +
// shell wall - and the head machines its tunnel 0.05 past that line, so the shell's
// pressed outside face IS the bore both head halves are cut to. The running
// clearance is therefore the 0.04 film under a shell and never a number typed
// between shaft and casting.
//
// The V12 measures this stack on its own lobe nose: SPEC.cam.bearing.noseReach =
// camBaseRadius 1.60 + SPEC.valves.maxLift 1.20 = 2.80, which stands 0.70 cm wider
// than the 2.10 bore. A shaft cannot be pushed through a full 360 deg collar at a
// bearing station with a nose that size, which is why every tunnel here is a split
// one - a cradle half cast integral with the head plus a bolt-on cap half - and why
// the drawn camshaft carries no bearing collar at all: the journal IS the bearing
// surface. (The v8 build measured the defect that follow-up closed: its collars
// turned up to the 2.05 line bore stood 0.000 cm from the drawn shells, i.e. shaft
// on shell with no film - 647db5d test/valvetrain.test.mjs:122-131.)
import { SPEC, camAxisBank } from './spec.js';

const H = SPEC.head;
const CAM = SPEC.cam;
const B = CAM.bearing;

/** The cam's own ground journal radius: SPEC.head.camJournalRadius. */
export const journalR = H.camJournalRadius;
/** Hydrodynamic film the journal rides on: the only running clearance. */
export const oilFilm = B.oilFilm;
/** Inside face of the replaceable shell: journal + film. */
export const shellIdR = journalR + oilFilm;
/** The wall-built line: journal + film + shell wall. Equals SPEC.cam.bearingR. */
export const lineR = shellIdR + B.shellWall;
/** What the head machines past that line; the shell carries it as its own wall. */
export const boreClr = B.boreClr;
/** The line bore both tunnel halves are cut to, and the shell's pressed OD. */
export const tunnelR = lineR + boreClr;
/** Metal of the shell as machined: bore minus shell bore. */
export const shellWallDrawn = tunnelR - shellIdR;
/** Head casting between the bore and the column face. */
export const castWall = B.castWall;
/** Outside face of the cast column around the bore. */
export const castOdR = tunnelR + castWall;
/** The machined tunnel: bored this past each shell end, so the shell has an axial
 * shoulder to locate against (a pressed shell with no shoulder walks out of the bore). */
export const tunnelStand = B.tunnelStand;
export const tunnelHalf = CAM.bearingHalf + tunnelStand;
/** A tab pad is cast this far into the column OD band: fused iron, not a pad touching it. */
export const tabFuse = B.capTabFuse;
/** Wall of tab metal between a cap bolt hole and the column OD face and tab edge. */
export const boltWall = B.capBoltWall;
/** Half width of a tab along the cam axis: shell width minus the inset. */
export const tabInset = B.capTabInset;
export const tabHalf = CAM.bearingHalf - tabInset;
export const tabH = B.capTabH;
/**
 * Where a cap bolt stands, and how wide the tab it stands in has to be. A bolt
 * drilled at the split-plane normal must not cross the column's own iron: its
 * whole hole has to clear the casting OD face by a real wall, or the drilling
 * would cut the bearing bore it is supposed to hold. That fixes the bolt line:
 * OD face + bolt wall + hole radius, and the tab then has to carry the same wall
 * outside the hole.
 */
export const boltHoleR = B.capBoltR;
export const boltOutRel = castOdR + boltWall + boltHoleR;
export const tabIn = castOdR - tabFuse;
export const tabR = boltOutRel + boltHoleR + boltWall;
export const tabStand = tabR - castOdR;
export const boltAcrossR = B.capBoltAcrossR;
/** Circumscribed radius of the cap bolt head from its across-flats. */
export const boltCircumR = boltAcrossR / Math.cos(Math.PI / 6);
/** The stack a cap bolt clamps: both tabs plus the split-plane gap between them. */
export const clampStack = 2 * (tabInset + tabH);
export const boltLen = clampStack;
/** Room a socket body needs beside the bolt head. */
export const wrenchClr = B.wrenchClr;
/** Shell width along the cam axis: the published bearing width. */
export const shellHalf = CAM.bearingHalf;
/** The shell band the radial oil way is drilled in; the ends are bored full width. */
export const bandHalf = B.bandHalf;
export const oilHoleR = B.oilHoleR;
export const oilBandDeg = B.oilBandDeg;
/** Where the published cam riser arrives off its own cam line (SPEC.oil reads it too). */
export const oilFeed = B.oilFeed;
const CAM_AXIS_A = camAxisBank('L', 'intake')[0]; // both cam lines of a bank sit on this along
/**
 * The azimuth each shell half of a cam line is drilled at, derived from that arrival
 * instead of typed: psi = atan2(out - camLineOut, along - CAM_A), 0 deg crown-ward,
 * 180 deg deck-ward - the convention the column laws and src/render/heads.js measure
 * tunnel arcs in. The cradle way stands exactly where the riser arrives; the cap way is
 * that azimuth reflected in the split plane (psi -> 180 - psi), so the two holes open on
 * the same side of the bore the journal rides in and neither crosses the split plane.
 */
export function camOilAz(outSign) {
  const dA = oilFeed.topA - CAM_AXIS_A; // -2.4: the riser lands below the cam line
  const dO = Math.sign(outSign) * oilFeed.outOff; // +/-0.9: each cam line is fed from outboard
  // cradle lands in 90..270 (the deck-side half), cap in -90..90 (the crown-side
  // half) - each in the arc domain its own tunnel half is bored over, so a renderer
  // can use the value as an arc limit without renormalising it.
  const cradle = (Math.atan2(dO, dA) * 180 / Math.PI + 360) % 360;
  return { cradle, cap: 180 - cradle };
}
/** The tallest thing a cam carries: base circle plus full lift. */
export const noseReach = B.noseReach;

/** The whole stack as one object, for inspectables and for the laws. */
export function bearingStack() {
  return {
    journalR, oilFilm, shellIdR, shellWall: B.shellWall, lineR, boreClr,
    tunnelR, shellOdR: tunnelR, shellWallDrawn, castWall, castOdR,
    tunnelHalf, tunnelStand, endClamp: B.endClamp, endClr: B.endClr, clampFuse: B.clampFuse,
    clampFaceR: shellIdR, // the radius a tunnel-end shoulder is machined at
    tabIn, tabFuse, boltWall,
    tabStand, tabR, tabInset, tabHalf, tabH,
    boltOutRel, boltHoleR, boltAcrossR, boltCircumR, boltLen, clampStack, wrenchClr,
    shellHalf, bandHalf, shellEndBand: shellHalf - bandHalf,
    oilHoleR, oilBandDeg, oilFeed, camOilAz, noseReach,
    runningClearance: shellIdR - journalR, // the film, 0.04
    metalToCam: tunnelR - journalR, // 0.35 of shell between the bore and the journal
    noseVsBore: noseReach - tunnelR, // 0.70: why the tunnel is split
    lobeStationGap: Math.min(...CAM.bearings.map((bx) => Math.min(...SPEC.block.stations.map((s) => Math.abs(s - bx))))),
    tabClearsLobe: Math.min(...CAM.bearings.map((bx) => Math.min(...SPEC.block.stations.map((s) => Math.abs(s - bx))))) - (H.camLobeWidth / 2 + tabHalf),
  };
}
