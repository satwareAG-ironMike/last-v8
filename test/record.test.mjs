// Recorded-stream determinism (issue #43): a hash a GATES.md row cites has to be a
// measurement a reviewer can reproduce. scripts/ledger-run.sh already strips node's own
// duration stamps for exactly that reason; this file gates the two gates that stamp
// their own output. The wall-clock half is measured fixed (two back-to-back
// scripts/procedural-audit.mjs runs are byte-identical); the half this file lands is
// test/screenshots.mjs, which printed the per-shot PNG byte count, the rasteriser's own
// pixel hash, the mean luminance and the draw-call count - numbers issue #43 measured
// moving run to run (307534 vs 307403 bytes, mean 34.523 vs 34.521, hash 2459187896 vs
// 382973736) - and pasted raw per-process GL driver handles into its warnings line.
//
// The contract: the recorded stream carries only what a law compares. The volatile
// numbers stay available behind `--detail` for a human reading the pictures, and a
// per-process handle normalizes to one stable token.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { LIVE_POSE, VOLATILE, backendVerdict, compareDetail, compareLine, detailLine, normalizeWarning, shotLine } from './support/record.mjs';

/** The two real handles issue #43 measured in two runs of the same gate. */
const HANDLE_A = 'log[rendering]: [.WebGL-0xafc00379a00]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall on vendor plugin';
const HANDLE_B = 'log[rendering]: [.WebGL-0x134400e6de00]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall on vendor plugin';

/** One measured shot record (tmp/v8-8f-shots-run1.out / run2.out of issue #43's tool):
 *  the volatile fields are the ones that differ between the two runs. */
const SHOT_A = {
  bytes: 307534,
  pixels: { w: 1278, h: 798, samples: 339624, litFraction: 0.34523, min: 6.4, max: 244.1, contrast: 237.7, mean: 34.523, hash: 2459187896, litSpan: { rows: 640, cols: 1100 }, drawCalls: 412 },
};
const SHOT_B = {
  bytes: 307403,
  pixels: { w: 1278, h: 798, samples: 339624, litFraction: 0.34521, min: 6.4, max: 244.1, contrast: 237.7, mean: 34.521, hash: 382973736, litSpan: { rows: 640, cols: 1100 }, drawCalls: 407 },
};

test('test/support/record.mjs names the fields a recorded run cannot carry', () => {
  for (const field of ['bytes', 'hash', 'mean', 'drawCalls'])
    assert.ok(VOLATILE.includes(field), `VOLATILE does not name "${field}", which issue #43 measured moving run to run`);
});

test('the default shot line carries only what a law compares, and two runs of one shot print it identically', () => {
  const a = shotLine('cutaway', SHOT_A);
  const b = shotLine('cutaway', SHOT_B);
  assert.equal(a, b, `the recorded shot line moved between two runs of the same pose:\n  ${a}\n  ${b}`);
  const shotField = { bytes: (s) => s.bytes, hash: (s) => s.pixels.hash, mean: (s) => s.pixels.mean, drawCalls: (s) => s.pixels.drawCalls };
  for (const field of Object.keys(shotField)) {
    assert.ok(VOLATILE.includes(field), `VOLATILE no longer names the shot field ${field}`);
    const raw = String(shotField[field](SHOT_A));
    assert.ok(!a.includes(raw), `the default shot line prints the volatile ${field} (${raw}):\n  ${a}`);
  }
  // the numbers the shot laws actually compare stay in the line
  for (const part of ['1278x798', '339624'])
    assert.ok(a.includes(part), `the default shot line dropped the measured ${part}:\n  ${a}`);
  // Amended again after measuring (slice 8F-5b): the lit span is a rendered-frame reading too.
  // Two runs of `node test/screenshots.mjs` at 1c87dcb differed on exactly one line -
  //   tmp/v8-8f5-pair-a.out  shot ohv-exploded ... luminance 0..245.3 contrast 245.3, lit span 513x1194
  //   tmp/v8-8f5-pair-b.out  shot ohv-exploded ... luminance 0..245.3 contrast 245.3, lit span 573x1194
  // - 60 rows of the bounding box of lit pixels, which is the extremity of a threshold: one
  // sparse pixel crossing it moves the box (test/screenshots.mjs:480 computes rows/cols as
  // r1-r0 / c1-c0). No law of this gate compares the span, so it is not a fact the record may
  // carry. (What this law used to claim about the luminance trio - that it "has been identical
  // in every recorded pair measured so far" - is falsified by slice 8F-5c below: the trio moved
  // too, and it is the same class of reading.)
  assert.ok(!/lit span/.test(a), `the default shot line prints the lit span, a bounding box no run reproduces:\n  ${a}`);

  // Amended after measuring (issue #43 slice 8F-5). The fixture above moves litFraction in
  // the fifth decimal, which the printed line rounds away, so this law could not see the
  // leak - the same blind spot this file already names for the live-rpm law. Two re-derivation
  // pairs of a PINNED pose moved:
  //   tmp/v8-8f-pair-a.out  shot inspect      1280x713 buffer, 101626 samples, lit 38.0% ... lit span 711x1278
  //   tmp/v8-8f-pair-b.out  shot inspect      1280x713 buffer, 101626 samples, lit 38.1% ... lit span 711x1278
  //   tmp/v8-8f3-shots5.out shot ohv-cutaway  ... lit 26.7%      (against tmp/v8-8f3-shots6.out `lit 26.8%`)
  // A lit coverage percentage is a reading of a rendered frame, and this gate's own
  // determinism law measures up to 120 of 101626 sampled pixels flipping between two renders
  // of ONE pose (tmp/v8-8f2-shots2.out). The verdict its coverage laws reach is the fact.
  const floors = { samplesMin: 1000, litMin: 0.05 };
  const pinned = (lit) => ({ pixels: { w: 1280, h: 713, samples: 101626, litFraction: lit, min: 0, max: 255, contrast: 255, mean: 40.1, hash: 2501190001, litSpan: { rows: 711, cols: 1278 }, drawCalls: 300 } });
  const one = shotLine('inspect', pinned(0.38), floors);
  const two = shotLine('inspect', pinned(0.381), floors);
  assert.equal(one, two, `the pinned shot line printed the lit coverage of two renders of one pose:\n  ${one}\n  ${two}`);
  assert.ok(/at least 1000 pixels sampled/.test(one) && /at least 5% lit/.test(one) && /not flat/.test(one),
    `the pinned shot line states no verdict for the coverage its laws compare, so the record carries a number no run reproduces and no law reads either:\n  ${one}`);
  // Amended a second time by slice 8F-5c, on the pair this slice was going to publish: two
  // runs at ea41c2c both printed `SHOTS OK` at exit 0 and still differed, on
  //   tmp/v8-8f5c-pair-a.out  shot fluids ... luminance 0..251.2 contrast 251.2
  //   tmp/v8-8f5c-pair-b.out  shot fluids ... luminance 0..253.9 contrast 253.9
  // - 2.7 points on the ceiling of a PINNED pose, on a shot whose camera is snapped
  // (src/ui/cameraRig.js:148 focusOn sets el = elGoal) and whose pose is pinned at crank 0
  // with rpm 0. The ceiling is `max` over the sampled grid (test/screenshots.mjs:478), i.e.
  // the brightest pixel that happens to land on the grid: the gate's own determinism law
  // measures up to 120 of 101626 samples flipping between two renders of one pose, and a
  // specular highlight at the sampling boundary is exactly the case that moves a max. No law
  // of this gate compares min or max - the only luminance law is `contrast <= 0` (flatness),
  // a verdict - so the trio is a third reading of the same class as the coverage and the span.
  const trio = (max) => ({ pixels: { w: 1280, h: 713, samples: 101626, litFraction: 0.38, min: 0, max, contrast: max, mean: 40.1, hash: 2501190001, litSpan: { rows: 711, cols: 1278 }, drawCalls: 300 } });
  const trioA = shotLine('fluids', trio(251.2), floors);
  const trioB = shotLine('fluids', trio(253.9), floors);
  assert.equal(trioA, trioB, `the pinned shot line printed the luminance ceiling two renders of one pose did not reproduce:\n  ${trioA}\n  ${trioB}`);
  assert.ok(!/luminance \d/.test(trioA), `the pinned shot line prints the luminance trio, a min/max/contrast a run does not reproduce and no law compares:\n  ${trioA}`);
  assert.ok(!/contrast \d/.test(trioA), `the pinned shot line prints a contrast number instead of the flatness verdict its one luminance law reaches:\n  ${trioA}`);
  for (const part of ['1280x713', '101626'])
    assert.ok(one.includes(part), `the pinned shot line dropped the measured ${part}:\n  ${one}`);
  assert.ok(!/lit \d/.test(one), `the pinned shot line still prints the lit coverage:\n  ${one}`);
  assert.ok(!/lit span/.test(one), `the pinned shot line still prints the lit span:\n  ${one}`);
});

