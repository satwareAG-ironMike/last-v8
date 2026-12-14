// ---------------------------------------------------------------------------
// src/engine/ohv.js - the OHV variant's cam layout for V12 (issue #8 item 2,
// V12 form; GATES P2-G2/P2-G3). One central 24-lobe cam stands on the V
// bisector below the crank, turning 2:1 off the crank; the intake lifters
// ride their bank's azimuth and the exhaust bores lean outboard off it (the
// lever laws in test/ohv.test.mjs measure why), the lift reaching the
// published 1.2 cm valve travel through the published rocker ratio.
//
// Every number derives from SPEC.variants.ohv, the grinder law
// src/engine/timing.js machines at this variant's lift, and the bank
// azimuths SPEC.banks publishes - the housing and follower rungs, the
// renderer and the laws read these values and may not type their own.
// The published choices are measured, not inherited from v8: camBelowCrankCm
// 10.40 - the rod big end sweeps crank radius + bigEndRadius = 7.1 cm, wider
// than the 6.3 counterweight circle the first candidate 9.60 stood inside
// (tmp/v12-383-2n2-stack-probe.out, the 2N-2 RED/GREEN records) - and the
// grind reusing SPEC.valves.lobeNoseRadius at the OHV lift (p 1.6107, float
// floor 6.089e-9 cm, walk 1.1459 cm inside a 1.7 cm face less the 0.15 cm
// edge reserve: tmp/v12-363-2n-ohv-fit.out).
//
// 2N-1 is the data layer: SPEC.variants.ohv.drawn reads false and
// pendingHardware names every piece the housing and follower rungs still owe
// (block cam tunnel, lifters, pushrods, rockers, rocker covers).
// ---------------------------------------------------------------------------
import { SPEC, STATION_JOINTS_X, BANKS, DEG, polarDir, bankUp, bankOut, wrap360, signedAngle, panFlangeHalfWidth } from './spec.js';
import {
  camAzimuth, crankEvent, eventMid, lobeFaceDistance, lobeProfileRadius,
  lobeContactWalk, lobeContactCurvature,
} from './timing.js';

const V = SPEC.variants.ohv;
const H = SPEC.head;

/**
 * The lift this variant's cam is ground to at its followers: the published
 * valve lift divided by the published rocker ratio. A DOHC bucket rides the
 * lift directly; here a rocker lever stands between lobe and valve, so the
 * nose gets smaller and the valve lift stays what the head's crown-clearance
 * law is measured at. Derived, never typed.
 */
export const ohvCamLiftCm = () => SPEC.valves.maxLift / V.rockerRatio;

/** The flat face each lifter rides: the cam grinds against this disc. */
export const ohvLifterFace = () => V.lifterFaceRadius;

/** The cam axis: on the V bisector, camBelowCrankCm under the crank centre. */
export function ohvCamAxis() {
  return { y: 0, z: -V.camBelowCrankCm };
}

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The exhaust lean (slice 2N-3): the smallest tilt, outboard per bank, at
 * which a hub-pivoted exhaust rocker opens its valve on arms the grinder can
 * cut. The untilted bearing degenerates - the exhaust valve axis crosses the
 * solved pivot locus (arm 0.003 at plane 35.87, tmp/v12-422-2n3-sweep.out) -
 * and the same-side alternatives press the valve shut instead of opening it
 * (tmp/v12-424-2n3-lever2.out). A flat follower whose axis passes through the
 * cam axis reads the same tangent-plane support at ANY azimuth, so the lean
 * moves the lever arms and leaves the grind's 0.8 cam lift and the 1.2 valve
 * lift exactly as the merged 2N-1 laws measured them.
 */
const tiltCache = new Map();
function tiltFor(bank, valve) {
  const key = `${bank}${valve}`;
  if (tiltCache.has(key)) return tiltCache.get(key);
  const solved = solveLean(bank, valve);
  tiltCache.set(key, solved);
  return solved;
}

/**
 * The bank-frame cam-axis point and the crank-axis point (D up the world z).
 */
const camIn = (bank) => {
  const up = bankUp(bank), out = bankOut(bank), cam = ohvCamAxis();
  return [dot3([0, cam.y, cam.z], up), dot3([0, cam.y, cam.z], out)];
};
const crankIn = (bank) => {
  const up = bankUp(bank), out = bankOut(bank), cam = ohvCamAxis();
  const a = [0, cam.y, cam.z + V.camBelowCrankCm];
  return [dot3(a, up), dot3(a, out)];
};

