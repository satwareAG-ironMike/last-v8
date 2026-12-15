// Ledger self-check on the recreated v12 branch (issue #121).
//
// `v8` enforced this invariant in its own suite: test/ledger.test.mjs ran the two ledger
// tools over the live GATES.md, and its CI fetched the full history so the proof could read
// the commit it derives from. The recreated `v12` branch carried neither half. Measured at
// 357eff3: `.github/workflows/ci.yml` names `actions/checkout@v4` with no `fetch-depth`
// (so the runner has only the head commit), and `test/ledger.test.mjs` was absent from
// `test/` entirely. The consequence is that `python3 scripts/ledger-name-evidence.py --prove`
// - the tool that proves this ledger is commit 345f71f's ledger plus the declared edits -
// and `node scripts/ledger-audit.mjs` ran on no host automatically, on the one branch that
// still has to land two release rows.
//
// The numbers asserted below are v12's own measurements, not v8's: 37 rows (27 bare G ids,
// 10 phase-prefixed P2-/A2- ids), 35 rows declaring a gate-sig of which only the 3 the
// RECIPE paragraph excuses fail to recompute, 2 rows carrying no oracle (G14 closed on
// recorded manual evidence, G16 still open), and one G7 recipe that does reproduce its
// recorded sig.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const ROW_TITLE = /^- \[( |x)\] (\S+): /;
const SPAN_PARAGRAPH = /(G\d+(?:-G\d+)?) carry sigs written by an earlier runner/;

/** The base commit the ledger proof derives from, read off the tool rather than typed here:
 *  a law that hardcodes the base keeps passing after the tool moves its base. */
const BASE = (readFileSync('scripts/ledger-name-evidence.py', 'utf8').match(/^BASE = "([0-9a-f]{7,40})"/m) || [])[1];

const declaredIds = (text) => text.split('\n').filter((l) => ROW_TITLE.test(l)).map((l) => ROW_TITLE.exec(l)[2]);

/** The rows the RECIPE paragraph's exception span excuses, matched by id NUMBER: "G10" is not
 *  greater than "G3" as text, so a text range on "G1-G3" would excuse G10..G19 too in a ledger
 *  grown past G9 - which is the shape v12's own ledger has (G1..G16 plus P2-/A2- rows). */
const excusedBy = (text, span) => {
  const [lo, hi] = span.split('-').map((s) => Number(s.trim().slice(1)));
  return declaredIds(text).filter((id) => /^G\d+$/.test(id) && Number(id.slice(1)) >= lo && Number(id.slice(1)) <= hi);
};

const gates = readFileSync('GATES.md', 'utf8');
const titles = gates.split('\n').filter((l) => ROW_TITLE.test(l));
const ids = titles.map((l) => ROW_TITLE.exec(l)[2]);
const prefixed = ids.filter((id) => /^[A-Z][0-9]+-/.test(id));
const bare = ids.filter((id) => !/^[A-Z][0-9]+-/.test(id));

/** The title line the given id heads - the box state is part of the row's claim, so it is
 *  read off the ledger text rather than inferred from the audit. */
const blockTitle = (id) => titles.find((l) => ROW_TITLE.exec(l)[2] === id) || '';

const HAS_PY = spawnSync('python3', ['-c', 'pass']).status === 0;

// A nested `node --test` must not inherit this runner's markers: with NODE_TEST_CONTEXT set
// node skips running files altogether, which would make a recorded run measure an empty file.
const runnerEnv = () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_TEST_WORKER_ID;
  return env;
};

/** Run scripts/ledger-audit.mjs in a scratch tree holding ONLY GATES.md + the tool: no tmp/,
 *  no shots/, no .git. That is the honest reproduction of a fresh CI checkout. */
