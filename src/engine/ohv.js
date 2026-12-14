// ---------------------------------------------------------------------------
// src/engine/ohv.js - the cam layout the OHV variant's own block houses
// (issue #8 item 2 + item 4, slice 8C, GATES P1-G7 / A1-G1 / A1-G7).
//
// One central 16-lobe cam turns on the V bisector below the crank. Every number
// here derives from SPEC.variants.ohv, the bearing stack layout.ohvBearings()
// publishes for this variant, the lobe law src/engine/timing.js machines and the
// bank azimuths SPEC.banks publishes - the renderer and the laws read these
// values and may not type a cam radius, station, width or angle of their own.
//
// The follower train, drawn in full: the 16 lifters that ride this cam stand in
// the bores this variant's casting machines (slice 8C-3a/3b), the 16 pushrods,
// 16 rockers, 8 rocker shafts and 2 rocker covers landed in slices 8L-a / 8M /
// 8N, and the 16 valves and 16 springs the lever acts on are posed here
// (slice 8J). SPEC.variants.ohv.pendingHardware is empty because that list is
// measured against the build, not remembered. This file publishes the cam, the
// axis a lifter of each bank stands on and the lift law the valve row is posed
// with - the renderer and the laws read these values and may not type their own.
// ---------------------------------------------------------------------------
import { SPEC, wrap360, signedAngle, bankUp, bankOut } from './spec.js';
import { ohvBearings, camGroupNames, ohvRockerLayout, ohvPushrods } from './layout.js';
import {
  camAzimuth, camLiftCm, crankEvent, eventMid, lobeFaceDistance, lobeProfileRadius,
  valveAxisDir, valveSeatPoint,
} from './timing.js';

const V = SPEC.variants.ohv;
const H = SPEC.head;
const DEG = Math.PI / 180;

/**
 * The lift this variant's cam is ground to at its followers (issue #45, slice
 * 8I): the published valve lift divided by the published rocker ratio. A DOHC
 * bucket rides the lift directly; here a rocker lever stands between the lobe
 * and the valve, so the nose gets smaller and the valve lift stays what the
 * head's crown-clearance law is measured at. Derived, never typed.
 */
export const ohvCamLiftCm = () => camLiftCm('ohv');

/** The outline radius of one of this variant's 16 lobes at polar angle alpha. */
export const ohvLobeProfileRadius = (valve, alpha) => lobeProfileRadius(valve, alpha, ohvCamLiftCm());

/** The tangent-plane distance of that lobe at psi cam degrees off its nose. */
export const ohvLobeFaceDistance = (valve, psiDeg) => lobeFaceDistance(valve, psiDeg, ohvCamLiftCm());

/**
 * The angular resolution this tree's turned bores are machined at: every lathe in
 * src/render/block.js and src/render/cranktrain.js is turned at 48 segments, and
 * the rings this cam rides in are one of them (src/render/block.js section 2b).
 * A turned facet sinks r*(1 - cos(pi/segments)) off the tool path, so a lobe
 * contour sampled more coarsely than that would be a machined part finer than
 * the bores it runs in - which is not a thing. test/ohv-cam.test.mjs measures the
 * drawn rings' own segment count instead of trusting this number.
 */
export const TURNED_SEGMENTS = 48;
export const turnedChordError = (rCm, segments = TURNED_SEGMENTS) => rCm * (1 - Math.cos(Math.PI / segments));

/**
 * How far the CHORD POLYLINE of a lobe contour contour-sampled at `samples` steps
 * over 360 cam degrees sinks inside the machined outline: the grinder's tool path
 * is a chain of straight chords between the sampled points, and every chord cuts
 * inside the curve (the published profile is convex - timing.js lobeContactCurvature
 * is positive across the whole event). Max deviation over all chords, cm.
 */
export function lobeChordError(valve, samples) {
  const step = 360 / samples;
  let worst = 0, at = null;
  for (let i = 0; i < samples; i++) {
    const a0 = i * step, a1 = a0 + step;
    const r0 = ohvLobeProfileRadius(valve, signedAngle(a0));
    const r1 = ohvLobeProfileRadius(valve, signedAngle(a1));
    const my = (r0 * Math.sin(a0 * DEG) + r1 * Math.sin(a1 * DEG)) / 2;
    const mz = (r0 * Math.cos(a0 * DEG) + r1 * Math.cos(a1 * DEG)) / 2;
    const midR = Math.hypot(my, mz);
    const dev = ohvLobeProfileRadius(valve, signedAngle(wrap360(Math.atan2(my, mz) / DEG))) - midR;
    if (dev > worst) { worst = dev; at = a0 + step / 2; }
  }
  return { err: worst, at };
}

