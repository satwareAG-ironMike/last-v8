// Valvetrain renderer contract (written RED first).
// Four DOHC camshafts turn at exactly half crank speed; every lobe nose must
// physically point at its follower exactly when timing.js says lift peaks;
// the whole valve train is a closed kinematic chain: cam -> bucket -> shim ->
// valve tip -> spring -> fixed head seat, each link verified in world cm.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SPEC, camAxisStation, wrap360, signedAngle, endDiscFaceX, bankUp, bankOut, camAxisBank } from '../src/engine/spec.js';
import { bandIndexOf, chainPose, driveContract, rootRadius, wrapRadius } from '../src/engine/drive.js';
import { engineUnits, proxyMaterials } from './support/engine-triangles.mjs';
import {
  lobeProfileRadius, lobeIndexAngle, lobeAzimuth, followerAzimuth, lobeContactLift,
  valveLift, valveAxisPoint, valveSeatPoint, valveAxisDir, camAxisPoint,
  eventMid, crankEvent, cycleAngle,
} from '../src/engine/timing.js';

const H = SPEC.head;
const V = SPEC.valves;
const DEG = Math.PI / 180;
const EPS = 1e-3;

const camGroupNames = ['cam-L-intake', 'cam-L-exhaust', 'cam-R-intake', 'cam-R-exhaust'];
const valves = ['intake', 'exhaust'];

