// Slice 8D-1 (issue #8 addendum item 5, GATES row A1-G4): the oil NETWORK of both
// builds - pump, pan pickup, main gallery, a feed drilling to every main bearing,
// through the crank to every rod bearing, and on to every cam bearing, every feed
// traced back to the pump.
//
// Written RED first: `src/engine/oil.js` does not exist yet, so every law below
// reds itself on the import. Every route these laws publish was first sampled at its
// real drilling radius against the drawn iron (test/support/oil-iron.mjs): the settled
// set is tmp/8d-published.mjs -> tmp/8d-published5.out, 78 published routes, 78 clean,
// every one proven with only its own named terminus part and its own named oil spaces
// allowed, and with an EMPTY allow list wherever the drawn iron alone is enough
// (tmp/8d-strict.out). Each law gates one contract measured there.
//
// What this file gates, with the numbers it measured:
//   the wall band - ID 9.4 / OD 11.6 about the crank axis, mid radius 10.5, so a
//     gallery bored at the mid radius holds (OD-ID)/2 - housingWall = 0.5 cm of
//     bore with SPEC.cam.bearing.housingWall 0.60 cm of iron left on BOTH sides;
//   the main bearings - 5 at MAIN_CAPS_X, each drawn as the two line-bored halves
//   main-shell-x*+ / main-shell-x*- (issue #47 ask 1), measured
//     radial band 2.7500..3.4500 in both variants, so a feed ends on 3.4500;
//   the rod bearings - 4 at SPEC.block.stations, drawn rod big-end bore band
//     2.4500..3.1000 over a 2.4 cm crank pin: the film is the 0.05 between them;
//   the cam bearings - DOHC 4 cam groups x SPEC.cam.bearings 7 journals = 28, all
//     56 shell halves drawn in the heads; OHV 5 tunnel bushings cam-bushing-1..5, wall band
//     2.77333..3.03333 about the cam axis at z -10.8 (ohvBearings().shellIdR to boreR, read
//     back by test/block.test.mjs);
//   the block->head route - only the OUTBOARD flanks are reachable from the wall band:
//     each bank's bore tunnel (liner face 5.45 from boreStartA 5.5 up to the deck 24.1)
//     blocks azimuth 13..77 and 283..347 of the annulus at r 10.5, the gallery stands at
//     azimuth 180 and an inboard flank at about azimuth 11, so no arc joins them and a
//     valley leg plows a press-fit liner either way round (tmp/8d-linkdir.out,
//     tmp/8d-whered.mjs). The two inboard rails are fed through the head's own chimney
//     iron instead, which stands continuous from along 25.5 to 32 at |x| >= 22 and is a
//     cylinder bore at every station (tmp/8d-bridge.out, tmp/8d-cross.out). The rail
//     geometry is derived, not typed: out (gasketId+gasketOd)/2 = 6.25, along
//     (deckA+gasketT+railTopA)/2 = 25.625;
//   the OHV route - its iron is not the DOHC one: no part of the current casting
//     bridges the two banks at the tunnel crown (every straight cross leg at x
//     +/-24..27.5 is open air, tmp/8d-ohvfore.out; no iron-only corridor exists at 11
//     stations, tmp/8d-ohvcross3.out), so the gallery pair bored on the machined
//     tunnel crown plane -(belowCrankCm - tunnelWallR) = -6.8 at the wall mid radius,
//     y = sqrt(10.5^2 - 6.8^2) = 8.0006, is only fillable on one side. The fed
//     gallery is the outboard one; its 3 mid main feeds run the measured boot-leg
//     corridor (tmp/8d-ohvmain.out) and its 5 cam feeds enter the bushing bore due
//     outboard at azimuth 90, the one azimuth where drawn iron stands on the tunnel
//     wall from r 3.40 to 4.28 (tmp/8d-gap10.out, tmp/8d-ohvfix.out).
//
// What this file does NOT gate, and says so:
//   - the drilling that feeds the OHV LIFTER GALLERY. The gallery is cast (slice
//     8C-3a) and its 16 followers are drawn (slice 8C-3b); no drilling into it is
//     bored yet, so law 10 names that clause pending on #16 instead of pretending
//     the feed exists.
//   - the OHV inboard gallery, until slice 8O-a bored it (issue #28).
//   - the OHV fore and aft main bearings, until slice 8Q-a. The clause this file
//     used to name there - "the carriers stand 4.70 cm off the wall band and no iron
//     bridges the banks" - was a reading of THIS file's own iron map, and the map was
//     wrong: src/render/block.js ohvEndWall casts each end as a closed section bored
//     with the cam tunnel and with the main boss (block.js:336, :343), and measuring
//     that drawn section two ways at 1d5dca4 (tmp/v8-8q-web.out ray census,
//     tmp/v8-8q-web2.out cap-face polygon, both 222 iron / 30 air at x 24.25 and
//     196 / 56 at x -24.25) found the published corridor carried by iron everywhere
//     except inside the two bored bores, where the drawn carrier bush is iron too.
//     Law 3 now demands 5 fed OHV mains and no pending clause; the corridor law
//     demands the iron under every leg.
//   - the drilled oil holes INSIDE the iron: the holes in main-shell-*, in the 56 cam
//     shells and their cradles and in the 5 OHV tunnel bushings are machined
//     (src/render/block.js, src/render/heads.js, test/block.test.mjs); slice 8Q-b3 bored
//     the crank way the rod bearings are fed through (src/render/cranktrain.js), and
//     SPEC.oil.pending.drawnHoles.open is empty. The rod body's own internal bore is a
//     separate claim and is not made by that clause: the published rod feed is bored in the
//     crank's metal and ends mid the pin film, so a rod-body way needs its own law and its
//     own RED. Slice
//     8D-2a drew src/render/oil.js - every published bore as a mesh of its own, plus the
//     pump, its pickup and the gauge - and its six "oil 8D-2a" laws are the last laws in
//     this file. Slice 8D-2b drills the visible holes into the shells themselves and adds
//     its laws to test/block.test.mjs and test/heads.test.mjs. Law 11 and the 8D-2a census
//     law both name that clause through SPEC.oil.pending.drawnHoles (issue #8).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  BANKS,
  MAIN_CAPS_X,
  SPEC,
  bankOut,
  bankUp,
  camAxisBank,
  camAzimuths,
  polarDir,
} from '../src/engine/spec.js';
import {
  camGroupNames,
  crankSwings,
  ohvBearings,
  ohvCoverLayout,
  ohvHousing,
  ohvLifterGallery,
  ohvPushrods,
  ohvRockerLayout,
  panPlanes,
} from '../src/engine/layout.js';
import { readFileSync } from 'node:fs';
import { createBlock } from '../src/render/block.js';
import { createCranktrain } from '../src/render/cranktrain.js';
import { createHeads } from '../src/render/heads.js';
import { bearingStack } from '../src/engine/bearings.js';
import { oilOracle } from './support/oil-iron.mjs';

// Imported inside each law, not at module scope: a top-level import of a name the
// tree does not export yet reds the whole file instead of the law.
const O = () => import('../src/engine/oil.js');

const B = SPEC.block;
const CR = SPEC.crank;
const RD = SPEC.rod;
const CAM = SPEC.cam;
const STACK = bearingStack(); // the published wall contract: housingWall 0.60
const VAR = SPEC.variants;
const EPS = 1e-4;
const DEG = Math.PI / 180;

const ID = B.crankcaseRadius; // 9.4 the crankcase bore
const OD = B.caseOuterRadius; // 11.6 the casting OD
const WALL = CAM.bearing.housingWall; // 0.60 the thickest-but-one published wall
const MID_R = (ID + OD) / 2; // 10.5 the wall band mid radius
const SHELL_IN = CR.mainRadius + SPEC.oil.mainShell.filmCm; // 2.75: journal + published film
const SHELL_OUT = SPEC.block.mainSeat.boreCm; // 3.45 the seat bore the block machines
const ROD_BORE_IN = CR.pinRadius + 0.05; // 2.45 rod big-end bore over the 2.4 pin
const HEAD = SPEC.head;
const DECK_FACE = B.deckA + HEAD.gasketT; // 24.25 the machined head deck face
const RAIL_OUT = (HEAD.gasketId + HEAD.gasketOd) / 2; // 6.25 the mid of the drawn deck rail
const RAIL_BAND = (DECK_FACE + HEAD.railTopA) / 2; // 25.625 the mid of the drawn rail band

const mats = () => new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshStandardMaterial({ name: String(k) })) });

function posed(root) {
  root.updateMatrixWorld(true, true);
  return root;
}

function blockOf(variant) {
  return posed(createBlock(mats(), variant));
}

/** A drawn part by name, or the law says which one the tree does not draw. */
function partOf(root, name) {
  const o = root.getObjectByName(name);
  assert.ok(o, `the tree draws no part named ${name}`);
  return o;
}

/** Radial band (about local X) of a drawn part's own vertices. */
function radialBand(root, name, centre = [0, 0]) {
  const o = partOf(root, name);
  const p = o.geometry.attributes.position;
  const m = o.matrixWorld;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m);
    const r = Math.hypot(v.y - centre[0], v.z - centre[1]);
    lo = Math.min(lo, r);
    hi = Math.max(hi, r);
  }
  return { lo, hi, x: new THREE.Box3().setFromObject(o) };
}

/** Every drawn cam bearing the heads machine, as `camGroup@station` in the names
 * camGroupNames() publishes: the heads draw `shell-R-intake--27.5-cradle`, the
 * engine calls that group `cam-R-intake`. */
function drawnCamBearings() {
  const out = new Map();
  posed(createHeads(mats(), SPEC.build.variant).group).traverse((o) => {
    if (!o.isMesh) return;
    const m = /^shell-([A-Za-z]+-[A-Za-z]+)-(-?[\d.]+)-(cap|cradle)$/.exec(o.name);
    if (!m) return;
    out.set(`cam-${m[1]}@${m[2]}`, o);
  });
  return out;
}

/** World position of a DOHC cam journal: the published bank frame at station x. */
function camJournalWorld(group, x) {
  const [, bank, valve] = group.split('-');
  const [along, outboard] = camAxisBank(bank, valve);
  const u = polarDir(BANKS[bank].az); // up the bore axis
  const v = polarDir(BANKS[bank].az + BANKS[bank].outSign * 90); // outboard
  return [x, along * u[1] + outboard * v[1], along * u[2] + outboard * v[2]];
}

/** Distance from a point to a line through `origin` with unit direction `dir`. */
function offAxis(p, origin, dir) {
  const a = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
  const d = a[0] * dir[0] + a[1] * dir[1] + a[2] * dir[2];
  return Math.hypot(Math.hypot(a[0] - d * dir[0], a[1] - d * dir[1]), a[2] - d * dir[2]);
}

/** Sample a feed's polyline at 0.25 cm: the points a drill actually passes through. */
function alongFeed(feed, step = 0.25) {
  const pts = feed.path.map((p) => (Array.isArray(p) ? p : [p.x, p.y, p.z]));
  const out = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
    out.push(b.slice());
  }
  return out;
}

/** The OHV published iron route a mid main feed must follow. */
function ohvIron() {
  const H = ohvHousing();
  return {
    H,
    crownZ: -(H.belowCrankCm - H.tunnelWallR), // the machined tunnel crown the cap bar stands on
    legMidY: (H.skirtHalfY + H.skirtInboardY) / 2, // the boot leg's own centre line
    camAxis: [0, 0, -H.belowCrankCm],
  };
}

/** The drawn box of a part, measured live: three 187 draws no getBoundingBox. */
function boxOf(obj) {
  return new THREE.Box3().setFromObject(obj);
}

/** Every point a drilled hole of radius R occupies: the centreline, the surface
 * circle at each station, both end caps and the bend corners - where a real drill
 * most easily breaks out of the iron it was meant to stay inside. */
function tubePoints(path, R, step = 0.1) {
  const pts = [];
  const nrm = (d) => {
    const n = Math.hypot(...d);
    return [d[0] / n, d[1] / n, d[2] / n];
  };
  const add = (p) => pts.push([p[0], p[1], p[2]]);
  const circle = (c, d, t) => {
    const a0 = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = nrm([d[1] * a0[2] - d[2] * a0[1], d[2] * a0[0] - d[0] * a0[2], d[0] * a0[1] - d[1] * a0[0]]);
    const v = nrm([d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]);
    for (let i = 0; i < 12; i++) {
      const th = (i * Math.PI) / 6;
      const ct = Math.cos(th), st = Math.sin(th);
      add([c[0] + R * (ct * u[0] + st * v[0]), c[1] + R * (ct * u[1] + st * v[1]), c[2] + R * (ct * u[2] + st * v[2])]);
    }
    add([c[0] + R * d[0] * t, c[1] + R * d[1] * t, c[2] + R * d[2] * t]);
  };
  for (let i = 0; i + 1 < path.length; i++) {
    const [p0, p1] = [path[i], path[i + 1]];
    const d = nrm([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]);
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    const n = Math.max(2, Math.ceil(len / step));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const c = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t];
      add(c);
      circle(c, d, k === n ? 1 : -1);
    }
  }
  return pts;
}

/** Prove one published bore against the drawn iron, allowing only the names the
 * route itself publishes. Returns the offending `state:name` counts, or null. */
