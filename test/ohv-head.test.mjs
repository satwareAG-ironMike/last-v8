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

test(`${LAW}: the OHV head's own casting leaves the published rocker shaft lines free`, async () => {
  const L = await layoutOf();
  const iron = SPEC.variants.ohv.rocker;
  const group = headsFor('ohv');
  const clear = L.shaftBoreR + iron.castWall;
  const worst = { shaft: Infinity, shaftAt: '', lever: Infinity, leverAt: '' };
  group.traverse((o) => {
    if (!o.isMesh) return;
    const n = String(o.name);
    if (isCarrier(n) || isCover(n)) return; // measured by the two laws above
    const cm = /cyl(\d+)/.exec(n);
    const bank = cm ? SPEC.cylinders.find((c) => c.num === Number(cm[1])).bank : (/-(L|R)-|-(L|R)$/.exec(n)?.[1] ?? null);
    if (!banks.includes(bank)) return;
    const g = o.geometry.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < g.count; i++) {
      v.fromBufferAttribute(g, i).applyMatrix4(o.matrixWorld);
      const p = local(bank, v);
      for (const side of valves) {
        const row = L.sides[side];
        const d = Math.hypot(p.along - row.along, p.out - row.pivotOut) - clear;
        if (d < worst.shaft) { worst.shaft = d; worst.shaftAt = `${n} against the ${side} shaft`; }
      }
    }
  });
  assert.ok(worst.shaft >= -EPS,
    `${worst.shaftAt}: the casting stands ${(-worst.shaft).toFixed(4)} cm inside the room the shaft needs (${L.shaftBoreR} cm bore plus a ${iron.castWall} cm wall). tmp/8k-free.mjs measured the centre webs at -0.3181 cm and the fore/aft bulkheads at 0.6162 cm against the exhaust shaft line: the OHV casting has to be machined to the rocker clearance plane, not left at the DOHC port plane.`);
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
