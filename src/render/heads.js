// Cylinder heads: two aluminium castings standing on the block deck through a
// compressed copper head gasket. The deck rails carry the 48 head bolts and the
// gasket clamping load; each casting carries 36 split, line-bored cam bearing
// tunnels (a cradle half cast integral plus a bolt-on cap half, every radius
// from src/engine/bearings.js, a replaceable shell in each half, each shell
// drilled through at the oil azimuth its own cam line is fed at), the cap tab
// pairs and their bolts, ten cam girder bridges, the bucket guide bores, the machined spring-seat floors, the
// spring tubes, the valve guides and the hardened seat inserts exactly on the
// timing.js seat/axis points, a plug boss bored on each cylinder axis for that
// cylinder's spark plug (issue #119), plus four bolt-on cam covers whose ceiling clears
// every rotating lobe nose. Every dimension derives from src/engine/spec.js and
// src/engine/timing.js: this is not decoration, it is the structure the
// valvetrain actually rides on. Pinned by test/heads.test.mjs.
//
// Bank-local frame: `along` up the bore axis, `out` outboard (away from the V),
// world X = crank axis. The head faces stay 0.05 inboard of the sprocket band
// so the cam journals can carry the four chain sprockets outside the casting.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SPEC, DEG, STATION_JOINTS_X, bankPoint, bankUp, bankOut, camAxisBank, HEAD_TOP_A, PLUG_BOSS_A } from '../engine/spec.js';
import { valveAxisDir, valveSeatPoint } from '../engine/timing.js';
import { bearingStack, camOilAz } from '../engine/bearings.js';
import { boxInBank, latheBank } from './parts.js';
import { alignYTo, boltGeometry, circleHole, extrude, instancedBolts } from './primitives.js';

const H = SPEC.head;
const B = SPEC.block;
const CAM = SPEC.cam;
const P = SPEC.plug;

const FACE = B.deckA + H.gasketT; // 24.25 head deck face, above the compressed gasket
const RAIL = H.railTopA; // 27.0 machined clamping plane the head bolts stand on
const CAM_A = camAxisBank('L', 'intake')[0]; // cam axis `along`, identical for both lines
const BAND = SPEC.crank.sprocket.x0; // first cam chain sprocket plane
// fore/aft head faces: 0.05 inboard of the sprocket band, so the casting never
// enters the chain plane and the outermost bearing column still reaches it.
const EDGE = BAND - 0.05;
// The fore cam bearing (38.5 + 1.1) ends at the sprocket band, so the boss face
// IS the machined shoulder the sprocket locates against: only the bearing
// column may reach that plane, the rest of the casting stops at EDGE.
const SHOULDER = BAND;
const DECK_X0 = -B.stations[0] - B.pitch / 2; // block deck ends
const DECK_X1 = B.stations[0] + B.pitch / 2;
// The exhaust pair merges sit midway between the two stations of each pair.
// Mid bulkheads are cast there: the two primaries of a pair run in one runner.
const MERGE_X = B.stations.filter((_, i) => i % 2 === 1).map((s) => s + B.pitch / 2);
const valves = ['intake', 'exhaust'];

// casting top planes, all derived from the cam axis rather than invented
const WEB_TOP = CAM_A - 2.55; // 33.045 cam column tops, just under the boss belt
const PORT_TOP = CAM_A - 3.4; // 32.195 exhaust port bulkheads, clear of every boss
const STAY_TOP = 30.0; // deck ribs under the bucket towers
const CAP_TOP = CAM_A + 3.095; // 38.69 machined cover bolt-on plane above each boss
const COVER_CEIL = HEAD_TOP_A - H.coverPlate; // cover ceiling: clears the lobe sweep
// The one published cam bearing wall set (journal, oil film, shell, line bore,
// casting wall, tab pair, cap bolt): src/engine/bearings.js is the only source
// of a cam bearing radius in this file.
const ST = bearingStack();
// A 32-segment absarc at a 2.10 bore sags 0.0025 cm, and the column laws call
// two faces line-bored to one radius within 1e-4 cm of the published line, so
// these outlines are sampled at that resolution.
const ARC_SEGS = 32;

