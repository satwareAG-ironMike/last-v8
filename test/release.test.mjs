// Release identity gates for v12.0.0 ("Last V12"). One truth, four surfaces:
// the npm package version, the shell stamp the browser reads, the demo URL the
// README and the deploy contract publish, and the origin citation HISTORY
// carries. A release where these disagree is exactly the artifact-honesty
// failure the ledger exists to catch, so the test reads each surface from its
// file and compares - no surface is allowed to remember the V8.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const pkg = JSON.parse(read('package.json'));

// The version being cut. The git tag, the GitHub release title ("Last V12
// v12.0.0") and every string below follow this one constant.
const RELEASE = '12.0.0';

test('package version is the release version, description tells the truth', () => {
  assert.equal(pkg.version, RELEASE, 'package.json version must be the cut version');
  assert.match(pkg.description, /60 degree DOHC V12/, 'description must name the V12');
});

test('the shell stamp equals v + package version (window.__v12.version)', () => {
  const m = read('src/main.js').match(/window\.__v12\s*=\s*\{\s*version:\s*'([^']+)'/);
  assert.ok(m, 'no window.__v12 version stamp found in src/main.js');
  assert.equal(m[1], `v${pkg.version}`, 'stamp must not lag the package version');
});

test('demo URL: README and the deploy contract name the same V12 path', () => {
  const demo = 'michael.wegener.engineering/projects/last-v12/poc/';
  assert.ok(read('README.md').includes(demo), 'README live demo must point at last-v12/poc');
  assert.ok(read('specs/deploy.md').includes(demo), 'deploy contract must publish the same path');
});

test('HISTORY carries the X request that triggered the V12', () => {
  const h = read('HISTORY.md');
  assert.ok(h.includes('x.com/boardyai/status/2121020098358259782'),
    'the origin post URL must be cited');
  assert.ok(h.includes('i want the v12'), 'the request itself must be quoted');
});

// README fact hygiene (issue #121 outtake; the DOX honesty row "Generated drift"): a count
// the README hand-copies goes stale the moment the suite grows, and it had. At 357eff3 the
// verify table published "131 tests at this head, 123 passing and 8 declared todo laws"
// while `npm test` on that very head measured 139 tests / 132 pass / 7 todo
// (tmp/v12-74-baseline-suite.out
// b603aba358eef87805f37476a7bbb638edd68f843c5e62c4fdc51097b391cfae). A repeated number is
// allowed only where it names the release or the record it was measured at; a live count is
// the suite's own output, not the README's.
test('README publishes no hand-copied live suite count, and dates the counts it keeps', () => {
  const r = read('README.md');
  assert.ok(!/\d+ tests at this head|\d+ tests, \d+ passing|\d+ tests\b.*\d+ passing/.test(r),
    `the README hand-copies a suite count it cannot keep current:\n${r.split('\n').filter((l) => /tests/.test(l)).join('\n')}`);
  const lead = r.split('\n').find((l) => l.includes('measured on this tree'));
  assert.ok(lead, 'the README no longer says where its measured table was measured, so its numbers have no authority');
  assert.match(lead, /v12\.0\.0/, `the measured table claims "this tree" while the branch has moved on:\n${lead}`);
});