function boreOffenders(oracle, path, R, allow = {}) {
  const seen = new Map();
  for (const p of tubePoints(path, R)) {
    const c = oracle.classify(p);
    const okState = c.state === 'iron' || allow[c.state] === true
      || (Array.isArray(allow[c.state]) && allow[c.state].includes(c.name));
    if (!okState) {
      const key = `${c.state}:${c.name ?? ''}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  return seen.size ? [...seen].map(([k, n]) => `${k} x${n}`) : [];
}

// ---------------------------------------------------------------------------
test('oil: the pump, the pan pickup and the pressure gauge sit in the sump each variant bolts on', async () => {
  const o = await O();
  for (const id of ['dohc', 'ohv']) {
    const net = o.oilNetwork(id);
    const P = panPlanes(id);
    const blk = blockOf(id);
    const pan = boxOf(partOf(blk, 'oil-pan'));

    // the pickup screen hangs in the sump, below the bolt flange, clear of the floor
    const scr = net.pickup.screen;
    assert.ok(scr[2] < P.flangeZ - 0.1 && scr[2] > P.panBottomZ + 0.15,
      `${id}: pickup screen at z ${scr[2].toFixed(4)} is not inside the sump ${P.panBottomZ}..${P.flangeZ}`);
    assert.ok(Math.abs(scr[1]) <= P.wallHalfY, `${id}: pickup screen at y ${scr[1].toFixed(4)} leaves the pan wall ${P.wallHalfY}`);
    assert.ok(scr[0] > pan.min.x + 0.5 && scr[0] < pan.max.x - 0.5,
      `${id}: pickup screen x ${scr[0].toFixed(4)} is outside the drawn pan ${pan.min.x}..${pan.max.x}`);

    // the pump stands OUTSIDE that wall and is joined to the pickup by its stem
    assert.ok(Math.abs(net.pump.body[1]) >= P.wallHalfY + net.pump.r,
      `${id}: the pump body at y ${net.pump.body[1].toFixed(4)} is inside the pan wall ${P.wallHalfY}`);
    assert.deepEqual(net.pump.inlet, net.pickup.stem, `${id}: the pump is not joined to the pickup stem`);

    // the gauge reads at the gallery it pumps into, and every node names a part
    assert.deepEqual(net.gauge.at, [net.galleries[0].x0 + 0.5, net.galleries[0].y, net.galleries[0].z],
      `${id}: the gauge does not read on the main gallery`);
    for (const n of [net.pump, net.pickup, net.gauge, ...net.galleries]) {
      assert.ok(typeof n.part === 'string' && n.part.startsWith('oil-'), `${id}: node ${n.id} draws no oil- part`);
    }
    assert.equal(net.variant, id, `${id}: the network reported variant ${net.variant}`);
  }
});

test('oil: the main gallery is bored in the crankcase wall band and leaves the published housing wall on both sides', async () => {
  const o = await O();
  for (const id of ['dohc', 'ohv']) {
    const net = o.oilNetwork(id);
    const s = o.oilSpec(id);
    const blk = blockOf(id);

    // published derivation, not a typed number
    assert.equal(s.galleryR, (OD - ID) / 2 - WALL, `${id}: gallery radius is not (OD-ID)/2 - housingWall`);
    assert.equal(s.wallMinCm, WALL, `${id}: the oil wall minimum is not the published SPEC.cam.bearing.housingWall`);
    assert.equal(s.galleryMidR, MID_R, `${id}: the gallery does not sit on the wall band mid radius`);
    assert.equal(net.galleries.every((g) => g.r === s.galleryR), true, `${id}: a gallery has another radius`);

    // the carriers the gallery has to underlie are the ones the block draws (issue #47 ask 1,
    // slice 8V: each main is drawn as two halves, and the gallery has to run past both of them)
    const carriers = ['main-bush-fore', 'main-bush-aft']
      .concat(MAIN_CAPS_X.flatMap((c) => [`main-shell-x${c}+`, `main-shell-x${c}-`]))
      .map((n) => boxOf(partOf(blk, n)));
    const reach = Math.max(...carriers.map((b) => Math.max(Math.abs(b.min.x), Math.abs(b.max.x))));

    for (const g of net.galleries) {
      const r = Math.hypot(g.y, g.z);
      assert.ok(Math.abs(r - MID_R) < EPS, `${id}: gallery ${g.id} sits at radius ${r.toFixed(4)}, not ${MID_R}`);
      const inner = r - g.r - ID;
      const outer = OD - (r + g.r);
      assert.ok(inner >= WALL - EPS && outer >= WALL - EPS,
        `${id}: gallery ${g.id} leaves iron ${inner.toFixed(4)} inboard and ${outer.toFixed(4)} outboard, both must be >= ${WALL}`);
      // it runs long enough to reach past every drawn main carrier
      assert.ok(g.x0 <= -reach + EPS && g.x1 >= reach - EPS,
        `${id}: gallery ${g.id} spans ${g.x0}..${g.x1}, too short for the drawn main carriers at x +/-${reach.toFixed(2)}`);
      const bd = boxOf(blk);
      assert.ok(g.x0 >= bd.min.x && g.x1 <= bd.max.x,
        `${id}: gallery ${g.id} runs outside the drawn block ${bd.min.x}..${bd.max.x}`);
    }
    // DOHC bores one gallery straight down the valley; OHV bores one per bank flank
    // at the tunnel crown plane, because that is where its iron is. Slice 8O-a bored
    // the way that fills the second one, so neither stands pending any more (issue #28).
    const pendingG = net.pendingGalleries ?? [];
    assert.equal(net.galleries.length + pendingG.length, id === 'dohc' ? 1 : 2,
      `${id}: ${net.galleries.length} bored main galleries, ${id === 'dohc' ? '1 expected' : '2 expected'}`);
    assert.equal(net.galleries.length, id === 'dohc' ? 1 : 2,
      `${id}: ${net.galleries.length} main gallery is filled by the pump, and ${id === 'ohv' ? 'one bank flank has none beside it' : 'the count moved'}`);
    assert.deepEqual(pendingG.map((g) => g.issue), [],
      `${id}: ${pendingG.map((g) => g.id).join(', ')} stands unbored with no issue named for it`);
    if (id === 'dohc') assert.equal(Math.abs(net.galleries[0].y) < EPS, true, 'the DOHC gallery is not on the engine centre line');
    else for (const g of net.galleries) {
      assert.equal(Math.abs(g.z - ohvIron().crownZ) < EPS, true, `the OHV gallery is not on the tunnel crown plane ${ohvIron().crownZ}`);
      assert.ok(Math.abs(g.y) > ohvIron().H.skirtHalfY, `the fed OHV gallery at y ${g.y} is not on a flank outside the skirt ${ohvIron().H.skirtHalfY}`);
    }
  }
});

test('oil: every main bearing is fed from the gallery and the feed ends on its drawn bearing shell', async () => {
  const o = await O();
  for (const id of ['dohc', 'ohv']) {
    const net = o.oilNetwork(id);
    const blk = blockOf(id);
    const feeds = net.feeds.filter((f) => f.kind === 'main');
    const pending = net.pendingMains ?? [];
    // slice 8Q-a closes the OHV half of this clause: the end walls this casting casts
    // carry both end mains (tmp/v8-8q-web.out, tmp/v8-8q-web2.out), so no main of
    // either build is left standing outside the iron.
    assert.deepEqual(pending.map((p) => p.x), [],
      `${id}: ${pending.map((p) => `x ${p.x}`).join(', ') || 'no main'} is named pending; every main of both builds stands in cast iron`);
    assert.equal(feeds.length, MAIN_CAPS_X.length,
      `${id}: ${feeds.length} main feeds for ${MAIN_CAPS_X.length} mains at ${MAIN_CAPS_X.join(',')}`);

    for (const c of MAIN_CAPS_X) {
      const name = `main-shell-x${c}`;
      // issue #47 ask 1 (slice 8V): the main is drawn as two halves parted at
      // SPEC.block.mainSeat.lineBorePlaneDeg, and a split may not shrink the bearing - both
      // halves have to stand at the published radii, and together they fill the published band.
      const halves = ['+', '-'].map((h) => radialBand(blk, `${name}${h}`));
      for (const [h, b] of [['+', halves[0]], ['-', halves[1]]]) {
        assert.equal(Math.abs(b.hi - SHELL_OUT) < EPS, true, `${name}${h} drawn band reaches ${b.hi.toFixed(4)}, not ${SHELL_OUT}`);
        assert.equal(Math.abs(b.lo - SHELL_IN) < EPS, true, `${name}${h} drawn bore is ${b.lo.toFixed(4)}, not ${SHELL_IN}`);
      }
      const band = {
        x: {
          min: { x: Math.min(...halves.map((b) => b.x.min.x)) },
          max: { x: Math.max(...halves.map((b) => b.x.max.x)) },
        },
      };

      const feed = feeds.find((f) => f.x === c);
      if (!feed) {
        assert.ok(pending.some((p) => p.x === c), `${id}: main bearing ${name} has neither a feed drilling nor a pending clause`);
        continue;
      }
      const last = feed.path.at(-1);
      const r = Math.hypot(last[1], last[2]);
      assert.ok(Math.abs(r - SHELL_OUT) < EPS, `${name}: feed ends at radius ${r.toFixed(4)}, not on the shell at ${SHELL_OUT}`);
      assert.ok(last[0] >= band.x.min.x - EPS && last[0] <= band.x.max.x + EPS,
        `${name}: feed ends at x ${last[0]}, outside the shell band ${band.x.min.x}..${band.x.max.x}`);
      // it starts on a gallery bore
      const first = feed.path[0];
      const g = net.galleries.find((q) => q.id === feed.gallery);
      assert.ok(g, `${name}: feed names gallery ${feed.gallery}, which is not one of the bored galleries`);
      assert.ok(Math.abs(offAxis(first, [0, 0, 0], [1, 0, 0]) - (Math.hypot(g.y, g.z))) < g.r + EPS,
        `${name}: feed does not start on gallery ${g.id}`);
      assert.equal(feed.drillR, o.oilSpec(id).feedDrillR, `${name}: the feed hole radius is not the published drilling`);
    }
  }
});

test('oil: the corridor the OHV mains feed through is carried by cast iron at every station it feeds, and the two end carriers are tied into the wall band', async () => {
  const o = await O();
  const net = o.oilNetwork('ohv');
  const iron = oilOracle('ohv');
  const LEG = SPEC.oil.ohvMainLeg;
  // the corridor is published as one leg list, so a station is a choice about x, not
  // a second route: whatever stations it names have to be carried by the drawn casting
  assert.deepEqual(SPEC.oil.ohvMainStationsX, MAIN_CAPS_X,
    `SPEC.oil.ohvMainStationsX is ${JSON.stringify(SPEC.oil.ohvMainStationsX)}, not the ${MAIN_CAPS_X.length} mains this build casts`);
  const bad = [];
  const readings = [];
  for (const x of SPEC.oil.ohvMainStationsX) {
    const feed = net.feeds.find((f) => f.kind === 'main' && f.x === x);
    assert.ok(feed, `ohv x ${x}: the corridor names this station and no feed is bored along it`);
    const offenders = boreOffenders(iron, feed.path, feed.drillR, feed.allow ?? {});
    readings.push(`x ${x}: ${offenders.length ? offenders.join(', ') : 'clean'}`);
    if (offenders.length) bad.push(`x ${x}: ${offenders.join(', ')}`);
  }
  assert.deepEqual(bad, [],
    `${bad.length} OHV main corridors leave the iron they were drilled in:\n  ${readings.join('\n  ')}`);

  // the tie the row asks for: at each end main, a radial line about the crank axis at
  // the crank plane is continuous iron from the carrier's own outer face out past the
  // crankcase void wall into the drum. Air in that window is a carrier standing in the
  // bay, which is what issue #28 was about.
  const ties = [];
  for (const [x, bossR] of [[MAIN_CAPS_X[0], B.mainBossR], [MAIN_CAPS_X[4], B.aftMainBossR]]) {
    const open = [];
    for (let r = bossR + 0.1 + EPS; r <= B.caseOuterRadius - EPS; r += 0.1) {
      const c = iron.classify([x, r, 0]);
      if (c.state !== 'iron') open.push(`r ${r.toFixed(2)} ${c.state}:${c.name ?? ''}`);
    }
    ties.push(`x ${x}: ${open.length ? `${open.length} open samples, first ${open[0]}` : 'iron all the way from the carrier to the drum face'}`);
    if (open.length) bad.push(`x ${x}: the carrier is not tied into the wall band (${open.length} open samples, first ${open[0]})`);
  }
  assert.deepEqual(bad, [],
    `the OHV end mains are not carried by cast iron:\n  ${readings.join('\n  ')}\n  ${ties.join('\n  ')}`);
  console.log(`oil 8Q corridor: ${readings.join(' | ')}; tie ${ties.join(' | ')}`);
});

// The gate that keeps the map honest. test/support/oil-iron.mjs is a MODEL of the
// casting src/render/block.js draws, and every "this bore is bored in iron" law in this
// file reads the model rather than the tree - so where the two disagree, a green law
// proves nothing. tmp/v8-28q-leg.out read the corridor at x 24.25 through the model and
// found 115 of 252 samples standing in air; src/render/block.js ohvEndWall (:336, :343)
// casts each end as a closed section bored only with the cam tunnel and the main boss,
// and reading THAT two ways (tmp/v8-8q-web.out ray census, tmp/v8-8q-web2.out cap-face
// section) put iron under 222 of them. This law is the pair-check that gap could not
// have left: the same points, the model's answer and the drawing's answer, at every
// station the corridor is published for and across both end-wall windows.
//
// The drawing is read from a solid's own cap face: these solids are x extrusions of a
// section, so the boundary edges of a cap-face triangulation (an edge only one triangle
// uses is the outline or a bored hole) ARE the section, and a 2D parity over them is the
// same reading tmp/v8-8q-web2.out records. A solid this does not describe - a turned
// ring - falls back to a ray started outboard of it, because three.js culls back faces
// and one crossing per wall traversed is what a parity count needs.
test('oil (slice 8Q-a): the iron test/support/oil-iron.mjs maps is the iron src/render/block.js casts, at every point the OHV main corridors stand in', () => {
  const H = ohvHousing();
  const blk = blockOf('ohv');
  const iron = oilOracle('ohv');
  const rounded = (v) => Math.round(v * 1e4) / 1e4;
  const sectionOf = (o) => {
    const geo = o.geometry;
    const pos = geo.attributes.position;
    const n = geo.index ? geo.index.count : pos.count;
    const at = (q) => (geo.index ? geo.index.getX(q) : q);
    // read every vertex in WORLD space: a solid built as a box the mesh is positioned
    // (its geometry centred on the origin) is not the same solid as one its geometry
    // translates, and a section measured off local coordinates lands in the wrong place
    const world = (i) => o.localToWorld(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
    const onFace = (q) => {
      const vx = [at(q), at(q + 1), at(q + 2)].map(world);
      return { vx, flat: Math.max(...vx.map((v) => v.x)) - Math.min(...vx.map((v) => v.x)) <= 1e-4, x: rounded(vx[0].x) };
    };
    const planes = new Map();
    for (let q = 0; q < n; q += 3) { const f = onFace(q); if (f.flat) planes.set(f.x, (planes.get(f.x) ?? 0) + 1); }
    if (planes.size !== 2) return null;
    const face = [...planes].sort((a, b) => b[1] - a[1])[0][0];
    const used = new Map();
    for (let q = 0; q < n; q += 3) {
      const f = onFace(q);
      if (!f.flat || f.x !== face) continue;
      const P = f.vx.map((v) => [rounded(v.y), rounded(v.z)]);
      for (const [a, b] of [[P[0], P[1]], [P[1], P[2]], [P[2], P[0]]]) {
        const k = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]) ? `${a}|${b}` : `${b}|${a}`;
        used.set(k, (used.get(k) ?? 0) + 1);
      }
    }
    const edges = [...used].filter(([, c]) => c === 1)
      .map(([k]) => k.split('|').map((s) => s.split(',').map(Number)));
    return { edges, span: [...planes.keys()].sort((a, b) => a - b) };
  };
  const inSection = (edges, y, z) => {
    let inside = false;
    for (const [a, b] of edges) {
      if (a[1] > z !== b[1] > z) {
        const t = (z - a[1]) / (b[1] - a[1]);
        if (y < a[0] + t * (b[0] - a[0])) inside = !inside;
      }
    }
    return inside;
  };
  // the CASTING: the solids src/render/block.js puts in materials.castIronBlock, which
  // is what the map's iron entries stand for. A pressed bearing shell is deliberately
  // NOT in this comparison - it is a union of machined pieces (src/render/block.js
  // drilledRingX turns two end bands, bores an arc in the middle band and machines
  // three radial cuts), so its internal seams are coincident faces. Measured at
  // 1d5dca4: an x ray into main-shell-x24.25 at r 3.101 returns its outer face plus the
  // seam at x 23.850 and nothing past it on FrontSide, three hits on DoubleSide
  // (tmp/v8-8q-parity2.out); its x planes are 23.4, 23.85, 24.65 and 25.1, so this
  // law's section read finds no single outline for it (tmp/v8-8q-shell.out
  // "planes [23.4,23.85,24.65,25.1] edges null"). That is the method failing, not the
  // iron. The
  // shells are gated as drawn solids by test/block.test.mjs law "every drawn main
  // bearing shell is drilled through at the azimuth its published feed arrives from",
  // which reads the wall band and the opening directly. Rotating hardware and
  // fasteners are not iron to a bore either.
  const IRON_MATERIALS = ['castIronBlock'];
  const solids = [];
  blk.traverse((o) => {
    if (!o.isMesh || !IRON_MATERIALS.includes(o.material.name)) return;
    o.updateWorldMatrix(true, false);
    const s = sectionOf(o);
    const box = new THREE.Box3().setFromObject(o);
    // A section whose y/z outline is narrower than the solid's own box is a rounded
    // solid (RoundedBoxGeometry caps sit inside their stock, issue #87); its section
    // is NOT the extruded outline, so drawn() must raycast it instead.
    let rounded = false;
    if (s && s.edges) {
      const V = s.edges.flat();
      const span = (i) => Math.max(...V.map((v) => v[i])) - Math.min(...V.map((v) => v[i]));
      rounded = span(0) < box.max.y - box.min.y - 0.02 || span(1) < box.max.z - box.min.z - 0.02;
    }
    solids.push({
      name: o.name || o.userData.part, box, mesh: o,
      edges: s ? s.edges : null, x0: s ? s.span[0] : null, x1: s ? s.span[1] : null, rounded,
    });
  });
  const drawn = (p) => {
    const q = new THREE.Vector3(p[0], p[1], p[2]);
    const hits = [];
    for (const s of solids) {
      if (!s.box.containsPoint(q)) continue;
      if (s.edges && !s.rounded) { if (inSection(s.edges, p[1], p[2])) hits.push(s.name); continue; }
      // Issue #87: a worldBox(..., fillet) solid is a RoundedBoxGeometry, and its x-cap
      // boundary is the cap's inset flat - NOT the section the solid extrudes along.
      // Reading the leg as that cap's extrusion placed "no iron" at (11.00, y 4.13,
      // z -8.29), the middle of the leg's own side face. A rounded box is ONE watertight
      // mesh with no internal seams, so the parity raycast - the method this file uses
      // for everything without a clean section - is exact for it.
      const from = s.box.min.x - 1;
      const rc = new THREE.Raycaster(new THREE.Vector3(from, p[1], p[2]), new THREE.Vector3(1, 0, 0), 0, p[0] - from);
      if (rc.intersectObject(s.mesh, true).length % 2 === 1) hits.push(s.name);
    }
    return hits;
  };
  const compare = (p) => {
    const c = iron.classify(p);
    const got = drawn(p);
    const mine = c.state === 'iron'; // the casting's iron: carriers and bores are not this claim
    if (mine === (got.length > 0)) return null;
    return { p, c, got };
  };
  const where = (d) => `(${d.p[0].toFixed(2)}, y ${d.p[1].toFixed(2)}, z ${d.p[2].toFixed(2)}) `
    + `r ${Math.hypot(d.p[1], d.p[2]).toFixed(2)}: map ${d.c.state}:${d.c.name ?? 'air'}, drawn ${d.got.join('+') || 'no iron'}`;
  // One disagreement is already known and named: the 0.20 cm edge fillet src/render/parts.js
  // worldBox machines into every OHV boot leg, which the map's main-neck-* entries do not
  // carry (issue #87, found by this slice). The band is measured, not typed - the published
  // window src/render/block.js hands worldBox, minus that same solid's own machined section
  // read off its cap face. Anything outside that band has no excuse.
  const shellTopZ = -B.mainSeat.castTopCm;
  const legs = [];
  for (const c of MAIN_CAPS_X.slice(1, MAIN_CAPS_X.length - 1)) {
    for (const sgn of [1, -1]) {
      const name = `main-neck-x${c}${sgn > 0 ? '+' : '-'}`;
      const s = solids.find((q) => q.name === name);
      assert.ok(s && s.edges, `the OHV block draws no ${name} boot leg to measure its machined face against`);
      const V = s.edges.flat();
      legs.push({
        name, x0: c - 0.8, x1: c + 0.8,
        cast: [sgn > 0 ? H.skirtInboardY : -H.skirtHalfY, sgn > 0 ? H.skirtHalfY : -H.skirtInboardY, H.skirtCornerZ, shellTopZ],
        machined: [Math.min(...V.map((v) => v[0])), Math.max(...V.map((v) => v[0])), Math.min(...V.map((v) => v[1])), Math.max(...V.map((v) => v[1]))],
      });
    }
  }
  const inBox = (b, y, z) => y >= b[0] - EPS && y <= b[1] + EPS && z >= b[2] - EPS && z <= b[3] + EPS;
  const filletBand = (d) => legs.find((l) => d.p[0] >= l.x0 - EPS && d.p[0] <= l.x1 + EPS
    && inBox(l.cast, d.p[1], d.p[2]) && !inBox(l.machined, d.p[1], d.p[2])
    && (d.c.name ?? '') === l.name);
  const fillets = [];
  // The second known gap is the map's own frame for the cranktrain: test/support/oil-iron.mjs
  // cranktrainParts holds every part that rides the crank axis to its world BOX, so a sample
  // in the corner of that box reads as rotating metal where the round part it stands for is
  // not (issue #88). Measured, not typed: the widest radius the named mesh actually reaches
  // about the crank axis, taken off its own vertices. A box corner over that radius is the
  // map's approximation, and the drawing has real casting there.
  const ct = posed(createCranktrain(mats(), 'ohv').group);
  const rotor = new Map();
  ct.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    o.updateWorldMatrix(true, false);
    const p = o.geometry.attributes.position;
    const W = new THREE.Vector3();
    let rMax = 0;
    for (let i = 0; i < p.count; i++) {
      W.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      rMax = Math.max(rMax, Math.hypot(W.y, W.z));
    }
    rotor.set(o.name, rMax);
  });
  const boxCorner = (d) => {
    if (d.c.state !== 'rotating' || !d.got.length) return false;
    const rMax = rotor.get(d.c.name);
    return rMax !== undefined && Math.hypot(d.p[1], d.p[2]) > rMax + EPS;
  };
  const corners = [];
  // every sample - grid or drilled corridor - has to sit off the machined faces it is
  // read against, or the two methods are compared at the face itself, where either
  // answer is defensible: the map reads a published bore radius, the drawing reads the
  // metal beside it
  const offFaces = (y, z) => {
    const near = (v, t) => Math.abs(Math.abs(v) - Math.abs(t)) < 0.12;
    const r = Math.hypot(y, z), rt = Math.hypot(y, z + H.belowCrankCm);
    return r > 0.3 && ![ID, OD, SHELL_IN, SHELL_OUT, B.mainBossR, B.aftMainBossR].some((t) => near(r, t))
      && !near(rt, H.tunnelBoreR) && !near(y, H.skirtHalfY) && !near(z, H.skirtZ) && !near(z, H.skirtCornerZ);
  };
  const clear = offFaces;
  const bad = [];
  const rows = [];

  // (1) the published corridor, walked to every main this build casts
  const R = SPEC.oil.feedDrillR;
  for (const x of MAIN_CAPS_X) {
    const path = SPEC.oil.ohvMainLeg.map(([y, z]) => [x, y, z]);
    let agree = 0, fillet = 0, onFace = 0, corner = 0;
    const miss = [];
    for (const p of tubePoints(path, R)) {
      if (!offFaces(p[1], p[2])) { onFace++; continue; }
      const d = compare(p);
      if (!d) { agree++; continue; }
      if (filletBand(d)) { fillet++; fillets.push(d); continue; }
      if (boxCorner(d)) { corner++; corners.push(d); continue; }
      miss.push(where(d));
    }
    rows.push(`x ${x}: ${agree} of ${agree + fillet + corner + miss.length} points the drilled corridor occupies agree`
      + `${fillet ? `, ${fillet} in the boot-leg fillet band issue #87 names` : ''}`
      + `${corner ? `, ${corner} in a crank box corner issue #88 names` : ''}`
      + `${onFace ? `, ${onFace} on a machined face` : ''}`);
    if (miss.length) bad.push(`x ${x}: ${miss.length} corridor points disagree for no reason this file can name\n    ${miss.slice(0, 6).join('\n    ')}`);
  }

  // (2) a grid across the two end-wall windows, off the machined faces
  for (const [name, x] of [['fore', MAIN_CAPS_X[0]], ['aft', MAIN_CAPS_X[4]]]) {
    let agree = 0, fillet = 0, corner = 0;
    const miss = [];
    let n = 0;
    for (let y = -OD; y <= OD + EPS; y += 0.5) {
      for (let z = H.skirtZ; z <= OD + EPS; z += 0.5) {
        if (!clear(y, z)) continue;
        n++;
        const d = compare([x, y, z]);
        if (!d) { agree++; continue; }
        if (filletBand(d)) { fillet++; fillets.push(d); continue; }
        if (boxCorner(d)) { corner++; corners.push(d); continue; }
        miss.push(where(d));
      }
    }
    rows.push(`${name} end wall x ${x}: ${agree} of ${n} grid samples agree`
      + `${fillet ? `, ${fillet} in the boot-leg fillet band issue #87 names` : ''}`
      + `${corner ? `, ${corner} in a crank box corner issue #88 names` : ''}`);
    if (miss.length) bad.push(`the ${name} end wall at x ${x}: ${miss.length} grid samples disagree\n    ${miss.slice(0, 6).join('\n    ')}`);
  }
  console.log(`oil 8Q-a map vs drawing: ${rows.join('; ')}`);
  console.log(`  named gaps this pair-check allows, each carried by an issue: ${fillets.length} points in the boot-leg fillet band the map does not model (issue #87), `
    + `${corners.length} in the corner of a crank box wider than the round part it stands for (issue #88)`);
  // Issues #87 and #88 are FIXED map claims, not permanent geography: the fillet band
  // and the box corner are now modelled exactly (filletWorld in test/support/oil-iron.mjs
  // and the swept (x, radius) crank envelope), so an excuse taken here is a regression.
  assert.equal(fillets.length, 0,
    `the map again claims iron in a boot-leg fillet band the drawing machines away (issue #87 regressed): first at ${fillets.map(where)[0]}`);
  assert.equal(corners.length, 0,
    `the map again claims rotating metal in a crank box corner the round part never reaches (issue #88 regressed): first at ${corners.map(where)[0]}`);
  console.log(`  the bands behind them (issue #87): `
    + `${legs.map((l) => `${l.name} cast y ${l.cast[0].toFixed(3)}..${l.cast[1].toFixed(3)} z ${l.cast[2].toFixed(3)}..${l.cast[3].toFixed(3)} machined y ${l.machined[0].toFixed(3)}..${l.machined[1].toFixed(3)} z ${l.machined[2].toFixed(3)}..${l.machined[3].toFixed(3)}`).join('; ')}`);
  assert.deepEqual(bad, [], `the iron test/support/oil-iron.mjs maps is not the iron src/render/block.js casts:\n  ${bad.join('\n  ')}`);
});

// Slice 8Q-b (issue #8 item 5, GATES row A1-G4). The warrant for every number here is
// tmp/8qb-warrant.mjs -> tmp/v8-8qb-warrant.out: each pin is drawn solid to its own OD,
// each pin's iron and the iron of the main journal that feeds it stand together over
// 0.45 cm of x and nowhere else, and each rod eye stands at s +/- SPEC.rod.pinOffCm
// while the published route put every endpoint on the pin axis, in the gap between the
// two rods that share the pin. So the route is published per rod, at its own x, and it
// turns into the pin inside the measured window.
const azGap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

test('oil: every rod bearing is fed through the crank from the main journal its big end rides on', async () => {
  const o = await O();
  for (const id of ['dohc', 'ohv']) {
    const net = o.oilNetwork(id);
    const ct = posed(createCranktrain(mats()).group);
    const feeds = net.feeds.filter((f) => f.kind === 'rod');
    assert.equal(feeds.length, SPEC.cylinders.length,
      `${id}: ${feeds.length} rod feeds for ${SPEC.cylinders.length} rods`);

    for (const cyl of SPEC.cylinders) {
      const s = B.stations[cyl.station];
      const feed = feeds.find((f) => f.cyl === cyl.num);
      assert.ok(feed, `${id}: rod ${cyl.num} at station ${s} has no feed drilling`);
      assert.equal(feed.throughCrank, true, `rod ${cyl.num}: its feed does not run through the crank`);

      const pin = radialBand(ct, `pin-s${s}`);
      const centre = pin.x.getCenter(new THREE.Vector3());
      // the pin's own AXIS stands at the crank throw: a through-crank way is bored
      // in that throw, which is what the rod feed follows
      const off = Math.hypot(centre.y, centre.z);
      assert.ok(Math.abs(off - CR.radius) < EPS, `pin-s${s} axis is at radius ${off.toFixed(4)} off the crank axis, not the ${CR.radius} cm throw`);

      const start = feed.path[0];
      const last = feed.path.at(-1);
      // out of a main journal on the crank axis, at a published main station
      assert.ok(Math.hypot(start[1], start[2]) < EPS, `rod ${cyl.num}: the feed does not start on the crank axis`);
      assert.ok(MAIN_CAPS_X.includes(start[0]), `rod ${cyl.num}: the feed starts at x ${start[0]}, which is not a main station`);
      // the main that carries it is the published one a half cylinder pitch away
      const mainJournal = radialBand(ct, `main-x${start[0]}`);
      assert.ok(Math.abs(start[0] - s) <= B.pitch / 2 + EPS,
        `rod ${cyl.num}: main ${start[0]} stands more than half the ${B.pitch} cm cylinder pitch from its big end at station ${s}`);

      // the drawn rod stands off the pin axis in x by the published pin offset: two
      // rods share one pin, so the bearing this feed fills is NOT on the pin axis
      const eye = radialBand(ct, `rod-cyl${cyl.num}-big`, [centre.y, centre.z]);
      const eyeX = (eye.x.min.x + eye.x.max.x) / 2;
      const rodOff = (cyl.bank === 'R' ? 1 : -1) * SPEC.rod.pinOffCm;
      assert.ok(Math.abs(eyeX - (s + rodOff)) < EPS,
        `rod ${cyl.num} (${cyl.bank} bank): its drawn big end is centred at x ${eyeX.toFixed(4)}, not the published s ${s} +/- SPEC.rod.pinOffCm ${rodOff}`);
      assert.equal(feed.x, s + rodOff,
        `rod ${cyl.num}: its feed names x ${feed.x}, not the ${s + rodOff} its own rod eye stands at - a route that ends between the two rods feeds neither`);

      // the window this passage has to turn through: where the pin's x band meets its
      // main journal's x band. Nowhere else do both parts carry metal (warrant probe 3).
      const w0 = Math.max(pin.x.min.x, mainJournal.x.min.x);
      const w1 = Math.min(pin.x.max.x, mainJournal.x.max.x);
      assert.ok(w1 > w0 && w1 - w0 <= 1,
        `rod ${cyl.num}: pin x ${pin.x.min.x.toFixed(2)}..${pin.x.max.x.toFixed(2)} and main-x${start[0]} x ${mainJournal.x.min.x.toFixed(2)}..${mainJournal.x.max.x.toFixed(2)} do not leave a window under 1 cm wide to bore the turn in`);

      // and the published route has to name a point in that window, standing at the
      // wall of the bore it turns into: at SPEC.oil.crankThrow.pinBoreR about the pin axis
      const boreR = SPEC.oil.crankThrow.pinBoreR;
      const turn = feed.path.find((p) => p[0] >= w0 - EPS && p[0] <= w1 + EPS
        && Math.abs(Math.hypot(p[1] - centre.y, p[2] - centre.z) - boreR) < EPS);
      assert.ok(turn, `rod ${cyl.num}: no point of its route stands in the ${w0.toFixed(3)}..${w1.toFixed(3)} window at the ${boreR} cm pin bore - the way out of the main journal and into the pin is not published`);

      // the published way is four machined features and each one is either along an
      // axis or radial about it: a leg that is neither is a bend no single boring
      // makes. The gallery way and the pin bore run along their own axes - both axes
      // are parallel to X - so those legs move in nothing else; the branch drilling
      // and the exit drilling are radial, so they stand at one x.
      const legs = feed.path.slice(1).map((p, i) => p.map((v, k) => v - feed.path[i][k]));
      const FEATURES = [
        'gallery way along the crank axis',
        'branch drilling radial about the crank axis',
        'pin bore along the pin axis',
        'exit drilling radial about the pin axis',
      ];
      assert.equal(legs.length, FEATURES.length,
        `rod ${cyl.num}: its route is ${legs.length} legs, not the ${FEATURES.length} features (${FEATURES.join(', ')})`);
      legs.forEach((l, i) => {
        const ok = i % 2 === 0
          ? Math.abs(l[1]) < EPS && Math.abs(l[2]) < EPS
          : Math.abs(l[0]) < EPS;
        assert.ok(ok, `rod ${cyl.num}: its ${FEATURES[i]} is not one: its leg moves x ${l[0].toFixed(4)}, y ${l[1].toFixed(4)}, z ${l[2].toFixed(4)} cm`);
      });

      // and the exit drilling leaves the pin bore along the line of centres, so its own
      // direction and the point it lands on read the same azimuth about the pin axis.
      // A leg that walks in at any other azimuth opens a hole the feed does not run in.
      const prev = feed.path.at(-2);
      const legAz = Math.atan2(last[2] - prev[2], last[1] - prev[1]) * 180 / Math.PI;
      const endAz = Math.atan2(last[2] - centre.z, last[1] - centre.y) * 180 / Math.PI;
      assert.ok(azGap(legAz, endAz) < EPS,
        `rod ${cyl.num}: its exit leg walks in at ${legAz.toFixed(4)} deg while its endpoint stands at ${endAz.toFixed(4)} deg about the pin axis - a drilling bored along one line and landing on another is not the same hole`);
      const inAz = Math.atan2(-centre.z, -centre.y) * 180 / Math.PI;
      assert.ok(azGap(endAz, inAz) < EPS,
        `rod ${cyl.num}: its exit stands ${azGap(endAz, inAz).toFixed(4)} deg off the line of centres at ${inAz.toFixed(4)} deg, so the drilling does not face the main journal it is fed from`);

      // and it ends in the rod bore, in the film over the pin, at its own x
      const d = Math.hypot(last[1] - centre.y, last[2] - centre.z);
      assert.ok(d >= CR.pinRadius - EPS && d <= ROD_BORE_IN + EPS,
        `rod ${cyl.num}: the feed ends ${d.toFixed(4)} from the pin axis, outside the ${CR.pinRadius}..${ROD_BORE_IN} bore`);
      assert.ok(last[0] >= eye.x.min.x - EPS && last[0] <= eye.x.max.x + EPS,
        `rod ${cyl.num}: the feed ends at x ${last[0]}, outside its own rod eye (${eye.x.min.x.toFixed(2)}..${eye.x.max.x.toFixed(2)})`);
      // the whole drill stays inside the crank's own radial footprint: a through-
      // crank way is bored in the throw, it may not reach past the throw it feeds
      const far = Math.max(...feed.path.map((p) => Math.hypot(p[1], p[2])));
      assert.ok(far <= CR.radius + EPS,
        `rod ${cyl.num}: the through-crank drill runs ${far.toFixed(4)} from the crank axis, past the ${CR.radius} cm throw it is bored in`);
      // the drawn rod big-end bore is the film this feed fills, about its own pin axis
      assert.ok(Math.abs(eye.lo - ROD_BORE_IN) < EPS, `rod-cyl${cyl.num}-big drawn bore ${eye.lo} is not ${ROD_BORE_IN}`);
    }
  }
});

// The crank's internal way is a published machining claim before it is a drawn one:
// each number has to leave the wall the part is machined in, and the two rods sharing a
// pin have to fit in the gap the webs leave.
test('oil: the crank throw way the rod feeds are bored in is published with walls that machine', async () => {
  assert.ok(SPEC.oil.crankThrow, 'SPEC.oil.crankThrow is not published: the crank internal way the rod feeds run in has no numbers of its own');
  const T = SPEC.oil.crankThrow;
  assert.equal(T.pinBoreR > 0 && T.pinBoreR < CR.pinRadius, true,
    `SPEC.oil.crankThrow.pinBoreR ${T.pinBoreR} is not a bore inside the ${CR.pinRadius} cm pin`);
  assert.ok(CR.pinRadius - T.pinBoreR >= SPEC.oil.mainShell.wallCm,
    `a ${T.pinBoreR} bore in a ${CR.pinRadius} pin leaves ${CR.pinRadius - T.pinBoreR} cm of wall, under the ${SPEC.oil.mainShell.wallCm} cm this repo machines a bearing wall at`);
  assert.equal(T.galleryR, SPEC.oil.galleryR,
    `the crank's own gallery is ${T.galleryR} while the gallery it is fed from is ${SPEC.oil.galleryR}: one way, one radius`);
  // the two internal voids may not merely touch: the pin bore's near wall has to stand
  // outside the main journal's turned OD, or the way between them is one tangent line
  // rather than a drilled passage (the reading recorded on #8), and the gap it leaves
  // has to be narrower than the drilling that bridges it
  const gap = CR.radius - T.pinBoreR - CR.mainRadius;
  assert.ok(gap > 0, `the ${T.pinBoreR} pin bore reaches ${CR.radius - T.pinBoreR} from the axis, inside the ${CR.mainRadius} main journal OD: the two bores would touch along a line, not open into one another`);
  assert.ok(gap < T.galleryR, `the ${gap.toFixed(4)} cm of wall between the journal OD and the pin bore is wider than the ${T.galleryR} cm drilling that has to bridge it in one straight boring`);
  // the two rod eyes on one pin, each 1.3 cm wide and stood off by pinOffCm, have to
  // stand in the rod gap the webs leave: SPEC.crank.webIn either side of the pin centre
  const reach = SPEC.rod.pinOffCm + 0.65; // the drawn eye half width this slice machines at
  assert.ok(reach <= CR.webIn, `a rod eye reaches ${reach} cm from the pin centre, past the ${CR.webIn} cm rod gap the webs leave`);
  assert.ok(SPEC.rod.pinOffCm > 0, `SPEC.rod.pinOffCm ${SPEC.rod.pinOffCm} does not name the offset the drawn rods stand at`);
});

test('oil: every DOHC cam bearing - 4 camshafts x 7 journals - is fed from a gallery to its line bore', async () => {
  const o = await O();
  const net = o.oilNetwork('dohc');
  const drawn = drawnCamBearings();
  const groups = camGroupNames('dohc');
  assert.equal(groups.length, 4, `DOHC draws ${groups.length} cam groups: ${groups.join(',')}`);
  const want = groups.flatMap((g) => CAM.bearings.map((x) => `${g}@${x}`));
  assert.equal(want.length, 28, 'the DOHC cam bearing census is not 4 x 7');
  for (const key of want) assert.ok(drawn.has(key), `the heads draw no cam bearing shell for ${key}`);

  const feeds = net.feeds.filter((f) => f.kind === 'cam');
  assert.equal(feeds.length, want.length, `DOHC has ${feeds.length} cam feeds for ${want.length} cam bearings`);
  for (const key of want) {
    const [group, xStr] = key.split('@');
    const x = Number(xStr);
    const feed = feeds.find((f) => f.group === group && f.x === x);
    assert.ok(feed, `cam bearing ${key} has no feed drilling`);
    const last = feed.path.at(-1);
    const axis = camJournalWorld(group, x);
    const dir = [1, 0, 0];
    const off = offAxis(last, axis, dir);
    assert.ok(Math.abs(off - CAM.bearingR) < EPS,
      `cam bearing ${key}: the feed ends ${off.toFixed(4)} from the cam axis, not at the line bore ${CAM.bearingR}`);
    assert.ok(Math.abs(last[0] - x) <= CAM.bearingHalf + EPS,
      `cam bearing ${key}: the feed arrives at x ${last[0]}, outside the ${CAM.bearingHalf} cm bearing width`);
    assert.equal(feed.gallery.startsWith('oil-gallery'), true, `cam feed ${feed.id} is not bored from a published gallery`);
    assert.ok(net.galleries.concat(net.camGalleries).some((g) => g.id === feed.gallery),
      `cam feed ${feed.id} names ${feed.gallery}, which is not a bored gallery`);
  }
  assert.equal(net.camGalleries.length, groups.length,
    `DOHC runs ${net.camGalleries.length} cam galleries for ${groups.length} camshafts`);
  for (const g of net.camGalleries) assert.ok(want.some((k) => k.startsWith(`${g.group}@`)), `cam gallery ${g.id} belongs to no drawn camshaft`);

  // Every rail gallery sits on the drawn rail it fills: the mid of the band the head
  // machines at SPEC.head.railTopA, at the mid of the gasket rail offset.
  for (const g of net.camGalleries) {
    const [, O] = camAxisBank(g.bank, g.valve);
    assert.ok(Math.abs(g.along - RAIL_BAND) < EPS, `cam gallery ${g.id} runs at along ${g.along}, not the drawn rail band mid ${RAIL_BAND}`);
    assert.ok(Math.abs(Math.abs(g.out) - RAIL_OUT) < EPS, `cam gallery ${g.id} runs at out ${g.out}, not the drawn deck rail mid ${RAIL_OUT}`);
    assert.equal(Math.sign(g.out), Math.sign(O), `cam gallery ${g.id} is not on the flank its camshaft stands on`);
    assert.ok(Math.abs(g.x0 + 27.5) < EPS && Math.abs(g.x1 - 27.5) < EPS, `cam gallery ${g.id} spans ${g.x0}..${g.x1}, not the drawn rail ${-27.5}..${27.5}`);
    const feed = feeds.find((f) => f.gallery === g.id);
    if (feed) {
      const [fx, fy, fz] = feed.path[0];
      const q = { x: fx, a: fy * bankUp(g.bank)[1] + fz * bankUp(g.bank)[2], o: fy * bankOut(g.bank)[1] + fz * bankOut(g.bank)[2] };
      assert.ok(Math.abs(q.a - RAIL_BAND) < EPS && Math.abs(Math.abs(q.o) - RAIL_OUT) < EPS,
        `cam feed ${feed.id} starts at bank (${q.a.toFixed(3)},${q.o.toFixed(3)}), not on its rail gallery ${g.id}`);
    }
  }

  // The two inboard rails have no block-side route at all: no wall-band arc reaches an
  // inboard flank without plowing a press-fit liner (tmp/8d-linkdir.out), so they are
  // filled through the head's chimney iron, fore and aft, bored at the machined rail
  // plane (tmp/8d-bridge.out, tmp/8d-cross.out).
  const bridges = net.bridges ?? [];
  assert.equal(bridges.length, 4, `DOHC runs ${bridges.length} head chimney crossings; the drawn iron needs 2 inboard rails x fore/aft`);
  for (const b of bridges) {
    const fed = net.camGalleries.find((g) => g.id === b.gallery);
    const src = net.camGalleries.find((g) => g.id === b.from);
    assert.ok(fed, `bridge ${b.id} feeds ${b.gallery}, which is no cam gallery`);
    assert.ok(src, `bridge ${b.id} drinks from ${b.from}, which is no cam gallery`);
    assert.equal(fed.bank, src.bank, `bridge ${b.id} crosses from bank ${src.bank} to ${fed.bank}`);
    assert.notEqual(Math.sign(fed.out), Math.sign(src.out), `bridge ${b.id} does not cross the head from its outboard to its inboard rail`);
    assert.ok(Math.abs(b.along - HEAD.railTopA) < EPS, `bridge ${b.id} is bored at along ${b.along}, not the machined rail plane ${HEAD.railTopA}`);
    assert.ok(Math.abs(b.x) >= 22 - EPS, `bridge ${b.id} stands at x ${b.x}, where a cylinder bore is (tmp/8d-cross.out)`);
    assert.equal(b.valve, fed.valve, `bridge ${b.id} feeds ${fed.valve} but is filed under ${b.valve}`);
    assert.equal(bridges.filter((k) => k.gallery === b.gallery).length, 2, `cam gallery ${b.gallery} is crossed at ${bridges.filter((k) => k.gallery === b.gallery).length} stations, not fore and aft`);
  }
  // each rail is filled by exactly one kind of route: a block leg on the outboard flank
  const fillers = (net.links ?? []).concat(bridges);
  assert.equal((net.links ?? []).length, 8, `DOHC runs ${net.links?.length ?? 0} block->head legs; the drawn iron allows 8 outboard columns and no inboard one`);
  for (const g of net.camGalleries) {
    const feeders = fillers.filter((l) => l.gallery === g.id);
    assert.equal(feeders.length > 0, true, `cam gallery ${g.id} has no filling route from the pump`);
    // the flank the block's wall band can reach is the one bankOut points at, i.e.
    // bank-frame out > 0; the inboard flank stands in the arc the bore tunnels block
    const outboard = Math.sign(g.out) === 1;
    const kinds = [...new Set(feeders.map((l) => l.kind))];
    const allowed = outboard ? ['link'] : ['bridge'];
    assert.deepEqual(kinds, allowed, `cam gallery ${g.id} (${outboard ? 'outboard' : 'inboard'}) is filled by ${kinds.join(',')} where the drawn iron allows only ${allowed.join(',')}`);
  }
});

test('oil: the OHV cam is fed at all 5 tunnel bushings and every feed pierces the published tunnel wall', async () => {
  const o = await O();
  const net = o.oilNetwork('ohv');
  const G = ohvBearings();
  const H = ohvIron().H;
  const blk = blockOf('ohv');
  const feeds = net.feeds.filter((f) => f.kind === 'cam');
  assert.equal(feeds.length, G.stations.length, `OHV has ${feeds.length} cam feeds for ${G.stations.length} tunnel bushings`);

  G.stations.forEach((x, i) => {
    const name = `cam-bushing-${i + 1}`;
    const band = radialBand(blk, name, [0, -H.belowCrankCm]);
    assert.ok(Math.abs(band.hi - G.boreR) < EPS && Math.abs(band.lo - G.shellIdR) < EPS,
      `${name} drawn band ${band.lo}..${band.hi} is not the published ${G.shellIdR}..${G.boreR}`);
    const feed = feeds.find((f) => f.x === x);
    assert.ok(feed, `OHV cam bearing at x ${x} (${name}) has no feed drilling`);
    const last = feed.path.at(-1);
    const off = offAxis(last, ohvIron().camAxis, [1, 0, 0]);
    assert.ok(Math.abs(off - G.boreR) < EPS, `${name}: feed ends at radius ${off.toFixed(4)}, not the bushing bore ${G.boreR}`);
    // the way in goes through the cast tunnel wall: 3.4..4.0 about the cam axis
    const wallPts = alongFeed(feed).filter((p) => offAxis(p, ohvIron().camAxis, [1, 0, 0]) <= H.tunnelWallR + EPS
      && offAxis(p, ohvIron().camAxis, [1, 0, 0]) >= H.tunnelBoreR - EPS);
    assert.ok(wallPts.length > 0, `${name}: its feed never crosses the machined tunnel wall ${H.tunnelBoreR}..${H.tunnelWallR}`);
    assert.ok(Math.abs(offAxis(feed.path[0], ohvIron().camAxis, [1, 0, 0]) - H.tunnelWallR) > STACK.castWall - EPS,
      `${name}: its feed starts inside the tunnel wall instead of in the iron beside it`);
  });
});

test('oil: every published bore is bored in iron and touches nothing it names wrongly - never the crankcase bore, a cylinder bore, a press-fit liner, the pan sump or the cam lobe air', async () => {
  const o = await O();
  const maxSweep = Math.max(...crankSwings().map((s) => s[1]));
  assert.ok(maxSweep < ID - WALL, `the swings ${maxSweep} would plow the gallery the wall band leaves no room for`);
  for (const id of ['dohc', 'ohv']) {
    const net = o.oilNetwork(id);
    const oracle = oilOracle(id);
    const bores = [net.supply, ...net.galleries, ...(net.camGalleries ?? []), ...(net.headGalleries ?? []),
      ...(net.links ?? []), ...(net.bridges ?? []), ...net.feeds].filter(Boolean);
    assert.equal(bores.length > 10, true, `${id}: ${bores.length} published bores is not a network`);
    const bad = [];
    for (const b of bores) {
      assert.ok(Array.isArray(b.path) && b.path.length > 1, `${b.id}: a published bore with no drilling path`);
      assert.equal(typeof b.drillR, 'number', `${b.id}: a published bore with no drilling radius`);
      // An allow list names the part a route ends in, or the oil space it fills. A
      // void, open air, a cylinder bore, a press-fit liner or the pan sump is never
      // on one, because no drilling may be bored through them.
      const allow = b.allow ?? {};
      for (const state of ['void', 'air'])
        assert.equal(state in allow, false, `${b.id}: its allow list names ${state}, which no bore may run through`);
      assert.equal((allow.solid ?? []).some((n) => n.startsWith('liner-cyl')), false, `${b.id}: its allow list names a press-fit liner`);
      assert.equal((allow.oil ?? []).some((n) => n === 'oil-pan'), false, `${b.id}: its allow list names the pan sump`);
      // only a through-crank rod way may run in the crank's own metal, and only inside
      // the radial footprint of the throw it feeds
      if ('rotating' in allow) {
        assert.equal(b.kind, 'rod', `${b.id}: a ${b.kind} bore names the crank's own metal in its allow list`);
        const far = Math.max(...b.path.map((p) => Math.hypot(p[1], p[2])));
        assert.ok(far <= CR.radius + EPS, `${b.id}: its rotating allowance reaches ${far.toFixed(4)}, past the ${CR.radius} cm throw`);
      }
      const offenders = boreOffenders(oracle, b.path, b.drillR, allow);
      if (offenders.length) bad.push(`${b.id} (R ${b.drillR}): ${offenders.join(', ')}`);
    }
    assert.deepEqual(bad, [], `${id}: ${bad.length} published bores leave the iron they were drilled in:\n  ${bad.join('\n  ')}`);
  }
});

test('oil: the network is connected from the pump and no bearing in either variant is orphaned', async () => {
  const o = await O();
  for (const id of ['dohc', 'ohv']) {
    const net = o.oilNetwork(id);
    const seen = new Set(['oil-pump']);
    const ways = [net.supply, ...net.galleries, ...(net.camGalleries ?? []), ...(net.headGalleries ?? []),
      ...(net.links ?? []), ...(net.bridges ?? []), ...net.feeds].filter(Boolean);
    let grew = true;
    while (grew) {
      grew = false;
      for (const w of ways) {
        const src = w.from ?? w.gallery;
        if (seen.has(src) && !seen.has(w.id)) { seen.add(w.id); grew = true; }
      }
    }
    const orphan = ways.filter((w) => !seen.has(w.id));
    assert.deepEqual(orphan.map((w) => `${w.kind ?? 'way'} ${w.id} <- ${w.from ?? w.gallery}`), [],
      `${id}: ${orphan.length} bored ways have no path back to the pump`);
    const galleries = net.galleries.concat(net.camGalleries ?? [], net.headGalleries ?? []);
    assert.deepEqual(galleries.filter((g) => !seen.has(g.id)).map((g) => g.id), [], `${id}: a gallery is not filled by the pump`);

    // every bearing the published positions name is fed exactly once. A follower bore
    // is a bearing station too: the OHV lifter bores are machined in the block's own
    // iron, and slice 8O-a opens a drilling inside each of them (issue #75). Slice 8O-d
    // adds the last class: the twenty rocker-shaft bearing lands this head machines.
    const keys = new Set();
    for (const c of MAIN_CAPS_X) keys.add(`main@${c}`);
    for (const cyl of SPEC.cylinders) keys.add(`rod@${cyl.num}`);
    if (id === 'dohc') for (const g of camGroupNames(id)) for (const x of CAM.bearings) keys.add(`cam@${g}@${x}`);
    else {
      for (const x of ohvBearings().stations) keys.add(`cam@${x}`);
      for (const [bank, b] of Object.entries(ohvLifterGallery().banks)) for (const r of b.bores) keys.add(`lifter@${bank}@${r.name}`);
      for (const s of ohvRockerLayout().shafts) for (const jx of s.journals) keys.add(`shaft@${s.bank}@${s.valve}@${jx}`);
    }
    const bearingFeeds = net.feeds.filter((f) => ['main', 'rod', 'cam', 'lifter', 'shaft'].includes(f.kind));
    assert.equal(net.feeds.length, bearingFeeds.length, `${id}: a feed drilling feeds no bearing the published positions name`);
    const fed = bearingFeeds.map((f) => (f.kind === 'main' ? `main@${f.x}` : f.kind === 'rod' ? `rod@${f.cyl}`
      : f.kind === 'lifter' ? `lifter@${f.bank}@${f.bore}`
        : f.kind === 'shaft' ? `shaft@${f.bank}@${f.valve}@${f.x}`
          : (f.group ? `cam@${f.group}@${f.x}` : `cam@${f.x}`)));
    assert.equal(new Set(fed).size, fed.length, `${id}: a bearing is fed more than once`);
    const pendingMain = (net.pendingMains ?? []).map((p) => `main@${p.x}`);
    const wanted = [...keys].filter((k) => !pendingMain.includes(k)).sort();
    assert.deepEqual(wanted, [...new Set(fed)].sort(),
      `${id}: the fed bearings are not the ${wanted.length} bearings its published positions name (pending: ${pendingMain.join(',') || 'none'})`);
    assert.equal(o.provenance(id, fed[0]).at(0).id, 'oil-pump', `${id}: a feed does not trace back to the pump`);
  }
});

test('oil: every oil count is generated from the published position lists and matches the drawn hardware', async () => {
  const o = await O();
  for (const id of ['dohc', 'ohv']) {
    const net = o.oilNetwork(id);
    const cams = id === 'dohc' ? camGroupNames(id).length * CAM.bearings.length : ohvBearings().stations.length;
    const want = { mains: MAIN_CAPS_X.length, rods: SPEC.cylinders.length, cams };
    // the OHV build carries two more bearing station classes: the follower bores, and
    // the bearing lands the four rocker-shaft lines are machined into (slice 8O-d)
    if (id === 'ohv') {
      want.lifters = Object.values(ohvLifterGallery().banks).reduce((n, b) => n + b.bores.length, 0);
      want.shafts = ohvRockerLayout().shafts.reduce((n, s) => n + s.journals.length, 0);
    }
    assert.deepEqual(net.counts, want, `${id}: counts ${JSON.stringify(net.counts)} are not the generated ${JSON.stringify(want)}`);
    assert.deepEqual(SPEC.oil.counts[id], want, `${id}: SPEC.oil.counts.${id} is not generated from the position lists`);
    // a bearing is either fed or named pending; there is no third state
    const pending = (net.pendingMains ?? []).length;
    const extra = Object.entries(want).filter(([k]) => !['mains', 'rods', 'cams'].includes(k));
    assert.equal(net.feeds.length, Object.values(want).reduce((n, v) => n + v, 0) - pending,
      `${id}: ${net.feeds.length} feed drillings for ${want.mains} mains + ${want.rods} rods + ${want.cams} cams`
      + extra.map(([k, v]) => ` + ${v} ${k}`).join('') + ` less ${pending} named pending`);
  }
  // the numbers the row quotes are the drawn ones, measured live
  const drawn = drawnCamBearings();
  assert.equal(drawn.size, 28, `the heads draw ${drawn.size} cam bearings, not 28`);
  for (const id of ['dohc', 'ohv']) {
    const blk = blockOf(id);
    assert.equal(MAIN_CAPS_X.filter((c) => blk.getObjectByName(`main-shell-x${c}+`) && blk.getObjectByName(`main-shell-x${c}-`)).length, 5,
      `${id}: fewer than 5 mains are drawn as the two line-bored halves issue #47 ask 1 requires`);
    assert.equal(blockOf('ohv').children.filter((o) => /^cam-bushing-\d+$/.test(o.name)).length, ohvBearings().stations.length,
      'the OHV block draws a different number of tunnel bushings than ohvBearings() publishes');
  }
});

test('oil: the OHV block is bored with an inboard crown gallery and the way that supplies it stays on the wall band and over the crown', async () => {
  const o = await O();
  const net = o.oilNetwork('ohv');
  const out = net.galleries.find((g) => g.id === 'oil-gallery-main-out');
  assert.equal(net.pendingGalleries.length, 0,
    `issue #28 no longer holds an OHV crown gallery pending, yet ${net.pendingGalleries.map((p) => p.id).join(', ')} is still unbored`);
  const inn = net.galleries.find((g) => g.id === 'oil-gallery-main-in');
  assert.ok(inn, 'the OHV network publishes no inboard crown gallery for the flank that has no gallery beside it');
  assert.deepEqual([inn.y, inn.z, inn.r, inn.x0, inn.x1], [-out.y, out.z, out.r, out.x0, out.x1],
    `the inboard gallery ${JSON.stringify([inn.y, inn.z, inn.r, inn.x0, inn.x1])} is not its twin mirrored across the block's own centre plane`);
  const link = net.links.find((l) => l.id === 'oil-link-ohv-crown');
  assert.ok(link, 'nothing supplies the inboard crown gallery: no way is bored to it');
  assert.equal(link.from, out.id, `the inboard supply way starts at ${link.from}, not at the gallery the pump already fills`);
  assert.equal(inn.from, link.id, `the inboard gallery is claimed from ${inn.from}, not from the way bored to it`);
  assert.equal(link.drillR, SPEC.oil.pumpDrillR, `the inboard supply way is bored at ${link.drillR}, not at the published pump discharge radius`);
  const rad = link.path.map((p) => Math.hypot(p[1], p[2]));
  assert.deepEqual(rad.filter((r) => Math.abs(r - SPEC.oil.galleryMidR) > EPS), [],
    `the inboard supply way leaves the ${SPEC.oil.galleryMidR} cm wall band mid radius it is bored in (${rad.map((r) => r.toFixed(3)).join(', ')})`);
  // the only iron between the flanks at this plane runs OVER the crown, never under
  // the skirt: the skirt flank is the machined cam tunnel (tmp/8o-inboard.out)
  const zs = link.path.map((p) => p[2]);
  // the crown is reached to within one bored leg of the published arc step
  const crownZ = SPEC.oil.galleryMidR * Math.cos((SPEC.oil.crownLinkStepDeg * Math.PI) / 180);
  assert.ok(Math.max(...zs) >= crownZ - EPS,
    `the inboard supply way never reaches the crown of the wall band (its highest point is z ${Math.max(...zs).toFixed(3)}, one ${SPEC.oil.crownLinkStepDeg} degree leg short of ${SPEC.oil.galleryMidR})`);
  assert.ok(Math.min(...zs) >= out.z - EPS,
    `the inboard supply way dips to z ${Math.min(...zs).toFixed(3)}, past the ${out.z.toFixed(3)} crown plane into the machined cam tunnel flank`);
  assert.equal(SPEC.oil.pending.ohvInboardGallery ?? null, null, 'SPEC.oil still names the inboard crown gallery as an open clause');
  assert.equal(o.provenance('ohv', inn.id).at(0).id, 'oil-pump', 'the inboard crown gallery does not trace back to the pump');
});

test('oil: the OHV lifter gallery is fed - one bored way opens inside every cluster rib that machines its follower bores', async () => {
  const o = await O();
  const net = o.oilNetwork('ohv');
  const L = await import('../src/engine/layout.js');
  // slice 8C-3a cast the gallery ribs, slice 8C-3b drew the followers they bore;
  // slice 8O-a bores the way that fills them (issue #75, row A1-G4)
  const GAL = L.ohvLifterGallery();
  assert.equal(SPEC.variants.ohv.drawn, true, 'the oil laws read the OHV lifter gallery as cast iron and its followers as drawn: the switch has to say so');
  const bores = Object.entries(GAL.banks).flatMap(([bank, b]) => b.bores.map((r) => ({ bank, ...r })));
  assert.equal(bores.length, L.followers('ohv').lifters,
    'the oil clause names a lifter gallery the block does not machine bores for');
  const feeds = net.feeds.filter((f) => f.kind === 'lifter');
  assert.equal(net.lifterGallery.pending, null, 'a lifter gallery still names a pending clause while its feed ways are published');
  assert.deepEqual(net.lifterGallery.fedBy, net.galleries.map((g) => g.id),
    `the lifter gallery names ${JSON.stringify(net.lifterGallery.fedBy)} beside it, not the ${net.galleries.length} crown galleries this build bores`);
  assert.equal(feeds.length, bores.length, `the OHV network bores ${feeds.length} lifter ways for the ${bores.length} follower bores its ribs machine`);
  assert.deepEqual(feeds.map((f) => f.id).sort(), bores.map((b) => `oil-feed-${b.name}`).sort(),
    'a lifter way is not named after the follower bore it opens inside');
  const F = SPEC.oil.lifterFeed;
  assert.equal(F.standOffCm, SPEC.oil.feedDrillR / 2,
    `the lifter way stands ${F.standOffCm} cm off its bore wall, not half the ${SPEC.oil.feedDrillR} cm drilling it is bored at (the 8M-d tipFoot convention)`);
  const frame = (bank, p) => {
    const u = bankUp(bank), v = bankOut(bank);
    return { a: p[1] * u[1] + p[2] * u[2], o: p[1] * v[1] + p[2] * v[2] };
  };
  const flank = (bank) => net.galleries.find((g) => Math.sign(g.y) === Math.sign(bankOut(bank)[1]));
  const bad = [];
  for (const b of bores) {
    const f = feeds.find((x) => x.bore === b.name);
    if (!f) { bad.push(`${b.name}: no bored way names this follower bore`); continue; }
    const g = GAL.banks[b.bank];
    const near = flank(b.bank);
    if (!near) bad.push(`${b.name}: the ${b.bank} bank's flank has no crown gallery beside its rib`);
    else if (f.from !== near.id) bad.push(`${f.id}: fed from ${f.from}, not from the crown gallery on its own flank (${near.id})`);
    if (f.bank !== b.bank) bad.push(`${f.id}: names bank ${f.bank} for a bore on bank ${b.bank}`);
    if (f.x !== b.x) bad.push(`${f.id}: is bored at x ${f.x} for a follower bore at x ${b.x}`);
    if (f.drillR !== SPEC.oil.feedDrillR) bad.push(`${f.id}: bored at ${f.drillR}, not the published ${SPEC.oil.feedDrillR} cm feed drilling`);
    const start = frame(b.bank, f.path[0]);
    if (near && (Math.hypot(start.a - frame(b.bank, [b.x, near.y, near.z]).a, start.o - frame(b.bank, [b.x, near.y, near.z]).o) > EPS))
      bad.push(`${f.id}: does not start on the axis of the crown gallery it is fed from`);
    const end = frame(b.bank, f.path.at(-1));
    const mouth = g.axisAlong + g.guideFrom, top = g.axisAlong + g.guideTo;
    if (end.a < mouth - EPS || end.a > top + EPS)
      bad.push(`${f.id}: opens at along ${end.a.toFixed(4)}, outside the ${b.name} mouth window ${mouth.toFixed(4)}..${top.toFixed(4)} its rib machines`);
    const wall = g.axisOut + GAL.boreRadius;
    if (Math.abs(end.o - (wall + F.standOffCm)) > EPS)
      bad.push(`${f.id}: its terminal sits ${end.o.toFixed(4)} out, not ${F.standOffCm} off the ${wall.toFixed(4)} follower bore wall`);
    if (SPEC.oil.feedDrillR - F.standOffCm <= 0) bad.push(`${f.id}: a ${SPEC.oil.feedDrillR} cm drilling with a ${F.standOffCm} cm stand off opens nothing`);
    const chain = o.provenance('ohv', f.id);
    if (chain.at(0).id !== 'oil-pump') bad.push(`${f.id}: does not trace back to the pump (${chain.map((c) => c.id).join(' <- ')})`);
  }
  assert.deepEqual(bad, [], `${bad.length} lifter feed clauses fail:\n  ${bad.join('\n  ')}`);
  console.log(`oil lifter gallery: ${GAL.boreRadius.toFixed(4)} cm bores x ${bores.length} fed by ${feeds.length} ways off ${net.galleries.map((g) => g.id).join(' / ')}`);
});

test('oil: the DOHC build, its default variant and its published geometry are untouched by the oil system', async () => {
  const o = await O();
  assert.equal(SPEC.build.variant, 'dohc', 'SPEC.build.variant moved off dohc');
  assert.equal(o.oilNetwork().variant, 'dohc', 'the default network is not the built variant');
  const a = o.oilNetwork('dohc');
  const b = o.oilNetwork('dohc');
  assert.deepEqual(a.feeds.map((f) => [f.id, f.kind, f.drillR]), b.feeds.map((f) => [f.id, f.kind, f.drillR]),
    'the DOHC oil network is not deterministic across calls');
  // the iron the oil is bored in is the iron the block already draws
  const blk = blockOf('dohc');
  const bd = boxOf(blk);
  assert.ok(Math.abs(bd.max.x - 26.5) < EPS || Math.abs(bd.max.x - 27.4) < EPS, `the DOHC block's drawn extent moved to ${bd.max.x}`);
  // the drilled oil holes in the shells are slice 8D-2: 8D-2b machined them into the
  // main shells, and what is not machined yet is named clause by clause rather than
  // hidden behind one issue number
  const drawn = o.oilSpec('dohc').pending.drawnHoles;
  assert.equal(drawn.issue, '#8', `the drawn-oil-hole clause is ${JSON.stringify(drawn)}, not issue #8`);
  assert.ok(Array.isArray(drawn.open),
    `the drawn-oil-hole clause names ${JSON.stringify(drawn.open)}: the unwritten holes have to be a list, and an empty list is the claim that none are left`);
  assert.ok(drawn.open.every((s) => typeof s === 'string' && s.trim().length > 8),
    `an entry of ${JSON.stringify(drawn.open)} does not name a hole in words`);
  assert.equal(SPEC.oil.pendingIssues.includes('#8'), true, 'SPEC.oil does not name the drawn-hole clause');
  assert.equal(SPEC.oil.wallMinCm, STACK.housingWall, 'SPEC.oil typed a wall instead of reusing the published bearing wall');
});

// ---------------------------------------------------------------------------
// 8D-2a: the DRAWN oil assembly (src/render/oil.js). These laws measure the tree
// against the published network in src/engine/oil.js: the census is that file's own
// member list, the radius each bore must hold is the drillR it publishes, and the
// route each drawn tube takes is the `from` chain it publishes. The drilled holes
// INSIDE the iron - main-shell-*, the cam cradles and the OHV tunnel bushings - are machined
// in the castings (src/render/block.js, src/render/heads.js) and gated by test/block.test.mjs
// and test/heads.test.mjs; SPEC.oil.pending.drawnHoles.open is empty.

/** The drawn assembly and the network it must match. */
async function drawnOil(variant) {
  const r = await import('../src/render/oil.js');
  const o = await O();
  return { oil: r.createOil(mats(), variant), net: o.oilNetwork(variant) };
}

/** Every bore the published network says must be drawn, in route order. */
function publishedBores(net) {
  return [net.supply, ...net.galleries, ...net.camGalleries, ...(net.headGalleries ?? []), ...net.links, ...net.bridges, ...net.feeds];
}

/** Where a world point stands on one published leg: r off its axis, t along it. */
function onLeg(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(ab[0], ab[1], ab[2]);
  const d = [ab[0] / len, ab[1] / len, ab[2] / len];
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = ap[0] * d[0] + ap[1] * d[1] + ap[2] * d[2];
  const s = Math.max(0, Math.min(len, t));
  return {
    r: Math.hypot(p[0] - (a[0] + d[0] * s), p[1] - (a[1] + d[1] * s), p[2] - (a[2] + d[2] * s)),
    t,
    len,
  };
}

const ASSEMBLIES = ['oil-pump', 'oil-pan-pickup', 'oil-pressure-gauge'];
// The band a drawn bore's own vertices must hold to the radius its route publishes.
// Float32 storage is 1.5e-6 cm here, so a band this loose gates the drilled hole,
// not the format: 5e-3 cm is 12% of the thinnest published wall SPEC.oil.wallMinCm.
const OIL_TOL = 5e-3;

test('oil 8D-2a: the tree draws one mesh per published bore, plus the pump, the pickup and the gauge', async () => {
  const { explodeRuleFor } = await import('../src/engine/view.js');
  for (const variant of ['dohc', 'ohv']) {
    const { oil, net } = await drawnOil(variant);
    assert.equal(oil.group.name, 'oil', `the ${variant} oil assembly is named "${oil.group.name}"`);
    const bores = publishedBores(net);
    const ids = bores.map((b) => b.id);
    assert.equal(new Set(ids).size, ids.length, `the ${variant} census lists one bore twice`);
    assert.equal(ids.some((n) => ASSEMBLIES.includes(n)), false, 'a bore and an assembly share a name');
    // the census is the published station and bearing lists, not a hand count
    const fed = net.feeds.reduce((m, f) => ({ ...m, [f.kind]: (m[f.kind] ?? 0) + 1 }), {});
    assert.equal(fed.main, variant === 'dohc' ? MAIN_CAPS_X.length : SPEC.oil.ohvMainStationsX.length,
      `the ${variant} tree feeds ${fed.main} mains, not the stations its drawn iron reaches`);
    assert.equal(fed.rod, SPEC.cylinders.length, `the ${variant} tree feeds ${fed.rod} rod bearings of ${SPEC.cylinders.length}`);
    assert.equal(fed.cam, variant === 'dohc'
      ? net.camGalleries.length * CAM.bearings.length
      : ohvBearings().stations.length, `the ${variant} tree feeds ${fed.cam} cam bearings, not its published bearing count`);

    for (const bore of bores) {
      const o = oil.group.getObjectByName(bore.id);
      assert.ok(o?.isMesh, `the ${variant} tree draws no bore mesh named ${bore.id}`);
      assert.equal(o.userData.id, bore.id, `the mesh for ${bore.id} is labelled "${o.userData.id}"`);
      assert.equal(o.userData.part, bore.part, `${bore.id} is bored in "${o.userData.part}", not in ${bore.part}`);
      assert.equal(o.userData.drillR, bore.drillR, `${bore.id} is drawn at r ${o.userData.drillR}, not its published ${bore.drillR}`);
      assert.equal(o.userData.from, bore.from ?? bore.gallery ?? null, `${bore.id} is fed by "${o.userData.from}"`);
    }
    for (const name of ASSEMBLIES) {
      const a = oil.group.getObjectByName(name);
      assert.ok(a?.isGroup, `the ${variant} sump train draws no assembly named ${name}`);
      let meshes = 0;
      a.traverse((x) => { if (x.isMesh) meshes += 1; });
      assert.ok(meshes >= 1, `${name} is an empty assembly`);
    }
    // nothing here draws what an open issue still holds
    for (const p of net.pendingGalleries) {
      assert.equal(oil.group.getObjectByName(p.id) ?? null, null, `${p.id} is drawn while issue ${p.issue} has not chosen its iron`);
    }
    for (const p of net.pendingMains) {
      assert.equal(oil.group.getObjectByName(`oil-main-x${p.x}`) ?? null, null, `the feed for ${p.part} is drawn while it is still named pending: ${p.why}`);
    }
    assert.equal(oil.group.getObjectByName('oil-gallery-lifter') ?? null, null, 'a lifter gallery is drawn while issue #16 has not chosen the 8C-3 casting');
    assert.equal(net.spec.pending.drawnHoles.issue, '#8', 'the drilled holes in the shells are claimed as closed while issue #8 still names them open');
    // the drawn member count is measured, not projected: bores + the three assemblies
    const drawn = oil.group.children.filter((c) => c.isMesh || c.isGroup);
    assert.equal(drawn.length, ids.length + ASSEMBLIES.length,
      `the ${variant} oil group holds ${drawn.length} members, not ${ids.length} bores + ${ASSEMBLIES.length} assemblies`);
    // the sump train is the only oil member a teardown rule may move: the bores are
    // drilled INTO the castings and travel with them
    const ruled = [...ids, ...ASSEMBLIES]
      .filter((n) => explodeRuleFor(n))
      .map((n) => `${n}=${explodeRuleFor(n).family}/${explodeRuleFor(n).stage}`)
      .sort();
    assert.deepEqual(ruled, ['oil-pan-pickup=down/5', 'oil-pump=down/5'],
      `the drawn oil members carry the explode rules ${JSON.stringify(ruled)}; 8D-2a rules only the pump and its pickup, stage 5 with the pan they unbolt from`);
  }
});

test('oil 8D-2a: every drawn bore holds the drill radius its route publishes, along every published leg', async (t) => {
  const diag = [];
  for (const variant of ['dohc', 'ohv']) {
    const { oil, net } = await drawnOil(variant);
    for (const bore of publishedBores(net)) {
      const mesh = posed(oil.group.getObjectByName(bore.id));
      const legs = [];
      for (let i = 0; i + 1 < bore.path.length; i++) legs.push([bore.path[i], bore.path[i + 1]]);
      const cover = legs.map(() => 0);
      const p = mesh.geometry.attributes.position;
      const m = mesh.matrixWorld;
      let bulge = 0;
      let verts = 0;
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m);
        let best = null; // the nearest published axis: how far the drilling may reach
        let onWall = false; // it stands on the wall of a leg it is actually within
        legs.forEach((leg, k) => {
          const o = onLeg([v.x, v.y, v.z], leg[0], leg[1]);
          if (!best || o.r < best.o.r) { best = { o, k }; }
          if (o.t >= -OIL_TOL && o.t <= o.len + OIL_TOL && Math.abs(o.r - bore.drillR) <= OIL_TOL) {
            onWall = true;
            cover[k] += 1;
          }
        });
        verts += 1;
        bulge = Math.max(bulge, best.o.r - bore.drillR);
        assert.ok(onWall,
          `${bore.id}: a vertex stands ${best.o.r.toFixed(4)} cm off leg ${best.k}, ${best.o.t.toFixed(2)} cm along it, on no published wall of this ${bore.drillR} cm drilling`);
      }
      const bare = legs.map((leg, k) => (cover[k] === 0 ? `leg ${k} (${leg[0]})` : null)).filter(Boolean);
      assert.deepEqual(bare, [], `${bore.id} is drawn without a measurable wall on: ${bare.join(', ')}`);
      diag.push(`${variant}/${bore.id} legs ${legs.length} verts ${verts} bulge ${bulge.toFixed(6)}`);
    }
  }
  const worstBulge = Math.max(...diag.map((d) => Number(d.split('bulge ')[1])));
  const verts = diag.reduce((m, d) => m + Number(d.split('verts ')[1].split(' ')[0]), 0);
  t.diagnostic(`drawn bores measured: ${diag.length}, ${verts} vertices, worst bulge past any published drill ${worstBulge.toFixed(6)} cm`);
});

