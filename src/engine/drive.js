// Cam drive: the chain path from the crank nose sprocket to each DOHC cam
// sprocket, computed from the published sprocket data and the measured axis
// distance - nothing here is typed in twice (row A2-G2 / A1-G5 derived for V12,
// issue #124).
//
// A flat band riding the sprocket tip circles drives nothing and swallows the
// teeth, so this module models a roller chain:
//
//   * One chain per DOHC camshaft, each in its own published 0.3 cm band, all
//     four wrapped from the crank nose.
//   * Every link is exactly the pitch the two published sprockets share
//     (2 pi * 3.45 / 18 = 2 pi * 6.9 / 36 = 1.20428 cm). A chain is a whole number
//     of links, so each wrap takes a whole number of teeth, each straight span a
//     whole number of links, and the leftover of a span is that span's closure -
//     measured, named, and bounded by the published tensioner travel.
//   * A rigid-link chain does not seat on the arc-pitch circle: the roller centres
//     lie on the polygon through the tooth gaps, p / (2 sin(180 / teeth)) =
//     3.4676 / 6.9088 cm, which stands 0.0176 / 0.0088 cm outside the published
//     3.45 / 6.9. That is the polygon action, inside the SPEC.chain.gapClr the gaps
//     are cut with.
//   * The sprocket gaps are machined as cutter arcs of radius rollerR + gapClr
//     centred ON the published pitch circle at the tooth valleys, so the rollers
//     run with published air and no tooth vertex crosses a roller.
//   * The engagement walks: a chain has no slip, so the crank feeds one link per
//     tooth it turns and the cam - half the speed on double the pitch circle - takes
//     the same link rate; each wrap therefore advances one whole tooth per 20
//     degrees of crank.
//   * The spans bow, because a whole-link chain is a hair longer than the straight
//     distance between the two valleys it joins. The bow is where the guide pad and
//     the tensioner shoe ride.
//
// The V12's own numbers, which is why this is not a copy of the V8 drive: a cam axis
// stands 35.9840 cm from the crank axis (all four shafts), so the straight tangent run
// between the two published pitch circles is 35.8182 cm - meshing them would need
// 10.35 cm - and the seat-to-seat distance of a span at crank 0 is 35.5484 cm: 30 links
// of 1.20428 leave 0.5800 cm of closure for the tensioner to take up. The wrap this
// centre distance solves is 8 crank teeth and 20 cam teeth, and the loop is 88 links:
// 105.976 cm of chain per camshaft.
//
// Pure math on the (y, z) plane: the crank axis is the origin, the cam axis is where
// src/engine/timing.js puts it. Units cm, angles degrees.
import { SPEC } from './spec.js';
import { camAxisPoint } from './timing.js';

const DEG = Math.PI / 180;
const C = SPEC.chain;
const CRANK_SP = SPEC.crank.sprocket;
const CAM_SP = SPEC.cam.sprocket;

/** The one chain pitch both sprockets share: published pitch circle over tooth count. */
export const chainPitch = (sprocket = CAM_SP) => (2 * Math.PI * sprocket.pitchR) / sprocket.teeth;

/** Radius the roller centres of a wrapped chain lie on: the tooth polygon's circumradius. */
export const wrapRadius = (teeth, pitch = chainPitch()) => pitch / (2 * Math.sin(Math.PI / teeth));

/** Radius of the machined tooth-space cutter arc: it runs the roller with air. */
export const gapCutR = () => C.rollerR + C.gapClr;