// Slice 8F-5b. Dropping the lit span took the record's visible proof that this gate's views
// are different pictures, so the claim moves to where it already lives as a law: the gate
// compares its own pictures seven times (shots.home vs cutaway, cutaway vs bdc, fluids vs
// cutaway, exploded vs home, ohv vs ohv-cutaway, ohv vs ohv-exploded, sparkLit vs sparkOff)
// and refuses when two of them come out alike. That comparison is reproducible - two renders
// of ONE pose differ on up to 120 of 101626 samples (tmp/v8-8f2-shots2.out) while two
// different poses never collide - so its verdict is recordable and the number is not.
test('the gate records the view-distinctness verdict its own comparisons reach', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  const lines = src.split('\n');
  const at = lines.findIndex((l) => l.includes('const viewsDiffer ='));
  assert.ok(at >= 0, 'the gate compares its pictures in seven separate if-statements and never records the verdict they reach');
  const def = lines.slice(at, at + 5).join('\n');
  assert.ok(/shots\[a\]\.pixels\.hash === shots\[b\]\.pixels\.hash/.test(def), `the shared comparison does not actually compare the two pictures' pixels:\n  ${def}`);
  const calls = lines.filter((l) => /viewsDiffer\(/.test(l) && !l.includes('const viewsDiffer ='));
  assert.ok(calls.length >= 7, `the gate registers ${calls.length} picture comparisons, so the record's claim that its views differ covers fewer pictures than the gate takes`);
  for (const l of calls) {
    const at = lines.indexOf(l);
    assert.ok(/bad\.push|=> bad\.push|bad\)\.push/.test(l) || /bad\.push/.test(lines[at + 1]),
      `the comparison at line ${at + 1} records a pair but refuses nothing when the two pictures come out alike:\n  ${l}`);
  }
  assert.ok(/console\.log\(`views distinct:/.test(src), 'the gate prints no view-distinctness verdict, so the record carries no claim that its views are different pictures');
});

test('the volatile numbers stay readable, behind detailLine only', () => {
  const d = detailLine('cutaway', SHOT_A);
  for (const part of ['307534', '2459187896', '34.523', '412', '640x1100'])
    assert.ok(d.includes(part), `detailLine dropped ${part}:\n  ${d}`);
  assert.ok(/luminance 6\.4\.\.244\.1 contrast 237\.7/.test(d),
    `detailLine does not carry the luminance trio the shot line just lost:\n  ${d}`);
  for (const field of ['litSpan', 'min', 'max', 'contrast'])
    assert.ok(VOLATILE.includes(field), `VOLATILE does not name ${field}, so nothing in this suite says it left the record`);
});

test('a per-process GL driver handle normalizes to one stable token', () => {
  assert.equal(normalizeWarning(HANDLE_A), normalizeWarning(HANDLE_B), 'the two runs of the same driver warning printed different text');
  assert.ok(!/0x[0-9a-f]{6,}/.test(normalizeWarning(HANDLE_A)), `the per-process handle survived normalization: ${normalizeWarning(HANDLE_A)}`);
  assert.ok(normalizeWarning(HANDLE_A).includes('GL Driver Message'), `normalization threw the warning away: ${normalizeWarning(HANDLE_A)}`);
  assert.equal(normalizeWarning('console.warn: nothing volatile here'), 'console.warn: nothing volatile here', 'a plain warning was rewritten');
});

test('scripts/procedural-audit.mjs records byte-identically, the wall-clock half of issue #43', () => {
  const one = spawnSync(process.execPath, ['scripts/procedural-audit.mjs'], { encoding: 'utf8' });
  const two = spawnSync(process.execPath, ['scripts/procedural-audit.mjs'], { encoding: 'utf8' });
  assert.equal(one.status, 0, `the audit exited ${one.status}`);
  assert.equal(`${one.stdout}\n${one.stderr}`, `${two.stdout}\n${two.stderr}`, 'two runs of the static audit printed different text');
  assert.ok(!/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(one.stdout), `the audit header still stamps a wall clock:\n${one.stdout.split('\n')[0]}`);
});

test('a shot taken at a live rpm prints only what its laws compare, because its pose is not pinned', () => {
  assert.ok(LIVE_POSE.includes('running'), 'the formatter does not name the gate\'s live-rpm shot');
  // Measured on two runs of the restored gate (tmp/nc8f3b-restored-a.out against
  // tmp/nc8f3b-restored-b.out): the line that moved was
  //   shot running 1280x713 buffer, 101626 samples, lit 27.6%, lit span 672x1011 (live rpm, pose not pinned)
  //   shot running 1280x713 buffer, 101626 samples, lit 27.7%, lit span 672x1011 (live rpm, pose not pinned)
  // The earlier version of this law held litFraction and litSpan equal in its fixture and
  // then required them in the line, so it could not see the leak. At a live rpm the shutter
  // opens wherever the animation happened to be, so the lit coverage and the lit span are
  // stopwatch readings in exactly the sense the luminance trio already is.
  const floors = { litMin: 0.05, samplesMin: 1000 };
  const a = shotLine('running', { pixels: { w: 1280, h: 713, samples: 101626, litFraction: 0.276, min: 0, max: 250.9, contrast: 250.9, litSpan: { rows: 672, cols: 1011 } } }, floors);
  const b = shotLine('running', { pixels: { w: 1280, h: 713, samples: 101626, litFraction: 0.277, min: 0, max: 249.1, contrast: 249.1, litSpan: { rows: 673, cols: 1012 } } }, floors);
  assert.equal(a, b, `the live-rpm shot line moved between two runs of the gate:\n  ${a}\n  ${b}`);
  for (const part of ['250.9', '249.1', '250.9 contrast', '27.6%', '27.7%', '672x1011', '673x1012'])
    assert.ok(!a.includes(part), `the live-rpm shot line prints the pose-dependent ${part}:\n  ${a}`);
  for (const part of ['1280x713', '101626'])
    assert.ok(a.includes(part), `the live-rpm shot line dropped the measured ${part}:\n  ${a}`);
  assert.ok(/at least 5% lit/.test(a) && /at least 1000 pixels sampled/.test(a),
    `the live-rpm shot line states no published floor, so it records a number no law can re-derive and no verdict either:\n  ${a}`);
  // and a pinned pose keeps the same set: since slice 8F-5c the two forms differ only in the
  // live-rpm note. The earlier version of this assertion demanded `luminance 0..241.2 contrast
  // 241.2` in the pinned line; slice 8F-5c measured that ceiling move 251.2 -> 253.9 for a
  // pinned pose (tmp/v8-8f5c-pair-a.out against tmp/v8-8f5c-pair-b.out), so it is not a fact
  // either form may carry.
  const p = shotLine('cutaway', { pixels: { w: 1280, h: 713, samples: 101626, litFraction: 0.271, min: 0, max: 241.2, contrast: 241.2, litSpan: { rows: 672, cols: 1011 } } });
  assert.ok(!/luminance \d/.test(p) && !/contrast \d/.test(p), `the pinned shot line prints the luminance trio:\n  ${p}`);
  assert.ok(p.includes('not flat'), `the pinned shot line dropped the flatness verdict its one luminance law reaches:\n  ${p}`);
  // the live-rpm set must be exactly the shots the gate takes with the animation
  // running: the nearest preceding pin() is followed by a start() for a live shot
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  for (const name of LIVE_POSE) {
    const at = src.indexOf(`shots.${name} =`);
    assert.ok(at > 0, `the formatter names live shot "${name}", the gate never takes it`);
    const pinAt = src.lastIndexOf('await pin(', at);
    const between = src.slice(Math.max(0, pinAt), at);
    assert.ok(/start\(\)/.test(between), `the gate never starts the animation before shot "${name}", so it is not a live-rpm shot`);
    assert.ok(!/setSlowmo\((?!1\))/.test(between), `the gate slows the animation down before shot "${name}"`);
  }
});

// Slice 8F-5c wrote this law when the flatness read lived in the gate: every shot line had to
// sit within 12 lines of a `pixels.contrast <= 0`. Slice 8P-2 moves that read into the shared
// `shotVerdict`, because three shot blocks holding three copies of the same three floors is
// what let a record print a clearance and refuse it (tmp/v8-8od-shots-r1.out:48 against :60).
// The claim is unchanged - a printed verdict must be backed by a measurement - only where the
// measurement lives is not.
test('every shot line the gate prints is backed by the flatness measurement it states', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  const lines = src.split('\n');
  const calls = lines.map((l, i) => ({ l, i })).filter(({ l }) => /\bshotLine\(/.test(l) && !l.trim().startsWith('import'));
  assert.equal(calls.length, 1, `the gate prints ${calls.length} recorded shot lines; one shared shot helper has to print them all, so the floors cannot be written per block`);
  const at = calls[0].i;
  const block = lines.slice(Math.max(0, at - 14), at).join('\n');
  assert.ok(/shotVerdict\(/.test(block),
    `the shot line at line ${at + 1} prints a verdict the 14 lines above it never evaluated:\n  ${lines[at]}`);
  const rec = readFileSync('test/support/record.mjs', 'utf8');
  assert.ok(/contrast/.test(rec) && /not flat/.test(rec), 'shotVerdict no longer derives the flatness verdict from the measured contrast');
});

test('the screenshot gate carries a capture pass for the published fluid networks and the cam drive', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  // row A1-G5's title names three things the gate must measure off the live page:
  // the coolant jackets and passages, the oil galleries and drillings, and the
  // working cam drive. A pass for them reads the published networks in the page
  // and compares them with the drawn members, so the gate must import them there.
  assert.ok(/import\('\/src\/engine\/coolant\.js'\)/.test(src), 'the gate never reads src/engine/coolant.js in the page, so no law measures the published coolant members');
  assert.ok(/import\('\/src\/engine\/oil\.js'\)/.test(src), 'the gate never reads src/engine/oil.js in the page, so no law measures the published oil members');
  assert.ok(/import\('\/src\/engine\/drive\.js'\)/.test(src), 'the gate never reads src/engine/drive.js in the page, so no law measures the drawn chain against its published pitch');
  for (const clause of ['coolant', 'oil', 'drive'])
    assert.ok(src.includes(`bad.push(\`${clause}: `), `the gate prints no verdict line for the ${clause} capture pass`);
  // the fluid picture frames on the bounds the published networks report, not on a
  // typed point a reader cannot trace to a module
  assert.ok(/fluidBounds/.test(src), 'the gate never reads where the published fluids actually are');
  assert.ok(/focusCameraOn\([^)]*fb\.center/.test(src), 'the fluid capture frames on a typed point instead of the bounds the fluid members report');
  // the volatile set stays behind the guard at every call site
  const lines = src.split('\n');
  const calls = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes('detailLine(')) continue;
    calls.push(i);
    const guarded = lines[i].includes("process.argv.includes('--detail')")
      || (i > 0 && lines[i - 1].includes("process.argv.includes('--detail')"));
    assert.ok(guarded, `detailLine is called without a --detail guard at line ${i + 1}:\n  ${lines[i - 1]}\n  ${lines[i]}`);
  }
  assert.ok(calls.length > 0, 'the gate never calls detailLine');
});

test('a page read the gate parses must be stringified in the page: the harness already decodes what evaluate returns', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  // test/support/browser.mjs evaluates with returnByValue, so an object the page returns
  // arrives in Node already decoded. JSON.parse(await evalJs(...)) on such a read hands
  // JSON.parse the string "[object Object]": measured on this gate, it threw
  // `SyntaxError: "[object Object]" is not valid JSON` at the fluid census and the gate
  // died before it could print a verdict (tmp/v8-8f2-shots1.out, exit 1).
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.includes('JSON.parse(await evalJs(')) continue;
    assert.ok(l.includes('JSON.stringify('), `line ${i + 1} parses a page read the harness already decoded, and the page never stringifies it:\n  ${l.trim()}`);
  }
});

test('a page-read template that already invokes itself is never called a second time', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  // Every page-read template in this gate is a self-invoking IIFE (`const X = `(() => {
  // ... })()`;`), so the harness composition must pass it through, not call it again.
  // Measured: `(async () => JSON.stringify(await (${FLUIDS})()))()` evaluated in the page
  // as `Promise(...)` and threw `TypeError: (intermediate value)(...) is not a function`
  // at test/screenshots.mjs:953 (tmp/v8-8f2-shots2.out, exit 1, no verdict printed).
  const templates = [];
  for (const m of src.matchAll(/^const ([A-Z][A-Z0-9_]+) = `/gm)) {
    const open = m.index + m[0].length;
    const close = src.indexOf('`', open);
    assert.ok(close > 0, `the page template ${m[1]} is never closed`);
    templates.push({ name: m[1], invoked: /\)\s*$/.test(src.slice(open, close).trimEnd()) });
  }
  assert.ok(templates.length >= 3, `the gate holds ${templates.length} page templates, expected at least MEASURE, PIXELS and FLUIDS`);
  const lineOf = (at) => src.slice(0, at).split('\n').length;
  for (const t of templates.filter((x) => x.invoked)) {
    const needle = '${' + t.name + '}';
    for (let at = src.indexOf(needle); at >= 0; at = src.indexOf(needle, at + 1)) {
      const after = src.slice(at + needle.length, at + needle.length + 6);
      assert.ok(
        !/^\)\(/.test(after),
        `line ${lineOf(at)} calls the already-invoked page template ${t.name} a second time: ` +
        `${needle}${after}\n  ${t.name} is defined as a self-invoking IIFE, so the composition ` +
        'must not append another call',
      );
    }
  }
});

