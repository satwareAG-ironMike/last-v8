// Issue #168 (v12 line): the valve-side lift authority of this variant's lever.
//
// The v8 line closed #79 (PR #167) by posing its OHV lever in closed form - the
// drive angle whose PAD travel equals the follower lift, the valve lift the TIP
// travel of that same turn - and then #168 (PR #171) republished the row lifts as
// what that arc delivers (1.091972 cm intake / 0.849761 cm exhaust against the
// 1.1 the valve used to re-read). The issue demands the same question be
// RE-MEASURED on this line, not ported blind. tmp/probe168.mjs
// (tmp/v12-168-probe.out) measured it at 5971692:
// - src/engine/ohv.js posed the valve lift LINEARLY: ohvValveLift = ratio x ohvLift,
//   peak 1.200000 cm on both rows, with no kinematics derivation behind it;
// - this line's iron DELIVERS that number arc-exactly: both press points stand at
//   the foot of the journal's perpendicular (wc.d and wt.Vd measured 4e-16/5e-16,
//   the cross terms exactly +/-1), so pad and tip travel are both arm x sin t and
//   delivered = ratio x lift to 5.551e-16 cm over the whole grind;
// - the DRAWN pose under-read it: solveAlpha bisected the cup's bank-ALONG travel
//   onto lift x d[0] instead of its travel along the tilted bore axis onto lift,
//   leaving the tip 1.189869/1.177760 cm on the valve axis and the pad 0.006754/
//   0.014827 cm off the rod top along the bore at the exhaust and intake peaks.
// So the decision (option 2, as on v8) lands here with the republished row lift
// equal to the old linear number BY MEASUREMENT, not by assumption: the laws below
// derive it from the rows' own arc and refuse published != delivered, so a future
// re-solve that moves the press points off the feet fails on this line exactly as
// it fails on v8. Divergence from v8 is real and stated: different castings and
// grinds (v8 0.733333 vs v12 0.8), v8's rows deliver 1.091972/0.849761, this
// line's deliver 1.200000/1.200000 - the same decision measured per line.
//
// Written RED first against 5971692 (tmp/v12-168-red.out): ohv.js published no
// ohvPublishedLiftCm(), and the drawn exhaust/intake levers stood the pad residuals
// above off their rod tops.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine/ohv.js';
import { SPEC, bankUp, bankOut } from '../src/engine/spec.js';
import { ohvCamLiftCm, ohvLift, ohvRockerRows, ohvFollowerLine } from '../src/engine/ohv.js';

const LAW = 'OHV-LIFT-DELIVERY';
const H = SPEC.head;
const V = SPEC.valves;
const R = SPEC.variants.ohv.rockerRatio;
const DEG = Math.PI / 180;
const valves = ['intake', 'exhaust'];
const banks = ['L', 'R'];

const rot2 = (w, a) => [w[0] * Math.cos(a) - w[1] * Math.sin(a), w[0] * Math.sin(a) + w[1] * Math.cos(a)];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// the iron of one row, in the bank frame, off published rows only (the same
// three sources the drawn lever is machined from, never ohv.js's own kinematics)
function ironOf(bank, valve) {
  const row = ohvRockerRows().find((r) => r.bank === bank && r.valve === valve);
  const line = ohvFollowerLine(bank, valve);
  const s = valve === 'intake' ? -1 : 1;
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
  return { row, line, wc, wt, Vd };
}

/** Travel of a press point at rest-offset arm x unit w, turned t, read along e. */
const travel = (arm, w, e, t) => arm * ((w[0] * e[0] + w[1] * e[1]) * (Math.cos(t) - 1)
  + (w[0] * e[1] - w[1] * e[0]) * Math.sin(t));

/** The house closed form re-derived from the rows alone: the signed drive angle
 *  whose pad travel along the bore axis equals the follower lift (bisection, not
 *  an asin shortcut, so this file cannot inherit an engine-side shortcut), and
 *  the tip travel along the valve axis that same turn delivers. */
function arcDeliver(bank, valve, lift) {
  const { row, line, wc, wt, Vd } = ironOf(bank, valve);
  const kP = wc[0] * line.d[1] - wc[1] * line.d[0];
  if (Math.abs(wc[0] * line.d[0] + wc[1] * line.d[1]) > 1e-9)
    throw new Error(`${bank} ${valve}: the cup is ${Math.abs(wc[0] * line.d[0] + wc[1] * line.d[1]).toFixed(9)} cm-travel off the bore axis - the iron left the perpendicular foot, re-derive`);
  const maxPad = row.armCup * Math.abs(kP);
  assert.ok(lift <= maxPad + 1e-12, `${bank} ${valve}: pad travel caps at ${maxPad.toFixed(4)} cm under ${lift.toFixed(4)} cm of lift`);
  let lo = 0, hi = Math.PI / 2;
  for (let i = 0; i < 70; i += 1) {
    const mid = (lo + hi) / 2;
    if (row.armCup * Math.abs(kP) * Math.sin(mid) < lift) lo = mid; else hi = mid;
  }
  const t = (kP > 0 ? 1 : -1) * (lo + hi) / 2;
  return { tDeg: t / DEG, delivered: -travel(row.armValve, wt, Vd, t) };
}

