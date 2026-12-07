// The cam chain drive as drawn geometry: four roller chains, one per DOHC
// camshaft, each wrapped from its own bored 18-tooth lane on the crank nose to its
// own 36-tooth cam sprocket (row A1-G5 derived for V12, issue #124).
//
// Nothing here invents a path: every position comes from src/engine/drive.js, which
// derives the pitch from the two published sprockets, solves the whole-tooth wraps,
// keeps every link at exactly the pitch and lets each straight run bow by the
// measured closure the tensioner has to take up. The side plates are per-link
// instances, because a continuous plate ribbon would cross the cam sprocket's tooth
// lane in x - the x budget inside one 0.3 cm band is exactly plate / clearance /
// tooth / clearance / plate.
// The sprockets these chains ride are machined by src/render/cranktrain.js (the four
// nose lanes) and src/render/valvetrain.js (the four cam sprockets) off the same
// frames, at the same gap phases.
// Pinned by test/valvetrain.test.mjs (the A1-G5 derived laws).
import * as THREE from 'three';
import { SPEC } from '../engine/spec.js';
import { bandIndexOf, chainLayout, chainPitch, chainPose } from '../engine/drive.js';

const CH = SPEC.chain;
const KS = SPEC.cam.sprocket;

/** x of the middle of one chain's band: its rollers, plates and shoes all share it. */
const bandMid = (i) => KS.bands[i] + KS.width / 2;

/** One chain roller: a sleeve over its pin, barrel axis along world X. */
function rollerGeometry() {
  const g = new THREE.CylinderGeometry(CH.rollerR, CH.rollerR, CH.toothW, 20);
  g.rotateZ(Math.PI / 2); // lathe axis +Y -> world +X
  return g;
}

/**
 * One side plate: a slab standing on the pin line, CH.plate thick in x, long enough
 * to bridge one pitch and tall enough to cover the roller it clamps. Instances differ
 * only in position and rotation about X, so the layer's x extent is the published
 * plate thickness everywhere along the loop.
 */
function plateGeometry() {
  const h = 2 * CH.rollerR; // the plate stands over its rollers
  return new THREE.BoxGeometry(CH.plate, chainPitch(), h);
}

/**
 * Pad the chain rides on: `run` long along its local Y, `thick` deep along its local
 * Z, its mating face at the local plane z = -faceGap with the material behind that
 * face. The pad group sits at the span apex, so faceGap is measured straight off the
 * pin line and the rotation below decides which side of the chain the body stands on.
 */
function padGeometry(thick, run, faceGap) {
  const g = new THREE.BoxGeometry(KS.width - 2 * CH.bandClr, run, thick);
  g.translate(0, 0, -faceGap - thick / 2);
  return g;
}

/**
 * Rx(angle) that carries local +Z onto the world unit vector w in the (y, z) plane:
 * Rx(a) sends (0,0,1) to (y,z) = (-sin a, cos a), so a = atan2(-w.y, w.z). The pad's
 * local Y then lands on the span tangent and its local Z on the bow normal, which is
 * what keeps a guide face parallel to the run it guides.
 */
const aimZ = (w) => Math.atan2(-w.y, w.z);

/**
 * One chain in one band: a roller mesh per link, two instanced side-plate layers, a
 * fixed guide pad under the tauter span and a tensioner shoe on the span whose
 * measured closure it has to push in.
 */
