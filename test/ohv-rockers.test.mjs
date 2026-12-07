// Slice 2N-4b (issue #8 item 2/5, V12 form): the drawn rocker levers, shafts and
// covers of the OHV variant - the iron that turns 2N-4a's rod travel into valve
// lift under the 2N-3 rows.
//
// Written RED first: `src/render/ohv-rockers.js` does not exist and
// SPEC.variants.ohv.rockerDrawn publishes no iron, so every law here fails.
// The shaft positions are the merged 2N-3 rows (test/ohv.test.mjs); the shaft
// x-extent and the cover box are measured anchors: tmp/v12-447-2n4-envelope.out
// output-sha256=2e882a17b6e5febf32524d868479bc2d5a0cf8b1b9e45cf41fd8edaab0ab027a
// names the cover envelope over shafts standing at bank-frame out 1.234 and
// 6.394 on the shared plane 33.672.
//
// What this file does NOT gate, and says so: the chain (2N-4c), the gallery and
// its feed (2N-4d), and the physical valve stems - the valve-side contact point
// is gated as the lever's own geometry (collinear through the shaft at the
// published arm ratio), not as a drawn valve.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPEC, polarDir, bankUp, bankOut } from '../src/engine/spec.js';
import { ohvRockerRows, ohvPushrods, ohvLift, lifterAzimuth, ohvCamAxis } from '../src/engine/ohv.js';

const LAW = 'OHV-ROCKER';
const V = SPEC.variants.ohv;
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const fakeMats = new Proxy({}, { get: (_t, name) => ({ name: String(name) }) });

// the same bank-frame follower line the 2N-3/2N-4a laws derive (frame math,
// not invented numbers)
const followerLine = (bank, valve) => {
  const cam = ohvCamAxis();
  const u = polarDir(lifterAzimuth(bank, valve));
  let d = [dot3(u, bankUp(bank)), dot3(u, bankOut(bank))];
  const n = Math.hypot(d[0], d[1]); d = [d[0] / n, d[1] / n];
  // 2N-3c: the published stand-off on the P-increasing normal, as re-derived
  // in test/ohv.test.mjs, test/ohv-sweep.test.mjs and test/ohv-followers.test.mjs
  const off = typeof SPEC.variants.ohv.follower.boreOffCm === 'number' ? SPEC.variants.ohv.follower.boreOffCm : 0;
  return {
    p: [dot3([0, cam.y, cam.z], bankUp(bank)) - off * d[1],
      dot3([0, cam.y, cam.z], bankOut(bank)) + off * d[0]],
    d,
  };
};

const world = (bank, along, outv, x) => {
  const up = bankUp(bank), out = bankOut(bank);
  return [x, along * up[1] + outv * out[1], along * up[2] + outv * out[2]];
};

async function build() {
  const mod = await import('../src/render/ohv-rockers.js');
  return mod.createOhvRockers(fakeMats);
}
const meshes = (group, kind) => {
  const found = [];
  group.traverse((o) => {
    if (o.isMesh && o.userData?.kind === kind) found.push(o);
  });
  return found;
};

test(`${LAW}: SPEC.variants.ohv publishes the rocker iron the solids are machined to`, () => {
  const D = V.rockerDrawn;
  assert.ok(D, 'SPEC.variants.ohv.rockerDrawn must exist');
  assert.ok(D.shaftR > 0 && D.shaftR <= V.rocker.shaftR,
    `the drawn shaft fits inside the published 0.9 cm bearing bore (rocker.shaftR ${V.rocker.shaftR})`);
  assert.ok(D.shaftFore > SPEC.block.deckFore || D.shaftFore > 20,
    'the shaft spans fore of the last station (measured anchor: tmp/v12-447 record)');
  assert.ok(D.shaftAft < -20, 'and aft of it');
  assert.ok(D.coverWall >= 0.2, 'cover iron is at least 0.2 cm of casting');
  assert.ok(D.castAir >= 0.3, 'cover iron keeps >= 0.3 cm of cast air off the lever iron');
  assert.ok(D.cupBore > 0 && D.cupBore < D.shaftR * 2, 'the pushrod cup is a real bore, not wider than a shaft');
});

