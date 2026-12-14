// The iron the V12 coolant passages are cast in - the probe the coolant laws measure against
// (issue #125, slice 2M). Like test/support/oil-iron.mjs for the oil slice, this describes the
// drawn casting ONCE through the analytic map (hosts/clearance) instead of signing points against
// drawn mesh shells, and it never reads SPEC.coolant: a gate that asks the table it gates where
// the iron is has no teeth. The table hands over its windows and its wall claims; this answers
// what the iron actually does there.
//
// What every published leg is held to:
//   iron: every interior sample sits inside casting solids, and no sample sits inside an off-limits
//     volume (the press-fit liners, the main shells) or inside an oil way (src/engine/oil.js, as
//     its published polylines minus drillR - a drawn mesh's world box swallows half the head, see
//     tmp/v12-225/oracle note in oil-iron.mjs's header);
//   hardware: no drawn functional part (liner, shell, valve row, plug, head/deck bolt) has one of
//     its OWN vertices strictly inside a leg. Box-only filtering misses this class: the 12 oil
//     flank risers and the 48 head bolts both hide behind one AABB each (tmp/v12-220 reported 0
//     for a window holding 12 risers on the AABB pass alone);
//   walls: behind every face the row claims a wall on, iron stands for at least the claim - and
//     the walk leaves the moment iron ends, the moment an off-limits volume starts, or the moment
//     an oil cavity starts, whichever comes first. A cavity whose face opens into air is not a
//     closed jacket, and a "wall" that ends at the head oil gallery is not a wall either.
//
// Lattice: interior axes are capped at AXIS_MAX samples (the fine-grained evidence for these
// windows is recorded: tmp/v12-219-jacket-walk2.out six-face walk at 0.02 cm, tmp/v12-223-window-
// inside.out 65340 interior samples, tmp/v12-250-trough-tall.out every trough four ways). What this
// file measures in the suite is the durable regression gate: same claims, same walk step, run on
// every `npm test`.
import * as THREE from 'three';
import { SPEC, bankPoint } from '../../src/engine/spec.js';
import { bankFrame } from '../../src/render/parts.js';
import { clearance, hosts } from './oil-iron.mjs';
import { engineUnits, proxyMaterials } from './engine-triangles.mjs';
import { oilModel } from '../../src/engine/oil.js';

const STEP = 0.02;   // wall walk pitch, the same one the recorded face walks used
const PROBE = 4;     // steps past the claim the walk has to survive for the claim to stand
const INSET = 0.02;  // a part merely touching a passage face is a mating surface, not an intrusion
const AXIS_MAX = 40; // interior/walk lattice cap on the long axes
const FUNCTIONAL = /^(liner|shell|valve|bucket|guide|spring|seat|plug|spark|head-bolt|deck-bolt)/;

const toLocalV = {};
for (const bank of ['L', 'R']) {
  const { m, right } = bankFrame(bank);
  const inv = m.clone().transpose();
  toLocalV[bank] = (v) => {
    const t = v.clone().applyMatrix4(inv);
    return right ? { x: t.x, out: t.y, along: t.z } : { x: t.x, along: t.y, out: t.z };
  };
}
const wp = (bank, a, o, x) => { const q = bankPoint(bank, a, o, x); return [q.x, q.y, q.z]; };
const lattice = (lo, hi) => {
  const n = Math.max(2, Math.min(AXIS_MAX, Math.round((hi - lo) / 0.25) + 1));
  const out = [];
  for (let i = 0; i < n; i++) out.push(Math.min(lo + (hi - lo) * i / (n - 1), hi)); // both bound faces sampled
  return out;
};

