// Issue #40 (GATES row A1-G6, coolant half): THE FLOW SIDE of the cooling - a pump
// that turns, an external loop with its own published members, a thermostat as the
// restriction in the return, a drain at the lowest point of each jacket, and ONE
// oracle that walks every jacket leg through a closed route
//
//   pump -> supply loop -> jacket floor -> up the risers -> head cross gallery
//        -> return loop -> thermostat -> pump
//
// the way test/oil.test.mjs walks every bored way back to the oil pump ("oil: the
// network is connected from the pump and no bearing in either variant is orphaned").
// Written RED first: src/engine/coolant.js today publishes only the 94 cavity legs
// and SPEC.coolant.pending names a pump, a thermostat, hose routes and a drain that
// do not exist; every law below reds on that missing contract, not on an import
// error at module scope (oil.test.mjs discipline: the module is imported INSIDE the
// laws so one missing export reds one law, not the file).
//
// What the oracle actually measures (no assertion is a bare `from` chain - a flow
// path is geometry):
//   every published member of the coolant network hands its water through WINDOWS,
//   boxes in a bank frame (a up the bore, o outboard, x along the crank axis) or in
//   the world frame (a = y, o = z - the pump, the cross, the thermostat). Two
//   windows share water exactly when
//    (i)  same frame: the boxes overlap with positive volume, or touch on one axis
//         while overlapping positively on the other two - a shared face is a joint,
//         the same reading the 8E laws use for riser-on-jacket;
//   (ii)  cross frame: the x spans overlap or touch AND the two world (y, z) quads
//         overlap with positive AREA (separating-axis test on both rectangles). The
//         bank frames differ from the world only by a rotation about x, so the
//         world (y, z) quad is the one shape every frame can be measured in - a
//         45-degree hose band and a square pump body overlap exactly when their
//         quads do;
//   (iii) a block leg and a head leg separated by exactly SPEC.head.gasketT with
//         identical o/x windows continue through the compressed gasket - the one
//         gap the A1-G6 8E "one window across the gasket" law already declares.
//  The walk is then graph work: 0 unpathed members, and per published jacket band a
//  forward route that reaches it through supply-side hardware and a return route
//  that leaves it through a cross gallery and the thermostat, the two hardware sets
//  disjoint (the cast passages are shared iron and may repeat in both).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPEC, bankPoint } from '../src/engine/spec.js';
import { explodeRuleFor, partLabel } from '../src/engine/view.js';

const C = () => {
  assert.ok(SPEC.coolant, 'issue #40: SPEC.coolant is not published, so no coolant hardware has planes to be built on');
  return SPEC.coolant;
};

// Imported inside each law: a top-level import of a name the tree does not export
// yet reds the whole file instead of the law.
const NET = async (variant) => {
  const mod = await import('../src/engine/coolant.js')
    .catch((e) => { throw new Error(`issue #40: src/engine/coolant.js is not in the tree (${e.message})`); });
  assert.equal(typeof mod.coolantLoop, 'function',
    'issue #40: src/engine/coolant.js publishes no coolantLoop(variant) - there is no water pump, no external loop, no thermostat and no drain, and SPEC.coolant.pending says so');
  const net = mod.coolantLoop(variant);
  C();
  return net;
};

const VARIANTS = Object.keys(SPEC.variants);
const EPS = 1e-9;

/** One published window in its own frame. */
const win = (member, kind, frame, leg) => ({ member, kind, frame, leg });

/** Every window of the cast network and the external loop, tagged with its frame. */
const allWindows = (net) => {
  const out = [];
  for (const j of net.jackets) out.push(win(j.member, 'jacket', j.bank, j.leg));
  for (const p of net.ports) for (const L of p.legs) out.push(win(L.member, 'riser', p.bank, L.leg));
  for (const l of net.links) out.push(win(l.member, 'link', l.bank, l.leg));
  for (const g of net.galleries) out.push(win(g.member, 'gallery', g.bank, g.leg));
  for (const h of net.hardware) {
    for (const L of h.legs) out.push(win(h.member, h.kind, L.frame, L.leg));
  }
  return out;
};

