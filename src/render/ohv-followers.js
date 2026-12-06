// Slice 2N-4a (issue #8 item 2/5, V12 form): the drawn follower solids of the OHV
// variant - 24 lifter buckets and 24 pushrods standing on the lines 2N-3 published.
//
// The builder types NO geometry of its own: every point comes from
// ohvPushrods()/lifterAzimuth()/ohvLift()/ohvCamAxis() through the bank-frame
// algebra of test/ohv.test.mjs, and every radius from
// SPEC.variants.ohv.follower. Each mesh carries its contract as userData: axis
// endpoints, the lifter face point, and dense world surface samples the
// crank-circle law reads at every pose the group is set to.
//
// The shape follows the DOHC bucket this tree already blesses (valvetrain.js
// buildBucket): a face slab at the tangent-plane contact and a thinner guide
// barrel above it, all material on the far side of the contact plane, so the
// 2N-1 support law keeps the drawn solid clear of the swinging lobe forever.
//
// What these lines cannot do (tmp/v12-457-2n4-boreline2.out, tmp/v12-461):
// the bank-azimuth bore LINE passes 5.20 cm off the crank axis, inside the
// 7.1 big-end circle, so the bucket stands inside the rod sweep - 6.73 cm at
// zero lift, 6.70 at full. The declared todo clause in the test file prints
// that measurement live until the 2N-3c bore-lean re-solve moves the lines.
// The pushrod spans ONLY the published deck-to-shaft-plane segment and clears
// the sweep (nearest 23.7); what connects bucket to rod around the crank is
// the 2N-4d lifter-gallery rung, declared out of this file by its laws.
import * as THREE from 'three';
import { SPEC, polarDir, bankUp, bankOut, bankPoint } from '../engine/spec.js';
import { lifterAzimuth, ohvPushrods, ohvLift, ohvCamAxis, ohvCamLiftCm } from '../engine/ohv.js';

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const bankFrame = (bank) => {
  const up = bankUp(bank), out = bankOut(bank), cam = ohvCamAxis();
  return {
    ca: dot3([0, cam.y, cam.z], up),
    co: dot3([0, cam.y, cam.z], out),
    up, out,
  };
};

const followerLine = (bank, valve) => {
  const f = bankFrame(bank);
  const u = polarDir(lifterAzimuth(bank, valve));
  const d = [dot3(u, f.up), dot3(u, f.out)];
  const n = Math.hypot(d[0], d[1]);
  return { p: [f.ca, f.co], d: [d[0] / n, d[1] / n] };
};

function lineDir(bank, valve) {
  const L = followerLine(bank, valve);
  const f = bankFrame(bank);
  return new THREE.Vector3(
    0,
    L.d[0] * f.up[1] + L.d[1] * f.out[1],
    L.d[0] * f.up[2] + L.d[1] * f.out[2],
  ).normalize();
}

/** world point at support-distance s (cm off the cam axis) on a bore line. */
function atSupport(bank, valve, s, x) {
  const L = followerLine(bank, valve);
  return bankPoint(bank, L.p[0] + s * L.d[0], L.p[1] + s * L.d[1], x);
}

/** support-distance coordinate of a bank-frame along-value on a bore line. */
function sOfAlong(bank, valve, along) {
  const L = followerLine(bank, valve);
  return (along - L.p[0]) / L.d[0];
}

/** dense world surface samples of a solid of revolution about an axis. */
function envelope(a, b, radiusAt) {
  const v = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
  const len = v.length();
  const n1 = new THREE.Vector3(0, -v.z, v.y).normalize();
  const u2 = new THREE.Vector3(1, 0, 0);
  const pts = [];
  for (let i = 0; i <= 8; i += 1) {
    const t = i / 8;
    const c = new THREE.Vector3(a.x + v.x * t, a.y + v.y * t, a.z + v.z * t);
    const r = radiusAt(t * len);
    for (let k = 0; k < 12; k += 1) {
      const phi = (k / 12) * Math.PI * 2;
      const pc = Math.cos(phi) * r;
      const ps = Math.sin(phi) * r;
      pts.push([
        c.x + pc * n1.x + ps * u2.x,
        c.y + pc * n1.y + ps * u2.y,
        c.z + pc * n1.z + ps * u2.z,
      ]);
    }
    pts.push([c.x, c.y, c.z]);
  }
  return pts;
}

