// ---------------------------------------------------------------------------
// src/engine/stiffness.js - issue #74: how far the published rocker shaft bends
// under the load the published valve spring puts on its rocker pivot.
//
// The bearing contract this answers: SPEC.variants.ohv.rocker.shaftClear 0.0300 is the
// whole oil film the turned journal rides on, so a shaft that bows by more than that
// presses itself against the line bore it is machined into. Issue #74 filed the droop
// as 0.0501 cm = 1.67 x that film. That figure is the ISOLATED-SPAN bound - one
// simply-supported 11.0000 cm span with a central load - while the shaft slice 8M-d
// drew is one piece over five lands, so the build's own model is a continuous beam.
// tmp/74-shaft.mjs -> tmp/v8-74-measure.out (output-sha256
// 0bef07fd5c35a356322c55ac793b217cf0b5130a7e871330a1b8aa689ebf9597) measured both on this
// tree at the 0.4500 section the issue filed with (I 0.03213 cm4 bored for the
// SPEC.oil.feedDrillR 0.1000 way):
//   isolated span 11.0000, central 122.2278 kgf   0.05024 cm = 1.67 x clearance
//   continuous, every bay at peak                 0.02601 cm = 0.87 x  (end bay)
//   continuous, one bay at peak, rest at seat     0.03370 cm = 1.12 x  (end bay)
//   continuous, the published cam cycle           0.03447 cm = 1.15 x  (end bay)
// Continuity buys a factor 1.45 and the bearing still closes: the published section is
// undersized. The cycle case is what this module publishes and what the law gates,
// because it is the load the published lift law and firing order actually put on the
// shaft, bay by bay.
//
// THE LOAD IS DERIVED, NOT TYPED. This repo models no forces anywhere, so every number
// in the chain names its assumption, exactly as the issue did:
//   spring rate from the drawn spring's geometry  k 37.6085 kgf/cm
//   seat load 7.5217 kgf at the 0.2000 cm preload, open load 48.8911 kgf at maxLift
//   a rocker presses its pivot with open load x (1 + rockerRatio) = 122.2278 kgf
// The two materials constants below are not SPEC numbers and are named as such.
//
// THE BEAM IS SOLVED AS A CONTINUOUS BEAM OVER SIMPLE SUPPORTS at the published journal
// stations, by the force method: the primary structure is simply supported between the
// outer lands, the intermediate lands are redundants, and compatibility at each of them
// is written with the Mohr integral of the unit-load moment diagrams, which for point
// loads on a prismatic beam is the closed form in continuousBeam(). Deflections are
// magnitudes toward the bore wall - the pivot press presses the shaft into its bore,
// whichever way the lever hangs.
//
// test/ohv-head.test.mjs gates this contract, and test/support/shaft-beam.mjs re-solves
// the same beam with a Hermite stiffness-matrix solve that shares no formula with this
// file; tmp/74-beam.mjs -> tmp/v8-74-beam.out (output-sha256
// 0fc1832ff3f4e38443de3812ea1dbfad9cedbcc2e011979aa518560c71c8941f) reads the two agreeing
// to 1.1e-10 relative across the whole 4x4 flexibility matrix of the published lines as
// that 0.4500 section made them, to 1.4e-10 with two bays' stations moved off mid-span, and
// to 5.9e-11 on every published bay's own worst-cycle load vector. The law repeats that
// cross-check on every run against whatever section is published now, at 1e-6 relative.
// ---------------------------------------------------------------------------
import { SPEC } from './spec.js';
import { ohvRockerLayout } from './layout.js';
import { ohvValveLift } from './ohv.js';

/** Shear modulus of valve-spring wire, kgf/cm2. A materials constant, not a SPEC number. */
export const SPRING_G = 790000;
/** Young modulus of a turned carbon-steel shaft, kgf/cm2. A materials constant, not a SPEC number. */
export const STEEL_E = 2.1e6;
/** Crank-angle step of the duty-cycle sweep, crank degrees. */
export const CYCLE_STEP_DEG = 0.25;

/**
 * The load chain of one rocker, derived from the drawn spring's own geometry.
 * Active coils are SPEC.valves.springCoils less the two closed ends, the way issue #74
 * counted them; the installed length is the head's stemToTip less the retainer gap less
 * the guide, so its difference against springFreeLength is the seat preload.
 */
