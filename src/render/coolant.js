// Slice 8E (issue #8 addendum item 1, GATES row A1-G6) + issue #40: the DRAWN
// coolant assembly - the bored cast network AND the external loop.
//
// Every mesh here is one published leg of src/engine/coolant.js: the mesh name is
// `${member}` or `${member}-${role}`, its window is the `leg` the network
// publishes, and nothing in this file types a dimension. test/heads.test.mjs
// measures each drawn member back into the frame its leg is published in and
// compares it against the window, so the tree and the laws read one set of
// numbers. World-frame legs (the pump, the cross, the thermostat) read a = y,
// o = z and are drawn as world-axis-aligned boxes.
//
// A coolant passage is a cavity, so it is drawn as the volume the casting does
// NOT have: a sharp-cornered solid (fillet 0 - a jacket is cast and a riser is
// bored, and neither leaves a fillet on the water) in its own material, standing
// exactly where the published window says. Bolt-on loop hardware (pump, hoses,
// cross, thermostat) is drawn as the same material because it carries the same
// water; it is still cavities in name only - those members are hardware, and
// their legs are the water volumes they enclose.
//
// Issue #40 adds motion: the crank-keyed pump turns an impeller
// (userData.kind 'pump-impeller') through update(theta) at the published drive
// ratio. Nothing else in the assembly is posed - the legs stay cavities in a
// static casting.
//
// What this file does NOT draw, and says so:
//   - a radiator: SPEC.coolant.pending names it; the loop has no heat exchanger;
//   - flow rate or temperature: the pump drive is modelled, the hydraulics are not;
//   - holes through the gasket or the deck: the block-to-head joint is the
//     compressed gasket band the published legs share a window across.
//
// Pinned by the "A1-G6 8E" laws in test/block.test.mjs, test/heads.test.mjs and
// test/view.test.mjs, and by the flow laws in test/coolant.test.mjs.
import * as THREE from 'three';
import { SPEC } from '../engine/spec.js';
import { coolantLoop } from '../engine/coolant.js';
import { boxInBank, worldBox } from './parts.js';

const DEG = Math.PI / 180;

function volume(name, leg, bank, material, userData = {}) {
  const g = bank === 'world'
    ? worldBox(leg.x0, leg.x1, leg.a0, leg.a1, leg.o0, leg.o1, 0) // world legs: a = y, o = z
    : boxInBank(bank, leg.a0, leg.a1, leg.o0, leg.o1, leg.x0, leg.x1, 0);
  const m = new THREE.Mesh(g, material);
  m.name = name;
  m.castShadow = false;
  m.receiveShadow = false;
  m.userData = { kind: 'coolant', ...userData };
  return m;
}

/** The pump's impeller: a hub and six pitched blades on the crank axis, x. */
function impeller(material, xCentre) {
  const group = new THREE.Group();
  group.name = 'coolant-pump-impeller';
  group.position.set(xCentre, 0, 0);
  group.userData = { kind: 'pump-impeller' };
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1.0, 24), material);
  hub.rotation.z = Math.PI / 2; // cylinder axis y -> x, the crank axis
  hub.name = 'coolant-pump-impeller-hub';
  hub.userData = { kind: 'coolant', role: 'impeller-hub' };
  group.add(hub);
  for (let b = 0; b < 6; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.8, 3.0, 0.3), material);
    blade.name = `coolant-pump-impeller-blade-${b}`;
    blade.userData = { kind: 'coolant', role: 'impeller-blade' };
    const arm = new THREE.Group();
    arm.rotation.x = (b / 6) * Math.PI * 2;
    blade.position.set(0, 2.1, 0);
    blade.rotation.x = 0.6; // the pitch that pushes water radially out
    arm.add(blade);
    group.add(arm);
  }
  return group;
}

/**
 * The whole published network of one variant: jacket bands, deck risers in both
 * castings, the end links, the head end cross galleries - and since issue #40
 * the external loop: the crank-driven pump, the cast supply ways and return
 * takeoffs, the bolt-on hoses, the return cross, the thermostat and the drains.
 */
export function createCoolant(materials, variantId = SPEC.build.variant) {
  const net = coolantLoop(variantId);
  const group = new THREE.Group();
  group.name = 'coolant';
  const tag = (extra = {}) => ({ variant: net.variant, ...extra });

  for (const j of net.jackets) {
    group.add(volume(j.member, j.leg, j.bank, materials.coolant, tag({ cast: j.cast, band: j.band, role: 'jacket' })));
  }
  for (const p of net.ports) {
    for (const L of p.legs) {
      group.add(volume(L.member, L.leg, p.bank, materials.coolant,
        tag({ cast: L.cast, band: p.band, role: 'riser', station: p.station ?? null, side: p.side ?? null })));
    }
  }
  for (const l of net.links) {
    group.add(volume(l.member, l.leg, l.bank, materials.coolant, tag({ cast: l.cast, band: l.band, role: 'link', side: l.side })));
  }
  for (const g of net.galleries) {
    group.add(volume(g.member, g.leg, g.bank, materials.coolant, tag({ cast: g.cast, role: 'gallery', side: g.side })));
  }

  // ---- issue #40: the external loop ----
  let pumpImpeller = null;
  for (const h of net.hardware) {
    for (const L of h.legs) {
      group.add(volume(`${h.member}-${L.role}`, L.leg, L.frame, materials.coolant,
        tag({ cast: h.cast, role: L.role, bank: h.bank, hardware: true })));
    }
    if (h.kind === 'pump') {
      const body = h.legs.find((L) => L.role === 'body').leg;
      pumpImpeller = impeller(materials.coolant, (body.x0 + body.x1) / 2);
      group.add(pumpImpeller);
    }
  }

  /** Issue #40: the only posed solid is the impeller, at the published ratio. */
  function update(theta) {
    if (pumpImpeller) pumpImpeller.rotation.x = theta * DEG * net.pump.drive.ratio;
  }
  return { group, counts: net.counts, update };
}