const freshAudit = () => {
  const dir = mkdtempSync(join(tmpdir(), 'last-v12-ledger-'));
  cpSync('GATES.md', join(dir, 'GATES.md'));
  cpSync('scripts/ledger-audit.mjs', join(dir, 'scripts/ledger-audit.mjs'));
  return { dir, ...spawnSync(process.execPath, ['scripts/ledger-audit.mjs'], { cwd: dir, encoding: 'utf8' }) };
};

/** v12's rows split into the V8 rows Phase 2 carries verbatim and the Phase 2 rows this
 *  branch writes itself; both halves have to be readable, or evidence cannot be attributed. */
test(`the v12 ledger declares ${titles.length} gate rows (${bare.length} bare, ${prefixed.length} phase-prefixed)`, () => {
  assert.ok(bare.length >= 15, `expected the carried V8 rows G1..G16 to still be here, found ${bare.length}`);
  assert.ok(prefixed.length >= 10, `expected the Phase 2 P2-/A2- rows, found ${prefixed.length}`);
  for (const id of ['G15', 'G16', 'P2-G1', 'P2-G5', 'A2-G1', 'A2-G5']) {
    assert.ok(ids.includes(id), `row ${id} is not declared in this branch's GATES.md`);
  }
  assert.equal(new Set(ids).size, ids.length, 'two gate rows share an id, so evidence cannot be attributed');
});

test('scripts/ledger-audit.mjs indexes every declared row and survives a tree with no scratch dirs', () => {
  const r = freshAudit();
  assert.equal(r.status, 0, `the audit crashed on a tree without tmp/ and shots/:\n${r.stderr.slice(-800)}`);
  const out = `${r.stdout}${r.stderr}`;

  const seen = out.match(/gate rows indexed: (\d+)/);
  assert.ok(seen, `the audit does not publish how many rows it indexed:\n${out.slice(0, 600)}`);
  assert.equal(Number(seen[1]), titles.length,
    `the audit indexes ${seen[1]} rows but GATES.md declares ${titles.length}: an unread row is an unchecked row`);

  // The same two counts measured a second time off the ledger text, so the audit's totals are
  // compared against the file and not against another copy of a constant.
  const blocks = new Map();
  let cur = null;
  for (const line of gates.split('\n')) {
    const t = ROW_TITLE.exec(line);
    if (t) { cur = t[2]; blocks.set(cur, []); continue; }
    if (cur) blocks.get(cur).push(line);
  }
  const withSig = [...blocks].filter(([, b]) => b.some((l) => l.includes('gate-sig='))).map(([id]) => id);
  const manual = [...blocks].filter(([, b]) => !b.some((l) => l.startsWith('  CHECK: '))).map(([id]) => id);

  const recipe = out.match(/recipe check on G7 \(([0-9a-f]{16})\): (.*)/);
  assert.ok(recipe, `the audit does not report the recipe check:\n${out.slice(0, 600)}`);
  assert.match(recipe[2], /confirmed/, `the recipe check on G7 reports "${recipe[2]}" - a misread row attributes the wrong CHECK/EXPECT`);

  const count = out.match(/gate-sig recomputes: (\d+)\/(\d+) rows that declare one \(of (\d+) indexed rows\)/);
  assert.ok(count, `the audit does not report its gate-sig recompute coverage:\n${out.slice(0, 600)}`);
  assert.equal(Number(count[3]), titles.length, `indexed rows says ${count[3]}, the file declares ${titles.length}`);
  assert.equal(Number(count[2]), withSig.length, `rows declaring a gate-sig: audit says ${count[2]}, the file has ${withSig.length}`);
  // Only the rows the RECIPE paragraph at the head of this ledger excuses may fail to
  // recompute, and the exception list is read from that paragraph, not typed here, so a
  // fourth broken row cannot hide behind it. On v12 that span names G1, G2 and G3.
  const named = gates.match(SPAN_PARAGRAPH);
  assert.ok(named, 'the ledger does not name the rows whose recorded sig predates the recipe');
  const documented = excusedBy(gates, named[1]);
  assert.ok(documented.length >= 3, `the ledger's exception span "${named[1]}" reads as ${documented.join(', ')}`);
  const unrec = [...out.matchAll(/NOT RECOMPUTABLE: (\S+)(?: recorded|:)/g)].map((m) => m[1]).sort();
  assert.deepEqual(unrec, [...documented].sort(), `rows the recipe cannot recompute beyond the documented ones: ${unrec.join(', ')}`);
  for (const id of withSig.filter((x) => !documented.includes(x))) {
    assert.ok(!unrec.includes(id), `the audit cannot recompute ${id}'s recorded gate-sig from the published recipe`);
  }

  // Issue #130 (ported from the v8 line): the audit itself now prints the no-oracle census
  // split by box state, because one line named G14 - closed on a recorded human act - and
  // G16 - still OPEN because its merge half has not happened - with the same words. Each
  // half is checked against its own standard, and the two halves must sum to the file's
  // no-oracle rows.
  const closedLine = out.match(/rows closed without an oracle \(manual evidence\): (\d+) - (.*)/);
  const openLine = out.match(/rows open without an oracle \(pending a declared act\): (\d+) - (.*)/);
  assert.ok(closedLine && openLine, `the audit prints one no-oracle class while the ledger holds two states - ` +
    `a row closed on a human act and a row open with an owed act (issue #130):\n${out.slice(0, 600)}`);
  const closedNamed = closedLine[2] === 'none' ? [] : closedLine[2].split(', ');
  const openNamed = openLine[2] === 'none' ? [] : openLine[2].split(', ');
  assert.equal(Number(closedLine[1]), closedNamed.length, `the closed census line counts ${closedLine[1]} rows and names ${closedNamed.length}`);
  assert.equal(Number(openLine[1]), openNamed.length, `the open census line counts ${openLine[1]} rows and names ${openNamed.length}`);
  assert.deepEqual([...closedNamed, ...openNamed].sort(), [...manual].sort(),
    `the split census disagrees with the file's no-oracle rows: audit "${[...closedNamed, ...openNamed].join(', ')}" vs file ${[...manual].join(', ')}`);
  for (const id of closedNamed) {
    const b = blocks.get(id).join('\n');
    assert.match(b, /manual/i, `row ${id} is closed on no oracle, and its evidence does not name the human act that closes it`);
  }
  for (const id of openNamed) {
    const b = blocks.get(id).join('\n');
    assert.ok(/REMAINING|pending|cannot close|not yet/i.test(b),
      `row ${id} has no oracle and is still open, but its evidence names no remaining act, so nothing says what would close it:\n${b.slice(0, 300)}`);
  }
});

