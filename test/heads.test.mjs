// Heads unit - written RED first. Contract:
// - two head castings standing on the block deck through a copper head gasket
// - 24 valve guides + seat inserts exactly on the timing.js seat/axis points
// - machined spring seats exactly where the valvetrain springs actually sit
// - cam-cover ceiling derived from spec constants, clearing every rotating lobe
// - bucket bores that retain every bucket at every lift
// - 36 cam bearing columns on the cam axis line: a split, line-bored tunnel
//   (src/engine/bearings.js) - cradle half cast integral, cap half on a tab pair,
//   a replaceable shell bored around the journal in each half
// - 48 head bolts at deckBoltRadius, clear of the bores
// - 12 plug bosses bored concentric on the 12 cylinder axes over the plug's whole
//   threaded reach, each keeping SPEC.plug.wallCasting of iron and fused into the
//   bucket-bore collars beside it (slice 2J, issue #119)
// - nothing pokes through the cover, nothing inside the sprocket band, every
//   casting solid connected, static/dynamic piston clearances proven.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  SPEC, DEG, STATION_JOINTS_X, bankUp, bankOut, bankPoint, camAxisBank, camAxisStation, HEAD_TOP_A, PLUG_BOSS_A,
} from '../src/engine/spec.js';
import {
  valveAxisDir, valveSeatPoint, camAxisPoint, pistonAlong, valveLift,
} from '../src/engine/timing.js';
import { bearingStack } from '../src/engine/bearings.js';

const H = SPEC.head;
const B = SPEC.block;
const C = SPEC.crank;
const CAM = SPEC.cam;
const V = SPEC.valves;
const P = SPEC.plug;
const valves = ['intake', 'exhaust'];

const mats = {};
for (const n of ['castAluminumHead', 'copperGasket', 'fastenerSteel', 'bearingShell',
  'valveIntake', 'valveExhaust', 'chainSteel']) { mats[n] = new THREE.MeshStandardMaterial({ name: n }); }

async function buildHeads() {
  const { createHeads } = await import('../src/render/heads.js');
  return createHeads(mats);
}
async function buildValvetrain() {
  const { createValvetrain } = await import('../src/render/valvetrain.js');
  return createValvetrain(mats);
}

const bankVectors = (bank) => ({
  up: new THREE.Vector3().fromArray(bankUp(bank)),
  out: new THREE.Vector3().fromArray(bankOut(bank)),
});
const alongOf = (v, bank, p) => p.dot(v.up);
const outOf = (v, bank, p) => p.dot(v.out);
// Tolerance for dimensions measured off a baked rotation (alignYTo quaternion +
// lathe trig): 0.0001 cm = 1 micron, far under anything machinable. Axis-aligned
// box faces are exact and keep their own 1e-6 checks.
const EPS = 1e-4;
const BAND = SPEC.crank.sprocket.x0; // 39.8: first cam chain sprocket plane
const camAlongA = (bank) => camAxisBank(bank, 'intake')[0];
const camOutA = (bank, valve) => camAxisBank(bank, valve)[1];
const seatVec = (cyl, valve) => {
  const s = valveSeatPoint(cyl, valve);
  return new THREE.Vector3(s.x, s.y, s.z);
};

/**
 * World-space vertex list of a baked single-level mesh. Each vertex must be a
 * distinct Vector3: aliasing one scratch vector made every measured span
 * collapse onto the last vertex.
 */
function verts(mesh) {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.attributes.position;
  const arr = [];
  for (let i = 0; i < pos.count; i++) {
    arr.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
  }
  return arr;
}
/** World vertices of every mesh under a group (covers, gaskets). */
function vertsOf(group) {
  const arr = [];
  group.traverse((o) => { if (o.isMesh) arr.push(...verts(o)); });
  return arr;
}
/** Axial (s) and radial (r) coordinates around a seat point along a valve axis. */
function axial(p, seat, d) {
  const s = p.clone().sub(seat).dot(d);
  const r = p.clone().sub(seat).addScaledVector(d, -s).length();
  return { s, r };
}

// Per bank of six: two rails, two end chimneys plus one runner web per exhaust
// pair, twelve bucket stays, one boss/web/cap and two clamps per cam bearing on
// both cam lines, one girder bridge per interior joint on both lines, five
// valve-row solids per valve, and one bored plug boss per cylinder (issue #119).
const KIND_COUNTS = {
  rail: 2,
  chimney: 2 + B.stations.length / 2,
  floor: 12, guide: 12, seatRing: 12, springtube: 12, bucketbore: 12,
  plugboss: B.stations.length,
  bridge: 2 * STATION_JOINTS_X.length,
  stay: B.stations.length * 2,
  // a split, line-bored tunnel per cam bearing: cradle half in the casting, cap half
  // on its tab pair (2 tabs each side of the bore), one replaceable shell per half
  cradle: 2 * SPEC.cam.bearings.length,
  bossweb: 2 * SPEC.cam.bearings.length,
  cap: 2 * SPEC.cam.bearings.length,
  tab: 8 * SPEC.cam.bearings.length,
  shell: 4 * SPEC.cam.bearings.length,
};
const PER_BANK = Object.values(KIND_COUNTS).reduce((a, b) => a + b, 0);

test(`heads build contract: 2 castings x ${PER_BANK} solids, 24 guides + seat inserts, 12 plug bosses, 4 covers, 2 gaskets, 48 bolts`, async () => {
  const { group } = await buildHeads();
  assert.equal(group.name, 'heads');
  let bolts = 0;
  for (const bank of ['L', 'R']) {
    const head = group.getObjectByName(`head-${bank}`);
    assert.ok(head, `head-${bank} missing`);
    const kinds = {};
    head.traverse((o) => {
      if (!o.isMesh) return;
      kinds[o.userData.kind] = (kinds[o.userData.kind] ?? 0) + 1;
    });
    for (const [kind, want] of Object.entries(KIND_COUNTS)) {
      assert.equal(kinds[kind] ?? 0, want, `head-${bank} ${kind}: got ${kinds[kind] ?? 0} want ${want}`);
    }
    for (const valve of valves) {
      const cover = group.getObjectByName(`cam-cover-${bank}-${valve}`);
      assert.ok(cover, `cam-cover-${bank}-${valve} missing`);
      let meshes = 0;
      cover.traverse((o) => { if (o.isMesh) meshes += 1; });
      assert.equal(meshes, 5, `cam-cover-${bank}-${valve} meshes`);
    }
    const gasket = group.getObjectByName(`gasket-${bank}`);
    assert.ok(gasket, `gasket-${bank} missing`);
    let rings = 0;
    gasket.traverse((o) => {
      if (!o.isMesh) return;
      rings += 1;
      assert.equal(o.material.name, 'copperGasket');
    });
    assert.equal(rings, B.stations.length, `gasket-${bank} rings`);
  }
  let guides = 0;
  group.traverse((o) => {
    if (/^guide-cyl\d+-(intake|exhaust)$/.test(o.name)) guides += 1;
    if (o.isInstancedMesh && o.name === 'head-bolts') { assert.equal(o.count, 4 * SPEC.cylinders.length); bolts = o.count; }
  });
  assert.equal(guides, 2 * SPEC.cylinders.length, 'valve guides');
  assert.equal(bolts, 4 * SPEC.cylinders.length, 'head bolt instances');
});

