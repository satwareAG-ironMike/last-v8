// Valvetrain: four DOHC camshafts (machined lobes, 7 bearing journals, drive
// sprockets), 16 buckets with adjusting shims, 16 valves with retainers, 16
// valve springs. In the OHV variant the same file draws the one central cam and
// the 16 lifters that ride it in the block's lifter gallery. Static geometry is
// baked in the theta = 0 pose; update(theta) turns the cams at exactly half crank
// speed and poses buckets/valves/springs (DOHC) or lifters (OHV) from
// src/engine/timing.js and src/engine/ohv.js - the whole train is a closed
// kinematic chain cam -> bucket -> shim -> retainer -> spring -> fixed head seat,
// or cam -> lifter -> pushrod -> rocker -> valve.
// Pinned by test/valvetrain.test.mjs.
import * as THREE from 'three';
import { SPEC, DEG, bankOut, bankUp, signedAngle } from '../engine/spec.js';
import {
  lobeProfileRadius, lobeIndexAngle, valveLift, valveAxisDir, valveAxisPoint,
  valveSeatPoint, camAxisPoint,
} from '../engine/timing.js';
import { latheX } from './parts.js';
import { extrude, alignX, alignYTo, chainSprocketGeometry, springGeometry, cylinderBetween, mergeGeometries, pipe, circleHole } from './primitives.js';
import { chainLayout, gapCutR, tipRadius } from '../engine/drive.js';
import { ohvPushrods, variantEntry, camGroupNames, ohvLifters, ohvRockerLayout } from '../engine/layout.js';
import { ohvCamAxis, ohvCamLayout, ohvCamLiftCm, ohvLift, ohvLeverAngle, ohvValveLift, ohvValvePoint, TURNED_SEGMENTS } from '../engine/ohv.js';

const H = SPEC.head;
const V = SPEC.valves;
const CAM = SPEC.cam;
const CH = SPEC.chain;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0); // the OHV rocker shafts and cam turn about world x
const valves = ['intake', 'exhaust'];

/** Closed solid cylinder about the local X axis (the cam axis). */
const solidX = (r, x0, x1) => [[r, x0], [r, x1], [0, x1], [0, x0], [r, x0]];

/**
 * Disc centred on the local origin, axis along local +Z. Every follower part
 * keeps its geometry centred and carries the offset in mesh.position, so a
 * part's world position IS its centroid (needed for inspection and measurement).
 */
const disc = (rTop, rBot, h, seg = 32) =>
  new THREE.CylinderGeometry(rTop, rBot, h, seg, 1).rotateX(Math.PI / 2);

/**
 * Cam lobe outline sampled straight from the machined profile: radius(azimuth)
 * = lobeProfileRadius(valve, signedAngle(azimuth - index)). Shape plane (u,v)
 * maps through alignX to (y,z) = (v,-u), so the baked nose sits at the index
 * azimuth in the cam group's own frame.
 */
function lobeShape(valve, idx, samples = 180, liftCm = SPEC.valves.maxLift) {
  const shape = new THREE.Shape();
  // Sampling runs forward FROM the nose, so vertex 0 is the machined nose tip:
  // the outline's max-radius vertex lands exactly on the index azimuth.
  const step = 360 / samples;
  for (let i = 0; i < samples; i++) {
    const alpha = i * step;
    const az = idx + alpha;
    const r = lobeProfileRadius(valve, signedAngle(alpha), liftCm);
    const u = -r * Math.cos(az * DEG);
    const v = r * Math.sin(az * DEG);
    if (i === 0) shape.moveTo(u, v);
    else shape.lineTo(u, v);
  }
  shape.closePath();
  return shape;
}

/** Lobe solid baked in cam-group local coords, centred on its crank station. */
function lobeSolid(cyl, valve) {
  // bevel: 0 - the drawn lobe IS the machined profile, edge for edge. A bevelled
  // extrude offsets the outline as well as the extrusion ends: with 0.12 here the
  // chamfered nose measured 3.2210 cm against the 3.1000 cm the law machines, so
  // the drawn lobe stood 0.1210 cm past the face plane of all 16 buckets
  // (test/valvetrain.test.mjs A1-G1, GATES A1-G1). A cam lobe is ground, not
  // chamfered, so the profile keeps its full width and gets no bevel.
  const g = extrude(lobeShape(valve, lobeIndexAngle(cyl, valve)), H.camLobeWidth, { bevel: 0 });
  alignX(g);
  // same bbox-recentre discipline as the crank webs: land the measured centre on the station
  g.computeBoundingBox();
  const measured = (g.boundingBox.min.x + g.boundingBox.max.x) / 2;
  g.translate(SPEC.block.stations[cyl.station] - measured, 0, 0);
  return g;
}

