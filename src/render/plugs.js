// The twelve spark plugs of the V12: one published silhouette (src/engine/plug.js)
// on each of the twelve published cylinder axes (SPEC.cylinders / SPEC.block.stations),
// built from the same segment table the clearance laws and the bored plug boss of
// issue #119 are measured against, so the plug a gate measures and the plug the page
// shows are one set of numbers. Adapted from the V8's renderer (row P1-G5), not
// copied: the count comes from SPEC.cylinders, the seat plane from PLUG_BOSS_A, and
// the burn window from this tree's own ignition row (base 14, burn 20, clamp 40).
//
// update(theta, advance) writes each tip's opacity through
// firingProgress(cyl, theta, advance): the flash opens at the spark instant (power TDC
// minus total advance), runs through power TDC and closes SPEC.ignition.burnDeg crank
// degrees after it, and is dark everywhere else. `advance` is the live total advance
// src/engine/ignition.js derives, which is what src/main.js hands in - the flash is a
// reading of the ignition law, never a second copy of a number.
//
// The glow is a sphere of SPEC.plug.glowR standing on the spark gap, the published
// bottom of the stack, because that is where the arc jumps. Its air while lit is
// measured in test/plug.test.mjs against this engine's own piston, valve heads and
// castings over every pose the advance law can light it at.
//
// Pinned by test/plug.test.mjs and by the member/teardown law in test/view.test.mjs
// (row P2-G3 / A2-G3).
import * as THREE from 'three';
import { SPEC, bankPoint, bankUp } from '../engine/spec.js';
import { firingProgress } from '../engine/timing.js';
import { plugStack, segEndRadius } from '../engine/plug.js';
import { alignYTo } from './primitives.js';

const P = SPEC.plug;
const B = SPEC.block;

/** The insulator is ceramic; everything else on a plug is turned or plated steel. */
const CERAMIC = ['nose', 'boot'];
/**
 * The hex is the one segment that is not a revolution: its published 1.05 is the
 * corner radius of a six-sided prism, i.e. 1.819 cm across flats. Drawn as a 6-gon so
 * its corners land on the published radius instead of a circle bulging past the flats
 * the counterbore SPEC.plug.wellR was bored for.
 */
const HEX_SIDES = 6;
/** Even widthSegments (divisible by 4) and even heightSegments: a UV sphere whose
 * vertices actually reach +-radius on all three axes, which is what the glow law
 * measures the drawn glow against. */
const GLOW_SEG = { width: 24, height: 16 };

function mesh(name, geometry, material, kind, userData = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData = { kind, ...userData };
  return m;
}

/** A cone (or cylinder) about the bore axis, centred on its own mid-height. */
function segmentSolid(bank, seg, x) {
  const rTop = segEndRadius(seg, 'top');
  const rBot = segEndRadius(seg, 'bottom');
  const sides = seg.name === 'hex' ? HEX_SIDES : 24;
  const g = new THREE.CylinderGeometry(rTop, rBot, seg.a1 - seg.a0, sides, 1);
  g.applyQuaternion(alignYTo(new THREE.Vector3().fromArray(bankUp(bank))));
  const mid = (seg.a0 + seg.a1) / 2;
  const p = bankPoint(bank, mid, 0, x);
  g.translate(p.x, p.y, p.z);
  return g;
}

/**
 * @returns {{group:THREE.Group, update:(theta:number, advance:number)=>void,
 *            plugs:Array<{cyl:number, pose:object, group:THREE.Group, flash:THREE.Mesh}>,
 *            stack:object}}
 */
export function createPlugs(materials) {
  const group = new THREE.Group();
  group.name = 'plugs';
  const st = plugStack();
  const plugs = [];

  for (const cyl of SPEC.cylinders) { // one plug per published axis, count read live
    const x = B.stations[cyl.station];
    const holder = new THREE.Group();
    holder.name = `plug-cyl${cyl.num}`;
    holder.userData = { kind: 'spark plug', cyl: cyl.num, bank: cyl.bank };

    for (const seg of st.segs) {
      const mat = CERAMIC.includes(seg.name) ? materials.ceramic : materials.fastenerSteel;
      holder.add(
        mesh(
          `plug-cyl${cyl.num}-${seg.name}`,
          segmentSolid(cyl.bank, seg, x),
          mat,
          'spark plug',
          { cyl: cyl.num, bank: cyl.bank, segment: seg.name }
        )
      );
    }

    // The tip glow, on its own material cloned per plug and named per plug: the
    // cutaway builds its private clones keyed on the material NAME (src/ui/
    // viewControls.js sectionClone), so twelve plugs sharing one material object or
    // one name would share one opacity - every plug would light when any one fires.
    const glow = materials.spark.clone();
    glow.name = `spark-cyl${cyl.num}`;
    // Dark until the engine says otherwise. The published M.spark carries opacity 0,
    // but a renderer that merely inherits its family's default is at that family's
    // mercy: measured on this tree, a stand-in family defaults to opacity 1
    // (test/support/engine-triangles.mjs:20-21 fabricates a MeshStandardMaterial per
    // key), which would have twelve freshly built plugs start fully lit.
    glow.opacity = 0;
    const gap = bankPoint(cyl.bank, st.bottom, 0, x);
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(P.glowR, GLOW_SEG.width, GLOW_SEG.height),
      glow
    );
    flash.name = `plug-cyl${cyl.num}-flash`;
    flash.position.set(gap.x, gap.y, gap.z);
    flash.castShadow = false; // an additive glow is light: it must not shade anything
    flash.receiveShadow = false;
    flash.userData = { kind: 'spark glow', cyl: cyl.num, bank: cyl.bank };
    holder.add(flash);

    group.add(holder);
    plugs.push({ cyl: cyl.num, group: holder, flash, pose: cyl });
  }

  /**
   * Pose the twelve tips at one crank angle. The opacity is written through
   * mesh.material, never a captured reference: CUTAWAY swaps every engine mesh onto a
   * private sectioned clone, and a glow held on the material it was built with would
   * keep fading on a material nobody is drawing.
   */
  const update = (theta, advance) => {
    for (const p of plugs) {
      const progress = firingProgress(p.pose, theta, advance);
      p.flash.material.opacity = progress < 0 ? 0 : 1 - progress;
    }
  };

  return { group, update, plugs, stack: st };
}
