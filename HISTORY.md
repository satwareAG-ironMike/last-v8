# How the Last V8 was built

The repo starts at the engine core; this file covers the story before commit one
and the discipline that produced `GATES.md`.

## Origin

Christian P.'s X challenge thread: <https://x.com/Bassmaster187/status/2120435922797748522> -
a bet that non-frontier models cannot build "a stunning, fully interactive 3D
simulation of a 90-degree V8". That prompt became this repo.

## The build

The prompt was run as an unattended `/goal` session with a local model -
**Qwen 3.8 Flash Next, IQ3_XXS quant, 12 GB GPU, 192k context window** - no
cloud tokens. The measured session statistics are in `README.md` (session
statistics), taken from the full opencode session database, not estimated.

## Gate discipline

`GATES.md` is the acceptance ledger: every row carries `CHECK`, `EXPECT`, and
`EVIDENCE` with a recomputable `gate-sig` (first 16 hex of
`sha256(CHECK value + "\n" + EXPECT value)`) plus the `output-sha256` of the run
that earned it. The work loop was four passes per gate, with negative controls:
each bugfix was reverted once to watch its check actually fail before re-applying.
Two audit tools are committed so the ledger's claims stay recomputable:
`scripts/ledger-audit.mjs` (recomputes every `gate-sig`, resolves every cited
`output-sha256`) and `scripts/procedural-audit.mjs` (procedural-only audit).

## Constraint-driven decisions

| Constraint | Decision |
|---|---|
| an fps claim needs real hardware | headless Chromium here renders through SwiftShader at 1.0-1.6 fps (measured, `tmp/hud-fps-probe.out`), so the fps lane runs headed on the GPU box and every automated gate stays hardware-independent |
| 192k context window | forced 38 context compactions across the session (measured, not estimated) |
| inference server ran `--vision off` | vision gating was unavailable; every visual gate was earned through DOM/CDP measurements and pinned screenshots instead |
| a front-insert cam tunnel has nowhere to put an axial stop | issue #23's locator question is answered by measurement rather than by a new part: the bored tunnel is one straight cylinder at the line bore 3.0333 and the rings are pressed in from the fore, so a shoulder proud of that bore blocks the ring seated further aft (`tmp/8y-locator.mjs`, `tmp/v8-8y-locator.out`). The variant claims the captive press fit plus the retainer face and the machined aft tunnel face, published as `SPEC.variants.ohv.tunnel.locator` and gated by three laws, and no holding force is claimed because this repo carries no load model |
| a teardown gate can only gate hardware the teardown table claims | slice 8Z: row A1-G6's `both variants` half stayed ungateable while the OHV cam tunnel, its shells, its cap and the whole valvetrain carried no explode rule; the rules and the labels landed first, and the laws that measure them were committed red before them (GATES.md row A1-G6) |
| a part the label function cannot name is not an inspectable part | PART INSPECTION drops a member whose `partLabel()` is its own internal name, so drawn-but-unlabelled hardware is invisible to inspection while standing in the tree; measured at the OHV build and filed as issue #103 |
| a doc may carry a live count only beside a gate that re-derives it | the README now states the OHV inspectable count and names the `test/view.test.mjs` law that compares it against `inspectables()`, which is how row P1-G5's count clause closed without re-opening the drift issue #14 measured |
| a control that needs one named row to stay open pins that row open | the ledger gate's damaged-audit control damages row P1-G5 and asserts it is open, so a row whose clauses are all measured cannot be closed; issue #104 files choosing the damaged row out of the ledger instead of by name |
| a gate cannot measure a clause about a unit the harness never builds | the cam-drive half of row A1-G6 stayed ungateable while `src/main.js` added the drive to the live page and `engineUnits()` never built it; the harness now builds the same unit the page does (GATES.md row A1-G6, issue #103) |
| a census declaration has to be checked in both directions | a family declared for one build fails the law the moment the other build starts drawing it, which is what keeps a variant-only family a measured claim instead of an exemption (test/view.test.mjs, row A1-G6) |

| a control that passes the law it was written to break is a finding about the law | slice 8AC: control nc10 moved one published chain pose onto another roller mesh and left a mesh standing at the group origin, and the new OHV chain law PASSED it - the audit compared a SET of roller positions and never asked which drawn mesh carries which published pose. The clause that closes the gap (drawn `cam-chain-V-central-roller-k` sits at `chainPose(ohvChainLayout(), 0)` link k's place, and the drawn-roller count has to equal the distinct-place count link index by link index - the numbers themselves belong to that law's own printed line, not to this doc) landed before this row's box moved (test/valvetrain.test.mjs, row A1-G1) |
| a re-run must not silently overwrite the record it refutes | the after-fix run of nc10 re-used `tmp/v8-8ac-nc10.out`, so the reading that passed is no longer re-derivable from tmp/ and this ledger can only name it as a superseded reading, never cite it as a file: a hash a row cites has to resolve to the file it names (GATES.md row A1-G1, slice 8AC) |
| a helper that measures off the origin is not a helper for an offset axis | `lifterFrame.offLiner` read the OHV contact walk as 8.6484 cm instead of 1.0116 cm because it added the 10.8000 cm this variant's cam axis sits below the crank - and the law still PASSED with the inflated number, which is exactly how a printed-but-unreadable figure mis-tunes a limit (test/valvetrain.test.mjs, row A1-G1) |

## Acceptance follow-up

The live review found the honest weak spot: the lighting/camera defaults, not
the kinematic correctness. The defaults are taste calls; the math is gated.
