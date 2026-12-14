// Rotating assembly: crankshaft (with web-integrated counterweights),
// 12 pistons with ring packs, 12 connecting rods on six shared pins, flywheel,
// nose sprocket. Static geometry is baked once in the theta = 0 pose; update(theta)
// drives every pose from src/engine/timing.js - the crank group turns at theta,
// pistons slide along their bore axes, rods re-aim between pin and piston.
// All clearances are pinned by test/cranktrain.test.mjs.
import * as THREE from 'three';
import { SPEC, DEG, MAIN_JOURNALS, endDiscFaceX } from '../engine/spec.js';
import { crankPinPoint, pistonPinPoint, pistonAlong } from '../engine/timing.js';
import { latheX, latheBank, worldBox } from './parts.js';
import { alignX, chainSprocketGeometry, extrude } from './primitives.js';
import { driveContract, gapCutR, hubRadius, tipRadius } from '../engine/drive.js';

const C = SPEC.crank;
const P = SPEC.piston;
const R = SPEC.rod;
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
  const shape = new THREE.Shape();
  shape.moveTo(-C.webHalfU, 4.6);
  for (const [u, v] of [
    [C.webHalfU, 4.6],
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

function buildCrank(materials) {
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

  // main journals: one per main bearing, from the seven-journal row in spec.js,
  // each running 0.05 into the web window it ends next to so the forging fuses
  MAIN_JOURNALS.forEach(([x0, x1], i) =>
    put(`main-${i}`, latheX(solidX(C.mainRadius, x0, x1), 40), materials)
  );
  // nose stub: out of the fore end disc to the sprocket stack, r = noseRadius,
  // then turned down to the C.sprocket.bore spigot the bored lanes slide on
  put(
    'nose-stub',
    latheX(solidX(C.noseRadius, endDiscFaceX() - 0.05, C.sprocket.x0), 32),
    materials
  );
  put('nose-spigot', latheX(solidX(C.sprocket.bore, C.sprocket.x0, C.sprocket.x1), 32), materials);

  // pins, webs, bosses per station: one pin per station, wide enough to carry
  // both big ends of its pair side by side (spec.crank.rodOff pins the clearance)
  const pinHalf = C.pinWidth / 2;
  for (const s of SPEC.block.stations) {
    const off = pinOffset(s);
    const pin = put(`pin-s${s}`, latheX(solidX(C.pinRadius, s - pinHalf, s + pinHalf), 40), materials);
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

  // flywheel: disc + bolt flange running into the aft main journal + ring gear band
  const flywheel = new THREE.Group();
  flywheel.name = 'flywheel';
  const fw = C.flywheel;
  const fwDisc = new THREE.Mesh(latheX(solidX(fw.radius, fw.x0, fw.x1 + 0.05), 64), materials.crankShaft);
  fwDisc.name = 'flywheel-disc';
  const fwFlange = new THREE.Mesh(
    latheX(solidX(C.flangeRadius, fw.x1 - 0.1, -endDiscFaceX() + 0.05), 40),
    materials.crankShaft
  );
  fwFlange.name = 'flywheel-flange';
  const fwRing = new THREE.Mesh(
    latheX(ringX(fw.ringRadius, fw.radius - 0.05, fw.x0 + 0.5, fw.x0 + 1.7), 48),
    materials.chainSteel
  );
  fwRing.name = 'flywheel-ring-gear';
  for (const m of [fwDisc, fwFlange, fwRing]) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.part = 'flywheel';
    flywheel.add(m);
  }
  crank.add(flywheel);

  // Nose sprocket stack for the cam drive: one bored 18-tooth lane per chain this
  // build drives, machined on the turned-down C.sprocket.bore spigot and located by
  // a shoulder fore and a retaining collar aft (issue #124, row A1-G5 derived for
  // V12). Each lane carries its own gap lattice clocked to its own chain, because
  // ONE common 18-gap tooth set would leave three of the four chains between 21.56
  // and 38.44 degrees - more than this sprocket's own 20 degree tooth - off the
  // tangent line their wrap wants (tmp/drive-probe-v12b.mjs). No drum: the hub the
  // teeth hang on is hubRadius(pitchR) = rootRadius - hubClr = 2.90, and a 3.15 cm
  // drum would poke through tooth gaps machined 0.40 below the pitch circle.
  const CH = SPEC.chain;
  const KS = SPEC.cam.sprocket;
  const sprocket = new THREE.Group();
  sprocket.name = 'sprocket';
  const put2 = (name, geo, mat, part) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.part = part;
    sprocket.add(m);
    return m;
  };
  const hubR = hubRadius(C.sprocket.pitchR);
  const laneHalf = CH.toothW / 2;
  const laneMid = (i) => KS.bands[i] + KS.width / 2;
  const dc = driveContract();
  const lastBand = Math.max(...dc.runs.map((r) => r.bandIndex));
  put2('sprocket-shoulder',
    latheX(solidX(hubR, C.sprocket.x0, KS.bands[0] + laneHalf - CH.bandClr), 40),
    materials.crankShaft, 'sprocket locating shoulder');
  put2('sprocket-collar',
    latheX(solidX(hubR, KS.bands[lastBand] + KS.width / 2 + laneHalf + CH.bandClr, C.sprocket.x1), 40),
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

function buildRod(cyl, materials) {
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
  // canonical: big end centre at origin (axis = world X = pin axis),
  // small end at (0, rod.length, 0); the group transform aims it per frame.
  // The whole rod is exactly R.bigEndWidth wide so that a pair at +/- rodOff
  // fits one pin between the webs (test/v12.test.mjs).
  const BE = R.bigEndWidth / 2;
  put(`rod-cyl${cyl.num}-big`, latheX(ringX(R.bigEndRadius, C.pinRadius + 0.05, -BE, BE), 36), materials.rodSteel);
  put(
    `rod-cyl${cyl.num}-parting`,
    latheX(ringX(R.bigEndRadius + 0.06, R.bigEndRadius - 0.05, -BE - 0.01, BE + 0.01), 36),
    materials.fastenerDark
  );
  put(`rod-cyl${cyl.num}-bolt+`, worldBox(-0.3, 0.3, -2.6, -1.4, 2.1, 3.1, 0.12), materials.fastenerDark);
  put(`rod-cyl${cyl.num}-bolt-`, worldBox(-0.3, 0.3, -2.6, -1.4, -3.1, -2.1, 0.12), materials.fastenerDark);
  put(`rod-cyl${cyl.num}-beam`, worldBox(-BE, BE, 2.9, 8.2, -1.2, 1.2, 0.3), materials.rodSteel);
  put(`rod-cyl${cyl.num}-beam2`, worldBox(-BE + 0.15, BE - 0.15, 7.5, 13.0, -0.75, 0.75, 0.25), materials.rodSteel);
  const small = put(
    `rod-cyl${cyl.num}-small`,
    latheX(ringX(R.smallEndRadius + 0.45, R.smallEndRadius - 0.2, -BE + 0.1, BE - 0.1), 32),
    materials.rodSteel
  );
  small.geometry.translate(0, R.length, 0);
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
export function createCranktrain(materials) {
  const group = new THREE.Group();
  group.name = 'cranktrain';

  const crank = buildCrank(materials);
  group.add(crank);

  const rods = [];
  const pistons = [];
  for (const cyl of SPEC.cylinders) {
    const rod = buildRod(cyl, materials);
    const piston = buildPiston(cyl, materials);
    group.add(rod, piston);
    rods.push({ cyl, rod, off: cyl.bank === 'R' ? C.rodOff : -C.rodOff });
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
      d.set(pp.x - cp.x, pp.y - cp.y, pp.z - cp.z).normalize();
      rod.position.set(cp.x + off, cp.y, cp.z);
      rod.quaternion.setFromUnitVectors(Y_AXIS, d);
    }
  }
  update(0);

  group.userData.family = 'cranktrain';
  return { group, update, crank };
}