test('oil 8D-2a: the drawn galleries span their published stations and every feed reaches the bearing it names', async () => {
  /** Off-axis band of a drawn object's vertices about the axis a->b, interior only. */
  function bandAbout(root, a, b, inset = 0.4) {
    let lo = Infinity;
    let hi = -Infinity;
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(...d);
    const u = d.map((c) => c / len);
    root.traverse((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        const t = (v.x - a[0]) * u[0] + (v.y - a[1]) * u[1] + (v.z - a[2]) * u[2];
        if (t < inset || t > len - inset) continue;
        const r = Math.hypot(v.x - (a[0] + u[0] * t), v.y - (a[1] + u[1] * t), v.z - (a[2] + u[2] * t));
        lo = Math.min(lo, r);
        hi = Math.max(hi, r);
      }
    });
    return { lo, hi, len };
  }
  /** Distance from a published point to the nearest drawn vertex. */
  function reach(root, point) {
    let best = Infinity;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        best = Math.min(best, v.distanceTo(new THREE.Vector3(...point)));
      }
    });
    return best;
  }
  const O_ = await O();
  const S = O_.oilSpec('dohc');
  for (const variant of ['dohc', 'ohv']) {
    const { oil, net } = await drawnOil(variant);
    const v = O_.oilSpec(variant);
    for (const g of [...net.galleries, ...net.camGalleries]) {
      const box = boxOf(posed(oil.group.getObjectByName(g.id)));
      assert.ok(Math.abs(box.min.x - g.x0) <= OIL_TOL && Math.abs(box.max.x - g.x1) <= OIL_TOL,
        `${g.id} is drawn from x ${box.min.x.toFixed(3)} to ${box.max.x.toFixed(3)}, not its published ${g.x0} to ${g.x1}`);
      const a = g.path[0];
      const b = g.path[1];
      const bd = bandAbout(oil.group.getObjectByName(g.id), a, b);
      assert.ok(Math.abs(bd.lo - g.drillR) <= OIL_TOL && Math.abs(bd.hi - g.drillR) <= OIL_TOL,
        `${g.id} is bored at r ${bd.lo.toFixed(4)}..${bd.hi.toFixed(4)}, not its published ${g.drillR}`);
    }
    for (const feed of net.feeds) {
      const mesh = oil.group.getObjectByName(feed.id);
      const end = feed.path.at(-1);
      const r = reach(mesh, end);
      assert.ok(Math.abs(r - feed.drillR) <= OIL_TOL, `${feed.id} ends ${r.toFixed(4)} cm from the bearing it names at ${end}, not at its ${feed.drillR} cm drill radius`);
      const start = feed.path[0];
      const s = reach(mesh, start);
      assert.ok(Math.abs(s - feed.drillR) <= OIL_TOL, `${feed.id} does not start at its gallery mouth ${start} (nearest vertex ${s.toFixed(4)} cm away)`);
    }
    // the sump train, measured against the published pump and pickup numbers. Every
    // drawn way here is an open-ended tube, so its mouth stands at exactly its own
    // drill radius off the published point it opens at - each mouth clause names that
    // radius instead of pretending a tube has a vertex at its axis.
    const pump = posed(oil.group.getObjectByName('oil-pump'));
    const ways = pump.getObjectByName('oil-pump-body');
    assert.ok(ways?.isMesh, 'the pump draws no oil-pump-body way');
    const pb = bandAbout(posed(ways), net.pump.inlet, net.pump.outlet, 0.1);
    assert.ok(Math.abs(pb.lo - net.pump.r) <= OIL_TOL && Math.abs(pb.hi - net.pump.r) <= OIL_TOL,
      `the pump body is drawn at r ${pb.lo.toFixed(4)}..${pb.hi.toFixed(4)}, not the published SPEC.oil.pump.r ${net.pump.r}`);
    for (const [what, point] of [['discharge', net.pump.outlet], ['suction', net.pump.inlet]]) {
      const d = reach(posed(ways), point);
      assert.ok(Math.abs(d - net.pump.r) <= OIL_TOL,
        `the pump's ${what} mouth stands ${d.toFixed(4)} cm from its published point ${point}, not at its ${net.pump.r} cm way radius`);
    }
    const housing = pump.getObjectByName('oil-pump-housing');
    assert.ok(housing?.isMesh, 'the pump draws no oil-pump-housing iron to stand in');
    const hb = boxOf(posed(housing));
    const hc = [(hb.min.x + hb.max.x) / 2, (hb.min.y + hb.max.y) / 2, (hb.min.z + hb.max.z) / 2];
    const hd = Math.hypot(hc[0] - net.pump.body[0], hc[1] - net.pump.body[1], hc[2] - net.pump.body[2]);
    assert.ok(hd <= OIL_TOL, `the pump housing stands ${hd.toFixed(4)} cm off its published stand ${net.pump.body}`);
    const pickup = posed(oil.group.getObjectByName('oil-pan-pickup'));
    const stem = posed(pickup.getObjectByName('oil-pan-pickup-stem'));
    assert.ok(stem?.isMesh, 'the pickup draws no oil-pan-pickup-stem');
    const st = bandAbout(stem, net.pickup.screen, net.pickup.stem, 0.1);
    assert.ok(Math.abs(st.lo - S.pumpDrillR) <= OIL_TOL && Math.abs(st.hi - S.pumpDrillR) <= OIL_TOL,
      `the pickup stem is bored at r ${st.lo.toFixed(4)}..${st.hi.toFixed(4)}, not the published pump drill ${S.pumpDrillR}`);
    const mouth = reach(stem, net.pickup.screen);
    assert.ok(Math.abs(mouth - S.pumpDrillR) <= OIL_TOL,
      `the pickup stem opens ${mouth.toFixed(4)} cm from its published screen point ${net.pickup.screen}, not at its ${S.pumpDrillR} cm drill radius`);
    const screen = posed(pickup.getObjectByName('oil-pan-pickup-screen'));
    assert.ok(screen?.isMesh, 'the pickup draws no oil-pan-pickup-screen');
    const sb = boxOf(screen);
    const sc = [(sb.min.x + sb.max.x) / 2, (sb.min.y + sb.max.y) / 2, (sb.min.z + sb.max.z) / 2];
    const sd = Math.hypot(sc[0] - net.pickup.screen[0], sc[1] - net.pickup.screen[1], sc[2] - net.pickup.screen[2]);
    assert.ok(sd <= OIL_TOL, `the pickup screen hangs centred ${sd.toFixed(4)} cm off its published point ${net.pickup.screen}`);
    assert.ok(Math.min(sb.max.y - sb.min.y, sb.max.z - sb.min.z) / 2 >= S.pumpDrillR,
      `the pickup screen is ${((sb.max.y - sb.min.y) / 2).toFixed(4)} x ${((sb.max.z - sb.min.z) / 2).toFixed(4)} cm, narrower than the ${S.pumpDrillR} cm stem it strains`);
    const g = net.gauge;
    const gauge = posed(oil.group.getObjectByName('oil-pressure-gauge'));
    const tap = gauge.getObjectByName('oil-pressure-gauge-tap');
    assert.ok(tap?.isMesh, 'the gauge draws no oil-pressure-gauge-tap into the gallery it reads');
    const gd = reach(posed(tap), g.at);
    assert.ok(Math.abs(gd - S.pumpDrillR) <= OIL_TOL,
      `the gauge tap stands ${gd.toFixed(4)} cm from the gallery point ${g.at} it reads, not at its ${S.pumpDrillR} cm drill radius`);
    assert.ok(g.at[2] === net.galleries[0].z && g.at[1] === net.galleries[0].y, 'the gauge tap moved off the gallery axis it reads');
  }
});

