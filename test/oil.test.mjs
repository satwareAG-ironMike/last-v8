// Oil system contract for the V12, derived from issue #8's v8 row A1-G10 and issue #125.
//
// Written RED first, against a tree that publishes no oil system at all: `src/engine/oil.js`
// and `src/render/oil.js` do not exist on `v12` (they exist on `v8` at 647db5d, where the row
// closed). The two drawn-tree laws stay `todo` with their measurement, the way issue #119's
// plug-room laws are: node 24 reports a failing todo as `# TODO` with `fail 0`, so the gate
// stays in the suite, prints its audit, and turns into an active gate the moment the oil
// system is built here instead of being re-derived from the V8 tree.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  SPEC, MAIN_CAPS_X, DECK_END_X, OD, ID, bankPoint, bankUp, bankOut, camAxisBank, polarDir, signedAngle,
} from '../src/engine/spec.js';
import { camOilAz, bearingStack } from '../src/engine/bearings.js';
import { engineUnits, proxyMaterials } from './support/engine-triangles.mjs';
import { iron, clearance } from './support/oil-iron.mjs';

const B = SPEC.block;
const H = SPEC.head;
const C = SPEC.crank;
const CAM = SPEC.cam;
const OIL = SPEC.oil;
const EPS = 1e-4;

const OIL_NAMES = /oil|gallery|drilling|pickup|pump|pan|journal-feed|hole/i;
const valves = ['intake', 'exhaust'];

const load = async () => {
  try {
    return await import('../src/engine/oil.js');
  } catch (e) {
    assert.ok(false, `src/engine/oil.js is not importable on this tree (${e.code || e.name}): the V12 publishes no pump, no pan pickup, no main gallery and no feed drilling, so the connected path issue #8's v8 row A1-G10 closes on cannot be measured here. ${SPEC.cylinders.length} rod bearings, ${MAIN_CAPS_X.length} main caps and ${CAM.bearings.length} cam bearing stations per shaft x ${valves.length * 2} shafts are the endpoints that have to be reached`);
    throw e;
  }
};

/** Every published bored route of the network, whatever kind it is. */
function routes(oil) {
  const all = [];
  for (const key of ['gallery', 'sumpFeeds', 'mainFeeds', 'flankRisers', 'headGalleries', 'crossovers', 'camFeeds', 'rodFeeds']) {
    const v = oil[key];
    if (!v) continue;
    for (const r of Array.isArray(v) ? v : [v]) all.push({ ...r, group: key });
  }
  return all;
}

/** Walk a route's `from` chain; returns the ids it walked, or throws with the break. */
function chainTo(oil, route, targetId) {
  // the pump and the pan pickup are part of the network but are not bored ways, so they are
  // resolved here and never sampled as drillings
  const byId = new Map([...routes(oil), oil.pump, oil.pickup].map((r) => [r.id, r]));
  const seen = [];
  let cur = route;
  while (cur) {
    seen.push(cur.id);
    if (cur.id === targetId) return seen;
    cur = cur.from ? byId.get(cur.from) : null;
  }
  return null;
}