export function rockerSpring() {
  const V = SPEC.valves, H = SPEC.head, R = SPEC.variants.ohv.rockerRatio;
  const wireDia = 2 * V.springWireRadius;
  const meanCoil = 2 * V.springRadius;
  const activeCoils = V.springCoils - 2;
  const k = (SPRING_G * wireDia ** 4) / (8 * meanCoil ** 3 * activeCoils);
  const installed = H.stemToTip - H.retainerGap - H.guideLength;
  const preload = V.springFreeLength - installed;
  const seatLoad = k * preload;
  const openLoad = seatLoad + k * V.maxLift;
  // A lever in equilibrium presses its pivot with both arm forces: the spring at the
  // valve arm, and rockerRatio times it at the pushrod arm, both toward the shaft.
  const pivotAt = (lift) => (seatLoad + k * lift) * (1 + R);
  return {
    wireDia, meanCoil, activeCoils, k, installed, preload,
    seatLoad, openLoad, pivotSeat: pivotAt(0), pivotPeak: pivotAt(V.maxLift), pivotAt,
  };
}

/**
 * Second moment of area of a turned shaft bored for its own oil way. This is the bored
 * section, not an idealisation: IUnbored is published beside it so the way's cost is a ratio
 * rather than a claim - 0.16 % of the section at the published 0.5000 journal over a
 * SPEC.oil.feedDrillR 0.1000 way, which is why the deflection is measured on the bored one.
 */
export function shaftSection(r = SPEC.variants.ohv.rocker.shaftR, boreR = SPEC.oil.feedDrillR) {
  return { r, boreR, I: (Math.PI * (r ** 4 - boreR ** 4)) / 4, IUnbored: (Math.PI * r ** 4) / 4 };
}

/** Gauss-Jordan with partial pivoting on a small dense symmetric system. */
function solveSquare(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-30)
      throw new Error(`continuousBeam(): column ${c} is singular: two published lands stand at one station, so this beam has no span between them`);
    if (piv !== c) [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / M[i][i]);
}

/**
 * A prismatic beam pinned at every station of `supports`, bending stiffness EI constant.
 *
 * deflect(pts, loads, xs) gives the transverse deflection at each x of xs (default: at
 * the load points) under point loads `loads` applied at `pts`. The influence function is
 * the Mohr integral of the two unit-load moment diagrams on a simply supported beam of
 * length L: with a the distance of the nearer of the two stations from the left support
 * and b the distance of the further one from the right, d = a b (L^2 - a^2 - b^2) /
 * (6 L EI). At p = q = L/2 that is L^3 / 48 EI - the textbook central-load span the
 * issue measured - and the isolated span is recovered below as a self-check.
 */
export function continuousBeam({ supports, EI }) {
  if (supports.length < 3) throw new Error('continuousBeam(): a beam needs at least three published lands');
  const x0 = supports[0], L = supports.at(-1) - x0;
  const infl = (p, q) => {
    const a = Math.min(p, q) - x0;
    const b = x0 + L - Math.max(p, q);
    return (a * b * (L * L - a * a - b * b)) / (6 * L * EI);
  };
  const inner = supports.slice(1, -1);
  const primary = (xs, pts, loads) => xs.map((x) => pts.reduce((s, q, k) => s + infl(x, q) * loads[k], 0));
  return {
    supports, EI, spanCm: L,
    deflect(pts, loads, xs = pts) {
      const base = primary(xs, pts, loads);
      if (!inner.length) return base;
      // Compatibility: whatever the primary beam deflects at an intermediate land,
      // that land's reaction must push back to zero.
      const rhs = inner.map((si) => -primary([si], pts, loads)[0]);
      const R = solveSquare(inner.map((si) => inner.map((sj) => infl(si, sj))), rhs);
      return base.map((w, i) => w + inner.reduce((s, sj, j) => s + infl(xs[i], sj) * R[j], 0));
    },
  };
}

/**
 * One row per published shaft line: the drawn lands it turns in, the drawn rockers that
 * load it, its bored section, and the bending stiffness that resists them.
 */