/**
 * The 2N-3c bore line at a candidate lean: the polar azimuth's direction in
 * the bank plane plus the published perpendicular stand-off on the normal
 * perp = (-d1, d0) - the side that ADDS to the line's perpendicular from the
 * crank axis, P = D sin psi + rho (measured against the sweep probe series:
 * the opposite normal stands the bore INTO the crank line and the valley).
 * The flat-tappet face plane stays tangent to the lobe for any perpendicular
 * offset, so this moves the line, the contact and the grind nothing else.
 */
const lineAtLean = (bank, t) => {
  const up = bankUp(bank), out = bankOut(bank);
  const u = polarDir(BANKS[bank].az + BANKS[bank].outSign * t);
  let d = [dot3(u, up), dot3(u, out)];
  const n = Math.hypot(d[0], d[1]); d = [d[0] / n, d[1] / n];
  const [ca, co] = camIn(bank);
  const off = typeof V.follower.boreOffCm === 'number' ? V.follower.boreOffCm : 0;
  return { p: [ca - off * d[1], co + off * d[0]], d };
};

/** A bore line's perpendicular from the crank axis: D sin psi + rho. */
const perpFromCrank = (bank, { p, d }) => {
  const [Ca, Co] = crankIn(bank);
  return Math.abs((Ca - p[0]) * d[1] - (Co - p[1]) * d[0]);
};

// the airs the 2N-3c sweep law set measures (test/ohv-sweep.test.mjs):
// 0.25 cm over the pushrod surface outside the big-end circle
const SWEEP_ROD_AIR = 0.25;
const sweepClear = (bank, t) => {
  const F = V.follower;
  const bigEnd = SPEC.crank.radius + SPEC.rod.bigEndRadius;
  if (perpFromCrank(bank, lineAtLean(bank, t)) < bigEnd + F.rodR + SWEEP_ROD_AIR) return false;
  return F.boreOffCm + F.contactPatchCm <= F.bodyR + 1e-9;
};

/**
 * The lean one row stands on: the smallest tilt step on the published grid
 * that BOTH clears the crank big-end sweep (the 2N-3c law set - the
 * bank-azimuth line stands only D sin 30 = 5.200 cm off the crank axis,
 * inside the 7.1 big-end circle, and lean alone exhausts the cap before it
 * clears) AND admits a rocker row. The exhaust row stands furthest outboard:
 * the cup fit (tmp/v12-422-2n3-sweep.out, tmp/v12-424-2n3-lever2.out) and
 * the lean law's order (test/ohv.test.mjs) both want it there.
 */
function solveLean(bank, valve) {
  const IRON = V.rocker;
  const fits = (t) => sweepClear(bank, t) && Boolean(solveLever(bank, valve, lineAtLean(bank, t)));
  let t = 0;
  for (; t <= IRON.tiltCapDeg + 1e-9; t += IRON.tiltStepDeg) if (fits(t)) break;
  if (t > IRON.tiltCapDeg + 1e-9) {
    throw new Error(`ohv.js: no ${valve} follower lean up to ${IRON.tiltCapDeg} deg both clears the ${SPEC.crank.radius + SPEC.rod.bigEndRadius} cm big-end sweep with the ${V.follower.boreOffCm} cm stand-off and opens the rocker on arms >= ${IRON.armMinValve}/${IRON.armMinCup} - the head rows, the offset law and the published lever iron have no solution together`);
  }
  if (valve === 'exhaust') {
    const tIn = tiltFor(bank, 'intake');
    while (t <= tIn + 1e-9 || !fits(t)) {
      t = +(t + IRON.tiltStepDeg).toFixed(10);
      if (t > IRON.tiltCapDeg + 1e-9) {
        throw new Error(`ohv.js: no exhaust lean outboard of the intake's ${tIn} deg fits inside the ${IRON.tiltCapDeg} deg cap - the two same-station bores have no distinct solution`);
      }
    }
  }
  return t;
}

/**
 * Solve one shaft row: hub plane/out such that
 *   d(hub, valve axis) = rockerRatio * d(hub, follower line)
 * exactly, the two lines on OPPOSITE sides of the hub (the lever opens), the
 * arms on or above the published minima, the plane above the tip's reach plus
 * its iron. For the exhaust row the follower line must also stand outboard of
 * the untilted bearing at the shaft plane - the valley is the coolant
 * jacket's band. Returns null when this tilt admits no row; the caller then
 * steps the tilt.
 */
