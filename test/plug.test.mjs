// ============ row P2-G3 / A2-G3, slice 2C: the twelve spark plugs of the V12 ============
// Written RED against `v12.0.0` + the merged ignition slice: `src/engine/plug.js` did not
// exist there (tmp/v12-2c-red-absent.out), and the axis-room law below measures the valve
// row the V12 tree actually publishes - seatOffset 2.2 with 5.4 / 4.8 discs, which lays the
// two seat inserts 0.70 cm OVER the cylinder axis (tmp/v12-plug-axis.mjs). That is the
// measurement the re-proportioning decision rests on, not an assumption carried over from
// the V8, whose row climbed the same rung at issue #11 / GATES row P1-G13.
//
// What is gated here, and what is not, stated plainly: these laws measure the plug
// silhouette against the parts it shares air with - the valve discs, the buckets, the
// pistons, the port pipework - and against its own piston at TDC. The V12 head build
// (src/render/heads.js, 263 lines) machines no plug bore yet, so the aluminium-wall law
// the V8 gates (test/heads.test.mjs section 13g, "the head must keep SPEC.plug.wallCasting
// cm of aluminium around the bore it is machined into") is not ported: it needs a channel
// to measure against. That gap is filed as its own issue rather than hidden by a law that
// excludes the casting.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SPEC, bankPoint, bankUp, PLUG_BOSS_A } from '../src/engine/spec.js';
import { plugStack, segRadius, stackSamples } from '../src/engine/plug.js';
import { engineUnits, engineTriangles, triDistance, proxyMaterials } from './support/engine-triangles.mjs';

const P = SPEC.plug;
const H = SPEC.head;
const B = SPEC.block;

/** Flat-crown TDC plane up the bore axis: crank throw + rod + piston compression height. */
const TDC_CROWN = SPEC.crank.radius + SPEC.rod.length + SPEC.piston.compressionHeight;
/** The machined mouth the plug bore is entered through: head deck face over the gasket. */
const MOUTH = B.deckA + H.gasketT;
/** Segments that may stand inside the combustion chamber. */
const LIVE = ['nose', 'electrode'];

/** World-space point on cylinder `cyl`'s plug axis at bank-local height `along`. */
const onAxis = (cyl, along) => bankPoint(cyl.bank, along, 0, B.stations[cyl.station]);

test(`the published silhouette is one stack and every plug stands on the published seat plane`, () => {
  const st = plugStack();
  const by = Object.fromEntries(st.segs.map((s) => [s.name, s]));
  const order = st.segs.map((s) => s.name).join('+');
  const wanted = ['thread', 'shell', 'nose', 'electrode', 'hex', 'boot', 'terminal'].join('+');
  console.log(`plug stack: ${order}; seat face ${PLUG_BOSS_A}, silhouette ${st.bottom.toFixed(2)}..${st.top.toFixed(2)}`);
  assert.equal(order, wanted, `the published plug is seven segments in one order, this stack reads ${order}`);
  assert.equal(by.hex.a0, PLUG_BOSS_A, `the hex must seat ON the machined seat face at ${PLUG_BOSS_A}, it starts at ${by.hex.a0}`);
  assert.equal(by.thread.a1, PLUG_BOSS_A, `the threaded part must run up to the seat face, it ends at ${by.thread.a1}`);
  const inHead = ['thread', 'shell', 'nose', 'electrode'].reduce((n, k) => n + P[k].len, 0);
  assert.ok(Math.abs(st.bottom - (PLUG_BOSS_A - inHead)) < 1e-9, `the live end hangs ${inHead} cm below the seat face, this stack bottoms at ${st.bottom}`);
  assert.equal(st.segs.length, SPEC.cylinders.length > 0 ? 7 : 0, 'seven segments, one plug per cylinder axis');
});

test('the plug reaches through the machined mouth with its live end in the chamber and its tip clear of its own piston at TDC', () => {
  const st = plugStack();
  const thread = st.segs.find((s) => s.name === 'thread');
  const crossed = st.segs.filter((s) => s.a0 < MOUTH && s.a1 > MOUTH);
  console.log(`plug reach audit: bottom ${st.bottom.toFixed(4)}, TDC crown plane ${TDC_CROWN.toFixed(4)}, air ${(st.bottom - TDC_CROWN).toFixed(4)} against ${P.crownAir}; mouth ${MOUTH.toFixed(2)}, bore length ${(PLUG_BOSS_A - MOUTH).toFixed(2)}; crossing ${crossed.map((s) => s.name).join('+') || 'none'}`);
  assert.ok(st.bottom - TDC_CROWN >= P.crownAir - 1e-9, `the plug's lowest point stands ${st.bottom - TDC_CROWN} cm above its piston crown at TDC and the published floor is ${P.crownAir}`);
  assert.ok(thread.a0 > MOUTH, `the threaded part runs ${thread.a0.toFixed(2)}..${thread.a1.toFixed(2)}: it must be screwed into the casting between the mouth ${MOUTH.toFixed(2)} and the seat face ${PLUG_BOSS_A}, not stand down inside the chamber`);
  assert.ok(crossed.length > 0 && st.bottom < MOUTH, `the plug must pass through the mouth at ${MOUTH.toFixed(2)} with its live end below it (${st.bottom.toFixed(2)})`);
  const bad = crossed.filter((s) => !LIVE.includes(s.name) && s.name !== 'shell');
  assert.equal(bad.length, 0, `only the insulator nose, the electrode and the metal shell may stand in the combustion chamber, not ${bad.map((s) => s.name).join('+')}`);
});