/**
 * Machined rim (tip) circle: 0.6 * pitch above the pitch circle, the addendum a
 * roller-chain sprocket is actually cut with. It has to stand outside the tangent
 * radius sqrt(pitchR^2 - gapCutR^2) = 3.4266 / 6.8884, because that is the radius at
 * which a machined gap stops opening outward; and outside the roller top
 * wrapRadius + rollerR = 3.7676 / 7.2088, because the roller rides in the gap.
 * 4.1726 / 7.6226 clear both: measured against the drawn geometry the roller top leaves
 * 0.4050 / 0.4138 cm of tip land, and the seated roller's own flank air is 0.1006 cm -
 * the published gapClr - with the link climbing out of the wrap at 0.0167 cm
 * (tmp/drive-drawn-probe.mjs, tmp/drive-sprocket-control.mjs). The formula this tree
 * published first, pitchR + pitch/2 - rollerR = 7.2021, stands 0.0067 cm BELOW the
 * roller top: a chain that pokes out of the sprocket it is supposed to be captured by.
 */
export const tipRadius = (pitchR) => pitchR + 0.6 * chainPitch();

/** Machined tooth-space floor: one cutter radius below the pitch circle. */
export const rootRadius = (pitchR) => pitchR - gapCutR();

/** The hub the teeth hang on, kept clear of every machined gap floor by hubClr. */
export const hubRadius = (pitchR) => rootRadius(pitchR) - C.hubClr;

/** Chain width across both side-plate layers, derived from the published profile. */
export const chainWidth = () => 2 * C.plate + C.channel;

/** x of the middle of band i. */
export const bandCentreX = (i) => CAM_SP.bands[i] + CAM_SP.width / 2;

/** The chain axis of a cam, in the (y, z) plane the chain runs in. */
export function camPlane(bank, valve) {
  const ref = SPEC.cylinders.find((c) => c.bank === bank);
  const p = camAxisPoint(ref, valve);
  return { y: p.y, z: p.z, d: Math.hypot(p.y, p.z) };
}

/** Band index a cam's chain rides, in the published band order. */
export const bandIndexOf = (bank, valve) => ['L', 'R'].indexOf(bank) * 2 + (valve === 'intake' ? 0 : 1);

const add = (a, b) => ({ y: a.y + b.y, z: a.z + b.z });
const sub = (a, b) => ({ y: a.y - b.y, z: a.z - b.z });
const scale = (a, s) => ({ y: a.y * s, z: a.z * s });
const len = (a) => Math.sqrt(a.y * a.y + a.z * a.z);
const dir = (deg) => ({ y: Math.sin(deg * DEG), z: Math.cos(deg * DEG) });
export const azimuth = (a) => Math.atan2(a.y, a.z) / DEG;
const wrapDeg = (a) => ((a % 360) + 360) % 360;
const shortestDeg = (a) => wrapDeg(a + 180) - 180;

/**
 * Whole teeth the chain wraps on each sprocket. The smooth (friction belt) solution
 * is 180 -+ 2 asin((R2-R1)/D); a chain must take whole teeth, and the two spans must
 * leave the two wraps turning a total of exactly 360 degrees, so z1*step1 + z2*step2
 * = 360 is the candidate set and the pair nearest the smooth solution wins. For the
 * published 35.9840 cm this gives 8 crank teeth (160 deg) and 20 cam teeth (200 deg).
 */
export function wrapTeeth(D) {
  const t1 = CRANK_SP.teeth, t2 = CAM_SP.teeth;
  const R1 = wrapRadius(t1), R2 = wrapRadius(t2);
  const step1 = 360 / t1, step2 = 360 / t2;
  const alpha = Math.asin((R2 - R1) / D) / DEG;
  const smooth1 = (180 - 2 * alpha) / step1;
  const smooth2 = (180 + 2 * alpha) / step2;
  let best = null;
  for (let z1 = 1; z1 < t1; z1++) {
    const rest = (360 - z1 * step1) / step2;
    if (!Number.isInteger(rest) || rest < 1 || rest > t2) continue;
    const score = Math.abs(z1 - smooth1) + Math.abs(rest - smooth2);
    if (!best || score < best.score) best = { z1, z2: rest, score };
  }
  return { crank: best.z1, cam: best.z2, smoothCrank: smooth1, smoothCam: smooth2, alpha };
}

/**
 * A run of `links` rigid links of exactly `pitch` between two fixed points `d` apart:
 * the circular-arc solution. The radius solves d = 2 R sin(links * asin(pitch/2R) / 2),
 * so every link stays at the pitch and the surplus links show up as the bow.
 */