test('oil 8D-2a: every drawn feed traces back through drawn bores to the pump the tree actually draws', async () => {
  const o = await O();
  for (const variant of ['dohc', 'ohv']) {
    const { oil, net } = await drawnOil(variant);
    for (const feed of net.feeds) {
      const want = o.provenance(variant, feed.id).map((w) => w.id);
      const chain = [];
      let cur = oil.group.getObjectByName(feed.id);
      assert.ok(cur, `the ${variant} tree draws no feed named ${feed.id}`);
      while (cur) {
        chain.unshift(cur.userData.id ?? cur.name);
        assert.ok(chain.length <= 12, `the drawn route ${feed.id} walks ${chain.length} bores and never closes on the pump`);
        const src = cur.userData.from;
        if (src === net.pump.id) { chain.unshift(net.pump.id); break; }
        cur = src ? oil.group.getObjectByName(src) : null;
        assert.ok(!src || cur, `${feed.id} is fed by "${src}", which the ${variant} tree does not draw`);
      }
      assert.deepEqual(chain, want, `the drawn route to ${feed.id} is ${chain.join(' -> ')}, the published route is ${want.join(' -> ')}`);
    }
    // the census is closed: every published member is drawn and every drawn member is published
    const published = new Set([...publishedBores(net).map((b) => b.id), ...ASSEMBLIES]);
    const drawn = oil.group.children.filter((c) => c.isMesh || c.isGroup).map((c) => c.name);
    assert.deepEqual(drawn.filter((n) => !published.has(n)), [], `the ${variant} oil group holds members the network never published: ${drawn.filter((n) => !published.has(n)).join(', ')}`);
  }
});

