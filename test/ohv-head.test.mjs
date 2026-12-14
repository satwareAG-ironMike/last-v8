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
// intake shaft out 2.5724, exhaust out 6.5917, shaft planes along 32.2013 + the 2.0000
// stagger). Those planes read 0.0500 lower before issue #74, because iron.pad is the air
// above the shaft's own surface: the 0.4500 journal put the exhaust row at 32.1513, the
// 0.5000 one puts it at 32.2013 (tmp/v8-74-geom.out).
import test from 'node:test';
import assert from 'assert/strict';
import * as THREE from 'three';
import { readFileSync, readdirSync } from 'node:fs';
import { SPEC, valveSide, bankUp, bankOut } from '../src/engine/spec.js';
import { valveSeatPoint, valveAxisDir, camLiftCm } from '../src/engine/timing.js';
import { createHeads } from '../src/render/heads.js';
import { partLabel } from '../src/engine/view.js';
import { engineTriangles, boxTriangleWorst, triDistance, triDistanceNear } from './support/engine-triangles.mjs';
import { ohvLift, ohvPublishedLiftCm } from '../src/engine/ohv.js';
import { plugStack, stackSegmentAt } from './support/plug-stack.mjs';
import { rockerLine, restTip, dot3 } from './support/ohv-lever.mjs';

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
// The lever law itself lives in test/support/ohv-lever.mjs beside the runs that decided it
// (issue #77 option B): tmp/8me-pivot.mjs -> tmp/v8-8me-pivot.out measured the line the out
// projection published as intake 7.8391 / 5.0643 = 1.5479 and exhaust 1.5304 / 1.0451 = 1.4644
// against the published 1.5, and tmp/8me-solve.mjs -> tmp/v8-8me-solve.out solved the line
// whose in-plane perpendicular arms to the valve axis and the lifter bore axis ARE the ratio.
// Both test files measure against that one helper rather than each typing the form.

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
    `the OHV head draws ${covers} DOHC cam covers. Slice 8N bolts one rocker cover per bank onto this casting's crown instead (src/render/heads.js rockerCover, test/ohv-covers.test.mjs); a cover bolted over an empty cam boss is neither.`);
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
    const floor = law[side].tipAlongMax + iron.pad + iron.shaftR;
    const plane = floor + (side === 'intake' ? L.stagger : 0);
    // Superseded here by slice 8M-e (issue #16, the decision posted on issue #77): "the layout
    // puts the shaft at out ... while the published lever (ratio R, lifter out, tip out) puts it
    // at (R*lifterOut + tipOut)/(R+1)". That line is exact in the out projection only; measured
    // against the axes the lever really presses (tmp/v8-8me-pivot.out) it carries 1.5479 intake
    // and 1.4644 exhaust, so the ratio this variant publishes is now solved for directly.
    for (const bank of banks) {
      const want = rockerLine(side, plane, lifterOut, bank);
      assert.ok(Math.abs(row.pivotOut - want.pivotOut) < EPS,
        `${side} ${bank}: the layout puts the shaft at out ${row.pivotOut?.toFixed(4)} while the closed form of the lever this variant publishes (ratio ${R}, lifter bore axis out ${lifterOut.toFixed(4)}, valve axis crossing out ${law[side].tipOut.toFixed(4)} at the plane along ${plane.toFixed(4)}) solves to ${want.pivotOut.toFixed(4)}: rockerLine() above names the runs that decided it`);
      const arms = want.armValve / want.armPushrod;
      assert.ok(Math.abs(arms - R) < 1e-9,
        `${side} ${bank}: the lever line at out ${want.pivotOut.toFixed(4)} carries ${want.armValve.toFixed(4)} cm to its valve axis and ${want.armPushrod.toFixed(4)} cm to its lifter bore axis, a lever of ${arms.toFixed(4)}, not the published ${R}`);
      assert.ok(Math.abs((row.armValve ?? NaN) - want.armValve) < EPS && Math.abs((row.armPushrod ?? NaN) - want.armPushrod) < EPS,
        `${side}: ohvRockerLayout() publishes arms ${row.armValve}/${row.armPushrod} for this row; the line its own shaft stands on carries ${want.armValve.toFixed(4)}/${want.armPushrod.toFixed(4)}, and src/engine/timing.js camLiftCm grinds the lobe off that arm, so a row that does not publish it is a row the grind cannot derive from`);
    }
    assert.ok(Math.abs(row.along - plane) < EPS,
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
// with room = ohvRockerLayout().shaftBoreR + SPEC.variants.ohv.rocker.castWall = 0.8300 at
// the 0.5300 bore issue #74 publishes (0.7800 at the 0.4800 bore before it).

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
  // be machined with the boot room - shaftBoreR + castWall, 0.8300 cm at the issue #74 section
  // - of iron around its own bore, so the room a shaft line is owed
  // is now owed to it by the iron OUTSIDE the bearing iron: a vertex may stand inside the
  // room only where a boss carries that bore, inside the band the layout derives. The
  // boundary itself is unchanged and still measured, tmp/v8-69-boss.out having read no drawn
  // head vertex inside the room as published then (0.7800, closest 0.8040 to the exhaust line).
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
  // by the published cast wall. Slice 8M-e (issue #16) supersedes this file's earlier
  // reading that "the fore/aft walls keep castingTopA": the outermost rocker-shaft boots of
  // each bank stand wholly inside those walls' x and out footprint, so they are cast on them,
  // and tmp/8me-chimney.mjs measured 660 vertices of shaft-boss-L-1 sinking into chimney-L-aft
  // under a wall crowned at castingTopA 31.3713 while the boot sole stands at machinedTopA
  // (30.7513 as that run measured it, 30.8013 at issue #74's 0.5000 journal - tmp/v8-74-geom.out).
  // The fore/aft walls are machined to the same crown the hubs and soles stand on.
  const P = SPEC.variants.ohv.pushrod;
  const galleryFloor = E.topA + M.exNeckR + P.bandClr;
  const planeOf = (name) => (name === 'mid1' || name === 'mid2' ? galleryFloor : L.machinedTopA);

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
            `${variant} chimney-${bank}-${name} tops out at along ${b.a1.toFixed(4)}, not at the plane this position is machined to (${plane.toFixed(4)} = SPEC.variants.ohv.exhaust.topA ${E.topA} + SPEC.manifold.exNeckR ${M.exNeckR} + SPEC.variants.ohv.pushrod.bandClr ${P.bandClr} for the centre webs that carry the gallery, ohvRockerLayout().machinedTopA ${L.machinedTopA.toFixed(4)} for the fore/aft walls the outermost shaft boots are cast on)`);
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
      assert.ok(Math.abs(G.a0 - galleryFloor) < EPS && Math.abs(G.a1 - L.machinedTopA) < EPS,
        `pushrod-gallery-${bank} spans along ${G.a0.toFixed(4)}..${G.a1.toFixed(4)}, not the guided band the layout derives: ${galleryFloor.toFixed(4)} (the bored neck's crown plus SPEC.variants.ohv.pushrod.bandClr ${P.bandClr}) to ohvRockerLayout().machinedTopA ${L.machinedTopA.toFixed(4)}. Superseded here by slice 8M-e (issue #16): this clause used to hold the crown at ohvRockerLayout().castingTopA ${L.castingTopA.toFixed(4)}, the ceiling a shaft bore and its wall need; tmp/8me-pad.mjs -> tmp/v8-8me-pad.out (output-sha256 1285b252a3469a990ae913dc2260bec3760f11c2732d25439f44fa51f80b9f90) measured the exhaust follower arm passing over that crown with only 0.2596 cm (left bank) / 0.2851 cm (right bank) of air, inside the ${SPEC.variants.ohv.rocker.castWall} cm cast wall - which the drawn-arm law gates directly`);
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
      assert.ok(Math.abs(b.a0 - L.machinedTopA) < EPS,
        `${b.name} stands from along ${b.a0.toFixed(4)}, not from ohvRockerLayout().machinedTopA ${L.machinedTopA.toFixed(4)} - the one crown this head machines its pushrod guide hubs and its shaft boots to, which the gallery above presents at the same plane. Superseded here by slice 8M-e (issue #16): this clause held the sole at ohvRockerLayout().castingTopA ${L.castingTopA.toFixed(4)}, the face tmp/v8-69-boss.out measured at all ten journal pairs and 7.4713 cm above the 23.9000 piston TDC limit, until tmp/v8-8me-pad.out (output-sha256 1285b252a3469a990ae913dc2260bec3760f11c2732d25439f44fa51f80b9f90) measured the exhaust follower arm 0.2596 cm (left bank) / 0.2851 cm (right bank) against it; the sole now stands ${L.machinedTopA.toFixed(4)} - ${(L.machinedTopA - 23.9).toFixed(4)} cm above that limit. Iron rooted anywhere lower is a deck leg: tmp/v8-69-boss.out reads this boot's inboard corner at out ${b.o0.toFixed(4)} 3.9902 cm from the nearest bore axis against SPEC.block.boreRadius ${SPEC.block.boreRadius}, while issue #69 measured the same corner lowered to the chimney base face ${SPEC.block.deckA.toFixed(2)} + SPEC.head.gasketT ${H.gasketT} inside the bore circle by 1.1098 cm`);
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
  // Slice 8M-e (issue #16) adds the rocker family to the same skip for the same reason: a
  // rocker hub is a bore riding the shaft, so it stands in the boot's bore envelope by design.
  const vt = engineTriangles(mats(), { variant: 'ohv', units: ['valvetrain'], skip: BOREBORNE });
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
//   bearing interface. Issue #74 raised the journal to 0.5000, so that identity now reads
//   0.5000 + 0.0300 = 0.5300 (tmp/v8-74-geom.out); the clauses below take the circle from the
//   layout, which is why raising the section re-gates the census instead of breaking it.
//   Lining the same bore with a shell at the published cam stack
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
// The name is deliberately NOT "rocker-shaft-*": the valvetrain census laws count every drawn
// name containing "rocker" as a member of the rocker family (test/ohv-valve.test.mjs and
// test/valvetrain.test.mjs match /^rocker(?!-cover)/, test/ohv-cam.test.mjs refuses the word
// outright while a rocker family is owed, test/screenshots.mjs census does the same). The shaft
// is the bearing the rockers ride, not one of them.
const SHAFTFAM = /^shaft-[LR]-(intake|exhaust)/;
const SHAFT = /^shaft-[LR]-(intake|exhaust)$/;
// Slice 8M-e (issue #16): the 16 rockers. A rocker hub is a bore that rides the shaft, so its
// vertices stand inside the shaft's bearing envelope BY DESIGN - the shaft goes into the head's
// line bore before a rocker can go onto the shaft, which is why the slide-corridor and
// bearing-envelope laws below read the train the shaft guides PAST and skip this family. What
// the rockers owe the iron is gated by the slice's own laws at the end of this file, which
// measure every drawn lever against the drawn head iron and the drawn plugs.
const ROCKFAM = /^rocker-cyl\d+-(intake|exhaust)$/;
// BOREBORNE is the exclusion set a triangle shell is built with (engineTriangles' `skip`
// refuses the names it returns true for); PASTTHEBORES is the same set read the other way for
// ohvTrain(), whose second argument is the names it KEEPS.
const BOREBORNE = (n) => SHAFTFAM.test(n) || ROCKFAM.test(n);
const PASTTHEBORES = (n) => !BOREBORNE(n);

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
  for (const bank of banks) ownTrain.set(bank, await ohvTrain(bank, PASTTHEBORES));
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

