// Slice 2N-4c1 (issue #8 item 2/5, V12 form): the central 24-lobe cam the
// OHV variant's own tunnel (slice 2N-2b) was bored for. One shaft on the V
// bisector at ohvCamAxis(): seven journals ground to the stack radius, the
// base-circle core between them, and 24 lobes ground to the contact law at
// the four-slice-per-station x layout the laws measure (w/2 slices, intake
// pair aft, exhaust pair fore, L before R within each pair - a free choice,
// recorded in the RED header).
//
// This file types NO cam number of its own: the stack (journal, ring, nose),
// the journal windows, the group bounds, the lobe grind profile, the nose
// azimuths and the half-crank clock all come from src/engine/ohv.js and
// src/engine/timing.js. The extrusion convention (shape u->world z, v->world
// y under rotateY(-90)) keeps the atan2(y, z) azimuth the engine publishes.
//
// What this file does NOT draw, and says so: the chain, sprocket and capture
// hardware (2N-4c2), the lifters and gallery (2N-4d). The lobe crescents sit
// on the base-circle core: the grinder leaves the core, not a hole.
import * as THREE from 'three';
import { SPEC } from '../engine/spec.js';
import { camAzimuth, eventDuration } from '../engine/timing.js';
import {
  ohvCamAxis, ohvCamStack, ohvCamJournals, ohvLobeProfileRadius, ohvLobeAzimuth,
} from '../engine/ohv.js';

const DEG = Math.PI / 180;
const BASE = SPEC.head.camBaseRadius;
const SLICE = SPEC.head.camLobeWidth / 2; // four lobes to a group of width 2w
const UP = new THREE.Vector3(0, 1, 0);
const XAX = new THREE.Vector3(1, 0, 0);

/** One ground lobe: the crescent between base circle and profile over +-half. */
function lobeGeometry(valve, noseAzDeg) {
  const half = eventDuration(valve) / 4; // cam degrees
  const pts = [];
  for (let d = -half; d <= half + 1e-9; d += 0.25) {
    const r = ohvLobeProfileRadius(valve, Math.abs(d));
    pts.push(new THREE.Vector2(r * Math.cos((noseAzDeg + d) * DEG), r * Math.sin((noseAzDeg + d) * DEG)));
  }
  for (let d = half; d >= -half - 1e-9; d -= 0.25) {
    pts.push(new THREE.Vector2(BASE * Math.cos((noseAzDeg + d) * DEG), BASE * Math.sin((noseAzDeg + d) * DEG)));
  }
  const shape = new THREE.Shape(pts);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: SLICE, bevelEnabled: false });
  geo.rotateY(-Math.PI / 2); // (u, v, d) -> (-d, v, u): azimuth atan2(y, z) = shape angle
  return geo;
}

export function createOhvCam(materials) {
  const group = new THREE.Group();
  group.name = 'ohv-cam';
  const st = ohvCamStack();
  const { journals, groups } = ohvCamJournals();

  const put = (name, geo, mat, userData) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = true;
    m.userData = { id: name, materialName: mat.name ?? String(userData.kind), ...userData };
    group.add(m);
    return m;
  };

  // the shaft: base-circle core end to end, seven ground journals on the rows
  const core = new THREE.CylinderGeometry(BASE, BASE,
    journals[journals.length - 1].x1 - journals[0].x0, 32, 1);
  core.rotateZ(-Math.PI / 2);
  put('cam-OHV-core', core, materials.camShaft, { kind: 'core' });
  for (const row of journals) {
    const geo = new THREE.CylinderGeometry(st.journalR, st.journalR, row.x1 - row.x0, 32, 1);
    geo.rotateZ(-Math.PI / 2);
    geo.translate((row.x0 + row.x1) / 2, 0, 0);
    put(row.name, geo, materials.camShaft, { kind: 'journal' });
  }

  // 24 lobes: four x slices per station - L intake, R intake, L exhaust,
  // R exhaust from aft to fore (intake pair aft of the centre, exhaust fore)
  for (const cyl of SPEC.cylinders) {
    const grp = groups.find((g) => g.centre === SPEC.block.stations[cyl.station]);
    const bankSlot = cyl.bank === 'L' ? 0 : 1;
    for (const valve of ['intake', 'exhaust']) {
      const slice = (valve === 'intake' ? 0 : 2) + bankSlot;
      const x0 = grp.x0 + slice * SLICE;
      const nose = ohvLobeAzimuth(cyl, valve, 0);
      const geo = lobeGeometry(valve, nose);
      geo.translate(x0 + SLICE, 0, 0);
      put(`cam-OHV-lobe-cyl${cyl.num}-${valve}`, geo, materials.camLobe,
        { kind: 'lobe', cyl: cyl.num, valve, bank: cyl.bank, noseAzDeg: nose });
    }
  }

  group.position.set(0, 0, ohvCamAxis().z);
  const update = (theta) => {
    // a positive rotation.x carries a world azimuth az to az - rho, so the
    // nose follows camAzimuth (half crank speed, the crank's own sense)
        group.rotation.x = -camAzimuth('L', theta) * DEG;
  };
  update(0);
  return { group, update };
}