test('oil 8D-2a: every drawn oil member is inspectable by name and only the sump train leaves its casting', async () => {
  const { explodeRuleFor, partLabel } = await import('../src/engine/view.js');
  const pan = explodeRuleFor('oil-pan');
  assert.ok(pan, 'the oil pan itself lost its teardown rule');
  for (const variant of ['dohc', 'ohv']) {
    const { oil, net } = await drawnOil(variant);
    // the iron the feeds are bored in, as the live world draws it: a feed whose
    // userData.part names nothing in the tree is a provenance claim with no object
    const iron = posed(createBlock(mats(), variant));
    // the heads of the variant under test, not of whatever SPEC.build defaults to: a
    // shaft boot is a casting feature of the OHV head, so measuring the ohv feeds
    // against DOHC iron could never find the boss they are bored in
    iron.add(posed(createCranktrain(mats()).group), posed(createHeads(mats(), variant).group));
    for (const bore of publishedBores(net)) {
      assert.equal(explodeRuleFor(bore.id), null, `a teardown rule moves ${bore.id} out of ${bore.part}, which it is drilled into`);
      assert.notEqual(partLabel(bore.id), bore.id, `${bore.id} has no menu label, so the inspection list drops it`);
      // a supply or gallery way IS its own part; a feed must name a bearing the tree draws
      if (bore.part !== bore.id) {
        assert.ok(iron.getObjectByName(bore.part), `${bore.id} is bored in ${bore.part}, which the ${variant} tree does not draw`);
      }
    }
    for (const name of ASSEMBLIES) {
      assert.notEqual(partLabel(name), name, `${name} has no menu label, so the inspection list drops it`);
    }
    // the pump and its pickup unbolt as one level with the pan they stand on
    for (const name of ['oil-pump', 'oil-pan-pickup']) {
      const r = explodeRuleFor(name);
      assert.ok(r, `${name} has no teardown rule`);
      assert.equal(r.family, pan.family, `${name} leaves in family ${r.family}, not with the pan (${pan.family})`);
      assert.equal(r.stage, pan.stage, `${name} leaves at stage ${r.stage}, not the pan's stage ${pan.stage}`);
    }
    assert.equal(explodeRuleFor('oil-pressure-gauge'), null, 'the gauge is ruled off the gallery it reads');
  }
});

test('oil 8D-2a: the drawn oil system rides the published material families and creates none of its own', async (t) => {
  // Families src/render/materials.js already publishes; adding one for the oil
  // system would be a new surface the screenshot PBR law has to re-audit.
  const ALLOW = ['oilFilm', 'aluTube', 'brass', 'gaugeCase', 'gaugeFace', 'fastenerSteel'];
  const seen = new Map();
  const bare = [];
  for (const variant of ['dohc', 'ohv']) {
    const { oil } = await drawnOil(variant);
    oil.group.traverse((o) => {
      if (!o.isMesh) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      if (!list.length) { bare.push(`${variant}/${o.name}`); return; }
      for (const m of list) {
        assert.equal(m.type, 'MeshStandardMaterial', `${o.name} is drawn with ${m.type}, not a metal/roughness PBR material`);
        seen.set(m.name, (seen.get(m.name) ?? 0) + 1);
      }
    });
  }
  assert.deepEqual(bare, [], `drawn oil meshes carry no material at all: ${bare.join(', ')}`);
  const extra = [...seen.keys()].filter((n) => !ALLOW.includes(n));
  assert.deepEqual(extra, [], `the oil system invented material families outside the published set: ${extra.join(', ')}`);
  assert.ok((seen.get('oilFilm') ?? 0) >= 1, 'no drawn bore rides the published oil film family');
  t.diagnostic(`oil material families: ${[...seen].map(([k, n]) => `${k} x${n}`).join(', ')}`);
});

// The rod bearing's own internal way - a drilling bored up the rod beam from the
// big-end bore to the small end - is NOT drawn here and no law claims it. The published
// feed is `throughCrank: true`: slice 8Q-b3 bored that way in the crank's own metal and it
// ends mid the pin film (src/render/cranktrain.js, test/cranktrain.test.mjs), which is why
// SPEC.oil.pending.drawnHoles.open is empty: a rod-body bore is a different claim, on the
// rod, and it gets its own law with its own RED rather than riding on this clause.
// test/oil.test.mjs law 15 gates the published through-crank terminus today.


/* ---- slice 8G (issue #49): the drawn warrant has to know the gallery iron ----
 *
 * test/support/oil-iron.mjs builds a drawn warrant: every mesh the block and heads
 * cast must be known to the map as iron, as a solid a drill must miss, or as the
 * boundary of a named oil space, and every iron claim must match the drawn part
 * measured in its own frame. The mechanism existed; no law in this file ever ran
 * it. Measured at e01084e: warrant('dohc') is ok with 0 problems, warrant('ohv')
 * is NOT ok - 16 problems, all of them "the map does not know drawn part
 * gallery-{L,R}-{1..4}(-guide)", the 16 cluster ribs src/render/block.js casts
 * since slice 8C-3a. The map's ignorance was invisible because nothing gated it.
 */

test('oil 8G: the drawn warrant is clean in both variants - every part the tree casts is known to the map', async () => {
  const bad = [];
  for (const id of ['dohc', 'ohv']) {
    const w = oilOracle(id).warrant();
    if (!w.ok) bad.push(`${id}: ${w.problems.length} problem(s): ${w.problems.slice(0, 3).join(' | ')}`);
  }
  assert.deepEqual(bad, [],
    'warrant() is the drawn-vs-map audit the support oracle already computes; a casting the map '
    + 'does not know is a part no bore law can see through, so the audit has to be a law, not a probe');
});

test('oil 8G: the 16 gallery ribs the OHV block casts are iron claims in the map, in the bank frame the ribs are cast in', async () => {
  const G = ohvLifterGallery();
  const iron = oilOracle('ohv').iron;
  const missing = [];
  const wrong = [];
  for (const bank of ['L', 'R']) {
    const b = G.banks[bank];
    b.clusters.forEach(([x0, x1], i) => {
      const parts = [
        [`gallery-${bank}-${i + 1}`, [b.guideFrom, b.stepT], b.ribIn],
        [`gallery-${bank}-${i + 1}-guide`, [b.stepT, b.guideTo], b.wallIn],
      ];
      for (const [tag, span, inFace] of parts) {
        const e = iron.find((p) => (p.drawn ?? p.name) === tag);
        if (!e) { missing.push(tag); continue; }
        const c = e.claim;
        if (!c || c.frame !== 'bank' || c.bank !== bank) { wrong.push(`${tag}: claim ${JSON.stringify(c)}`); continue; }
        const want = { a0: b.axisAlong + span[0], a1: b.axisAlong + span[1], o0: inFace, o1: b.ribOut, x0, x1 };
        for (const k of Object.keys(want)) {
          if (Math.abs(c[k] - want[k]) > 1e-9) wrong.push(`${tag}: claim ${k} ${c[k]} against the published ${want[k]}`);
        }
        if (typeof e.test !== 'function') wrong.push(`${tag}: an iron entry with no point predicate`);
      }
    });
  }
  assert.deepEqual(missing, [], 'the OHV block draws these ribs and the map has no iron entry for them');
  assert.deepEqual(wrong, [], 'a rib claim that disagrees with ohvLifterGallery() is a map that mis-states the casting it names');
});

test('oil 8G: a drawn part cannot hide from the drawn warrant by its spelling', () => {
  const src = readFileSync('test/support/oil-iron.mjs', 'utf8');
  assert.equal(src.includes('!/[+]/.test(name)'), false,
    'the known-part clause skipped every drawn name containing a plus sign; an exemption keyed on '
    + 'spelling lets a part dodge the map by what it is called, not by what it is');
});