test('castings stand on the deck through the gasket; rails carry the full gasket footprint', async () => {
  const { group } = await buildHeads();
  const want = B.deckA + H.gasketT;
  for (const bank of ['L', 'R']) {
    const v = bankVectors(bank);
    const head = group.getObjectByName(`head-${bank}`);
    head.traverse((o) => {
      if (!o.isMesh) return;
      // chamber-side hardware legitimately hangs below the head deck face:
      // the seat insert IS the seat plane (deck level) and its outboard disc
      // edge droops into the machined liner pocket; the guide sits in it.
      if (o.userData.kind === 'seatRing' || o.userData.kind === 'guide') return;
      for (const p of verts(o)) {
        assert.ok(alongOf(v, bank, p) > want - 1e-6, `head-${bank} ${o.name} pokes below the gasket top`);
      }
    });
    let rails = 0;
    head.traverse((o) => {
      if (o.userData.kind !== 'rail') return;
      rails += 1;
      const vs = verts(o);
      const lo = Math.min(...vs.map((p) => alongOf(v, bank, p)));
      const oMin = Math.min(...vs.map((p) => outOf(v, bank, p)));
      const oMax = Math.max(...vs.map((p) => outOf(v, bank, p)));
      const xMin = Math.min(...vs.map((p) => p.x));
      const xMax = Math.max(...vs.map((p) => p.x));
      assert.ok(Math.abs(lo - want) < 1e-6, `rail bottom along ${lo} != deck + gasket ${want}`);
      // one rail per side of the bore row: each carries the gasket band on
      // its side, so the out span is +/-[gasketId..gasketOd] sign-normalised
      const sLo = Math.min(Math.abs(oMin), Math.abs(oMax));
      const sHi = Math.max(Math.abs(oMin), Math.abs(oMax));
      assert.ok(Math.abs(sLo - H.gasketId) < 1e-6 && Math.abs(sHi - H.gasketOd) < 1e-6,
        `rail out span ${oMin}..${oMax} != gasket footprint +-${H.gasketId}..${H.gasketOd}`);
      assert.ok(Math.abs(xMin + (B.stations[0] + B.pitch / 2)) < 1e-6 &&
        Math.abs(xMax - (B.stations[0] + B.pitch / 2)) < 1e-6, `rail x ${xMin}..${xMax} != deck ends`);
    });
    assert.equal(rails, 2);
    // A head gasket bore is a full ring about its bore axis, so its extent is
    // measured as a radius from that axis, not as an out span.
    const gasket = group.getObjectByName(`gasket-${bank}`);
    gasket.traverse((o) => {
      if (!o.isMesh) return;
      // head meshes bake their geometry (position stays at the origin), so the
      // station comes from the measured bbox centre, not from mesh.position
      const bb = new THREE.Box3().setFromObject(o);
      const cx = (bb.min.x + bb.max.x) / 2;
      const st = B.stations.reduce((a, s) => (Math.abs(cx - s) < Math.abs(cx - a) ? s : a), B.stations[0]);
      const rad = (p) => Math.hypot(outOf(v, bank, p), p.x - st);
      const vs = verts(o);
      const lo = Math.min(...vs.map((p) => alongOf(v, bank, p)));
      const hi = Math.max(...vs.map((p) => alongOf(v, bank, p)));
      const rMin = Math.min(...vs.map(rad));
      const rMax = Math.max(...vs.map(rad));
      assert.ok(Math.abs(lo - B.deckA) < EPS, `gasket bottom ${lo} != block deck ${B.deckA}`);
      assert.ok(Math.abs(hi - want) < EPS, `gasket top ${hi} != head face ${want}`);
      assert.ok(Math.abs(rMin - H.gasketId) < EPS && Math.abs(rMax - H.gasketOd) < EPS,
        `gasket bore radius ${rMin}..${rMax} != ${H.gasketId}..${H.gasketOd}`);
      assert.ok(rMin > SPEC.piston.radius, `gasket inner edge ${rMin} must clear the ${SPEC.piston.radius} piston at TDC`);
      assert.ok(rMax < H.gasketId + 2.0, `gasket ${rMax} must stay under the deck rails`);
    });
  }
});

test('24 guides sit exactly on the valve axes and seats; spring seats sit exactly where the springs sit', async () => {
  const { group } = await buildHeads();
  const vt = await buildValvetrain();
  vt.update(0);
  for (const cyl of SPEC.cylinders) {
    for (const valve of valves) {
      const guide = group.getObjectByName(`guide-cyl${cyl.num}-${valve}`);
      const ring = group.getObjectByName(`seat-cyl${cyl.num}-${valve}`);
      const floor = group.getObjectByName(`springfloor-cyl${cyl.num}-${valve}`);
      assert.ok(guide && ring && floor, `guide/seat/floor cyl ${cyl.num} ${valve} missing`);
      const seat = seatVec(cyl, valve);
      const d = new THREE.Vector3().fromArray(valveAxisDir(cyl, valve));
      const g = { sMin: Infinity, sMax: -Infinity, rMin: Infinity, rMax: -Infinity };
      for (const p of verts(guide)) {
        const a = axial(p, seat, d);
        g.sMin = Math.min(g.sMin, a.s); g.sMax = Math.max(g.sMax, a.s);
        g.rMin = Math.min(g.rMin, a.r); g.rMax = Math.max(g.rMax, a.r);
      }
      assert.ok(Math.abs(g.sMin - 0.4) < EPS && Math.abs(g.sMax - (0.4 + H.guideLength)) < EPS,
        `guide cyl ${cyl.num} ${valve} spans s ${g.sMin}..${g.sMax}, want 0.4..${0.4 + H.guideLength}`);
      assert.ok(Math.abs(g.rMin - H.guideBoreR) < EPS, `guide bore r ${g.rMin} != ${H.guideBoreR}`);
      assert.ok(g.rMin > H.stemRadius + 0.05 && g.rMin - H.stemRadius < 0.25, `guide bore ${g.rMin} vs stem ${H.stemRadius}`);
      let fMin = Infinity, fMax = -Infinity;
      for (const p of verts(floor)) {
        const s = axial(p, seat, d).s;
        fMin = Math.min(fMin, s); fMax = Math.max(fMax, s);
      }
      assert.ok(Math.abs(fMax - H.guideLength) < EPS, `spring seat ${fMax} != guideLength ${H.guideLength}`);
      assert.ok(Math.abs(fMin - (H.guideLength - H.floorT)) < EPS, `floor bottom ${fMin}`);
      let ringBottom = Infinity;
      for (const p of verts(ring)) ringBottom = Math.min(ringBottom, axial(p, seat, d).s);
      assert.ok(Math.abs(ringBottom) < EPS, `seat insert bottom ${ringBottom} != valve seat plane 0`);
      const spring = vt.group.getObjectByName(`spring-cyl${cyl.num}-${valve}`);
      assert.ok(spring, 'matching spring missing');
      let springBottom = Infinity;
      for (const p of verts(spring)) springBottom = Math.min(springBottom, axial(p, seat, d).s);
      // the bottom coil wire dips slightly into its machined seat: that is the spring sitting on it
      assert.ok(springBottom > H.guideLength - V.springWireRadius - 0.05 &&
        springBottom < H.guideLength + 0.35,
        `spring bottom ${springBottom} not on the machined seat at ${H.guideLength}`);
    }
  }
});

test('cam covers: top face exactly at HEAD_TOP_A, ceiling clears every rotating lobe, nothing in the sprocket band', async () => {
  const vt = await buildValvetrain();
  const heads = await buildHeads();
  const noseR = H.camBaseRadius + V.maxLift;
  for (const bank of ['L', 'R']) {
    const v = bankVectors(bank);
    const camA = camAlongA(bank);
    for (const valve of valves) {
      const cover = heads.group.getObjectByName(`cam-cover-${bank}-${valve}`);
      assert.ok(cover, `cam-cover-${bank}-${valve} missing`);
      const oCam = camOutA(bank, valve);
      const vs = vertsOf(cover);
      const top = Math.max(...vs.map((p) => alongOf(v, bank, p)));
      assert.ok(Math.abs(top - HEAD_TOP_A) < 1e-3, `cover top ${top} != HEAD_TOP_A ${HEAD_TOP_A}`);
      const ceil = cover.userData.ceilingA;
      assert.ok(Math.abs(top - H.coverPlate - ceil) < 1e-3, `ceiling ${ceil} vs top ${top} - plate ${H.coverPlate}`);
      assert.ok(ceil > camA + H.camJournalRadius + 0.1, `ceiling ${ceil} does not clear the journal top`);
      for (const p of vs) {
        const r = Math.hypot(alongOf(v, bank, p) - camA, outOf(v, bank, p) - oCam);
        assert.ok(r >= noseR + 0.15, `cover ${cover.name} intrudes on the cam sweep (r ${r} < ${noseR + 0.15})`);
        assert.ok(Math.abs(p.x) <= BAND - 0.04, `cover ${cover.name} x ${p.x} inside the sprocket band`);
      }
      // every lobe nose stays under this cover's ceiling
      for (const cyl of SPEC.cylinders.filter((c) => c.bank === bank)) {
        const lobe = vt.group.getObjectByName(`lobe-cyl${cyl.num}-${valve}`);
        assert.ok(lobe, `lobe cyl ${cyl.num} ${valve} missing`);
        const lo = new THREE.Vector3();
        lobe.getWorldPosition(lo);
        if (Math.abs(alongOf(v, bank, lo) - camA) < 2.0) {
          for (const p of verts(lobe)) {
            assert.ok(alongOf(v, bank, p) < ceil - 0.3,
              `lobe cyl ${cyl.num} ${valve} pokes through the cover ceiling ${ceil}`);
          }
        }
      }
    }
  }
});

