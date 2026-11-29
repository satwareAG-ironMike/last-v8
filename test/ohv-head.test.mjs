// Slice 8K (issue #46): the OHV head stops carrying the DOHC cam-carrier iron, and
// the casting that stays is machined so the rocker train has room to stand.
//
// Written RED first. At the commit this file is committed at, `createHeads` has no
// variant at all (issue #46 measured `grep -c variant src/render/heads.js` -> 0), so
// the OHV build bolts the DOHC head onto a block whose cam turns in the valley tunnel:
// 252 cam-carrier solids, 2 cam cap bolt meshes, 4 cam covers and 16 bucket bores.
// The probes on issue #46 measured what that costs this variant:
//   tmp/8k-covers.mjs - the inherited housings occupy bank-local along 23.67..42.94,
//     out -15.80..3.47 and -3.47..15.80 at every station, and the whole rocker train
//     (both shafts, all 16 pushrods) lands inside that envelope;
//   tmp/8k-free.mjs - the iron that stays is not clear either: the two centre webs per
//     bank stand -0.3181 cm inside the exhaust rocker shaft line, the fore/aft bulkheads
//     leave 0.6162 cm, and the 16 bucket bores come 0.4232 cm against an intake rocker.
// Slice 8J published the lever the host iron has to hold (test/ohv-valve.test.mjs:
// intake shaft out 2.5724, exhaust out 6.5917, shaft plane along 32.1513).
import test from 'node:test';
import assert from 'assert/strict';
import * as THREE from 'three';
import { readFileSync, readdirSync } from 'node:fs';
import { SPEC, valveSide, bankUp, bankOut } from '../src/engine/spec.js';
import { createHeads } from '../src/render/heads.js';
import { partLabel } from '../src/engine/view.js';
import { engineTriangles, boxTriangleWorst, triDistance } from './support/engine-triangles.mjs';

const H = SPEC.head;
const V = SPEC.valves;
const R = SPEC.variants.ohv.rockerRatio;
const DEG = Math.PI / 180;
const LAW = 'OHV-HEAD';
const valves = ['intake', 'exhaust'];
const banks = ['L', 'R'];
const EPS = 1e-3;

const mats = () => new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.MeshStandardMaterial({ name: String(k) })) });

/** Build one variant's heads. RED today: createHeads ignores the second argument. */
function headsFor(variant) {
  const built = createHeads(mats(), variant);
  built.group.updateMatrixWorld(true);
  return built.group;
}

/** The cam-carrier families issue #46 counted, matched on the drawn part names. */
const FAMILY = {
  housing: /^housing-/,
  cap: /^cap-/,
  cradle: /^cradle-/,
  shell: /^shell-.*-(cap|cradle)$/,
  tab: /^tab-.*-(cap|cradle)-[io]$/,
  capBolts: /^cam-cap-bolts-/,
  bucketBore: /^bucketbore-/,
};
const isCarrier = (n) => /^(housing-|cap-|cradle-|shell-.*-(cap|cradle)$|tab-.*-(cap|cradle)-[io]$|cam-cap-bolts-)/.test(n);
const isCover = (n) => /^cam-cover-/.test(n);

/** Counts the published bearing stack implies - derived, never typed. */
const N = SPEC.cam.bearings.length; // 7 per bank-side
const implied = {
  housing: N * 2 * 2, cap: N * 2 * 2, cradle: N * 2 * 2,
  shell: N * 2 * 2 * 2, tab: N * 2 * 2 * 4, capBolts: banks.length,
  bucketBore: SPEC.cylinders.length * 2,
};

const count = (group, match) => {
  const hit = typeof match === 'function' ? match : (n) => match.test(n);
  let n = 0;
  group.traverse((o) => { if (hit(String(o.name))) n++; });
  return n;
};

const local = (bank, v) => {
  const u = bankUp(bank), p = bankOut(bank);
  const d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const w = [v.x, v.y, v.z];
  return { x: w[0], along: d(w, u), out: d(w, p) };
};

/** The lever law slice 8J measured, re-derived here so the host iron is held to it. */
function leverLaw() {
  const out = {};
  for (const side of valves) {
    const s = valveSide(side);
    out[side] = {
      tipOut: s * (H.seatOffset + Math.sin(H.valveAngle * DEG) * H.stemToTip),
      tipAlongMax: H.seatA + Math.cos(H.valveAngle * DEG) * (H.stemToTip - V.maxLift),
    };
  }
  return out;
}

/** The constants test/ohv-valve.test.mjs measures its interface law with. */
function interfaceConstants() {
  const src = readFileSync('test/ohv-valve.test.mjs', 'utf8');
  const num = (name) => Number(new RegExp(`const ${name} = ([0-9.]+);`).exec(src)?.[1]);
  return { pad: num('PAD'), shaftR: num('SHAFT_R') };
}

const layoutOf = async () => {
  const mod = await import('../src/engine/layout.js');
  assert.equal(typeof mod.ohvRockerLayout, 'function',
    'src/engine/layout.js publishes no ohvRockerLayout(): the shaft lines, the rocker positions and the support positions are derived nowhere, so a head could machine its casting against typed coordinates and no law would notice');
  return mod.ohvRockerLayout();
};

test(`${LAW}: createHeads answers the variant it is given, and the OHV head draws none of the iron a DOHC head needs`, () => {
  const group = headsFor('ohv');
  for (const [family, re] of Object.entries(FAMILY)) {
    const drawn = count(group, re);
    assert.equal(drawn, 0,
      `the OHV head draws ${drawn} "${family}" solids (${implied[family]} implied for a DOHC head). This variant's cam turns in the block's valley tunnel (SPEC.variants.ohv.centralCam, src/engine/layout.js ohvHousing) and its valves are held by rockers, so ${family} is iron this build has no consumer for.`);
  }
  const covers = count(group, isCover);
  assert.equal(covers, 0,
    `the OHV head draws ${covers} DOHC cam covers. SPEC.variants.ohv.pendingHardware names the rocker covers this variant owes; a cover bolted over an empty cam boss is neither.`);
});

test(`${LAW}: the DOHC head still carries every cam-carrier solid the published bearing stack implies`, () => {
  const group = headsFor('dohc');
  for (const [family, re] of Object.entries(FAMILY))
    assert.equal(count(group, re), implied[family],
      `the DOHC head draws ${count(group, re)} "${family}" solids; the published stack (SPEC.cam.bearings ${N} per bank-side x 2 valve sides x 2 banks${family === 'shell' ? ' x 2 halves' : family === 'tab' ? ' x 4 retainer tabs' : family === 'capBolts' ? ': one instanced mesh per bank' : ''}) implies ${implied[family]}. A variant switch that loses DOHC iron is a different defect than the one issue #46 names.`);
  const carrier = count(group, isCarrier);
  const want = implied.housing + implied.cap + implied.cradle + implied.shell + implied.tab + implied.capBolts;
  assert.equal(carrier, want,
    `the DOHC head carries ${carrier} cam-carrier solids, expected ${want} - the 254 of 391 head meshes issue #46 counted`);
  assert.equal(count(group, isCover), valves.length * banks.length,
    `the DOHC head draws ${count(group, isCover)} cam covers, expected one per valve side per bank`);
});

test(`every caller hands createHeads the build's variant`, () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.m?js$/.test(e.name) ? [`${dir}/${e.name}`] : []);
  const files = [...walk('src'), ...walk('test')].filter((f) => f !== 'src/render/heads.js');

  /** is index `at` inside a string or template literal on this line? */
  const inString = (line, at) => {
    let quote = null;
    for (let i = 0; i < at; i++) {
      const c = line[i];
      if (c === '\\') { i++; continue; }
      if (quote) { if (c === quote) quote = null; continue; }
      if (c === '"' || c === "'" || c === '`') quote = c;
    }
    return quote !== null;
  };

  let seen = 0, product = 0;
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    if (!src.includes('createHeads')) continue;
    // the builder under the name it is imported as: an alias is still this function
    const names = new Set(['createHeads']);
    for (const imp of src.matchAll(/import\s*\{([^}]*)\}/g))
      for (const part of imp[1].split(',')) {
        const as = /(\S+)\s+as\s+(\w+)/.exec(part.trim());
        if (as && as[1] === 'createHeads') names.add(as[2]);
      }
    for (const [no, line] of src.split('\n').entries()) {
      const t = line.trim();
      if (/^(import|export)\b/.test(t) || /^(\/\/|\/\*|\*)/.test(t)) continue;
      for (const name of names) {
        for (const m of line.matchAll(new RegExp(`\\b${name}\\b`, 'g'))) {
          const at = m.index;
          if (inString(line, at)) continue; // a test title or an error message, not a call site
          const before = line.slice(0, at).replace(/\s+$/, '');
          const after = line.slice(at + name.length);
          if (/^\s*\(/.test(after)) {
            const open = at + name.length + after.indexOf('(');
            let depth = 0, end = -1;
            for (let i = open; i < line.length; i++) {
              if (line[i] === '(') depth++;
              else if (line[i] === ')' && --depth === 0) { end = i; break; }
            }
            const args = line.slice(open + 1, end < 0 ? line.length : end);
            seen++;
            if (file.startsWith('src/')) product++;
            assert.ok(/variant/i.test(args),
              `${file}:${no + 1} calls ${name}(${args.trim()}) with no variant, so the OHV build gets the DOHC head by default - the defect issue #46 names`);
          } else if (/\{$/.test(before)) {
            continue; // a destructured binding of the builder itself, its calls are read on their own lines
          } else {
            assert.fail(`${file}:${no + 1} hands ${name} to a value (${t.slice(0, 90)}) instead of calling it by name, so the arguments that call site passes are unreadable to this law - the pattern issue #61 files`);
          }
        }
      }
    }
  }
  assert.ok(product >= 1, `no createHeads call site in src/ was read (${seen} read in test/), so this law is not measuring the build it names`);
  assert.ok(seen >= 5, `only ${seen} createHeads call sites were read across src/ and test/, so this law is measuring a fraction of the callers it names`);
});