/* ---- slice 8O-b (issue #75): the oil map has to know the OHV head's own iron ----
 *
 * headParts() has always been one variant-blind list: the rails, chimneys, deck ribs
 * and the DOHC cam carriers cast by src/render/heads.js. In the OHV build that means
 * two things at once. (1) The iron this head actually casts for its valvetrain - the
 * ten shaft bores' bearing boots (slice 8M-c) and the sixteen pushrod guide bores'
 * gallery (slice 8L-a) - is not in the map at all, and `boreOffenders` reads unnamed
 * space as `air:`, which no bore may name in an allow list. That is why no way can be
 * proven from the crown gallery up to a rocker shaft today. (2) The map hands the OHV
 * oracle DOHC cam-carrier iron that this variant does not draw: tmp/v8-8ob-top.out
 * sampled the column x 23 out 9.0 in the ohv oracle and read `iron:housing-L-exhaust-22`
 * at along 30.0..33.25 against a casting whose head tops at out 7.95 there. A map that
 * invents iron is worse than a map that omits it: a route probe would trust it.
 *
 * Every extent asserted below is the published one - ohvCoverLayout()'s boot bands,
 * ohvPushrods()'s gallery band, SPEC.head's planes - never a number typed here.
 */

// the rectangles a map member decomposes into: the same member `warrant()` measures
// against the drawn mesh, read here as the pieces the casting is made of
const rectsOf = (e) => (Array.isArray(e.rects) && e.rects.length ? e.rects : null);
const bboxOf = (rs) => rs.reduce((b, r) => ({
  a0: Math.min(b.a0, r.a0), a1: Math.max(b.a1, r.a1),
  o0: Math.min(b.o0, r.o0), o1: Math.max(b.o1, r.o1),
  x0: Math.min(b.x0, r.x0), x1: Math.max(b.x1, r.x1),
}), { a0: Infinity, a1: -Infinity, o0: Infinity, o1: -Infinity, x0: Infinity, x1: -Infinity });
const inRect = (r, q, eps = 1e-9) => q.a >= r.a0 - eps && q.a <= r.a1 + eps
  && q.o >= r.o0 - eps && q.o <= r.o1 + eps && q.x >= r.x0 - eps && q.x <= r.x1 + eps;

test('oil 8O-b: the OHV oracle maps the bearing boots the OHV head casts for its ten shaft bores', async () => {
  const L = ohvRockerLayout();
  const C = ohvCoverLayout();
  const room = L.shaftBoreR + SPEC.variants.ohv.rocker.castWall; // 0.78: the iron each bore is machined in
  const iron = oilOracle('ohv').iron;
  const wrong = [];
  for (const bank of ['L', 'R']) {
    const shafts = L.shafts.filter((s) => s.bank === bank);
    const world = (a, o, x) => [x, a * bankUp(bank)[1] + o * bankOut(bank)[1], a * bankUp(bank)[2] + o * bankOut(bank)[2]];
    for (const want of C.banks[bank].bootBands) {
      const tag = want.name;
      const entries = iron.filter((e) => (e.drawn ?? e.name) === tag);
      if (entries.length !== 1) { wrong.push(`${tag}: ${entries.length} iron entries for the one boot the tree draws`); continue; }
      const e = entries[0];
      const rects = rectsOf(e);
      if (!rects || !rects.length) { wrong.push(`${tag}: claim ${JSON.stringify(e.claim)} states no rectangles`); continue; }
      // 1. the published boot, measured as its own bounding box: a claim that
      //    disagrees with ohvCoverLayout() mis-states the iron a shaft feed drills
      const box = bboxOf(rects);
      for (const [k, got, wantv] of [['along0', box.a0, want.along0], ['along1', box.a1, want.along1], ['out0', box.o0, want.out0], ['out1', box.o1, want.out1], ['x0', box.x0, want.x0], ['x1', box.x1, want.x1]]) {
        if (Math.abs(got - wantv) > 1e-6) wrong.push(`${tag}: claim ${k} ${got.toFixed(4)} against the published ${wantv.toFixed(4)}`);
      }
      // 2. the L the casting presents: the boot is narrow under the exhaust line and
      //    full width crown-ward of it (src/render/heads.js shaftBoot(): the column
      //    starts at `exhaust along + room`), so the map has to decompose it the same
      //    way or a route probe reads iron in the corner the arm sweeps through
      const notch = L.sides.exhaust.along + room;
      const legs = rects.filter((r) => r.a1 <= notch + 1e-6);
      const cols = rects.filter((r) => r.a0 >= notch - 1e-6);
      if (!legs.length || !cols.length) wrong.push(`${tag}: ${rects.length} rectangles, none under / none crown-ward of the column plane ${notch.toFixed(4)}`);
      const at = (a, o, x) => rects.some((r) => inRect(r, { a, o, x }));
      const ex = L.sides.exhaust, ie = L.sides.intake;
      if (!at(ex.along, ex.pivotOut + L.shaftBoreR + SPEC.variants.ohv.rocker.castWall / 2, want.x0 + 0.5)) wrong.push(`${tag}: no iron in the wall outside its exhaust journal's bore`);
      if (!at(ie.along, ie.pivotOut + L.shaftBoreR + SPEC.variants.ohv.rocker.castWall / 2, want.x0 + 0.5)) wrong.push(`${tag}: no iron in the wall outside its intake journal's bore`);
      // the leg the boot's exhaust line stands on is only as wide as that bore plus
      // its wall: the corner under the column plane is the casting's narrow end
      if (at(want.along0 + 0.01, ex.pivotOut + room + 0.01, want.x0 + 0.5)) wrong.push(`${tag}: iron ${room.toFixed(4)} cm outboard of its exhaust line under the column plane, where the drawn casting is narrow (tmp/v8-8ob-boot.out read the leg at out ${(ex.pivotOut - room).toFixed(4)}..${(ex.pivotOut + room).toFixed(4)})`);
      if (!at(want.along1 - 0.01, want.out1 - 0.01, want.x0 + 0.5)) wrong.push(`${tag}: no iron in the outboard column crown-ward of the notch`);
      if (!at(notch + 0.01, ie.pivotOut - room, want.x0 + 0.5)) wrong.push(`${tag}: no iron inboard of its intake line crown-ward of the notch, where the arm reaches`);
      // 3. the two shaft bores are machined OUT of this iron: neither bore axis may
      //    read as the boot, at either end of the boot or at its own journal station
      // only the journal pair this boot was cast around: a shaft line runs through
      // several boots, and probing another boot's journal here tests that other boot
      const own = shafts.filter((sh) => sh.journals.some((jx) => jx >= want.x0 && jx <= want.x1));
      if (own.length !== 2) wrong.push(`${tag}: ${own.length} journal stations inside its own x band, the layout promises the pair it was cast around`);
      for (const s of own) {
        for (const x of [want.x0 + 0.5, want.x1 - 0.5]) {
          if (e.test(world(s.along, s.pivotOut, x))) wrong.push(`${tag}: iron on the ${s.valve} shaft bore axis it machines (x ${x.toFixed(4)})`);
        }
        // the published cast wall beside each bore IS iron, all four ways around it
        const w = SPEC.variants.ohv.rocker.castWall;
        const jx = s.journals.find((v) => v >= want.x0 && v <= want.x1);
        for (const [a, o, what] of [
          [s.along, s.pivotOut + L.shaftBoreR + w / 2, 'outboard'],
          [s.along, s.pivotOut - L.shaftBoreR - w / 2, 'inboard'],
          [s.along + L.shaftBoreR + w / 2, s.pivotOut, 'crown-ward'],
        ]) {
          if (!e.test(world(a, o, jx))) wrong.push(`${tag}: no iron in the ${w.toFixed(4)} cm ${what} wall of the ${s.valve} bore at its journal x ${jx.toFixed(4)}`);
        }
        for (const [a, o, what] of [
          [s.along, s.pivotOut, 'axis'],
          [s.along, s.pivotOut + L.shaftBoreR - 0.01, 'bore crown'],
          [s.along, s.pivotOut - L.shaftBoreR + 0.01, 'bore sole'],
          [s.along + L.shaftBoreR - 0.01, s.pivotOut, 'bore inboard end'],
        ]) {
          if (e.test(world(a, o, jx))) wrong.push(`${tag}: iron inside its own ${L.shaftBoreR.toFixed(4)} cm ${s.valve} shaft bore (${what})`);
        }
      }
    }
  }
  const variant = SPEC.variants.ohv.id;
  const ohv = createHeads(mats(), variant).group;
  const drawn = [];
  ohv.traverse((o) => { if (o.isMesh && /^shaft-boss-[LR]-\d+$/.test(o.name)) drawn.push(o.name); });
  assert.equal(drawn.length, 10, 'the OHV head has to draw ten shaft boots before this law means anything');
  assert.deepEqual(wrong, [], 'a boot claim that disagrees with ohvCoverLayout() mis-states the iron a shaft feed has to be bored in');
});

test('oil 8O-b: the OHV oracle maps the pushrod gallery iron the OHV head bores its sixteen guide ways in', async () => {
  const P = ohvPushrods();
  const K = SPEC.variants.ohv.pushrod;
  const bossR = P.boreRadius + K.castWall;
  const iron = oilOracle('ohv').iron;
  const wrong = [];
  for (const bank of ['L', 'R']) {
    const own = P.rods.filter((r) => r.bank === bank);
    const axisOut = own[0].out;
    const a0 = Math.min(...own.map((r) => r.bandFrom - r.bandLen / 2));
    const a1 = Math.max(...own.map((r) => r.bandFrom + r.bandLen / 2));
    const tag = `pushrod-gallery-${bank}`;
    const entries = iron.filter((e) => (e.drawn ?? e.name) === tag);
    if (entries.length !== 1) { wrong.push(`${tag}: ${entries.length} iron entries for the one gallery the tree draws`); continue; }
    const e = entries[0];
    const rects = rectsOf(e);
    if (!rects || !rects.length) { wrong.push(`${tag}: claim ${JSON.stringify(e.claim)} states no rectangles`); continue; }
    const box = bboxOf(rects);
    for (const [k, got, wantv] of [['a0', box.a0, a0], ['a1', box.a1, a1], ['o0', box.o0, axisOut - bossR], ['o1', box.o1, axisOut + bossR], ['x0', box.x0, Math.min(...own.map((r) => r.x)) - bossR], ['x1', box.x1, Math.max(...own.map((r) => r.x)) + bossR]]) {
      if (Math.abs(got - wantv) > 1e-6) wrong.push(`${tag}: claim ${k} ${got.toFixed(4)} against the published ${wantv.toFixed(4)}`);
    }
    const world = (o, a, x) => [x, a * bankUp(bank)[1] + o * bankOut(bank)[1], a * bankUp(bank)[2] + o * bankOut(bank)[2]];
    for (const r of own) {
      const mid = r.bandFrom;
      // the guide bore is machined out of the gallery: its whole tunnel is not iron
      for (const a of [a0 + 0.01, mid, a1 - 0.01]) {
        if (e.test(world(axisOut, a, r.x))) wrong.push(`${tag}: iron inside its own ${P.boreRadius} cm guide bore at x ${r.x.toFixed(4)} along ${a.toFixed(4)}`);
      }
      // the published cast wall stands all four ways around the bore
      const d = P.boreRadius + K.castWall / 2;
      for (const [o, x, what] of [[axisOut + d, r.x, 'outboard'], [axisOut - d, r.x, 'inboard'], [axisOut, r.x, 'axis']]) {
        void what;
        if (!e.test(world(o, mid, x)) && !(what === 'axis')) wrong.push(`${tag}: no iron in its ${K.castWall.toFixed(4)} cm ${what} wall at x ${r.x.toFixed(4)}`);
      }
      if (!e.test(world(axisOut + P.boreRadius + K.castWall / 2, mid, r.x))) wrong.push(`${tag}: no iron outboard of its bore at x ${r.x.toFixed(4)}`);
      if (!e.test(world(axisOut - P.boreRadius - K.castWall / 2, mid, r.x))) wrong.push(`${tag}: no iron inboard of its bore at x ${r.x.toFixed(4)}`);
      // the hub ends at bossR: nothing of the gallery reaches past its published wall
      for (const o of [axisOut + bossR + 0.01, axisOut - bossR - 0.01]) {
        if (e.test(world(o, mid, r.x))) wrong.push(`${tag}: iron ${o.toFixed(4)} out, past the ${bossR.toFixed(4)} cm hub it machines its bores in`);
      }
      for (const a of [a0 - 0.01, a1 + 0.01]) {
        if (e.test(world(axisOut + P.boreRadius + K.castWall / 2, a, r.x))) wrong.push(`${tag}: iron at along ${a.toFixed(4)} outside its own band ${a0.toFixed(4)}..${a1.toFixed(4)}`);
      }
    }
    // the hubs are one casting, not sixteen islands: in the x gap between two
    // neighbouring hubs the only iron is the spine bar standing on the bores' own
    // tangent planes (src/render/heads.js: two bars from boreR to bossR each side)
    const ordered = [...own].sort((x, y) => x.x - y.x);
    for (let i = 0; i + 1 < ordered.length; i++) {
      const gap = (ordered[i].x + ordered[i + 1].x) / 2;
      if (ordered[i + 1].x - ordered[i].x <= 2 * bossR) continue; // hubs already overlap
      for (const [o, what] of [[axisOut + P.boreRadius + K.castWall / 2, 'outboard'], [axisOut - P.boreRadius - K.castWall / 2, 'inboard']]) {
        if (!e.test(world(o, a0 + 0.01, gap)) || !e.test(world(o, a1 - 0.01, gap))) {
          wrong.push(`${tag}: no iron at x ${gap.toFixed(4)} between its hubs ${ordered[i].x.toFixed(4)} and ${ordered[i + 1].x.toFixed(4)} on the ${what} spine - the gallery would be ${ordered.length} separate hubs with nothing carrying them`);
        }
      }
    }
  }
  const drawn = [];
  createHeads(mats(), SPEC.variants.ohv.id).group.traverse((o) => { if (o.isMesh && /^pushrod-gallery-[LR]$/.test(o.name)) drawn.push(o.name); });
  assert.equal(drawn.length, 2, 'the OHV head has to draw one guide gallery per bank before this law means anything');
  assert.deepEqual(wrong, [], 'a gallery claim that disagrees with ohvPushrods() mis-states the iron a shaft feed would have to miss');
});

test('oil 8O-b: the OHV oracle states the head planes this variant actually casts, and no DOHC cam-carrier iron', async () => {
  const oracle = oilOracle('ohv');
  const P = ohvPushrods();
  const floor = Math.min(...P.rods.map((r) => r.bandFrom - r.bandLen / 2)); // 30.25: the webs' machined top
  const crown = ohvRockerLayout().machinedTopA; // 30.8013: the face the shaft boots stand on
  const bad = [];
  // 1. the planes an OHV head machines are its own: the fore/aft bulkheads are topped at
  //    the crown face the shaft boots stand on, the two bored centre webs carry the pushrod
  //    gallery and are machined down to that gallery's floor (src/render/heads.js casts
  //    portTop = ohvRockerLayout().machinedTopA for the bulkheads and webTop =
  //    ohvPushrods().bandA0 for the webs; tmp/v8-8ob-drawn.out measures the drawn meshes
  //    at a1 30.7513 and 30.2500 in the bank frame). The DOHC build tops every one of
  //    them at its port plane instead - a map that states the other variant's plane is a
  //    map a route probe would trust for more than 2 cm of iron that is not there, and its
  //    x windows are typed insets rather than the published SPEC.head.bulkheadInset.
  const inset = SPEC.block.stations[0] + SPEC.block.pitch / 2 - SPEC.head.bulkheadInset;
  for (const bank of ['L', 'R']) {
    for (const [tag, want] of [
      ['fore', [inset, SPEC.head.edgeX, crown]],
      ['aft', [-SPEC.head.edgeX, -inset, crown]],
      ['mid1', [SPEC.manifold.exMergeX - 2.0, SPEC.manifold.exMergeX + 2.0, floor]],
      ['mid2', [-SPEC.manifold.exMergeX - 2.0, -SPEC.manifold.exMergeX + 2.0, floor]],
    ]) {
      const e = oracle.iron.find((x) => (x.drawn ?? x.name) === `chimney-${bank}-${tag}`);
      if (!e) { bad.push(`chimney-${bank}-${tag} is not an iron entry`); continue; }
      const c = e.claim;
      if (Math.abs(c.a1 - want[2]) > 1e-6) bad.push(`chimney-${bank}-${tag}: the ohv map tops it at along ${c.a1.toFixed(4)} against the ${want[2].toFixed(4)} this variant machines it to`);
      if (Math.abs(c.a0 - (SPEC.block.deckA + SPEC.head.gasketT)) > 1e-6) bad.push(`chimney-${bank}-${tag}: the map stands it at along ${c.a0.toFixed(4)} against the head deck face ${(SPEC.block.deckA + SPEC.head.gasketT).toFixed(4)}`);
      if (Math.abs(c.x0 - want[0]) > 1e-6 || Math.abs(c.x1 - want[1]) > 1e-6) bad.push(`chimney-${bank}-${tag}: the map's x window ${c.x0.toFixed(4)}..${c.x1.toFixed(4)} against the published ${want[0].toFixed(4)}..${want[1].toFixed(4)}`);
      for (const [k, o] of [['out0', -SPEC.head.webOut1], ['out1', SPEC.head.webOut1]]) {
        if (Math.abs(c[k] - o) > 1e-6) bad.push(`chimney-${bank}-${tag}: the map's ${k} ${c[k]} against SPEC.head.webOut${k === 'out0' ? 1 : 1} ${o}`);
      }
    }
  }
  // 2. the OHV head casts no cam carrier: no housing, cradle, cap or the shell/tab family
  //    bolted to them may exist in this variant's map - not as iron, not as a solid, not
  //    as a named void and not as a named oil space. A bore the casting does not have is
  //    as wrong as iron it does not have: a route probe trusts a void to drill through.
  //    The block's own main shells (main-shell-x*) are a different family and stay.
  const camCarrierMember = (x) => {
    const n = String(x.drawn ?? x.name);
    return /^(housing|cradle|cap)-[LR]-(intake|exhaust)-/.test(n)
      || /^(shell|tab|bolt-hole)-[LR]-(intake|exhaust)-/.test(n)
      || /^(cam-bore|oil-sump-cam|oil-corner-cam|oil-film-cam|film-cam|oil-trough-cam)-[LR]-/.test(n);
  };
  const invented = [...oracle.iron, ...oracle.solids, ...oracle.holes, ...oracle.spaces].filter(camCarrierMember).map((x) => String(x.drawn ?? x.name));
  if (invented.length) bad.push(`the ohv map names ${invented.length} DOHC cam-carrier members this variant does not draw, first: ${invented.slice(0, 6).join(', ')}`);
  // 3. the drawn bulkheads are measured against the published inset, not against a typed
  //    number that happens to equal it today: SPEC.head.bulkheadInset is 2.0000, so a
  //    render that types 2.0 in its place reads identical until SPEC moves. The control
  //    pair (tmp/v8-8ob-inset.out) pokes SPEC itself and watches which side follows.
  const built = createHeads(mats(), SPEC.variants.ohv.id);
  built.group.updateMatrixWorld(true, true);
  for (const bank of ['L', 'R']) {
    for (const [tag, want] of [['fore', [inset, SPEC.head.edgeX]], ['aft', [-SPEC.head.edgeX, -inset]]]) {
      const o = built.group.getObjectByName(`chimney-${bank}-${tag}`);
      if (!o) { bad.push(`chimney-${bank}-${tag} is not drawn, so the map's window for it is unmeasured`); continue; }
      const v = new THREE.Vector3();
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < o.geometry.attributes.position.count; i++) {
        v.fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld);
        lo = Math.min(lo, v.x); hi = Math.max(hi, v.x);
      }
      const e = oracle.iron.find((x) => (x.drawn ?? x.name) === `chimney-${bank}-${tag}`);
      if (Math.abs(lo - want[0]) > 1e-6 || Math.abs(hi - want[1]) > 1e-6) {
        bad.push(`chimney-${bank}-${tag}: the tree draws x ${lo.toFixed(4)}..${hi.toFixed(4)} against the published inset window ${want[0].toFixed(4)}..${want[1].toFixed(4)} (SPEC.head.bulkheadInset ${SPEC.head.bulkheadInset})`);
      } else if (e && (Math.abs(e.claim.x0 - lo) > 1e-6 || Math.abs(e.claim.x1 - hi) > 1e-6)) {
        bad.push(`chimney-${bank}-${tag}: the map states x ${e.claim.x0.toFixed(4)}..${e.claim.x1.toFixed(4)} against the drawn ${lo.toFixed(4)}..${hi.toFixed(4)}`);
      }
    }
  }
  assert.deepEqual(bad, [], 'a variant-blind head map lets an OHV route probe trust iron that is not drawn - the wrong direction for a map to be wrong');
});

/* ---- slice 8O-c (issue #75): the map has to name the tunnels this head machines ----
 *
 * Slice 8O-b put the OHV head's iron in the map. Its bores are still unnamed, and an
 * unnamed cavity reads `air:` to `boreOffenders`, which no allow list may name. So no
 * way can open into a rocker shaft or a pushrod guide bore: tmp/v8-8oc-supply.out read
 * a tip standing half-in `shaft-boss-L-2`'s bore as `air:air x6` and a tip on the axis
 * as `air:air x87, void:bore-cyl5 x2` - the drilling reaching its bearing is invisible
 * to the gate that is supposed to prove it. This slice names the tunnels the drawn
 * tree already machines: the four rocker-shaft line bores (each bored through the five
 * bearing boots it runs through, and nowhere in the gaps between them) and the sixteen
 * pushrod guide bores. Every extent below is published - ohvRockerLayout().shafts,
 * ohvPushrods().rods, ohvCoverLayout().banks[].bootBands - never typed here.
 */

