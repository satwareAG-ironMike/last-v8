// The DRAWN OHV-variant oil network - slice 2N-4e (issue #8 items 2/5), the
// drawing half of what src/engine/oil.js publishes since 2N-4d. One mesh per
// published route, named for the route, drilled at the route's own radius,
// bored along the route's own polyline: every number here is read off the
// published row, no count and no stand is typed twice (DOX generated-drift).
//
// The tube idiom is src/render/oil.js's own `drawWay`/`drilling` - the same
// open drilled cylinders ringed every RING_CM, for the reasons that file
// records (tmp/v12-6l-drawmetric.out: a smoothed pipe wanders up to 0.950 cm
// off a published elbow, the exact polyline stands 0.000 off it, and rings
// coarser than 0.25 cm leave centrelines samples unmeasurable). A second copy
// of that idiom here is what the export was for.
//
// The whole unit is ONE group named oil-ohv with flat mesh children, so
// src/main.js gates the variant by one visibility flag exactly the way
// ohvHousing/ohvFollowers/ohvCam/ohvRockers/ohvDrive are gated, and
// buildMembers sees every way one level under the assembly.
//
// Like the DOHC renderer, this draws the oil volume the bore leaves, not a
// hole in the metal: the risers' pan-level leg runs pan air until the rung
// 2N-4d names machines the skirt iron, and the drawnHoles clause beside the
// press-fit rings stays a declared todo.
import * as THREE from 'three';
import { oilModel } from '../engine/oil.js';
import { drawWay } from './oil.js';

/**
 * The variant's whole drawn oil assembly: the two wall galleries, their two
 * risers, the seven journal feeds and the twenty-four lifter feeds, every one
 * a published route of src/engine/oil.js - collection lengths live, none typed.
 * @returns {{group:THREE.Group}}
 */
export function createOhvOil(materials) {
  const net = oilModel();
  const group = new THREE.Group();
  group.name = 'oil-ohv';
  for (const r of [...net.ohvGalleries, ...net.ohvRisers, ...net.ohvCamFeeds, ...net.ohvLifterFeeds]) {
    group.add(drawWay(r, materials));
  }
  return { group };
}