test('a pixel comparison records its verdict against the published floors, not the counts it measured', () => {
  // Two runs of this gate, one pinned pose each: the crank 0 -> 180 pair printed
  // `1619 of 101626 sampled pixels differ (1.5931%), mean delta 16.44` in
  // tmp/v8-8f-shots-fix3.out and `1663 ... (1.6364%) ... 16.1` in tmp/v8-8f2-shots2.out;
  // the round trip printed 1619 against 1763; two reads of one pinned pose printed
  // `0 differing, worst luminance delta 0` against `120 differing, worst luminance delta
  // 23`. Every one of those is inside the published tolerances, so none of them is a
  // fact about the pose - and a row citing a record carrying them cannot re-derive it.
  for (const field of ['differing', 'pct', 'maxDelta', 'meanDelta'])
    assert.ok(VOLATILE.includes(field), `VOLATILE does not name "${field}", which two runs of this gate measured moving`);

  const PAIR_A = { differing: 1619, of: 101626, pct: 1.5931, maxDelta: 201, meanDelta: 16.44 };
  const PAIR_B = { differing: 1663, of: 101626, pct: 1.6364, maxDelta: 201, meanDelta: 16.1 };
  const a = compareLine('cutaway pair 0deg->180deg', PAIR_A, { maxDeltaMin: 40 });
  const b = compareLine('cutaway pair 0deg->180deg', PAIR_B, { maxDeltaMin: 40 });
  assert.equal(a, b, `the recorded comparison line moved between two runs of one pose:\n  ${a}\n  ${b}`);
  for (const raw of ['1619', '1663', '1.5931', '1.6364', '16.44', '16.1', '201'])
    assert.ok(!a.includes(raw), `the recorded comparison line prints the measured ${raw}:\n  ${a}`);
  assert.ok(a.includes('101626'), `the recorded comparison line dropped the stable sample count:\n  ${a}`);
  assert.ok(a.includes('at least 40'), `the recorded comparison line does not name the floor it clears:\n  ${a}`);
  const held = compareLine('same pose twice', { differing: 0, of: 101626, pct: 0, maxDelta: 0, meanDelta: 0 }, { pctMax: 0.5, maxDeltaMax: 60 });
  assert.ok(held.includes('at most 0.5%') && held.includes('at most 60'), `the ceiling law's floors are not stated:\n  ${held}`);
  // the numbers stay readable behind compareDetail
  const d = compareDetail('cutaway pair 0deg->180deg', PAIR_A);
  for (const raw of ['1619', '1.5931', '201', '16.44'])
    assert.ok(d.includes(raw), `compareDetail dropped ${raw}:\n  ${d}`);

  // and the gate itself must not print a measured comparison number outside a --detail guard
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const guarded = l.includes("process.argv.includes('--detail')")
      || (i > 0 && lines[i - 1].includes("process.argv.includes('--detail')"));
    if (l.includes('console.log(') && /\.(differing|pct|maxDelta|meanDelta)\b/.test(l))
      assert.ok(guarded, `line ${i + 1} prints a measured pixel-comparison number into the recorded stream:\n  ${l.trim()}`);
    if (l.includes('compareDetail('))
      assert.ok(guarded, `line ${i + 1} prints the measured comparison detail without a --detail guard:\n  ${l.trim()}`);
  }
  assert.ok(src.includes('compareLine('), 'the gate prints no comparison verdict through the formatter');
});

test('a page eval names only what the page really has: THREE is not a global there', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  // The gate's page reads run in the page's global scope, where the module import is not
  // visible: THREE lives as window.__v8.THREE. Measured: `evalJs('window.__v8.focusCameraOn(
  // new THREE.Vector3(0, 0, -10.5), 34)')` threw `ReferenceError: THREE is not defined` and
  // the gate died before printing a verdict (tmp/v8-8f2-shots3.out, exit 1, after the fluid
  // census had already printed 94 of 94 coolant members and 4 chains).
  for (const [i, l] of src.split('\n').entries())
    assert.ok(
      !l.includes('evalJs(') || !/\bnew THREE\./.test(l),
      `line ${i + 1} builds "new THREE." inside a page eval, where THREE is not a global: ${l.trim().slice(0, 140)}`,
    );
  // a page template may use THREE only when it aliases it from the app surface first
  for (const m of src.matchAll(/^const ([A-Z][A-Z0-9_]+) = `/gm)) {
    const open = m.index + m[0].length;
    const close = src.indexOf('`', open);
    const body = src.slice(open, close);
    if (!/\bTHREE\./.test(body)) continue;
    assert.ok(/=\s*(v|window\.__v8)\.THREE/.test(body), `${m[1]} uses THREE without aliasing it from window.__v8`);
  }
});

test('test/screenshots.mjs prints its recorded stream through this formatter, the volatile set behind --detail', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  assert.match(src, /import \{[^}]*shotLine[^}]*\} from '\.\/support\/record\.mjs'/, 'the gate does not print its shot lines through the formatter');
  assert.ok(src.includes('shotLine('), 'the gate prints no formatted shot line');
  const lines = src.split('\n');
  const at = lines.findIndex((l) => l.includes('detailLine('));
  assert.ok(at >= 0, 'the gate never calls detailLine');
  // the volatile set may only reach the printed stream on the line that calls it,
  // or the one guarding it: a wider window would let an unguarded call slip in
  const guarded = lines[at].includes("process.argv.includes('--detail')")
    || (at > 0 && lines[at - 1].includes("process.argv.includes('--detail')"));
  assert.ok(guarded, `detailLine is called without a --detail guard on its line or the one above it:\n  ${lines[at - 1]}\n  ${lines[at]}`);
  // the raw per-process handle must not reach the recorded stream
  assert.ok(!/warnings\.slice\(0, 3\)\.join/.test(src), 'the gate still pastes raw warnings into its output');
});

test('the screenshot gate boots the OHV build through the address, not only the default', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  // Rows A1-G5 ("... in DOHC and in OHV") and P1-G6 ("the OHV valvetrain in CUTAWAY and
  // EXPLODED") name a build this gate has never booted. Its CHECK string is pinned by
  // gate-sig=c5527127c3f7ff77, so the pass has to live in this same file and reach the
  // other build the way a reader does: the address.
  assert.ok(/query:\s*'\?variant=ohv'/.test(src), 'the gate never boots /?variant=ohv, so row P1-G6\'s OHV clause and row A1-G5\'s "in DOHC and in OHV" are ungated by its own CHECK');
  assert.ok(/standDatums\('ohv'\)/.test(src), 'the OHV pass never reads this build\'s own floor datum from src/engine/layout.js, so nothing measures what the OHV stand is built on');
  for (const f of ['14-ohv.png', '15-ohv-cutaway.png', '16-ohv-exploded.png'])
    assert.ok(src.includes(f), `the gate writes no ${f}: the OHV build is never pictured in CUTAWAY or EXPLODED`);
  // every OHV count has to come from the module that publishes it, never from a number
  // typed into the gate: a typed 16 would keep passing while the engine changed underneath
  // The calls have to sit in the block that READS the published lists. Measured by the
  // control driver: a poke that replaced ohvLifters().lifters with a typed array still
  // passed this law, because the same name also appears in the refusal message - a law
  // that searches the whole file gates nothing.
  const at = src.indexOf('const published = {');
  assert.ok(at > 0, 'the OHV pass has no single block where the published lists are read, so a count can be typed anywhere and no law sees it');
  const read = src.slice(at, src.indexOf('};', at));
  for (const [call, what] of [['ohvLifters(', 'the 16 lifters and their bores'], ['ohvCamLayout(', 'the central cam\'s journals, lobes and necks'], ['ohvLifterGallery(', 'the cast gallery ribs']])
    assert.ok(read.includes(call), `the OHV pass never calls ${call} where it reads the published lists, so ${what} is a typed number in the gate rather than a published one:\n  ${read}`);
});

test('the OHV pass prints its valvetrain census and refuses a gap the live tree contradicts', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  // Slice 8J (issue #51 option A): this pass used to print 0 valves and 0 springs and
  // name the gap in the record. The row is drawn now, so the law pins the measurement
  // and both refusals - a family pendingHardware still names while the live tree draws
  // it, and a gap the live tree draws none of and leaves unlisted.
  assert.ok(/ohv valvetrain: /.test(src), 'the gate writes no OHV valvetrain census line');
  const census = (src.match(/^\s*console\.log\(`ohv valvetrain: [^\n]*/gm) || []);
  assert.equal(census.length, 1, `the gate prints ${census.length} OHV census lines, expected one`);
  for (const field of ['lifters', 'gallery', 'journals', 'lobes', 'necks'])
    assert.ok(census[0].includes(`\${ohv.counts.${field}}`), `the OHV census does not count ${field}`);
  for (const field of ['valves', 'springs'])
    assert.ok(census[0].includes(`\${drawnOhv.${field}}`), `the OHV census does not count the drawn ${field} the gap clause refuses on`);
  assert.ok(census[0].includes('${ohv.counts.valves}'), 'the census does not print the valve meshes the drawn rows are made of');
  const at = src.indexOf('const drawnOhv = {');
  assert.ok(at > 0, 'the gate has no single block where the drawn OHV families are measured, so a count can be typed anywhere and no law sees it');
  const read = src.slice(at, src.indexOf('};', at) + 2);
  for (const field of ['valveRows', 'springs', 'pushrods', 'rockers', 'covers'])
    assert.ok(read.includes(`ohv.counts.${field}`), `the drawn-family block does not measure ${field} off the live tree`);
  // Same control finding as the published-read block: the name also stands in a comment and
  // in the printed label, so a law that only searches for it passes even when the read is
  // gone (measured: the poke ohv-pending-not-read replaced the read with ([])) .
  assert.ok(/const pendingOhv = \(SPEC\.variants\.ohv\.pendingHardware \|\| \[\]\)\.map\(\(p\) => p\.family\);/.test(src), 'the OHV pass never reads the pending hardware families this build publishes into a variable the gap clause can check:');
  // Scoped to the call sites, because the loose form of both clauses was measured
  // dead: neutralising the refusal to `if (false && pendingOhv.includes(family) ...)`
  // kept the bare substring and the law stayed green (tmp/v8-8j-ctlshots-gap-drawn-refusal-gone.out,
  // tmp/v8-8j-ctlshots-gap-unlisted-refusal-gone.out). A law that greps a substring a
  // disabled statement still contains gates nothing.
  assert.ok(/if \(pendingOhv\.includes\(family\) && n > 0\)\s*\n\s*bad\.push\(/.test(src), 'the gate does not refuse a family pendingHardware names owed while the live tree draws it: the list has to be the measured gap');
  assert.ok(/if \(!pendingOhv\.includes\(family\) && n === 0\)\s*\n\s*bad\.push\(/.test(src), 'the gate does not refuse a gap the live tree draws none of and pendingHardware does not name: an undeclared gap is invisible in the record');
  // The four cam covers this build inherits from the shared head casting are not the
  // rocker covers pendingHardware names, and the record has to say which is which.
  // Anchored at the line start for the same reason: commenting the print out kept the
  // text and the loose law stayed green (tmp/v8-8j-ctlshots-housings-line-gone.out).
  const housings = (src.match(/^\s*console\.log\(`ohv cam housings drawn today: [^\n]*/gm) || []);
  assert.equal(housings.length, 1, `the gate prints ${housings.length} cam-housing lines at a line start, expected the one naming the inherited cam covers and the owed rocker covers`);
  assert.ok(housings[0].includes('${ohv.counts.camCovers}') && housings[0].includes('${drawnOhv.covers}'), 'the cam-housing line does not print both the inherited cam covers and the drawn rocker covers');
});

