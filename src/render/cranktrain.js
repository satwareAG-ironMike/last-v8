// Rotating assembly: crankshaft (with web-integrated counterweights),
// 8 pistons with ring packs, 8 connecting rods, flywheel, nose sprocket.
// Static geometry is baked once in the theta = 0 pose; update(theta) drives
// every pose from src/engine/timing.js - the crank group turns at theta,
// pistons slide along their bore axes, rods re-aim between pin and piston.
// All clearances are pinned by test/cranktrain.test.mjs.
import * as THREE from 'three';
import { SPEC, DEG, MAIN_CAPS_X } from '../engine/spec.js';
import { crankPinPoint, pistonPinPoint, pistonAlong } from '../engine/timing.js';
import { latheX, latheBank, worldBox } from './parts.js';
import { extrude, alignX, chainSprocketGeometry } from './primitives.js';
import { driveContract, gapCutR, hubRadius, tipRadius } from '../engine/drive.js';
import { machinedRingX } from './machining.js';
import { oilNetwork } from '../engine/oil.js';

const C = SPEC.crank;
const P = SPEC.piston;
const R = SPEC.rod;
const CH = SPEC.chain;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

/** Closed solid cylinder about world X (outer-first winding). */
const solidX = (r, x0, x1) => [[r, x0], [r, x1], [0, x1], [0, x0], [r, x0]];
/** Closed annular ring about world X. */
const ringX = (rOut, rIn, x0, x1) => [[rOut, x0], [rOut, x1], [rIn, x1], [rIn, x0], [rOut, x0]];

const throwAz = (s) => C.pinAz[SPEC.block.stations.indexOf(s)];

/**
 * Web + counterweight as ONE cast profile in the throw frame:
 * v along the throw (pin at v = 4), u perpendicular. The outer arc is
 * sampled exactly at counterRadius; the pin-side edge wraps the pin boss.
 */
function webShape() {
  // The extrude bevel (0.15) expands the outline outward, and mitered corners
  // extend past a parallel offset (~0.165 measured). Inset accordingly: the
  // beveled edge lands under counterRadius, never past it.
  const AR = C.counterRadius - 0.17;
  // The pin's oil bore runs THROUGH this slab along the pin axis (SPEC.crank.pinWidth spans
  // both webs), so the slab is bored at it: a notch cut at SPEC.oil.crankThrow.pinBoreR about
  // the pin axis at (u, v) = (0, SPEC.crank.radius). That is exactly what the drill removes.
  // Without it the bore cannot run: measured on the unbored web, its near and far faces crossed
  // the pin's own axis line at 1.400 and 2.500 cm from x s - the whole 1.10 cm slab, on all four
  // throws - where the bored web reads open (tmp/8qb3-web-before-after.mjs ->
  // tmp/v8-8qb3-web-before-after.out, the pre-slice crank read out of git beside the drawn one).
  // The notch carries the same
  // bevel compensation the counterweight arc above carries: the outline grows ~0.17 outward
  // under the extrude bevel, so it is cut 0.17 wider than the 1.20 cm passage it must land at.
  const top = 4.6;
  const boreR = OILT.pinBoreR + 0.17; // the notch; the passage it leaves is pinBoreR
  const boreAt = Math.sqrt(boreR ** 2 - (top - C.radius) ** 2);
  const shape = new THREE.Shape();
  shape.moveTo(-C.webHalfU, top);
  shape.absarc(0, C.radius, boreR, Math.atan2(top - C.radius, -boreAt), Math.atan2(top - C.radius, boreAt), false);
  shape.lineTo(C.webHalfU, top);
  for (const [u, v] of [
    [C.webHalfU, -0.5],
    [4.3, -1.8],
    [AR * Math.sin(60 * DEG), -AR * Math.cos(60 * DEG)],
    [AR * Math.sin(45 * DEG), -AR * Math.cos(45 * DEG)],
    [AR * Math.sin(30 * DEG), -AR * Math.cos(30 * DEG)],
    [AR * Math.sin(15 * DEG), -AR * Math.cos(15 * DEG)],
    [0, -AR],
    [-AR * Math.sin(15 * DEG), -AR * Math.cos(15 * DEG)],
    [-AR * Math.sin(30 * DEG), -AR * Math.cos(30 * DEG)],
    [-AR * Math.sin(45 * DEG), -AR * Math.cos(45 * DEG)],
    [-AR * Math.sin(60 * DEG), -AR * Math.cos(60 * DEG)],
    [-4.3, -1.8],
    [-C.webHalfU, -0.5],
  ])
    shape.lineTo(u, v);
  shape.closePath();
  return shape;
}