// ---- derived from issue #8 rows A1-G5 (cam drive), A1-G6 (lobe stages + contact law),
// ---- A1-G7 (manufacturable bearings). Each one states what THIS tree measures today.
test('A1-G5 derived for V12: the cam drive is a drawn chain - one pitch for both published sprockets, one chain per camshaft on its own band, every link exactly that pitch, every roller seated in the gap its sprocket turns to, every chain inside its band and fore of the casting', async () => {
  const units = engineUnits(proxyMaterials());
  for (const g of [units.cranktrain, units.valvetrain, units.drive]) g.updateMatrixWorld(true);
  const C = SPEC.crank.sprocket;
  const S = SPEC.cam.sprocket;
  const CH = SPEC.chain;
  const pitch = (2 * Math.PI * C.pitchR) / C.teeth;
  assert.ok(Math.abs(pitch - (2 * Math.PI * S.pitchR) / S.teeth) < 1e-9, 'both published sprockets must share one chain pitch');
  const a = camAxisPoint(SPEC.cylinders[0], 'intake');
  const d = Math.hypot(a.y, a.z);
  const run = Math.sqrt(d * d - (S.pitchR - C.pitchR) ** 2); // a chain's straight run between two circles
  assert.ok(d > C.pitchR + S.pitchR, `the two pitch circles stand ${d.toFixed(3)} cm apart, a straight run between them is ${run.toFixed(3)} cm and touching them needs ${(C.pitchR + S.pitchR).toFixed(2)} cm: this is a chain drive, so the gate measures a chain`);

  const dc = driveContract();
  assert.equal(dc.chainCount, S.bands.length, `the drive contracts ${dc.chainCount} chains for ${S.bands.length} published cam bands`);
  const chains = units.drive.children.filter((o) => /^cam-chain-/.test(o.name));
  assert.equal(chains.length, S.bands.length, `the drive draws ${chains.length} chains for ${S.bands.length} camshafts`);
  const laneRoot = units.cranktrain.getObjectByName('sprocket');
  const lanes = laneRoot.children.filter((m) => /^sprocket-lane-/.test(m.name));
  assert.equal(lanes.length, S.bands.length, `the crank nose carries ${lanes.length} bored 18-tooth lanes for ${S.bands.length} chains`);

  let worstLink = 0, worstPoly = 0, worstClock = 0, seatAir = Infinity, leaveAir = Infinity;
  let tipShort = 0, bandOut = 0, bandAir = Infinity, foreClear = Infinity, takeUp = 0, infeasible = 0;
  for (const cylBank of ['L', 'R']) {
    for (const valve of valves) {
      const name = `cam-chain-${cylBank}-${valve}`;
      const chain = units.drive.getObjectByName(name);
      assert.ok(chain, `${name}: this camshaft has no chain`);
      const i = bandIndexOf(cylBank, valve);
      assert.equal(chain.userData.band, S.bands[i], `${name}: chained on band ${chain.userData.band}; the band ${cylBank} ${valve} rides is ${S.bands[i]}`);
      const rollers = chain.children.filter((m) => m.isMesh && /-roller-/.test(m.name));
      assert.equal(rollers.length, dc.linkCounts[i], `${name}: ${rollers.length} drawn rollers for a ${dc.linkCounts[i]}-link chain`);
      assert.ok(Math.abs(rollers.length * pitch - dc.runs[i].loop) < 1e-6, `${name}: loop ${dc.runs[i].loop.toFixed(3)} is not ${rollers.length} links of ${pitch.toFixed(5)}`);

      const axis = camAxisPoint(SPEC.cylinders.find((c) => c.bank === cylBank), valve);
      const camMetal = machinedVerts(units.valvetrain, new RegExp(`^cam-sprocket-${cylBank}-${valve}$`), axis);
      const laneMetal = machinedVerts(laneRoot, new RegExp(`^sprocket-lane-${i}$`), { y: 0, z: 0 });
      const metal = camMetal.concat(laneMetal);
      // the tooth-space floor is the arc point on the gap axis, so a machined gap shows
      // up as a floor vertex at rootRadius; the extrusion repeats a profile vertex over
      // its caps and walls, hence distinct azimuths rather than a raw count
      const floorsAbout = (metal, root) => new Set(metal
        .filter((q) => Math.abs(q.r - root) < 1e-6).map((q) => q.az.toFixed(6)));
      const camFloors = metalSet(camMetal, rootRadius(S.pitchR));
      const laneFloors = metalSet(laneMetal, rootRadius(C.pitchR));
      assert.ok(camFloors.az.size === S.teeth && laneFloors.az.size === C.teeth,
        `${name}: machined gap floors at ${camFloors.az.size} cam / ${laneFloors.az.size} crank azimuths, expected ${S.teeth} / ${C.teeth} - a sprocket with fewer floors than its tooth count has gaps that were not cut`);
      assert.ok(Math.max(...camMetal.map((q) => q.r)) >= wrapRadius(S.teeth) + CH.rollerR,
        `${name}: the drawn cam sprocket tip stands under the top of the roller it is supposed to capture`);
      assert.ok(Math.max(...laneMetal.map((q) => q.r)) >= wrapRadius(C.teeth) + CH.rollerR,
        `${name}: the drawn nose lane tip stands under the top of the roller it is supposed to capture`);

      for (let k = 0; k < rollers.length; k++) {
        const p = rollers[k].position, q = rollers[(k + 1) % rollers.length].position;
        worstLink = Math.max(worstLink, Math.abs(p.distanceTo(q) - pitch));
        const seated = rollers[k].userData.on !== 'span';
        const origin = rollers[k].userData.on === 'crank' ? { y: 0, z: 0 } : axis;
        if (seated) {
          const r = Math.hypot(p.y - origin.y, p.z - origin.z);
          worstPoly = Math.max(worstPoly, Math.abs(r - wrapRadius(rollers[k].userData.on === 'crank' ? C.teeth : S.teeth, pitch)));
          const az = (Math.atan2(p.y - origin.y, p.z - origin.z) * 180) / Math.PI;
          const floors = (rollers[k].userData.on === 'crank' ? laneFloors : camFloors).verts;
          worstClock = Math.max(worstClock, Math.min(...floors.map((f) => azOff(az, f.az))));
        }
        const near = Math.min(...metal.map((m) => Math.hypot(m.y - p.y, m.z - p.z)));
        if (seated) seatAir = Math.min(seatAir, near - CH.rollerR);
        else leaveAir = Math.min(leaveAir, near - CH.rollerR);
      }

      const bb = new THREE.Box3().setFromObject(chain);
      if (bb.min.x < S.bands[i] || bb.max.x > S.bands[i] + S.width) bandOut += 1;
      foreClear = Math.min(foreClear, bb.min.x - endDiscFaceX());
      chain.userData.bb = [bb.min.x, bb.max.x];
    }
  }
  const xs = [...chains].sort((p, q) => p.userData.bb[0] - q.userData.bb[0])
    .map((c) => ({ name: c.name, min: c.userData.bb[0], max: c.userData.bb[1] }));
  for (let k = 0; k + 1 < xs.length; k++) bandAir = Math.min(bandAir, xs[k + 1].min - xs[k].max);

  // a rigid whole-link chain only fits if the published tensioner travel takes up the
  // closure at every crank angle of a full cycle, not just at the pose it was designed at
  let samples = 0;
  for (const frame of dc.runs) {
    for (let theta = 0; theta <= 720; theta += 5) {
      samples += 1;
      const pose = chainPose(frame, theta);
      if (!pose.engagement.feasible) infeasible += 1;
      takeUp = Math.max(takeUp, pose.spans.A.takeUp, pose.spans.B.takeUp);
    }
  }

  console.log(
    `drive audit: crank ${C.teeth} teeth on ${C.pitchR} and cam ${S.teeth} on ${S.pitchR} share one pitch of ${pitch.toFixed(5)} cm; ` +
      `a cam axis stands ${d.toFixed(4)} cm from the crank axis, so the straight run between the two circles is ${run.toFixed(4)} cm while ` +
      `pitch circles touching would need ${(C.pitchR + S.pitchR).toFixed(2)} cm; drawn ${chains.length} chains of ` +
      `${chains.map((c) => c.children.filter((m) => m.isMesh && /-roller-/.test(m.name)).length).join('/')} rollers, ` +
      `wraps ${dc.wrapCounts.join('/')}, worst link-length error ${worstLink.toExponential(2)} cm, worst wrap polygon error ${worstPoly.toExponential(2)} cm, ` +
      `worst clocking off a machined gap ${worstClock.toExponential(2)} deg, seated roller air ${seatAir.toFixed(4)} cm, climbing-out roller air ${leaveAir.toFixed(4)} cm, ` +
      `worst span closure ${takeUp.toFixed(4)} cm against ${CH.tensionerTravel} cm travel over ${samples} sampled crank positions and ${infeasible} infeasible engagements, ` +
      `neighbouring chains ${bandAir.toFixed(4)} cm apart in x against ${CH.bandClr}, nearest chain iron ${foreClear.toFixed(4)} cm fore of the casting plane`
  );

  assert.equal(infeasible, 0, `${infeasible} crank positions in a 720 deg cycle leave no engagement whose span closures fit the published ${CH.tensionerTravel} cm tensioner travel`);
  assert.ok(takeUp <= CH.tensionerTravel, `the drive's worst span closure is ${takeUp.toFixed(4)} cm and the published tensioner takes up ${CH.tensionerTravel}`);
  assert.equal(bandOut, 0, `${bandOut} chains have iron standing outside the band width they are published on`);
  assert.ok(worstLink < 1e-6, `drawn links are up to ${worstLink.toExponential(2)} cm away from the ${pitch.toFixed(5)} cm pitch they must all be`);
  assert.ok(worstPoly < 1e-6, `seated rollers stand up to ${worstPoly.toExponential(2)} cm off the polygon their sprocket gaps are cut for`);
  assert.ok(worstClock < 1e-4, `the machined gaps are clocked up to ${worstClock.toExponential(2)} deg away from the chain that rides them`);
  assert.ok(seatAir >= CH.gapClr * 0.9, `a seated roller is ${seatAir.toFixed(4)} cm from the drawn metal of its own band, against the ${CH.gapClr} cm its gap was cut with`);
  assert.ok(leaveAir > 0, `the link climbing out of the wrap crosses the drawn metal by ${(-leaveAir).toFixed(4)} cm`);
  assert.ok(bandAir >= CH.bandClr - 1e-9, `chains in neighbouring bands stand ${bandAir.toFixed(4)} cm apart in x against the published ${CH.bandClr}`);
  assert.ok(foreClear > 0, `chain iron stands ${(-foreClear).toFixed(4)} cm inside the fore casting plane`);
});