test(`${LAW}: SPEC publishes the rocker iron contract and src/engine/layout.js derives the layout from it`, async () => {
  const iron = SPEC.variants.ohv.rocker;
  assert.ok(iron, 'SPEC.variants.ohv publishes no rocker contract: the shaft radius, the pad stand-off, the arm and support widths and the fore-aft stagger are typed per file today');
  const iface = interfaceConstants();
  assert.ok(Math.abs(iron.shaftR - iface.shaftR) < EPS,
    `SPEC.variants.ohv.rocker.shaftR ${iron.shaftR} is not the ${iface.shaftR} cm shaft test/ohv-valve.test.mjs measures its interface law with: one of the two is stale`);
  assert.ok(Math.abs(iron.pad - iface.pad) < EPS,
    `SPEC.variants.ohv.rocker.pad ${iron.pad} is not the ${iface.pad} cm stand-off test/ohv-valve.test.mjs measures with`);
  const L = await layoutOf();
  const law = leverLaw();
  assert.ok(L.shaftBoreR > L.shaftR, `the published shaft bore ${L.shaftBoreR} cm is not larger than the ${L.shaftR} cm shaft it carries: a bore equal to the shaft is a bushing, not a bearing`);
  assert.ok(L.stagger >= 2.0 - EPS,
    `the two shaft planes are staggered ${L.stagger} cm; tmp/8k-fit.mjs measured an interference of 0.4799 cm at 0 cm and 1.0575 cm of air at 2.0 cm against the same cylinder's valve, so the stagger cannot be smaller`);
  for (const side of valves) {
    const row = L.sides[side];
    assert.ok(row, `the rocker layout publishes no row for the "${side}" side`);
    const lifterOut = Math.abs(row.lifterOut);
    const pivot = (R * lifterOut + law[side].tipOut) / (R + 1);
    assert.ok(Math.abs(row.pivotOut - pivot) < EPS,
      `${side}: the layout puts the shaft at out ${row.pivotOut?.toFixed(4)} while the published lever (ratio ${R}, lifter out ${lifterOut.toFixed(4)}, tip out ${law[side].tipOut.toFixed(4)}) puts it at ${pivot.toFixed(4)} - the number slice 8J measured and refused`);
    const arms = Math.abs(row.pivotOut - law[side].tipOut) / Math.abs(lifterOut - row.pivotOut);
    assert.ok(Math.abs(arms - R) < 1e-9, `${side}: the layout's arms read a lever of ${arms.toFixed(4)}, not the published ${R}`);
    const floor = law[side].tipAlongMax + iron.pad + iron.shaftR;
    assert.ok(Math.abs(row.along - floor - (side === 'intake' ? L.stagger : 0)) < EPS,
      `${side}: the layout stands the shaft at along ${row.along?.toFixed(4)}; the slice 8J interface plane is ${floor.toFixed(4)}${side === 'intake' ? ` plus the ${L.stagger} cm stagger` : ''}`);
    for (const bank of banks) {
      const perBank = SPEC.cylinders.filter((c) => c.bank === bank).length;
      assert.equal(row.rockers.filter((r) => SPEC.cylinders.find((c) => c.num === r.cyl).bank === bank).length, perBank,
        `${side} ${bank}: the layout places a rocker for ${perBank} cylinders expected, one per cylinder of the bank`);
      assert.equal(row.supports.filter((s) => s.bank === bank).length, perBank + 1,
        `${side} ${bank}: the layout places ${row.supports.filter((s) => s.bank === bank).length} shaft supports, expected ${perBank + 1} - one each side of every rocker, derived from the rocker positions`);
    }
    for (const s of row.supports)
      for (const r of row.rockers)
        assert.ok(Math.abs(s.x - r.x) > iron.armHalfWidth + iron.supportHalfWidth,
          `${side}: a support at x ${s.x.toFixed(4)} stands inside the rocker of cyl ${r.cyl} at x ${r.x.toFixed(4)} (arm half width ${iron.armHalfWidth}, support half width ${iron.supportHalfWidth})`);
  }
});

// ---- slice 8M-c (issue #69): the iron both rocker shafts turn in -------------------------
//
// The #69 body decided the intake line as a per-bank "rocker bridge": legs standing on the
// deck face 24.2500 carrying a plate over the cylinders. tmp/69-boss.mjs -> tmp/v8-69-boss.out
// (output-sha256 d9b81cb1373e14b72570ea053875d47a5ac08e74df6a4c6d0a081087e3dcc0e5) measured
// the plane this casting already presents at every journal pair it has: 31.3713 at all ten,
// the pushrod gallery's top face at the three middle pairs (a 1.8900 x 0.5849 cm patch) and
// the fore/aft chimney top face at the end pairs (1.8900 x 1.5600). Iron standing there needs
// no deck leg, so the shaft iron is one boot per journal pair and the bridge is dropped. Each
// boot is one L in the (along, out) plane extruded along x, so both shaft bores come out as
// tunnels along the crank axis, which is what "line-bored" asks for:
//   column along castingTopA .. intake.along+room,  out exhaust.pivotOut-room .. +room
//   arm    along exhaust.along+room .. intake.along+room, out intake.pivotOut-room .. exhaust.pivotOut+room
// with room = ohvRockerLayout().shaftBoreR + SPEC.variants.ohv.rocker.castWall = 0.7800.

const BOSS = (bank) => new RegExp(`^shaft-boss-${bank}-[0-9]+$`);

/** Which bank a drawn head solid belongs to. A trailing bank letter lands in the regex's
 *  SECOND capture group (pushrod-gallery-L), a mid-name one in the first (chimney-L-mid1), so
 *  reading only group 1 silently drops every solid named `...-L` - which is how the pushrod
 *  gallery escaped the shaft-room law until this slice measured it. */
function bankOf(n) {
  const cm = /cyl(\d+)/.exec(n);
  if (cm) return SPEC.cylinders.find((c) => c.num === Number(cm[1]))?.bank ?? null;
  const m = /-(L|R)-|-(L|R)$/.exec(n);
  return m ? (m[1] ?? m[2] ?? null) : null;
}

/** The journal pair bands the published layout implies, derived rather than typed: a boss
 *  spans an intake journal and the exhaust journal cast with it, each journal half-width
 *  wide, so the band is the two supports plus their half widths. */
function journalPairs(L, iron) {
  const out = {};
  for (const bank of banks) {
    const by = (side) => L.sides[side].supports.filter((s) => s.bank === bank).sort((a, b) => a.x - b.x);
    const is = by('intake'), es = by('exhaust');
    assert.equal(is.length, es.length,
      `ohvRockerLayout() publishes ${is.length} intake and ${es.length} exhaust journals for bank ${bank}: a boss is only derivable from a pair if both lines carry the same number of journals`);
    out[bank] = is.map((s, i) => ({
      inX: s.x, exX: es[i].x,
      x0: Math.min(s.x, es[i].x) - iron.supportHalfWidth,
      x1: Math.max(s.x, es[i].x) + iron.supportHalfWidth,
    }));
  }
  return out;
}

/** One drawn head solid in the bank frame: its box and its own vertices. */
function solidEnv(o, bank) {
  const g = o.geometry.attributes.position, v = new THREE.Vector3();
  const b = { name: String(o.name), mesh: o, x0: Infinity, x1: -Infinity, a0: Infinity, a1: -Infinity, o0: Infinity, o1: -Infinity, verts: [] };
  for (let i = 0; i < g.count; i++) {
    v.fromBufferAttribute(g, i).applyMatrix4(o.matrixWorld);
    const p = local(bank, v);
    b.verts.push(p);
    b.x0 = Math.min(b.x0, p.x); b.x1 = Math.max(b.x1, p.x);
    b.a0 = Math.min(b.a0, p.along); b.a1 = Math.max(b.a1, p.along);
    b.o0 = Math.min(b.o0, p.out); b.o1 = Math.max(b.o1, p.out);
  }
  return b;
}

/** A shared machined face is not interpenetration: a vertex counts only when it sits inside
 *  the other solid's box by more than a rounding of its planes (the read issue #68 files). */
const deeper = (p, b) => p.x > b.x0 + 1e-4 && p.x < b.x1 - 1e-4 && p.along > b.a0 + 1e-4
  && p.along < b.a1 - 1e-4 && p.out > b.o0 + 1e-4 && p.out < b.o1 - 1e-4;

const headSolidsOf = (group, bank) => {
  const list = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    const n = String(o.name);
    if (isCarrier(n) || isCover(n) || /^gasket-/.test(n)) return;
    const b = bankOf(n);
    if (b !== bank) return;
    list.push(solidEnv(o, bank));
  });
  return list;
};