test('36 cam bearing columns are a split, line-bored tunnel on the cam axis: a cradle half cast integral, a cap half on its tab pair, a replaceable shell in each half', async () => {
  const { group } = await buildHeads();
  const vt = await buildValvetrain();
  const ST = bearingStack(); // src/engine/bearings.js: the one published wall set
  const rows = [];
  for (const bank of ['L', 'R']) {
    const v = bankVectors(bank);
    const head = group.getObjectByName(`head-${bank}`);
    const castKind = (kind) => {
      const out = [];
      head.traverse((o) => { if (o.isMesh && o.userData.kind === kind) out.push(o); });
      return out;
    };
    // the closed 360 deg boss and its bearing clamps are exactly what A1-G7 replaces
    for (const kind of ['boss', 'clamp'])
      assert.equal(castKind(kind).length, 0,
        `head-${bank} still carries ${castKind(kind).length} part(s) of kind ${kind}: a closed ring around the cam line and a collar clamped onto a bearing cannot exist in a tunnel this row splits - the cradle/cap pair replaces them`);
    for (const kind of ['cradle', 'cap', 'tab', 'shell', 'bossweb'])
      assert.equal(castKind(kind).length, KIND_COUNTS[kind], `head-${bank} ${kind}: got ${castKind(kind).length} want ${KIND_COUNTS[kind]}`);

    for (const valve of valves) {
      const camA = camAlongA(bank);
      const oCam = camOutA(bank, valve);
      const radial = (p) => Math.hypot(alongOf(v, bank, p) - camA, outOf(v, bank, p) - oCam);
      const azOf = (p) => {
        const a = alongOf(v, bank, p) - camA, o = outOf(v, bank, p) - oCam;
        return (Math.atan2(o, a) / DEG + 360) % 360; // 0 crown-ward, 180 deck-ward
      };
      for (const bx of CAM.bearings) {
        const cradle = castKind('cradle').find((m) => m.userData.bx === bx && m.userData.valve === valve);
        const cap = castKind('cap').find((m) => m.userData.bx === bx && m.userData.valve === valve);
        assert.ok(cradle, `cradle half of the ${bank} ${valve} tunnel at x ${bx} missing`);
        assert.ok(cap, `cap half of the ${bank} ${valve} tunnel at x ${bx} missing`);
        assert.ok(cap.userData.boltOn === true, `${cap.name} carries bore but is not marked boltOn: the crown half of a split tunnel is the part that comes off`);
        assert.ok(cradle.userData.boltOn !== true, `${cradle.name} is marked boltOn: the cradle half is cast integral with the head`);

        const inColumn = (m) => {
          const bb = new THREE.Box3().setFromObject(m);
          return bb.max.x >= bx - ST.tunnelHalf - EPS && bb.min.x <= bx + ST.tunnelHalf + EPS;
        };
        // 1. both halves are bored to one published radius, and only those two halves
        //    machine that bore: a third part holding it is a bushing cast into the head.
        const owners = [];
        head.traverse((o) => {
          if (!o.isMesh || o.userData.kind === 'shell' || !inColumn(o)) return;
          const vs = verts(o);
          const on = vs.filter((p) => Math.abs(radial(p) - ST.tunnelR) < 0.02);
          // Iron inside the bore radius is forbidden over the bearing width proper. The one
          // place a column may carry iron deeper than its own bore is the axial clamp band
          // at each window end, and that band is measured at the journal bore by the clamp
          // law below - never over the width a shell actually runs on.
          const inside = vs.filter((p) => radial(p) < ST.tunnelR - 0.02 && Math.abs(p.x - bx) <= CAM.bearingHalf);
          assert.equal(inside.length, 0,
            `${o.name} stands ${(ST.tunnelR - Math.min(...inside.map(radial))).toFixed(4)} cm inside the ${ST.tunnelR} cm tunnel bore within the ${2 * CAM.bearingHalf} cm bearing width at ${bank} ${valve} x ${bx}: a column holding material at its own bore radius over the bearing width is a bushing, not a bearing`);
          if (on.length) owners.push({ name: o.name, kind: o.userData.kind, bore: Math.min(...on.map(radial)) });
        });
        const boreOwners = owners.filter((o) => ['cradle', 'cap'].includes(o.kind));
        assert.equal(boreOwners.length, 2,
          `${bank} ${valve} x ${bx}: ${boreOwners.length} part(s) machine the cam tunnel bore [${owners.map((o) => o.name).join(', ')}]. A split, line-bored tunnel is machined by two halves against one cutter: a cradle in the casting and a cap that comes off.`);
        for (const o of boreOwners)
          assert.ok(Math.abs(o.bore - ST.tunnelR) < EPS,
            `${o.name} bores at ${o.bore.toFixed(6)} cm, the published tunnel line is ${ST.tunnelR} = journal ${ST.journalR} + film ${ST.oilFilm} + shell wall ${ST.shellWall} + machining allowance ${ST.boreClr}`);
        assert.ok(Math.abs(boreOwners[0].bore - boreOwners[1].bore) < EPS,
          `${bank} ${valve} x ${bx}: the two halves of one line bore stand at ${boreOwners[0].bore} and ${boreOwners[1].bore} cm apart - line-boring cuts both to one radius with the same cutter`);

        // 2. the split: one plane through the cam axis, one half each side of it
        for (const [m, side] of [[cradle, -1], [cap, 1]]) {
          const off = verts(m).map((p) => (alongOf(v, bank, p) - camA) * side);
          assert.ok(Math.max(...off) >= ST.tunnelR - 0.02,
            `${m.name} does not reach ${ST.tunnelR} cm to its side of the split plane through the cam axis`);
          assert.ok(Math.min(...off) > -EPS,
            `${m.name} crosses the split plane through the cam axis by ${(-Math.min(...off)).toFixed(4)} cm to the other side: a part holding both sides is not a split and nothing lifts off`);
        }
        const cover = (m, centre) => {
          // angular extent of the bore face this half actually machines, measured off
          // the centre of its own published half-arc: 180 deg is one half of the circle
          let mx = 0;
          const d = (a) => { const x = Math.abs(a - centre) % 360; return Math.min(x, 360 - x); };
          for (const p of verts(m)) {
            const r = radial(p);
            if (r > ST.tunnelR + 0.02) continue;
            mx = Math.max(mx, d(azOf(p)));
          }
          return 2 * mx;
        };
        for (const [m, centre] of [[cradle, 180], [cap, 0]]) {
          const arc = cover(m, centre);
          assert.ok(arc >= 170 && arc <= 190,
            `${m.name} carries ${arc.toFixed(1)} deg of the tunnel bore: one half of a split bore carries its own 180 degrees, no more - a wider half reaches past the split plane this row machines`);
        }

        // 3. the shells: the bearing surface is a replaceable shell whose outside face
        //    IS the bore and whose inside face is the journal plus the published film
        const halfs = ['cap', 'cradle'].map((h) => castKind('shell').find((m) => m.userData.bx === bx && m.userData.valve === valve && m.userData.half === h));
        assert.ok(halfs.every(Boolean), `${bank} ${valve} x ${bx}: ${halfs.filter((s) => !s).length} of 2 shell halves missing`);
        for (const sh of halfs) {
          const vs = verts(sh);
          const rMin = Math.min(...vs.map(radial)), rMax = Math.max(...vs.map(radial));
          const xs = vs.map((p) => p.x);
          const x0 = Math.min(...xs), x1 = Math.max(...xs);
          assert.ok(Math.abs(rMin - ST.shellIdR) < EPS,
            `${sh.name} inside face ${rMin} != journal ${ST.journalR} + oil film ${ST.oilFilm} = ${ST.shellIdR}: a bearing either floats on the published film or it is shaft on shell`);
          assert.ok(Math.abs(rMax - ST.tunnelR) < EPS,
            `${sh.name} outside face ${rMax} != the tunnel bore ${ST.tunnelR}: a pressed shell lines the bore it is pressed into - any less and it is loose in the head`);
          assert.ok(x0 <= bx - CAM.bearingHalf + EPS && x1 >= bx + CAM.bearingHalf - EPS,
            `${sh.name} spans x ${x0}..${x1}, short of the ${CAM.bearingHalf} cm published bearing width at x ${bx}`);
          const shoulder = (ST.tunnelHalf - (x1 - x0) / 2);
          assert.ok(Math.abs(shoulder - ST.tunnelStand) < EPS,
            `${sh.name} ends ${x0.toFixed(3)}..${x1.toFixed(3)} inside a tunnel bored to x ${bx - ST.tunnelHalf}..${bx + ST.tunnelHalf}: ${shoulder.toFixed(3)} cm of axial shoulder each side, this row publishes ${ST.tunnelStand} - a pressed shell with no shoulder walks out of the bore`);
        }

        // 3b. the bore itself: the machined window both halves cut has to stand past
        //     each end of the shell, or the pressed shell has nothing to locate against
        for (const m of [cradle, cap]) {
          const xs = verts(m).map((p) => p.x);
          const a0 = Math.min(...xs), a1 = Math.max(...xs);
          const w0 = Math.max(bx - ST.tunnelHalf, -BAND), w1 = Math.min(bx + ST.tunnelHalf, BAND);
          assert.ok(a0 <= w0 + EPS && a1 >= w1 - EPS,
            `${m.name} spans x ${a0.toFixed(3)}..${a1.toFixed(3)}: the machined tunnel window at x ${bx} is ${w0}..${w1}, ${ST.tunnelStand} cm past each end of the ${2 * CAM.bearingHalf} cm shell - bore the window to the shell width and a pressed shell has no axial shoulder to locate against`);
        }

        // 4. the column is carried, and nothing of it enters the chain plane
        const webs = castKind('bossweb').filter(inColumn);
        const bbC = new THREE.Box3().setFromObject(cradle);
        assert.ok(webs.some((w) => bbC.intersectsBox(new THREE.Box3().setFromObject(w))),
          `${cradle.name} is not carried by a column web: a cradle half holding a bearing load has to stand on cast material, not hang in the cover`);
        for (const m of [cradle, cap, ...castKind('tab').filter(inColumn), ...halfs]) {
          const bb = new THREE.Box3().setFromObject(m);
          assert.ok(bb.min.x >= -BAND - EPS && bb.max.x <= BAND + EPS,
            `${m.name} x ${bb.min.x}..${bb.max.x} intrudes on the cam sprocket band (+/-${BAND})`);
        }
        // 4b. the tab pair is exactly as wide along the cam axis as published, because
        //     a lobe has to pass between the columns: a wider tab takes a lobe's room
        const tabs = castKind('tab').filter((m) => m.userData.bx === bx && m.userData.valve === valve);
        assert.equal(tabs.length, 4, `${bank} ${valve} x ${bx}: ${tabs.length} of 4 cap bolt tabs present`);
        for (const tb of tabs) {
          const bb = new THREE.Box3().setFromObject(tb);
          const wide = bb.max.x - bb.min.x;
          assert.ok(Math.abs(wide - 2 * ST.tabHalf) < EPS,
            `${tb.name} is ${wide.toFixed(3)} cm wide along the cam axis, the published tab pair is ${2 * ST.tabHalf} cm: a cam laid into a split tunnel passes its ${H.camLobeWidth} cm wide lobes between the columns, so the tabs that hold the cap cannot grow along that axis`);
          for (const s of B.stations)
            assert.ok(Math.abs(s - bx) >= wide / 2 + H.camLobeWidth / 2 + 0.1,
              `lobe station ${s} stands inside the drawn tab window of ${tb.name} (x ${bb.min.x.toFixed(2)}..${bb.max.x.toFixed(2)})`);
        }

        // 4c. the column outboard face: the published casting wall between the line bore
        //     and the column face is what a web and a cover foot are cast onto
        const od = Math.max(...verts(cradle).map(radial));
        assert.ok(Math.abs(od - ST.castOdR) < EPS,
          `${cradle.name} outer face stands ${od.toFixed(4)} cm off the cam line: this row publishes ${ST.castOdR} = the ${ST.tunnelR} cm line bore plus ${ST.castWall} cm of casting wall, and that face is what a column web and a cam cover foot are cast onto`);

        rows.push(`${bank} ${valve} x${bx}: bore ${ST.tunnelR.toFixed(4)} held by ${boreOwners.map((o) => o.kind).join('+')}, shell ${ST.shellIdR}..${ST.tunnelR.toFixed(4)}, ${cover(cradle, 180).toFixed(1)}+${cover(cap, 0).toFixed(1)} deg of arc`);
      }
      // 5. a lobe has to be laid into the tunnel between columns: nothing a shaft
      //    carries stands in a column's tab window
      for (const s of B.stations)
        for (const bx of CAM.bearings)
          assert.ok(Math.abs(s - bx) >= H.camLobeWidth / 2 + ST.tabHalf + 0.1,
            `lobe station ${s} stands inside the tab window of bearing ${bx}: a cam laid into a split tunnel passes its ${H.camLobeWidth} cm wide lobes between the columns, and a tab pair ${ST.tabHalf} cm each side of a bearing centre leaves no room for one`);
    }
  }
  // 6. the nose is why a tunnel here is split: the widest thing a camshaft carries
  //    is measured on the drawn lobes, and it cannot pass a closed column bore
  let nose = 0, noseAt = '';
  for (const cyl of SPEC.cylinders) {
    const v = bankVectors(cyl.bank);
    const camA = camAlongA(cyl.bank);
    for (const valve of valves) {
      const oCam = camOutA(cyl.bank, valve);
      const lb = vt.group.getObjectByName(`lobe-cyl${cyl.num}-${valve}`);
      assert.ok(lb, `the drawn ${cyl.bank} cyl ${cyl.num} ${valve} cam lobe is missing: the nose this row splits a tunnel for has to exist`);
      for (const p of verts(lb)) {
        const r = Math.hypot(alongOf(v, cyl.bank, p) - camA, outOf(v, cyl.bank, p) - oCam);
        if (r > nose) { nose = r; noseAt = lb.name; }
      }
    }
  }
  assert.ok(nose >= ST.noseReach - EPS,
    `the widest drawn cam lobe (${noseAt}) stands ${nose.toFixed(4)} cm off its cam line, the machined profile publishes a ${ST.noseReach} cm nose = base ${SPEC.head.camBaseRadius} + max lift ${SPEC.valves.maxLift}: a lobe that never reaches its published nose is not the profile a tunnel was split for`);
  assert.ok(nose - ST.tunnelR >= ST.noseVsBore - EPS,
    `the ${nose.toFixed(4)} cm lobe nose at ${noseAt} clears the ${ST.tunnelR} cm line bore by ${(nose - ST.tunnelR).toFixed(4)} cm, this row publishes ${ST.noseVsBore}: a shaft cannot be slid axially through a column whose bore is narrower than the lobes it carries, so the crown half of every column has to come off`);

  const journal = (() => {
    let mx = 0;
    for (const bank of ['L', 'R']) for (const valve of valves) {
      const j = vt.group.getObjectByName(`camshaft-${bank}-${valve}`);
      const bb = new THREE.Box3().setFromObject(j);
      mx = Math.max(mx, Math.abs(bb.max.y - bb.min.y) / 2, Math.abs(bb.max.z - bb.min.z) / 2);
    }
    return mx;
  })();
  console.log(`split tunnel audit, 3 of ${rows.length}:\n  ${rows.slice(0, 3).join('\n  ')}`);
  console.log(`the drawn journal stands ${journal.toFixed(4)} cm off its axis; a shell lines each half at ${ST.shellIdR}..${ST.tunnelR}, so the journal rides on ${ST.oilFilm} cm of film under ${ST.shellWallDrawn.toFixed(2)} cm of shell; the ${ST.noseReach} cm nose is ${ST.noseVsBore.toFixed(2)} cm wider than that bore, which is why the crown half is a cap; tab pairs stand ${ST.tabIn.toFixed(2)}..${ST.tabR.toFixed(2)} off the cam line, bolted at ${ST.boltOutRel.toFixed(2)}, ${ST.tabClearsLobe.toFixed(2)} cm clear of the nearest lobe edge`);
});

