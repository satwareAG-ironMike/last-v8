// The radial-oil-way probe every machined bearing carrier in this repo is gated by.
//
// A law that claims "this carrier is drilled through" has to prove the ray actually
// crosses a void: Möller-Trumbore on the part's own baked world triangles
// (test/support/ray-triangles.mjs), walked along a radial line at an azimuth about
// world X - psi measured from +y toward +z, the convention src/render/machining.js
// bored every ring in and the convention src/engine/oil.js publishes a feed's arrival
// in. `edge` bisects outward from the published azimuth to the tangent of the opening,
// so the implied drilling radius is read off the carrier's own surface instead of
// being asserted from the number the law was written beside.
//
// It lives here because the same cut is drawn in three places - the DOHC head's cam
// shells (test/heads.test.mjs law 16), the block's main bearing shells and the OHV
// tunnel bushings (test/block.test.mjs), and the crank's own bored main journals and
// crankpins (test/cranktrain.test.mjs, slice 8Q-b) - and a probe written three times
// drifts. `turnedFacets` lives here for the same reason: it is the measure that says whether
// a drilling may be bored beside a turned grid at all, and it gates the same carriers.
//
// `roots` is one mesh or a list of them: a passage that runs through a journal, a web
// and a pin is proved over the parts it actually crosses, while a hole bored in one
// carrier is proved against that carrier's own triangles alone. `axis` is a point on
// the axis the ray is radial about: a ray stood on another station's axis reads open
// because it never meets the part at all, which is a probe bug, not a drilling.
import * as THREE from 'three';
import { raycast, trisOf } from './ray-triangles.mjs';

export const DEG = Math.PI / 180;
export const AZ_EPS = 1e-6; // a published azimuth against the one the iron carries
export const REACH_DEG = 20; // past this azimuth a void in the band is not a drilled
// hole: it stands outside the footprint of the machined cuts, so a ring with a piece
// missing rather than a hole bored in it is caught here

/** An axis point: [y, z] about world X (the block and head carriers stand on it), or
 * [x, y, z] for a carrier whose axis stands off world X in x too - a crankpin at its
 * throw stands at its station's x, and probing it at x 0 reads another part. */
const axisPoint = (axis) => (axis.length === 3 ? axis : [0, axis[0], axis[1]]);

/** The azimuth a published feed walks in from, read off its own last leg against the
 * axis of the carrier it is bored in: `axis` is that axis' [y, z] (or [x, y, z]), the
 * pair the carrier's own bore stands off world X by. */
export const fedAz = (path, axis = [0, 0]) => {
  const [, ay, az] = axisPoint(axis);
  const last = path.at(-1);
  return (Math.atan2(last[2] - az, last[1] - ay) / DEG + 360) % 360;
};

export const sameAz = (a, b) => Math.abs(((a - b + 540) % 360) - 180) < AZ_EPS;

/** Radial-way probe: crossings along one radial line from just inside the bore to
 * just outside the OD band, the widest open azimuth either side of `az`, and the
 * drilling radius the part's own surface implies at that tangent. */
export const drilledWay = async (roots, axis, az, rIn, rOut) => {
  const names = new Set((Array.isArray(roots) ? roots : [roots]).map((m) => m.name));
  const own = trisOf(roots).filter((t) => names.has(t.label));
  const o = new THREE.Vector3(...axisPoint(axis));
  const dirAt = (psi) => new THREE.Vector3(0, Math.cos(psi * DEG), Math.sin(psi * DEG));
  const hitsAt = (psi) => raycast(own, o, dirAt(psi), rIn - 0.02, rOut + 0.02).length;
  const open = (psi) => hitsAt(psi) === 0;
  const edge = (sign) => {
    let near = az;
    for (let step = REACH_DEG / 2; step > 1e-4; step /= 2) if (open(near + sign * step)) near += sign * step;
    return Math.abs(near - az);
  };
  return {
    tris: own.length,
    hits: hitsAt(az),
    wall: [hitsAt(az - REACH_DEG), hitsAt(az + REACH_DEG)],
    half: [edge(-1), edge(1)],
    holeR: Math.sin(edge(-1) * DEG) * rOut,
  };
};