export function buildChain(lay, name, i, materials) {
  const x = bandMid(i);
  const group = new THREE.Group();
  group.name = name;
  group.userData.part = 'cam chain';
  group.userData.chain = name;
  group.userData.band = KS.bands[i];

  const rGeo = rollerGeometry();
  const rollers = [];
  for (let k = 0; k < lay.linkCount; k++) {
    const m = new THREE.Mesh(rGeo, materials.chainSteel);
    m.name = `${name}-roller-${k}`;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.part = 'chain roller';
    m.userData.on = null;
    m.userData.pitch = chainPitch();
    m.userData.axis = { y: lay.cam.y, z: lay.cam.z };
    group.add(m);
    rollers.push(m);
  }

  // two side-plate layers per chain, one instance per link, each standing outside
  // the tooth lane its sprocket tooth rides in
  const pGeo = plateGeometry();
  const plates = [x - CH.toothW / 2 - CH.plateClr - CH.plate / 2, x + CH.toothW / 2 + CH.plateClr + CH.plate / 2]
    .map((px, side) => {
      const im = new THREE.InstancedMesh(pGeo, materials.chainSteel, lay.linkCount);
      im.name = `${name}-plates-${side === 0 ? 'in' : 'out'}`;
      im.castShadow = true;
      im.receiveShadow = true;
      im.userData.part = 'chain side plate';
      im.frustumCulled = false;
      group.add(im);
      return { im, px };
    });

  const guide = new THREE.Group();
  guide.name = `${name}-guide`;
  guide.userData.part = 'chain guide pad';
  const shoe = new THREE.Group();
  shoe.name = `${name}-tensioner`;
  shoe.userData.part = 'chain tensioner shoe';
  group.add(guide, shoe);

  const pose = chainPose(lay, 0);
  // The span whose closure the fixed geometry already holds taut carries the guide;
  // the span with the bigger measured closure is the one the shoe stands on and pushes
  // in. At crank 0 both spans measure the same closure on this engine, so the choice
  // is the published tie-break and the audit names both numbers.
  const fixedSpan = pose.spans.A.takeUp <= pose.spans.B.takeUp ? 'A' : 'B';
  const loadedSpan = fixedSpan === 'A' ? 'B' : 'A';
  const run = 3 * chainPitch();
  for (const [obj, spanKey, thick, outSign, part, mat] of [
    [guide, fixedSpan, CH.guidePad, -1, 'chain guide pad', materials.anodized],
    [shoe, loadedSpan, CH.shoePad, +1, 'chain tensioner shoe', materials.chainSteel],
  ]) {
    const s = pose.spans[spanKey];
    obj.position.set(x, s.apex.y, s.apex.z);
    obj.userData.onSpan = spanKey;
    obj.userData.padRise = s.bow.rise;
    obj.userData.takeUp = s.takeUp;
    // Outward at the apex: the span bows away from the loop interior, so the radius
    // from the arc centre out to its apex IS the outward normal. A guide cradling the
    // inside of the bow has to clear the arc it rides, because every roller inside its
    // reach sags toward the arc centre by that arc's own sag at the run half-length.
    const n = { y: s.apex.y - s.centre.y, z: s.apex.z - s.centre.z };
    const L = Math.hypot(n.y, n.z) || 1;
    const sag = outSign < 0 ? s.bow.R - Math.sqrt(s.bow.R * s.bow.R - (run / 2) * (run / 2)) : 0;
    const faceGap = CH.rollerR + CH.plateClr + sag;
    const pad = new THREE.Mesh(padGeometry(thick, run, faceGap), mat);
    pad.name = `${name}-${spanKey === fixedSpan ? 'guide-pad' : 'tensioner-shoe'}`;
    pad.castShadow = true;
    pad.receiveShadow = true;
    // local +Z is aimed against the side the body stands on: padGeometry carries its
    // material on the -Z side of its own face
    pad.rotation.x = aimZ({ y: -outSign * n.y / L, z: -outSign * n.z / L });
    pad.userData.part = part;
    pad.userData.padRise = s.bow.rise;
    pad.userData.faceGap = faceGap;
    obj.add(pad);
  }

  const set = (theta) => {
    const p = chainPose(lay, theta);
    const M = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const X_AXIS = new THREE.Vector3(1, 0, 0);
    p.rollers.forEach((r, k) => {
      const m = rollers[k];
      m.position.set(x, r.y, r.z);
      m.userData.on = r.on;
      m.userData.rel = r.rel ? { y: r.rel.y, z: r.rel.z } : null;
      m.userData.at = r.at;
      m.userData.gap = r.gap;
    });
    for (const { im, px } of plates) {
      p.links.forEach((l, k) => {
        const my = (l.a.y + l.b.y) / 2, mz = (l.a.z + l.b.z) / 2;
        // Rx(atan2(dz, dy)) stands the plate's own length axis (local +Y) along its
        // link in the (y, z) plane; its height axis then points along the bow
        const dy = l.b.y - l.a.y, dz = l.b.z - l.a.z;
        q.setFromAxisAngle(X_AXIS, Math.atan2(dz, dy));
        M.compose(new THREE.Vector3(px, my, mz), q, new THREE.Vector3(1, 1, 1));
        im.setMatrixAt(k, M);
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
    }
  };
  set(0);

  return { group, set, lay, name, x, rollers, plates, guide, shoe };
}

/**
 * The whole drive: four chains, one per DOHC camshaft in its published band, plus
 * update(theta), which re-poses every chain at the engagement that measured chain has
 * at that crank angle. The sprockets they engage are drawn by cranktrain.js and
 * valvetrain.js from the same frames, so no part of this needs a second copy of any
 * number.
 */
export function createDrive(materials) {
  const group = new THREE.Group();
  group.name = 'cam-drive';
  group.userData.part = 'cam chain drive';
  const chains = ['L', 'R'].flatMap((bank) => ['intake', 'exhaust'].map((valve) =>
    buildChain(
      chainLayout(bank, valve),
      `cam-chain-${bank}-${valve}`,
      bandIndexOf(bank, valve),
      materials,
    )));
  for (const ch of chains) group.add(ch.group);
  const update = (theta) => {
    for (const ch of chains) ch.set(theta);
  };
  update(0);
  return { group, update, chains };
}