test(`${LAW}: the OHV head's own casting leaves the published rocker shaft lines free`, async () => {
  const L = await layoutOf();
  const iron = SPEC.variants.ohv.rocker;
  const group = headsFor('ohv');
  const clear = L.shaftBoreR + iron.castWall;
  const pairs = journalPairs(L, iron);
  // Superseded, by the slice this section documents: "the OHV casting has to be machined to
  // the rocker clearance plane, not left at the DOHC port plane" (tmp/8k-free.mjs measured
  // the centre webs at -0.3181 cm and the fore/aft bulkheads at 0.6162 cm). A bearing cannot
  // be machined with 0.7800 cm of iron around its own bore, so the room a shaft line is owed
  // is now owed to it by the iron OUTSIDE the bearing iron: a vertex may stand inside the
  // room only where a boss carries that bore, inside the band the layout derives. The
  // boundary itself is unchanged and still measured, tmp/v8-69-boss.out having read no drawn
  // head vertex inside 0.7800 before any boss existed (closest 0.8040 to the exhaust line).
  const worst = { shaft: Infinity, shaftAt: '' };
  let banded = 0;
  group.traverse((o) => {
    if (!o.isMesh) return;
    const n = String(o.name);
    if (isCarrier(n) || isCover(n)) return; // measured by the two laws above
    const bank = bankOf(n);
    if (!banks.includes(bank)) return;
    const g = o.geometry.attributes.position;
    const v = new THREE.Vector3();
    const inPairBand = (x) => pairs[bank].some((pr) => x > pr.x0 - 1e-4 && x < pr.x1 + 1e-4);
    const isBoss = BOSS(bank).test(n);
    for (let i = 0; i < g.count; i++) {
      v.fromBufferAttribute(g, i).applyMatrix4(o.matrixWorld);
      const p = local(bank, v);
      for (const side of valves) {
        const row = L.sides[side];
        const d = Math.hypot(p.along - row.along, p.out - row.pivotOut) - clear;
        if (d >= -EPS) continue;
        if (isBoss && inPairBand(p.x)) { banded++; continue; } // the bearing iron itself
        if (d < worst.shaft) { worst.shaft = d; worst.shaftAt = `${n} against the ${side} shaft`; }
      }
    }
  });
  assert.ok(worst.shaft >= -EPS,
    `${worst.shaftAt}: the casting stands ${(-worst.shaft).toFixed(4)} cm inside the room the shaft needs (${L.shaftBoreR} cm bore plus a ${iron.castWall} cm wall) without carrying a bore there. tmp/8k-free.mjs measured the centre webs at -0.3181 cm and the fore/aft bulkheads at 0.6162 cm against the exhaust shaft line: iron that is not bearing iron stays out of the shaft's room.`);
});


// issue #67: slice 8L-a bores the OHV head's two centre exhaust webs through the web
// itself (`boredWeb` in src/render/heads.js). tmp/65-web.mjs -> tmp/v8-65-web.out
// (output-sha256 0a3f0e434a6dd566176624bbe31c72cc9e904abcdd92ac569ece87ce8db21066)
// measured what that produced: both webs stand at x -2.0000..2.0000 along
// -3.5606..3.5606, 11.0000 cm off their x band and 27.8106 cm below the plane the
// casting names, on top of each other, inside the crankcase valley. The web height is
// right (31.3713 - 24.2500 = 7.1213, half 3.5606), which is what shows the error is
// placement: ExtrudeGeometry is centred on the local origin in its profile plane and
// boredWeb offsets only the extrusion axis.
test(`${LAW}: every bulkhead stands on the deck face its casting names, and the OHV centre webs stand on their own planes and hold their own port bore`, async () => {
  const L = await layoutOf();
  const E = SPEC.variants.ohv.exhaust;
  const M = SPEC.manifold;
  const FACE = SPEC.block.deckA + H.gasketT;
  const env = (group, bank, name) => {
    const o = group.getObjectByName(`chimney-${bank}-${name}`);
    assert.ok(o, `chimney-${bank}-${name} is not drawn`);
    const g = o.geometry.attributes.position, v = new THREE.Vector3();
    const b = { x0: Infinity, x1: -Infinity, a0: Infinity, a1: -Infinity, o0: Infinity, o1: -Infinity, ring: 0, ringLow: 0, ringHigh: 0 };
    for (let i = 0; i < g.count; i++) {
      v.fromBufferAttribute(g, i).applyMatrix4(o.matrixWorld);
      const p = local(bank, v);
      b.x0 = Math.min(b.x0, p.x); b.x1 = Math.max(b.x1, p.x);
      b.a0 = Math.min(b.a0, p.along); b.a1 = Math.max(b.a1, p.along);
      b.o0 = Math.min(b.o0, p.out); b.o1 = Math.max(b.o1, p.out);
    }
    b.geo = g; b.mesh = o;
    return b;
  };

  // issue #68: the two centre webs carry the pushrod gallery on their top face, so
  // they are machined to the gallery's floor - the plane the bored port neck clears
  // by the published cast wall - while the fore/aft walls keep castingTopA.
  const P = SPEC.variants.ohv.pushrod;
  const galleryFloor = E.topA + M.exNeckR + P.bandClr;
  const planeOf = (name) => (name === 'mid1' || name === 'mid2' ? galleryFloor : L.castingTopA);

  for (const variant of ['dohc', 'ohv']) {
    const group = headsFor(variant);
    const top = variant === 'ohv' ? L.castingTopA : null;
    for (const bank of banks) {
      for (const name of ['fore', 'aft', 'mid1', 'mid2']) {
        const b = env(group, bank, name);
        assert.ok(Math.abs(b.a0 - FACE) < EPS,
          `${variant} chimney-${bank}-${name} stands from along ${b.a0.toFixed(4)}, not from the head deck face at ${FACE.toFixed(4)} (SPEC.block.deckA ${SPEC.block.deckA} + SPEC.head.gasketT ${H.gasketT}): a bulkhead that does not start on the deck is not part of this casting (${b.x0.toFixed(4)}..${b.x1.toFixed(4)} / ${b.a0.toFixed(4)}..${b.a1.toFixed(4)} / ${b.o0.toFixed(4)}..${b.o1.toFixed(4)})`);
        if (top !== null) {
          const plane = planeOf(name);
          assert.ok(Math.abs(b.a1 - plane) < EPS,
            `${variant} chimney-${bank}-${name} tops out at along ${b.a1.toFixed(4)}, not at the plane this position is machined to (${plane.toFixed(4)} = SPEC.variants.ohv.exhaust.topA ${E.topA} + SPEC.manifold.exNeckR ${M.exNeckR} + SPEC.variants.ohv.pushrod.bandClr ${P.bandClr} for the centre webs that carry the gallery, ohvRockerLayout().castingTopA ${L.castingTopA.toFixed(4)} for the fore/aft walls)`);
        }
      }
      if (variant !== 'ohv') continue;
      const w1 = env(group, bank, 'mid1'), w2 = env(group, bank, 'mid2');
      assert.ok(w2.x1 < w1.x0,
        `chimney-${bank}-mid2 (x ${w2.x0.toFixed(4)}..${w2.x1.toFixed(4)}) does not stand outboard of chimney-${bank}-mid1 (x ${w1.x0.toFixed(4)}..${w1.x1.toFixed(4)}) in x: the two centre webs of one bank are cast on top of each other`);
      for (const [name, b, mergeX] of [['mid1', w1, M.exMergeX], ['mid2', w2, -M.exMergeX]]) {
        assert.ok(Math.abs((b.x0 + b.x1) / 2 - mergeX) < EPS,
          `chimney-${bank}-${name} spans x ${b.x0.toFixed(4)}..${b.x1.toFixed(4)}, not centred on the exhaust merge station SPEC.manifold.exMergeX ${mergeX}`);
        assert.ok(Math.abs(b.o0 - H.webOut0) < EPS && Math.abs(b.o1 - H.webOut1) < EPS,
          `chimney-${bank}-${name} spans out ${b.o0.toFixed(4)}..${b.o1.toFixed(4)}, not SPEC.head.webOut0 ${H.webOut0}..SPEC.head.webOut1 ${H.webOut1}`);
        // the bore the runner leaves through: a machined tunnel of the published neck
        // radius at the published exit plane shows up as drawn vertices on its wall,
        // at both faces of the web it is bored through
        const v = new THREE.Vector3(), g = b.geo;
        let ring = 0, low = 0, high = 0;
        for (let i = 0; i < g.count; i++) {
          v.fromBufferAttribute(g, i).applyMatrix4(b.mesh.matrixWorld);
          const p = local(bank, v);
          if (Math.abs(Math.hypot(p.x - mergeX, p.along - E.topA) - M.exNeckR) > 1e-2) continue;
          ring++;
          if (Math.abs(p.out - H.webOut0) < 1e-2) low++;
          if (Math.abs(p.out - H.webOut1) < 1e-2) high++;
        }
        assert.ok(ring >= 24,
          `chimney-${bank}-${name} has ${ring} drawn vertices on a ${M.exNeckR} cm circle about (x ${mergeX}, along ${E.topA}): the web carries no bored port neck at SPEC.variants.ohv.exhaust.topA, so the exhaust has no exit through it`);
        assert.ok(low >= 12 && high >= 12,
          `chimney-${bank}-${name} has ${low} tunnel-wall vertices on its inboard face and ${high} on its outboard face: the port neck is a blind pocket, not a tunnel through the web`);
      }

      // issue #68: the gallery is the machined iron the rods are guided in and the
      // centre webs carry the port bore. They share at most a face.
      const gal = group.getObjectByName(`pushrod-gallery-${bank}`);
      assert.ok(gal, `pushrod-gallery-${bank} is not drawn`);
      const box = (o) => {
        const g = o.geometry.attributes.position, v = new THREE.Vector3();
        const b = { x0: Infinity, x1: -Infinity, a0: Infinity, a1: -Infinity, o0: Infinity, o1: -Infinity, verts: [] };
        for (let i = 0; i < g.count; i++) {
          v.fromBufferAttribute(g, i).applyMatrix4(o.matrixWorld);
          const p = local(bank, v);
          b.verts.push(p);
          b.x0 = Math.min(b.x0, p.x); b.x1 = Math.max(b.x1, p.x);
          b.a0 = Math.min(b.a0, p.along); b.a1 = Math.max(b.a1, p.along);
          b.o0 = Math.min(b.o0, p.out); b.o1 = Math.max(b.o1, p.out);
        }
        return b;
      };
      // a shared machined face is not interpenetration: a vertex counts only when it
      // is inside the other solid's box by more than a rounding of the plane
      const deep = (p, b) => p.x > b.x0 + 1e-4 && p.x < b.x1 - 1e-4 && p.along > b.a0 + 1e-4
        && p.along < b.a1 - 1e-4 && p.out > b.o0 + 1e-4 && p.out < b.o1 - 1e-4;
      const G = box(gal);
      assert.ok(Math.abs(G.a0 - galleryFloor) < EPS && Math.abs(G.a1 - L.castingTopA) < EPS,
        `pushrod-gallery-${bank} spans along ${G.a0.toFixed(4)}..${G.a1.toFixed(4)}, not the guided band the layout derives: ${galleryFloor.toFixed(4)} (the bored neck's crown plus SPEC.variants.ohv.pushrod.bandClr ${P.bandClr}) to ohvRockerLayout().castingTopA ${L.castingTopA.toFixed(4)}`);
      for (const [name, web] of [['mid1', w1], ['mid2', w2]]) {
        const W = box(web.mesh);
        const inGal = W.verts.filter((p) => deep(p, G)).length;
        const inWeb = G.verts.filter((p) => deep(p, W)).length;
        assert.equal(inGal, 0,
          `${inGal} drawn vertices of chimney-${bank}-${name} (along ${W.a0.toFixed(4)}..${W.a1.toFixed(4)} out ${W.o0.toFixed(4)}..${W.o1.toFixed(4)}) stand inside pushrod-gallery-${bank} (along ${G.a0.toFixed(4)}..${G.a1.toFixed(4)} out ${G.o0.toFixed(4)}..${G.o1.toFixed(4)}): the web the port is bored through and the hub the rods are guided in are cast on top of each other`);
        assert.equal(inWeb, 0,
          `${inWeb} drawn vertices of pushrod-gallery-${bank} stand inside chimney-${bank}-${name}: the guide hub is cast into the bulkhead it stands on`);
      }
    }
  }
});

