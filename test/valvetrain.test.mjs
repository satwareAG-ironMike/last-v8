// Valvetrain renderer contract (written RED first).
// Four DOHC camshafts turn at exactly half crank speed; every lobe nose must
// physically point at its follower exactly when timing.js says lift peaks;
// the whole valve train is a closed kinematic chain: cam -> bucket -> shim ->
// valve tip -> spring -> fixed head seat, each link verified in world cm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { SPEC, bankOut, bankUp, camAxisStation, wrap360, signedAngle } from '../src/engine/spec.js';
import { bearingStack } from '../src/engine/bearings.js';
import { partLabel } from '../src/engine/view.js';
import { createHeads } from '../src/render/heads.js';
import { closestToShell, newShell, REACH, shellAdd } from './support/surface-clearance.mjs';
import {
  lobeProfileRadius, lobeIndexAngle, lobeAzimuth, followerAzimuth, camAzimuth,
  lobeContactLift, lobeHalfCamDeg,
  valveLift, valveAxisPoint, valveSeatPoint, valveAxisDir, camAxisPoint,
  eventMid, eventDuration, crankEvent, cycleAngle,
} from '../src/engine/timing.js';

const H = SPEC.head;
const V = SPEC.valves;
const DEG = Math.PI / 180;
const EPS = 1e-3;

const camGroupNames = ['cam-L-intake', 'cam-L-exhaust', 'cam-R-intake', 'cam-R-exhaust'];
const valves = ['intake', 'exhaust'];

async function buildValvetrain(variantId = SPEC.build.variant) {
  const { createValvetrain } = await import('../src/render/valvetrain.js');
  const mats = {};
  for (const n of ['camShaft', 'camLobe', 'bucket', 'springSteel', 'valveIntake', 'valveExhaust', 'fastenerDark', 'chainSteel'])
    mats[n] = new THREE.MeshStandardMaterial({ name: n });
  return createValvetrain(mats, variantId);
}

/** How many parts of one drawn group carry one follower word in their name or kind. */
function censusWords(group, word) {
  let hits = 0;
  group.traverse((o) => {
    if (o.name.toLowerCase().includes(word) || (o.userData && String(o.userData.kind || '').toLowerCase().includes(word))) hits += 1;
  });
  return hits;
}

function count(group, prefix) {
  let n = 0;
  group.traverse((o) => { if (o.name.startsWith(prefix)) n += 1; });
  return n;
}

/**
 * What stands inside one published cam bearing window [bx-H, bx+H] of one drawn
 * camshaft: the outer radius off the cam axis line and which drawn parts reach
 * there. Measured per triangle - a lathed solid puts its vertices only on its end
 * rings, so a vertex filter would see nothing of the body between them - and over
 * every mesh of the cam, because a bearing window may hold the journal and
 * nothing else that is wider than the journal.
 */
function windowBand(cam, cap, bx, half) {
  const x0 = bx - half, x1 = bx + half;
  let hi = 0, tris = 0;
  const who = new Set();
  for (const m of cam.children) {
    if (!m.isMesh) continue;
    m.updateWorldMatrix(true, false);
    const pos = m.geometry.attributes.position, idx = m.geometry.index;
    const n = idx ? idx.count : pos.count;
    const at = (k) => new THREE.Vector3().fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(m.matrixWorld);
    for (let j = 0; j < n; j += 3) {
      const a = at(j), b = at(j + 1), c = at(j + 2);
      const tx0 = Math.min(a.x, b.x, c.x), tx1 = Math.max(a.x, b.x, c.x);
      if (tx1 < x0 || tx0 > x1) continue; // this triangle does not reach the window
      tris += 1;
      who.add(m.name);
      const r = Math.max(Math.hypot(a.y - cap.y, a.z - cap.z),
        Math.hypot(b.y - cap.y, b.z - cap.z), Math.hypot(c.y - cap.y, c.z - cap.z));
      if (r > hi) hi = r;
    }
  }
  return { hi, tris, who: [...who] };
}

const angDiff = (a, b) => Math.abs(signedAngle(a - b));

function noseAzimuth(lobe) {
  lobe.updateWorldMatrix(true, true);
  const q = new THREE.Quaternion().setFromRotationMatrix(lobe.matrixWorld);
  const v = lobe.userData.noseDir.clone().applyQuaternion(q);
  return wrap360(Math.atan2(v.y, v.z) / DEG);
}

/** Azimuth + radius of the outline's max-radius vertex: where the cam was cut. */
function machinedNose(lobe) {
  const pos = lobe.geometry.attributes.position;
  const v = new THREE.Vector3();
  let best = null, br = -1;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const r = Math.hypot(v.y, v.z);
    if (r > br) { br = r; best = v.clone(); }
  }
  return { az: wrap360(Math.atan2(best.y, best.z) / DEG), r: br };
}

// distance from the cam axis (through cap, along direction d) down to a world point
const underCam = (cap, d, p) => cap.clone().sub(p).dot(d);

// ---- build contract --------------------------------------------------------

test('valvetrain build: 4 camshafts, 16 lobes, 16 buckets with shims, 16 valves with retainers, 16 springs', async () => {
  const { group } = await buildValvetrain();
  assert.equal(group.name, 'valvetrain');
  for (const name of camGroupNames) assert.ok(group.getObjectByName(name), `${name} missing`);
  assert.equal(count(group, 'lobe-cyl'), 16, '16 cam lobes expected');
  assert.equal(count(group, 'bucket-cyl'), 16 * 4, 'bucket group + cup + flange + shim per valve');
  assert.equal(count(group, 'valve-cyl'), 16 * 4, 'valve group + head + stem + retainer per valve');
  assert.equal(count(group, 'spring-cyl'), 16);
  assert.equal(count(group, 'camshaft-'), 4);
  // A1-G7 (issue #8 addendum item 4): the bearing surface on the cam is the
  // continuous camshaft journal itself. A separate collar turned up to the 2.05
  // line bore filled the tunnel exactly and pressed into the 1.79 shell bore -
  // measured against the drawn shells it stood 0.000 cm from the bearing, i.e.
  // shaft on shell, no oil film, not a buildable engine.
  assert.equal(count(group, 'bearing-'), 0, 'the camshaft journal is the bearing surface, no collar on the cam');
  assert.equal(count(group, 'cam-sprocket-'), 4);
  let meshes = 0;
  group.traverse((o) => { if (o.isMesh) meshes += 1; });
  assert.equal(meshes, 136, `136 solids expected (24 camtrain + 48 bucket/shim + 48 valve + 16 spring), got ${meshes}`);
});

// ---- cam phasing -------------------------------------------------------------

test('cams turn at exactly half crank speed, same direction as the crank', async () => {
  const { group, update } = await buildValvetrain();
  for (const theta of [0, 37, 151, 360, 719.5]) {
    update(theta);
    for (const name of camGroupNames) {
      const cam = group.getObjectByName(name);
      const got = wrap360(cam.rotation.x / DEG);
      assert.ok(angDiff(got, wrap360(theta / 2)) < 1e-9,
        `${name} at theta ${theta}: cam ${got}deg != half crank ${wrap360(theta / 2)}deg`);
    }
  }
});

test('every lobe nose physically points at its follower exactly when the valve is at max lift', async () => {
  const { group, update } = await buildValvetrain();
  // 1) as-machined pose: NO update() has been called since the build, so the
  //    world pose is the bake pose. Checked for all 16 lobes before anything turns.
  for (const cyl of SPEC.cylinders) {
    for (const valve of valves) {
      const lobe = group.getObjectByName(`lobe-cyl${cyl.num}-${valve}`);
      assert.ok(lobe, `lobe-cyl${cyl.num}-${valve} missing`);
      const idx = lobeIndexAngle(cyl, valve);
      const cut = machinedNose(lobe);
      // vertices are stored as float32, so the as-cut nose angle is exact to ~1e-6 deg
      assert.ok(angDiff(cut.az, idx) < 1e-3,
        `cyl ${cyl.num} ${valve}: machined nose at ${cut.az}deg != index angle ${idx}deg`);
      assert.ok(angDiff(noseAzimuth(lobe), idx) < 1e-6,
        `cyl ${cyl.num} ${valve}: lobe baked at the wrong index angle`);
    }
  }
  // 2) once the cam turns, the nose must track lobeAzimuth() exactly
  for (const cyl of SPEC.cylinders) {
    for (const valve of valves) {
      const lobe = group.getObjectByName(`lobe-cyl${cyl.num}-${valve}`);
      for (const theta of [23, 90, 180, 265, 340, 520, 700]) {
        update(theta);
        assert.ok(angDiff(noseAzimuth(lobe), lobeAzimuth(cyl, valve, theta)) < 1e-6,
          `cyl ${cyl.num} ${valve} at theta ${theta}: nose ${noseAzimuth(lobe)}deg != lobeAzimuth ${lobeAzimuth(cyl, valve, theta)}deg`);
      }
      // peak-lift coincidence: at crankEvent(cyl, eventMid) the nose faces the follower
      const theta = crankEvent(cyl, eventMid(valve));
      update(theta);
      assert.ok(angDiff(noseAzimuth(lobe), followerAzimuth(cyl, valve)) < 1e-6,
        `cyl ${cyl.num} ${valve}: max-lift nose not facing its follower at theta ${theta}`);
    }
  }
});

test('lobes are machined from lobeProfileRadius: base circle, maxLift nose, centred on their station', async () => {
  const { group } = await buildValvetrain();
  for (const cyl of SPEC.cylinders) {
    const s = SPEC.block.stations[cyl.station];
    for (const valve of valves) {
      const lobe = group.getObjectByName(`lobe-cyl${cyl.num}-${valve}`);
      let maxR = 0, minR = Infinity, minX = Infinity, maxX = -Infinity;
      const pos = lobe.geometry.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        maxR = Math.max(maxR, Math.hypot(v.y, v.z));
        minR = Math.min(minR, Math.hypot(v.y, v.z));
        minX = Math.min(minX, v.x);
        maxX = Math.max(maxX, v.x);
      }
      const noseR = lobeProfileRadius(valve, 0); // base circle + maxLift
      assert.ok(Math.abs(maxR - noseR) < 0.3, `cyl ${cyl.num} ${valve}: nose r ${maxR} != machined ${noseR}`);
      assert.ok(Math.abs(minR - H.camBaseRadius) < 0.45, `cyl ${cyl.num} ${valve}: base circle r ${minR}`);
      assert.ok(Math.abs((minX + maxX) / 2 - s) < 0.06,
        `cyl ${cyl.num} ${valve}: lobe centre x ${(minX + maxX) / 2} not at station ${s}`);
      assert.ok(maxX - minX <= H.camLobeWidth + 0.45, `cyl ${cyl.num} ${valve}: lobe width ${maxX - minX}`);
      // the flank is the machined profile: half-way to the nose it still carries most
      // of the lift, and exactly past the half-width it is back on the base circle.
      // It is measured as LIFT AT THE FOLLOWER, which is what a cam table reads and
      // what this valve train renders. Half-way out to the nose a flat follower is
      // lifted 0.6641 cm of its 1.10 cm (60 %), while the machined outline there has
      // only risen 0.3148 cm off its 2.00 cm base circle: the contact normal swings
      // against the polar angle as the lobe turns (lobeProfileRadius), so the radial
      // number is not a lift. Reading the radial rise against a lift bar is what made
      // this row fail after #8 item 3; the bar itself is unchanged.
      const hw = lobeHalfCamDeg(valve);
      const flankLift = lobeContactLift(valve, hw * 0.5);
      assert.ok(flankLift > 0.3 * V.maxLift,
        `${valve} flank must rise onto the nose: ${flankLift.toFixed(4)} cm of lift at half the lobe half-width, bar ${(0.3 * V.maxLift).toFixed(4)}`);
      let prev = lobeProfileRadius(valve, hw + 10);
      for (let a = hw + 10; a > 0; a -= 0.25) {
        const r = lobeProfileRadius(valve, a);
        assert.ok(r >= prev - 1e-9,
          `${valve} outline runs back on the way to the nose at ${a} cam deg: ${r.toFixed(6)} < ${prev.toFixed(6)}`);
        prev = r;
      }
      assert.ok(Math.abs(lobeProfileRadius(valve, 0) - (H.camBaseRadius + V.maxLift)) < 1e-6,
        `${valve} outline does not end on the maxLift nose: ${lobeProfileRadius(valve, 0)} at psi 0`);
      assert.ok(prev < H.camBaseRadius + V.maxLift,
        `${valve} outline reaches its nose radius before the polar angle does (${prev} at ${hw + 10} cam deg)`);
      assert.equal(lobeProfileRadius(valve, hw + 10), H.camBaseRadius, `${valve} flank past hw must fall back to base circle`);
    }
  }
});

// ---- valve schedule through the meshes --------------------------------------

test('all 16 valves sit exactly on valveAxisPoint; their opening window matches the cam event exactly', async () => {
  const { group, update } = await buildValvetrain();
  const d = new THREE.Vector3();
  for (let theta = 0; theta < 720; theta += 5) {
    update(theta);
    for (const cyl of SPEC.cylinders) {
      const cycle = cycleAngle(cyl, theta);
      for (const valve of valves) {
        const vg = group.getObjectByName(`valve-cyl${cyl.num}-${valve}`);
        const want = valveAxisPoint(cyl, valve, 0, theta);
        assert.ok(
          Math.abs(vg.position.x - want.x) < 1e-6 && Math.abs(vg.position.y - want.y) < 1e-6 && Math.abs(vg.position.z - want.z) < 1e-6,
          `cyl ${cyl.num} ${valve} at theta ${theta}: valve ${vg.position.toArray()} off its axis point`
        );
        const seat = valveSeatPoint(cyl, valve);
        d.fromArray(valveAxisDir(cyl, valve));
        const lift = -vg.position.clone().sub(new THREE.Vector3(seat.x, seat.y, seat.z)).dot(d);
        const mathLift = valveLift(cyl, valve, theta);
        assert.ok(Math.abs(lift - mathLift) < 1e-6, `cyl ${cyl.num} ${valve} at theta ${theta}: mesh lift ${lift} != math ${mathLift}`);
        const inWindow = valve === 'exhaust'
          ? cycle > V.exhaustOpen && cycle < V.exhaustClose
          : cycle > V.intakeOpen && cycle < V.intakeClose;
        if (inWindow) assert.ok(lift > 1e-9, `cyl ${cyl.num} ${valve}: cycle ${cycle} must be open`);
        else assert.ok(lift < 1e-9, `cyl ${cyl.num} ${valve}: cycle ${cycle} must be shut, got ${lift}`);
        if (cycle === eventMid(valve)) assert.ok(lift > V.maxLift - 1e-3, `cyl ${cyl.num} ${valve}: not at peak lift at event mid`);
      }
    }
  }
});

// ---- the chain: cam -> bucket -> shim -> valve tip -> spring -----------------

// A1-G1 (#8 item 3): this oracle REPLACES the knife-edge check it used to be
// (`bucket face distance == camBaseRadius + lift`, i.e. the lobe radius along the
// follower ray). A flat follower does not ride a radius, it rides the plane the
// lobe presents to its axis, so the check now measures the drawn lobe mesh
// against the drawn bucket over a whole 720 crank-degree cycle: nothing of the
// lobe may cross the face plane, the face must actually stand on the lobe, and
// the contact patch has to land inside the tappet face. The radius form could
// not see either defect this row now catches: the single-ray law let the lobe
// reach 0.5005 cm past every bucket it drove (recorded in GATES A1-G1), and the
// chamfer on the extruded lobe put the drawn nose 0.1209 cm past the face plane
// of all 16 buckets even after the law was fixed.
test('A1-G1 the drawn lobes never cross a bucket face, and every follower stands on a contact patch inside its own tappet face', async () => {
  const { group, update } = await buildValvetrain();
  const d = new THREE.Vector3(), across = new THREE.Vector3(), q = new THREE.Vector3();
  const cap = new THREE.Vector3(), wc = new THREE.Vector3();
  const CAM_AXIS = new THREE.Vector3(1, 0, 0); // lobes live in the (y, z) profile plane
  // The lobe mesh is the machined outline sampled every 2 cam degrees
  // (src/render/valvetrain.js lobeShape), so an inscribed vertex can sit that
  // far short of the true curve. Measured worst gap on the committed tree at
  // 1 crank-degree sampling: 0.0030 cm, against which STAND_TOL leaves room.
  const STAND_TOL = 5e-3, PEN_TOL = 1e-3; // cm
  const faceR = H.bucketRadius, faceLimit = faceR - 0.15; // the published walk limit
  let pen = 0, penAt = null, stand = 0, standAt = null, walk = 0, walkAt = null, lifted = 0;
  let maxVerts = 0, maxOutlineR = 0, lobeWidth = 0;
  for (let theta = 0; theta < 720; theta += 1) {
    update(theta);
    group.updateMatrixWorld(true);
    for (const cyl of SPEC.cylinders) {
      for (const valve of valves) {
        const lobe = group.getObjectByName(`lobe-cyl${cyl.num}-${valve}`);
        const bucket = group.getObjectByName(`bucket-cyl${cyl.num}-${valve}`);
        assert.ok(lobe && bucket, `cyl ${cyl.num} ${valve}: lobe or bucket missing from the tree`);
        const lift = valveLift(cyl, valve, theta);
        if (lift > 1e-9) lifted++;
        const capPt = camAxisPoint(cyl, valve);
        cap.fromArray([capPt.x, capPt.y, capPt.z]);
        d.fromArray(valveAxisDir(cyl, valve));
        across.crossVectors(CAM_AXIS, d).normalize(); // across the face, in the profile plane
        // the face plane comes off the posed bucket, not off a formula: the
        // render squares every follower part to its valve axis (createValvetrain
        // setFromUnitVectors(Z_AXIS, valveAxisDir)), so the cup top face is
        // bucketHeight / 2 under the posed centroid along that axis.
        bucket.getWorldPosition(wc);
        const face = underCam(cap, d, wc) - H.bucketHeight / 2;
        assert.ok(face >= H.camBaseRadius - STAND_TOL,
          `cyl ${cyl.num} ${valve} at theta ${theta}: bucket face at ${face.toFixed(4)} cm is inside the cam base circle ${H.camBaseRadius}`);
        let reach = -Infinity, reachAcross = 0;
        const pos = lobe.geometry.attributes.position;
        if (pos.count > maxVerts) maxVerts = pos.count;
        lobe.geometry.computeBoundingBox();
        const bb = lobe.geometry.boundingBox;
        if (bb && bb.max.x - bb.min.x > lobeWidth) lobeWidth = bb.max.x - bb.min.x;
        for (let i = 0; i < pos.count; i++) {
          q.fromBufferAttribute(pos, i).applyMatrix4(lobe.matrixWorld).sub(cap);
          const depth = -q.dot(d); // cm below the cam axis, along the follower axis
          if (depth - face > pen) { pen = depth - face; penAt = [cyl.num, valve, theta, +depth.toFixed(4), +face.toFixed(4)]; }
          if (depth > reach) { reach = depth; reachAcross = Math.abs(q.dot(across)); }
          const radial = Math.hypot(q.dot(d), q.dot(across)); // out of the cam axis, in the profile plane
          if (radial > maxOutlineR) maxOutlineR = radial;
        }
        const gap = face - reach;
        if (gap > stand) { stand = gap; standAt = [cyl.num, valve, theta, +lift.toFixed(4)]; }
        if (reachAcross > walk) { walk = reachAcross; walkAt = [cyl.num, valve, theta, +lift.toFixed(4)]; }
      }
    }
  }
  // Printed so a GATES row can quote the measured half of this oracle from the
  // run record itself, instead of hand-copying numbers into the doc.
  console.log(`A1-G1 mesh audit: 720 crank samples x 16 followers, verts/lobe ${maxVerts}, ` +
    `lobe width ${lobeWidth.toFixed(4)} cm, max outline radius ${maxOutlineR.toFixed(4)} cm, ` +
    `worst penetration ${pen.toFixed(4)} cm, worst stand-off gap ${stand.toFixed(4)} cm, ` +
    `worst contact walk ${walk.toFixed(4)} cm of ${faceLimit.toFixed(2)} cm, lifted samples ${lifted}`);
  assert.ok(pen < PEN_TOL,
    `a lobe mesh crosses its follower face by ${pen.toFixed(4)} cm at ${JSON.stringify(penAt)} (tol ${PEN_TOL})`);
  assert.ok(stand < STAND_TOL,
    `a follower stands off its lobe by ${stand.toFixed(4)} cm at ${JSON.stringify(standAt)} (tol ${STAND_TOL})`);
  assert.ok(walk <= faceLimit,
    `the contact patch runs ${walk.toFixed(4)} cm across a ${faceR} cm tappet face (limit ${faceLimit} cm)`);
  assert.ok(lifted >= 8 * 2 * 2, `only ${lifted} follower samples were lifted over the cycle: the lobes never reach their tappets`);
});

test('shim sits exactly between bucket and valve tip: the chain closes with zero gap at every lift', async () => {
  const { group, update } = await buildValvetrain();
  const d = new THREE.Vector3();
  const wc = new THREE.Vector3();
  for (const theta of [0, 200, 265, 470, 540, 700]) {
    update(theta);
    for (const cyl of SPEC.cylinders) {
      for (const valve of valves) {
        const shim = group.getObjectByName(`bucket-cyl${cyl.num}-${valve}-shim`);
        const vg = group.getObjectByName(`valve-cyl${cyl.num}-${valve}`);
        assert.ok(shim, `shim for cyl ${cyl.num} ${valve} missing`);
        const lift = valveLift(cyl, valve, theta);
        d.fromArray(valveAxisDir(cyl, valve));
        const capPt = camAxisPoint(cyl, valve);
        const cap = new THREE.Vector3(capPt.x, capPt.y, capPt.z);
        shim.getWorldPosition(wc);
        const shimBottom = underCam(cap, d, wc) + H.shim / 2;
        const tipDist = camAxisStation - H.stemToTip + lift; // valve tip: fixed seat geometry + live lift
        assert.ok(Math.abs(shimBottom - tipDist) < EPS,
          `cyl ${cyl.num} ${valve} at theta ${theta}: shim bottom ${shimBottom} != valve tip ${tipDist}`);
        const retainer = vg.getObjectByName(`valve-cyl${cyl.num}-${valve}-retainer`);
        assert.ok(retainer, 'retainer missing');
        retainer.getWorldPosition(wc);
        const retainerTop = underCam(cap, d, wc) - H.retainerGap / 2; // top face of the retainer = the valve tip plane
        assert.ok(Math.abs(retainerTop - tipDist) < EPS,
          `cyl ${cyl.num} ${valve}: retainer not clamped on the tip (${retainerTop} != ${tipDist})`);
      }
    }
  }
});

// ---- springs ------------------------------------------------------------------

test('springs compress by exactly the valve lift, are preloaded, and never reach coil-solid', async () => {
  const { group, update } = await buildValvetrain();
  const mounted = H.stemToTip - H.retainerGap - H.guideLength; // installed length at zero lift
  // A compression spring is installed SHORTER than its free length: that is preload.
  assert.ok(V.springFreeLength > mounted, 'springs must be preloaded at zero lift (free length > installed length)');
  assert.ok(V.springFreeLength - mounted < V.maxLift, 'preload must stay well inside the lift range');
  assert.ok(mounted - V.maxLift > V.springCoils * V.springWireRadius * 2 + 0.3, 'springs would go coil-solid at max lift');
  const d = new THREE.Vector3();
  for (const theta of [0, 265, 470, 610]) {
    update(theta);
    for (const cyl of SPEC.cylinders) {
      for (const valve of valves) {
        const spring = group.getObjectByName(`spring-cyl${cyl.num}-${valve}`);
        const lift = valveLift(cyl, valve, theta);
        const wantScale = (mounted - lift) / mounted;
        assert.ok(Math.abs(spring.scale.y - wantScale) < 1e-9,
          `cyl ${cyl.num} ${valve}: spring scale ${spring.scale.y} != ${wantScale}`);
        d.fromArray(valveAxisDir(cyl, valve));
        const seat = valveSeatPoint(cyl, valve);
        const anchor = new THREE.Vector3(seat.x, seat.y, seat.z).addScaledVector(d, H.guideLength); // fixed in the head
        const live = mounted - lift;
        const wantPos = anchor.clone().addScaledVector(d, live / 2);
        assert.ok(spring.position.distanceTo(wantPos) < 1e-6,
          `cyl ${cyl.num} ${valve}: spring slid off its fixed seat`);
      }
    }
  }
});

// ---- nothing floats apart ----------------------------------------------------