/**
 * H2e (issue #125): every tunnel window has to close against cast iron at both ends. A
 * 2.20 cm shell lying in a 2.50 cm window bored straight through walks out of the head as
 * soon as the cam turns; the bearing row already publishes `tunnelStand` as the stand each
 * shell end gets and names it "the axial shoulder a pressed shell locates against", and
 * this is the law that makes good on the word.
 *
 * The clamp is a step in the bore and not another part: the window is bored at the tunnel
 * line over the bearing width and the last `endClamp` of it at the shell's own inside face
 * (journal 1.75 + film 0.04 = 1.79), so the shoulder backs the whole shell wall, the
 * journal stands its published film clear of the face, and the shoulder hole is never the
 * bearing bore. Iron at the bore radius *inside* the bearing width stays forbidden - the
 * clause in the law above measures that; this one measures what may stand in the stand.
 *
 * Everything below is measured off the drawn halves: the depth of each end face, the plane
 * the shoulder stands in, the width of the clamp band, the play left between shoulder and
 * shell end, and the room between the band and what this tree draws beside it - the cam
 * chain band, the four sprockets, the lobes, the journal.
 */
test('36 cam tunnels close at both ends against a cast clamp face: each shell is trapped between two shoulders, every shoulder clear of the cam drive and of every lobe', async () => {
  const { group } = await buildHeads();
  const vt = await buildValvetrain();
  const ST = bearingStack();
  const br = SPEC.cam.bearing;
  const FACE_R = ST.shellIdR; // 1.79 = journal + film: the radius a shoulder hole is machined at
  const CLAMP = br.endClamp, CLR = br.endClr;
  const BAND_X = SPEC.crank.sprocket.x0; // 39.8: the plane the first cam chain band stands in
  const CH = SPEC.chain;
  assert.ok(Math.abs(CLAMP + CLR - br.tunnelStand) < 1e-9,
    `the row publishes a ${CLAMP} cm clamp band plus ${CLR} cm of axial play = ${CLAMP + CLR} cm, its own tunnelStand is ${br.tunnelStand} cm: the stand every window gives each shell end is exactly what a clamp band and the play it leaves add up to, so a change here has to be a decision about the stand and not about one number in it`);
  const noClamp = [], faceDeep = [], bandWide = [], noPlay = [], bushing = [], driveIntrudes = [], shaftPressed = [], lobeIntrudes = [];
  const rows = [];

  // the drawn cam drive this engine builds: four sprockets on the four cam lines
  const sprockets = [];
  for (const b of ['L', 'R']) for (const valve of valves) {
    const sp = vt.group.getObjectByName(`cam-sprocket-${b}-${valve}`);
    if (sp) sprockets.push({ name: sp.name, bb: new THREE.Box3().setFromObject(sp) });
  }
  const bandFore = SPEC.cam.sprocket.bands[0]; // 39.8: the published chain band's own inner face

  for (const bank of ['L', 'R']) {
    const v = bankVectors(bank);
    const head = group.getObjectByName(`head-${bank}`);
    const castKind = (kind) => {
      const out = [];
      head.traverse((o) => { if (o.isMesh && o.userData.kind === kind) out.push(o); });
      return out;
    };
    for (const valve of valves) {
      const camA = camAlongA(bank), oCam = camOutA(bank, valve);
      const radial = (p) => Math.hypot(alongOf(v, bank, p) - camA, outOf(v, bank, p) - oCam);
      const lobes = [];
      for (const cyl of SPEC.cylinders.filter((c) => c.bank === bank)) {
        const lb = vt.group.getObjectByName(`lobe-cyl${cyl.num}-${valve}`);
        if (lb) lobes.push({ name: lb.name, bb: new THREE.Box3().setFromObject(lb) });
      }
      const shaft = vt.group.getObjectByName(`camshaft-${bank}-${valve}`);
      assert.ok(shaft, `the drawn ${bank} ${valve} camshaft is missing: a clamp shoulder is machined around a journal that has to exist`);
      const journalR = Math.max(...verts(shaft).map((p) => radial(p)));

      for (const bx of CAM.bearings) {
        const w0 = bx - ST.tunnelHalf, w1 = bx + ST.tunnelHalf;
        const halves = ['cradle', 'cap'].map((kind) => castKind(kind).find((m) => m.userData.bx === bx && m.userData.valve === valve));
        assert.ok(halves.every(Boolean), `${bank} ${valve} x ${bx}: ${halves.filter((m) => !m).length} of 2 tunnel halves missing`);
        const shells = castKind('shell').filter((m) => m.userData.bx === bx && m.userData.valve === valve);
        const shellX = shells.flatMap(verts).map((p) => p.x);
        const shellAft = Math.min(...shellX), shellFore = Math.max(...shellX);

        for (const [kind, m] of [['cradle', halves[0]], ['cap', halves[1]]]) {
          const vs = verts(m);
          // the bearing width proper stays bushing-free: no iron at the bore radius here
          for (const p of vs)
            if (radial(p) < ST.tunnelR - 0.02 && Math.abs(p.x - bx) <= CAM.bearingHalf)
              bushing.push(`${m.name} stands ${radial(p).toFixed(4)} cm off the cam line at x ${p.x.toFixed(3)}, inside the ${2 * CAM.bearingHalf} cm bearing width of ${bank} ${valve} x ${bx}: iron at the ${ST.tunnelR} cm bore radius over the bearing width is a bushing cast into the head, and no clamp band may grow into it`);

          for (const [tag, wOut, dir] of [['fore', w1, 1], ['aft', w0, -1]]) {
            // The shoulder is the step this half's iron makes inward of its window end:
            // drawn iron standing inside the bore radius, searched inward from the end
            // over three times the stand the row gives a shell end.
            const pad = 3 * br.tunnelStand;
            const deep = vs.filter((p) => radial(p) < ST.tunnelR - 0.02 && (dir > 0
              ? (p.x < wOut - EPS && p.x > wOut - pad)
              : (p.x > wOut + EPS && p.x < wOut + pad)));
            const face = vs.filter((p) => Math.abs(p.x - wOut) < 1e-4);
            const faceR = face.length ? Math.min(...face.map(radial)) : NaN;
            if (!deep.length) {
              noClamp.push(`${m.name} ${tag} end at x ${wOut.toFixed(2)}: nothing stands inside the ${ST.tunnelR} cm bore within ${pad.toFixed(2)} cm inward of it; its end face reaches only ${faceR.toFixed(4)} cm off the cam line while the shell it holds spans ${ST.shellIdR}..${ST.tunnelR.toFixed(4)} - a pressed shell in a ${2 * ST.tunnelHalf} cm window bored straight through has no axial shoulder and walks out of the head`);
              continue;
            }
            const shoulder = dir > 0 ? Math.max(...deep.map((p) => p.x)) : Math.min(...deep.map((p) => p.x));
            const bandW = Math.abs(wOut - shoulder);
            const ironR = Math.min(...deep.map(radial));
            if (Math.abs(ironR - FACE_R) > 1e-3)
              faceDeep.push(`${m.name} ${tag}: its shoulder hole is machined at ${ironR.toFixed(4)} cm off the cam line, the shell's own inside face is ${FACE_R} = journal ${ST.journalR} + film ${ST.oilFilm}: bored at the bore line and the shoulder presses on nothing, bored deeper and it presses on the journal`);
            if (Math.abs(bandW - CLAMP) > 1e-3)
              bandWide.push(`${m.name} ${tag}: the clamp band measures ${bandW.toFixed(4)} cm along the cam axis, the row publishes ${CLAMP}`);
            const play = dir > 0 ? shoulder - shellFore : shellAft - shoulder;
            if (Math.abs(play - CLR) > 1e-3)
              noPlay.push(`${m.name} ${tag}: the shoulder face at x ${shoulder.toFixed(4)} leaves the shell end (${(dir > 0 ? shellFore : shellAft).toFixed(4)}) ${play.toFixed(4)} cm of axial play, the row publishes ${CLR}`);
            for (const p of deep)
              if (Math.abs(p.x) > bandFore - CH.bandClr + EPS)
                driveIntrudes.push(`${m.name} ${tag}: clamp iron at x ${p.x.toFixed(4)} reaches the cam chain band (it starts at x ${bandFore}, ${CH.bandClr} of band clearance), so the column would be cast into the drive it has to clear`);
            for (const sp of sprockets)
              if (sp.bb.min.x <= wOut + CLR && sp.bb.max.x >= shoulder - CLR)
                driveIntrudes.push(`${sp.name} (x ${sp.bb.min.x.toFixed(3)}..${sp.bb.max.x.toFixed(3)}) stands inside the clamp band of ${m.name} ${tag} (shoulder x ${shoulder.toFixed(3)}..window end x ${wOut.toFixed(3)}): a bearing shoulder cannot be cast through a sprocket`);
            for (const lb of lobes)
              if (lb.bb.min.x <= wOut + CLR && lb.bb.max.x >= shoulder - CLR)
                lobeIntrudes.push(`${lb.name} (x ${lb.bb.min.x.toFixed(2)}..${lb.bb.max.x.toFixed(2)}) passes the clamp band of ${m.name} ${tag} (shoulder x ${shoulder.toFixed(3)}, window end x ${wOut.toFixed(3)}): the lobe a cam is laid into this tunnel with cannot pass a shoulder it would have to cut through`);
            rows.push(`${bank} ${valve} x${bx} ${kind} ${tag}: shoulder x ${shoulder.toFixed(3)}, band ${bandW.toFixed(3)}, hole ${ironR.toFixed(4)}, play ${play.toFixed(3)}`);
          }
        }
        if (journalR + ST.oilFilm > FACE_R + 1e-6)
          shaftPressed.push(`${shaft.name} stands ${journalR.toFixed(4)} cm off its line: the ${FACE_R} cm shoulder hole leaves it ${(FACE_R - journalR).toFixed(4)} cm, under the ${ST.oilFilm} cm film this bearing runs on`);
      }
    }
  }

  const minLobe = (() => {
    let best = Infinity;
    for (const bank of ['L', 'R']) for (const valve of valves) {
      const lobes = [];
      for (const cyl of SPEC.cylinders.filter((c) => c.bank === bank)) {
        const lb = vt.group.getObjectByName(`lobe-cyl${cyl.num}-${valve}`);
        if (lb) lobes.push(new THREE.Box3().setFromObject(lb));
      }
      for (const bx of CAM.bearings) {
        const w0 = bx - ST.tunnelHalf, w1 = bx + ST.tunnelHalf;
        for (const lb of lobes)
          best = Math.min(best, Math.max(lb.min.x - w1, w0 - lb.max.x, 0));
      }
    }
    return best;
  })();
  assert.ok(minLobe >= H.camLobeWidth / 2,
    `the nearest drawn cam lobe stands ${minLobe.toFixed(4)} cm clear of the tunnel windows, half of its own ${H.camLobeWidth} cm width: a lobe has to pass beside every clamp face this row casts, and a window that reaches into a lobe's sweep cannot be clamped at both ends`);

  console.log(`tunnel clamp audit, 3 of ${rows.length}:\n  ${rows.slice(0, 3).join('\n  ')}`);
  console.log(`36 windows x 2 halves x 2 ends = ${rows.length} clamp faces, each ${CLAMP} cm wide bored at ${FACE_R} cm with ${CLR} cm of axial play per shell end; nearest drawn lobe ${minLobe.toFixed(2)} cm clear of a window end`);
  const failed = [...noClamp, ...faceDeep, ...bandWide, ...noPlay, ...bushing, ...driveIntrudes, ...shaftPressed, ...lobeIntrudes];
  const kinds = { noClamp, faceDeep, bandWide, noPlay, bushing, driveIntrudes, shaftPressed, lobeIntrudes };
  const tally = Object.entries(kinds).map(([k, v]) => `${k} ${v.length}`).join(', ');
  assert.equal(failed.length, 0, `${failed.length} clamp clause(s) broken [${tally}]:\n  ${failed.slice(0, 8).join('\n  ')}`);
});