const ov1 = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0); // overlap length

/** The window's four corners as a (y, z) quad - bank legs rotate, world legs do not. */
const quadYZ = (frame, leg) => {
  const pts = [];
  for (const [a, o] of [[leg.a0, leg.o0], [leg.a1, leg.o0], [leg.a1, leg.o1], [leg.a0, leg.o1]]) {
    pts.push(frame === 'world' ? [a, o] : [bankPoint(frame, a, o, 0).y, bankPoint(frame, a, o, 0).z]);
  }
  return pts;
};

/** Positive-area overlap of two convex quads (separating axes of both rectangles). */
const quadOverlap = (P, Q) => {
  for (const R of [P, Q]) {
    for (const [i, j] of [[0, 1], [1, 2]]) {
      const ex = R[j][0] - R[i][0];
      const ey = R[j][1] - R[i][1];
      const n = [-ey, ex];
      let pMin = Infinity; let pMax = -Infinity; let qMin = Infinity; let qMax = -Infinity;
      for (const [y, z] of P) { const d = n[0] * y + n[1] * z; pMin = Math.min(pMin, d); pMax = Math.max(pMax, d); }
      for (const [y, z] of Q) { const d = n[0] * y + n[1] * z; qMin = Math.min(qMin, d); qMax = Math.max(qMax, d); }
      if (Math.min(pMax, qMax) - Math.max(pMin, qMin) <= 1e-6) return false;
    }
  }
  return true;
};

/**
 * Do two published windows share water? Returns the joint description or null.
 * Rule (i) same-frame overlap/face-touch; (ii) cross-frame x overlap with positive
 * world (y, z) quad overlap; (iii) the compressed gasket between a block leg and a
 * head leg (same bank, identical o/x, a gap of exactly gasketT).
 */
const joint = (A, B) => {
  if (A.frame === B.frame) {
    const dx = ov1(A.leg.x0, A.leg.x1, B.leg.x0, B.leg.x1);
    const da = ov1(A.leg.a0, A.leg.a1, B.leg.a0, B.leg.a1);
    const doo = ov1(A.leg.o0, A.leg.o1, B.leg.o0, B.leg.o1);
    if (dx > EPS && da > EPS && doo > EPS) return `overlap x ${dx.toFixed(3)} a ${da.toFixed(3)} o ${doo.toFixed(3)}`;
    const touch = (g, h) => Math.abs(g) < 1e-6 && h > EPS;
    if ((touch(da, dx) && doo > EPS) || (touch(doo, dx) && da > EPS) || (touch(dx, da) && doo > EPS)) {
      return 'shared face';
    }
    const gapA = B.leg.a0 - A.leg.a1;
    const gapB = A.leg.a0 - B.leg.a1;
    const hi = gapA >= gapB ? A : B;
    const lo = gapA >= gapB ? B : A;
    if (Math.abs(Math.min(Math.abs(gapA), Math.abs(gapB)) - SPEC.head.gasketT) < 1e-6
      && Math.max(gapA, gapB) > 0) {
      const same = Math.abs(hi.leg.o0 - lo.leg.o0) < 1e-9 && Math.abs(hi.leg.o1 - lo.leg.o1) < 1e-9
        && Math.abs(hi.leg.x0 - lo.leg.x0) < 1e-9 && Math.abs(hi.leg.x1 - lo.leg.x1) < 1e-9;
      if (same) return `gasket ${SPEC.head.gasketT} cm window continues`;
    }
    return null;
  }
  // (ii) cross frame: the x spans overlap or touch, and the world (y, z) quads
  // overlap with positive area.
  const dx = ov1(A.leg.x0, A.leg.x1, B.leg.x0, B.leg.x1);
  if (dx < -1e-6) return null;
  if (!quadOverlap(quadYZ(A.frame, A.leg), quadYZ(B.frame, B.leg))) return null;
  return dx > EPS ? 'x overlap + world quad overlap' : 'x plane + world quad overlap';
};

