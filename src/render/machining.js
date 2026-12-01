// The machining idiom this repo uses for a bearing carrier that carries its own
// drilled oil way: a ring bored in bands.
//
// An axially bored ring cannot carry a radial through-hole at all - a notch in an
// axially bored outline would cut the ring in half instead of drilling it - so the
// ring is bored in bands: the bands a drilling is not in are turned rings, and the
// band a drilling stands in is machined as radial cuts whose own extrusion direction
// IS the drilling direction. No boolean geometry exists in this repo, exactly as in
// src/render/heads.js, which is why the operation lives here: the DOHC head's cam
// shells, the block's main bearing shells (src/render/block.js) and the crank's own
// bored journals and pins (src/render/cranktrain.js) are the same cut, and a cut that
// is written three times drifts.
//
// psi is measured about world X from +y toward +z - the convention every ring built
// here is bored at, and the convention src/engine/oil.js publishes a feed's arrival
// azimuth in. A carrier whose axis stands off world X (a crankpin at its throw) is
// built here about world X and translated by its caller, so its drilling stands at
// the same psi the oil network names.
//
// Each cut's corner is compensated onto the published OD: the cut is bored from
// rFace = sqrt(rOut^2 - halfTang^2), so the ring keeps its published band and the
// machined face stands the sagitta inside it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { latheX } from './parts.js';
import { circleHole, extrude } from './primitives.js';

export const OIL_CUT_RATIO = 0.7; // one cut's azimuth half width against the ring's own angular step
export const OIL_BAND_HALF = 0.4; // axial half width of the band a drilling is machined in
const DEG = Math.PI / 180;
const XHAT = new THREE.Vector3(1, 0, 0);
const forMerge = (g) => (g.index ? g.toNonIndexed() : g);

/** Closed outer-first lathe profile for a ring about world X. */
export function ringX(rOut, rIn, x0, x1) {
  return [
    [rOut, x0],
    [rOut, x1],
    [rIn, x1],
    [rIn, x0],
    [rOut, x0],
  ];
}

/** Closed outer-first lathe profile for a solid cylinder about world X. */
export function solidX(r, x0, x1) {
  return [[r, x0], [r, x1], [0, x1], [0, x0], [r, x0]];
}

/** The axial half width a drilling band may have in a part spanning x0..x1. */
export function bandHalf(x0, x1) {
  return Math.min(OIL_BAND_HALF, (x1 - x0) / 2 - 0.2);
}

/** An annulus sector about world X, bored along X: the band a drilling is not in. */
export function arcRingX(rIn, rOut, psi0, psi1, x0, x1, segs) {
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
 * One radial cut of a bearing ring: a slab extruded ALONG the radial direction, so
 * a circle in its outline is a radial through-drill rather than a notch.
 * (X, d x X, d) is a right-handed basis for a radial d standing off world X, which
 * is what keeps every face outward - the same handedness rule src/render/heads.js
 * radialFacet follows.
 */
export function radialCutX(bx, psi, rIn, rFace, halfAxial, cutDeg, drillR) {
  const halfTang = Math.sin(cutDeg * DEG) * ((rIn + rFace) / 2);
  const d = new THREE.Vector3(0, Math.cos(psi * DEG), Math.sin(psi * DEG));
  const tang = d.clone().cross(XHAT);
  const shape = new THREE.Shape();
  const pts = [[-halfAxial, -halfTang], [halfAxial, -halfTang], [halfAxial, halfTang], [-halfAxial, halfTang]];
  pts.forEach(([a, b], i) => (i ? shape.lineTo(a, b) : shape.moveTo(a, b)));
  shape.closePath();
  if (drillR > 0) shape.holes.push(circleHole(0, 0, drillR, false));
  const g = extrude(shape, rFace - rIn, { bevel: 0, curveSegments: 14 });
  g.applyMatrix4(new THREE.Matrix4().makeBasis(XHAT, tang, d));
  const off = new THREE.Vector3(bx, 0, 0).addScaledVector(d, (rIn + rFace) / 2);
  g.translate(off.x, off.y, off.z);
  return g;
}

/**
 * The machined band itself: bored the long way around, and cut three times across
 * the published oil azimuth - the centre cut carrying the drilling. The cuts cover
 * past the arc's gap at every radius of the band, so the only opening left in the
 * wall is the drilled hole itself.
 */
export function machinedBandX(rIn, rOut, x0, x1, psiWay, drillR, turnedSegs) {
  const stepDeg = 360 / turnedSegs; // the ring's own angular step: 9 deg at 40 facets
  const cutDeg = OIL_CUT_RATIO * stepDeg;
  const bx = (x0 + x1) / 2;
  const halfAxial = (x1 - x0) / 2;
  const halfTang = Math.sin(cutDeg * DEG) * ((rIn + rOut) / 2);
  const rFace = Math.sqrt(rOut ** 2 - halfTang ** 2); // the cut's corner lands on the OD
  return [
    arcRingX(rIn, rOut, psiWay + stepDeg, psiWay + 360 - stepDeg, x0, x1, turnedSegs - 2),
    radialCutX(bx, psiWay, rIn, rFace, halfAxial, cutDeg, drillR),
    radialCutX(bx, psiWay - stepDeg, rIn, rFace, halfAxial, cutDeg, 0),
    radialCutX(bx, psiWay + stepDeg, rIn, rFace, halfAxial, cutDeg, 0),
  ];
}

/**
 * The whole ring a machined carrier is: turned at every span the drillings are not
 * in, and bored as `ways` - one { x0, x1, psi, drillR } per drilling, in ascending x.
 * One way is the bearing shell src/render/block.js machines; three ways are a crankpin
 * with its feed entry and its two rod exits.
 */
export function machinedRingX(rIn, rOut, x0, x1, ways, turnedSegs) {
  const ordered = [...ways].sort((a, b) => a.x0 - b.x0);
  const parts = [];
  let cursor = x0;
  for (const w of ordered) {
    if (w.x0 > cursor + 1e-9) parts.push(latheX(ringX(rOut, rIn, cursor, w.x0), turnedSegs));
    parts.push(...machinedBandX(rIn, rOut, w.x0, w.x1, w.psi, w.drillR, turnedSegs));
    cursor = Math.max(cursor, w.x1);
  }
  if (x1 > cursor + 1e-9) parts.push(latheX(ringX(rOut, rIn, cursor, x1), turnedSegs));
  return mergeGeometries(parts.map(forMerge), false);
}

/** The single-way form every bearing shell in this repo is machined at. */
export function drilledRingX(rIn, rOut, x0, x1, psiWay, drillR, turnedSegs) {
  const bx = (x0 + x1) / 2;
  const mid = bandHalf(x0, x1);
  return machinedRingX(rIn, rOut, x0, x1, [{ x0: bx - mid, x1: bx + mid, psi: psiWay, drillR }], turnedSegs);
}