// ---- issue #74: the published section against the clearance it rides in ----------------
//
// The bearing's own contract: SPEC.variants.ohv.rocker.shaftClear is the whole oil film
// the turned journal runs on, so a shaft that bows by more than that presses itself into
// the line bore it is machined into. Written RED first against the published r 0.4500:
// tmp/v8-74-red.out refuses the end bay at 0.03447 cm = 1.15 x the 0.0300 cm clearance.
//
// What the issue filed (0.0501 cm = 1.67 x) is the ISOLATED-SPAN bound. The shaft slice
// 8M-d drew is one piece over five lands, so the build's model is a continuous beam, and
// tmp/74-shaft.mjs -> tmp/v8-74-measure.out (output-sha256
// 0bef07fd5c35a356322c55ac793b217cf0b5130a7e871330a1b8aa689ebf9597) measured both on this
// tree at r 0.4500 (I 0.03213 cm4 bored for the SPEC.oil.feedDrillR 0.1000 way):
//   isolated span 11.0000, central 122.2278 kgf   0.05024 cm = 1.67 x clearance
//   continuous, every bay at peak                 0.02601 cm = 0.87 x  (end bay)
//   continuous, one bay at peak, rest at seat     0.03370 cm = 1.12 x  (end bay)
//   continuous, the published cam cycle           0.03447 cm = 1.15 x  (end bay)
// Continuity buys a factor 1.45 and the bearing still closes, so the issue's conclusion
// stands on a better number. tmp/74-beam.mjs -> tmp/v8-74-beam.out (output-sha256
// 0fc1832ff3f4e38443de3812ea1dbfad9cedbcc2e011979aa518560c71c8941f) cross-checked the two
// solvers this law uses - the force method in src/engine/stiffness.js and the Hermite
// stiffness solve in test/support/shaft-beam.mjs - at 1.1e-10 relative across the whole
// 4x4 flexibility matrix, off-centre loads included.
//
// The measurement picks the SECTION, not the span. Shortening the outboard span would
// stand a new bearing boot between the existing journal pairs, and ohvCoverLayout()
// publishes crown land only on the fore/aft bulkhead crowns (x 20.3000..28.2500, out
// -7.6500..7.6500) and on the 0.3000 cm pushrod-gallery spine (x -16.5250..19.8250, out
// 8.1868..8.4868) - tmp/74-geom.mjs -> tmp/v8-74-geom.out (output-sha256
// 47a81d1d817fec9ad03ad41bc2fe358cc66f210eff605389fed770592ccaccb1); the ray-cast that
// named those owners is tmp/v8-8n-crown2.out, recorded on the slice 8N row of GATES.md.
// Between one pair of lands and the next there is no iron to stand a boot on, which is
// issue #80's missing sealing land. The floor of the section is measured too: the gate
// below flips between r 0.4658 (1.0004 x, refuses) and r 0.4660 (0.9987 x, holds), so the
// published section is the next whole-millimetre turned bar above it - r 0.5000, a
// 1.0000 cm shaft, which reads 0.02259 cm = 0.75 x the clearance on the same cycle.

test(`${LAW}: the published rocker shaft holds its own running clearance at every rocker bay`, async () => {
  const L = await layoutOf();
  const iron = SPEC.variants.ohv.rocker;
  const mod = await import('../src/engine/stiffness.js');
  assert.equal(typeof mod.rockerShaftDeflection, 'function',
    'src/engine/stiffness.js publishes no rockerShaftDeflection(): the deflection of the rocker shaft under the spring load its rocker pivots with is derived nowhere, so nothing in this tree holds the published section against the clearance that section runs in');
  const def = mod.rockerShaftDeflection('ohv');

  // (1) The load chain, re-derived here from SPEC alone, is the chain issue #74 filed.
  const R = SPEC.variants.ohv.rockerRatio;
  const k = (mod.SPRING_G * (2 * SPEC.valves.springWireRadius) ** 4)
    / (8 * (2 * SPEC.valves.springRadius) ** 3 * (SPEC.valves.springCoils - 2));
  const seat = k * (SPEC.valves.springFreeLength - (H.stemToTip - H.retainerGap - H.guideLength));
  const peak = (seat + k * SPEC.valves.maxLift) * (1 + R);
  for (const [name, got, want] of [
    ['spring rate k', def.load.k, k], ['seat load', def.load.seatLoad, seat],
    ['open load at maxLift', def.load.openLoad, seat + k * SPEC.valves.maxLift],
    ['pivot press at maxLift', def.load.pivotPeak, peak],
  ])
    assert.ok(Math.abs(got - want) < 1e-9,
      `src/engine/stiffness.js publishes ${name} ${got.toFixed(4)} where this law re-derives ${want.toFixed(4)} from SPEC.valves and SPEC.variants.ohv.rockerRatio ${R}: the deflection contract is measuring a different spring than the one this head draws`);
  for (const [name, got, want] of [
    ['spring rate k', def.load.k, 37.6085], ['seat load', def.load.seatLoad, 7.5217],
    ['open load', def.load.openLoad, 48.8911], ['pivot press at maxLift', def.load.pivotPeak, 122.2278],
  ])
    assert.ok(Math.abs(got - want) < 5e-4,
      `${name} reads ${got.toFixed(4)} here while the load chain this issue re-measured off the drawn spring reads ${want} (tmp/v8-74-measure.out, the same four the slice 8M-d row of GATES.md records through tmp/v8-8md-shaft4.out): something in the spring geometry or the lever ratio moved under this issue`);

  // (2) The contract measures the DRAWN bearing: the lands, the loaded stations, and the
  // turned circle the render actually drew.
  const drawn = new Map();
  for (const bank of banks) drawn.set(bank, await ohvTrain(bank, SHAFT));
  let bays = 0;
  for (const line of def.lines) {
    const s = L.shafts.find((x) => x.bank === line.bank && x.valve === line.valve);
    assert.ok(s, `the deflection contract publishes a ${line.bank} ${line.valve} line ohvRockerLayout() does not bore`);
    assert.deepEqual(line.journals, s.journals,
      `the deflection contract bends the ${line.bank} ${line.valve} shaft over lands [${line.journals.join(', ')}] while the head bores it at [${s.journals.join(', ')}]: the span the deflection is measured across is not the span this casting machined`);
    const rockers = L.sides[line.valve].rockers.filter((r) => r.bank === line.bank).map((r) => r.x).sort((a, b) => a - b);
    assert.deepEqual(line.rockers.map((r) => +r.x.toFixed(9)), rockers.map((x) => +x.toFixed(9)),
      `the deflection contract loads the ${line.bank} ${line.valve} line at x [${line.rockers.map((r) => r.x.toFixed(4)).join(', ')}] while the layout stands its ${rockers.length} rockers of that line at [${rockers.map((x) => x.toFixed(4)).join(', ')}]: a bay the contract does not load is a bay nothing gates`);
    const ring = ringAt(drawn.get(line.bank).filter((p) => p.name === `shaft-${line.bank}-${line.valve}`), s, iron.shaftR);
    assert.ok(ring.n >= 24 && ring.angles >= 12,
      `the drawn shaft-${line.bank}-${line.valve} carries ${ring.n} vertices over ${ring.angles} angular positions on the published ${iron.shaftR} cm circle the contract bends: the deflection is being gated against a section the tree does not draw`);
    const I = (Math.PI * (iron.shaftR ** 4 - s.oilR ** 4)) / 4;
    assert.ok(Math.abs(line.I - I) < 1e-12,
      `the contract bends the ${line.bank} ${line.valve} shaft with I ${line.I.toFixed(5)} cm4; the published ${iron.shaftR} cm journal bored for its ${s.oilR} cm oil way is I ${I.toFixed(5)} cm4: one of the two is not this bearing's section`);
    assert.ok(Math.abs(line.EI - def.material.E * I) < 1e-9,
      `the contract's EI ${line.EI.toFixed(3)} is not the published section times its own E ${def.material.E}: the beam is not prismatic`);
    bays += line.bays.length;
  }
  assert.equal(bays, L.shafts.reduce((n, s) => n + L.sides[s.valve].rockers.filter((r) => r.bank === s.bank).length, 0),
    `this law gated ${bays} rocker bays across the ${def.lines.length} shaft lines, which is not every bay of every line the layout bores, so nothing here gates the droop it names`);

  // (3) An independent solve: the Hermite stiffness matrix of test/support/shaft-beam.mjs
  // re-solves each bay under the very load vector the contract says produced it.
  const { shaftBeamDeflection } = await import('./support/shaft-beam.mjs');
  for (const line of def.lines) {
    const xs = line.bays.map((b) => b.x);
    for (const b of line.bays) {
      assert.equal(b.loads.length, xs.length,
        `the ${line.bank} ${line.valve} bay at x ${b.x.toFixed(4)} publishes ${b.loads.length} pivot loads for a line of ${xs.length} rockers`);
      const d = shaftBeamDeflection({ supports: line.journals, points: xs, loads: b.loads, EI: line.EI });
      const at = d[xs.indexOf(b.x)];
      assert.ok(Math.abs(at - b.cm) <= Math.max(1e-9, Math.abs(b.cm) * 1e-6),
        `the ${line.bank} ${line.valve} bay at x ${b.x.toFixed(4)} reads ${b.cm.toFixed(5)} cm in src/engine/stiffness.js and ${at.toFixed(5)} cm in the independent Hermite solve under the same loads: one of the two beam models is wrong, so no deflection in this file can be trusted`);
    }
    // The isolated-span closed form the issue filed has to be what the contract publishes.
    const iso = (def.load.pivotPeak * line.spanCm ** 3) / (48 * line.EI);
    assert.ok(Math.abs(iso - line.isolatedBoundCm) < 1e-12,
      `the contract publishes an isolated-span bound of ${line.isolatedBoundCm.toFixed(5)} cm for the ${line.bank} ${line.valve} line; P L^3 / 48 EI with the published ${def.load.pivotPeak.toFixed(4)} kgf on the ${line.spanCm.toFixed(4)} cm longest span is ${iso.toFixed(5)} cm`);
    assert.ok(Math.abs(line.cycleWorstCm) < line.isolatedBoundCm,
      `the ${line.bank} ${line.valve} line's cycle worst deflection ${line.cycleWorstCm.toFixed(5)} cm is not under its isolated-span bound ${line.isolatedBoundCm.toFixed(5)} cm: a beam continuous over ${line.journals.length} lands cannot sag past a single span at the same load, so the solver is wrong`);
  }

  // (4) The gate: no bay of any line bows past the film it rides on.
  for (const line of def.lines) {
    for (const b of line.bays) {
      assert.ok(Math.abs(b.cm) < line.clearance,
        `the ${line.bank} ${line.valve} rocker shaft's bay at x ${b.x.toFixed(4)} (the lever of cyl ${b.cyl}) bows ${Math.abs(b.cm).toFixed(5)} cm at crank ${b.crankDeg.toFixed(2)} deg, where that rocker presses its pivot with ${(b.loads[line.rockers.findIndex((r) => r.x === b.x)] ?? 0).toFixed(2)} kgf: ${b.ratio.toFixed(2)} times the ${line.clearance.toFixed(4)} cm SPEC.variants.ohv.rocker.shaftClear the ${line.r.toFixed(4)} cm journal runs in, so the shaft bows more than the oil film it rides on and the bearing closes. tmp/v8-74-measure.out measured this build as the five-land continuous beam it is and bisected r 0.4658 as the section that holds this cycle worst on the clearance; the 0.05024 cm = 1.67 x isolated-span bound issue #74 filed is the pessimistic limit of the same numbers.`);
    }
  }
  assert.ok(Math.abs(def.worst.cm) <= Math.max(...def.lines.flatMap((l) => l.bays.map((b) => Math.abs(b.cm)))),
    `the contract's worst bay ${def.worst.cm.toFixed(5)} cm is past the worst bay this law found in its own per-bay rows, so the summary and the rows disagree`);
  console.log(`${LAW} stiffness: r ${iron.shaftR.toFixed(4)} bored I ${(Math.PI * (iron.shaftR ** 4 - SPEC.oil.feedDrillR ** 4) / 4).toFixed(5)} cm4; worst bay ${def.worst.bank} ${def.worst.valve} cyl ${def.worst.cyl} at x ${def.worst.x.toFixed(4)} bows ${def.worst.cm.toFixed(5)} cm = ${def.worst.ratio.toFixed(2)} x the ${iron.shaftClear} cm clearance at crank ${def.worst.crankDeg.toFixed(2)} deg (pivot loads ${def.worst.loads.map((x) => x.toFixed(1)).join('/')} kgf); isolated-span bound ${def.lines[0].isolatedBoundCm.toFixed(5)} cm = ${(def.lines[0].isolatedBoundCm / iron.shaftClear).toFixed(2)} x`);
});

