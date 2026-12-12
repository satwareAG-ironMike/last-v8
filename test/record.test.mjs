// Recorded-stream determinism (issue #43, ported from the v8 line per issue #121): a hash a
// GATES.md row cites has to be a measurement a reviewer can reproduce.
// scripts/ledger-run.sh already strips node's own duration stamps for that reason; this file
// gates the gates that stamp their own output. The wall-clock half is measured fixed (two
// back-to-back scripts/procedural-audit.mjs runs are byte-identical, the v8 half recorded at
// tmp/v8-43-proc-pair-a/b.out and this line's own pair below re-measures it here). The half
// this file lands is test/screenshots.mjs, which on this line printed the per-shot PNG byte
// count, the rasteriser's own pixel hash, the mean luminance and the draw-call count, printed
// the same-pose determinism pair with its raw pixel hashes, and pasted raw per-process GL
// driver handles into its warnings line - the same four readings issue #43 measured moving on
// the sibling line (307534 vs 307403 bytes, mean 34.523 vs 34.521, hash 2459187896 vs
// 382973736, and [.WebGL-0xafc00379a00] vs [.WebGL-0x134400e6de00] for one warning text).
//
// The contract, identical on both lines: the recorded stream carries only what a law compares.
// The volatile numbers stay available behind `--detail` for a human reading the pictures, and
// a per-process handle normalizes to one stable token. The formatter itself is the v8 module
// (test/support/record.mjs) carried across unchanged, because the fields that move are a
// property of chromium, not of either build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { LIVE_POSE, VOLATILE, backendVerdict, compareDetail, compareLine, detailLine, normalizeWarning, shotLine } from './support/record.mjs';

/** The two real handles issue #43 measured in two runs of the same gate. */
const HANDLE_A = 'log[rendering]: [.WebGL-0xafc00379a00]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall on vendor plugin';
const HANDLE_B = 'log[rendering]: [.WebGL-0x134400e6de00]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall on vendor plugin';

/** One measured shot record from issue #43's pair on the sibling line: the volatile
 *  fields are the ones that differ between the two runs. */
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