/** The adjacency graph of the published members and routes over it. */
const graphOf = (net) => {
  const wins = allWindows(net);
  const kind = new Map(wins.map((w) => [w.member, w.kind]));
  const members = [...new Set(wins.map((w) => w.member))];
  const adj = new Map(members.map((m) => [m, new Set()]));
  const why = new Map();
  for (let i = 0; i < wins.length; i++) {
    for (let j = i + 1; j < wins.length; j++) {
      const A = wins[i];
      const B = wins[j];
      if (A.member === B.member) continue;
      const j1 = joint(A, B);
      if (!j1) continue;
      adj.get(A.member).add(B.member);
      adj.get(B.member).add(A.member);
      why.set(`${A.member}|${B.member}`, j1);
      why.set(`${B.member}|${A.member}`, j1);
    }
  }
  const component = (from, banned = null) => {
    const seen = new Set([from]);
    const q = [from];
    while (q.length) {
      const cur = q.shift();
      for (const nx of adj.get(cur) ?? []) {
        if (seen.has(nx) || nx === banned) continue;
        seen.add(nx);
        q.push(nx);
      }
    }
    return seen;
  };
  // BFS whose INTERIORS are restricted to allowed kinds; both endpoints always pass.
  const route = (from, to, allowed = null, banned = null) => {
    if (from === to) return [from];
    const pass = (m) => !allowed || allowed.has(kind.get(m));
    const prev = new Map([[from, null]]);
    const q = [from];
    while (q.length) {
      const cur = q.shift();
      for (const nx of adj.get(cur) ?? []) {
        if (prev.has(nx) || nx === banned || (nx !== to && !pass(nx))) continue;
        prev.set(nx, cur);
        if (nx === to) {
          const path = [nx];
          let p = cur;
          while (p) { path.unshift(p); p = prev.get(p); }
          return path;
        }
        q.push(nx);
      }
    }
    return null;
  };
  return { members, adj, kind, component, route, why };
};

const CAST_KINDS = new Set(['jacket', 'riser', 'link', 'gallery']);
const SUPPLY_KINDS = new Set(['pump', 'hose-supply', 'supply-way']);
const RETURN_KINDS = new Set(['takeoff', 'hose-return', 'return-cross', 'thermostat']);
const hwOf = (g, path) => path.slice(1, -1).filter((m) => !CAST_KINDS.has(g.kind.get(m)));

// ---------------------------------------------------------------- 1. the pump ---
test('coolant #40: a water pump is published, crank driven, with inlet and outlet windows', async () => {
  for (const variant of VARIANTS) {
    const net = await NET(variant);
    const P = net.pump;
    assert.ok(P, `${variant}: the coolant network publishes no pump`);
    assert.ok(P.member.startsWith('coolant-'), `${variant}: the pump member "${P.member}" does not name itself coolant work`);
    assert.equal(P.drive.from, 'crank', `${variant}: the pump is driven from "${P.drive.from}" - issue #40 demands a crank-driven pump`);
    assert.ok(P.drive.ratio > 0,
      `${variant}: the pump drive ratio is ${P.drive.ratio} - a pump whose drive is ${P.drive.ratio} turns not at all, and the loop moves no water`);
    assert.equal(P.drive.keyed, true,
      `${variant}: ratio ${P.drive.ratio} is not derived from a keyed crank-nose drive`);
    for (const w of ['inlet', 'outlet']) {
      const W = P.windows[w];
      assert.ok(W, `${variant}: the pump publishes no ${w} window`);
      assert.ok((W.leg.a1 - W.leg.a0) * Math.abs(W.leg.o1 - W.leg.o0) > 0,
        `${variant}: the pump ${w} window ${JSON.stringify(W.leg)} has no area on its plane`);
    }
  }
});