export function bowedRun(d, pitch, links) {
  let lo = pitch / 2, hi = 1e7, r = hi;
  for (let i = 0; i < 200; i++) {
    r = (lo + hi) / 2;
    const half = Math.asin(Math.min(1, pitch / (2 * r)));
    const chord = 2 * r * Math.sin(links * half);
    if (chord < d) lo = r; else hi = r;
  }
  const half = Math.asin(Math.min(1, pitch / (2 * r)));
  const totalTurn = 2 * links * half;
  const rise = r * (1 - Math.cos(totalTurn / 2));
  return { R: r, rise, halfTurn: half * 2, totalTurn, arc: links * pitch, span: d };
}

const rot = (v, deg) => {
  const a = azimuth(v) + deg, r = len(v);
  return scale(dir(a), r);
};

/**
 * A bowed span from a to b: `links` rigid links, each exactly the pitch. The slack
 * bows away from the loop interior (the midpoint between the two sprocket axes), so
 * the guide pad and the tensioner shoe ride the bow.
 */
function spanRun(a, b, links, pitch, interior) {
  const d = len(sub(b, a));
  const geo = bowedRun(d, pitch, links);
  const mid = scale(add(a, b), 0.5);
  const u = scale(sub(b, a), 1 / d);
  const n = { y: -u.z, z: u.y };
  const inward = sub(interior, mid);
  const side = n.y * inward.y + n.z * inward.z > 0 ? 1 : -1;
  const centre = add(mid, scale(n, side * geo.R * Math.cos(geo.totalTurn / 2)));
  const toA = sub(a, centre);
  const sign = [1, -1]
    .map((s) => ({ s, err: len(sub(add(centre, rot(toA, (s * geo.totalTurn) / DEG)), b)) }))
    .sort((x, y) => x.err - y.err)[0].s;
  const pts = [a];
  for (let i = 1; i < links; i++) {
    const f = sign * (i / links) * geo.totalTurn / DEG;
    pts.push(add(centre, rot(toA, f)));
  }
  pts.push(b);
  const apex = links % 2 === 0 ? pts[links / 2] : mid;
  return { pts, geo, centre, sign, d, apex };
}

/** Azimuth of seat i of wrap `which` at crank angle theta, in that sprocket's own lattice. */
const seatAz = (frame, which, i, theta, h) =>
  which === 'crank'
    ? frame.phase.crank + (h + i) * frame.step.crank - theta
    : frame.phase.cam + (h + i) * frame.step.cam - theta / 2;

/** Plane position of seat i of wrap `which`: y/z world, rel from its own axis. */
function seatAt(frame, which, i, theta, h) {
  const rel = scale(dir(seatAz(frame, which, i, theta, h)), frame.wrapR[which]);
  return which === 'crank' ? { ...rel, rel } : { ...add(frame.cam, rel), rel };
}

/**
 * Which machined gap each end of each wrap sits in at this crank angle. The crank
 * feeds one link per tooth it turns, the cam takes the same link rate at half speed,
 * so both wraps advance one tooth per 20 degrees of crank. The candidate that keeps
 * both wraps near their tangent-side centre and both spans' closure inside the
 * published tensioner travel wins.
 *
 * Measured on this tree, and it decided the crank nose (tmp/drive-probe-v12b.mjs): the
 * four chains want their crank-gap entry at 78.44, 61.56, 121.56 and 138.44 degrees -
 * a spread of 76.88 deg, which is 3.84 teeth of this 20 deg-tooth sprocket. ONE common
 * 18-gap lattice, clocked at the least-squares 100.00, therefore leaves three of the
 * four chains between 21.56 and 38.44 deg - more than a whole tooth - off the tangent
 * line its own wrap wants. So the nose carries four bored 18-tooth lanes on the
 * turned-down spigot, each keyed to its own chain, which is what a machinist does with
 * four chains on one blank anyway. With each lane clocked to its own chain the drive
 * closes: 1156 sampled crank positions (289 per chain, every 2.5 deg of 720) give 0
 * infeasible engagements, a worst span closure of 0.5821 cm against the published
 * 1.2 cm tensioner travel, a worst link-length error of 5.6e-14 cm and a worst wrap
 * polygon error of 1.8e-15 cm.
 */
