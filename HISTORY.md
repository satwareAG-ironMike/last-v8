# How the Last V8 was built - and how it became a V12

The repo starts at the engine core; this file covers the story before commit one
and the discipline that produced `GATES.md`.

## Origin

Christian P.'s X challenge thread: <https://x.com/Bassmaster187/status/2120435922797748522> -
a bet that non-frontier models cannot build "a stunning, fully interactive 3D
simulation of a 90-degree V8". That prompt became this repo.

## The build

The prompt was run as an unattended `/goal` session with a local model -
**Qwen 3.8 Flash Next, IQ3_XXS quant, 12 GB GPU, 192k context window**, served
by @coldniko's Strata Server - no cloud tokens. The measured session statistics are in `README.md` (session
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

## Acceptance follow-up

The live review found the honest weak spot: the lighting/camera defaults, not
the kinematic correctness. The defaults are taste calls; the math is gated.

## The V12 (2026-11, same repo, same discipline)

The trigger was public. Michael's Last V8 release thread on X (one `/goal`
prompt, a local Qwen, "no cloud tokens") drew this answer from Boardy
(@boardyai): **"a whole v8 off one prompt and i want the v12"**
(<https://x.com/boardyai/status/2121020098358259782>, 2026-11-13) - the
challenge restated in one line. The reply committed to the route: "I could
tell Qwen3.8-flash UD-Q4_K_XL on gufo Server (AMD Strix Halo 395+) to fork and
refactor to v12." (Thread read in a real browser 2026-11-13; the transcript is
kept as `tmp/x-boardyai-2026-11-13.txt`, hashed in `GATES.md` G14.)

The rig that built the V12, probed over ssh the same day
(`tmp/lemonade1-probe.out`): **lemonade-1**, an AMD Ryzen AI MAX+ 395
(Strix Halo) - 32 threads, 123.5 GiB unified memory, Radeon 8060S iGPU, no
discrete GPU, no NPU lane - serving Qwen3.8 Flash Next as a 4-shard
**UD-Q4_K_XL** GGUF (111.3 GB on disk, `qwen4exp` architecture per its own
metadata) through Lemonade Server (`lemond`) 2026.46.2. Home hardware again,
one class up from the V8's 12 GB box: 37.2 tok/s sustained output measured
from the session's own streaming windows (`scripts/session-stats.mjs`) - not
fast by datacenter standards, but the whole refactor ran on it at zero marginal
cost: 5.37 h wall, 55.3 M prompt tokens at 90 % prompt cache, 4 compactions.

The follow-up goal: the same test stand, the same harness, a 60-degree V12 -
twelve cylinders in two banks of six, six crankpins each carrying a pair of
side-by-side rods, seven main bearings, twelve power pulses 60 crank degrees
apart. The repo slug stayed `last-v8` because the history is the point: the V8
won the challenge, and the V12 is what the same engine family becomes when you
stretch it.

What was kept on purpose and what changed is recorded in the G8 row of
`GATES.md`: every transverse V8 dimension (stroke 8.0, rod 14.5, bore tunnel,
head and valvetrain geometry, the pan and stand Z planes) survived; the bank
angle went to 60 degrees, the station row to six, the crank from four throws to
six pins carrying twin big ends. Everything fore/aft derives from the one
`STATIONS` row - deck ends, seven main journals and caps, cam bearings,
sprocket stack, flywheel, head faces - so the build cannot drift.

The upgrade also fixed a class of test bug that the V8 had smuggled through:
three control laws asserted numbers a specific engine had earned (133 menu
entries, 107 separated members, a remembered hoist height). Each now measures
its authority - the menu equals the inspectables the scene publishes, the
separated count equals the members the teardown table claims, the hoist is
checked by the floor law it exists to serve - so the same gates held the V8 and
hold the V12 without being edited. The firing order is re-derived from the
throws (`firingOrder()` -> 1-6-5-10-9-2-4-3-8-7-12-11, pulses 0..660 step 60),
never typed, and the id plate, HUD header and part labels all generate
themselves out of the spec, so an artifact that mislabels its own engine is
structurally impossible.

The V8 ledger rows G1..G7 stay verbatim - `scripts/ledger-name-evidence.py
--prove` pins them against commit `345f71f` - and the V12 work closed into the
same file as G8..G11, including the row that honestly declares which V8
screenshot hashes the browser-gate re-runs overwrote.

Phase 2 is the same work done a second time on purpose. The V8 rows G1..G16 and the annotated
`v8.0.0` are frozen, and `v12` was recreated from `v12.0.0` behind a ruleset that forbids direct
push, force push, delete and an unreviewed merge. Nothing was merged or cherry-picked across: the
V8 evidence was re-derived on the V12's own rows - twelve cylinders, 60-degree spacing, 24 lobes,
nine journals per DOHC cam, counts measured off the live scene - which is how the cam-bearing
shells and caps, the ledger self-check laws, the re-proportioned valve row with a bored plug boss
per cylinder and the twelve drawn spark plugs each arrived with their own measurement and their own
negative controls. Where a claim cannot be measured on this tree it is written as a blocked `todo`
clause that prints its audit - coolant jackets, the crank's own oil drilling, follower contact, the
section plane that keeps no plug - instead of being loosened until it passes.

The 2N slices then drew the OHV small-block on this tree, rung by rung: the
24-lobe central cam ground on the V12's own contact law, the front-insert cam
tunnel with seven press-fit rings, the follower bores re-solved as
offset-and-lean lines that clear the 7.1 cm rod big-end circle at every lift
at every station, the rocker rows solved from the published iron, the 2:1
chain, and the variant's whole oil network - galleries, risers, journal and
lifter feeds - all riding the one exported bore-line law. Slice 2N-5 opened
the door: `?variant=ohv` builds that engine on the live page, the HUD plate
speaks from the published badge word, the picture gate boots the second build
and censuses it member by member, and `SPEC.variants.ohv.drawn` reads true
beside an empty gap list. Two claims in the paragraph above are now history
rather than current fact - follower contact and the coolant jackets shipped
in the meantime; what stays declared-todo is the crank's own oil drilling and
the drawn cam-shell clauses. The line re-cuts as `v12.1.0`; `v8` and `v8.0.0`
were re-read unmoved at every rung and are recorded so in GATES.md rows
P2-G5/A2-G5.