/**
 * The azimuth a cam bearing's oil way has to stand at, derived from this tree's own
 * published cam feed row rather than typed: SPEC.oil.camFeedOutOff says how far off its
 * own cam line the riser stands, SPEC.oil.camFeedTopA where its cap lands on the machined
 * bore, and the arrival direction off the cam line IS the azimuth the shell has to be
 * drilled at. The cap half's way is that azimuth reflected in the split plane (psi ->
 * 180 - psi), so both ways open on the same side of the bore the journal rides in.
 */
function camOilAzimuths(bank, valve) {
  const dA = SPEC.oil.camFeedTopA - camAlongA(bank); // 33.1945 - 35.5945 = -2.4
  const dO = Math.sign(camOutA(bank, valve)) * SPEC.oil.camFeedOutOff; // +/-0.9
  const cradle = (Math.atan2(dO, dA) / DEG + 360) % 360;
  return { cradle, cap: (180 - cradle + 360) % 360, dA, dO };
}

test('72 bearing shells are each drilled through at the oil azimuth their own cam line feeds at, with the published hole', async () => {
  const { trisOf, ownTris, raycast } = await import('./support/ray-triangles.mjs');
  const { group } = await buildHeads();
  const ST = bearingStack();
  const br = SPEC.cam.bearing;
  const REACH = ST.oilBandDeg - 1; // 12 deg: half the drilled band
  const HOLE_TOL = 0.01; // a 14-gon of a 0.10 cm hole presents 0.0975 at its flat side
  const detail = [], noAz = [], plugged = [], openWide = [], skewed = [], wrongHole = [];
  let proved = 0;
  for (const bank of ['L', 'R']) {
    const v = bankVectors(bank);
    const head = group.getObjectByName(`head-${bank}`);
    const azDir = (psi) => v.up.clone().multiplyScalar(Math.cos(psi * DEG))
      .addScaledVector(v.out, Math.sin(psi * DEG));
    for (const valve of valves) {
      const camA = camAlongA(bank);
      const oCam = camOutA(bank, valve);
      const want = camOilAzimuths(bank, valve);
      for (const bx of CAM.bearings) {
        for (const half of ['cap', 'cradle']) {
          const sh = head.children.find((m) => m.isMesh && m.userData.kind === 'shell'
            && m.userData.bx === bx && m.userData.valve === valve && m.userData.half === half);
          assert.ok(sh, `shell-${bank}-${valve}-${bx}-${half} missing: no shell, no drilled oil way`);
          const required = want[half];
          const named = sh.userData.oilAz?.[half];
          const own = ownTris(trisOf(sh), sh.name);
          const vs = verts(sh);
          const rad = (p) => Math.hypot(alongOf(v, bank, p) - camA, outOf(v, bank, p) - oCam);
          const rMin = Math.min(...vs.map(rad)), rMax = Math.max(...vs.map(rad));
          const at = bankPoint(bank, camA, oCam, bx);
          const o = new THREE.Vector3(at.x, at.y, at.z);
          const hitsAt = (psi) => raycast(own, o, azDir(psi), rMin - 0.02, rMax + 0.02).length;
          const open = (psi) => hitsAt(psi) === 0;
          // 1. the shell names the azimuth of its own half, and it is the one the
          //    published riser arrives at - not a typed constant shared by both cam lines
          if (!Number.isFinite(named)) noAz.push(`${sh.name} names oilAz=${JSON.stringify(sh.userData.oilAz)} for its own half ${half}`);
          else if (Math.abs(((named - required + 540) % 360) - 180) > 0.01)
            noAz.push(`${sh.name} names ${named.toFixed(4)} deg, its cam line is fed at ${required.toFixed(4)} deg`);
          // 2. the drilling: a radial ray at that azimuth crosses no shell metal
          const hits = hitsAt(required);
          if (hits) plugged.push(`${sh.name}: ${hits} crossing(s) of its own wall along the ${required.toFixed(4)} deg feed azimuth`);
          // 3. a hole, not a missing region: the shell is iron REACH deg either side
          const sides = [required - REACH, required + REACH].filter(open);
          if (sides.length) openWide.push(`${sh.name}: still open ${sides.map((s) => s.toFixed(1)).join(' and ')} deg either side of ${required.toFixed(1)} deg - that is a piece of shell missing, not a drilling`);
          // 4. bisect the void: a machined hole is centred on the axis it was drilled
          //    along, and its implied radius is read off the shell's own surface
          const edge = (sign) => {
            let near = required;
            for (let step = REACH / 2; step > 1e-4; step /= 2) if (open(near + sign * step)) near += sign * step;
            return Math.abs(near - required);
          };
          const [hl, hr] = [edge(-1), edge(1)];
          if (Math.abs(hl - hr) > 0.01) skewed.push(`${sh.name}: the open run runs -${hl.toFixed(3)}..+${hr.toFixed(3)} deg around its azimuth`);
          const holeR = Math.sin(Math.min(hl, hr) * DEG) * rMax;
          if (Math.abs(holeR - br.oilHoleR) > HOLE_TOL)
            wrongHole.push(`${sh.name} measures ${holeR.toFixed(4)} cm of drilling against the published ${br.oilHoleR} cm`);
          if (!hits && !sides.length && Math.abs(hl - hr) <= 0.01 && Math.abs(holeR - br.oilHoleR) <= HOLE_TOL) {
            proved += 1;
            detail.push(`${bank} ${valve} x${bx} ${half}: open -${hl.toFixed(3)}..+${hr.toFixed(3)} deg at ${required.toFixed(3)} deg, implied hole ${holeR.toFixed(4)} vs published ${br.oilHoleR}`);
          }
        }
      }
      // 5. the published pair for THIS cam line: the cap way is the feed way reflected
      //    in the split plane, and both ways open on the side the riser feeds from
      const sgn = Math.sign(oCam);
      assert.ok(Math.abs(((want.cap + want.cradle) % 360) - 180) < 1e-9,
        `${bank} ${valve}: the shell oil ways stand at ${want.cradle.toFixed(4)} and ${want.cap.toFixed(4)} deg - the cap way is not the feed way reflected in the split plane (psi -> 180 - psi), so the two holes would open on opposite sides of the bore`);
      assert.ok(Math.sign(Math.sin(want.cradle * DEG)) === sgn && Math.sign(Math.sin(want.cap * DEG)) === sgn,
        `${bank} ${valve}: the feed way at ${want.cradle.toFixed(3)} deg and the cap way at ${want.cap.toFixed(3)} deg do not both open on the side this cam line is fed from (riser at |out| ${Math.abs(oCam) + SPEC.oil.camFeedOutOff}, the cam line at out ${oCam})`);
    }
  }
  const needed = 2 * CAM.bearings.length * 2 * valves.length; // 2 banks x 9 bearings x 2 halves x 2 cam lines
  console.log(`shell oil way clauses: offenders - named azimuth ${noAz.length}, not drilled ${plugged.length}, open wide ${openWide.length}, off-centre ${skewed.length}, wrong hole ${wrongHole.length}`);
  console.log(`shell oil ways, 3 of ${detail.length}:\n  ${detail.slice(0, 3).join('\n  ')}`);
  console.log(`shells proved drilled at their feed azimuth: ${proved} of ${needed}; feed azimuth per cam line ${JSON.stringify(camOilAzimuths('L', 'exhaust'))}`);
  assert.deepEqual(noAz, [], `${noAz.length} shell(s) do not name the oil azimuth their own cam line is fed at: ${noAz.slice(0, 3).join('; ')}. SPEC.oil.camFeedOutOff ${SPEC.oil.camFeedOutOff} at SPEC.oil.camFeedTopA ${SPEC.oil.camFeedTopA.toFixed(4)} says where the riser arrives off each cam line; a typed azimuth shared by both cam lines is not that measurement`);
  assert.deepEqual(plugged, [], `${plugged.length} shell(s) are not drilled through where their oil way is published: ${plugged.slice(0, 3).join('; ')}. A shell without an oil way runs metal-to-metal on a 0.04 cm film it cannot fill`);
  assert.deepEqual(openWide, [], `${openWide.length} shell(s) read open wide around their oil azimuth: ${openWide.slice(0, 3).join('; ')}`);
  assert.deepEqual(skewed, [], `${skewed.length} shell drilling(s) are not centred on the axis they were drilled along: ${skewed.slice(0, 3).join('; ')}`);
  assert.deepEqual(wrongHole, [], `${wrongHole.length} shell oil way(s) are not the published drilling: ${wrongHole.slice(0, 3).join('; ')}. SPEC.cam.bearing.oilHoleR publishes ${br.oilHoleR} cm`);
  assert.equal(proved, needed, `${proved} of ${needed} bearing shells carry a proved drilled oil way at the azimuth their cam line is fed at`);
});