function engagement(frame, theta) {
  const { step, wrap, pitch, spansFixed } = frame;
  const base = Math.round(theta / step.crank);
  let best = null;
  for (let d1 = -1; d1 <= 1; d1++) {
    for (let d2 = -1; d2 <= 1; d2++) {
      const h1 = base + d1, h2 = base + d2;
      const drift = Math.max(
        Math.abs(shortestDeg(
          frame.phase.crank + (h1 + wrap.crank / 2) * step.crank - theta - frame.wrapCentre.crank)),
        Math.abs(shortestDeg(
          frame.phase.cam + (h2 + wrap.cam / 2) * step.cam - theta / 2 - frame.wrapCentre.cam)),
      );
      const A0 = seatAt(frame, 'crank', wrap.crank, theta, h1);
      const A1 = seatAt(frame, 'cam', 0, theta, h2);
      const B0 = seatAt(frame, 'cam', wrap.cam, theta, h2);
      const B1 = seatAt(frame, 'crank', 0, theta, h1);
      const tA = spansFixed.A * pitch - len(sub(A1, A0));
      const tB = spansFixed.B * pitch - len(sub(B1, B0));
      const ok = tA > 1e-9 && tB > 1e-9 && tA <= C.tensionerTravel && tB <= C.tensionerTravel;
      const score = ok ? drift + Math.max(tA, tB) * 10 : 1e6 + drift;
      if (!best || score < best.score) best = { h1, h2, drift, takeUp: Math.max(tA, tB), ok, score };
    }
  }
  return best;
}

const layouts = new Map();

/**
 * The open-belt frame on a given cam plane: the wrap tooth counts, the machined
 * gap phases the renderer machines its sprockets from, and the whole-link counts
 * of the two straight spans. Shared by every chain in this engine - the four DOHC
 * chains build it off camPlane(), the OHV chain off the central cam axis.
 */
function openBeltFrame(cam) {
  const pitch = chainPitch();
  const t1 = CRANK_SP.teeth, t2 = CAM_SP.teeth;
  const step1 = 360 / t1, step2 = 360 / t2;
  const wrap = wrapTeeth(cam.d);
  const phi = azimuth(cam); // crank -> cam direction
  // Open-belt arrangement: the crank wrap is centred on the direction away from the
  // cam, the cam wrap on the direction away from the crank.
  const wrapCentre = { crank: phi + 180, cam: phi };
  // Gap 0 of each lane and each cam sprocket is that chain's wrap entry seat: the
  // nose carries one bored 18-tooth lane per chain and every cam its own 36-tooth
  // sprocket, each clocked to the chain it actually rides.
  const phase = {
    crank: wrapCentre.crank - (wrap.crank * step1) / 2,
    cam: wrapCentre.cam - (wrap.cam * step2) / 2,
  };
  const frame = {
    pitch, D: cam.d, cam, phi, wrapCentre,
    teeth: { crank: t1, cam: t2 },
    wrapR: { crank: wrapRadius(t1), cam: wrapRadius(t2) },
    pitchR: { crank: CRANK_SP.pitchR, cam: CAM_SP.pitchR },
    bore: { crank: CRANK_SP.bore, cam: CAM_SP.bore },
    wrap, phase, step: { crank: step1, cam: step2 },
  };
  // The design (crank 0) straight runs decide how many whole links each span carries;
  // every later frame re-bows those same counts.
  const dA = len(sub(seatAt(frame, 'cam', 0, 0, 0), seatAt(frame, 'crank', wrap.crank, 0, 0)));
  const dB = len(sub(seatAt(frame, 'crank', 0, 0, 0), seatAt(frame, 'cam', wrap.cam, 0, 0)));
  frame.spansFixed = { A: Math.ceil(dA / pitch - 1e-9), B: Math.ceil(dB / pitch - 1e-9) };
  return frame;
}