/** Shortest distance between two 3D segments: how far apart two machined tunnels are. */
function segGap(a0, a1, b0, b1) {
  const d = (p, q) => [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const u = d(a0, a1), v = d(b0, b1), w = d(b0, a0);
  const A = dot(u, u), E = dot(v, v), Cw = dot(u, v), D0 = dot(u, w), F0 = dot(v, w);
  const denom = A * E - Cw * Cw;
  let s = 0, t = 0;
  if (denom > 1e-12) s = Math.max(0, Math.min(1, (Cw * F0 - D0 * E) / denom));
  t = Math.max(0, Math.min(1, (Cw * s + F0) / E));
  s = Math.max(0, Math.min(1, (Cw * t - D0) / A));
  return Math.hypot(...d([a0[0] + u[0] * s, a0[1] + u[1] * s, a0[2] + u[2] * s],
    [b0[0] + v[0] * t, b0[1] + v[1] * t, b0[2] + v[2] * t]));
}

test('oil 8O-c: the OHV oracle names the four rocker-shaft tunnels and the sixteen guide tunnels its head machines', async () => {
  const L = ohvRockerLayout();
  const C = ohvCoverLayout();
  const P = ohvPushrods();
  const ohv = oilOracle('ohv');
  const dohc = oilOracle('dohc');
  const K = SPEC.variants.ohv.rocker;
  // a machined face is iron in this map, so the drawn surface has to sit ON the
  // published bore radius; 1e-4 cm is a hundredth of the thinnest published wall
  const CUT = 1e-4;
  const shaftName = (s) => `ohv-shaft-bore-${s.bank}-${s.valve}`;
  const guideName = (r) => `ohv-guide-bore-cyl${r.cyl}-${r.valve}`;
  const bad = [];
  const holeOf = (o, name) => o.holes.find((h) => h.name === name) ?? null;
  // what the map CLAIMS at a point, before classify lets the iron in front of it win:
  // a tunnel test that reaches past its published radius hides in that order
  const claims = (o, name, p) => holeOf(o, name)?.test(p) === true;

  // 1. the tunnels are named, one per published bore, and this variant names them alone
  const want = [...L.shafts.map(shaftName), ...P.rods.map(guideName)];
  const bankFrame = (bank, p) => ({
    x: p[0], a: p[1] * bankUp(bank)[1] + p[2] * bankUp(bank)[2], o: p[1] * bankOut(bank)[1] + p[2] * bankOut(bank)[2],
  });
  const world = (bank, a, o, x) => [x, a * bankUp(bank)[1] + o * bankOut(bank)[1], a * bankUp(bank)[2] + o * bankOut(bank)[2]];
  if (L.shafts.length !== 4) bad.push(`ohvRockerLayout() publishes ${L.shafts.length} shaft lines, this law maps 2 per bank`);
  if (P.rods.length !== 16) bad.push(`ohvPushrods() publishes ${P.rods.length} guide bores, the train has 16`);
  for (const n of want) if (!holeOf(ohv, n)) bad.push(`the ohv void map does not name ${n}`);
  for (const n of want) if (holeOf(dohc, n)) bad.push(`the dohc void map names ${n}, a bore only the OHV head machines`);
  for (const n of ['crankcase-void', 'main-bore-fore', 'main-bore-aft', 'ohv-cam-tunnel', ...SPEC.cylinders.map((c) => `bore-cyl${c.num}`)])
    if (!holeOf(ohv, n)) bad.push(`naming the head's bores lost the block void ${n}`);

  // 2. the drawn tree machines them: no drawn vertex of a boot or the guide gallery
  //    stands inside the bore that member is cast around
  const built = createHeads(mats(), SPEC.variants.ohv.id);
  built.group.updateMatrixWorld(true, true);
  const V = new THREE.Vector3();
  const frameVerts = (mesh, bank) => {
    const out = [];
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      V.fromBufferAttribute(mesh.geometry.attributes.position, i).applyMatrix4(mesh.matrixWorld);
      out.push(bankFrame(bank, [V.x, V.y, V.z]));
    }
    return out;
  };
  for (const bank of ['L', 'R']) {
    const shafts = L.shafts.filter((s) => s.bank === bank);
    for (const band of C.banks[bank].bootBands) {
      const mesh = built.group.getObjectByName(band.name);
      if (!mesh) { bad.push(`${band.name} is not drawn, so its bores are unmeasured`); continue; }
      const own = shafts.filter((s) => s.journals.some((jx) => jx >= band.x0 && jx <= band.x1));
      if (own.length !== 2) { bad.push(`${band.name}: ${own.length} shaft lines bore through it`); continue; }
      const verts = frameVerts(mesh, bank);
      for (const s of own) {
        const lo = Math.min(...verts.map((q) => Math.hypot(q.a - s.along, q.o - s.pivotOut)));
        if (lo < L.shaftBoreR - CUT)
          bad.push(`${band.name}: drawn iron stands ${lo.toFixed(4)} from the ${s.valve} shaft axis, inside its ${L.shaftBoreR.toFixed(4)} bore`);
        if (lo > L.shaftBoreR + CUT)
          bad.push(`${band.name}: its nearest iron to the ${s.valve} shaft axis is ${lo.toFixed(4)}, this member does not carry the ${L.shaftBoreR.toFixed(4)} bore it is published with`);
      }
    }
    const gal = built.group.getObjectByName(`pushrod-gallery-${bank}`);
    const rods = P.rods.filter((r) => r.bank === bank);
    if (!gal) bad.push(`pushrod-gallery-${bank} is not drawn, so its ${rods.length} guide bores are unmeasured`);
    else {
      const verts = frameVerts(gal, bank);
      for (const r of rods) {
        const lo = Math.min(...verts.map((q) => Math.hypot(q.x - r.x, q.o - r.out)));
        if (lo < P.boreRadius - CUT)
          bad.push(`pushrod-gallery-${bank}: drawn iron stands ${lo.toFixed(4)} from cyl${r.cyl}'s ${r.valve} guide axis, inside its ${P.boreRadius.toFixed(4)} bore`);
        if (lo > P.boreRadius + CUT)
          bad.push(`pushrod-gallery-${bank}: its nearest iron to cyl${r.cyl}'s ${r.valve} guide axis is ${lo.toFixed(4)}, no member carries this published bore`);
      }
    }
  }

  // 3. the named void is the published bore: its axis reads the void, the wall around it
  //    reads iron, and the member's own window bounds the void in the axis direction
  for (const s of L.shafts) {
    const name = shaftName(s);
    const bands = C.banks[s.bank].bootBands.filter((b) => s.x0 < b.x1 && s.x1 > b.x0);
    if (bands.length !== 5) bad.push(`${name}: ${bands.length} bearing boots bore it, the layout pairs five journal stations`);
    for (const jx of s.journals) {
      const b = bands.find((bb) => jx >= bb.x0 && jx <= bb.x1);
      if (!b) { bad.push(`${name}: journal x ${jx.toFixed(4)} stands in no drawn bearing boot`); continue; }
      // The tunnel still CLAIMS its own bore at the axis. What the map STATES there is
      // now the bearing-land oil space slice 8O-d feeds its journal: oil outranks void
      // in classify, so the fed land is what a route probe reads on the axis.
      const axisPoint = world(s.bank, s.along, s.pivotOut, jx);
      const land = `oil-land-${s.bank}-${s.valve}-${s.journals.indexOf(jx) + 1}`;
      if (!claims(ohv, name, axisPoint))
        bad.push(`${name}: its axis at journal ${jx.toFixed(4)} of ${b.name} no longer claims its own named tunnel`);
      const axis = ohv.classify(axisPoint);
      if (axis.state !== 'oil' || axis.name !== land)
        bad.push(`${name}: its axis at journal ${jx.toFixed(4)} of ${b.name} reads ${axis.state}:${axis.name ?? 'air'}, not the ${land} bearing land its feed opens in`);
      for (let k = 0; k < 8; k++) {
        const th = k * Math.PI / 4;
        const q = ohv.classify(world(s.bank, s.along + (L.shaftBoreR + K.castWall / 2) * Math.cos(th),
          s.pivotOut + (L.shaftBoreR + K.castWall / 2) * Math.sin(th), jx));
        if (q.state !== 'iron') bad.push(`${name}: at ${b.name} the wall at ${k * 45} deg reads ${q.state}:${q.name ?? 'air'}, not iron`);
      }
      // the boot's own iron name is the member this tunnel is bored through
      const wall = ohv.classify(world(s.bank, s.along, s.pivotOut + L.shaftBoreR + K.castWall / 2, jx));
      if (wall.state !== 'iron' || wall.name !== b.name)
        bad.push(`${name}: the wall outboard of journal ${jx.toFixed(4)} reads ${wall.state}:${wall.name ?? 'air'}, not ${b.name}'s iron`);
      // the claimed tunnel is the published bore: it reaches its radius, and it stops
      // inside the boot's cast wall instead of eating it
      for (let k = 0; k < 4; k++) {
        const th = k * Math.PI / 2;
        const at = (frac) => world(s.bank, s.along + (L.shaftBoreR * frac) * Math.cos(th),
          s.pivotOut + (L.shaftBoreR * frac) * Math.sin(th), jx);
        if (!claims(ohv, name, at(0.9)))
          bad.push(`${name}: the map does not claim its own bore ${L.shaftBoreR.toFixed(4)} off the axis at journal ${jx.toFixed(4)} / ${k * 90} deg`);
        if (claims(ohv, name, world(s.bank, s.along + (L.shaftBoreR + K.castWall * 0.4) * Math.cos(th),
          s.pivotOut + (L.shaftBoreR + K.castWall * 0.4) * Math.sin(th), jx)))
          bad.push(`${name}: the map claims bore space ${L.shaftBoreR.toFixed(4)} + ${(K.castWall * 0.4).toFixed(4)} off the axis at journal ${jx.toFixed(4)} / ${k * 90} deg, inside ${b.name}'s ${K.castWall.toFixed(4)} cm cast wall`);
      }
      for (const dx of [-(L.supportHalfWidth - 0.03), L.supportHalfWidth - 0.03, -(L.supportHalfWidth + 0.02), L.supportHalfWidth + 0.02]) {
        const inLand = Math.abs(dx) < L.supportHalfWidth;
        if (claims(ohv, name, world(s.bank, s.along, s.pivotOut, jx + dx)) !== inLand)
          bad.push(`${name}: at x ${(jx + dx).toFixed(4)} the map ${inLand ? 'drops' : 'names'} bore space ${Math.abs(dx).toFixed(2)} from journal ${jx.toFixed(4)}, and the published bearing land is ${L.supportHalfWidth.toFixed(2)} wide`);
      }
    }
    for (const x of [s.x0 - 0.3, s.x1 + 0.3, (C.banks[s.bank].bootBands[0].x1 + C.banks[s.bank].bootBands[1].x0) / 2]) {
      const q = ohv.classify(world(s.bank, s.along, s.pivotOut, x));
      if (q.state === 'void' && q.name === name)
        bad.push(`${name}: the tunnel names space at x ${x.toFixed(4)}, outside the boots that bore it (a shaft line is bored through five boots, not through the gaps between them)`);
    }
  }
  for (const r of P.rods) {
    const name = guideName(r);
    const a0 = r.bandFrom - r.bandLen / 2, a1 = r.bandFrom + r.bandLen / 2;
    const axis = ohv.classify(world(r.bank, (a0 + a1) / 2, r.out, r.x));
    if (axis.state !== 'void' || axis.name !== name)
      bad.push(`${name}: its axis reads ${axis.state}:${axis.name ?? 'air'}, not its own named tunnel`);
    for (let k = 0; k < 8; k++) {
      const th = k * Math.PI / 4;
      const q = ohv.classify(world(r.bank, (a0 + a1) / 2, r.out + (P.boreRadius + K.castWall / 2) * Math.sin(th),
        r.x + (P.boreRadius + K.castWall / 2) * Math.cos(th)));
      if (q.state !== 'iron') bad.push(`${name}: the hub wall at ${k * 45} deg reads ${q.state}:${q.name ?? 'air'}, not iron`);
    }
    for (const [tag, a] of [['floor', a0 - 0.2], ['crown', a1 + 0.2]]) {
      const q = ohv.classify(world(r.bank, a, r.out, r.x));
      if (q.state === 'void' && q.name === name)
        bad.push(`${name}: the tunnel runs ${tag}ward past its ${a0.toFixed(4)}..${a1.toFixed(4)} band to along ${a.toFixed(4)}`);
    }
    // the claimed tunnel is the published bore: it reaches its radius in the plane
    // perpendicular to the bore axis, and it stops inside the hub's cast wall
    for (let k = 0; k < 4; k++) {
      const th = k * Math.PI / 2;
      const at = (rad) => world(r.bank, (a0 + a1) / 2, r.out + rad * Math.sin(th), r.x + rad * Math.cos(th));
      if (!claims(ohv, name, at(P.boreRadius * 0.9)))
        bad.push(`${name}: the map does not claim its own bore ${P.boreRadius.toFixed(4)} off the axis at ${k * 90} deg`);
      if (claims(ohv, name, at(P.boreRadius + K.castWall * 0.4)))
        bad.push(`${name}: the map claims bore space ${(P.boreRadius + K.castWall * 0.4).toFixed(4)} off the axis at ${k * 90} deg, inside the hub's ${K.castWall.toFixed(4)} cm cast wall`);
    }
    for (const [tag, da, want] of [['floor', -r.bandLen / 2 + 0.03, true], ['floor', -r.bandLen / 2 - 0.02, false],
      ['crown', r.bandLen / 2 - 0.03, true], ['crown', r.bandLen / 2 + 0.02, false]]) {
      if (claims(ohv, name, world(r.bank, (a0 + a1) / 2 + da, r.out, r.x)) !== want)
        bad.push(`${name}: at along ${((a0 + a1) / 2 + da).toFixed(4)} the map ${want ? 'drops' : 'names'} bore space, and the machined pushrod band ends at ${a0.toFixed(4)}..${a1.toFixed(4)}`);
    }
  }

  // 4. no two machined tunnels intersect: their axes stay further apart than their radii
  const tunnels = [
    ...L.shafts.map((s) => ({ name: shaftName(s), r: L.shaftBoreR, p0: world(s.bank, s.along, s.pivotOut, s.x0), p1: world(s.bank, s.along, s.pivotOut, s.x1) })),
    ...P.rods.map((r) => ({ name: guideName(r), r: P.boreRadius, p0: world(r.bank, r.bandFrom - r.bandLen / 2, r.out, r.x), p1: world(r.bank, r.bandFrom + r.bandLen / 2, r.out, r.x) })),
  ];
  for (let i = 0; i < tunnels.length; i++) {
    for (let j = i + 1; j < tunnels.length; j++) {
      const a = tunnels[i], b = tunnels[j];
      const gap = segGap(a.p0, a.p1, b.p0, b.p1);
      if (gap < a.r + b.r)
        bad.push(`${a.name} and ${b.name}: their axes come ${gap.toFixed(4)} cm apart, less than their ${a.r.toFixed(4)} + ${b.r.toFixed(4)} radii - one bore would eat the other`);
    }
  }
  assert.deepEqual(bad, [], `${bad.length} clauses fail against the tunnels this head machines:\n  ${bad.join('\n  ')}`);
  console.log(`oil ohv tunnels: ${ohv.holes.length} named voids (${want.length} machined bores: ${L.shafts.length} shaft lines x 5 boots, ${P.rods.length} guide bores), ${dohc.holes.length} in the dohc map`);
});

/* ---- slice 8O-d (issue #75): the corridor the OHV head drills for its own twenty
 * rocker-shaft bearing lands, written RED first.
 *
 * 8O-c named the tunnels this head machines (4 shaft lines x 5 bearing lands, 16 guide
 * bores) and proved a drilling opens in one; nothing routes oil to them yet. This slice
 * publishes the route: the flank crown gallery the pump already fills -> a link up one
 * bearing column over the drum and through the deck passage -> a gallery bored in the
 * head's own deck rail band -> a riser up that column to the machined pushrod band plane
 * -> a band way along it -> one outlet into every land. Every waypoint is derived from
 * ohvRockerLayout() / ohvCoverLayout() / ohvPushrods() and SPEC.oil; none is typed.
 *
 * Measured before written, always at the real drilling radii against the drawn iron:
 *   tmp/8od-corridor.mjs -> tmp/v8-8od-corridor.out: 28 bores, 28 CLEAN, and every
 *     route re-probed with each allow entry it carries removed one at a time - the link
 *     needs only its own bank's outboard deck passage, the gallery, the riser and the
 *     band way need nothing at all (iron alone is enough), and each outlet needs nothing
 *     but the land cavity it opens in;
 *   tmp/8od-mid.mjs: a riser bored at a middle boot's own journal column reads open air
 *     x995 at 0.05 cm sampling in all four middle columns, which is why the four middle
 *     lands are fed laterally off the band way instead of straight up;
 *   tmp/8od-rail.mjs -> tmp/v8-8od-rail.out: on its own mid line the deck rail band is
 *     1.45 cm of iron, so the head gallery carries the 0.1 cm feed drilling (0.60/0.65 cm
 *     of wall past it) and NOT the block's 0.5 cm gallery radius (0.225 cm of wall).
 * The fed lands become oil spaces in the map - the step oil-gallery-lifter-* took in
 * 8O-a - because a fed land is a machined bore the drilling breaks into, and the
 * bore-clean law forbids a void or air allow entry.
 */

/** The bank frame one head way is measured in: x along the head, up and outboard. */
function bankFrames(bank) {
  const up = bankUp(bank), ou = bankOut(bank);
  return {
    bp: (x, a, oo) => [x, a * up[1] + oo * ou[1], a * up[2] + oo * ou[2]],
    at: (p) => ({ x: p[0], a: p[1] * up[1] + p[2] * up[2], o: p[1] * ou[1] + p[2] * ou[2] }),
  };
}

/** How far a point stands off a published polyline: 0 means the way opens inside it. */
function offPolyline(p, path) {
  let best = Infinity;
  for (let i = 0; i + 1 < path.length; i++) best = Math.min(best, onLeg(p, path[i], path[i + 1]).r);
  return best;
}