test('48 head bolts at deckBoltRadius stand on the rails and clear every bore', async () => {
  const { headBoltSpecs } = await import('../src/render/heads.js');
  const { group } = await buildHeads();
  const specs = headBoltSpecs();
  assert.equal(specs.length, 4 * SPEC.cylinders.length);
  const bolts = group.getObjectByName('head-bolts');
  assert.ok(bolts && bolts.isInstancedMesh && bolts.count === specs.length, 'head-bolts instanced mesh missing');
  const hexR = H.deckBoltRadius / Math.cos(Math.PI / 6);
  for (const spec of specs) {
    const v = bankVectors(spec.bank);
    const p = new THREE.Vector3(spec.p[0], spec.p[1], spec.p[2]);
    const o = outOf(v, spec.bank, p);
    assert.ok(Math.abs(Math.abs(o) - H.boltOut) < 1e-6, `bolt out ${o} != ${H.boltOut}`);
    assert.ok(Math.abs(alongOf(v, spec.bank, p) - H.railTopA) < 1e-6,
      `bolt along ${alongOf(v, spec.bank, p)} != rail top ${H.railTopA}`);
    const st = B.stations.reduce((a, s) => (Math.abs(p.x - s) < Math.abs(p.x - a) ? s : a));
    assert.ok(Math.abs(Math.abs(p.x - st) - H.boltXOff) < 1e-6, `bolt x ${p.x} not at station ${st} +/- ${H.boltXOff}`);
    const radial = Math.hypot(p.x - st, o);
    assert.ok(radial - hexR > B.boreShellRadius + 0.4, `bolt radial ${radial} too close to bore ${B.boreShellRadius}`);
    assert.ok(Math.abs(spec.dir[0]) < 1e-9 &&
      Math.abs(spec.dir[1] + bankUp(spec.bank)[1]) < 1e-9 &&
      Math.abs(spec.dir[2] + bankUp(spec.bank)[2]) < 1e-9, `bolt dir ${spec.dir} != -bankUp`);
  }
});