/**
 * Fixed frame of one DOHC chain: the shared open-belt frame on that cam's plane,
 * tagged with its bank, valve and band. Pose-independent; memoized because the
 * 720 deg laws re-solve it.
 */
function frameOf(bank, valve) {
  const key = `${bank}-${valve}`;
  if (layouts.has(key)) return layouts.get(key);
  const frame = {
    bank, valve, bandIndex: bandIndexOf(bank, valve),
    ...openBeltFrame(camPlane(bank, valve)),
  };
  layouts.set(key, frame);
  return frame;
}

/**
 * The chain at one crank angle. The wrap rollers stay locked to the machined gaps of
 * sprockets that turn at crank speed and half crank speed, so the drive turns at
 * exactly the 2:1 the 18 and 36 teeth realise; the two straight runs keep their whole
 * link counts and re-bow to take up whatever the polygon action leaves over.
 */
export function chainPose(frame, theta) {
  const { pitch, cam, wrapR, step, wrap, teeth } = frame;
  const eng = engagement(frame, theta);
  const crankRollers = [];
  for (let i = 0; i <= wrap.crank; i++) {
    const p = seatAt(frame, 'crank', i, theta, eng.h1);
    crankRollers.push({ ...p, on: 'crank', gap: wrapDeg(eng.h1 + i) % teeth.crank, at: seatAz(frame, 'crank', i, theta, eng.h1) });
  }
  const camRollers = [];
  for (let j = 0; j <= wrap.cam; j++) {
    const p = seatAt(frame, 'cam', j, theta, eng.h2);
    camRollers.push({ ...p, on: 'cam', gap: wrapDeg(eng.h2 + j) % teeth.cam, at: seatAz(frame, 'cam', j, theta, eng.h2) });
  }
  const interior = scale(cam, 0.5);
  const solve = (a, b, fixed) => {
    const d = len(sub(b, a));
    const links = Math.max(fixed, Math.ceil(d / pitch - 1e-9));
    const run = spanRun(a, b, links, pitch, interior);
    return {
      from: a, to: b, distance: d, links,
      takeUp: links * pitch - d, bow: run.geo, centre: run.centre, apex: run.apex,
      pts: run.pts,
    };
  };
  const A = solve(crankRollers[crankRollers.length - 1], camRollers[0], frame.spansFixed.A);
  const B = solve(camRollers[camRollers.length - 1], crankRollers[0], frame.spansFixed.B);

  const rollers = [
    ...crankRollers,
    ...A.pts.slice(1, -1).map((p) => ({ ...p, on: 'span', span: 'A' })),
    ...camRollers,
    ...B.pts.slice(1, -1).map((p) => ({ ...p, on: 'span', span: 'B' })),
  ];
  const links = [];
  for (let i = 0; i < rollers.length; i++) {
    const a = rollers[i], b = rollers[(i + 1) % rollers.length];
    links.push({ a, b, chord: len(sub(b, a)) });
  }
  // Machined gap centres at this crank angle, relative to each sprocket's own axis:
  // the crank gap lattice turns with the crank, the cam gap lattice at half that.
  const gaps = {
    crank: Array.from({ length: teeth.crank }, (_, k) => {
      const r = dir(frame.phase.crank + k * step.crank - theta);
      return { y: r.y * frame.pitchR.crank, z: r.z * frame.pitchR.crank };
    }),
    cam: Array.from({ length: teeth.cam }, (_, k) => {
      const r = dir(frame.phase.cam + k * step.cam - theta / 2);
      return { y: r.y * frame.pitchR.cam, z: r.z * frame.pitchR.cam };
    }),
  };
  return {
    theta, wrap, engagement: { h1: eng.h1, h2: eng.h2, feasible: eng.ok },
    rollers, links, gaps,
    linkCount: rollers.length,
    loop: rollers.length * pitch,
    spans: { A: { ...A, pts: undefined }, B: { ...B, pts: undefined } },
  };
}

