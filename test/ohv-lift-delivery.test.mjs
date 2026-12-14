// Issue #168 (v8 line): the valve-side lift authority of this variant's lever.
//
// Since PR #167 posed the OHV lever in closed form (src/engine/ohv.js
// ohvLeverKinematics: the drive angle whose PAD arc travel equals the follower
// lift, and the valve lift is the TIP arc travel of that same turn), the 16 rows
// deliver what their tip arcs carry: at the published grind (0.733333 cm at the
// follower, ratio 1.5) the intake rows peak at 1.091972 cm and the exhaust rows
// at 0.849761 cm against the 1.1 cm SPEC.valves.maxLift re-read at the valve.
// Three laws printed that shortfall (the valve-events peak law and the
// OHV-VALVE tip/lift laws). Issue #168 decided between widening the exhaust
// lobe, republishing the row lift from the arc delivery, and lengthening the
// tip arm; the measured ripple of all three is in the PR body. What this file
// gates is the acceptance: src/engine/ohv.js publishes the row lift as what the
// geometry delivers, so no law needs to print a shortfall any more.
//
// Written RED first against d2f1c72 (tmp/v8-168-red.out): at that commit
// src/engine/ohv.js publishes no valve-side row lift at all, while its rows
// deliver 1.091972 / 0.849761 cm and the only published valve lift is 1.1.
//
// Like the valve-events law in test/valvetrain.test.mjs, this file re-derives
// the arc delivery from src/engine/layout.js numbers alone, so a typed peak
// published in ohv.js fails here instead of passing one law and hiding from
// the next.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine/ohv.js';
import { SPEC, bankUp, bankOut } from '../src/engine/spec.js';
import { ohvRockerLayout, ohvPushrods } from '../src/engine/layout.js';
import { valveAxisDir, valveSeatPoint, camLiftCm } from '../src/engine/timing.js';

const H = SPEC.head;
const V = SPEC.valves;
const R = SPEC.variants.ohv.rockerRatio;
const DEG = Math.PI / 180;
const LAW = 'OHV-LIFT-DELIVERY';
const valves = ['intake', 'exhaust'];
const banks = ['L', 'R'];

const press = (a, o, dA, dO, t) => (a * (Math.cos(t) - 1) + o * Math.sin(t)) * dA
  + (o * (Math.cos(t) - 1) - a * Math.sin(t)) * dO;

/** The closed form of one row's tip delivery, measured off layout numbers only. */
function arcDelivery(bank, valve) {
  const side = ohvRockerLayout('ohv').sides[valve];
  const rod = ohvPushrods().rods.find((r) => r.valve === valve && r.bank === bank);
  const up = bankUp(bank), ou = bankOut(bank);
  const C = SPEC.cylinders.find((c) => c.bank === bank);
  const dir = valveAxisDir(C, valve);
  const dAlong = dir[0] * up[0] + dir[1] * up[1] + dir[2] * up[2];
  const dOut = dir[0] * ou[0] + dir[1] * ou[1] + dir[2] * ou[2];
  const aP = rod.to - side.along, oP = rod.out - side.pivotOut;
  const tMax = Math.PI / 2 - Math.atan2(aP, oP); // the pad travel's own peak
  const want = camLiftCm('ohv'); // this variant's published grind
  let lo = 0, hi = Math.min(tMax, Math.PI);
  for (let i = 0; i < 70; i++) {
    const mid = (lo + hi) / 2;
    if (press(aP, oP, 1, 0, mid) < want) lo = mid; else hi = mid;
  }
  const t = (lo + hi) / 2;
  const seat = valveSeatPoint(C, valve);
  const aT = seat.along + H.stemToTip * dAlong - side.along;
  const oT = seat.out + H.stemToTip * dOut - side.pivotOut;
  return { t: t / DEG, delivered: -press(aT, oT, dAlong, dOut, t) };
}

/** The peak every drawn row actually reaches, scanned over the whole 720 cycle. */
function scannedPeak(cyl, valve) {
  let p = 0, at = null;
  for (let th = 0; th < 720; th++) {
    const l = E.ohvValveLift(cyl, valve, th);
    if (l > p) { p = l; at = th; }
  }
  return { p, at };
}