test(`${LAW}: the builder draws 24 levers, 4 shafts and 2 covers, each an inspectable member`, async () => {
  const group = await build();
  for (const [kind, n] of [['lever', 24], ['shaft', 4], ['cover', 2]]) {
    const ms = meshes(group, kind);
    assert.equal(ms.length, n, `${kind}: expected ${n} meshes`);
    const ids = ms.map((m) => m.userData.id);
    assert.equal(new Set(ids).size, n, `${kind}: ids ${ids.join(',')} must be unique`);
    for (const m of ms) {
      assert.ok(m.name === m.userData.id, `${m.userData.id}: mesh.name is the inspectable key (2N-4a lesson, tmp/v12-478-load-probe.out output-sha256=50e4fd4cdf64ef2c308530b8a14c98bfe4099223f9dc7591867eadfaa4827c26)`);
      assert.ok(typeof m.userData.materialName === 'string' && m.userData.materialName.length > 0,
        `${m.userData.id}: material named`);
    }
  }
});

test(`${LAW}: every shaft stands on its published row - plane 33.672, hubs 1.234 and 6.394`, async () => {
  const group = await build();
  for (const row of ohvRockerRows()) {
    const shaft = meshes(group, 'shaft')
      .find((m) => m.userData.bank === row.bank && m.userData.valve === row.valve);
    assert.ok(shaft, `no shaft published for row ${row.bank} ${row.valve}`);
    const [a, b] = [shaft.userData.axisFrom, shaft.userData.axisTo];
    for (const p of [a, b]) {
      const [y0, z0] = world(row.bank, row.plane, row.out, 0).slice(1);
      const d = Math.hypot(p[1] - y0, p[2] - z0);
      assert.ok(d < 1e-6, `${shaft.userData.id}: point off the row by ${d.toFixed(6)} cm`);
    }
    assert.ok(Math.max(a[0], b[0]) >= 27.5 && Math.min(a[0], b[0]) <= -27.5,
      `${shaft.userData.id}: must span every station x (+-27.5)`);
  }
});