// -------------------------------------------------------- 2. the loop census ---
test('coolant #40: the external loop members are published with their own names and drawn in the coolant group', async () => {
  const { createCoolant } = await import('../src/render/coolant.js')
    .catch((e) => { throw new Error(`issue #40: src/render/coolant.js is not in the tree (${e.message})`); });
  const { proxyMaterials } = await import('./support/engine-triangles.mjs');
  for (const variant of VARIANTS) {
    const net = await NET(variant);
    assert.ok(Array.isArray(net.hardware) && net.hardware.length >= 13,
      `${variant}: the loop publishes ${net.hardware?.length ?? 0} hardware members - issue #40 names a pump, two supply ways, two supply hoses, two return takeoffs, two return hoses, a return cross, a thermostat and two drains (13)`);
    const names = net.hardware.map((h) => h.member);
    assert.equal(new Set(names).size, names.length, `${variant}: the loop repeats a member name: ${names.filter((n, i) => names.indexOf(n) !== i).join(', ')}`);
    assert.equal(net.counts.hardware, names.length, `${variant}: counts.hardware says ${net.counts.hardware} against ${names.length} published hardware members`);
    for (const n of names) assert.ok(/^coolant-/.test(n), `${variant}: loop member "${n}" does not name itself coolant work`);
    for (const want of ['coolant-pump', 'coolant-thermostat-fore', 'coolant-return-cross-fore']) {
      assert.ok(names.includes(want), `${variant}: the loop does not publish ${want}`);
    }
    for (const bank of ['L', 'R']) {
      for (const want of [`coolant-supply-way-${bank}`, `coolant-hose-supply-${bank}`, `coolant-return-takeoff-${bank}`, `coolant-hose-return-${bank}`, `coolant-drain-${bank}`]) {
        assert.ok(names.includes(want), `${variant}: the loop does not publish ${want}`);
      }
    }
    const { group } = createCoolant(proxyMaterials(), variant);
    const drawn = [];
    group.traverse((o) => { if (o.isMesh) drawn.push(o.name); });
    const missing = names.filter((n) => !drawn.some((d) => d === n || d.startsWith(`${n}-`)));
    assert.ok(missing.length === 0, `${variant}: the drawn coolant group does not carry ${missing.length} published loop members: ${missing.join(', ')}`);
    const unknown = drawn.filter((d) => /^coolant-/.test(d)
      && !names.some((n) => d === n || d.startsWith(`${n}-`))
      && !net.members.includes(d));
    assert.ok(unknown.length === 0, `${variant}: the coolant group draws ${unknown.length} members nobody published: ${unknown.slice(0, 8).join(', ')}`);
  }
});