test('A1-G6 derived for V12: a drawn lobe holds its drawn follower - the face the mesh actually presents at the follower azimuth equals base circle plus published lift, at every crank angle of the cycle', async () => {
  const { group, update } = await buildValvetrain();
  const dir = new THREE.Vector3();
  const wp = new THREE.Vector3();
  let worst = { off: 0, at: null, face: 0, want: 0 };
  for (const theta of [0, 45, 90, 135, 180, 225, 270, 315, 360, 405, 450, 495, 540, 585, 630, 675, 719]) {
    update(theta);
    for (const cyl of SPEC.cylinders) {
      for (const valve of valves) {
        const lobe = group.getObjectByName(`lobe-cyl${cyl.num}-${valve}`);
        const bucket = group.getObjectByName(`bucket-cyl${cyl.num}-${valve}`);
        assert.ok(lobe && bucket, `cyl ${cyl.num} ${valve}: lobe or bucket missing from the drawn train`);
        const cap = camAxisPoint(cyl, valve);
        // The follower sits on the -valveAxisDir side of the cam axis - the same
        // convention the bucket law uses when it places the bucket at cap - d * (radius).
        d2v(dir, valveAxisDir(cyl, valve));
        // Support function of the DRAWN mesh in the follower direction: the farthest
        // point of the machined face toward the follower is what a flat follower rides.
        // Support function of the DRAWN mesh over the follower's own footprint: the
        // farthest point of the machined face toward the follower, counting only points
        // that stand within the bucket cup's radius of the follower axis. A flank corner
        // outside the cup cannot hold the follower, so it is not the contact point.
        let face = -Infinity;
        const pos = lobe.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          wp.fromBufferAttribute(pos, i);
          lobe.localToWorld(wp);
          wp.sub(new THREE.Vector3(cap.x, cap.y, cap.z));
          const along = -wp.dot(dir);
          const lateral = Math.sqrt(Math.max(0, wp.lengthSq() - along * along));
          if (lateral > H.bucketRadius) continue;
          face = Math.max(face, along);
        }
        const want = H.camBaseRadius + valveLift(cyl, valve, theta);
        const off = want - face;
        if (Math.abs(off) > Math.abs(worst.off)) worst = { off, at: `cyl ${cyl.num} ${valve} at theta ${theta}`, face, want };
      }
    }
  }
  console.log(
    `contact audit: ${SPEC.cylinders.length} axes x ${valves.length} valves x 17 crank angles sampled on the drawn meshes within the ${H.bucketRadius} cm bucket cup; worst gap between the published ` +
      `follower plane (base ${H.camBaseRadius} + lift) and the face the drawn lobe presents is ${worst.off.toFixed(4)} cm ` +
      `at ${worst.at} (drawn face ${worst.face.toFixed(4)} cm, published ${worst.want.toFixed(4)} cm)`
  );
  assert.ok(Math.abs(worst.off) <= 0.05, `the drawn lobe at ${worst.at} presents ${worst.face.toFixed(4)} cm toward its follower while the published follower plane stands ${worst.want.toFixed(4)} cm off the cam axis: a follower either rides the face the profile machines, or it hangs in the air, or it cuts into the nose. Issue #8's v8 row A1-G6 requires lift from the follower's own contact law and the knife-edge oracle replaced rather than left beside a no-penetration gate`);
});