function solveLever(bank, valve, line) {
  const { d, p } = line;
  const IRON = V.rocker;
  const up = bankUp(bank), out = bankOut(bank), cam = ohvCamAxis();
  const co = dot3([0, cam.y, cam.z], out);
  const s = valve === 'intake' ? -1 : 1;
  const Sv = [H.seatA, s * H.seatOffset];
  const Vd = [Math.cos(H.valveAngle * DEG), s * Math.sin(H.valveAngle * DEG)];
  const tipReach = H.seatA + H.stemToTip * Vd[0];
  const plane0 = tipReach + IRON.padClr + IRON.shaftR;
  for (let pl = plane0; pl <= plane0 + IRON.planeSearchCm; pl += IRON.planeStepCm) {
    const K1 = (pl - Sv[0]) * Vd[1] + Sv[1] * Vd[0];
    const K2 = (pl - p[0]) * d[1] + p[1] * d[0];
    for (const b1 of [1, -1]) for (const b2 of [1, -1]) {
      const den = V.rockerRatio * b2 * d[0] - b1 * Vd[0];
      if (Math.abs(den) < 1e-12) continue;
      const q = (V.rockerRatio * b2 * K2 - b1 * K1) / den;
      const dv = Math.abs(K1 - q * Vd[0]), dp = Math.abs(K2 - q * d[0]);
      if (Math.abs(dv - V.rockerRatio * dp) > 1e-9) continue;
      const sideV = Math.sign((pl - Sv[0]) * Vd[1] - (q - Sv[1]) * Vd[0]) || 1;
      const sideP = Math.sign((pl - p[0]) * d[1] - (q - p[1]) * d[0]) || 1;
      if (sideV === sideP) continue; // the lever would press its valve shut
      if (dv < IRON.armMinValve || dp < IRON.armMinCup) continue;
      const outAt = p[1] + ((pl - p[0]) / d[0]) * d[1];
      if (valve === 'exhaust' && outAt <= co + IRON.outboardMinCm) continue;
      return { plane: pl, out: q, armValve: dv, armCup: dp };
    }
  }
  return null;
}

const followerDir = (bank, valve) => lineAtLean(bank, tiltFor(bank, valve)).d;

/**
 * The axis a lifter stands on, in azimuth off the cam axis, in the same polar
 * frame SPEC.banks, drive.js and timing.js use (0 = +z, toward +y). The
 * intake bore runs parallel to its bank's deck normal; the exhaust bore leans
 * outboard by the tilt tiltFor() solves for (slice 2N-3).
 */
export function lifterAzimuth(bank, valve) {
  const b = BANKS[bank];
  return wrap360(b.az + b.outSign * tiltFor(bank, valve));
}

/**
 * The published bore line of one follower row: direction and stand-off
 * origin in the bank's own frame, and the same origin/direction in world
 * y/z for the modules that route in the crankcase frame (the renderer, the
 * oil network). One law, exported - the 2N-4a run learned the hard way what
 * a re-typed line does when the solve moves.
 */
export function ohvFollowerLine(bank, valve) {
  const line = lineAtLean(bank, tiltFor(bank, valve));
  const up = bankUp(bank), out = bankOut(bank);
  return {
    ...line,
    psi: lifterAzimuth(bank, valve),
    origin: {
      y: line.p[0] * up[1] + line.p[1] * out[1],
      z: line.p[0] * up[2] + line.p[1] * out[2],
    },
    dir: {
      y: line.d[0] * up[1] + line.d[1] * out[1],
      z: line.d[0] * up[2] + line.d[1] * out[2],
    },
  };
}

/**
 * The four shaft rows (bank x side) the rocker rung will bore: hub plane and
 * out, the perpendicular arms the laws re-measure, the follower azimuth each
 * row's pushrod line runs on. Derived by the solver above from the published
 * iron - typed by no one.
 */
export function ohvRockerRows() {
  return ['L', 'R'].flatMap((bank) => ['intake', 'exhaust'].map((valve) => {
    const line = lineAtLean(bank, tiltFor(bank, valve));
    const row = solveLever(bank, valve, line);
    if (!row) throw new Error(`ohvRockerRows(): no row for bank ${bank} ${valve} at its published bearing - the tilt law and the iron disagree`);
    return { bank, valve, psi: lifterAzimuth(bank, valve), ...row };
  }));
}

/**
 * One pushrod line per lifter bore, coaxial with it: deck face to shaft plane
 * on the lobe half-pitch x (intake aft of the station centre, exhaust fore -
 * the same pair order the 2N-2 lobe groups publish).
 */
