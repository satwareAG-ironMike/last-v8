// The DRAWN V12 oil network - issue #125 slice 2H-H4, the drawing half of what
// src/engine/oil.js publishes (issue #8's v8 row A1-G10 asks for an inspectable oil
// system, not a table of numbers; the V8 renderer at origin/v8:src/render/oil.js is the
// precedent this one is adapted to V12 geometry, not merged).
//
// Every mesh here is one published route: the mesh name is that route's id, its radius is
// the `drillR` the route publishes, its legs are the `path` the route publishes, and
// `userData.from` / `userData.drillR` are the same numbers the model holds. The tree and
// the laws in test/oil.test.mjs therefore read one set of values - nothing here is a second
// copy of a published number, and no count in this file is typed.
//
// A drilling is drawn as one merged solid of straight open cylinders, one per published
// leg: a real oil way is bored in stages, so a junction is a corner and a drill leaves a
// way, not a capped pipe. The legs follow the published polyline EXACTLY. Smoothed pipe
// was measured and rejected - tmp/probe-oildraw-metric.mjs, record tmp/v12-6l-drawmetric.out
// (output-sha256 9744ed432d4f441cbe2cd120364c571a18e2f2e074bb83ae343f134cc2f06c6c): a
// CatmullRom pipe through the published stands wanders up to 0.950 cm off a 0.25 cm elbow
// and stands 0.110 cm inside the r 10.50 wall band this network says it is cored along
// (1881 of 2001 samples of it inside the band), so it would draw a way the model does not
// publish, while an exact polyline stands 0.000 cm off it.
//
// Wall rings are spaced RING_CM apart along a leg so the solid actually carries a wall
// vertex beside every stand test/oil.test.mjs samples: the record above measured a tube
// tessellated coarser than that (1.5 cm rings) leaving 175 of 321 centrelines samples with
// no wall vertex near them, i.e. a drawing that is correct and yet cannot be measured.
//
// What this file does NOT draw, and says so:
//   - the drilled oil holes inside the iron. Each shell's own 0.10 cm radial facets are
//     drawn in src/render/heads.js (H2d, 36 cradle + 36 cap shells), the main shells and
//     their bores in src/render/block.js. This file draws the ways that reach them.
//   - a machined hole inside the crank. The 12 rod feedings are drawn as the oil volume their
//     published centrelines describe, standing inside the crank's metal; the crank itself
//     (src/render/cranktrain.js) carries no drilled journal or pin on this tree, and
//     test/oil.test.mjs keeps the clause that gates that drilled passage as `todo` with its
//     audit instead of letting this file claim a hole nothing measures.
//   - any pressure, flow or pump drive. SPEC publishes no pump kinematics, so createOil
//     returns a static assembly and has no update().
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SPEC, OD } from '../engine/spec.js';
import { oilModel } from '../engine/oil.js';
import { alignYTo } from './primitives.js';

const OIL = SPEC.oil;

/** How far apart the wall rings of a drawn bore stand along its own leg, in cm. */
const RING_CM = 0.25;

/** Facets around a drilling: the widest published way is the gallery, the narrowest a feed. */
const facets = (r) => (r >= OIL.feedDrill * 1.5 ? 14 : 10);

function mesh(name, geometry, material, userData = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData = { kind: 'oil', ...userData };
  return m;
}

/** One open drilled cylinder along a published leg, ringed every RING_CM. */
function leg(a, b, r) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const rings = Math.max(1, Math.round(len / RING_CM));
  const g = new THREE.CylinderGeometry(r, r, len, facets(r), rings, true);
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  g.applyQuaternion(alignYTo(vb.sub(va)));
  const mid = new THREE.Vector3(...a).add(new THREE.Vector3(...b)).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

/**
 * A published drilling as one merged solid: an open drilled cylinder per leg, so a junction
 * is the corner two bores make and each way is one member of the casting it is bored in.
 * Exported for src/render/ohv-oil.js: the variant's ways are bored by the same law, and a
 * second copy of the tube idiom is exactly the drift the DOX generated-drift rule forbids.
 */
export function drilling(path, r) {
  const legs = [];
  for (let i = 0; i + 1 < path.length; i++) legs.push(leg(path[i], path[i + 1], r));
  return mergeGeometries(legs, false);
}

/** One published way, drawn: named for the route, at the route's own radius, in the oil-film
 * family - every member of this unit is the oil volume a bore leaves, not the metal around it.
 * Exported for src/render/ohv-oil.js for the same reason as `drilling`: one idiom, one copy. */
