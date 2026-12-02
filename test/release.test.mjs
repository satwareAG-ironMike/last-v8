// Release identity gates for v8.0.0 on the `v8` branch ("Last V8" plus the mechanical
// addendum of issue #8). One truth, four surfaces: the npm package version, the shell stamp
// the browser reads, the demo path the README and the deploy contract publish, and the
// origin thread HISTORY carries. A release where these disagree is exactly the
// artifact-honesty failure this ledger exists to catch, so every value here is read from its
// own file and compared - no surface is allowed to remember a number.
//
// Ported from the shape the v12 tree uses (same four surfaces, one constant). It is a port,
// not a merge: the strings are this branch's, including the 90 degree cross-plane V8 the
// description has to tell the truth about.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const pkg = JSON.parse(read('package.json'));

// The version being cut. The git tag, the GitHub release title ("Last V8 v8.0.0") and every
// string below follow this one constant.
const RELEASE = '8.0.0';

test('package version is the release version and the description names the engine it is', () => {
  assert.equal(pkg.version, RELEASE, `package.json version must be the cut version, reads ${pkg.version}`);
  assert.match(pkg.description, /cross-plane 90 degree V8/, `the description must name this build: ${pkg.description}`);
});

test('the shell stamp the browser reads is v + package version (window.__v8.version)', () => {
  const m = read('src/main.js').match(/window\.__v8\s*=\s*\{\s*version:\s*'([^']+)'/);
  assert.ok(m, 'no window.__v8 version stamp found in src/main.js, so the page publishes no identity to compare');
  assert.equal(m[1], `v${pkg.version}`, `the stamp the shell reports (${m[1]}) must not lag the package version (v${pkg.version})`);
});

test('the demo path: README and the deploy contract name the same V8 poc', () => {
  const demo = 'michael.wegener.engineering/projects/last-v8/poc/';
  assert.ok(read('README.md').includes(demo), 'README live demo must point at projects/last-v8/poc/');
  assert.ok(read('specs/deploy.md').includes(demo), 'the deploy contract must publish the same path the README does');
});

test('HISTORY cites the challenge thread this build came out of', () => {
  const h = read('HISTORY.md');
  assert.ok(h.includes('x.com/Bassmaster187/status/2120435922797748522'),
    'the origin thread URL must be cited, or the release cannot say where it came from');
  assert.match(h, /90-degree V8|90 degree V8/, 'the origin must name what was asked for, not just who asked');
});

// Issue #57: the valve-train audit is the generator rows A1-G1 and A1-G3 name as the
// authority for 31 published valve-train claims, and nothing in the suite read it.
// `grep -rn "valve-train-audit" test/ package.json` hits two comments
// (test/timing.test.mjs:305, test/heads.test.mjs:592) and no runner, so a claim that
// aged out of the geometry could not fail CI. One of them did age: `--check` pins
// "worst valve/piston clearance cm" at 0.2093 while the same tree measures 0.3163, and
// the clearance law in test/heads.test.mjs prints 0.316328 cm for the identical
// measure. Measured at 9b5094a: 30 claims ok, that one FAIL, exit 1
// (tmp/v8-8u-vtaudit-before.out). Measured again off `git archive` of 0d061ce, the first
// commit that carries this generator: same 0.3163, same FAIL. No commit that contains the
// audit has ever passed this claim.
// How it aged, read out of two records instead of inferred: 5888fd59194809b3f775664117c65b7573d2c5a73865f532136b9b3c23ae8795
// (tmp/v8-a1g1-audit.out, 17 Nov) prints `ok worst valve/piston clearance cm published
// 0.2093 measured 0.2093` and `AUDIT OK`, and 883c57a167c29585618b81b6e9b4a0f17c65982a7cee43b47689f4c97e5663bc
// (tmp/v8-plug-valveaudit.out, the same generator fifteen hours later, on the re-proportioned
// 4.4 / 4.0 cm disc row row P1-G13 machined) prints `worstValveToPistonCm: 0.3163`. The claim
// was typed against the first state and no gate re-read it after the second.
// Written RED first: this law fails against the tree it lands in.
test('the published valve-train claims are the numbers their generator measures', () => {
  const r = spawnSync(process.execPath, ['scripts/valve-train-audit.mjs', '--check'],
    { cwd: ROOT, encoding: 'utf8' });
  const drifted = r.stdout.split('\n').filter((line) => line.startsWith('FAIL '));
  assert.equal(r.status, 0,
    `node scripts/valve-train-audit.mjs --check exits ${r.status}: the CLAIMS table pins a ` +
    `number the geometry no longer measures - ${drifted.join('; ') || r.stdout.slice(-400)}`);
});