test('scripts/ledger-run.sh records a gate run so its hash is re-derivable', () => {
  const dir = mkdtempSync(join(tmpdir(), 'last-v12-ledger-run-'));
  const log = join(dir, 'run.out');
  const noisy = join(dir, 'noisy.mjs');
  // A stand-in for `node --test`: two passing tests, each stamped with a wall-clock duration.
  writeFileSync(noisy, "import test from 'node:test';\ntest('a', () => {});\ntest('b', () => {});\n");
  // The reporter is named out loud: node 22 (the runner) defaults to TAP and node 24 (this
  // workstation) defaults to spec, so a record made by a bare `node --test` hashes per host.
  const first = spawnSync('bash', ['scripts/ledger-run.sh', log, process.execPath, '--test', '--test-reporter=spec', noisy], { encoding: 'utf8', env: runnerEnv() });
  assert.equal(first.status, 0, `ledger-run.sh did not pass the recorded command's exit code through:\n${first.stderr}`);
  const text = readFileSync(log, 'utf8');
  assert.match(text, /^✔ a$/m, 'the record lost a passing test line');
  assert.match(text, /^ℹ pass 2$/m, "the record lost node's own summary");
  assert.ok(!/\([0-9.]+ms\)$/.test(text), 'the record still carries per-test wall-clock durations, so its hash cannot be re-derived');
  assert.ok(!/^ℹ duration_ms/m.test(text), 'the record still carries the run total, so its hash cannot be re-derived');
  assert.match(text, /^RECORD: command=.* exit=0 tests=2 pass=2 fail=0$/m, `the record does not name its own command, exit and counts:\n${text}`);

  const hashOf = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
  const second = join(dir, 'run2.out');
  spawnSync('bash', ['scripts/ledger-run.sh', second, process.execPath, '--test', '--test-reporter=spec', noisy], { encoding: 'utf8', env: runnerEnv() });
  assert.equal(hashOf(log), hashOf(second), 'two runs of the same CHECK hashed differently: the record is a stopwatch, not a measurement');

  // Cross-shape re-derivability: the same CHECK through node's TAP reporter - what node 22
  // prints on the runner - must normalize to a record of the same kind.
  const tap = join(dir, 'run-tap.out');
  const tapRun = spawnSync('bash', ['scripts/ledger-run.sh', tap, process.execPath, '--test', '--test-reporter=tap', noisy], { encoding: 'utf8', env: runnerEnv() });
  assert.equal(tapRun.status, 0, `the TAP-shaped run failed to record:\n${tapRun.stderr}`);
  const tapText = readFileSync(tap, 'utf8');
  assert.ok(!/duration_ms/.test(tapText), 'a TAP-shaped record kept node duration_ms lines, so its hash cannot be re-derived');
  assert.match(tapText, /^ok 1 - a$/m, 'the TAP-shaped record lost its test lines');
  assert.match(tapText, /^RECORD: command=.* exit=0 tests=2 pass=2 fail=0$/m, `the TAP-shaped record did not read node's own counts:\n${tapText}`);

  // A failing gate must fail the tool, and must still be recorded with its exit code.
  const bad = join(dir, 'bad.out');
  const r = spawnSync('bash', ['scripts/ledger-run.sh', bad, process.execPath, '-e', 'console.error("boom"); process.exit(3)'], { encoding: 'utf8', env: runnerEnv() });
  assert.equal(r.status, 3, "ledger-run.sh swallowed the gate run's failure");
  assert.match(readFileSync(bad, 'utf8'), /RECORD: command=.* exit=3/, 'a failed run was recorded without its exit code');
  assert.ok(!existsSync(`${log}.raw`), 'the unnormalised scratch copy was left behind next to the record');
});