// Issue #125 close-out. This is the valvetrain's own view of the cam bearing: the shaft
// this train turns must ride the published oil film INSIDE a shell under a split cap at
// every station it crosses. The casting-side law (test/heads.test.mjs) measures cradle,
// cap and shell against the published stack inside each head; what this law measures is
// the gap between the two drawn assemblies, station by station, the same gap this file
// measured as solid iron when its audit last ran: journal 1.75 under a 2.05 sleeve,
// 0.30 cm of material and no film at all (tmp/v12-125-base.out, the todo clause's own
// audit line). The stack itself - journal -> film -> shell -> line bore - is published
// once in SPEC.cam.bearing (src/engine/spec.js), and src/render/heads.js + this tree's
// camshaft draw from it, so the law below measures, it does not restate.
test('A1-G7 derived for V12: a cam bearing is a shell under a split cap with a published running clearance and an oil hole', async () => {
  const { group } = await buildValvetrain();
  const heads = await buildHeads();
  group.updateMatrixWorld(true);
  heads.group.updateMatrixWorld(true);
  const B = SPEC.cam.bearing;
  const EPS = 1e-4; // drawn-radius tolerance of this tree's split-tunnel law (baked quaternion + lathe trig)
  let cradles = 0, caps = 0, shells = 0, drilled = 0;
  let jrLo = Infinity, jrHi = -Infinity, worst = { off: 0, at: '' };
  for (const bank of ['L', 'R']) for (const valve of ['intake', 'exhaust']) {
    const up = new THREE.Vector3().fromArray(bankUp(bank));
    const out = new THREE.Vector3().fromArray(bankOut(bank));
    const [camA, camO] = camAxisBank(bank, valve);
    const radial = (p) => Math.hypot(p.dot(up) - camA, p.dot(out) - camO);
    const shaft = group.getObjectByName(`camshaft-${bank}-${valve}`);
    assert.ok(shaft, `the drawn ${bank} ${valve} camshaft is missing: the journal is the bearing surface this row gates`);
    // the lathe vertices stand at the journal's two ends, so the radius is read once
    // over the shaft (a straight turned journal) and the reach is gated per station
    const tv = new THREE.Vector3();
    let jr = 0, xLo = Infinity, xHi = -Infinity;
    const pos = shaft.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      tv.fromBufferAttribute(pos, i);
      shaft.localToWorld(tv);
      jr = Math.max(jr, radial(tv));
      xLo = Math.min(xLo, tv.x); xHi = Math.max(xHi, tv.x);
    }
    jrLo = Math.min(jrLo, jr); jrHi = Math.max(jrHi, jr);
    for (const bx of SPEC.cam.bearings) {
      assert.ok(xLo <= bx - SPEC.cam.bearingHalf + EPS && xHi >= bx + SPEC.cam.bearingHalf - EPS,
        `${bank} ${valve}: the drawn journal spans x ${xLo.toFixed(2)}..${xHi.toFixed(2)} and stops short of the ${SPEC.cam.bearingHalf} cm bearing width at its published station x ${bx} - a shaft that does not reach its own bearing rides on nothing`);
      const cradle = heads.group.getObjectByName(`cradle-${bank}-${valve}-${bx}`);
      const cap = heads.group.getObjectByName(`cap-${bank}-${valve}-${bx}`);
      assert.ok(cradle && cap,
        `${bank} ${valve} station x ${bx}: ${(cradle ? 1 : 0) + (cap ? 1 : 0)} of 2 tunnel halves drawn - a line-bored tunnel is a cradle in the casting under a cap that comes off, issue #8's v8 row A1-G7`);
      cradles++; caps++;
      for (const half of ['cap', 'cradle']) {
        const sh = heads.group.getObjectByName(`shell-${bank}-${valve}-${bx}-${half}`);
        assert.ok(sh, `${bank} ${valve} station x ${bx}: no ${half} shell half drawn - a bearing is a replaceable shell pressed into each half of the tunnel`);
        shells++;
        if (sh.userData.oilAz) drilled++;
        const sp = sh.geometry.attributes.position;
        let rMin = Infinity;
        for (let i = 0; i < sp.count; i++) {
          tv.fromBufferAttribute(sp, i);
          sh.localToWorld(tv);
          rMin = Math.min(rMin, radial(tv));
        }
        const film = rMin - jr;
        const off = film - B.oilFilm;
        if (Math.abs(off) > Math.abs(worst.off)) worst = { off, at: `${bank} ${valve} x ${bx} ${half}` };
        assert.ok(Math.abs(off) < EPS,
          `${worst.at}: the drawn journal stands ${jr.toFixed(4)} cm off its line and the drawn shell's inside face ${rMin.toFixed(4)} cm - a measured film of ${film.toFixed(4)} cm against the published ${B.oilFilm} cm. ${film <= 0 ? 'Shaft on shell: no film means the sleeve this issue measured, iron shearing iron.' : `A gap wider than the published film is the ${B.oilFilm} cm bearing floating as rattle, the shrink-fit of a different thickness.`}`);
      }
    }
  }
  assert.ok(B.oilFilm > 0 && B.oilFilm < 0.10,
    `the bearing row publishes ${B.oilFilm} cm of running clearance: a bearing needs a published film the shaft can float on, not an iron shrink-fit (issue #125 measured 0.30 cm of material between journal and sleeve)`);
  const stations = 2 * 2 * SPEC.cam.bearings.length;
  assert.equal(cradles, stations, `${cradles} cradles for ${stations} published stations: every station a cam rides needs its tunnel half in the casting`);
  assert.equal(caps, stations, `${caps} caps for ${stations} published stations: a tunnel without its cap is not line-bored and nothing comes off for the shell`);
  assert.equal(shells, 2 * stations, `${shells} shell halves for ${stations} published stations: each tunnel carries one replaceable shell in each half`);
  assert.equal(drilled, shells, `${drilled} of ${shells} shell halves carry the published oil azimuth (bearings.js camOilAz): a bearing without a supplied hole is not a bearing - the drawn drilling through that azimuth is gated by test/heads.test.mjs`);
  console.log(
    `bearing audit: ${stations} published stations (4 shafts x ${SPEC.cam.bearings.length}) carry ${cradles} cradles, ${caps} caps, ${shells} shell halves, ` +
      `${drilled} drilled at their own cam line's published oil azimuth; the drawn journal stands ${jrLo.toFixed(4)}..${jrHi.toFixed(4)} cm off its line and the drawn ` +
      `shells' inside faces leave a film within ${Math.abs(worst.off).toFixed(6)} cm of the published ${B.oilFilm} cm (worst at ${worst.at || 'no deviation'})`
  );
});