/**
 * One web slab with its integrated counter arc. Baked into world coords:
 * shape (u,v) -> extrude along Z -> alignX -> slab x -> rotate to the throw.
 */
function webSolid(s, side /* +1 outboard, -1 inboard */) {
  const g = extrude(webShape(), C.webThickness, { bevel: 0.15, bevelSegments: 2 });
  alignX(g);
  // ExtrudeGeometry's bevels are not symmetric about the steps core; recentre
  // the slab from its own bbox so it lands exactly in the s +/- (1.4..2.5) window.
  g.computeBoundingBox();
  const measured = (g.boundingBox.min.x + g.boundingBox.max.x) / 2;
  const slabCenter = s + side * (C.webIn + C.webOut) * 0.5;
  g.translate(slabCenter - measured, 0, 0);
  g.rotateX((90 - throwAz(s)) * DEG); // throw frame v axis (+Y, az 90) -> pinAz
  return g;
}

function pinOffset(s) {
  const az = throwAz(s) * DEG;
  return { y: C.radius * Math.sin(az), z: C.radius * Math.cos(az) };
}

/**
 * The crank's own internal oil way (issue #8 item 5, GATES row A1-G4, slice 8Q-b3).
 *
 * A rod bearing is fed through the crank's metal: the block's main feed breaks into the
 * main journal at the cap, the journal carries it along its own axis, the turn into the pin
 * is bored in the only window where journal iron and pin iron stand together (the 0.40 cm
 * of pin end past its branch-side web, SPEC.oil.crankThrow.branchStandCm), and the pin's own
 * bore runs it out to one exit drilling per rod at the x that rod's big end stands at. Every
 * number is SPEC.oil.crankThrow's; src/engine/oil.js publishes the route these bores are the
 * metal around, and test/cranktrain.test.mjs reads each bore back off the drawn crank.
 *
 * Journal: hollow from SPEC.oil.crankThrow.galleryR to the turned OD, one branch band per
 * throw it carries at psiOut (out toward the pin it feeds), one band at the cap at the azimuth
 * its published main feed arrives from, and iron - a land - across both of its faces.
 * Pin: bored along its own axis from SPEC.oil.crankThrow.pinBoreR to its ground OD, plugged at
 * its end facing the main it feeds from, entered through the branch window at psiIn (in toward
 * the crank axis, the same azimuth its published exit arrives at), drilled once per rod, and
 * landed at its far end so a pressurised bore cannot empty into the crankcase.
 */
const OILT = SPEC.oil.crankThrow;
const stationMain = (s) => MAIN_CAPS_X.find((c) => Math.abs(c - s) <= SPEC.block.pitch / 2 + 1e-3);
const psiOut = (s) => (90 - throwAz(s) + 360) % 360; // crank axis -> this pin's own axis
const psiIn = (s) => (psiOut(s) + 180) % 360; // and back again: every drilling on the throw
const span = (a, b, way = {}) => ({ x0: Math.min(a, b), x1: Math.max(a, b), ...way });
const branchX = (s) => s - Math.sign(s - stationMain(s)) * OILT.branchStandCm;