export function ohvPushrods() {
  const w = H.camLobeWidth / 2;
  const rows = ohvRockerRows();
  return SPEC.cylinders.flatMap((c) => ['intake', 'exhaust'].map((valve) => {
    const st = SPEC.block.stations[c.station];
    const row = rows.find((r) => r.bank === c.bank && r.valve === valve);
    const d = followerDir(c.bank, valve);
    return {
      cyl: c.num, bank: c.bank, valve,
      x: valve === 'intake' ? st - w : st + w,
      psi: lifterAzimuth(c.bank, valve),
      fromAlong: H.deckA, cupAlong: row.plane,
      length: (row.plane - H.deckA) / d[0],
    };
  }));
}

/** Baked nose azimuth of one of the 24 lobes, in the cam group's own frame. */
export function ohvLobeIndexAngle(cyl, valve) {
  return wrap360(lifterAzimuth(cyl.bank, valve) - camAzimuth(cyl.bank, crankEvent(cyl, eventMid(valve))));
}

/** Absolute azimuth of that lobe's nose at crank angle theta. */
export function ohvLobeAzimuth(cyl, valve, theta) {
  return wrap360(camAzimuth(cyl.bank, theta) + ohvLobeIndexAngle(cyl, valve));
}

/** The outline radius of one of this variant's 24 lobes at polar angle alpha. */
export const ohvLobeProfileRadius = (valve, alpha) => lobeProfileRadius(valve, alpha, ohvCamLiftCm());

/** The tangent-plane distance of that lobe at psi cam degrees off its nose. */
export const ohvLobeFaceDistance = (valve, psiDeg) => lobeFaceDistance(valve, psiDeg, ohvCamLiftCm());

/** How far the contact patch slides off axis at psi (A1-G1 walk law, OHV grind). */
export const ohvLobeContactWalk = (valve, psiDeg) => lobeContactWalk(valve, psiDeg, ohvCamLiftCm());

/** The grind's curvature at psi: positive everywhere the DOHC grind is. */
export const ohvLobeContactCurvature = (valve, psiDeg) => lobeContactCurvature(valve, psiDeg, ohvCamLiftCm());

/**
 * The lift a lifter rides: the lobe's tangent-plane distance along the lifter
 * axis less the ground base circle. The same contact law the DOHC buckets
 * ride (timing.js valveLift), on this variant's own follower direction - so
 * no lifter face is ever cut by a lobe, because the outline is the envelope
 * of those planes (issue #8 item 3, landed on this branch as A1-G6).
 */
export function ohvLift(cyl, valve, theta) {
  const psi = signedAngle(ohvLobeAzimuth(cyl, valve, theta) - lifterAzimuth(cyl.bank, valve));
  return Math.max(0, ohvLobeFaceDistance(valve, psi) - H.camBaseRadius);
}

/**
 * The lift the valve sees: the follower's travel through the lever, read as the
 * TIP arc travel of the drive angle that puts the pad on the pushrod - the
 * closed form v8 posed with since PR #167, ported to this line's rows by issue
 * #168. `ohvLift` is what the flat tappet rides at - the cam's own grind,
 * 0.8 cm at the published ratio. The follower-side promise is exact because the
 * grind was derived as maxLift / ratio rather than typed beside it: the lobe
 * peak times SPEC.variants.ohv.rockerRatio is the 1.2 cm the head's
 * crown-clearance law is measured at. What the valve row is posed with is the
 * tip travel of that same turn along its valve axis, and the row peaks at
 * ohvPublishedLiftCm(valve) - 1.200000 cm intake / 1.200000 cm exhaust at the
 * published grind, because this line's iron stands BOTH press points at the
 * foot of the journal's perpendicular, where pad and tip travel are both
 * arm x sin t and the ratio holds on the arc (v8's off-foot iron delivers
 * 1.091972 / 0.849761 instead, PR #171 - same decision, measured per line).
 *
 * It is NOT timing.js valveLift: that reads the DOHC buckets, and this variant
 * has neither a bucket on the cam nor a cam in its heads.
 */
export function ohvValveLift(cyl, valve, theta) {
  const lv = ohvLeverKinematics(cyl.bank, valve);
  return lv.valveLiftCm(ohvLift(cyl, valve, theta));
}

// ---- the lever contact closed form (issue #168, the v8 PR #167/#171 port) ----