let cache = null;
/** The drawn functional parts (own vertices, bank-frame boxes) and the oil ways (bank-frame segments). */
function hardware() {
  if (cache) return cache;
  const parts = [];
  const tv = new THREE.Vector3(), mm = new THREE.Matrix4();
  for (const [key, built] of Object.entries(engineUnits(proxyMaterials()))) {
    const root = built.isObject3D ? built : built.group;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry?.attributes?.position) return;
      o.updateWorldMatrix(true, false);
      const pos = o.geometry.attributes.position;
      const push = (name, mtx) => {
        const vs = [];
        for (let i = 0; i < pos.count; i++) vs.push(tv.fromBufferAttribute(pos, i).applyMatrix4(mtx).clone());
        const b = {};
        for (const bank of ['L', 'R']) {
          let a0 = Infinity, a1 = -Infinity, o0 = Infinity, o1 = -Infinity, x0 = Infinity, x1 = -Infinity;
          for (const v of vs) {
            const q = toLocalV[bank](v);
            a0 = Math.min(a0, q.along); a1 = Math.max(a1, q.along);
            o0 = Math.min(o0, q.out); o1 = Math.max(o1, q.out);
            x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x);
          }
          b[bank] = { a0, a1, o0, o1, x0, x1 };
        }
        if (FUNCTIONAL.test(name)) parts.push({ name, key, vs, bbox: b });
      };
      if (!o.isInstancedMesh) { push(o.name, o.matrixWorld); return; }
      const one = new THREE.Matrix4();
      for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, one); mm.multiplyMatrices(o.matrixWorld, one); push(`${o.name}#${k}`, mm); }
    });
  }
  const ways = [];
  for (const [group, list] of Object.entries(oilModel())) {
    if (group === 'stands') continue;
    for (const w of Array.isArray(list) ? list : [list]) if (w?.path && w?.drillR) ways.push(w);
  }
  const segs = {};
  for (const bank of ['L', 'R']) {
    segs[bank] = [];
    for (const w of ways) {
      const pts = w.path.map((p) => {
        const q = toLocalV[bank](new THREE.Vector3(p[0], p[1], p[2]));
        return { a: q.along, o: q.out, x: q.x };
      });
      for (let i = 0; i + 1 < pts.length; i++) {
        const p0 = pts[i], p1 = pts[i + 1];
        segs[bank].push({
          id: w.id, r: w.drillR, p0, p1,
          a0: Math.min(p0.a, p1.a) - w.drillR, a1: Math.max(p0.a, p1.a) + w.drillR,
          o0: Math.min(p0.o, p1.o) - w.drillR, o1: Math.max(p0.o, p1.o) + w.drillR,
          x0: Math.min(p0.x, p1.x) - w.drillR, x1: Math.max(p0.x, p1.x) + w.drillR,
        });
      }
    }
  }
  cache = { parts, segs };
  return cache;
}

const segDist = (a, o, x, sg) => {
  const dx = sg.p1.a - sg.p0.a, dy = sg.p1.o - sg.p0.o, dz = sg.p1.x - sg.p0.x;
  const l2 = dx * dx + dy * dy + dz * dz;
  let t = l2 ? ((a - sg.p0.a) * dx + (o - sg.p0.o) * dy + (x - sg.p0.x) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a - (sg.p0.a + t * dx), o - (sg.p0.o + t * dy), x - (sg.p0.x + t * dz)) - sg.r;
};

/**
 * The six faces of a leg, each with the direction that points OUT of the cavity. `skin` is the
 * block's own outer face side (the face further from the bore axis), `land` the press-fit liner
 * side; naming them after the casting instead of after left/right keeps the walk honest on both
 * banks, which mirror each other.
 */
export const faceMap = (leg) => {
  const outerIsO1 = Math.abs(leg.o1) >= Math.abs(leg.o0);
  const oFace = outerIsO1 ? leg.o1 : leg.o0;
  const lFace = outerIsO1 ? leg.o0 : leg.o1;
  return {
    floor: { key: 'a', at: leg.a0, dir: -1 },
    crown: { key: 'a', at: leg.a1, dir: 1 },
    skin: { key: 'o', at: oFace, dir: oFace >= 0 ? 1 : -1 },
    land: { key: 'o', at: lFace, dir: lFace >= 0 ? -1 : 1 },
    x0: { key: 'x', at: leg.x0, dir: -1 },
    x1: { key: 'x', at: leg.x1, dir: 1 },
  };
};

/**
 * Proves the published network against the drawn iron.
 * @param net what src/engine/coolant.js publishes (its windows and its wall claims, read not trusted)
 * @returns per-leg measurements plus a flat offender list a law can print
 */