test(`${LAW}: the OHV head casts one rocker-shaft boss per journal pair, standing on the face this casting already presents`, async () => {
  const L = await layoutOf();
  const iron = SPEC.variants.ohv.rocker;
  const group = headsFor('ohv');
  const pairs = journalPairs(L, iron);
  const room = L.shaftBoreR + iron.castWall;
  let measured = 0;
  for (const bank of banks) {
    const bosses = headSolidsOf(group, bank).filter((s) => BOSS(bank).test(s.name));
    assert.equal(bosses.length, pairs[bank].length,
      `head-${bank} casts ${bosses.length} rocker-shaft boss(es); ohvRockerLayout() publishes ${pairs[bank].length} intake journals and ${pairs[bank].length} exhaust journals for this bank and a boss is the iron a journal pair turns in (SPEC.variants.ohv.rocker.supportHalfWidth ${iron.supportHalfWidth} each side of the published support x). An OHV head whose shafts have no support iron has nothing to line-bore.`);
    bosses.sort((a, b) => a.x0 - b.x0);
    const want = pairs[bank].map((p) => p).sort((a, b) => a.x0 - b.x0);
    const others = headSolidsOf(group, bank).filter((s) => !BOSS(bank).test(s.name));
    for (const [i, b] of bosses.entries()) {
      const pr = want[i];
      measured += 1;
      assert.ok(Math.abs(b.x0 - pr.x0) < EPS && Math.abs(b.x1 - pr.x1) < EPS,
        `${b.name} spans x ${b.x0.toFixed(4)}..${b.x1.toFixed(4)}, not the journal pair band ${pr.x0.toFixed(4)}..${pr.x1.toFixed(4)} the layout derives from its intake journal at x ${pr.inX.toFixed(4)} and its exhaust journal at x ${pr.exX.toFixed(4)}: a boss off the published band would hold a shaft beside the rockers it cannot reach`);
      // read in this order on purpose: embedding is checked before the sole plane, so a boot
      // sunk into the iron under it reports as the embedding it is (issue #68's read), and a
      // boot merely standing at the wrong height reports as its plane
      for (const s of others) {
        const inBoss = s.verts.filter((p) => deeper(p, b)).length;
        const inOther = b.verts.filter((p) => deeper(p, s)).length;
        assert.equal(inBoss, 0, `${inBoss} drawn vertices of ${s.name} stand inside ${b.name}: the boss is cast into the rib it is machined from`);
        assert.equal(inOther, 0, `${inOther} drawn vertices of ${b.name} stand inside ${s.name}: the shaft iron sinks into the casting it stands on instead of being machined onto it`);
      }
      assert.ok(Math.abs(b.a0 - L.castingTopA) < EPS,
        `${b.name} stands from along ${b.a0.toFixed(4)}, not from ohvRockerLayout().castingTopA ${L.castingTopA.toFixed(4)} - the face the pushrod gallery and the fore/aft bulkheads already present at this x, which tmp/v8-69-boss.out measured at all ten journal pairs. Iron rooted anywhere lower is a deck leg: tmp/v8-69-boss.out reads this boot's inboard corner at out ${b.o0.toFixed(4)} 3.9902 cm from the nearest bore axis against SPEC.block.boreRadius ${SPEC.block.boreRadius} and its sole plane 7.4713 cm above the 23.9000 piston TDC limit, while issue #69 measured the same corner lowered to the chimney base face ${SPEC.block.deckA.toFixed(2)} + SPEC.head.gasketT ${H.gasketT} inside the bore circle by 1.1098 cm`);
      for (const side of valves) {
        const row = L.sides[side];
        let wall = Infinity, wallAt = null;
        for (const p of b.verts) {
          const d = Math.hypot(p.along - row.along, p.out - row.pivotOut);
          if (Math.abs(d - L.shaftBoreR) <= 1e-2) continue; // the machined bore wall itself
          if (d < wall) { wall = d; wallAt = p; }
        }
        assert.ok(wall >= room - EPS,
          `${b.name} leaves ${wall.toFixed(4)} cm between the ${side} shaft line (along ${row.along.toFixed(4)} out ${row.pivotOut.toFixed(4)}) and its nearest drawn face at along ${wallAt.along.toFixed(4)} out ${wallAt.out.toFixed(4)}, under the ${room.toFixed(4)} cm a ${L.shaftBoreR} cm bore plus the published ${iron.castWall} cm cast wall needs: the bore would break out of the boss`);
        // And the bore has to turn in iron on every side of its circle, not just on average.
        // This casting's faces are planes parallel to the deck or to the bank's out axis, so
        // the enclosure test reads the nearest iron standing in the bore's own band on each of
        // the four sides of the circle in the (along, out) plane: a vertex of a face that runs
        // past the bore sideways is not iron under the bore, which is why the band matters.
        // A bore that runs out of the boss reads here as the missing wall it is
        // (tmp/nc-8mc.py nc11), not as a wall nobody measured.
        const r = L.shaftBoreR;
        const bandA = [row.along - r, row.along + r];
        const bandO = [row.pivotOut - r, row.pivotOut + r];
        const sides4 = [
          ['deck-ward', (p) => p.out > bandO[0] && p.out < bandO[1] && p.along < bandA[0], (p) => row.along - p.along],
          ['crown-ward', (p) => p.out > bandO[0] && p.out < bandO[1] && p.along > bandA[1], (p) => p.along - row.along],
          ['inboard of', (p) => p.along > bandA[0] && p.along < bandA[1] && p.out < bandO[0], (p) => row.pivotOut - p.out],
          ['outboard of', (p) => p.along > bandA[0] && p.along < bandA[1] && p.out > bandO[1], (p) => p.out - row.pivotOut],
        ];
        for (const [where, picks, gap] of sides4) {
          let best = Infinity;
          for (const p of b.verts) {
            if (Math.abs(Math.hypot(p.along - row.along, p.out - row.pivotOut) - L.shaftBoreR) <= 1e-2) continue;
            if (!picks(p)) continue;
            best = Math.min(best, gap(p));
          }
          assert.ok(Number.isFinite(best) && best >= room - EPS,
            `${b.name} presents ${Number.isFinite(best) ? best.toFixed(4) + ' cm of drawn face' : 'no drawn face at all'} ${where} the ${side} shaft line at ${best === Infinity ? 'any' : best.toFixed(4)} cm, where the ${room.toFixed(4)} cm room (a ${L.shaftBoreR} cm bore plus ${iron.castWall} cm wall) needs iron: the ${side} shaft bore breaks out of the boss on that side, so there is no bearing surface for the ${side} journal to turn in`);
        }
      }
      // the footing: this boss has to touch a drawn solid that presents its top face there
      const stands = others.filter((s) => Math.abs(s.a1 - b.a0) < EPS
        && Math.min(s.x1, b.x1) - Math.max(s.x0, b.x0) > 1e-3
        && Math.min(s.o1, b.o1) - Math.max(s.o0, b.o0) > 1e-3);
      assert.ok(stands.length,
        `${b.name} (x ${b.x0.toFixed(4)}..${b.x1.toFixed(4)} along ${b.a0.toFixed(4)}..${b.a1.toFixed(4)} out ${b.o0.toFixed(4)}..${b.o1.toFixed(4)}) stands on nothing: no drawn head solid of bank ${bank} presents a top face at ${b.a0.toFixed(4)} under its footprint, so the shaft iron hangs in the air`);
    }
  }
  assert.ok(measured === pairs.L.length + pairs.R.length,
    `this law measured ${measured} boss(es) of the ${pairs.L.length + pairs.R.length} journal pairs the layout publishes, so it is not gating the casting it names`);
});