test('every OHV shot follows a pinned crank pose, never a wall clock', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  const at = src.indexOf("query: '?variant=ohv'");
  assert.ok(at > 0, 'there is no OHV page to check');
  const block = src.slice(at);
  // Measured: the OHV home shot printed `lit 27.7%` in tmp/v8-8f3-shots3.out and
  // `lit 27.2%` in tmp/v8-8f3-shots4.out - every other line byte-identical - because the
  // capture followed sleep(1400) on a page measured at 1.6 fps. A wall clock is not a pose.
  for (const f of ['14-ohv.png', '15-ohv-cutaway.png', '16-ohv-exploded.png']) {
    const i = block.indexOf(`'${f}'`);
    assert.ok(i > 0, `no ${f} shot to check`);
    const before = block.slice(Math.max(0, i - 90), i);
    assert.ok(/await pin\(0\);/.test(before), `${f} is captured without a pinned pose right before it:\n  ${before.slice(-120)}`);
    assert.equal(/await sleep\(\d+\);/.test(before), false, `${f} follows a wall-clock sleep instead of a measured frame count:\n  ${before.slice(-120)}`);
  }
  assert.ok(/const takePin = /.test(src), 'the frame-count pin guard is not a shared helper, so the two builds can drift apart');
  // The count is not typed: it is the number of page blocks this gate opens, so a block
  // added later has to take the guard too (slice 8F-4 opens a third block for the spark
  // pictures; the law used to name "both builds" and could not see a third one).
  const pages = (src.match(/await withPage\(/g) || []).length;
  const pinned = (src.match(/const pin = takePin\(evalJs\);/g) || []).length;
  assert.equal(pinned, pages, `the frame-count pin guard is taken by ${pinned} of ${pages} page blocks: every block that captures a picture has to take it from the shared helper`);
});

// issue #43, measured on slice 8F-3's own re-derivation pair at 500d800:
//   tmp/v8-8f3-shots5.out  shot ohv-cutaway 1280x713 buffer, 101626 samples, lit 26.7%, luminance 0..245.4 contrast 245.4, lit span 666x795
//   tmp/v8-8f3-shots6.out  shot ohv-cutaway 1280x713 buffer, 101626 samples, lit 26.8%, luminance 0..245.4 contrast 245.4, lit span 666x795
// (2bcd9a5c255536dce24154bde1ed5034252fb543beafc24366e095ac0aac3ca0 against
//  f0f97549a3b337a382f68e4943fc5e9af0f98e4f20753c05474b3a2eeceb2781, diff = 2 lines). The
// frame-count pin from the previous commit fixed the assembled shot; the CUTAWAY shot still
// moved. The cause is in the product's own view code, read from src/ui/viewControls.js:
// line 296 builds the section from `cutawaySpecs({ lift: lift * fraction })` and line 525
// re-derives `plane.constant` from `lift * fraction`, while line 511-513 approach
// `fraction` to its goal one frame at a time (`fraction += (goal - fraction) * k`). So a
// section built or captured while the transition is still in flight stands at a height that
// depends on how much wall clock elapsed - a different cut of the casting, a different lit
// fraction, the same buffer and the same lit span.
test('a view transition is settled before a pinned capture, and a pinned capture follows no wall clock', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  assert.ok(/const takeSettle = /.test(src), 'there is no shared settle guard: the gate waits for a stopwatch instead of for the view transition to reach its published goal');
  const pagesSettle = (src.match(/await withPage\(/g) || []).length;
  const settled = (src.match(/const settle = takeSettle\(evalJs\);/g) || []).length;
  assert.equal(settled, pagesSettle, `the settle guard is taken by ${settled} of ${pagesSettle} page blocks: every block that captures a picture has to wait for the view transition from the shared helper`);

  // 1. every capture of a pinned pose is preceded by a pin and by nothing measured in ms
  for (const m of src.matchAll(/await pin\((?:[^)]*)\);\n\s*shots\.[^\n]*= \{[^\n]*\('(\d[^']+\.png)'/g)) {
    const file = m[1];
    const before = src.slice(Math.max(0, m.index - 260), m.index);
    assert.equal(/await sleep\(\d+\);/.test(before), false, `${file} is captured after a wall-clock sleep inside the pinned window:\n  ${before.slice(-160)}`);
  }

  // 2. every CUTAWAY switch is followed by the settle guard before the next capture
  for (const m of src.matchAll(/cutaway\(true\)/g)) {
    const after = src.slice(m.index, m.index + 700);
    assert.ok(/await settle\(\)/.test(after), `a cutaway switch at offset ${m.index} captures without settling the view transition first, and src/ui/viewControls.js:296 builds the section from lift * fraction:\n  ${after.slice(0, 220)}`);
    const untilCapture = after.slice(0, after.indexOf("await shot(") > 0 ? after.indexOf("await shot(") : after.length);
    assert.equal(/await sleep\(\d+\);/.test(untilCapture), false, `a cutaway switch waits on a wall clock before its capture:\n  ${untilCapture.slice(0, 220)}`);
  }
});