function buildCam(bank, valve, bandX, materials) {
  const name = `cam-${bank}-${valve}`;
  const cam = new THREE.Group();
  cam.name = name;
  const ref = SPEC.cylinders.find((c) => c.bank === bank); // every station shares the cam axis y/z
  const cap = camAxisPoint(ref, valve);
  cam.position.set(0, cap.y, cap.z);

  const put = (partName, geo, mat, part) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = partName;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.part = part;
    cam.add(m);
    return m;
  };

  // A1-G7 (issue #8 addendum item 4): the ground journal this cam runs on is the
  // camshaft itself - SPEC.head.camJournalRadius (1.75) continuous from the aft
  // bearing through every sprocket band. It used to carry a turned collar at
  // SPEC.cam.bearingR (2.05) at each of the 7 stations; 2.05 is the LINE BORE the
  // head machines for a 0.26 cm bearing shell, so a collar at 2.05 filled the
  // tunnel, pressed into the 1.79 cm shell bore and left no 0.04 cm oil film -
  // measured against the drawn shells it stood 0.0000 cm from the bearing.
  put(`camshaft-${bank}-${valve}`, latheX(solidX(H.camJournalRadius, CAM.journalAft, CAM.journalFore), 40), materials.camShaft, 'camshaft');

  for (const cyl of SPEC.cylinders.filter((c) => c.bank === bank)) {
    const idx = lobeIndexAngle(cyl, valve);
    const lobe = put(`lobe-cyl${cyl.num}-${valve}`, lobeSolid(cyl, valve), materials.camLobe, 'cam lobe');
    lobe.userData.cyl = cyl.num;
    lobe.userData.noseDir = new THREE.Vector3(0, Math.sin(idx * DEG), Math.cos(idx * DEG));
  }

  // 36-tooth cam sprocket: bored 1.75 so the continuous camshaft journal runs
  // straight through it, 0.13 cm thick sitting in the middle of its own
  // 0.3 cm chain band, and its gap lattice clocked to the chain it actually
  // rides (src/engine/drive.js) - not a decorative gear on the cam end.
  const spK = CAM.sprocket;
  const lay = chainLayout(bank, valve);
  const spGeo = chainSprocketGeometry(spK.teeth, spK.pitchR, tipRadius(spK.pitchR), gapCutR(),
    CH.toothW, spK.bore, lay.phase.cam);
  const sp = put(`cam-sprocket-${bank}-${valve}`, spGeo, materials.chainSteel, 'cam drive sprocket');
  sp.position.x = bandX + spK.width / 2;
  sp.userData.chain = `cam-chain-${bank}-${valve}`;
  return cam;
}

function buildBucket(cyl, valve, materials) {
  const g = new THREE.Group();
  g.name = `bucket-cyl${cyl.num}-${valve}`;
  const put = (partName, geo, mat, part, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = partName;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.part = part;
    m.userData.cyl = cyl.num;
    m.position.z = z;
    g.add(m);
    return m;
  };
  put(`${g.name}-cup`, disc(H.bucketRadius, H.bucketRadius * 0.98, H.bucketHeight), materials.bucket, 'bucket lifter', 0);
  put(`${g.name}-flange`, disc(H.bucketFlangeRadius, H.bucketFlangeRadius, 0.4), materials.bucket, 'bucket guide lip', -H.bucketHeight / 2 + 0.2);
  // adjusting shim: top face bonded to the bucket floor, bottom face on the retainer
  put(`${g.name}-shim`, disc(H.shimRadius, H.shimRadius, H.shim), materials.camLobe, 'valve shim', -(H.bucketHeight / 2 + H.shim / 2));
  return g;
}

function buildValve(cyl, valve, materials) {
  const g = new THREE.Group();
  g.name = `valve-cyl${cyl.num}-${valve}`;
  const mat = valve === 'intake' ? materials.valveIntake : materials.valveExhaust;
  const headR = H.headDia[valve] / 2;
  const put = (partName, geo, m, part, z) => {
    const x = new THREE.Mesh(geo, m);
    x.name = partName;
    x.castShadow = true;
    x.receiveShadow = true;
    x.userData.part = part;
    x.userData.cyl = cyl.num;
    x.position.z = z;
    g.add(x);
    return x;
  };
  // head disc: top face at the group origin (the seat plane), wider toward the chamber
  put(`${g.name}-head`, disc(headR * 0.94, headR, H.headThickness, 30), mat, 'valve head', -H.headThickness / 2);
  put(`${g.name}-stem`, disc(H.stemRadius, H.stemRadius, H.stemToTip, 18), mat, 'valve stem', H.stemToTip / 2);
  // retainer: top face on the valve tip plane, underside is the moving spring seat
  put(`${g.name}-retainer`, disc(H.retainerRadius, H.retainerRadius * H.retainerFlare, H.retainerGap, 24), materials.springSteel, 'valve retainer', H.stemToTip - H.retainerGap / 2);
  return g;
}

/**
 * Build the whole valvetrain. Returns { group, update(theta), cams }.
 * Cam group rotation.x = (theta / 2) rad: a baked nose at index azimuth maps
 * to index - theta/2 = lobeAzimuth(), because camAzimuth = sense * theta/2
 * and SPEC.crank.sense = -1 (same turning direction as the crank, half speed).
 */
/**
 * Slice 8C-1 (issue #8 item 2 + item 4, GATES P1-G7 / A1-G7): the one central
 * 16-lobe cam the OHV variant turns in its own casting. The five journal stubs
 * are the turned diameters the front-insert rings of src/render/block.js ride on
 * the published oil film; the 16 lobes are the same machined profile the DOHC
 * cams are ground from, at this variant's own lobe width and phased onto its own
 * lifter axis (src/engine/ohv.js); the necks join them at the ground base circle.
 * No follower hardware here: the 16 lifters that ride this cam are drawn beside
 * it by buildOhvLifters below, in the bores slice 8C-3a machined; the pushrods,
 * rockers and rocker covers stay undrawn until their host iron is cast, which is
 * what SPEC.variants.ohv.drawn still says. The rings are journalled by their
 * press fit and by the two faces of the tunnel, not by cam collars (issue #23).
 */
