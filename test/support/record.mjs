// The recorded-stream formatter (issue #43).
//
// scripts/ledger-run.sh strips node's own duration stamps so a hash a GATES.md row
// cites is re-derivable. That reaches the runner's noise, not what a gate prints
// itself: test/screenshots.mjs printed the per-shot PNG byte count, the rasteriser's
// own pixel hash, the mean luminance and the draw-call count, and issue #43 measured
// all four moving between two runs of the same pose (307534 vs 307403 bytes, mean
// 34.523 vs 34.521, hash 2459187896 vs 382973736). A line carrying them hashes
// differently every run, so the row citing it cites a snapshot of a rasteriser.
//
// The split this module publishes: a recorded stream carries only what a law
// compares. The volatile numbers are not deleted - they belong in a human reading
// the pictures - they just stop living in the stream a hash is taken of.
import { format } from 'node:util';
import assert from 'node:assert/strict';

/** Fields a recorded run cannot carry. The first four are the shot fields issue #43
 *  measured moving (bytes, the rasteriser's pixel hash, mean luminance, draw calls).
 *  The last four are the pixel-comparison fields, measured moving between
 *  tmp/v8-8f-shots-fix3.out and tmp/v8-8f2-shots2.out: the crank 0 -> 180 pair printed
 *  `1619 of 101626 sampled pixels differ (1.5931%), mean delta 16.44` against `1663 ...
 *  (1.6364%) ... 16.1`, the round trip 1619 against 1763, and two reads of one pinned
 *  pose `0 differing, worst luminance delta 0` against `120 differing, worst luminance
 *  delta 23` - every one inside the published tolerances, so none of them is a fact
 *  about the pose. */
export const VOLATILE = ['bytes', 'hash', 'mean', 'drawCalls', 'differing', 'pct', 'maxDelta', 'meanDelta', 'litSpan', 'min', 'max', 'contrast', 'lowestEngineZ'];

/** Shots the gate captures at a live rpm instead of at a pinned crank angle. Their
 *  picture is a function of where the animation stood when the shutter opened, so
 *  even the luminance ceiling is a stopwatch reading: measured on two runs of the
 *  fixed gate, `shot running` printed `luminance 0..250.9 contrast 250.9` against
 *  `0..249.1 contrast 249.1` while every pinned-pose line was byte-identical.
 *  A line for one of these shots carries only what its laws compare. */
export const LIVE_POSE = ['running'];

/** The rasteriser this harness measures on, named once (slice 8R, issue #91).
 *  test/support/browser.mjs launches chromium with `--use-angle=swiftshader` and
 *  test/screenshots.mjs refuses a pinned read taken on any other backend. SwiftShader is the
 *  backend a GitHub runner has, so a local run and the CI run of a pixel row measure the same
 *  machine. Chromium chose the backend per launch before this: one pinned pose, one camera
 *  pose (84.4, -117.6, 104.5), one distance (174.095031) and one sample anchor (748, 391) read
 *  spark disc 187.92 on ANGLE-on-GL (tmp/v8-8r-w3-default.out) and 183.91 on ANGLE-on-
 *  SwiftShader (tmp/v8-8r-w3-soft.out), and two renders inside one launch read
 *  byte-identically on either backend. The same mechanism explains the same-pose distances the
 *  comment above records (0 differing against 120 differing for one pose). */
export const PINNED_BACKEND = 'swiftshader';

/** The one predicate every backend check of this harness runs through, so a session cannot
 *  print a backend verdict in one place and refuse in another (issue #58 defect 1).
 *  `reads` are the `WEBGL_debug_renderer_info` strings the page actually reported. */
export const backendVerdict = (reads, backend = PINNED_BACKEND) => {
  assert(Array.isArray(reads), 'backendVerdict was given no list of page renderer strings to evaluate');
  assert(typeof backend === 'string' && backend.length > 0, 'backendVerdict was given no backend to compare the reads against');
  const mark = backend.toLowerCase();
  const raw = reads.map((r) => String(r ?? ''));
  const off = [...new Set(raw.filter((r) => !r.toLowerCase().includes(mark)))];
  const distinct = [...new Set(raw)];
  return { reads: raw.length, off, distinct, ok: raw.length > 0 && off.length === 0 };
};

/** A per-process handle the GL driver prints into a console warning: identical
 *  warning text, a different number in every process (issue #43 measured
 *  `[.WebGL-0xafc00379a00]` against `[.WebGL-0x134400e6de00]` for one run pair). */