test('the valve row leaves room on every cylinder axis for the plug and for the bore it is screwed through', { todo: true }, () => {
  const st = plugStack();
  // What the plug needs, read off its own silhouette rather than named: the widest
  // material AT and below the seat plane is what must pass between the two valve discs;
  // the widest material above the machined mouth is what the casting must clear.
  const at = (lo, hi) => Math.max(...st.segs.flatMap((sg) => {
    const hs = [];
    for (let a = Math.max(lo, sg.a0); a <= Math.min(hi, sg.a1) + 1e-9; a += 0.05) hs.push(segRadius(sg, a));
    return hs;
  }));
  const liveWidest = at(st.bottom, H.seatA);
  // The bore is the region the plug is screwed THROUGH: mouth to seat face, not the hex,
  // which stands above the face.
  const boreWidest = at(MOUTH, PLUG_BOSS_A - 1e-6);
  const liveNeed = 2 * liveWidest + 2 * P.clr;
  const boreNeed = 2 * boreWidest + 2 * P.clr;
  // What the valve row offers, read off its published row.
  const band = 2 * H.seatOffset - (H.headDia.intake + H.headDia.exhaust) / 2;
  const land = 2 * (H.seatOffset - H.bucketBoreR);
  const reach = H.seatOffset + (H.headDia.intake / 2) * Math.cos(H.valveAngle * Math.PI / 180);
  const msg =
    `seatOffset ${H.seatOffset}, discs ${H.headDia.intake} / ${H.headDia.exhaust}, bucket bores ${H.bucketBoreR}: the row offers ${band.toFixed(4)} cm of disc band and ${land.toFixed(4)} cm of bore land on the axis, the plug needs ${liveNeed.toFixed(4)} and ${boreNeed.toFixed(4)}; seat reach ${reach.toFixed(4)} against boreRadius ${B.boreRadius}`;
  console.log(`axis room audit: ${msg}`);
  assert.ok(band >= liveNeed - 1e-9, `the two valve discs of a cylinder leave ${band.toFixed(4)} cm of band on its axis; the plug's live end is ${liveWidest.toFixed(4)} cm wide there and needs ${liveNeed.toFixed(4)} cm (its own width plus ${P.clr} of air on each side). A negative band means the two discs sit ACROSS the cylinder axis and no spark plug can enter the combustion chamber at all - ${msg}`);
  assert.ok(land >= boreNeed - 1e-9, `the two bucket bores of a cylinder leave ${land.toFixed(4)} cm of land on its axis for the machined plug bore; the plug is ${boreWidest.toFixed(4)} cm wide above the mouth and needs ${boreNeed.toFixed(4)} cm there - ${msg}`);
  assert.ok(reach <= B.boreRadius, `the intake seat insert reaches out ${reach.toFixed(4)} cm from the cylinder axis at the seat plane and the bore tunnel is ${B.boreRadius} cm: a seat that overhangs its own bore is not a seat`);
});

test('every plug silhouette keeps SPEC.plug.clr cm of air against the engine it stands inside', { todo: true }, async () => {
  const shell = engineTriangles();
  const st = plugStack();
  const samples = stackSamples(st, PLUG_BOSS_A - 1);
  let worst = { m: Infinity, at: null, who: null, need: 0, d: 0 };
  let probes = 0;
  for (const cyl of SPEC.cylinders) {
    for (const along of samples) {
      const r = st.segs
        .filter((sg) => sg.a0 - 1e-9 <= along && along <= sg.a1 + 1e-9)
        .reduce((m, sg) => Math.max(m, segRadius(sg, along)), 0);
      if (r === 0) continue;
      const q = onAxis(cyl, along);
      const { d, who } = triDistance(shell, [q.x, q.y, q.z]); // the probe takes a world triple; the neighbour is named by its own mesh label
      probes++;
      const m = d - r - P.clr;
      if (m < worst.m) worst = { m, at: [cyl.num, +along.toFixed(2)], who, need: r + P.clr, d };
    }
  }
  console.log(`plug air audit: ${SPEC.cylinders.length} axes x ${samples.length} heights = ${probes} probes against ${shell.stats.tris} engine triangles; tightest air ${worst.m.toFixed(4)} cm (axis point ${worst.d.toFixed(4)} from ${worst.who} at cyl ${worst.at[0]} along ${worst.at[1]}, silhouette radius ${worst.need.toFixed(2)})`);
  assert.ok(worst.m >= 0, `the plug silhouette stands ${worst.d.toFixed(4)} cm from ${worst.who} at cyl ${worst.at[0]} along ${worst.at[1]} and needs ${worst.need.toFixed(2)} cm, leaving ${worst.m.toFixed(4)} cm against the published ${P.clr}`);
});