function buildOhvCam(name, materials) {
  const plan = ohvCamLayout();
  const cam = new THREE.Group();
  cam.name = name;
  cam.position.set(0, plan.axis.y, plan.axis.z);
  const put = (partName, geo, mat, part) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = partName;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.part = part;
    cam.add(m);
    return m;
  };
  // The journals and necks are turned at the same 48 segments the rings they ride
  // in are bored at (src/render/block.js section 2b), so the pair is a concentric
  // matched polygon: the published 0.0400 cm oil film is what a measurement off
  // the drawn surfaces reads. Turned at 40 against a 48-step bore, the facet
  // phases differ and the film measures 0.0335 - 0.0065 cm of the running
  // clearance eaten by machining resolution instead of by the design.
  for (const j of plan.journals) put(j.name, latheX(solidX(j.r, j.x0, j.x1), TURNED_SEGMENTS), materials.camShaft, 'cam journal');
  for (const n of plan.necks) put(n.name, latheX(solidX(n.r, n.x0, n.x1), TURNED_SEGMENTS), materials.camShaft, 'cam neck');
  for (const l of plan.lobes) {
    // bevel: 0 for the same reason the DOHC lobes have none: a chamfered extrude
    // puts the drawn nose past the machined face plane (A1-G1). A cam is ground.
    // The contour step is the one ohvCamLayout derives against this tunnel's own
    // turned-bore facet error, so the drawn outline is no coarser than the bore.
    const g = extrude(lobeShape(l.valve, l.index, plan.profileSamples, ohvCamLiftCm()), plan.lobeWidthCm, { bevel: 0 });
    alignX(g);
    g.computeBoundingBox();
    const measured = (g.boundingBox.min.x + g.boundingBox.max.x) / 2;
    g.translate(l.centre - measured, 0, 0);
    const m = put(l.name, g, materials.camLobe, 'cam lobe');
    m.userData.cyl = l.cyl.num;
    m.userData.noseDir = new THREE.Vector3(0, Math.sin(l.index * DEG), Math.cos(l.index * DEG));
  }
  return cam;
}

/**
 * Slice 8C-3b (issue #16 option B, GATES A1-G6 / P1-G7): the 16 lifters the OHV
 * block's lifter gallery bores. Each one is a flat-tappet body standing on its
 * own bore axis - the axis ohvLifterGallery() derives as the line through the
 * cam axis parallel to that cylinder's own bore - with its cam-side face a PLANE
 * across that axis at the distance the lobe's tangent plane publishes, so the
 * face is never cut by the profile it rides. The body radius is the bore less
 * the published oil film, the length is the station where a body that wide stops
 * on the room the crank-side swings are owed, and the travel is the ground base
 * circle to the swept outline. src/engine/layout.js ohvLifters() publishes every
 * one of those numbers; nothing is typed here.
 */
function buildOhvLifters(materials) {
  const F = ohvLifters();
  const axis = ohvCamAxis();
  const out = [];
  for (const f of F.lifters) {
    const d = new THREE.Vector3().fromArray(bankUp(f.bank));
    // Issue #108: the contact face is a rectangular SHOE, not the bore-cut circle.
    // Its long half (f.faceAcrossHalfCm) lies across the walk direction - in the
    // face plane, perpendicular to both the bore axis and the cam axis; with this
    // quaternion (a rotation about X that carries Z onto d) that is the mesh's own
    // local Y. The short half stays the follower radius the bore machines for, and
    // the shoe occupies the bottom f.shoeHeightCm of the body, so the face stays at
    // the contact distance, the body top the pushrod rides stays where slice 8L-a
    // published it, and the shoe never enters the guide (faceMax + shoeHeight +
    // oilFilm == guideFrom, src/engine/layout.js).
    const shoeH = f.shoeHeightCm;
    const body = disc(f.radius, f.radius, f.length - shoeH, 32);
    body.translate(0, 0, shoeH / 2);
    const shoe = new THREE.BoxGeometry(2 * f.faceXHalfCm, 2 * f.faceAcrossHalfCm, shoeH, 2, 4, 1);
    shoe.translate(0, 0, -f.length / 2 + shoeH / 2);
    const mesh = new THREE.Mesh(mergeGeometries([body, shoe], false), materials.bucket);
    mesh.name = f.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.part = 'lifter';
    mesh.userData.cyl = f.cyl;
    mesh.quaternion.setFromUnitVectors(Z_AXIS, d);
    // centred geometry: the mesh position IS the body's centroid, so the pose
    // law can read the lift straight off it
    const zero = new THREE.Vector3(f.x, axis.y, axis.z).addScaledVector(d, F.baseRadius + f.length / 2);
    mesh.position.copy(zero);
    out.push({ mesh, d, zero, cyl: SPEC.cylinders.find((c) => c.num === f.cyl), valve: f.valve });
  }
  return out;
}