test(`${LAW}: both rocker shaft bores come out of every boss they pass as bored tunnels, and no boss holds iron inside its own bore`, async () => {
  const L = await layoutOf();
  const iron = SPEC.variants.ohv.rocker;
  const group = headsFor('ohv');
  const pairs = journalPairs(L, iron);
  let measured = 0;
  for (const bank of banks) {
    for (const b of headSolidsOf(group, bank).filter((s) => BOSS(bank).test(s.name))) {
      measured += 1;
      for (const side of valves) {
        const row = L.sides[side];
        const r = L.shaftBoreR;
        const onBore = b.verts.filter((p) => Math.abs(Math.hypot(p.along - row.along, p.out - row.pivotOut) - r) <= 1e-2);
        // A bore is inspected as a circle: each mouth of the tunnel has to present the whole
        // circumference, so the gate counts the angular positions the drawn wall carries at the
        // two x faces instead of a raw vertex tally (a coarse 8-segment bore still draws ~90
        // vertices per face, tmp/nc-8mc.py nc7 measured).
        const mouth = (faceX) => {
          const at = new Set();
          for (const p of onBore)
            if (Math.abs(p.x - faceX) <= 1e-2)
              at.add(Math.round(Math.atan2(p.out - row.pivotOut, p.along - row.along) * 1e2));
          return at;
        };
        const inMouth = mouth(b.x0), outMouth = mouth(b.x1);
        assert.ok(onBore.length >= 24,
          `${b.name} carries ${onBore.length} drawn vertices on a ${r} cm circle about the ${side} shaft line (along ${row.along.toFixed(4)} out ${row.pivotOut.toFixed(4)}): the boss shows no machined bore at the published line, so there is nothing the shaft is line-bored into`);
        assert.ok(inMouth.size >= 12 && outMouth.size >= 12,
          `${b.name} shows ${inMouth.size} angular positions on the ${side} bore's inboard mouth at x ${b.x0.toFixed(4)} and ${outMouth.size} on its outboard mouth at x ${b.x1.toFixed(4)}: under 12 around a circle this is a slot or a blind pocket, not the full-circumference tunnel a line-boring bar machines along the crank axis`);
        const bushing = b.verts.filter((p) => Math.hypot(p.along - row.along, p.out - row.pivotOut) < r - 1e-4);
        assert.equal(bushing.length, 0,
          `${bushing.length} drawn vertices of ${b.name} stand inside its own ${side} bore of radius ${r}: iron inside a machined bore is a bushing cast integral with its housing, not a bearing the shaft turns in`);
      }
    }
  }
  assert.equal(measured, pairs.L.length + pairs.R.length,
    `this law bored-checks ${measured} solid(s) while ohvRockerLayout() publishes ${pairs.L.length} journal pairs for bank L and ${pairs.R.length} for bank R: a law that reads no bored boss accepts a head whose shafts have no bore at all`);
});

test(`${LAW}: the boss iron keeps the published cast wall between a shaft bore and the valvetrain it guides past`, async () => {
  const L = await layoutOf();
  const iron = SPEC.variants.ohv.rocker;
  const group = headsFor('ohv');
  const pairs = journalPairs(L, iron);
  // Superseded by slice 8M-d (issue #69): this law used to read the whole valvetrain, which
  // was right while nothing stood in a shaft bore. The turned shaft IS the bearing each bore
  // carries, so the shell measures the train the boot guides PAST and skips the shaft family;
  // the clearance the shaft keeps to its own bore is gated by the journal clause below it.
  const vt = engineTriangles(mats(), { variant: 'ohv', units: ['valvetrain'], skip: SHAFTFAM });
  assert.ok(vt.stats.tris > 1000,
    `the valvetrain this law measures against drew only ${vt.stats.tris} triangles for the ohv build, so the clearance check is measuring an empty tree`);
  const who = new Set();
  let measured = 0;
  for (const bank of banks) {
    for (const s of headSolidsOf(group, bank).filter((x) => BOSS(bank).test(x.name))) {
      const bb = new THREE.Box3().setFromObject(s.mesh);
      const r = boxTriangleWorst(vt, [bb.min.x, bb.max.x, bb.min.y, bb.max.y, bb.min.z, bb.max.z], { pad: 3.0 });
      measured += 1;
      who.add(r.who);
      assert.ok(r.worst >= iron.castWall,
        `${r.who} stands ${r.worst.toFixed(4)} cm from ${s.name}, inside the ${iron.castWall} cm SPEC.variants.ohv.rocker.castWall this casting owes every moving part it houses (tmp/v8-69-boss.out measured the closest drawn part of the whole engine to be a valve spring at 1.9954 cm): the boot is cast onto the train it is machined around`);
    }
  }
  const reached = [...who].filter((n) => /^(pushrod-|spring-|lifter-|valve-|rocker-)/.test(String(n)));
  assert.ok(measured === pairs.L.length + pairs.R.length && reached.length,
    `this law read ${measured} boss(es) of the ${pairs.L.length + pairs.R.length} journal pairs ohvRockerLayout() publishes, and the nearest part it named was ${[...who].join(', ')}: it has to measure every boss against drawn valvetrain iron, or it gates nothing`);
});

// ---- slice 8M-d (issue #69): the shafts that turn in the boots slice 8M-c cast -------------
//
// Written RED first for this clause: tmp/v8-8md-layout-red.out (output-sha256
// de8f956cd33bd5ff415f2a6b65c45dca1278d83f937122145f616d4ca7783a50, exit=1 tests=10 pass=9
// fail=1) read "ohvRockerLayout() publishes no shaft(s)". The law then failed on all four
// drawn clauses too - tmp/v8-8md-shafts-red3.out (output-sha256
// 382d3ac9294de24e60793c04afc48a529d70396e9e579f1896048c1d54783c6f, exit=1 tests=15 pass=11
// fail=4) - before src/render/valvetrain.js drew anything.
// The sizing this slice draws is measured, not chosen:
//   tmp/8md-shaft4.mjs -> tmp/v8-8md-shaft4.out (output-sha256
//   f85e5e247404f812fb7460e7d00247887e7f3e0ce9b8d52945a0a40edc335c49) reads shaftR 0.4500 +
//   shaftClear 0.0300 = 0.4800 = ohvRockerLayout().shaftBoreR, and 11232 / 11160 / 11169 /
//   11151 drawn head vertices stand on that 0.4800 circle in the four shaft bands with a
//   running gap of exactly 0.0300 cm to a machined 0.4500 shaft - the published stack IS the
//   bearing interface. Lining the same bore with a shell at the published cam stack
//   (SPEC.cam.bearing.shellWall 0.2600 + oilFilm 0.0400) would leave a 0.1800 cm journal,
//   39.06 times less stiff, so there is no bushing here.
//   Each line carries 5 journals at 11.0000 cm spacing, a land 0.9000 wide (2 x
//   supportHalfWidth) and a free span of 10.1000, and a one-piece shaft would run 44.9000 cm.

