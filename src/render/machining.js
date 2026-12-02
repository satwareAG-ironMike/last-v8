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
 * The angular segments a half-window keeps of a machined band: the window, less the band's
 * own cut gap [gapLo, gapHi] (the wedge the radial cuts stand in, arcRingX's complement).
 * A window is at most 180 deg and a gap is a fraction of the ring's facet pitch, so the two
 * can only meet once and the result is at most two arc segments.
 */
export function windowSegs(window, gapLo, gapHi) {
  const hits = [-1, 0, 1].map((k) => [Math.max(window.lo, gapLo + 360 * k), Math.min(window.hi, gapHi + 360 * k)])
    .filter(([a, b]) => b > a + 1e-9);
  if (!hits.length) return [[window.lo, window.hi]];
  const [g0, g1] = hits[0]; // a window (<=180 deg) and a cut gap (a facet pitch) cannot meet twice
  const segs = [];
  const push = (a, b) => { if (b > a + 1e-9) segs.push([a, b]); };
  push(window.lo, g0);
  push(g1, window.hi);
  return segs;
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
export function machinedBandX(rIn, rOut, x0, x1, psiWay, drillR, turnedSegs, window = null) {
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
  // An optional angular `window` bores this band into ONE half of a parted ring (issue #47
  // ask 1, slice 8V): the arc is the window minus the band's own cut gap, and a flank cut
  // standing outside the window belongs to the other half. With no window the layout is
  // exactly the one every caller above has always produced.
  const arc = (innerR) => (window
    ? windowSegs(window, psiWay - stepDeg, psiWay + stepDeg)
      .map(([p0, p1]) => arcRingX(innerR, rOut, p0, p1, x0, x1, Math.max(1, Math.round((p1 - p0) / stepDeg))))
    : [arcRingX(innerR, rOut, psiWay + stepDeg, psiWay + 360 - stepDeg, x0, x1, turnedSegs - 2)]);
  const flankStands = (psi) => !window || (psi >= window.lo - 1e-9 && psi <= window.hi + 1e-9);
  if (arcIn <= rIn + 1e-9 && sinGap * ((arcIn + rFace) / 2) < arcIn * tanStep) {
    return [
      ...arc(rIn),
      radialCutX(bx, psiWay, rIn, rFace, halfAxial, gapDeg, drillR),
      ...(flankStands(psiWay - stepDeg) ? [radialCutX(bx, psiWay - stepDeg, rIn, rFace, halfAxial, gapDeg, 0)] : []),
      ...(flankStands(psiWay + stepDeg) ? [radialCutX(bx, psiWay + stepDeg, rIn, rFace, halfAxial, gapDeg, 0)] : []),
    ];
  }
  const cutTang = (rOut * sinStep) / Math.sqrt(1 + sinStep ** 2);
  const deepFace = Math.sqrt(rOut ** 2 - cutTang ** 2);
  const cutDeg = Math.asin(cutTang / ((arcIn + deepFace) / 2)) / DEG;
  return [
    ...arc(arcIn),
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

/**
 * The two half-windows a ring parted at `planeDeg` with an angular `partGapDeg` leaves open:
 * `+1` is the half whose iron stands over the bore (psi in (plane, plane+180), i.e. z > 0 in the
 * arcRingX convention), `-1` the half under it. The gap sits half on each side of the plane, so
 * the two windows plus the gap add to the full 360 deg of the bore.
 */
export function partWindows(planeDeg, partGapDeg) {
  const plane = ((planeDeg % 180) + 180) % 180; // a parting plane is one line through the bore axis
  if (!(partGapDeg > 0 && partGapDeg < 180))
    throw new Error(`partWindows: a parting gap of ${partGapDeg} deg is not an angular gap between two bore halves (it must be 0 < gap < 180)`);
  return {
    1: { lo: plane + partGapDeg / 2, hi: plane + 180 - partGapDeg / 2 },
    '-1': { lo: plane + 180 + partGapDeg / 2, hi: plane + 360 - partGapDeg / 2 },
  };
}

/** The plain turned halves of a parted ring: no drilling stands in either half. */
export function splitRingX(rIn, rOut, x0, x1, turnedSegs, planeDeg = 0, partGapDeg = 1) {
  const stepDeg = 360 / turnedSegs;
  const win = partWindows(planeDeg, partGapDeg);
  const half = (side) => {
    const w = win[side];
    return arcRingX(rIn, rOut, w.lo, w.hi, x0, x1, Math.max(1, Math.round((w.hi - w.lo) / stepDeg)));
  };
  return { upper: half(1), lower: half(-1) };
}

/**
 * The two line-bored halves a bearing shell is machined as (issue #47 ask 1, row A1-G7): the same
 * ring machinedRingX builds, parted at the published line-bore plane with a published angular gap,
 * so no piece spans both sides of the bore and a half reaches its journal radially instead of being
 * slid along x through the crank's own iron (issue #47 Measured 1: crank iron at r 6.4000 on
 * pin-s16.5 and r 7.1000 on the bosses in the columns a full 360 deg ring would have to pass;
 * fc7ed0629423ee3e8ef17a3c2249437377eda214915e0ccb17e331ccb5cdc113 tmp/v8-8v-clearance.out).
 *
 * The cut layout is not re-derived here: the fed half is machinedBandX with its half-window, so its
 * arc is that window minus the band's own cut gap and its radial cuts stand exactly where they
 * always stood. The other half is the plain turned iron that window would otherwise hold - the half
 * a line-bored cap bore closes. Measured basis for which half is which: every main feed of both
 * builds walks in at az 270.0000, 90 deg clear of the +/-y plane
 * (e32013ba58d5963935cd2466544e0133487125853c112c2fe933fb196cf2a858 tmp/v8-8v-az.out), so all the
 * machining lands in the lower half and no hole is halved across the parting.
 *
 * Returns { upper, lower, fedSide }: upper is the half standing at z > 0, fedSide is the +1/-1
 * side the drilling stands in, so a caller can name the half the published way is machined in.
 */
export function splitDrilledRingX(rIn, rOut, x0, x1, psiWay, drillR, turnedSegs, planeDeg = 0, partGapDeg = 1) {
  const stepDeg = 360 / turnedSegs;
  const bx = (x0 + x1) / 2;
  const mid = bandHalf(x0, x1);
  const a = bx - mid;
  const b = bx + mid;
  const win = partWindows(planeDeg, partGapDeg);
  const standsIn = (side) => {
    const w = win[side];
    const rel = (((psiWay - w.lo) % 360) + 360) % 360;
    return rel <= w.hi - w.lo + 1e-9;
  };
  if (!standsIn(1) && !standsIn(-1))
    throw new Error(`splitDrilledRingX: the drilling at psi ${psiWay} stands in the ${partGapDeg} deg parting gap of the plane at ${planeDeg} deg - a hole parted across the line-bore plane is not a machined hole (issue #47)`);
  const fed = standsIn(1) ? 1 : -1;
  const segsIn = (side) => Math.max(1, Math.round((win[side].hi - win[side].lo) / stepDeg));
  const halfPieces = (side) => {
    const w = win[side];
    const pieces = side === fed
      ? machinedBandX(rIn, rOut, a, b, psiWay, drillR, turnedSegs, w)
      : [arcRingX(rIn, rOut, w.lo, w.hi, a, b, segsIn(side))]; // the band the drilling is not in
    if (a > x0 + 1e-9) pieces.push(arcRingX(rIn, rOut, w.lo, w.hi, x0, a, segsIn(side)));
    if (b < x1 - 1e-9) pieces.push(arcRingX(rIn, rOut, w.lo, w.hi, b, x1, segsIn(side)));
    return pieces;
  };
  return {
    upper: mergeGeometries(halfPieces(1).map(forMerge), false),
    lower: mergeGeometries(halfPieces(-1).map(forMerge), false),
    fedSide: fed,
  };
}

/**
 * The radius a machined bearing FACE has to be cut at so that its closest approach to the axis
 * IS the published bore radius. A faceted arc stands r(1 - cos(half step)) inside the radius its
 * vertices sit at, and both oracles that measure this casting - test/support/crankblock-iron.mjs
 * (edge distance of each drawn face) and test/support/ray-triangles.mjs (ray/face crossing) -
 * read the face at that inset. Cutting the vertices at the published radius therefore machines
 * every facet INSIDE the bore: measured at the uncompensated saddle, the seat face reads 3.4395
 * against the published 3.4500 seat, 0.0105 cm of bearing seat the casting occupies
 * (tmp/v8-8w-nocomp.out 2354f586f40a81c3d060f555361ae099f1208f08d385a9e44ac8f0182d320869).
 * Dividing by cos(half the angular step) lands the facet's own closest approach on the published
 * radius, exactly as the cut-corner compensation in radialCutX does for a drilling.
 */
export function machinedSeatFaceR(rSeat, psiLo, psiHi, turnedSegs) {
  const segs = Math.max(1, Math.round((psiHi - psiLo) / (360 / turnedSegs)));
  return rSeat / Math.cos(((psiHi - psiLo) / segs / 2) * DEG);
}

/**
 * A main bearing saddle: the cast housing the upper half of a line-bored bearing sits in, and
 * the ribs that tie it into the casting wall it has to stand on (issue #47 ask 3, slice 8W).
 *
 * Slice 8V machined every main shell as two halves; issue #47 Measured 2 reads that no cast iron
 * stands over a central main bore, so the upper half of every main bearing was held by nothing.
 * The lower half already has its carrier: src/render/block.js main-neck-x{c} runs from the seat
 * bore out through the crankcase drum wall. A saddle is the same construction on the other side,
 * so it is built from the same parts this file already bores rings with: an annulus sector whose
 * inner face IS the machined seat, and sector ribs that run out through the wall.
 *
 * Refused here rather than drawn wrong: a rib window that stands outside the half it is asked to
 * carry would weld the two halves of a split bearing together, and ribs that do not reach past
 * the housing face tie nothing to anything.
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
  // The seat is a machined FACE, so its facets are placed by what a face does: a facet of an arc
  // bored at r stands r(1 - cos(half step)) inside r at its midpoint, and test/support/crankblock-iron.mjs
  // measures a face by the closest its edges come to the axis. Boring the vertices at rSeat would
  // machine a polygon whose every flat stands inside the published bore. They are therefore set at
  // rSeat / cos(half step), which lands every facet's closest approach on the published radius -
  // the same compensation radialCutX applies to a cut corner, applied to a bearing face.
  const parts = [arcRingX(machinedSeatFaceR(rSeat, window.lo, window.hi, turnedSegs), rSeat + wallCm,
    window.lo, window.hi, x0, x1, segsIn(window.lo, window.hi))];
  for (const [lo, hi] of ribWindows) {
    if (lo < window.lo - 1e-9 || hi > window.hi + 1e-9)
      throw new Error(`bearingSaddleX: the rib window ${lo}..${hi} deg stands outside the ${window.lo.toFixed(4)}..${window.hi.toFixed(4)} deg half it is asked to carry - a rib across the parting plane would machine the two halves of a split bearing into one ring (issue #47 ask 1)`);
    parts.push(arcRingX(rSeat + wallCm, ribOutR, lo, hi, x0, x1, segsIn(lo, hi)));
  }
  return mergeGeometries(parts.map(forMerge), false);
}