/**
 * Slice 8L-a (issue #46): the 16 pushrods this variant's valvetrain stands on. Each
 * one is a straight solid on the published line ohvPushrods() derives - coax with
 * its own lifter bore, from the top of the lifter body it pushes on at zero lift to
 * the pad under the rocker shaft plane its rocker presses on. Nothing is typed here:
 * the radius is SPEC.variants.ohv.pushrod.rodRadius, the ends are the published
 * from/to, the pose law moves each rod along its own axis by exactly the lift its
 * lobe gives its lifter, which is the only way a pushrod moves.
 */
function buildOhvPushrods(materials) {
  const R = ohvPushrods();
  const axis = ohvCamAxis();
  const out = [];
  for (const r of R.rods) {
    const d = new THREE.Vector3().fromArray(bankUp(r.bank));
    const mesh = new THREE.Mesh(disc(R.rodRadius, R.rodRadius, r.length, 24), materials.rodSteel);
    mesh.name = `pushrod-cyl${r.cyl}-${r.valve}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.part = 'pushrod';
    mesh.userData.cyl = r.cyl;
    mesh.quaternion.setFromUnitVectors(Z_AXIS, d);
    // The rod axis is the lifter bore axis: the cam axis point at this cylinder's
    // station, walked along the bank's own up direction to the rod's midpoint.
    const zero = new THREE.Vector3(r.x, axis.y, axis.z)
      .addScaledVector(d, (r.from + r.to) / 2 - r.axisAlong);
    mesh.position.copy(zero);
    out.push({ mesh, d, zero, cyl: SPEC.cylinders.find((c) => c.num === r.cyl), valve: r.valve });
  }
  return out;
}

/**
 * Slice 8J (issue #51 option A, GATES P1-G6 / P1-G7): the 16 valves and 16
 * springs the OHV head seats. The head casting is shared by both builds - it
 * already machines the 16 seats, the 16 guides and the 16 spring floors
 * test/heads.test.mjs gates - so the valve row is the same metal the DOHC row is:
 * same seat, same axis, same stem, same disc, same retainer. What differs is the
 * follower: no bucket and no shim stand on this tip, and the lift comes from the
 * lifter's contact law through the published lever (src/engine/ohv.js
 * ohvValveLift), not from a cam face. The spring keeps the fixed seat the head
 * machines at guideLength and the moving seat under the retainer, and it is
 * compressed by the same lever law.
 */
function buildOhvValves(materials) {
  const mounted = H.stemToTip - H.retainerGap - H.guideLength; // installed spring length at zero lift
  const out = [];
  for (const cyl of SPEC.cylinders) {
    for (const valve of valves) {
      const valveG = buildValve(cyl, valve, materials);
      const spring = new THREE.Mesh(springGeometry(V.springRadius, mounted, V.springCoils, V.springWireRadius), materials.springSteel);
      spring.name = `spring-cyl${cyl.num}-${valve}`;
      spring.castShadow = true;
      spring.receiveShadow = true;
      spring.userData.part = 'valve spring';
      spring.userData.cyl = cyl.num;
      const seatPt = valveSeatPoint(cyl, valve);
      const d = new THREE.Vector3().fromArray(valveAxisDir(cyl, valve));
      const quat = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, d);
      valveG.quaternion.copy(quat);
      spring.quaternion.copy(alignYTo(d));
      const seat = new THREE.Vector3(seatPt.x, seatPt.y, seatPt.z);
      out.push({
        cyl, valve, valveG, spring, mounted,
        seat,
        d,
        anchor: seat.clone().addScaledVector(d, H.guideLength), // fixed spring seat in the head
      });
    }
  }
  return out;
}

/**
 * Rocker shafts (slice 8M-d, issue #69): the four turned journals the OHV rocker train
 * rides, one per line per bank, machined at SPEC.variants.ohv.rocker.shaftR inside the ten
 * line-bored tunnels slice 8M-c cast (`shaft-boss-*`). The whole band comes off
 * ohvRockerLayout().shafts - journals at the stations the head cast a land at, ends flush
 * with the outermost lands - so the drawn shaft and the bore it turns in are machined
 * against one published number.
 *
 * The sizing is measured, not chosen (tmp/8md-shaft4.mjs -> tmp/v8-8md-shaft4.out,
 * output-sha256 f85e5e247404f812fb7460e7d00247887e7f3e0ce9b8d52945a0a40edc335c49):
 *   - the drawn bore face stands at exactly ohvRockerLayout().shaftBoreR in all four
 *     bands (11232 / 11160 / 11169 / 11151 vertices on that circle), so a turned shaft at
 *     ohvRockerLayout().shaftR runs on the published 0.0300 cm
 *     SPEC.variants.ohv.rocker.shaftClear: the published stack IS the bearing interface.
 *     That record read the pair as 0.4500 bored to 0.4800; issue #74 raised the published
 *     journal to 0.5000 (bore 0.5300) on the deflection law src/engine/stiffness.js
 *     publishes, and this file follows it because it reads both radii from the layout.
 *   - lining the same bore with a shell at the published cam bearing stack
 *     (SPEC.cam.bearing.shellWall 0.2600 + oilFilm 0.0400) would leave a 0.1800 cm journal,
 *     39.06 times less stiff, so this bore has no bushing in it;
 *   - a way at SPEC.oil.feedDrillR 0.1000 bored along the shaft leaves 0.3500 cm of wall
 *     past the published 0.3000 cm SPEC.variants.ohv.rocker.castWall and costs 0.24 % of the
 *     section's second moment, so the feeding is drawn inside the bearing here. Issue #75
 *     owns the supply route that connects these four bores to the pump and the lifter
 *     gallery (SPEC.oil.pending names the lifter gallery feed on #16); a way with no supply
 *     is a pocket, and this file says so rather than inventing a route.
 * Issue #74 owns the question the same measurement raised: at the load the drawn spring
 * gives a rocker at maxLift, this published section droops 1.67x its own running clearance.
 *
 * The name is `shaft-<bank>-<valve>`, not `rocker-shaft-*`: SPEC.variants.ohv.pendingHardware
 * still names the family "rockers" owed, and test/ohv-cam.test.mjs, test/ohv-valve.test.mjs
 * and the test/screenshots.mjs census all refuse a drawn name that claims an owed family.
 * The shaft is the bearing the rockers will ride, not one of them. Like every other drilling
 * in this engine the feeding is drawn as the volume that stands in it (materials.oilFilm), and
 * like a gallery or a liner it carries no teardown rule: it travels with the assembly it is
 * part of (test/variant.test.mjs measures which families a teardown moves).
 */
function buildOhvRockerShafts(materials) {
  const L = ohvRockerLayout();
  const K = SPEC.variants.ohv.rocker;
  // psi in the bank frame: 0 crown-ward, 180 deck-ward (the SPEC.cam.bearing.oilAz
  // convention). The iron of every boot is on the deck-ward side of its shaft line - the
  // casting stands on ohvRockerLayout().castingTopA below the bore - so each journal is fed
  // from there, the cradle side SPEC.cam.bearing.oilAz.cradle [150, 210] drills at.
  const SUPPLY_PSI = (SPEC.cam.bearing.oilAz.cradle[0] + SPEC.cam.bearing.oilAz.cradle[1]) / 2;
  const facets = (r) => (r >= SPEC.oil.galleryR / 2 ? 16 : 12); // src/render/oil.js's own rule
  const built = [];
  for (const s of L.shafts) {
    const up = new THREE.Vector3().fromArray(bankUp(s.bank));
    const out = new THREE.Vector3().fromArray(bankOut(s.bank));
    const centre = (x) => new THREE.Vector3(x, 0, 0).addScaledVector(up, s.along).addScaledVector(out, s.pivotOut);
    const radial = (psiDeg) => up.clone().multiplyScalar(Math.cos(psiDeg * DEG)).addScaledVector(out, Math.sin(psiDeg * DEG));

    // The bank's up and out directions both lie in the plane across the crank axis
    // (spec.js polarDir returns x = 0), so a lathe about world X turns in exactly the
    // (along, out) plane the bore was bored in - the same turned 48 segments the OHV cam's
    // journals and the tunnel bores they ride in are machined at (src/engine/ohv.js).
    // The turned wall has to carry a vertex column at every station the bearing laws read:
    // a lathe with rings only at its two ends (what solidX alone gives) leaves a 10.1000 cm
    // free span and a 0.9000 cm journal land with no surface vertices at all, which is the
    // empty-space read src/render/primitives.js cylinderBetween warns about. The stations are
    // the two ends plus each land's own edges and centre - the machined datum the head bores.
    const stations = new Set([s.x0, s.x1]);
    for (const jx of s.journals) {
      stations.add(jx - K.supportHalfWidth);
      stations.add(jx);
      stations.add(jx + K.supportHalfWidth);
    }
    const sorted = [...stations].sort((p, q) => p - q);
    const xs = sorted.filter((x, i) => i === 0 || x - sorted[i - 1] > 1e-6);
    const body = latheX([...xs.map((x) => [s.r, x]), ...xs.slice().reverse().map((x) => [0, x]), [s.r, s.x0]], TURNED_SEGMENTS);
    const at = centre(0);
    body.translate(at.x, at.y, at.z);
    const shaft = new THREE.Mesh(body, materials.camShaft);
    shaft.name = `shaft-${s.bank}-${s.valve}`;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    shaft.userData.part = 'rocker shaft';
    shaft.userData.bank = s.bank;
    shaft.userData.valve = s.valve;
    shaft.userData.boreR = s.boreR;
    shaft.userData.journals = s.journals;

    // The internal feeding and its outlets, one merged mesh: a drilling is one continuous
    // way, and every leg is an open tube because a drilling has no caps - the same read
    // src/render/oil.js draws every other way in this engine with. A cap disc standing
    // coplanar with the shaft end face the way opens through would z-fight that face.
    const legs = [cylinderBetween(centre(s.x0), centre(s.x1), s.oilR, facets(s.oilR), true).toNonIndexed()];
    for (const jx of s.journals) {
      const d = radial(SUPPLY_PSI);
      legs.push(cylinderBetween(
        centre(jx).addScaledVector(d, s.oilR), // starts at the way it feeds from
        centre(jx).addScaledVector(d, s.r), // opens at the journal surface, in the oil film
        s.oilR, facets(s.oilR), true,
      ).toNonIndexed());
    }
    const oil = new THREE.Mesh(mergeGeometries(legs, false), materials.oilFilm);
    oil.name = `shaft-${s.bank}-${s.valve}-oil`;
    oil.userData.part = 'rocker shaft oil way';
    oil.userData.bank = s.bank;
    oil.userData.valve = s.valve;
    oil.userData.drillR = s.oilR;
    oil.userData.outlets = s.journals.length;
    built.push({ shaft, oil, row: s });
  }
  return built;
}

/**
 * Slice 8M-e (issue #16): the 16 rocker levers that ride the four shafts slice 8M-d
 * turned. One lever per valve, nothing typed: the hub is an annulus bored
 * ohvRockerLayout().shaftBoreR for the journal it rides and machined out to that bore plus
 * SPEC.variants.ohv.rocker.castWall, as wide as the two bearing lands it sits between; the
 * valve arm follows the arm route ohvRockerLayout() derives for this cylinder (straight where
 * it clears the plug, the shorter tangent arc around SPEC.variants.ohv.rocker.plugKeep where it
 * would cut the plug - the intake row crosses its own cylinder's plug at 0.3310 cm left bank /
 * 0.9761 cm right bank, tmp/8me-elbow.mjs), starting where that route crosses armRootR and
 * joined to the hub face by a radial stub; the pushrod arm runs from the same ray on the hub
 * face down onto the pad top ohvPushrods() publishes for this cylinder's rod. Both arms are
 * round bars of armHalfWidth, which is the section the clearance laws measure a rocker with,
 * and the valve arm is drawn along the published polyline exactly (pipe tension 0).
 *
 * The lever turns about its own shaft line: the angle is the lift its own lobe gives its own
 * lifter over this row's published pushrod arm, and the SIGN comes from the geometry - the
 * turn that carries this lever's valve tip down its own valve axis. A typed sign put one
 * bank's swing the wrong way by 2.1973 cm (tmp/8me-arm.mjs).
 */
function buildOhvRockers(materials) {
  const L = ohvRockerLayout();
  const P = ohvPushrods();
  const K = SPEC.variants.ohv.rocker;
  const hubR = L.shaftBoreR + K.castWall;
  const hubW = 2 * K.supportHalfWidth; // as wide as the journal land it rides
  const built = [];
  for (const s of L.shafts) {
    const up = new THREE.Vector3().fromArray(bankUp(s.bank));
    const out = new THREE.Vector3().fromArray(bankOut(s.bank));
    const at = (x, along, o) => new THREE.Vector3(x, 0, 0).addScaledVector(up, along).addScaledVector(out, o);
    for (const rk of L.sides[s.valve].rockers.filter((r) => r.bank === s.bank)) {
      const hub = at(rk.x, s.along, s.pivotOut);
      const shape = new THREE.Shape();
      shape.absarc(0, 0, hubR, 0, Math.PI * 2, false);
      shape.holes.push(circleHole(0, 0, s.boreR));
      // extrude() is indexed, TubeGeometry is indexed, and mergeGeometries refuses a
      // mixed set (it returns null and the Mesh then dies on a null geometry) - so every
      // part of this one merged lever is converted to the same non-indexed form first,
      // exactly like src/render/heads.js forMerge does for the machined head solids.
      const forMerge = (g) => (g.index ? g.toNonIndexed() : g);
      const hubGeo = forMerge(alignX(extrude(shape, hubW, { bevel: 0, curveSegments: 24 })));
      hubGeo.translate(hub.x, hub.y, hub.z);

      // Both arms are rooted on one published circle: the arm root radius ohvRockerLayout()
      // trims the route to, measured about this shaft line. Two facts fix that circle. An arm's
      // bar is armHalfWidth across, so a centreline starting ON the shaft line carries iron
      // inside the bore the journal turns in (tmp/8me-diag.mjs), and that journal is what has
      // to turn there. And a bar whose axis leaves the line at radius armRootR keeps its iron
      // at armRootR - armHalfWidth = shaftBoreR at the deepest and never inside it, whatever
      // direction the arm then runs -
      // the perpendicular section of a bar of radius armHalfWidth reaches at most armHalfWidth
      // back toward the line, and armRootR is exactly the radius that pays for it. So each arm's
      // centreline starts at armRootR on the in-plane ray out to its own end point, at this
      // hub's own x, and the bar from there is what joins it to the hub: its inner section
      // stands inside the hub's own wall band (shaftBoreR..hubR) and fuses with it, which is
      // how a cast lever is integral with its hub. tmp/8me-root.mjs -> tmp/v8-8me-root.out
      // (output-sha256 be1b36a49a7376a2f33171ab5e770bb78571c79d97435245dda70b56397ba851)
      // measured the drawn iron of all 16 levers: at the bore face - armRootR less
      // armHalfWidth, 0.4800 cm at the shaft before issue #74 and 0.5300 cm at the published
      // one (tmp/v8-74-geom.out) - flush with the machined bore and never inside it, out to
      // 8.2962 cm (intake rows, tip side) and 2.1239 cm (exhaust rows).
      const armRoot = (pt) => {
        const ray = pt.clone().sub(hub);
        ray.x = 0; // the root circle is measured about the shaft line, and the line runs along x
        if (ray.lengthSq() < 1e-9) return hub.clone();
        return hub.clone().addScaledVector(ray.normalize(), rk.route.rootR);
      };
      const armPts = rk.route.arm.map((p) => at(p.x, p.along, p.out));
      const stub = forMerge(cylinderBetween(armRoot(armPts[0]), armPts[0], K.armHalfWidth, 24, false));
      // tension 0: the drawn arm has to BE the published route. A CatmullRom tension of 0.35
      // smooths the arc's tangents, and tmp/8me-dive.mjs measured a tube drawn that way standing
      // 0.9423 cm off a plug hex where the route it was given keeps 1.2731.
      const valveArm = forMerge(pipe(armPts, K.armHalfWidth, Math.max(48, armPts.length * 2), 12, false, 0));
      const rod = P.rods.find((r) => r.cyl === rk.cyl && r.valve === s.valve);
      const padEnd = at(rod.x, rod.to, rod.out);
      const padArm = forMerge(cylinderBetween(armRoot(padEnd), padEnd, K.armHalfWidth, 24, false));
      // A foot at each arm end: TubeGeometry is an open tube, so without a cap the arm's
      // end is a rim and the point it is supposed to press - this valve's tip on the valve
      // arm, the top end of this cylinder's drawn pushrod on the follower arm - would stand
      // armHalfWidth off the nearest drawn surface instead of being pressed by it. Each foot
      // is a short boss of the arm's own radius standing ON the follower's own axis - the
      // valve axis at the tip, this bore's bank axis at the pad - with its outer face exactly
      // at the contact point, so no iron of the foot reaches deck-ward of the plane the
      // follower is pressed at. That is what a rocker tip pad and a pushrod cup are.
      const FOOT = K.tipFoot; // published: SPEC.variants.ohv.rocker.tipFoot
      const foot = (to, axis) =>
        forMerge(cylinderBetween(to.clone().addScaledVector(axis, FOOT), to, K.armHalfWidth, 24, false));

      const C = SPEC.cylinders.find((k) => k.num === rk.cyl);
      const valveDir = new THREE.Vector3().fromArray(valveAxisDir(C, s.valve));
      const mesh = new THREE.Mesh(
        mergeGeometries([
          hubGeo, stub, valveArm, foot(armPts.at(-1), valveDir),
          padArm, foot(padEnd, up),
        ], false), materials.camShaft);
      mesh.name = `rocker-cyl${rk.cyl}-${s.valve}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.part = 'rocker lever';
      mesh.userData.cyl = rk.cyl;
      mesh.userData.bank = s.bank;
      mesh.userData.valve = s.valve;
      mesh.userData.armValve = L.sides[s.valve].armValve;
      mesh.userData.armPushrod = L.sides[s.valve].armPushrod;
      mesh.userData.hubBoreR = s.boreR;
      mesh.userData.hubR = hubR;
      // the annulus the laws isolate to measure the hub: its axial centre and half width,
      // both from the layout row and the published bearing land, not typed
      mesh.userData.hubX = rk.x;
      mesh.userData.hubHalfW = K.supportHalfWidth;
      mesh.userData.armRootR = rk.route.rootR;
      mesh.userData.route = rk.route.kind;
      mesh.userData.routeArcDeg = rk.route.arcDeg;

      // The derived swing sign: the turn about world x that moves this tip along -its axis.
      const dir = valveDir;
      const tip = armPts.at(-1);
      const off = tip.clone().sub(hub);
      // A turn of +theta about +x carries the tip with velocity (x x off); the lever has to
      // open its valve, so the sign is the one making that velocity point down the valve axis.
      const sgn = dir.dot(new THREE.Vector3(1, 0, 0).cross(off)) > 0 ? -1 : 1;
      built.push({
        mesh, hub, sgn, armPushrod: L.sides[s.valve].armPushrod,
        // the posed records in this file carry the cylinder OBJECT, because that is what
        // src/engine/ohv.js and src/engine/timing.js take (cyl.bank / cyl.num off it)
        cyl: C, valve: s.valve, bank: s.bank,
      });
    }
  }
  return built;
}