/** Full layout of one chain: its frame plus the pose at crank angle 0. */
export function chainLayout(bank, valve) {
  const frame = frameOf(bank, valve);
  const pose = chainPose(frame, 0);
  return {
    ...frame,
    ...pose,
    spans: pose.spans,
    linkCounts: { crank: frame.wrap.crank, cam: frame.wrap.cam },
    tensioner: {
      radius: C.tensionerR,
      takeUp: Math.max(pose.spans.A.takeUp, pose.spans.B.takeUp),
      travel: C.tensionerTravel,
    },
  };
}

/**
 * Tip radius of the OHV cam sprocket's turned-down drum. The crank tip and the
 * 36-tooth tip circle do not fit side by side on the variant's 10.4 cm centre
 * distance, so the arc the chain never clads is machined to this radius: the
 * centre distance, less the crank tip circle, less one roller radius of air.
 * It lands under the gap floor - at this depth no tooth survives, which is why
 * chainSprocketGeometry's relief turns whole crowns, not just tips.
 */
export const ohvSprocketTipR = () => SPEC.variants.ohv.camBelowCrankCm - tipRadius(CRANK_SP.pitchR) - C.rollerR;

/**
 * Tip radius of the OHV crank lane. The 10.4 cm centre distance tilts each
 * departing span 19.3 deg off the wrap tangent, and that chord cuts across
 * the tip band just outside the wrap ends - measured 0.1275 cm of roller-tip
 * interpenetration at the full tip circle, which issue #8 item 3 forbids.
 * The lane is therefore turned to the roller crown plus the published gap:
 * still above the wrap polygon's roller crown, so the 7 wrapped teeth keep
 * capturing, and under the departing chord everywhere.
 */
export const ohvCrankTipR = () => wrapRadius(CRANK_SP.teeth) + C.rollerR + C.gapClr;

let ohvLay = null;

/**
 * Full layout of the OHV crank-to-cam chain: the shared open-belt frame on the
 * central cam axis (2N-4c1's ohvCamAxis, straight below the crank), riding the
 * foremost published band, plus the pose at crank 0 - the same shape
 * chainLayout() returns for a DOHC chain, so chainPose() drives both.
 */
export function ohvChainLayout() {
  if (ohvLay) return ohvLay;
  const depth = SPEC.variants.ohv.camBelowCrankCm;
  const frame = { band: CAM_SP.bands[0], ...openBeltFrame({ y: 0, z: -depth, d: depth }) };
  const pose = chainPose(frame, 0);
  ohvLay = {
    ...frame,
    ...pose,
    spans: pose.spans,
    linkCounts: { crank: frame.wrap.crank, cam: frame.wrap.cam },
    tensioner: {
      radius: C.tensionerR,
      takeUp: Math.max(pose.spans.A.takeUp, pose.spans.B.takeUp),
      travel: C.tensionerTravel,
    },
  };
  return ohvLay;
}

/**
 * Every chain this build drives: one per DOHC camshaft, in its published band. The
 * renderer builds its chain groups AND its crank nose lanes off this list, so a
 * variant-blind contract is what would make a future OHV build draw four lanes beside
 * its one cam.
 */
export function driveContract() {
  const runs = ['L', 'R'].flatMap((bank) => ['intake', 'exhaust'].map((valve) => chainLayout(bank, valve)));
  const one = runs[0];
  return {
    pitch: one.pitch,
    chainCount: runs.length,
    bands: CAM_SP.bands,
    runs,
    linkCounts: runs.map((r) => r.linkCount),
    wrapCounts: runs.map((r) => `${r.wrap.crank}+${r.wrap.cam}`),
    takeUp: runs.map((r) => Math.max(r.spans.A.takeUp, r.spans.B.takeUp)),
  };
}