/**
 * The travel of one press point of a rigid lever turned t rad about its journal,
 * read along the bank-frame unit axis e: the point stands at rest `arm` cm off
 * the journal in the unit direction w, so its displacement is arm x (rot(w,t)-w)
 * and the travel along e is
 *
 *   moved(t) = arm [ (w.e)(cos t - 1) + (w0 e1 - w1 e0) sin t ]
 *
 * A press point standing at the foot of the journal's perpendicular on its line
 * has w.e = 0 and travels arm sin t exactly. What reading an arc linearly costs
 * was measured on this line's old bank-along pose (tmp/v12-168-probe.out): the
 * drawn pad stood 0.006754 cm (intake) / 0.014827 cm (exhaust) off the rod top
 * along its bore at the follower peak - the same defect family as v8's 0.073918
 * cm separation (#79), smaller here because the turns here are 6.6/13.9 deg.
 */
const pressTravel = (arm, w, e, t) => {
  const s = Math.sin(t), c = Math.cos(t);
  return arm * ((w[0] * e[0] + w[1] * e[1]) * (c - 1) + (w[0] * e[1] - w[1] * e[0]) * s);
};

let leverKinMemo = null;
/**
 * The pad/tip travel closed form of one row's lever on one bank, solved from
 * ohvRockerRows()/ohvFollowerLine()/SPEC.head alone - the same three sources
 * the drawn lever is machined from: the cup stands at the foot of the journal's
 * perpendicular onto the published bore line, the tip at the foot onto the
 * valve axis. turn(lift) is the signed drive angle whose pad travel ALONG THE
 * BORE AXIS equals that follower lift (the renderer's rot2 convention), and
 * valveLiftCm(lift) is the tip travel along the valve axis that same turn
 * delivers. An iron whose press point drifts off the perpendicular foot is
 * refused, not silently trusted: this line's arc-exactness rides on the feet.
 */
export function ohvLeverKinematics(bank, valve) {
  if (leverKinMemo === null) {
    const kin = {};
    for (const row of ohvRockerRows()) {
      const line = ohvFollowerLine(row.bank, row.valve);
      const s = row.valve === 'intake' ? -1 : 1;
      const Sv = [H.seatA, s * H.seatOffset];
      const Vd = [Math.cos(H.valveAngle * DEG), s * Math.sin(H.valveAngle * DEG)];
      const q = [row.plane, row.out];
      const foot = (p, d) => {
        const t = (q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1];
        return [p[0] + t * d[0], p[1] + t * d[1]];
      };
      const unit = (v) => { const n = Math.hypot(v[0], v[1]); return [v[0] / n, v[1] / n]; };
      const wc = unit(foot(line.p, line.d).map((v, i) => v - q[i]));
      const wt = unit(foot(Sv, Vd).map((v, i) => v - q[i]));
      const offP = Math.abs(wc[0] * line.d[0] + wc[1] * line.d[1]);
      const offT = Math.abs(wt[0] * Vd[0] + wt[1] * Vd[1]);
      if (offP > 1e-9 || offT > 1e-9)
        throw new Error(`ohvLeverKinematics(): the ${row.bank} ${row.valve} lever's cup stands ${offP.toExponential(3)} and its tip ${offT.toExponential(3)} off the perpendicular feet - the closed form reads arm sin t travel on a feet iron, re-derive it for the new iron (issue #168)`);
      const kP = wc[0] * line.d[1] - wc[1] * line.d[0]; // pad travel = armCup kP sin t
      const kT = wt[0] * Vd[1] - wt[1] * Vd[0]; // tip travel along Vd = armValve kT sin t
      if (kT / kP >= 0)
        throw new Error(`ohvLeverKinematics(): the ${row.bank} ${row.valve} lever would press its valve open-side-backwards (kT ${kT.toFixed(6)} over kP ${kP.toFixed(6)}) - solveLever's opposite-side guarantee broke`);
      const entry = {
        armValve: row.armValve, armCup: row.armCup, kP, kT,
        turn(lift) {
          if (lift === 0) return 0; // the lobe is on its base circle: the lever sits at rest exactly
          const sinT = lift / (row.armCup * kP);
          if (Math.abs(sinT) > 1 + 1e-12)
            throw new Error(`ohvLeverKinematics(): the ${row.bank} ${row.valve} lever produces at most ${row.armCup.toFixed(4)} cm of pad travel over its turn, so a ${lift.toFixed(4)} cm follower lift has no drive angle - the lobe grinds past its lever`);
          return Math.asin(Math.min(1, Math.max(-1, sinT)));
        },
        valveLiftCm(lift) {
          return -pressTravel(row.armValve, wt, Vd, entry.turn(lift)); // the valve opens along -Vd
        },
      };
      kin[`${row.bank}${row.valve}`] = entry;
    }
    leverKinMemo = kin;
  }
  return leverKinMemo[`${bank}${valve}`];
}