/**
 * Contour steps over 360 cam degrees this variant's 16 lobes are ground at, and the
 * chord error that contour publishes. The tree already grinds its lobes at 2 cam
 * degrees (src/render/valvetrain.js lobeShape, 180 steps); measured through
 * lobeChordError that contour sinks 0.003289 cm (intake) / 0.003280 cm (exhaust)
 * inside its own machined outline, against the 0.007280 cm a 48-facet 3.4000 cm
 * turned bore presents - so 180 steps is already finer than the bores this cam
 * rides in and the answer here is 180 unchanged. The helper is the CHECK, not an
 * escalator: deviation scales as the square of the step, so if a re-ground lobe
 * ever needs a finer contour than the tree's own it is derived from that ratio,
 * verified against the published outline, and ohvCamLayout refuses to publish a
 * contour coarser than the bore. The same step is used for all 16 lobes.
 */
export function contourSamples(boundCm, valves = ['intake', 'exhaust']) {
  const base = 180; // 2 cam deg: the contour step the tree's lobes already use
  let samples = base;
  let worst = { err: 0, at: null, valve: null };
  const scan = () => {
    worst = { err: 0, at: null, valve: null };
    for (const valve of valves) {
      const r = lobeChordError(valve, samples);
      if (r.err > worst.err) worst = { ...r, valve };
    }
    return worst;
  };
  scan();
  if (worst.err > boundCm) {
    samples = Math.max(181, Math.ceil((360 * Math.sqrt(boundCm / worst.err)) / (360 / base)));
    for (let guard = 0; guard < 12 && scan().err > boundCm; guard++) samples = Math.ceil(samples * 1.2) + 1;
    if (worst.err > boundCm) {
      throw new Error(`a lobe contour of ${samples} steps still leaves ${worst.err.toFixed(6)} cm of chord error at ${worst.at} cam deg of the ${worst.valve} lobe, coarser than the ${boundCm.toFixed(6)} cm this engine's turned bores present`);
    }
  }
  return { samples, chordErrCm: worst.err, chordAtDeg: worst.at, chordValve: worst.valve, baseSamples: base };
}

/** The cam axis: on the V bisector, belowCrankCm under the crank centre. */
export function ohvCamAxis() {
  return { y: 0, z: -V.belowCrankCm };
}

/**
 * The axis a lifter of this bank stands on, in azimuth off the cam axis: the
 * bank's own up-and-out direction. SPEC.banks publishes each bank's azimuth in
 * the same polar frame src/engine/drive.js and src/engine/timing.js use
 * (0 = +z, toward +y), and a lifter bore runs parallel to its bank's deck
 * normal, which is that direction. Bank L at -45 deg, bank R at +45 deg.
 */
export const lifterAzimuth = (bank) => wrap360(SPEC.banks[bank].az);

/** Baked nose azimuth of one lobe in the cam group's own frame (cam degrees). */
export function ohvLobeIndexAngle(cyl, valve) {
  return wrap360(lifterAzimuth(cyl.bank) - camAzimuth(cyl.bank, crankEvent(cyl, eventMid(valve))));
}

/** Absolute azimuth of that lobe's nose at crank angle theta. */
export function ohvLobeAzimuth(cyl, valve, theta) {
  return wrap360(camAzimuth(cyl.bank, theta) + ohvLobeIndexAngle(cyl, valve));
}

/**
 * The lift a lifter rides: the lobe's tangent-plane distance along the lifter
 * axis less the ground base circle. The same contact law the DOHC buckets ride
 * (timing.js valveLift), on this variant's own follower direction - so no
 * lifter face is ever cut by a lobe, because the outline is the envelope of
 * those planes (issue #8 item 3).
 */
export function ohvLift(cyl, valve, theta) {
  const psi = signedAngle(ohvLobeAzimuth(cyl, valve, theta) - lifterAzimuth(cyl.bank));
  return Math.max(0, ohvLobeFaceDistance(valve, psi) - H.camBaseRadius);
}