// Row P1-G6 names "the spark visible in CUTAWAY at 1/10 and 1/50". Measured gap: this gate
// has plug MATERIAL laws (the GLOW_SPECS exemption above) and never calls setSlowmo with
// either factor, so no picture at those speeds exists and no law reads a plug flash out of a
// rendered frame. The authorities this law names are the product's own: src/render/plugs.js:102
// names the tip mesh plug-cyl{N}-flash, :93-94 clones its material per plug, :119-120 writes
// opacity = progress < 0 ? 0 : 1 - progress, src/main.js:280 feeds it state.theta and
// state.advance().total, src/engine/ignition.js:62 publishes the crank angle the spark fires at,
// src/engine/timing.js:92 publishes the burn window, and src/engine/animation.js:54-56 clamps
// slowmo to 0.02..1 - so 1/50 is the slowest picture this product can render, not a speed
// chosen here.
test('the screenshot gate pictures the spark in CUTAWAY at the two slowmo factors row P1-G6 names, and reads the flash from the timing module', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  for (const f of ['1 / 10', '1 / 50'])
    assert.ok(src.includes(`setSlowmo(${f})`), `the gate never calls setSlowmo(${f}), so row P1-G6's clause "the spark visible in CUTAWAY at 1/10 and 1/50" has no picture behind it`);
  for (const f of ['17-cutaway-spark-10.png', '18-cutaway-spark-50.png', '19-cutaway-spark-off.png'])
    assert.ok(src.includes(f), `the gate writes no ${f}: the lit frame, the same pose at the clamp floor, or the same tip past its burn window is never pictured`);
  // Every clause below is scoped to the CALL SITE, not to the bare name. Measured on the
  // first control pass (tmp/8f4-controls.mjs): a clause that greps the file for a name which
  // also sits in a comment or in the gate's own refusal text stays green after the call is
  // deleted - the same class of dead gate this file already names for the OHV reads, and here
  // `GLOW_TIP = /^plug-cyl(\d+)-flash$/` in the older glow audit satisfied the tip-name clause
  // while the spark read itself was gone.
  assert.ok(/const SPARK_READ = /.test(src), 'there is no spark read: the flash is asserted in the gate rather than measured off the live tree');
  assert.ok(/TIP_NAME\.test\(t\.name\)/.test(src), 'the gate never checks the mesh it read against the name src/render/plugs.js:102 gives the tip glow (plug-cyl{N}-flash), so the read could come from any object');
  assert.ok(/opacity: o\.material\.opacity/.test(src), 'the gate never reads a glow opacity off the live material, so the flash is typed rather than measured (src/render/plugs.js:119-120 writes it there)');
  assert.ok(/theta: v\.state\.theta,/.test(src), 'the gate truncates the crank angle it reads, so the pose is compared against a burn window the gate itself rounded (measured: a 6-decimal theta of 609.485714 sits outside the window src/engine/timing.js opens at 720 - totalAdvance, and the gate refused its own lit frame)');
  assert.ok(/slowmo: v\.state\.slowmo,/.test(src), 'the gate never reads the page live slowmo factor, so the speed in the record is a number typed here rather than the factor the animation is really running at (src/engine/animation.js:54)');
  assert.ok(/const progress = firingProgress\(cyl, t\.theta, adv\);/.test(src), 'the gate does not take the burn window from src/engine/timing.js for the angle it read, so the progress it expects is typed here');
  assert.ok(/const sparkAt = sparkAngle\(sparkCyl, SPARK_RPM, SPARK_THROTTLE\);/.test(src), 'the gate does not take the spark instant from src/engine/ignition.js for the cylinder it pictures, so the pose is a typed crank angle');
  assert.ok(/const adv = totalAdvance\(SPARK_RPM, SPARK_THROTTLE\);/.test(src), 'the gate does not take the advance from src/engine/ignition.js, so the window it checks is a typed number');
  assert.ok(/v\.SPEC\.plug\.glowR \* \(h \/ 2\)/.test(src), 'the region the flash is measured in is not the published glow sphere projected through the page camera (SPEC.plug.glowR), so a pixel box was invented here');
  assert.ok(/plane\.distanceToPoint\(p\)/.test(src) && /t\.planeDist > 0/.test(src), 'the gate types which plugs the CUTAWAY section keeps instead of measuring it off the published plane, so it could picture a flash on a side the section removes');
  // Amended after measuring (tmp/spark-probe20.mjs -> tmp/spark-probe20.out): two renders of ONE
  // pinned pose at ONE speed already differ on 21 of 101626 sampled pixels (worst luminance
  // delta 35) and two renders at 1/50 differ on 82, so demanding one hash for both spark frames
  // is not a claim this product's rasteriser can be held to - this gate's own determinism law
  // compares against published floors (0.5% of samples, delta 60) for exactly that reason. The
  // claim row P1-G6 makes is about the flash, and the flash is measured bit-exact: disc 187.92
  // against ring 41.42 at 1/10 and the same numbers at 1/50 (tmp/v8-8f4-shots1.out).
  assert.ok(src.includes('shots.sparkSlow.pixels.diff'), 'the gate does not compare the 1/10 picture with the 1/50 picture sample to sample, so a flash that depends on the wall clock instead of the crank angle would pass');
  // Slice 8P-2 moved the floor statement out of a per-comparison `compareLine(...)` call into
  // the gate's one shared pixel helper (issue #58 defect 1: two writes of one floor let one
  // record print a clearance and refuse it). The claim is unchanged - the pair has to be
  // printed against a published floor - only where that floor lives is not.
  assert.ok(/pixelGate\('spark pair 1\/10 vs 1\/50[^)]*PIXEL_FLOORS\.sparkPair/.test(src), 'the spark pair is compared without a published floor to state, so the record would print counts a reviewer cannot re-derive (issue #43)');
  // Amended after the live control (tmp/8f4-live-control.sh -> tmp/v8-8f4-nc-live.out): with
  // the depth test put back on the published spark family the flash dims from 187.92 to 172.6
  // (that control ran before the backend was pinned, so both numbers are ANGLE-on-GL
  // readings; the pinned backend's pair is 183.91 against 172.84) and the gate still printed
  // READS, refusing only on the RING (41.42 against 41.37 in one
  // run). The ring is background around the glow sphere and is not bit-exact between renders -
  // the fixed build itself printed 41.42 and 41.37 for one pose (tmp/v8-8f4-shots1.out,
  // tmp/v8-8f4-shots2.out) - so only the disc, the flash's own light, is held to equality, and
  // "disc > ring" alone is a relative test a dimmed flash passes: the lit disc also has to
  // clear the floor this row publishes. As of slice 8R that floor is derived on the backend
  // the harness pins: 183.91 lit against 172.84 with the same cull put back on that backend
  // (tmp/v8-8r-w3-soft.out), because the 187.92 this comment opens with is the ANGLE-on-GL
  // reading of the same pose and the same tree (tmp/v8-8r-w3-default.out).
  // Amended a second time after measuring (slice 8F-5). The disc was held to a 0.01-point
  // equality on the belief that the flash's own light is bit-exact. It is not: five recorded
  // runs of one pinned pose at one head read 187.92 / 187.92 (tmp/v8-8f4-shots2.out),
  // 187.92 / 187.92 (tmp/8f4-live-floor.log), 187.93 / 187.92 (tmp/v8-8f-pair-a.out) and
  // 188.15 / 187.92 (tmp/v8-8f-pair-b.out) - a 0.23-point spread between the 1/10 and the
  // 1/50 frame of the SAME pose, and the equality clause made this row's own CHECK refuse a
  // correct build twice on that spread (exit 1, "the flash's own light depends on the frame
  // rate"). Same class as the ring clause below: the number is a reading of a rendered frame.
  const cmp = src.match(/Math\.abs\(lit\.disc\.mean - slow\.disc\.mean\)\s*(>|<=)\s*([A-Za-z_][\w]*)/);
  assert.ok(cmp, 'the gate never compares the flash\'s measured light at 1/10 against its light at 1/50, which is the crank-not-wall-clock claim row P1-G6 makes');
  assert.equal(cmp[2], 'SPARK_DISC_TOLERANCE', `the two frame rates are held to ${cmp[2]} instead of to a published tolerance this row can name and re-derive`);
  assert.ok(/const SPARK_DISC_TOLERANCE = \d+(?:\.\d+)?;/.test(src), 'there is no published tolerance for the flash\'s light between frame rates, so the number is typed at the comparison');
  assert.ok(!/lit\.disc\.ringMean - slow\.disc\.ringMean/.test(src), 'the gate holds the ring around the glow sphere to equality too, and the ring is background the rasteriser does not reproduce bit-exactly (measured: 41.42 against 41.37 for one pose, tmp/v8-8f4-shots1.out against tmp/v8-8f4-shots2.out) - the clause would gate the rasteriser rather than the flash');
  assert.ok(/SPARK_DISC_FLOOR/.test(src) && /lit\.disc\.mean >= SPARK_DISC_FLOOR/.test(src), 'the lit tip is never held to an absolute published floor, so a flash the metal culls down to 172.6 still prints READS against a 41-point ring (tmp/v8-8f4-nc-live.out)');
  // Same scoping for the three comparisons that make "visible", "decays" and "the flash
  // changed the picture" measurements. Measured in the loose control phase: deleting the
  // ring comparison stayed green because `lit.disc.mean > off.disc.mean` still matched
  // `\.disc\.mean > `, and deleting the lit-against-off comparison stayed green because the
  // 1/50-against-off line still spelled `off.disc.mean`.
  assert.ok(/lit\.disc\.mean > lit\.disc\.ringMean/.test(src), 'the gate never compares the lit tip against the ring of pixels around it, so "visible in CUTAWAY" is never measured');
  assert.ok(/lit\.disc\.mean > off\.disc\.mean/.test(src), 'the gate never compares the lit tip against the same tip past its burn window, so a glow that simply stands there lit would pass');
  assert.ok(/slow\.disc\.mean > off\.disc\.mean/.test(src), 'the gate never requires the flash to read at the clamp floor 1/50 as well as at 1/10, so a flash that only survives at one frame rate would pass');
  assert.ok(/viewsDiffer\('sparkLit', 'sparkOff'/.test(src), 'the gate never compares the lit picture with the picture past the burn window, so a flash that changes nothing on screen would pass');
});

// Slice 8R (issue #91): every floor above compares readings taken on a rasteriser this harness
// never chose. Measured on ONE pinned pose, ONE camera pose (84.4, -117.6, 104.5) and ONE
// sample anchor (748, 391), the published spark disc reads 187.92 on "ANGLE (NVIDIA
// Corporation, NVIDIA GeForce RTX 3060/PCIe/SSE2, OpenGL ES 3.2)" (tmp/v8-8r-w3-default.out)
// and 183.91 on "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)),
// SwiftShader driver)" (tmp/v8-8r-w3-soft.out), and the published 185 sits between those two
// readings of the same tree. The 183.89 row P1-G6 refused on (tmp/v8-8qc-shots.out) is the
// SwiftShader one; two renders inside ONE launch read byte-identically on either backend
// (tmp/v8-8r-warrant2.out, tmp/v8-8r-w3-soft.out), so the spread is launch-to-launch backend
// choice, not the flash and not the anchor.
test('the screenshot harness pins the WebGL backend instead of letting chromium pick one per launch', () => {
  const src = readFileSync('test/support/browser.mjs', 'utf8');
  for (const flag of ['--use-gl=angle', '--use-angle=swiftshader'])
    assert.ok(src.includes(`'${flag}'`), `test/support/browser.mjs launches chromium without '${flag}', so the rasteriser the pixel floors were measured on is chromium's choice per launch (one pinned pose read 187.92 on ANGLE-on-GL and 183.91 on SwiftShader: tmp/v8-8r-w3-default.out against tmp/v8-8r-w3-soft.out)`);
});

test('the gate names the backend its floors derive from and refuses a pinned read taken on another', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  assert.ok(/const RASTER_BACKEND = PINNED_BACKEND;/.test(src), 'the gate publishes no backend its floors derive from, or publishes it as a second copy of the harness constant, so a published floor is a number measured on an unnamed or drifting rasteriser (issue #91)');
  assert.ok(/WEBGL_debug_renderer_info/.test(src) && /UNMASKED_RENDERER_WEBGL/.test(src), 'the gate never reads which rasteriser the page actually got, so it cannot tell a hardware-GL frame from a software-rasterised one');
  const at = src.indexOf('const takePin');
  assert.ok(at > 0, 'the gate has no takePin, so there is no single place every pinned read goes through');
  const body = src.slice(at, src.indexOf('const takeSettle', at));
  assert.ok(/backendVerdict\(/.test(body), 'takePin pins a crank pose without running the read through the harness backend predicate');
  assert.ok(/bad\.push/.test(body), 'takePin reads the backend but never refuses a read taken on a different one');
  const rep = src.indexOf('const reportBackend');
  assert.ok(rep > 0 && src.indexOf('backendVerdict(', rep) > 0 && src.indexOf('backendVerdict(', rep) < src.indexOf('};', rep), 'reportBackend does not state the session verdict through the same predicate takePin used, which is issue #58 defect 1 (one fact, two writers)');
});

// The predicate every backend check of this harness runs through, gated with the two strings
// the warrant read off the same page (slice 8R, issue #91): the ANGLE-on-GL backend of
// tmp/v8-8r-w3-default.out and the ANGLE-on-SwiftShader backend of tmp/v8-8r-w3-soft.out.
test('the harness backend predicate refuses the backend the floors were not measured on', () => {
  const GL = 'ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 3060/PCIe/SSE2, OpenGL ES 3.2)';
  const SWIFT = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)';
  const good = backendVerdict([SWIFT, SWIFT], 'swiftshader');
  assert.ok(good.ok, `the predicate refused the backend the floors derive from: ${JSON.stringify(good)}`);
  assert.equal(good.off.length, 0, `the predicate listed ${JSON.stringify(good.off)} as off-backend reads while every read was the pinned one`);
  const bad = backendVerdict([GL], 'swiftshader');
  assert.ok(!bad.ok, 'the predicate accepted ANGLE-on-GL, the backend that read 187.92 where the pinned one read 183.91 for one pinned pose (tmp/v8-8r-w3-default.out against tmp/v8-8r-w3-soft.out)');
  assert.deepEqual(bad.off, [GL], `the refusal does not name the backend it is refusing: ${JSON.stringify(bad.off)}`);
  assert.equal(bad.reads, 1, `the verdict counts ${bad.reads} reads for a one-read session`);
  assert.ok(!backendVerdict([], 'swiftshader').ok, 'the predicate accepts a session that never read a backend, so a gate that forgot to look reports clean');
  const mixed = backendVerdict([SWIFT, GL, SWIFT], 'swiftshader');
  assert.ok(!mixed.ok, 'the predicate accepts a session whose reads landed on two different rasterisers, which is what a mid-launch GPU fallback does to a pixel floor');
  assert.deepEqual(mixed.distinct.length, 2, `the verdict did not count the distinct backends: ${JSON.stringify(mixed.distinct)}`);
});


test('the recorded backend line carries the published token, not the driver string', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  const at = src.indexOf('console.log(`webgl backend');
  assert.ok(at > 0, 'the gate prints no backend line, so a recorded run never states which rasteriser its pixel floors were measured on');
  const line = src.slice(at, src.indexOf('\n', at));
  assert.ok(/RASTER_BACKEND/.test(line), `the backend line does not print the published token:\n  ${line}`);
  assert.ok(!/UNMASKED_RENDERER_WEBGL/.test(line), `the backend line pastes a per-launch driver string into a hashable record line, which is the volatile field issue #43 keeps out of the record:\n  ${line}`);
});

// Slice 8F-5, measured on the same pair the law above names. The tip line printed the disc and
// ring MEANS, and the means are what this rasteriser does not reproduce: 187.92 / 187.92 /
// 187.93 / 188.15 for the disc and 41.37 / 41.12 / 41.16 for the ring, for one pinned pose at
// one head (tmp/v8-8f4-shots2.out, tmp/8f4-live-floor.log, tmp/v8-8f-pair-a.out,
// tmp/v8-8f-pair-b.out). What every one of those runs did reproduce is the peak luminance and
// the pixel count of the measured region (255 over 13 px, 203.24 over 56 px), the plane
// distance, the projected radius, the opacity and the crank angle. The means stay readable,
// behind the same guard detailLine sits behind.
test('the recorded spark tip line carries the region and its verdicts, and the means only behind the guard', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  const at = src.indexOf('const tipLine = ');
  assert.ok(at > 0, 'the gate has no tipLine, so the spark region has one printed form and it cannot be split in two');
  const def = src.slice(at, src.indexOf('`;', at));
  assert.ok(def.length > 80, `tipLine is not a line builder:\n  ${def}`);
  for (const leak of ['${t.disc.mean}', '${t.disc.ringMean}'])
    assert.ok(!def.includes(leak), `the recorded tip line prints ${leak}: five runs of one pinned pose measured the disc between 187.92 and 188.15 and the ring between 41.12 and 41.37, so a hash of that transcript is a snapshot of the rasteriser (issue #43)`);
  for (const keep of ['${t.cyl}', '${t.opacity}', '${t.theta}', '${t.slowmo}', 't.planeDist', '${t.radiusPx}', '${t.disc.peak}', '${t.disc.samples}', '${t.disc.ringPeak}', '${t.disc.ringSamples}'])
    assert.ok(def.includes(keep), `the recorded tip line dropped ${keep}, which every one of those five runs reproduced:\n  ${def}`);
  assert.ok(/READS/.test(def) && /SPARK_DISC_FLOOR/.test(def), `the recorded tip line states no verdict against the published floor, so the record carries drifting numbers instead of the facts the laws reach:\n  ${def}`);
  const dAt = src.indexOf('const tipDetail = ');
  assert.ok(dAt > 0, 'the gate has no --detail form of the tip reading, so the means measured here would not be readable anywhere');
  const dDef = src.slice(dAt, src.indexOf('`;', dAt));
  for (const part of ['${t.disc.mean}', '${t.disc.ringMean}'])
    assert.ok(dDef.includes(part), `tipDetail dropped ${part}:\n  ${dDef}`);
  // The word and its label need a boundary. Measured at bf6464f the guard printed
  // `  detaillit 1/10 disc mean 187.92 over 13 px, ring mean 41.37 over 56 px, disc against ring
  // true` (tmp/v8-8f5d-detail.out:67-69): `detail` runs into the label, so the line has no field
  // between them - the reader built to quote these readings (tmp/8f5c-quote.py) matched 0 of the
  // 3 lines it needs with `^\s+detail\s+(lit 1/(10|50)|off)\s`.
  assert.ok(/^const tipDetail = \([^)]*\) => `detail \$\{label\}/.test(dDef),
    `tipDetail welds the word to its label, so the --detail tip line has no field boundary:\n  ${dDef}`);
  const lines = src.split('\n');
  let calls = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes('tipDetail(')) continue;
    calls++;
    const guarded = lines[i].includes("process.argv.includes('--detail')") || (i > 0 && lines[i - 1].includes("process.argv.includes('--detail')"));
    assert.ok(guarded, `tipDetail is called without a --detail guard at line ${i + 1}:\n  ${lines[i]}`);
  }
  assert.ok(calls >= 3, `the gate prints the tip detail for ${calls} of its three tip readings:\n  ${src.slice(at, at + 200)}`);
});

// src/ui/viewControls.js:477-490: explode() frames the camera on explodedBounds(), and
// explodedBounds() (:440-462) unions worldBox(engine) with every member's live worldBox -
// the pistons, rods and valves stand where the crank angle puts them. So a camera framing
// taken from those bounds is a measurement of the pose the crank is at. Measured: the gate
// ran the engine at 1800 rpm for 10-running.png, stopped, and called explode() with no pin
// in between, which set the whole 11-exploded.png picture by the angle the animation
// happened to stop at - tmp/nc8f3b-restored-a.out printed `shot exploded ... lit 17.1%`
// against tmp/nc8f3b-restored-b.out `lit 17.0%`, same buffer, same samples, same luminance
// ceiling 0..242.9, same lit span 567x1077.
test('a view framing taken from live part boxes is computed at a pinned pose, not at the angle a live run left the crank at', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  for (const m of src.matchAll(/window\.__v8\.explode\(\)/g)) {
    const at = src.lastIndexOf('await pin(', m.index);
    assert.ok(at > 0, `explode() at offset ${m.index} has no pinned pose anywhere before it`);
    const between = src.slice(at, m.index);
    assert.equal(/window\.__v8\.setRpm\(|window\.__v8\.start\(\)/.test(between), false,
      `explode() at offset ${m.index} frames the camera on explodedBounds() - live world boxes of the pistons, rods and valves - after the gate ran the animation again, so the framing is set by the angle a live run left the crank at:\n  ${between.slice(0, 400)}`);
  }
});

// ---- slice 8P (issue #58): a verdict has to be reached, not declared ----------------------
// Two recorded runs of test/screenshots.mjs at 287490a on one head refused their pixel gate
// while their own record line said the opposite:
//   tmp/v8-8od-shots-r1.out:48  pixels spark pair 1/10 vs 1/50 at one pinned pose: 101626
//     sampled, clears the published floors (at most 0.5% of the samples differing, worst
//     luminance delta at most 60)
//   tmp/v8-8od-shots-r1.out:60  SHOTS INCOMPLETE - the worst luminance delta between the 1/10
//     and the 1/50 frame of one pinned pose is 146
//   tmp/v8-8od-shots-r3.out:48 and :60 - the same pair, refused at 89.
// compareLine builds its text from the `floors` argument alone: it never reads `cmp`. So the
// line a GATES.md row hashes states a clearance the exit status contradicts - the dead-gate
// class this ledger already names, wearing the shape of a verdict. shotLine does the same with
// `not flat`: it pushes that claim unconditionally, and the flatness measurement lives in the
// caller (the slice 8F-5c law pinned the caller and left the formatter free to assert it).
test('a pixel comparison prints the verdict its floors reach against the measurement, not the floors it was handed', () => {
  const CEILING = { pctMax: 0.5, maxDeltaMax: 60 };
  // the spark pair as one of those two refusing runs measured it: 146 at one pixel
  const LOUD = { differing: 4, of: 101626, pct: 0.0039, maxDelta: 146, meanDelta: 116.5 };
  const loud = compareLine('spark pair 1/10 vs 1/50 at one pinned pose', LOUD, CEILING);
  assert.ok(!/clears the published floors/.test(loud),
    `a comparison whose worst delta is 146 against a ceiling of 60 still prints a clearance:\n  ${loud}`);
  assert.ok(/worst luminance delta at most 60/.test(loud),
    `the refusing line does not name the floor the measurement missed:\n  ${loud}`);

  // a percentage over its ceiling is refused the same way, and both misses are named
  const WIDE = { differing: 596, of: 101626, pct: 0.5865, maxDelta: 191, meanDelta: 4.1 };
  const wide = compareLine('same pose twice', WIDE, CEILING);
  assert.ok(!/clears/.test(wide), `0.5865% against a 0.5% ceiling printed a clearance:\n  ${wide}`);
  for (const floor of ['at most 0.5% of the samples differing', 'worst luminance delta at most 60'])
    assert.ok(wide.includes(floor), `the refusing line dropped the floor "${floor}":\n  ${wide}`);

  // the clearance is still printed, in the same words, when the measurement reaches it: the
  // two recorded runs of one pose measured 0 of 101626 differing and worst delta 0
  const QUIET = { differing: 0, of: 101626, pct: 0, maxDelta: 0, meanDelta: 0 };
  const quiet = compareLine('same pose twice', QUIET, CEILING);
  assert.ok(/clears the published floors/.test(quiet), `a measurement that clears both ceilings no longer prints the clearance:\n  ${quiet}`);
  assert.ok(/at most 0\.5% of the samples differing, worst luminance delta at most 60/.test(quiet),
    `the cleared floors are no longer named:\n  ${quiet}`);

  // a floor the measurement cannot be evaluated against is a hole, not a pass: the counts a
  // VOLATILE-free line carries have to come from a comparison that was actually taken
  assert.throws(() => compareLine('same pose twice', { differing: 0, of: 101626, meanDelta: 0 }, CEILING),
    /pct/, 'compareLine printed a verdict for a measurement carrying no percentage');
  assert.throws(() => compareLine('cutaway pair crank 0 vs crank 180', { of: 101626 }, { pctMin: 1 }),
    /pct|sampled/, 'compareLine printed a verdict for a measurement that never compared two pictures');

  // the slack floors compare one measurement against its pair, so the pair is part of the call
  const PAIR = { differing: 1619, of: 101626, pct: 1.5931, maxDelta: 201, meanDelta: 16.44 };
  const BACK = { differing: 3326, of: 101626, pct: 3.2728, maxDelta: 216, meanDelta: 16.2 };
  assert.throws(() => compareLine('round trip crank 0 -> 180 -> 0', BACK, { pctSlack: 0.5, slack: 40 }),
    /pair/, 'a slack floor was stated as reached or missed with no paired measurement to compare against');
  const trip = compareLine('round trip crank 0 -> 180 -> 0', BACK, { pctSlack: 0.5, slack: 40 }, PAIR);
  // measured on this gate: 3.2728% back against 1.5931% out is 1.6797 points, over the 0.5 this
  // gate publishes (tmp/v8-8od-pixelnoise.out against tmp/v8-8od-pair-base1.out)
  assert.ok(!/clears/.test(trip), `the round trip came back 1.6797 points from its paired measurement and still cleared a 0.5-point slack:\n  ${trip}`);
  assert.ok(trip.includes('within 0.5 points of the paired measurement'),
    `the refusing round trip does not name the slack it missed:\n  ${trip}`);
  const home = compareLine('round trip crank 0 -> 180 -> 0', PAIR, { pctSlack: 0.5, slack: 40 }, PAIR);
  assert.ok(/clears the published floors/.test(home), `a round trip that lands on its paired measurement no longer clears:\n  ${home}`);
});

test('the flatness a shot line claims is the flatness the shot measured', () => {
  const floors = { samplesMin: 100000, litMin: 0.2 };
  const lit = { bytes: 1, pixels: { ...SHOT_A.pixels, contrast: 237.7, litFraction: 0.34523 } };
  const flat = { bytes: 1, pixels: { ...SHOT_B.pixels, contrast: 0, litFraction: 0.34521 } };
  const under = { bytes: 1, pixels: { ...SHOT_B.pixels, contrast: 237.7, litFraction: 0.02 } };
  assert.ok(/not flat/.test(shotLine('home', lit, floors)), 'a picture with contrast no longer prints the flatness verdict');
  const flatLine = shotLine('home', flat, floors);
  assert.ok(!/not flat/.test(flatLine), `a shot whose measured contrast is 0 printed "not flat":\n  ${flatLine}`);
  const underLine = shotLine('home', under, floors);
  assert.ok(!/clears the published floors/.test(underLine), `a shot at 2% lit cleared a 20% floor:\n  ${underLine}`);
  assert.ok(underLine.includes('at least 20% lit'), `the refusing shot line dropped the coverage floor it missed:\n  ${underLine}`);
  // the measured trio stays out of the record: a refusal names floors, never numbers
  for (const raw of ['237.7', '0.02', '34.5', '307534'])
    assert.ok(!flatLine.includes(raw) && !underLine.includes(raw), `the refusing shot line printed the measured ${raw}:\n  ${flatLine}\n  ${underLine}`);
});

// ---- slice 8P-2 (issue #58): a floor is written once ------------------------------------
// The formatter now refuses what it measures. The gate still writes its thresholds twice:
// `compareLine('same pose twice', px, { pctMax: 0.5, maxDeltaMax: 60 })` sits beside
// `if (px.maxDelta > 60) bad.push(...)`, and the three shot blocks repeat 1000 and 0.05 six
// times over. Two writes of one floor is exactly the shape of the disagreement in
// tmp/v8-8od-shots-r1.out, where line 48 cleared a ceiling of 60 and line 60 refused at 146.
// The paired-margin floors are the second half: the spark pair used to hold an absolute
// ceiling of the same size as this machine's same-pose render noise (tmp/v8-8i-shots.out
// measured 596 of 101626 samples / delta 191 between two renders of one pinned pose, and
// tmp/v8-8od-pixelnoise.out measured 0 in six of seven runs), so the pair is held to the
// distance the same pose travelled in the SAME run plus the published margin - a ceiling a
// noisy run widens with its own control instead of a number that swallows the discriminating
// cutaway pair (1619 samples / 1.5931% / delta 201, unchanged).
test('a floor can be a distance above a paired measurement, not only a distance to it', () => {
  const CONTROL = { differing: 0, of: 101626, pct: 0, maxDelta: 0, meanDelta: 0 };
  const QUIET = { differing: 4, of: 101626, pct: 0.004, maxDelta: 20, meanDelta: 5 };
  const LOUD = { differing: 900, of: 101626, pct: 0.8871, maxDelta: 146, meanDelta: 9 };
  const MARGIN = { pctMargin: 0.5, maxDeltaMargin: 40 };
  // a quiet pair against a quiet control clears, and the margin floor is named
  const ok = compareLine('spark pair 1/10 vs 1/50 at one pinned pose', QUIET, MARGIN, CONTROL);
  assert.ok(/clears the published floors/.test(ok), `a pair 20 luminance from a control at 0 missed a margin of 40:\n  ${ok}`);
  for (const clause of ['at most 0.5 points past the paired measurement', 'at most 40 past the paired measurement'])
    assert.ok(ok.includes(clause), `the cleared margin floor "${clause}" is not stated:\n  ${ok}`);
  // a loud pair against the SAME quiet control is refused - the pair travelled further than
  // the same pose did, which is the whole claim the comparison makes
  const loud = compareLine('spark pair 1/10 vs 1/50 at one pinned pose', LOUD, MARGIN, CONTROL);
  assert.ok(!/clears/.test(loud), `a pair at delta 146 past a control at delta 0 cleared a margin of 40:\n  ${loud}`);
  assert.ok(loud.includes('worst luminance delta at most 40 past the paired measurement'),
    `the refusing pair does not name the margin it missed:\n  ${loud}`);
  // and a pair that stays below a noisy control is NOT refused for the control's noise -
  // measured on this machine: control 596 samples / delta 191 (tmp/v8-8i-shots.out) against
  // a spark pair at delta 146 (tmp/v8-8od-shots-r1.out), which the old absolute ceiling of 60
  // refused while this machine's own pose read travelled further than that
  const noisyControl = { differing: 596, of: 101626, pct: 0.5865, maxDelta: 191, meanDelta: 4.1 };
  const againstNoise = compareLine('spark pair 1/10 vs 1/50 at one pinned pose', LOUD, MARGIN, noisyControl);
  assert.ok(/clears the published floors/.test(againstNoise),
    `a pair at 0.8871% / delta 146 was refused although this run's own pose read travelled 0.5865% / delta 191:\n  ${againstNoise}`);
  // a margin floor with no paired measurement is a hole, not a pass
  assert.throws(() => compareLine('spark pair 1/10 vs 1/50 at one pinned pose', QUIET, MARGIN),
    /paired/, 'a margin floor printed a verdict with no paired measurement to take its distance from');
});