test('the ledger proof has its base commit in this branch, and proves the live file with no scratch dirs present', { skip: !HAS_PY }, () => {
  assert.ok(BASE, 'scripts/ledger-name-evidence.py does not name the base commit it derives from');
  const reach = spawnSync('git', ['merge-base', '--is-ancestor', BASE, 'HEAD'], { encoding: 'utf8' });
  assert.equal(reach.status, 0, `commit ${BASE} is not an ancestor of this branch, so the proof has no base to read:\n${reach.stderr}`);
  const r = spawnSync('python3', ['scripts/ledger-name-evidence.py', '--prove'], { encoding: 'utf8' });
  assert.equal(r.status, 0, `--prove aborted:\n${r.stderr.slice(-800)}`);
  assert.match(`${r.stdout}${r.stderr}`, /PROOF OK/, `--prove printed no verdict:\n${r.stdout.slice(-500)}`);
});

// The half that made the proof unrunnable where it matters: `--prove` reads `git show
// 345f71f:GATES.md`, and a checkout that fetched only the head commit does not have that
// object. v8 paired the suite law with `fetch-depth: 0` on its runner; v12's workflow has
// neither the law nor the fetch, so the proof was executed by nobody there.
test('the CI checkout fetches the history the ledger proof reads, with its reason named in the workflow', () => {
  assert.ok(BASE, 'scripts/ledger-name-evidence.py does not name the base commit it derives from');
  const lines = readFileSync('.github/workflows/ci.yml', 'utf8').split('\n');
  const at = lines.findIndex((l) => l.includes('uses: actions/checkout@'));
  assert.ok(at >= 0, 'the workflow checks out no repository, so nothing runs on the tree');
  // Only a line that is not a comment is a setting: measured here, the first version of this
  // law read the whole file and refused on the words `fetch-depth: 1` inside the explanatory
  // comment it had just asked for. The step's own key/value lines are what CI acts on.
  const isSetting = (l) => !l.trim().startsWith('#') && /^\s*fetch-depth:/.test(l);
  const indent = lines[at].match(/^\s*/)[0];
  const step = [];
  for (let i = at + 1; i < lines.length; i++) {
    if (lines[i].startsWith(indent) && /^\s*-\s/.test(lines[i])) break;
    if (lines[i].trim() === '') continue;
    step.push(lines[i]);
  }
  const depths = step.filter(isSetting);
  assert.equal(depths.length, 1, `the checkout step names fetch-depth ${depths.length} times, so which history CI fetches is ambiguous:\n${step.join('\n')}`);
  assert.match(depths[0], /^\s*fetch-depth:\s*0\s*$/, `the checkout step does not fetch the full history, so scripts/ledger-name-evidence.py --prove cannot read commit ${BASE} on the runner:\n${step.join('\n')}`);
  for (const l of lines.filter(isSetting)) {
    assert.match(l, /^\s*fetch-depth:\s*0\s*$/, `a workflow step asks for a truncated history:\n${l}`);
  }
  const reason = lines.slice(Math.max(0, at - 8), at).join('\n') + '\n' + step.join('\n');
  assert.ok(/ledger/i.test(reason), `nothing in the workflow says why the history is fetched, so the next edit drops it:\n${reason}`);
});