/** The ends of a bored journal are iron: a gallery never runs out through its own face. */
function plugEnds(ways, x0, x1) {
  const ordered = [...ways].sort((a, b) => a.x0 - b.x0);
  if (ordered[0].x0 > x0 + 1e-9) ordered.unshift({ ...span(x0, ordered[0].x0), land: true });
  const last = ordered.at(-1);
  if (last.x1 < x1 - 1e-9) ordered.push({ ...span(last.x1, x1), land: true });
  return ordered;
}

function journalWays(cap, x0, x1, feedAz) {
  const ways = SPEC.block.stations
    .filter((s) => stationMain(s) === cap)
    .map((s) => span(branchX(s) - OILT.branchBandHalfCm, branchX(s) + OILT.branchBandHalfCm, {
      psi: psiOut(s), drillR: OILT.branchDrillR,
    }));
  ways.push(span(cap - OILT.mainBandHalfCm, cap + OILT.mainBandHalfCm, {
    psi: feedAz, drillR: SPEC.oil.feedDrillR,
  }));
  return plugEnds(ways, x0, x1);
}

/**
 * The way list bored into one crankpin. The entry drilling stands at the branch window and
 * opens the pin on the side facing the crank axis - the same straight line the journal's own
 * branch band is cut on, seen from the pin's axis - and every rod's exit drilling is bored at
 * the x and azimuth its published feed names (src/engine/oil.js rodFeeds), which is that same
 * inward side. Iron plugs the bore at both ends: 0.10 cm of land against the pin's own face
 * past the branch-side web, and the far land from the far web face out to the other face.
 */
function pinWays(s, net) {
  const inb = Math.sign(s - stationMain(s)); // away from the main that feeds this throw
  const near = s - inb * C.pinWidth / 2; // the end that sticks out past the branch-side web
  const far = s + inb * C.pinWidth / 2;
  const ways = [
    { ...span(near, branchX(s) - inb * OILT.entryBandHalfCm), land: true },
    span(branchX(s) - OILT.entryBandHalfCm, branchX(s) + OILT.entryBandHalfCm, {
      psi: psiIn(s), drillR: OILT.branchDrillR,
    }),
  ];
  for (const cyl of SPEC.cylinders.filter((c) => SPEC.block.stations[c.station] === s)) {
    const feed = net.feeds.find((f) => f.kind === 'rod' && f.cyl === cyl.num);
    if (!feed) continue; // a rod this build's network does not feed gets no exit drilling
    ways.push(span(feed.x - OILT.exitBandHalfCm, feed.x + OILT.exitBandHalfCm, {
      psi: feed.az, drillR: feed.drillR,
    }));
  }
  ways.push({ ...span(far - inb * OILT.farLandCm, far), land: true });
  return ways;
}