test('bucket bores retain every bucket at every lift and clear the spring coils', async () => {
  const { group } = await buildHeads();
  const vt = await buildValvetrain();
  // flange bottom at lift 0 (from the closed chain in timing.js): cam face -> bucket -> shim
  const flangeBottom0 = camAxisStation - H.camBaseRadius - H.bucketHeight; // 8.7
  for (const cyl of SPEC.cylinders) {
    for (const valve of valves) {
      const collar = group.getObjectByName(`bucketbore-cyl${cyl.num}-${valve}`);
      const tube = group.getObjectByName(`springtube-cyl${cyl.num}-${valve}`);
      assert.ok(collar && tube, `bucket bore / spring tube cyl ${cyl.num} ${valve} missing`);
      const seat = seatVec(cyl, valve);
      const d = new THREE.Vector3().fromArray(valveAxisDir(cyl, valve));
      assert.ok(Math.abs(collar.userData.boreR - H.bucketBoreR) < 1e-6, `bore r ${collar.userData.boreR}`);
      assert.ok(collar.userData.boreS1 >= flangeBottom0 + 0.4 + 0.1,
        `bore top ${collar.userData.boreS1} does not retain the flange top ${flangeBottom0 + 0.4}`);
      assert.ok(collar.userData.boreS0 <= flangeBottom0 - V.maxLift - 0.1,
        `bore bottom ${collar.userData.boreS0} does not retain the flange at max lift`);
      assert.ok(H.bucketBoreR - H.bucketFlangeRadius >= 0.08 && H.bucketBoreR - H.bucketFlangeRadius <= 0.25,
        `bore clearance ${H.bucketBoreR - H.bucketFlangeRadius} out of 0.08..0.25`);
      assert.ok(H.bucketBoreR > V.springRadius + V.springWireRadius + 0.3, 'spring bore must clear the coil OD');
      for (const theta of [0, 90, 180, 265, 350, 470, 560, 700]) {
        vt.update(theta);
        const flange = vt.group.getObjectByName(`bucket-cyl${cyl.num}-${valve}-flange`);
        assert.ok(flange, 'matching bucket flange missing');
        for (const p of verts(flange)) {
          const a = axial(p, seat, d);
          assert.ok(a.r < H.bucketBoreR - 0.05, `bucket cyl ${cyl.num} ${valve} rubs the bore at theta ${theta} (r ${a.r})`);
          assert.ok(a.s > collar.userData.boreS0 - 1e-6 && a.s < collar.userData.boreS1 + 1e-6,
            `flange at s ${a.s} escapes the bore ${collar.userData.boreS0}..${collar.userData.boreS1} at theta ${theta}`);
        }
      }
    }
  }
});

// ---- slice 2J (issue #119): the valve row is the iron beside the plug channel ----
// With the row spread wide enough for a plug, every tower of it is what stands next to
// the bored plug hole, so no tower extent may be a named literal any more: each one is
// published in SPEC.head as the bore or disc it holds plus the iron it keeps, and this
// law reads each drawn extent back off the mesh and demands it equal that derivation.
test('the valve-row towers are cast from the bores and discs they hold, not from named literals', async () => {
  const { group } = await buildHeads();
  const derived = (valve) => ({
    'seatRing': { want: H.headDia[valve] / 2 + H.seatMargin, how: `disc ${H.headDia[valve]}/2 + seatMargin ${H.seatMargin}` },
    'floor': { want: H.bucketBoreR + H.floorWall, how: `bucket bore ${H.bucketBoreR} + floorWall ${H.floorWall}` },
    'bucketbore': { want: H.bucketBoreR + H.collarWall, how: `bucket bore ${H.bucketBoreR} + collarWall ${H.collarWall}` },
  });
  for (const valve of valves) {
    for (const { want } of Object.values(derived(valve))) {
      assert.ok(Number.isFinite(want) && want > 0,
        `a valve-row extent is not published for ${valve}: head.seatMargin / head.floorWall / head.collarWall must be named positive iron`);
    }
  }
  for (const cyl of SPEC.cylinders) {
    for (const valve of valves) {
      const seat = seatVec(cyl, valve);
      const d = new THREE.Vector3().fromArray(valveAxisDir(cyl, valve));
      for (const [kind, { want, how }] of Object.entries(derived(valve))) {
        const mesh = group.getObjectByName(`${{ seatRing: 'seat', floor: 'springfloor', bucketbore: 'bucketbore' }[kind]}-cyl${cyl.num}-${valve}`);
        assert.ok(mesh, `${kind} of cyl ${cyl.num} ${valve} missing`);
        const drawn = Math.max(...verts(mesh).map((p) => axial(p, seat, d).r));
        assert.ok(Math.abs(drawn - want) < EPS,
          `${mesh.name} stands ${drawn.toFixed(4)} cm off its valve axis; the published extent is ${want.toFixed(4)} (${how}). A tower drawn wider or narrower than its own bore is casting the row by hand.`);
      }
    }
  }
});

// The channel itself: a boss cast on each cylinder axis, bored along that axis for the
// plug's whole threaded reach, counterbored for its hex, and fused into the two
// bucket-bore collars beside it. Measured on the drawn meshes, so the law refuses a boss
// that floats, a bore that stops short of the thread, or iron standing so close to the
// bore that machining it would break out into a neighbour.
test(`12 plug bosses: every cylinder axis is bored for its plug's whole threaded reach and keeps its ${P.wallCasting} cm casting wall`, async () => {
  const { group } = await buildHeads();
  const towers = ['seatRing', 'guide', 'floor', 'springtube', 'bucketbore'];
  for (const cyl of SPEC.cylinders) {
    const bank = cyl.bank, v = bankVectors(bank), st = B.stations[cyl.station];
    const origin = new THREE.Vector3().copy(bankPoint(bank, 0, 0, st));
    const axialOf = (p) => {
      const q = p.clone().sub(origin);
      const s = q.dot(v.up);
      return { s, r: q.addScaledVector(v.up, -s).length() };
    };
    const boss = group.getObjectByName(`plugboss-cyl${cyl.num}`);
    assert.ok(boss, `cyl ${cyl.num}: no plug boss on its axis - the plug of this cylinder is screwed into air`);
    assert.equal(boss.userData.kind, 'plugboss', `${boss.name}: kind ${boss.userData.kind}, expected plugboss`);
    const bv = verts(boss).map(axialOf);
    const sMin = Math.min(...bv.map((q) => q.s)), sMax = Math.max(...bv.map((q) => q.s));
    const rMin = Math.min(...bv.map((q) => q.r)), rMax = Math.max(...bv.map((q) => q.r));
    const boreR = boss.userData.boreR;
    assert.ok(Math.abs(boreR - P.boreR) < 1e-6, `cyl ${cyl.num}: the boss is bored ${boreR}, the published plug bore is ${P.boreR}`);
    assert.ok(boreR > P.thread.r, `a ${boreR} bore cannot receive a ${P.thread.r} plug thread with a running fit`);
    assert.ok(Math.abs(rMin - boreR) < EPS, `cyl ${cyl.num}: the bore surface measures ${rMin.toFixed(4)} against the ${boreR} published radius, so it is not bored concentric on the cylinder axis`);
    assert.ok(Math.abs(sMax - PLUG_BOSS_A) < EPS, `cyl ${cyl.num}: the boss top face stands at ${sMax.toFixed(4)}; the plug's seat face is PLUG_BOSS_A = ${PLUG_BOSS_A}`);
    const threadFloor = PLUG_BOSS_A - P.thread.len;
    assert.ok(sMin <= threadFloor + EPS, `cyl ${cyl.num}: the plug's threaded reach runs down to ${threadFloor.toFixed(2)} but the bore stops at ${sMin.toFixed(2)} - ${(threadFloor - sMin).toFixed(2)} cm of thread would bear on nothing`);
    assert.ok(Math.abs(rMax - P.boss.flangeR) < EPS, `cyl ${cyl.num}: the flange is drawn ${rMax.toFixed(4)} against the published ${P.boss.flangeR}`);
    assert.ok(P.wellR > P.hex.r, `the counterbore ${P.wellR} must clear the ${P.hex.r} hex corner radius`);
    const wellFloor = boss.userData.wellA0;
    assert.ok(Math.abs(wellFloor - (PLUG_BOSS_A - P.boss.flangeLen)) < EPS,
      `cyl ${cyl.num}: the counterbore floor stands at ${wellFloor}, published ${PLUG_BOSS_A - P.boss.flangeLen} (${P.boss.flangeLen} below the seat face)`);
    // An extruded band carries vertices only at its two end planes, so each wall is
    // measured over the band it belongs to: the counterbore strictly ABOVE its floor
    // plane (where the only iron left is the well wall), the cast wall BELOW it.
    const radiiOver = (lo, hi, openLo) => bv
      .filter((q) => (openLo ? q.s > lo + EPS : q.s >= lo - EPS) && q.s <= hi + EPS && q.r > boreR + 1e-6)
      .map((q) => q.r);
    const well = Math.min(...radiiOver(wellFloor, sMax, true));
    assert.ok(Math.abs(well - P.wellR) < EPS, `cyl ${cyl.num}: the counterbore is bored to ${well.toFixed(4)}, published ${P.wellR}`);
    const own = Math.min(...radiiOver(sMin, wellFloor, false));
    assert.ok(own - boreR >= P.wallCasting - EPS, `cyl ${cyl.num}: the cast wall left around the ${boreR} bore is ${(own - boreR).toFixed(4)} cm and SPEC.plug.wallCasting publishes ${P.wallCasting}`);
    let near = { r: Infinity, who: null };
    group.traverse((o) => {
      if (!o.isMesh || o === boss || !towers.includes(o.userData.kind) || !o.name.includes(`cyl${cyl.num}-`)) return;
      for (const q of verts(o).map(axialOf)) {
        if (q.s < sMin - EPS || q.s > sMax + EPS) continue;
        if (q.r < near.r) near = { r: q.r, who: o.name };
      }
    });
    assert.ok(near.who, `cyl ${cyl.num}: nothing was found beside the plug bore to measure the wall against`);
    assert.ok(near.r >= boreR + P.wallCasting - EPS, `cyl ${cyl.num}: ${near.who} stands ${near.r.toFixed(4)} cm off the plug axis while the bore is machined to ${boreR} - that leaves ${(near.r - boreR).toFixed(4)} cm of iron against the published ${P.wallCasting}, so machining the bore would break out into its neighbour`);
    // the flange must be fused INTO the collars beside it, and must not choke their bore
    let fused = { r: Infinity, who: null };
    for (const valve of valves) {
      const collar = group.getObjectByName(`bucketbore-cyl${cyl.num}-${valve}`);
      assert.ok(collar, `cyl ${cyl.num} ${valve}: no bucket-bore collar to fuse the plug-boss flange into`);
      for (const q of verts(collar).map(axialOf)) {
        if (q.s < wellFloor - EPS || q.s > sMax + EPS) continue;
        if (q.r < fused.r) fused = { r: q.r, who: collar.name };
      }
      const seat = seatVec(cyl, valve);
      const axis = new THREE.Vector3().fromArray(valveAxisDir(cyl, valve));
      const face = verts(collar).filter((p) => Math.abs(axial(p, seat, axis).r - H.bucketBoreR) < 0.02);
      const nearest = Math.min(...face.map((p) => axialOf(p).r));
      assert.ok(nearest >= P.boss.flangeR + P.clr - EPS, `cyl ${cyl.num} ${valve}: the machined bucket bore stands ${nearest.toFixed(4)} cm off the plug axis and the ${P.boss.flangeR} plug-boss flange needs ${P.clr} cm of air there`);
    }
    assert.ok(fused.who && fused.r <= P.boss.flangeR - 0.1, `cyl ${cyl.num}: the flange reaches ${P.boss.flangeR} cm toward the axis while the nearest collar iron (${fused.who}) stands ${fused.r.toFixed(4)} - the flange floats instead of being cast into the head`);
  }
});