/** The wall band a carrier holds about its own axis, and how many of 360 deg of that
 * band is actually iron: the band a drilling has to be bored through, and how much of
 * a facet pitch a drill of the published radius opens. */
export const drilledBand = async (roots, axis, rIn, rOut) => {
  const names = new Set((Array.isArray(roots) ? roots : [roots]).map((m) => m.name));
  const own = trisOf(roots).filter((t) => names.has(t.label));
  const o = new THREE.Vector3(...axisPoint(axis));
  const list = Array.isArray(roots) ? roots : [roots];
  let lo = Infinity;
  let hi = -Infinity;
  for (const mesh of list) {
    mesh.updateWorldMatrix(true, false);
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      const r = Math.hypot(v.y - o.y, v.z - o.z);
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
    }
  }
  let iron = 0;
  for (let psi = 0; psi < 360; psi += 1) {
    const d = new THREE.Vector3(0, Math.cos(psi * DEG), Math.sin(psi * DEG));
    if (raycast(own, o, d, rIn - 0.02, rOut + 0.02).length > 0) iron += 1;
  }
  return { lo, hi, iron };
};

/** Angular facets a turned bore or journal presents off its own axis: 360 / the smallest
 * azimuth gap over the part's own vertices. `band` optionally names the machined window to
 * skip - { x, half } - because a machined carrier's cut and arc vertices are not turned
 * facets: measured on the 5 OHV tunnel bushings, a machined ring's whole vertex set reads a
 * 0.0127 deg gap against the 7.5000 deg grid it is turned at, while the turned bands standing
 * outside the band still read the grid exactly (tmp/8qc-warrant.mjs -> tmp/v8-8qc-warrant.out).
 * The skip is `half + margin`, not `half`: a cut's end face stands AT x = x0 +/- half, and a
 * float32 vertex there lands on either side of a tight compare. */
export function turnedFacets(o, axis, band = null, margin = 0.05) {
  o.updateWorldMatrix(true, false);
  const ay = Array.isArray(axis) ? (axis.length === 3 ? axis[1] : axis[0]) : axis.y;
  const az = Array.isArray(axis) ? (axis.length === 3 ? axis[2] : axis[1]) : axis.z;
  const pos = o.geometry.attributes.position;
  const seen = [];
  let verts = 0;
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
    if (band && Math.abs(v.x - band.x) <= band.half + margin) continue;
    verts++;
    const a = (Math.atan2(v.y - ay, v.z - az) / DEG + 360) % 360;
    if (!seen.some((s) => Math.abs(s - a) < 1e-3)) seen.push(a);
  }
  seen.sort((p, q) => p - q);
  let gap = 360;
  for (let i = 1; i < seen.length; i++) gap = Math.min(gap, seen[i] - seen[i - 1]);
  return { segments: Math.round(360 / gap), gapDeg: gap, azimuths: seen.length, verts };
}

/** The wall a carrier presents at one azimuth about its axis, read as the first crossing
 * of a ray stood on the axis and walked outward: a bored carrier reads its bore wall, a
 * carrier still solid reads its own OD, and a carrier whose bore vents reads Infinity.
 * This is how a law tells a bored window from a plugged land without naming either. */
export const firstIron = async (roots, axis, psi, rOut) => {
  const names = new Set((Array.isArray(roots) ? roots : [roots]).map((m) => m.name));
  const own = trisOf(roots).filter((t) => names.has(t.label));
  const [ax, ay, az] = axisPoint(axis);
  const o = new THREE.Vector3(ax, ay, az);
  const hits = raycast(own, o, new THREE.Vector3(0, Math.cos(psi * DEG), Math.sin(psi * DEG)), 0.02, rOut + 0.02);
  return hits.length ? hits[0].t : Infinity;
};