export function createOhvFollowers(materials) {
  const group = new THREE.Group();
  group.name = 'ohv-followers';
  const F = SPEC.variants.ohv.follower;
  const base = SPEC.head.camBaseRadius;
  const UP = new THREE.Vector3(0, 1, 0);
  const entries = [];

  for (const line of ohvPushrods()) {
    const cyl = SPEC.cylinders.find((c) => c.num === line.cyl);
    const key = `${line.bank}${line.cyl}-${line.valve}`;
    const dir = lineDir(line.bank, line.valve);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);

    // The DOHC bucket pattern this tree already blesses (valvetrain.js
    // buildBucket): ALL material stands above the contact plane, so the lobe -
    // which the tangent-plane support law keeps at or below that plane forever
    // - can never touch the drawn solid. Face slab on the plane, guide barrel
    // above it into the bore.
    const bucketGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0, 0),
      new THREE.Vector2(F.bodyR, 0),
      new THREE.Vector2(F.bodyR, F.flangeH),
      new THREE.Vector2(F.skirtR, F.flangeH),
      new THREE.Vector2(F.skirtR, F.bodyHeight),
      new THREE.Vector2(0, F.bodyHeight),
    ], 16);
    const bucket = new THREE.Mesh(bucketGeo, materials.bucket);
    // viewControls.buildMembers keys the assembly by mesh name: every member
    // carries its readable contract id there, not just in userData
    bucket.name = `lifter-cyl${line.cyl}-${line.valve}`;
    bucket.userData = {
      key,
      id: `lifter-cyl${line.cyl}-${line.valve}`,
      kind: 'lifter',
      materialName: materials.bucket.name ?? 'bucket',
    };
    group.add(bucket);

    const sFrom = sOfAlong(line.bank, line.valve, line.fromAlong);
    const sCup = sOfAlong(line.bank, line.valve, line.cupAlong);
    // full stroke of dip below the deck face: at any lift the published
    // deck-to-cup segment still lies on the drawn axis (the rod stands in a
    // deck guide boss, drawn by 2N-4d with the gallery).
    const rodLen = sCup - sFrom + ohvCamLiftCm();
    const rodGeo = new THREE.CylinderGeometry(F.rodR, F.rodR, rodLen, 16, 1);
    const rod = new THREE.Mesh(rodGeo, materials.rodSteel);
    rod.name = `pushrod-cyl${line.cyl}-${line.valve}`;
    rod.userData = {
      key,
      id: `pushrod-cyl${line.cyl}-${line.valve}`,
      kind: 'pushrod',
      materialName: materials.rodSteel.name ?? 'rodSteel',
    };
    group.add(rod);

    entries.push({ line, cyl, bucket, rod, q, sFrom, sCup });
  }

  const setLift = (theta) => {
    for (const e of entries) {
      const lift = ohvLift(e.cyl, e.line.valve, theta);
      const s = base + lift;
      const face = atSupport(e.line.bank, e.line.valve, s, e.line.x);
      const top = atSupport(e.line.bank, e.line.valve, s + F.bodyHeight, e.line.x);
      e.bucket.position.set(face.x, face.y, face.z);
      e.bucket.quaternion.copy(e.q);
      e.bucket.userData.axisFrom = [face.x, face.y, face.z];
      e.bucket.userData.axisTo = [top.x, top.y, top.z];
      e.bucket.userData.facePoint = [face.x, face.y, face.z];
      e.bucket.userData.envelopePoints = envelope(face, top, (h) =>
        (h < F.flangeH ? F.bodyR : F.skirtR));

      const a = atSupport(e.line.bank, e.line.valve, e.sFrom + lift - ohvCamLiftCm(), e.line.x);
      const b = atSupport(e.line.bank, e.line.valve, e.sCup + lift, e.line.x);
      e.rod.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      e.rod.quaternion.copy(e.q);
      e.rod.userData.axisFrom = [a.x, a.y, a.z];
      e.rod.userData.axisTo = [b.x, b.y, b.z];
      e.rod.userData.envelopePoints = envelope(a, b, () => F.rodR);
    }
  };

  group.userData.setLift = setLift;
  setLift(0);
  return group;
}