export function drawWay(r, materials) {
  return mesh(r.id, drilling(r.path, r.drillR), materials.oilFilm, {
    kind: 'oil-way',
    route: r.kind,
    drillR: r.drillR,
    from: r.from ?? null,
    feeds: r.feeds ?? null,
    boredIn: r.boredIn ?? null,
    inCrank: !!r.inCrank,
  });
}

/**
 * The pump: a body centred on the published `SPEC.oil.pumpClr` stand inside the drawn pan,
 * as wide as the sump room that stand leaves it - the published stand sits
 * `room` cm clear of the OD of the drawn crankcase drum and the published
 * `SPEC.oil.galleryWallMin` of casting wall has to stay between the pump and the drum,
 * because the discharge way is bored straight through that wall. Its length spans the two
 * drillings it connects: it takes oil in at `feedDrill` and delivers into the `galleryDrill`
 * gallery. Static: SPEC publishes no pump drive, so nothing here turns.
 */
export function drawPump(net, materials, row = net.pump) {
  const P = row;
  const [px, py, pz] = P.axis;
  const room = Math.hypot(py, pz) - OD; // how far the published stand stands off the drum OD
  const r = P.bodyR ?? room - OIL.galleryWallMin; // a variant row may cap its own body (issue #163)
  const half = OIL.galleryDrill + OIL.feedDrill;
  const body = mesh(P.id, leg([px - half, 0, pz], [px + half, 0, pz], r), materials.aluTube, {
    kind: 'oil-pump',
    route: P.kind,
    stand: P.axis,
    derived: P.bodyR != null
      ? `the re-hung pump stand stands ${room.toFixed(2)} cm off the ${OD} cm crankcase drum OD, but the body caps at its published ${r.toFixed(2)} cm so the crown stays flush with the pan seal plane of the ${OIL.panDepth} cm sump it hangs in`
      : `the published pump stand stands ${room.toFixed(2)} cm off the ${OD} cm crankcase drum OD; ${OIL.galleryWallMin} cm of it stays casting wall, so the body is ${r.toFixed(2)} cm wide`,
    feeds: OIL.sumpDischargeXs.includes(OIL.pickupX) ? `oil-sump-x${OIL.pickupX}` : null,
  });
  return body;
}

/**
 * The pan pickup: the published `pickupClr` screen hanging above the sump floor, drawn wider
 * than the way it strains (a screen narrower than the drilling it feeds is an obstruction,
 * not a filter), on a stem bored at the feed drilling up to the published pickup stand-off
 * under the drum.
 */
export function drawPickup(net, materials, row = net.pickup) {
  const K = row;
  const [kx, , kz] = K.screen;
  const w = 2 * OIL.feedDrill; // the screen spans four feed radii along the pan
  const r = 1.5 * OIL.feedDrill; // and stands wider than the stem it strains
  const parts = [
    leg([kx - w, 0, kz], [kx + w, 0, kz], r),
    ...K.path.map((q, i, arr) => (i + 1 < arr.length ? leg(q, arr[i + 1], OIL.feedDrill) : null)).filter(Boolean),
  ];
  return mesh(K.id, mergeGeometries(parts, false), materials.brass, {
    kind: 'oil-pickup',
    route: K.kind,
    stand: K.screen,
    stemR: OIL.feedDrill, // the stem is bored at the feed drilling; the pickup itself is no bore
    from: K.from ?? null,
    derived: `a screen ${r.toFixed(2)} cm wide on a ${OIL.feedDrill} cm stem: wider than the way it strains, hanging ${OIL.pickupClr} cm off the sump floor`,
  });
}

/**
 * The whole oil assembly: one mesh per published way of src/engine/oil.js, plus the pump and
 * its pickup. Geometry is baked in world coordinates, so a member's matrix is the identity
 * and a law measuring its vertices measures the published stands directly.
 * @returns {{group:THREE.Group}}
 */
export function createOil(materials) {
  const net = oilModel();
  const group = new THREE.Group();
  group.name = 'oil';
  const ways = [
    net.gallery, ...net.sumpFeeds, ...net.mainFeeds, ...net.flankRisers,
    ...net.headGalleries, ...net.crossovers, ...net.camFeeds, ...net.rodFeeds,
  ];
  for (const r of ways) group.add(drawWay(r, materials));
  group.add(drawPump(net, materials), drawPickup(net, materials));
  return { group };
}