// ------------------------------------------------------ 3. THE FLOW ORACLE ---
test('coolant #40: every jacket leg walks a closed route pump -> loop -> jacket -> gallery -> return -> pump with 0 unpathed members', async () => {
  for (const variant of VARIANTS) {
    const net = await NET(variant);
    const g = graphOf(net);
    const seen = g.component(net.pump.member);
    const unpathed = g.members.filter((m) => !seen.has(m));
    assert.ok(unpathed.length === 0,
      `${variant}: ${unpathed.length} of ${g.members.length} published coolant members have no path to the pump - the water stands where the loop never reaches: ${unpathed.slice(0, 12).join(', ')}`);
    let forwardHops = 0;
    let returnHops = 0;
    const routes = [];
    const fwdAllow = new Set([...SUPPLY_KINDS, ...CAST_KINDS]);
    const retAllow = new Set([...RETURN_KINDS, ...CAST_KINDS]);
    for (const j of net.jackets) {
      const fwd = g.route(net.pump.member, j.member, fwdAllow);
      const ret = g.route(j.member, net.pump.member, retAllow);
      assert.ok(fwd, `${variant}/${j.id}: no forward route from the pump to this jacket through supply-side hardware`);
      assert.ok(ret, `${variant}/${j.id}: no return route from this jacket to the pump through return-side hardware`);
      const fwdHW = hwOf(g, fwd);
      const retHW = hwOf(g, ret);
      assert.ok(fwdHW.length > 0 && fwdHW.every((m) => SUPPLY_KINDS.has(g.kind.get(m))),
        `${variant}/${j.id}: the forward route ${fwd.join(' -> ')} reaches this jacket without supply hardware: ${fwdHW.map((m) => g.kind.get(m)).join(', ')}`);
      assert.ok(retHW.some((m) => g.kind.get(m) === 'thermostat'),
        `${variant}/${j.id}: the return route ${ret.join(' -> ')} never passes the thermostat`);
      assert.ok(ret.slice(1, -1).some((m) => g.kind.get(m) === 'gallery'),
        `${variant}/${j.id}: the return route ${ret.join(' -> ')} never leaves through a head cross gallery`);
      const inter = fwdHW.filter((m) => retHW.includes(m));
      assert.ok(inter.length === 0, `${variant}/${j.id}: the forward and return routes share hardware ${inter.join(', ')} - there is no loop through this jacket, just one shared way`);
      forwardHops += fwd.length;
      returnHops += ret.length;
      routes.push(`${j.member.replace('coolant-jacket-', '')}: ${fwd.join(' -> ')}`);
    }
    console.log(`${variant} flow oracle: ${g.members.length} members, 0 unpathed; ${net.jackets.length} closed routes; ${forwardHops} forward hops, ${returnHops} return hops`);
    for (const r of routes) console.log(`  ${r}`);
  }
});

// ---------------------------------------------------------- 4. the thermostat ---
test('coolant #40: the thermostat is the restriction in the return spine - the way around it runs backwards through a jacket', async () => {
  for (const variant of VARIANTS) {
    const net = await NET(variant);
    const T = net.hardware.find((h) => h.kind === 'thermostat');
    assert.ok(T, `${variant}: no thermostat member is published`);
    assert.ok(T.restricts, `${variant}: the thermostat names no way it restricts`);
    const g = graphOf(net);
    const cross = net.hardware.find((h) => h.kind === 'return-cross').member;
    // the spine itself: cross -> thermostat -> pump, hardware only
    const through = g.route(cross, net.pump.member, new Set(['thermostat']));
    assert.ok(through && through.length === 3,
      `${variant}: the return spine ${through ? through.join(' -> ') : 'does not reach'} from the cross to the pump through the thermostat - the thermostat must sit BETWEEN them (got ${through ? through.length : 0} hops)`);
    // the way around: with the thermostat node removed, the cross still reaches the
    // pump only by running BACKWARDS through the cast passages it just gave heat to
    const aroundCast = new Set([...RETURN_KINDS, ...SUPPLY_KINDS, ...CAST_KINDS]);
    const around = g.route(cross, net.pump.member, aroundCast, T.member);
    assert.ok(!around || around.some((m) => g.kind.get(m) === 'jacket'),
      `${variant}: with the thermostat removed the cross reaches the pump via ${around ? around.join(' -> ') : 'nothing'} - no jacket in the way around means a bypass pipe stands beside the thermostat`);
    // the restriction is a real window: positive area, smaller than the duct it sits in
    const duct = net.hardware.find((h) => h.member === T.restricts);
    assert.ok(duct, `${variant}: the thermostat names "${T.restricts}" as the way it restricts - no such member is published`);
    const drop = duct.legs.find((L) => L.role === 'drop');
    assert.ok(drop, `${variant}: ${duct.member} publishes no drop leg for the thermostat to sit in`);
    const ductArea = (drop.leg.a1 - drop.leg.a0) * (drop.leg.o1 - drop.leg.o0);
    const open = T.openWindow;
    assert.ok(open, `${variant}: the thermostat publishes no open window`);
    const area = (open.leg.a1 - open.leg.a0) * (open.leg.o1 - open.leg.o0);
    assert.ok(area > 0, `${variant}: the thermostat open window is ${(open.leg.a1 - open.leg.a0).toFixed(3)} x ${(open.leg.o1 - open.leg.o0).toFixed(3)} - a thermostat with a closed window never opens the loop`);
    assert.ok(area < ductArea - EPS,
      `${variant}: the thermostat open window is ${area.toFixed(3)} cm2 against the ${ductArea.toFixed(3)} cm2 drop it restricts - not a restriction`);
    console.log(`${variant} thermostat ${T.member}: open window ${area.toFixed(2)} cm2 in a ${ductArea.toFixed(2)} cm2 drop; the spine is ${through.join(' -> ')} and the way around runs back through the jackets`);
  }
});