/** The arc-exact drive angle of one lever at one crank pose: the turn whose pad
 *  travel along its bore axis equals the lift its lobe gives its follower
 *  (issue #168, v8's PR #167 law). The renderer poses every lever with this. */
export function ohvLeverAngle(cyl, valve, theta) {
  return ohvLeverKinematics(cyl.bank, valve).turn(ohvLift(cyl, valve, theta));
}

/**
 * Issue #168 (option 2 of the three the issue named, as decided on v8 by
 * PR #171): the valve-side lift this variant publishes for one row - the tip
 * travel ohvLeverKinematics delivers at the peak lift the published grind
 * gives its follower, derived from the same closed form the renderer poses
 * with, never typed and never SPEC.valves.maxLift re-read at the valve. On
 * this line's feet-of-perpendicular iron it reads 1.200000 cm for BOTH rows:
 * the tip arm is exactly ratio x the cup arm (the row solver's own 1e-9
 * identity) and both press points travel arm sin t, so this iron reaches its
 * arc promise at the valve - tmp/v12-168-probe.out measured the delivered tip
 * at ratio x lift to 5.551e-16 cm over the whole grind. The divergence from
 * v8 (1.091972 intake / 0.849761 exhaust at its 0.733333 grind) is the two
 * lines' iron, not two decisions: both lines publish what their geometry
 * delivers. SPEC.valves.maxLift stays the grind and crown-clearance identity
 * (the cam is still ground to maxLift / rockerRatio and the DOHC row still
 * rides maxLift directly); ohvRockerRows solves one plane for both banks, so
 * a bank split here is refused, not averaged.
 */
export function ohvPublishedLiftCm(valve) {
  const rows = ['L', 'R'].map((bank) => ohvLeverKinematics(bank, valve).valveLiftCm(ohvCamLiftCm()));
  if (Math.abs(rows[0] - rows[1]) > 1e-9)
    throw new Error(`ohvPublishedLiftCm('${valve}'): the ${valve} row delivers ${rows[0].toFixed(6)} cm on bank L and ${rows[1].toFixed(6)} cm on bank R at the published grind, while ohvRockerRows solves one ${valve} row plane for both banks - there is no single row lift to publish`);
  return rows[0];
}

// ---- front-insert tunnel stack (slice 2N-2, issue #8 item 4, V12 form) ----

// The clearances this tunnel is built on: 0.05 cm ground clearance on the
// journal (the DOHC convention bore = journal + 0.05, src/engine/oil.js),
// 0.05 cm shell clearance inside the ring, a 0.10 cm press-fit ring wall and
// a 0.35 cm casting skin from bore to anything outside. All four are stepped
// the way the tree turns, and the crank-circle laws re-measure the result.
const GROUND_CLR = 0.05;
const SHELL_CLR = 0.05;
const RING_WALL = 0.1;
const TUNNEL_SKIN = 0.35;

/**
 * The ring stack the OHV cam turns in, derived from the grind (A1-G7
 * reading, V12 form): the journal is ground to the cam's own widest outline
 * plus clearance, so every lobe nose passes its own AND every other ring on
 * the way in through the retainer opening - no load-bearing bore in this
 * tunnel is smaller than a nose. The variant block's cam tower radius is
 * the 0.05-stepped extent of depth + skin envelope: the DOHC crankcase drum
 * (11.6) cannot hold it, which is why the housing is this variant's own
 * casting and not a drilling of the DOHC one.
 */
export function ohvCamStack() {
  const nose = H.camBaseRadius + ohvCamLiftCm();
  const journalR = nose + GROUND_CLR;
  const ringId = journalR + SHELL_CLR; // == the retainer opening a nose slides through
  const tunnelBore = ringId + RING_WALL;
  const skinEnv = tunnelBore + TUNNEL_SKIN;
  const towerR = Math.ceil((V.camBelowCrankCm + skinEnv) / 0.05) * 0.05;
  return { nose, journalR, ringId, tunnelBore, skinEnv, towerR };
}