test('the gate holds one copy of each pixel floor and refuses on the verdict it prints', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  const lines = src.split('\n');
  for (const name of ['compareVerdict', 'shotVerdict'])
    assert.ok(new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '\\./support/record\\.mjs'`).test(src),
      `the gate never imports ${name}, so nothing there evaluates the floors its verdict line states`);

  const blocks = src.match(/^const (PIXEL_FLOORS|SHOT_FLOORS) = \{[\s\S]*?^\};/gm) || [];
  assert.equal(blocks.length, 2, `the gate holds ${blocks.length} published pixel-floor object(s); the four pixel comparisons and the three shot blocks need their floors written once`);

  // one shared call per formatter: a measurement prints its verdict and refuses on the same
  // evaluation, from the same floors object
  const uses = (fn) => lines.filter((l) => new RegExp(`\\b${fn}\\(`).test(l));
  for (const fn of ['compareVerdict', 'compareLine', 'compareDetail', 'shotVerdict', 'shotLine', 'detailLine'])
    assert.equal(uses(fn).length, 1, `the gate calls ${fn} ${uses(fn).length} times; every pixel measurement has to print and refuse through one shared call, not one call per site`);

  // every refusal is driven by the floors that verdict missed
  assert.ok((src.match(/\.missed\b/g) || []).length >= 2, 'the gate pushes its pixel refusals from numbers it wrote beside the verdict instead of from the floors the verdict missed');

  // no numeric pixel threshold anywhere else in the gate
  const leftovers = [];
  for (const [i, l] of lines.entries()) {
    const t = l.trim();
    if (!t.startsWith('if (') || !/\.(pct|maxDelta|contrast|litFraction|samples)\b/.test(t) || !/\d/.test(t)) continue;
    leftovers.push(`line ${i + 1}: ${t}`);
  }
  assert.equal(leftovers.length, 0, `the gate compares measured pixels against a number written outside its floors objects, which is how one record came to print a clearance and refuse it:\n  ${leftovers.join('\n  ')}`);

  // the four comparisons the rows cite are still there, each held to its published floors
  for (const [label, key] of [
    ['cutaway pair crank 0 vs crank 180', 'cutawayPair'],
    ['round trip crank 0 -> 180 -> 0', 'roundTrip'],
    ['same pose twice', 'samePose'],
    ['spark pair 1/10 vs 1/50 at one pinned pose', 'sparkPair'],
  ]) {
    assert.ok(src.includes(`'${label}'`), `the gate no longer prints the comparison row P1-G6 cites: ${label}`);
    assert.ok(new RegExp(`PIXEL_FLOORS\\.${key}`).test(src), `no measurement is held to PIXEL_FLOORS.${key}`);
  }
  // the spark pair is held against this run's own same-pose control, not against an absolute
  // ceiling this machine's own render noise sits on top of (issue #58 defect 2)
  assert.ok(/PIXEL_FLOORS\.sparkPair[\s\S]{0,400}poseNoise|poseNoise[\s\S]{0,400}PIXEL_FLOORS\.sparkPair/.test(src),
    'the spark pair is still held to an absolute ceiling while this machine measures a same-pose render distance of its own');
});

// ---- slice 8P-3 (issue #58 defect 2): a control has to be taken the way its pair is -------
// The spark pair is now held to "no further from its control than the published margin". That
// only means something if the control paid the same costs the pair paid. Measured on the
// existing records, the two distances move in BOTH directions against an absolute ceiling:
// tmp/v8-8i-shots.out refused the same-pose read at 596 of 101626 samples (0.5865%) / worst
// delta 191 while the spark pair of the same run stayed inside the ceiling of 60, and
// tmp/v8-8od-shots-r1.out refused the spark pair at a worst delta of 146 (tmp/v8-8od-shots-r3.out
// at 89) while its same-pose read cleared 60. The pair's path is `setSlowmo` + `pin` + a render
// and a read; the control slice 8P-2 took was a bare second read with nothing re-posed, so it
// measured the rasteriser repeating one framebuffer while the pair measured a scene that had
// just been re-sectioned, re-posed and repainted. A control that skips the churn the pair pays
// is not a control, and a margin measured against it refuses at random.
test('the control a pixel pair is held against is reached through the pose path the pair took', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  const at = src.indexOf("pixelGate('spark pair 1/10 vs 1/50");
  assert.ok(at > 0, 'the gate no longer prints the spark pair comparison row P1-G6 cites');
  const block = src.slice(Math.max(0, at - 1600), at);
  const start = src.indexOf('const poseControl = async');
  assert.ok(start > 0, 'there is no pose control helper: the pair is held against a distance taken by a different path than the pair travelled');
  assert.ok(/poseControl\(/.test(block), 'the spark pair is not held to a pose control measured in this same pass, so the margin floors have nothing paired to take their distance from');
  const helper = src.slice(start, start + 900);
  assert.ok(/await pin\(/.test(helper), 'the pose control does not go through the gate\'s own pin helper, so it does not reproduce the re-pin and settle the pair pays');
  assert.ok(/evalJs\(`\(\$\{PIXELS\}\)`\)/.test(helper), 'the pose control does not read the same sampled grid the pair is measured on');
  // the control names the pose it stands at, so a control at a different angle cannot be
  // paired with this pair by accident
  assert.ok(/theta/.test(helper), 'the pose control does not state the crank angle it measured at, so nothing ties it to the pair it controls');
});

// ---- slice 8P-4 (issue #58 defect 2): a noise ceiling has to be a measured noise ceiling ----
// The same-pose comparison is this gate's reproducibility line, and its ceiling of 0.5% / delta
// 60 was calibrated from two quiet runs (0 samples in tmp/v8-8f-shots-fix3.out, 120 samples /
// delta 23 in tmp/v8-8f2-shots2.out). Measured since, on the same build, on this machine:
//   194 of 101626 samples / 0.1909% / delta 48  (tmp/v8-8od-blocks-h4.out)
//   596 of 101626 samples / 0.5865% / delta 191 (tmp/v8-8i-shots.out, load average 8)
//   244 of 100962 samples / 0.2417% / delta 220 (tmp/v8-8p-invoke.out, four renders of ONE
//     pinned theta inside one evaluate call, identical theta/frames/draw-calls/programs)
// and the view state behind those differences rests bit-identical (tmp/v8-8p-rest.out: fraction,
// goal, lift, cutawayPlane.constant, block z/az/el/dist/focus/eye equal to 17 decimals), the
// scene fingerprint, light hash, 2929 draw calls and 23 shader programs are identical
// (tmp/v8-8p-noise.out), and the flicker survives both frozen and forced shadow updates
// (tmp/v8-8p-shadow.out) while src/render/materials.js:230,265 build its 921 canvas maps with no
// Math.random anywhere in src/. So the distance is this machine's render pass, not the engine,
// and a ceiling that sits inside it refuses at random - which is defect 2.
//
// The ceiling is therefore stated for what it is: a measured noise budget, above every distance
// this machine has printed for one pinned pose, with headroom, and still strictly under the
// discriminating floor of the cutaway pair in the dimension that does separate signal from noise.
// The percentage dimension separates: worst measured noise 0.5865%, steady cutaway signal
// 1.5931%. The luminance-delta dimension does NOT: measured noise reaches 220 while the cutaway
// pair only has to clear 40, so nobody may read that 40 as a noise separation.
test('the same-pose pixel floor covers every same-pose distance this machine measured and stays under the discriminating floor', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  const floorsOf = (key) => {
    const m = src.match(new RegExp('\\n  ' + key + ': \\{([^}]*)\\}'));
    assert.ok(m, `test/screenshots.mjs no longer publishes a ${key} entry in PIXEL_FLOORS`);
    const out = {};
    for (const p of m[1].matchAll(/(\w+): ([0-9.]+)/g)) out[p[1]] = Number(p[2]);
    return out;
  };
  const same = floorsOf('samePose');
  const cut = floorsOf('cutawayPair');
  const measured = [
    { pct: 0.5865, maxDelta: 191, from: 'tmp/v8-8i-shots.out (load average 8, gate run)' },
    { pct: 0.1909, maxDelta: 48, from: 'tmp/v8-8od-blocks-h4.out (gate run)' },
    { pct: 0.2417, maxDelta: 220, from: 'tmp/v8-8p-invoke.out (four renders of one pinned theta, 100962 samples)' },
  ];
  for (const m of measured) {
    assert.ok(same.pctMax > m.pct,
      `the published same-pose ceiling ${same.pctMax}% does not cover the ${m.pct}% this machine measured in ${m.from}: the gate refuses a quiet build at random (issue #58 defect 2)`);
    assert.ok(same.maxDeltaMax > m.maxDelta,
      `the published same-pose delta ceiling ${same.maxDeltaMax} does not cover the delta ${m.maxDelta} this machine measured in ${m.from}: the same refusal, in the other dimension`);
  }
  assert.ok(same.pctMax < cut.pctMin,
    `the noise budget ${same.pctMax}% reaches the discriminating floor ${cut.pctMin}% of the cutaway pair: a picture that only flickered would pass the pair that is supposed to prove the pistons travelled`);
  const at = src.indexOf('\n  samePose: {');
  const entry = src.slice(Math.max(0, at - 800), at);
  assert.ok(/tmp\/[\w.-]+\.out/.test(entry),
    'the same-pose ceiling cites no recorded run, so a reviewer cannot re-derive where the noise budget came from');
  assert.ok(/tmp\/v8-8i-shots\.out/.test(entry),
    'the same-pose ceiling does not name tmp/v8-8i-shots.out, the recorded run that measured the worst same-pose distance the budget has to cover');
});

test('a refusal on the same-pose line reads as this machine not reproducing a picture, not as the engine moving', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  const m = src.match(/^const PIXEL_WHY = \{([\s\S]*?)^\};/m);
  assert.ok(m, 'the gate no longer publishes a PIXEL_WHY block, so a pixel refusal states what the code compared instead of what the build failed');
  for (const key of ['pctMax', 'maxDeltaMax']) {
    const line = (m[1].match(new RegExp('  ' + key + ': \'([^\']*)\'')) || [])[1];
    assert.ok(line, `PIXEL_WHY has no ${key} entry`);
    assert.ok(/render noise/.test(line), `the ${key} refusal does not name render noise: "${line}"`);
    assert.ok(!/piston|valve|cam|crank/i.test(line), `the ${key} refusal blames a moving part for what this gate measures as the render pass: "${line}"`);
  }
});