// --------------------------------------------------------------- 5. the drain ---
test('coolant #40: each bank jacket drains at its own lowest point and the mouth stands open through the casting skin', async () => {
  for (const variant of VARIANTS) {
    const net = await NET(variant);
    const drains = net.hardware.filter((h) => h.kind === 'drain');
    assert.equal(drains.length, 2, `${variant}: ${drains.length} jacket drains for 2 banks - issue #40 demands a drilled way at the lowest point of each jacket`);
    const jacketMinZ = Math.min(...net.jackets.flatMap((j) => {
      const pts = [];
      for (const a of [j.leg.a0, j.leg.a1]) for (const o of [j.leg.o0, j.leg.o1]) pts.push(bankPoint(j.bank, a, o, 0).z);
      return pts;
    }));
    for (const bank of ['L', 'R']) {
      const d = drains.find((x) => x.bank === bank);
      assert.ok(d, `${variant}: bank ${bank} has no drain`);
      const g = graphOf(net);
      assert.ok(g.component(net.pump.member).has(d.member), `${variant}: ${d.member} is not connected to the loop it drains`);
      const leg = d.legs.find((L) => L.frame === bank);
      assert.ok(leg, `${variant}: ${d.member} is not published in its own bank frame`);
      const mouth = d.mouthWindow;
      assert.ok(mouth, `${variant}: ${d.member} publishes no mouth window - a drain that never leaves the iron drains nothing`);
      const out = Math.max(Math.abs(mouth.o0), Math.abs(mouth.o1));
      assert.ok(out > SPEC.block.deckHalfWidth - EPS,
        `${variant}: ${d.member} mouth reaches |o| ${out.toFixed(3)} while the casting skin stands at ${SPEC.block.deckHalfWidth} - the drain never leaves the iron, the water has nowhere to go`);
      const zCorners = [];
      for (const a of [leg.leg.a0, leg.leg.a1]) for (const o of [leg.leg.o0, leg.leg.o1]) zCorners.push(bankPoint(bank, a, o, 0).z);
      const mouthZ = Math.min(...zCorners);
      assert.ok(mouthZ < jacketMinZ,
        `${variant}: ${d.member} mouth stands z ${mouthZ.toFixed(3)} while the lowest published jacket corner stands z ${jacketMinZ.toFixed(3)} - a drain above the water line drains nothing`);
      console.log(`${variant} ${d.member}: mouth |o| ${out.toFixed(3)} > skin ${SPEC.block.deckHalfWidth}, mouth z ${mouthZ.toFixed(3)} is ${(jacketMinZ - mouthZ).toFixed(3)} cm below the lowest jacket corner`);
    }
  }
});