test(`${LAW}: ohvRockerLayout() publishes the four rocker shafts the boots it casts are bored for`, async () => {
  const L = await layoutOf();
  const iron = SPEC.variants.ohv.rocker;
  assert.ok(Array.isArray(L.shafts) && L.shafts.length === banks.length * valves.length,
    `ohvRockerLayout() publishes ${Array.isArray(L.shafts) ? L.shafts.length : 'no'} shaft(s). It derives both shaft LINES and every support station, and slice 8M-c cast a bearing boot for each journal pair, so the solid that turns in those bores - its band along x, its journal stations and its section - has to come from the same layout or a build can draw a shaft of any length beside the bores it is bored into`);
  for (const bank of banks) {
    for (const side of valves) {
      const row = L.sides[side];
      const journals = row.supports.filter((s) => s.bank === bank).map((s) => s.x).sort((a, b) => a - b);
      const shaft = L.shafts.find((s) => s.bank === bank && s.valve === side);
      assert.ok(shaft, `ohvRockerLayout() publishes no shaft for bank ${bank} ${side}, which is one of the ${banks.length * valves.length} lines this variant's head bores`);
      assert.ok(Math.abs(shaft.r - iron.shaftR) < EPS,
        `the ${bank} ${side} shaft is published with r ${shaft.r}: SPEC.variants.ohv.rocker.shaftR is ${iron.shaftR}, and tmp/v8-8md-shaft4.out measured the drawn bore face standing exactly ${L.shaftBoreR} off the line, so the machined shaft is that radius less the ${iron.shaftClear} cm running clearance`)
      assert.ok(Math.abs(shaft.boreR - L.shaftBoreR) < EPS,
        `the ${bank} ${side} shaft's bore is published as ${shaft.boreR} while ohvRockerLayout().shaftBoreR is ${L.shaftBoreR}: the shaft and the bore it turns in would be machined against two different numbers`);
      assert.ok(shaft.boreR > shaft.r + EPS,
        `the ${bank} ${side} shaft's bore ${shaft.boreR} is not larger than its ${shaft.r} cm body: a bore equal to the shaft is a bushing, and a shell at the published cam stack in this bore would leave a 0.1800 cm journal - 39.06 times less stiff than the turned shaft (tmp/v8-8md-shaft4.out)`);
      assert.deepEqual(shaft.journals, journals,
        `the ${bank} ${side} shaft carries journals at [${shaft.journals?.join(', ')}] while ohvRockerLayout() places its ${journals.length} supports for this bank at [${journals.join(', ')}]: a journal must stand where the head cast a bearing land`);
      assert.equal(shaft.journals.length, row.supports.filter((s) => s.bank === bank).length,
        `the ${bank} ${side} shaft carries ${shaft.journals.length} journals against ${row.supports.filter((s) => s.bank === bank).length} supports: every support of this line needs a journal to turn in`);
      const spans = shaft.journals.slice(1).map((x, i) => x - shaft.journals[i]);
      assert.ok(spans.every((s) => s > 2 * iron.supportHalfWidth + EPS),
        `the ${bank} ${side} shaft's journals are ${Math.min(...spans).toFixed(4)} cm apart at their closest, under the ${2 * iron.supportHalfWidth} cm two bearing lands need: the lands would be machined on top of each other and there would be no free span for the oil film`);
      assert.ok(Math.abs(shaft.x0 - (shaft.journals[0] - iron.supportHalfWidth)) < EPS
        && Math.abs(shaft.x1 - (shaft.journals.at(-1) + iron.supportHalfWidth)) < EPS,
        `the ${bank} ${side} shaft spans x ${shaft.x0?.toFixed(4)}..${shaft.x1?.toFixed(4)}, not the outermost bearing lands ${shaft.journals ? (shaft.journals[0] - iron.supportHalfWidth).toFixed(4) : '?'}..${shaft.journals ? (shaft.journals.at(-1) + iron.supportHalfWidth).toFixed(4) : '?'}: a shaft ending short of a land leaves that land's bore empty, and a shaft standing past it sticks out of the last bore into the cover volume for no bearing gain`);
      assert.ok(Math.abs((shaft.x1 - shaft.x0) - (shaft.journals.at(-1) - shaft.journals[0] + 2 * iron.supportHalfWidth)) < EPS,
        `the ${bank} ${side} shaft is ${shaft.x1 && shaft.x0 ? (shaft.x1 - shaft.x0).toFixed(4) : '?'} cm long, not the ${((shaft.journals.at(-1) - shaft.journals[0] + 2 * iron.supportHalfWidth)).toFixed(4)} cm its own journal band implies`);
      assert.ok(shaft.oilR > 0 && shaft.oilR < shaft.r - iron.castWall + EPS,
        `the ${bank} ${side} shaft's internal oil way is published with r ${shaft.oilR}: SPEC.oil.feedDrillR is ${SPEC.oil.feedDrillR} and tmp/v8-8md-shaft4.out measured that a way of that radius leaves ${iron.shaftR - SPEC.oil.feedDrillR} cm of shaft wall, which has to stay past the published ${iron.castWall} cm cast wall contract`);
    }
  }
  // A drawn part the inspection menu cannot name is uninspectable: src/ui/viewControls.js
  // drops a member src/engine/view.js partLabel() returns unchanged (slice 8L-a, issue #46,
  // which added the pushrod family for exactly this reason).
  for (const s of L.shafts) {
    for (const name of [`shaft-${s.bank}-${s.valve}`, `shaft-${s.bank}-${s.valve}-oil`]) {
      assert.notEqual(partLabel(name), name,
        `partLabel() answers "${name}" with its own name, so src/ui/viewControls.js keeps it off the PART INSPECTION menu: slice 8M-d draws the ${s.valve} rocker shaft of the ${s.bank} bank and its internal feeding as engine hardware a reader has to be able to select`);
    }
  }
  const byLine = new Map(L.shafts.map((s) => [`${s.bank}-${s.valve}`, s]));
  assert.equal(byLine.size, banks.length * valves.length,
    `ohvRockerLayout() publishes ${byLine.size} distinct bank/side shaft lines of the ${banks.length * valves.length} it bores: two shafts on one line would turn in the same bore`);
});

// The four shafts themselves: what those ten bores are machined FOR. The targeted RED for
// these clauses is tmp/v8-8md-shafts-red3.out, recorded with the laws in the tree and no shaft
// drawn; it reads "the ohv valvetrain draws 0 rocker shaft solid(s) []", "shaft-L-intake shows
// 0 vertices over 0 angular positions in its journal land x -21.9550..-21.0550" and "the ohv
// valvetrain draws 0 rocker-shaft oil way(s) []".
// The name is deliberately NOT "rocker-shaft-*": SPEC.variants.ohv.pendingHardware still
// names the family "rockers" owed, and test/ohv-cam.test.mjs refuses any drawn valvetrain name
// containing "rocker" while that row is open, test/ohv-valve.test.mjs counts drawn rockers
// against it and test/screenshots.mjs census does the same. The shaft is the bearing the rockers
// will ride, not one of them.
const SHAFTFAM = /^shaft-[LR]-(intake|exhaust)/;
const SHAFT = /^shaft-[LR]-(intake|exhaust)$/;

/** Every drawn ohv-valvetrain mesh's vertices, in the bank frame its name implies. */
async function ohvTrain(bank, match) {
  const mod = await import('../src/render/valvetrain.js');
  const built = mod.createValvetrain(mats(), 'ohv');
  built.group.updateMatrixWorld(true);
  const out = [];
  const hit = (n) => (match instanceof RegExp ? match.test(n) : match(n));
  built.group.traverse((o) => {
    if (!o.isMesh || !hit(String(o.name))) return;
    o.updateWorldMatrix(true, false);
    const g = o.geometry.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < g.count; i++) {
      const w = v.fromBufferAttribute(g, i).applyMatrix4(o.matrixWorld);
      out.push({ name: String(o.name), mesh: o, ...local(bank, w) });
    }
  });
  return out;
}

/** Angular positions a set of vertices covers around one shaft line (the read
 *  slice 8M-c's bore-mouth clause introduced: a raw vertex tally accepts a coarse
 *  8-segment circle, an angular census does not). */
function ringAt(list, shaft, r, tol = 1e-2, band = null) {
  const at = new Set();
  let n = 0;
  for (const p of list) {
    if (band && (p.x < band[0] - 1e-4 || p.x > band[1] + 1e-4)) continue;
    const d = Math.hypot(p.along - shaft.along, p.out - shaft.pivotOut);
    if (Math.abs(d - r) > tol) continue;
    n++;
    at.add(Math.round(Math.atan2(p.out - shaft.pivotOut, p.along - shaft.along) * 1e2));
  }
  return { n, angles: at.size };
}