function buildCrank(materials, variantId) {
  const crank = new THREE.Group();
  crank.name = 'crank';
  const put = (name, geo, mat) => {
    const m = new THREE.Mesh(geo, mat.crankShaft);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.part = 'crankshaft';
    crank.add(m);
    return m;
  };

  // main journals: run through the web windows (overlap 0.05 for fusion)
  const mains = [
    ['main-x11', 7.95, 14.05, 11],
    ['main-x0', -3.05, 3.05, 0],
    ['main-x-11', -14.05, -7.95, -11],
    ['main-fore', 18.95, 26.5, 24.25],
    ['main-aft', -26.5, -18.95, -24.25],
  ];
  // main journals: run through the web windows (overlap 0.05 for fusion). The three a rod
  // rides on are bored as their own oil gallery; the nose and tail mains carry no rod bearing
  // and stay the turned solids they are.
  const OILNET = oilNetwork(variantId);
  const fedMains = new Set(SPEC.block.stations.map(stationMain));
  for (const [name, x0, x1, cap] of mains) {
    const feed = OILNET.feeds.find((f) => f.kind === 'main' && f.x === cap);
    const geo = fedMains.has(cap) && feed
      ? machinedRingX(OILT.galleryR, C.mainRadius, x0, x1, journalWays(cap, x0, x1, feed.az), 40)
      : latheX(solidX(C.mainRadius, x0, x1), 40);
    put(name, geo, materials);
  }
  // The nose: the 3.0 cm main journal runs up to the machined shoulder at
  // x 28.6, then the blank is turned down to the 2.4 cm spigot the four bored
  // cam-drive sprocket hubs press onto (SPEC.crank.sprocket.bore).
  put('nose-stub', latheX(solidX(C.noseRadius, 26.45, C.sprocket.x0), 32), materials);
  put('nose-spigot', latheX(solidX(C.sprocket.bore, C.sprocket.x0, C.sprocket.x1), 32), materials);

  // pins, webs, bosses per station
  for (const s of SPEC.block.stations) {
    const off = pinOffset(s);
    const pin = put(`pin-s${s}`, machinedRingX(OILT.pinBoreR, C.pinRadius, s - C.pinWidth / 2,
      s + C.pinWidth / 2, pinWays(s, OILNET), 40), materials);
    pin.geometry.translate(0, off.y, off.z);
    for (const side of [+1, -1]) {
      const w = new THREE.Mesh(webSolid(s, side), materials.crankShaft);
      w.name = `web-s${s}${side > 0 ? 'out' : 'in'}`;
      w.castShadow = true;
      w.receiveShadow = true;
      w.userData.part = 'crankshaft';
      crank.add(w);
      const boss = put(
        `boss-s${s}${side > 0 ? 'out' : 'in'}`,
        latheX(ringX(3.1, 2.3, s + (side > 0 ? C.webIn : -C.webOut), s + (side > 0 ? C.webOut : -C.webIn)), 32),
        materials
      );
      boss.geometry.translate(0, off.y, off.z);
    }
  }

  // flywheel: disc + bolt flange through the aft boss + ring gear band
  const flywheel = new THREE.Group();
  flywheel.name = 'flywheel';
  const fwDisc = new THREE.Mesh(latheX(solidX(C.flywheel.radius, C.flywheel.x0, C.flywheel.x1 + 0.05), 64), materials.crankShaft);
  fwDisc.name = 'flywheel-disc';
  const fwFlange = new THREE.Mesh(latheX(solidX(C.flangeRadius, C.flywheel.x1 - 0.1, -26.45), 40), materials.crankShaft);
  fwFlange.name = 'flywheel-flange';
  const fwRing = new THREE.Mesh(latheX(ringX(C.flywheel.ringRadius, C.flywheel.radius - 0.05, -29.5, -28.3), 48), materials.chainSteel);
  fwRing.name = 'flywheel-ring-gear';
  for (const m of [fwDisc, fwFlange, fwRing]) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.part = 'flywheel';
    flywheel.add(m);
  }
  crank.add(flywheel);

  // Nose sprocket stack for the cam drive: one bored 18-tooth lane per chain
  // this build drives - four for the DOHC camshafts, one for the OHV cam -
  // machined on the turned-down 2.4 cm spigot and located by a shoulder fore
  // and a retaining collar aft (GATES row A1-G2, issue #4, issue #8 item 3).
  // Each lane carries its own gap lattice clocked to its own chain: src/engine/
  // drive.js measured that ONE common 18-gap tooth set for all four chains
  // leaves 72-108 of 360 sampled crank positions impossible for a rigid
  // 88-link chain inside the published tensioner travel.
  const sprocket = new THREE.Group();
  sprocket.name = 'sprocket';
  const KS = SPEC.cam.sprocket;
  const hubR = hubRadius(C.sprocket.pitchR);
  const laneHalf = CH.toothW / 2;
  const laneMid = (i) => KS.bands[i] + KS.width / 2;
  const put2 = (name, geo, mat, part) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.part = part;
    sprocket.add(m);
    return m;
  };
  const dc = driveContract(variantId);
  const lastBand = Math.max(...dc.runs.map((r) => r.bandIndex));
  put2('sprocket-shoulder', latheX(solidX(hubR, C.sprocket.x0, KS.bands[0] + laneHalf - CH.bandClr), 40),
    materials.crankShaft, 'sprocket locating shoulder');
  put2('sprocket-collar', latheX(solidX(hubR, KS.bands[lastBand] + KS.width / 2 + laneHalf + CH.bandClr, C.sprocket.x1), 40),
    materials.crankShaft, 'sprocket retaining collar');
  const tipR = tipRadius(C.sprocket.pitchR);
  for (const run of dc.runs) {
    const i = run.bandIndex;
    const lane = put2(`sprocket-lane-${i}`,
      chainSprocketGeometry(C.sprocket.teeth, C.sprocket.pitchR, tipR, gapCutR(), CH.toothW, C.sprocket.bore, run.phase.crank),
      materials.chainSteel, 'cam drive sprocket');
    lane.position.x = laneMid(i);
    lane.userData.band = KS.bands[i];
    lane.userData.chain = `cam-chain-${run.bank}-${run.valve}`;
  }
  crank.add(sprocket);

  return crank;
}