test(`nothing floats and nothing intrudes: ${PER_BANK} connected solids per bank, envelope clear of the piston`, async () => {
  const { group } = await buildHeads();
  const tdcCrown = C.radius + SPEC.rod.length + SPEC.piston.compressionHeight; // 22.4
  for (const bank of ['L', 'R']) {
    const v = bankVectors(bank);
    const head = group.getObjectByName(`head-${bank}`);
    const parts = [];
    head.traverse((o) => { if (o.isMesh) parts.push(o); });
    assert.equal(parts.length, PER_BANK, `head-${bank} mesh count`);
    for (const o of parts) {
      const limit = o.userData.kind === 'seatRing' ? tdcCrown + 0.5 : tdcCrown + 1.5;
      for (const p of verts(o)) {
        assert.ok(alongOf(v, bank, p) > limit, `head-${bank} ${o.name} reaches into the piston TDC zone (${alongOf(v, bank, p)})`);
      }
      assert.ok(Math.abs(outOf(v, bank, new THREE.Vector3().setFromMatrixPosition(o.matrixWorld))) < 11.6);
      const bb = new THREE.Box3().setFromObject(o);
      assert.ok(Math.max(Math.abs(alongOf(v, bank, bb.min.clone())), Math.abs(alongOf(v, bank, bb.max.clone())),
        Math.abs(outOf(v, bank, bb.min.clone())), Math.abs(outOf(v, bank, bb.max.clone()))) < 45.0,
        `head-${bank} ${o.name} outside the engine envelope`);
    }
    // connectivity: BFS from the rails over touching (0.05-tolerant) bounding boxes
    const boxes = parts.map((o) => {
      const bb = new THREE.Box3().setFromObject(o);
      bb.min.addScalar(-0.05);
      bb.max.addScalar(0.05);
      return bb;
    });
    const seen = new Set();
    let frontier = [];
    parts.forEach((o, i) => { if (o.userData.kind === 'rail') { seen.add(i); frontier.push(i); } });
    while (frontier.length) {
      const next = [];
      for (const i of frontier) {
        for (let j = 0; j < boxes.length; j++) {
          if (!seen.has(j) && boxes[i].intersectsBox(boxes[j])) { seen.add(j); next.push(j); }
        }
      }
      frontier = next;
    }
    assert.equal(seen.size, parts.length, `head-${bank}: ${parts.length - seen.size} disconnected solids`);
  }
});

test('dynamic clearance: valve disc edges never enter the piston crown plane, overlap stays on the ramps', async () => {
  await buildHeads();
  const vt = await buildValvetrain();
  const tdcCrown = C.radius + SPEC.rod.length + SPEC.piston.compressionHeight;
  // Clearance is measured from the flat piston crown plane UP to the lowest
  // point of the valve disc: the disc must stay above the crown. The old form
  // (crown - edge > 0.25) asserted the opposite - it demanded the disc sit
  // inside the piston.
  let worst = Infinity, worstAt = null;
  let ramp = 0, rampAt = null;
  for (const cyl of SPEC.cylinders) {
    for (let theta = 0; theta < 720; theta += 1) {
      vt.update(theta);
      const crown = pistonAlong(cyl, theta) + SPEC.piston.compressionHeight;
      for (const valve of valves) {
        const lift = valveLift(cyl, valve, theta);
        // lowest point of the valve head disc: seat plane, down the axis by lift,
        // plus the disc thickness and the tilt-droop of the outboard disc edge
        const edge = B.deckA - (lift + H.headThickness) * Math.cos(H.valveAngle * DEG) -
          (H.headDia[valve] / 2) * Math.sin(H.valveAngle * DEG);
        if (edge - crown < worst) {
          worst = edge - crown;
          worstAt = [cyl.num, valve, theta, crown.toFixed(3), lift.toFixed(3)];
        }
        // A flat-crown piston with 45 deg of overlap (this spec) never has the
        // valves shut at TDC: exhaust is still blowing down, intake already
        // cracked open. What has to hold is that both are on their ramps -
        // a small fraction of maxLift - and never deep into the stroke.
        if (crown > tdcCrown - 1.0 && lift > ramp) { ramp = lift; rampAt = [cyl.num, valve, theta]; }
      }
    }
  }
  assert.ok(worst > 0.15, `worst valve/piston clearance ${worst} at ${JSON.stringify(worstAt)}`);
  assert.ok(ramp < V.maxLift * 0.75,
    `near-TDC lift ${ramp} at ${JSON.stringify(rampAt)} is off the ramp (ceiling ${V.maxLift * 0.75})`);
});

test('cam girder bridges clear every rotating lobe: no bridge box touches a lobe box', async () => {
  const { group } = await buildHeads();
  const vt = await buildValvetrain();
  vt.update(0);
  let bridges = 0;
  for (const bank of ['L', 'R']) {
    const head = group.getObjectByName(`head-${bank}`);
    const boxes = [];
    head.traverse((o) => {
      if (o.userData.kind === 'bridge') boxes.push([o.name, new THREE.Box3().setFromObject(o)]);
    });
    assert.equal(boxes.length, 2 * STATION_JOINTS_X.length, `head-${bank} bridge count`);
    for (const cyl of SPEC.cylinders.filter((c) => c.bank === bank)) {
      for (const valve of valves) {
        const lobe = vt.group.getObjectByName(`lobe-cyl${cyl.num}-${valve}`);
        assert.ok(lobe, `lobe cyl ${cyl.num} ${valve} missing`);
        const lb = new THREE.Box3().setFromObject(lobe);
        for (const [name, bb] of boxes) {
          assert.ok(!bb.intersectsBox(lb), `${name} intrudes on lobe cyl ${cyl.num} ${valve} (${lb.min.x}..${lb.max.x})`);
        }
      }
    }
    bridges += boxes.length;
  }
  assert.equal(bridges, 4 * STATION_JOINTS_X.length, 'bridges on all four cam lines');
});