test(`${LAW}: the OHV valvetrain draws one rocker shaft per line the head bores, standing on the published band`, async () => {
  const L = await layoutOf();
  const iron = SPEC.variants.ohv.rocker;
  const train = new Map();
  for (const bank of banks) train.set(bank, await ohvTrain(bank, SHAFT));
  const names = new Set(banks.flatMap((b) => train.get(b)).map((p) => p.name));
  assert.equal(names.size, banks.length * valves.length,
    `the ohv valvetrain draws ${names.size} rocker shaft solid(s) [${[...names].join(', ')}]; ohvRockerLayout() publishes ${banks.length * valves.length} bored shaft lines and slice 8M-c machined a bearing boot with both bores at every one of the ${journalPairs(L, iron).L.length + journalPairs(L, iron).R.length} journal pairs, so a head whose bores hold no shaft is a head with 10 empty holes`);
  let measured = 0;
  for (const s of L.shafts) {
    const list = train.get(s.bank).filter((p) => p.name === `shaft-${s.bank}-${s.valve}`);
    assert.ok(list.length, `shaft-${s.bank}-${s.valve} is not drawn: ohvRockerLayout() publishes this line with ${s.journals.length} journals and the head bores it at ${s.boreR}`);
    measured += 1;
    const xs = list.map((p) => p.x);
    assert.ok(Math.abs(Math.min(...xs) - s.x0) < EPS && Math.abs(Math.max(...xs) - s.x1) < EPS,
      `shaft-${s.bank}-${s.valve} spans x ${Math.min(...xs).toFixed(4)}..${Math.max(...xs).toFixed(4)}, not the published band ${s.x0.toFixed(4)}..${s.x1.toFixed(4)} (journals at ${s.journals[0].toFixed(4)}..${s.journals.at(-1).toFixed(4)} plus the ${iron.supportHalfWidth} cm land each side): the shaft does not cover the bores it is line-bored into`);
    const onShaft = ringAt(list, s, iron.shaftR);
    assert.ok(onShaft.n >= 24 && onShaft.angles >= 12,
      `shaft-${s.bank}-${s.valve} carries ${onShaft.n} vertices over ${onShaft.angles} angular positions on a ${iron.shaftR} cm circle about its line (along ${s.along.toFixed(4)} out ${s.pivotOut.toFixed(4)}): it is not a turned journal, and a journal that is not a full circle cannot run in a ${s.boreR} cm line bore`);
    const offLine = list.filter((p) => Math.hypot(p.along - s.along, p.out - s.pivotOut) > iron.shaftR + 1e-2);
    assert.equal(offLine.length, 0,
      `${offLine.length} vertices of shaft-${s.bank}-${s.valve} stand past its ${iron.shaftR} cm turned radius off the line: the solid is wider than the ${s.boreR} cm bore it is machined into, which is interpenetration of the bearing iron it turns in`);
  }
  assert.equal(measured, banks.length * valves.length,
    `this law gated ${measured} of the ${banks.length * valves.length} published shaft lines, so it is not gating the shafts the layout names`);
});

test(`${LAW}: every drawn rocker shaft turns in its bores at the published running clearance, journal by journal`, async () => {
  const L = await layoutOf();
  const iron = SPEC.variants.ohv.rocker;
  const heads = headsFor('ohv');
  const train = new Map();
  for (const bank of banks) train.set(bank, await ohvTrain(bank, SHAFT));
  let measured = 0, contacts = 0;
  const who = new Set();
  for (const s of L.shafts) {
    const shaft = train.get(s.bank).filter((p) => p.name === `shaft-${s.bank}-${s.valve}`);
    const solids = headSolidsOf(heads, s.bank);
    const ironV = solids.flatMap((b) => b.verts);
    const band = [s.x0 - 1e-4, s.x1 + 1e-4];
    const inBand = ironV.filter((p) => p.x >= s.x0 - 1e-4 && p.x <= s.x1 + 1e-4);
    const onBore = inBand.filter((p) => Math.abs(Math.hypot(p.along - s.along, p.out - s.pivotOut) - s.boreR) <= 1e-2);
    const boreRing = ringAt(inBand, s, s.boreR);
    assert.ok(onBore.length >= 24 && boreRing.angles >= 12,
      `the head iron of bank ${s.bank} carries ${onBore.length} vertices over ${boreRing.angles} angular positions on the ${s.boreR} cm ${s.valve} bore in the shaft's own band x ${s.x0.toFixed(4)}..${s.x1.toFixed(4)}: the shaft runs against machined iron that is not a bore circle, so this is not a line-bored bearing`);
    // The journal lands the layout publishes: the shaft has to fill each one, and the
    // shaft's own circle has to be sampled at least as finely as the bore it rides.
    for (const jx of s.journals) {
      const jb = [jx - iron.supportHalfWidth, jx + iron.supportHalfWidth];
      const onLand = ringAt(shaft, s, iron.shaftR, 1e-2, jb);
      const boreLand = ringAt(inBand, s, s.boreR, 1e-2, jb);
      measured += 1;
      who.add(`${s.bank}-${s.valve}@${jx.toFixed(2)}`);
      contacts += 1;
      const lx = shaft.filter((p) => p.x >= jb[0] - 1e-4 && p.x <= jb[1] + 1e-4);
      assert.ok(onLand.n >= 16 && onLand.angles >= 12,
        `shaft-${s.bank}-${s.valve} shows ${onLand.n} vertices over ${onLand.angles} angular positions in its journal land x ${jb[0].toFixed(4)}..${jb[1].toFixed(4)} (the ${iron.supportHalfWidth} cm land ohvRockerLayout() places at x ${jx.toFixed(4)}): the land this head cast a bore at is not carried by a turned journal`);
      assert.ok(boreLand.n >= 16 && boreLand.angles >= 12,
        `the ${s.boreR} cm ${s.valve} bore of bank ${s.bank} shows ${boreLand.n} vertices over ${boreLand.angles} angular positions at the journal land x ${jb[0].toFixed(4)}..${jb[1].toFixed(4)}: the bore the shaft turns in is not machined where the support stands`);
      assert.ok(onLand.angles >= boreLand.angles,
        `shaft-${s.bank}-${s.valve} is turned at ${onLand.angles} angular positions against a bore bored at ${boreLand.angles} in the same land: an unmatched pair reads a running clearance the machined faces do not have (slice 8C-1 measured 0.0065 cm of a 0.0400 cm film eaten that way between a 40-facet journal and a 48-facet bore)`);
      const gap = s.boreR - iron.shaftR;
      assert.ok(Math.abs(gap - iron.shaftClear) < EPS,
        `the ${s.bank} ${s.valve} journal pair leaves ${gap.toFixed(4)} cm between the machined shaft (r ${iron.shaftR}) and its bore (r ${s.boreR}), not SPEC.variants.ohv.rocker.shaftClear ${iron.shaftClear}: tmp/v8-8md-shaft4.out measured the drawn bore face at exactly ${s.boreR} in all four bands, which is the published stack and the bearing's whole oil film`);
    }
    // And the wall: iron that is NOT the bore face has to stand clear of the turned body.
    let nearest = { d: Infinity, name: 'none' };
    for (const p of inBand) {
      const d = Math.hypot(p.along - s.along, p.out - s.pivotOut);
      if (Math.abs(d - s.boreR) <= 1e-2) continue; // the machined bore wall itself
      if (d < nearest.d) nearest = { d, name: p.name };
    }
    assert.ok(nearest.d >= iron.shaftR + iron.shaftClear - EPS,
      `${nearest.name} stands ${nearest.d.toFixed(4)} cm from the ${s.bank} ${s.valve} shaft line inside the shaft's own band, inside the ${iron.shaftR} cm body plus the ${iron.shaftClear} cm running clearance: head iron inside the bore envelope is casting the shaft has to turn through`);
  }
  assert.ok(measured === L.shafts.reduce((n, s) => n + s.journals.length, 0) && who.size >= measured,
    `this law measured ${measured} journal contacts against ${L.shafts.reduce((n, s) => n + s.journals.length, 0)} published journals, so it is not gating the bearings it names`);
});

test(`${LAW}: a drawn rocker shaft slides into its bores along the crank axis through a corridor no drawn part occupies`, async () => {
  const L = await layoutOf();
  const iron = SPEC.variants.ohv.rocker;
  const heads = headsFor('ohv');
  // One-piece shafts are inserted along x, which is the only axis its bores share:
  // tmp/8md-shaft4.mjs -> tmp/v8-8md-shaft4.out read NONE for every drawn solid inside
  // the 0.4500 envelope of each line over x -40..40, at the bore radius and at the
  // machined shaft radius. This law is that measurement turned into a gate.
  const SLIDE = [-40, 40];
  const ironV = banks.flatMap((b) => headSolidsOf(heads, b).flatMap((x) => x.verts));
  const ownTrain = new Map(banks.map((b) => [b, null]));
  for (const bank of banks) ownTrain.set(bank, await ohvTrain(bank, (n) => !SHAFTFAM.test(n)));
  for (const s of L.shafts) {
    const train = ownTrain.get(s.bank);
    const blockedIron = ironV.filter((p) => p.x >= SLIDE[0] && p.x <= SLIDE[1]
      && Math.hypot(p.along - s.along, p.out - s.pivotOut) <= iron.shaftR);
    assert.equal(blockedIron.length, 0,
      `${blockedIron.length} drawn head vertices (first: ${blockedIron[0]?.name}) stand inside the ${iron.shaftR} cm swept envelope of the ${s.bank} ${s.valve} shaft line between x ${SLIDE[0]} and ${SLIDE[1]}: a one-piece ${s.valve} shaft is inserted along x, because its ${s.journals.length} bores are only collinear along the crank axis, so iron inside that corridor is a shaft that cannot be assembled`);
    const blockedTrain = train.filter((p) => p.x >= SLIDE[0] && p.x <= SLIDE[1]
      && Math.hypot(p.along - s.along, p.out - s.pivotOut) <= s.boreR);
    assert.equal(blockedTrain.length, 0,
      `${blockedTrain.length} drawn valvetrain vertices (first: ${blockedTrain[0]?.name}) stand inside the ${s.boreR} cm bore envelope of the ${s.bank} ${s.valve} line over the whole insertion path: the part it names is in the way of a shaft that has to travel ${s.x1.toFixed(4)} cm past its last journal on its way in`);
  }
});