test(`${LAW}: src/engine/ohv.js publishes each OHV row's lift as the arc its lever delivers, to 1e-6 on all 16 rows`, () => {
  const rows = [];
  for (const cyl of SPEC.cylinders) for (const valve of valves) {
    const s = scannedPeak(cyl, valve);
    const a = arcDelivery(cyl.bank, valve);
    rows.push({ cyl: cyl.num, bank: cyl.bank, valve, scanned: s.p, derived: a.delivered, at: s.at, turn: a.t });
  }
  const intake = rows.filter((r) => r.valve === 'intake');
  const exhaust = rows.filter((r) => r.valve === 'exhaust');
  const name = (list) => list.map((r) => `cyl${r.cyl} ${r.bank} ${r.valve} ${r.scanned.toFixed(6)}`).join('; ');
  assert.equal(typeof E.ohvPublishedLiftCm, 'function',
    `src/engine/ohv.js publishes no ohvPublishedLiftCm(): this variant's lever delivers ${intake[0].scanned.toFixed(6)} cm on the intake rows and ${exhaust[0].scanned.toFixed(6)} cm on the exhaust rows at the published grind, while the only published valve lift is SPEC.valves.maxLift ${V.maxLift} - a published number the geometry does not reach is a shortfall, and ${rows.length} rows read ${name(rows.slice(0, 2))} ... (issue #168)`);
  const pub = {};
  for (const valve of valves) {
    pub[valve] = E.ohvPublishedLiftCm(valve);
    assert.ok(Number.isFinite(pub[valve]) && pub[valve] > 0, `${valve}: ohvPublishedLiftCm returns ${pub[valve]}, not a lift`);
    assert.ok(pub[valve] <= V.maxLift + 1e-9, `${valve}: the published row lift ${pub[valve].toFixed(6)} cm is above the ${V.maxLift} cm crown clearance the grind was cut to avoid`);
  }
  assert.ok(Math.abs(pub.intake - pub.exhaust) > 0.2,
    `ohvPublishedLiftCm returns ${pub.intake.toFixed(6)} for intake and ${pub.exhaust.toFixed(6)} for exhaust - the two rows are one number again, which is the linear promise, not the arc delivery (issue #168)`);
  for (const r of rows) {
    assert.ok(Math.abs(r.scanned - pub[r.valve]) < 1e-6,
      `cyl ${r.cyl} ${r.bank} ${r.valve}: the row peaks at ${r.scanned.toFixed(6)} cm at crank ${r.at} while ohvPublishedLiftCm('${r.valve}') publishes ${pub[r.valve].toFixed(6)} cm - the published lift and the delivered lift disagree`);
    assert.ok(Math.abs(r.derived - pub[r.valve]) < 1e-9,
      `cyl ${r.cyl} ${r.bank} ${r.valve}: the tip arc of the drive angle whose pad travel equals the grind delivers ${r.derived.toFixed(6)} cm at a ${r.turn.toFixed(4)} deg turn (re-derived from src/engine/layout.js alone), while ohvPublishedLiftCm('${r.valve}') publishes ${pub[r.valve].toFixed(6)} cm - a typed peak is not an authority`);
  }
  assert.ok(Math.abs(E.ohvCamLiftCm() * R - V.maxLift) < 1e-12,
    `the follower-side grind promise must survive the valve-side republication: ohvCamLiftCm ${E.ohvCamLiftCm().toFixed(6)} x ratio ${R} reads ${E.ohvCamLiftCm() * R}, not ${V.maxLift}`);
  console.log(`${LAW} authority: grind ${E.ohvCamLiftCm().toFixed(6)} x ${R} = ${V.maxLift} at the follower; published row lifts ${pub.intake.toFixed(6)} cm intake / ${pub.exhaust.toFixed(6)} cm exhaust; 16 rows scanned within 1e-6 and re-derived from layout within 1e-9 (intake turn ${intake[0].turn.toFixed(4)} deg, exhaust turn ${exhaust[0].turn.toFixed(4)} deg)`);
});

test(`${LAW}: the republication is variant-scoped - the DOHC row still rides maxLift directly and the released 1.1 identity stands`, () => {
  assert.equal(typeof E.ohvPublishedLiftCm, 'function',
    'src/engine/ohv.js publishes no ohvPublishedLiftCm(), so this variant has no valve-side lift authority to scope (issue #168)');
  assert.ok(Math.abs(camLiftCm('dohc') - V.maxLift) < 1e-12,
    `the DOHC buckets ride their cam directly: camLiftCm('dohc') reads ${camLiftCm('dohc')} cm, not the published ${V.maxLift} - the row A1-G3 grind this head's crown-clearance law is measured at moved`);
  assert.equal(V.maxLift, 1.1,
    'SPEC.valves.maxLift is the released grind and crown-clearance identity (scripts/valve-train-audit.mjs pins 1.1,1e-9); issue #168 publishes the OHV valve-side lift beside it, not in its place');
  for (const valve of valves) {
    const p = E.ohvPublishedLiftCm(valve);
    assert.ok(p < V.maxLift - 1e-9,
      `${valve}: the published OHV row lift ${p.toFixed(6)} cm is not under the ${V.maxLift} cm grind promise - it should equal what the tip arc delivers, not re-read the promise at the valve`);
  }
  const rows = SPEC.cylinders.map((cyl) => {
    const pi = E.ohvPublishedLiftCm('intake'), pe = E.ohvPublishedLiftCm('exhaust');
    const si = scannedPeak(cyl, 'intake').p, se = scannedPeak(cyl, 'exhaust').p;
    return `cyl ${cyl.num} ${cyl.bank}: intake ${si.toFixed(6)}/${pi.toFixed(6)} exhaust ${se.toFixed(6)}/${pe.toFixed(6)}`;
  });
  console.log(`${LAW} census: 16 rows, delivered/published - ${rows.slice(0, 2).join('; ')} ...; DOHC camLiftCm ${camLiftCm('dohc')} cm untouched`);
});