// The head's own feed drillings are the one drawn oil member that has to reach a bearing it
// feeds, so they are measured on their own floor. A way that only passes by - the corridor's
// link, riser, gallery and band, the block, the crank, a coolant port - owes the shaft the
// published SPEC.variants.ohv.rocker.castWall of cast iron. A drilling that opens at a journal
// of this very line cannot: it discharges at the land's machined bore, which stands
// SPEC.variants.ohv.rocker.shaftClear off the turned surface. What gates it instead is the bore
// itself - nothing of its drawn wall may stand inside the bore it opens into, and its wall has
// to reach from that bore out to its own mouth rim (tmp/8od-mouth.mjs -> tmp/v8-8od-mouth.out
// measured every one of the 20 feeds of this corridor against the line it feeds).
const FEEDWAY = /^oil-feed-shaft-([LR])-(intake|exhaust)-([1-5])$/;

test(`${LAW}: no drawn part other than its bores stands inside a rocker shaft's bearing envelope, and every land is fed through its own bore wall`, async (t) => {
  const L = await layoutOf();
  const SF = SPEC.oil.shaftFeed;
  const iron = SPEC.variants.ohv.rocker;
  const vt = engineTriangles(mats(), { variant: 'ohv', units: ['block', 'cranktrain', 'oil', 'coolant'] });
  // the same shell with the head's feed drillings refused out of it: what the shaft is housed in
  const cast = engineTriangles(mats(), { variant: 'ohv', units: ['block', 'cranktrain', 'oil', 'coolant'], skip: (n) => FEEDWAY.test(n) });
  // and the feeds alone, which is what the mouth clause below reads a land's drilling from
  const ways = engineTriangles(mats(), { variant: 'ohv', units: ['oil'], skip: (n) => !FEEDWAY.test(n) });
  assert.ok(vt.stats.tris > 5000,
    `the castings this law measures the shafts against drew only ${vt.stats.tris} triangles for the ohv build, so the clearance check is measuring an empty tree`);
  assert.ok(ways.stats.meshes === L.shafts.reduce((n, s) => n + s.journals.length, 0),
    `the head drew ${ways.stats.meshes} shaft feed meshes for the ${L.shafts.reduce((n, s) => n + s.journals.length, 0)} bearing lands this layout publishes, so the mouth clause is measuring ${ways.stats.meshes} of them`);
  let measured = 0;
  const who = new Set();
  const mouths = [];
  const trainOf = new Map();
  for (const bank of banks) trainOf.set(bank, await ohvTrain(bank, PASTTHEBORES));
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
    // One probe pattern, two floors: `cast` is the housing the shaft has to turn in, `vt` is the
    // same shell with the head's own feed drillings left in it.
    const nearest = (shell) => {
      let best = { d: Infinity, who: 'nothing drawn' };
      for (let k = 0; k <= nX; k++) {
        const x = s.x0 + ((s.x1 - s.x0) * k) / nX;
        for (const psi of [0, 45, 90, 135, 180, 225, 270, 315]) {
          const w = centre.clone().setX(x)
            .addScaledVector(up, Math.cos(psi * DEG) * iron.shaftR)
            .addScaledVector(out, Math.sin(psi * DEG) * iron.shaftR);
          const q = triDistance(shell, [w.x, w.y, w.z]);
          if (q.d < best.d) best = { ...q, at: [x, psi] };
        }
      }
      return best;
    };
    const r = nearest(cast);
    measured += 1;
    who.add(r.who);
    assert.ok(r.d >= iron.castWall - EPS,
      `${r.who} stands ${r.d.toFixed(4)} cm from a probed point on the ${s.bank} ${s.valve} shaft's turned surface (x ${r.at[0].toFixed(4)}, psi ${r.at[1]} deg), inside the ${iron.castWall} cm SPEC.variants.ohv.rocker.castWall this engine owes every member that only passes the shaft: the block, the crank, a coolant port or an oil way of the corridor that feeds past it is where the shaft has to turn (tmp/8od-mouth.mjs -> tmp/v8-8od-mouth.out read the same four lines against the full shell with the feeds named).`);
    // Every land of this line: the drilling that feeds it, read from the drawn mesh. It has to
    // reach the land (its wall stands no further off the line than its own mouth rim) and it
    // has to stop at the land's machined bore (no part of its wall inside boreR of the line).
    const rim = Math.hypot(s.boreR + SF.standOffCm, SPEC.oil.feedDrillR); // the mouth rim of an
    // open-ended tube whose axis tip stands standOffCm past the bore wall
    for (const [i, jx] of s.journals.entries()) {
      const w = centre.clone().setX(jx);
      const q = triDistance(ways, [w.x, w.y, w.z]);
      const name = `oil-feed-shaft-${s.bank}-${s.valve}-${i + 1}`;
      assert.equal(q.who, name,
        `the nearest drawn shaft feed to the ${s.bank} ${s.valve} bearing land at x ${jx.toFixed(4)} is ${q.who} at ${q.d.toFixed(4)} cm, not the ${name} this layout's journal pair implies: this land is fed by a drilling that names some other bearing`);
      assert.ok(q.d >= s.boreR - EPS,
        `${name} has drawn wall ${q.d.toFixed(4)} cm off the ${s.bank} ${s.valve} shaft line at its own land x ${jx.toFixed(4)}: the ${s.boreR} cm shaft bore this head line-bores in its bosses (ohvRockerLayout().shaftBoreR) is the wall its drilling breaks into, and iron standing inside it is where the shaft has to turn`);
      assert.ok(q.d <= rim + EPS,
        `${name} stands ${q.d.toFixed(4)} cm off the ${s.bank} ${s.valve} shaft line at the land it feeds, past the ${rim.toFixed(4)} cm its ${SPEC.oil.feedDrillR} cm open drilling can reach with its axis tip at the published ${SF.standOffCm} cm stand off past the ${s.boreR} cm bore wall: the drilling never opens at the bearing it names`);
      mouths.push(q.d);
    }
    // The whole shell, feeds included: what comes nearest the machined surface of this line is
    // its own oil supply, and the floor it owes is the annulus the bearing runs on - the gap
    // from the turned surface to the bore wall, which is the published running clearance.
    const film = s.boreR - iron.shaftR;
    assert.ok(Math.abs(film - iron.shaftClear) <= EPS,
      `the ${s.bank} ${s.valve} line's ${s.boreR} cm bore around the ${iron.shaftR} cm turned surface leaves ${film.toFixed(4)} cm of film, not the published SPEC.variants.ohv.rocker.shaftClear ${iron.shaftClear} cm the bearing runs on`);
    const near = nearest(vt);
    assert.ok(near.d >= film - EPS,
      `${near.who} stands ${near.d.toFixed(4)} cm from a probed point on the ${s.bank} ${s.valve} shaft's turned surface (x ${near.at[0].toFixed(4)}, psi ${near.at[1]} deg), inside the ${film.toFixed(4)} cm annulus between the ${iron.shaftR} cm turned surface and the ${s.boreR} cm bore it turns in: SPEC.variants.ohv.rocker.shaftClear is the oil film this bearing runs on, and a drilling that feeds it discharges into that film at the bore wall - its wall may not stand in it`);
    who.add(near.who);
  }
  assert.ok(measured === banks.length * valves.length && who.size,
    `this law measured ${measured} shafts of ${banks.length * valves.length} against the drawn castings, nearest parts named: ${[...who].join(', ')}`);
  const lands = L.shafts.reduce((n, s) => n + s.journals.length, 0);
  assert.equal(mouths.length, lands,
    `this law read the mouth of ${mouths.length} bearing lands of the ${lands} this layout publishes, so it is not gating every land the corridor feeds`);
  t.diagnostic(`${LAW} envelope: ${measured} lines, nearest housing ${[...who].sort().join(', ')}; ${mouths.length} feed mouths standing ${Math.min(...mouths).toFixed(4)}..${Math.max(...mouths).toFixed(4)} cm off their shaft line, between the ${L.shafts[0].boreR} cm bore wall and the ${Math.hypot(L.shafts[0].boreR + SPEC.oil.shaftFeed.standOffCm, SPEC.oil.feedDrillR).toFixed(4)} cm mouth rim`);
});

// ---- slice 8M-e (issue #16): the 16 rockers riding the four shafts slice 8M-d turned --------
//
// Written RED first. The laws below measure a drawn lever against the iron and the plugs it has
// to live between, and they rest on these runs:
//   tmp/8me-elbow.mjs -> tmp/v8-8me-elbow.out - a straight valve arm from the line option B
//     solves crosses out 0 at along 32.18, 0.3310 cm (left bank) and 0.9761 cm (right bank) off
//     its own cylinder's plug axis, i.e. through the plug boot. Walking the arm around the plug
//     axis on a keep circle of 2.6500 cm and taking the SHORTER of the two tangent arcs leaves
//     1.2012 cm (left) and 1.2425 cm (right) of surface air against the drawn plug shell at rest
//     and 1.3201 / 1.3516 cm at full lift; the longer arc on the other side comes 0.7912 cm
//     against a shaft bearing boot instead. The exhaust arms never approach a plug: their
//     straight route's closest approach to the plug axis is 5.0241 cm.
//   tmp/8me-pad.mjs -> tmp/v8-8me-pad.out (output-sha256
//     1285b252a3469a990ae913dc2260bec3760f11c2732d25439f44fa51f80b9f90) - the hub x law puts the
//     pad 0.3300 cm fore of the hub on the left bank and 0.9900 cm aft on the right, the hub
//     outer radius is the bore plus the cast wall (shaftBoreR + castWall: 0.7800 cm at the
//     section measured then, 0.8300 at issue #74's), and the follower side at rest
//     leaves 1.5360 cm (intake) but only 0.2596 cm (exhaust) against the drawn pushrod gallery
//     iron: the exhaust pad stands inside the 0.30 cm SPEC.variants.ohv.rocker.castWall this
//     casting owes the parts it guides, which is why src/render/heads.js machines the gallery
//     crown down to the pad plane less that wall.

/** A point in the bank frame put back into the scene's coordinates. spec.js bankPoint()
 *  takes (bank, along, out, x) and returns plain fields; these laws rotate THREE vectors, so
 *  this helper takes the frame's own order and returns one. */