test('nothing floats: one continuous cam journal through all 7 bearing windows, drive sprockets in the crank nose plane', async () => {
  const { group } = await buildValvetrain();
  // Box3.expandByObject() refreshes the object's own matrix but NOT its
  // ancestors', so pose the whole tree like the renderer does before measuring.
  group.updateMatrixWorld(true);
  const CS = SPEC.cam.sprocket;
  assert.equal(CS.teeth, SPEC.crank.sprocket.teeth * 2, 'cam sprocket = 2x crank sprocket teeth');
  assert.ok(Math.abs(CS.pitchR - SPEC.crank.sprocket.pitchR * 2) < 1e-9, 'cam pitch radius exactly 2x crank');
  const chainPitch = (sp) => (2 * Math.PI * sp.pitchR) / sp.teeth;
  assert.ok(Math.abs(chainPitch(CS) - chainPitch(SPEC.crank.sprocket)) < 1e-9,
    'cam and crank sprockets must share one chain pitch (they run on the same chain)');
  const bands = SPEC.cam.sprocket.bands;
  for (const name of camGroupNames) {
    const cam = group.getObjectByName(name);
    const bank = name.split('-')[1];
    const valve = name.split('-')[2];
    const i = camGroupNames.indexOf(name);
    const cyl = SPEC.cylinders.find((c) => c.bank === bank);
    const capPt = camAxisPoint(cyl, valve);
    assert.ok(Math.abs(cam.position.y - capPt.y) < 1e-6 && Math.abs(cam.position.z - capPt.z) < 1e-6,
      `${name}: axis not on camAxisBank line`);
    const j = cam.getObjectByName(`camshaft-${bank}-${valve}`);
    const jbb = new THREE.Box3().setFromObject(j);
    assert.ok(jbb.min.x < SPEC.block.stations[3] - SPEC.cam.bearingHalf && jbb.max.x > bands[3] + CS.width,
      `${name}: journal ${jbb.min.x}..${jbb.max.x} does not run from the aft bearing through the sprocket`);
    // A1-G7: every one of the 7 published bearing windows has to be carried by the
    // drawn camshaft journal itself, at the published cam journal radius - the
    // bearing shell in the head rides on that, on the published oil film. Nothing
    // else may stand in the window: a wider part there is a part that cannot be
    // built, because the head machines its line bore around it.
    const br = bearingStack();
    for (const bx of SPEC.cam.bearings) {
      const win = windowBand(cam, capPt, bx, SPEC.cam.bearingHalf);
      assert.ok(win.tris > 0, `${name}: nothing drawn of the camshaft reaches the bearing window ${bx} +/- ${SPEC.cam.bearingHalf}`);
      assert.deepEqual(win.who, [`camshaft-${bank}-${valve}`],
        `${name} x${bx}: the bearing window holds ${win.who.join(', ')} at ${win.hi.toFixed(4)} cm off the cam axis - the window of a ${br.boreR} cm line bore carries the ${br.journalR} cm cam journal and nothing else`);
      assert.ok(Math.abs(win.hi - br.journalR) <= 1e-4,
        `${name} x${bx}: what the bearing shell rides on stands at ${win.hi.toFixed(4)} cm off the cam axis, not the published ${br.journalR} cm cam journal radius (the head bores at ${br.boreR} cm for the ${br.shellWall} cm shell over it)`);
      assert.ok(win.hi <= br.shellIdR - br.oilFilm / 2,
        `${name} x${bx}: the journal at ${win.hi.toFixed(4)} cm reaches into the ${br.shellIdR} cm shell bore, leaving less than half the published ${br.oilFilm} cm oil film`);
    }
    const sb = new THREE.Box3().setFromObject(cam.getObjectByName(`cam-sprocket-${bank}-${valve}`));
    assert.ok(sb.min.x > bands[i] - 0.06 && sb.max.x < bands[i] + CS.width + 0.06,
      `${name}: sprocket x ${sb.min.x}..${sb.max.x} not in band ${bands[i]}`);
    const fore = SPEC.cam.bearings[SPEC.cam.bearings.length - 1] + SPEC.cam.bearingHalf;
    assert.ok(sb.min.x >= fore - EPS,
      `${name}: the sprocket band starts at ${sb.min.x.toFixed(3)} and reaches into the fore bearing window that ends at ${fore}`);
    const maxR = Math.max(Math.abs(sb.max.y - capPt.y), Math.abs(sb.min.y - capPt.y),
      Math.abs(sb.max.z - capPt.z), Math.abs(sb.min.z - capPt.z));
    assert.ok(maxR <= CS.pitchR + CS.toothH + 0.2, `${name}: sprocket radial envelope ${maxR}`);
    assert.ok(maxR >= CS.pitchR + CS.toothH * 0.4, `${name}: sprocket teeth too small`);
    assert.equal(count(cam, 'bearing-'), 0, `${name}: the cam carries no bearing collar - the journal is the camshaft`);
  }
});

// A1-G7 (issue #8 addendum item 4): the bearing stack crosses two renderers, so
// one law has to measure across them. test/heads.test.mjs gates the head side -
// the line bore, the shell wall, the shell bore the journal rides in. This gates
// the cam side against the drawn head: the closest real approach between the
// drawn camshaft journal and the drawn bearing shells of its own cam line has to
// be the published oil film, measured with test/support/surface-clearance.mjs.
// What stands in the bearing window besides the journal - the collars this fix
// deletes - is gated by the window law in the test above.
test('A1-G7 the drawn cam journal rides the drawn bearing shells on exactly the published oil film', async () => {
  const { group } = await buildValvetrain();
  group.updateMatrixWorld(true);
  const mats = new Proxy({}, {
    get: (t, k) => (t[k] ??= new THREE.MeshStandardMaterial({ name: String(k) })),
  });
  const heads = createHeads(mats, SPEC.build.variant).group;
  heads.updateMatrixWorld(true);
  const br = bearingStack();
  const rows = [];
  for (const name of camGroupNames) {
    const bank = name.split('-')[1], valve = name.split('-')[2];
    const journal = group.getObjectByName(name).getObjectByName(`camshaft-${bank}-${valve}`);
    assert.ok(journal, `${name}: camshaft journal missing`);
    const shells = newShell();
    let halves = 0;
    for (const o of heads.getObjectByName(`head-${bank}`).children) {
      if (o.userData.kind !== 'shell' || o.userData.valve !== valve) continue;
      shellAdd(shells, o);
      halves += 1;
    }
    assert.equal(halves, 14, `${name}: 14 shell halves (7 columns, cradle + cap) expected on this cam line`);
    const near = closestToShell(journal, shells);
    assert.ok(Number.isFinite(near.d),
      `${name}: nothing of the drawn journal came within ${REACH} cm of a drawn bearing shell - the cam does not meet its bearings where the head says they sit`);
    rows.push(`${bank} ${valve} -> ${near.into} ${near.d.toFixed(4)}`);
    // Both sides are bored rings cut as polygons, and the polygon step is the
    // 0.006 cm facet tolerance test/heads.test.mjs already measures the shell
    // bore with. The published film is the number, the facets are the tolerance.
    assert.ok(Math.abs(near.d - br.runningClearance) <= 0.006,
      `${name}: the journal stands ${near.d.toFixed(4)} cm from ${near.into} while the published oil film under the shell is ${br.oilFilm} cm (${br.journalR} cm journal + ${br.oilFilm} cm film = ${br.shellIdR} cm shell bore). A bearing either has its film or it does not.`);
  }
  console.log(`A1-G7 cam journal to bearing shell clearance (cm): ${rows.join('; ')}; published film ${br.oilFilm} cm`);
});

// ---- A1-G2 / A1-G1: the cam chain drive (issue #4) -------------------------
// One roller chain per DOHC camshaft, each in its own published band, driven
// from the crank nose. The acceptance bar issue #4 sets is a REAL chain:
// 18/36 teeth at the published 3.45 / 6.9 pitch radii and the derived 1.204 cm
// pitch, tooth spaces machined from the roller profile so the rollers ride IN
// the gaps, no link and no tooth crossing each other, and all four cam
// sprockets wrapped from the crank. Every number below is either read out of
// SPEC.crank.sprocket / SPEC.cam.sprocket by src/engine/drive.js, or measured
// off the drawn solids - never typed into this file.
const CH = SPEC.chain;
const CS = SPEC.crank.sprocket;
const KS = SPEC.cam.sprocket;
const BANDS = KS.bands;
const BANDS_ORDER = ['cam-L-intake', 'cam-L-exhaust', 'cam-R-intake', 'cam-R-exhaust'];
const chainNames = BANDS_ORDER.map((g) => `cam-chain-${g.slice(4)}`);

async function buildDrive() {
  const { createDrive } = await import('../src/render/drive.js');
  const mats = {};
  for (const n of ['chainSteel', 'camShaft', 'anodized'])
    mats[n] = new THREE.MeshStandardMaterial({ name: n });
  return createDrive(mats);
}
async function buildCrank() {
  const { createCranktrain } = await import('../src/render/cranktrain.js');
  const mats = {};
  for (const n of ['crankShaft', 'chainSteel', 'metal', 'journalBearing', 'shell', 'bolt', 'cap', 'web'])
    mats[n] = new THREE.MeshStandardMaterial({ name: n });
  return createCranktrain(mats);
}

const inPlane = (v) => ({ y: v.y, z: v.z });
const planeDist = (a, b) => Math.hypot(a.y - b.y, a.z - b.z);
const planeAz = (a) => wrap360(Math.atan2(a.y, a.z) / DEG);

/**
 * World-space profile vertices of a sprocket mesh, in the (y, z) plane the
 * chain runs in, relative to that sprocket's own axis.
 */
function profile(mesh, axis) {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.attributes.position;
  const v = new THREE.Vector3();
  const out = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    out.push({ y: v.y - axis.y, z: v.z - axis.z, w: { y: v.y, z: v.z } });
  }
  const r = out.map((p) => Math.hypot(p.y, p.z));
  const min = Math.min(...r), max = Math.max(...r);
  return { pts: out, minR: min, maxR: max };
}

/**
 * Machined tooth spaces read OUT OF THE DRAWN SOLID: the vertices that belong
 * to a gap are the ones standing inside the tip circle, and each gap's cutter
 * arc is fitted to them by least squares. Returns the cutter centre and radius,
 * so this file never re-derives what the renderer machined.
 */
function machinedGaps(mesh, axis, teeth, bore = 0) {
  const { pts } = profile(mesh, axis);
  const tipR = Math.max(...pts.map((p) => Math.hypot(p.y, p.z)));
  const seen = new Map(); // the extrusion repeats every contour point on each wall
  const cand = [];
  for (const p of pts) {
    const r = Math.hypot(p.y, p.z);
    if (r > tipR - 1e-6) continue; // the tooth tip land: not part of a cutter arc
    if (r <= bore + 1e-6) continue; // the bored spigot it runs on: not part of a cutter arc
    const key = `${p.y.toFixed(9)}|${p.z.toFixed(9)}`;
    if (seen.has(key)) continue;
    seen.set(key, p);
    cand.push(p);
  }
  // The gap floors are what the drawing machines lowest, so they are the seeds;
  // every other flank vertex belongs to the floor it stands nearest to.
  const floorR = Math.min(...cand.map((p) => Math.hypot(p.y, p.z)));
  const groups = cand
    .filter((p) => Math.hypot(p.y, p.z) <= floorR + 1e-6)
    .map((p) => ({ az: planeAz(p), pts: [] }));
  for (const p of cand) {
    const a = planeAz(p);
    let best = 0, bestD = Infinity;
    groups.forEach((g, i) => {
      const d = Math.abs(((a - g.az + 180) % 360 + 360) % 360 - 180);
      if (d < bestD) { bestD = d; best = i; }
    });
    groups[best].pts.push(p);
  }
  const gaps = [];
  for (const [k, entry] of groups.map((g, i) => [i, g])) {
    const ps = entry.pts;
    if (ps.length < 3) continue;
    let sy = 0, sz = 0, syy = 0, szz = 0, syz = 0, sry = 0, srz = 0;
    for (const p of ps) {
      const r2 = p.y * p.y + p.z * p.z;
      sy += p.y; sz += p.z; syy += p.y * p.y; szz += p.z * p.z; syz += p.y * p.z; sry += r2 * p.y; srz += r2 * p.z;
    }
    const n = ps.length;
    const a11 = syy - sy * sy / n, a12 = syz - sy * sz / n, a22 = szz - sz * sz / n;
    const b1 = sry - sy * (syy + szz) / n, b2 = srz - sz * (syy + szz) / n;
    // 2*(a11*cy + a12*cz) = b1, 2*(a12*cy + a22*cz) = b2 for the linearized
    // circle equation y2+z2 - 2 c.p + const = 0.
    const det = a11 * a22 - a12 * a12;
    const cy = (b1 * a22 - b2 * a12) / (2 * det), cz = (b2 * a11 - b1 * a12) / (2 * det);
    const rad = ps.reduce((s, p) => s + Math.hypot(p.y - cy, p.z - cz), 0) / n;
    gaps.push({ k, cy, cz, rad, az: planeAz({ y: cy, z: cz }), n: ps.length });
  }
  // profile() already stands every point off the sprocket's own axis, so its
  // own minR is the drawn bore radius and its maxR is the drawn tip circle
  const { minR } = profile(mesh, axis);
  return { gaps, tipR, minR };
}

test('A1-G2 every cam-drive number derives from the two published sprockets', async () => {
  const { chainPitch, wrapRadius, gapCutR, tipRadius, rootRadius, hubRadius } = await import('../src/engine/drive.js');
  assert.ok(!('pitch' in CH) && !('pitchR' in CH) && !('teeth' in CH),
    'SPEC.chain must not type a pitch or tooth count of its own: the drive derives them from the sprockets');
  const p = chainPitch();
  const arc = (sp) => (2 * Math.PI * sp.pitchR) / sp.teeth;
  assert.ok(Math.abs(p - arc(KS)) < 1e-12 && Math.abs(p - arc(CS)) < 1e-12,
    `chain pitch ${p} must be the shared pitch circle of both sprockets`);
  assert.ok(Math.abs(p - 1.204) < 5e-4, `the published drive pitch is 1.204 cm, measured ${p.toFixed(5)}`);
  // A chain sprocket's tip circle is a machined consequence of the roller it
  // has to carry: the roller stands in the gap with its outer edge at the tip.
  for (const sp of [CS, KS]) {
    const want = sp.pitchR + p / 2 - CH.rollerR;
    assert.ok(Math.abs(tipRadius(sp.pitchR) - want) < 1e-9,
      `${sp.teeth}T tip radius ${tipRadius(sp.pitchR)} != pitchR + pitch/2 - rollerR = ${want}`);
    assert.ok(Math.abs(rootRadius(sp.pitchR) - (sp.pitchR - gapCutR())) < 1e-9,
      `${sp.teeth}T root radius must sit one cutter radius below the pitch circle`);
    assert.ok(rootRadius(sp.pitchR) > sp.bore,
      `${sp.teeth}T bore ${sp.bore} leaves no web under the machined root ${rootRadius(sp.pitchR)}`);
  }
  // The chain wraps the polygon through the gap centres, not the tip circle.
  for (const sp of [CS, KS]) {
    const wr = wrapRadius(sp.teeth);
    assert.ok(wr > sp.pitchR && wr < tipRadius(sp.pitchR),
      `${sp.teeth}T wrap radius ${wr} must lie between the pitch circle and the tip`);
    const chord = 2 * wr * Math.sin(Math.PI / sp.teeth);
    assert.ok(Math.abs(chord - p) < 1e-9, `${sp.teeth}T rollers one tooth apart must be one pitch apart`);
  }
  // Printed, not typed: every derived drive number this row quotes comes out of
  // this run record, so the doc can re-quote it without hand-copying a figure.
  console.log(`A1-G2 drive derivation: pitch ${p.toFixed(13)} cm = 2pi x ${CS.pitchR}/${CS.teeth}T = 2pi x ${KS.pitchR}/${KS.teeth}T; `
    + `wrap seat ${wrapRadius(CS.teeth).toFixed(4)}/${wrapRadius(KS.teeth).toFixed(4)} cm, polygon action ${(wrapRadius(CS.teeth) - CS.pitchR).toFixed(6)}/${(wrapRadius(KS.teeth) - KS.pitchR).toFixed(6)} cm; `
    + `cutter ${gapCutR().toFixed(4)} cm, tip ${tipRadius(CS.pitchR).toFixed(4)}/${tipRadius(KS.pitchR).toFixed(4)} cm, `
    + `root ${rootRadius(CS.pitchR).toFixed(4)}/${rootRadius(KS.pitchR).toFixed(4)} cm, hub ${hubRadius(CS.pitchR).toFixed(4)}/${hubRadius(KS.pitchR).toFixed(4)} cm`);
});

test('A1-G2 the loop is a whole number of links: whole teeth, take-up inside the published travel', async () => {
  const { driveContract, chainPitch, gapCutR, tipRadius } = await import('../src/engine/drive.js');
  const dc = driveContract();
  const p = chainPitch();
  assert.equal(dc.chainCount, 4, 'one chain per DOHC camshaft');
  assert.deepEqual(dc.bands, BANDS);
  for (const r of dc.runs) {
    const step1 = 360 / CS.teeth, step2 = 360 / KS.teeth;
    assert.ok(Number.isInteger(r.wrap.crank) && Number.isInteger(r.wrap.cam), 'wraps must be whole teeth');
    assert.equal(r.wrap.crank * step1 + r.wrap.cam * step2, 360,
      `wrap ${r.wrap.crank}T crank + ${r.wrap.cam}T cam must close 360 deg of chain turn`);
    assert.equal(r.linkCount, r.rollers.length, 'one roller per link');
    assert.ok(Math.abs(r.loop - r.linkCount * p) < 1e-9, 'the loop is linkCount links of the pitch');
    for (const key of ['A', 'B']) {
      const s = r.spans[key];
      assert.ok(Number.isInteger(s.links) && s.links > 1, `span ${key} carries a whole number of links`);
      assert.ok(s.takeUp > 1e-9, `span ${key}: a taut chain must not need the links stretched`);
      assert.ok(s.takeUp <= CH.tensionerTravel,
        `span ${key} closure ${s.takeUp.toFixed(4)} cm exceeds the published tensioner travel ${CH.tensionerTravel}`);
      assert.ok(s.distance <= s.links * p, `span ${key} is longer than its ${s.links} rigid links`);
      assert.ok(s.bow.rise > 0 && s.bow.rise < 2, `span ${key} bow ${s.bow.rise} is not a chain deflection`);
    }
    assert.equal(r.linkCount % 2, 0, 'an even link count closes without a bending link');
    assert.ok(gapCutR() > CH.rollerR, 'the machined gap must be bigger than the roller it carries');
  }
  assert.equal(new Set(dc.linkCounts).size, 1, 'all four chains are the same length');
  assert.equal(new Set(dc.wrapCounts).size, 1, 'all four chains wrap the same number of teeth');
  const D = dc.runs[0].D;
  // A spur pair would have to stand at the sum of its pitch radii; the two axes
  // are 36.48 cm apart, so no 3.45 / 6.9 gear pair can ever touch - the chain
  // is not a stylistic choice here, it is the only way this geometry works.
  assert.ok(D > tipRadius(CS.pitchR) + tipRadius(KS.pitchR),
    `a direct gear mesh needs the axes at ${tipRadius(CS.pitchR) + tipRadius(KS.pitchR)} cm or nearer, they stand ${D} cm apart`);
  assert.ok(Math.abs(D - (CS.pitchR + KS.pitchR)) > 25,
    `the pitch radii sum to ${CS.pitchR + KS.pitchR} while the axes stand ${D} apart`);
  const r0 = dc.runs[0];
  console.log(`A1-G2 chain loops: ${dc.chainCount} chains in bands ${dc.bands.join('/')} cm, ${r0.linkCount} links of ${p.toFixed(4)} cm `
    + `each wrapping ${r0.wrap.crank}T crank + ${r0.wrap.cam}T cam (loop ${r0.loop.toFixed(4)} cm), cam axes ${D.toFixed(4)} cm from the crank `
    + `against a ${tipRadius(CS.pitchR) + tipRadius(KS.pitchR)} cm tip-sum and a ${CS.pitchR + KS.pitchR} cm pitch-sum`);
  for (const key of ['A', 'B']) {
    const s = r0.spans[key];
    console.log(`A1-G2 span ${key}: ${s.distance.toFixed(4)} cm between seats on ${s.links} rigid links, take-up ${s.takeUp.toFixed(4)} cm `
      + `of ${CH.tensionerTravel} cm published travel, bow rise ${s.bow.rise.toFixed(4)} cm on a R ${s.bow.R.toFixed(2)} cm arc`);
  }
});

test('A1-G2 four chains, one per DOHC camshaft, each riding its own published band', async () => {
  const { driveContract } = await import('../src/engine/drive.js');
  const dc = driveContract();
  const { group } = await buildDrive();
  group.updateMatrixWorld(true);
  const seen = new Map();
  for (let i = 0; i < chainNames.length; i++) {
    const ch = group.getObjectByName(chainNames[i]);
    assert.ok(ch, `chain group ${chainNames[i]} missing`);
    const bb = new THREE.Box3().setFromObject(ch);
    const lo = BANDS[i], hi = BANDS[i] + KS.width;
    assert.ok(bb.min.x >= lo + CH.bandClr - 1e-6 && bb.max.x <= hi - CH.bandClr + 1e-6,
      `${ch.name}: chain x ${bb.min.x.toFixed(4)}..${bb.max.x.toFixed(4)} outside band ${lo}..${hi} by >= ${CH.bandClr}`);
    assert.equal(count(ch, `${ch.name}-roller-`), dc.runs[i].linkCount,
      `${ch.name}: ${count(ch, `${ch.name}-roller-`)} drawn rollers for the ${dc.runs[i].linkCount} links the measured chain has`);
    console.log(`${ch.name}: drawn x ${bb.min.x.toFixed(4)}..${bb.max.x.toFixed(4)} cm inside its published band ${lo}..${hi} cm, `
      + `${count(ch, `${ch.name}-roller-`)} rollers on the measured ${dc.runs[i].loop.toFixed(4)} cm loop`);
    seen.set(lo, ch.name);
    for (const kind of ['guide', 'tensioner'])
      assert.ok(ch.getObjectByName(`${ch.name}-${kind}`), `${ch.name}: ${kind} missing`);
  }
  assert.equal(seen.size, 4, 'four distinct bands');
  for (let i = 1; i < BANDS.length; i++) {
    const a = group.getObjectByName(chainNames[i - 1]), b = group.getObjectByName(chainNames[i]);
    const pa = new THREE.Box3().setFromObject(a), pb = new THREE.Box3().setFromObject(b);
    assert.ok(pb.min.x - pa.max.x >= CH.bandClr - 1e-6,
      `chains ${a.name} and ${b.name} touch: ${pa.max.x.toFixed(4)} vs ${pb.min.x.toFixed(4)}`);
  }
});

test('A1-G2 the drawn chain is the measured chain: one roller per link, every link exactly the pitch', async () => {
  const { chainLayout, chainPitch } = await import('../src/engine/drive.js');
  const { group } = await buildDrive();
  group.updateMatrixWorld(true);
  const p = chainPitch();
  for (const bank of ['L', 'R']) {
    for (const valve of ['intake', 'exhaust']) {
      const name = `cam-chain-${bank}-${valve}`;
      const ch = group.getObjectByName(name);
      const rollers = [];
      ch.traverse((o) => { if (o.name.startsWith(`${name}-roller-`)) rollers.push(o); });
      const lay = chainLayout(bank, valve);
      assert.equal(rollers.length, lay.linkCount,
        `${name}: ${rollers.length} drawn rollers for ${lay.linkCount} links`);
      let worst = 0;
      for (const o of rollers) worst = Math.max(worst, Math.abs(o.userData.pitch - p));
      assert.ok(worst < 1e-9, `${name}: worst drawn link ${worst.toFixed(9)} cm off the ${p.toFixed(5)} cm pitch`);
      const centres = rollers.map((o) => inPlane(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld)));
      for (let i = 0; i < centres.length; i++) {
        const a = centres[i], b = centres[(i + 1) % centres.length];
        assert.ok(Math.abs(planeDist(a, b) - p) < 1e-6,
          `${name}: drawn roller ${i} to ${i + 1} stands ${planeDist(a, b).toFixed(6)} cm, need ${p.toFixed(6)}`);
      }
    }
  }
});