test('oil 8O-d: the OHV head drills its own supply corridor - a link up one bearing column, a gallery in its deck rail, a riser and a band way', async () => {
  const o = await O();
  const net = o.oilNetwork('ohv');
  const oracle = oilOracle('ohv');
  const L = ohvRockerLayout(), C = ohvCoverLayout(), P = ohvPushrods();
  const R = SPEC.oil.feedDrillR;
  const bad = [];

  // 1. the waypoints are published facts, derived from stand-offs this build already
  //    publishes rather than numbers chosen for the route
  assert.ok(SPEC.oil.shaftFeed, 'SPEC.oil names no shaftFeed block, so the head corridor has no published waypoints');
  const SF = SPEC.oil.shaftFeed;
  assert.equal(SF.standOffCm, SPEC.oil.lifterFeed.standOffCm,
    `a shaft feed stands ${SF.standOffCm} off the bore wall it opens in, not the published half-in stand off ${SPEC.oil.lifterFeed.standOffCm}`);
  assert.equal(SF.inboardRunCm, 2 * R, `the approach column stands ${SF.inboardRunCm} off the machined shaft bore, not two ${R} cm feed drillings`);
  assert.ok(SF.guideClrCm > 0 && SF.bossClearCm > 0 && SF.notchLeadCm > 0,
    `SPEC.oil.shaftFeed ${JSON.stringify(SF)} names no clearance for the guide bores, the machined top plane or the intake notch`);
  const guideOut = Math.min(...P.rods.map((r) => r.out));
  const spineOut = guideOut - P.boreRadius - R - SF.guideClrCm; // the column row, clear of every guide bore
  const bandAlong = (P.bandA0 + P.bandA1) / 2; // the machined pushrod band's own mid plane
  const soleUp = L.machinedTopA + SF.bossClearCm;
  const inRun = L.sides.exhaust.pivotOut - L.shaftBoreR - SF.inboardRunCm;
  const notch = L.sides.exhaust.along + L.shaftBoreR + VAR.ohv.rocker.castWall;

  // 2. four link ways (a supply link and a riser per bank) and four head galleries
  //    (the rail gallery and the band way per bank); the 8O-a crown link stays put
  const headLinks = net.links.filter((w) => /^oil-(link|riser)-ohv-head-[LR]$/.test(w.id));
  const galleries = net.headGalleries ?? [];
  assert.ok(net.links.some((w) => w.id === 'oil-link-ohv-crown'), 'the corridor census lost the 8O-a crown link');
  assert.equal(headLinks.length, 4, `the OHV network bores ${headLinks.length} head link ways, not a supply link and a riser per bank`);
  assert.equal(galleries.length, 4, `the OHV head carries ${galleries.length} bored gallery ways, not a rail gallery and a band way per bank`);
  assert.deepEqual(galleries.filter((g) => g.kind !== 'gallery').map((g) => `${g.id}=${g.kind}`), [],
    'a head gallery is published with a kind no gallery carries');

  for (const bank of ['L', 'R']) {
    const F = bankFrames(bank);
    const flank = net.galleries.find((g) => Math.sign(g.y) === Math.sign(bankOut(bank)[1]));
    const link = headLinks.find((w) => w.id === `oil-link-ohv-head-${bank}`);
    const riser = headLinks.find((w) => w.id === `oil-riser-ohv-head-${bank}`);
    const gallery = galleries.find((w) => w.id === `oil-gallery-head-${bank}`);
    const band = galleries.find((w) => w.id === `oil-band-ohv-head-${bank}`);
    for (const [tag, w] of [['link', link], ['riser', riser], ['gallery', gallery], ['band', band]])
      if (!w) bad.push(`${bank}: the head bores no ${tag} way (${tag === 'band' ? `oil-band-ohv-head-${bank}` : `oil-${tag}-ohv-head-${bank}`})`);
    if (!link || !riser || !gallery || !band) continue;

    // 3. one chain, each way claimed from the way before it, each bored at its own radius
    if (link.from !== flank.id) bad.push(`${link.id}: fed from ${link.from}, not from ${flank.id}, the crown gallery the pump fills on this flank`);
    if (gallery.from !== link.id) bad.push(`${gallery.id}: filled from ${gallery.from}, not from the link bored up into it`);
    if (riser.from !== gallery.id) bad.push(`${riser.id}: fed from ${riser.from}, not from the head gallery it stands in`);
    if (band.from !== riser.id) bad.push(`${band.id}: fed from ${band.from}, not from the riser that reaches its plane`);
    for (const [tag, w] of [['link', link], ['riser', riser], ['gallery', gallery], ['band', band]]) {
      // every way of this corridor is bored at the published radial shell way, the same
      // one the DOHC block's oil-link-<bank>-out-x* flank climbs carry: at SPEC.oil.railOut
      // the block jacket leaves a 0.1 cm web to a 0.1 cm drilling and eats a 0.3 cm one
      // (tmp/8od-water.mjs -> tmp/v8-8od-water.out, gated by test/block.test.mjs A1-G6 8E)
      const wantR = R;
      if (w.drillR !== wantR) bad.push(`${w.id}: bored at ${w.drillR}, not the published ${wantR} cm way`);
      if (w.path.length < 2) bad.push(`${w.id}: a head way with no drilling path`);
    }
    // the two ways bored straight along the head must span their own drilling; the link
    // and the riser are bored IN one column and are gated by their legs below
    for (const [tag, w] of [['gallery', gallery], ['band', band]])
      if (!(w.x0 < w.x1) || (w.x1 - w.x0) / 2 < R) bad.push(`${w.id}: the ${tag} spans x ${w.x0}..${w.x1}, no room for its own ${R} cm drilling`);
    if (Math.abs(link.x0 - link.x1) > EPS || Math.abs(link.x0 - link.path[0][0]) > EPS)
      bad.push(`${link.id}: spans x ${link.x0}..${link.x1}, not the single ${link.path[0][0].toFixed(4)} column plane it is bored in`);

    // 4. the link starts on the axis of the gallery it is fed from, walks the drum at the
    //    wall-band mid radius until the deck, then breaks into the deck passage and stands
    //    up into the rail band at its column
    if (Math.hypot(link.path[0][1] - flank.y, link.path[0][2] - flank.z) > EPS)
      bad.push(`${link.id}: starts ${Math.hypot(link.path[0][1] - flank.y, link.path[0][2] - flank.z).toFixed(4)} cm off the ${flank.id} gallery axis it is fed from`);
    const drum = link.path.filter((p) => F.at(p).a < B.deckA - EPS);
    const offDrum = drum.map((p) => Math.abs(Math.hypot(p[1], p[2]) - MID_R));
    if (drum.length < 3) bad.push(`${link.id}: crosses the drum in ${drum.length} points, not in legs of the published ${SPEC.oil.crownLinkStepDeg} degree step`);
    if (offDrum.length && Math.max(...offDrum) > EPS)
      bad.push(`${link.id}: leaves the ${MID_R} cm wall-band mid radius by ${Math.max(...offDrum).toFixed(4)} cm below the deck`);
    const mouth = link.path.slice(-3).map((p) => F.at(p));
    const legs = [
      ['deck passage leg', B.deckA + SPEC.oil.deckFaceClrCm, SPEC.oil.railOut],
      ['stand above the deck face', B.deckA + SPEC.oil.deckRiseCm, SPEC.oil.railOut],
      ['rail band mouth', SPEC.oil.railBand, SPEC.oil.railOut],
    ];
    mouth.forEach((q, i) => {
      const [tag, a, oo] = legs[i];
      if (Math.abs(q.a - a) > EPS || Math.abs(q.o - oo) > EPS)
        bad.push(`${link.id}: its ${tag} stands along ${q.a.toFixed(4)} out ${q.o.toFixed(4)}, not along ${a.toFixed(4)} out ${oo.toFixed(4)}`);
    });
    assert.deepEqual(link.allow ?? {}, { oil: [`oil-deck-passage-${bank}-out`] },
      `${link.id}: its allow list ${JSON.stringify(link.allow)} is not the one deck passage its leg crosses (tmp/v8-8od-corridor.out allow minimality)`);
    // the column is one of the five bearing boots this head casts, and it is the column
    // the riser climbs and the band way starts in
    const colX = link.path[0][0];
    const boot = C.banks[bank].bootBands.find((b) => Math.abs(colX - (b.x0 + b.x1) / 2) < EPS);
    if (!boot) bad.push(`${link.id}: column x ${colX.toFixed(4)} is not the centre line of a bearing boot this head casts`);
    if (Math.abs(riser.path[0][0] - colX) > EPS || Math.abs(riser.path[1][0] - colX) > EPS)
      bad.push(`${riser.id}: climbs columns x ${riser.path[0][0].toFixed(4)}/${riser.path[1][0].toFixed(4)}, not the ${colX.toFixed(4)} column the link bores`);

    // 5. the head gallery is bored in the deck rail band, and the rail band is only wide
    //    enough for the feed drilling - the block's gallery radius would break out
    for (const q of [F.at(gallery.path[0]), F.at(gallery.path[1])])
      if (Math.abs(q.a - SPEC.oil.railBand) > EPS || Math.abs(q.o - SPEC.oil.railOut) > EPS)
        bad.push(`${gallery.id}: its axis runs along ${q.a.toFixed(4)} out ${q.o.toFixed(4)}, not in the deck rail band at along ${SPEC.oil.railBand} out ${SPEC.oil.railOut}`);
    const walk = (x, oo, dir) => {
      let d = 0;
      while (d < 3 && oracle.classify(F.bp(x, SPEC.oil.railBand, oo + dir * d)).state === 'iron') d += 0.05;
      return d;
    };
    const mid = (gallery.x0 + gallery.x1) / 2;
    const outWall = walk(mid, SPEC.oil.railOut, 1), inWall = walk(mid, SPEC.oil.railOut, -1);
    if (Math.min(outWall, inWall) - R < STACK.housingWall - EPS)
      bad.push(`${gallery.id}: the rail band leaves ${inWall.toFixed(4)} and ${outWall.toFixed(4)} cm of iron past its ${R} cm drilling, less than the published ${STACK.housingWall} cm wall (tmp/v8-8od-rail.out)`);
    if (Math.min(outWall, inWall) - SPEC.oil.galleryR >= STACK.housingWall)
      bad.push(`${gallery.id}: the rail band is ${(outWall + inWall).toFixed(4)} cm of iron and would hold the ${SPEC.oil.galleryR} cm block gallery after all, so this way is bored at the wrong radius`);
    if (gallery.drillR !== R) bad.push(`${gallery.id}: the head gallery is bored at ${gallery.drillR}, not the ${R} cm feed drilling the rail band leaves a wall for`);

    // 6. the riser climbs the column to the machined pushrod band plane and the band way
    //    runs along it; neither may crowd a machined guide bore
    const top = F.at(riser.path.at(-1));
    if (Math.abs(top.a - bandAlong) > EPS || Math.abs(top.o - spineOut) > EPS)
      bad.push(`${riser.id}: tops out at along ${top.a.toFixed(4)} out ${top.o.toFixed(4)}, not at the guide band plane ${bandAlong.toFixed(4)} on the ${spineOut.toFixed(4)} column that keeps ${SF.guideClrCm} cm off its ${P.boreRadius} cm bores`);
    for (const q of [F.at(band.path[0]), F.at(band.path[1])])
      if (Math.abs(q.a - bandAlong) > EPS || Math.abs(q.o - spineOut) > EPS)
        bad.push(`${band.id}: runs at along ${q.a.toFixed(4)} out ${q.o.toFixed(4)}, not along the machined band mid plane ${bandAlong.toFixed(4)} on the ${spineOut.toFixed(4)} column`);
    if (offPolyline(riser.path.at(-1), band.path) > EPS)
      bad.push(`${band.id}: does not start on the ${riser.id} axis it is fed from (${offPolyline(riser.path.at(-1), band.path).toFixed(4)} cm off)`);
    if (!(band.x0 < colX && colX < band.x1)) bad.push(`${band.id}: spans x ${band.x0}..${band.x1}, which does not contain the ${colX.toFixed(4)} column the riser stands in`);
    for (const w of [riser, band, gallery]) {
      for (const p of w.path) {
        const q = F.at(p);
        for (const rod of P.rods.filter((r) => r.bank === bank)) {
          const d = Math.hypot(q.x - rod.x, q.o - rod.out);
          if (d < P.boreRadius + w.drillR + SF.guideClrCm - EPS)
            bad.push(`${w.id}: a leg stands ${d.toFixed(4)} off cyl${rod.cyl}'s ${rod.valve} guide axis, inside its ${P.boreRadius} cm bore plus this way's ${w.drillR} cm plus the published ${SF.guideClrCm} cm`);
        }
      }
    }

    // 7. the band way is necessary, not a second way for nothing: the four middle lands
    //    have no iron to riser through at their own columns (tmp/8od-mid.mjs)
    const midBoot = C.banks[bank].bootBands[2];
    for (const sh of L.shafts.filter((s) => s.bank === bank)) {
      const jx = sh.journals.find((j) => j >= midBoot.x0 && j <= midBoot.x1);
      if (jx === undefined) continue;
      const tipA = sh.along, tipO = sh.pivotOut;
      const direct = [F.bp(jx, SPEC.oil.railBand, SPEC.oil.railOut), F.bp(jx, SPEC.oil.railBand, spineOut),
        F.bp(jx, soleUp, spineOut), F.bp(jx, soleUp, inRun)];
      const last = direct.at(-1);
      const da = tipA - F.at(last).a, doo = tipO - F.at(last).o, dl = Math.hypot(da, doo);
      direct.push(F.bp(jx, tipA - da * ((L.shaftBoreR + SF.standOffCm) / dl), tipO - doo * ((L.shaftBoreR + SF.standOffCm) / dl)));
      const off = boreOffenders(oracle, direct, R, {});
      if (!off.some((s) => s.startsWith('air:')))
        bad.push(`${bank} ${sh.valve} journal x ${jx.toFixed(4)}: a riser at its own column reads ${off.join(', ') || 'CLEAN'}, so the band way that feeds this land in from the side is a second way for nothing`);
    }
  }
  assert.deepEqual(bad, [], `${bad.length} clauses fail against the corridor this head drills:\n  ${bad.join('\n  ')}`);
  console.log(`oil ohv corridor: ${headLinks.length} link ways and ${galleries.length} head galleries feed the ${L.shafts.reduce((n, s) => n + s.journals.length, 0)} bearing lands this head machines`);
});

test('oil 8O-d: every rocker-shaft bearing land this OHV head machines is fed once, and the fed land is the oil space its drilling opens in', async () => {
  const o = await O();
  const net = o.oilNetwork('ohv');
  const oracle = oilOracle('ohv');
  const L = ohvRockerLayout(), C = ohvCoverLayout(), P = ohvPushrods();
  const SF = SPEC.oil.shaftFeed;
  const K = VAR.ohv.rocker;
  const R = SPEC.oil.feedDrillR;
  const bad = [];
  const feeds = net.feeds.filter((f) => f.kind === 'shaft');
  // the bearing lands are the published journal stations of the four shaft lines, and
  // nothing else: ohvRockerLayout() places one journal per support of every rocker
  const lands = [];
  for (const s of L.shafts) s.journals.forEach((jx, i) => lands.push({ bank: s.bank, valve: s.valve, n: i + 1, jx, s }));
  const nameOf = (l) => `oil-land-${l.bank}-${l.valve}-${l.n}`;
  assert.equal(lands.length, 20, `ohvRockerLayout() publishes ${lands.length} bearing lands, not 4 shaft lines x 5 journal stations`);
  assert.equal(feeds.length, lands.length, `the OHV network bores ${feeds.length} shaft feed ways for the ${lands.length} bearing lands its rocker layout publishes`);
  assert.deepEqual(feeds.map((f) => f.id).sort(), lands.map((l) => `oil-feed-shaft-${l.bank}-${l.valve}-${l.n}`).sort(),
    'a shaft feed is not named after the bearing land its drilling opens in');
  const guideOut = Math.min(...P.rods.map((r) => r.out));
  const spineOut = guideOut - P.boreRadius - R - SF.guideClrCm;
  const bandAlong = (P.bandA0 + P.bandA1) / 2;
  const soleUp = L.machinedTopA + SF.bossClearCm;
  const inRun = L.sides.exhaust.pivotOut - L.shaftBoreR - SF.inboardRunCm;
  const notch = L.sides.exhaust.along + L.shaftBoreR + K.castWall;
  const headWays = [...(net.headGalleries ?? []), ...net.links];

  for (const l of lands) {
    const F = bankFrames(l.bank);
    const f = feeds.find((x) => x.bank === l.bank && x.valve === l.valve && Math.abs(x.x - l.jx) < EPS);
    if (!f) { bad.push(`${l.bank} ${l.valve} journal x ${l.jx.toFixed(4)}: no shaft feed names this bearing land`); continue; }
    if (f.drillR !== R) bad.push(`${f.id}: bored at ${f.drillR}, not the published ${R} cm feed drilling`);
    const boot = C.banks[l.bank].bootBands.find((b) => l.jx >= b.x0 && l.jx <= b.x1);
    if (!boot) { bad.push(`${l.bank} ${l.valve} journal x ${l.jx.toFixed(4)}: no bearing boot this head casts contains it`); continue; }
    // 1. it is fed from a head way on its own bank that spans its journal, and it
    //    opens on that way's axis
    const feeder = headWays.find((w) => w.id === f.from);
    if (!feeder) bad.push(`${f.id}: fed from ${f.from}, which is not a way this head bores`);
    else {
      if (!feeder.id.endsWith(`-${l.bank}`)) bad.push(`${f.id}: fed from ${feeder.id}, a way on the other bank`);
      if (feeder.x0 - EPS > l.jx || feeder.x1 + EPS < l.jx)
        bad.push(`${f.id}: opens in ${feeder.id}, which spans x ${feeder.x0.toFixed(4)}..${feeder.x1.toFixed(4)} and not its journal x ${l.jx.toFixed(4)}`);
      const d = offPolyline(f.path[0], feeder.path);
      if (d > EPS) bad.push(`${f.id}: starts ${d.toFixed(4)} cm off the ${feeder.id} axis, so it does not open in the way it is fed from`);
    }
    // 2. it is bored in its journal's own column plane, stands above the plane the
    //    shaft bores are machined to, turns inboard clear of the machined bore, and
    //    the intake row comes over the exhaust line's cast wall
    const strays = f.path.filter((p) => Math.abs(p[0] - l.jx) > EPS).map((p) => p[0].toFixed(4));
    if (strays.length) bad.push(`${f.id}: leaves its ${l.jx.toFixed(4)} cm column plane at x ${[...new Set(strays)].join(', ')}`);
    const rows = f.path.map((p) => F.at(p));
    const near = (q, a, oo) => Math.abs(q.a - a) < EPS && Math.abs(q.o - oo) < EPS;
    if (!rows.some((q) => near(q, soleUp, spineOut)))
      bad.push(`${f.id}: never turns at along ${soleUp.toFixed(4)} out ${spineOut.toFixed(4)}, ${SF.bossClearCm} cm above the ${L.machinedTopA.toFixed(4)} plane its shaft bores are machined to`);
    if (!rows.some((q) => Math.abs(q.o - inRun) < EPS))
      bad.push(`${f.id}: never stands on the ${inRun.toFixed(4)} out column, the ${SF.inboardRunCm.toFixed(4)} cm inboard of the machined bore its approach runs in`);
    if (l.valve === 'intake' && !rows.some((q) => near(q, notch + SF.notchLeadCm, inRun)))
      bad.push(`${f.id}: its intake row never drops past along ${notch.toFixed(4)}, the exhaust line's ${L.shaftBoreR.toFixed(2)} bore plus ${K.castWall.toFixed(2)} cm cast wall plus the published ${SF.notchLeadCm.toFixed(2)} cm lead`);
    if (l.valve === 'exhaust' && rows.some((q) => q.a > notch))
      bad.push(`${f.id}: an exhaust row climbs past along ${notch.toFixed(4)}, where only the intake line stands`);
    // 3. its terminal is half in the land it feeds, on the published stand off
    const tip = F.at(f.path.at(-1));
    const off = Math.hypot(tip.a - l.s.along, tip.o - l.s.pivotOut);
    const want = L.shaftBoreR + SF.standOffCm;
    if (Math.abs(off - want) > EPS)
      bad.push(`${f.id}: its terminal stands ${off.toFixed(4)} cm off the ${l.bank} ${l.valve} shaft axis, not the published ${want.toFixed(4)}`);
    const pen = L.shaftBoreR - (off - f.drillR);
    if (Math.abs(pen - SF.standOffCm) > EPS)
      bad.push(`${f.id}: its ${f.drillR} cm drilling penetrates the ${L.shaftBoreR} cm machined bore wall by ${pen.toFixed(4)} cm, not the published ${SF.standOffCm} cm stand off`);
    // 4. the land it feeds is a named oil space: the machined bore cavity the drilling
    //    breaks into, bounded by the published bearing land
    const space = oracle.spaces.find((s) => s.name === nameOf(l)) ?? null;
    if (!space) { bad.push(`${nameOf(l)}: the map names no oil space for the bearing land this drilling feeds`); continue; }
    const axis = oracle.classify(F.bp(l.jx, l.s.along, l.s.pivotOut));
    if (axis.state !== 'oil' || axis.name !== nameOf(l))
      bad.push(`${nameOf(l)}: its land axis at x ${l.jx.toFixed(4)} reads ${axis.state}:${axis.name ?? 'air'}, not this bearing land's oil space`);
    const at = (rad, th, dx = 0) => F.bp(l.jx + dx, l.s.along + rad * Math.cos(th), l.s.pivotOut + rad * Math.sin(th));
    for (let k = 0; k < 4; k++) {
      const th = k * Math.PI / 2;
      if (!space.test(at(L.shaftBoreR * 0.9, th)))
        bad.push(`${nameOf(l)}: the map claims no land cavity ${L.shaftBoreR.toFixed(4)} x 0.9 off the axis at ${k * 90} deg`);
      if (space.test(at(L.shaftBoreR + K.castWall * 0.4, th)))
        bad.push(`${nameOf(l)}: the map claims land space ${L.shaftBoreR.toFixed(4)} + ${(K.castWall * 0.4).toFixed(4)} off the axis at ${k * 90} deg, inside the boot's ${K.castWall.toFixed(4)} cm cast wall`);
    }
    for (const dx of [-(L.supportHalfWidth - 0.03), L.supportHalfWidth - 0.03, -(L.supportHalfWidth + 0.02), L.supportHalfWidth + 0.02]) {
      if (space.test(at(0, 0, dx)) !== Math.abs(dx) < L.supportHalfWidth)
        bad.push(`${nameOf(l)}: at x ${(l.jx + dx).toFixed(4)} the map ${Math.abs(dx) < L.supportHalfWidth ? 'drops' : 'names'} land space, and the published bearing land is ${L.supportHalfWidth.toFixed(2)} cm wide`);
    }
    assert.deepEqual(f.allow ?? {}, { oil: [nameOf(l)] },
      `${f.id}: its allow list ${JSON.stringify(f.allow)} is not the bearing land it opens in (tmp/v8-8od-corridor.out allow minimality)`);
    // 5. the drilling is bored through the bearing boot its journal stands in
    if (f.part !== boot.name)
      bad.push(`${f.id}: is bored in "${f.part}", not the ${boot.name} bearing boot its journal x ${l.jx.toFixed(4)} stands in`);
    const chain = o.provenance('ohv', f.id);
    if (chain.at(0).id !== 'oil-pump') bad.push(`${f.id}: does not trace back to the pump (${chain.map((c) => c.id).join(' <- ')})`);
    if (feeder && !chain.some((c) => c.id === feeder.id)) bad.push(`${f.id}: its provenance ${chain.map((c) => c.id).join(' <- ')} skips the ${feeder.id} it is fed from`);
  }
  assert.equal(new Set(feeds.map((f) => `${f.bank}@${f.valve}@${f.x.toFixed(6)}`)).size, feeds.length,
    'a bearing land is fed more than once');
  assert.deepEqual(bad, [], `${bad.length} clauses fail against the ${lands.length} bearing lands this head feeds:\n  ${bad.join('\n  ')}`);
  console.log(`oil ohv shaft feeds: ${feeds.length} ways, ${new Set(feeds.map((f) => f.from)).size} head ways, every tip ${L.shaftBoreR.toFixed(2)} + ${SF.standOffCm.toFixed(2)} off its shaft line`);
});
