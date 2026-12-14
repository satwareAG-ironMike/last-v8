// The one generator behind the grade rubric in `specs/grade.md` (issue #121, V12 line).
//
// Why this file exists: `specs/grade.md` answers the first review's five mechanical
// complaints with numbers, and AGENTS.md's generated-drift rule says a repeated fact
// must derive from one named authority and may not be hand-copied. So every number
// the rubric prints is produced here, off the PUBLISHED V12 engine modules - not off
// the v8 tree: this line's module set is its own (`coolantNetwork('dohc')` with one
// valley band and trough-per-head, `driveContract()` over four DOHC chains plus
// `ohvChainLayout()`, `oilModel()` as one published network for both variants,
// `bearings.js` constants plus `ohvCamStack()`/`ohvCamJournals()` instead of v8's
// `layout.js`, and `timing.js`'s grinder contact law whose nose arc is published as
// SPEC.valves.lobeNoseRadius 0.05). `test/grade.test.mjs` re-checks every token this
// file produces and refuses a rubric line whose number no longer measures.
//
// Nothing here re-gates the geometry: the rows the rubric cites (A2-G2, A2-G3,
// P2-G2, G11) keep their own laws and records - the no-penetration, 2:1,
// lobe-vs-lift and oil-path oracles named in row A2-G2's own text. This reads the
// contracts those laws published, the way the v8 line's generator reads A1-G1..A1-G7.
import { SPEC } from '../../src/engine/spec.js';
import { coolantNetwork } from '../../src/engine/coolant.js';
import { chainPitch, chainWidth, driveContract, ohvChainLayout } from '../../src/engine/drive.js';
import {
  eventDuration,
  lobeContactLift,
  lobeHalfCamDeg,
  lobeMaxRadius,
  lobeMaxWalk,
  lobeMinCurvature,
  lobeProfileRadius,
} from '../../src/engine/timing.js';
import { bearingStack, camOilAz } from '../../src/engine/bearings.js';
import { ohvCamJournals, ohvCamLiftCm, ohvCamStack, ohvPushrods } from '../../src/engine/ohv.js';
import { oilModel } from '../../src/engine/oil.js';

export const VARIANTS = ['dohc', 'ohv'];

// The two route families src/engine/oil.js publishes: the block/head network this
// build runs today (the same grouping test/oil.test.mjs samples) and the OHV
// variant's own wall-gallery network (slices 2N-4d/e, measured by
// test/ohv-oil.test.mjs). A2-G3's run counts these OHV ways as the 35 visible ones.
export const DOHC_ROUTE_GROUPS = ['gallery', 'sumpFeeds', 'mainFeeds', 'flankRisers', 'headGalleries', 'crossovers', 'camFeeds', 'rodFeeds'];
export const OHV_ROUTE_GROUPS = ['ohvGalleries', 'ohvRisers', 'ohvCamFeeds', 'ohvLifterFeeds'];

// ---- complaint 1: the casting's cooling -------------------------------------
// v12 measures what its own coolant.js publishes: one valley-band jacket per bank
// (the outboard band is declared occupied by the 12 oil flank risers in
// SPEC.coolant.pending.open), one feed bore per cylinder up through the deck face,
// and one head trough per cylinder. OHV asks for it and gets the published refusal.
export function coolingFacts() {
  const net = coolantNetwork('dohc');
  const spans = net.ports.map((p) => {
    const a0 = Math.min(...p.legs.map((l) => l.leg.a0));
    const a1 = Math.max(...p.legs.map((l) => l.leg.a1));
    return { id: p.id, a0, a1, span: a1 - a0 };
  });
  const shortest = spans.reduce((best, s) => (s.span < best.span ? s : best), spans[0]);
  return { net, spans, shortest };
}

// ---- complaint 2: the cam drive ----------------------------------------------
// v12 publishes driveContract() as the four DOHC chains (drive.js refuses to be
// variant-blind) and ohvChainLayout() as the variant's single crank-to-cam chain.
// chainPose() defines each loop AS rollers.length * pitch, so the geometric closure
// this measures is engagement feasibility and the tensioner take-up inside
// SPEC.chain.tensionerTravel - not v8's loop-minus-links residual.
export function driveFacts() {
  const pitch = chainPitch(SPEC.crank.sprocket);
  const dohc = driveContract();
  const ohv = ohvChainLayout();
  const runs = [
    ...dohc.runs.map((r) => ({ id: `dohc/${r.bank}-${r.valve}`, chain: r })),
    { id: 'ohv/central-cam', chain: ohv },
  ];
  const bands = SPEC.cam.sprocket.bands;
  let bandPitch = Infinity;
  for (let i = 1; i < bands.length; i++) bandPitch = Math.min(bandPitch, bands[i] - bands[i - 1]);
  const takeUp = (r) => Math.max(r.spans.A.takeUp, r.spans.B.takeUp);
  const worst = runs.reduce((best, r) => (takeUp(r.chain) > takeUp(best.chain) ? r : best), runs[0]);
  return { pitch, width: chainWidth(), dohc, ohv, runs, bandPitch, worst, takeUp };
}