test('A1-G2 the tooth spaces are machined where the chain engages them, with the roller\'s own air', async () => {
  const { chainLayout, gapCutR } = await import('../src/engine/drive.js');
  const { group } = await buildDrive();
  const vt = await buildValvetrain();
  const crank = await buildCrank();
  group.updateMatrixWorld(true);
  vt.group.updateMatrixWorld(true);
  crank.group.updateMatrixWorld(true);
  let worstAir = 9, leastAir = 9, checked = 0;
  for (const bank of ['L', 'R']) {
    for (const valve of ['intake', 'exhaust']) {
      const name = `cam-chain-${bank}-${valve}`;
      const ch = group.getObjectByName(name);
      const lay = chainLayout(bank, valve);
      const cam = vt.group.getObjectByName(`cam-${bank}-${valve}`);
      const sp = cam.getObjectByName(`cam-sprocket-${bank}-${valve}`);
      const axis = { y: lay.cam.y, z: lay.cam.z };
      const { gaps, tipR, minR } = machinedGaps(sp, axis, KS.teeth, KS.bore);
      assert.ok(Math.abs(minR - KS.bore) < 1e-3,
        `${sp.name}: drawn bore ${minR.toFixed(4)} cm is not the ${KS.bore} cm cam journal it must run on`);
      assert.ok(Math.abs(tipR - (KS.pitchR + chainPitchOf(KS) / 2 - CH.rollerR)) < 1e-3,
        `${sp.name}: drawn tip circle ${tipR.toFixed(4)} cm is not the machined one`);
      assert.equal(gaps.length, KS.teeth, `${sp.name}: ${gaps.length} machined gaps drawn, need ${KS.teeth}`);
      for (const g of gaps) {
        assert.ok(Math.abs(g.rad - gapCutR()) < 1e-3,
          `${sp.name} gap ${g.k}: cutter radius ${g.rad.toFixed(4)} != rollerR + gapClr ${gapCutR()}`);
        assert.ok(Math.abs(Math.hypot(g.cy, g.cz) - KS.pitchR) < 1e-3,
          `${sp.name} gap ${g.k}: cutter centred at radius ${Math.hypot(g.cy, g.cz).toFixed(4)}, need the pitch circle ${KS.pitchR}`);
      }
      // every roller the chain puts on this sprocket
      const onCam = ch.children.filter((o) => o.name.startsWith(`${name}-roller-`) && o.userData.on === 'cam');
      assert.ok(onCam.length >= 2, `${name}: no rollers on the cam sprocket`);
      for (const o of onCam) {
        const c = inPlane(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
        const rel = { y: c.y - lay.cam.y, z: c.z - lay.cam.z };
        let best = 9;
        for (const g of gaps) best = Math.min(best, Math.hypot(rel.y - g.cy, rel.z - g.cz));
        const air = gapCutR() - best - CH.rollerR;
        assert.ok(best + CH.rollerR <= gapCutR(),
          `${name}: roller at ${planeAz(rel).toFixed(2)} deg stands ${best.toFixed(4)} from the gap centre and crosses its wall`);
        worstAir = Math.min(worstAir, air); checked += 1;
        assert.ok(Math.hypot(rel.y, rel.z) < tipR, `${name}: roller stands outside the tip circle it is supposed to ride in`);
      }
      // and the crank side of the same chain
      const lane = crank.group.getObjectByName('crank').getObjectByName('sprocket')
        .getObjectByName(`sprocket-lane-${BANDS_ORDER.indexOf(`cam-${bank}-${valve}`)}`);
      assert.ok(lane, `crank sprocket lane for ${name} missing`);
      const cg = machinedGaps(lane, { y: 0, z: 0 }, CS.teeth, CS.bore);
      assert.ok(Math.abs(cg.minR - CS.bore) < 1e-3,
        `crank lane ${lane.name}: drawn bore ${cg.minR.toFixed(4)} cm is not the ${CS.bore} cm nose spigot it is machined on`);
      assert.equal(cg.gaps.length, CS.teeth, `crank lane ${lane.name}: ${cg.gaps.length} gaps, need ${CS.teeth}`);
      const onCrank = ch.children.filter((o) => o.name.startsWith(`${name}-roller-`) && o.userData.on === 'crank');
      assert.ok(onCrank.length >= 2, `${name}: no rollers on the crank sprocket`);
      for (const o of onCrank) {
        const c = inPlane(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
        let best = 9;
        for (const g of cg.gaps) best = Math.min(best, Math.hypot(c.y - g.cy, c.z - g.cz));
        worstAir = Math.min(worstAir, gapCutR() - best - CH.rollerR); checked += 1;
        assert.ok(best + CH.rollerR <= gapCutR(),
          `${name}: crank roller stands ${best.toFixed(4)} off its gap centre and crosses the machined wall`);
      }
      leastAir = Math.min(leastAir, gapCutR());
    }
  }
  assert.ok(checked >= 4 * (2 + 2), `${checked} engaged rollers measured, too few to call this a drive`);
  assert.ok(worstAir > 0.02, `the tightest machined air around a roller is ${worstAir.toFixed(4)} cm`);
  assert.ok(worstAir <= CH.gapClr + 1e-3,
    `worst air ${worstAir.toFixed(4)} cm exceeds the published running clearance ${CH.gapClr}`);
  function chainPitchOf(sp) { return (2 * Math.PI * sp.pitchR) / sp.teeth; }
});

test('A1-G2 no drawn tooth crosses a drawn roller, and no chain plate shares x with a tooth', async () => {
  const { chainPitch } = await import('../src/engine/drive.js');
  const { group } = await buildDrive();
  const vt = await buildValvetrain();
  const crank = await buildCrank();
  for (const g of [group, vt.group, crank.group]) g.updateMatrixWorld(true);
  const p = chainPitch();
  let worst = 0, worstAt = '';
  for (const bank of ['L', 'R']) {
    for (const valve of ['intake', 'exhaust']) {
      const name = `cam-chain-${bank}-${valve}`;
      const ch = group.getObjectByName(name);
      const i = BANDS_ORDER.indexOf(`cam-${bank}-${valve}`);
      const rollers = ch.children.filter((o) => o.name.startsWith(`${name}-roller-`));
      const cam = vt.group.getObjectByName(`cam-${bank}-${valve}`);
      const meshes = [
        cam.getObjectByName(`cam-sprocket-${bank}-${valve}`),
        crank.group.getObjectByName('crank').getObjectByName('sprocket').getObjectByName(`sprocket-lane-${i}`),
      ];
      const axisOf = [
        { y: rollers[0].userData.axis.y, z: rollers[0].userData.axis.z },
        { y: 0, z: 0 },
      ];
      for (let m = 0; m < meshes.length; m++) {
        const { pts } = profile(meshes[m], axisOf[m]);
        for (const o of rollers) {
          const c = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
          for (const q of pts) {
            const d = Math.hypot(q.w.y - c.y, q.w.z - c.z);
            if (worstAt === '' || d < worst) { worst = d; worstAt = `${name} roller to ${meshes[m].name}`; }
          }
        }
      }
      // side plates vs the tooth lane they have to clear
      const plates = ch.children.filter((o) => o.name.startsWith(`${name}-plates`));
      assert.equal(plates.length, 2, `${name}: a roller chain has two side-plate layers, got ${plates.length}`);
      const lanes = [
        new THREE.Box3().setFromObject(meshes[0]),
        new THREE.Box3().setFromObject(meshes[1]),
      ];
      for (const pl of plates) {
        const pb = new THREE.Box3().setFromObject(pl);
        for (const lb of lanes) {
          // a plate is clear when it lies wholly before or wholly behind the
          // tooth lane it runs beside: the air is then the nearer of the two
          // measured gaps, which is the LARGER of these two signed numbers
          const clear = Math.max(pb.min.x - lb.max.x, lb.min.x - pb.max.x);
          assert.ok(clear >= CH.plateClr - 1e-6,
            `${name} plate x ${pb.min.x.toFixed(4)}..${pb.max.x.toFixed(4)} shares x with a tooth lane ${lb.min.x.toFixed(4)}..${lb.max.x.toFixed(4)} (air ${clear.toFixed(4)})`);
        }
      }
      const plateLayers = plates.map((pl) => new THREE.Box3().setFromObject(pl));
      const inner = Math.min(plateLayers[0].max.x, plateLayers[1].max.x);
      const outer = Math.max(plateLayers[0].min.x, plateLayers[1].min.x);
      assert.ok(outer - inner >= CH.channel - 1e-6,
        `${name}: the channel between its plate layers is ${outer - inner}, need ${CH.channel} for a ${CH.toothW} tooth`);
      assert.ok(outer - inner <= CH.channel + 1e-6, `${name}: channel ${outer - inner} wider than published`);
      const xOf = (b) => `${b.min.x.toFixed(4)}..${b.max.x.toFixed(4)}`;
      console.log(`${name}: two plate layers x ${xOf(plateLayers[0])} and x ${xOf(plateLayers[1])} cm `
        + `leave a ${outer - inner} cm channel for the ${CH.toothW} cm tooth they ride beside`);
      // adjacent rollers on the drawn loop stand one pitch apart: a chain whose
      // own links overlap is not a chain
      let worstJoint = 9;
      for (const o of rollers) {
        const c = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
        for (const q of rollers) {
          if (q === o) continue;
          const e = new THREE.Vector3().setFromMatrixPosition(q.matrixWorld);
          const d = Math.hypot(c.y - e.y, c.z - e.z);
          if (d < worstJoint) worstJoint = d;
        }
      }
      assert.ok(worstJoint >= p - 1e-6,
        `${name}: its closest pair of drawn rollers stands ${worstJoint.toFixed(4)} cm apart, under the ${p.toFixed(4)} cm pitch`);
    }
  }
  assert.ok(worst >= CH.rollerR - 1e-6,
    `a tooth vertex stands ${worst.toFixed(4)} cm from a roller centre - ${worstAt}`);
});

test('A1-G2 the drive is a chain riding in the gaps, not a band over the sprocket tips', async () => {
  const { tipRadius } = await import('../src/engine/drive.js');
  const { group } = await buildDrive();
  group.updateMatrixWorld(true);
  for (const bank of ['L', 'R']) {
    for (const valve of ['intake', 'exhaust']) {
      const name = `cam-chain-${bank}-${valve}`;
      const ch = group.getObjectByName(name);
      const rollers = ch.children.filter((o) => o.name.startsWith(`${name}-roller-`));
      const lay = rollers[0].userData.layout;
      const onCam = rollers.filter((o) => o.userData.on === 'cam');
      const onCrank = rollers.filter((o) => o.userData.on === 'crank');
      const camR = onCam.map((o) => planeDist(inPlane(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld)), lay.cam));
      const crankR = onCrank.map((o) => Math.hypot(o.userData.rel.y, o.userData.rel.z));
      const tipC = tipRadius(CS.pitchR), tipK = tipRadius(KS.pitchR);
      assert.ok(Math.max(...camR) < tipK && Math.max(...crankR) < tipC,
        `${name}: a wrap roller stands outside its sprocket's tip circle - the chain would ride over the teeth`);
      assert.ok(Math.min(...camR) > tipK - CH.rollerR - 1e-6 && Math.min(...crankR) > tipC - CH.rollerR - 1e-6,
        `${name}: a wrap roller is cut deeper than the tip circle minus the roller radius`);
      const perGap = new Map();
      for (const o of rollers) {
        if (o.userData.gap === undefined) continue;
        const k = `${o.userData.on}:${o.userData.gap}`;
        perGap.set(k, (perGap.get(k) ?? 0) + 1);
      }
      for (const [k, n] of perGap)
        assert.equal(n, 1, `machined ${k} carries ${n} rollers: one roller per gap`);
      assert.equal(perGap.size, rollers.filter((o) => o.userData.gap !== undefined).length,
        `${name}: gaps are double-booked`);
    }
  }
});

test('A1-G1 no chain part, sprocket lane or shoe crosses the fore casting plane', async () => {
  const { group } = await buildDrive();
  const crank = await buildCrank();
  const vt = await buildValvetrain();
  for (const g of [group, crank.group, vt.group]) g.updateMatrixWorld(true);
  const FACE = SPEC.head.deckFore ?? SPEC.crank.sprocket.x0; // 28.6: the machined shoulder
  const bb = new THREE.Box3().setFromObject(group);
  assert.ok(bb.min.x >= CS.x0 - 1e-6, `chain drive reaches x ${bb.min.x.toFixed(4)} behind the sprocket plane ${CS.x0}`);
  for (const bank of ['L', 'R']) {
    for (const valve of ['intake', 'exhaust']) {
      const cam = vt.group.getObjectByName(`cam-${bank}-${valve}`);
      const sp = new THREE.Box3().setFromObject(cam.getObjectByName(`cam-sprocket-${bank}-${valve}`));
      assert.ok(sp.min.x >= FACE - 1e-6, `cam sprocket for ${bank} ${valve} reaches ${sp.min.x.toFixed(4)} into the head shoulder at ${FACE}`);
    }
  }
  const lanes = crank.group.getObjectByName('crank').getObjectByName('sprocket');
  assert.ok(lanes, 'crank nose sprocket group missing');
  for (let i = 0; i < BANDS.length; i++) {
    const lane = lanes.getObjectByName(`sprocket-lane-${i}`);
    assert.ok(lane, `crank sprocket lane ${i} missing: four DOHC sprockets need four lanes`);
    const lb = new THREE.Box3().setFromObject(lane);
    assert.ok(Math.abs(lb.min.x - (BANDS[i] + KS.width / 2 - CH.toothW / 2)) < 1e-3,
      `crank lane ${i} sits at ${lb.min.x.toFixed(4)}..${lb.max.x.toFixed(4)}, not centred in band ${BANDS[i]}`);
  }
  assert.equal(count(lanes, 'sprocket-lane-'), 4, 'one 18-tooth lane per chain');
});

test('A1-G1 the chain holds its pose, its link length and its gap lock through a full 720 deg cycle', async () => {
  const { driveContract, chainPose, chainPitch, gapCutR, wrapRadius } = await import('../src/engine/drive.js');
  const dc = driveContract();
  const p = chainPitch();
  let worstLink = 0, worstSeat = 0, worstAir = 9, seats = 0;
  let takeMin = 9, takeMax = 0, hops = 0;
  const seenWrap = new Map();
  const seenHop = new Set();
  for (let theta = 0; theta < 720; theta += 2) {
    for (const lay of dc.runs) {
      const pose = chainPose(lay, theta);
      assert.equal(pose.rollers.length, lay.linkCount, `link count changed at crank ${theta}`);
      const c1 = wrapRadius(CS.teeth), c2 = wrapRadius(KS.teeth);
      for (const r of pose.rollers) {
        if (r.on === 'crank') {
          assert.ok(Math.abs(planeDist(r, { y: 0, z: 0}) - c1) < 1e-6,
            `crank wrap roller left the wrap circle at crank ${theta}`);
        } else if (r.on === 'cam') {
          assert.ok(Math.abs(planeDist(r, lay.cam) - c2) < 1e-6,
            `cam wrap roller left the wrap circle at crank ${theta}`);
        }
      }
      for (const l of pose.links) worstLink = Math.max(worstLink, Math.abs(l.chord - p));
      for (const key of ['A', 'B']) {
        const s = pose.spans[key];
        takeMin = Math.min(takeMin, s.takeUp);
        takeMax = Math.max(takeMax, s.takeUp);
        assert.ok(s.takeUp > 1e-9 && s.takeUp <= CH.tensionerTravel,
          `span ${key} closure ${s.takeUp.toFixed(4)} at crank ${theta} outside the published travel ${CH.tensionerTravel}`);
      }
      // the drawn sprockets turn at the ratio the teeth realise: crank theta,
      // cam theta/2. The chain's seats must sit in those rotated gaps.
      for (const r of pose.rollers) {
        if (r.gap === undefined) continue;
        seats += 1;
        const rel = r.on === 'cam' ? { y: r.y - lay.cam.y, z: r.z - lay.cam.z } : r;
        const gap = r.on === 'cam' ? pose.gaps.cam[r.gap] : pose.gaps.crank[r.gap];
        const off = Math.hypot(rel.y - gap.y, rel.z - gap.z);
        worstSeat = Math.max(worstSeat, off);
        worstAir = Math.min(worstAir, gapCutR() - off - CH.rollerR);
      }
      seenWrap.set(`${pose.wrap.crank}+${pose.wrap.cam}`, (seenWrap.get(`${pose.wrap.crank}+${pose.wrap.cam}`) ?? 0) + 1);
      seenHop.add(`${pose.engagement.h1}:${pose.engagement.h2}`);
      hops = seenHop.size;
    }
  }
  // A rigid-link chain seats on the polygon through the gap centres, not on the
  // arc-pitch circle the gaps are machined from, so the seating offset is the
  // polygon action - derived here from the published pitch and tooth counts,
  // never typed - and it has to fit inside the air the gaps are cut with.
  const polygonAction = Math.max(
    wrapRadius(CS.teeth) - CS.pitchR,
    wrapRadius(KS.teeth) - KS.pitchR,
  );
  console.log(`A1-G2 720 deg cycle at 2 crank degrees x 4 chains: seated rollers ${seats}, worst seating offset ${worstSeat.toFixed(6)} cm = the polygon action ${polygonAction.toFixed(6)} cm, `
    + `tightest roller air inside a machined gap ${worstAir.toFixed(4)} cm of the ${CH.gapClr} cm published clearance, `
    + `worst link error ${worstLink.toFixed(9)} cm of the ${p.toFixed(4)} cm pitch, take-up band ${takeMin.toFixed(4)}..${takeMax.toFixed(4)} cm of ${CH.tensionerTravel} cm travel, `
    + `engagement steps ${[...seenWrap.keys()].join('/')}, wrap-centre hops ${hops}`);
  assert.ok(worstLink < 1e-6, `worst drawn link off the pitch over 720 deg: ${worstLink.toFixed(9)} cm`);
  assert.ok(Math.abs(worstSeat - polygonAction) < 1e-9,
    `worst roller-to-gap seating offset ${worstSeat.toFixed(9)} cm is not the polygon action ${polygonAction.toFixed(9)} cm`);
  assert.ok(worstSeat <= gapCutR() - CH.rollerR + 1e-9,
    `seating offset ${worstSeat.toFixed(9)} cm exceeds the ${gapCutR() - CH.rollerR} cm the gaps are cut with`);
  assert.ok(worstAir > 0.02, `tightest roller air over the cycle: ${worstAir.toFixed(4)} cm`);
  assert.ok(seats >= 4 * 720 / 2 * 2, `${seats} seated rollers measured over the cycle`);
  for (const [k, n] of seenWrap) assert.ok(n > 0, k);
});

test('A1-G2 the guide and the tensioner ride the two bows the closure needs', async () => {
  const { driveContract, chainPose } = await import('../src/engine/drive.js');
  const { group } = await buildDrive();
  group.updateMatrixWorld(true);
  const dc = driveContract();
  for (const lay of dc.runs) {
    const name = `cam-chain-${lay.bank}-${lay.valve}`;
    const ch = group.getObjectByName(name);
    const guide = ch.getObjectByName(`${name}-guide`);
    const shoe = ch.getObjectByName(`${name}-tensioner`);
    assert.ok(guide.userData.onSpan && shoe.userData.onSpan, `${name}: guide/shoe not assigned to a span`);
    assert.notEqual(guide.userData.onSpan, shoe.userData.onSpan, `${name}: guide and tensioner on the same span`);
    const pose = chainPose(lay, 0);
    for (const [kind, obj, spanKey] of [['guide', guide, guide.userData.onSpan], ['tensioner', shoe, shoe.userData.onSpan]]) {
      const s = pose.spans[spanKey];
      const apex = s.apex;
      const c = new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
      const d = Math.hypot(c.y - apex.y, c.z - apex.z);
      assert.ok(d < 1e-3, `${name} ${kind} is ${d.toFixed(4)} cm off the bow apex it is supposed to ride`);
      assert.ok(Math.abs(obj.userData.padRise - s.bow.rise) < 1e-6,
        `${name} ${kind} pad rise ${obj.userData.padRise} != measured span closure rise ${s.bow.rise}`);
      assert.ok(s.takeUp <= CH.tensionerTravel || kind === 'guide',
        `${name}: the guide span closure ${s.takeUp.toFixed(4)} needs the tensioner`);

      // The pad has to be machined CLEAR of the chain it rides, and it has to
      // stand where the bow says - not hovering somewhere safe and useless.
      // Both bounds come from the drawn solid and the span's own arc numbers.
      const pad = obj.children.find((o) => o.isMesh);
      assert.ok(pad, `${name} ${kind}: no pad solid drawn on its mount`);
      const pg = pad.geometry.attributes.position;
      let loY = 9, hiY = -9, loZ = 9, hiZ = -9;
      for (let i = 0; i < pg.count; i++) {
        loY = Math.min(loY, pg.getY(i)); hiY = Math.max(hiY, pg.getY(i));
        loZ = Math.min(loZ, pg.getZ(i)); hiZ = Math.max(hiZ, pg.getZ(i));
      }
      const run = hiY - loY;
      const inv = new THREE.Matrix4().copy(pad.matrixWorld).invert();
      let air = 9;
      for (const o of ch.children.filter((x) => x.name.startsWith(`${name}-roller-`))) {
        const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv);
        // the pad only ever turns about world X, so a roller (its swept volume a
        // cylinder of rollerR along that same axis) reduces to its centre point
        // standing off the pad rectangle in the (y, z) plane
        const dy = Math.max(Math.abs(p.y) - hiY, Math.abs(p.y) - -loY, 0);
        const dz = p.z > hiZ ? p.z - hiZ : (p.z < loZ ? loZ - p.z : 0);
        air = Math.min(air, Math.hypot(dy, dz) - CH.rollerR);
      }
      assert.ok(air >= CH.plateClr - 1e-9,
        `${name} ${kind}: its pad stands only ${air.toFixed(4)} cm clear of the rollers it rides (need the published ${CH.plateClr} cm air)`);
      const sag = s.bow.R - Math.sqrt(s.bow.R * s.bow.R - (run / 2) * (run / 2));
      assert.ok(air <= CH.plateClr + sag + 1e-6,
        `${name} ${kind}: its pad stands ${air.toFixed(4)} cm off the chain when the bow lets it stand at most ${CH.plateClr + sag} - it is not riding its span`);
      console.log(`${name} ${kind} on span ${spanKey}: pad face ${pad.userData.faceGap} cm off the roller centres, `
        + `pad run ${run.toFixed(4)} cm sagging ${sag.toFixed(4)} cm on the span's R ${s.bow.R.toFixed(2)} cm bow, `
        + `tightest pad-to-roller air ${air.toFixed(4)} cm against the published ${CH.plateClr} cm, in ${pad.material.name}`);
    }
  }
});

// ---------------------------------------------------------------------------
// P1-G7 / A1-G7 OHV clause (issue #8 addendum item 1): THE BUILD SWITCH.
// A DOHC head and an OHV block are two builds of one engine, and the tree may
// name either only through src/engine/layout.js, which reads the switch
// published in SPEC.build.variant. These laws gate the CONTRACT, not a drawing:
// the counts, the 2:1 drive, the axis placement an OHV cam has to stand at, the
// outline a clearance law has to read, and the fact that the OHV valvetrain is
// published but NOT drawn - so no later row can call it built. Placement
// numbers are the ones issue #16 measures against this casting.
// ---------------------------------------------------------------------------

const OHV_LAW = 'P1-G7/A1-G7 the OHV build contract';

const ohvLayout = async () => await import('../src/engine/layout.js');

test(`${OHV_LAW}: the switch is published, names exactly two variants, and every valvetrain count derives from it`, async () => {
  const L = await ohvLayout();
  assert.equal(SPEC.build.variant, 'dohc', 'the shipped build has to say which variant it is');
  assert.deepEqual(Object.keys(SPEC.variants).sort(), ['dohc', 'ohv'],
    `SPEC.variants carries ${Object.keys(SPEC.variants || {}).join(', ')}; the addendum promises a DOHC default beside an OHV small-block`);
  const banks = Object.keys(SPEC.banks).length;
  const valves = SPEC.cylinders.length * 2;
  assert.equal(L.cams('dohc'), banks * 2, `the DOHC build runs one cam line per bank side, so ${banks * 2}`);
  assert.equal(L.cams('ohv'), 1, 'the OHV build runs ONE central cam, not a pair per bank');
  assert.equal(L.cams(), L.cams(SPEC.build.variant), 'cams() with no argument has to read the published switch');
  for (const id of ['dohc', 'ohv']) {
    assert.equal(L.lobes(id), valves, `${id}: ${valves} valves need ${valves} lobes`);
    assert.equal(L.lobes(id) % L.cams(id), 0, `${id}: the ${L.lobes(id)} lobes have to divide evenly over ${L.cams(id)} cam(s)`);
  }
  assert.equal(L.lobes('ohv'), 16, 'the addendum names a central 16-lobe cam');
  assert.deepEqual(L.followers('dohc'), { lifters: 0, pushrods: 0, rockers: 0, covers: 0, valves: 16, springs: 16 },
    'the DOHC build rides lobes and buckets: it casts and draws no lifters, pushrods, rockers or rocker '
    + 'covers, and it does owe the 16 valves and 16 springs it draws');
  assert.deepEqual(L.followers('ohv'), { lifters: 16, pushrods: 16, rockers: 16, covers: 2, valves: 16, springs: 16 },
    'the OHV build owes one lifter, one pushrod and one rocker per valve, one cover per bank, and the '
    + '16 valves and 16 springs its head seats: issue #51 option B publishes the valve families as '
    + 'owed so the gap the screenshot gate counts is a declared gap of this variant');
  assert.throws(() => L.cams('flathead'), /unknown build variant "flathead"/,
    'a switch value nobody published has to be refused by name, not answered with a silent default');
  console.log(`${OHV_LAW} counts: switch ${SPEC.build.variant}; dohc ${L.cams('dohc')} cams / ${L.lobes('dohc')} lobes / `
    + `${JSON.stringify(L.followers('dohc'))}; ohv ${L.cams('ohv')} cam / ${L.lobes('ohv')} lobes / ${JSON.stringify(L.followers('ohv'))}`);
});

test(`${OHV_LAW}: the OHV variant drives its single central cam 2:1 from the crank on the two published pitch circles and the shared chain pitch`, async () => {
  const L = await ohvLayout();
  const { chainPitch } = await import('../src/engine/drive.js');
  const d = L.drive('ohv');
  assert.equal(d.crankTeeth, CS.teeth, 'the crank end of the OHV drive is the published crank sprocket');
  assert.equal(d.crankPitchR, CS.pitchR, 'the crank end of the OHV drive is the published crank pitch circle');
  assert.equal(d.camTeeth, CS.teeth * SPEC.cam.halfSpeedRatio,
    `the cam end has to carry twice the crank's ${CS.teeth} teeth for the published ${SPEC.cam.halfSpeedRatio}:1`);
  assert.equal(d.camPitchR, CS.pitchR * SPEC.cam.halfSpeedRatio,
    `and twice the crank's ${CS.pitchR} cm pitch circle, or the two ends stop sharing one chain pitch`);
  assert.equal(d.camTeeth, KS.teeth, 'the OHV cam sprocket is the published cam sprocket, not a second one');
  assert.equal(d.camPitchR, KS.pitchR, 'the OHV cam sprocket runs on the published cam pitch circle');
  assert.equal(d.camBore, KS.bore, 'and it is bored on the cam journal the published sprocket hub presses onto');
  const pitch = chainPitch();
  assert.ok(Math.abs(d.pitch - pitch) < 1e-12,
    `the OHV drive has to ride the same ${pitch.toFixed(13)} cm pitch the DOHC chains ride, measured ${d.pitch}`);
  const Cc = L.ohvCam().belowCrankCm;
  assert.ok(Cc > d.camPitchR + 0.5, `a cam stood ${Cc} cm from the crank cannot carry a ${d.camPitchR} cm pitch circle`);
  const alpha = Math.asin((d.camPitchR - d.crankPitchR) / Cc);
  const span = Math.hypot(Cc, 0) * Math.cos(alpha);
  const loop = 2 * span
    + ((Math.PI - 2 * alpha) / (2 * Math.PI)) * 2 * Math.PI * d.crankPitchR
    + ((Math.PI + 2 * alpha) / (2 * Math.PI)) * 2 * Math.PI * d.camPitchR;
  const links = loop / pitch;
  const whole = Math.round(links);
  assert.ok(Math.abs(links - whole) * pitch <= CH.tensionerTravel + 1e-9,
    `the loop the published pitch circles and ${Cc} cm of centre distance describe is ${links.toFixed(3)} links, `
    + `${(Math.abs(links - whole) * pitch).toFixed(3)} cm off a whole ${whole} links - more take-up than the published ${CH.tensionerTravel} cm tensioner travel gives`);
  console.log(`${OHV_LAW} drive: ${d.crankTeeth}T/${d.camTeeth}T at ${d.crankPitchR}/${d.camPitchR} cm pitch circles `
    + `on ${pitch.toFixed(13)} cm pitch, span ${span.toFixed(4)} cm at ${Cc} cm centre distance, `
    + `wrap ${(((Math.PI - 2 * alpha) / (2 * Math.PI)) * CS.teeth).toFixed(2)}/${(((Math.PI + 2 * alpha) / (2 * Math.PI)) * KS.teeth).toFixed(2)} whole teeth, `
    + `loop ${links.toFixed(3)} links against ${whole} with ${CH.tensionerTravel} cm of take-up`);
});