export function coolantWarrant(net) {
  const { parts, segs } = hardware();
  const rows = [], offenders = [];
  let samples = 0;
  const all = [
    ...net.jackets.map((j) => ({ id: j.id, cast: j.cast, bank: j.bank, leg: j.leg, walls: j.walls })),
    ...net.ports.flatMap((p) => p.legs.map((L) => ({ id: L.member, cast: L.cast, bank: p.bank, leg: L.leg, walls: L.walls }))),
    ...net.troughs.map((t) => ({ id: t.id, cast: t.cast, bank: t.bank, leg: t.leg, walls: t.walls })),
  ];
  for (const row of all) {
    const { leg, walls, bank } = row;
    // The interior and the walks' in-plane lattice sit INSET from the cavity faces: a point
    // exactly on a face is the boundary of the cavity, not evidence about the iron behind it,
    // and a walk that starts from a lattice point already outside the casting reports 0.02 cm
    // of wall where there is a metre of it (tmp/v12-283 read exactly that on the riser legs'
    // top row, at the block deck face). The walk origin itself stays on the face.
    const As = lattice(leg.a0 + INSET, leg.a1 - INSET), Os = lattice(leg.o0 + INSET, leg.o1 - INSET), Xs = lattice(leg.x0 + INSET, leg.x1 - INSET);
    const nearOil = segs[bank].filter((sg) => sg.a1 >= leg.a0 - 3 && sg.a0 <= leg.a1 + 3
      && sg.o1 >= leg.o0 - 3 && sg.o0 <= leg.o1 + 3 && sg.x1 >= leg.x0 - 3 && sg.x0 <= leg.x1 + 3);
    let iron = 0, openAir = 0, nearestOil = { d: Infinity }, offLimits = 0, oilCuts = 0;
    for (const a of As) for (const o of Os) for (const x of Xs) {
      const p = wp(bank, a, o, x);
      samples += 1;
      if (hosts(p).length) iron += 1;
      else { openAir += 1; offenders.push(`${row.id} [${row.cast}]: sample a ${a.toFixed(2)} o ${o.toFixed(2)} x ${x.toFixed(2)} is open air, not casting iron`); }
      const cl = clearance(p, null);
      if (cl.d <= 0) { offLimits += 1; offenders.push(`${row.id} [${row.cast}]: sample a ${a.toFixed(2)} o ${o.toFixed(2)} x ${x.toFixed(2)} sits inside the off-limits volume ${cl.who}`); }
      for (const sg of nearOil) {
        const d = segDist(a, o, x, sg);
        if (d < nearestOil.d) nearestOil = { d, who: sg.id, a, o, x };
        if (d <= 0) { oilCuts += 1; offenders.push(`${row.id} [${row.cast}]: sample a ${a.toFixed(2)} o ${o.toFixed(2)} x ${x.toFixed(2)} cuts the oil way ${sg.id}`); }
      }
    }
    const intruders = [];
    for (const p of parts) {
      const b = p.bbox[bank];
      if (b.a1 < leg.a0 || b.a0 > leg.a1 || b.o1 < leg.o0 || b.o0 > leg.o1 || b.x1 < leg.x0 || b.x0 > leg.x1) continue;
      let n = 0;
      for (const v of p.vs) {
        const q = toLocalV[bank](v);
        if (q.along > leg.a0 + INSET && q.along < leg.a1 - INSET && q.out > leg.o0 + INSET && q.out < leg.o1 - INSET && q.x > leg.x0 + INSET && q.x < leg.x1 - INSET) n += 1;
      }
      if (n) { intruders.push(`${p.name} (${n} own vertices)`); offenders.push(`${row.id} [${row.cast}]: the drawn part ${p.name} has ${n} of its own vertices strictly inside the passage`); }
    }
    const wallsOut = [];
    for (const [name, claim] of Object.entries(walls)) {
      const f = faceMap(leg)[name];
      if (!f) { offenders.push(`${row.id}: wall claim "${name}" names no face of its window`); continue; }
      const okeys = f.key === 'a' ? ['o', 'x'] : f.key === 'o' ? ['a', 'x'] : ['a', 'o'];
      const others = f.key === 'a' ? [Os, Xs] : f.key === 'o' ? [As, Xs] : [As, Os];
      let thinnest = Infinity, exit = null;
      for (const u of others[0]) for (const v of others[1]) {
        const pt = { a: leg.a0, o: leg.o0, x: leg.x0 };
        pt[okeys[0]] = u; pt[okeys[1]] = v; // the in-plane position this walk starts from
        let left = null;
        for (let d = STEP; d <= claim + PROBE * STEP + 1e-9; d += STEP) {
          pt[f.key] = f.at + f.dir * d;
          const p = wp(bank, pt.a, pt.o, pt.x);
          if (!hosts(p).length) { left = { d, why: 'open air' }; break; }
          const cl = clearance(p, null);
          if (cl.d <= 0) { left = { d, why: `inside ${cl.who}` }; break; }
          for (const sg of nearOil) if (segDist(pt.a, pt.o, pt.x, sg) <= 0) { left = { d, why: `inside oil way ${sg.id}` }; break; }
          if (left) break;
        }
        if (left && left.d < thinnest) { thinnest = left.d; exit = { ...left, at: { ...pt } }; }
      }
      const measured = thinnest === Infinity ? claim + PROBE * STEP : thinnest;
      wallsOut.push({ face: name, claim, measured, exit });
      if (measured + 1e-9 < claim)
        offenders.push(`${row.id} [${row.cast}]: the ${name} wall claims ${claim} cm and iron stops at ${measured.toFixed(3)} cm (${exit.why}, at a ${exit.at.a.toFixed(2)} o ${exit.at.o.toFixed(2)} x ${exit.at.x.toFixed(2)})`);
    }
    rows.push({ id: row.id, cast: row.cast, bank: row.bank, samples: As.length * Os.length * Xs.length, iron, openAir, offLimits, oilCuts, intruders, nearestOil, walls: wallsOut });
  }
  return { legs: rows, samples, offenders };
}