const PROCESS_HANDLE = /0x[0-9a-f]{6,}/gi;

/** A floor compares a number. A measurement that does not carry it was never taken, and a
 *  formatter printing a verdict for it would state a law that ran nowhere (slice 8P, issue #58:
 *  tmp/v8-8od-shots-r1.out:48 printed `clears the published floors (at most 0.5% ..., worst
 *  luminance delta at most 60)` for a comparison compareLine had not evaluated at all, and the
 *  same record refused at line 60 with the measurement at 146). */
const number = (what, field, value) => {
  assert(typeof value === 'number' && Number.isFinite(value),
    `${what} holds a floor on "${field}" against a measurement carrying ${JSON.stringify(value)}: that measurement was never taken`);
  return value;
};

/** The floors one pixel comparison is held to, evaluated against the measurement - and for the
 *  paired floors, against the measurement they are a distance to or a distance from. Every
 *  entry is `{ floor, claim }`: `floor` is the key the caller's refusal text is keyed on,
 *  `claim` is the floor phrased as a floor (never as the numbers measured, so a verdict line
 *  stays hashable).
 *
 *  Three shapes, because the measurements ask three different questions:
 *  - `pctMin` / `maxDeltaMin` - the two pictures must be far apart (the discriminating pair).
 *  - `pctSlack` / `slack` - the two distances must be the same distance (the round trip).
 *  - `pctMargin` / `maxDeltaMargin` - this pair may not travel further than its control did
 *    in the same run, by more than the published margin (slice 8P-2, issue #58 defect 2: the
 *    spark pair used to hold an absolute ceiling of the same size as this machine's own
 *    same-pose render distance, which measured 0 of 101626 samples in six of seven runs and
 *    596 samples / delta 191 in a load-8 run - tmp/v8-8od-pixelnoise.out and
 *    tmp/v8-8i-shots.out. A ceiling that sits inside the noise of the thing it measures is
 *    not a law, it is a coin toss). */
export const compareVerdict = (cmp, floors, paired = null) => {
  assert(cmp && typeof cmp === 'object', 'a pixel comparison was asked for a verdict with no comparison to evaluate');
  number('a pixel comparison', 'of', cmp.of);
  const met = [];
  const missed = [];
  // `measured` and `limit` ride along so a refusal can quote the number behind the missed
  // floor instead of the caller re-deriving it - which is what drifted in the old gate.
  const at = (floor, claim, ok, measured, limit) => (ok ? met : missed).push({ floor, claim, measured, limit });
  const pct = number('a pixel comparison', 'pct', cmp.pct);
  const worst = number('a pixel comparison', 'maxDelta', cmp.maxDelta);
  if (floors.pctMin !== undefined)
    at('pctMin', `at least ${floors.pctMin}% of the samples differing`, pct >= floors.pctMin, pct, floors.pctMin);
  if (floors.maxDeltaMin !== undefined)
    at('maxDeltaMin', `worst luminance delta at least ${floors.maxDeltaMin}`, worst >= floors.maxDeltaMin, worst, floors.maxDeltaMin);
  if (floors.pctSlack !== undefined) {
    const apart = Math.abs(pct - number('the paired pixel comparison', 'pct', paired?.pct));
    at('pctSlack', `differing percentage within ${floors.pctSlack} points of the paired measurement`,
      apart <= floors.pctSlack, +apart.toFixed(4), floors.pctSlack);
  }
  if (floors.slack !== undefined) {
    const apart = Math.abs(worst - number('the paired pixel comparison', 'maxDelta', paired?.maxDelta));
    at('slack', `worst luminance delta within ${floors.slack} of the paired measurement`,
      apart <= floors.slack, apart, floors.slack);
  }
  if (floors.pctMargin !== undefined) {
    const past = pct - number('the paired pixel comparison', 'pct', paired?.pct);
    at('pctMargin', `differing percentage at most ${floors.pctMargin} points past the paired measurement`,
      past <= floors.pctMargin, +past.toFixed(4), floors.pctMargin);
  }
  if (floors.maxDeltaMargin !== undefined) {
    const past = worst - number('the paired pixel comparison', 'maxDelta', paired?.maxDelta);
    at('maxDeltaMargin', `worst luminance delta at most ${floors.maxDeltaMargin} past the paired measurement`,
      past <= floors.maxDeltaMargin, past, floors.maxDeltaMargin);
  }
  if (floors.pctMax !== undefined)
    at('pctMax', `at most ${floors.pctMax}% of the samples differing`, pct <= floors.pctMax, pct, floors.pctMax);
  if (floors.maxDeltaMax !== undefined)
    at('maxDeltaMax', `worst luminance delta at most ${floors.maxDeltaMax}`, worst <= floors.maxDeltaMax, worst, floors.maxDeltaMax);
  assert(met.length || missed.length, 'compareLine was given no published floor to state');
  return { met, missed };
};

