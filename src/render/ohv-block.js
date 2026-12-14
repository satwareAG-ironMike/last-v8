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
import { latheX, worldBox } from './parts.js';
import { SPEC } from '../engine/spec.js';
import { ohvCamStack, ohvCamJournals, ohvPanDatum } from '../engine/ohv.js';
import { oilModel } from '../engine/oil.js';
import { drawPump, drawPickup } from './oil.js';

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
  //    The drawn clamp-bolt line of the test stand (tip |y| 2.6 at boltZ) cuts
  //    this skin - 192 vertices, closest at r 2.8763 off the cam axis - so the
  //    variant machines a relief window per clamp station (slice 2N-4d, issue
  //    #8 item 5): floor SPEC.oil.ohv.reliefCutCm off the skin, keeping
  //    reliefFloorWallCm over the tunnel bore, wide enough to take the whole
  //    drawn bolt foot print (boltOffX/2 + boltShaftR + margin) off every
  //    published mount station. Outside those windows the skin reads full.
  const fore = journals[journals.length - 1];
  const RELIEF_MARGIN = 0.1; // 0.05-step lathe room beyond the drawn bolt shaft
  const bossX0 = journals[0].x0 - 0.4;
  const bossX1 = fore.x1;
  const winHalf = SPEC.stand.boltOffX / 2 + SPEC.stand.boltShaftR + RELIEF_MARGIN;
  const floorR = st.skinEnv - SPEC.oil.ohv.reliefCutCm;
  const bossX = (() => {
    const pairs = [];
    let x = bossX0;
    for (const mx of [...SPEC.stand.mountX].sort((a, b) => a - b)) {
      const w0 = mx - winHalf;
      const w1 = mx + winHalf;
      if (w0 <= x || w1 >= bossX1) throw new Error(`ohv-cam-boss: the relief window at x ${mx} does not fit the boss span ${bossX0}..${bossX1}`);
      pairs.push([st.skinEnv, x], [st.skinEnv, w0], [floorR, w0], [floorR, w1], [st.skinEnv, w1]);
      x = w1;
    }
    pairs.push([st.skinEnv, bossX1], [st.tunnelBore, bossX1], [st.tunnelBore, bossX0], [st.skinEnv, bossX0]);
    return pairs;
  })();
  put('ohv-cam-boss', aboutCam(latheX(bossX, 48)), materials.castIronBlock);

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

  // 4. the Y-block skirt (issue #16): the variant's own pan-mating rail, cast
  //    below the cam tunnel so the machined floor (-13.00, was 1.40 cm below the
  //    DOHC rail face -11.60, tmp/v12-16-probe.out) stands above the face the pan
  //    bolts to: rail z -13.55, flange z -13.10, today's own rail depth 0.45, in
  //    the flange lane the stand already bolts to. The slab top plane stays
  //    0.10 cm below the machined bore floor and its bottom keeps the published
  //    0.2 seal wall under the boss skin floor, 0.10 cm above the OHV risers'
  //    pan-level leg (z -13.90 + drill 0.25). Re-hanging the shared pan/pump iron
  //    on this rail is the sump-layout rung src/engine/oil.js already names.
  const pan = ohvPanDatum();
  put('ohv-skirt', worldBox(bossX0, bossX1, -pan.halfWidthCm, pan.halfWidthCm, pan.panRailZ, pan.panFlangeZ, 0.1), materials.castIronBlock);

  // 5. the sump iron the datum owes (issue #163): the variant's own pan seals on the
  //    flange face pan.panFlangeZ (-13.10), not the DOHC rail plane -11.60 - today's
  //    own sump depth SPEC.oil.panDepth hung from it puts the floor at -16.10. Same
  //    x-span the DOHC pan occupies (one cm inboard of each deck end), same panInset
  //    off the flange lane. The drain plug stands flush with the variant floor: the
  //    DOHC plug's 0.45 below-floor protrusion would dip through the cell floor at
  //    this depth (floor -16.10 is 0.40 above the -16.50 cell floor), so the plug
  //    enters from the floor plane itself. The pump and pickup draw their re-hung
  //    published rows (src/engine/oil.js) through the shared draw helpers; the DOHC
  //    oil-pan/pan-plug/oil-pump/oil-pickup stay hung on their own rail plane for
  //    the DOHC build and are hidden in the variant view (src/main.js).
  const O = oilModel();
  const xFront = SPEC.block.stations[0] + SPEC.block.pitch / 2;
  const xRear = SPEC.block.stations[SPEC.block.stations.length - 1] - SPEC.block.pitch / 2;
  put('ohv-pan', worldBox(xRear + 1, xFront - 1,
    -(pan.halfWidthCm - SPEC.block.panInset), pan.halfWidthCm - SPEC.block.panInset,
    pan.sumpFloorZ, pan.panSealZ, 0.6), materials.paintedGraphite);
  put('ohv-pan-plug', worldBox(-18.5, -17.5, -0.5, 0.5, pan.sumpFloorZ, pan.sumpFloorZ + 0.65, 0.2), materials.brass);
  group.add(drawPump(O, materials, O.ohvPump), drawPickup(O, materials, O.ohvPickup));

  return group;
}