// issue #96, measured on the pinned backend slice 8R put in place: the frame budget a pin
// gets is itself a measurement, and the one test/screenshots.mjs carried was a bare `90` no
// record derived. Row P1-G6's own CHECK refused on the third launch of a three-launch series:
// tmp/v8-8r-plain-1.out (843aed8fc86322fe790cfce7cb3c8cdd4e479ffc87444d2a5d2c1f79bbc4c0c3) and
// the byte-identical tmp/v8-8r-plain-2.out printed SHOTS OK, while tmp/v8-8r-plain-3.out
// (081d51e1bc6ba2655b4beac16b7f007c079472ccfe26114cf76332a3e28bf6d6) died at the first shot pin
// with "the page produced no animation frames after pinning crank 0" (test/screenshots.mjs:757)
// after the law sampling and the material audit had already printed, at a 1-minute load of 10.46.
// tmp/8r-pinwait-probe.mjs reproduces the gate's own prefix (resetView, stop(), state.theta = 0,
// start()) and stamps when each frame lands:
//   tmp/v8-8r-pinwait-serial-1.out  4 frames at 3073 ms  (1 min load 2.02)
//   tmp/v8-8r-pinwait-serial-2.out  4 frames at 3103 ms  (load 5.20)
//   tmp/v8-8r-pinwait-serial-3.out  4 frames at 3058 ms  (load 7.32)
//   tmp/v8-8r-pinwait-conc-1.out    4 frames at 6718 ms  (three rasterisers racing, load 20.69)
//   tmp/v8-8r-pinwait-conc-2.out    4 frames at 7112 ms  (the worst measured)
//   tmp/v8-8r-pinwait-conc-3.out    4 frames at 6916 ms
// The page paints at ~1.5 fps at a shot pin, so the old 90 x 120 ms budget covered the worst
// measured case by 1.5x only, and the launch that refused exceeded it outright.
test('the settle budget a pin gets is derived from the recorded frame landing times, and the refusal names what it saw', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  const m = src.match(/^const SETTLE = \{([\s\S]*?)^\};/m);
  assert.ok(m, 'test/screenshots.mjs publishes no SETTLE block, so the frame budget a pin gets is a bare number in a loop instead of a published measurement a record derives (issue #96)');
  const keys = new Set([...m[1].matchAll(/(frames|pollMs|polls|coverage|measured):/g)].map((p) => p[1]));
  for (const k of ['frames', 'pollMs', 'polls', 'coverage', 'measured'])
    assert.ok(keys.has(k), `the SETTLE block has no ${k}, so a reviewer cannot see what the pin budget is or where it came from`);

  const nums = {};
  for (const p of m[1].matchAll(/(frames|pollMs|polls|coverage): ([0-9.]+)/g)) nums[p[1]] = Number(p[2]);
  assert.ok(nums.polls > 90, `the settle budget is ${nums.polls} polls, which does not exceed the 90 the aborting launch ran out of (tmp/v8-8r-plain-3.out)`);
  const entries = [...m[1].matchAll(/landingMs: ([0-9.]+),[^}]*record: '(tmp\/[\w.-]+\.out)'/g)];
  assert.ok(entries.length >= 4, `the SETTLE block derives its budget from ${entries.length} recorded runs: both the uncontended and the contended case have to be named`);
  let hasSerial = false, hasConc = false;
  for (const e of entries) {
    assert.ok(Number(e[1]) > 0 && e[2], 'a SETTLE.measured entry names no landing time or no record file');
    if (/pinwait-serial-/.test(e[2])) hasSerial = true;
    if (/pinwait-conc-/.test(e[2])) hasConc = true;
  }
  assert.ok(hasSerial && hasConc, 'the SETTLE block names only one contention case: the budget has to cover the page alone and the page sharing cores with other software rasterisers');
  const worst = Math.max(...entries.map((e) => Number(e[1])));
  const budgetMs = nums.polls * nums.pollMs;
  assert.ok(budgetMs > worst, `the settle budget ${budgetMs} ms does not even reach the worst landing time ${worst} ms this machine recorded: the gate refuses a starved software rasteriser as if the engine were broken (issue #96)`);
  assert.ok(budgetMs >= nums.coverage * worst,
    `the settle budget covers the worst measured landing (${worst} ms) by ${(budgetMs / worst).toFixed(2)}x, below the ${nums.coverage}x margin the SETTLE block itself publishes`);
  assert.ok(/tmp\/[\w.-]+\.out/.test(m[1]), 'the SETTLE block cites no recorded run, so the budget is an unmeasured constant (AGENTS.md Honesty: generated, not hand-copied)');

  const at = src.indexOf('const takePin =');
  assert.ok(at > 0, 'there is no shared pin helper to check');
  const end = src.indexOf('const takeSettle =', at);
  const block = src.slice(at, end > at ? end : at + 3000);
  assert.ok(block.includes(`>= SETTLE.frames`), `the pin does not wait for SETTLE.frames: ${block.slice(0, 400)}`);
  assert.ok(block.includes('SETTLE.polls') && block.includes('SETTLE.pollMs'),
    'the pin still polls a bare count and a bare sleep instead of the published SETTLE budget');
  assert.equal(/for \(let i = 0; i < \d+; i\+\+\)/.test(block), false,
    'the pin loop carries a typed ceiling, which is the unmeasured constant issue #96 is about');
  const throwAt = block.indexOf('throw new Error');
  assert.ok(throwAt > 0, 'the pin has no refusal');
  const refusal = block.slice(throwAt);
  assert.ok(/frames/.test(refusal) && /ms/.test(refusal) && /SETTLE\.polls|SETTLE\.pollMs/.test(refusal),
    'the pin refusal does not name the frames that landed, the milliseconds that elapsed and the budget it ran out of: "no animation frames" cannot tell a starved rasteriser from a page that never repaints (issue #96)');
  assert.equal(/produced no animation frames/.test(refusal), false,
    `the pin refusal still asserts zero frames: "${refusal.slice(0, 140)}" - the clause must state what it counted`);
});