/** A verdict is a measurement's floors already evaluated. `compareLine` and `shotLine` accept
 *  either the floors or such a verdict, because a gate that prints from one evaluation and
 *  refuses from another can print a clearance it then refuses (slice 8P-2, issue #58 defect 1). */
const verdictOf = (evaluate, floors) => (
  floors && Array.isArray(floors.met) && Array.isArray(floors.missed) &&
  [...floors.met, ...floors.missed].every((e) => e && typeof e.claim === 'string')
    ? floors : evaluate()
);

/** A verdict's text: the floors it reached, or the floors it missed - never the numbers. */
const verdictText = ({ met, missed }) => (missed.length
  ? `MISSES the published floors (${missed.map((m) => m.claim).join(', ')})`
  : `clears the published floors (${met.map((m) => m.claim).join(', ')})`);

/** The refusal text for one missed floor: the floor, the number measured, the limit it missed. */
export const refusal = (m) => `${m.claim}: measured ${m.measured} against the limit ${m.limit}`;

/** The floors one shot is held to, evaluated against the shot's own pixel read: the sample
 *  count, the lit coverage, and the flatness (`contrast` above 0) the line has always claimed. */
export const shotVerdict = (s, floors) => {
  const p = s && s.pixels;
  assert(p && typeof p === 'object', 'shotLine was asked for a verdict on a shot with no pixel read to evaluate');
  const met = [];
  const missed = [];
  const at = (floor, claim, ok, measured, limit) => (ok ? met : missed).push({ floor, claim, measured, limit });
  if (floors.samplesMin !== undefined)
    at('samplesMin', `at least ${floors.samplesMin} pixels sampled`,
      number('a shot read', 'samples', p.samples) >= floors.samplesMin, p.samples, floors.samplesMin);
  if (floors.litMin !== undefined)
    at('litMin', `at least ${(floors.litMin * 100).toFixed(0)}% lit`,
      number('a shot read', 'litFraction', p.litFraction) >= floors.litMin, p.litFraction, floors.litMin);
  // met it reads as the verdict the gate has always printed; missed it names the floor, so a
  // refusal says what was not reached instead of repeating the claim it just broke.
  const contrast = number('a shot read', 'contrast', p.contrast);
  const flat = contrast > 0;
  const flatClaim = flat ? 'not flat' : 'contrast above zero';
  at('contrastAboveZero', flatClaim, flat, contrast, 0);
  return { met, missed };
};