const clampX = (x0, x1) => [Math.max(x0, -SHOULDER), Math.min(x1, SHOULDER)];

const XHAT = () => new THREE.Vector3(1, 0, 0);
const bankUpV = (bank) => new THREE.Vector3().fromArray(bankUp(bank));
const bankOutV = (bank) => new THREE.Vector3().fromArray(bankOut(bank));
/** [along, out] of a point at radius r and azimuth psi (0 crown-ward, 180 deck-ward). */
const polar = (r, psiDeg) => [r * Math.cos(psiDeg * DEG), r * Math.sin(psiDeg * DEG)];

/**
 * Machined solid from an outline drawn in a bank frame. Outline points and holes
 * are given as (p, q) components along the two requested shape directions and the
 * helper picks the bank's right-handed basis - the same handedness rule parts.js
 * bankFrame follows - so normals stay outward. There is no boolean geometry here:
 * a hole drawn in an outline is machined along the extrusion direction, so that
 * direction is chosen per part and never left to convenience.
 *
 * `place` puts the solid where the engine says it stands: these outlines are drawn
 * around a cam axis LINE, so place.axial is the window along the extrusion
 * direction and place.line where that line sits in the bank frame.
 */
function machined(bank, dirP, dirQ, extrudeDir, pts, holes = [], place = {}, curveSegments = 1) {
  let basis = [dirP, dirQ, extrudeDir];
  let swapped = false;
  let m = new THREE.Matrix4().makeBasis(...basis);
  if (m.determinant() < 0) {
    basis = [dirQ, dirP, extrudeDir];
    swapped = true;
    m = new THREE.Matrix4().makeBasis(...basis);
  }
  if (m.determinant() < 0) throw new Error(`machined: no right-handed basis for bank ${bank}`);
  const at = (p, q) => (swapped ? [q, p] : [p, q]);
  const shape = new THREE.Shape();
  pts.forEach(([p, q], i) => {
    const [x, y] = at(p, q);
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  });
  shape.closePath();
  for (const [p, q, r] of holes) { const [x, y] = at(p, q); shape.holes.push(circleHole(x, y, r, false)); }
  const [a0, a1] = place.axial;
  const g = extrude(shape, a1 - a0, { bevel: 0, curveSegments, steps: place.steps ?? 1 });
  g.applyMatrix4(m);
  const off = extrudeDir.clone().multiplyScalar((a0 + a1) / 2);
  const [lx, ly] = at(...(place.offset ?? [0, 0]));
  off.addScaledVector(basis[0], lx).addScaledVector(basis[1], ly);
  if (place.line)
    off.add(bankUpV(bank).multiplyScalar(place.line.along)
      .addScaledVector(bankOutV(bank), place.line.out));
  g.translate(off.x, off.y, off.z);
  return g;
}

/**
 * One half of a split cam tunnel, bored along the crank axis: from the published
 * line bore out to the published casting OD, over the arc psi0..psi1. psi is
 * measured the way the bearing laws measure it - psi = atan2(out, along), 0
 * crown-ward, 180 deck-ward - so one plane through the cam axis (psi = +/-90) is
 * the split and the two halves cannot overlap.
 */
function halfRing(bank, line, rIn, rOut, psi0, psi1, x0, x1) {
  const pts = [];
  for (let i = 0; i <= ARC_SEGS; i++) pts.push(polar(rOut, psi0 + (psi1 - psi0) * i / ARC_SEGS));
  for (let i = 0; i <= ARC_SEGS; i++) pts.push(polar(rIn, psi1 - (psi1 - psi0) * i / ARC_SEGS));
  return machined(bank, bankOutV(bank), bankUpV(bank), XHAT(),
    pts.map(([a, o]) => [o, a]), [], { axial: [x0, x1], line });
}

/**
 * Cap bolt tab: a pad standing on one side of the split plane, drilled along that
 * plane's normal so a cap bolt runs through a real drilling. Both tabs are cast
 * into the column OD band (ST.tabFuse) so they are fused iron, and the drilling
 * stands ST.boltWall clear of that band, so the bolt never cuts the bearing bore
 * the column exists to hold. Out is measured off the cam axis line, x along it.
 */