const worldOf = (bank, x, along, out) => new THREE.Vector3(x, 0, 0)
  .addScaledVector(new THREE.Vector3().fromArray(bankUp(bank)), along)
  .addScaledVector(new THREE.Vector3().fromArray(bankOut(bank)), out);

/** The published plug silhouette radius at a bank `along` - the ONE column in
 *  src/engine/plug.js that src/render/plugs.js builds its meshes from, read through
 *  test/support/plug-stack.mjs.
 *
 *  Superseded here by slice 8M-e (issue #16): this helper used to stack the bands itself from
 *  the wrong segment lengths - hex after SPEC.plug.hex.len (1.6 cm) instead of after the
 *  thread's 4.9, boot after hex + boot (4.1) instead of thread + hex (6.5), terminal after
 *  hex + 2 * boot (6.6) instead of thread + hex + boot (9.0) - all measured up from the seat
 *  plane while the stack they were indexing is measured from that plane the other way round.
 *  Read off the published stack the plug standing at the intake shaft plane 34.1513 is the
 *  boot at r 0.7000, not the thread's 0.7000 by luck and not the hex's 1.0500, and at the
 *  exhaust shaft plane 32.1513 it is the boot's 0.7000 where this table named the hex's
 *  1.0500. A rocker arm whose air is measured against a radius the drawn plug does not have
 *  at that height gates a plug the build never draws. */
const STACK = plugStack();
function plugRadiusAt(along) {
  return stackSegmentAt(STACK.segs, along);
}

/** A built mesh's axis in the bank frame it belongs to: for a turned solid the bounding box
 *  midpoints ARE the axis, and its bore is the radius it publishes in userData. */
function axisOf(group, name, bank) {
  let mesh = null;
  group.traverse((o) => { if (o.isMesh && String(o.name) === name) mesh = o; });
  assert.ok(mesh, `the drawn tree has no "${name}" to measure against`);
  mesh.updateWorldMatrix(true, false);
  // Slice 8M-e: the axis is read off the drawn vertices, not off a world bounding-box
  // corner. The corner of a solid whose axis is not world x - a pushrod standing on its own
  // bank's up direction - projects into the bank frame as a point that solid does not have:
  // measured off the box, pushrod-cyl1-intake ends at along 15.2677 instead of the 33.6013
  // its top end is drawn at, and a lever gated against that point measures a follower arm
  // more than 18 cm long.
  const g = mesh.geometry.attributes.position, v = new THREE.Vector3();
  const b = { x0: Infinity, x1: -Infinity, a0: Infinity, a1: -Infinity, o0: Infinity, o1: -Infinity };
  for (let i = 0; i < g.count; i++) {
    const q = local(bank, v.fromBufferAttribute(g, i).applyMatrix4(mesh.matrixWorld));
    b.x0 = Math.min(b.x0, q.x); b.x1 = Math.max(b.x1, q.x);
    b.a0 = Math.min(b.a0, q.along); b.a1 = Math.max(b.a1, q.along);
    b.o0 = Math.min(b.o0, q.out); b.o1 = Math.max(b.o1, q.out);
  }
  return {
    name, mesh, bank,
    along: (b.a0 + b.a1) / 2, out: (b.o0 + b.o1) / 2, x: (b.x0 + b.x1) / 2,
    a1: b.a1,
  };
}

/** The drawn pushrod's own top end at ZERO lift, in its bank frame. createValvetrain poses
 *  every pushrod along its bore axis by the lift its lobe gives it at crank 0, and that pose is
 *  a pure translation along the axis the mesh's own authored quaternion carries - so the solid
 *  at rest is the measured box moved back by exactly the lift src/engine/ohv.js publishes. A
 *  lever law that measures a follower arm against a pushed rod measures the arm 0.7333 cm long
 *  it is not. */
function restRodEnd(group, cyl, valve, bank) {
  let mesh = null;
  group.traverse((o) => { if (o.isMesh && String(o.name) === `pushrod-cyl${cyl.num}-${valve}`) mesh = o; });
  assert.ok(mesh, `the drawn tree has no pushrod-cyl${cyl.num}-${valve} to measure a follower arm against`);
  mesh.updateWorldMatrix(true, false);
  const lift = ohvLift(cyl, valve, 0);
  // buildOhvPushrods turns the solid's own Z onto this bore's bank up direction and poses it
  // along that same axis, so the axis to walk back along is the bank's up - not the solid's Y.
  const d = new THREE.Vector3().fromArray(bankUp(bank));
  const p = mesh.geometry.attributes.position, v = new THREE.Vector3();
  const b = { x0: Infinity, x1: -Infinity, a0: Infinity, a1: -Infinity, o0: Infinity, o1: -Infinity };
  for (let i = 0; i < p.count; i++) {
    const q = local(bank, v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).addScaledVector(d, -lift));
    b.x0 = Math.min(b.x0, q.x); b.x1 = Math.max(b.x1, q.x);
    b.a1 = Math.max(b.a1, q.along); b.a0 = Math.min(b.a0, q.along);
    b.o0 = Math.min(b.o0, q.out); b.o1 = Math.max(b.o1, q.out);
  }
  return {
    name: String(mesh.name), mesh, bank, lift,
    along: (b.a0 + b.a1) / 2, out: (b.o0 + b.o1) / 2, x: (b.x0 + b.x1) / 2, a1: b.a1,
  };
}

/** Every drawn rocker lever of one bank and one shaft line, in that bank's frame. */
function leversOf(group, bank, valve) {
  const out = new Map();
  group.traverse((o) => {
    if (!o.isMesh || !ROCKFAM.test(String(o.name))) return;
    const m = /rocker-cyl(\d+)-(intake|exhaust)/.exec(String(o.name));
    const cyl = SPEC.cylinders.find((c) => c.num === Number(m[1]));
    if (!cyl || cyl.bank !== bank || m[2] !== valve) return;
    // The lever solid AT REST. buildOhvRockers authors every lever vertex at the absolute rest
    // coordinates ohvRockerLayout publishes, and createValvetrain then poses the mesh for
    // animation - it calls update(0) at build, and at crank 0 several of this engine's 16 valves
    // are already open. tmp/v8-8me-tip.out measured what that does to a rest law: the drawn L
    // intake lever of cylinder 3 stands 0.4510 cm off its own valve tip with its crank-0 pose
    // applied and 0.0000 cm at rest, and only the cylinders whose lift is 0 at crank 0 read
    // 0.0000 either way. A law that gates where a lever is machined gates the authored solid;
    // the laws that gate the swing turn it themselves about the published shaft line.
    const p = o.geometry.attributes.position, v = new THREE.Vector3(), verts = [];
    for (let i = 0; i < p.count; i++) verts.push(local(bank, v.fromBufferAttribute(p, i)));
    out.set(String(o.name), { name: String(o.name), mesh: o, cyl, valve, verts });
  });
  return [...out.values()];
}

test(`${LAW}: the OHV valvetrain draws one rocker lever per valve and every hub is machined with a bore for the shaft it rides`, async () => {
  const K = SPEC.variants.ohv.rocker;
  const L = await layoutOf();
  assert.ok(K.plugAir > 0, 'SPEC.variants.ohv.rocker publishes no plugAir: the intake arm has to cross its own cylinder\'s plug, and without a published air there is nothing to hold it to');
  assert.ok(!SPEC.variants.ohv.pendingHardware.some((p) => /rocker/i.test(p.family)),
    'SPEC.variants.ohv.pendingHardware still names the rocker family while this law requires it drawn: test/ohv-valve.test.mjs counts that row against the drawn tree and a family cannot be both owed and drawn');
  const built = (await import('../src/render/valvetrain.js')).createValvetrain(mats(), 'ohv');
  built.group.updateMatrixWorld(true);
  const names = new Set();
  built.group.traverse((o) => { if (o.isMesh && ROCKFAM.test(String(o.name))) names.add(String(o.name)); });
  const owed = SPEC.cylinders.flatMap((c) => valves.map((v) => `rocker-cyl${c.num}-${v}`)).sort();
  assert.deepEqual([...names].sort(), owed,
    `the OHV valvetrain draws ${names.size} rocker meshes (${[...names].slice(0, 3).join(', ') || 'none'}); the build has ${owed.length} valves and every one of them needs its own lever on the shaft slice 8M-d turned`);
  const unlabelled = owed.filter((n) => !partLabel(n).startsWith('Rocker'));
  assert.equal(unlabelled.length, 0,
    `${unlabelled.length} of the ${owed.length} drawn rockers answer partLabel() with the name itself, which src/ui/viewControls.js reads as unlabelled and keeps off the PART INSPECTION menu`);

  const hubR = L.shaftBoreR + K.castWall;
  let checked = 0;
  const boreMeans = [];
  for (const s of L.shafts) {
    const axis = axisOf(built.group, `shaft-${s.bank}-${s.valve}`, s.bank);
    const levers = leversOf(built.group, s.bank, s.valve);
    const perBank = SPEC.cylinders.filter((c) => c.bank === s.bank).length;
    assert.equal(levers.length, perBank, `${s.bank} ${s.valve}: ${levers.length} levers ride the drawn shaft that carries ${perBank} of them`);
    for (const lv of levers) {
      const d = (p) => Math.hypot(p.along - axis.along, p.out - axis.out);
      // The hub is the annulus between its two faces, so the ring is read inside the hub's
      // own axial band: an arm leaves the hub across the same radii, and counting its
      // vertices as hub iron moves the ring's centroid off the journal it rides on.
      const halfW = lv.mesh.userData.hubHalfW;
      assert.ok(Number.isFinite(lv.mesh.userData.hubX) && Number.isFinite(halfW),
        `${lv.name}: the drawn lever publishes no hubX / hubHalfW, so the axial band this law isolates its hub annulus in is not the drawn part's own claim`);
      const inHub = lv.verts.filter((p) => Math.abs(p.x - lv.mesh.userData.hubX) <= halfW + 1e-3);
      const bore = inHub.filter((p) => Math.abs(d(p) - s.boreR) <= 1e-2);
      const outer = inHub.filter((p) => Math.abs(d(p) - hubR) <= 1e-2);
      const drawn = Math.max(...inHub.map((p) => p.x)) - Math.min(...inHub.map((p) => p.x));
      assert.ok(Math.abs(drawn - 2 * halfW) < EPS,
        `${lv.name}: its hub iron spans x ${drawn.toFixed(4)} cm, not the ${K.supportHalfWidth.toFixed(4)} cm SPEC.variants.ohv.rocker.supportHalfWidth bearing land on each side of the journal it rides (2 * ${K.supportHalfWidth} = ${(2 * K.supportHalfWidth).toFixed(4)}): a hub narrower than its land is supported by nothing`);
      assert.ok(bore.length >= 24 && outer.length >= 24,
        `${lv.name}: ${bore.length} vertices sit on a ${s.boreR.toFixed(4)} cm bore about the shaft line and ${outer.length} on a ${hubR.toFixed(4)} cm hub face (bore ${s.boreR.toFixed(4)} = the shaft's line bore, hub = that plus the ${K.castWall} cm SPEC.variants.ohv.rocker.castWall): a hub with no bore about its journal is a weld, not a bearing`);
      // Concentricity is read sector by sector against the line this row PUBLISHES. A whole-ring
      // mean is not the axis and never was: the arm iron that shares the hub's axial band drags
      // the mean off the journal it is cast around (measured with the arm-root stub in place,
      // rocker-cyl7-intake's 1205-vertex ring centroid sits at along 34.1406 out 2.4785 against
      // the published line at along 34.1513 out 2.4740, tmp/v8-8me-g11.out), and the drawn
      // shaft's own vertex mean is biased the other way by the oil legs bored in it (34.1546 out
      // 2.4707). What an eccentric bore cannot hide is its own radius varying by direction: a
      // bore machined off the published line stands closer to it in one sector and further in
      // the next. So every one of eight sectors about the published line has to carry iron at
      // the published bore radius, and those eight radii have to agree.
      const line = { along: s.along, out: s.pivotOut };
      const deep = new Map();
      for (const p of inHub) {
        const az = Math.atan2(p.out - line.out, p.along - line.along);
        const k = Math.floor((az + Math.PI) / (Math.PI / 4)) % 8;
        const rho = Math.hypot(p.along - line.along, p.out - line.out);
        const cur = deep.get(k);
        if (!cur || rho < cur.rho) deep.set(k, { rho });
      }
      assert.equal(deep.size, 8,
        `${lv.name}: its hub carries iron in only ${deep.size} of the eight sectors about the ${s.bank} ${s.valve} line at along ${line.along.toFixed(4)} out ${line.out.toFixed(4)}, so there is no round bore here to measure`);
      const radii = [...deep.values()].map((c) => c.rho);
      const spread = Math.max(...radii) - Math.min(...radii);
      assert.ok(spread < 1e-2,
        `${lv.name}: the iron of its hub comes ${Math.min(...radii).toFixed(4)} to ${Math.max(...radii).toFixed(4)} cm - a ${spread.toFixed(4)} cm spread - to the ${s.bank} ${s.valve} line it rides, sector by sector. A bore machined off that line is nearer in one direction than the next, and an eccentric bore binds the ${s.r.toFixed(4)} cm journal it turns in`);
      const mean = radii.reduce((n, r) => n + r, 0) / radii.length;
      assert.ok(Math.abs(mean - s.boreR) < 1e-2,
        `${lv.name}: its hub bore stands at a mean ${mean.toFixed(4)} cm about the published line, not the ${s.boreR.toFixed(4)} cm ohvRockerLayout() machines for the journal it rides (shaftR ${s.r} + SPEC.variants.ohv.rocker.shaftClear ${K.shaftClear})`);
      let inBore = 0;
      for (const p of lv.verts)
        if (Math.hypot(p.along - line.along, p.out - line.out) < s.boreR - 1e-2) inBore += 1;
      assert.equal(inBore, 0,
        `${lv.name}: ${inBore} vertices stand inside the ${s.boreR.toFixed(4)} cm bore the journal turns in - a lever whose bar crosses the bore is cast into its own bearing. ohvRockerLayout() trims every arm centreline to armRootR ${L.armRootR.toFixed(4)} cm = this ${s.boreR.toFixed(4)} cm bore plus the ${K.armHalfWidth.toFixed(4)} cm bar, because a bar starting on the bore circle would carry iron ${Math.abs(s.boreR - K.armHalfWidth).toFixed(4)} cm past the axis it rides; tmp/nc-8me.py control c2 publishes exactly that rootR and this file's hub law goes red on it (tmp/v8-8me-nc-c2.out output-sha256=bbf8cb76931c23bbe4591db95d38868cd17e63b08bd1cd3d7d996ddf6273fc76)`)
      boreMeans.push(`${lv.valve} ${lv.cyl.bank} ${mean.toFixed(4)}/${spread.toFixed(4)}`);
      checked += 1;
    }
  }
  assert.equal(checked, owed.length, `this law measured the hub of ${checked} levers of the ${owed.length} the build owes, so it is not gating the train it names`);
  console.log(`${LAW} hub: bore radius / sector spread ${boreMeans.join(', ')} against the published bore ${L.shaftBoreR.toFixed(4)} cm`);
});