// Issue #125 close-out: this clause measured clean on the V12 tree already when the
// row's fill recorded its control (nose 2.80 through a 2.05 bore kept clear by every
// station sitting between lobe pairs; moving one station onto 27.5 fires the overlap
// refusal, re-measured for this slice in tmp/v12-125-nc-nose.out), so it drops its
// `todo` and stands as the active geometry law it is.
test('A1-G7 derived for V12: nothing load-bearing is bored smaller than the lobe nose it has to let through, and every lobe is kept clear of the station its shaft rides in', async () => {
  const { group } = await buildValvetrain();
  group.updateMatrixWorld(true);
  const nose = Math.max(...valves.map((v) => lobeProfileRadius(v, 0)));
  const brg = SPEC.cam.bearingR;
  const half = H.camLobeWidth / 2;
  const clashes = [];
  for (const bx of SPEC.cam.bearings)
    for (const st of SPEC.block.stations)
      if (Math.abs(st - bx) < half + SPEC.cam.bearingHalf) clashes.push(`bearing ${bx} and lobe station ${st} overlap by ${(half + SPEC.cam.bearingHalf - Math.abs(st - bx)).toFixed(2)} cm`);
  console.log(
    `nose audit: machined lobe nose ${nose.toFixed(2)} cm, bearing station bored ${brg} cm, lobe half width ${half}, bearing half width ` +
      `${SPEC.cam.bearingHalf}; ${clashes.length} bearing/station overlap(s)${clashes.length ? ': ' + clashes.join('; ') : ''}`
  );
  assert.ok(nose <= brg || clashes.length === 0,
    `the machined nose is ${nose.toFixed(2)} cm while a bearing station is bored ${brg} cm, and ${clashes.length || 'some'} lobe(s) stand within reach of a station: either a nose has to pass through a bore narrower than itself - the defect issue #8's v8 row A1-G7 names, a 2.10 cm bore under a 2.80 cm nose - or the row has to publish which station each lobe is kept clear of`);
});