test(`${LAW}: every drawn rocker shaft carries the published internal oil way and opens it at each of its journals`, async () => {
  const L = await layoutOf();
  const iron = SPEC.variants.ohv.rocker;
  const oilR = SPEC.oil.feedDrillR;
  const AZ = (SPEC.cam.bearing.oilAz.cradle[0] + SPEC.cam.bearing.oilAz.cradle[1]) / 2; // psi 0 crown-ward, 180 deck-ward
  const ways = new Map();
  for (const bank of banks) ways.set(bank, await ohvTrain(bank, (n) => new RegExp(`^shaft-${bank}-(intake|exhaust)-oil$`).test(n)));
  const names = new Set(banks.flatMap((b) => ways.get(b)).map((p) => p.name));
  assert.equal(names.size, banks.length * valves.length,
    `the ohv valvetrain draws ${names.size} rocker-shaft oil way(s) [${[...names].join(', ')}]; ohvRockerLayout() publishes an oilR ${oilR} (= SPEC.oil.feedDrillR) inside every one of the ${banks.length * valves.length} shafts, and GATES row A1-G4 asks every bearing for a visible oil hole on a connected path - a shaft with no internal feeding is a dry bearing`);
  let outlets = 0;
  for (const s of L.shafts) {
    const way = ways.get(s.bank).filter((p) => p.name === `shaft-${s.bank}-${s.valve}-oil`);
    assert.ok(way.length, `shaft-${s.bank}-${s.valve}-oil is not drawn for the published oilR ${oilR} way of this line`);
    const at = (r) => ringAt(way, s, r, 1e-2);
    assert.ok(at(oilR).n >= 24 && at(oilR).angles >= 12,
      `shaft-${s.bank}-${s.valve}-oil shows ${at(oilR).n} vertices over ${at(oilR).angles} angular positions on a ${oilR} cm circle about its line: the published internal feeding is not a bored way along the shaft`);
    const xs = way.map((p) => p.x);
    assert.ok(Math.min(...xs) <= s.x0 + 1e-3 && Math.max(...xs) >= s.x1 - 1e-3,
      `shaft-${s.bank}-${s.valve}-oil runs x ${Math.min(...xs).toFixed(4)}..${Math.max(...xs).toFixed(4)}, not to the shaft ends ${s.x0.toFixed(4)}..${s.x1.toFixed(4)}: a way that stops inside the body has no mouth for the oil to enter, i.e. a pocket, not a drilling`);
    const outer = way.filter((p) => Math.hypot(p.along - s.along, p.out - s.pivotOut) > iron.shaftR - 1e-2);
    for (const jx of s.journals) {
      const jb = [jx - iron.supportHalfWidth, jx + iron.supportHalfWidth];
      const here = outer.filter((p) => p.x >= jb[0] - 1e-4 && p.x <= jb[1] + 1e-4);
      outlets += 1;
      assert.ok(here.length >= 8,
        `shaft-${s.bank}-${s.valve}-oil reaches the shaft surface ${here.length} times in the journal land x ${jb[0].toFixed(4)}..${jb[1].toFixed(4)}: the internal way never opens at this journal, so the bearing the head cast at x ${jx.toFixed(4)} gets no oil`);
      // SPEC.cam.bearing.oilBandDeg is the half-width of the published radial band measured
      // to the drilling's AXIS; the rim of a SPEC.oil.feedDrillR hole on a 0.4500 journal
      // spans atan2(0.1000, 0.4500) = 12.53 deg of its own on each side of that axis.
      const RIM = Math.atan2(oilR, iron.shaftR) * 180 / Math.PI;
      for (const p of here) {
        const psi = Math.atan2(p.out - s.pivotOut, p.along - s.along) * 180 / Math.PI;
        const raw = (((psi - AZ) % 360) + 360) % 360; // a signed angle is not a JS modulo
        const delta = Math.abs(raw > 180 ? raw - 360 : raw);
        assert.ok(delta <= SPEC.cam.bearing.oilBandDeg + RIM + EPS,
          `a shaft-${s.bank}-${s.valve}-oil outlet stands at psi ${psi.toFixed(2)} deg (psi 0 crown-ward, 180 deck-ward, the SPEC.cam.bearing.oilAz convention), ${delta.toFixed(2)} deg off the ${AZ} deg deck-ward supply side the published SPEC.cam.bearing.oilAz.cradle [${SPEC.cam.bearing.oilAz.cradle.join(', ')}] drills its radial band at, past its own ${RIM.toFixed(2)} deg of rim: the feeding would open on the wrong half of the journal`);
      }
    }
    for (const p of way) {
      const d = Math.hypot(p.along - s.along, p.out - s.pivotOut);
      assert.ok(d <= s.boreR + EPS,
        `a vertex of shaft-${s.bank}-${s.valve}-oil stands ${d.toFixed(4)} cm off the line, past the ${s.boreR} cm bore its journal turns in: the drilling is drilled in its own shaft, and an outlet that reaches past the bore wall is drilled into the bearing iron instead of opening at the journal`);
    }
  }
  assert.ok(outlets === L.shafts.reduce((n, s) => n + s.journals.length, 0),
    `this law found oil at ${outlets} journal(s) of the ${L.shafts.reduce((n, s) => n + s.journals.length, 0)} the layout publishes, so it is not gating every bearing it names`);
});

test(`${LAW}: no drawn part other than its bores stands inside a rocker shaft's bearing envelope`, async () => {
  const L = await layoutOf();
  const iron = SPEC.variants.ohv.rocker;
  const vt = engineTriangles(mats(), { variant: 'ohv', units: ['block', 'cranktrain', 'oil', 'coolant'] });
  assert.ok(vt.stats.tris > 5000,
    `the castings this law measures the shafts against drew only ${vt.stats.tris} triangles for the ohv build, so the clearance check is measuring an empty tree`);
  let measured = 0;
  const who = new Set();
  const trainOf = new Map();
  for (const bank of banks) trainOf.set(bank, await ohvTrain(bank, (n) => !SHAFTFAM.test(n)));
  for (const s of L.shafts) {
    const train = trainOf.get(s.bank);
    const hits = new Map();
    for (const p of train) {
      if (p.x < s.x0 - 1e-4 || p.x > s.x1 + 1e-4) continue;
      const d = Math.hypot(p.along - s.along, p.out - s.pivotOut);
      if (d > s.boreR || Math.abs(d - s.boreR) <= 1e-2) continue; // the machined bore face itself
      hits.set(p.name, (hits.get(p.name) ?? 0) + 1);
    }
    assert.equal(hits.size, 0,
      `${[...hits.keys()].join(', ')} stand inside the ${s.boreR} cm bearing envelope of the ${s.bank} ${s.valve} rocker shaft in its own band x ${s.x0.toFixed(4)}..${s.x1.toFixed(4)}: the train the shaft carries is travelling through the bearing it turns in`);
    const parts = new Set(train.map((p) => p.name));
    assert.ok([...parts].some((n) => /^(pushrod-|spring-|lifter-|valve-|cam-)/.test(n)) && parts.size >= 20,
      `this law read only ${parts.size} valvetrain solids around the ${s.bank} ${s.valve} shaft, so the envelope check is measuring almost nothing`);
    // The turned surface is probed directly, not its axis-aligned box: a box corner
    // stands r*sqrt(2) = 0.6360 cm off the line, so probing box faces measures gaps
    // at points the machined shaft does not have (the first run of this law read
    // "liner-cyl7 at 0.0005 cm" from a probe sitting 0.19 cm outside the journal).
    const up = new THREE.Vector3().fromArray(bankUp(s.bank));
    const out = new THREE.Vector3().fromArray(bankOut(s.bank));
    const centre = up.clone().multiplyScalar(s.along).addScaledVector(out, s.pivotOut);
    const nX = Math.max(2, Math.round((s.x1 - s.x0) / 2.5));
    let r = { d: Infinity, who: 'nothing drawn' };
    for (let i = 0; i <= nX; i++) {
      const x = s.x0 + ((s.x1 - s.x0) * i) / nX;
      for (const psi of [0, 45, 90, 135, 180, 225, 270, 315]) {
        const w = centre.clone().setX(x)
          .addScaledVector(up, Math.cos(psi * DEG) * iron.shaftR)
          .addScaledVector(out, Math.sin(psi * DEG) * iron.shaftR);
        const q = triDistance(vt, [w.x, w.y, w.z]);
        if (q.d < r.d) r = { ...q, at: [x, psi] };
      }
    }
    measured += 1;
    who.add(r.who);
    assert.ok(r.d >= iron.castWall - EPS,
      `${r.who} stands ${r.d.toFixed(4)} cm from a probed point on the ${s.bank} ${s.valve} shaft's turned surface (x ${r.at[0].toFixed(4)}, psi ${r.at[1]} deg), inside the ${iron.castWall} cm SPEC.variants.ohv.rocker.castWall this engine owes any moving part it houses: the block, the crank or a drilled way is where the shaft has to turn. tmp/8md-clear.mjs -> tmp/v8-8md-clear.out measured the whole turned surface of all four lines against this same triangle shell: the closest drawn part of the block, crank, oil or coolant network is a coolant port at 6.3013 cm`);
  }
  assert.ok(measured === banks.length * valves.length && who.size,
    `this law measured ${measured} shafts of ${banks.length * valves.length} against the drawn castings, nearest parts named: ${[...who].join(', ')}`);
});