/** Samples along a centrelines route, 0.2 cm apart. */
function samples(path) {
  const out = [];
  for (let s = 0; s + 1 < path.length; s++) {
    const a = path[s], b = path[s + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(1, Math.round(L / 0.2));
    for (let i = s ? 1 : 0; i <= n; i++) {
      const t = i / n;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return out;
}

test('A1-G10 derived for V12: the oil system is published as a model - pump, pan pickup, main gallery, feed drillings to every main bearing, through the crank to every rod bearing, on to every cam bearing', async () => {
  const mod = await load();
  const oil = mod.oilModel ? mod.oilModel() : mod;
  for (const part of ['pump', 'pickup', 'gallery', 'mainFeeds', 'rodFeeds', 'camFeeds'])
    assert.ok(oil[part], `the published oil model has no ${part}`);
  assert.equal(oil.mainFeeds.length, MAIN_CAPS_X.length, `one feed per drawn main cap (${MAIN_CAPS_X.length})`);
  assert.equal(oil.rodFeeds.length, SPEC.cylinders.length, 'one rod-bearing feed per cylinder');
  assert.equal(oil.camFeeds.length, 2 * valves.length * CAM.bearings.length, 'one cam-bearing feed per station per shaft');
  const all = routes(oil);
  assert.ok(all.length >= MAIN_CAPS_X.length + SPEC.cylinders.length + 2 * valves.length * CAM.bearings.length,
    `${all.length} published routes is fewer than the bearing endpoints they have to feed`);
  const bad = [];
  for (const r of all) {
    if (!r.id || !r.kind) bad.push(`${r.group} route with no id/kind`);
    if (!(r.drillR > 0)) bad.push(`${r.id}: drillR ${r.drillR} is not a published drilling radius`);
    if (!Array.isArray(r.path) || r.path.length < 2) bad.push(`${r.id}: a centrelines route needs at least two points`);
    if (r.group !== 'gallery' && !r.from) bad.push(`${r.id}: a feed that names no way it is fed from is not part of a network`);
  }
  assert.equal(bad.length, 0, `route contract broken:\n  ${bad.slice(0, 6).join('\n  ')}`);
  // connectivity: every route, the gallery included, walks back along its own `from` chain to
  // the pump it is fed by
  const orphans = all.filter((r) => !chainTo(oil, r, oil.pump.id));
  assert.equal(orphans.length, 0, `${orphans.length} route(s) do not walk back to the pump along their own from chain: ${orphans.slice(0, 4).map((r) => r.id).join(', ')}`);
  // a pump-side way is fed by the pickup, not by the gallery: the pump discharge is the one
  // route whose supply is on the other side of the network
  const dryFeeds = all.filter((r) => r.group !== 'gallery' && r.kind !== 'pump-discharge' && !chainTo(oil, r, oil.gallery.id));
  assert.equal(dryFeeds.length, 0, `${dryFeeds.length} feed(s) do not walk back to the main gallery: a way that reaches the pump around the gallery is not fed by it: ${dryFeeds.slice(0, 4).map((r) => r.id).join(', ')}`);
  const links = new Map();
  for (const r of all) links.set(r.group, (links.get(r.group) ?? 0) + 1);
  console.log(`oil network: ${all.length} published bored routes (${[...links].map(([k, n]) => `${n} ${k}`).join(', ')}); every one of them walks back along its own from chain to the pump at (${oil.pump.axis ? oil.pump.axis.join(',') : '-'}) through the pan pickup and the ${OIL.galleryDrill} cm gallery at r ${OIL.galleryR}`);
});

test('A1-G10 derived for V12: every bored route of the oil network is a drilling the drawn casting holds at its own radius, and every feed route ends on the bearing surface it feeds', async () => {
  const mod = await load();
  const oil = mod.oilModel ? mod.oilModel() : mod;
  const all = routes(oil);
  const offenders = [];
  const detail = [];
  for (const r of all) {
    const walk = samples(r.path);
    const entry = r.entrySamples ?? 0, terminus = r.terminusSamples ?? 0;
    const body = walk.slice(entry, walk.length - terminus);
    if (r.inCrank) {
      // Bored in the crank's own rotating metal, which the casting map does not describe:
      // these ways are gated on the drawn crank instead - they start on the main journal
      // axis they are fed from and open mid the film the drawn rod big end rides on.
      const film = SPEC.rod.bigEndRadius - C.pinRadius;
      const mid = C.pinRadius + film / 2;
      const first = r.path[0], last = r.path[r.path.length - 1];
      const onAxis = Math.hypot(first[1], first[2]);
      if (onAxis > EPS) offenders.push(`${r.id}: starts ${onAxis.toFixed(4)} cm off the crank axis, and a through-crank feed can only leave the crank from the main journal it is fed from`);
      const s = B.stations.reduce((m, st, i) => (Math.abs(st - r.x) < Math.abs(B.stations[m] - r.x) ? i : m), 0);
      const pin = polarDir(C.pinAz[s]); // crank axis -> this pin's own axis
      const offPin = Math.hypot(last[1] - C.radius * pin[1], last[2] - C.radius * pin[2]);
      if (Math.abs(offPin - mid) > 1e-3) offenders.push(`${r.id}: its exit stands ${offPin.toFixed(4)} cm off the drawn pin axis at x ${B.stations[s]} (throw ${C.pinAz[s]} deg); the film over the ${C.pinRadius} cm pin is ${film.toFixed(2)} cm wide, so the feed has to open ${mid.toFixed(2)} cm off that pin axis`);
      detail.push(`${r.id} ${r.kind}: through the crank's own metal, ${mid.toFixed(3)} cm off the axis mid the ${film.toFixed(2)} cm pin film`);
      continue;
    }
    const low = [];
    let near = { d: Infinity, who: null };
    for (const p of body) {
      const q = iron(p);
      if (!Number.isFinite(q.ball)) offenders.push(`${r.id} ${r.kind}: the iron map returns no measurement at (${p.map((c) => c.toFixed(2)).join(',')})`);
      if (q.ball < r.drillR - 1e-6) low.push(`(${p.map((c) => c.toFixed(2)).join(',')}) ball ${q.ball.toFixed(3)} in ${q.who || 'VOID'}`);
      const f = clearance(p);
      if (f.d < near.d) near = f;
    }
    if (low.length) offenders.push(`${r.id} ${r.kind}: ${low.length} of ${body.length} samples do not hold a ${r.drillR} cm drilling - ${low.slice(0, 2).join('; ')}`);
    if (near.d < r.drillR - 1e-6) offenders.push(`${r.id} ${r.kind}: stands only ${near.d.toFixed(3)} cm from ${near.who}, a volume no drilling may be bored in`);
    detail.push(`${r.id} ${r.kind}: ${body.length} samples hold ${r.drillR}, nearest forbidden ${near.d.toFixed(2)} (${near.who})`);
  }
  console.log(`oil route drilling, 4 of ${detail.length}:\n  ${detail.slice(0, 4).join('\n  ')}`);
  assert.equal(offenders.length, 0, `${offenders.length} route(s) are not the drilling the drawn V12 casting holds:\n  ${offenders.slice(0, 6).join('\n  ')}`);
});

test('A1-G10 derived for V12: each cam bearing feed opens on the drilling of its own shell, the azimuth src/engine/bearings.js derives from where the riser arrives off that cam line', async () => {
  const mod = await load();
  const oil = mod.oilModel ? mod.oilModel() : mod;
  const CAM_A = camAxisBank('L', 'intake')[0];
  const off = [], proved = [];
  for (const bank of ['L', 'R']) for (const valve of valves) {
    const O = camAxisBank(bank, valve)[1];
    const az = camOilAz(O);
    for (const bx of CAM.bearings) {
      const feed = oil.camFeeds.find((f) => f.bank === bank && f.valve === valve && f.bx === bx);
      assert.ok(feed, `no cam feed route for ${bank} ${valve} at x ${bx}: ${CAM.bearings.length} stations per shaft have to be fed`);
      const last = feed.path[feed.path.length - 1];
      const stand = feed.path[feed.path.length - 2];
      const w = bankPoint(bank, CAM_A, O, bx); // a point on this cam line at this station
      // a point off this cam line, in the same bank frame the split tunnel laws use
      const frame = (p) => {
        const d = [p[0] - w.x, p[1] - w.y, p[2] - w.z];
        const dot = (v) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
        const dAlong = dot(bankUp(bank)), dOut = dot(bankOut(bank));
        return { r: Math.hypot(dAlong, dOut), psi: (Math.atan2(dOut, dAlong) * 180 / Math.PI + 360) % 360 };
      };
      const { r, psi } = frame(last);
      const riser = frame(stand);
      // which half of the split tunnel the riser stands in decides which shell it can feed:
      // the head draws its cradle solids at psi 90..270 and its cap solids the other 180 deg
      const half = riser.psi > 90 && riser.psi < 270 ? 'cradle' : 'cap';
      const best = Math.abs(signedAngle(psi - az[half]));
      const wantR = SPEC.cam.bearing.boreR + SPEC.head.bossClr + OIL.feedDrill;
      if (!Number.isFinite(r) || !Number.isFinite(best)) off.push(`${feed.id}: its cap point is not measurable off the cam line (r ${r}, azimuth offset ${best})`);
      if (Math.abs(r - wantR) > 1e-3) off.push(`${feed.id}: its cap stands ${r.toFixed(4)} cm off the cam line, the machined ${wantR.toFixed(4)} cm tunnel bore is where a feed has to land`);
      if (Math.abs(signedAngle(riser.psi - psi)) > 1e-6) off.push(`${feed.id}: its last leg turns ${Math.abs(signedAngle(riser.psi - psi)).toFixed(4)} deg between the riser stand (${riser.psi.toFixed(4)} deg) and its cap (${psi.toFixed(4)} deg) instead of running straight in along that azimuth`);
      if (best > 1e-6) off.push(`${feed.id}: it stands in the ${half} half of the split tunnel (riser at ${riser.psi.toFixed(4)} deg) but its cap arrives at ${psi.toFixed(4)} deg off the cam line while that half's shell is drilled at ${az[half].toFixed(4)} deg - the oil would leave the riser beside a closed wall`);
      if (!chainTo(oil, feed, oil.gallery.id)) off.push(`${feed.id}: not fed from the gallery`);
      if (Math.abs(r - wantR) <= 1e-3 && best <= 1e-6) proved.push(`${feed.id} at ${psi.toFixed(4)} deg`);
    }
  }
  console.log(`cam feed coupling, 3 of ${proved.length}:\n  ${proved.slice(0, 3).join(', ')}`);
  assert.equal(off.length, 0, `${off.length} cam feed(s) do not open on their own shell's drilling:\n  ${off.slice(0, 6).join('\n  ')}`);
  assert.equal(proved.length, 2 * valves.length * CAM.bearings.length, 'every cam feed has to be proved onto its shell drilling');
});

test('A1-G10 derived for V12: every cam bearing shell hole this build draws stands on a published oil path that reaches the pump', async () => {
  const mod = await load();
  const oil = mod.oilModel ? mod.oilModel() : mod;
  const ST = bearingStack();
  const CAM_A = camAxisBank('L', 'intake')[0];
  const units = engineUnits(proxyMaterials());
  const shells = new Map();
  for (const [unit, built] of Object.entries(units)) {
    const root = built.isObject3D ? built : built.group;
    root.traverse((o) => { if (o.isMesh && /^shell-/.test(o.name)) shells.set(o.name, o); });
  }
  const perHalf = 2 * valves.length * CAM.bearings.length; // one shell per half of every split tunnel
  const drawn = [...shells.values()].filter((m) => {
    const half = /-cap$/.test(m.name) ? 'cap' : 'cradle';
    return Number.isFinite(m.userData?.oilAz?.[half]);
  });
  assert.equal(shells.size, 2 * perHalf, `${shells.size} drawn cam bearing shells: ${valves.length} shafts x 2 banks x ${CAM.bearings.length} stations x 2 halves of each split tunnel is ${2 * perHalf}; a tunnel whose second half has no shell has no line-to-line bearing`);
  assert.equal(drawn.length, 2 * perHalf, `${drawn.length} of ${2 * perHalf} drawn shells name the oil azimuth of their own half, so their drilling cannot be matched to a feed way`);

  const off = (bank, O, bx, p) => {
    const w = bankPoint(bank, CAM_A, O, bx);
    const d = [p[0] - w.x, p[1] - w.y, p[2] - w.z];
    const dot = (v) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
    const a = dot(bankUp(bank)), o = dot(bankOut(bank));
    return { r: Math.hypot(a, o), psi: (Math.atan2(o, a) * 180 / Math.PI + 360) % 360 };
  };
  const direct = [], throughBore = [], unreached = [];
  for (const bank of ['L', 'R']) for (const valve of valves) {
    const O = camAxisBank(bank, valve)[1];
    const az = camOilAz(O);
    for (const bx of CAM.bearings) {
      const feed = oil.camFeeds.find((f) => f.bank === bank && f.valve === valve && f.bx === bx);
      if (!feed) { unreached.push(`${bank}-${valve}-x${bx}: no cam feed route is published at this station`); continue; }
      const walked = chainTo(oil, feed, oil.pump.id);
      if (!walked) { unreached.push(`${feed.id}: its chain of ways does not walk back to the pump`); continue; }
      const last = feed.path[feed.path.length - 1];
      const { r, psi } = off(bank, O, bx, last);
      // the drilling breaks the machined bore face, which is the shell's own outer surface:
      // its cap stands at bore radius plus its own drill radius
      const opensBore = Math.abs(r - OIL.feedDrill - ST.shellOdR) <= 1e-6;
      const sameSegment = Math.abs(last[0] - bx) < ST.shellHalf;
      for (const half of ['cradle', 'cap']) {
        const tag = `${bank}-${valve}-x${bx}-${half}`;
        if (!opensBore) { unreached.push(`${tag}: the feed at this station caps ${r.toFixed(4)} cm off the cam line, ${(r - OIL.feedDrill).toFixed(4)} of it iron, so its drilling does not open the ${ST.shellOdR} cm bore its shell rides on`); continue; }
        if (Math.abs(signedAngle(psi - az[half])) <= 1e-6) { direct.push(tag); continue; }
        // the other half of the same tunnel: its hole opens onto the same machined bore
        // segment, at the same station, that this feed's drilling breaks into
        if (sameSegment) { throughBore.push(tag); continue; }
        unreached.push(`${tag}: no feed way opens the bore segment this shell rides in`);
      }
    }
  }
  const total = 2 * perHalf;
  console.log(
    `cam shell oil: ${direct.length} of ${total} drawn shell holes are opened directly by their own station's feed drilling at ` +
      `${camOilAz(camAxisBank('L', 'exhaust')[1]).cradle.toFixed(4)} deg, ${throughBore.length} are fed through the machined ${ST.shellOdR} cm bearing bore segment that same ` +
      `drilling breaks into at the same station (a line-to-line shell's outer surface IS that bore), ${unreached.length} unreached`
  );
  assert.equal(unreached.length, 0, `${unreached.length} shell hole(s) stand on no published oil path:\n  ${unreached.slice(0, 6).join('\n  ')}`);
  assert.equal(direct.length + throughBore.length, total, `${direct.length + throughBore.length} of ${total} shell holes proved; issue #8's v8 row A1-G10 closes only when every one of them does`);
});

// RED: src/render/oil.js does not exist on this tree. This is the drawing contract for H4 -
// every published way is a solid a user can inspect, standing on its own centrelines at its
// published drilling radius. It is written before the renderer so the renderer has to satisfy
// a measured claim instead of a look.
test('A1-G10 derived for V12: the oil network is drawn as inspectable parts, one solid per published way, each standing on its own centrelines at its published radius', async () => {
  const units = engineUnits(proxyMaterials());
  const drawnOil = units.oil;
  assert.ok(drawnOil, `the drawn V12 has no oil unit (${Object.keys(units).join(', ')}): src/render/oil.js does not exist on this tree, so not one of the bored ways this build publishes is a part a user can inspect. Issue #8's v8 row A1-G10 asks for a procedural inspectable oil system, not a table of numbers`);
  const mod = await load();
  const oil = mod.oilModel ? mod.oilModel() : mod;
  const all = [...routes(oil), oil.pump, oil.pickup];
  const root = drawnOil.isObject3D ? drawnOil : drawnOil.group;
  const meshes = new Map();
  root.traverse((o) => { if (o.isMesh) meshes.set(o.name, o); });
  const missing = all.filter((r) => !meshes.has(r.id)).map((r) => r.id);
  const extra = [...meshes.keys()].filter((n) => !all.some((r) => r.id === n)).slice(0, 8);
  const notOil = [...meshes.keys()].filter((n) => !OIL_NAMES.test(n)).slice(0, 8);
  assert.equal(missing.length, 0, `${missing.length} published oil ways have no drawn solid named for them: ${missing.slice(0, 8).join(', ')}`);
  assert.equal(extra.length, 0, `${meshes.size} drawn oil meshes and ${extra.length} of them name no published way: ${extra.join(', ')}`);
  assert.equal(notOil.length, 0, `${notOil.length} meshes of the oil unit are not named as oil: ${notOil.join(', ')}`);

  // A bored way IS the surface at its published radius around its own centrelines, so the
  // solid named for it is measured on its own world vertices: no vertex outside the published
  // bore, every published leg bored out to its published radius along its own axis, every
  // published stand with a wall vertex beside it, and both way ends opening at their published
  // mouths. NOT on the eight corners of its Box3 - tmp/probe-oildraw-metric.mjs
  // (output-sha256 9744ed432d4f441cbe2cd120364c571a18e2f2e074bb83ae343f134cc2f06c6c) measured
  // what a corner costs: a perfectly straight 0.50 cm gallery 64 cm long already puts a Box3
  // corner 0.702 cm off its own centrelines, because a corner is two radii at right angles,
  // and one elbow puts a corner 6.106 cm off a 0.25 cm way. That record also picked the
  // primitive: a CatmullRom pipe through the published stands wanders up to 0.950 cm off a
  // 0.25 cm elbow and stands 0.110 cm inside the r 10.50 band the model publishes (1881 of
  // 2001 samples of it inside it), while an exact polyline tube wanders 0.018 cm at most and
  // leaves 0 of its centrelines samples without a wall vertex beside it.
  const WALL_TOL = 0.05; // how far a drawn wall vertex may sit off the drilling it is the wall of
  const COVER_TOL = 0.1; // how far a published stand may be from the nearest drawn wall vertex
  const near = (p, list) => {
    let best = Infinity;
    for (const q of list) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    return best;
  };
  const worldVerts = (mesh) => {
    mesh.updateWorldMatrix(true, false);
    const m = mesh.matrixWorld, v = new THREE.Vector3(), out = [];
    const a = mesh.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) out.push(v.fromBufferAttribute(a, i).applyMatrix4(m).toArray());
    return out;
  };
  const offModel = [];
  let worstWall = 0, worstCover = 0;
  for (const r of all) {
    const mesh = meshes.get(r.id);
    if (r.drillR > 0 && Number(mesh.userData?.drillR) !== r.drillR)
      offModel.push(`${r.id}: the drawn solid names drillR ${JSON.stringify(mesh.userData?.drillR)} for a way the model publishes at ${r.drillR} cm`);
    if (r.drillR === 0 && Number(mesh.userData?.drillR ?? 0) > 0)
      offModel.push(`${r.id}: the model publishes this part as no drilling (drillR 0), and the drawn solid claims a ${mesh.userData.drillR} cm drilling`);
    if (r.from && mesh.userData?.from !== r.from)
      offModel.push(`${r.id}: the drawn solid names its supply ${JSON.stringify(mesh.userData?.from)} where the model publishes ${r.from}`);
    const verts = worldVerts(mesh);
    if (!verts.length) { offModel.push(`${r.id}: its drawn solid carries no vertices`); continue; }
    const box = new THREE.Box3().setFromObject(mesh);
    if (r.drillR > 0) {
      const s = samples(r.path);
      const worst = Math.max(...verts.map((p) => near(p, s)));
      const uncovered = s.filter((q) => near(q, verts) > r.drillR + COVER_TOL);
      worstWall = Math.max(worstWall, worst - r.drillR);
      worstCover = Math.max(worstCover, ...uncovered.map((q) => near(q, verts) - r.drillR));
      if (worst > r.drillR + WALL_TOL) offModel.push(`${r.id}: its drawn wall stands up to ${worst.toFixed(3)} cm off the centrelines of the ${r.drillR} cm way it is named for`);
      if (uncovered.length) offModel.push(`${r.id}: ${uncovered.length} of ${s.length} stands of the published way have no drawn wall within ${(r.drillR + COVER_TOL).toFixed(3)} cm of them`);
      // Each published leg has to be bored at its full published radius: the drawn wall has to
      // reach drillR off that leg's own axis somewhere along it. Measured per leg, because the
      // union of two cylinders at a corner legitimately creases closer to the centrelines than
      // the radius - a drilled bend is narrow on the inside - so a whole-way minimum would
      // report a correct corner as a collapsed bore (measured: 0.171 cm at the 48.3 deg corner
      // where a flank riser leaves the r 10.50 wall band for its column).
      for (let i = 0; i + 1 < r.path.length; i++) {
        const a = r.path[i], b = r.path[i + 1];
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const len = Math.hypot(...d);
        const u = d.map((c) => c / len);
        const beside = [];
        for (const p of verts) {
          const w = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
          const t = w[0] * u[0] + w[1] * u[1] + w[2] * u[2];
          if (t < -0.01 || t > len + 0.01) continue;
          beside.push(Math.hypot(w[0] - u[0] * t, w[1] - u[1] * t, w[2] - u[2] * t));
        }
        const reached = beside.length ? Math.max(...beside) : 0;
        if (beside.length < 4)
          offModel.push(`${r.id}: leg ${i + 1} of ${r.path.length - 1} (${len.toFixed(2)} cm) has ${beside.length} drawn wall vertices beside it: the published drilling is not drawn along its whole length`);
        if (reached < r.drillR - WALL_TOL)
          offModel.push(`${r.id}: leg ${i + 1} of ${r.path.length - 1} is bored only ${reached.toFixed(3)} cm off its own axis, under the ${r.drillR} cm drilling it publishes`);
      }
      for (const [tag, end] of [['entry', r.path[0]], ['mouth', r.path[r.path.length - 1]]]) {
        const d = near(end, verts);
        if (d > r.drillR + WALL_TOL) offModel.push(`${r.id}: its ${tag} stands ${d.toFixed(3)} cm from the nearest drawn wall, while the way opens at ${r.drillR} cm there`);
      }
    } else {
      const anchor = r.axis ?? r.screen;
      if (!anchor) { offModel.push(`${r.id}: a way with no drilling radius has no published stand to be drawn at`); continue; }
      if (box.min.x > anchor[0] || box.max.x < anchor[0] || box.min.y > anchor[1] || box.max.y < anchor[1] || box.min.z > anchor[2] || box.max.z < anchor[2])
        offModel.push(`${r.id}: its drawn body does not reach the published stand (${anchor.join(',')})`);
      const buried = verts.map((p) => ({ p, in: iron(p) })).filter((x) => x.in.hosts.length);
      if (buried.length)
        offModel.push(`${r.id}: ${buried.length} of ${verts.length} vertices of the drawn body stand in ${buried.map((x) => x.in.who).filter((w, i, l) => l.indexOf(w) === i).join(', ')}: the pump and its pickup hang in the sump, and a body cast into the casting iron is not a pump`);
      const half = [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z].map((d) => d / 2);
      const narrow = Math.min(...half);
      if (narrow < OIL.feedDrill - 1e-9)
        offModel.push(`${r.id}: its drawn body is only ${(2 * narrow).toFixed(3)} cm across at its narrowest, under the ${(2 * OIL.feedDrill).toFixed(2)} cm feed way it is the start of`);
    }
  }
  console.log(`oil drawing audit: ${meshes.size} drawn meshes in the oil unit against ${all.length} published ways (${all.filter((r) => r.drillR > 0).length} bored at a published radius); worst wall vertex ${worstWall.toFixed(3)} cm off its drilling, worst uncovered stand ${worstCover.toFixed(3)} cm past its wall`);
  assert.equal(offModel.length, 0, `${offModel.length} drawn oil part(s) do not stand on the way they are named for:\n  ${offModel.slice(0, 6).join('\n  ')}`);
});

// Active, not todo: this law gates numbers SPEC itself publishes, and the drill stands they
// pin are not typed from a drawing - each one is the stand a sampled drilling at its own
// radius held in the drawn casting, recorded in tmp/v12-6c-routes.out (output-sha256
// 61b4b60d0224f772431ece902145e6f6e5fd209f37191f3852bea35bb3e5fb06): the same record that
// names what was rejected (an inboard flank riser 0.00 cm off the opposite bank's press-fit
// liner, a rail gallery at 26.30 or above breaching 120 drawn fasteners, and the same
// gallery 0.60 lower with only 0.20 cm of iron around the way).
test('A1-G10 derived for V12: the published oil row is derived from the casting it is bored in - gallery stand, drill radii, every feed stand inside the band it is bored in, and the wall each way leaves', () => {
  const O = SPEC.oil;
  assert.ok(O, 'SPEC.oil is not published on this tree: no gallery stand, no drill radius and no feed way is a fact of this build');
  const BAND = OD - ID; // 2.2 cm of casting wall around the crankcase
  assert.equal(O.galleryR, (ID + OD) / 2, `the main gallery must stand mid of the ${ID}..${OD} casting wall band, not off centre`);
  for (const [face, left] of [['the drum OD', OD - (O.galleryR + O.galleryDrill)], ['the crankcase ID', O.galleryR - O.galleryDrill - ID]])
    assert.ok(left >= O.galleryWallMin - 1e-9, `the ${O.galleryDrill} cm gallery bore leaves only ${left.toFixed(4)} cm to ${face} of the ${BAND.toFixed(2)} cm band: the row publishes ${O.galleryWallMin} cm of casting wall, and a way that thins its own wall is not a bored passage`);
  assert.ok(O.galleryDrill > 0 && O.feedDrill > 0 && O.riserDrill > 0, 'every way of this network is bored at a published drilling radius; a zero radius is no drilling');
  assert.ok(O.galleryHalfX > 0 && O.galleryHalfX < DECK_END_X, `the gallery must stop inside the block end faces at +/-${DECK_END_X}, it runs to +/-${O.galleryHalfX}`);
  assert.ok(B.boreWallHalf < O.flankOut && O.flankOut + O.riserDrill < B.deckHalfWidth, `the block flank riser must be bored inside the drawn support column ${B.boreWallHalf}..${B.deckHalfWidth} with its own ${O.riserDrill} cm removed, it stands at ${O.flankOut}`);
  const deckFace = B.deckA + H.gasketT;
  assert.ok(deckFace + O.feedDrill < O.headGalleryA && O.headGalleryA + O.feedDrill < H.railTopA, `the head cam gallery must be bored inside the deck rail between its machined faces ${deckFace}..${H.railTopA} with the way radius clear of both, it stands at along ${O.headGalleryA}`);
  assert.ok(H.gasketId + O.feedDrill < O.headGalleryOut && O.headGalleryOut + O.feedDrill < H.gasketOd, `the head gallery must stand inside the ${H.gasketId}..${H.gasketOd} clamping band it is bored in, clear of both faces by the way radius, it stands at out ${O.headGalleryOut}`);
  assert.ok(O.crossoverX > 0 && O.crossoverX < DECK_END_X, `the fore/aft crossover has to be bored through the port bulkhead inside the block end face at +/-${DECK_END_X}, it stands at x ${O.crossoverX}`);
  const camBore = CAM.bearingR + H.bossClr;
  const camA = camAxisBank('L', 'intake')[0];
  assert.equal(O.camFeedTopA, camA - (camBore + O.feedDrill), `the cam riser cap must land exactly on the machined ${camBore} cm cam bore at along ${camA}: ${camA} - (${camBore} + ${O.feedDrill}) is that plane, the row publishes ${O.camFeedTopA}`);
  assert.ok(O.camFeedOutOff > 0, 'the cam riser must stand off its own cam line by a published amount');
  assert.equal(O.mainShellR, SPEC.crank.mainRadius + 0.05 + 0.7, 'the main feed terminates on the bore src/render/block.js machines for a main shell, and that bore is derived from the crank main radius');
  assert.equal(O.mainStandOff, O.feedDrill, 'the main feed cap stands off the machined shell by exactly its own drill radius, so its opening face sits on the shell it feeds');
  const floorZ = B.panRailZ - O.panDepth;
  assert.ok(O.pickupClr > 0 && floorZ + O.pickupClr < B.panRailZ - O.feedDrill, `the pickup screen must hang ${O.pickupClr} cm clear of the drawn pan floor and stay under the pan-rail plane at ${B.panRailZ}`);
  const standR = Math.hypot(0, floorZ + O.pumpClr);
  assert.ok(floorZ + O.pumpClr < B.panRailZ && standR > OD + O.feedDrill, `the pump body must stand inside the sump volume under the pan rail and clear of the ${OD} cm drum iron it bores into: its axis sits at radius ${standR.toFixed(2)}`);
  console.log(`oil row audit: gallery ${O.galleryR} r bored ${O.galleryDrill} at x +/-${O.galleryHalfX} leaving ${(O.galleryR - O.galleryDrill - ID).toFixed(2)}..${(OD - O.galleryR - O.galleryDrill).toFixed(2)} cm of wall; feeds ${O.feedDrill} / risers ${O.riserDrill} at flank ${O.flankOut}, head gallery along ${O.headGalleryA} out ${O.headGalleryOut}, cam riser to along ${O.camFeedTopA} off the cam line by ${O.camFeedOutOff}, crossover at x ${O.crossoverX}; sump floor ${floorZ}, pickup ${O.pickupClr} and pump ${O.pumpClr} cm off it`);
});

// Blocked on issue #119's valve-row re-proportioning in v8 and, on this tree, on a drilled
// crank: the published rod feed ways run through the crank's own metal, and src/render/
// cranktrain.js turns the journals and pins with no bore in them, so the through-crank leg
// is a route here and not yet a drawn drilling. Kept as a todo clause printing the
// measurement, exactly as issue #119's plug-room laws are kept.
test('A1-G10 derived for V12: the crank this build turns carries the drilled way its rod bearings are fed through', { todo: true }, async () => {
  const units = engineUnits(proxyMaterials());
  const crank = units.cranktrain?.isObject3D ? units.cranktrain : units.cranktrain?.group;
  assert.ok(crank, 'no drawn cranktrain unit to measure');
  const drilled = [];
  crank.traverse((o) => { if (o.isMesh && /drill|bore-holes|oil|way/i.test(o.name)) drilled.push(o.name); });
  let journals = 0;
  const pins = [];
  crank.traverse((o) => {
    if (!o.isMesh) return;
    if (/^main-/.test(o.name)) journals += 1;
    if (/^pin-s/.test(o.name)) pins.push(o.name);
  });
  console.log(`crank drilling audit: the drawn crank turns ${journals} main journals and ${pins.length} pins with ${drilled.length} drilled/void-named solid(s) on it; ${SPEC.cylinders.length} rod feeds are published through its metal, each ending ${C.pinRadius + (SPEC.rod.bigEndRadius - C.pinRadius) / 2} cm off the axis mid the ${SPEC.rod.bigEndRadius - C.pinRadius} cm pin film`);
  assert.ok(drilled.length >= pins.length, `${drilled.length} drilled solid(s) on a crank carrying ${pins.length} pins fed by ${SPEC.cylinders.length} published rod ways: a rod bearing fed through a crank with no drilling in it is fed by promise, not by a passage`);
});

// ---- the published oil and bearing rows (slice 2H, issue #125) ----
// Active, not todo: these two laws gate numbers SPEC itself publishes, so they can be
// measured on this tree today.

test('A1-G7 derived for V12: the published cam bearing stack re-derives the head bore this tree already machines from the journal plus two published walls, and the lobe nose it has to let through is bigger than that bore', () => {
  const S = SPEC.cam.bearing;
  assert.ok(S, 'SPEC.cam.bearing is not published on this tree: the cam bearing is a cast collar with no published film, shell wall or oil way');
  assert.equal(S.journalR, H.camJournalRadius, 'the bearing surface is the camshaft journal this build already publishes');
  assert.ok(S.oilFilm > 0 && S.shellWall > 0 && S.castWall > 0, 'a shell is a film and two walls: film, shell wall, casting wall');
  assert.ok(Math.abs(S.boreR - CAM.bearingR) < 1e-12, `the bored line must be the journal ${S.journalR} plus the film ${S.oilFilm} plus the shell wall ${S.shellWall} = ${S.boreR.toFixed(4)}, and that has to re-derive the ${CAM.bearingR} cm bore src/render/heads.js machines in every boss`);
  assert.equal(S.boreClr, H.bossClr, 'the clearance the head casts around the line-bored shell is the published boss clearance');
  assert.ok(S.castWall > S.shellWall, `the head casting has to be thicker (${S.castWall}) than the replaceable shell (${S.shellWall}) it carries`);
  assert.ok(S.oilHoleR <= OIL.feedDrill, `the oil way drilled through a shell (${S.oilHoleR}) cannot be wider than the feed drilling that supplies it (${OIL.feedDrill})`);
  assert.ok(S.half === CAM.bearingHalf && S.capTabInset < S.half, `the shell is ${S.half} cm wide and its cap tab is inset ${S.capTabInset} from that width`);
  assert.ok(S.wrenchClr > 0 && S.capBoltR > 0 && S.capBoltAcrossR > S.capBoltR, 'a split cap needs a bolt, a bolt hole and the clearance a socket stands in');
  assert.equal(S.noseReach, H.camBaseRadius + SPEC.valves.maxLift, 'the lobe nose is the published base circle plus full lift');
  assert.ok(S.noseReach > S.boreR + S.boreClr, `the ${S.noseReach} cm nose is ${(S.noseReach - S.boreR - S.boreClr).toFixed(2)} cm wider than the ${(S.boreR + S.boreClr).toFixed(2)} cm bore: no shaft can be pushed through a full 360 deg collar at that station, which is why a bearing here is a shell under a split cap and not a cast ring`);
  // the drilled azimuth is derived, not typed: SPEC.cam.bearing.oilFeed is SPEC.oil's own
  // cam riser stand, and src/engine/bearings.js turns it into the azimuth of each cam line
  assert.equal(S.oilFeed.topA, OIL.camFeedTopA, 'the bearing row and the oil row have to read one measured stand, not two typed ones');
  assert.equal(S.oilFeed.outOff, OIL.camFeedOutOff, 'the same stand for the same riser');
  const az = camOilAz(camAxisBank('L', 'exhaust')[1]);
  const azIn = camOilAz(camAxisBank('L', 'intake')[1]);
  assert.ok(Math.abs(az.cradle - (180 - Math.atan2(OIL.camFeedOutOff, -(OIL.camFeedTopA - camAxisBank('L', 'intake')[0])) * 180 / Math.PI)) < 1e-9, 'the drilled azimuth is atan2 of that stand off the cam line');
  assert.ok(Math.sign(Math.sin(az.cradle * Math.PI / 180)) !== Math.sign(Math.sin(azIn.cradle * Math.PI / 180)), 'each cam line of a bank is fed from its own outboard side, so the two lines of a bank cannot share one drilled azimuth');
  console.log(`bearing stack audit: journal ${S.journalR} + film ${S.oilFilm} + shell ${S.shellWall} = line ${S.boreR} (= SPEC.cam.bearingR ${CAM.bearingR}), + boss clearance ${S.boreClr} = ${(S.boreR + S.boreClr).toFixed(2)} machined bore, + casting wall ${S.castWall} = ${(S.boreR + S.boreClr + S.castWall).toFixed(2)} column face; nose ${S.noseReach}, oil hole ${S.oilHoleR} in a ${S.oilBandDeg} deg band, drilled at ${az.cradle.toFixed(4)}/${az.cap.toFixed(4)} deg for an exhaust cam line and ${azIn.cradle.toFixed(4)}/${azIn.cap.toFixed(4)} for an intake one`);
});