/**
 * The lift the valve sees: the follower's travel through the lever.
 *
 * `ohvLift` is what the flat tappet rides at - the cam's own grind, 0.733333 cm
 * at the published ratio (issue #45, slice 8I). The follower-side promise is
 * exact because the grind was derived as maxLift / ratio rather than typed
 * beside it: the lobe peak times SPEC.variants.ohv.rockerRatio is the 1.1 cm
 * the head's crown-clearance law is measured at. What the valve row is posed
 * with is the TIP arc travel of that lift, and the row peaks at
 * ohvPublishedLiftCm(valve) - 1.091972 cm intake / 0.849761 cm exhaust at the
 * published grind - the valve-side lift this variant has published since issue
 * #168 re-published it from the arc delivery instead of re-reading the promise.
 *
 * It is NOT timing.js valveLift: that reads the DOHC cam and the DOHC bucket
 * face, and this variant has neither.
 */
export function ohvValveLift(cyl, valve, theta) {
  const lv = ohvLeverKinematics(cyl.bank, valve);
  return lv.valveLiftCm(ohvLift(cyl, valve, theta));
}

/**
 * Issue #79: the rigid-lever travel law this train is posed with.
 *
 * A lever is a rigid solid turning about its shaft line, so the travel of a press
 * point sitting `a` cm off that line and `o` cm along x off the lever's own plane
 * through its hub is the ARC of its press radius, not the linear arm x turn: read
 * along an axis with bank-frame components (dAlong, dOut) it is
 *
 *   moved(t) = (a (cos t - 1) + o sin t) dAlong + (o (cos t - 1) - a sin t) dOut
 *
 * (test/valvetrain.test.mjs KIN: the drawn lever iron matches this closed form to
 * 6e-8 cm). Before this fix the train was posed with drive angle t = ohvLift /
 * armPushrod AND valve lift = ratio x ohvLift - two LINEAR readings of one arc -
 * and tmp/79108-probe.mjs (at a409cfe) measured what that leaves: the pad iron
 * travels 0.073918 cm off the pushrod top and the tip iron 0.189379 cm off the
 * valve tip at the exhaust's full lift at 428 crank deg (intake 0.003069 /
 * 0.003491), so the contact pair #79 reports as separated is what the linear pose
 * law itself opens. No linear drive angle can be exact: keeping t = lift/armPushrod
 * leaves 0.09 cm of pad residual at the exhaust peak.
 *
 * So the contact model is re-published through the arc:
 *
 * - the lever is driven at the angle whose PAD travel equals the lift the lobe
 *   gives its follower - the t with padTravel(t) = lift, bisected - which stands
 *   the pad iron on the pushrod at every pose (residual 2e-16 cm, tmp/probe79b.mjs);
 * - the valve lift is the TIP travel of that same turn along its valve axis. The
 *   tip press point sits on the valve axis at rest, but it is NOT at the foot of
 *   the pivot's perpendicular to that axis, so its travel needs the full closed
 *   form: armValve sin t alone drops the along-axis offset term and reads 0.9317
 *   where the drawn tip delivers 0.8498 at the exhaust's full-lift turn
 *   (tmp/probe79b.mjs).
 *
 * Measured consequence at the published grind (maxLift 1.1, ratio 1.5): peak valve
 * lift becomes 1.0920 cm intake / 0.8498 cm exhaust against the published 1.1,
 * because the exhaust lever's full lift is a 37.2937 deg turn (intake 8.0964 deg)
 * and sin falls away from the linear law that far. Issue #168 decided what to do
 * about that by measuring all three candidate irons on this tree: widening the
 * exhaust lobe so the tip reaches 1.1 needs a 1.0950 cm grind, whose 1.3752 cm of
 * flat-follower contact walk refuses the 1.1213 cm shoe face (issue #108) and
 * whose 3.0950 cm nose stands past the 3.0333 cm cam-tunnel bore this variant's
 * bearing stack is machined at; lengthening the tip arm needs the exhaust shaft
 * plane lowered about 0.5 cm, where the delivered lift moves ~2.5 cm per cm of
 * plane and the row's own pad travel runs out within 1 cm of that. The decision
 * is option 2: the row lift this variant publishes is what its arc delivers -
 * ohvPublishedLiftCm() below is that authority - and every OHV law compares
 * against it, so no law prints a shortfall any more. GATES row A1-G1 is
 * untouched: the grind, the timing table and the DOHC row are unchanged.
 */
function pressTravel(a, o, dAlong, dOut, t) {
  const s = Math.sin(t), c = Math.cos(t);
  return (a * (c - 1) + o * s) * dAlong + (o * (c - 1) - a * s) * dOut;
}

let leverKinMemo = null;
/**
 * The pad/tip travel closed form of one row's lever on one bank, solved from
 * ohvRockerLayout()/ohvPushrods() alone: turn(lift) is the drive angle whose pad
 * travel along the bore axis equals that follower lift, and valveLiftCm(lift) is
 * the tip travel along the valve axis that angle delivers.
 */