test(`${OHV_LAW}: the published OHV cam axis clears everything that swings past it in the crankcase, read against the widest outline the cam has`, async () => {
  const L = await ohvLayout();
  const { bankUp } = await import('../src/engine/spec.js');
  const { pistonAlong } = await import('../src/engine/timing.js');
  const cam = L.ohvCam();
  const Cc = cam.belowCrankCm;
  const tunnel = L.camTunnel('ohv');
  const worst = L.worstOutlineR('ohv');
  const K = SPEC.crank;
  const swings = [
    ['connecting-rod big end', K.radius + SPEC.rod.bigEndRadius],
    ['counterweight lobe tip', K.counterRadius],
    ['crank pin sweep', K.radius + K.pinRadius],
  ];
  const margins = [];
  for (const [name, sweep] of swings) {
    const air = Cc - sweep - worst;
    assert.ok(air >= 0.4,
      `a cam stood ${Cc} cm below the crank centre leaves the ${name} (sweeps ${sweep.toFixed(2)} cm) only `
      + `${air.toFixed(3)} cm past its widest outline ${worst.toFixed(4)} cm - the OHV placement needs 0.4 cm`);
    const columnAir = Cc - sweep - tunnel.faceR;
    assert.ok(columnAir >= 0.4,
      `at a bearing column bored to ${tunnel.faceR.toFixed(2)} cm the ${name} keeps ${columnAir.toFixed(3)} cm, `
      + `and the lobes swing in the open valley between the columns`);
    margins.push(`${name} ${air.toFixed(3)}/${columnAir.toFixed(3)}`);
  }
  // The liner is the tunnel this block casts, not the axis it is bored on.
  const clampSeg = (p, a, b) => {
    const ab = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / (ab[0] * ab[0] + ab[1] * ab[1])));
    return Math.hypot(p[0] - a[0] - t * ab[0], p[1] - a[1] - t * ab[1]);
  };
  const axis = [0, -Cc];
  const linerReadings = [];
  for (const bank of Object.keys(SPEC.banks)) {
    const u = bankUp(bank).slice(1);
    const near = clampSeg(axis, [SPEC.block.boreStartA * u[0], SPEC.block.boreStartA * u[1]],
      [SPEC.block.deckA * u[0], SPEC.block.deckA * u[1]]);
    const cast = near - SPEC.block.boreShellRadius;
    assert.ok(cast - worst >= 0.3,
      `bank ${bank}: the cam's widest outline stands only ${(cast - worst).toFixed(3)} cm clear of the nearest `
      + `liner material this block casts (${near.toFixed(3)} cm to the bored tunnel, shell radius ${SPEC.block.boreShellRadius})`);
    const axisLine = Math.abs(axis[0] * u[1] - axis[1] * u[0]) - SPEC.block.boreShellRadius;
    assert.ok(axisLine > 0, `bank ${bank}: the cam axis stands inside the bored liner axis line itself (${axisLine.toFixed(3)} cm) - the tunnel would swallow it`);
    assert.ok(cast > axisLine,
      `bank ${bank}: the reading that gates is the clamped tunnel (${cast.toFixed(3)} cm), not the infinite bored axis (${axisLine.toFixed(3)} cm)`);
    linerReadings.push(`${bank} tunnel material ${cast.toFixed(3)} cm / bored-axis line ${axisLine.toFixed(3)} cm`);
  }
  // The piston skirt bottom disc, read at its own lowest published pose.
  let skirtWorst = Infinity;
  let skirtBank = '';
  for (const cyl of SPEC.cylinders) {
    const u = bankUp(cyl.bank).slice(1);
    let lowest = Infinity;
    for (let th = 0; th < 720; th += 1) lowest = Math.min(lowest, pistonAlong(cyl, th));
    const s = lowest - SPEC.piston.skirtLength;
    const near = Math.hypot(axis[0] - s * u[0], axis[1] - s * u[1]) - SPEC.piston.radius;
    if (near < skirtWorst) { skirtWorst = near; skirtBank = `cyl ${cyl.num} (${cyl.bank}) at ${lowest.toFixed(3)} cm up its bore`; }
  }
  skirtWorst -= worst;
  assert.ok(skirtWorst >= 0.3,
    `the cam's widest outline ${worst.toFixed(4)} cm stands ${skirtWorst.toFixed(3)} cm clear of the nearest piston `
    + `skirt bottom (${skirtBank}, skirt ${SPEC.piston.skirtLength} cm below the pin, radius ${SPEC.piston.radius}) - 0.3 cm needed`);
  // And the consequence this casting cannot dodge: the bored tunnel breaks below
  // the face the pan rails and the test stand are built on.
  const floorZ = cam.tunnelFloorZ;
  assert.ok(Math.abs(floorZ - (-Cc - tunnel.faceR)) < 1e-9,
    `the tunnel floor has to be the published centre distance plus the machined face, measured ${floorZ}`);
  const below = -floorZ - SPEC.block.caseOuterRadius;
  assert.ok(below > 0, `row A1-G6 has to fix this before the OHV cam can be cast: the bored tunnel floor at ${floorZ} cm `
    + `stands ${below.toFixed(2)} cm below the crankcase drum this tree casts (caseOuterRadius ${SPEC.block.caseOuterRadius}), `
    + `and ${(-floorZ - SPEC.block.panRailZ).toFixed(2)} cm below the pan-rail face at ${SPEC.block.panRailZ}`);
  assert.equal(SPEC.variants.ohv.drawn, true, 'every law in this block reads the OHV cam tunnel as cast iron: the variant has to say so');
  console.log(`${OHV_LAW} placement: C ${Cc} cm on the bisector, tunnel bore ${tunnel.boreR.toFixed(4)} / face ${tunnel.faceR.toFixed(4)} / floor ${floorZ.toFixed(2)} cm, `
    + `widest outline ${worst.toFixed(4)} cm; swings ${margins.join('; ')} (lobe sweep / bearing column); `
    + `liners ${linerReadings.join('; ')}; skirt bottom ${skirtWorst.toFixed(3)} cm; tunnel floor ${below.toFixed(2)} cm under caseOuterRadius ${SPEC.block.caseOuterRadius}`);
});

test(`${OHV_LAW}: a cam clearance law reads the widest outline the cam can present, and a base-circle law reports a clearance the cam does not have`, async () => {
  const L = await ohvLayout();
  const { lobeProfileRadius, lobeHalfCamDeg, camLiftCm } = await import('../src/engine/timing.js');
  const { noseR } = await import('../src/engine/bearings.js');
  const base = SPEC.head.camBaseRadius;
  const R = SPEC.variants.ohv.rockerRatio;
  const dohc = { lift: camLiftCm('dohc'), nose: L.noseMaxRadius('dohc') };
  const ohv = { lift: camLiftCm('ohv'), nose: L.worstOutlineR('ohv') };
  assert.ok(Math.abs(dohc.nose - noseR) < 1e-9,
    `the DOHC cam's widest outline is the ground nose the bearing stack already publishes (${noseR}), measured ${dohc.nose}`);
  assert.ok(Math.abs(ohv.nose - Math.max(lobeProfileRadius('intake', 0, ohv.lift), lobeProfileRadius('exhaust', 0, ohv.lift))) < 1e-9,
    `the widest outline this variant's 16-lobe cam can present in ANY direction is the ground nose of its own lobes on its own ${ohv.lift.toFixed(4)} cm grind`);
  assert.ok(Math.abs(ohv.nose - L.noseMaxRadius('ohv')) < 1e-9, 'worstOutlineR and noseMaxR are one published number per variant, not two tunable ones');
  assert.ok(Math.abs(ohv.lift * R - SPEC.valves.maxLift) < 1e-12,
    `the OHV grind of ${ohv.lift.toFixed(4)} cm over the ${R}:1 rocker restores ${ohv.lift.toFixed(4)} x ${R} = ${(ohv.lift * R).toFixed(4)} cm, not the published ${SPEC.valves.maxLift} cm of valve lift`);
  assert.ok(ohv.nose < dohc.nose,
    `a rocker ratio of ${R}:1 has to move this variant's nose inwards: measured ${ohv.nose.toFixed(4)} against the DOHC nose ${dohc.nose.toFixed(4)} its buckets ride directly`);
  assert.ok(Math.abs(L.bestOutlineR() - base) < 1e-9, 'and the narrowest either cam presents is the base circle it is ground on');
  assert.ok(ohv.nose > L.bestOutlineR(), 'if the two were equal the direction would not matter, and it does');
  const halfCam = lobeHalfCamDeg('intake');
  assert.ok(Math.abs(lobeProfileRadius('intake', halfCam, ohv.lift) - base) < 1e-6,
    `a lobe is a base circle with a nose on it: ${halfCam.toFixed(2)} cam degrees off its nose it has to be back on ${base}`);
  const gap = ohv.nose - L.bestOutlineR();
  const baseCircleLaw = SPEC.crank.radius + SPEC.rod.bigEndRadius + L.bestOutlineR();
  const realLaw = SPEC.crank.radius + SPEC.rod.bigEndRadius + ohv.nose;
  assert.ok(Math.abs(realLaw - baseCircleLaw - gap) < 1e-9, 'the two readings differ by exactly the nose over the base circle');
  assert.ok(realLaw > baseCircleLaw,
    `a law that clears the rod big end against the base circle (${baseCircleLaw.toFixed(3)} cm of centre distance) `
    + `asks for ${gap.toFixed(3)} cm less than the same law reading the outline the cam actually presents (${realLaw.toFixed(3)} cm)`);
  console.log(`${OHV_LAW} outline: base circle ${L.bestOutlineR().toFixed(4)} cm, DOHC nose ${dohc.nose.toFixed(4)} cm (${dohc.lift} cm grind), `
    + `OHV nose ${ohv.nose.toFixed(4)} cm (${ohv.lift.toFixed(4)} cm grind on a ${R}:1 rocker), `
    + `direction worth ${gap.toFixed(4)} cm of centre distance; rod-big-end floor ${baseCircleLaw.toFixed(3)} cm as a base-circle law, `
    + `${realLaw.toFixed(3)} cm as the law this row gates`);
});

test(`${OHV_LAW}: the OHV valvetrain is drawn where its host iron is cast, and every family still owed is named`, async () => {
  const L = await ohvLayout();
  const owed = L.followers('ohv');
  assert.equal(SPEC.variants.ohv.drawn, true, 'the block machines the 16 lifter bores and the build draws the 16 followers that stand in them: the switch has to say so');
  const pending = SPEC.variants.ohv.pendingHardware;
  assert.ok(Array.isArray(pending), 'SPEC.variants.ohv.pendingHardware is not a list a reader can check');
  for (const p of pending) {
    assert.ok(owed[p.family] > 0, `pendingHardware names "${p.family}", which this variant's own contract does not owe (${JSON.stringify(owed)})`);
    assert.ok(/^#\d+$/.test(p.issue), `pendingHardware family "${p.family}" is not tied to an open issue: "${p.issue}"`);
    assert.ok(p.why && p.why.length > 10, `pendingHardware family "${p.family}" names no reason a reader can check`);
  }
  // the DOHC build beside it: four camshafts, buckets, and no lifter in it
  const dohc = (await buildValvetrain('dohc')).group;
  const wantDOHC = [...L.camGroupNames('dohc')].sort();
  assert.equal(wantDOHC.length, L.cams('dohc'), 'the switch has to name as many camshafts as it counts');
  for (const name of wantDOHC) assert.ok(dohc.getObjectByName(name), `the DOHC switch names the camshaft "${name}" and the drawn valve train has no such part`);
  // read the semantic kind, not a name prefix: 'cam-sprocket-*' shares the
  // prefix with 'cam-L-intake' and would poison a prefix-only filter
  const drawnDOHC = new Set();
  dohc.traverse((o) => { if (o.userData && o.userData.part === 'camshaft' && o.parent) drawnDOHC.add(o.parent.name); });
  assert.deepEqual([...drawnDOHC].sort(), wantDOHC,
    `the camshafts drawn in the DOHC valve train ${[...drawnDOHC].sort().join(', ')} have to be exactly the ones the switch names, ${wantDOHC.join(', ')}`);
  let dohcLifters = 0;
  dohc.traverse((o) => { if (o.name.toLowerCase().includes('lifter')) dohcLifters += 1; });
  assert.equal(dohcLifters, 0, `the DOHC build draws ${dohcLifters} lifter(s): that variant rides buckets on its overhead cams, not lifters in a block gallery`);

  // the OHV build: the one cam the switch names plus the followers its bores hold
  const ohv = (await buildValvetrain('ohv')).group;
  const wantOHV = [...L.camGroupNames('ohv')].sort();
  assert.equal(wantOHV.length, L.cams('ohv'), 'the OHV switch has to name as many camshafts as it counts');
  for (const name of wantOHV) assert.ok(ohv.getObjectByName(name), `the OHV switch names the camshaft "${name}" and the drawn valve train has no such part`);
  const G = L.ohvLifterGallery();
  const bores = Object.values(G.banks).flatMap((b) => b.bores.map((o) => o.name)).sort();
  const lifters = [];
  ohv.traverse((o) => { if (o.userData && o.userData.part === 'lifter') lifters.push(o.name); });
  assert.deepEqual(lifters.sort(), bores,
    `the lifters drawn in the OHV valve train (${lifters.length}: ${lifters.slice(0, 3).join(', ')}...) have to be exactly the ${bores.length} bores the block machines`);
  assert.equal(lifters.length, owed.lifters, `the OHV build draws ${lifters.length} lifters for the ${owed.lifters} its own contract counts`);
  // Slice 8J (issue #51 option A): the list is now MEASURED. pendingHardware has
  // to name exactly the families this build does not draw - a family listed while
  // drawn, or a gap drawn while unlisted, is a spec that has drifted from the
  // scene it describes. test/ohv-valve.test.mjs measures the same invariant off
  // the drawn metal; this law is the spec-side half.
  const drawnCount = (re) => {
    let n = 0;
    ohv.traverse((o) => { if (o.isMesh && re.test(o.name)) n += 1; });
    return n;
  };
  const drawnGroups = (re) => {
    const s = new Set();
    ohv.traverse((o) => { if (o.isGroup && re.test(o.name)) s.add(o.name); });
    return s.size;
  };
  const FAMILY_RE = {
    lifters: /^lifter-cyl/, valves: /^valve-cyl\d+-(intake|exhaust)$/, springs: /^spring-cyl\d+-(intake|exhaust)$/,
    pushrods: /^pushrod-/, rockers: /^rocker(?!-cover)/, covers: /^rocker-cover-[LR]$/,
  };
  // Rocker covers are head iron: src/render/heads.js bolts one per bank onto that casting's
  // crown, so the family has to be measured off the build that draws it. Off the valve train it
  // reads 0 for as long as the covers exist - the exact drift this law exists to refuse (slice
  // 8N, issue #46). Counted as members, not as their walls/feet/bolts, because the contract
  // owes one cover per bank (layout.js followers().covers = Object.keys(SPEC.banks).length).
  const ohvVariant = 'ohv';
  const ohvMats = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshStandardMaterial({ name: String(k) })) });
  const ohvHeadIron = createHeads(ohvMats, ohvVariant).group;
  ohvHeadIron.updateMatrixWorld(true);
  const drawn = {
    lifters: lifters.length, valves: drawnGroups(FAMILY_RE.valves), springs: drawnCount(FAMILY_RE.springs),
    pushrods: drawnCount(FAMILY_RE.pushrods), rockers: drawnCount(FAMILY_RE.rockers),
    covers: (() => { let n = 0; ohvHeadIron.traverse((o) => { if (FAMILY_RE.covers.test(o.name)) n += 1; }); return n; })(),
  };
  for (const [familyName, n] of Object.entries(drawn)) {
    const listed = pending.some((p) => p.family === familyName);
    assert.equal(listed, n === 0,
      `pendingHardware ${listed ? 'names' : 'does not name'} "${familyName}" while the OHV build draws ${n} of them: the list has to be the measured gap`);
    if (n > 0) assert.equal(n, owed[familyName], `the OHV build draws ${n} ${familyName} for the ${owed[familyName]} its own contract counts`);
  }
  const named = pending.map((p) => p.family).sort();
  assert.deepEqual(named, Object.keys(drawn).filter((k) => drawn[k] === 0).sort(),
    `pendingHardware has to name exactly the valvetrain families the OHV build does not draw, measured ${named.join(', ')}`);
  // Slice 8N (issue #16, #46): an empty list is only honest when the build draws everything the
  // contract owes. drawn: true beside a family the contract counts and the tree draws none of
  // would leave the gap unlisted and invisible in the record, so the emptiness is measured here
  // rather than asserted away from the old "pending.length > 0" line - which refused an honest
  // empty list and nothing else.
  if (pending.length === 0) {
    for (const [familyName, want] of Object.entries(owed))
      assert.equal(drawn[familyName], want,
        `pendingHardware is empty while the contract owes ${want} ${familyName} and the build draws ${drawn[familyName] ?? 'nothing'}: an empty gap list has to be earned by drawing the whole train`);
  }
  for (const family of named) {
    const p = pending.find((e) => e.family === family);
    assert.ok(/#16|#51|#45/.test(p.issue), `the "${family}" family is tied to ${p.issue}: the issue that owes it and the issue whose iron it waits on`);
  }
  // a pending family may not appear in the scene at all: hardware may not appear
  // before the iron that houses it is cast. The families that ARE drawn are
  // counted against the contract instead of refused.
  const PENDING_WORDS = { pushrods: ['pushrod', 'push-rod'], rockers: ['rocker'], covers: ['cover'] };
  // Slice 8L-a (issue #46) draws the pushrods and casts their gallery, so the list
  // this law refuses is the list the spec actually names - a family that has been
  // closed is measured against the contract above, not refused out of the scene.
  for (const [familyName, words] of Object.entries(PENDING_WORDS).filter(([f]) => named.includes(f))) {
    for (const word of words) {
      let hits = 0;
      ohv.traverse((o) => { if (o.name.toLowerCase().includes(word) || (o.userData && String(o.userData.kind || '').toLowerCase().includes(word))) hits += 1; });
      assert.equal(hits, 0, `the OHV build draws ${hits} part(s) for "${word}" while SPEC.variants.ohv.pendingHardware names that family owed: `
        + `hardware may not appear in the scene before the iron that houses it is cast`);
    }
  }
  // the families this build DOES draw have to answer the words the record and the
  // inspection menu use for them, at the count the contract owes
  for (const [word, want] of [['valve-', owed.valves], ['spring', owed.springs]]) {
    const groups = new Set();
    ohv.traverse((o) => { if (o.name.toLowerCase().includes(word)) groups.add(o.name.replace(/-(head|stem|retainer)$/, '')); });
    assert.equal(groups.size, want, `the OHV build answers "${word}" with ${groups.size} part(s) for the ${want} its own contract counts`);
  }
  console.log(`${OHV_LAW} drawn: switch ${SPEC.build.variant} -> dohc ${wantDOHC.join(', ')} with buckets, ohv ${wantOHV.join(', ')} with ${lifters.length} lifters in ${bores.length} bores; `
    + `still owed and named: ${pending.map((p) => `${p.family} (${owed[p.family]}, ${p.issue})`).join(', ')}`);
});

// ---------------------------------------------------------------------------
// SLICE 8C-3b (issue #16 option B, GATES A1-G6 / P1-G7 / A1-G7): the followers
// that ride the gallery slice 8C-3a machined. Written RED first: every law in
// this block measures a part that does not exist at the commit this block is
// committed at, and each was proven red on its own evidence before anything was
// implemented (tmp/v8-8c3b-red1.out).
//
// What this block does NOT close: the 16 pushrods, 16 rockers and 2 rocker
// covers the same contract owes (slice 8C-3c), and the drilling that feeds this
// gallery (row A1-G4, issue #16). SPEC.variants.ohv.drawn stays false until the
// whole train is drawn, and the laws that gate that switch say so.
// ---------------------------------------------------------------------------
const TRAIN = 'OHV-TRAIN';
const CORNER = 1e-4; // a float32 vertex can only hold a float64 machined value this closely

const ohvBuilt = async () => {
  const { createValvetrain } = await import('../src/render/valvetrain.js');
  const mats = {};
  for (const n of ['camShaft', 'camLobe', 'bucket', 'springSteel', 'valveIntake', 'valveExhaust', 'fastenerDark', 'chainSteel'])
    mats[n] = new THREE.MeshStandardMaterial({ name: n });
  const built = createValvetrain(mats, 'ohv');
  built.group.updateMatrixWorld(true);
  return built;
};

/** Every vertex of one drawn mesh, in world cm. */
function worldVerts(o) {
  o.updateWorldMatrix(true, false);
  const pos = o.geometry.attributes.position;
  const out = new Array(pos.count);
  for (let i = 0; i < pos.count; i++) out[i] = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
  return out;
}


/** One published lifter's own frame: its axis line, and how to read a point in it. */
function lifterFrame(L, f) {
  const d = new THREE.Vector3().fromArray(bankUp(f.bank));
  const origin = new THREE.Vector3(0, 0, -L.ohvHousing().belowCrankCm);
  const anchor = new THREE.Vector3(f.x, origin.y, origin.z); // the axis crosses the cam axis at x = the lobe centre
  return {
    d,
    origin,
    t: (p) => p.clone().sub(anchor).dot(d), // cm from the cam axis along the bore axis
    perp: (p) => { const v = p.clone().sub(anchor); return v.addScaledVector(d, -v.dot(d)).length(); },
    offCrank: (p) => Math.hypot(p.y, p.z),
    offCam: (p) => Math.hypot(p.y - origin.y, p.z - origin.z),
    // distance off the cylinder bore's own axis line: the liner this lifter must never enter
    offLiner: (p) => Math.abs(p.y * d.z - p.z * d.y),
  };
}

/**
 * The gallery iron this block casts for one bank, read in the frame its ribs are
 * extruded in (src/render/block.js ohvGalleryRib): x across the bank, `out` off
 * the crank axis in this bank's own out direction, `t` along the lifter axis from
 * the cam axis. Two prisms per rib - the mouth block at the full cast wall and
 * the guide wall standing on the room arc - and the bore that runs through both.
 */
function galleryIron(L, bank) {
  const G = L.ohvLifterGallery();
  const g = G.banks[bank];
  const up = bankUp(bank), outv = bankOut(bank);
  const ribOut = g.axisOut + G.boreRadius + G.castWallCm;
  const prisms = [
    { t0: g.guideFrom, t1: g.stepT, in: g.ribIn },
    { t0: g.stepT, t1: g.guideTo, in: g.wallIn },
  ];
  return {
    // the rib's shape carries sgn * out and its basis carries sgn * outv, so the
    // two signs cancel: a world point reads back as out = p . outv for BOTH banks
    at: (p) => ({ x: p.x, t: (p.y * up[1] + p.z * up[2]) - g.axisAlong, out: p.y * outv[1] + p.z * outv[2] }),
    inIron: (q) => prisms.find((pr) => q.t >= pr.t0 && q.t <= pr.t1 && q.out >= pr.in && q.out <= ribOut) || null,
    inBore: (q) => (q.t < g.guideFrom - CORNER || q.t > g.guideTo + CORNER ? null
      : g.bores.find((b) => Math.hypot(q.x - b.x, q.out - g.axisOut) <= G.boreRadius + CORNER) || null),
    ribOut, prisms,
  };
}