// Issue #43's remaining leak, measured on this branch at 357eff3. Two back-to-back records of
// one CHECK (`npm test`, 139 tests / 132 pass / 7 todo) hashed differently:
//   tmp/v12-75-pair-a.out 8fa5262d3dbabda0360cdb11d75c32214c6a4a8702fa7132d4950d59d8ed30bc
//   tmp/v12-75-pair-b.out 9af33b21c3041597a82bc3c48fe1d530eee727be0abe6ec8f92b417cc70a799e
// 26 lines moved, and all 13 of them on this side carry a `{ todo: true }` clause: node's
// spec reporter prints `⚠ name (569.237554ms) # TODO`, so the duration sits in the middle of
// the line and this recorder's strip - anchored on end of line - never touches it. Every
// suite record a P2-G2 or A2-G2 fill cites on this branch is therefore a stopwatch, which is
// exactly what the tool exists to prevent.
const mixFixture = (dir) => {
  const file = join(dir, 'mix.mjs');
  writeFileSync(file, "import test from 'node:test';\n" +
    "test('a', () => {});\ntest('t', { todo: true }, () => {});\ntest('s', { skip: true }, () => {});\n");
  return file;
};

const recordFixture = (dir, name, reporter) => {
  const out = join(dir, name);
  const r = spawnSync('bash', ['scripts/ledger-run.sh', out, process.execPath, '--test', `--test-reporter=${reporter}`, mixFixture(dir)], { encoding: 'utf8', env: runnerEnv() });
  assert.equal(r.status, 0, `the ${reporter}-shaped fixture did not record:\n${r.stderr}`);
  return { out, text: readFileSync(out, 'utf8') };
};