/**
 * The Y-block pan datum the OHV build casts to house its own cam tunnel
 * (issue #16, v12 form). Measured before this row existed, on the published
 * stack and the drawn boss (tmp/v12-16-probe.mjs -> tmp/v12-16-probe.out): at
 * camBelowCrankCm 10.40 the machined tunnel floor stands z -13.00 and the boss
 * skin floor z -13.35, while the only pan-rail face the tree then published was
 * the DOHC one at -11.60 - the tunnel floor stood 1.40 cm BELOW the face the pan
 * bolts to (v8 measured 2.0 cm at C 10.8 with a 2.80 face; same defect, this
 * tree's numbers), and the drawn boss hung inside the drawn oil-pan volume.
 * The rod big end pins the cam depth (0.35 of margin over its 7.1 circle, the
 * law in test/ohv.test.mjs), so no shallower cam can lift the floor over the
 * DOHC rail: at bore floor >= -11.60 the depth would need D <= 9.00 against the
 * big-end floor D >= 10.35. The casting therefore follows the issue's own
 * prescription - the deep-skirt (Y-block) kind, "a rail of today's own depth"
 * (panFlangeZ - panRailZ = 0.45) cast below the tunnel. Every row derives:
 *   skirtRailWallCm  the wall the boss skin floor keeps over the seal plane
 *                    (the same thin-floor wall SPEC.oil.ohv.reliefFloorWallCm
 *                    holds over the bore at the clamp windows)
 *   bossFloorZ       -D - skinEnv:  the lowest casting face about the cam axis
 *   tunnelFloorZ     -D - tunnelBore: the machined bore floor
 *   panRailZ         the variant pan-rail face: boss floor less the seal wall,
 *                    stepped DOWN to the tree's 0.05 grid (-13.55)
 *   panFlangeZ       panRailZ + today's rail depth (-13.10)
 *   halfWidthCm      the flange lane the stand already bolts to
 *   panSealZ         the plane the variant pan bolts to: today's pan seals on its rail
 *                    face, and for this deep-skirt casting that face is the machined
 *                    flange plane (issue #163 acceptance: "seals on
 *                    ohvPanDatum().panFlangeZ"), so the seal row is the flange row
 *   sumpFloorZ       panSealZ less SPEC.oil.panDepth: the tree's own sump depth hung
 *                    from the variant seal (-16.10), the plane the pickup and pump
 *                    re-hang on (issue #163; laws in test/ohv.test.mjs)
 * What this datum does NOT do: it does not move the DOHC rail plane, and the DOHC
 * pan/pump iron the block and oil renderers draw hangs from that plane untouched;
 * the variant's own pan, plug, pickup and pump hang from these rows. The test-stand
 * pinning follows the same datum through standInterfaces('ohv').
 */
export function ohvPanDatum() {
  const st = ohvCamStack();
  const D = V.camBelowCrankCm;
  const railDepthCm = SPEC.block.panFlangeZ - SPEC.block.panRailZ; // 0.45, today's own depth
  const skirtRailWallCm = SPEC.oil.ohv.reliefFloorWallCm; // 0.2, the tree's thin-floor wall
  const bossFloorZ = -(D + st.skinEnv);
  const tunnelFloorZ = -(D + st.tunnelBore);
  const panRailZ = Math.floor((bossFloorZ - skirtRailWallCm) / 0.05) * 0.05;
  const panFlangeZ = Math.round((panRailZ + railDepthCm) / 0.05) * 0.05;
  const halfWidthCm = panFlangeHalfWidth(SPEC.block.panFlangeZ);
  const panSealZ = panFlangeZ; // the variant pan bolts to the flange face (issue #163)
  const sumpFloorZ = panSealZ - SPEC.oil.panDepth; // -16.10: today's own sump depth
  return { railDepthCm, skirtRailWallCm, bossFloorZ, tunnelFloorZ, panRailZ, panFlangeZ, halfWidthCm, panSealZ, sumpFloorZ };
}

/**
 * The stand of the variant's wall galleries (slice 2N-4d, issue #8 item 2/5;
 * re-solved along the band by 2N-3c): one 0.50 cm bore along x in each drum
 * side wall. The centreline gallery the DOHC build bores cannot exist here -
 * it would stand 0.100 cm off the cam axis, inside the 2.60 tunnel bore -
 * while a gallery clear of the boss skin on that height leaves 0.194 cm to
 * the drum OD, under the 0.60 the A1-G10 row makes every bored way keep. The
 * mid of the 9.40..11.60 band (r 10.50 off the crank axis, exactly
 * galleryWallMin to each band face) is the first wall and never moves; the
 * 2N-3c bores lean to psi 38.5/42 and stand off, so the followers' travel
 * envelope swings toward the wall, and the stand SLIDES ALONG the band - its
 * distance off the cam axis grows past the skin-wall floor
 * skinEnv + galleryDrill + skinWallCm, its band radius stays - down to the
 * first grid azimuth where the gallery surface keeps the published
 * galleryFollowerAirCm from both bucket rows over the full lift. The laws in
 * test/ohv-oil.test.mjs and test/ohv-sweep.test.mjs re-derive both walls.
 */