export function createValvetrain(materials, variantId = SPEC.build.variant) {
  const group = new THREE.Group();
  group.name = 'valvetrain';
  const entry = variantEntry(variantId);

  if (entry.centralCam) {
    const cam = buildOhvCam(camGroupNames(variantId)[0], materials);
    const lifters = buildOhvLifters(materials);
    const pushrods = buildOhvPushrods(materials);
    const valvesRow = buildOhvValves(materials);
    const rockers = buildOhvRockerShafts(materials);
    const levers = buildOhvRockers(materials);
    group.add(cam, ...lifters.map((l) => l.mesh), ...pushrods.map((p) => p.mesh),
      ...rockers.map((r) => r.shaft), ...rockers.map((r) => r.oil), ...levers.map((r) => r.mesh));
    for (const f of valvesRow) group.add(f.valveG, f.spring);
    // The same half-crank turn the DOHC cams get; the lobes' baked indices carry
    // this variant's lifter axes, src/engine/ohv.js publishes them. Each lifter
    // moves along its own bore axis by exactly the lift its lobe gives it, and
    // each valve moves along its own axis by that lift through the lever.
    const update = (theta) => {
      cam.rotation.x = (theta / CAM.halfSpeedRatio) * DEG;
      for (const l of lifters) l.mesh.position.copy(l.zero).addScaledVector(l.d, ohvLift(l.cyl, l.valve, theta));
      // a pushrod's lower end sits on the lifter it rides, so it travels with it
      for (const p of pushrods) p.mesh.position.copy(p.zero).addScaledVector(p.d, ohvLift(p.cyl, p.valve, theta));
      for (const f of valvesRow) {
        const p = ohvValvePoint(f.cyl, f.valve, 0, theta);
        const lift = ohvValveLift(f.cyl, f.valve, theta);
        f.valveG.position.set(p.x, p.y, p.z);
        const live = f.mounted - lift;
        f.spring.scale.set(1, live / f.mounted, 1);
        // the fixed seat: the coil's floor end stays on the machined floor at
        // guideLength and the compressed coil hangs half a live length above it,
        // so its retainer end lands on the retainer underside as the valve drops
        f.spring.position.copy(f.anchor).addScaledVector(f.d, live / 2);
      }
      // Slice 8M-e (issue #16): every lever turns about its own shaft line through its own
      // hub. Issue #79: the angle is the arc-exact drive angle ohvLeverKinematics solves -
      // the turn whose pad travel equals this lifter's lift - so the pad iron stands on the
      // pushrod at every pose, and the same turn carries the tip the published valve lift
      // (src/engine/ohv.js ohvValveLift). The old linear angle lift/armPushrod left the pad
      // 0.073918 cm and the tip 0.189379 cm off their contacts at the exhaust's full lift.
      // The pose is a rotation about a line that is not the mesh's own origin, so the
      // position takes the compensating step (p - q*p) the shaft's oil legs are baked with.
      for (const lv of levers) {
        const q = new THREE.Quaternion().setFromAxisAngle(X_AXIS, lv.sgn * ohvLeverAngle(lv.cyl, lv.valve, theta));
        lv.mesh.quaternion.copy(q);
        lv.mesh.position.copy(lv.hub).addScaledVector(lv.hub.clone().applyQuaternion(q), -1);
      }
    };
    update(0);
    group.userData.family = 'valvetrain';
    return {
      group, update, cams: [cam],
      lifters: lifters.map((l) => l.mesh),
      pushrods: pushrods.map((p) => p.mesh),
      shafts: rockers.map((r) => r.shaft),
      shaftOil: rockers.map((r) => r.oil),
      valves: valvesRow.map((f) => f.valveG),
      springs: valvesRow.map((f) => f.spring),
      rockers: levers.map((l) => l.mesh),
    };
  }

  const cams = [];
  const order = [
    ['L', 'intake', CAM.sprocket.bands[0]],
    ['L', 'exhaust', CAM.sprocket.bands[1]],
    ['R', 'intake', CAM.sprocket.bands[2]],
    ['R', 'exhaust', CAM.sprocket.bands[3]],
  ];
  for (const [bank, valve, bandX] of order) {
    const cam = buildCam(bank, valve, bandX, materials);
    group.add(cam);
    cams.push(cam);
  }

  const mounted = H.stemToTip - H.retainerGap - H.guideLength; // installed spring length at zero lift
  const followers = [];
  for (const cyl of SPEC.cylinders) {
    for (const valve of valves) {
      const bucket = buildBucket(cyl, valve, materials);
      const valveG = buildValve(cyl, valve, materials);
      const spring = new THREE.Mesh(springGeometry(V.springRadius, mounted, V.springCoils, V.springWireRadius), materials.springSteel);
      spring.name = `spring-cyl${cyl.num}-${valve}`;
      spring.castShadow = true;
      spring.receiveShadow = true;
      spring.userData.part = 'valve spring';
      spring.userData.cyl = cyl.num;
      group.add(bucket, valveG, spring);

      const capPt = camAxisPoint(cyl, valve);
      const seatPt = valveSeatPoint(cyl, valve);
      const d = new THREE.Vector3().fromArray(valveAxisDir(cyl, valve));
      const quat = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, d);
      const qY = alignYTo(d);
      bucket.quaternion.copy(quat);
      valveG.quaternion.copy(quat);
      spring.quaternion.copy(qY);

      const seat = new THREE.Vector3(seatPt.x, seatPt.y, seatPt.z);
      followers.push({
        cyl,
        valve,
        bucket,
        valveG,
        spring,
        cap: new THREE.Vector3(capPt.x, capPt.y, capPt.z),
        seat,
        d,
        anchor: seat.clone().addScaledVector(d, H.guideLength), // fixed spring seat in the head
      });
    }
  }

  function update(theta) {
    for (const cam of cams) cam.rotation.x = (theta / CAM.halfSpeedRatio) * DEG;
    for (const f of followers) {
      const lift = valveLift(f.cyl, f.valve, theta);
      // valve: seat point translated down the axis by the live lift
      const p = valveAxisPoint(f.cyl, f.valve, 0, theta);
      f.valveG.position.set(p.x, p.y, p.z);
      // bucket top face rides the cam face at radius camBaseRadius + lift
      f.bucket.position.copy(f.cap).addScaledVector(f.d, -(H.camBaseRadius + H.bucketHeight / 2 + lift));
      // spring: fixed lower seat, retainer-side end compressed by the lift
      const live = mounted - lift;
      f.spring.scale.set(1, live / mounted, 1);
      f.spring.position.copy(f.anchor).addScaledVector(f.d, live / 2);
    }
  }
  update(0);

  group.userData.family = 'valvetrain';
  return { group, update, cams };
}