test(`${LAW}: every drawn rocker lever reads the published lever ratio between the two followers its ends press`, async () => {
  const L = await layoutOf();
  const built = (await import('../src/render/valvetrain.js')).createValvetrain(mats(), 'ohv');
  built.group.updateMatrixWorld(true);
  let checked = 0;
  const printed = [];
  for (const s of L.shafts) {
    const axis = axisOf(built.group, `shaft-${s.bank}-${s.valve}`, s.bank);
    for (const lv of leversOf(built.group, s.bank, s.valve)) {
      const dir = valveAxisDir(lv.cyl, lv.valve);
      const seat = valveSeatPoint(lv.cyl, lv.valve);
      const dA = dot3(dir, bankUp(lv.cyl.bank)), dO = dot3(dir, bankOut(lv.cyl.bank));
      const armValve = Math.abs((axis.along - seat.along) * dO - (axis.out - seat.out) * dA);
      const rod = axisOf(built.group, `pushrod-cyl${lv.cyl.num}-${lv.valve}`, lv.cyl.bank);
      const armPushrod = Math.abs(rod.out - axis.out);
      const ratio = armValve / armPushrod;
      assert.ok(Math.abs(ratio - R) < 1e-4,
        `${lv.name}: its hub turns on the drawn ${lv.cyl.bank} ${lv.valve} shaft line at along ${axis.along.toFixed(4)} out ${axis.out.toFixed(4)}, which stands ${armValve.toFixed(4)} cm off cylinder ${lv.cyl.num}'s ${lv.valve} axis and ${armPushrod.toFixed(4)} cm off that cylinder's drawn pushrod axis - the lever measures ${ratio.toFixed(4)}, not the published SPEC.variants.ohv.rockerRatio ${R}`);
      assert.ok(Math.abs((lv.mesh.userData.armValve ?? NaN) - armValve) < 1e-3 && Math.abs((lv.mesh.userData.armPushrod ?? NaN) - armPushrod) < 1e-3,
        `${lv.name}: the drawn lever reports arms ${lv.mesh.userData.armValve}/${lv.mesh.userData.armPushrod} while measuring the tree reads ${armValve.toFixed(4)}/${armPushrod.toFixed(4)}; src/engine/timing.js camLiftCm grinds the lobe off those arms, so the row the layout publishes and the lever the renderer draws have to be the same pair`);
      printed.push(`${lv.valve} ${lv.cyl.bank} ${armValve.toFixed(4)}/${armPushrod.toFixed(4)}`);
      checked += 1;
    }
  }
  assert.equal(checked, SPEC.cylinders.length * valves.length,
    `this law measured ${checked} levers of the ${SPEC.cylinders.length * valves.length} the build owes, so it gates a fraction of the train it names`);
  console.log(`${LAW} lever: ${printed.join(', ')} - every drawn lever reads ${R}`);
});

test(`${LAW}: every drawn rocker stands on its own pushrod's top end and presses its own valve tip`, async () => {
  const K = SPEC.variants.ohv.rocker;
  const { ohvPushrods } = await import('../src/engine/layout.js');
  const built = (await import('../src/render/valvetrain.js')).createValvetrain(mats(), 'ohv');
  built.group.updateMatrixWorld(true);
  const levers = ['L', 'R'].flatMap((bank) => valves.flatMap((valve) => leversOf(built.group, bank, valve)));
  assert.equal(levers.length, SPEC.cylinders.length * valves.length,
    `this law read ${levers.length} drawn lever solids, expected ${SPEC.cylinders.length * valves.length}: the contact check is measuring a train it did not build`);
  // The 16 lever solids, read once and in WORLD coordinates. The two banks mirror each other
  // over the valley, so a bank-local comparison of a left-bank lever against a right-bank point
  // is a comparison of two different frames - measured here, and it reads rocker-cyl1-intake's
  // iron as lying 0.0000 cm on cylinder 2's intake tip, which it is not: cylinder 1 is the left
  // bank's station and cylinder 2 the right bank's, on opposite sides of the valley. World
  // coordinates are the one frame all 16 solids and both banks' follower points share. Read of
  // the REST solids: a crank-0 posed lever is already off the tip its own lift moved it to
  // (tmp/v8-8me-tip.out).
  const solids = levers.map((lv) => {
    const p = lv.mesh.geometry.attributes.position, v = new THREE.Vector3(), flat = [];
    for (let i = 0; i < p.count; i++) { const w = v.fromBufferAttribute(p, i); flat.push(w.x, w.y, w.z); }
    return { name: lv.name, flat };
  });
  const nearest = (q) => {
    let best = { d: Infinity, who: '' };
    for (const sol of solids) {
      const f = sol.flat;
      for (let i = 0; i < f.length; i += 3) {
        const d = Math.hypot(f[i] - q.x, f[i + 1] - q.y, f[i + 2] - q.z);
        if (d < best.d) best = { d, who: sol.name };
      }
    }
    return best;
  };
  const rods = ohvPushrods().rods;
  let worstTip = { d: Infinity, who: '' }, worstPad = { d: Infinity, who: '' }, checked = 0;
  for (const cyl of SPEC.cylinders) {
    for (const valve of valves) {
      const name = `rocker-cyl${cyl.num}-${valve}`;
      const tip = restTip(cyl, valve).tip;
      const q = nearest(tip);
      if (q.d < worstTip.d) { worstTip = { d: q.d, who: q.who }; }
      assert.ok(q.who === name && q.d <= 1e-2,
        `${name}: the closest drawn rocker iron to cylinder ${cyl.num}'s ${valve} tip is ${q.who} at ${q.d.toFixed(4)} cm - the lever that drives this valve has to end on its tip, and a tip nothing presses is a valve that never opens`);
      const rod = restRodEnd(built.group, cyl, valve, cyl.bank);
      const pub = rods.find((r) => r.cyl === cyl.num && r.valve === valve);
      assert.ok(Math.abs(rod.a1 - pub.to) < 1e-2,
        `${name}: the drawn ${cyl.bank} ${valve} pushrod of cylinder ${cyl.num} ends at along ${rod.a1.toFixed(4)} with its crank-0 lift of ${rod.lift.toFixed(4)} cm removed, while ohvPushrods() publishes that rod's top end at ${pub.to.toFixed(4)} - a pad gated onto the published plane while the drawn rod ends elsewhere stands on nothing`);
      const padAt = worldOf(cyl.bank, rod.x, rod.a1, rod.out); // the drawn pushrod's own top end
      const r = nearest(padAt);
      if (r.d < worstPad.d) { worstPad = { d: r.d, who: r.who }; }
      assert.ok(r.who === name && r.d <= 1e-2,
        `${name}: the closest drawn rocker iron to the top end of cylinder ${cyl.num}'s ${valve} pushrod is ${r.who} at ${r.d.toFixed(4)} cm - the pad that lifts this valve has to stand on that rod (SPEC.variants.ohv.rocker.pad ${K.pad} cm below its own shaft plane)`);
      checked += 1;
    }
  }
  assert.equal(checked, SPEC.cylinders.length * valves.length, `this law checked the contact of ${checked} levers of ${SPEC.cylinders.length * valves.length}`);
  console.log(`${LAW} contact: worst tip air ${worstTip.d.toFixed(4)} (${worstTip.who}), worst pad air ${worstPad.d.toFixed(4)} (${worstPad.who})`);
});