export function rockerShaftLines(id = 'ohv') {
  const L = ohvRockerLayout(id);
  const iron = SPEC.variants.ohv.rocker;
  return L.shafts.map((s) => {
    const rockers = L.sides[s.valve].rockers.filter((r) => r.bank === s.bank)
      .map((r) => ({ cyl: r.cyl, x: r.x })).sort((a, b) => a.x - b.x);
    const sec = shaftSection(iron.shaftR, s.oilR);
    return {
      bank: s.bank, valve: s.valve, r: s.r, boreR: s.boreR, oilR: s.oilR,
      I: sec.I, EI: STEEL_E * sec.I,
      journals: s.journals, land: 2 * iron.supportHalfWidth,
      spans: s.journals.slice(1).map((x, i) => x - s.journals[i]),
      rockers, clearance: iron.shaftClear,
    };
  });
}

/**
 * The deflection contract this module publishes, one row per shaft line.
 *
 * Per line: the isolated-span bound issue #74 filed against, the two static
 * continuous-beam cases, and the biggest deflection each rocker bay reaches through the
 * whole published cycle (lift read from src/engine/ohv.js every CYCLE_STEP_DEG, with
 * every cylinder of the line pressing with its own spring force at the same instant).
 * `worst` is the worst bay of the worst line at the worst instant - the number the law
 * holds inside SPEC.variants.ohv.rocker.shaftClear.
 */
export function rockerShaftDeflection(id = 'ohv') {
  const load = rockerSpring();
  const worstOf = (d) => d.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
  const lines = rockerShaftLines(id).map((line) => {
    const beam = continuousBeam({ supports: line.journals, EI: line.EI });
    const xs = line.rockers.map((r) => r.x);
    const allPeak = worstOf(beam.deflect(xs, xs.map(() => load.pivotPeak)));
    let onePeak = 0, onePeakBay = 0;
    xs.forEach((_, c) => {
      const w = worstOf(beam.deflect(xs, xs.map((__, i) => (i === c ? load.pivotPeak : load.pivotSeat))));
      if (Math.abs(w) > Math.abs(onePeak)) onePeak = w, onePeakBay = c;
    });
    const bay = xs.map((x, i) => ({ x, cyl: line.rockers[i].cyl, cm: 0, crankDeg: 0, loads: [] }));
    let cycle = 0, cycleAt = { crankDeg: 0, bay: 0, loads: [] };
    for (let th = 0; th < 720; th += CYCLE_STEP_DEG) {
      const loads = line.rockers
        .map((r) => ohvValveLift(SPEC.cylinders.find((c) => c.num === r.cyl), line.valve, th))
        .map(load.pivotAt);
      const d = beam.deflect(xs, loads);
      d.forEach((w, i) => {
        if (Math.abs(w) > Math.abs(bay[i].cm)) bay[i] = { x: xs[i], cyl: line.rockers[i].cyl, cm: w, crankDeg: th, loads };
      });
      const w = worstOf(d);
      if (Math.abs(w) > Math.abs(cycle)) cycle = w, cycleAt = { crankDeg: th, bay: d.indexOf(w), loads };
    }
    const span = Math.max(...line.spans);
    return {
      bank: line.bank, valve: line.valve, r: line.r, boreR: line.boreR, I: line.I, EI: line.EI,
      journals: line.journals, spans: line.spans, spanCm: span, clearance: line.clearance,
      rockers: line.rockers,
      // the bound issue #74 filed: this line's longest span read as one isolated span
      isolatedBoundCm: (load.pivotPeak * span ** 3) / (48 * line.EI),
      allPeakCm: allPeak, onePeakCm: onePeak, onePeakBay,
      bays: bay.map((b) => ({ ...b, ratio: Math.abs(b.cm) / line.clearance })),
      cycleWorstCm: cycle, cycleAt, cycleRatio: Math.abs(cycle) / line.clearance,
    };
  });
  let worst = null;
  for (const line of lines) {
    line.bays.forEach((b, i) => {
      if (!worst || Math.abs(b.cm) > Math.abs(worst.cm))
        worst = { bank: line.bank, valve: line.valve, cyl: b.cyl, x: b.x, crankDeg: b.crankDeg, loads: b.loads, cm: b.cm, clearance: line.clearance, ratio: Math.abs(b.cm) / line.clearance };
    });
  }
  return { material: { E: STEEL_E, G: SPRING_G }, load, stepDeg: CYCLE_STEP_DEG, lines, worst };
}