test('scripts/ledger-run.sh strips the duration node prints beside a # TODO or # SKIP marker, in both shapes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'last-v12-ledger-todo-'));
  const hashOf = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

  const one = recordFixture(dir, 'spec1.out', 'spec');
  assert.ok(!/\([0-9.]+ms\) # (TODO|SKIP)$/.test(one.text),
    `the record carries a wall-clock duration beside a # TODO / # SKIP marker, so its hash cannot be re-derived:\n${one.text}`);
  assert.match(one.text, /^.* t # TODO$/m, `the record lost the todo clause itself:\n${one.text}`);
  assert.match(one.text, /^.* s # SKIP$/m, `the record lost the skipped clause itself:\n${one.text}`);
  assert.match(one.text, /^ℹ todo 1$/m, "the record lost node's own todo count");

  const two = recordFixture(dir, 'spec2.out', 'spec');
  assert.equal(hashOf(one.out), hashOf(two.out),
    `two runs of the same fixture with a todo clause hashed differently:\n  ${hashOf(one.out)}\n  ${hashOf(two.out)}`);

  // node 22 on the runner prints TAP, where the marker is already separated from the
  // duration; the recorder must not lose the marker while fixing the spec shape.
  const tap = recordFixture(dir, 'tap.out', 'tap');
  assert.match(tap.text, /^ok 2 - t # TODO$/m, `the TAP-shaped record lost its todo marker:\n${tap.text}`);
  assert.match(tap.text, /^ok 3 - s # SKIP$/m, `the TAP-shaped record lost its skip marker:\n${tap.text}`);
  assert.ok(!/duration_ms/.test(tap.text), 'a TAP-shaped record kept node duration_ms lines');
});

// Issue #63, measured: `bash scripts/ledger-audit.mjs` ran the JavaScript as shell; the
// `import` line resolved to /usr/bin/import (ImageMagick) and the pipeline hung for
// 18 minutes producing nothing. Every .mjs gate tool must name its interpreter and make
// the wrong one fail at parse time, before any body line can execute.
test('every scripts/*.mjs names node and refuses bash at parse time (issue #63)', () => {
  const dir = join(import.meta.dirname, '..', 'scripts');
  const files = readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort();
  assert.ok(files.length >= 3, `scripts/ holds ${files.length} .mjs files; the audited gate tools are three or more`);
  for (const f of files) {
    const p = join(dir, f);
    const text = readFileSync(p, 'utf8');
    assert.equal(text.split('\n')[0], '#!/usr/bin/env node',
      `${f} does not name its interpreter, so "bash scripts/${f}" stays a live way to run its lines as shell (issue #63)`);
    assert.ok(statSync(p).mode & 0o111, `${f} is not executable, so its shebang is unreadable by anyone who runs it directly (issue #63)`);
    assert.match(text, /^if \(process\.env\.BASH_VERSION === '__bash-is-interpreting-me__'\) \{$/m,
      `${f} carries no parse-time trip line beside its shebang (issue #63)`);
    assert.ok(!/^if \(process\.env\.BASH_VERSION\) \{$/m.test(text),
      `${f} refuses on bare BASH_VERSION truthiness: the GitHub Actions runner EXPORTS BASH_VERSION, so that check ` +
      `refuses every legitimate node run in CI (measured: env BASH_VERSION=5.2.15 node scripts/ledger-audit.mjs ` +
      `exited 2 with the naive guard); the trip line must compare against a sentinel no tool sets (issue #63)`);
    assert.ok(!text.slice(0, text.indexOf('if (process.env.BASH_VERSION')).includes('`'),
      `${f}'s guard header contains a backtick: bash executes whatever it names BEFORE it reaches the trip line, ` +
      `which is exactly how the /usr/bin/import hang happened (issue #63)`);
    const r = spawnSync('bash', [p], { encoding: 'utf8', timeout: 10000 });
    assert.equal(r.status, 2,
      `bash scripts/${f} exited ${r.status === null ? `killed on timeout (${r.error && r.error.code})` : r.status} ` +
      `instead of a parse-time refusal within 10 s - a hung audit reads as a slow audit (issue #63):\n${r.stderr.slice(-300)}`);
    assert.match(`${r.stderr}`, /syntax error/,
      `bash scripts/${f} exited 2 without a parse error; the refusal must come from the trip line's shell syntax, not from an accidental failure (issue #63):\n${r.stderr.slice(-300)}`);
  }
  // The trip line as BEHAVIOUR, on a copy cheap enough to run: the same header over a body
  // that marks execution, run by node with the CI runner's exported BASH_VERSION (must run),
  // and by bash (must refuse before the body).
  const header = readFileSync(join(dir, 'ledger-audit.mjs'), 'utf8').split('\n}\n')[0] + '\n}\n';
  const probe = join(mkdtempSync(join(tmpdir(), 'last-v8-trip-')), 'probe.mjs');
  writeFileSync(probe, header + "console.log('BODY-RAN');\n");
  const ci = spawnSync(process.execPath, [probe], { encoding: 'utf8', timeout: 10000, env: { ...process.env, BASH_VERSION: '5.2.15(1)-release' } });
  assert.equal(`${ci.stdout}${ci.stderr}`, 'BODY-RAN\n',
    `the guard refused a node run with BASH_VERSION exported - the GitHub Actions environment, where every gate run would die (issue #63):\n${ci.stderr.slice(-300)}`);
  const sh = spawnSync('bash', [probe], { encoding: 'utf8', timeout: 10000 });
  assert.equal(sh.status, 2,
    `bash ran the probe body instead of refusing (status ${sh.status}):\n${sh.stdout}${sh.stderr.slice(-300)}`);
  assert.ok(!sh.stdout.includes('BODY-RAN'), 'the probe body ran under bash - the trip line came too late (issue #63)');
});

// Issue #43's first leak, measured on this line at 5cfdaf6: the audit stamped its own
// header (`== procedural-only audit (static), 2026-11-25T19:12:43.963Z ==`), so two
// records of one run hashed differently and rows A1-G6 / P1-G7 cited stopwatches. The
// stamp is gone (blob 007dacfb); this law is what the fix lacked when it landed - the
// same hole reopened silently on v12, where the old header still ran at e9d9487.
test('scripts/procedural-audit.mjs is re-derivable: no wall-clock stamp in the recorded stream (issue #43)', () => {
  assert.ok(!/new Date\(\)/.test(readFileSync('scripts/procedural-audit.mjs', 'utf8')),
    'the audit stamps its stream with the wall clock, so a record of it cannot be re-run to the same hash (issue #43)');
  const dir = mkdtempSync(join(tmpdir(), 'last-v12-proc-'));
  const hashOf = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
  const [a, b] = ['a.out', 'b.out'].map((n) => join(dir, n));
  for (const log of [a, b]) {
    const r = spawnSync('bash', ['scripts/ledger-run.sh', log, process.execPath, 'scripts/procedural-audit.mjs'], { encoding: 'utf8', env: runnerEnv() });
    assert.equal(r.status, 0, `the recorded procedural audit exited ${r.status}:\n${r.stderr.slice(-300)}`);
  }
  assert.equal(hashOf(a), hashOf(b),
    `two back-to-back records of one command hashed differently - the stream carries a run-dependent line (issue #43):\n  ${hashOf(a)}\n  ${hashOf(b)}`);
  assert.match(readFileSync(a, 'utf8'), /PROCEDURAL ONLY/, 'the record lost the gate marker the CHECK lines assert');
});

// --- issue #183: guard (b) judges only records that DECLARE a command ---------------------
// scripts/ledger-audit.mjs guard (b) read a `RECORD: command=<CMD> exit=N` header OUT of each
// readable tmp/*.out a closed manual row names, then refused the row unless the row named <CMD>.
// A record present but declaring no header - a run captured before the RECORD convention - failed
// `.some()` and defected, judged HARSHIER than a lost record, which this block's own comment says
// "stays judged by (a) alone". GATES row G14 hit it on this head (v12). Self-contained here: the
// recreated suite carries no synthAudit/synthGitAudit helpers, so this law builds its own git tree
// (guard (b) needs a HEAD to read the closed row from).
const guardBSHA = (s) => createHash('sha256').update(s).digest('hex');
const manualGuardAudit = (recordBody, rowExtra = '') => {
  const dir = mkdtempSync(join(tmpdir(), 'last-v8-guard-b-'));
  const put = (p, body) => { const f = join(dir, p); mkdirSync(join(dir, dirname(p)), { recursive: true }); writeFileSync(f, body); };
  const check = 'node --test test/synthetic-anchor.test.mjs';
  const expect = 'fail 0';
  put('GATES.md',
    `- [ ] G7: the synthetic anchor row the audit runs its recipe check on\n  CHECK: ${check}\n  EXPECT: ${expect}\n` +
    `  EVIDENCE: gate-sig=${guardBSHA(`${check}\n${expect}`).slice(0, 16)}\n` +
    `- [x] P1-G70: a manual row born closed on a read-only run record\n` +
    `  EVIDENCE (manual gate): tmp/probe.out output-sha256=${guardBSHA(recordBody)}${rowExtra}\n`);
  put('tmp/probe.out', recordBody);
  put('scripts/ledger-audit.mjs', readFileSync('scripts/ledger-audit.mjs', 'utf8'));
  const genv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  const git = (...a) => spawnSync('git', ['-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8', env: genv });
  git('init', '-q'); git('add', '-A');
  git('-c', 'user.name=ledger-synthetic', '-c', 'user.email=ledger@synthetic.invalid', 'commit', '-q', '-m', 'born closed');
  const r = spawnSync(process.execPath, ['scripts/ledger-audit.mjs'], { cwd: dir, encoding: 'utf8', env: genv });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};
const guardBDefects = (out) => out.split('\n').filter((l) => /DEFECT: P1-G70: closed on manual evidence/.test(l));

test('a closed manual row citing a readable record that declares no command is judged by the box-move rule alone, while one naming a foreign command still fails (issue #183)', () => {
  // arm 1 - the G14 shape: a genuine run record with no `RECORD:` header. Row cites the file's
  // real content; no command is declared to name; guard (b) must stay silent.
  const a = manualGuardAudit('lemonade-1\nAMD RYZEN AI MAX+ 395 w/ Radeon 8060S\n123 GiB total\n');
  assert.equal(guardBDefects(a.out).length, 0,
    `a closed manual row citing a readable run record that declares no \`RECORD:\` header was refused for not ` +
    `naming a command that record never declares - this is GATES row G14, contradicting the "(a) alone" rule ` +
    `for scratch that cannot be re-read:\n${a.out.slice(0, 900)}`);
  assert.equal(a.status, 0, `a manual row citing a genuine headerless record exited ${a.status}:\n${a.out.slice(0, 900)}`);

  // arm 2 - the anti-pattern: a record declaring a command the row does not name still defects.
  const b = manualGuardAudit('RECORD: command=ssh some-host-not-this-one exit=0\ninventory of another rig\n');
  assert.equal(guardBDefects(b.out).length, 1,
    `a closed manual row citing a record declaring \`command=ssh some-host-not-this-one\` it never names was NOT ` +
    `refused - the own-act guard (#116) this fix preserves has been switched off:\n${b.out.slice(0, 900)}`);
  assert.notEqual(b.status, 0, 'a manual row citing a foreign command exited 0: the issue #116 defect did not fail the audit');

  // arm 3 - positive control: the record declares a command AND the row names it verbatim.
  const c = manualGuardAudit('RECORD: command=node tmp/own-run.mjs exit=0\nthis row ran its own act\n',
    '; the recorded run `node tmp/own-run.mjs`, read only');
  assert.equal(guardBDefects(c.out).length, 0,
    `a closed manual row naming the very command its record declares was still refused:\n${c.out.slice(0, 900)}`);
  assert.equal(c.status, 0, `a properly-named manual row exited ${c.status}:\n${c.out.slice(0, 900)}`);
});