test(`${TRAIN}: the 16 bores the OHV block machines publish the 16 followers that stand in them`, async () => {
  const L = await ohvLayout();
  const E = await import('../src/engine/ohv.js');
  const G = L.ohvLifterGallery();
  const Hs = L.ohvHousing();
  const F = L.ohvLifters();
  const cam = E.ohvCamLayout();
  const owed = L.followers('ohv').lifters;
  assert.equal(F.lifters.length, owed, `the switch owes ${owed} lifters for ${SPEC.cylinders.length} valves and the gallery publishes ${F.lifters.length}`);
  const bores = Object.values(G.banks).flatMap((b) => b.bores.map((o) => o.name)).sort();
  assert.deepEqual(F.lifters.map((o) => o.name).sort(), bores,
    'a lifter has to be the part the block bored a bore for, same name, nothing extra: gallery '
    + `${bores.length} bores, followers ${F.lifters.length}`);
  const centre = new Map(cam.lobes.map((l) => [`${l.cyl.num}-${l.valve}`, l.centre]));
  const base = SPEC.head.camBaseRadius;
  for (const f of F.lifters) {
    const g = G.banks[f.bank];
    const key = `cyl${f.cyl}-${f.valve}`;
    assert.ok(Math.abs(f.radius - G.stemRadius) < 1e-9, `${key}: the lifter body is ${f.radius} cm, not the ${G.stemRadius} cm the bore's own running clearance leaves`);
    assert.ok(Math.abs(f.boreRadius - G.boreRadius) < 1e-9, `${key}: its bore reads ${f.boreRadius} cm against the ${G.boreRadius} cm the gallery machines`);
    assert.ok(Math.abs(f.radius + f.oilFilm - f.boreRadius) < 1e-9,
      `${key}: body ${f.radius} + film ${f.oilFilm} does not equal its bore ${f.boreRadius} - the oil film has to BE the clearance between a lifter and its bore`);
    assert.ok(Math.abs(f.x - centre.get(`${f.cyl}-${f.valve}`)) < 1e-9,
      `${key}: the lifter stands at x ${f.x} but the lobe it rides is centred at x ${centre.get(`${f.cyl}-${f.valve}`)} - a follower has to stand over its own lobe`);
    assert.ok(Math.abs(f.length - g.bodyLength) < 1e-9, `${key}: body length ${f.length} is not the ${g.bodyLength} cm the gallery derives`);
    assert.ok(Math.abs(f.faceMin - base) < 1e-9,
      `${key}: at zero lift its cam-side face stands at t ${f.faceMin}, not on the ${base} cm ground base circle it rides`);
    assert.ok(Math.abs(f.faceMax - Hs.worstOutlineR) < 1e-9,
      `${key}: at full lift its face stands at t ${f.faceMax}, not on the ${Hs.worstOutlineR} cm outline the cam sweeps`);
    assert.ok(Math.abs(f.topMax - g.bodyTop) < 1e-9,
      `${key}: at full lift its outboard end reaches t ${f.topMax}, past the ${g.bodyTop} cm station where a body this wide stands on the ${G.reliefR} cm room the crank swings are owed`);
    assert.ok(f.faceMin < G.tunnelBoreR,
      `${key}: its foot at t ${f.faceMin} never reaches the machined tunnel face at ${G.tunnelBoreR}, so it could not ride a lobe that turns in that tunnel`);
    assert.ok(f.engagementMin > 0,
      `${key}: at zero lift the body is held by only ${f.engagementMin} cm of guide, so it would come out of its bore`);
    assert.ok(Math.abs(f.engagementMax - (f.guideTo - f.guideFrom)) < 1e-9,
      `${key}: at full lift it is held by ${f.engagementMax} cm of a guide ${f.guideTo - f.guideFrom} cm long`);
    assert.ok(f.crankClearR >= G.reliefR,
      `${key}: the closest its body ever comes to the crank axis is ${f.crankClearR.toFixed(4)} cm, inside the ${G.reliefR} cm room the crank-side swings are owed`);
    assert.ok(f.crankClearR - G.maxSweep >= G.crankSideAirCm - 1e-9,
      `${key}: ${f.crankClearR.toFixed(4)} cm off the crank against a ${G.maxSweep.toFixed(4)} cm swing is ${(f.crankClearR - G.maxSweep).toFixed(4)} cm of air, under the ${G.crankSideAirCm} cm this variant publishes`);
    assert.ok(f.linerClearR >= SPEC.block.boreShellRadius,
      `${key}: its body comes within ${f.linerClearR.toFixed(4)} cm of its cylinder's bore axis, and this block casts liner iron out to ${SPEC.block.boreShellRadius} cm`);
  }
  const f0 = F.lifters[0];
  console.log(`${TRAIN} derivation: ${F.lifters.length} lifters, body r ${f0.radius.toFixed(5)} in a ${f0.boreRadius.toFixed(5)} bore (film ${f0.oilFilm.toFixed(4)}), `
    + `length ${f0.length.toFixed(5)}, face t ${f0.faceMin.toFixed(5)}..${f0.faceMax.toFixed(5)}, outboard end ${f0.topMin.toFixed(5)}..${f0.topMax.toFixed(5)}, `
    + `guide ${f0.guideFrom.toFixed(5)}..${f0.guideTo.toFixed(5)} holding ${f0.engagementMin.toFixed(5)}..${f0.engagementMax.toFixed(5)} cm, `
    + `nearest approach to the crank ${f0.crankClearR.toFixed(5)} (room ${G.reliefR.toFixed(4)}, sweep ${G.maxSweep.toFixed(4)}), `
    + `off its cylinder's bore axis ${f0.linerClearR.toFixed(5)} (liner shell ${SPEC.block.boreShellRadius})`);
});

test(`${TRAIN}: the OHV build draws 16 lifters, each one inside the void its block bores for it`, async () => {
  const L = await ohvLayout();
  const E = await import('../src/engine/ohv.js');
  const G = L.ohvLifterGallery();
  const F = L.ohvLifters();
  const built = await ohvBuilt(); // the baked pose is theta = 0, and theta = 0 is not zero lift for every lobe
  const perBank = { L: 0, R: 0 };
  const rows = [];
  for (const f of F.lifters) {
    const m = built.group.getObjectByName(f.name);
    assert.ok(m && m.isMesh, `the block machined a lifter bore named "${f.name}" and the OHV valve train draws no such part`);
    assert.equal(m.userData.part, 'lifter', `${f.name}: userData.part reads "${m.userData.part}" - the inspection menu has to read a lifter`);
    assert.equal(m.userData.cyl, f.cyl, `${f.name}: userData.cyl reads ${m.userData.cyl}, not cylinder ${f.cyl}`);
    const g = G.banks[f.bank];
    const fr = lifterFrame(L, f);
    const iron = galleryIron(L, f.bank);
    const verts = worldVerts(m);
    let rMax = -Infinity, tMin = Infinity, tMax = -Infinity;
    let crankMin = Infinity, linerMin = Infinity, inIron = 0, faceVerts = 0, faceSpread = 0, faceR = 0;
    // Issue #108 splits this reading: the round body that rides the bore owes the
    // oil film to the bore, and the shoe that carries the contact walk stands below
    // the guide mouth where no bore is machined - its limits are the published shoe
    // half and the tunnel/guide/crank room, asserted alongside.
    const u = new THREE.Vector3(0, -fr.d.z, fr.d.y); // across the walk: in the face plane, off the cam axis
    let rBody = -Infinity, shoeVerts = 0, shoeAcross = 0, shoeX = 0;
    for (const p of verts) {
      const t = fr.t(p), perp = fr.perp(p);
      if (t < tMin) tMin = t;
      if (t > tMax) tMax = t;
      if (perp > rMax) rMax = perp;
      if (perp <= f.radius + CORNER) rBody = Math.max(rBody, perp);
      else {
        shoeVerts += 1;
        shoeAcross = Math.max(shoeAcross, Math.abs(p.clone().sub(fr.origin).dot(u)));
        shoeX = Math.max(shoeX, Math.abs(p.x - f.x));
      }
      const rr = fr.offCrank(p); if (rr < crankMin) crankMin = rr;
      const ll = fr.offLiner(p); if (ll < linerMin) linerMin = ll;
      const q = iron.at(p);
      if (!iron.inBore(q) && iron.inIron(q)) inIron += 1;
      if (t <= tMin + CORNER) { faceVerts += 1; faceSpread = Math.max(faceSpread, Math.abs(t - tMin)); faceR = Math.max(faceR, perp); }
    }
    assert.equal(inIron, 0, `${f.name}: ${inIron} of its ${verts.length} vertices stand inside the gallery iron this block casts `
      + `(the rib prisms from the machined tunnel face t ${g.guideFrom.toFixed(4)} to the guide end t ${g.guideTo.toFixed(4)}, `
      + `iron out to r ${iron.ribOut.toFixed(4)} off the crank) and outside every bore it machines - a follower may only stand in a void its block bored`);
    // a drawn prism carries its vertices on its two end faces, so the guide hold is
    // the overlap of the body's own span with the machined bore window, not a vertex count
    const guide = Math.min(tMax, g.guideTo) - Math.max(tMin, g.guideFrom);
    const lift0 = E.ohvLift(SPEC.cylinders.find((c) => c.num === f.cyl), f.valve, 0);
    const want = Math.min(f.faceMin + lift0 + f.length, g.guideTo) - Math.max(f.faceMin + lift0, g.guideFrom);
    assert.ok(guide > 0 && Math.abs(guide - want) < CORNER,
      `${f.name}: its body overlaps the bore this block bored for it (t ${g.guideFrom.toFixed(4)}..${g.guideTo.toFixed(4)}) by ${guide.toFixed(5)} cm, `
      + `not the ${want.toFixed(5)} cm the guide gives a body at the ${lift0.toFixed(5)} cm lift it rides in the baked pose`);
    assert.ok(G.boreRadius - rBody >= G.oilFilm - CORNER,
      `${f.name}: the drawn body leaves only ${(G.boreRadius - rBody).toFixed(5)} cm inside its ${G.boreRadius.toFixed(4)} cm bore, under the ${G.oilFilm.toFixed(4)} cm oil film this tree runs every bearing on`);
    assert.ok(Math.abs(rBody - f.radius) < CORNER,
      `${f.name}: the drawn body measures r ${rBody.toFixed(5)} off its axis, not the published ${f.radius.toFixed(5)} cm the bore less the oil film gives`);
    // the #108 shoe: drawn iron exactly the published rectangle, and nothing in
    // between - a vertex off the body circle owes the shoe its measurement
    assert.ok(shoeVerts > 0 && Math.abs(shoeAcross - f.faceAcrossHalfCm) < CORNER && Math.abs(shoeX - f.faceXHalfCm) < CORNER,
      `${f.name}: the drawn shoe measures ${shoeAcross.toFixed(5)} x ${shoeX.toFixed(5)} cm of face (${shoeVerts} vertices), not the published ${f.faceAcrossHalfCm.toFixed(5)} cm across the contact walk x ${f.faceXHalfCm.toFixed(5)} cm - issue #108 cuts this follower's face from the walk its lobes derive`);
    // a FLAT tappet: the cam-side face is one plane across the bore axis and it
    // spans the whole shoe, or the follower is not riding the lobe face to face
    assert.ok(faceVerts > 8 && faceSpread <= CORNER && Math.abs(faceR - Math.hypot(f.faceXHalfCm, f.faceAcrossHalfCm)) < CORNER,
      `${f.name}: its cam-side face is ${faceVerts} vertices spread ${faceSpread.toFixed(6)} cm along the axis out to r ${faceR.toFixed(5)}, not one flat plane across the published shoe (${Math.hypot(f.faceXHalfCm, f.faceAcrossHalfCm).toFixed(5)} cm corner off the axis)`);
    assert.ok(tMin >= f.faceMin - CORNER && tMax <= f.faceMin + F.liftMaxCm + f.length + CORNER,
      `${f.name}: the drawn body spans t ${tMin.toFixed(5)}..${tMax.toFixed(5)}, outside the ${f.faceMin.toFixed(5)}..${(f.faceMin + F.liftMaxCm + f.length).toFixed(5)} this variant can ever occupy`);
    assert.ok(Math.abs(tMin - (f.faceMin + lift0)) < CORNER && Math.abs(tMax - (f.faceMin + lift0 + f.length)) < CORNER,
      `${f.name}: in the baked pose its body stands at t ${tMin.toFixed(5)}..${tMax.toFixed(5)} against the ${f.faceMin.toFixed(5)}..${(f.faceMin + f.length).toFixed(5)} the gallery publishes plus the ${lift0.toFixed(5)} cm lift its lobe gives at crank 0`);
    assert.ok(crankMin >= G.reliefR - CORNER,
      `${f.name}: its ${verts.length} vertices stand no nearer than ${crankMin.toFixed(4)} cm to the crank axis - inside the ${G.reliefR.toFixed(4)} cm room the crank-side swings are owed`);
    assert.ok(linerMin >= SPEC.block.boreShellRadius - CORNER,
      `${f.name}: its body stands ${linerMin.toFixed(4)} cm off its cylinder's bore axis, and this block casts liner iron out to ${SPEC.block.boreShellRadius} cm`);
    perBank[f.bank] += 1;
    rows.push(`${f.bank}${f.cyl}${f.valve[0]} r${rBody.toFixed(4)}/shoe${rMax.toFixed(4)} face ${faceVerts}v/${faceSpread.toFixed(5)} t${tMin.toFixed(3)}..${tMax.toFixed(3)} guide ${guide.toFixed(4)} iron ${inIron} crank ${crankMin.toFixed(4)} liner ${linerMin.toFixed(4)}`);
    // the inspection menu has to be able to NAME the part it picks
    const lbl = partLabel(f.name);
    assert.notEqual(lbl, f.name, `${f.name}: partLabel() returns the raw name, so the inspection menu drops this lifter`);
    assert.ok(/lifter/i.test(lbl) && lbl.includes(`cylinder ${f.cyl}`) && lbl.includes(f.valve),
      `partLabel("${f.name}") reads "${lbl}" - it has to name a lifter and the cylinder and valve it serves`);
  }
  for (const bank of Object.keys(SPEC.banks)) {
    assert.equal(perBank[bank], G.banks[bank].bores.length,
      `bank ${bank} draws ${perBank[bank]} lifters for the ${G.banks[bank].bores.length} bores its gallery machines`);
  }
  for (const word of ['bucket', 'shim']) {
    let hits = 0;
    built.group.traverse((o) => { if (o.name.toLowerCase().includes(word)) hits += 1; });
    assert.equal(hits, 0, `the OHV build draws ${hits} part(s) for "${word}": this variant rides lifters in bores, not the DOHC build's buckets`);
  }
  console.log(`${TRAIN} drawn: ${perBank.L} + ${perBank.R} lifters, every one inside its own bore with the published oil film left in it, `
    + `0 of ${rows.length} bodies standing in gallery iron, ${rows[0]}; sample ${rows.slice(1, 3).join(', ')}`);
});

test(`${TRAIN}: every lifter rides its own lobe on the flat-follower contact law and never cuts into it`, async () => {
  const L = await ohvLayout();
  const E = await import('../src/engine/ohv.js');
  const F = L.ohvLifters();
  const cam = E.ohvCamLayout();
  const built = await ohvBuilt();
  const camGroup = built.group.getObjectByName(L.camGroupNames('ohv')[0]);
  assert.ok(camGroup, `the switch names "${L.camGroupNames('ohv')[0]}" and the OHV build draws no such cam`);
  const scratch = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  let worstCut = -Infinity, worstGap = 0, cutAt = '', gapAt = '', contour = Infinity;
  const STEPS = 180; // 720 crank degrees at 4-degree steps
  const CUT = 1e-6;
  for (const f of F.lifters) {
    const own = camGroup.children.filter((o) => o.name.startsWith('lobe-'));
    assert.equal(own.length, cam.lobes.length, `the cam draws ${own.length} lobes for the ${cam.lobes.length} ohvCamLayout() publishes`);
    // every drawn lobe whose ground faces span this lifter's own x footprint can
    // reach its contact face: the lifter is 2 x 0.48500 wide, a lobe 1.65000
    const band = own.filter((o) => {
      o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      return bb.min.x <= f.x + f.radius + CORNER && bb.max.x >= f.x - f.radius - CORNER;
    });
    assert.ok(band.length >= 1, `${f.name}: no drawn lobe spans its x footprint ${f.x.toFixed(4)} +/- ${f.radius.toFixed(4)} - the follower would ride nothing`);
    assert.ok(band.every((o) => {
      const bb = o.geometry.boundingBox;
      return bb.min.x <= f.x - f.radius + CORNER && bb.max.x >= f.x + f.radius - CORNER;
    }), `${f.name}: a lobe that reaches its footprint is narrower than the footprint, so the lifter's face would stand past the ground face it rides`);
    // an extruded lobe carries its vertices on its two ground faces; the profile
    // is the same on both, so one face is the whole contour
    const lobe = camGroup.children.find((o) => o.name === `lobe-cyl${f.cyl}-${f.valve}`);
    assert.ok(lobe, `${f.name}: the cam draws no lobe named "lobe-cyl${f.cyl}-${f.valve}" for this lifter to ride`);
    lobe.geometry.computeBoundingBox();
    const faceX = lobe.geometry.boundingBox.min.x;
    const pos = lobe.geometry.attributes.position;
    const pts = [];
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getX(i) - faceX) > CORNER) continue;
      pts.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
    }
    if (pts.length < contour) contour = pts.length;
    assert.ok(pts.length >= cam.profileSamples, `${f.name}: its own lobe carries ${pts.length} contour vertices on a ground face, under the ${cam.profileSamples}-step contour ohvCamLayout() grounds it at`);
    const d = new THREE.Vector3().fromArray(bankUp(f.bank));
    const cyl = SPEC.cylinders.find((c) => c.num === f.cyl);
    for (let s = 0; s < STEPS; s++) {
      const theta = s * 4;
      built.update(theta);
      built.group.updateMatrixWorld(true);
      camGroup.getWorldQuaternion(quat); // the drawn turn, not a re-derived one
      let reach = -Infinity;
      for (const [lx, ly, lz] of pts) {
        scratch.set(lx, ly, lz).applyQuaternion(quat);
        const proj = scratch.y * d.y + scratch.z * d.z; // cm off the cam axis along this lifter's axis
        if (proj > reach) reach = proj;
      }
      const face = SPEC.head.camBaseRadius + E.ohvLift(cyl, f.valve, theta);
      const cut = reach - face;
      if (cut > worstCut) { worstCut = cut; cutAt = `${f.name} at ${theta} crank deg (the drawn lobe reaches ${reach.toFixed(5)}, the lifter face stands at ${face.toFixed(5)})`; }
      const gap = face - reach;
      if (gap > worstGap) { worstGap = gap; gapAt = `${f.name} at ${theta} crank deg`; }
    }
  }
  // the drawn outline is a float32 vertex buffer, so a machined 3.10000 cm nose
  // can only be held to about 2e-7 here; CUT is 1e-6 cm, a thousand times tighter
  // than the 1e-3 cm penetration tolerance row A1-G1 gates the DOHC lobes at
  assert.ok(worstCut <= CUT, `a lobe cuts into its follower: ${cutAt} stands ${worstCut.toFixed(7)} cm past the lifter's contact face - `
    + `the outline is the envelope of the planes flat followers ride (src/engine/timing.js lobeFaceDistance), so no drawn lobe may cross one`);
  assert.ok(worstGap <= 2 * cam.profileChordErrCm + CORNER,
    `the drawn lobes stop reaching their followers: the widest gap between a drawn contour and the lifter face it rides is `
    + `${worstGap.toFixed(5)} cm at ${gapAt}, over the ${cam.profileChordErrCm.toFixed(5)} cm a ${cam.profileSamples}-step contour sinks inside its own machined outline (twice that is the bound)`);
  console.log(`${TRAIN} contact: 16 lifters x ${STEPS} crank poses, ${contour} contour vertices per lobe face, worst cut ${worstCut.toFixed(6)} cm (0 owed), `
    + `worst gap ${worstGap.toFixed(6)} cm against a ${cam.profileChordErrCm.toFixed(6)} cm contour chord error, nose lift ${F.liftMaxCm.toFixed(4)} cm`);
});

test(`${TRAIN}: the OHV train poses every lifter by exactly the lift its lobe publishes, once per 720 degrees`, async () => {
  const L = await ohvLayout();
  const E = await import('../src/engine/ohv.js');
  const F = L.ohvLifters();
  const built = await ohvBuilt();
  const base = SPEC.head.camBaseRadius;
  const poses = [0, 30, 90, 150, 210, 270, 330, 400, 480, 560, 640, 719];
  let worst = 0, worstAt = '';
  for (const theta of poses) {
    built.update(theta);
    built.group.updateMatrixWorld(true);
    for (const f of F.lifters) {
      const m = built.group.getObjectByName(f.name);
      const fr = lifterFrame(L, f);
      const c = new THREE.Vector3();
      m.getWorldPosition(c);
      const lift = E.ohvLift(SPEC.cylinders.find((k) => k.num === f.cyl), f.valve, theta);
      const want = base + lift + f.length / 2;
      const got = fr.t(c);
      if (Math.abs(got - want) > worst) { worst = Math.abs(got - want); worstAt = `${f.name} at ${theta} crank deg: drawn t ${got.toFixed(5)} against ${want.toFixed(5)}`; }
    }
  }
  assert.ok(worst < CORNER, `the animation does not pose the followers on the published lift: ${worstAt} is off by ${worst.toFixed(6)} cm`);
  for (const f of F.lifters) {
    const cyl = SPEC.cylinders.find((k) => k.num === f.cyl);
    let windows = 0, peak = 0, peakAt = 0, held = Infinity;
    const lifts = [];
    for (let theta = 0; theta < 720; theta++) lifts.push(E.ohvLift(cyl, f.valve, theta));
    for (let theta = 0; theta < 720; theta++) {
      const lift = lifts[theta];
      // a window starts where this sample lifts and the one before it (wrapping
      // the 720 deg seam) does not
      if (lift > 1e-9 && lifts[(theta + 719) % 720] <= 1e-9) windows += 1;
      if (lift > peak) { peak = lift; peakAt = theta; }
      const top = base + lifts[theta] + f.length;
      held = Math.min(held, Math.min(top, f.guideTo) - Math.max(base + lifts[theta], f.guideFrom));
    }
    assert.equal(windows, 1, `${f.name}: its lobe lifts it ${windows} times per 720 crank degrees; one valve event per cycle is what row P1-G1 gates`);
    assert.ok(Math.abs(peak - F.liftMaxCm) < 1e-9, `${f.name}: peak lift ${peak.toFixed(5)} cm is not the ${F.liftMaxCm.toFixed(5)} cm the ground nose over the base circle gives`);
    const mid = ((crankEvent(cyl, eventMid(f.valve)) % 720) + 720) % 720;
    assert.ok(Math.abs(signedAngle(peakAt - mid)) <= 1,
      `${f.name}: lift peaks at ${peakAt} crank degrees, ${signedAngle(peakAt - mid).toFixed(2)} off the ${mid} deg its valve event is published at`);
    assert.ok(held >= f.engagementMin - 1e-9,
      `${f.name}: the least guide hold across the cycle is ${held.toFixed(5)} cm, under the ${f.engagementMin.toFixed(5)} cm its bore publishes at zero lift`);
  }
  console.log(`${TRAIN} animation: ${poses.length} poses x 16 lifters, worst pose error ${worst.toFixed(6)} cm; `
    + `1 lift window per lifter per 720 deg, peak ${F.liftMaxCm.toFixed(4)} cm at its published event, `
    + `guide hold never under ${Math.min(...F.lifters.map((k) => k.engagementMin)).toFixed(5)} cm`);
});
// ---------------------------------------------------------------------------
// A1-G2 CLOSURE CLAUSE (issue #24 dialogue, 2026-11-23): this row's own CHECK
// has to measure BOTH halves of its own wording. The nine laws of the OHV
// crank-to-cam chain live in test/ohv-drive.test.mjs, so this law runs that
// file as a child oracle and demands it green, with every one of its laws
// present and every one of them printing the number it measured.
//
// Why a law and not a note: measured before this line existed, breaking the
// OHV drive contract - src/engine/drive.js `const d = SPEC.variants.ohv.belowCrankCm`
// -> `+ 0.4` - left THIS file green at 25 pass 25 fail 0
// (output-sha256 recorded in tmp/v8-a1g2f-blind.out). A row that reads "in
// DOHC and in OHV" cannot be gated by an oracle that is blind to OHV.
// ---------------------------------------------------------------------------

