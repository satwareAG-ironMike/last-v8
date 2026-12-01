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
export const OIL_ARC_CLR = 0.02; // how far the bore's own wall stands clear of the hole beside it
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
  const gapDeg = OIL_CUT_RATIO * stepDeg; // one cut's azimuth half width, as published above
  const bx = (x0 + x1) / 2;
  const halfAxial = (x1 - x0) / 2;
  // A band can only be drilled if it stands wider than the hole: the hole is a circle in the
  // cut's own outline, and one that reaches past that outline is not a hole at all. Measured over
  // one cut at one drilling radius (tmp/8qb3-band-host.mjs -> tmp/v8-8qb3-band-host.out): a 0.18 cm
  // band, and a 0.20 cm band standing 1e-9 short of the 0.10 cm drilling, both read 2 wall
  // crossings and a 0.0000 cm implied hole - the same reading as the same band with no drilling at
  // all - while 0.20 cm exactly and every wider band read open at 0.1011 cm. The exact case is
  // outline-degenerate, so the way list is asked for wider, not merely wide enough.
  if (drillR > 0 && halfAxial <= drillR) {
    throw new Error(`machinedBandX: the band ${x0.toFixed(3)}..${x1.toFixed(3)} is ${2 * halfAxial} cm wide and cannot host a ${drillR} cm drilling - widen the band past the drilling radius`);
  }
  const sinStep = Math.sin(stepDeg * DEG);
  const tanStep = Math.tan(stepDeg * DEG);
  const sinGap = Math.sin(gapDeg * DEG);
  const halfTang = sinGap * ((rIn + rOut) / 2);
  const rFace = Math.sqrt(rOut ** 2 - halfTang ** 2); // the cut's corner lands on the OD
  // Two distances one facet pitch off the drilling decide which cut layout a band can use,
  // and both are measured, not typed (tmp/8qb3-band-rule.mjs -> tmp/v8-8qb3-band-rule.out).
  //
  // A flank stands at psiWay +/- stepDeg and reaches gapDeg toward the drilling, so the
  // radial line through the drilling axis only meets it beyond r = halfTangFlank / tan(stepDeg):
  // the flank clears the hole while halfTangFlank < rIn * tan(stepDeg). A crank journal bored
  // hollow for its own 0.5 cm gallery breaks this - its flanks closed the 0.1 cm way and the
  // probe read journal iron at 0.5062 cm (tmp/v8-8qb3-piecewise.mjs -> tmp/v8-8qb3-piecewise.out)
  // - and no flank radius fixes it, because the clearance a flank needs to bridge the arc's
  // gap grows faster than the clearance the hole leaves it.
  //
  // The arc has its own floor: its inner corner stands r * sin(stepDeg) from the drilling
  // axis, so below r = drillR / sin(stepDeg) the arc's own iron sits inside the hole it is
  // bored beside. Where that floor bites, it bites the whole band: the arc starts there, the
  // two flanks are dropped, and the single centre cut is widened until its tangential face
  // reaches the arc's own edge AT the OD (halfTang = rOut * sin(stepDeg) / sqrt(1 + sin^2)),
  // which is also the widest cut whose corner still stands on the published OD. The bore is
  // then locally counterbored to the arc's floor - the entrance a cross-drilling leaves.
  const arcIn = Math.max(rIn, drillR / sinStep + OIL_ARC_CLR);
  if (arcIn <= rIn + 1e-9 && sinGap * ((arcIn + rFace) / 2) < arcIn * tanStep) {
    return [
      arcRingX(rIn, rOut, psiWay + stepDeg, psiWay + 360 - stepDeg, x0, x1, turnedSegs - 2),
      radialCutX(bx, psiWay, rIn, rFace, halfAxial, gapDeg, drillR),
      radialCutX(bx, psiWay - stepDeg, rIn, rFace, halfAxial, gapDeg, 0),
      radialCutX(bx, psiWay + stepDeg, rIn, rFace, halfAxial, gapDeg, 0),
    ];
  }
  const cutTang = (rOut * sinStep) / Math.sqrt(1 + sinStep ** 2);
  const deepFace = Math.sqrt(rOut ** 2 - cutTang ** 2);
  const cutDeg = Math.asin(cutTang / ((arcIn + deepFace) / 2)) / DEG;
  return [
    arcRingX(arcIn, rOut, psiWay + stepDeg, psiWay + 360 - stepDeg, x0, x1, turnedSegs - 2),
    radialCutX(bx, psiWay, arcIn, deepFace, halfAxial, cutDeg, drillR),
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
  const bore = (a, b) => { if (b > a + 1e-9) parts.push(latheX(ringX(rOut, rIn, a, b), turnedSegs)); };
  for (const w of ordered) {
    bore(cursor, w.x0);
    // A land is the iron the boring did not reach: a way list may close the bore with it,
    // which is how a crank journal's own gallery is stopped short of its face instead of
    // running out through it into the crankcase.
    if (w.land) parts.push(latheX(solidX(rOut, w.x0, w.x1), turnedSegs));
    else parts.push(...machinedBandX(rIn, rOut, w.x0, w.x1, w.psi, w.drillR, turnedSegs));
    cursor = Math.max(cursor, w.x1);
  }
  bore(cursor, x1);
  return mergeGeometries(parts.map(forMerge), false);
}

/** The single-way form every bearing shell in this repo is machined at. */
export function drilledRingX(rIn, rOut, x0, x1, psiWay, drillR, turnedSegs) {
  const bx = (x0 + x1) / 2;
  const mid = bandHalf(x0, x1);
  return machinedRingX(rIn, rOut, x0, x1, [{ x0: bx - mid, x1: bx + mid, psi: psiWay, drillR }], turnedSegs);
}