test(`${LAW}: each lever is the bent iron of its rows - perpendicular feet on both force lines at the published torque arms`, async () => {
  const group = await build();
  const lines = ohvPushrods();
  for (const m of meshes(group, 'lever')) {
    const row = ohvRockerRows().find((r) => r.bank === m.userData.bank && r.valve === m.userData.valve);
    // the feet are the lever's REST geometry: pose it at its own cylinder's
    // zero-lift crank angle first (lift@0 is 0.6618 for cyl2 intake - the
    // just-built pose is not a rest pose, tmp/v12-488 record)
    const cylObj = SPEC.cylinders.find((c) => c.num === m.userData.cyl);
    const zeroTh = (() => {
      for (let th = 0; th < 720; th += 1) if (ohvLift(cylObj, m.userData.valve, th) === 0) return th;
      return -1;
    })();
    assert.ok(zeroTh >= 0, `${m.userData.id}: cylinder has no zero-lift pose`);
    group.userData.setLift(zeroTh);
    const [tip, cup] = [m.userData.tipPoint, m.userData.cupPoint];
    assert.ok(tip && cup, `${m.userData.id}: must publish tipPoint and cupPoint`);
    const v1 = [tip[0] - m.userData.axisFrom[0], tip[1] - m.userData.axisFrom[1], tip[2] - m.userData.axisFrom[2]];
    const v2 = [cup[0] - m.userData.axisFrom[0], cup[1] - m.userData.axisFrom[1], cup[2] - m.userData.axisFrom[2]];
    const n1 = Math.hypot(...v1), n2 = Math.hypot(...v2);
    // the two force lines meet at H.valveAngle, so the arms stand ~170 deg apart
    // at the journal - straight-through iron was the first (infeasible) draft of
    // this law; the tmp probe at this head found the feet-only solution.
    const elbow = Math.acos(Math.max(-1, Math.min(1, dot3(v1, v2) / (n1 * n2)))) * 180 / Math.PI;
    assert.ok(elbow >= 160, `${m.userData.id}: arms ${elbow.toFixed(1)} deg - folded, not a rocker`);
    assert.ok(Math.abs(n1 / n2 - V.rockerRatio) < 1e-6,
      `${m.userData.id}: arm ratio ${n1 / n2} is not the published ${V.rockerRatio}`);
    assert.ok(Math.abs(n1 - row.armValve) < 1e-6 && Math.abs(n2 - row.armCup) < 1e-6,
      `${m.userData.id}: arm lengths ${n1.toFixed(4)}/${n2.toFixed(4)} disagree with the row ${row.armValve.toFixed(4)}/${row.armCup.toFixed(4)}`);
    // the cup stands ON its pushrod line: same bank frame, on the line the rod
    // publishes (the exhaust line leans, so "on the shaft plane" is not it)
    const rod = lines.find((l) => l.bank === m.userData.bank && l.valve === m.userData.valve
      && l.cyl === m.userData.cyl);
    assert.ok(rod, `${m.userData.id}: no published rod for cyl/station`);
    assert.ok(Math.abs(cup[0] - rod.x) < 1e-6, `${m.userData.id}: cup off the rod station x`);
    assert.ok(Math.abs(cup[0] - m.userData.axisFrom[0]) < 1e-6,
      `${m.userData.id}: journal sample and cup must share the rod station x for the arm algebra`);
    const L = followerLine(row.bank, row.valve);
    const up = bankUp(row.bank), outv = bankOut(row.bank);
    const along = dot3([0, cup[1], cup[2]], up), out = dot3([0, cup[1], cup[2]], outv);
    const perp = Math.abs((along - L.p[0]) * L.d[1] - (out - L.p[1]) * L.d[0]);
    assert.ok(perp < 1e-6, `${m.userData.id}: cup ${perp.toFixed(8)} cm off the published rod line`);
    const shaftOut = dot3([0, m.userData.axisFrom[1], m.userData.axisFrom[2]], outv);
    assert.ok(Math.abs(shaftOut - row.out) < 1e-6, `${m.userData.id}: journal off the published hub`);
    // the valve end stands ON the valve axis the 2N-3 solver used: seat
    // (H.seatA, s*H.seatOffset) running Vd=(cos,s*sin)(H.valveAngle)
    const H = SPEC.head;
    const sgn = row.valve === 'intake' ? -1 : 1;
    const vd = [Math.cos(H.valveAngle * Math.PI / 180), sgn * Math.sin(H.valveAngle * Math.PI / 180)];
    const sv = [H.seatA, sgn * H.seatOffset];
    const tipAlong = dot3([0, tip[1], tip[2]], up), tipOut = dot3([0, tip[1], tip[2]], outv);
    const perpV = Math.abs((tipAlong - sv[0]) * vd[1] - (tipOut - sv[1]) * vd[0]);
    assert.ok(perpV < 1e-6, `${m.userData.id}: valve tip ${perpV.toFixed(8)} cm off the valve axis`);
  }
});