// A1-G1's OHV clauses, measured the way this row's DOHC clauses are measured (issue #8
// item 5). The first law is the mesh audit this row runs for the DOHC buckets, run for the
// 16 hydraulic lifters this variant casts bores for, and the point of it is where the face
// plane comes from: `camBaseRadius + ohvLift(...)` is a number, so the contact law already
// in this file can only see a drawn lobe against that number. It cannot see a follower solid
// posed proud of the face its own cam grinds, because it never reads the solid. Here the face
// plane is the vertex ring of the posed lifter mesh nearest the cam axis along that lifter's
// own bore axis, exactly as the DOHC law takes its face off the posed bucket.
// The second law is this row's `cam-drive teeth / chain links do not interpenetrate` clause
// read on the OHV chain: 47 drawn rollers against the two drawn tooth lanes, which is the
// same drawn-vertex audit `no drawn tooth crosses a drawn roller` runs for the four DOHC
// chains. test/ohv-drive.test.mjs gates that chain's seating analytically, on its wrap
// polygon and its tip circles; nothing read its drawn teeth against its drawn rollers.
test('A1-G1 the drawn OHV lifters ride their lobes: no lobe crosses the follower face, and no follower stands off it', async () => {
  const L = await ohvLayout();
  const E = await import('../src/engine/ohv.js');
  const F = L.ohvLifters();
  const built = await ohvBuilt();
  const camName = L.camGroupNames('ohv')[0];
  const cam = built.group.getObjectByName(camName);
  assert.ok(cam, `the switch names cam group "${camName}" and the OHV build draws no such group, so this row's follower clause has no cam to audit`);
  // The three tolerances this row gates the DOHC followers at: a drawn contour inscribed at
  // 2 cam degrees may stand short of the machined curve, it may not cross the follower.
  const PEN_TOL = 1e-3, STAND_TOL = 5e-3, FACE_TOL = 1e-3; // cm
  let pen = 0, penAt = '', stand = 0, standAt = '', faceErr = 0, faceErrAt = '';
  let walk = 0, walkAt = '', lifted = 0, poses = 0, verts = 0;
  for (let theta = 0; theta < 720; theta++) {
    built.update(theta);
    built.group.updateMatrixWorld(true);
    for (const f of F.lifters) {
      const cyl = SPEC.cylinders.find((c) => c.num === f.cyl);
      const fr = lifterFrame(L, f);
      const lifter = built.group.getObjectByName(`lifter-cyl${f.cyl}-${f.valve}`);
      assert.ok(lifter?.isMesh, `the OHV build draws no lifter mesh named "lifter-cyl${f.cyl}-${f.valve}": row A1-G1's follower clause names this variant's 16 hydraulic ` +
        `lifters, and a follower that is not drawn has no face for a lobe to be audited against`);
      const lobe = cam.getObjectByName(`lobe-cyl${f.cyl}-${f.valve}`);
      assert.ok(lobe?.isMesh, `${f.name}: the OHV cam draws no lobe named "lobe-cyl${f.cyl}-${f.valve}" for this lifter to ride`);
      poses++;
      let face = Infinity;
      for (const p of worldVerts(lifter)) {
        const t = fr.t(p);
        if (t < face) face = t; // the contact face is the follower's own nearest ring to the cam axis
      }
      const lift = E.ohvLift(cyl, f.valve, theta);
      const published = SPEC.head.camBaseRadius + lift;
      if (Math.abs(face - published) > Math.abs(faceErr)) {
        faceErr = face - published;
        faceErrAt = `${f.name} at ${theta} crank deg: the posed mesh puts its contact face ${face.toFixed(5)} cm off the cam axis, ` +
          `the contact law this variant grinds to puts it at ${published.toFixed(5)} cm`;
      }
      if (lobe.geometry.attributes.position.count > verts) verts = lobe.geometry.attributes.position.count;
      // Across the face is measured off the cam axis, the one point this follower's own axis
      // line passes through. lifterFrame.offLiner reads the offset off the origin instead,
      // which inflates it by the 10.8000 cm this variant's cam axis sits below the crank.
      const acrossOf = (p) => {
        const v = p.clone().sub(fr.origin);
        return Math.abs(v.y * fr.d.z - v.z * fr.d.y);
      };
      let reach = -Infinity, reachAcross = 0;
      for (const p of worldVerts(lobe)) {
        const t = fr.t(p);
        if (t - face > pen) {
          pen = t - face;
          penAt = `${f.name} at ${theta} crank deg: a drawn lobe vertex stands ${t.toFixed(5)} cm along the bore axis and the ` +
            `lifter's own contact face is at ${face.toFixed(5)} cm, so the lobe is inside the follower`;
        }
        if (t > reach) { reach = t; reachAcross = acrossOf(p); }
      }
      if (face - reach > stand) {
        stand = face - reach;
        standAt = `${f.name} at ${theta} crank deg: the lifter's face stands ${face.toFixed(5)} cm off the cam axis while its lobe ` +
          `reaches only ${reach.toFixed(5)} cm, so the follower has left its cam`;
      }
      if (reachAcross > walk) { walk = reachAcross; walkAt = `${f.name} at ${theta} crank deg at ${lift.toFixed(4)} cm lift`; }
      if (lift > 1e-9) lifted++;
    }
  }
  // Issue #108 GATE: the contact patch the lobes present walks off the follower ray,
  // and this audit reads how far drawn lobe iron reaches across the cam axis at the
  // contact. The shoe the gallery now cuts (src/engine/layout.js ohvLifterGallery:
  // the contact law's walk at this grind plus the DOHC face margin) has to carry it
  // with the oil film still owed. Before #108 this line only PRINTED the walk - a
  // 1.0116 cm walk across a 0.4850 cm round face - and stated the open half; the
  // face is now the derived rectangle, so the same measurement closes the issue.
  assert.ok(Number.isFinite(F.faceAcrossHalfCm), `the gallery publishes no shoe half to walk against: ohvLifters().faceAcrossHalfCm reads ` +
    `${F.faceAcrossHalfCm} - with only the round bore-cut face there is no iron that owes the contact walk a limit, which is the open half issue #108 closes`);
  assert.ok(walk < F.faceAcrossHalfCm - F.oilFilm, `drawn lobe iron reaches ${walk.toFixed(4)} cm across the cam axis at the contact ` +
    `(${walkAt}) - the published shoe half is ${F.faceAcrossHalfCm.toFixed(4)} cm and the oil film owes ${(F.faceAcrossHalfCm - F.oilFilm).toFixed(4)} cm of it (issue #108)`);
  console.log(`A1-G1 OHV mesh audit: 720 crank samples x ${F.lifters.length} lifters = ${poses} follower poses, verts/lobe ${verts}, ` +
    `worst penetration ${pen.toFixed(6)} cm, worst stand-off gap ${stand.toFixed(6)} cm, worst posed-face error ${faceErr.toFixed(6)} cm, ` +
    `lifted samples ${lifted}, contact patch walks ${walk.toFixed(4)} cm inside the ${F.faceAcrossHalfCm.toFixed(4)} cm shoe half (limit ${(F.faceAcrossHalfCm - F.oilFilm).toFixed(4)} cm, issue #108) (${walkAt})`);
  assert.ok(pen < PEN_TOL, `an OHV lobe crosses its follower's own face by ${pen.toFixed(6)} cm at ${penAt} (tol ${PEN_TOL}): row A1-G1's ` +
    `clause is "does not intersect it", measured on this variant the same mesh audit measures the DOHC buckets`);
  assert.ok(stand < STAND_TOL, `an OHV lifter stands off its lobe by ${stand.toFixed(6)} cm at ${standAt} (tol ${STAND_TOL}): a follower ` +
    `that has left its cam is not "in contact with its lobe surface"`);
  assert.ok(Math.abs(faceErr) < FACE_TOL, `the drawn OHV follower is not where its own contact law puts it: ${faceErrAt} (tol ${FACE_TOL}). ` +
    `This law reads the face off the mesh precisely so a pose error cannot hide behind the lift number`);
  assert.ok(lifted >= SPEC.cylinders.length * 2 * 2, `only ${lifted} of ${poses} OHV follower samples were lifted over the cycle: ` +
    `the lobes never reach their followers`);
});

test(`${TRAIN}: the shoe the OHV followers are cut with is the walk their lobes derive, and its corner stays in tunnel, guide and crank room (issue #108)`, async () => {
  const L = await ohvLayout();
  const { lobeMaxWalk } = await import('../src/engine/timing.js');
  const G = L.ohvLifterGallery();
  const F = L.ohvLifters();
  const grind = G.worstOutlineR - SPEC.head.camBaseRadius; // the lift this cam grinds its followers to
  assert.ok(Number.isFinite(G.walkMaxCm) && Number.isFinite(G.faceMarginCm) && Number.isFinite(G.faceAcrossHalfCm),
    `the gallery publishes no #108 shoe: walkMaxCm/faceMarginCm/faceAcrossHalfCm read ${G.walkMaxCm}/${G.faceMarginCm}/${G.faceAcrossHalfCm} - the face is still the bore-cut circle, and this law exists to police the shoe that replaces it`);
  assert.ok(Math.abs(grind - F.liftMaxCm) < 1e-12,
    `the shoe is cut at a grind ${grind.toFixed(6)} cm that is not the ${F.liftMaxCm.toFixed(6)} cm lift this cam gives its followers - walk the lobes derive at the wrong lift cover nothing`);
  // (a) the published half IS the contact law's walk at that grind plus its margin -
  // recomputed here from timing.js, never typed beside it
  const walkI = lobeMaxWalk('intake', grind), walkE = lobeMaxWalk('exhaust', grind);
  assert.ok(Math.abs(G.faceAcrossHalfCm - (Math.max(walkI, walkE) + G.faceMarginCm)) < 1e-12,
    `the shoe half ${G.faceAcrossHalfCm.toFixed(6)} cm is not the walk the contact law derives (${walkI.toFixed(4)}/${walkE.toFixed(4)} cm) plus its margin ${G.faceMarginCm} - #108's face is a derived cover, and a number typed beside the law is exactly what this clause refuses`);
  for (const [v, w] of [['intake', walkI], ['exhaust', walkE]])
    assert.ok(w + G.faceMarginCm <= G.faceAcrossHalfCm + 1e-9,
      `${v}: the contact law walks ${w.toFixed(4)} cm and the shoe half is ${G.faceAcrossHalfCm.toFixed(4)} cm - the patch would run off the iron`);
  // (b) one margin for both variants: the DOHC bucket law gates its face at
  // bucketRadius - 0.15 (test/timing.test.mjs); this face carries the same margin
  assert.ok(G.faceMarginCm === 0.15, `the OHV shoe margin is ${G.faceMarginCm}, not the 0.15 cm the DOHC bucket's face law applies - one flat-face rule, not two`);
  // (c) the swept corner: inside the machined tunnel at full lift, outside the room
  // the crank swings are owed, and out of the guide by the published film
  assert.ok(G.shoeCornerR <= G.tunnelBoreR, `the shoe corner sweeps ${G.shoeCornerR.toFixed(4)} cm off the cam axis at full lift, outside the ${G.tunnelBoreR.toFixed(4)} cm machined tunnel bore`);
  assert.ok(G.shoeCrankR >= G.reliefR, `the shoe corner comes within ${G.shoeCrankR.toFixed(4)} cm of the crank axis, inside the ${G.reliefR.toFixed(4)} cm room the crank-side swings are owed`);
  for (const f of F.lifters)
    assert.ok(f.faceMax + f.shoeHeightCm + f.oilFilm <= f.guideFrom + CORNER,
      `${f.name}: its shoe top at full lift stands ${f.faceMax + f.shoeHeightCm.toFixed(4)} cm out with the film spent, at the ${f.guideFrom.toFixed(4)} cm guide mouth - a shoe cannot enter the bore it is wider than`);
  console.log(`${TRAIN} shoe: grind ${grind.toFixed(4)} cm, walk ${walkI.toFixed(4)}/${walkE.toFixed(4)} cm intake/exhaust, shoe half ${G.faceAcrossHalfCm.toFixed(4)} cm (+${G.faceMarginCm} margin), corner ${G.shoeCornerR.toFixed(4)} of ${G.tunnelBoreR.toFixed(4)} tunnel cm, crank-side ${G.shoeCrankR.toFixed(4)} of ${G.reliefR.toFixed(4)} relief cm, shoe ${F.shoeHeightCm.toFixed(4)} cm under a ${F.lifters[0].guideFrom.toFixed(4)} cm guide mouth`);
});

test(`A1-G1 the OHV chain's drawn teeth never cross a drawn roller, and its plates keep the channel the tooth rides in`, async () => {
  const D = await import('../src/engine/drive.js');
  const Rd = await import('../src/render/drive.js');
  const { createCranktrain } = await import('../src/render/cranktrain.js');
  const pitch = D.chainPitch();
  const links = D.ohvChainLayout().linkCount;
  const mk = () => new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshStandardMaterial({ name: String(k) })) });
  const drive = Rd.createDrive(mk(), 'ohv').group;
  drive.updateMatrixWorld(true, true);
  const crank = createCranktrain(mk(), 'ohv').group;
  crank.updateMatrixWorld(true, true);

  const chain = drive.getObjectByName('cam-chain-V-central');
  assert.ok(chain, `the OHV build draws no "cam-chain-V-central" group: row A1-G1's cam-drive clause names this variant's chain links, ` +
    `and there is no chain to audit`);
  const rollers = chain.children.filter((o) => o.name.startsWith('cam-chain-V-central-roller-'));
  assert.equal(rollers.length, links, `the OHV chain draws ${rollers.length} rollers while ohvChainLayout() publishes ${links} links: ` +
    `a link without its own roller is not a roller chain, and links cannot be audited for overlap`);
  // Each drawn roller mesh must sit at the place the published loop poses that
  // very link, and no two meshes may share a place. Without this clause the
  // audit reads a set of positions and cannot tell WHICH mesh carries WHICH
  // pose: control nc10 moves the last published pose onto the first mesh and
  // leaves the last mesh standing at the group origin, and an audit that only
  // looks at the set of positions passes that chain.
  const build = D.chainPose(D.ohvChainLayout(), 0);
  const places = new Set();
  let poseErr = 0, poseErrAt = '';
  for (const o of rollers) {
    const k = Number(o.name.slice(o.name.lastIndexOf('-') + 1));
    const r = build.rollers[k];
    const q = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    const e = Math.max(Math.abs(q.y - r.y), Math.abs(q.z - r.z));
    if (e > poseErr) { poseErr = e; poseErrAt = `${o.name} at ${q.y.toFixed(4)},${q.z.toFixed(4)} against published link ${k} at ${r.y.toFixed(4)},${r.z.toFixed(4)}`; }
    places.add(`${q.y.toFixed(6)},${q.z.toFixed(6)}`);
  }
  assert.ok(poseErr <= 1e-6, `a drawn OHV roller mesh does not sit at the published loop place of its own link (${poseErr.toFixed(6)} cm off): ` +
    `${poseErrAt}. Row A1-G1's cam-drive clause is about THIS variant's chain links, and a mesh that is not on the ` +
    `loop the layout law publishes is not one of them`);
  assert.equal(places.size, rollers.length, `${places.size} distinct places for ${rollers.length} drawn OHV rollers: two drawn meshes ` +
    `standing in one place is one link of the published loop missing from the build`);

  const lanes = [];
  crank.traverse((o) => { if (o.isMesh && /^sprocket-lane-/.test(o.name)) lanes.push(o); });
  assert.equal(lanes.length, 1, `the OHV crank draws ${lanes.length} sprocket tooth lanes (${lanes.map((o) => o.name).join(', ')}); ` +
    `this variant's cam is driven by one 18-tooth lane on the crank nose`);
  const camSprockets = [];
  drive.traverse((o) => { if (o.isMesh && o.name === 'cam-V-sprocket') camSprockets.push(o); });
  assert.equal(camSprockets.length, 1, `the OHV drive draws ${camSprockets.length} parts named "cam-V-sprocket": the 36-tooth side of ` +
    `the chain has no drawn tooth lane to measure against`);

  const VAR = SPEC.variants.ohv;
  const targets = [
    { mesh: camSprockets[0], axis: { y: 0, z: -VAR.belowCrankCm }, why: 'the 36-tooth cam sprocket, turned down over the arc that faces the crank' },
    { mesh: lanes[0], axis: { y: 0, z: 0 }, why: 'the 18-tooth lane on the crank nose' },
  ];
  const centres = rollers.map((o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  let worst = Infinity, worstAt = '';
  for (const t of targets) {
    const { pts, minR, maxR } = profile(t.mesh, t.axis);
    let w = Infinity, at = '';
    for (const c of centres) {
      for (const q of pts) {
        const dd = Math.hypot(q.w.y - c.y, q.w.z - c.z);
        if (dd < w) { w = dd; at = `roller at ${c.y.toFixed(3)},${c.z.toFixed(3)} and a tooth vertex at ${q.w.y.toFixed(3)},${q.w.z.toFixed(3)}`; }
      }
    }
    if (w < worst) { worst = w; worstAt = `${t.mesh.name} (${t.why}): ${at}`; }
    console.log(`A1-G1 OHV chain: ${t.mesh.name} tooth profile r ${minR.toFixed(4)}..${maxR.toFixed(4)} cm, closest drawn tooth vertex ` +
      `to any drawn roller centre ${w.toFixed(4)} cm`);
  }
  assert.ok(worst >= CH.rollerR - 1e-6, `a drawn tooth of the OHV cam drive stands ${worst.toFixed(4)} cm from a roller centre, inside the ` +
    `${CH.rollerR} cm roller radius: ${worstAt}. Row A1-G1's clause is contact, not overlap - the same bar ` +
    `"no drawn tooth crosses a drawn roller" gates on the four DOHC chains`);

  const plates = chain.children.filter((o) => o.name.includes('plates'));
  assert.equal(plates.length, 2, `the OHV chain draws ${plates.length} side-plate layers (${plates.map((o) => o.name).join(', ')}), and a ` +
    `roller chain has two`);
  const laneBoxes = targets.map((t) => new THREE.Box3().setFromObject(t.mesh));
  for (const pl of plates) {
    const pb = new THREE.Box3().setFromObject(pl);
    for (const lb of laneBoxes) {
      const clear = Math.max(pb.min.x - lb.max.x, lb.min.x - pb.max.x);
      assert.ok(clear >= CH.plateClr - 1e-6, `${pl.name} x ${pb.min.x.toFixed(4)}..${pb.max.x.toFixed(4)} cm shares x with a tooth lane ` +
        `${lb.min.x.toFixed(4)}..${lb.max.x.toFixed(4)} cm: a plate standing in the ${CH.toothW} cm tooth lane is a chain that rubs its sprocket`);
    }
  }
  const layers = plates.map((p) => new THREE.Box3().setFromObject(p));
  const inner = Math.min(layers[0].max.x, layers[1].max.x);
  const outer = Math.max(layers[0].min.x, layers[1].min.x);
  const channel = outer - inner;
  assert.ok(Math.abs(channel - CH.channel) <= 1e-6, `the OHV chain's plate layers leave a ${channel.toFixed(4)} cm channel and the ` +
    `published channel is ${CH.channel} cm for a ${CH.toothW} cm tooth`);

  let joint = Infinity, jointAt = '';
  for (const a of rollers) {
    const c = new THREE.Vector3().setFromMatrixPosition(a.matrixWorld);
    for (const b of rollers) {
      if (a === b) continue;
      const e = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
      const dd = Math.hypot(c.y - e.y, c.z - e.z);
      if (dd < joint) { joint = dd; jointAt = `${a.name} / ${b.name}`; }
    }
  }
  console.log(`A1-G1 OHV chain: ${rollers.length} drawn rollers sit on ${places.size} distinct published loop places to ` +
    `${poseErr.toFixed(6)} cm, closest drawn pair ${joint.toFixed(4)} cm apart (${jointAt}), the two ` +
    `tooth lanes x ${laneBoxes.map((b) => `${b.min.x.toFixed(4)}..${b.max.x.toFixed(4)}`).join(' and ')}, plate channel ${channel.toFixed(4)} cm`);
  assert.ok(joint >= pitch - 1e-6, `the OHV chain's closest pair of drawn rollers stands ${joint.toFixed(4)} cm apart, under the ` +
    `${pitch.toFixed(4)} cm pitch its links are machined at (${jointAt}): two rollers nearer than one pitch are two links in one place`);
});

test(`${OHV_LAW}: this row's own CHECK measures the OHV drive too - it runs test/ohv-drive.test.mjs and demands every law of it green`, async () => {
  const file = 'test/ohv-drive.test.mjs';
  const src = readFileSync(file, 'utf8');
  const laws = (src.match(/^test\(/gm) || []).length;
  assert.ok(laws > 0, `${file} declares ${laws} test() laws, so the drive half of this row has nothing to gate`);
  // node's own recursion guard: a test file that spawns `node --test` inherits
  // NODE_TEST_CONTEXT and the child then prints "node:test run() is being called
  // recursively within a test file. skipping running files." and exits 0 with an
  // empty report - a gate that passes by measuring nothing. Measured with
  // tmp/spawnprobe.test.mjs. The child runs in an environment without that key.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_TEST_WORKER_ID;
  // and NODE_OPTIONS must not carry a second --test-reporter: run under
  // scripts/ledger-run.sh (or npm test) it does, and node then refuses the child with
  // `ERR_INVALID_ARG_VALUE: The argument '--test-reporter' must match the number of
  // specified '--test-reporter-destination'` - measured in tmp/v8-a1g2f-green.out.
  // The child's reporter is pinned here, once, the same single token
  // scripts/ledger-run.sh would have pinned.
  const opts = (process.env.NODE_OPTIONS || '').split(/\s+/)
    .filter((t) => t && !t.startsWith('--test-reporter')).join(' ');
  if (opts) env.NODE_OPTIONS = opts; else delete env.NODE_OPTIONS;
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', file], {
    encoding: 'utf8',
    env,
    maxBuffer: 64 * 1024 * 1024,
  });
  // node stamps every reporter summary with that run's wall clock, and this law
  // pastes the child's whole report into its own failure text. A recorded run of
  // this law then hashes differently on every re-run - measured on two identical
  // negative controls, tmp/v8-8c3b-nc-az-tilt.out and tmp/v8-8c3b-nc-az-tilt2.out,
  // which differed only in the child's duration_ms line. scripts/ledger-run.sh
  // strips those stamps for the same reason; the embedded report is stripped the
  // same way, so a hash this row cites stays re-derivable.
  const out = `${r.stdout}\n${r.stderr}`.split('\n')
    .map((line) => line.replace(/ \([0-9]+\.?[0-9]*ms\)$/, ''))
    .filter((line) => !/^\s*(?:\u2139|#) duration_ms /.test(line)).join('\n');
  // the same two reporter spellings scripts/ledger-run.sh accepts: node 24's
  // spec reporter (`ℹ pass 9`) and node 22 on a CI runner (`# pass 9`)
  const counts = (label) => Number(((out.match(new RegExp(`^(?:ℹ|#) ${label} (\\d+)$`, 'm')) || [])[1]));
  const tests = counts('tests');
  const pass = counts('pass');
  const fail = counts('fail');
  const printed = (out.match(/^OHV-DRIVE /gm) || []).length;
  assert.equal(r.status, 0, `the row's drive oracle ${file} exited ${r.status}:\n${out.slice(-3000)}`);
  assert.equal(tests, laws, `${file} declares ${laws} test() laws and the run reported ${tests} - a drive law was removed or renamed out of this row`);
  assert.equal(fail, 0, `${file} reads ${fail} failing drive law(s), and this row's wording names the OHV drive:\n${out.slice(-3000)}`);
  assert.equal(pass, laws, `${file} passed ${pass} of the ${laws} drive laws it declares`);
  assert.ok(printed >= laws, `${file} printed ${printed} measurement lines for ${laws} laws - a drive law that prints nothing measures nothing`);
  const contract = (out.match(/^OHV-DRIVE contract:.*$/m) || [''])[0];
  assert.ok(contract, `${file} printed no contract line, so the tooth counts and pitch radii this row is about are not in its output`);
  console.log(`A1-G2 closure: ${file} -> exit 0, ${tests} laws declared, ${pass} pass, ${fail} fail, ${printed} measurement lines`);
  console.log(`A1-G2 closure, the drive numbers as that oracle prints them: ${contract}`);
});

// ---------------------------------------------------------------------------
// P1-G7's pushrod and rocker kinematics clauses, read in the file this row's own
// CHECK runs (issue #8). Slices 8L, 8M-e and 8N drew and gated the 16 pushrods,
// the 16 levers and the four shafts in their own oracles - test/ohv-pushrod.test.mjs,
// test/ohv-head.test.mjs, test/ohv-covers.test.mjs - while this row's oracle,
// `node --test test/valvetrain.test.mjs`, carried no law over a drawn pushrod or a
// drawn rocker lever at all. The laws below are the train read end to end in this
// file: a follower's travel into its rod, the rod into its lever, the lever's angle,
// the two press points, and the events the lobe profile gives its valve. Every
// measurement comes off the posed meshes this build ships, against the published
// lifts in src/engine/ohv.js and the published lines in src/engine/layout.js.
// ---------------------------------------------------------------------------

const KIN = 'P1-G7 OHV-KIN';
// Two crank degrees: src/engine/ohv.js samples each lobe profile at
// SPEC.variants.ohv.profileSamples 180 cam steps = 2.0000 cam degrees = 4.0000 crank
// degrees, so no lift peak and no zero crossing survives a wider step; and cheap
// enough that each law below walks a whole 720 degree cycle instead of a few poses.
const KIN_CYCLE = Array.from({ length: 361 }, (_, i) => i * 2);

/** The published axis of one lifter bore / pushrod line, with the two readings a solid
 *  needs in that frame - cm along the bore, and cm off the axis. The rod lines and the
 *  lifter bores share this frame, which is what makes their joint a plane. */
function boreAxis(bank, x, out) {
  const d = new THREE.Vector3().fromArray(bankUp(bank));
  const origin = new THREE.Vector3(x, 0, 0).addScaledVector(new THREE.Vector3().fromArray(bankOut(bank)), out);
  return {
    d,
    along: (p) => p.clone().sub(origin).dot(d),
    offAxis: (p) => { const v = p.clone().sub(origin); return v.addScaledVector(d, -v.dot(d)).length(); },
  };
}

const rodAxis = (r) => boreAxis(r.bank, r.x, r.out);

/** The end planes and the widest reach of one drawn solid, measured off its vertices as
 *  offsets off its own posed centre. src/render/valvetrain.js poses a pushrod and a
 *  lifter by a pure translation along that axis, so one vertex scan pins both planes to
 *  the solid and every pose of the cycle can then be read against them. */
function solidEnds(mesh, frame) {
  const centre = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld);
  const at = frame.along(centre);
  let lo = Infinity, hi = -Infinity, reach = 0;
  for (const v of worldVerts(mesh)) {
    const a = frame.along(v);
    if (a < lo) lo = a;
    if (a > hi) hi = a;
    reach = Math.max(reach, frame.offAxis(v));
  }
  return { centre, lo: lo - at, hi: hi - at, reach };
}

test(`${KIN}: the 16 drawn pushrods stand on their own lifter bore axes at the published rod radius, and travel along them by exactly the lift those lifters' lobes publish`, async () => {
  const L = await ohvLayout();
  const E = await import('../src/engine/ohv.js');
  const P = L.ohvPushrods();
  const built = await ohvBuilt();
  const rows = P.rods.map((r) => {
    const mesh = built.group.getObjectByName(`pushrod-cyl${r.cyl}-${r.valve}`);
    assert.ok(mesh, `the OHV build draws no mesh named pushrod-cyl${r.cyl}-${r.valve} for the published rod line at x ${r.x.toFixed(4)} out ${r.out.toFixed(4)}`);
    return { r, mesh, cyl: SPEC.cylinders.find((c) => c.num === r.cyl), valve: r.valve, frame: rodAxis(r) };
  });
  let worstRadius = 0, worstSpan = 0, worstTravel = 0, worstAt = '';
  for (const it of rows) {
    // (a) the solid itself, read off its vertices at four poses spread over the cycle
    for (const theta of [0, 90, 360, 719]) {
      built.update(theta);
      built.group.updateMatrixWorld(true, true);
      const ends = solidEnds(it.mesh, it.frame);
      if (Math.abs(ends.reach - P.rodRadius) > worstRadius) worstRadius = Math.abs(ends.reach - P.rodRadius);
      if (Math.abs(ends.hi - ends.lo - it.r.length) > worstSpan) worstSpan = Math.abs(ends.hi - ends.lo - it.r.length);
      assert.ok(ends.reach <= P.rodRadius + CORNER,
        `${it.mesh.name} at ${theta} crank deg carries iron ${ends.reach.toFixed(6)} cm off the published bore axis it stands in, against the published rod radius ${P.rodRadius.toFixed(4)} cm - a drawn rod that is not coaxial with its lifter bore cannot push that lifter`);
    }
    // (b) the pose law, read off the same solid's ends at every pose of the cycle: the
    // published from/to are zero-lift planes, and a pushrod moves along its own axis by
    // exactly the lift its lobe gives the lifter it stands on
    built.update(0);
    built.group.updateMatrixWorld(true, true);
    const rest = solidEnds(it.mesh, it.frame);
    for (const theta of KIN_CYCLE) {
      const lift = E.ohvLift(it.cyl, it.valve, theta);
      built.update(theta);
      built.group.updateMatrixWorld(true, true);
      const centre = it.frame.along(new THREE.Vector3().setFromMatrixPosition(it.mesh.matrixWorld));
      const errLo = Math.abs(centre + rest.lo - (it.r.from + lift));
      const errHi = Math.abs(centre + rest.hi - (it.r.to + lift));
      if (Math.max(errLo, errHi) > worstTravel) {
        worstTravel = Math.max(errLo, errHi);
        worstAt = `${it.mesh.name} at ${theta} crank deg at ${lift.toFixed(6)} cm of published lift: drawn lower end ${(centre + rest.lo).toFixed(6)} against the published from ${it.r.from.toFixed(6)} lifted by that lift, drawn upper end ${(centre + rest.hi).toFixed(6)} against the published to ${it.r.to.toFixed(6)}`;
      }
    }
  }
  assert.ok(worstRadius < CORNER, `a drawn pushrod leaves the published rod radius: the widest vertex off its bore axis differs from ${P.rodRadius.toFixed(4)} cm by ${worstRadius.toExponential(3)} cm`);
  assert.ok(worstSpan < CORNER, `a drawn pushrod is not the length its published line names: worst span error ${worstSpan.toExponential(3)} cm - a rod that stretches is not a rigid link of this train`);
  assert.ok(worstTravel < CORNER, `the animation does not pose the pushrods on the published lift law: ${worstAt} is off by ${worstTravel.toExponential(3)} cm`);
  console.log(`${KIN} pushrods: ${rows.length} drawn rods on ${rows.length} published lifter bore axes, rod radius ${P.rodRadius.toFixed(4)} cm; worst vertex off the published radius ${worstRadius.toExponential(3)} cm, worst length error ${worstSpan.toExponential(3)} cm, worst end-plane-vs-published-lift error ${worstTravel.toExponential(3)} cm over ${KIN_CYCLE.length} crank poses of one 720 degree cycle`);
});

