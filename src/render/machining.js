// Bearing machining for parted bores (issue #47 v12 port, slices 12A/12B).
//
// A 360 deg bearing ring is only an assembly if something can bring it to its
// journal. On the drawn crank the first iron inside the (2.75, 3.45) main assembly
// annulus stands at column 37.00 nose-stub and -37.50 flywheel-flange, and webs
// close every interior journal from both sides (tmp/v12-47-room.out
// dfb55cf925668f978109f9846c940a70d54227242bbdb08f3a1051e9195d951e; full column list
// in test/main-bearing.test.mjs), so
// each main shell is machined as two halves parted at the published line-bore plane
// and each half arrives radially over a journal-only band. The upper half of an
// interior main then needs an iron to sit against: a saddle (bearingSaddleX). And
// the lower half's support plane in the casting is machined to the bore line, not
// left as a flat that stands inside it (seatCutNeckX, ask 4).
//
// Azimuth here is this tree's polar convention (src/engine/spec.js polarDir): from
// +Z toward +Y, so dir(az) = (0, sin az, cos az) and the horizontal parting plane is
// the "az 90" plane. The arc geometry itself is bored in the v8 psi convention
// (psi from +y toward +z, psi = 90 - az); every window this file takes in az is
// converted at the door, which is why the arc code reads identical to
// origin/v8:src/render/machining.js and drifts nowhere.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldBox } from './parts.js';
import { extrude } from './primitives.js';

const DEG = Math.PI / 180;
const XHAT = new THREE.Vector3(1, 0, 0);
const forMerge = (g) => (g.index ? g.toNonIndexed() : g);
const psiOf = (az) => 90 - az;

/**
 * An annulus sector about world X, bored along X, drawn from azimuth az0 to az1
 * (az degrees, this tree's convention). The shape is bored in psi: see header.
 */
export function arcRingX(rIn, rOut, az0, az1, x0, x1, segs) {
  const psi0 = psiOf(az1);
  const psi1 = psiOf(az0);
  const span = psi1 - psi0;
  const at = (r, psi) => [r * Math.cos(psi * DEG), r * Math.sin(psi * DEG)]; // [y, z]
  const pts = [];
  for (let i = 0; i <= segs; i++) pts.push(at(rOut, psi0 + (span * i) / segs));
  for (let i = 0; i <= segs; i++) pts.push(at(rIn, psi1 - (span * i) / segs));
  const shape = new THREE.Shape();
  pts.forEach(([y, z], i) => (i ? shape.lineTo(y, z) : shape.moveTo(y, z)));
  shape.closePath();
  const g = extrude(shape, x1 - x0, { bevel: 0, curveSegments: 1 });
  g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), XHAT));
  g.translate((x0 + x1) / 2, 0, 0);
  return g;
}

/**
 * The two half-windows a ring parted at the plane `planeAzDeg` (a line through the
 * bore axis; 90 is horizontal z = 0 in this tree) with angular `partGapDeg` leaves:
 * `upper` is the half whose iron stands at z > 0 (its window runs through az 0 and
 * is published unwrapped, lo >= 270 to hi > 360), `lower` the half under the plane.
 * The gap sits half on each side of the plane, so the two windows plus the two gap
 * wedges add to the full 360 deg of the bore.
 */
export function partWindows(planeAzDeg, partGapDeg) {
  const plane = ((planeAzDeg % 180) + 180) % 180;
  if (!(partGapDeg > 0 && partGapDeg < 180))
    throw new Error(`partWindows: a parting gap of ${partGapDeg} deg is not an angular gap between two bore halves (it must be 0 < gap < 180)`);
  return {
    lower: { lo: plane + partGapDeg / 2, hi: plane + 180 - partGapDeg / 2 },
    upper: { lo: plane + 180 + partGapDeg / 2, hi: plane + 360 - partGapDeg / 2 },
  };
}

/** The plain turned halves of a parted ring: no drilling stands in either half. */
export function splitRingX(rIn, rOut, x0, x1, turnedSegs, planeAzDeg = 90, partGapDeg = 1) {
  const stepDeg = 360 / turnedSegs;
  const win = partWindows(planeAzDeg, partGapDeg);
  const half = (w) => arcRingX(rIn, rOut, w.lo, w.hi, x0, x1, Math.max(1, Math.round((w.hi - w.lo) / stepDeg)));
  return { upper: half(win.upper), lower: half(win.lower) };
}

/**
 * The radius a machined bearing FACE has to be cut at so its closest approach to the
 * axis IS the published bore. A faceted arc stands r(1 - cos(half step)) inside the
 * radius its vertices sit at, and the oracles that measure this casting
 * (test/support/ray-triangles.mjs) read the face at that inset - cutting the
 * vertices at the published radius machines every facet inside the bore. Dividing by
 * cos(half the angular step) lands each facet's own closest approach on the bore
 * (the v8 measurement: an uncompensated seat read 3.4395 against the published
 * 3.4500, tmp/v8-8w-nocomp.out).
 */