function tabPad(bank, line, bx, side, crown) {
  const a0 = crown ? ST.tabInset : -(ST.tabInset + ST.tabH);
  const a1 = crown ? ST.tabInset + ST.tabH : -ST.tabInset;
  const x0 = bx - ST.tabHalf, x1 = bx + ST.tabHalf;
  const o0 = side * ST.tabIn, o1 = side * ST.tabR;
  const pts = [[x0, o0], [x1, o0], [x1, o1], [x0, o1]];
  const holes = [[(x0 + x1) / 2, side * ST.boltOutRel, ST.boltHoleR]];
  return machined(bank, XHAT(), bankOutV(bank), bankUpV(bank), pts, holes,
    { axial: [a0, a1], line }, 14);
}

/** Extruded outlines are indexed, boxInBank is not: merge everything here first. */
const forMerge = (g) => (g.index ? g.toNonIndexed() : g);

/**
 * One radial cut of a bearing shell: a slab extruded along the RADIAL direction, so a
 * circle drawn in its outline is a through-drill along that radius. A shell extruded
 * axially (which is how the tunnel itself is bored) cannot carry such a hole at all -
 * a notch there would cut the shell in half instead of drilling it. The cut spans
 * cutDeg of azimuth each side of psi and halfAxial each side of the bearing centre, and
 * its outer face stands at rFace so its corner lands exactly on the line bore radius:
 * rFace = sqrt(bore^2 - chord^2) with chord the tangential half width at the mid radius.
 */
function radialFacet(bank, line, bx, psi, cutDeg, halfAxial, rIn, rFace, drilled) {
  const halfTang = Math.sin(cutDeg * DEG) * ((rIn + rFace) / 2);
  const pts = [[-halfAxial, -halfTang], [halfAxial, -halfTang], [halfAxial, halfTang], [-halfAxial, halfTang]];
  const holes = drilled ? [[0, 0, ST.oilHoleR]] : [];
  const d = bankUpV(bank).multiplyScalar(Math.cos(psi * DEG))
    .addScaledVector(bankOutV(bank), Math.sin(psi * DEG)).normalize();
  const tang = d.clone().cross(XHAT()); // (X-hat, d x X-hat, d) is right-handed for either bank
  return machined(bank, XHAT(), tang, d, pts, holes,
    { axial: [rIn, rFace], offset: [bx, 0], line }, 14);
}

/** Solid of revolution about a timing.js valve axis, profile [radius, s along axis]. */
function latheValve(cyl, valve, pairs) {
  const dir = new THREE.Vector3().fromArray(valveAxisDir(cyl, valve));
  const seat = valveSeatPoint(cyl, valve);
  const g = new THREE.LatheGeometry(pairs.map(([r, s]) => new THREE.Vector2(r, s)), 40);
  g.applyQuaternion(alignYTo(dir));
  g.translate(seat.x, seat.y, seat.z);
  return g;
}

function mesh(name, geometry, material, kind, userData = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData = { kind, ...userData };
  return m;
}

/** Four head bolts per cylinder, straddling the gasket band, on the rails. */
export function headBoltSpecs() {
  const specs = [];
  for (const bank of ['L', 'R']) {
    const u = bankUp(bank);
    for (const st of B.stations) {
      for (const xo of [-H.boltXOff, H.boltXOff]) {
        for (const o of [-H.boltOut, H.boltOut]) {
          const w = bankPoint(bank, RAIL, o, st + xo);
          specs.push({ bank, p: [w.x, w.y, w.z], dir: [-u[0], -u[1], -u[2]], s: 1 });
        }
      }
    }
  }
  return specs; // 4 * cylinders
}

/**
 * Two cam bearing cap bolts per column, one each side of the bore, standing on the
 * cap tab pads at the published bolt line and clamping the stack both tab pairs
 * publish. Their axes are the split-plane normal, so a cap lifts straight off them.
 */