test(`${LAW}: no drawn rocker arm crosses a spark plug, and every lever keeps the published plug air`, async () => {
  const K = SPEC.variants.ohv.rocker;
  assert.ok(K.plugAir > 0, 'SPEC.variants.ohv.rocker publishes no plugAir: tmp/v8-8me-elbow.out measured that an intake valve arm straight from the shaft line crosses its own cylinder\'s plug axis at 0.3310 cm (left bank) and 0.9761 cm (right bank), so the arm has to route around the plug and the air it keeps has to be published, not remembered');
  const L = await layoutOf();
  const built = (await import('../src/render/valvetrain.js')).createValvetrain(mats(), 'ohv');
  built.group.updateMatrixWorld(true);
  // The floor is split by what the iron does. SPEC.variants.ohv.rocker.plugAir is the air a
  // TURNING arm owes a plug: it is what SPEC.variants.ohv.rocker.plugKeep is chosen to deliver
  // (tmp/8me-keep.mjs -> tmp/v8-8me-keep.out: at hex.r + armHalfWidth + plugAir = 2.6000 cm the
  // rest arm keeps 1.2731 cm but its own swing carries it to 0.8883 cm, so plugKeep 2.9000 is
  // published instead and delivers 1.1545 cm swept). Iron on the lever's bearing land is not
  // that iron: the hub bore has to stand on the journal and the arm's root bar is cast into it,
  // so its stand-off is a consequence of the published shaft line and hub wall and is measured
  // and published here, not asserted. tmp/v8-8me-elbow.out is the reason the arm routes at all
  // (a straight intake arm reaches 0.3310 cm left bank / 0.9761 cm right bank of its own
  // cylinder's plug axis), and its keep-circle margins were read at the superseded keep 2.65.
  let checked = 0;
  let worstArm = { air: Infinity, at: '', who: '' };
  let worstLand = { air: Infinity, at: '', who: '' };
  for (const s of L.shafts) {
    for (const lv of leversOf(built.group, s.bank, s.valve)) {
      const plugs = SPEC.cylinders.filter((c) => c.bank === s.bank);
      const halfW = lv.mesh.userData.hubHalfW;
      const hubX = lv.mesh.userData.hubX;
      assert.ok(Number.isFinite(hubX) && Number.isFinite(halfW),
        `${lv.name}: the drawn lever publishes no hubX / hubHalfW, so this law cannot tell the arm it sweeps from the bearing land it turns in`);
      for (const p of lv.verts) {
        const onLand = Math.abs(p.x - hubX) <= halfW;
        for (const c of plugs) {
          const axisX = SPEC.block.stations[c.station];
          const perp = Math.hypot(p.x - axisX, p.out);
          if (perp > 12) continue;
          const seg = plugRadiusAt(p.along);
          if (seg.r <= 0) continue;
          const air = perp - seg.r;
          const at = `${lv.name} at along ${p.along.toFixed(4)} out ${p.out.toFixed(4)} x ${p.x.toFixed(4)}`;
          const who = `plug-cyl${c.num}-${seg.name}`;
          if (onLand) { if (air < worstLand.air) worstLand = { air, at, who }; }
          else if (air < worstArm.air) worstArm = { air, at, who };
        }
      }
      checked += 1;
    }
  }
  assert.ok(worstArm.air >= K.plugAir,
    `${worstArm.at} stands ${worstArm.air.toFixed(4)} cm off ${worstArm.who}, inside the ${K.plugAir} cm SPEC.variants.ohv.rocker.plugAir this variant publishes for the arm it turns: the route is walked on SPEC.variants.ohv.rocker.plugKeep ${(SPEC.variants.ohv.rocker.plugKeep).toFixed(4)} cm precisely so that no arm of ${K.armHalfWidth.toFixed(4)} cm bar reaches that close to a plug`);
  assert.ok(worstLand.air >= 0,
    `${worstLand.at} stands ${worstLand.air.toFixed(4)} cm off ${worstLand.who}: iron on the lever's own bearing land is inside the plug's published silhouette. The hub has to stand on the ${L.shaftBoreR.toFixed(4)} cm bore and the arm's root bar is cast into that land, so the closest this train can get is a consequence of the published line and hub wall - but it is not allowed to touch`);
  assert.equal(checked, SPEC.cylinders.length * valves.length, `this law read ${checked} levers of ${SPEC.cylinders.length * valves.length}`);
  console.log(`${LAW} plug: worst swept-arm air ${worstArm.air.toFixed(4)} against ${worstArm.who} at ${worstArm.at} (floor ${K.plugAir}); worst bearing-land air ${worstLand.air.toFixed(4)} against ${worstLand.who} at ${worstLand.at} (floor: no contact)`);
});

test(`${LAW}: every drawn rocker turns the way its own valve opens, and its arms deliver the published ratio at the angles the cam drives`, async () => {
  const K = SPEC.variants.ohv.rocker;
  const L = await layoutOf();
  const built = (await import('../src/render/valvetrain.js')).createValvetrain(mats(), 'ohv');
  built.group.updateMatrixWorld(true);
  const camLift = camLiftCm('ohv');
  const { ohvPushrods } = await import('../src/engine/layout.js');
  const rods = ohvPushrods().rods;
  // The authored solid, not the posed one: createValvetrain calls update(0) at build and
  // several of this engine's 16 valves are already open at crank 0, so a posed pushrod's
  // top end stands wherever its cam happened to leave it. tmp/v8-8me-tip.out measured the
  // same effect on the lever (cyl 3's L intake lever stands 0.4510 cm off its own tip with
  // its crank-0 pose on, 0.0000 cm at rest). This law turns the lever itself, so it reads
  // authored vertices and the published follower top, and asserts the drawn solid presents
  // both. The shaft line is the published one for the same reason axisOf's centroid is not:
  // the shaft mesh's own oil legs bias its mean.
  let checked = 0;
  const full = [];
  for (const s of L.shafts) {
    const axis = axisOf(built.group, `shaft-${s.bank}-${s.valve}`, s.bank); // the shaft is not posed
    assert.ok(Math.abs(axis.along - s.along) < 0.02 && Math.abs(axis.out - s.pivotOut) < 0.02,
      `shaft-${s.bank}-${s.valve}: its drawn solid's mean stands at along ${axis.along.toFixed(4)} out ${axis.out.toFixed(4)}, ohvRockerLayout().shafts publishes along ${s.along.toFixed(4)} out ${s.pivotOut.toFixed(4)} - the row this law turns about is not the row that is drawn`);
    // The published line is the turn's axis: the drawn mean is biased by the shaft's own oil
    // legs, which is the same reason the hub law above gates its sectors about the published
    // row instead of this centroid.
    const pivot = worldOf(s.bank, axis.x, s.along, s.pivotOut);
    for (const lv of leversOf(built.group, s.bank, s.valve)) {
      const { tip: tip0, dir } = restTip(lv.cyl, lv.valve);
      const pubRod = rods.find((q) => q.cyl === lv.cyl.num && q.valve === s.valve);
      assert.ok(pubRod, `${lv.name}: ohvPushrods() owes no ${s.valve} follower for cylinder ${lv.cyl.num}, so its pushrod arm cannot be published`);
      const drawnRod = restRodEnd(built.group, lv.cyl, s.valve, s.bank); // at zero lift
      assert.ok(Math.abs(drawnRod.a1 - pubRod.to) < 0.01 && Math.abs(drawnRod.out - pubRod.out) < 0.01,
        `pushrod-cyl${lv.cyl.num}-${s.valve}: its drawn solid tops out at along ${drawnRod.a1.toFixed(4)} out ${drawnRod.out.toFixed(4)}, ohvPushrods() publishes its follower top at along ${pubRod.to.toFixed(4)} out ${pubRod.out.toFixed(4)} - the rocker would press a point the drawn follower does not have`);
      const armPushrod = Math.abs(drawnRod.out - axis.out);
      // The drive angle is the row's own: the cam travels the OHV camLiftCm at the published
      // pushrod arm, not at the biased centroid of the drawn shaft mesh.
      const mag = camLift / L.sides[s.valve].armPushrod;
      const rot = (sgn, frac) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), sgn * mag * frac);
      const moved = (p, sgn, frac) => new THREE.Vector3(p.x, p.y, p.z).sub(pivot).applyQuaternion(rot(sgn, frac)).add(pivot).sub(new THREE.Vector3(p.x, p.y, p.z));
      // Derived swing sign: the lever turns the way its own cam drives it, so its valve tip
      // travels down its own valve axis. No bank or row sign is typed here - both turns are
      // tried and the one that opens this valve is the one this engine's cam can produce.
      const sgn = dot3([moved(tip0, 1, 1).x, moved(tip0, 1, 1).y, moved(tip0, 1, 1).z], dir) < 0 ? 1 : -1;
      // The gate is split by what a rigid lever can promise. At small angles the arc a point
      // on the lever draws is parallel enough to the follower's axis that lift = arm * angle,
      // and the published ratio is exact. At a quarter, a half and the whole drive angle it is
      // not: the closed form of a turn about the shaft line (Rodrigues, x̂ along the line) is
      //   (x̂ x off) sin a + (x̂ x (x̂ x off)) (1 - cos a)
      // where the first term is the perpendicular arm times the angle - the published ratio -
      // and the second is what the circular path adds along the axis the follower presses,
      // which is nonzero whenever the contact point does not stand purely perpendicular to the
      // line. tmp/8me-arc.mjs -> tmp/v8-8me-arc.out (output-sha256
      // 4f93ddc1586f1ccb4c57fdbe3202cd410f6d653b3610c8b6e6d21cf660be4389) measured this form
      // against the posed train at 0.02, 0.04, 0.25, 0.5 and 1 of the drive angle on all 16
      // levers: the tip matches it to 0.000 % and the pushrod pad to 0.21 % - that 0.21 % is
      // the drawn shaft mesh's centroid axisOf reads, which the shaft's own oil legs bias.
      // The moment arm of a point off the shaft line about an axis it presses is
      // (x̂ x off) . unit - the same invariant src/engine/layout.js publishes as
      // armValve = |(along - seat.along) dirOut - (pivot - seat.out) dirAlong| (its leverOf),
      // because a point slid along the pressed axis leaves that expression unchanged. Superseded
      // here: this law used to derive armValve as (axis.along - seat.along) dirAlong
      // - (axis.out - seat.out) dirOut, which is a dot product and not a moment arm - it read
      // 11.0867 cm for the left intake row against the published 7.7441 cm.
      const xhat = new THREE.Vector3(1, 0, 0);
      const proj = (off, unit) => {
        const c1 = xhat.clone().cross(off);
        const c2 = xhat.clone().cross(c1);
        const arm = dot3(c1.toArray(), unit); // the moment arm about the line, along that axis
        const axial = dot3(c2.toArray(), unit); // what the lever's arc adds along that axis
        return { arm, axial, at: (frac) => arm * Math.sin(sgn * mag * frac) + axial * (1 - Math.cos(sgn * mag * frac)) };
      };
      const padPoint = worldOf(s.bank, drawnRod.x, drawnRod.a1, drawnRod.out);
      const lawTip = proj(new THREE.Vector3(tip0.x, tip0.y, tip0.z).sub(pivot), dir.map((v) => -v));
      const lawRod = proj(new THREE.Vector3().copy(padPoint).sub(pivot), bankUp(s.bank));
      const armValve = Math.abs(lawTip.arm);
      assert.ok(armPushrod > 1e-4 && armValve > 1e-4, `${lv.name}: the drawn shaft line and the drawn ${lv.valve} pushrod give arms ${armPushrod.toFixed(4)}/${armValve.toFixed(4)} - no lever to derive a swing angle from`);
      assert.ok(Math.abs(armPushrod - L.sides[s.valve].armPushrod) < 0.01 && Math.abs(armValve - L.sides[s.valve].armValve) < 0.01,
        `${lv.name}: the drawn shaft line and follower axes give moment arms ${armPushrod.toFixed(4)}/${armValve.toFixed(4)} cm, ohvRockerLayout().sides.${s.valve} publishes ${L.sides[s.valve].armPushrod.toFixed(4)}/${L.sides[s.valve].armValve.toFixed(4)} cm - the lever this law gates is not the lever the layout states`);
      const at = (frac) => {
        const d = moved(tip0, sgn, frac);
        const pad = moved(new THREE.Vector3().copy(padPoint), sgn, frac);
        return {
          tip: -dot3([d.x, d.y, d.z], dir),
          rod: dot3([pad.x, pad.y, pad.z], bankUp(s.bank)),
        };
      };
      for (const frac of [0.02, 0.04]) {
        const m = at(frac);
        const wantTip = SPEC.valves.maxLift * frac;
        const wantRod = camLift * frac;
        assert.ok(Math.abs(m.tip - wantTip) <= 0.01 * wantTip && Math.abs(m.rod - wantRod) <= 0.01 * wantRod,
          `${lv.name}: turning ${((mag * frac * 180) / Math.PI).toFixed(4)} deg carries its valve tip ${m.tip.toFixed(4)} cm down its own axis (the published law wants ${wantTip.toFixed(4)}) and its pushrod ${m.rod.toFixed(4)} cm up the bore axis (wants ${wantRod.toFixed(4)}). At 2 % and 4 % of the drive angle a rigid lever is straight enough for SPEC.variants.ohv.rockerRatio ${R} to be exact, so a row that misses there has its arms in the wrong places`);
        assert.ok(m.tip > 0 && m.rod > 0, `${lv.name}: at ${frac} of the drive angle the tip moved ${m.tip.toFixed(4)} cm along its valve axis and the pad ${m.rod.toFixed(4)} cm up the bore axis - one of those is the wrong turn, and the sign has to come from the geometry (tmp/8me-arm.mjs measured a typed sign missing 2.1973 cm on one bank)`);
      }
      for (const frac of [0.25, 0.5, 1]) {
        const m = at(frac);
        const cTip = lawTip.at(frac), cRod = lawRod.at(frac);
        assert.ok(Math.abs(m.tip - cTip) <= 0.01 * Math.abs(cTip) && Math.abs(m.rod - cRod) <= 0.01 * Math.abs(cRod),
          `${lv.name}: at ${frac} of its ${((mag * 180) / Math.PI).toFixed(4)} deg drive angle the drawn lever moves its tip ${m.tip.toFixed(4)} cm and its pad ${m.rod.toFixed(4)} cm, while the rigid-lever closed form of its own published arms gives ${cTip.toFixed(4)} cm and ${cRod.toFixed(4)} cm - the drawn arm is not the lever this row states (its arc term is tip ${lawTip.axial.toFixed(4)} cm / pad ${lawRod.axial.toFixed(4)} cm at (1 - cos a))`);
        assert.ok(m.tip > 0 && m.rod > 0, `${lv.name}: at ${frac} of the drive angle the tip moved ${m.tip.toFixed(4)} cm and the pad ${m.rod.toFixed(4)} cm - the turn is the closing one`);
      }
      // Full lift is printed against the row lift the variant publishes now (issue #168
      // re-published it from the arc delivery). The drive angle this model uses is still
      // the linear one (camLift / armPushrod), while the pad's real travel at that angle
      // is armPushrod sin a + pad (1 - cos a): the exhaust row turns 40+ deg, where that
      // arc term is a fifth of the travel, so the linear angle overshoots the follower and
      // the tip's circular path falls short of the old linear promise. The solved angle
      // below is the arc drive the engine poses with, and its tip travel is gated against
      // ohvPublishedLiftCm - issue #78's measured difference is closed by #168 publishing
      // exactly what the arc delivers.
      const m1 = at(1);
      let lo = 0, hi = 1;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (lawRod.at(mid) < camLift) lo = mid; else hi = mid;
      }
      const solved = (lo + hi) / 2;
      const pubLift = ohvPublishedLiftCm(lv.valve);
      assert.ok(Math.abs(lawTip.at(solved) - pubLift) <= 0.01 * pubLift,
        `${lv.name}: at the arc angle that gives this row's ${camLift.toFixed(4)} cm of pad travel (${((solved * mag * 180) / Math.PI).toFixed(2)} deg) its tip closes ${lawTip.at(solved).toFixed(4)} cm, while ohvPublishedLiftCm('${lv.valve}') publishes ${pubLift.toFixed(4)} cm - the lever this law swings does not deliver the row lift this variant publishes (issue #168)`);
      full.push(`${lv.valve} ${lv.cyl.bank} at ${((mag * 180) / Math.PI).toFixed(2)} deg: tip ${m1.tip.toFixed(4)} pad ${m1.rod.toFixed(4)}/${camLift} ratio ${(m1.tip / m1.rod).toFixed(4)} | at the arc angle giving ${camLift.toFixed(4)} pad travel (${((solved * mag * 180) / Math.PI).toFixed(2)} deg): tip ${lawTip.at(solved).toFixed(4)}/${pubLift.toFixed(4)}`);
      checked += 1;
    }
  }
  assert.equal(checked, SPEC.cylinders.length * valves.length, `this law swung ${checked} levers of the ${SPEC.cylinders.length * valves.length} the build owes, so it gates a fraction of the train it names`);
  // Full lift is printed for the record and the arc-solved tip travel is gated above
  // against ohvPublishedLiftCm: at the exhaust row's 40.79 deg the tip's circular path
  // is no longer parallel to the valve axis, so the chord it draws is short of the old
  // linear promise even though the arms carry the published ratio. Issue #168 closed
  // #78's difference by publishing the row lift as what that chord delivers.
  console.log(`${LAW} swing: cam travel ${camLift.toFixed(4)} cm at the drive angle | full-lift tip/rod travel ${full.join(', ')}`);
});

