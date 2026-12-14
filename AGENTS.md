# DOX framework

- DOX is highly performant AGENTS.md hierarchy installed here
- Agent must follow DOX instructions across any edits

## Core Contract

- AGENTS.md files are binding work contracts for their subtrees
- Work products, source materials, instructions, records, assets, and durable docs must stay understandable from the nearest applicable AGENTS.md plus every parent AGENTS.md above it

## Read Before Editing

1. Read the root AGENTS.md
2. Identify every file or folder you expect to touch
3. Walk from the repository root to each target path
4. Read every AGENTS.md found along each route
5. If a parent AGENTS.md lists a child AGENTS.md whose scope contains the path, read that child and continue from there
6. Use the nearest AGENTS.md as the local contract and parent docs for repo-wide rules
7. If docs conflict, the closer doc controls local work details, but no child doc may weaken DOX

Do not rely on memory. Re-read the applicable DOX chain in the current session before editing.

## Update After Editing

Every meaningful change requires a DOX pass before the task is done.

Update the closest owning AGENTS.md when a change affects:

- purpose, scope, ownership, or responsibilities
- durable structure, contracts, workflows, or operating rules
- required inputs, outputs, permissions, constraints, side effects, or artifacts
- user preferences about behavior, communication, process, organization, or quality
- AGENTS.md creation, deletion, move, rename, or index contents

Update parent docs when parent-level structure, ownership, workflow, or child index changes. Update child docs when parent changes alter local rules. Remove stale or contradictory text immediately. Small edits that do not change behavior or contracts may leave docs unchanged, but the DOX pass still must happen.

## Hierarchy

- Root AGENTS.md is the DOX rail: project-wide instructions, global preferences, durable workflow rules, and the top-level Child DOX Index
- Child AGENTS.md files own domain-specific instructions and their own Child DOX Index
- Each parent explains what its direct children cover and what stays owned by the parent
- The closer a doc is to the work, the more specific and practical it must be

## Child Doc Shape

- Create a child AGENTS.md when a folder becomes a durable boundary with its own purpose, rules, responsibilities, workflow, materials, or quality standards
- Work Guidance must reflect the current standards of the project or user instructions; if there are no specific standards or instructions yet, leave it empty
- Verification must reflect an existing check; if no verification framework exists yet, leave it empty and update it when one exists

Default section order:
- Purpose
- Ownership
- Local Contracts
- Work Guidance
- Verification
- Child DOX Index

## Style

- Keep docs concise, current, and operational
- Document stable contracts, not diary entries
- Put broad rules in parent docs and concrete details in child docs
- Prefer direct bullets with explicit names
- Do not duplicate rules across many files unless each scope needs a local version
- Delete stale notes instead of explaining history
- Trim obvious statements, repeated rules, misplaced detail, and warnings for risks that no longer exist

## Closeout

1. Re-check changed paths against the DOX chain
2. Update nearest owning docs and any affected parents or children
3. Refresh every affected Child DOX Index
4. Remove stale or contradictory text
5. Run existing verification when relevant
6. Report any docs intentionally left unchanged and why

## User Preferences

When the user requests a durable behavior change, record it here or in the relevant child AGENTS.md

## Child DOX Index