// ------------------------------------------------------------- 6. pump motion ---
test('coolant #40: the pump turns with the crank - createCoolant().update(theta) poses the impeller at the published ratio', async () => {
  const { createCoolant } = await import('../src/render/coolant.js');
  const { proxyMaterials } = await import('./support/engine-triangles.mjs');
  for (const variant of VARIANTS) {
    const net = await NET(variant);
    const built = createCoolant(proxyMaterials(), variant);
    assert.equal(typeof built.update, 'function',
      `${variant}: createCoolant returns no update() - the pump stands still while the crank turns`);
    let impeller = null;
    built.group.traverse((o) => { if (o.userData?.kind === 'pump-impeller') impeller = o; });
    assert.ok(impeller, `${variant}: the drawn pump has no pump-impeller solid to turn`);
    const ratio = net.pump.drive.ratio;
    built.update(0);
    assert.ok(Math.abs(impeller.rotation.x) < 1e-12, `${variant}: the impeller stands at ${impeller.rotation.x} rad at crank 0`);
    const still = [];
    built.group.traverse((o) => { if (o.isMesh && o !== impeller) still.push([o, o.position.clone()]); });
    built.update(37);
    const want = 37 * (Math.PI / 180) * ratio;
    assert.ok(Math.abs(impeller.rotation.x - want) < 1e-9,
      `${variant}: at crank 37 deg the impeller reads ${(impeller.rotation.x * 180 / Math.PI).toFixed(4)} deg, the published ${ratio}:1 drive gives ${37 * ratio} deg`);
    // and the loop stays honest: update() moves nothing but the impeller
    const moved = still.filter(([o, p]) => !p.equals(o.position)).map(([o]) => o.name);
    assert.ok(moved.length === 0, `${variant}: update() moved ${moved.join(', ')} - the coolant legs are cavities in a static casting, only the impeller is posed`);
  }
});

// -------------------------------------------------- 7. labels and teardown ---
test('coolant #40: every loop member is inspectable by name and the bolt-ons leave with the coolant, not with a casting', async () => {
  for (const variant of VARIANTS) {
    const net = await NET(variant);
    for (const h of net.hardware) {
      const label = partLabel(h.member);
      assert.notEqual(label, h.member, `${variant}: ${h.member} has no menu label, so the inspection list drops it (issue #103)`);
      assert.ok(/pump|hose|thermostat|drain|cross|takeoff|way/i.test(label),
        `${variant}: the label of ${h.member} does not name what it is: "${label}"`);
      const rule = explodeRuleFor(h.member);
      const boltOn = ['pump', 'hose-supply', 'hose-return', 'thermostat', 'return-cross'].includes(h.kind);
      if (boltOn) {
        assert.ok(rule, `${variant}: ${h.member} (${h.kind}) has no teardown rule - a hose or a bolt-on pump does not travel with a casting it is only bolted to (issue #40)`);
        assert.ok(rule.dir[0] > 0.5, `${variant}: ${h.member} leaves along ${JSON.stringify(rule.dir)}, not fore off the nose it is bolted at`);
      } else {
        assert.equal(rule, null, `${variant}: ${h.member} (${h.kind}) is bored into the casting - a teardown rule would move metal-removed water out of the iron it is drilled in`);
      }
    }
  }
});

// ------------------------------------------------------------ 8. pending truth ---
test('coolant #40: SPEC.coolant.pending names exactly what the fix left out - and nothing it built', async () => {
  await NET('dohc');
  const text = C().pending.open.join(' | ').toLowerCase();
  for (const gone of ['water pump', 'thermostat', 'jacket drain']) {
    assert.ok(!text.includes(gone), `pending.open still names "${gone}" - the ${gone} is in the tree now and the pending list has to be read as it measures`);
  }
  assert.ok(!/hose route/.test(text), `pending.open still names the hose routes as open - the loop is drawn now`);
  assert.ok(/radiator/.test(text), 'pending.open dropped the radiator - no heat exchanger is modelled and the row that left it out must still say so');
  assert.ok(/flow|temperature/.test(text), 'pending.open dropped the flow/temperature clause - nothing in SPEC models a flow rate or a temperature');
  const issues = C().pending.issues ?? {};
  assert.ok(/40/.test(String(issues.pump)), `pending.issues.pump says "${issues.pump}" - the pump row is #40`);
  assert.ok(/40/.test(String(issues.externalLoop)), `pending.issues.externalLoop says "${issues.externalLoop}" - the external loop row is #40`);
});