export function ohvLeverKinematics(bank, valve) {
  if (leverKinMemo === null) {
    const R = ohvRockerLayout('ohv');
    const P = ohvPushrods();
    const kin = {};
    for (const v of ['intake', 'exhaust']) {
      const side = R.sides[v];
      kin[v] = {};
      for (const bnk of ['L', 'R']) {
        const up = bankUp(bnk), ou = bankOut(bnk);
        const cyl = SPEC.cylinders.find((c) => c.bank === bnk);
        const dir = valveAxisDir(cyl, v);
        const dAlong = dir[0] * up[0] + dir[1] * up[1] + dir[2] * up[2];
        const dOut = dir[0] * ou[0] + dir[1] * ou[1] + dir[2] * ou[2];
        const rod = P.rods.find((r) => r.valve === v && r.bank === bnk);
        const aP = rod.to - side.along;
        const oP = rod.out - side.pivotOut;
        // the pad presses along the bore axis, which IS bank up: travel = aP(cos t - 1) + oP sin t
        const tMax = Math.PI / 2 - Math.atan2(aP, oP); // where oP cos t - aP sin t = 0: the pad travel's peak
        const maxTravel = pressTravel(aP, oP, 1, 0, tMax);
        const seat = valveSeatPoint(cyl, v);
        const aT = seat.along + H.stemToTip * dAlong - side.along;
        const oT = seat.out + H.stemToTip * dOut - side.pivotOut;
        kin[v][bnk] = {
          aP, oP, aT, oT, dAlong, dOut, maxTravel, tMax,
          armValve: side.armValve, armPushrod: side.armPushrod,
          turn(lift) {
            if (lift === 0) return 0; // the lobe is on its base circle: the lever sits at rest exactly
            const sgn = lift >= 0 ? 1 : -1;
            const want = Math.abs(lift);
            if (want > maxTravel + 1e-9)
              throw new Error(`ohvLeverKinematics(): the ${bnk} ${v} lever produces at most ${maxTravel.toFixed(4)} cm of pad travel over its turn, so a ${want.toFixed(4)} cm follower lift has no drive angle - the lobe grinds past its lever`);
            let lo = 0, hi2 = Math.min(tMax, Math.PI);
            for (let i = 0; i < 70; i++) {
              const mid = (lo + hi2) / 2;
              if (pressTravel(aP, oP, 1, 0, mid) < want) lo = mid; else hi2 = mid;
            }
            return sgn * (lo + hi2) / 2;
          },
          valveLiftCm(lift) {
            return -pressTravel(aT, oT, dAlong, dOut, this.turn(lift));
          },
        };
      }
    }
    leverKinMemo = kin;
  }
  return leverKinMemo[valve][bank];
}

/** The arc-exact drive angle of one lever at one crank pose: the turn whose pad
 *  travel equals the lift its lobe gives its follower (issue #79). The renderer
 *  poses every lever with this and nothing else. */
export function ohvLeverAngle(cyl, valve, theta) {
  return ohvLeverKinematics(cyl.bank, valve).turn(ohvLift(cyl, valve, theta));
}

/**
 * Issue #168 (option 2 of the three the issue named, measured in its PR body):
 * the valve-side lift this variant publishes for one row. It is the tip travel
 * ohvLeverKinematics delivers at the peak lift the published grind gives its
 * follower - derived from the same closed form the renderer poses with, never
 * typed, and never the 1.1 re-read at the valve: at the published grind this
 * reads 1.091972 cm for the intake rows and 0.849761 cm for the exhaust rows.
 * SPEC.valves.maxLift stays the grind and crown-clearance identity (the cam is
 * still ground to maxLift / rockerRatio, and the DOHC row still rides maxLift
 * directly); this is the number the OHV laws measure their rows against, so a
 * published lift and a delivered lift cannot drift apart without refusing here.
 * ohvRockerLayout states one shaft line per row for both banks, so the row
 * delivers the same lift on L and R; a bank split is refused, not averaged.
 */
export function ohvPublishedLiftCm(valve) {
  const rows = ['L', 'R'].map((bank) => ohvLeverKinematics(bank, valve).valveLiftCm(ohvCamLiftCm()));
  if (Math.abs(rows[0] - rows[1]) > 1e-9)
    throw new Error(`ohvPublishedLiftCm('${valve}'): the ${valve} row delivers ${rows[0].toFixed(6)} cm on bank L and ${rows[1].toFixed(6)} cm on bank R at the published grind, while ohvRockerLayout publishes one ${valve} shaft line for both banks - there is no single row lift to publish`);
  return rows[0];
}