/** World (y, z) vertices of the metal machined by `match`, measured about `axis`. */
function machinedVerts(root, match, axis) {
  const out = [];
  root.traverse((o) => {
    if (!o.isMesh || !match.test(o.name)) return;
    o.updateMatrixWorld(true);
    const pos = o.geometry.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      o.localToWorld(v);
      out.push({
        y: v.y, z: v.z,
        r: Math.hypot(v.y - axis.y, v.z - axis.z),
        az: (Math.atan2(v.y - axis.y, v.z - axis.z) * 180) / Math.PI,
      });
    }
  });
  return out;
}

const azOff = (x, y) => Math.abs(((x - y + 540) % 360) - 180);

/** The machined gap floors of one sprocket: vertices on its root circle, as azimuths. */
function metalSet(metal, root) {
  const verts = metal.filter((q) => Math.abs(q.r - root) < 1e-6);
  return { verts, az: new Set(verts.map((q) => q.az.toFixed(6))) };
}

async function buildValvetrain() {
  const { createValvetrain } = await import('../src/render/valvetrain.js');
  const mats = {};
  for (const n of ['camShaft', 'camLobe', 'bucket', 'springSteel', 'valveIntake', 'valveExhaust', 'fastenerDark', 'chainSteel'])
    mats[n] = new THREE.MeshStandardMaterial({ name: n });
  return createValvetrain(mats);
}