/**
 * One connecting rod, built on its own axis.
 *
 * Canonical: big-end bore centre at the origin, axis on world X (the crank pin it runs on),
 * and the small end at (-off, rod.length, 0) with its bore axis on X too. The second rod of a
 * pair stands the other side of the pin, so this rod's big end is at station +/- pinOffCm while
 * the piston pin it shares stands at the station: the line between those two centres is
 * SPEC.rod.spanCm = hypot(length, pinOffCm) long and leans asin(pinOffCm / spanCm) = 2.7639 deg
 * off the bore axis, which is what `off` bakes in here (issue #90; tmp/v8-90-measure.out:
 * aimed from the pin axis instead, the drawn small end stood 0.7000 cm beside the pin on all 8
 * rods). Both eyes keep their bores parallel to X, because a bore runs on its pin and cannot
 * stand at an angle to it, so the beam - and only the beam - is sheared along that same line.
 * The group transform is a rotation about world X.
 */
function buildRod(cyl, materials, off) {
  const g = new THREE.Group();
  g.name = `rod-cyl${cyl.num}`;
  const put = (name, geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.part = 'connecting rod';
    m.userData.cyl = cyl.num;
    g.add(m);
    return m;
  };
  const skew = (geo) => {
    geo.applyMatrix4(new THREE.Matrix4().set(1, -off / R.length, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
    return geo;
  };
  put(`rod-cyl${cyl.num}-big`, latheX(ringX(R.bigEndRadius, C.pinRadius + 0.05, -0.65, 0.65), 36), materials.rodSteel);
  put(`rod-cyl${cyl.num}-parting`, latheX(ringX(R.bigEndRadius + 0.06, R.bigEndRadius - 0.05, -0.66, 0.66), 36), materials.fastenerDark);
  put(`rod-cyl${cyl.num}-bolt+`, worldBox(-0.3, 0.3, -2.6, -1.4, 2.1, 3.1, 0.12), materials.fastenerDark);
  put(`rod-cyl${cyl.num}-bolt-`, worldBox(-0.3, 0.3, -2.6, -1.4, -3.1, -2.1, 0.12), materials.fastenerDark);
  put(`rod-cyl${cyl.num}-beam`, skew(worldBox(-0.65, 0.65, 2.9, 8.2, -1.2, 1.2, 0.3)), materials.rodSteel);
  put(`rod-cyl${cyl.num}-beam2`, skew(worldBox(-0.5, 0.5, 7.5, 13.0, -0.75, 0.75, 0.25)), materials.rodSteel);
  const small = put(
    `rod-cyl${cyl.num}-small`,
    latheX(ringX(R.smallEndRadius + 0.45, R.smallEndRadius - 0.2, -0.55, 0.55), 32),
    materials.rodSteel
  );
  small.geometry.translate(-off, R.length, 0);
  return g;
}

function buildPiston(cyl, materials) {
  const g = new THREE.Group();
  g.name = `piston-cyl${cyl.num}`;
  const s = SPEC.block.stations[cyl.station];
  const body = new THREE.Mesh(
    latheBank(
      cyl.bank,
      [
        [P.radius, -P.skirtLength],
        [P.radius, P.compressionHeight],
        [0, P.compressionHeight],
        [0, -P.skirtLength],
        [P.radius, -P.skirtLength],
      ],
      44,
      s
    ),
    materials.pistonAlloy
  );
  body.name = `piston-cyl${cyl.num}-body`;
  body.castShadow = true;
  body.receiveShadow = true;
  body.userData.part = 'piston';
  body.userData.cyl = cyl.num;
  g.add(body);
  // three ring bands pressed over the skirt
  let i = 0;
  for (const a of [3.0, 2.2, 1.4]) {
    const ring = new THREE.Mesh(
      latheBank(
        cyl.bank,
        [
          [P.radius + 0.08, a - 0.22],
          [P.radius + 0.08, a + 0.22],
          [P.radius - 0.07, a + 0.22],
          [P.radius - 0.07, a - 0.22],
          [P.radius + 0.08, a - 0.22],
        ],
        40,
        s
      ),
      materials.ringSteel
    );
    ring.name = `ring-cyl${cyl.num}-${++i}`;
    ring.castShadow = true;
    ring.userData.part = 'piston ring pack';
    ring.userData.cyl = cyl.num;
    g.add(ring);
  }
  return g;
}

/**
 * Build the whole rotating assembly. Returns { group, update(theta) }.
 * The group transform is identity; parts pose themselves from timing math.
 */
export function createCranktrain(materials, variantId = SPEC.build.variant) {
  const group = new THREE.Group();
  group.name = 'cranktrain';

  const crank = buildCrank(materials, variantId);
  group.add(crank);

  const rods = [];
  const pistons = [];
  for (const cyl of SPEC.cylinders) {
    // two rods share one pin: each stands off the pin centre by the published
    // SPEC.rod.pinOffCm, and test/oil.test.mjs reads this placement back off the tree.
    // The same number is baked into the rod part itself, so its small end reaches the
    // piston pin at the station instead of standing beside it (issue #90).
    const off = (cyl.bank === 'R' ? 1 : -1) * SPEC.rod.pinOffCm;
    const rod = buildRod(cyl, materials, off);
    const piston = buildPiston(cyl, materials);
    group.add(rod, piston);
    rods.push({ cyl, rod, off });
    pistons.push({ cyl, piston });
  }

  const d = new THREE.Vector3();
  function update(theta) {
    crank.rotation.x = theta * DEG; // az(throw) = pinAz - theta  (sense -1)
    for (const { cyl, piston } of pistons) {
      const a = pistonAlong(cyl, theta);
      const az = SPEC.banks[cyl.bank].az * DEG;
      piston.position.set(0, a * Math.sin(az), a * Math.cos(az));
    }
    for (const { cyl, rod, off } of rods) {
      const cp = crankPinPoint(cyl, theta);
      const pp = pistonPinPoint(cyl, theta);
      // This rod's own big end stands at cp.x + off, and the part is built carrying its small
      // end back by that same off (issue #90), so turning it about world X - the axis both
      // bores run on - along this in-plane direction lands the drawn small end exactly on the
      // piston pin, which test/cranktrain.test.mjs measures there. A straight part aimed along
      // this vector left the drawn small end 0.7000 cm beside the pin (tmp/v8-90-red.out).
      d.set(pp.x - cp.x, pp.y - cp.y, pp.z - cp.z).normalize();
      rod.position.set(cp.x + off, cp.y, cp.z);
      rod.quaternion.setFromUnitVectors(Y_AXIS, d);
    }
  }
  update(0);

  group.userData.family = 'cranktrain';
  return { group, update, crank };
}