test(`${KIN}: every drawn pushrod stands on the top face of the lifter it rides - the published joint, the drawn joint, and the joint through the whole cycle`, async () => {
  const L = await ohvLayout();
  const P = L.ohvPushrods();
  const F = L.ohvLifters();
  const built = await ohvBuilt();
  let worstPublished = 0;
  const rows = P.rods.map((r) => {
    const lifter = F.lifters.find((f) => f.cyl === r.cyl && f.valve === r.valve);
    assert.ok(lifter, `the published rod line for cyl ${r.cyl} ${r.valve} has no lifter bore to stand on`);
    const rodMesh = built.group.getObjectByName(`pushrod-cyl${r.cyl}-${r.valve}`);
    const lifterMesh = built.group.getObjectByName(`lifter-cyl${r.cyl}-${r.valve}`);
    assert.ok(rodMesh && lifterMesh,
      `the joint needs both solids for cyl ${r.cyl} ${r.valve}: rod ${rodMesh ? 'drawn' : 'missing'}, lifter ${lifterMesh ? 'drawn' : 'missing'}`);
    // One axis: src/engine/layout.js puts this rod's line and this lifter's bore on the
    // same published bore, so their joint is a plane and not a guess.
    assert.ok(Math.abs(r.out - lifter.axisOut) < CORNER && Math.abs(r.x - lifter.x) < CORNER,
      `cyl ${r.cyl} ${r.valve}: its rod line stands at x ${r.x.toFixed(4)} out ${r.out.toFixed(4)} while its lifter bore is at x ${lifter.x.toFixed(4)} out ${lifter.axisOut.toFixed(4)} - a rod off its follower's bore presses the bore wall instead of the follower`);
    // The published joint: the rod's lower end plane is the top face of the follower it
    // rides. lifter.topMin is that face in the bore's own along coordinate, measured from
    // the cam axis at this cylinder's station (lifter.axisAlong).
    const published = lifter.axisAlong + lifter.topMin;
    const jointGap = Math.abs(r.from - published);
    if (jointGap > worstPublished) worstPublished = jointGap;
    assert.ok(jointGap < CORNER,
      `cyl ${r.cyl} ${r.valve}: the published rod line starts ${r.from.toFixed(6)} along the bore, the top face of the lifter it rides is at ${published.toFixed(6)} - ${jointGap.toFixed(6)} cm between them means this rod either floats above its follower or sinks into it`);
    return { r, lifter, rodMesh, lifterMesh, frame: rodAxis(r) };
  });
  // The drawn joint, pose by pose. Each solid is scanned once at the build pose and from
  // then on only its centre is read, because src/render/valvetrain.js poses a rod and a
  // lifter by a pure translation along this very axis.
  built.update(0);
  built.group.updateMatrixWorld(true, true);
  for (const it of rows) {
    it.restRod = solidEnds(it.rodMesh, it.frame);
    it.restLifter = solidEnds(it.lifterMesh, it.frame);
  }
  // One joint read: each end plane is its solid's rest offset off its own centre plus
  // where that centre stands at this pose, so both terms stay measured off the solids.
  const jointGap = (it) => {
    const rodCentre = it.frame.along(new THREE.Vector3().setFromMatrixPosition(it.rodMesh.matrixWorld));
    const lifterCentre = it.frame.along(new THREE.Vector3().setFromMatrixPosition(it.lifterMesh.matrixWorld));
    return (rodCentre + it.restRod.lo) - (lifterCentre + it.restLifter.hi);
  };
  let worstDrawn = 0, worstDrift = 0, worstAt = '';
  for (const it of rows) {
    built.update(0);
    built.group.updateMatrixWorld(true, true);
    const restGap = jointGap(it);
    for (const theta of KIN_CYCLE) {
      built.update(theta);
      built.group.updateMatrixWorld(true, true);
      const gap = jointGap(it);
      if (Math.abs(gap) > Math.abs(worstDrawn)) {
        worstDrawn = gap;
        worstAt = `${it.rodMesh.name} on ${it.lifterMesh.name} at ${theta} crank deg`;
      }
      if (Math.abs(gap - restGap) > worstDrift) worstDrift = Math.abs(gap - restGap);
    }
  }
  assert.ok(worstPublished < CORNER,
    `a published pushrod line does not start on the top face of its own lifter: the widest gap between a rod's from plane and its lifter's published top face is ${worstPublished.toFixed(6)} cm`);
  assert.ok(Math.abs(worstDrawn) < CORNER,
    `a drawn pushrod does not stand on its lifter: ${worstAt} reads ${worstDrawn.toFixed(6)} cm of joint - the rod either floats off its follower or is sunk into it`);
  assert.ok(worstDrift < CORNER,
    `the pushrod-lifter joint opens or closes as the cycle turns: it moved ${worstDrift.toExponential(3)} cm off the gap the build pose has - a follower that leaves its rod is a follower that does not get lifted, and one that passes its rod is iron through iron`);
  console.log(`${KIN} pushrod-lifter joints: ${rows.length} joints, published joint gap ${worstPublished.toExponential(3)} cm, widest drawn joint gap ${worstDrawn.toFixed(6)} cm (${worstAt}), widest opening over ${KIN_CYCLE.length} crank poses ${worstDrift.toExponential(3)} cm; every joint sitting in a ${F.boreRadius.toFixed(4)} cm bore carrying a ${F.lifters[0].radius.toFixed(4)} cm follower`);
});

/** One drawn lever's published turn geometry: its hub on its own shaft line, and the
 *  bank's own along/out basis for reading a point in the plane that turn happens in. */
function leverPivot(R, rk, valve) {
  const shaft = R.shafts.find((s) => s.bank === rk.bank && s.valve === valve);
  assert.ok(shaft, `no published rocker shaft for bank ${rk.bank} ${valve}`);
  const up = new THREE.Vector3().fromArray(bankUp(rk.bank));
  const out = new THREE.Vector3().fromArray(bankOut(rk.bank));
  const hub = new THREE.Vector3(rk.x, 0, 0).addScaledVector(up, shaft.along).addScaledVector(out, shaft.pivotOut);
  return {
    shaft, up, basisOut: out, hub,
    at: (x, along, o) => new THREE.Vector3(x, 0, 0).addScaledVector(up, along).addScaledVector(out, o),
    // cm along and cm out of the shaft line, and the radius about it: the shaft line
    // runs along x, so dropping x is what measures distance to that line
    along: (p) => p.clone().sub(hub).dot(up),
    out: (p) => p.clone().sub(hub).dot(out),
    radius: (p) => Math.hypot(p.clone().sub(hub).dot(up), p.clone().sub(hub).dot(out)),
    angle: (p) => Math.atan2(p.clone().sub(hub).dot(up), p.clone().sub(hub).dot(out)),
  };
}

const wrapHalf = (a) => { let x = a; while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };

test(`${KIN}: every drawn rocker lever turns about its own published shaft line as one rigid solid, and carries no iron inside the bore that line is machined at`, async () => {
  const L = await ohvLayout();
  const R = L.ohvRockerLayout();
  const K = SPEC.variants.ohv.rocker;
  const built = await ohvBuilt();
  // 32nd vertex: the turn is the same for every point of a rigid solid, so a sampled
  // ring of iron pins the axis exactly - and tmp/8ad-probe11.mjs measured the full scan
  // against the sampled one and got the same innermost reach to 1e-4 cm.
  const STEP = 32;
  const rows = [];
  for (const valve of ['intake', 'exhaust']) {
    for (const rk of R.sides[valve].rockers) {
      const mesh = built.group.getObjectByName(`rocker-cyl${rk.cyl}-${valve}`);
      assert.ok(mesh, `the OHV build draws no lever named rocker-cyl${rk.cyl}-${valve} for the published rocker at x ${rk.x.toFixed(4)}`);
      const pv = leverPivot(R, rk, valve);
      assert.ok(rk.x >= pv.shaft.x0 - CORNER && rk.x <= pv.shaft.x1 + CORNER,
        `${mesh.name} stands at x ${rk.x.toFixed(4)} while the shaft journal it turns on runs x ${pv.shaft.x0.toFixed(4)}..${pv.shaft.x1.toFixed(4)} - a lever outside its journal has nothing to turn in`);
      rows.push({ rk, valve, mesh, pv, pos: mesh.geometry.attributes.position, bank: rk.bank, cyl: rk.cyl });
    }
  }
  // The iron is re-read off the live geometry at every pose, not off a copy taken once:
  // a drawn lever whose vertices themselves moved would otherwise hide from this law.
  const readIron = (it) => {
    const v = new THREE.Vector3();
    const out = [];
    for (let i = 0; i < it.pos.count; i += STEP) {
      v.fromBufferAttribute(it.pos, i).applyMatrix4(it.mesh.matrixWorld);
      out.push({ r: it.pv.radius(v), a: it.pv.angle(v), x: v.clone().sub(it.pv.hub).x });
    }
    return out;
  };
  let worstRadius = 0, worstX = 0, worstSpread = 0, innermost = Infinity, outermost = -Infinity;
  let worstHubGap = 0, hubGapAt = '';
  let worstAt = '', swingIntake = 0, swingExhaust = 0, swingAt = { intake: '', exhaust: '' };
  for (const it of rows) {
    built.update(0);
    built.group.updateMatrixWorld(true, true);
    const rest = readIron(it);
    let leverInner = Infinity;
    for (const s of rest) {
      leverInner = Math.min(leverInner, s.r);
      innermost = Math.min(innermost, s.r);
      outermost = Math.max(outermost, s.r);
    }
    assert.ok(leverInner >= R.shaftBoreR - CORNER,
      `${it.mesh.name} carries iron ${leverInner.toFixed(6)} cm from the shaft line it turns on, inside the ${R.shaftBoreR.toFixed(4)} cm bore that line is machined at - a lever whose hub is cut smaller than its journal cannot be pressed onto it`);
    if (leverInner - R.shaftBoreR > worstHubGap) { worstHubGap = leverInner - R.shaftBoreR; hubGapAt = it.mesh.name; }
    for (const theta of KIN_CYCLE) {
      built.update(theta);
      built.group.updateMatrixWorld(true, true);
      const now = readIron(it);
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < now.length; i++) {
        if (Math.abs(now[i].r - rest[i].r) > worstRadius) {
          worstRadius = Math.abs(now[i].r - rest[i].r);
          worstAt = `${it.mesh.name} at ${theta} crank deg: a point of its iron moved to ${now[i].r.toFixed(6)} cm from the shaft line against ${rest[i].r.toFixed(6)} cm at the build pose`;
        }
        worstX = Math.max(worstX, Math.abs(now[i].x - rest[i].x));
        const d = wrapHalf(now[i].a - rest[i].a);
        lo = Math.min(lo, d);
        hi = Math.max(hi, d);
      }
      // every sampled point of one lever turns by the same angle, or the solid bent
      worstSpread = Math.max(worstSpread, hi - lo);
      const turn = (lo + hi) / 2;
      const best = it.valve === 'intake' ? swingIntake : swingExhaust;
      if (Math.abs(turn) > Math.abs(best)) {
        if (it.valve === 'intake') swingIntake = turn; else swingExhaust = turn;
        swingAt[it.valve] = `${it.mesh.name} at ${theta} crank deg`;
      }
    }
  }
  assert.ok(worstRadius < CORNER, `a drawn lever does not keep its iron at a fixed reach of its shaft line: ${worstAt} is off by ${worstRadius.toExponential(3)} cm - that lever is not turning about the line its shaft is bored at`);
  assert.ok(worstX < CORNER, `a drawn lever slid along its shaft line as the cycle turned: the widest shift was ${worstX.toExponential(3)} cm - a lever that walks down its journal presses nothing, and it walks out of its support`);
  assert.ok(worstHubGap < CORNER, `a drawn lever's hub does not ride its journal: ${hubGapAt} stops ${worstHubGap.toFixed(6)} cm short of the ${R.shaftBoreR.toFixed(4)} cm bore its shaft line is machined at - a lever whose iron never reaches its journal is turned by nothing`);
  assert.ok(worstSpread < CORNER, `one lever's sampled iron turned by different amounts: the widest disagreement inside a single lever was ${worstSpread.toExponential(3)} rad - a rocker that flexes across its own arms is not a rigid lever`);
  console.log(`${KIN} lever turns: ${rows.length} drawn levers, drawn iron ${innermost.toFixed(6)}..${outermost.toFixed(6)} cm about the shaft line against the ${R.shaftBoreR.toFixed(4)} cm bore it turns in and the ${(R.shaftBoreR + K.castWall).toFixed(4)} cm hub; worst reach invariance ${worstRadius.toExponential(3)} cm, worst shift along the line ${worstX.toExponential(3)} cm, widest turn disagreement inside one lever ${worstSpread.toExponential(3)} rad, hub-to-journal gap ${worstHubGap.toExponential(3)} cm; widest turn over the cycle intake ${(swingIntake / DEG).toFixed(4)} deg (${swingAt.intake}), exhaust ${(swingExhaust / DEG).toFixed(4)} deg (${swingAt.exhaust})`);
});