export function camCapBoltSpecs() {
  const specs = [];
  for (const bank of ['L', 'R']) {
    const u = bankUpV(bank);
    for (const valve of valves) {
      const O = camAxisBank(bank, valve)[1];
      for (const bx of CAM.bearings) {
        for (const s of [1, -1]) {
          const w = bankPoint(bank, CAM_A + ST.tabInset + ST.tabH, O + s * ST.boltOutRel, bx);
          specs.push({
            bank, valve, bx, side: s, bore: O + s * ST.boltOutRel,
            p: [w.x, w.y, w.z], dir: [-u.x, -u.y, -u.z], s: 1,
          });
        }
      }
    }
  }
  return specs; // 2 bolts x 2 cam lines x 9 bearings x 2 banks
}

function headCasting(bank, materials) {
  const head = new THREE.Group();
  head.name = `head-${bank}`;
  const add = (name, geometry, material, kind, userData) =>
    head.add(mesh(name, geometry, material, kind, userData));
  const rib = materials.castAluminumHead;

  // 1. deck rails: machined clamping surfaces each side of the bore row
  add(`rail-${bank}-out`, boxInBank(bank, FACE, RAIL, H.gasketId, H.gasketOd, DECK_X0, DECK_X1, 0.3),
    rib, 'rail');
  add(`rail-${bank}-in`, boxInBank(bank, FACE, RAIL, -H.gasketOd, -H.gasketId, DECK_X0, DECK_X1, 0.3),
    rib, 'rail');

  // 2. bulkheads: the fore/aft end walls close the casting over the end cam
  //    bearings, the mid webs are the exhaust port runners where two primaries
  //    join - their outboard faces are the header flange planes.
  const chimneys = [
    [`chimney-${bank}-fore`, DECK_X1 - 2.0, EDGE, -7.95, 7.95],
    [`chimney-${bank}-aft`, -EDGE, -DECK_X1 + 2.0, -7.95, 7.95],
    ...MERGE_X.map((mx) => [`chimney-${bank}-m${mx}`, mx - 2.0, mx + 2.0, 6.45, 7.95]),
  ];
  for (const [name, x0, x1, o0, o1] of chimneys) {
    add(name, boxInBank(bank, FACE, PORT_TOP, o0, o1, x0, x1, 0.3), rib, 'chimney');
  }

  // 3. bucket-tower ribs: each cylinder stands on an outboard rail rib and a
  //    mirror rib on the V-centre side; these carry the cored bucket bores.
  for (const st of B.stations) {
    add(`stay-${bank}-out-${st}`, boxInBank(bank, FACE, STAY_TOP, H.gasketId, H.gasketOd,
      st - 1.7, st + 1.7, 0.2), rib, 'stay');
    add(`stay-${bank}-in-${st}`, boxInBank(bank, FACE, STAY_TOP, -H.gasketOd, -H.gasketId,
      st - 1.7, st + 1.7, 0.2), rib, 'stay');
  }

  // 4. the 36 cam bearing columns, one per published cam bearing on the cam axis
  //    line: a split, line-bored tunnel (every radius from src/engine/bearings.js).
  //    The cradle half is cast integral and bored on the deck side of one plane
  //    through that line; the cap half stands on the crown side of the same plane
  //    and lifts straight off along its normal, on a tab pair drilled along that
  //    normal; a replaceable shell lines each half. The column stands on its own
  //    web (crossbar plus two legs) whose top face is embedded in the column OD
  //    band. Nothing of a column may hold material inside its own bore: that is a
  //    bushing, not a bearing. userData.boltOn states which half comes off.
  for (const valve of valves) {
    const O = camAxisBank(bank, valve)[1];
    const line = { along: CAM_A, out: O };
    for (const bx of CAM.bearings) {
      const [x0, x1] = clampX(bx - ST.tunnelHalf, bx + ST.tunnelHalf);
      const leg = (o0, o1) => boxInBank(bank, 30.0, WEB_TOP, o0, o1, x0, x1, 0.2);
      add(`bossweb-${bank}-${valve}-${bx}`, mergeGeometries([
        boxInBank(bank, FACE, WEB_TOP, O - ST.tunnelHalf, O + ST.tunnelHalf, x0, x1, 0.25),
        leg(O + 0.6, O + 1.25),
        leg(O - 1.25, O - 0.6),
      ], false), rib, 'bossweb', { bx, valve });

      // Each half is one bore cut in three axial bands: the running width at the
      // tunnel line, and at each window end an `ST.endClamp` band machined at the
      // shell's own inside face (ST.clampFaceR). That step is the axial shoulder the
      // bearing row's `tunnelStand` names - it backs the whole shell wall, leaves
      // ST.endClr of play per shell end, and its hole is never the bearing bore.
      const bands = (psi0, psi1) => [
        halfRing(bank, line, ST.tunnelR, ST.castOdR, psi0, psi1, x0 + ST.endClamp - ST.clampFuse, x1 - ST.endClamp + ST.clampFuse),
        halfRing(bank, line, ST.clampFaceR, ST.castOdR, psi0, psi1, x0, x0 + ST.endClamp),
        halfRing(bank, line, ST.clampFaceR, ST.castOdR, psi0, psi1, x1 - ST.endClamp, x1),
      ];

      add(`cradle-${bank}-${valve}-${bx}`,
        mergeGeometries(bands(90, 270).map(forMerge), false), rib, 'cradle',
        { bx, valve, boreR: ST.tunnelR, psi: [90, 270], clampR: ST.clampFaceR, clampX: [x0, x1] });

      // the cap half: its own 180 degrees of the line bore, topped by the machined
      // row the cam cover bolts onto
      add(`cap-${bank}-${valve}-${bx}`, mergeGeometries([
        ...bands(-90, 90),
        boxInBank(bank, CAP_TOP - 0.95, CAP_TOP, O - 2.75, O + 2.75, x0, x1, 0.2),
      ].map(forMerge), false), rib, 'cap',
        { bx, valve, boreR: ST.tunnelR, psi: [-90, 90], clampR: ST.clampFaceR, clampX: [x0, x1], boltOn: true });

      for (const s of [1, -1])
        for (const crown of [true, false])
          add(`tab-${bank}-${valve}-${bx}-${crown ? 'cap' : 'cradle'}-${s > 0 ? 'o' : 'i'}`,
            tabPad(bank, line, bx, s, crown), rib, 'tab',
            { bx, valve, half: crown ? 'cap' : 'cradle', boltOn: crown, boltOutRel: s * ST.boltOutRel });

      // the shell: a replaceable half shell pressed into each half of the tunnel.
      // Its outside face IS the line bore, its inside face the journal plus the
      // published oil film, and it ends inside the bore at the axial shoulder. Each
      // half is bored full bearing width at its two end bands; the middle band
      // (ST.bandHalf) carries the oil way, and because there is no boolean geometry
      // here the way is built from three radial cuts - the centre one machined with the
      // published oil-hole drilling ALONG its own extrusion direction, so the oil way is
      // a drilled hole and not a notch that cuts the shell in half. Cut corners are
      // compensated to land on the line bore radius. The azimuth is this cam line's own:
      // src/engine/bearings.js camOilAz() derives it from where SPEC.oil lands the cam
      // riser on the bore, so the two cam lines of a bank are drilled on their own side.
      const mid = ST.bandHalf; // 0.55: half the drilled band along the cam axis
      const endIn = CAM.bearingHalf - mid; // 0.55: an end band runs from the shell edge to the drilled band
      const cutDeg = 5; // azimuth half width of one radial cut; neighbours overlap
      const rMid = (ST.shellIdR + ST.tunnelR) / 2;
      const rFace = Math.sqrt(ST.tunnelR ** 2 - (Math.sin(cutDeg * DEG) * rMid) ** 2);
      for (const [crown, psi0, psi1] of [[true, -90, 90], [false, 90, 270]]) {
        const half = crown ? 'cap' : 'cradle';
        const az = camOilAz(O)[half];
        add(`shell-${bank}-${valve}-${bx}-${half}`, mergeGeometries([
          halfRing(bank, line, ST.shellIdR, ST.tunnelR, psi0, psi1, bx - CAM.bearingHalf, bx - endIn),
          halfRing(bank, line, ST.shellIdR, ST.tunnelR, psi0, psi1, bx + endIn, bx + CAM.bearingHalf),
          halfRing(bank, line, ST.shellIdR, ST.tunnelR, psi0, az - (ST.oilBandDeg - 1), bx - mid, bx + mid),
          halfRing(bank, line, ST.shellIdR, ST.tunnelR, az + (ST.oilBandDeg - 1), psi1, bx - mid, bx + mid),
          radialFacet(bank, line, bx, az, cutDeg, mid, ST.shellIdR, rFace, true),
          radialFacet(bank, line, bx, az - 8, cutDeg, mid, ST.shellIdR, rFace, false),
          radialFacet(bank, line, bx, az + 8, cutDeg, mid, ST.shellIdR, rFace, false),
        ].map(forMerge), false), materials.bearingShell, 'shell',
        { bx, valve, half, boltOn: crown, oilAz: camOilAz(O) });
      }
    }

    // 5. cam girder bridges tie adjacent bearing columns together at the cap
    //    row - the only belt high enough to clear the 1.75 journal, so it is
    //    kept strictly inside the lobe-free x window around each interior joint
    //    (test/heads.test.mjs proves no bridge box touches a lobe box).
    const bridgeHalf = B.pitch / 2 - H.camLobeWidth / 2 - 0.55;
    for (const [i, j] of STATION_JOINTS_X.entries()) {
      const s = Math.sign(O);
      add(`bridge-${bank}-${valve}-${i}`, boxInBank(bank, CAP_TOP - 0.95, CAP_TOP,
        O + s * 1.2, O + s * 2.4, j - bridgeHalf, j + bridgeHalf, 0.2), rib, 'bridge');
    }
  }

  // 6. valve-row hardware per cylinder: seat insert on the seat plane, guide,
  //    machined spring-seat floor exactly where the springs sit, spring tube,
  //    bucket bore collar. All coax with the timing.js valve axis. Every lathe
  //    profile is CLOSED by repeating its first point (parts.js convention) -
  //    an open profile would show as a hole in the bore under cutaway.
  const closed = (pairs) => [...pairs, pairs[0]];
  for (const cyl of SPEC.cylinders.filter((c) => c.bank === bank)) {
    for (const valve of valves) {
      // Hardened seat insert: a thin OD ring (its outboard edge must stay
      // inside the 5.1 bore tunnel where it droops below the deck) with a
      // pilot boss that presses into the guide bore.
      const seatOd = H.headDia[valve] / 2 + H.seatMargin;
      add(`seat-cyl${cyl.num}-${valve}`, latheValve(cyl, valve, closed([
        [1.05, 0], [seatOd, 0], [seatOd, 0.18], [1.6, 0.35], [1.6, 0.7], [1.05, 0.7],
      ])), valve === 'intake' ? materials.valveIntake : materials.valveExhaust, 'seatRing');

      add(`guide-cyl${cyl.num}-${valve}`, latheValve(cyl, valve, closed([
        [H.guideBoreR, 0.4], [1.05, 0.4], [1.05, 3.4], [H.guideBoreR, 3.4],
      ])), materials.bearingShell, 'guide');

      add(`springfloor-cyl${cyl.num}-${valve}`, latheValve(cyl, valve, closed([
        [1.05, H.guideLength - H.floorT], [H.bucketBoreR + H.floorWall, H.guideLength - H.floorT],
        [H.bucketBoreR + H.floorWall, H.guideLength], [1.05, H.guideLength],
      ])), rib, 'floor');

      add(`springtube-cyl${cyl.num}-${valve}`, latheValve(cyl, valve, closed([
        [1.9, H.guideLength], [2.2, H.guideLength], [2.2, 5.75], [1.9, 5.75],
      ])), rib, 'springtube');

      // the bore is machined straight through from the spring seat to above the
      // bucket skirt at full lift; this mesh is the wall the flange rides in
      add(`bucketbore-cyl${cyl.num}-${valve}`, latheValve(cyl, valve, closed([
        [H.bucketBoreR, 5.75], [H.bucketBoreR + H.collarWall, 5.75],
        [H.bucketBoreR + H.collarWall, 6.95], [H.bucketBoreR, 6.95],
      ])), rib, 'bucketbore',
      { boreR: H.bucketBoreR, boreS0: H.guideLength, boreS1: 9.25 });
    }

    // Plug boss (issue #119): the iron this cylinder's plug screws into. It stands
    // on the bore axis in the slot between the two valve towers, is bored along
    // that axis for the whole threaded reach, and its flange is cast into both
    // bucket-bore collars so the boss is fused head iron, not a loose sleeve.
    const bossTop = PLUG_BOSS_A; // 30.5 the plug's washer seals on
    const bossBottom = bossTop - P.thread.len; // 25.6 the threaded reach ends in the bore
    const flangeBottom = bossTop - P.boss.flangeLen; // 29.5 the counterbore floor
    const bossR = P.boreR + P.wallCasting;
    add(`plugboss-cyl${cyl.num}`, latheBank(bank, closed([
      [P.boreR, bossBottom], [bossR, bossBottom],
      [bossR, flangeBottom], [P.boss.flangeR, flangeBottom],
      [P.boss.flangeR, bossTop], [P.wellR, bossTop],
      [P.wellR, flangeBottom], [P.boreR, flangeBottom],
    ]), 40, B.stations[cyl.station]), rib, 'plugboss',
    { boreR: P.boreR, wellR: P.wellR, boreA0: bossBottom, wellA0: flangeBottom, boreA1: bossTop, num: cyl.num });
  }
  return head;
}