// the bearing law below measures across the two drawn assemblies (issue #125): the
// shells line the head tunnels, so the head tree has to stand beside the shaft tree.
async function buildHeads() {
  const { createHeads } = await import('../src/render/heads.js');
  const mats = {};
  for (const n of ['castAluminumHead', 'copperGasket', 'fastenerSteel', 'bearingShell',
    'valveIntake', 'valveExhaust', 'chainSteel']) mats[n] = new THREE.MeshStandardMaterial({ name: n });
  return createHeads(mats);
}

function count(group, prefix) {
  let n = 0;
  group.traverse((o) => { if (o.name.startsWith(prefix)) n += 1; });
  return n;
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

test('valvetrain build: 4 camshafts, 24 lobes, 24 buckets with shims, 24 valves with retainers, 24 springs', async () => {
  const { group } = await buildValvetrain();
  assert.equal(group.name, 'valvetrain');
  for (const name of camGroupNames) assert.ok(group.getObjectByName(name), `${name} missing`);
  const N = SPEC.cylinders.length; // 12 valves of each kind across the engine
  const perBank = SPEC.block.stations.length; // 6 lobes on one camshaft
  assert.equal(N, 12);
  assert.equal(count(group, 'lobe-cyl'), 2 * N, 'one intake and one exhaust lobe per cylinder');
  assert.equal(count(group, 'bucket-cyl'), 2 * N * 4, 'bucket group + cup + flange + shim per valve');
  assert.equal(count(group, 'valve-cyl'), 2 * N * 4, 'valve group + head + stem + retainer per valve');
  assert.equal(count(group, 'spring-cyl'), 2 * N);
  assert.equal(count(group, 'camshaft-'), 4);
  // A1-G7 derived for V12: the camshaft journal IS the bearing surface, so the drawn
  // train carries no collar. The v8 build measured its 2.05 collars against the drawn
  // shells and they stood 0.000 cm from the bearing - a collar turned up to the line
  // bore fills the tunnel exactly and presses onto the 1.79 shell bore, i.e. shaft on
  // shell with no oil film (647db5d test/valvetrain.test.mjs:122-131).
  assert.equal(count(group, 'bearing-'), 0,
    `the ${H.camJournalRadius} cm continuous journal is the bearing surface at all ${SPEC.cam.bearings.length} stations x 4 shafts: a collar turned up to the ${SPEC.cam.bearingR} line bore leaves no ${SPEC.cam.bearing.oilFilm} cm film to ride on`);
  assert.equal(count(group, 'cam-sprocket-'), 4);
  let meshes = 0;
  group.traverse((o) => { if (o.isMesh) meshes += 1; });
  const want = 4 * (2 + perBank) + 2 * N * 3 + 2 * N * 3 + 2 * N;
  assert.equal(meshes, want, `${want} solids expected (camshaft + sprocket + lobes per cam and NO bearing collar - the journal is the bearing surface - plus 3 bucket + 3 valve + 1 spring per valve), got ${meshes}`);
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
      // lifted 0.8696 cm of its 1.20 cm (72 %), while the machined outline at that
      // polar angle has only risen 0.2475 cm off its 1.60 cm base circle: the contact
      // normal swings against the polar angle as the lobe turns (lobeProfileRadius),
      // so the radial number is not a lift. Reading the radial rise against a lift
      // bar is what made v8's row fail after #8 item 3; the bar itself is unchanged.
      const hw = (valve === 'intake' ? V.intakeClose - V.intakeOpen : V.exhaustClose - V.exhaustOpen) / 4;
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

test('all 24 valves sit exactly on valveAxisPoint; their opening window matches the cam event exactly', async () => {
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

test('buckets ride the cam face: bucket top sits exactly camBase+lift under the cam axis', async () => {
  const { group, update } = await buildValvetrain();
  const d = new THREE.Vector3();
  for (const theta of [0, 55, 125, 265, 355, 470, 585, 700]) {
    update(theta);
    for (const cyl of SPEC.cylinders) {
      for (const valve of valves) {
        const bucket = group.getObjectByName(`bucket-cyl${cyl.num}-${valve}`);
        assert.ok(bucket, `bucket-cyl${cyl.num}-${valve} missing`);
        const lift = valveLift(cyl, valve, theta);
        d.fromArray(valveAxisDir(cyl, valve));
        const capPt = camAxisPoint(cyl, valve);
        const cap = new THREE.Vector3(capPt.x, capPt.y, capPt.z);
        const wantCentre = cap.clone().addScaledVector(d, -(H.camBaseRadius + H.bucketHeight / 2 + lift));
        assert.ok(bucket.position.distanceTo(wantCentre) < 1e-6,
          `cyl ${cyl.num} ${valve} at theta ${theta}: bucket off the follower axis at lift ${lift}`);
        const topFace = underCam(cap, d, bucket.position) - H.bucketHeight / 2;
        assert.ok(Math.abs(topFace - (H.camBaseRadius + lift)) < EPS,
          `cyl ${cyl.num} ${valve} at theta ${theta}: bucket face ${topFace} not riding cam radius ${H.camBaseRadius + lift}`);
        assert.ok(topFace >= H.camBaseRadius - 1e-9, 'bucket penetrated past the cam base circle');
      }
    }
  }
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

test(`nothing floats: continuous camshafts through ${SPEC.cam.bearings.length} bearings, drive sprockets in the crank nose plane`, async () => {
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
    // A1-G7 derived for V12: what has to run through a bearing station is the
    // journal itself - the surface the head's shell rides on. Measured on the drawn
    // journal, not on a collar turned up beside it.
    const jr = Math.max(Math.abs(jbb.max.y - capPt.y), Math.abs(jbb.min.y - capPt.y),
      Math.abs(jbb.max.z - capPt.z), Math.abs(jbb.min.z - capPt.z));
    assert.ok(Math.abs(jr - H.camJournalRadius) < EPS,
      `${name}: the drawn journal stands ${jr} cm off its axis, this tree publishes camJournalRadius ${H.camJournalRadius} - that surface is what every bearing station has to carry`);
    for (const bx of SPEC.cam.bearings)
      assert.ok(jbb.min.x <= bx - SPEC.cam.bearingHalf && jbb.max.x >= bx + SPEC.cam.bearingHalf,
        `${name}: the continuous journal ends ${jbb.min.x}..${jbb.max.x} and does not cover the ${SPEC.cam.bearingHalf} cm bearing width at station ${bx}: a shaft has to present its own bearing surface where the head bores it`);
    assert.ok(jbb.min.x < SPEC.block.stations.at(-1) - SPEC.cam.bearingHalf && jbb.max.x > bands.at(-1) + CS.width,
      `${name}: journal ${jbb.min.x}..${jbb.max.x} does not run from the aft bearing through the sprocket`);
    const sb = new THREE.Box3().setFromObject(cam.getObjectByName(`cam-sprocket-${bank}-${valve}`));
    assert.ok(sb.min.x > bands[i] - 0.06 && sb.max.x < bands[i] + CS.width + 0.06,
      `${name}: sprocket x ${sb.min.x}..${sb.max.x} not in band ${bands[i]}`);
    const maxR = Math.max(Math.abs(sb.max.y - capPt.y), Math.abs(sb.min.y - capPt.y),
      Math.abs(sb.max.z - capPt.z), Math.abs(sb.min.z - capPt.z));
    assert.ok(maxR <= CS.pitchR + CS.toothH + 0.2, `${name}: sprocket radial envelope ${maxR}`);
    assert.ok(maxR >= CS.pitchR + CS.toothH * 0.4, `${name}: sprocket teeth too small`);
    assert.equal(count(cam, 'bearing-'), 0, `${name}: no bearing collar on the shaft - the journal is the bearing surface`);
  }
});


function d2v(out, arr) { out.set(arr[0], arr[1], arr[2]); return out.normalize(); }