function scanPeak(cyl, valve) {
  let p = -1, at = -1;
  for (let th = 0; th < 720; th += 0.05) {
    const l = ohvLift(cyl, valve, th);
    if (l > p) { p = l; at = th; }
  }
  return { p, at };
}

test(`${LAW}: src/engine/ohv.js publishes each OHV row's lift as the arc its lever delivers, to 1e-6 on all 24 rows`, () => {
  const rows = [];
  for (const cyl of SPEC.cylinders) for (const valve of valves) {
    let peak = { p: -1, at: -1 };
    for (let th = 0; th < 720; th += 0.05) {
      const l = E.ohvValveLift(cyl, valve, th);
      if (l > peak.p) peak = { p: l, at: th };
    }
    const a = arcDeliver(cyl.bank, valve, ohvCamLiftCm());
    rows.push({ cyl: cyl.num, bank: cyl.bank, valve, scanned: peak.p, at: peak.at, derived: a.delivered, turn: a.tDeg });
  }
  assert.equal(typeof E.ohvPublishedLiftCm, 'function',
    `src/engine/ohv.js publishes no ohvPublishedLiftCm(): the rows deliver ${rows[0].derived.toFixed(6)} cm intake / ${rows[1].derived.toFixed(6)} cm exhaust at the ${ohvCamLiftCm().toFixed(6)} cm grind, while the only published valve lift is the linear promise SPEC.valves.maxLift ${V.maxLift} - on this iron the two coincide to 5e-16, but an unproven coincidence is not an authority (issue #168)`);
  const pub = {};
  for (const valve of valves) {
    pub[valve] = E.ohvPublishedLiftCm(valve);
    assert.ok(Number.isFinite(pub[valve]) && pub[valve] > 0, `${valve}: ohvPublishedLiftCm returns ${pub[valve]}, not a lift`);
    assert.ok(pub[valve] <= V.maxLift + 1e-9, `${valve}: the published row lift ${pub[valve].toFixed(6)} cm is above the ${V.maxLift} cm crown clearance the grind was cut to avoid`);
  }
  for (const r of rows) {
    assert.ok(Math.abs(r.scanned - pub[r.valve]) < 1e-6,
      `cyl ${r.cyl} ${r.bank} ${r.valve}: the row peaks at ${r.scanned.toFixed(6)} cm at crank ${r.at.toFixed(2)} while ohvPublishedLiftCm('${r.valve}') publishes ${pub[r.valve].toFixed(6)} cm - the published lift and the delivered lift disagree`);
    assert.ok(Math.abs(r.derived - pub[r.valve]) < 1e-9,
      `cyl ${r.cyl} ${r.bank} ${r.valve}: the tip arc of the drive angle whose pad travel equals the grind delivers ${r.derived.toFixed(9)} cm at a ${r.turn.toFixed(4)} deg turn (re-derived from ohvRockerRows/ohvFollowerLine/SPEC.head alone), while ohvPublishedLiftCm('${r.valve}') publishes ${pub[r.valve].toFixed(6)} cm - a typed peak is not an authority`);
  }
  assert.ok(Math.abs(ohvCamLiftCm() * R - V.maxLift) < 1e-12,
    `the follower-side grind promise must survive the valve-side republication: ohvCamLiftCm ${ohvCamLiftCm().toFixed(6)} x ratio ${R} reads ${ohvCamLiftCm() * R}, not ${V.maxLift}`);
  console.log(`${LAW} authority: grind ${ohvCamLiftCm().toFixed(6)} x ${R} = ${V.maxLift} at the follower; published row lifts ${pub.intake.toFixed(6)} cm intake / ${pub.exhaust.toFixed(6)} cm exhaust; 24 rows scanned within 1e-6 and re-derived from the rows within 1e-9 (intake turn ${rows[0].turn.toFixed(4)} deg, exhaust turn ${rows[1].turn.toFixed(4)} deg); v8 line republished 1.091972/0.849761 at its 0.733333 grind (PR #171) - the divergence is the two lines' iron, stated per issue #168`);
});