/**
 * The stable shot line: buffer, sample count and the verdicts the shot's own floors reach.
 * Nothing else - not the coverage, not the lit span, not the luminance trio.
 *
 * The luminance min/max/contrast left the line (slice 8F-5c). Two runs of the gate at one head,
 * both `SHOTS OK` at exit 0, differed on one line: `shot fluids ... luminance 0..251.2 contrast
 * 251.2` against `0..253.9 contrast 253.9` (tmp/v8-8f5c-pair-a.out against
 * tmp/v8-8f5c-pair-b.out). That shot's pose is pinned at crank 0 with rpm 0 and its camera is
 * snapped (src/ui/cameraRig.js:148), so the picture is a function of the pose alone; the ceiling
 * is `max` over the sampled grid (test/screenshots.mjs:478), and this gate's own determinism law
 * publishes up to 120 of 101626 samples flipping between two renders of one pose. No law of this
 * gate compares min or max - the only luminance law is `contrast <= 0`, a verdict the line states
 * as `not flat`.
 *
 * Slice 8F-5b's claim that the trio "has been identical in every recorded pair measured so far"
 * was true of the pairs measured then and is falsified by this one; it is corrected here rather
 * than left standing.
 *
 * The lit coverage percentage is not in it. It is a reading of a rendered frame, and slice
 * 8F-5 measured a PINNED pose moving: `shot inspect ... lit 38.0%` against `lit 38.1%` for
 * one pose at one head (tmp/v8-8f-pair-a.out against tmp/v8-8f-pair-b.out) and `lit 26.7%`
 * against `lit 26.8%` for shot ohv-cutaway (tmp/v8-8f3-shots5.out against
 * tmp/v8-8f3-shots6.out) - about 100 of 101626 sampled pixels crossing the lit threshold
 * between two renders of the same pose, which is the noise this gate's own determinism law
 * already publishes (up to 120 pixels, tmp/v8-8f2-shots2.out). What the coverage laws
 * compare is the coverage against the published floor, so the line states that verdict and
 * detailLine keeps the number.
 *
 * The lit span left the line for the same reason (slice 8F-5b). Two runs of the gate at one head
 * differed on exactly one line - `shot ohv-exploded ... lit span 513x1194` against `573x1194`
 * (tmp/v8-8f5-pair-a.out against tmp/v8-8f5-pair-b.out) - because the span is the bounding box of
 * pixels over the lit threshold (test/screenshots.mjs:480), and one sparse pixel at the extremity
 * of an exploded view crossing the threshold moves the box by 60 rows. No law of this gate
 * compares it; the claim it used to carry - that the gate's views are different pictures - is now
 * printed as the verdict the gate's own seven picture comparisons reach.
 *
 * A shot taken at a live rpm has no pose, so its luminance trio is a stopwatch
 * reading in the same sense (tmp/nc8f3b-restored-a.out `lit 27.6%` against
 * tmp/nc8f3b-restored-b.out `lit 27.7%`, ceilings 250.9 against 249.1): a live-rpm line
 * states the verdicts and nothing else. The floors come from the caller, which is where the
 * gate holds them.
 */
export const shotLine = (name, s, floors = {}) => {
  const base = `shot ${name.padEnd(9)} ${s.pixels.w}x${s.pixels.h} buffer, ${s.pixels.samples} samples`;
  const verdict = verdictOf(() => shotVerdict(s, floors), floors);
  if (LIVE_POSE.includes(name)) return `${base}, ${verdictText(verdict)} (live rpm, pose not pinned)`;
  return `${base}, ${verdictText(verdict)}`;
};

/** The volatile extras, for a human reading the gate rather than for a record. Everything a
 *  rendered frame can be asked and does not answer twice sits here: the PNG byte count, the
 *  pixel hash, the mean, the draw calls, the lit coverage (8F-5), the lit span (8F-5b) and the
 *  luminance trio (8F-5c). The record states the verdict each of those numbers' law reaches. */
export const detailLine = (name, s) => format(
  'detail %s %d bytes, pixel hash %d, mean %s, lit %s%%, lit span %dx%d, luminance %s..%s contrast %s, draw calls %d',
  name.padEnd(9), s.bytes, s.pixels.hash, s.pixels.mean, (s.pixels.litFraction * 100).toFixed(1),
  s.pixels.litSpan.rows, s.pixels.litSpan.cols, s.pixels.min, s.pixels.max, s.pixels.contrast,
  s.pixels.drawCalls,
);

/** One pixel comparison of two renders, printed as the verdict its floors reach against the
 *  measurement - never as the counts, which are stopwatch readings (see VOLATILE). The stable
 *  half (how many pixels the gate sampled) stays. Slice 8P (issue #58): the verdict is
 *  evaluated here, from `cmp` and `paired`, because the line a GATES.md row hashes is the
 *  claim itself - `tmp/v8-8od-shots-r1.out` hashed a clearance this gate refused 12 lines
 *  later in the same record. Slack and margin floors are distances to a paired measurement, so
 *  the pair is part of the call. `floors` may also be a verdict compareVerdict already reached
 *  from those floors: the gate prints and refuses from one evaluation (slice 8P-2). */
export const compareLine = (label, cmp, floors, paired = null) => {
  const verdict = verdictOf(() => compareVerdict(cmp, floors, paired), floors);
  return `pixels ${label}: ${cmp.of} sampled, ${verdictText(verdict)}`;
};

/** The same comparison's measured numbers, for a human reading the gate. */
export const compareDetail = (label, cmp) => format(
  'detail pixels %s: %d of %d sampled differing (%s%%), worst luminance delta %s, mean delta %s where a pixel moved',
  label, cmp.differing, cmp.of, cmp.pct, cmp.maxDelta, cmp.meanDelta,
);

/** One warning as it may be recorded: same text every process, handle removed. */
export const normalizeWarning = (text) => String(text).replace(PROCESS_HANDLE, '0xHANDLE');