export function ohvGalleryStand() {
  const st = ohvCamStack();
  const OIL = SPEC.oil;
  const r = OIL.galleryR; // 10.50: mid of the casting wall band, both published walls equal
  const floor = st.skinEnv + OIL.galleryDrill + OIL.ohv.skinWallCm; // skin-wall floor off the cam axis
  const Dv = V.camBelowCrankCm;
  const a0 = (r * r - floor * floor + Dv * Dv) / (2 * Dv); // the floor point's depth below the crank
  const phi0 = Math.acos((Dv - a0) / floor); // its azimuth off the crank direction, about the cam axis
  const lean = (valve) => tiltFor('R', valve); // bank-mirrored: same magnitude each side
  const psiOf = (valve) => (SPEC.banks.R.az + lean(valve)) * DEG; // the bore's azimuth off the crank direction
  const F = V.follower;
  const travel = (psi) => {
    const u = { y: Math.sin(psi), z: Math.cos(psi) };
    const base = SPEC.head.camBaseRadius, top = base + ohvCamLiftCm();
    const bands = [
      { lo: base, hi: base + F.flangeH, r: F.bodyR },
      { lo: base + F.flangeH, hi: base + F.bodyHeight, r: F.skirtR },
      { lo: top, hi: top + F.flangeH, r: F.bodyR },
      { lo: top + F.flangeH, hi: top + F.bodyHeight, r: F.skirtR },
    ];
    return (gy, gz) => {
      let m = Infinity;
      for (const b of bands) {
        const gs = gy * u.y + gz * u.z;
        const gp = Math.abs(gy * u.z - gz * u.y) - F.boreOffCm; // the bore stands off toward the wall
        const sCl = Math.min(Math.max(gs, b.lo), b.hi);
        m = Math.min(m, Math.hypot(gs - sCl, gp) - OIL.galleryDrill - b.r);
      }
      return m;
    };
  };
  const clears = (phi) => {
    const g = Dv * Math.cos(phi) + Math.sqrt(r * r - Dv * Dv * Math.sin(phi) * Math.sin(phi));
    const gy = g * Math.sin(phi), gz = g * Math.cos(phi); // about the cam axis, +z toward the crank
    return [travel(psiOf('intake')), travel(psiOf('exhaust'))].every((f) => f(gy, gz) >= OIL.ohv.galleryFollowerAirCm);
  };
  let phi = phi0, found = false;
  for (let k = 0; k < 900; k += 1, phi -= 0.1 * DEG) {
    if (phi < 0.5 * DEG) break;
    if (clears(phi)) { found = true; break; }
  }
  if (found) {
    const g = Dv * Math.cos(phi) + Math.sqrt(r * r - Dv * Dv * Math.sin(phi) * Math.sin(phi));
    const y = g * Math.sin(phi);
    const z = -Dv + g * Math.cos(phi);
    return { r, y, z, yL: -y, yR: y, d: g };
  }
  throw new Error(`ohv.js: no stand along the ${OIL.galleryR} mid-band circle clears the followers' travel by ${OIL.ohv.galleryFollowerAirCm} cm - the lean, the stand-off and the band have no solution together`);
}

/**
 * The axial layout: one lobe group per cylinder station (intake + exhaust
 * side by side at the published lobe width) and a journal between and beside
 * every group - the slab joints carry the five mid journals, the outer two
 * stand past the end groups with the 0.2 cm fillet room the grinder leaves.
 */
export function ohvCamJournals() {
  const w = H.camLobeWidth;
  const jh = SPEC.cam.bearingHalf;
  const groups = SPEC.block.stations.map((s) => ({ centre: s, x0: s - w, x1: s + w, lobeCount: 2 }));
  const outer = Math.abs(SPEC.block.stations[0]) + w + 0.2 + jh;
  const xs = [-outer, ...STATION_JOINTS_X, outer];
  const journals = xs.map((x, i) => ({ name: `cam-OHV-journal-${i + 1}`, x0: x - jh, x1: x + jh, centre: x }));
  return { journals, groups, journalHalf: jh, lobeWidth: w };
}