/** Bolt-on cam cover: plate + four walls, feet machined onto the bearing caps. */
function camCover(bank, valve, materials) {
  const cover = new THREE.Group();
  cover.name = `cam-cover-${bank}-${valve}`;
  const O = camAxisBank(bank, valve)[1];
  const put = (name, geometry) => cover.add(mesh(name, geometry, materials.castAluminumHead, 'cover'));
  const [x0, x1] = [-(EDGE - 0.5), EDGE - 0.5]; // walls stand in from the end faces

  put('plate', boxInBank(bank, COVER_CEIL, HEAD_TOP_A, O - 2.75, O + 2.75, -EDGE, EDGE, 0.3));
  put('wall-out', boxInBank(bank, CAP_TOP, COVER_CEIL, O + 2.05, O + 2.75, x0, x1, 0.2));
  put('wall-in', boxInBank(bank, CAP_TOP, COVER_CEIL, O - 2.75, O - 2.05, x0, x1, 0.2));
  put('wall-fore', boxInBank(bank, CAP_TOP, COVER_CEIL, O - 2.75, O + 2.75, x1, EDGE, 0.2));
  put('wall-aft', boxInBank(bank, CAP_TOP, COVER_CEIL, O - 2.75, O + 2.75, -EDGE, -x1, 0.2));
  cover.userData.ceilingA = COVER_CEIL;
  return cover;
}