test(`${LAW}: lift kinematics - the cup rides the pushrod lift, the tip the 1.5x valve side, over the event`, async () => {
  const group = await build();
  for (const cyl of SPEC.cylinders.filter((c) => c.num === 1 || c.num === 7)) {
    const lever = meshes(group, 'lever')
      .find((m) => m.userData.cyl === cyl.num && m.userData.valve === 'intake');
    const up = bankUp(lever.userData.bank);
    // measure this cylinder's own intake event rather than guessing poses: a
    // pose set that never reaches lift would leave this law vacuous.
    let peak = { th: -1, lift: -1 };
    for (let th = 0; th < 720; th += 1) {
      const l = ohvLift(cyl, 'intake', th);
      if (l > peak.lift) peak = { th, lift: l };
    }
    assert.ok(peak.lift > 0.5 && peak.th >= 0,
      `cyl${cyl.num}: intake peak ${peak.lift.toFixed(3)}@${peak.th} - the probe cannot see a real event`);
    const zeroPose = (() => {
      for (let th = 0; th < 720; th += 1) if (ohvLift(cyl, 'intake', th) === 0) return th;
      return -1;
    })();
    let zero = null;
    for (const th of [zeroPose, peak.th - 40, peak.th - 20, peak.th, peak.th + 20, peak.th + 40]) {
      group.userData.setLift(th);
      const lift = ohvLift(cyl, 'intake', th);
      // intake lines run d=(1,0) in the bank frame (probe at this head): the
      // cup's along coordinate IS its support distance, so exact-bisection
      // rotation puts the cup's along travel at exactly the published lift.
      const up = bankUp(lever.userData.bank), outv = bankOut(lever.userData.bank);
      const H = SPEC.head;
      const va = [
        Math.cos(H.valveAngle * Math.PI / 180) * up[0] - Math.sin(H.valveAngle * Math.PI / 180) * outv[0],
        Math.cos(H.valveAngle * Math.PI / 180) * up[1] - Math.sin(H.valveAngle * Math.PI / 180) * outv[1],
        Math.cos(H.valveAngle * Math.PI / 180) * up[2] - Math.sin(H.valveAngle * Math.PI / 180) * outv[2],
      ];
      const alongCup = dot3([0, lever.userData.cupPoint[1], lever.userData.cupPoint[2]], up);
      const tipAxial = dot3(lever.userData.tipPoint, va);
      if (zero === null) {
        assert.equal(lift, 0, 'the zero pose must read zero lift for this cylinder');
        zero = { alongCup, tipAxial };
        continue;
      }
      const dCup = alongCup - zero.alongCup;
      assert.ok(Math.abs(dCup - lift) < 0.02,
        `cyl${cyl.num}@${th}: cup travelled ${dCup.toFixed(4)} vs lift ${lift.toFixed(4)}`);
      // the valve side: the rigid elbow carries its tip arm through the same
      // angle, so the tip's travel along the valve axis is the 1.5x valve lift
      // (chord of that arc - the chord/arc split at alpha ~ 0.2 rad is 0.003 cm,
      // inside the 0.02 tolerance the law carries).
      const dTip = Math.abs(tipAxial - zero.tipAxial);
      assert.ok(Math.abs(dTip - V.rockerRatio * lift) < 0.02,
        `cyl${cyl.num}@${th}: valve side travelled ${dTip.toFixed(4)} vs ${V.rockerRatio} x lift ${(V.rockerRatio * lift).toFixed(4)}`);
    }
  }
});

test(`${LAW}: covers close the lever iron - cast air over the swept levers, feet on the published foot plane`, async () => {
  const group = await build();
  const D = V.rockerDrawn;
  // sweep the whole cycle so the box holds the REAL swept iron, not one pose's guess
  const swept = { L: [], R: [] };
  for (let th = 0; th < 720; th += 15) {
    group.userData.setLift(th);
    for (const m of meshes(group, 'lever')) {
      for (const p of [m.userData.tipPoint, m.userData.cupPoint, m.userData.axisFrom]) {
        const up = bankUp(m.userData.bank), outv = bankOut(m.userData.bank);
        swept[m.userData.bank].push({
          along: dot3([0, p[1], p[2]], up),
          out: dot3([0, p[1], p[2]], outv),
          x: p[0],
        });
      }
    }
  }
  for (const bank of ['L', 'R']) {
    const cover = meshes(group, 'cover').find((m) => m.userData.bank === bank);
    assert.ok(cover, `no cover for bank ${bank}`);
    const [lo, hi] = [cover.userData.boxMin, cover.userData.boxMax];
    const s = swept[bank];
    const inBox = (p) => p.along > lo[0] && p.along < hi[0] && p.out > lo[1] && p.out < hi[1]
      && p.x > lo[2] && p.x < hi[2];
    assert.ok(s.every(inBox),
      `${bank}: cover box ${JSON.stringify(hi)} does not hold the swept lever iron`);
    const pad = (p) => Math.min(hi[0] - p.along, p.along - lo[0], hi[1] - p.out, p.out - lo[1],
      hi[2] - p.x, p.x - lo[2]);
    const tight = Math.min(...s.map(pad));
    assert.ok(tight >= D.castAir, `${bank}: tightest cover air ${tight.toFixed(3)} < published ${D.castAir}`);
    assert.ok(lo[0] >= SPEC.head.deckA,
      `${bank}: cover foot at ${lo[0].toFixed(3)} dips below the block deck ${SPEC.head.deckA} - it must land on head iron`);
  }
});