No child AGENTS.md files exist yet (scanned 2026-11-12). Project identity: this tree is the V8 engine, and the engine branch is `v8`, cut from tag `v1.0.0`; the repo slug `last-v8` is the name of that engine. `src/engine/spec.js` is the single geometry authority and `src/engine/layout.js` is the single switch helper: `SPEC.build.variant` selects `dohc` or `ohv`, `SPEC.variants` publishes each build, and every name, count, badge, id-plate line, pan plane, stand datum and cam-tunnel fact derives from that helper - nothing in `src/` or `test/` may type a derived value. `src/engine/variant.js` is the single door for the build itself: it reads `?variant=` off the page address (refusing an unpublished id by naming it), is the only writer of `SPEC.build.variant`, and publishes `shellDatums(id)`, the floor plane the cell plate, the camera rig's walk guard and the explode hoist all stand on - no other module may read `SPEC.stand.floorZ` as a stand guard for a build it was not given. Current durable docs at root: `README.md` (usage, structure, session statistics, verification commands), `GATES.md` (evidence ledger, gate-sig discipline), `HISTORY.md` (origin and build story), `LICENSE` (MIT, Michael Wegener / satware AG), `specs/deploy.md` (canonical deploy facts the site sync pins against - layout changes must update it in the same PR), `specs/grade.md` (the self-determined grade rubric of GATES row `A1-G10`: each complaint of the first review, the gate row that answers it, and the numbers `test/support/grade-facts.mjs` generates for it - never hand-copied, because `test/grade.test.mjs` refuses a rubric number its generator no longer produces). Release identity is one chain, gated by `test/release.test.mjs`: the `package.json` version, the stamp the page publishes (`window.__v8.version`, compared to `v` + the package version), the demo path `README.md` and `specs/deploy.md` publish, and the origin thread `HISTORY.md` cites must agree with one `RELEASE` constant. `package.json` carries 8.0.0, and the annotated `v8.0.0` tag names the release head: tag object `c56b4a0eb171ffa9a51b9e77ff94405a3b833b4d` wrapping commit `21228249272767ea0382ea7caa17001e3d903e9d`, its identity gate run inside `git archive v8.0.0` and recorded in row `A1-G8`. Row `P1-G9` keeps one clause open - the live-demo copy refresh in the site's own repo. Live counts are owned by the gate that measures them: a durable doc names that gate (`node test/screenshots.mjs` for the mesh / family / map census, `node test/controls.smoke.mjs` for the member table) instead of copying the number, and `test/ledger.test.mjs` refuses a copied count in `README.md` or `HISTORY.md`. Workflow, measured on this branch by the protections and the PRs into `v8`: work lands on `v8` only via PR with the required `test` check green and up to date (strict, context `test`), squash merge only, and no review is enforced in practice even though the legacy protection endpoint reports a one-review default; force-push and deletion of `v8` are refused (branch protection plus ruleset `27388767 protect-engine-branch-v8`, which carries deletion and non_fast_forward on `refs/heads/v8`). Because each merge is a squash, a feature branch carrying commits `v8` already absorbed reads CONFLICTING: the fix is merging `origin/v8` into the feature branch after proving `git diff --stat <branch-tip-at-last-merge> origin/v8` empty, never a rebase or replay, which is what keeps the commit SHAs `GATES.md` cites the ones it names. `main` and `v12` are the site's V12 tree: `v8` and `v12` are never merged or cherry-picked into each other. Tags: `v1.0.0` is the superseded first-release anchor and stays immutable behind ruleset `27178410 immutable-release-tags` (`refs/tags/v*`, deletion plus non_fast_forward); the annotated `v8.0.0` is the release anchor `specs/deploy.md` names. A published tag is never moved, re-cut or deleted - the tag ruleset is measured active with zero bypass actors by `bash scripts/branch-gate.sh satwareAG-ironMike/last-v8 v8 v1.0.0 v12.0.0`, the oracle of rows P1-G1 and P2-G1. Bearing partings are published facts, not drawing habits: `SPEC.block.mainSeat.lineBorePlaneDeg` and `SPEC.block.mainSeat.partGapDeg` are the plane and the angular gap a main bearing shell is machined apart at, `src/render/machining.js` `partWindows` / `splitDrilledRingX` derive both halves from them and refuse a drilling that stands in the gap rather than machining half a hole, and `test/block.test.mjs` refuses a shell drawn as one closed 360 deg ring (issue #47 ask 1). A published shaft is a stiffness contract as well as a circle: `src/engine/stiffness.js` derives the load the drawn valve spring puts on a rocker pivot from that spring's own geometry, solves the shaft as the continuous beam its published bearing lands make, and `test/support/shaft-beam.mjs` re-solves the same beam by an independent method that shares no formula with it; `SPEC.variants.ohv.rocker.shaftR` is the section that contract sizes (issue #74), so a deflection figure typed anywhere else is a fact with no owner. Candidate child scopes if they ever grow their own rules: `src/` (engine/render/ui law), `test/` (gate harness), `scripts/` (serve + ledger audit tools). Create a child doc only when such a scope gains rules not already owned here. Measurement basis of the render gates: `test/support/browser.mjs` pins the rasteriser (`--use-gl=angle --use-angle=swiftshader`, the backend a CI runner has), `test/support/record.mjs` holds the one backend predicate every check runs through, and `test/screenshots.mjs` publishes the frame budget (`SETTLE`) its pixel floors are derived on; a screenshot record that does not print its pinned-backend line is not evidence for a pixel row. Contact in that gate is plane-to-plane, not vertex-to-vertex: `test/support/tri-contact.mjs` measures the minimum distance between the DRAWN TRIANGLES of a declared pair (triangles off `test/support/ray-triangles.mjs` `trisOf`), its exactness is pinned against `three`'s own `Triangle.closestPointToPoint` by `test/tri-contact.test.mjs`, and a declared contact ceiling is a recorded reading of that law plus a stated allowance - a ceiling derived from a stride-sampled vertex reading is a fact with no owner, because the same iron read 0.1375 cm against an 0.08 ceiling on a corner-only re-tessellation that moved not one coordinate (issue #70). A rod's published length is the crank-pin-to-piston-pin distance in the throw's own plane (`SPEC.rod.length`, what `pistonAlong()` moves the piston on and what `test/timing.test.mjs` conserves); the line the drawn rod stands on is `SPEC.rod.spanCm` = `hypot(length, pinOffCm)`, derived in `src/engine/spec.js`, because two rods share one crankpin, each big end stands off its centre by `SPEC.rod.pinOffCm`, and each small end runs on the piston pin at the station (issue #90). Neither number is typed in `src/render/`, and a rod law reads the drawn small-end boss, never the canonical point `(0, rod.length, 0)` the group transform is aimed by - that typed probe is what let a 0.7000 cm miss read as seated.

## Honesty

Claims in all agent output (docs, posts, replies, reports) must be evidence-backed
and bounded by what the evidence supports:

| Rule | Detail |
|------|--------|
| No cross-domain comparisons | Never compare against a different class (datacenter vs home rig, home model vs frontier model) unless the comparison is backed by data. State "different problem" instead |
| Caveat in the same sentence | The limitation belongs next to the claim, not dropped or footnoted: "5.8 tok/s - slow, but zero marginal cost", never "fast, zero marginal cost" |
| Resolve conflicts before publishing | When numbers conflict across sources (transcript vs description vs post), resolve before publishing. Never ship both values |
| Concede in technical contexts | Admitting the limitation is what makes technical content read as genuine; promotion without concession reads as astroturf |
| Unverified is stated as unverified | A claim that cannot be checked against a primary source is labeled unverified or omitted |
| Artifact honesty | A shipped artifact that reports identity/version (stamps, `phpversion()`-style APIs) MUST tell the truth; placeholder or borrowed values are rejected at a release gate. Applies when the project ships versioned binaries |
| Generated drift | Repeated facts (versions, counts, inventories) derive from one named authority, generated not hand-copied; CI regen-diff enforces it - point at the generator or fixture, never duplicate the values |