/**
 * Point on an OHV valve, `s` cm from the seat along the axis at zero lift,
 * translated down the axis by the lever's live lift. The twin of timing.js
 * valveAxisPoint with this variant's lift law in place of the DOHC one.
 */
export function ohvValvePoint(cyl, valve, s, theta) {
  const seat = valveSeatPoint(cyl, valve);
  const d = valveAxisDir(cyl, valve);
  const off = s - ohvValveLift(cyl, valve, theta);
  return { x: seat.x + off * d[0], y: seat.y + off * d[1], z: seat.z + off * d[2] };
}

/**
 * The cam this variant's casting houses: five turned journals standing in the
 * five front-insert ring windows slice 8B machined, four lobe groups of four
 * (one lobe per valve of each bank at each cylinder station) at this variant's
 * own lobe width, and the necks that join them at the ground base circle.
 *
 * Front-insert reading (A1-G7): the journal is ground to the cam's own widest
 * outline, so every lobe nose turns in its own ring AND passes every other ring
 * on the way in through the retainer opening. That is why no load-bearing boss
 * in this tunnel is bored smaller than a nose.
 *
 * Axial capture (the interface 8B names for this slice): a collar that captures
 * a ring press-fit at the bore radius 3.4000 cannot pass the retainer opening of
 * 3.1400, so this variant's cam carries no collars. Its end play is taken where
 * the casting already stops it - the fore ring abuts the retainer plate, the aft
 * ring abuts the aft machined face - and the three mid rings stay where their
 * press fit holds them, the way this tree's cylinder liners do. Issue #23.
 */
export function ohvCamLayout(B = ohvBearings()) {
  const lines = camGroupNames('dohc').map((n) => ({ bank: n.split('-')[1], valve: n.split('-')[2] }));
  const w = B.lobeWidthCm;
  const journals = B.stations.map((s, i) => ({
    name: `cam-V-journal-${i + 1}`,
    x0: s - B.bearingHalf, x1: s + B.bearingHalf, r: B.journalR, ring: i + 1,
  }));
  const lobes = [];
  const groups = [];
  SPEC.block.stations.forEach((st, si) => {
    const fore = st - B.groupHalfCm;
    groups.push([fore, st + B.groupHalfCm]);
    lines.forEach((line, k) => {
      const cyl = SPEC.cylinders.find((c) => c.bank === line.bank && c.station === si);
      const x0 = fore + k * w;
      lobes.push({
        cyl, bank: line.bank, valve: line.valve, name: `lobe-cyl${cyl.num}-${line.valve}`,
        x0, x1: x0 + w, centre: x0 + w / 2, index: ohvLobeIndexAngle(cyl, line.valve),
      });
    });
  });
  const neckR = H.camBaseRadius;
  const filled = [...journals.map((j) => [j.x0, j.x1]), ...groups].sort((p, q) => p[0] - q[0]);
  const necks = [];
  let cur = filled[0][0];
  for (const [u, v] of filled) {
    if (u - cur > 1e-9) necks.push({ name: `cam-V-neck-${necks.length + 1}`, x0: cur, x1: u, r: neckR });
    cur = Math.max(cur, v);
  }
  const contour = contourSamples(turnedChordError(B.boreR));
  if (contour.chordErrCm > turnedChordError(B.boreR)) {
    throw new Error(`the OHV cam's ${contour.samples}-step lobe contour leaves ${contour.chordErrCm.toFixed(6)} cm of chord error at ${contour.chordAtDeg.toFixed(2)} cam deg of the ${contour.chordValve} lobe, coarser than the ${turnedChordError(B.boreR).toFixed(6)} cm the ${TURNED_SEGMENTS}-facet ${B.boreR.toFixed(4)} cm tunnel bore this cam rides in presents`);
  }
  return {
    axis: ohvCamAxis(), journals, lobes, necks,
    journalR: B.journalR, neckR, lobeWidthCm: w, groupHalfCm: B.groupHalfCm,
    span: [B.aftFaceX, B.foreFaceX], noseR: B.noseR,
    profileSamples: contour.samples, profileChordErrCm: contour.chordErrCm,
    profileStepDeg: 360 / contour.samples, turnedBoreChordErrCm: turnedChordError(B.boreR),
    contourAtDeg: contour.chordAtDeg, contourValve: contour.chordValve,
  };
}