test(`${KIN}: every drawn lever stands on its two published press points and turns by exactly its follower's travel over its shaft's published pushrod arm, in the sense that opens its valve`, async () => {
  const L = await ohvLayout();
  const E = await import('../src/engine/ohv.js');
  const { valveAxisDir } = await import('../src/engine/timing.js');
  const R = L.ohvRockerLayout();
  const P = L.ohvPushrods();
  const built = await ohvBuilt();
  // The baked geometry IS the lift-0 pose: src/render/valvetrain.js poses a lever by
  // the arc drive angle of issue #79 (src/engine/ohv.js ohvLeverAngle: the turn whose
  // pad arc travel equals the follower lift) about its shaft line, and at zero lift
  // that is the identity. So the baked iron is what the published route promises, and
  // every posed vertex is that promise turned by this lever's own drive angle.
  const rows = [];
  for (const valve of ['intake', 'exhaust']) {
    const side = R.sides[valve];
    for (const rk of side.rockers) {
      const mesh = built.group.getObjectByName(`rocker-cyl${rk.cyl}-${valve}`);
      assert.ok(mesh, `the OHV build draws no lever named rocker-cyl${rk.cyl}-${valve}`);
      const pv = leverPivot(R, rk, valve);
      const rod = P.rods.find((r) => r.cyl === rk.cyl && r.valve === valve);
      assert.ok(rod, `no published pushrod line feeds the lever at cyl ${rk.cyl} ${valve}`);
      const tip = rk.route.arm.at(-1);
      const pos = mesh.geometry.attributes.position;
      // pv.angle is the lever's own polar reading about its shaft line, taken off
      // the helper's closure so no key of the returned object can shadow the basis.
      const polar = pv.angle;
      const bake = (i) => new THREE.Vector3().fromBufferAttribute(pos, i);
      const posed = (i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      const press = { pad: pv.at(rod.x, rod.to, rod.out), tip: pv.at(tip.x, tip.along, tip.out) };
      let padI = -1, padD = Infinity, tipI = -1, tipD = Infinity;
      for (let i = 0; i < pos.count; i++) {
        const v = bake(i);
        const dp = v.distanceTo(press.pad);
        if (dp < padD) { padD = dp; padI = i; }
        const dt = v.distanceTo(press.tip);
        if (dt < tipD) { tipD = dt; tipI = i; }
      }
      rows.push({ rk, valve, mesh, pv, side, polar, bake, posed, press, padI, padD, tipI, tipD, cyl: SPEC.cylinders.find((c) => c.num === rk.cyl), bank: rk.bank });
    }
  }
  // (a) the baked lever iron stands on the press points its published route names
  let worstPress = 0, pressAt = '';
  for (const it of rows) {
    for (const [which, d] of [['pad', it.padD], ['tip', it.tipD]]) {
      if (d > worstPress) { worstPress = d; pressAt = `${it.mesh.name} ${which}`; }
      assert.ok(d < CORNER,
        `${it.mesh.name}: the closest iron to its published ${which} press point is ${d.toFixed(6)} cm away - src/engine/layout.js ohvRockerLayout() ends this arm at that point, and iron that is not there means the train does not deliver the cm its own route publishes`);
    }
  }
  // (b) the turn: this lever's own follower lift, paid along the ARC of its pad.
  // Issue #79 re-anchored this clause from |turn| x armPushrod == lift to the pad's
  // arc travel: the drive angle is the turn whose pad travel along the bore axis
  // equals the follower lift (src/engine/ohv.js ohvLeverKinematics), because the
  // linear reading leaves the pad iron off the pushrod top - tmp/79108-probe.mjs
  // measured 0.073918 cm there at the exhaust's full lift at 428 crank deg, which is
  // the separation #79 reports. The travel of a press point at (a, o) off the shaft
  // line read along the bore axis is a (cos t - 1) + o sin t, from layout numbers only.
  let worstArc = 0, arcAt = '';
  for (const it of rows) {
    const a0 = it.polar(it.bake(it.padI));
    const rod = P.rods.find((r) => r.cyl === it.rk.cyl && r.valve === it.valve);
    const aP = rod.to - it.side.along, oP = rod.out - it.side.pivotOut;
    const padTravel = (t) => aP * (Math.cos(t) - 1) + oP * Math.sin(t);
    for (const theta of KIN_CYCLE) {
      built.update(theta);
      built.group.updateMatrixWorld(true, true);
      const turn = wrapHalf(it.polar(it.posed(it.padI)) - a0);
      const lift = E.ohvLift(it.cyl, it.valve, theta);
      const err = Math.abs(padTravel(Math.abs(turn)) - lift);
      if (err > worstArc) {
        worstArc = err;
        arcAt = `${it.mesh.name} at ${theta} crank deg: its iron swept ${Math.abs(turn).toFixed(9)} rad, whose pad arc travel is ${padTravel(Math.abs(turn)).toFixed(6)} cm against the ${lift.toFixed(6)} cm this lobe publishes`;
      }
    }
  }
  assert.ok(worstArc < CORNER, `a drawn lever's turn does not pay for its follower's travel: ${arcAt} is off by ${worstArc.toExponential(3)} cm - a lever whose pad arc travel is not its follower lift stands its pad iron off the pushrod top (issue #79: the linear |turn| x armPushrod reading was the drive angle that opened this contact)`);
  // (c) the sense: one shaft, one turn direction, and that direction opens each valve
  const senses = {};
  let worstTip = 0, tipAt = '', wrongSense = '';
  for (const it of rows) {
    let peakTh = 0, peak = -1;
    for (const theta of KIN_CYCLE) {
      const lift = E.ohvLift(it.cyl, it.valve, theta);
      if (lift > peak) { peak = lift; peakTh = theta; }
    }
    built.update(peakTh);
    built.group.updateMatrixWorld(true, true);
    const a0 = it.polar(it.bake(it.padI));
    const sgn = Math.sign(wrapHalf(it.polar(it.posed(it.padI)) - a0));
    const key = `${it.bank} ${it.valve}`;
    if (senses[key] === undefined) senses[key] = sgn;
    assert.ok(senses[key] === sgn, `${it.mesh.name} turns with sense ${sgn} while its shaft-mates turn with ${senses[key]} - levers on one journal cannot split`);
    const dir = new THREE.Vector3().fromArray(valveAxisDir(it.cyl, it.valve));
    const disp = it.posed(it.tipI).sub(it.bake(it.tipI));
    const along = disp.dot(dir);
    if (along > 0 && !wrongSense) wrongSense = `${it.mesh.name} at its peak lift ${peak.toFixed(6)} cm moved its tip iron ${along.toFixed(6)} cm AGAINST the way its valve travels - that lever closes its valve instead of opening it`;
    const want = -E.ohvValveLift(it.cyl, it.valve, peakTh);
    if (Math.abs(along - want) > worstTip) { worstTip = Math.abs(along - want); tipAt = `${it.mesh.name} at ${peakTh} crank deg at ${want.toFixed(6)} cm of published valve lift`; }
  }
  assert.ok(!wrongSense, wrongSense);
  console.log(`${KIN} lever turns against the lift: ${rows.length} levers, baked iron within ${worstPress.toFixed(6)} cm of its published press points, worst |pad arc travel - ohvLift| ${worstArc.toExponential(3)} cm over ${KIN_CYCLE.length} crank poses; turn senses ${Object.entries(senses).map(([k, v]) => `${k} ${v > 0 ? '+' : '-'}1`).join(', ')}; tip iron travels the valve axis to within ${worstTip.toFixed(6)} cm of the published valve lift at the peak pose (${tipAt})`);
});

test(`${KIN}: each drawn lever carries its press iron along the arc of its own press radius, and the gap between that arc and the linear drive angle it is driven at stays inside the wall iron the lever is cast at (issue #79)`, async () => {
  const L = await ohvLayout();
  const E = await import('../src/engine/ohv.js');
  const { valveAxisDir } = await import('../src/engine/timing.js');
  const R = L.ohvRockerLayout();
  const P = L.ohvPushrods();
  const built = await ohvBuilt();
  const K = SPEC.variants.ohv.rocker;
  // The travel one turn t about the shaft line produces at a press point sitting `a` cm
  // out of that line and `o` cm along x off the lever's own plane through its hub, read
  // along the axis that press works against. tmp/8ad-probe19.mjs measured this form
  // against the drawn iron on all 16 levers: 5.258e-7 cm (pad side) and 6.087e-8 cm
  // (tip side), and the other sign of the o-term misses the drawn iron by 1.420e-1 cm.
  const moved = (q, t, dir, pv) => {
    const s = Math.sin(t), c = Math.cos(t);
    return (q.a * (c - 1) + q.o * s) * dir.dot(pv.up) + (q.o * (c - 1) - q.a * s) * dir.dot(pv.basisOut);
  };
  const rows = [];
  for (const valve of ['intake', 'exhaust']) {
    const side = R.sides[valve];
    for (const rk of side.rockers) {
      const mesh = built.group.getObjectByName(`rocker-cyl${rk.cyl}-${valve}`);
      assert.ok(mesh, `the OHV build draws no lever named rocker-cyl${rk.cyl}-${valve}`);
      const pv = leverPivot(R, rk, valve);
      const rod = P.rods.find((r) => r.cyl === rk.cyl && r.valve === valve);
      const tip = rk.route.arm.at(-1);
      const cyl = SPEC.cylinders.find((c) => c.num === rk.cyl);
      const pad = { a: rod.to - pv.shaft.along, o: rod.out - pv.shaft.pivotOut, dir: pv.up.clone(), arm: side.armPushrod };
      const tipP = { a: tip.along - pv.shaft.along, o: tip.out - pv.shaft.pivotOut, dir: new THREE.Vector3().fromArray(valveAxisDir(cyl, valve)), arm: side.armValve };
      const pos = mesh.geometry.attributes.position;
      const bake = (i) => new THREE.Vector3().fromBufferAttribute(pos, i);
      const posed = (i) => bake(i).applyMatrix4(mesh.matrixWorld);
      const press = [pv.at(rod.x, rod.to, rod.out), pv.at(tip.x, tip.along, tip.out)];
      let padI = -1, padD = Infinity, tipI = -1, tipD = Infinity;
      for (let i = 0; i < pos.count; i++) {
        const dp = bake(i).distanceTo(press[0]); if (dp < padD) { padD = dp; padI = i; }
        const dt = bake(i).distanceTo(press[1]); if (dt < tipD) { tipD = dt; tipI = i; }
      }
      rows.push({ rk, valve, mesh, pv, pad, tipP, cyl, bake, posed, padI, tipI, press, padD, tipD });
    }
  }
  // (a) the drawn press iron IS that closed form: its travel along its own press axis
  // matches what a turn at the published press offsets produces
  let worstForm = 0, formAt = '';
  for (const it of rows) {
    const a0 = it.pv.angle(it.bake(it.padI));
    for (const theta of KIN_CYCLE) {
      built.update(theta);
      built.group.updateMatrixWorld(true, true);
      const t = wrapHalf(it.pv.angle(it.posed(it.padI)) - a0);
      const here = [
        [Math.abs(it.posed(it.padI).sub(it.bake(it.padI)).dot(it.pad.dir) - moved(it.pad, t, it.pad.dir, it.pv)), 'pad'],
        [Math.abs(it.posed(it.tipI).sub(it.bake(it.tipI)).dot(it.tipP.dir) - moved(it.tipP, t, it.tipP.dir, it.pv)), 'tip'],
      ];
      for (const [err, which] of here) {
        if (err > worstForm) { worstForm = err; formAt = `${it.mesh.name} ${which} at ${theta} crank deg`; }
      }
    }
  }
  assert.ok(worstForm < CORNER, `the travel a drawn press iron takes along its press axis is not the arc of its own press radius: ${formAt} disagreed with the closed form of a turn about the shaft line by ${worstForm.toExponential(3)} cm - the press points src/engine/layout.js publishes are then not the points this train presses with`);
  // (b) the contact budget: what each press iron actually travels against what its
  // follower is published to travel, at every pose, and that budget against the wall
  // iron this lever is cast at. The budget is the arc-minus-linear term of the same
  // published press geometry, computed here from layout numbers only.
  const allowance = K.castWall;
  let worstPad = 0, padAt = '', worstTip = 0, tipAt = '', worstSepPad = 0, sepAt = '', worstSepTip = 0;
  let loadedPad = 0, loadedTip = 0, worstIdle = 0, idleAt = '', worstSameTurn = 0, sameTurnAt = '';
  let widestTurn = 0, widestTurnAt = 0;
  for (const it of rows) {
    const a0 = it.pv.angle(it.bake(it.padI));
    const byTurn = new Map();
    for (const theta of KIN_CYCLE) {
      built.update(theta);
      built.group.updateMatrixWorld(true, true);
      const t = wrapHalf(it.pv.angle(it.posed(it.padI)) - a0);
      const lift = E.ohvLift(it.cyl, it.valve, theta);
      const vLift = E.ohvValveLift(it.cyl, it.valve, theta);
      const dPad = it.posed(it.padI).sub(it.bake(it.padI)).dot(it.pad.dir);
      const dTip = it.posed(it.tipI).sub(it.bake(it.tipI)).dot(it.tipP.dir);
      const budPad = Math.abs(dPad - lift);
      const budTip = Math.abs(dTip + vLift);
      if (budPad > worstPad) { worstPad = budPad; padAt = `${it.mesh.name} at ${theta} crank deg at ${lift.toFixed(6)} cm of follower travel`; }
      if (budTip > worstTip) { worstTip = budTip; tipAt = `${it.mesh.name} at ${theta} crank deg at ${vLift.toFixed(6)} cm of valve lift`; }
      // The separation the LINEAR drive angle lift/armPushrod leaves at the published
      // press geometry - what issue #79 reported and what its arc drive now pays.
      // Derived here from layout numbers only: the old law drove t = lift / arm and
      // this term is |arc travel at that t minus the travel it promised|.
      const tLin = lift / it.pad.arm;
      const sepPad = Math.abs(moved(it.pad, tLin, it.pad.dir, it.pv) - lift);
      const sepTip = Math.abs(moved(it.tipP, tLin, it.tipP.dir, it.pv) + SPEC.variants.ohv.rockerRatio * lift);
      if (sepPad > worstSepPad) { worstSepPad = sepPad; sepAt = `${it.mesh.name} at ${theta} crank deg at ${lift.toFixed(6)} cm of follower travel`; }
      if (sepTip > worstSepTip) worstSepTip = sepTip;
      // (c) the budget's shape: it is a function of this lever's turn and nothing
      // else, so poses sharing a turn must share a budget. The zero-turn number is
      // reported, not asserted: the split clause above already forces the budget to
      // the closed form, which is 0 at zero turn - an assertion guarded on
      // |turn| < 1e-9 could not be broken by any control and was dropped for that.
      if (lift > 1e-9) loadedPad++;
      if (vLift > 1e-9) loadedTip++;
      if (lift <= 1e-9 && Math.abs(t) < 1e-9) {
        if (budPad > worstIdle) { worstIdle = budPad; idleAt = `${it.mesh.name} at ${theta} crank deg`; }
      }
      const key = t.toFixed(9);
      const seen = byTurn.get(key);
      if (seen) {
        const gap = Math.max(Math.abs(seen.pad - budPad), Math.abs(seen.tip - budTip));
        if (gap > worstSameTurn) {
          worstSameTurn = gap;
          sameTurnAt = `${it.mesh.name} at ${theta} and at ${seen.theta} crank deg both turn ${t.toFixed(6)} rad`;
        }
      } else byTurn.set(key, { pad: budPad, tip: budTip, theta });
      if (Math.abs(t) > widestTurn) { widestTurn = Math.abs(t); widestTurnAt = theta; }
    }
  }
  assert.ok(loadedPad >= 8 && loadedTip >= 8, `the press joints were not loaded enough to budget: ${loadedPad} follower-loaded and ${loadedTip} valve-loaded poses over ${rows.length} levers and ${KIN_CYCLE.length} crank poses - a budget measured on poses that carry nothing is not a budget`);
  assert.ok(worstPad < CORNER && worstTip < CORNER, `a drawn press iron does not pay its published travel: the pad joint opened ${worstPad.toExponential(3)} cm (${padAt}) and the tip joint ${worstTip.toExponential(3)} cm (${tipAt}) - the #79 arc drive holds every press joint to CORNER closure; a joint that opens this gap is the separation #79 reported, standing again`);
  assert.ok(worstSepPad >= 0.05, `the linear drive angle issue #79 fixed is not present in the published geometry: lift / armPushrod leaves at most ${worstSepPad.toFixed(6)} cm of pad separation at a loaded pose (${sepAt}) - the measured separation this fix pays was 0.073918 cm at the exhaust peak, and if the layout no longer derives a gap of that size this closure clause and #79's premise both need re-reading`);
  assert.ok(worstSameTurn < CORNER, `a drawn lever's press contact budget is not a function of its turn alone: ${sameTurnAt} carried budgets ${worstSameTurn.toExponential(3)} cm apart - a shortfall that changes at a fixed angle is not the arc of a press radius`);
  console.log(`${KIN} press arcs: ${rows.length} levers over ${KIN_CYCLE.length} crank poses, ${loadedPad} follower-loaded and ${loadedTip} valve-loaded; drawn press travel vs the closed form of a turn at the published press offsets ${worstForm.toExponential(3)} cm; press joints closed to pad ${worstPad.toExponential(3)} cm (${padAt}) and tip ${worstTip.toExponential(3)} cm (${tipAt}) - the ${allowance.toFixed(4)} cm cast wall is no longer spent on drive-angle error; the linear drive angle lift/armPushrod would leave pad ${worstSepPad.toFixed(6)} cm (${sepAt}) and tip ${worstSepTip.toFixed(6)} cm of separation, the gap #79's arc drive pays; dwell-pose budget ${worstIdle.toFixed(6)} cm (${idleAt}); same-turn disagreement ${worstSameTurn.toExponential(3)} cm over ${rows.length} levers; widest turn ${(widestTurn / DEG).toFixed(4)} deg at ${widestTurnAt} crank deg`);
});

test(`${KIN}: every valve of this train opens once and closes once per 720 at the crank angles its lobe profile is ground at, on its own cylinder's cycle, and the drawn valve iron leaves its seat at those same angles`, async () => {
  const E = await import('../src/engine/ohv.js');
  const L = await ohvLayout();
  const R = L.ohvRockerLayout();
  const built = await ohvBuilt();
  const wrap = (a) => ((a % 720) + 720) % 720;
  const STEP = 2;
  // One valve event read in the global crank frame. The lobe profile in
  // src/engine/ohv.js is ground from SPEC.valves' four published crank angles, so
  // an open window read here must land on those angles, not beside them.
  const read = (cyl, valve, lift) => {
    const at = (th) => lift(cyl, valve, wrap(th));
    const starts = [], ends = [];
    for (let i = 0; i < 360; i++) {
      const c = i * STEP, prev = i === 0 ? -STEP : c - STEP;
      if (at(c) > 0 && at(prev) === 0) {
        let lo = prev, hi = c;
        for (let k = 0; k < 44 && hi - lo > 1e-9; k++) { const m = (lo + hi) / 2; if (at(m) > 0) hi = m; else lo = m; }
        starts.push(wrap(hi));
      }
      if (at(c) === 0 && at(prev) > 0) {
        let lo = prev, hi = c;
        for (let k = 0; k < 44 && hi - lo > 1e-9; k++) { const m = (lo + hi) / 2; if (at(m) > 0) lo = m; else hi = m; }
        ends.push(wrap(lo));
      }
    }
    // one maximum inside the window: refine it by trisection off the 2 deg scan
    let coarse = 0, best = -1;
    for (let i = 0; i < 360; i++) { const l = at(i * STEP); if (l > best) { best = l; coarse = i * STEP; } }
    let lo = coarse - STEP, hi = coarse + STEP;
    for (let k = 0; k < 80; k++) {
      const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
      if (at(m1) < at(m2)) lo = m1; else hi = m2;
    }
    const peakAt = wrap((lo + hi) / 2), peak = at(peakAt);
    const open = starts.length ? starts[0] : NaN;
    const duration = starts.length && ends.length ? wrap(ends[0] - starts[0]) : NaN;
    return { ...starts, ends, open, duration, peakAt, peak, count: starts.length };
  };
  const rows = [];
  for (const valve of ['intake', 'exhaust']) {
    for (const rk of R.sides[valve].rockers) {
      // src/engine/ohv.js takes a cylinder, not its number: ohvLift() reads the
      // cylinder's own bank to find its lobe's follower azimuth.
      const C = SPEC.cylinders.find((c) => c.num === rk.cyl);
      rows.push({ cyl: C, num: rk.cyl, valve, pub: read(C, valve, E.ohvValveLift), fol: read(C, valve, E.ohvLift), rk });
    }
  }
  // (a) one window per valve per 720, at the four ground angles SPEC.valves publishes
  let badCount = '', worstEdge = 0, edgeAt = '', worstDur = 0, durAt = '';
  for (const r of rows) {
    if (r.pub.count !== 1) badCount = `${badCount} cyl${r.num}-${r.valve} ${r.pub.count}`;
    const wantOpen = crankEvent(r.cyl, r.valve === 'intake' ? V.intakeOpen : V.exhaustOpen);
    const wantClose = crankEvent(r.cyl, r.valve === 'intake' ? V.intakeClose : V.exhaustClose);
    const dOpen = Math.abs(wrap(r.pub.open - wantOpen + 360) - 360);
    const dEnd = Math.abs(wrap(r.pub.ends[0] - wantClose + 360) - 360);
    if (Math.max(dOpen, dEnd) > worstEdge) { worstEdge = Math.max(dOpen, dEnd); edgeAt = `cyl${r.num}-${r.valve} opens at ${r.pub.open.toFixed(4)} and closes at ${r.pub.ends[0].toFixed(4)} against ${wantOpen.toFixed(4)}/${wantClose.toFixed(4)}`; }
    const wantDur = eventDuration(r.valve);
    if (Math.abs(r.pub.duration - wantDur) > worstDur) { worstDur = Math.abs(r.pub.duration - wantDur); durAt = `cyl${r.num}-${r.valve} ${r.pub.duration.toFixed(4)} deg against the published ${wantDur}`; }
  }
  assert.ok(!badCount, `an OHV valve does not open exactly once per 720 crank degrees:${badCount} - a lobe that events twice or never is not the profile SPEC.valves grounds (issue #8 item 3)`);
  assert.ok(worstEdge < 1e-3, `an OHV valve event does not land on the ground angles it is published at: ${edgeAt} differs by ${worstEdge.toFixed(6)} crank deg from SPEC.valves intakeOpen/intakeClose/exhaustOpen/exhaustClose`);
  assert.ok(worstDur < 1e-3, `an OHV lobe's duration is not the published one: ${durAt} differs by ${worstDur.toFixed(6)} crank deg - timing.js eventDuration() and the grind src/engine/ohv.js machines are then not the same number`);
  // (b) the event's height and where it peaks: the nose passes the follower at the
  // published mid-event angle, the valve reaches exactly SPEC.valves.maxLift, and the
  // cam's own grind is that lift over the published rocker lever.
  // Issue #79 re-anchor: the peak this train reaches is the ARC travel of the lever's
  // tip at the drive angle its pad travel gives, derived here from layout numbers only
  // (same closed form src/engine/ohv.js poses with, recomputed independently so a typed
  // peak fails). The linear promise fol.peak x rockerRatio - the grind identity the row
  // was cut from - stays asserted as the ceiling the arc delivers under. Issue #168 then
  // re-published the row lift from that arc delivery (ohvPublishedLiftCm: 1.091972 cm
  // intake / 0.849761 cm exhaust at the published grind), so each row's peak is gated
  // against its own variant's published lift and there is no shortfall left to print.
  const P = L.ohvPushrods();
  let worstPeak = 0, peakAt = '', worstMid = 0, midAt = '', worstCeil = 0, ceilAt = '';
  let worstGrind = 0, grindAt = '', maxDelivered = 0, minDelivered = Infinity, minRow = null;
  let worstPub = 0, pubAt = '';
  const exhaustPeaks = [], intakePeaks = [];
  for (const r of rows) {
    const wantMid = crankEvent(r.cyl, eventMid(r.valve));
    const dMid = Math.abs(wrap(r.pub.peakAt - wantMid + 360) - 360);
    if (dMid > worstMid) { worstMid = dMid; midAt = `cyl${r.num}-${r.valve} peaks at ${r.pub.peakAt.toFixed(4)} against ${wantMid.toFixed(4)} crank deg`; }
    const side = R.sides[r.valve];
    const rod = P.rods.find((x) => x.cyl === r.num && x.valve === r.valve);
    const up = new THREE.Vector3().fromArray(bankUp(r.rk.bank));
    const ou = new THREE.Vector3().fromArray(bankOut(r.rk.bank));
    const dir = new THREE.Vector3().fromArray(valveAxisDir(r.cyl, r.valve));
    const dAlong = dir.dot(up), dOut = dir.dot(ou);
    const aP = rod.to - side.along, oP = rod.out - side.pivotOut;
    let loT = 0, hiT = Math.PI / 2 - Math.atan2(aP, oP);
    for (let k = 0; k < 70; k++) {
      const m = (loT + hiT) / 2;
      if (aP * (Math.cos(m) - 1) + oP * Math.sin(m) < r.fol.peak) loT = m; else hiT = m;
    }
    const tPeak = (loT + hiT) / 2;
    const seat = valveSeatPoint(r.cyl, r.valve);
    const aT = seat.along + SPEC.head.stemToTip * dAlong - side.along;
    const oT = seat.out + SPEC.head.stemToTip * dOut - side.pivotOut;
    const delivered = -((aT * (Math.cos(tPeak) - 1) + oT * Math.sin(tPeak)) * dAlong
      + (oT * (Math.cos(tPeak) - 1) - aT * Math.sin(tPeak)) * dOut);
    if (delivered > maxDelivered) maxDelivered = delivered;
    if (delivered < minDelivered) { minDelivered = delivered; minRow = `cyl${r.num}-${r.valve}`; }
    if (Math.abs(delivered - r.pub.peak) > worstPeak) {
      worstPeak = Math.abs(delivered - r.pub.peak);
      peakAt = `cyl${r.num}-${r.valve} peak lift ${r.pub.peak.toFixed(6)} cm against the lever's derived arc delivery ${delivered.toFixed(6)} cm at a ${(tPeak / DEG).toFixed(4)} deg drive`;
    }
    if (r.pub.peak - V.maxLift > worstCeil) { worstCeil = r.pub.peak - V.maxLift; ceilAt = `cyl${r.num}-${r.valve} ${r.pub.peak.toFixed(6)} cm`; }
    if (Math.abs(r.fol.peak * SPEC.variants.ohv.rockerRatio - V.maxLift) > worstGrind) { worstGrind = Math.abs(r.fol.peak * SPEC.variants.ohv.rockerRatio - V.maxLift); grindAt = `cyl${r.num}-${r.valve}`; }
    const pubLift = E.ohvPublishedLiftCm(r.valve);
    if (Math.abs(r.pub.peak - pubLift) > worstPub) {
      worstPub = Math.abs(r.pub.peak - pubLift);
      pubAt = `cyl${r.num}-${r.valve} peaks at ${r.pub.peak.toFixed(6)} cm against the published row lift ${pubLift.toFixed(6)} cm`;
    }
    (r.valve === 'exhaust' ? exhaustPeaks : intakePeaks).push({ num: r.num, at: r.pub.peakAt });
  }
  assert.ok(worstPeak < 1e-6, `an OHV valve event does not deliver the arc travel of its own lever: ${peakAt} disagree by ${worstPeak.toExponential(3)} cm - the peak of this train is the tip's arc at the drive angle its pad travel gives, derived from src/engine/layout.js, never typed (issue #79)`);
  assert.ok(worstCeil <= 1e-9, `an OHV valve event exceeds the published lift: ${ceilAt} against SPEC.valves.maxLift ${V.maxLift} - the tip would enter the crown clearance the grind was cut to avoid`);
  assert.ok(worstMid < 1e-3, `an OHV lobe's nose does not pass its follower at the published mid-event angle: ${midAt} differs by ${worstMid.toFixed(6)} crank deg (issue #8 item 3)`);
  assert.ok(worstGrind < 1e-4, `the follower peak of ${grindAt} times the published rocker lever is not the published lift - the grind derived as maxLift/rockerRatio no longer describes this lobe`);
  assert.ok(worstPub < 1e-6, `an OHV valve event does not peak at the row lift its own variant publishes: ${pubAt} - off by ${worstPub.toExponential(3)} cm; ohvPublishedLiftCm is the valve-side authority issue #168 re-published from the arc delivery, so a row peaking beside it is a lift this tree cannot publish`);
  // (c) the 16 events sit on their own cylinders' cycles: 8 exhaust peaks and 8 intake
  // peaks, each row 90 crank degrees apart, the two rows 231 crank degrees apart.
  const rowSpread = (list, name) => {
    const a = list.map((e) => e.at).sort((x, y) => x - y);
    let worst = 0, at = '';
    for (let i = 0; i < a.length; i++) {
      const gap = wrap(a[(i + 1) % a.length] - a[i]);
      if (Math.abs(gap - 90) > worst) { worst = Math.abs(gap - 90); at = `cyl${list.find((e) => e.at === a[i]).num} to ${list.find((e) => e.at === a[(i + 1) % a.length]).num} at ${gap.toFixed(4)} deg`; }
    }
    assert.ok(a.length === 8, `the ${name} events of this train number ${a.length} instead of 8 - one per cylinder`);
    assert.ok(worst < 1e-3, `the ${name} events of this train are not 90 crank degrees apart the way the cylinders stand: ${at}`);
    return a[0];
  };
  rowSpread(exhaustPeaks, 'exhaust');
  rowSpread(intakePeaks, 'intake');
  // Per cylinder the two events of its own cycle stand at the published separation:
  // the mid-event angles of SPEC.valves' four ground angles, 231 crank degrees.
  const wantSep = Math.abs(wrap(eventMid('intake') - eventMid('exhaust') + 360) - 360);
  const byCyl = new Map();
  for (const r of rows) { const e = byCyl.get(r.num) ?? {}; e[r.valve] = r.pub.peakAt; byCyl.set(r.num, e); }
  let worstSep = 0, sepAt = '';
  for (const [num, e] of byCyl) {
    const d = Math.abs(wrap(e.intake - e.exhaust + 360) - 360);
    if (Math.abs(d - wantSep) > worstSep) {
      worstSep = Math.abs(d - wantSep);
      sepAt = `cyl${num}: its exhaust peaks at ${e.exhaust.toFixed(4)} and its intake at ${e.intake.toFixed(4)} crank deg`;
    }
  }
  assert.ok(worstSep < 1e-3, `a cylinder's two valve events are not the ${wantSep.toFixed(4)} crank degrees apart its published ground angles give: ${sepAt} is off by ${worstSep.toFixed(6)} crank deg - the lobes of one cylinder are indexed off its own cycle (issue #8 item 3)`);
  // (d) the drawn iron: the valve solid this lever presses leaves its published rest
  // pose at the same angles the profile opens and closes at. Measured on the drawn tip
  // landmark - the vertex nearest this lever's own published tip press point - not on
  // the group origin the pose is written to.
  let drawnWorst = 0, drawnAt = '', drawnNone = '';
  for (const r of rows) {
    const valveG = built.group.getObjectByName(`valve-cyl${r.num}-${r.valve}`);
    if (!valveG) { drawnNone = `${drawnNone} valve-cyl${r.num}-${r.valve}`; continue; }
    // the retainer is the iron this lever's tip presses, so it is the solid whose
    // leaving and returning is the drawn event
    const solid = valveG.children.find((c) => c.geometry && c.userData?.part === 'valve retainer');
    assert.ok(solid, `${valveG.name} carries no valve retainer solid to read the event off (children: ${valveG.children.map((c) => c.userData?.part ?? c.name).join(', ')})`);
    const C = r.cyl;
    const dir = new THREE.Vector3().fromArray(valveAxisDir(C, r.valve));
    const up = new THREE.Vector3().fromArray(bankUp(r.rk.bank));
    const ou = new THREE.Vector3().fromArray(bankOut(r.rk.bank));
    const e = r.rk.route.arm.at(-1);
    const tipW = new THREE.Vector3(e.x, 0, 0).addScaledVector(up, e.along).addScaledVector(ou, e.out);
    built.update(r.pub.peakAt);
    built.group.updateMatrixWorld(true, true);
    const vp = solid.geometry.attributes.position;
    let idx = 0, best = Infinity;
    for (let i = 0; i < vp.count; i++) {
      const d = new THREE.Vector3().fromBufferAttribute(vp, i).applyMatrix4(solid.matrixWorld).distanceTo(tipW);
      if (d < best) { best = d; idx = i; }
    }
    const bake = () => new THREE.Vector3().fromBufferAttribute(vp, idx);
    // rest = the drawn pose at a pose this valve is closed at; its published lift is
    // exactly 0 there, and the pose law is a pure function of crank angle.
    const restTh = wrap(crankEvent(r.cyl, r.valve === 'intake' ? 180 : 540));
    built.update(restTh);
    built.group.updateMatrixWorld(true, true);
    const restVert = bake().applyMatrix4(solid.matrixWorld).clone();
    const openAt = (th) => {
      built.update(wrap(th));
      built.group.updateMatrixWorld(true, true);
      return -bake().applyMatrix4(solid.matrixWorld).sub(restVert).dot(dir);
    };
    const starts = [], ends = [];
    for (let i = 0; i < 360; i++) {
      const c = i * STEP, prev = i === 0 ? -STEP : c - STEP;
      const cur = Math.max(0, openAt(c)), was = Math.max(0, openAt(prev));
      if (cur > 0 && was === 0) {
        let lo = prev, hi = c;
        for (let k = 0; k < 44 && hi - lo > 1e-9; k++) { const m = (lo + hi) / 2; if (openAt(m) > 0) hi = m; else lo = m; }
        starts.push(wrap(hi));
      }
      if (cur === 0 && was > 0) {
        let lo = prev, hi = c;
        for (let k = 0; k < 44 && hi - lo > 1e-9; k++) { const m = (lo + hi) / 2; if (openAt(m) > 0) lo = m; else hi = m; }
        ends.push(wrap(lo));
      }
    }
    if (starts.length !== 1 || ends.length !== 1) { drawnNone = `${drawnNone} ${valveG.name} (${starts.length} drawn openings)`; continue; }
    const wantOpen = crankEvent(r.cyl, r.valve === 'intake' ? V.intakeOpen : V.exhaustOpen);
    const wantClose = crankEvent(r.cyl, r.valve === 'intake' ? V.intakeClose : V.exhaustClose);
    const dO = Math.abs(wrap(starts[0] - wantOpen + 360) - 360);
    const dC = Math.abs(wrap(ends[0] - wantClose + 360) - 360);
    if (Math.max(dO, dC) > drawnWorst) {
      drawnWorst = Math.max(dO, dC);
      drawnAt = `${valveG.name} (landmark ${best.toFixed(4)} cm off its lever's tip press point) opens at ${starts[0].toFixed(4)} and closes at ${ends[0].toFixed(4)} against ${wantOpen.toFixed(4)}/${wantClose.toFixed(4)} crank deg`;
    }
  }
  assert.ok(!drawnNone, `a drawn OHV valve cannot be measured against its own event:${drawnNone} - the train would then press iron this gate cannot see`);
  assert.ok(drawnWorst < 1e-3, `the drawn valve iron leaves and returns to its rest pose off the published event: ${drawnAt} differs by ${drawnWorst.toFixed(6)} crank deg - the lever presses the iron at a timing its own lobe profile does not publish`);
  console.log(`${KIN} valve events: 16 valves, one window each per 720, worst edge off the published ground angles ${worstEdge.toFixed(6)} crank deg, worst duration off eventDuration ${worstDur.toFixed(6)} crank deg; peaks derived from the lever arc within ${worstPeak.toExponential(3)} cm of the drawn lift (max ${maxDelivered.toFixed(4)} cm intake row, min ${minDelivered.toFixed(4)} cm at ${minRow}, every row within ${worstPub.toExponential(3)} cm of the published row lifts ohvPublishedLiftCm ${E.ohvPublishedLiftCm('intake').toFixed(4)} / ${E.ohvPublishedLiftCm('exhaust').toFixed(4)} cm - issue #168 published the row lifts from the arc delivery; the grind identity ${V.maxLift} cm at follower x ratio stands as the ceiling), nose worst ${worstMid.toFixed(6)} crank deg off eventMid, grind identity ${worstGrind.toExponential(3)} cm; 16 events in two 90 deg rows, per-cylinder intake/exhaust peak separation worst ${worstSep.toFixed(6)} crank deg off ${wantSep.toFixed(4)}; drawn iron worst ${drawnWorst.toFixed(6)} crank deg off its published open/close`);
});