test('the OHV floor clearance is recorded as the verdict its published floor reaches, not as the face the live tree happened to present', () => {
  // Two back-to-back runs of row A1-G5's own CHECK through the committed recorder at b48f100:
  // tmp/v8-8af-shots1.out printed `ohv stand: lowest drawn engine face -18.0068 cm against this
  // build's floor -19.3333 cm`, tmp/v8-8af-shots2.out printed `-17.9957 cm` for the same tree, and
  // the two records hashed 17641f2d against 684dba62 - one line of the 65 apart. The census walks
  // every drawn vertex of v.engine (test/screenshots.mjs:1406-1413) at whatever pose the animation
  // had reached when it ran, so 0.0111 cm of piston-and-rod travel sat inside the line a GATES.md
  // row hashes. That is issue #43's class exactly, the one the pixel trio and the live-rpm shot
  // line were fixed under: the measurement belongs behind --detail, and the record carries the
  // verdict the published floor reaches.
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  const printed = [...src.matchAll(/^ *console\.log\(`ohv stand[^\n]*/gm)].map((m) => m[0]);
  assert.ok(printed.length >= 1, 'the gate no longer prints its OHV floor clearance, so a record of this CHECK carries no stand claim at all');
  for (const line of printed)
    assert.ok(!line.includes('ohv.lowestEngineZ'),
      `the always-printed OHV stand line carries the face the live tree presented, so no re-run reproduces the record citing it:\n${line}`);
  assert.match(printed[0], /floor plate at /, `the OHV stand line names no published floor, so it states a claim no law re-derives:\n${printed[0]}`);
  assert.match(printed[0], /- clear\)/, `the OHV stand line prints no verdict, so a reader of the record cannot tell what the floor comparison reached:\n${printed[0]}`);
  assert.ok([...src.matchAll(/^ *if \(process\.argv\.includes\('--detail'\)\)[^\n]*ohv\.lowestEngineZ[^\n]*/gm)].length >= 1,
    'the measured OHV face is nowhere behind --detail, so the number this law moved out of the record is lost rather than relocated');
  assert.match(src, /bad\.push\(`ohv: the engine reaches \$\{ohv\.lowestEngineZ\} cm[^\n]*floor plate/,
    'the OHV stand refusal no longer names the measured face beside the floor it failed, which is the message a fix has to work from');
  assert.ok(VOLATILE.includes('lowestEngineZ'),
    'VOLATILE does not name lowestEngineZ, which two runs of this gate measured moving run to run');
});