test(`${LAW}: ohvValveLift is posed through that delivery at every pose, and one row publishes one lift for both banks`, () => {
  assert.equal(typeof E.ohvPublishedLiftCm, 'function',
    'src/engine/ohv.js publishes no ohvPublishedLiftCm(), so this variant has no valve-side lift authority to bind its poses to (issue #168)');
  for (const valve of valves) {
    const dl = arcDeliver('L', valve, ohvCamLiftCm()).delivered;
    const dr = arcDeliver('R', valve, ohvCamLiftCm()).delivered;
    assert.ok(Math.abs(dl - dr) < 1e-9,
      `${valve}: the row delivers ${dl.toFixed(9)} cm on bank L and ${dr.toFixed(9)} cm on bank R at the grind while ohvRockerRows solves one plane for both banks - there is no single row lift to publish`);
    assert.ok(Math.abs(E.ohvPublishedLiftCm(valve) - dl) < 1e-9,
      `${valve}: ohvPublishedLiftCm reads ${E.ohvPublishedLiftCm(valve).toFixed(9)} cm against the ${dl.toFixed(9)} cm both banks deliver`);
  }
  let worst = 0, worstWho = '';
  for (const cyl of SPEC.cylinders) for (const valve of valves) {
    for (let th = 0; th < 720; th += 3) {
      const lift = ohvLift(cyl, valve, th);
      const d = arcDeliver(cyl.bank, valve, lift).delivered;
      const e = Math.abs(E.ohvValveLift(cyl, valve, th) - d);
      if (e > worst) { worst = e; worstWho = `cyl ${cyl.num} ${valve} @ ${th}`; }
    }
  }
  assert.ok(worst < 1e-9,
    `${worstWho}: ohvValveLift and the independently re-derived tip travel disagree by ${worst.toExponential(3)} cm - the published lift is being posed from something other than the lever's own arc`);
  console.log(`${LAW} binding: 24 rows x 240 poses bound to the re-derived tip travel, worst residual ${worst.toExponential(3)} cm; both banks deliver one row lift per row`);
});

test(`${LAW}: the drawn levers ride their arc - pad on the rod top, tip the row lift on the valve axis, both rows`, async () => {
  const fakeMats = new Proxy({}, { get: (_t, name) => ({ name: String(name) }) });
  const { createOhvRockers } = await import('../src/render/ohv-rockers.js');
  const group = createOhvRockers(fakeMats);
  const meshOf = (num, valve) => {
    let found = null;
    group.traverse((o) => { if (o.isMesh && o.userData?.kind === 'lever' && o.userData.cyl === num && o.userData.valve === valve) found = o; });
    return found;
  };
  const zeroTheta = (cyl, valve) => {
    for (let th = 0; th < 720; th += 1) if (ohvLift(cyl, valve, th) === 0) return th;
    assert.fail(`cyl ${cyl.num} ${valve}: no zero-lift pose - the probe cannot measure a rest point`);
  };
  const worldVec = (bank, v) => {
    const up = bankUp(bank), out = bankOut(bank);
    return [v[0] * up[0] + v[1] * out[0], v[0] * up[1] + v[1] * out[1], v[0] * up[2] + v[1] * out[2]];
  };
  for (const bank of banks) for (const valve of valves) {
    const cyl = SPEC.cylinders.find((c) => c.bank === bank);
    const mesh = meshOf(cyl.num, valve);
    assert.ok(mesh, `no drawn lever for cyl ${cyl.num} ${valve}`);
    const { line, Vd } = ironOf(bank, valve);
    const bore = worldVec(bank, line.d);
    const va = worldVec(bank, Vd);
    group.userData.setLift(zeroTheta(cyl, valve));
    const rest = { cup: [...mesh.userData.cupPoint], tip: [...mesh.userData.tipPoint] };
    const peakAt = scanPeak(cyl, valve).at;
    for (const th of [zeroTheta(cyl, valve), peakAt - 40, peakAt - 20, peakAt, peakAt + 20, peakAt + 40]) {
      group.userData.setLift(th);
      const lift = ohvLift(cyl, valve, th);
      const cupTravel = dot3(mesh.userData.cupPoint, bore) - dot3(rest.cup, bore);
      const tipTravel = -(dot3(mesh.userData.tipPoint, va) - dot3(rest.tip, va));
      assert.ok(Math.abs(cupTravel - lift) < 1e-6,
        `cyl${cyl.num} ${valve} @${th}: the drawn cup travelled ${cupTravel.toFixed(6)} cm along its bore against the ${lift.toFixed(6)} cm its follower rides - the pad stands ${Math.abs(cupTravel - lift).toFixed(6)} cm off the rod top (issue #168: the bank-along bisection read an arc linearly)`);
      assert.ok(Math.abs(tipTravel - R * lift) < 1e-6,
        `cyl${cyl.num} ${valve} @${th}: the drawn tip travelled ${tipTravel.toFixed(6)} cm along the valve axis against the ${R * lift} cm its rows deliver - the drawing under-reads the published lift`);
    }
    // at the peak the drawn tip must reach exactly the published row lift
    assert.equal(typeof E.ohvPublishedLiftCm, 'function', 'no authority to gate the drawn peak against (issue #168)');
    group.userData.setLift(peakAt);
    const tipPeak = -(dot3(mesh.userData.tipPoint, va) - dot3(rest.tip, va));
    assert.ok(Math.abs(tipPeak - E.ohvPublishedLiftCm(valve)) < 1e-6,
      `${bank} ${valve}: the drawn lever delivers ${tipPeak.toFixed(6)} cm at the peak while ohvPublishedLiftCm publishes ${E.ohvPublishedLiftCm(valve).toFixed(6)} cm - the scene draws a different lift than the line publishes`);
  }
  console.log(`${LAW} drawn audit: 24 levers posed through their events, pad on the rod top and tip the row lift on the valve axis within 1e-6 - the drawn assembly reaches what the line publishes`);
});
