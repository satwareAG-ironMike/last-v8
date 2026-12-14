// The spark-plug silhouette of SPEC.plug, expressed in bank-local `along` off the
// published seat plane PLUG_BOSS_A - the plane derived from this engine's own crown
// law (see the comment there in src/engine/spec.js). What that plane meant has to be
// stated plainly: v12.0.0's head build cast no boss at it and machined no bore to that
// depth, so there was no shoulder to locate the hex against and no material for the
// thread to bear on - the missing casting issue #11 files for the V8, filed for the V12
// as issue #119. Slice 2J paid it: src/render/heads.js now casts `plugboss-cyl${n}` on
// every cylinder axis, bored at SPEC.plug.boreR, counterbored at SPEC.plug.wellR and
// keeping SPEC.plug.wallCasting of iron, and test/heads.test.mjs measures that wall off
// the drawn boss. The silhouette, its reach, its air against the neighbours and the
// casting wall around its bore are therefore all gated.
//
// One published silhouette on each of the twelve published cylinder axes
// (SPEC.cylinders / SPEC.block.stations), built from the same segment table the
// clearance laws are measured against, so the plug a gate measures and the plug the
// page shows are one set of numbers.
import { SPEC, PLUG_BOSS_A } from './spec.js';

const P = SPEC.plug;

/** Below the seat face the plug stands in the head and the chamber; above it, in air. */
const IN_HEAD = ['thread', 'shell', 'nose', 'electrode'];
const ABOVE = ['hex', 'boot', 'terminal'];

/**
 * Radius of one published segment at one height. A segment with a published `rTip`
 * tapers linearly from `r` at its top end to `rTip` at its bottom end, which is how a
 * ground insulator nose actually stands: widest where it enters the bore mouth,
 * narrowest at the tip.
 */
export function segRadius(seg, along) {
  if (seg.rTip === undefined) return seg.r;
  const f = (along - seg.a0) / (seg.a1 - seg.a0);
  return seg.rTip + (seg.r - seg.rTip) * f;
}

/** The published stack: every SPEC.plug segment, placed off PLUG_BOSS_A. */
export function plugStack() {
  const segs = [];
  let a = PLUG_BOSS_A;
  for (const name of IN_HEAD) {
    segs.push({ name, r: P[name].r, rTip: P[name].rTip, len: P[name].len, a0: a - P[name].len, a1: a });
    a -= P[name].len;
  }
  const bottom = a;
  a = PLUG_BOSS_A;
  for (const name of ABOVE) {
    segs.push({ name, r: P[name].r, rTip: P[name].rTip, len: P[name].len, a0: a, a1: a + P[name].len });
    a += P[name].len;
  }
  return { segs, bottom, top: a, bossA: PLUG_BOSS_A };
}

/**
 * The silhouette radius standing exactly AT this height: the widest segment that covers
 * it. No slop - a 0.1 cm tolerance here credits the plug with a radius it does not have
 * at that height, and this is a clearance measurement.
 */
export const stackRadius = (segs, along) => stackSegmentAt(segs, along).r;

/** The same read, keeping the segment's NAME: a clearance message has to say which part
 * of the plug it measured against, or it measures a plug the build does not draw. */
export function stackSegmentAt(segs, along) {
  let hit = { name: 'above the stack', r: 0 };
  for (const s of segs) {
    if (s.a0 - 1e-9 <= along && along <= s.a1 + 1e-9) {
      const r = segRadius(s, along);
      if (r > hit.r) hit = { name: s.name, r };
    }
  }
  return hit;
}

/**
 * Sample heights: every segment boundary (just inside each end) plus a grid through the
 * whole stack. Boundaries matter most - that is where the silhouette changes radius, so
 * a coarse grid walking past one misses the tightest gap.
 */
export function stackSamples(st, fineBelow, fineStep = 0.2, coarseStep = 0.4) {
  const hs = new Set();
  for (const s of st.segs) {
    hs.add(+(s.a0 + 0.05).toFixed(3));
    hs.add(+(s.a1 - 0.05).toFixed(3));
  }
  for (let a = st.bottom; a <= st.top + 1e-9; a += (a < fineBelow ? fineStep : coarseStep)) {
    hs.add(+a.toFixed(3));
  }
  return [...hs].sort((x, y) => x - y);
}

/**
 * The silhouette is a stack of solids of revolution: the radius a segment has at one of
 * its own ends is `segRadius` evaluated at that end, which is the same function the
 * clearance laws read - so the drawn plug and the measured plug take their radius from
 * one definition, not from two.
 */
export const segEndRadius = (seg, end) => segRadius(seg, end === 'top' ? seg.a1 : seg.a0);