test('the shot line carries only what a law compares, and two runs of one shot print it identically', () => {
  const a = shotLine('cutaway', SHOT_A);
  const b = shotLine('cutaway', SHOT_B);
  assert.equal(a, b, `the recorded shot line moved between two runs of the same pose:\n  ${a}\n  ${b}`);
  const shotField = { bytes: (s) => s.bytes, hash: (s) => s.pixels.hash, mean: (s) => s.pixels.mean, drawCalls: (s) => s.pixels.drawCalls };
  for (const field of Object.keys(shotField)) {
    assert.ok(VOLATILE.includes(field), `VOLATILE no longer names the shot field ${field}`);
    const raw = String(shotField[field](SHOT_A));
    assert.ok(!a.includes(raw), `the shot line prints the volatile ${field} (${raw}):\n  ${a}`);
  }
  // the numbers the shot laws actually compare stay in the line
  for (const part of ['1278x798', '339624'])
    assert.ok(a.includes(part), `the shot line dropped the measured ${part}:\n  ${a}`);
  // the lit span is a bounding box over the lit threshold: one sparse pixel crossing it moves
  // the box (v8 measured 513x1194 against 573x1194 for one pose, tmp/v8-8f5-pair-a.out against
  // tmp/v8-8f5-pair-b.out). No law compares it.
  assert.ok(!/lit span/.test(a), `the shot line prints the lit span, a bounding box no run reproduces:\n  ${a}`);
  // and the luminance trio left too (v8 measured 0..251.2 against 0..253.9 for one pinned
  // pose, tmp/v8-8f5c-pair-a.out against tmp/v8-8f5c-pair-b.out): the shot law is contrast
  // above zero, stated as a verdict.
  assert.ok(!/luminance \d/.test(a) && !/contrast \d/.test(a), `the shot line prints the luminance trio:\n  ${a}`);
  assert.ok(a.includes('not flat'), `the shot line dropped the flatness verdict its one luminance law reaches:\n  ${a}`);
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

test('a live-rpm shot line states verdicts only, because its pose is not pinned', () => {
  // The module half of the v8 law. This gate takes no live-rpm shot today, but the shared
  // formatter must keep the behaviour the sibling line measured (tmp/nc8f3b-restored-a.out
  // `lit 27.6%` against -b.out `lit 27.7%` for one live shot): if a live shot is ever taken
  // here, its line is already pose-independent.
  assert.ok(LIVE_POSE.length > 0, 'the formatter names no live-rpm shot at all, so the guard is silently gone');
  const floors = { litMin: 0.05, samplesMin: 1000 };
  const a = shotLine('running', { pixels: { w: 1280, h: 713, samples: 101626, litFraction: 0.276, min: 0, max: 250.9, contrast: 250.9, litSpan: { rows: 672, cols: 1011 } } }, floors);
  const b = shotLine('running', { pixels: { w: 1280, h: 713, samples: 101626, litFraction: 0.277, min: 0, max: 249.1, contrast: 249.1, litSpan: { rows: 673, cols: 1012 } } }, floors);
  assert.equal(a, b, `the live-rpm shot line moved between two runs of the gate:\n  ${a}\n  ${b}`);
  for (const part of ['250.9', '249.1', '27.6%', '27.7%', '672x1011', '673x1012'])
    assert.ok(!a.includes(part), `the live-rpm shot line prints the pose-dependent ${part}:\n  ${a}`);
  for (const part of ['1280x713', '101626', 'at least 5% lit', 'at least 1000 pixels sampled'])
    assert.ok(a.includes(part), `the live-rpm shot line dropped ${part}:\n  ${a}`);
});

test('a pixel comparison records its verdict against the published floors, not the counts it measured', () => {
  // Two runs of the sibling gate at one pinned pose each: the dead-centre pair printed
  // `1619 of 101626 sampled pixels differ (1.5931%), mean delta 16.44` in
  // tmp/v8-8f-shots-fix3.out and `1663 ... (1.6364%) ... 16.1` in tmp/v8-8f2-shots2.out.
  // Every one inside the published tolerances, so none of it is a fact about the pose.
  for (const field of ['differing', 'pct', 'maxDelta', 'meanDelta'])
    assert.ok(VOLATILE.includes(field), `VOLATILE does not name "${field}", which two runs of a chromium gate measured moving`);

  const PAIR_A = { differing: 1619, of: 101626, pct: 1.5931, maxDelta: 201, meanDelta: 16.44 };
  const PAIR_B = { differing: 1663, of: 101626, pct: 1.6364, maxDelta: 201, meanDelta: 16.1 };
  const a = compareLine('cutaway pair 0deg->180deg', PAIR_A, { maxDeltaMin: 40 });
  const b = compareLine('cutaway pair 0deg->180deg', PAIR_B, { maxDeltaMin: 40 });
  assert.equal(a, b, `the recorded comparison line moved between two runs of one pose:\n  ${a}\n  ${b}`);
  for (const raw of ['1619', '1663', '1.5931', '1.6364', '16.44', '16.1', '201'])
    assert.ok(!a.includes(raw), `the recorded comparison line prints the measured ${raw}:\n  ${a}`);
  assert.ok(a.includes('101626'), `the recorded comparison line dropped the stable sample count:\n  ${a}`);
  assert.ok(a.includes('at least 40'), `the recorded comparison line does not name the floor it clears:\n  ${a}`);
  const d = compareDetail('cutaway pair 0deg->180deg', PAIR_A);
  for (const raw of ['1619', '1.5931', '201', '16.44'])
    assert.ok(d.includes(raw), `compareDetail dropped ${raw}:\n  ${d}`);

  // and this gate must not print a measured pixel number outside a --detail guard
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
  assert.ok(src.includes('compareLine('), 'this gate prints no comparison verdict through the formatter');
});

test('test/screenshots.mjs prints its recorded stream through this formatter, the volatile set behind --detail', () => {
  const src = readFileSync('test/screenshots.mjs', 'utf8');
  assert.match(src, /import \{[^}]*shotLine[^}]*\} from '\.\/support\/record\.mjs'/, 'the gate does not print its shot lines through the formatter');
  assert.ok(src.includes('shotLine('), 'the gate prints no formatted shot line');
  assert.ok(src.includes('shotVerdict('), 'the gate prints a shot verdict it never evaluated');
  // one shared shot helper so the floors cannot be written per block
  const lines = src.split('\n');
  const calls = lines.map((l, i) => ({ l, i })).filter(({ l }) => /\bshotLine\(/.test(l) && !l.trim().startsWith('import'));
  assert.equal(calls.length, 1, `the gate prints ${calls.length} recorded shot lines; one shared shot helper has to print them all`);
  // the volatile shot set may only reach the printed stream guarded
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const guarded = l.includes("process.argv.includes('--detail')")
      || (i > 0 && lines[i - 1].includes("process.argv.includes('--detail')"));
    if (l.includes('console.log(') && /\.(bytes|pixels\.hash|pixels\.mean|pixels\.min|pixels\.max|pixels\.contrast|drawCalls|litSpan)\b/.test(l))
      assert.ok(guarded, `line ${i + 1} prints a volatile shot field into the recorded stream:\n  ${l.trim()}`);
  }
  const at = lines.findIndex((l) => l.includes('detailLine('));
  assert.ok(at >= 0, 'the gate never calls detailLine, so the volatile numbers have left the harness entirely');
  const guardedAt = lines[at].includes("process.argv.includes('--detail')")
    || (at > 0 && lines[at - 1].includes("process.argv.includes('--detail')"));
  assert.ok(guardedAt, `detailLine is called without a --detail guard on its line or the one above it:\n  ${lines[at - 1]}\n  ${lines[at]}`);
  // the raw per-process handle must not reach the recorded stream
  assert.ok(!/warnings\.slice\(0, 3\)\.join/.test(src), 'the gate still pastes raw warnings into its output');
  assert.ok(/warnings\.map\([^)]*normalizeWarning/.test(src), 'the gate never normalizes its warnings before printing them');
  // the determinism line names the tree hash (the pose fact) and never the picture hashes
  assert.ok(!/console\.log\(`determinism[^`]*pixels[^`]*\.hash/.test(src),
    'the determinism line still prints the rasteriser picture hashes, which the harness itself publishes as up to 120 of 101626 samples flipping at one pose');
});

test('the backend predicate is the one the harness shares, not a second copy', () => {
  // backendVerdict is the single predicate issue #58 defect 1 named so a session cannot
  // print a backend verdict in one place and refuse in another. This line does not pin a
  // rasteriser (browser.mjs launches without --use-angle), so the gate holds no backend
  // line here; the law is that the module keeps ONE predicate for both lines to use.
  const ok = backendVerdict(['ANGLE (Mesa, LLVM, OpenGL 4.5)'], 'ANGLE');
  assert.equal(ok.ok, true, `a read matching the backend was refused: ${JSON.stringify(ok)}`);
  const off = backendVerdict(['ANGLE (Mesa, LLVM, OpenGL 4.5)', 'SwiftShader'], 'ANGLE');
  assert.equal(off.ok, false, `an off-backend read was accepted: ${JSON.stringify(off)}`);
  assert.deepEqual(off.off, ['SwiftShader']);
  assert.equal(backendVerdict([], 'swiftshader').ok, false, 'an empty read list must never print a backend clearance');
});
