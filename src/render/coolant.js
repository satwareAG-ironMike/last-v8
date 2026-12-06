// The DRAWN V12 coolant network - issue #125 slice 2M, the drawing half of what
// src/engine/coolant.js publishes (derived from issue #8 row A1-G4 as v8 closed it at 647db5d,
// adapted to this tree's geometry, never merged).
//
// Every mesh here is one published leg: the mesh name is that leg's member name, its window is the
// `leg` the network publishes, and nothing in this file types a dimension. The laws measure each
// drawn member back into the bank frame its leg is published in and compare it against that window,
// so the tree and the laws read one set of numbers (test/coolant.test.mjs derives every edge from
// SPEC.coolant, and the iron warrant in test/support/coolant-iron.mjs proves the same windows are
// cast in iron).
//
// A coolant passage is a cavity, so it is drawn as the volume the casting does NOT have: a
// sharp-cornered solid (fillet 0 - a jacket is cast and a riser is bored, and neither leaves a
// fillet on the water) in a translucent material, standing exactly where the published window says.
// It is not a tube the way the oil ways are drawn (src/render/oil.js), because these ways are not
// drilled: the row claims cast jackets and bored risers.
//
// What this file does NOT draw, and says so in the same words SPEC.coolant.pending does:
//   - a water pump, thermostat, radiator, hose route or drain;
//   - coolant motion: createCoolant returns a static assembly and has no update(), because nothing
//     in SPEC models a pump drive or a temperature;
//   - holes through the gasket or the deck face: the block-to-head joint is the compressed gasket
//     band the two published legs of each feed bore share a window across;
//   - the outboard half of each bore wall: the 12 drawn oil flank risers stand in that band
//     (tmp/v12-222-window-hardware3.out), so this assembly waters the valley side only.
import * as THREE from 'three';
import { coolantNetwork } from '../engine/coolant.js';
import { boxInBank } from './parts.js';

function volume(name, leg, bank, material, userData = {}) {
  const m = new THREE.Mesh(boxInBank(bank, leg.a0, leg.a1, leg.o0, leg.o1, leg.x0, leg.x1, 0), material);
  m.name = name;
  m.castShadow = false; // a cavity is not a caster of shadows
  m.receiveShadow = false;
  m.userData = { kind: 'coolant', ...userData };
  return m;
}

/**
 * The whole published network of one variant: one jacket band per bank side, one feed bore per
 * cylinder (two legs each, one per casting it is bored in) and one deck-level trough per cylinder
 * head, bored under that head's published oil gallery.
 * @returns {{group:THREE.Group, counts:object}} counts are the network's own, never retyped here
 */
export function createCoolant(materials, variantId = 'dohc') {
  const net = coolantNetwork(variantId);
  const group = new THREE.Group();
  group.name = 'coolant';
  const tag = (extra = {}) => ({ variant: net.variant, ...extra });

  for (const j of net.jackets)
    group.add(volume(j.member, j.leg, j.bank, materials.coolant,
      tag({ cast: j.cast, band: j.band, role: 'jacket', wallMin: j.walls })));
  for (const p of net.ports)
    for (const L of p.legs)
      group.add(volume(L.member, L.leg, p.bank, materials.coolant,
        tag({ cast: L.cast, band: p.band, role: 'riser', cyl: p.cyl, station: p.station, opens: L.opens })));
  for (const t of net.troughs)
    group.add(volume(t.member, t.leg, t.bank, materials.coolant,
      tag({ cast: t.cast, band: t.band, role: 'trough', cyl: t.cyl, station: t.station })));
  return { group, counts: net.counts };
}