test(`${LAW}: every drawn rocker arm keeps the published cast wall to its head casting and the published air to every plug it passes, at rest and through its swing`, async () => {
  const T0 = performance.now();
  const K = SPEC.variants.ohv.rocker;
  const L = await layoutOf();
  const { ohvPushrods } = await import('../src/engine/layout.js');
  const rods = ohvPushrods().rods;
  // The casting named here is THIS variant's own head, not the shell engineUnits() calls
  // `heads`: that unit is built with the tree's own SPEC.build.variant (dohc here), so a
  // row asking for units ['heads'] measures DOHC bearing housings and bucket bores -
  // tmp/8me-ironcheck.mjs measured 214640 triangles / 391 meshes of DOHC head against the
  // 113 meshes createHeads(mats(), 'ohv') drew at slice 8M-e, and 12 of those OHV meshes (the
  // pushrod gallery, the five shaft bosses per bank) were in no shell at all. A rocker arm law
  // that gates the casting it rides has to measure that casting, and that casting is 127
  // meshes / 105192 triangles since slice 8N stood its two rocker covers on it
  // (tmp/8n-headcount.mjs).
  const ownHeads = headsFor('ohv');
  const iron = engineTriangles(mats(), { variant: 'ohv', units: ['ohvHeads'], extraUnits: { ohvHeads: ownHeads } });
  assert.ok(iron.stats.tris > 20000, `the head shell this law measures drew only ${iron.stats.tris} triangles, so the clearance check is measuring an empty casting`);
  const built = (await import('../src/render/valvetrain.js')).createValvetrain(mats(), 'ohv');
  built.group.updateMatrixWorld(true);
  const T1 = performance.now();
  const camLift = camLiftCm('ohv');
  // Every arm of a drawn lever is a round bar of SPEC.variants.ohv.rocker.armHalfWidth laid on a
  // published centreline: the valve arm route ohvRockerLayout() trims to armRootR, the follower
  // arm from that same root circle onto the pad top ohvPushrods() publishes, and the foot boss
  // SPEC.variants.ohv.rocker.tipFoot each end stands on. Two clauses come out of that. (1) Bar
  // honesty: every vertex of the drawn arm iron stands armHalfWidth off one of those centrelines,
  // so the lever really is the bar the row publishes and not something fatter or somewhere else.
  // (2) Clearance: the surface of a bar of radius armHalfWidth never reaches closer to a solid
  // than its centreline less armHalfWidth, so holding the swept centrelines to castWall +
  // armHalfWidth and plugAir + armHalfWidth gates the arm's SURFACE at the published floors -
  // and does it in a few thousand probes. The drawn vertices are not probed because the counting
  // does not fit: tmp/8me-cost2.mjs -> tmp/v8-8me-cost2.out (output-sha256
  // 44bff1c02c4d39bf7673902979590cea1a6b497131c14145a0cae77d3ded81e4) reads 89672 arm vertices
  // outside the hub face over the 16 levers, and tmp/8me-cost3.mjs -> tmp/v8-8me-cost3.out
  // (output-sha256 67d7bab013f5c0ffc1fa3bc4fd2b59aa63ee05dcec6e57bf1accf4ce15c7c478 - a
  // timing-bearing record, so this hash re-hashes per re-run) measured 13.718 ms per
  // full-radius triDistance probe against the 100664-triangle / 113-mesh head that record
  // measured at that head (tmp/8n-headcount.mjs counts this variant's head at 105192 triangles /
  // 127 meshes since slice 8N stood its two covers on it)
  // against 1.797 ms per triDistanceNear probe: the 11400 swept centreline positions this law
  // runs cost 156 s one way and 20.5 s the other, and five sweeps of 89672 vertices is another
  // order of magnitude on top of that.
  const onRoot = (hub, pt, rootR) => {
    const d = pt.clone().sub(hub);
    d.x = 0; // the root circle is about the shaft line, and the line runs along x
    if (d.lengthSq() < 1e-9) return hub.clone();
    return hub.clone().addScaledVector(d.normalize(), rootR);
  };
  const segDist = (q, a, b) => {
    const ab = b.clone().sub(a);
    const len = ab.lengthSq();
    const t = len < 1e-12 ? 0 : Math.max(0, Math.min(1, q.clone().sub(a).dot(ab) / len));
    return a.clone().addScaledVector(ab, t).distanceTo(q);
  };
  let checked = 0, swept = 0, barChecked = 0;
  let worstIron = { d: Infinity, at: '' }, worstPlug = { d: Infinity, at: '' }, worstHubGap = { g: Infinity, at: '' };
  let worstLandPlug = { d: Infinity, at: '' };
  let worstBar = { d: -Infinity, at: '' };
  for (const s of L.shafts) {
    const hubR = s.boreR + K.castWall;
    const levers = leversOf(built.group, s.bank, s.valve);
    const armPushrod = L.sides[s.valve].armPushrod;
    const mag = camLift / armPushrod; // the angle this row's drive actually turns it
    for (const lv of levers) {
      const rk = L.sides[s.valve].rockers.find((r) => r.bank === s.bank && r.cyl === lv.cyl.num);
      const rod = rods.find((r) => r.cyl === lv.cyl.num && r.valve === s.valve);
      assert.ok(rk && rod, `${lv.name}: the layout owes no rocker row or pushrod row for cylinder ${lv.cyl.num} ${s.valve}, so its arm centrelines cannot be published`);
      const hub = worldOf(s.bank, rk.x, s.along, s.pivotOut);
      const armPts = rk.route.arm.map((q) => worldOf(s.bank, q.x, q.along, q.out));
      const padEnd = worldOf(s.bank, rod.x, rod.to, rod.out);
      const { dir } = restTip(lv.cyl, s.valve);
      const tip = armPts.at(-1);
      const lines = [[onRoot(hub, armPts[0], rk.route.rootR), armPts[0]]];
      for (let i = 0; i + 1 < armPts.length; i++) lines.push([armPts[i], armPts[i + 1]]);
      lines.push([onRoot(hub, padEnd, rk.route.rootR), padEnd]);
      lines.push([tip.clone().addScaledVector(new THREE.Vector3().fromArray(dir), K.tipFoot), tip]);
      lines.push([padEnd.clone().addScaledVector(new THREE.Vector3().fromArray(bankUp(s.bank)), K.tipFoot), padEnd]);

      // (1) the drawn arm iron is the published bar
      const bars = lv.verts.filter((q) => Math.hypot(q.along - s.along, q.out - s.pivotOut) > hubR + 1e-3);
      assert.ok(bars.length >= 40, `${lv.name}: only ${bars.length} of its ${lv.verts.length} vertices stand outside the ${hubR.toFixed(4)} cm hub face, so this law would measure a hub and not the arm that has to clear the iron`);
      for (const q of bars) {
        const w = worldOf(s.bank, q.x, q.along, q.out);
        let best = Infinity;
        for (const [a, b] of lines) best = Math.min(best, segDist(w, a, b));
        barChecked += 1;
        assert.ok(best <= K.armHalfWidth + 1e-2,
          `${lv.name}: a vertex at along ${q.along.toFixed(4)} out ${q.out.toFixed(4)} x ${q.x.toFixed(4)} stands ${best.toFixed(4)} cm off the nearest published arm centreline, past SPEC.variants.ohv.rocker.armHalfWidth ${K.armHalfWidth.toFixed(4)} cm: this lever carries iron its published arm does not have, and clearance measured against the route would be measured against a part that is not drawn`);
        if (best > worstBar.d) worstBar = { d: best, at: `${lv.name} at x ${q.x.toFixed(4)}` };
      }

      // (2) that bar, swept through the angle this row's cam drive turns it. The turn is
      // about the shaft line, i.e. about x, and its sign is the one carrying the tip ALONG
      // its own valve axis - the same closed form src/render/valvetrain.js poses the lever
      // with: a turn of +theta about +x moves the tip with velocity (x x off), so the opening
      // sign is dir.dot(x x off) > 0 ? -1 : 1. Deriving the sign from a turned tip, or from a
      // bank label that is not the lever's own, is frame arithmetic that describes no swing:
      // tmp/8me-sgn.mjs -> tmp/v8-8me-sgn.out (output-sha256
      // a39ad11514881704f3bd17aa2b25243ce2420ae9780271c732464e37ccf58cd8) ran 7632 published
      // centreline positions through both signs - the opening sign holds 1.0118 cm of
      // centreline air (0.4618 cm of bar surface air) against pushrod-gallery-R, the flipped
      // one buries the bar 0.2393 cm INSIDE pushrod-gallery-L, a clash this train does not
      // have. Reading a rocker of one bank about the other bank's shaft line manufactures the
      // same phantom: the identical 0.2393 cm.
      const off = tip.clone().sub(hub);
      const sgn = dot3(new THREE.Vector3(1, 0, 0).cross(off).toArray(), dir) > 0 ? -1 : 1;
      for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), sgn * mag * frac);
        for (const [la, lb] of lines) {
          for (const t of [0, 0.25, 0.5, 0.75, 1]) {
            const p0 = la.clone().lerp(lb, t);
            const w = p0.clone().sub(hub).applyQuaternion(q).add(hub);
            const f = local(s.bank, w);
            // triDistanceNear, not triDistance: the floor here is castWall + armHalfWidth =
            // 0.85 cm, and every real gap under the 2 cm search pad this probe uses is measured
            // exactly - tmp/8me-cost3.mjs -> tmp/v8-8me-cost3.out ran 96 arm-centreline probes
            // through both oracles and both report the same tightest 0.3107 cm, while 50 of the
            // 96 answer Infinity because their nearest iron genuinely stands past the pad. The
            // whole difference is cost: 1.797 ms against 13.718 ms, 7.6x, same violations.
            const tri = triDistanceNear(iron, [w.x, w.y, w.z], 2.0);
            if (tri.d < worstIron.d) worstIron = { d: tri.d, at: `${lv.name} arm centreline at ${frac} of its drive angle against ${tri.who}` };
            // The plug gate uses the split the plug law above publishes. Iron inside the hub's
            // own axial land (|x - hubX| <= SPEC.variants.ohv.rocker.supportHalfWidth) is the
            // bearing-land iron the arm root is cast into: the intake shaft line stands at out
            // 2.4740 and the plug axis at out 0, so a bar leaving that land toward its valve
            // cannot be routed out of the plug's silhouette - the stand-off follows from the
            // published line and hub wall. tmp/8me-plugarm.mjs names the tight point: the
            // cyl7 left-bank intake arm's root bar at along 33.3408 out 1.8384 x -16.0050,
            // 1.2039 cm of centreline air (0.6539 cm of bar air) off plug-cyl7-boot, and the
            // drawn mesh puts iron there (nearest drawn vertex 0.0885). Land iron is measured
            // and held to no contact; walked-arm iron is held to plugAir + armHalfWidth.
            const onLand = Math.abs(f.x - rk.x) <= K.supportHalfWidth;
            for (const c of SPEC.cylinders.filter((k) => k.bank === s.bank)) {
              const perp = Math.hypot(f.x - SPEC.block.stations[c.station], f.out);
              if (perp > 12) continue;
              const seg = plugRadiusAt(f.along);
              if (seg.r <= 0) continue;
              const at = `${lv.name} arm centreline at ${frac} of its drive angle against plug-cyl${c.num}-${seg.name}`;
              if (onLand) { if (perp - seg.r < worstLandPlug.d) worstLandPlug = { d: perp - seg.r, at }; }
              else if (perp - seg.r < worstPlug.d) worstPlug = { d: perp - seg.r, at };
            }
            swept += 1;
          }
        }
      }

      // The hub stands between two bearing boots on its own shaft line: its face has to keep
      // the cast wall to the boot it is not riding, or the lever cannot turn.
      const hw = K.supportHalfWidth; // the hub is as wide as the journal land it rides
      const hubIron = lv.verts.filter((q) => Math.hypot(q.along - s.along, q.out - s.pivotOut) <= hubR + 1e-3);
      assert.ok(hubIron.length >= 24, `${lv.name}: only ${hubIron.length} vertices stand inside the ${hubR.toFixed(4)} cm hub face, so its axial position cannot be measured off the drawn lever`);
      const h0 = hubIron.reduce((n, q) => n + q.x, 0) / hubIron.length;
      for (const sup of s.journals) {
        const gap = Math.abs(h0 - sup) - hw - hw;
        if (gap < worstHubGap.g) worstHubGap = { g: gap, at: `${lv.name} hub face vs the ${s.bank} ${s.valve} journal land at x ${sup.toFixed(4)}` };
      }
      checked += 1;
    }
  }
  // The wall-clock cost is printed only on demand: scripts/ledger-run.sh records a gate run
  // byte-for-byte so the hash a GATES row cites is re-derivable, and a stopwatch number in
  // that stream re-hashes on every run. GATE_TIMING=1 node --test ... shows it.
  if (process.env.GATE_TIMING) console.log(`TIMING build ${(T1 - T0).toFixed(0)} ms / measure ${(performance.now() - T1).toFixed(0)} ms`);
  assert.equal(checked, SPEC.cylinders.length * valves.length, `this law cleared ${checked} levers of the ${SPEC.cylinders.length * valves.length} the build owes`);
  assert.ok(barChecked >= SPEC.cylinders.length * valves.length * 40, `this law measured the bar of ${barChecked} arm vertices, below one lever's 40-vertex minimum, so clause (1) is not gating the drawn iron`);
  assert.ok(swept > 4000, `this law swept ${swept} arm centreline positions through the swing, a sample too thin to gate the cast`);
  assert.ok(worstBar.d <= K.armHalfWidth + 1e-2,
    `${worstBar.at}: the furthest drawn arm vertex stands ${worstBar.d.toFixed(4)} cm off its published centreline, past armHalfWidth ${K.armHalfWidth.toFixed(4)} cm`);
  assert.ok(Number.isFinite(worstIron.d),
    `the arm sweep reported no head iron within its search pad anywhere: the tightest centreline distance measured is ${worstIron.d}, so triDistanceNear's 2 cm pad does not reach the casting this law gates and the clause below would be gating nothing (tmp/8me-cost3.mjs -> tmp/v8-8me-cost3.out measured 46 of 96 arm-centreline probes answering under that pad, and both oracles reporting the same tightest 0.3107 cm among them)`);
  assert.ok(worstIron.d >= K.castWall + K.armHalfWidth - 1e-3,
    `${worstIron.at} stands ${worstIron.d.toFixed(4)} cm from the drawn head iron, inside the ${(K.castWall + K.armHalfWidth).toFixed(4)} cm a centreline has to hold so that a bar of armHalfWidth ${K.armHalfWidth.toFixed(4)} cm keeps the ${K.castWall} cm SPEC.variants.ohv.rocker.castWall this casting owes the train it houses. tmp/v8-8me-pad.out (output-sha256 1285b252a3469a990ae913dc2260bec3760f11c2732d25439f44fa51f80b9f90) measured why the exhaust follower side is the tight one: 0.2596 cm (left bank) / 0.2851 cm (right bank) of air against the pushrod gallery crown as cast, which is why ohvRockerLayout() publishes machinedTopA - the tightest pad plane less the arm bar's own radius less the cast wall - and src/render/heads.js machines this head's gallery band, its shaft-boot soles and its fore/aft walls to that face. tmp/nc-8me.py control c1 (tmp/v8-8me-nc-c1.out) restores the face that subtracts only the cast wall and the arm then stands 0.2137 cm inside its own guide rail`);
  assert.ok(worstPlug.d >= K.plugAir + K.armHalfWidth - 1e-3,
    `${worstPlug.at} stands ${worstPlug.d.toFixed(4)} cm off a drawn plug, inside the ${(K.plugAir + K.armHalfWidth).toFixed(4)} cm a swept arm centreline has to hold so the bar keeps SPEC.variants.ohv.rocker.plugAir ${K.plugAir} cm of surface air: SPEC.variants.ohv.rocker.plugKeep ${K.plugKeep} cm is chosen against exactly that floor (tmp/8me-keep.mjs -> tmp/v8-8me-keep.out)`);
  assert.ok(worstLandPlug.d >= 0,
    `${worstLandPlug.at} stands ${worstLandPlug.d.toFixed(4)} cm off a drawn plug: the bearing-land iron an arm root is cast into is inside the plug's published silhouette. Its stand-off is a consequence of the published shaft line and hub wall and is measured here - but it is not allowed to touch (issue #78 records what a wider plug row would buy).`);
  assert.ok(worstHubGap.g >= K.castWall - 1e-3,
    `${worstHubGap.at}: the hub face comes ${worstHubGap.g.toFixed(4)} cm to a bearing boot it does not ride, inside the ${K.castWall} cm cast wall - a lever whose hub binds a boot cannot swing. tmp/8me-hubx.mjs measured the tightest of these at 4.6000 cm for the published support stations`);
  console.log(`${LAW} clearance: worst arm-centreline air ${worstIron.d.toFixed(4)} (surface floor ${K.castWall}) against ${worstIron.at} | worst swept-arm plug centreline air ${worstPlug.d.toFixed(4)} (surface floor ${K.plugAir}) against ${worstPlug.at} | worst bearing-land plug air ${worstLandPlug.d.toFixed(4)} (floor: no contact) against ${worstLandPlug.at} | worst hub-to-boot gap ${worstHubGap.g.toFixed(4)} | arm iron furthest off its centreline ${worstBar.d.toFixed(4)} of ${barChecked} vertices over ${swept} swept positions`);
});
