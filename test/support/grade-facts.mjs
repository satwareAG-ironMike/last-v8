// The one generator behind the grade rubric in `specs/grade.md` (GATES row A1-G10).
//
// Why this file exists: `specs/grade.md` is a doc that answers the first review's five
// mechanical complaints with numbers. AGENTS.md's generated-drift rule says a repeated
// fact must derive from one named authority and may not be hand-copied - row A1-G8 had to
// teach that lesson to README.md after three counts there had silently rotted. So every
// number the rubric prints is produced here, off the same published engine modules the
// gates that closed each complaint produced their own measurements from, and
// `test/grade.test.mjs` refuses a rubric line whose number this generator no longer
// produces. Nothing in here re-gates the geometry: each complaint's own row (A1-G1,
// A1-G2, A1-G3, A1-G4, A1-G6, A1-G7) keeps its own laws and records. This reads the
// contracts those laws published.
import { SPEC } from '../../src/engine/spec.js';
import { coolantNetwork } from '../../src/engine/coolant.js';
import { chainPitch, chainWidth, driveContract } from '../../src/engine/drive.js';
import {
  eventDuration,
  lobeContactLift,
  lobeHalfCamDeg,
  lobeMaxRadius,
  lobeMaxWalk,
  lobeMinCurvature,
  lobeProfileRadius,
} from '../../src/engine/timing.js';
import { bearingStack } from '../../src/engine/bearings.js';
import { ohvBearings, ohvHousing } from '../../src/engine/layout.js';
import { oilNetwork } from '../../src/engine/oil.js';

export const VARIANTS = ['dohc', 'ohv'];
export const BASE_CM = SPEC.head.camBaseRadius;

// ---- complaint 1: the casting's cooling ----
export function coolingFacts() {
  const nets = Object.fromEntries(VARIANTS.map((id) => [id, coolantNetwork(id)]));
  const spans = Object.values(nets).flatMap((net) =>
    net.ports.map((p) => {
      const a0 = Math.min(...p.legs.map((l) => l.leg.a0));
      const a1 = Math.max(...p.legs.map((l) => l.leg.a1));
      return { id: `${net.variant}/${p.id}`, a0, a1, span: a1 - a0 };
    }),
  );
  const shortest = spans.reduce((best, s) => (s.span < best.span ? s : best), spans[0]);
  return { nets, counts: nets.dohc.counts, spans, shortest };
}

// ---- complaint 2: the cam drive ----
export function driveFacts() {
  const pitch = chainPitch(SPEC.crank.sprocket);
  const contracts = Object.fromEntries(VARIANTS.map((id) => [id, driveContract(id)]));
  const runs = Object.values(contracts).flatMap((d) =>
    d.runs.map((r) => ({
      variant: d.variant,
      id: `${d.variant}/${r.bank}-${r.valve}`,
      D: r.D,
      teeth: r.teeth,
      wrap: r.wrap,
      linkCount: r.linkCount,
      loop: r.loop,
      error: Math.abs(r.loop - r.linkCount * pitch),
    })),
  );
  const bands = SPEC.cam.sprocket.bands;
  let bandPitch = Infinity;
  for (let i = 1; i < bands.length; i++) bandPitch = Math.min(bandPitch, bands[i] - bands[i - 1]);
  const worst = runs.reduce((best, r) => (r.error > best.error ? r : best), runs[0]);
  return { pitch, width: chainWidth(), contracts, runs, bandPitch, worst };
}