// ---- complaint 3: the lobe profile and the follower's contact law ------------
// The v12 law is the grinder law in timing.js: lift(psi) = liftCm * (1 - x^2)^p with
// p derived so the ground nose arc h + h'' at the nose equals the published
// SPEC.valves.lobeNoseRadius. radialErr is how far the OLD law - the polar radius a
// knife-edge follower would ride - disagrees with the contact plane the build uses.
export function lobeFacts(valve, liftCm = SPEC.valves.maxLift) {
  const half = lobeHalfCamDeg(valve);
  const slope = (psi) => (lobeContactLift(valve, psi + 0.05, liftCm) - lobeContactLift(valve, psi - 0.05, liftCm)) / 0.1;
  let radialErr = 0;
  let radialAt = 0;
  for (let psi = 0; psi <= half; psi += 0.1) {
    const err = Math.abs(lobeContactLift(valve, psi, liftCm) - (lobeProfileRadius(valve, psi, liftCm) - SPEC.head.camBaseRadius));
    if (err > radialErr) {
      radialErr = err;
      radialAt = psi;
    }
  }
  return {
    valve,
    half,
    duration: eventDuration(valve),
    baseArc: 360 - 2 * half,
    base: SPEC.head.camBaseRadius,
    nose: lobeMaxRadius(valve, liftCm),
    lift: lobeContactLift(valve, 0, liftCm),
    walk: lobeMaxWalk(valve, liftCm),
    curvature: lobeMinCurvature(valve, liftCm),
    midSlope: Math.abs(slope(half / 2)),
    rampSlope: Math.abs(slope(half - 0.01)),
    edgeLift: lobeContactLift(valve, half - 0.01, liftCm),
    edgeRadius: lobeProfileRadius(valve, half + 5, liftCm),
    radialErr,
    radialAt,
  };
}

// ---- complaint 4: manufacturable bearings -------------------------------------
// DOHC: the wall-built split stack in bearings.js (journal, film, shell, line,
// bore, casting, tab ring) on SPEC.cam.bearings stations x 4 cam lines. OHV: the
// front-insert stack ohv.js derives - nose, journal, retainer opening, tunnel bore -
// with the 7 press-fit journals and the axial air each lobe group keeps.
export function bearingFacts() {
  const stack = bearingStack();
  const ohvStack = ohvCamStack();
  const journals = ohvCamJournals();
  let minJournalAir = Infinity;
  for (const j of journals.journals) {
    for (const g of journals.groups) {
      const gap = j.x1 <= g.x0 ? g.x0 - j.x1 : j.x0 >= g.x1 ? j.x0 - g.x1 : -1;
      if (gap >= 0) minJournalAir = Math.min(minJournalAir, gap);
    }
  }
  return {
    stack,
    ohvStack,
    journals,
    minJournalAir,
    oilAz: { L: camOilAz(1), R: camOilAz(-1) },
    // one V12 cam line carries SPEC.cam.bearings stations; a bank carries an intake
    // and an exhaust cam line, and the build has two banks.
    columns: SPEC.cam.bearings.length * 4,
  };
}

// ---- complaint 5: the oil network ---------------------------------------------
// oilModel() publishes ONE network for both variants; every bored route walks back
// along its `from` chain to the pump, the way test/oil.test.mjs's chainTo does.
export function oilFacts() {
  const net = oilModel();
  const group = (keys) => keys.flatMap((k) => (Array.isArray(net[k]) ? net[k] : [net[k]]).map((r) => ({ ...r, group: k })));
  const routes = { dohc: group(DOHC_ROUTE_GROUPS), ohv: group(OHV_ROUTE_GROUPS) };
  const nodes = new Map();
  for (const arr of Object.values(routes)) for (const r of arr) nodes.set(r.id, r);
  nodes.set(net.pump.id, net.pump);
  nodes.set(net.pickup.id, net.pickup);
  const walk = (feed) => {
    const chain = [feed.id];
    let cur = feed;
    while (cur.id !== net.pump.id) {
      const next = (cur.from && nodes.get(cur.from)) || null;
      if (!next || chain.includes(next.id)) return { chain, reached: false };
      chain.push(next.id);
      cur = next;
    }
    return { chain, reached: true };
  };
  const census = (arr) => {
    const kinds = arr.reduce((m, f) => ({ ...m, [f.kind]: (m[f.kind] ?? 0) + 1 }), {});
    const walks = arr.map(walk);
    return {
      kinds,
      total: arr.length,
      walks,
      dry: walks.filter((w) => !w.reached),
      unpathed: arr.filter((f) => !(Array.isArray(f.path) && f.path.length >= 2 && f.drillR > 0)),
    };
  };
  return { net, dohc: census(routes.dohc), ohv: census(routes.ohv) };
}

// ---- the one thing the review praised -----------------------------------------
// The press-fit liner the cutaway shows: machined bore wall + published interference
// = liner OD, and the cast land the water stands off that OD on (SPEC.coolant's own
// landInCm wall, re-derived from waterInCm - linerOdCm rather than hand-copied).
export function praiseFacts() {
  return {
    linerOd: SPEC.coolant.linerOdCm,
    linerWall: SPEC.block.linerWallCm,
    boreShell: SPEC.block.boreShellRadius,
    waterIn: SPEC.coolant.waterInCm,
    land: SPEC.coolant.waterInCm - SPEC.coolant.linerOdCm,
    landPublished: SPEC.coolant.landInCm,
  };
}
