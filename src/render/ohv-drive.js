// Slice 2N-4c2 (issue #8 item 2/5, V12 form): the crank-to-cam chain drive of
// the central-cam variant. One bored 18-tooth lane on the crank nose, one
// 36-tooth sprocket with its crank-facing arc turned to the published relief
// drum, a turned pilot running through the retainer bore of the 2N-2b casting,
// and one chain in the foremost published band - all posed off the one frame
// src/engine/drive.js solves (ohvChainLayout), so no number here is a second
// copy of anything.
//
// The chain itself is the DOHC chain builder (render/drive.js buildChain):
// rollers, side plates, guide pad and tensioner shoe, re-posed by the same
// chainPose the laws sample. The sprocket is the same chainSprocketGeometry
// with the relief option: the 14 teeth the chain never clads are machined
// clean to ohvSprocketTipR over the contiguous arc facing the crank, which is
// the answer to the measured tip-circle crowding (issue #8 item 3, "no
// interpenetrating teeth").
//
// What this file does NOT draw, and says so: the cam (2N-4c1), the follower
// train (2N-4a/4b), the gallery (2N-4d), and the DOHC hardware - this variant
// swaps the four-chain drive for this one chain.
import * as THREE from 'three';
import { SPEC } from '../engine/spec.js';
import { ohvCamAxis } from '../engine/ohv.js';
import { ohvChainLayout, ohvSprocketTipR, ohvCrankTipR, tipRadius, gapCutR } from '../engine/drive.js';
import { chainSprocketGeometry } from './primitives.js';
import { buildChain } from './drive.js';

const DEG = Math.PI / 180;
const CH = SPEC.chain;
const CS = SPEC.crank.sprocket;
const KS = SPEC.cam.sprocket;

export function createOhvDrive(materials) {
  const group = new THREE.Group();
  group.name = 'ohv-drive';
  group.userData.part = 'OHV crank-to-cam chain drive';
  const lay = ohvChainLayout();
  const bandMid = lay.band + KS.width / 2;
  const camAx = ohvCamAxis();

  const add = (name, geo, mat, x, axis) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = true;
    m.userData = { id: name, materialName: mat.name ?? String(name), part: name };
    m.position.set(x, axis.y, axis.z);
    group.add(m);
    return m;
  };

  // The chain: the DOHC builder, band 0, on the OHV frame
  const chain = buildChain(lay, 'ohv-chain', 0, materials);
  group.add(chain.group);

  // The crank's 18-tooth lane in the same band, clocked to this chain's wrap
  // entry seat, and the cam's 36-tooth sprocket turned down over its unclad
  // arc - the crank stands at azimuth 0 seen from the cam axis below it.
  const lane = add('crank-OHV-lane',
    chainSprocketGeometry(CS.teeth, CS.pitchR, tipRadius(CS.pitchR), gapCutR(), CH.toothW, CS.bore, lay.phase.crank,
      { teeth: CS.teeth, atDeg: 0, tipR: ohvCrankTipR() }),
    materials.chainSteel, bandMid, { y: 0, z: 0 });
  const sprocket = add('cam-OHV-sprocket',
    chainSprocketGeometry(KS.teeth, KS.pitchR, tipRadius(KS.pitchR), gapCutR(), CH.toothW, KS.bore, lay.phase.cam,
      { teeth: KS.teeth - lay.wrap.cam, atDeg: 0, tipR: ohvSprocketTipR() }),
    materials.chainSteel, bandMid, camAx);

  // The pilot: turned on the cam's own bore radius, running from the cam's
  // fore end face out through the retainer opening to carry the sprocket.
  // The journal rows end at x 32.5 (ohvCamJournals); start inside that.
  const pilotR = KS.bore;
  const pilotGeo = new THREE.CylinderGeometry(pilotR, pilotR, bandMid - 32.4, 24, 1);
  pilotGeo.rotateZ(-Math.PI / 2);
  pilotGeo.translate((32.4 + bandMid) / 2, 0, 0);
  const pilot = add('cam-OHV-pilot', pilotGeo, materials.camShaft, 0, { y: camAx.y, z: camAx.z });
  void pilot; // rotates with the sprocket below; circular, so no drawn feature tracks it

  // The retaining collar behind the sprocket, clamping it onto the pilot.
  const collarGeo = new THREE.CylinderGeometry(2.2, 2.2, 0.25, 24, 1);
  collarGeo.rotateZ(-Math.PI / 2);
  collarGeo.translate(bandMid + CH.toothW / 2 + 0.125, 0, 0);
  const collar = add('cam-OHV-collar', collarGeo, materials.crankShaft, 0, { y: camAx.y, z: camAx.z });
  void collar;

  const update = (theta) => {
    chain.set(theta);
    // positive rotation.x carries a world azimuth to a smaller one, so the
    // lane follows the crank and the sprocket half that, both in the crank's
    // own sense - the same sign law the 2N-4c1 cam group obeys
    lane.rotation.x = theta * DEG;
    sprocket.rotation.x = (theta / 2) * DEG;
    pilot.rotation.x = (theta / 2) * DEG;
    collar.rotation.x = (theta / 2) * DEG;
  };
  update(0);
  return { group, update, chain };
}