export function createHeads(materials) {
  const group = new THREE.Group();
  group.name = 'heads';

  for (const bank of ['L', 'R']) {
    group.add(headCasting(bank, materials));

    // copper head gaskets: four compression rings standing on the block deck,
    // bore ID clear of the piston at TDC, OD under the deck rails. Each ring is
    // a solid of revolution about its own bore axis at the cylinder station.
    const gasket = new THREE.Group();
    gasket.name = `gasket-${bank}`;
    for (const st of B.stations) {
      const ring = latheBank(bank, [
        [H.gasketId, B.deckA], [H.gasketOd, B.deckA],
        [H.gasketOd, FACE], [H.gasketId, FACE],
      ], 48, st);
      gasket.add(mesh(`gasket-cyl-${bank}-${st}`, ring, materials.copperGasket, 'gasket'));
    }
    group.add(gasket);

    for (const valve of valves) group.add(camCover(bank, valve, materials));
  }

  const bolts = instancedBolts(
    headBoltSpecs(),
    boltGeometry(2 * H.deckBoltRadius, 1.0, 0.58, 2.9),
    materials.fastenerSteel,
    group
  );
  bolts.name = 'head-bolts';
  bolts.userData.kind = 'bolt';

  // one cap bolt each side of every cam bearing bore: 2 x 2 cam lines x 9 x 2 banks
  const capBolts = instancedBolts(
    camCapBoltSpecs(),
    boltGeometry(2 * ST.boltAcrossR, 0.7, ST.boltHoleR, ST.boltLen),
    materials.fastenerSteel,
    group
  );
  capBolts.name = 'cam-cap-bolts';
  capBolts.userData.kind = 'capbolt';

  group.updateMatrixWorld(true);
  return { group, update: () => {} };
}