// ---- complaint 3: the lobe profile and the follower's contact law ----
// `liftCm` is the grind the cam is cut to: maxLift for a DOHC bucket sitting on the
// lobe, maxLift / rockerRatio for the OHV lever (src/engine/timing.js camLiftCm).
export function lobeFacts(valve, liftCm = SPEC.valves.maxLift) {
  const half = lobeHalfCamDeg(valve);
  const slope = (psi) => (lobeContactLift(valve, psi + 0.05, liftCm) - lobeContactLift(valve, psi - 0.05, liftCm)) / 0.1;
  let radialErr = 0;
  let radialAt = 0;
  for (let psi = 0; psi <= half; psi += 0.1) {
    const err = Math.abs(lobeContactLift(valve, psi, liftCm) - (lobeProfileRadius(valve, psi, liftCm) - BASE_CM));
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
    base: BASE_CM,
    nose: lobeMaxRadius(valve, liftCm),
    lift: lobeContactLift(valve, 0, liftCm),
    walk: lobeMaxWalk(valve, liftCm),
    curvature: lobeMinCurvature(valve, liftCm),
    midSlope: Math.abs(slope(half / 2)),
    rampSlope: Math.abs(slope(half - 1)),
    edgeLift: lobeContactLift(valve, half - 0.01, liftCm),
    edgeRadius: lobeProfileRadius(valve, half + 5, liftCm),
    radialErr,
    radialAt,
  };
}

// ---- complaint 4: manufacturable bearings ----
export function bearingFacts() {
  const stack = bearingStack();
  const ohv = ohvBearings();
  const tunnel = ohvHousing();
  return {
    stack,
    ohv,
    tunnel,
    // one DOHC cam line carries SPEC.cam.bearings bearings; a bank carries an intake and
    // an exhaust cam line, and the build has two banks.
    columns: SPEC.cam.bearings.length * 2 * 2,
  };
}

// ---- complaint 5: the oil network ----
export function oilFacts(id) {
  const net = oilNetwork(id);
  const kinds = net.feeds.reduce((m, f) => ({ ...m, [f.kind]: (m[f.kind] ?? 0) + 1 }), {});
  const nodes = new Map();
  const add = (x) => {
    if (x && typeof x === 'object' && x.id) nodes.set(x.id, x);
  };
  add(net.pump);
  add(net.pickup);
  add(net.gauge);
  add(net.supply);
  add(net.lifterGallery);
  for (const arr of [net.galleries, net.camGalleries, net.headGalleries, net.pendingGalleries, net.links, net.bridges, net.feeds]) {
    for (const x of arr ?? []) add(x);
  }
  // Walk every feed back along the origins the network itself publishes - a feed comes
  // `from` another member, or out of a `gallery` - until it lands on the pump.
  const walk = (feed) => {
    const chain = [feed.id];
    let cur = feed;
    while (cur.id !== net.pump.id) {
      const next = (cur.from && nodes.get(cur.from)) || (cur.gallery && nodes.get(cur.gallery)) || null;
      if (!next || chain.includes(next.id)) return { chain, reached: false };
      chain.push(next.id);
      cur = next;
    }
    return { chain, reached: true };
  };
  const walks = net.feeds.map(walk);
  const dry = walks.filter((w) => !w.reached);
  const unpathed = net.feeds.filter((f) => !(Array.isArray(f.path) && f.path.length >= 2 && f.drillR > 0));
  const published = SPEC.oil.counts[id];
  // SPEC.oil.counts counts bearings and followers; a feed's own `kind` names the one it
  // drills to, so the two vocabularies match on the singular of the count name.
  const kindOf = { mains: 'main', rods: 'rod', cams: 'cam', lifters: 'lifter', shafts: 'shaft' };
  const mismatched = Object.entries(published).filter(([name, want]) => kinds[kindOf[name] ?? name] !== want);
  return { net, kinds, published, total: net.feeds.length, walks, dry, unpathed, mismatched };
}

// ---- the one thing the review praised ----
export function praiseFacts() {
  return {
    linerOd: SPEC.coolant.linerOdCm,
    linerWall: SPEC.block.linerWallCm,
    boreShell: SPEC.block.boreShellRadius,
    land: SPEC.coolant.landCm,
    waterIn: SPEC.coolant.waterInCm,
  };
}