export function machinedSeatFaceR(rSeat, azLo, azHi, turnedSegs) {
  const segs = Math.max(1, Math.round((azHi - azLo) / (360 / turnedSegs)));
  return rSeat / Math.cos(((azHi - azLo) / segs / 2) * DEG);
}

/**
 * The seat-cut main neck (issue #47 ask 4): the casting tower under a split shell,
 * whose flat top at zTop stood |zTop| inside the seat bore rSeat. The tower is
 * rebuilt as the union of the box under the deepest cut point, two machined shelves
 * at the old plane outside the crossing window, and an arc strip whose inner facets
 * stand exactly on the bore across that window - the machined seat. No boolean is
 * claimed: the three pieces union to exactly box-minus-lens, and every facet of the
 * seat reads rSeat to a ray from the axis.
 *
 * Refused rather than silently wrong: a casting plane that does not reach into the
 * bore has no seat to machine.
 */
export function seatCutNeckX(rSeat, yHalf, x0, x1, zBottom, zTop, turnedSegs = 40) {
  if (!(zTop < 0 && -zTop < rSeat))
    throw new Error(`seatCutNeckX: the casting plane at z ${zTop} does not reach inside the ${rSeat} seat bore - there is no seat to machine here (issue #47 ask 4)`);
  const yC = Math.sqrt(rSeat * rSeat - zTop * zTop); // where the plane crosses the bore
  const thetaC = Math.acos(-zTop / rSeat) / DEG; // the crossing half-angle, az from 180
  const win = { lo: 180 - thetaC, hi: 180 + thetaC };
  const stepDeg = 360 / turnedSegs;
  const seatSegs = Math.max(1, Math.round((win.hi - win.lo) / stepDeg));
  // The strip's inner facets stand ON the bore: machinedSeatFaceR puts the vertices
  // at rSeat / cos(half step), so each facet plane's closest approach is exactly
  // rSeat and its corner vertices rSeat / cos(half step) outside it - the end faces,
  // which run outward from those vertices, never intrude into the bore either.
  const rFace = machinedSeatFaceR(rSeat, win.lo, win.hi, turnedSegs);
  const parts = [
    worldBox(x0, x1, -yHalf, yHalf, zBottom, -rSeat - 0.01, 0.2),
    worldBox(x0, x1, yC, yHalf, -rSeat - 0.01, zTop, 0.1),
    worldBox(x0, x1, -yHalf, -yC, -rSeat - 0.01, zTop, 0.1),
    arcRingX(rFace, rSeat + 0.11, win.lo, win.hi, x0, x1, seatSegs),
  ];
  return mergeGeometries(parts.map(forMerge), false);
}

/**
 * A main bearing saddle (issue #47 ask 3, v12 form): the cast carrier the upper half
 * of a line-bored main bore sits in, where nothing cast stands over that bore today
 * (v8 Measured 2; same measurement on this geometry in tmp/v12-47-room.out). It is
 * built from the same parts this file bored rings with: an annulus housing whose
 * machined inner face IS the seat line across the carried half, and ribs in the
 * published open windows running out through the crankcase drum wall to anchor it.
 *
 * Refused here rather than drawn wrong: a rib window standing outside the half it is
 * asked to carry would weld the two halves of a split bearing into one ring, ribs
 * that stop short of the housing face tie nothing to anything, and ribs must reach
 * into the drum wall's iron and stay under the casting skin.
 */
export function bearingSaddleX(rSeat, wallCm, x0, x1, window, ribWindows, ribOutR, turnedSegs = 40) {
  const stepDeg = 360 / turnedSegs;
  if (!(wallCm > 0)) throw new Error(`bearingSaddleX: a housing wall of ${wallCm} cm is not a wall`);
  if (!(ribOutR > rSeat + wallCm + 1e-9))
    throw new Error(`bearingSaddleX: ribs ending at ${ribOutR} cm do not reach past the housing face at ${(rSeat + wallCm).toFixed(4)} cm - they would tie nothing to anything`);
  const span = window.hi - window.lo;
  if (span > 180 + 1e-9)
    throw new Error(`bearingSaddleX: a saddle carries one half of a bore, and the window it was given spans ${span.toFixed(4)} deg`);
  const segsIn = (lo, hi) => Math.max(1, Math.round((hi - lo) / stepDeg));
  const parts = [arcRingX(machinedSeatFaceR(rSeat, window.lo, window.hi, turnedSegs), rSeat + wallCm,
    window.lo, window.hi, x0, x1, segsIn(window.lo, window.hi))];
  for (const [lo, hi] of ribWindows) {
    const rel = (a) => (((a - window.lo) % 360) + 360) % 360;
    if (rel(hi) > span + 1e-9 || hi <= lo)
      throw new Error(`bearingSaddleX: the rib window ${lo}..${hi} deg stands outside the ${window.lo.toFixed(4)}..${window.hi.toFixed(4)} deg half it is asked to carry - a rib across the parting plane would machine the two halves of a split bearing into one ring (issue #47 ask 1)`);
    parts.push(arcRingX(rSeat + wallCm, ribOutR, lo, hi, x0, x1, segsIn(lo, hi)));
  }
  return mergeGeometries(parts.map(forMerge), false);
}
