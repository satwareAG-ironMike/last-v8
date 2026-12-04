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
import { SPEC } from './spec.js';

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
/** Cap tab pad: stands this far proud of the column face. */
export const tabStand = B.capTabStand;
export const tabR = castOdR + tabStand;
/** Half width of a tab along the cam axis: shell width minus the inset. */
export const tabInset = B.capTabInset;
export const tabHalf = CAM.bearingHalf - tabInset;
export const tabH = B.capTabH;
/** One cap bolt each side of the bore, mid of the tab span it has to cover. */
export const boltOutRel = (tunnelR + tabR) / 2;
export const boltHoleR = B.capBoltR;
export const boltAcrossR = B.capBoltAcrossR;
/** Circumscribed radius of the cap bolt head from its across-flats. */
export const boltCircumR = boltAcrossR / Math.cos(Math.PI / 6);
/** A cap bolt runs from the top of the cap tab through the cradle tab. */
export const boltLen = 2 * tabH;
/** Room a socket body needs beside the bolt head. */
export const wrenchClr = B.wrenchClr;
/** Shell width along the cam axis: the published bearing width. */
export const shellHalf = CAM.bearingHalf;
/** The shell band the radial oil way is drilled in; the ends are bored full width. */
export const bandHalf = B.bandHalf;
export const oilHoleR = B.oilHoleR;
export const oilBandDeg = B.oilBandDeg;
/** Azimuths of the drilled oil ways, split-plane convention: 0 crown-ward, 180 deck-ward. */
export const oilAz = B.oilAz;
/** The tallest thing a cam carries: base circle plus full lift. */
export const noseReach = B.noseReach;

/** The whole stack as one object, for inspectables and for the laws. */
export function bearingStack() {
  return {
    journalR, oilFilm, shellIdR, shellWall: B.shellWall, lineR, boreClr,
    tunnelR, shellOdR: tunnelR, shellWallDrawn, castWall, castOdR,
    tabStand, tabR, tabInset, tabHalf, tabH,
    boltOutRel, boltHoleR, boltAcrossR, boltCircumR, boltLen, wrenchClr,
    shellHalf, bandHalf, shellEndBand: shellHalf - bandHalf,
    oilHoleR, oilBandDeg, oilAz, noseReach,
    runningClearance: shellIdR - journalR, // the film, 0.04
    metalToCam: tunnelR - journalR, // 0.35 of shell between the bore and the journal
    noseVsBore: noseReach - tunnelR, // 0.70: why the tunnel is split
    noseClearsTab: tabR - noseReach, // 0.65: a cap tab stands out of the lobe sweep
  };
}
