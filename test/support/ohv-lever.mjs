// The OHV rocker lever, solved from the published head geometry alone.
//
// Slice 8J (issue #51) published the shaft position out of the "out" projection:
// pivot = (R * lifterOut + tipOut) / (R + 1). That line reads the published ratio off out
// coordinates and so it is exact only for a lever whose two arms lie on out-offsets. A real
// OHV lever presses a valve on an axis tilted SPEC.head.valveAngle off the bore axis, so the
// arm that matters is the perpendicular distance from the shaft LINE to that axis, not an out
// difference:
//   tmp/8me-pivot.mjs -> tmp/v8-8me-pivot.out (output-sha256
//   3a209da7b97190456a5e40149bf7ac6aede1adc4f68bbbbf1b1599e8b4a8c051) measured the arms of the
//   line the projection published as intake 7.8391 / 5.0643 = 1.5479 and exhaust 1.5304 /
//   1.0451 = 1.4644 against SPEC.variants.ohv.rockerRatio 1.5.
//   tmp/8me-solve.mjs -> tmp/v8-8me-solve.out (output-sha256
//   2e62b6f1801f28b54dcbe9e4def2ef84a593216ce61d6da50d3634056efd3039) solved the line whose
//   arms ARE the ratio, re-derived here from SPEC.head and SPEC.valves with no typed constant
//   and no number read off src/engine/layout.js: option B of issue #77.
//
// In the bank frame a row's shaft line is the point (plane, pivotOut) of a line running along
// x. The distance from that point to a line through the valve seat with direction `dir` is
//     armValve = |(plane - seatAlong) * dirOut - (pivotOut - seatOut) * dirAlong|
// and the lifter bore axis is parallel to the bore axis, so its arm is the out difference
//     armPushrod = |lifterOut - pivotOut|
// Setting armValve = R * armPushrod and solving for the pivot gives the closed form below.
import * as THREE from 'three';
import { SPEC, bankUp, bankOut, valveSide } from '../../src/engine/spec.js';
import { valveSeatPoint, valveAxisDir } from '../../src/engine/timing.js';

const H = SPEC.head;
const DEG = Math.PI / 180;

/** dot product of two plain [x, y, z] arrays. */
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The perpendicular moment arms a shaft line standing at (plane, pivotOut) carries to the
 * valve axis and to the lifter bore axis of one bank. Exported apart from rockerLine() so a
 * law can measure the arms of the pivot the layout PUBLISHES instead of the one this file
 * solves for.
 */
export function armsAt(side, plane, pivotOut, lifterOut, bank) {
  const C = SPEC.cylinders.find((c) => c.bank === bank);
  const seat = valveSeatPoint(C, side);
  const dir = valveAxisDir(C, side);
  const dirAlong = dot3(dir, bankUp(bank));
  const dirOut = dot3(dir, bankOut(bank));
  return {
    seat, dir, dirAlong, dirOut,
    armValve: Math.abs((plane - seat.along) * dirOut - (pivotOut - seat.out) * dirAlong),
    armPushrod: Math.abs(lifterOut - pivotOut),
  };
}

/** The solved lever of one row on one bank: the (plane, pivotOut) whose arms ARE the ratio.
 *
 * @param side      'intake' or 'exhaust'
 * @param plane     the bank-local `along` the shaft plane of that row stands at
 * @param lifterOut the bank-local `out` of that bank's lifter bore axis
 * @param bank      'L' or 'R'
 */
export function rockerLine(side, plane, lifterOut, bank, id = 'ohv') {
  const R = SPEC.variants[id].rockerRatio;
  // Any cylinder of this bank: the seat and axis are the same for every cylinder of a bank.
  const C = SPEC.cylinders.find((c) => c.bank === bank);
  const seat = valveSeatPoint(C, side);
  const dir = valveAxisDir(C, side);
  const dirAlong = dot3(dir, bankUp(bank));
  const dirOut = dot3(dir, bankOut(bank));
  const c = (seat.along - plane) * dirOut - seat.out * dirAlong;
  const pivotOut = (R * lifterOut - c) / (dirAlong + R);
  return { pivotOut, ratio: R, ...armsAt(side, plane, pivotOut, lifterOut, bank) };
}

/** The valve tip at zero lift: the seat plus SPEC.head.stemToTip along that valve's own axis.
 *  timing.js valveAxisPoint() is the same point at rest, but it subtracts the lift the crank
 *  angle gives the variant SPEC.build.variant names, and the lever laws measure rest poses. */
export function restTip(cyl, valve) {
  const seat = valveSeatPoint(cyl, valve);
  const dir = valveAxisDir(cyl, valve);
  const s = SPEC.head.stemToTip;
  return {
    seat, dir,
    tip: new THREE.Vector3(seat.x + s * dir[0], seat.y + s * dir[1], seat.z + s * dir[2]),
    along: seat.along + s * Math.cos(H.valveAngle * DEG),
    out: seat.out + s * Math.sin(H.valveAngle * DEG) * valveSide(valve),
  };
}
