// ---------------------------------------------------------------------------
// src/render/ohv-block.js - the OHV variant's own housing solids (slice
// 2N-2b, issue #8 item 4, V12 form). The DOHC casting is NOT re-cut for this:
// the variant adds a bored cam boss whose outer face is the published skin
// envelope, seven press-fit rings in the bore, and the fore retainer plate
// whose opening is the front-insert entry (A1-G7: a nose passes every ring
// on the way in, so no load-bearing bore here is smaller than a nose).
// Every radius, width and x-plane comes from src/engine/ohv.js and
// SPEC.variants.ohv - nothing in this file may type a cam number of its own.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { latheX } from './parts.js';
import { SPEC } from '../engine/spec.js';
import { ohvCamStack, ohvCamJournals } from '../engine/ohv.js';

/** Closed annulus profile [radius, along] pairs for latheX. */
const ringX = (rOut, rIn, x0, x1) => [
  [rOut, x0], [rOut, x1], [rIn, x1], [rIn, x0], [rOut, x0],
];

export function createOhvHousing(materials) {
  const group = new THREE.Group();
  group.name = 'ohv-housing';

  const put = (part, geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = part;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.part = part;
    m.userData.solid = true;
    group.add(m);
    return m;
  };

  const st = ohvCamStack();
  const { journals } = ohvCamJournals();
  const D = SPEC.variants.ohv.camBelowCrankCm;
  // latheX turns about the crank axis; the cam axis stands D below it.
  const aboutCam = (g) => (g.translate(0, 0, -D), g);

  // 1. the bored cam boss: machined tunnel bore inside, casting skin outside,
  //    running from the aft journal shoulder to the fore journal's front face.
  const fore = journals[journals.length - 1];
  put(
    'ohv-cam-boss',
    aboutCam(latheX(ringX(st.skinEnv, st.tunnelBore, journals[0].x0 - 0.4, fore.x1), 48)),
    materials.castIronBlock
  );

  // 2. the seven press-fit rings: outer face on the tunnel bore, inner face
  //    is the journal bore the ground journal turns in.
  journals.forEach((j, i) => {
    put(
      `ohv-cam-ring-${i + 1}`,
      aboutCam(latheX(ringX(st.tunnelBore, st.ringId, j.x0, j.x1), 48)),
      materials.bearingShell
    );
  });

  // 3. the fore retainer plate: the opening the whole cam slides through at
  //    assembly, standing right aft of the fore journal on the deck end.
  put(
    'ohv-cam-retainer',
    aboutCam(latheX(ringX(st.skinEnv + 0.5, st.ringId, fore.x1, fore.x1 + 0.5), 48)),
    materials.castIronBlock
  );

  return group;
}
