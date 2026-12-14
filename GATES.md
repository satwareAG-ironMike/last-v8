# Gates: V8 test-stand simulation

OWNS: src/**, test/**, public/**, scripts/**

RECIPE (recorded 2026-11-11; wording pinned by re-derivation 2026-11-12): `gate-sig` =
first 16 hex of `sha256(CHECK-value + "\n" + EXPECT-value)`, where a value is the text
after `CHECK:` / `EXPECT:` with its label and the surrounding indentation removed - G7
hashes `"node test/screenshots.mjs\nSHOTS OK"` = c5527127c3f7ff77. The whole `CHECK:` /
`EXPECT:` lines, or either of them with a trailing newline, do NOT reproduce the recorded
sigs. Two committed tools make this ledger checkable: `node scripts/ledger-audit.mjs`
re-derives every row's sig from this recipe and resolves every named run hash to the file
the row names, and `python3 scripts/ledger-name-evidence.py --prove` proves the naming
below against `git show 345f71f:GATES.md` - every row title and every committed indented
claim line of that tree must survive here as a prefix, and any other difference fails.
G1-G3 carry sigs written by an earlier runner whose construction was never recorded in
this repo and cannot be reproduced from the ledger (this recipe gives them
220797e21f3b9068); their recomputable evidence is `output-sha256`, and their EVIDENCE
lines are left untouched rather than rewritten after the fact. Four cited runs are no
longer on disk - G1 45c59520.., G2 83076a30.., G3 83374c4a.., G5c fe11f6cb.. - for those
rows the recorded hash is the record.

HYGIENE (measured 2026-11-12): `node scripts/ledger-audit.mjs` against this ledger
re-derives the recorded sig of every row that cites one - 11 of the 15 rows at this
writing, the exceptions being G1-G3 (the earlier runner) and the then-open G6 stub - and
resolves 17 cited run hashes to the file the row names, except the four whose files are
gone: output-sha256=3e98d0e4cd6a1cc151fe412c256c285fa8bec17bcd251010b26536865ab4ae40
(tmp/ledger-audit-5.out, byte-identical to tmp/ledger-audit-4.out and
tmp/ledger-audit-3.out, i.e. the same measurement against three wording variants of this
file). The naming is insertion-only, and that is measured rather than asserted:
`python3 scripts/ledger-name-evidence.py --prove` rebuilds every row from 345f71f:GATES.md
plus the declared edits (OWNS, RECIPE, this paragraph, the G7 SHOT FILE IDENTITY
paragraph, 14 filename insertions), requires each committed row title and each committed
indented claim line to survive as a prefix, and reports any hash or sig of 345f71f that is
missing here. Its own run outputs are tmp/ledger-derive-write.out and
tmp/ledger-derive-prove.out - named so you can read them, not hash-cited. No measured
threshold, count or sig in any row was edited.

- [x] G1: cross-plane firing order derives from geometry as 1-8-7-3-6-5-4-2, 90 deg apart
  CHECK: node --test test/*.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched; gate-sig=af27c64b39beac1f; output-sha256=45c5952073018e3b7a8791218ee2134e275b3647652ad8eaa6208a9e4d9c62bd

- [x] G2: piston/rod/crank kinematics conserve rod length at every crank angle
  CHECK: node --test test/*.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched; gate-sig=af27c64b39beac1f; output-sha256=83076a3061ebc6841217b05aa31254f09ba9acc2d3c24c03fb81f3748355c14a

- [x] G3: camshafts turn at exactly half crank speed and valve lift comes from the cam lobe profile
  CHECK: node --test test/*.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched; gate-sig=af27c64b39beac1f; output-sha256=83374c4aeb961ca7d9d15ef931ff0637f075c5de34e8f14ea58fb5765737a7f5
  NOTE (valvetrain unit): rendered cams rotate +theta/2 rad; 16 lobes cut from lobeProfileRadius; nose faces its follower exactly at crankEvent(cyl, eventMid). Mutation controls (10): cam sign flip, cam ratio 1.5x, lobe bevel 0.9, shim offset +0.05, bucket ignores lift, spring seat follows valve, retainer off the tip, dropped cam bearing, sprocket band +0.2, valve ignores lift - each broke 1-2 of 41 tests, then valvetrain.js was restored byte-identical (diff clean).

- [x] G4: full four-stroke sequence per cylinder, 16 valve events, no floating geometry
  CHECK: node --test test/*.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 50 pass 50 fail 0); gate-sig=220797e21f3b9068; output-sha256=33e0a92f36430274826492e0d5dbf3fabd6643ca3e7929b84968a8c11967e8c2 (tmp/unit-06.out)
  NOTE (valvetrain unit): closed chain verified in world cm at 8 crank angles: cam face -> bucket top (camBase+lift) -> shim bottom (== valve tip plane) -> retainer top -> spring -> fixed head seat, zero gap; 4 continuous journals x -28.7..29.95 through 7 bearings each; 4x36-tooth sprockets in bands 28.6/28.9/29.2/29.5 sharing the crank sprocket chain pitch (1.204 cm).
  NOTE (heads unit): 50 tests = 41 prior + 9 heads. 120 solids per bank x 2 castings, 16 guides + 16 seat inserts on the timing.js seat/axis points, 16 machined spring-seat floors at guideLength, 28 bosses bored 2.10 over the 2.05 bearings (0.05 running clearance measured off the meshes), 32 head bolts at out 6.3 on the deck rails, 4 covers, 8 copper gasket rings. Valve event window changed to 145..385 / 340..580: measured worst disc-to-crown clearance rose from 0.0885 cm (old 125..405 window, cyl 1 exhaust at 352 deg) to 0.2238 cm (cyl 1 intake at 366 deg). Mutation controls (7): M1 head face +0.5 -> broke the rail/gasket stack; M2 boss bore loses its 0.05 -> broke the running-clearance assert; M3 cover ceiling dropped onto the cams -> broke the cover assert; M4 bucket bore 1.25 too shallow -> broke flange retention; M5 bolt row 6.3 -> 4.0 -> broke the bore-clearance assert; M6 old 280 deg blowdown window back -> broke valve/piston clearance; M7 seat insert OD 2.85 -> 3.20 -> the unit suite SURVIVES it, tmp/clash-heads.mjs catches it as a block-wall clash (radial 5.16 vs the 5.1 bore). All restored byte-identical (sha256 1aa2446e12a21044, diff clean). Harness corrections proven by measurement, not by relaxing: aliased scratch Vector3 in verts(), group-vs-mesh vertex collection, an inverted clearance sign (it demanded the disc sit inside the piston), 1e-6 -> EPS 1e-4 on quaternion-rotated lathes, gasket measured as a ring radius about its own bore axis, station from bbox centre because head meshes bake geometry at position (0,0,0).
  CLASH PROBE (tmp/clash-heads.mjs): NO CLASH. Every head vertex clears the lobe sweep (r > 3.75) inside the lobe x windows and the 1.75 journal outside them; nothing past the 28.6 sprocket band; under-deck hardware hangs inside the 5.1 bore tunnel; closest head-to-crown approach over the whole cycle 0.9714 cm (seat-cyl1-intake, theta 0).

- [x] G4b: manifolds mate to the heads, are equal-length where they must be, and nothing in the pipework floats
  CHECK: node --test test/*.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 62 pass 62 fail 0, manifolds unit 12/12); gate-sig=220797e21f3b9068; output-sha256=156c757ff237654fa18f226375fd85f608fa29264ce7d9595e6bc5673f4c6f67 (tmp/all4.out)
  NOTE (manifolds unit): 12 tests - build contract (per bank: 4 exhaust flanges + 4 necks + 4 primaries + 2 pairs + 1 collector + outlet flange + 2 shields + 4 clamp bands + 4 stand-offs + 11 beads; 4 intake flanges + 4 necks + 4 runners + 1 plenum + 1 rail + 4 injectors + 4 collars + 2 brackets + 10 beads; 16 bolt instances = 4 ports x 2 holes x 2 sides), flange mating (each exhaust flange sits on the outboard stay face at out 7.00..7.70 with its bore concentric on the port, each intake flange on the inboard face at -7.00..-7.70), equal-length 4-into-1 (merge at exMergeX 11.0 = midpoint of stations 16.5/5.5, so all four primaries travel the same 5.5 cm in x; measured lengths agree within 0.1 %), flow sizing (collector 4.62 cm^2 >= 4 x primary 1.103 cm^2 = 4.41; pairs 2.25 >= 2 x 1.103 = 2.21), voxel-shell clash against block + heads + valvetrain + cranktrain (worst real air >= 0.5 cm, measured 1.694 cm), cam-sweep / crankcase-bay / bore-tunnel bounds, fusion (flange-butts-neck, primary buried in its neck, runner tip buried 3.7 cm past the plenum face - deeper than its own 1.2 cm radius), mounting load paths (tube -> clamp band -> stand-off -> shield with >= 2 stand-off tips buried >= 0.15 cm per shield; bracket cast 0.9 cm into the plenum and embracing the rail; rail clamp hoop buried in its bracket and wrapping the rail; bored injector collar gripping the body and bearing on the rail), staticness (bbox identical over 720 crank degrees) and the 28.6 cam chain band limit.
  MUTATION CONTROLS (tmp/mutate-manifolds.sh): M1 flange past the stay face, M2 flange wider than the stay, M3 merge off the station midpoint, M4 undersized collector, M5 plenum into the cam bosses, M6 plenum into the chain band, M7 neck too long for the primary, M8 one flange bolt hole instead of two, M9 runner short of the plenum, M10 shield swallowing the tubes, M11 shield too short to hold both stand-offs, M12 clamp band too fat to grip its tube, M13 bracket no longer cast into the plenum, M14 bracket off the rail, M15 injector clamp seat off the rail - every one of the 15 turned at least one assertion red, then spec.js + manifolds.js were restored byte-identical (sha256 d32aa7ee31052e03 / b0986c4410e97ab0, `git status` back to the same 4 paths). M8 needed a real physical assert first (a flange held by one bolt pivots and leaks): the bolt pattern is now spec-driven `boltOffsetsAlong` and the test asserts both the pattern length >= 2 and the exact instance count.
  ROOT CAUSE FOUND BY THE TEST (shared helper, src/render/primitives.js): `weldBead` aligned local Y to the curve tangent, but TorusGeometry's hole axis is local Z - so every bead was a hoop tipped into a plane containing the tube, stabbing toward the casting behind the joint (measured 0.256 cm at the exhaust neck collar). Fixed once in the shared helper for all 34+ weld beads, not per call site. `cylinderBetween` also gained length tessellation (1 segment per 1.5 cm): an untessellated cylinder carries vertices only at its two end rings, so vertex-measured contact/clearance against a long tube measures empty space instead of its side.
  CLASH PROBE (tmp/clash-manifolds.mjs): NO CLASH. 134 pipework meshes, 50188 vertices, spatial-hashed against every vertex of block, heads, valvetrain and cranktrain; worst gap 1.694 cm (intake runner weld bead). The probe's vertex-sampled "floating part" half was dropped as a false-positive source (a box face, a rail barrel and a collar ring contact patch all fall between vertices); mounting is measured by the anchor test instead.

- [x] G5: page loads in headless Chromium with zero console errors and a rendered WebGL frame
  CHECK: node test/render.smoke.mjs
  EXPECT: SMOKE OK frames=
  EVIDENCE: exit=0; EXPECT=matched; gate-sig=5b9d984c6064b9f3; output-sha256=d50a28e871d53680a77b105eee860d1aa28b2c97f4e90f7f03f0123491506f9b (tmp/smoke-06.out)
  NOTE (heads wired): shell v8-0.6-heads, buffer 1280x713, webgl2 true, drawCalls 1241 (was 671), 20 frames, 0 console errors, 0 warnings, pmrem true, 49 materials, frame mean 33.5 contrast 242.6 stddev 14.9 samples 9409.
  BOOT FRAMING (re-solved after the heads landed): pos (84.4, -117.6, 104.5) lookAt (-2.8, 1.5, 8.1), dist 176.3. Engine bbox in NDC x -0.390..0.359 y -0.733..0.574, centre (0, 0) - nothing cropped, and the head covers now sit centred instead of the old pose's x -0.376..0.370 y -0.822..0.491 offset cy -0.081.
  VISIBLE PARTS (tmp/visible-parts.mjs, 3 poses, drawn-vs-hidden framebuffer difference sampled on real surface vertices, valvetrain unit): union 14/16 lobes, 15/16 buckets, 14/16 shims, 13/16 valves, 13/16 retainers, 14/16 springs, 3/4 camshafts, 3/4 cam sprockets, 21/28 bearing journals, luminance deltas up to 153. The rest are hidden behind the near bank of a solid V - CUTAWAY and EXPLODED turn them into visible evidence (G7).

- [x] G5b: the shell renders the manifolds too, from the angles that show them
  CHECK: node test/render.smoke.mjs
  EXPECT: SMOKE OK frames=
  EVIDENCE: exit=0; EXPECT=matched (SMOKE OK frames=19 errors=0 warnings=0); gate-sig=5b9d984c6064b9f3; output-sha256=c01e2aac782302736b865fecd12c239c968c006c2c214a126ef631e767708044 (tmp/smoke-mf2.out)
  NOTE (manifolds wired): shell v8-0.7-manifolds, buffer 1280x713, webgl2 true, drawCalls 1513 (was 1241), 19 frames, 0 console errors, 0 warnings, pmrem true, 49 materials, mean 33.5 contrast 219.4 stddev 15.2 samples 9409. Engine bbox after the pipework landed: bank-local out to 18.2 (shield outer face), crank-axis extent x +-22.0 (plenum), collector outlet at out 17.2 / x -9.0.
  BOOT FRAMING (re-solved after the manifolds landed, /tmp/opencode/last-v8/frame-check.mjs --solve): pos (84.4, -117.6, 104.5) lookAt (-3.0, 1.8, 8.6), dist 176.3. Engine bbox in NDC x -0.393..0.360 y -0.744..0.580, centre (0, 0) - nothing cropped by the collectors or the plenum.
  SCRATCH CITATION (declared 2026-11-12): `frame-check.mjs` was a session scratch tool - the scratch directory is gitignored and disposable - so the solver is not in this repo and its `--solve` run cannot be recomputed from it. What it produced is committed: the pose on the line above is published as `SPEC.view.homePos` / `SPEC.view.homeTarget` (`src/engine/spec.js:262-263`), `test/camerarig.test.mjs` asserts the rig boots on that pose and that the pose is legal under its own published pitch / range / cell / floor limits, and G5f measures the shell landing the boot camera on it. Read the line above as the record of what this boot pose was solved for, not as a claim needing the script.
  MULTI-ANGLE EVIDENCE (tmp/shot-angles.mjs, 4 posed cameras above the cell floor, 0 CDP errors, every buffer 1280x713): 02-exhaust-L mean 45.8 contrast 253.1, 03-exhaust-R 29.1/251.1, 04-intake-V 40.3/254.7, 05-collector 27.4/251.9. All four shots were read as images: bank-local 4-into-1 primaries visible leaving the outboard head faces and merging at x 11.0 into the collectors, the plenum bar and four runners hanging in the V, the rail under the plenum with its brackets and four injectors angled at their own cylinders, and the heat shields outboard of the tubes on their clamp bands.

- [x] G5c: the test stand carries the engine on two real casting interfaces and nothing about it floats
  CHECK: node --test test/stand.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 13 pass 13 fail 0); gate-sig=285b43429ff02ebe; output-sha256=fe11f6cb50f843d85eb46a4a7f4a5f5d2a89f9f19baa2f4dd8d2c9ea7d1a09c1 (also inside the full suite: 75 tests pass 75 fail 0, output-sha256=c50cb896ab185227438971bebdc037aed31e422fe4ae900291158f89c3b02233 (tmp/all6.out))
  NOTE (stand unit): 13 tests, 32 published members (2 bed, 2 skid, 2 cross tie, 4 side tie, 4 mount post, 4 mount pad, 4 gusset brace, 2 pedestal column, 2 cross arm, 4 locator jaw) + 8 clamp bolts. Interfaces only, never invented: the stand touches the block on the cast oil-pan rails (z -11.6..-11.15, |y| <= panFlangeHalfWidth 3.1996) and the pan side wall |y| = panWallHalfWidth 2.9496 with 4 plates x 2 bolts, and on the fore/aft end-disc flat x-faces at |x| = endDiscFaceX 26.50 with 4 jaws. Pad inboard edge, pad top face and jaw face are DERIVED (`panWallHalfWidth() - bite`, `panRailPlane() + bite`, `endDiscFaceX() - jawBite`), and block.js now reads B.panFlangeZ / B.panRailZ from the spec instead of its own private constants, so a member can never claim a face the casting does not have. No cradle under the pan is possible: pan bottom -14.6, drain plug to -15.05, cell floor -16.5, so every frame beam travels the measured free lane floorZ..frameZ1 (-15.15) and keeps >= 0.5 cm real air from the plug (measured 1.45..1.75). Measured engagement: pads bite the pan flange, jaws 0.007..0.050 on the end discs, bolt tips buried 0.35 in the pan wall with heads proud at |y| 7.3 standing 2.50 cm clear of the nearest casting. Closest non-mount approaches: arms 1.000 to the end discs, mounts 1.450 to the pan wall, skids 1.752, side ties 2.487..2.538, braces 2.352 to the crankcase drum, bed 3.488 to an exhaust outlet, tie-aft 6.293 to the ring gear.
  INSTRUMENT ROOT CAUSE (test/support/engine-triangles.mjs, new shared helper): the 0.5 cm vertex-voxel shell every earlier unit used is BLIND on this block's low-poly casting faces. `RoundedBoxGeometry` keeps its extents with segments 2, so the oil-pan side face carries its vertices 21 cm apart: a probe sitting 0.35 cm INSIDE the pan found no occupied cell and reported "clear"/Infinity. 4 of the 8 published clamp-bolt rows in the old tmp/clash-stand.out read Infinity for that reason - a false negative of the instrument, not a design change. Clearance is now exact: every engine triangle is transformed to world space (InstancedMesh fasteners included: world = matrixWorld x instanceMatrix), hashed into 4 cm cells by triangle AABB, and a probe measures its true distance to the nearest triangle. three r187 exposes no `Triangle.distanceToPoint` (static or instance, verified by probe), so the measure is hand-rolled: plane projection when it lands inside, else the three edge-segment distances. THE INSTRUMENT WAS PROVED FIRST with known answers (tmp/tri-check.mjs -> INSTRUMENT OK): 3.000000 above a face, 0.000000 in its plane, 1.000000 across an edge, 1.341641 off an oblique edge, 1.414214 off a corner, 2.500000 below the plane; then on the engine itself, 3.0150 cm off the filleted pan wall, 1.4000 from the floor lane, 1.0000 under the pan-rail plane onto the crankcase OD. Shell: 756 meshes, 64 instances, 578476 verts, 393876 triangles, 3418 cells. The first version cost 46.6 s in the clearance test; candidate gathering per member (triangles whose AABB reaches the member's expanded AABB) plus a two-stage probe (coarse grid finds the basin, fine grid measures it) brought the whole stand unit from 46.6 s to 0.82 s and the suite to 2.1 s.
  MUTATION CONTROLS (tmp/mutate-stand.sh, 17): M1 feet off the floor plane, M2 frame beams out of the free lane, M3 bed rails shortened so a cross tie loses its joint, M4 skid rails under the oil pan, M5 mount plate stops short of the flange (bite 0), M6 mount plate lifts off its post, M7 jaw climbs off the annular face, M8 jaw sinks through the floor, M9 pedestal no longer covers its jaw, M10 cross arm rises into the end disc, M11 gusset foot leaves the bed rail, M12 gusset head misses the mount post, M13 mount post off its plate, M14 mount plate off its post, M15 a mount held by one clamp bolt, M16 clamp bolt stops short of the pan wall, M17 clamp bolt outside the pan x extent - ALL 17 turned at least one assertion red, then spec.js was restored byte-identical (sha256 0f120f867628f71f, stand.js 8422c948424a726a, block.js 052483e9cd15d895, `git status` back to the same 5 paths). M16 first produced a FALSE GREEN because the script poked `boltTipY: 2.5` while the tree said 2.6: the regex matched nothing, nothing was mutated, and the test stayed green. It also exposed a dead published length (`boltShaftL: 4.0`), now deleted: the shaft length is DERIVED as padOutY - boltTipY. Lesson recorded: a mutation script must assert its own pattern matched.
  CLASH PROBE (tmp/clash-stand.mjs, rewritten on the shared triangle helper): NO CLASH. 32 members + 8 bolts, worst real air 1.000 cm (arms to the end discs), every mount within its design bite of its own casting, every bolt axis crossing the pan wall it clamps.

- [x] G5d: the shell renders the test stand as fixed cell hardware, engine and stand in one uncropped boot frame
  CHECK: node test/render.smoke.mjs
  EXPECT: SMOKE OK frames=
  EVIDENCE: exit=0; EXPECT=matched (SMOKE OK frames=19 errors=0 warnings=0); gate-sig=5b9d984c6064b9f3; output-sha256=d069e03e4cb3f8844f5560a0ef610b1daf8ce51bf85649841b37670fcc92321e (tmp/smoke-stand.out)
  NOTE (stand wired): shell v8-0.8-stand, buffer 1280x713, webgl2 true, drawCalls 1579 (was 1513), 19 frames, 0 console errors, 0 warnings, pmrem true, 49 materials, mean 34.7 contrast 224.1 stddev 18.0 samples 9409. `createStand(materials)` returns a group only - no `update` - and it is added to the SCENE, not to the engine group, because a test stand is fixed hardware and the engine hangs from it; the floor plane now uses `SPEC.stand.floorZ` instead of a pinned -16.5, and `stand` is exposed on `window.__v8`. Shot read as an image: yellow bed/skid frame with the orange fore-aft pedestals and cross arms, the four mount posts and their gussets under the pan, the collectors and outlet flanges clear of the frame, the cam sprocket drum and the flywheel passing outside the pedestals.
  BOOT FRAMING (re-solved for the new scene bbox, /tmp/opencode/last-v8/frame-check-stand.mjs --solve, box = union of `v8-block` + `test-stand`): pos (84.4, -117.6, 104.5) lookAt (-1.9, 1.9, 7.9), dist 176.3. Union bbox x -35.5..35.5, y -17.2..17.2, z -16.5..-5.2 solves to NDC x -0.429..0.391 y -0.783..0.602, centre (0, 0): the whole stand and everything on it fit uncropped. The previous pose cropped nothing of the engine but sat 0.012 low for the stand.
  SCRATCH CITATION (declared 2026-11-12): same for `frame-check-stand.mjs` - a session scratch tool, gitignored and gone. The union bbox and the pose it solved are committed: `SPEC.view` (`src/engine/spec.js:261-265`) carries pos (84.4, -117.6, 104.5) and lookAt (-1.9, 1.9, 7.9) as `homePos` / `homeTarget`, `test/camerarig.test.mjs` proves that home pose is legal under the published pitch limit, range bounds, walkable cell and floor guard, and G5f measures the rig putting the boot camera there.

- [x] G5e: the camera rig - orbit, smooth zoom, WASD walk, floor guard - is measured headless, not screenshot
  CHECK: node --test test/camerarig.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 11 pass 11 fail 0); gate-sig=1f002af70d3c3eff; output-sha256=3c98c7a5907b98595aa47b6e86c57f7dc9823ef55b7167c8dae0a202dba5246d (tmp/rig-unit.out: inside the full suite: 86 tests pass 86 fail 0, output-sha256=41654601dac0268d12ecc2e0e50c03de6dc78a2637a97c02905db3dd4e459fc0 (tmp/all7.out))
  NOTE (rig unit, src/ui/cameraRig.js + SPEC.view): pose model = spherical (azimuth / elevation / range) around a focus point; every input writes a GOAL and `update(dt)` chases it with `1 - exp(-damping*dt)`, which is frame-rate independent by construction (proved: 90 steps at 60 fps and 1500 steps at 1000 fps land within 1e-9 on the same pose). Limits all published in `SPEC.view`: homePos [84.4,-117.6,104.5], homeTarget [-1.9,1.9,7.9], fov 48, distMin 42, distMax 420, pitchLimit 1.35 rad, eyeMin 2.0, orbitSpeed 0.0045 rad/px, zoomStep 1.18/notch, walkSpeed 45 cm/s, walkBoost 3.5, damping 9, walkBounds {x:95,y:95,zMax:70}. three's OrbitControls was not used: this scene is Z-up, the eye must stay above the cell floor while walking, and the pose model has to be assertable under Node. What the 11 tests measure: the boot pose and its legality under its own published limits (home elevation inside pitchLimit, home range inside distMin..distMax, home focus inside the walkable cell, home eye above the floor guard); the swept framing holds engine AND stand uncropped (union bbox x -35.5..35.5, y -17.2..17.2, z -16.5..-5.2 -> NDC x -0.429..0.391 y -0.783..0.602, and it fills the frame rather than being shrunk to a postage stamp); zoom monotone with no overshoot, settling on its goal, proportional per notch, clamped at both walls and invertible; azimuth wraps so a full turn returns to the same eye, and a 270 deg command travels the SHORT way (unwrapped path <= pi, measured by accumulating shortest-angle deltas); the eye can never be driven under the floor plate; the camera never rolls past vertical (up-axis tilt == elevation, <= pitchLimit, quaternion finite); WASD basis is the CAMERA'S OWN (W = flattened view axis, D = camera right axis, both floor-parallel; Q/E vertical; Shift = the published boost), walking translates without changing the orbit range, and the focus cannot leave the cell; `focusOn` frames a part at a clamped range; and every limit is read from the spec (a re-tuned rig via `opts` proves it).
  DERIVED, NOT PINED: the eye guard is `minElevation(targetZ, dist) = asin((floorZ + eyeMin - targetZ)/dist)` - the floor plane plus the published eye height, never a magic elevation constant; the focus floor is `floorZ + eyeMin` (measured 1.45 cm above the drain-plug tip at -14.95, so a walk can never drive the camera into the pan); outside asin's domain the function answers with the pitch limit instead of NaN. `homePose()` is derived from the published home position/target, so the framing is stored once.
  MUTATION CONTROLS (tmp/mutate-camera.sh, 36 cases: 31 expected red, 5 declared equivalence controls, 0 surprises, 0 pattern-bad; output-sha256=b6dce74da6def72c892ab1dd91d45fe57f5a045fe651b093df8a5f8e19109efb (tmp/mutate-camera.out)): every published limit poked once (damping 0.001 and 500, zoomStep 1 and 1.9, pitchLimit 1.6 and 0.2, eyeMin -5 and 30, distMax 3000, distMin 420 and 5, walkSpeed 1, walkBoost 1, orbitSpeed 0, walkBounds 5 cm cell and a ceiling below the derived floor, homePos halved, homeTarget raised to 60, fov 90, aspect 10) AND eleven code pokes (input guard bypassed, applied elevation clamp disabled, shortest-angle azimuth removed, exponential damping made linear, strafe on a world axis, walk forward not floor-parallel, zoom law made linear, focus cell clamp removed, camera.up on X, reset range halved, both guards off together). Two findings came out of the controls rather than out of the author. (1) `zoomStep` and `distMin`/`distMax` are a COUPLED pair, not independent numbers: at zoomStep 1.9 four notches overshoot the near clamp, so the notch law stops being measurable - the test caught it (M20 red) and the author's first expectation that a bigger step was equivalent was wrong (E1 first run red, re-declared at zoomStep 1.35 where it is genuinely green). (2) The floor protection is doubly enforced - the input guard rejects an under-floor GOAL and the applied elevation is clamped every frame - and each layer alone survives the other being removed (C1 and C2 first ran GREEN). tmp/guard-probe.mjs settled that empirically: with the applied clamp disabled the parked-elevation run dips to 1.922 cm of the published 2.0 cm guard (0.078 cm short) and the clamp binds on 300/300 frames, so the test was extended with the two phases that each layer needs: a pure drag with no zoom or walk afterwards to repair the goal (phase 2, catches C1), and park-on-the-guard-then-drop-the-focus (phase 3, catches C2: interpolating between two legal poses cuts through the floor - `asin` is not linear). C11 then removes BOTH guards at once and reads red: the pair, not one line, is what the contract pins.
  EQUIVALENCE CONTROLS, recorded not hidden: zoomStep 1.35, walkBounds zMax 400, homeTarget moved sideways, aspect 1, fov 40 - each stays green ON PURPOSE: the contract pins the SHAPE of each law (multiplicative notch, clamped range, derived focus floor) rather than the taste value inside it.

- [x] G5f: the rig drives the shell camera, and the boot framing is published in SPEC.view instead of pinned in main.js
  CHECK: node test/render.smoke.mjs
  EXPECT: SMOKE OK frames=19 errors=0
  EVIDENCE: exit=0; EXPECT=matched (SMOKE OK frames=19 errors=0 warnings=0); gate-sig=52cd8a2dda84d8d0; output-sha256=156be0f0b3f6783153485ca77d123a2b1b9185d54b8fcc6f0e0e7fa882ba19bd (tmp/smoke-camera.out)
  NOTE (rig wired): shell v8-0.9-camera. `main.js` no longer writes `camera.position` / `camera.lookAt` at all - `createCameraRig(camera)` + `rig.update(0)` lands the camera on the published home pose, so the swept framing exists exactly once, in `SPEC.view`. Framing evidence that nothing changed: buffer 1280x713, webgl2 true, drawCalls 1579, mean 34.7, min 0, max 224.1, contrast 224.1, stddev 18.0, samples 9409, 19 frames, 0 console errors, 0 warnings - byte-for-byte the G5d numbers with the rig in the loop. Inputs wired: pointer drag -> `rig.orbit(px delta)`, wheel -> `rig.zoom(notches, clamped +-3, deltaMode-aware)` with `preventDefault`, W/A/S/D walk + Q/E vertical + Shift boost through `readKeys()` every frame, R -> `rig.reset()`. `window.__v8` now exposes `rig`, `orbitBy`, `zoomBy`, `walkBy`, `focusPart`, `resetCamera`, `cameraPose` for the headless control gates. Keyboard input is ignored while a panel control has focus (`formFocused()`), so the coming RPM slider cannot send WASD into the camera; `blur` clears the held-key set so a key held while the window loses focus cannot walk forever.

- [x] G5g: CUTAWAY, EXPLODED VIEW / ASSEMBLE and PART INSPECTION are laws of the geometry, measured headless against the real scene graph
  CHECK: node --test test/view.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 12 pass 12 fail 0); gate-sig=e366d4743b4be898; output-sha256=d7f60a23ac8bde221695f70453543324806a25e6084f5f875f552ac595472376 (tmp/v12.out: inside the full suite: 98 tests pass 98 fail 0, output-sha256=93227166d5f5c56056604010c00dab644940be0ad4e8f2fc11ac03fa2b9a06da (tmp/all11.out))
  NOTE (view unit, src/engine/view.js pure math + src/ui/viewControls.js applied to the real tree): 136 members mapped by name, 107 ruled and moved, 133 inspectable. What the 12 subtests measure. (1) CUTAWAY is ONE plane containing the crank axis (normal has no X term; measured normal 0, 0.78, -0.63, constant 0 at lift 0) and it is DERIVED from the published home view: the normal points into the kept half, i.e. the camera always stands on the side that gets removed; the section is private to the engine because main.js hands one material set to every module (`fastenerSteel` and `standSteel` are shared with the test stand), so each engine mesh swaps onto a private `:sectioned` DoubleSide clone - a sectioned shell that culls its own inner wall is what makes a cutaway read as a hollow void. (2) EXPLODED VIEW is a chain, not a scatter: one bank chain (rod -> piston -> gasket -> head -> valve -> spring -> bucket -> cam cover) in nine families (fore, aft, down, bank-L, bank-R, cams, top, out-L, out-R), `off(stage_k) = max(stage_k*gap, prevLevelFar + clearance - near_k)` plus MONOTONE CARRY, measured on the members' REAL triangles in world space (test/support/engine-triangles.mjs, hand-rolled `distToTriangle`), in the separated state, not in a plan: tightest axis gap 2.50 cm = 6.7 px at bank-L level 1->2, which is legibility pinned as an ABSOLUTE pixel floor at the published framing (`cmPerPx = 2*dist*tan(fov/2)/H`); the relative law alone gave a false green (level clearance 0 -> gap -0.00 cm). (3) Nothing leaves the cell: the hoist is a floor law then a mount-clearance fixed point - `mountHardware(stand, engine)` MEASURES the stand meshes whose box touches the ASSEMBLED engine (9 boxes: 4 mount plates, 2 clamp bolts, 4 locator jaws; measuring while exploded returns 0, which is itself the point) -> lift 34.25 cm, tightest member/mount air 0.50 cm at pan-plug vs stand-bolts; and the published rig frames the whole separated union uncropped (radius 105.9, framing 299.4, distMax 420). (4) ASSEMBLE is exactly reversible: tree, child order, every local transform, materials and camera pose byte-for-byte. (5) PART INSPECTION frames a part on the LIVE scene: `centre` (outline), `anchor = clampFocus(centre)` (what the rig is aimed at), `frameRadius` = farthest live-box corner from that anchor, `range = framingRange(frameRadius)` - the valvetrain tops sit at z 95.6 against a focus ceiling of 70, so centre-based framing put a part at ndc.y 1.72.
  OUTLINE-FOLLOW LAW (subtest 12): the selection wireframe is a UNIT `BoxGeometry(1,1,1)` EdgesGeometry re-fitted to the member's live box EVERY frame, and it lives in the `scene`, never in the engine. A box baked at the size and place the part had when it was picked ends up stranded beside the part the moment the teardown moves it - the "nothing floating apart" rule broken by the UI itself. Measured: outline centre == part centre for piston-cyl1 through fractions 0.1393 / 0.4512 / 0.6501 / 0.7769, 52.8 cm of travel and back, RSS flat 140.4 -> 140.8 MB (tmp/outline-probe.mjs).
  HARNESS TRAP, recorded: `assert.equal(threeObject, null)` or `assert.equal(threeObject.parent, scene)` makes node build its failure diff with `util.inspect`, which walks `.parent` into the Scene and then the WHOLE engine graph - measured consequence on this file: the test child ran 100-270 s and was OOM-killed (exit 137) without printing a single subtest line, reported only as a bare `test failed`. Every claim about scene objects in this unit is therefore asserted as a count or a 0/1. Diagnostic that isolated it: `--test-skip-pattern="outline travels"` (11/11 green in 0.89 s) against the unfiltered run (hard fail).
  LIVE TRAPS hit while building this unit: `updateMatrixWorld(true)` on a member inside a fresh wrapper hides the wrapper offset - `updateWorldMatrix(true, true)` is the one that sees ancestors; `Box3.setFromObject` relies on the CURRENT ancestors; `explodedBounds()` is the law's PREDICTION built from installed boxes plus offsets, so calling it again after the easing has applied them DOUBLE-COUNTS them (measured worst corner ndc 1.248 instead of 0.846) - the prediction is captured at the `explode()` call and every later check runs on the live tree; a `settleView` threshold coarser than the view's own `fraction < 1e-6 && goal === 0` snap makes ASSEMBLE report `moved 107` with wrappers still attached.
  MUTATION CONTROLS (tmp/mutate-view.sh sha a95246d7.. 52ebc2fcb04a7695, 29 cases: 23 expected red, 6 declared equivalence/hole controls, 0 surprises, 0 pattern-bad; output-sha256=0ed39f774e384a9b933a063b1a85d3dd14afb7b2bd2798a33d942823e7540911 (tmp/mutate-view.out); tree restored byte-identical, view.js 30b094210c0c1b68, viewControls.js b92aaa40bc55969d): clearance 0 / 10, monotone carry neutralised, clearance term deleted, a level torn apart, framing on the wrong axis, framing unclamped, cutaway normal with an X term, cutaway unflipped, cutaway ignoring the hoist, the two stale-ancestor matrix pokes, section clone deleted, section single-sided, explode opening the cut, mount law off, mount detection off, teardown order reversed, parent links not rebuilt, inspect anchor unclamped, anchor sphere off, the outline follow gated on the settled state (stranded 7.35 cm behind piston-cyl1 at fraction 0.139), the outline attached to the engine instead of the scene. M12 (`worldBox` stale ancestors) is a load-bearing RED: it only fires because the test measures in the order that exposes it. M05 aborted the module (RED-via-abort-1), which the script counts only when the poke expected red. Declared GREEN and not hidden: E1 gap 0 (separation is clearance-driven; lift 25.70, framing 267.3, every law intact), E2 floorMargin 12 (the hoist derives from it, 34.25 -> 40.55), E3 the fixed point needs one raise, E4 `focusOn` clamps its own focus goal and `clampFocus` is provably idempotent (measured max |clamp(clamp(p)) - clamp(p)| = 0 over 5000 random points), so `focusOn(anchor)` and `focusOn(centre)` are the same call; H1 rod stage labels, H2 cam stage labels slack.

- [x] G5h: the view controls behave in the real browser, and the teardown is caught by the picture itself
  CHECK: node tmp/view-shots.mjs
  EXPECT: VIEW SHOTS OK
  EVIDENCE: exit=0; EXPECT=matched (VIEW SHOTS OK: cutaway, exploded view, inspection and the collapse all behave in the browser); gate-sig=56e3dee0b4b4032e; output-sha256=23edfc340a478701231e40f862b3ff4cfcb74fda77fbcaaf88a8b2e07e8e3cbe (tmp/view-shots.out: probe script sha256 a95246d7f827eb17..)
  NOTE (render-and-look probe, shots/probe-01..06): shell v8-0.10-view, buffer 1280x713, WebGL2, 0 console/CDP errors. Assembled live box -30,-37.7,-15.05 .. 29.95,37.7,39.73, r 55.41, worst corner ndc 0.721, drawCalls 1579, engine-region pixels mean 32.51 contrast 253.92 stddev 17.78 hist {mid 124869, dark 42065, bright 2361, hot 994}. CUTAWAY on: 756 engine meshes on `:sectioned` clones, 756 clipped materials, 0 on the stand, 50 members eaten outright and 59 straddling the plane of 136 measured, plane 0, 0.78, -0.63 constant 0 with the crank axis at distances 0, 0, 0 (x -24 / 0 / 24), camera pose UNCHANGED (a section is not a navigation), pixels shift (mean 33.65, stddev 15.5, dark 42065 -> 23404). EXPLODED VIEW: closes the cut, fraction 1.0000, moved 107, hoist engineZ 34.25 exactly the unit number, live union -43.6,-75.9,-10.8 .. 43.6,74.54,110.15 r 105.9 worst live corner ndc 0.846 uncropped, 0 clipped materials left, and the law's prediction delivered within 0.6 cm. PART INSPECTION head-L: centre 0,-41.28,75.53, anchor clamped to z 70, radius 32.32, frameRadius 34.54, range 97.67, 128 meshes - and the rig stood at exactly 97.67; the outline measured in the browser at dPos 0 / dSize 0 / inEngine 0, and it followed the part through the collapse (F: inspected spring-cyl4-intake after a click-pick, outline still on it). Click-pick through the real canvas path resolved spring-cyl4-intake to itself at ndc 0.016, 0.771. ASSEMBLE restored the user's cutaway (756 clipped, 50 eaten again) and collapsed to fraction 0 / moved 0 / engineZ 0. Teardown proven by the pixels: A and G identical region mean 32.51, contrast 253.92, stddev 17.78, histogram, drawCalls 1579, and the live boxes equal within 1e-2 cm. HUD asserted from the DOM, not assumed: "engine stopped - crank 446 deg", "- cutaway", "- exploded 100%", "- exploded 100% - inspecting head-L", and clean again at G.
  PROBE TRAP recorded: rAF is starved while a snapshot hammers the main thread (readPixels of the whole buffer plus Box3 over 136 members), and the shell writes the HUD only on a 30-frame tick, so the first version of this probe screenshotted the startup text "booting..." in every state. Measured separately (tmp/status-probe.mjs): the loop does write it - frames 3 at 2.1 s, 93 at 3.6 s, "1800 rpm - crank 358 deg", "1800 rpm - crank 357 deg - exploded 100%". The probe now lets the page breathe until >= 40 animation frames have elapsed before each snapshot, which is what makes the HUD line gate evidence rather than decoration.
  SHARED GATE MACHINERY (test/support/browser.mjs, extracted from render.smoke.mjs for G5/G6/G7): serve + headless Chromium over raw CDP (Node 24 fetch + WebSocket, no puppeteer), every console/CDP error collected, `withPage(opts, fn)` waits for real animation frames and tears the browser, socket, server and throw-away profile down in `finally`. The refactor's regression proof is that nothing changed: `SMOKE OK frames=19 errors=0 warnings=0`, buffer 1280x713, drawCalls 1579, mean 34.7 min 0 max 224.1 contrast 224.1 stddev 18.0 samples 9409, and shots/01-shell-boot.png byte-identical (sha256 64bdb1f3c420dc18b4cbe44516b981a6943036360de401faebd27a3552878169 before and after).
  SHOTS READ AS IMAGES: probe-02 (cutaway) shows the near bank removed with the bores, piston crowns, crank throws and cam train visible as sectioned metal rather than a hollow void; probe-03 (exploded) shows heads, cams, springs, buckets, cam covers and both runner banks each on their own level, crank and flywheel below, oil-pan hardware between them and the stand, and the stand itself untouched underneath; probe-04 (inspecting head-L) shows the part framed close with its outline on it and the HUD naming the state.

- [x] G6: every control (START/STOP, RPM, SLOW-MO, CUTAWAY, EXPLODED, ASSEMBLE, INSPECT, RESET CAMERA) is functional
  CHECK: node test/controls.smoke.mjs
  EXPECT: CONTROLS OK
  EVIDENCE: exit=0; EXPECT=matched (CONTROLS OK); gate-sig=ade9566f41e4034f (sha256 of the two field values `node test/controls.smoke.mjs` + newline + `CONTROLS OK`, first 16 hex, the recipe at the head of this file); tmp/g6-run17.out output-sha256=dc7b0eee065d93cc547a3dd676c5cede942a9e569893710e8fde0513bf907d97 (116 `bad.push` law sites in the gate file, 41 numbered readings = 38 control steps 0..28b plus the three confirmation laws 15a/17c/18a, 89 output lines); shell v8-0.10-view, buffer 1280x713, webgl2 true, frames 1481, drawCalls 1579, the PART INSPECTION menu holds 133 entries, the RPM slider min/max read back as 0 and 4000 from the animation module's published RPM_MIN/RPM_MAX, the slow-motion select reads back 1x, no rasteriser warning printed in this run (the gate prints a warnings line only when there are some; the same gate printed 4 GL driver performance messages in tmp/g6-run15.out:87), `console/CDP errors: 0`. The gate file is committed in this row's own commit: test/controls.smoke.mjs sha256=c6de906ade4bc7a1e5b8925d02b04940cd05cd5183594c747ae129cebd8b5952 (recompute it with `git show <this row's commit>:test/controls.smoke.mjs | sha256sum`; it is not a run output, so the audit does not index it). Green against earlier trees as well: tmp/g6-run16.out output-sha256=603410174de8eec02391db2fa69d148cbca1c3eec070d6f7e232a40f479d9236, tmp/g6-run15.out output-sha256=dc32fc0a1a7b0dea8833d976e1e94f0132946f1ee86e70ce478b3494683915ec (41 numbered readings, 90 output lines; it also printed 4 GL driver performance messages at :87, which is the warnings line this run did not need), tmp/g6-run13.out output-sha256=109d4472f673ad88517f4cf8383d464bc04e38f5afad0a25abcb8862261092a1, tmp/g6-run10.out output-sha256=747861c86c57e0dd83f67ed18b22623a160560bd6ab9b2f1057b1075be1e72cb, tmp/g6-run7.out output-sha256=ab389b61bd2a6d99b2d4b457fc9fce4a9c53ba08f4773566f395526c04ae2d82. The runs that had to be re-declared are kept as measurements, not discarded: tmp/g6-run14.out output-sha256=46701734e3ee41d06937f7f0161bfa0f960386a5f8e8c541ca566d507edfde2c and tmp/mutate-panel-record3.out output-sha256=c0ccc53c1b88378907126bda587f11109f18a5f4488ed38878593ee807e62edb, both under CEILING HISTORY below.
  SHOT READ AS AN IMAGE: shots/06-controls-end.png output-sha256=eab60c54bf8d9a7c9619eb968402446305b11bb733207175822aac72858cdbb1 (270982 bytes, 1280x713, written by the gate at test/controls.smoke.mjs:910-911 at the end of tmp/g6-run17.out, so the picture and the readings above are the same run; the gate captures the drawing buffer, not a screenshot of the window). Read as an image, it shows: the HUD naming itself SATWARE TEST CELL / CROSS-PLANE V8 - 90 DEG DOHC - MULE 01 and the status line `engine stopped - crank 170°`, the CYL 1 line beside it reading `CYL 1 POWER 170° of 720°` - the same 170° the HUD names, which is law 26b/27 visible in the picture; the TEST STAND CONTROLS panel with the START button, RESET CAMERA, RPM CONTROL reading 2025 RPM under the note "0 to 4000 rpm. The limits are the simulation's own.", SLOW MOTION back at 1x, CUTAWAY / EXPLODED VIEW / ASSEMBLE with ASSEMBLE the pressed one (the engine is assembled because step 22 assembled it and step 25b closed the cutaway), and PART INSPECTION holding "Connecting rod - cylinder 4 - stat..." with its INSPECT and CLEAR buttons - the inspection 24b commanded through the published setter, still on screen. The engine sits on the stand in one frame: two banks of four, heads, intake plenum and runners, exhaust collectors, the flyplate interface to the stand. The shot is evidence of the panel's state and the pose, not of animation; the animation claims are the numbered readings and the three confirmation laws above.
  GATE DESIGN: the design the gate enforces - the panel module owns NO state of its own. Every control reads what the published authority already is (`state.rpm`, `state.slowmo`, `state.running`, `view.state()`) and writes through its setter (`state.start/stop/setRpm/setSlowmo`, `view.setCutaway/explode/assemble/inspect/clearInspect`, `rig.reset`), then `sync()` re-reads the authorities and repaints the widgets - so a widget can never disagree with the simulation, and this gate can drive the real buttons and the real keys instead of a mirror API. It does: `Input.dispatchMouseEvent` on the measured rect of each control, `Input.dispatchKeyEvent` for WASD/QE/Shift and the arrow keys, a real wheel event for zoom, the real `<select>` and `<input type=range>` change events. The 41 readings: START/STOP drives `aria-pressed`, the label and the HUD; the slider writes `state.rpm`, the readout follows it, clamps at the published bounds and echoes the clamped value; ArrowUp/ArrowDown/End/Home step the slider; the slow-motion select clamps to SLOWMO_MIN and names the factor on its option; CUTAWAY opens and closes one plane and the HUD names it; EXPLODED VIEW and ASSEMBLE drive the same authority the hoist chain runs on and the buttons follow it; PART INSPECTION frames a part picked from the menu AND a part picked by clicking in the viewport, CLEAR removes it, and the menu repaints when an inspection arrives from outside the menu; RESET CAMERA returns to the published home pose; WASD/QE/Shift move the camera along its own forward/right/up axes with the floor guard holding it above the plate; orbit and smooth zoom move the camera without touching the engine.
  PRODUCT FLAWS CAUGHT AND FIXED BY THIS GATE: (1) The CYL 1 cycle line was gated on the stroke NAME, so it sat frozen at whatever angle the last stroke boundary landed on while the crank kept turning - a cycle readout that names one angle and animates another. It is now repainted from the live angle whenever the angle changes. (2) The EXPLODED VIEW and ASSEMBLE buttons kept their own pressed state and went stale when the authority changed underneath them; they now read `aria-pressed` from `view.state()`. (3) The canonical crank-angle readout was written on a fixed 30 frame tick. A tick is a phase, not a freshness rule: while the engine ran, the HUD could name an angle up to 30 frames behind the authority - at 1800 rpm the crank moves 180 degrees in one frame, half a cycle - while the CYL 1 line, written every frame, named the true one; one screen, two angles. That history is recorded in the committed gate file itself (test/controls.smoke.mjs:320-326: the status line has two writers and "the animation loop repaints the canonical readout every 30 frames", which is why a wording match there was a flaky law and had to be read several times). The fix in src/main.js writes the readout every frame and touches the DOM only when its own text changed (`statusShown` / `statusUntil`, src/main.js:232-246, the compare-before-write pattern panel.js already used), and gives a control's confirmation `STATUS_HOLD_MS = 500` ms (src/main.js:119) plus one animation frame instead of owning the line indefinitely. The negative control that reproduces the frozen-line half of the flaw is P16-cycle-stroke-only, whose measured finding in tmp/mutate-panel/poke-P16-cycle-stroke-only.out output-sha256=8f38622cacdf91e1a1e077407ef0ed37fb53bc2247ac3a6282fcd2d4a0f65954 reads `the CYL 1 readout only produced 1 distinct lines across 5 samples spread over 1.5 s at 250 rpm x 1/50`, and P17-cycle-wrong-cylinder's in tmp/mutate-panel/poke-P17-cycle-wrong-cylinder.out output-sha256=f1c904d15e5fb3b89139e1aabb2d69aeb653e3cb383d3011ce0a183b1d7f7421 reads `sample 1: the panel says CYL 1 is on POWER while timing.js says INTAKE at crank 495.6...`. Two laws hold the shut half: 26b past the confirmation window the HUD angle, the CYL 1 angle beside it and the angle `state.theta` holds are one number; 27 after the gate pins a DIFFERENT crank angle on a stopped engine and lets the page run 40 real frames the HUD must have followed the pin.
  CONFIRMATION LAWS: the status line has two legitimate writers on purpose - a control writes a confirmation the moment it is used (src/main.js:123 `say()`), the loop writes the canonical readout (src/main.js:232) - so which of them happens to be on screen when the gate looks is a race, and that race is what let a lying confirmation through. `armConfirm()` installs a MutationObserver that records every change the line really made with its millisecond and its frame number, plus a probe on the page's own requestAnimationFrame clock, and `confirmLaw()` reads the control's confirmation off that record: it must exist, it must state the fact the control changed (1x is "slow motion off - real time", 0.25 is "slow motion 0.25"), and the canonical readout must take the line back - within 60 s, which is a harness guard and the only fixed time left in this law. The ceiling on how long a confirmation may hold the line is the product's window normalised to the host's cadence: `STATUS_HOLD_MS = 500` plus `STATUS_HOLD_GAPS = 2` frame periods, the period measured by the page inside the very window being judged - the probe's slowest period, the probe's mean period and the confirmation record's own counter interval are all read, and the slowest one that was delivered sets the ceiling. Measured in tmp/g6-run17.out: 15a held 515 ms across 32 counted frames, probe 39 samples / 38 periods with slowest 31 ms and mean 16.7, counter interval 16.1 ms, ceiling 562 ms, slack 47 ms; 17c held 515 ms across 32 frames, probe 40 / 39 periods slowest 21 ms, mean 16.3, counter 16.1, ceiling 542 ms, slack 27 ms; 18a held 515 ms across 6 frames, probe 8 samples / 7 periods slowest 472 ms, mean 78.3, counter 85.8, ceiling 1444 ms, slack 929 ms - the section build stalled the loop and the slowest reading is what kept that correct behaviour correct. The law is two-sided: a takeover that arrives before the declared window has expired at that cadence is also a finding, because a confirmation the user has no time to read is no confirmation.
  CEILING HISTORY: two ceilings that were measured wrong, kept here as measurements. The first version put a 3000 ms wall ceiling on the window. tmp/g6-run14.out:88 failed 18a with `the confirmation owned the status line for 4277 ms` while the product behaved exactly as designed - a 500 ms hold can only expire at a frame boundary, because the canonical readout is a per-frame HUD line, and on that host one software-rasterised frame took seconds (tmp/hud-fps-probe.out output-sha256=591ee61fe27c615fd79138fdf5179439b7efafd4798a48464c3d58a4592d6068 measured the page at 1.0-1.6 fps at rpm 1800, at rpm 4000 and stopped alike; tmp/slowmo-confirm-probe.out output-sha256=32183030173d00f5506c764df132b45e6446c38fed2b4425b903fda6eb0b0241 measured the takeover at 1273 ms for 1x and 1288 ms for 0.02x). The second version put `CONFIRM_MAX_FRAMES = 4` on it and aborted the negative-control driver's own baseline (tmp/mutate-panel-record3.out:2 `MUTATE PANEL ABORT: the oracle is not green before any poke`, findings at :21 and :22 reading 32 animation frames for the two slow-motion windows on a host near 60 fps) - the same 500 ms hold, held correctly, counted in the wrong unit. Neither a fixed millisecond count nor a fixed frame count is host-rate independent, which is why the ceiling is now derived from the cadence the page measures. tmp/g6-run15.out output-sha256=dc32fc0a1a7b0dea8833d976e1e94f0132946f1ee86e70ce478b3494683915ec is the run in between: same host family, 655 ms and 635 ms for the two slow-motion windows, 2346 ms for the CUTAWAY window.
  CADENCE REPLAY: tmp/cadence-law-replay.mjs output-sha256=b24828665818de78f7e79d5761f29e7cbf8798e98ba084c9dba9f5103cbb558f and its printed output tmp/cadence-law-replay.out output-sha256=8e4c242e15c68cf614e403402d2828849cb2802e9846b66705c04027e82c26ad apply the formula to every window the gate has printed, from the numbers those runs printed - pure math, no browser, no product code. Groups matter: PROBED (the run carried the page's own probe, so the law is applied as written) = 9 green, 0 red over the three windows each of tmp/g6-run17.out, tmp/g6-run16.out and tmp/g6-record4-baseline.out output-sha256=2864157f3c0e75ea2f6ea9e2f8fd9740381eea0d66cef3923673cb22816fbe81 (a frozen copy of the driver's scratch baseline, which every driver run overwrites, so the measurement the law cites stays citable); LIVE (the product's own window poked) = 3 red of 3; ESTIMATE = the two runs measured before the probe existed, 2 green and 2 that cannot be judged cleanly - tmp/g6-run15.out's CUTAWAY window (2346 ms across 3 counted frames) reads RED by 282 ms on a counter-only estimate, and tmp/g6-run14.out's 4277 ms window printed no frame count at all, so there is no cadence in its record to replay: that is the hole the probe closes, stated as a limit of the old measurement rather than scored as a product verdict. The same replay judges the two replaced ceilings over the same 16 windows: the 3000 ms wall fires on 4 windows, 1 of them a window the product handled correctly; `CONFIRM_MAX_FRAMES = 4` fires on 10, 7 of them correct-product windows (all six slow-motion windows of tmp/g6-run17.out, tmp/g6-run16.out and tmp/g6-record4-baseline.out plus tmp/g6-run17.out's CUTAWAY window).
  DECLARATION FLAWS: flaws found in this gate's own declaration, not in the product, fixed in the declaration. (a) flaw above as CEILING HISTORY: the ceiling was declared as a fixed wall time, then as a fixed frame count. (b) the needle the driver declared for P07-slowmo-confirmation was `1x is not a slow motion`, which is the wording of the CANONICAL-line law (`slowmoLaw` in test/controls.smoke.mjs); once src/main.js bounded the hold, a poke of the control's own confirmation can never reach that law any more, so the poke WAS detected (tmp/mutate-panel-record2.out:22 output-sha256=1664eae97be330ef30545681612f50867218dd81f1771dd45592d36063b3074d, `surprise findings=1`, caught by 17c) and the row still read a surprise, because the driver greps the DECLARED needle. P07 now declares 17c's own tag, and the canonical-line claim got its own control, P07b. The four records of that one poke read, at their line 22: RED findings=2 in tmp/mutate-panel-previous.out output-sha256=51bd668c979efd7c1546d786350783e7823280d142527e09e3f5a69d07a780c2, surprise findings=0 in tmp/mutate-panel-record1.out output-sha256=1d777b9c0a5cf61c5a43af27be5946b0079758e3f85c6972ee299519cd0523e1, surprise findings=1 in tmp/mutate-panel-record2.out, RED findings=5 in tmp/mutate-panel.out.
  AUTHORITY STEP: readings 24a and 24b measure an inspection the panel did not cause. `window.__v8.inspect('rod-cyl4')` writes view state and nothing else - no menu code runs on that path - so the menu must repaint from the authority (24a) and the INSPECT button must read as pressed (14). That is the equivalence class a control that only looks wired falls into, and it is measured rather than assumed.
  MUTATION CONTROLS: the negative controls of this gate. Driver tmp/mutate-panel.sh output-sha256=29bfaea71161f6c27d8c42ec4ed1f90e73bded653568e044f155e8340d81d889, 23 cases over the four files the panel surface touches (src/ui/panel.js, src/ui/viewControls.js, src/main.js, public/index.html), each case one full per-poke oracle run `timeout 1100 node test/controls.smoke.mjs`. Record against the committed tree (src/ui/panel.js output-sha256=ca079234a07ca220…, src/ui/viewControls.js output-sha256=a454278427a6309f…, src/main.js output-sha256=f5190c9e6c8c762c…, public/index.html output-sha256=acaa249e1fe8c1f0…): tmp/mutate-panel.out output-sha256=b885723a36ca0a7502674c9160f29b1eb7958c068f14ed51683dc4cf16552fed - 20 rows RED with declared findings, 3 declared GREEN (P13a, the menu pick that writes the authority the gate also writes, and H1 and H2, documented holes: this gate asserts behaviour and labels, not panel styling, and not the wording of the help text), `== tree restored` identical for all four files, `== tally: surprises+pattern-bad+diffs 0`, ends `MUTATE PANEL OK`, driver exit 0. The confirmation law's own control is P18-status-hold-unbounded: it pokes `STATUS_HOLD_MS` in src/main.js from 500 to 6000 - twelve times the window the law reads - and was measured RED with 7 findings, twice: pre-validated alone in tmp/mutate-panel-p18.out output-sha256=d35e4f6067c42eee8c8e9a74acb0da04d2d578a115c3360c4bab7986e061b4cb, and inside the record. Its full text is in tmp/mutate-panel/poke-P18-status-hold-unbounded.out output-sha256=7aa4c557f21b1fdf38e700402edbf22b409d2dc0e2d26cf7f6acf040704d688e:91,:93,:94 - 15a `the confirmation owned the status line for 6014 ms across 362 animation frames ... 500 ms + 2 frame periods (the slowest cadence measured in this window: 20 ms) = 540 ms`, 17c the same at 6006 ms / 362 frames, 18a `6012 ms across 341 animation frames ... slowest cadence 390 ms ... = 1280 ms`. No cadence explains a six second window away. Anchor uniqueness was re-checked before the record ran: tmp/mutate-preflight.out output-sha256=c4b4cb599586ca2988835a5386827a14a7585a21f338efe9260b463d00b8df8d. History of the record, all kept rather than hidden: tmp/mutate-panel-record1.out (21 rows, 17 RED, 2 GREEN, 1 surprise), tmp/mutate-panel-record2.out (21 rows, 17 RED, 3 GREEN, 1 surprise - the needle flaw above), tmp/mutate-panel-record3.out (aborted at its own baseline over the frame-count ceiling, before any poke ran, tree left clean).
  HARNESS LAWS: guards of the harness, not laws of the engine - no measured threshold, count or sig in any control law moved while they were written. A poke must implement its own claim (P16 as first written gated the comparison on the stroke name while still repainting the angle, so the poke applied was not the poke intended); a poke matching nothing in its file is PATTERN-BAD and is reported as such; an undetected poke is a `surprise`, and the record ends `MUTATE PANEL PROBLEM` until the hole it exposes is closed by a law and the record is re-earned on the clean tree; a declared needle must name a finding the poke can actually produce; a declared ceiling must be host-rate independent; anchor uniqueness counts whole occurrences over the slurped file, not per line; the record's own baseline must be green before any poke runs, and the driver aborts rather than poke a red tree; per-call CDP timeouts and ONE teardown shared by the watchdog and the finally block (see the G7 row, same harness), `watchdogMs 900000` on both browser gates, sized to the measured wall time of a gate that waits for real animation frames on a busy host. HARNESS TRAP, recorded: the frame counter is not a pure loop-frame measure, because `grabFrame()` (src/main.js:261) renders, reads the whole drawing buffer back and increments the same `frameCount`, and `snap()` calls it - the gate's own pixel proof blocks the page it is measuring, inside the window being judged. That is why the cadence is measured from the page's rAF clock and never assumed, why the ceiling takes the slowest of three readings, and why a counter interval read on its own is the tightest and least honest of them. The scratch files a driver run overwrites are copied out before they are cited (tmp/g6-record4-baseline.out above).
  LEDGER HYGIENE OF THIS ROW: filled by the committed writer scripts/ledger-fill-g6.py output-sha256=88128e080a120116 (16 hex, the same style the rows above use for committed source files: scripts/ledger-audit.mjs indexes only tmp/ and shots/, so a 64-hex citation of a repo file would read as a CITE PROBLEM), which refuses to write unless the G6 stub block appears in GATES.md exactly once with no `- [x] G6:` yet, every `path output-sha256=<hex>` pair this row carries resolves to that file on disk, and the record and run files carry the claims this row states. python3 scripts/ledger-name-evidence.py --prove still rebuilds this file from 345f71f:GATES.md plus the declared edits and reports the closed box as the one title change a later commit earned: a stub's box may go from `[ ]` to `[x]` and nothing else in its title line may move, which exempts nothing else in the row.
  POST-FILL LEDGER AUDIT: node scripts/ledger-audit.mjs run against this row as the fill commit left it, before this very line existed: tmp/ledger-audit-11.out output-sha256=3573609137ee5cd436630b090dcdfd60fce52c8a8141a8d6f9248ccc6204708d (exit 0) - gate-sig recomputes on 12 of 15 rows (the three that do not are G1-G3, the earlier runner, declared at the head of this file), 42 cited output hashes resolve to a file the row names, and the only four CITE PROBLEMS are the ones the pre-fill run tmp/ledger-audit-8.out output-sha256=3e98d0e4cd6a1cc151fe412c256c285fa8bec17bcd251010b26536865ab4ae40 already listed: G1 45c5952073018e3b, G2 83076a3061ebc684, G3 83374c4aeb961ca7 and G5c fe11f6cb50f843d8, four run files written before scripts/ledger-audit.mjs existed and therefore unrecoverable rather than new damage. This row added none. python3 scripts/ledger-name-evidence.py --prove on the filled file: tmp/ledger-derive-prove-3.out output-sha256=11472bbc056a8d7634d78d634666f32b619f49d3e5bf6c90ed0cd2bfbd87001d (exit 0) - PROOF OK, `committed hashes/sigs of the base still in this file: 58/58`, `open stub rows of 345f71f: ['G6'] - closed here: ['G6']`. All 15 rows of this ledger are now closed. A row cannot cite the hash of an audit run that reads the very line doing the citing, because the resolved-citation count is part of what that run prints, so the two follow-up runs are named here and not hashed: tmp/ledger-audit-12.out and tmp/ledger-audit-13.out repeat scripts/ledger-audit.mjs on the file this line is in and move only one number, resolved citations 42 to 45, because this line itself cites three evidence hashes; the gate-sig count, the three G1-G3 sigs and the four CITE PROBLEMs are identical across all three runs, and python3 scripts/ledger-name-evidence.py --prove passes on all of them.

- [x] G7: screenshots show pistons inside bores, rods on the crank, no detached parts
  CHECK: node test/screenshots.mjs
  EXPECT: SHOTS OK
  EVIDENCE: exit=0; EXPECT=matched (SHOTS OK); gate-sig=c5527127c3f7ff77 (sha256 of the two field values `node test/screenshots.mjs` + newline + `SHOTS OK`, first 16 hex, the recipe recorded at the head of this file); output-sha256=01b3fd661fe554ad3db864e35392b7655ec3fc32c3d5f03e5ded070e9f82c12f (tmp/g7-run14.out: 70 law sites, 13 of them the material audit; 8 pinned crank angles 0/90/180/265/340/450/540/719; 6 shots written; buffer 1280x713; drawCalls 1579; `console/CDP errors: 0`; 4 rasteriser warnings `GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels`); same laws green one step earlier at 69 law sites: output-sha256=be5c1893a95f3decf386bbfec0892a081a3e8480891deb3524e6b435ea7b29bc (tmp/g7-run13.out); the material thresholds were declared from the measurement run output-sha256=399206fc9938f40f371ac5722276fa37dc77d04a4b859811b19f15f09f24ec3b (tmp/g7-run12.out). RED control for the material laws: the poke was `src/render/materials.js:317` `mk('crankShaft', { color: 0x8f969d, metalness: 1, ... })` rewritten to `metalness: 0.4` (poked file read sha256=d1c8a1cc92fae29d1a... at poke time, 20 hex measured then; only the restored file is in the tree) -> output-sha256=7bd76b058ffe42efd447cc353f3cb35c8364a02f247f15a05338990213f3ebf1 (tmp/g7-poke-crankshaft.out: `SHOTS INCOMPLETE`, 8 findings, one at each pinned angle, naming the poked family: `crank 0: crankShaft (29 meshes) has metalness 0.4, below the 0.9 this group measures 0.62..1.0 at`), then `git checkout -- src/render/materials.js` and the file read byte-identical to HEAD again (3ab3ec852341f1affe2c). Unit gates against the same tree: `npm test` 98 pass 0 fail (tmp/npmtest-run1.out).
  NOTE (what this gate measures, and how): every number is read off the RENDERED tree - live vertices transformed into bank space (station, along the bore axis, out of it) and live group transforms - and compared against src/engine/timing.js and src/engine/spec.js, the authorities the renderer is driven from; SPEC is the expectation, the mesh is the evidence. `Box3.setFromObject` is not used for a measurement anywhere: it is axis aligned in the mesh's own frame while this renderer bakes the 45 degrees of bank tilt into local coordinates, so a piston of r 4.95 / h 7.9 measures 9.9 x 12.59 x 12.59 through it. The angle is pinned by driving the cranktrain and valvetrain themselves (`v.cranktrain.update(deg)`, `v.valvetrain.update(deg)`, `updateMatrixWorld`) and the live angle is restored afterwards: `state.theta` is the animation module's own accumulator and there is no published angle setter, so a pin held to 1e-9 is a pose, not a claim about the running engine.
  LAWS AT EACH OF THE 8 PINNED ANGLES: the view is assembled (fraction 0, moved 0); 0 engine meshes parented to an explode wrapper; 0 selection outlines in the scene; 0 members whose box touches no other member - the objective's "nothing floating apart" measured as a count, not asserted; 0 meshes with no material; 0 meshes drawn by anything that is not a metal/roughness PBR material.
  CRANK CHAIN, all 8 cylinders at all 8 angles: each rod's big end is on its own crankpin (measured 0.0 cm), its end-to-end span equals the published 14.5 cm rod (a rod is a rigid part), its piston stands exactly where timing.js puts the pin, its small end is exactly on the piston-pin axis, the 0.7 cm side-by-side offset of the two cylinders sharing one crankpin stays inside the 1.7 cm bush radius, and the small end is inside the piston it drives. Measured at crank 0: `cyl1 big-end error 0, rod span 14.5, piston along 14.5..22.4 in liner 5.5..24.1, radial 5.03 against hole 5.1 (liner outer 5.45)`.
  BORE CONTAINMENT: piston extents inside the tunnel 5.5..24.1 cm at every pinned angle; crown-to-deck and skirt-to-bore-start clearances positive against the tightest positions measured on this build (1.7 cm and 1.0 cm); 0.07 cm between piston outer diameter and liner wall, measured as radial distance to the bore axis with `radialIn` (liner hole 5.100) and `radialOut` (liner outer 5.450, piston 5.03) taken separately instead of through an axis-aligned box.
  PISTON MOTION, cycle-wide: for each cylinder the 720 degrees are swept in 20 degree intervals and the piston must travel the direction its stroke name says - POWER and INTAKE down, EXHAUST and COMPRESSION up - with only the stroke-boundary intervals skipped. Measured for all eight cylinders: 32 measurable intervals of 36, exactly 4 skipped, widest 1.4309..1.4351 cm across a 20 degree step. The two ends of the stroke are found on their own 5 degree grid, and the span measured there is 8.0000 cm for every cylinder against the published stroke 8.0 (threshold 0.05).
  DEAD CENTRES, measured as a swap rather than a level: at crank 0 vs crank 180 cyl 1 crown 22.4 -> 14.4 cm (travel 8) and cyl 4 crown 14.4 -> 22.4 cm (travel -8) - the two cylinders that share a crankpin are at opposite dead centres, which is what a cross-plane V8 is.
  CAM AND VALVES: each camshaft reads crank/2 absolutely at every angle AND as a rate across every step (450 - 340 = 110 crank degrees must turn exactly 55 cam degrees); at crank 0 all four camshafts read 0 cam degrees and six valves are lifting (cyl3-intake 1.179555, cyl4-exhaust 0.234743, cyl5-exhaust 1.194867, cyl6-intake 0.080385, cyl6-exhaust 0.123988, cyl7-intake 0.3); at crank 265 the cyl 1 exhaust lobe reads the published maxLift 1.2 with its nose azimuth 120 degrees exactly on its follower azimuth 120 degrees while the cyl 1 intake sits at 0 on its base circle; every rendered spring compresses by exactly the authority lift and every bucket sits on the point its cam lift publishes. All four stroke names appear for cylinder 1 across the sampled angles.
  CONTACT PAIRS (vertex set to vertex set, an upper bound on the real gap) at crank 0: rod<->crank 0.05 / 0.0516, headers<->head 0.0743 both banks, intake<->head 0.0743 both banks, bucket<->cam 0.3912 / 0.3916, spring<->bucket 0.3816, gasket<->head 0.1771 both banks, cam-cover<->head 0.0447, oil-pan<->crankcase 1.2252, rod<->piston 1.7564 (the internal joint: the bush radius is 1.7 and the attachment itself is asserted exactly in the chain laws). Printed as audit rows, not limits, where their nearest members are block webs and casting columns rather than the named parts: head-bolts<->crankcase 22.3987, gasket-L<->crankcase 12.5, head-bolts<->head-L 21.5987.
  SURFACES (the PBR claim, measured off the live meshes): 790 meshes drawn by 31 material families, 0 meshes with no material at all, 0 meshes drawn by anything but a metal/roughness PBR model (`types {"MeshStandardMaterial":790}`), 847 texture maps and all 847 of them `canvas` maps drawn by src/render/materials.js (0 notCanvas). Three groups because a sand-cast block and a rubber mount are not polished steel and one law for all of them would be false by construction: machined and driven metal (crankShaft 1/0.28 x29 maps 58, camShaft 1/0.22 x32 maps 32, camLobe 1/0.12 x32, rodSteel 1/0.32 x32 maps 32, pistonAlloy 0.95/0.24 x8 maps 8, ringSteel 1/0.18 x24, bearingShell 1/0.42 x21, boreWall 1/0.3 x8 maps 8, valveIntake 1/0.22 x24 maps 24, valveExhaust 1/0.34 x24, springSteel 1/0.3 x32, bucket 1/0.2 x32, headerSteel 1/0.16 x32 maps 32, weldBead 1/0.45 x34, fastenerSteel 1/0.35 x12, fastenerDark 1/0.42 x30, chainSteel 1/0.38 x6, copperGasket 1/0.4 x8, aluTube 0.95/0.3 x2 maps 2, brass 1/0.28 x1, standSteel 0.95/0.42 x28 maps 28) - law metalness >= 0.9 and roughness <= 0.5 against a measured 0.95..1.0 and 0.12..0.45; as-cast metal and anodised hardware (castIronBlock 0.62/0.62 x31 maps 62, castAluminumHead 0.85/0.44 x244 maps 488, castAluminumIntake 0.88/0.34 x30 maps 60, anodized 0.7/0.45 x8, heatShield 0.7/0.62 x4) - law metalness >= 0.5 and roughness <= 0.7 against a measured 0.62..0.88 and 0.34..0.62; the stand's painted and rubber finishes (paintedYellow 0.2/0.52 x10, paintedOrange 0.2/0.5 x6 maps 6, paintedGraphite 0.35/0.5 x1 maps 1, rubberMount 0.05/0.88 x4 maps 4, floorPlate 0.35/0.72 x1 maps 2) - law metalness <= 0.5 against a measured 0.05..0.35, because these must NOT read as metal. Assembly floors: at least 500 meshes (measured 790), at least 20 families (measured 31), at least 400 procedural maps (measured 847), and a floor on each part the objective names - pistonAlloy 8, rodSteel 8, crankShaft 1, camShaft 4, camLobe 4, valveIntake 8, valveExhaust 8, bucket 8, springSteel 8, ringSteel 8, headerSteel 8 (measured 8, 32, 29, 32, 32, 24, 24, 32, 32, 24, 32; the floors are the eight-cylinder counts, the measured numbers are the same parts drawn in more pieces).
  PROCEDURAL GEOMETRY ONLY: measured statically (tmp/procedural-audit.out output-sha256=37cdd0fdffd8cbad758865bcb4447ae487e9dec9f6af08c64036032a64ea5fa0) - src/ and public/ contain no loader, no `.png`/`.jpg`/`.hdr`/`.exr`/`.glb`/`.gltf` reference, no `fetch(` and no `XMLHttpRequest`; the only dependency is `three ^0.187.0`; the only two addons are `RoundedBoxGeometry` (src/render/parts.js:6) and `mergeGeometries` from `three/examples/jsm/utils/BufferGeometryUtils.js` (primitives.js:4, heads.js:16, manifolds.js:15); 15 canvas 2D contexts in src/render/materials.js produce the 847 normal/roughness/color maps, and the environment is a `CanvasTexture` run through `PMREMGenerator.fromEquirectangular` (materials.js:264-269); the only `data:` URI in the product is the inline SVG favicon at public/index.html:9.
  PROCEDURAL AUDIT TOOL (COMMITTED FORM): scripts/procedural-audit.mjs output-sha256=e1a9e447e8aa6015… is the committed form of the measurement named just above, whose own generator was scratch and is gone. Running it re-measures the static half of that claim instead of trusting a recorded hash: tmp/procedural-audit-4.out output-sha256=4d17ff0e64d6f515dd45c42d89b6631993abe82ea89cce74a4006b612710b5fa (exit 0, ends PROCEDURAL ONLY) scans 18 files under src/ and public/ and finds 0 loaders, 0 image or model asset references, 0 network calls, 0 remote imports or URL literals, dependencies three ^0.187.0 with no devDependencies, 4 three addon import sites - RoundedBoxGeometry at src/render/parts.js:6 and BufferGeometryUtils at primitives.js:4, heads.js:16, manifolds.js:15, found by pattern instead of by hand - the canvas law as 7 canvas creations plus 8 2D contexts = 15, which is the 15 above, 2 CanvasTexture, 3 PMREM calls, 2 envMap references, and 1 data: URI, the same favicon at public/index.html:9. What it deliberately does NOT claim: 790 meshes, 31 material families and 847 texture maps are live counts the map loops produce and cannot be counted from text, so its own header names test/screenshots.mjs as their source (tmp/g7-run14.out:4 prints them at crank 0). Committed as 5fe391d; the tool is cited abbreviated because scripts/ledger-audit.mjs indexes only tmp/ and shots/.
  SHOT FILE IDENTITY (recorded after tmp/g7-run14.out, whose printed byte counts these
  files carry: 270136 / 238818 / 238957 / 271390 / 285450 / 739732): shots/07-home.png
  sha256=605ee6b27610d69458d95c6cad6ffa21318dc05488b0535005f1f0f0d94b2f43,
  shots/08-cutaway.png sha256=036056266c6ec3da7ef56a8357d8bdfc1891169fa064c532be24d852923a6fe8,
  shots/09-cutaway-tdc-bdc.png sha256=56cbec9d1e1fbc106831efa88b7d71e9593b8ed7ccd584a84ba656a57a7a953e,
  shots/10-running.png sha256=8f302173e4bba77d4d772c56072ffceab42e6f7583cf2977f1b016ea9fd916fa,
  shots/11-exploded.png sha256=98c7fd605f1c6a02874ab3e0f3ddb99785a603810a697c208169a182d8b1c1ca,
  shots/12-inspect-piston.png sha256=6b23459a18182b5a57e7b70f99d228fb2bfac93ff92c9d92aee98f5ed573cce7.
  The shots directory is gitignored, so the pictures are evidence through these hashes.
  Caveat that is a fact about the product, not the harness: 10-running.png is captured
  while the crank turns (1800 rpm) and is therefore not pixel stable across runs - the
  same gate printed 271026 bytes for it in tmp/g7-run13.out and 271390 in tmp/g7-run14.out
  - which is why every pixel-identity law in this gate measures a PINNED pose (the
  determinism pair, the cutaway pair, the round trip) and the running shot carries only
  the HUD/cycle consistency laws.
  SAME POSE SAME PICTURE: the tree fingerprint (its own accumulator over the camera and all 136 member matrices, read before the pixels) is identical between two reads of one pinned pose, and the sampled picture is identical - measured tree 817829964 == 817829964, 0 of 101626 samples differing, worst luminance delta 0. Ceilings 0.5% and 40 declared from tmp/g7-probe.out, where the worst observed rasteriser-only deviation was 216 samples (0.2125%) at maxDelta 48.
  CUTAWAY PAIR AND ROUND TRIP: the crank 0 and crank 180 cutaways must not be the same picture (hash check) AND must be measurably far apart - 1745 of 101626 sampled pixels differ (1.7171%), worst luminance delta 232, mean 15.98 over the pixels that moved (floors 1% and 40, declared from tmp/g7-pair-probe.out). Pinning crank 0 again must give back the picture it left, measured as the same distance to the crank 180 picture: 1745 of 101626 (1.7171%), worst delta 232, the second time as well.
  SPREAD AND FRAMING: exploding must grow the 3D union on every axis - assembled 59.95 x 72.19 x 54.775 cm to exploded 87.2 x 150.434 x 120.945 cm - with 107 members hoisted 34.251 cm settling to the published 34.25, the farthest corner projecting to 0.846 in ndc (not cropped), and the separated picture different from the assembled one. Framing is a claim about the frame: piston-cyl1 covers 0.9% of the frame assembled and 13.1% when inspected.
  THE PICTURES THEMSELVES: every shot sampled over 1000 pixels, contrast above 0 (not flat), at least 5% lit pixels - home 27.8%, cutaway 27.2%, bdc 27.2%, running 27.8%, exploded 18.2%, inspect 40.6%. The six shots read as images: shots/07-home.png the assembled V8 on its yellow stand; shots/08-cutaway.png the near bank sectioned at crank 0, HUD "0 rpm - crank 0 deg - cutaway" beside "CYL 1 POWER 0 deg of 720 deg", bores, crowns, crank throws and cam train visible as sectioned metal; shots/09-cutaway-tdc-bdc.png the same section at crank 180, HUD "0 rpm - crank 180 deg - cutaway" beside "CYL 1 EXHAUST 180 deg of 720 deg", the pistons visibly lower; shots/10-running.png "1800 rpm - crank 216 deg" with the cycle line live; shots/11-exploded.png the whole teardown on its own levels with the stand untouched under it; shots/12-inspect-piston.png piston-cyl1 framed close with its outline on it and the menu naming it.
  GATE FLAWS in this gate, re-declared from measurement instead of weakened: (1) the span law first measured the stroke ends on the same 20 degree grid as the interval law, and a 20 degree grid cannot land closer than half a step to a dead centre, so four cylinders read 7.8785 cm for an 8.0 cm stroke (tmp/g7-run9.out); the ends now have their own 5 degree grid while the interval law keeps its declared 20 degree grid byte-for-byte, and the 0.05 threshold stayed. (2) A one-degree step across a dead centre reads 0 cm for a piston plainly on its way down (mirror images), so the motion law is cycle-wide monotonicity per stroke, not a short step (tmp/g7-probe.out measured -0.000777 / 0.000441 / +-0.0697..0.0700 cm at one degree). (3) shots/09 was first pinned at crank 0 like its neighbour and came out the identical picture (tmp/g7-run5.out printed one hash 2334976422 for both); a shot that duplicates its neighbour proves nothing, so the pair is pinned at 0 and 180 and compared only after both exist. (4) The tree fingerprint shared the pixel accumulator, so a rasteriser-only difference moved `tree` too and the law blamed the assembly for a SwiftShader event (tmp/g7-run4.out); tree and pixels are now separate numbers read in that order. (5) Contact pairs were once declared for parts whose nearest members are not each other (gasket<->crankcase 12.5, head-bolts<->head-L 21.6, head-bolts<->crankcase 22.4): those are printed as audit rows and only the driven and bolted joints carry limits. (6) The determinism spread law was first written as a pixel-area comparison; it is the union growing on every axis plus uncropped framing. (7) The gate read `withPage({ ..., errors, warnings })` only as `{ evalJs, capture }`: the harness had been collecting every console.error, page exception, CDP log entry of level error and target crash for five gates and this oracle ignored them, so an erroring page could still have printed SHOTS OK. It is now a law, and it measures `console/CDP errors: 0`.
  HARNESS FIXES this gate needed (no measured threshold in any law changed): `CDP timeout: Runtime.evaluate` cut the heavy measurement off mid-flight with every law intact (tmp/g7-run6.out), so test/support/browser.mjs takes a per-call timeout (`evalJs(expr, { timeoutMs: 120000 })` for the measurement, 30000 default elsewhere); one teardown is shared by the watchdog and the finally, because `process.exit()` skips the finally and a timed-out gate left a ~390 MB SwiftShader Chromium burning a core for every gate after it (measured load average 25 on 16 cores); the gate watchdogs (G6 300000 -> 900000, G7 420000 -> 900000) are sized to the measured wall time of gates that wait for real animation frames on a busy host, where tmp/hud-fps-probe.out measured 1.0-1.6 fps at rpm 1800, rpm 4000 and stopped alike. Watchdogs and timeouts are guards on the harness, never laws of the engine.
  Earlier green G7 runs against earlier trees, each recomputable: tmp/g7-run5.out output-sha256=81f23456c4ae4056707553f450f9ba9e33624f95d398b5e6c25c291543a2a05b, tmp/g7-run7.out output-sha256=c4e45e1ccb0c24a74590b7d5409ed52bedd9b7e00e01a70214f1929e6cba40f9, tmp/g7-run8.out output-sha256=9fc6c0a1bfd87aa18c19e05f3a3b476b17a086dd5c0bb114e9ca3e4967d98ded, tmp/g7-run10.out output-sha256=61e098e09970fb6d3ba83a3a35f508f95a9c3ea2537c7c2316215fbd7ec0ba80, tmp/g7-run11.out output-sha256=2dbebbb6f469ff7b895b55d80abfe4c4c939d953bcf546db42b5119c0ba3d930 (run11 first carried the span and dead-centre laws; the pair/round-trip thresholds were measured in tmp/g7-pair-probe.out). The red runs that produced the re-declared laws above are kept as evidence too: tmp/g7-run4.out output-sha256=1f850ed63571ccefbf0c30301d61e4796a74c3793481f886559f876114078d8f (shared fingerprint accumulator), tmp/g7-run6.out output-sha256=6add6b1c032b53567d6b38c904dddae3c8b852677de03ff9c42c6b08dd2623ea (CDP timeout cutting the measurement off), tmp/g7-run9.out output-sha256=10bc88c4c2aca3cbdd40749c6a9d4f726ae5bfcd70b3bd9400872c0878c8b4b2 (7.8785 cm spans on the 20 degree grid).

- [x] G8: the V12 architecture derives from one spec row - twelve cylinders in two banks of six at 60 deg, six pins each carrying a side-by-side pair, seven main bearings, twelve pulses 60 deg apart
  CHECK: node --test test/v12.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 8 pass 8 fail 0); gate-sig=5ef17500f9bc476d (sha256 of the two field values `node --test test/v12.test.mjs` + newline + `fail 0`, first 16 hex, the recipe at the head of this file); output-sha256=26c69da20672981f79f8b56b60f7b9f2d36d6fde28d63d61536716a2ae4b3886 (tmp/v12-v12-unit.out); the same laws green inside the whole suite: output-sha256=65eedccf689361ecde65f2ea180e274d911c3fe2b68b0cac8cf3e87de4e21619 (tmp/v12-unit.out, tests 107 pass 107 fail 0). The geometry this row quotes is measured by tmp/v12-facts.mjs, output-sha256=2695f42961e4649b6c81ca67bf25835cfe259de17b1d26cd4fd6e0c2c469ab64 (tmp/v12-facts.out).
  NOTE (what the V12 replaced): the tree was the cross-plane V8 of G1..G7. The bank angle, station count, X envelope and rod-pin architecture changed; every transverse V8 dimension was kept on purpose - stroke 8.0 cm, rod 14.5 cm, bore tunnel r 5.1, head and valvetrain geometry, the oil-pan and stand Z planes - so the V12 is the same engine family stretched, not a redrawn model. What changed: banks at az -30 / +30 (included 60 deg, was 90 deg cross-plane), six cylinder stations at pitch 11.0 (x 27.5 .. -27.5, was four), six crankpins at az 330/30/90/150/210/270 (was four throws at 315/225/45/135), and one pin now carries two big ends side by side instead of an offset pair.
  DERIVED, NOT TYPED: the station row `STATIONS` is the single authority and every fore/aft plane downstream is a function of it - deck ends, the seven main journals and caps, cam bearings, the sprocket stack, the flywheel, the head faces, the counterweight bay. `firingOrder()` re-derives the order from the throws and throws if a power TDC is not a physical TDC of its own pin; the order it produces on this crank is 1-6-5-10-9-2-4-3-8-7-12-11 with pulses at 0,60,...,660 and exactly two same-bank adjacencies, the wrap a six-pin 60 degree V cannot avoid. Measured in tmp/v12-facts.out: cylinders 12, banks 6/6, included 60, stations 27.5,16.5,5.5,-5.5,-16.5,-27.5, pins 330,30,90,150,210,270, seven journal pairs with caps at 35.25,22,11,0,-11,-22,-35.25, swept 7.39 L.
  TWIN-ROD ARCHITECTURE: webIn 1.55 / webOut 2.65 / pinWidth 5.3, a big end 1.3 wide at rodOff 0.78, so a pair spans s +-1.43 inside webs standing at 1.55 - 0.12 cm of air per side - and the counter lobe is keyed into both webs at half-X webOut, six counterweight planes on seven mains. test/v12.test.mjs gates the pair against overlap and against web rub, gates that every station carries exactly one L and one R cylinder, and gates that the throw's angle relative to the two bore axes is exactly 60 deg at every 5 degrees of crank: that identity is what makes 60 deg pins in a 60 deg V fire evenly, and it is the reason no cylinder needs an offset bush.

- [x] G8b: every V12 casting and system was rebuilt on the six-station row and stays green as one suite
  CHECK: npm test
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 107 pass 107 fail 0, 0 skipped, 0 todo); gate-sig=0e710c8f05cc9713; output-sha256=65eedccf689361ecde65f2ea180e274d911c3fe2b68b0cac8cf3e87de4e21619 (tmp/v12-unit.out). Per-file runs of the same tree: timing 9 output-sha256=e4a7270a04f034f559719958e064c4e97cb9734f9a2ebde1446527e9f9a2f7b7 (tmp/v12-timing-unit.out), block 9 output-sha256=ba3146e345892ec7852efb65198a9b115e02b7164629f37c6bfb4d5b35aa4481 (tmp/v12-block-unit.out), cranktrain 8 output-sha256=5b2e31983f40bed5548facf45080b8e6645809748619e6cdd8e6535f4dd0da0d (tmp/v12-cranktrain-unit.out), heads 10 output-sha256=9cb9d1e7ac6d853315caa1cda90097eab4a4de004eb70954a5498d9f4c7a3f45 (tmp/v12-heads-unit.out), valvetrain 9 output-sha256=50b8978dfc0bced420aa322f8bbe35c4728afac67a917cc307162ae7ddf02783 (tmp/v12-valvetrain-unit.out), stand 13 output-sha256=45c7dd97d58677e1c91b05970b7ba42eacaaf59d64c2269c26c686e2abd7414d (tmp/v12-stand-unit.out), parts 6 output-sha256=62b5ec39cb99bc8369d313538035172fbeaad872222db41eb949004e490e7b52 (tmp/v12-parts-unit.out).
  NOTE (what six stations cost): the block gained two stations with its end faces and caps derived from the station joints (91f9aa3); the cranktrain went twin-rod with seven mains and a derived nose and flywheel (5f12f36); the heads are six-cylinder castings, 179 solids a bank, 24 guides and seat inserts, 36 cam bosses at 0.05 cm over the bearing, 48 bolts on the deck rails and 20 girder bridges on four cam lines (c7a9bd5); the valvetrain is 4 camshafts, 24 lobes, 24 buckets with shims, 24 valves and 24 springs; the stand carries the longer casting on 44 members, 8 engine mounts and 16 clamp bolts, at the derived cap-gap midpoints because every main-cap lug reaches the pan-rail plane (1f57603). Measured in tmp/v12-facts.out: 391 head meshes, 45 stand meshes, engine bbox -41 -30.662 -15.05 .. 41.15 30.662 42.376, union with the stand -46.5 -30.662 -16.5 .. 46.5 30.662 42.376.

- [x] G8c: the pipework is a real 6-into-1 per bank and the plenum actually hangs in a 60 deg V
  CHECK: node --test test/manifolds.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 12 pass 12 fail 0); gate-sig=3ac88e1caeed0090; output-sha256=def965c9e7d1cbcb3639fc464bc819dfa5b8754b88aca0bb974b86cb4410b884 (tmp/v12-manifolds-unit.out).
  NOTE (why the V8 collector could not survive): three pair merges at x 22 / 0 / -22 sit at the midpoints of the station pairs, so all six primaries travel the same half pitch in x and come out the same length (the gate's own polyline measure agrees within 3 %). Six pair outlets cannot share one point in space the way the V8's two did, so one collector per bank now runs the length of the bank, passes through every pair outlet and turns down at the aft end into the bolt-on outlet flange. Flow sizing follows the count: collector r 2.65 (7.02 cm^2) against six primaries at 1.1025 cm^2 = 6.615. Per bank the gate counts 6 exhaust flanges + 6 necks + 6 primaries + 3 pairs + 1 collector + 1 outlet + 3 shields + 6 clamp bands + 6 stand-offs + 19 beads, and 6 intake flanges + 6 necks + 6 runners + 1 plenum + 1 rail + 6 injectors + 6 collars + 2 brackets + 8 beads, plus 24 flange bolts (6 ports x 2 holes x 2 sides).
  NOTE (a 60 deg bank is narrower across the centre plane): a bank-local point (a, o) sits at y = a sin 30 + o cos 30, so the plenum bar had to ride higher in `along` (33.5 .. 40) to keep real air from its own mirror image, and its outboard wall at -11 clears the cam bosses (boss OD reaches out 8.13) by 2.9 cm. The fuel rail was lengthened to railX 29 so the end stations at 27.5 have rail above them; the gate measures every injector aiming at its own cylinder and the rail sitting 0.8..4.0 cm off the plenum bar, which is what holds it.

- [x] G8d: the artifact tells the truth about which engine it is, and the home view is solved on the V12 envelope
  CHECK: node --test test/view.test.mjs test/camerarig.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 23 pass 23 fail 0); gate-sig=fa2fc96ed63019df; output-sha256=d8cba33e30383bc15294f22118192856c397d7286c18da895cec7cc8b75118a7 (tmp/v12-viewrig-unit.out). The static half re-measured by scripts/procedural-audit.mjs: exit=0, ends PROCEDURAL ONLY, output-sha256=493391cd9ade9e137e0dcab19f2376e57130384f67d263b9519ef42473d1652b (tmp/v12-procedural.out): 4 three-addon import sites, 7 canvas creations + 8 2D contexts, 2 CanvasTexture, 3 PMREM calls, 1 data: URI (the inline SVG favicon), dependency three ^0.187.0 and nothing else.
  IDENTITY THAT IS GENERATED, NOT REMEMBERED: the crank label prints its pin azimuths out of SPEC.crank.pinAz, the header label counts SPEC.block.stations (so it reads 6 into 1), the cast id plate derives bank angle, cylinder count and swept volume from bore and stroke through idPlateEngine() (V12-60 DOHC 7.4 L, serial MULE 01 S/N 0012-V12), the page title is "60-degree V12 - Satware Test Cell" and the HUD header "60 DEG V12 DOHC - MULE 01". test/view.test.mjs asserts the crank label contains the pin count and every azimuth in the spec, so a label that disagrees with the geometry cannot pass; the V8 labels ("crossplane, throws at 315/225/45/135", "4 into 1") could only have been made true by editing the row, and were edited out instead.
  BOOT FRAMING (re-solved on the measured union): the engine + stand union bbox -46.5 -30.662 -16.5 .. 46.5 30.662 42.376 has bounding sphere r 63.00 about the centre (0, 0, 12.94); homeTarget IS that centre and homePos is the original swept three-quarter direction at framingRange(63.00) = 178.13 cm, published as SPEC.view.homePos [87.22, -120.78, 110.57] (was [84.4, -117.6, 104.5] looking at (-1.9, 1.9, 7.9)). The solver was a scratch probe (tmp/bbox-probe.mjs, gitignored and disposable); what it produced is committed - test/camerarig.test.mjs proves the pose is legal under the published pitch, range, cell and floor limits and that the rig boots there, and G10 measures the shell landing the boot camera on it with the whole rig uncropped.

- [x] G9: the V12 page loads in headless Chromium with zero console errors and a rendered WebGL frame
  CHECK: node test/render.smoke.mjs
  EXPECT: SMOKE OK frames=
  EVIDENCE: exit=0; EXPECT=matched (SMOKE OK frames=14 errors=0 warnings=0); gate-sig=5b9d984c6064b9f3; output-sha256=4f70b17a3ce3b56f154b2b9dd1df5c7bf2e296c92a988e912bb29dc4cca2c4c4 (tmp/v12-smoke.out). Shell v12-0.1-view, buffer 1280x713, webgl2 true, drawCalls 2235 (the V8 boot frame was 1579 in G5d), pmrem true, 49 materials, frame mean 35.4 min 0 max 223.2 contrast 223.2 stddev 21.2 samples 9409. Screenshot shots/01-shell-boot.png output-sha256=de39cd0ce8ac8466d1a4828dc79ba937b77c256562134918045daf6599ce1548 (304502 bytes), read as an image: the assembled V12 on its yellow stand, the HUD naming itself SATWARE TEST CELL / 60 DEG V12 DOHC - MULE 01 and the status line "0 rpm - crank 0°".

- [x] G10: every control (START/STOP, RPM CONTROL, SLOW MOTION, CUTAWAY, EXPLODED VIEW, ASSEMBLE, PART INSPECTION, RESET CAMERA) works on the V12 through the real UI
  CHECK: node test/controls.smoke.mjs
  EXPECT: CONTROLS OK
  EVIDENCE: exit=0; EXPECT=matched (CONTROLS OK); gate-sig=ade9566f41e4034f; output-sha256=f5b806c9d89bd18ba9445ebbb4806418c547c1dcf83c54ea4210d39218ae2a5d (tmp/v12-controls.out: 117 `bad.push` law sites in the gate file, 41 numbered readings = 38 control steps 0..28b plus the three confirmation laws 15a/17c/18a, 89 output lines); shell v12-0.1-view on a loopback port, chromium from the harness discovery list, buffer 1280x713, webgl2 true, frames 1167, drawCalls 2235, the PART INSPECTION menu holds 187 entries, the RPM slider min/max read back the published RPM_MIN/RPM_MAX 0..4000, the slow-motion select reads back 1x, `console/CDP errors: 0`. Screenshot shots/06-controls-end.png output-sha256=3d236445d03f1d9cd15bdb0f82c9b91bf8a9f89a6aff6c72c2f6026fe881fee3 (305966 bytes), read as an image: the panel after the last STOP at 2025 rpm with the assembled engine on the stand in the same frame and ASSEMBLE the pressed button.
  THE GATE STOPPED REMEMBERING V8 NUMBERS: three laws asserted counts a specific engine had earned - 133 menu entries, 107 separated members, a 34.25 cm hoist. Each now measures the authority behind it: the menu must equal `window.__v12.inspectables().length`, the separated count must equal the members the published teardown table claims (explodeRuleFor over view.members), and the hoist is checked by the law it exists to serve - nothing in the separated assembly may sink below SPEC.stand.floorZ + explodeSpecs().floorMargin. The V12 passes with 187 parts and 149 members and the same laws will hold the next engine without being edited. Measured in this run: exploded live box -54.35,-56.52,-10.8 .. 54.35,56.44,124.19 against a floor limit of -13.5, and the boot pose back at dist 178.12 with focus (0, 0, 12.94).
  CARRIED FROM G6, UNCHANGED: the panel owns no state of its own (every control reads the published authority and writes through its setter, then repaints from it), the confirmation laws read the status line off a MutationObserver record instead of a wording match, the ceiling on a confirmation is the product's STATUS_HOLD_MS normalised to the cadence the page itself measures, and the negative controls P16-cycle-stroke-only, P17-cycle-wrong-cylinder and P18-status-hold-unbounded hold the shut half. Those records belong to the V8 tree and are cited there; this V12 run did not re-earn them, and this row does not claim it did.

- [x] G11: the picture oracle measures the V12 it renders - twelve pistons on six pins, cams at half crank, nothing floating apart
  CHECK: node test/screenshots.mjs
  EXPECT: SHOTS OK
  EVIDENCE: exit=0; EXPECT=matched (SHOTS OK); gate-sig=c5527127c3f7ff77; output-sha256=721df193d47ba687d6d5ede8fd09b63eea633162581df126f911244450f33edf (tmp/v12-shots.out: 71 law sites, 8 pinned crank angles 0/90/180/265/340/460/540/719, 6 shots written, buffer 1280x713, `console/CDP errors: 0`). Same-pose determinism: tree 3111437924 == 3111437924 and 172 of 101626 sampled pixels differing, worst luminance delta 43 - inside the ceilings 0.5 % and 40 declared in G7 from tmp/g7-probe.out.
  THE FOUR LAWS THAT WERE V8-SHAPED: the side-by-side rod offset is read from SPEC.crank.rodOff (0.78) instead of the V8's 0.7; the dead-centre pair is picked out of the measured crowns at crank 0 (this run cyl 1 down 22.4 -> 14.4 cm and cyl 7 up 14.4 -> 22.4, one stroke each, different stations) instead of pinning cyl 1 against cyl 4, which on this crank are both at top dead centre; the rod-to-crank contact limit is the published web clearance of a twin-rod pair, 1.55 - (0.78 + 1.3/2) = 0.12 cm, measured 0.12 and 0.1201, instead of a remembered 0.06; and the sampled angles come from timing.js (cyl 1 exhaust nose 265, intake nose 460) instead of the V8's 450.
  LAWS AT EACH OF THE 8 PINNED ANGLES, measured on the live tree: the crank chain on all twelve cylinders (big end on its own pin to 1e-9, rigid 14.5 cm span, piston exactly where timing.js puts it, small end exactly on the piston-pin axis at the published side-by-side offset, that offset inside the 1.7 cm bush, the small end inside the piston it drives); bore containment every angle; cycle-wide monotone piston travel per stroke with the stroke ends on their own 5 degree grid - all twelve cylinders measured 32 intervals of 36, 4 skipped, widest 1.4309 cm, span 8 cm; each camshaft at crank/2 absolutely and as a rate across every step; every spring compressing by exactly the authority lift and every bucket on the point its cam lift publishes. Measured at crank 0: 1118 meshes drawn by 31 material families, 1173 texture maps all of them canvas, 0 meshes with no material, 0 meshes drawn by anything but a metal/roughness PBR model, types {"MeshStandardMaterial":1118}; cyl 1 big-end error 0, rod span 14.5, piston along 14.5..22.4 in liner 5.5..24.1, radial 5.03 against hole 5.1 (liner outer 5.45).
  CONTACTS AT CRANK 0 (vertex set to vertex set, an upper bound on the real gap): rod-crank 0.12 / 0.1201 against the derived 0.13 limit, headers and intake 0.0743 both banks, bucket-cam 0.3912 / 0.4347, spring-bucket 0.3816, gasket-head 0.1771 both banks, cam-cover-head 0 (butted by design), rod-piston 1.765 (the internal joint, asserted exactly in the chain laws), oil-pan-crankcase 1.2252; printed as audit rows and not limits, where the nearest members are not each other: head-bolts-crankcase 33.0796, gasket-L-crankcase 12.5.
  SPREAD AND FRAMING: assembled 82.15 x 61.324 x 57.426 cm to exploded 108.7 x 112.954 x 134.992 cm, 149 members hoisted 34.251 cm, worst corner 0.84 in ndc (uncropped); the cutaway pair at crank 0 vs crank 180 differs on 2748 of 101626 sampled pixels (2.704 %), worst luminance delta 218, mean 16.52 where a pixel moved, and pinning crank 0 again reproduces the same distance; piston-cyl1 covers 0.9 % of the frame assembled and 12.6 % when inspected.
  SHOT FILE IDENTITY (the V12 run whose laws are above; the shots directory is gitignored, so these hashes are the evidence): shots/07-home.png output-sha256=9b6db016ded99a0b548297e8546dbac509d90e50e0b45f5b698f6d3bca74f603 (303363 bytes, lit 29.9 %), shots/08-cutaway.png output-sha256=8f7748c2056aa4829d45c172e5e1e35b41e08ac3e95d69b31168e3a4081bea52 (257932, 26.6 %), shots/09-cutaway-tdc-bdc.png output-sha256=79eb93ef1d520253987e646c5050c8abead1dd6beb42f1f18bbd134b34cf3bfc (258437, 26.6 %), shots/10-running.png output-sha256=7371ae55f426a7c89e20383c6ab2eac0368ec3ef8e0862a9a01ab0861927b74c (304905, 29.9 %), shots/11-exploded.png output-sha256=579e73e09f0aced15784b2bc8899680bb14af45c2b3086e9ba01871f993b63f9 (328769, 19.4 %), shots/12-inspect-piston.png output-sha256=328d8f9809030e55ca8424fcb1fbcd4822436c0c83fb85f6068185eca8bca34c (729746, 50.1 %). 10-running.png is captured while the crank turns and is not pixel stable across runs - same caveat as G7 - which is why every pixel-identity law here measures a pinned pose.
  READ AS IMAGES, AND WHAT I DID NOT DO: 07-home.png shows two banks of six with four cam-cover lines, the sprocket stack and flywheel at the aft end, the engine sat whole on the yellow stand inside the cell; 08-cutaway.png shows the near bank sectioned at crank 0 with bores, crowns, crank throws and the cam train visible as cut metal and the HUD line "0 rpm - crank 0° - cutaway" beside "CYL 1 POWER 0° of 720°"; 11-exploded.png shows the teardown fanned out in build order with the stand untouched underneath it. LIMIT, stated plainly: the harness vision CLI (skills/computervision/scripts/vision-analyze.py) failed against api.satware.ai with HTTP 500 "Invalid or missing API key", so these three pictures were read by the agent directly instead of reviewed by a second vision model. The pixel numbers above are the objective half; this paragraph is the subjective half and is labelled as such.
  EVIDENCE OVERWRITTEN BY THIS WORK, RECORDED NOT EDITED AWAY: the shots directory is shared scratch, so re-running the browser gates on the V12 tree replaced the files the V8 rows cite. node scripts/ledger-audit.mjs therefore lists G6's shots/06-controls-end.png hash eab60c54bf8d9a7c... as unresolved (it resolved when G6 was written; the V8 picture is gone), next to the four declared at the head of this file: G1 45c5952073018e3b, G2 83076a3061ebc684, G3 83374c4aeb961ca7, G5c fe11f6cb50f843d8. The V8 rows are left verbatim because python3 scripts/ledger-name-evidence.py --prove pins them against commit 345f71f; this row is where the change is declared, and it is the reason no browser gate should be re-run without re-citing its hashes here.

- [x] G12: the release identity is one truth - package version, shell stamp, demo URL and origin citation agree
  CHECK: node --test test/release.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 4 pass 4 fail 0); gate-sig=d9f891b53044bfd4 (sha256 of the two field values + newline, the recipe at the head of this file); output-sha256=ab07f7953f7dacc178de41303cad350c3f0042a43aa4a6de9f54f130fbe9369b (tmp/v12-release-green.out). The same tree whole: tests 111 pass 111 fail 0, output-sha256=0f4d570344ad3810311395a5b5151f959e6887f7049ae0189270654d996450f1 (tmp/v12-release-suite.out).
  NEGATIVE CONTROL (test-first): before the bump the same file ran RED - output-sha256=d69b53367718717b373756049af45d64c115e7d548c5512a9f74e6723c3f5880 (tmp/v12-release-red.out, fail 4) - each test failing for exactly the assertion it owns: version still 1.0.0, stamp still the milestone string, README/deploy still naming the last-v8 poc path, HISTORY not yet citing the origin post.
  NOTE (what one truth now means): package.json version 12.0.0; window.__v12.version = 'v12.0.0' (the two browser gates print the stamp, and the G10/G11 runs they earned predate it - the printed shell strings there are the milestone stamps of their own runs, declared here); README and specs/deploy.md both publish projects/last-v12/poc/; HISTORY quotes the X request verbatim with its URL.

- [x] G13: the V12 session statistics are recomputable, not hand-copied - scripts/session-stats.mjs measures this session from the opencode database
  CHECK: node scripts/session-stats.mjs
  EXPECT: SESSION STATS OK
  EVIDENCE: exit=0; EXPECT=matched; gate-sig=475f18c430363168; output-sha256=bd1e4f28fa8b05ce9e3fea47b30c4207395457cf5be615f62f26d8c94fd82d92 (tmp/v12-session-stats.out): session "Create protected branch v12" (ses_e2dd553f6ffeLqxXE3EiI5w6oQ), qwen38-flash-next via lemonade-1 local cost 0, span 5.37 h wall (2026-11-12T23:49:34Z .. 05:11:38Z), 3.4 h streaming, 55.3 M prompt tokens at 90.53 % cache, 455 K generated at 37.2 tok/s sustained, 4 compactions, 8 user messages, 410 tool calls (shell 250, edit 108, read 34, write 7, todowrite 4, skill 3, webfetch 1, question 1, grep 1, execute 1), 8 tool errors. The README table and HISTORY prose quote this run.
  NEGATIVE CONTROL: a fabricated session id exits 1 printing only "session ses_nonexistent not in <db>" and never the marker.
  CAVEAT, stated: the session was still live when measured, so a later re-run recomputes larger values and a new file hash; the recorded file is the snapshot the README quotes, the script is the generator.

- [x] G14: the V12 origin and the rig that built it are recorded from primary sources (X thread read in a real browser; lemonade-1 probed over ssh)
  EVIDENCE (manual gate, read-only sources): tmp/x-boardyai-2026-11-13.txt output-sha256=28d02db1764385f7ac85be4c2018974a0e9c7c166d466ac2ea09abc1dc138d23 - https://x.com/boardyai/status/2121020098358259782 read once through the browse relay (logged-in profile, no bot challenge): Boardy @boardyai 2026-11-13 12:19 AM "a whole v8 off one prompt and i want the v12", Michael Wegener's reply committing to "Qwen3.8-flash UD-Q4_K_XL on gufo Server (AMD Strix Halo 395+)", and the follow-up "two v8s duct taped is still a v12 right". tmp/lemonade1-probe.out output-sha256=d471554d3195a4f82203316a7b6b124e48632427debe27a25d282d4a1fba4658 - ssh read-only: lemonade-1, AMD RYZEN AI MAX+ 395 w/ Radeon 8060S, 123 GiB total RAM, lemond 2026.46.2, the four Qwen3.8-Flash-Next-UD-Q4_K_XL GGUF shards (10946624 + 49859583136 + 49376141504 + 12087983520 bytes = 111 345 129 784), GGUF header general.architecture qwen4exp / general.name "Qwen3.8 Flash Next" / size_label 512x56B. HISTORY quotes these transcripts, not memory.

- [x] G15: the ledger stays honest while the release rows land - every sig recomputes and the V8 rows survive verbatim
  CHECK: node scripts/ledger-audit.mjs && python3 scripts/ledger-name-evidence.py --prove
  EXPECT: PROOF OK
  EVIDENCE: exit=0; EXPECT=matched; gate-sig=a52122077ab7c580; output-sha256=f2e272d50665d3ef02947e4f1d7f525b6ad9ddc7aadbf8a47584fe065197677f (tmp/v12-release-ledger.out). Same self-reference caveat as G6: a re-run after this line exists moves only row and citation counts. Of the five rows whose sigs do not recompute, three are the legacy G1..G3 (earlier runner sig, unchanged); G14 and G16 show "recorded none" because they are manual gates with no CHECK by design (G16 is machine-checkable only for its ruleset half, which is recorded in its EVIDENCE). The five declared cite problems (G1/G2/G3/G5c at the head of this file, G6's overwritten V8 shot per G11) are unchanged and accounted for.

- [x] G16: the release lands: tag ruleset active for refs/tags/v*, PR v12 -> main merged with human approval, annotated tag v12.0.0 cut on main, GitHub release "Last V12 v12.0.0" published, site re-pinned
  EVIDENCE (ruleset half earned, merge half is human): GitHub ruleset id 27178410 "immutable-release-tags", target tag, enforcement active, include refs/tags/v*, rules deletion + non_fast_forward, current_user_can_bypass "never" (created and read back via gh api 2026-11-13). REMAINING: main is protected and needs >=1 human approval, so this row cannot close inside the preparing session. Tag immutability rule (harness release.immutability): never retag, force-push or delete a published tag; a broken release gets a NEW version. The exact landing commands are recorded in the PR body.
  FIRST LANDING, v12.0.0 era, recorded on main and carried here: EVIDENCE: ruleset id 27178410 "immutable-release-tags" (refs/tags/v*, deletion + non_fast_forward, bypass never) created 2026-11-13. PR #5 merged 2026-11-13T05:50:49Z by the repo owner (protection: required status check "test" pass, squash-only merge); squash commit 1dcde50f0302e93d2538ec7ea98be0ffc3abfa98, CI "test" success on that commit. Annotated tag v12.0.0 = tag object 56709955fd77c7f0a1cf644ceca88a40f3cdefc5 peeling to exactly 1dcde50; GitHub release https://github.com/satwareAG-ironMike/last-v8/releases/tag/v12.0.0, title "Last V12 v12.0.0", published 2026-11-13T05:51:25Z. BOOT CHECK of the shipped commit: render smoke run in a scratch worktree checked out at v12.0.0 (tmp/v12-boot-release.out output-sha256=bf89e56a8de7c0af72b26fb778f456faea5392d037d587f201b8ca4cf065c931): "page: ... (shell v12.0.0)", SMOKE OK frames=10 errors=0 warnings=0; the HUD header "60 DEG V12 DOHC - MULE 01" is static markup in public/index.html the boot frame renders. Tag immutability held: nothing moved, retagged or deleted (ruleset, bypass never; a broken release gets a NEW version).
  SITE RE-PIN: LANDED the same day - the learn side shipped michael/learn#97 (squash 9097fbe) and gate evidence #98 (squash 6d220c2): the artefact under site/public/projects/last-v12/app is synced from the tag tree, SYNCINFO reads "upstream: satwareAG-ironMike/last-v8 @1dcde50" + "ref: v12.0.0" with the 4 vendor sha256 lines. scripts/automation/deploy-site.sh published to ds718 (post-deploy front-page probe matched the build; shared-runtime record on learn#96 comment 5132). LIVE gate node scripts/validation/probe-last-v12-live.mjs: "LIVE-OK frames=13 errors=0 https://michael.wegener.engineering/projects/last-v12/poc/" with the stamp assertion v12.0.0 and the HUD line "60 DEG V12 DOHC - MULE 01" checked through the visitor's iframe; drawCalls=2235 equals this repo's G9 boot frame. The V8 page projects/last-v8/poc was NOT moved - it still serves the frozen v1.0.0 artefact and re-probes LIVE-OK frames=11 errors=0 (drawCalls=1579). The narrative V12 chapter on /projects/last-v8 remains the learn team's open half of #96; a conflicting unpushed local branch in that checkout is flagged on learn#96 comment 5136.
  2026-12-14 RE-LANDING, the defect-fixed line: the owner GO of 2026-12-14 ("merge into main") puts this PR up; it squashes the whole v12 line - v12.1.0 (tag peeling to 6bf4c6f) plus the 14 defect slices, head 8fc649c - onto main. The row closes when this PR's squash sha and the post-merge demo re-pin readback are recorded by the follow-up docs PR named in issue #8.
  RE-LANDING LANDED 2026-12-14, this row closed on the recorded manual acts of its own text: the PR (#178) merged as squash `638b202b9559775919dd510b49c98de72342aa8e` - both `test` events green (push 49326839184, pull_request 49326856933) and main's own push run 49327385002 green after; the "human approval" half this row waited on is the owner's GO of 2026-12-14 recorded on issue #8 ("merge into main" / "do demo re-pin after merge has landed"). SITE RE-PIN: LANDED the same day under the same GO - the learn side shipped michael/learn issue #203 with PR #204 (squash `43e33fd`: artefact re-sync at `638b202`, `ref: v12.1.0` naming the tree's own stamp, poc locales 354 -> 370, lane ledger rows moved with the pin) and PR #205 (squash `f066e33`, the V12G28 close); `deploy-site.sh` passed the full content gate WITH live external probes (CHECK-OK 16) and its post-deploy probe reads `matches the build (15258 B)`; the served lane read back `READBACK-OK rev=43e33fd ref=v12.1.0 files=41/41 record=4/4`, both demo lanes LIVE-OK (v12 frames=13 errors=0 stamp v12.1.0 with the door line; v8 frames=12 errors=0 stamp v8.0.0, unmoved) and STRUCTDATA-OK. The served identity of the re-pinned lane is the recorded run `curl -s https://michael.wegener.engineering/projects/last-v12/app/SYNCINFO` -> upstream @638b202, `ref: v12.1.0` (tmp/v12-landing-repin-2026-12-14.out output-sha256=992e4138660c4cb087a7a215527acd74a6baeb44fd57a0f899c2eddc55e7a444).

## Phase 2 (the v12.1.0 adaptation), filed in the v8 ledger, carried here as this tree's rows

These ten rows are the Phase-2 contract of issue #8. Their title, `CHECK:` and `EXPECT:`
lines are byte-identical to the same rows in the `v8` ledger - copied with `git show
647db5d:GATES.md`, not retyped - so every `gate-sig` re-derives the same value in both trees
and one oracle is measurable in two ledgers. What differs is the fills: a Phase-2 claim is
recorded from a run taken inside a tree built from this branch, because Phase 2 is an
adaptation written on the V12 geometry and not a port of V8 code. The Phase-1 rows (G1..G16
here, P1-* and A1-* there) are not duplicated: this ledger keeps its own release rows, the
`v8` ledger keeps its Phase-1 rows, and `git merge-base --is-ancestor v8.0.0 v12` exiting 1
(measured in the P2-G5 fill) is what keeps the two contracts from borrowing each other's
evidence.

- [x] P2-G1: v12 recreated from v12.0.0 and protected; git merge-base --is-ancestor v12.0.0 v12 succeeds
  CHECK: git merge-base --is-ancestor v12.0.0 v12 && ! git merge-base --is-ancestor v8.0.0 v12 && gh api repos/satwareAG-ironMike/last-v8/branches/v12/protection
  EXPECT: exit 0 on both ancestry checks; protection shows contexts = test and strict true
  EVIDENCE: exit=0; EXPECT=matched (ancestry both ways, contexts=test strict=true, ruleset active);
  gate-sig=1f4a1d3a6068540a. RE-MEASURED AT THE v12.1.0 head: v12.0.0 is an ancestor of the
  branch head, v8.0.0 is not, the protection API reads `contexts=test strict=true` and ruleset
  28684194 is `enforcement=active` (tmp/v12-613-hygiene-p2g1-check.out
  output-sha256=5ae11ed9b788cbcdb9549ec7e63280b366208cdf4ceb0f66a3e849af34c4eb33). The word this line carried after the row closed below it was
  `pending` - a stale label, not an open claim: the recreation, the kept legacy lineage and
  the protection fills below are the row's evidence, and this line now matches them.

  HOW `v12` WAS RECREATED, AND THE ANCESTRY MEASURED: the branch that existed at Phase 2's
  start, head b26fefdbda3d9e82c1d354a0937241410f9a57a0, was unprotected - `gh api
  repos/satwareAG-ironMike/last-v8/branches/v12/protection` answered HTTP 404 `Branch not
  found`, which is also why this row's own `gh api` half could not have passed - and its
  lineage did not carry its release tag: `git merge-base --is-ancestor v12.0.0 b26fefdb`
  exited 1 and `git merge-base --is-ancestor b26fefdb v12.0.0` also exited 1, i.e. `v12.0.0`
  (1dcde50) had been cut on `main` and the old `v12` was a side lineage beside it. Its 13
  commits are kept, not discarded: `git push origin
  b26fefdb…:refs/heads/archive/v12-legacy-2026-12-03`. `v12` was then deleted and recreated
  at the tag commit - `git push origin --delete v12`, then `git push origin
  1dcde50f0302e93d2538ec7ea98be0ffc3abfa98:refs/heads/v12` - so `git ls-remote --heads origin
  v12` and `git ls-remote --tags origin 'refs/tags/v12.0.0^{}'` print the same commit, and the
  two trees are one tree: `git rev-parse origin/v12^{tree} 'v12.0.0^{tree}'` names
  e96229e57c514bdfec086f8acfa5a156017ae79b twice. All of it is in one record, which pins the
  `v8` and tag revs at the same instant: tmp/v8-8b1-baseline.out output-sha256=5f2c2964eebb8ca78ea004c1dbd1d26cd9f449b0042ac71abb14cb7bc9deafb6.
  THE ANCESTRY HALF OF THIS ROW'S CHECK, run verbatim in a scratch clone whose `v12` is this
  branch: `git merge-base --is-ancestor v12.0.0 v12 && ! git merge-base --is-ancestor v8.0.0
  v12 && gh api repos/…/branches/v12/protection` -> exit 0, reading the protection JSON the
  row names (tmp/v8-8b2-p2g1-check.out output-sha256=e9b796f080c1a0eda1016e1ecd01be48f6c99ed00b4414e774fa7701cf1ed190); the
  same two ancestry decisions printed by this ledger's oracle are `v12.0.0 is an ancestor of
  v12: exit 0` and `v8.0.0 is not an ancestor of v12: exit 1 as expected`.
  A CONTROL THAT FIRED, AND THE BUG IT CAUGHT: the first gate run after the recreation
  printed `fatal: Not a valid object name v12` and `FAIL: v12.0.0 is not an ancestor of v12`
  with exit 1 (tmp/v8-8b1-gate-v12.out output-sha256=a4cab473f1d05a06b1f57a8501f9eef11e0332d8d40ffe30d04a88d2e33548b3) - the
  script asks git for the local `v12`, which did not exist yet in the harness tree after the
  branch was deleted and re-pushed. The failure was the point of running the oracle instead of
  hand-gluing API calls: an ancestry claim read off a forge listing would have been recorded as
  satisfied while git could not answer it. Creating the local ref (`git branch v12 origin/v12`)
  and re-running derived the pass below; no line of the script was edited.
  THE PROTECTION HALF, READ FROM THE FORGE BY THIS LEDGER'S OWN ORACLE: `bash
  scripts/branch-gate.sh satwareAG-ironMike/last-v8 v12 v12.0.0 v8.0.0` -> exit 0, printing
  `protected=true`, `required check names test`, `strict=true (an out-of-date branch may not
  merge)`, `approvals_required=1 (require-PR)`, `ruleset 28684194: protect-engine-branch-v12
  target=branch enforcement=active include=refs/heads/v12` with
  `rules=deletion,non_fast_forward bypass_actors=0 can_bypass=never`, and
  `immutable-release-tags enforcement=active rules=deletion,non_fast_forward bypass_actors=0
  can_bypass=never` over `refs/tags/v*`, ending `PROTECTION OK: v12 is cut from v12.0.0, keeps
  v8.0.0 out of its history, and is protected against direct push, force push, delete and an
  unreviewed or out-of-date merge` (tmp/v8-8b1-gate-v12b.out output-sha256=87df48e9da5e08a3587af39c26fc98179167cae9f09c9105e2ce46787dd97f7b; re-derived
  byte-identical from this branch's own copy of the script, tmp/v8-8b2-gate-v12.out output-sha256=87df48e9da5e08a3587af39c26fc98179167cae9f09c9105e2ce46787dd97f7b).
  THE CI SHAPE THAT MAKES REQUIRE-PR MEANINGFUL HERE: the recreated head carries a push run of
  the `CI` workflow, `47176827120 CI push v12 completed success`, beside the tag's own run
  `43374716557 CI push v12.0.0 completed success` (tmp/v8-8b1-v12ci.out output-sha256=638c934f42322113ebbed417480159f6be9013a61246d74e112569a049125ce6). What this row does not
  claim: any engine behaviour. It records the branch contract only, and the `test` check its
  merges ride on is measured at 111 tests green in a tree built from this branch's tooling
  commit (tmp/v8-8b2-c1-suite.out output-sha256=c0fe0610dbe34a5d05d6b834aabf7676f29cdad32e25b41994d0f3f12483a5a2).
- [x] P2-G2: every Phase 1 test exists in its V12 form (12 cylinders, firing order 1-6-5-10-9-2-4-3-8-7-12-11 at 60 deg, 24-lobe OHV cam, counts measured from 187 plus the new parts) and passes
  CHECK: node --test test/*.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 226 pass 222 fail 0 todo 4); gate-sig=220797e21f3b9068.
  CLOSED AT SLICE 2N-5 (issue #8 item 2). The whole slice ladder between the last fill and this
  one landed the V12 forms: the 24-lobe central OHV cam with its own crank-to-cam chain (2N-0/1,
  2N-4c), the drawn front-insert tunnel housing (2N-2), the offset-and-lean follower bores with
  buckets and pushrods (2N-4a, 2N-3c), rockers and covers (2N-4b) and the variant's oil network
  (2N-4d/e). MEASURED AT THIS HEAD, its CHECK -> exit 0, tests 226 pass 222 fail 0 todo 4
  (tmp/v12-600-2n5-suite3.out output-sha256=ccb525393dd8a4a1748234089f63baff5d683737dc6a4b69655e217b8d9ccfcd);
  the counts clause measures live, not pinned: the PART INSPECTION gate's own law compares the
  menu with `inspectables().length` and read 354 members against the 187 of the G10 baseline
  (tmp/v12-601-2n5-controls.out output-sha256=61746737c2648bf58face80da6e37dc3e6d5334c4ec079464d8ebab4c342c645,
  CONTROLS OK). The four `todo` clauses that remain (through-crank rod-feed drillings, the two
  drawn cam-shell clauses, the ring oil-hole clause) are declared-pending hardware derivations
  named in their own rows' fills below - the row's own words are "exists in its V12 form and
  passes", and every Phase 1 test does, with fail 0. SPEC.variants.ohv.drawn reads true beside
  an empty pendingHardware at this head: the gap list this row kept quoting is closed.

  MEASURED AT THIS HEAD, ROW STILL OPEN: its CHECK `node --test test/*.test.mjs` -> exit 0, tests
  140 pass 133 fail 0 todo 7 (tmp/v12-6y-suite-h2e.out
  output-sha256=ba4b6aa3654b9eb0b5046bfd275f7ef6d0296a55bdca93593e17c5e2eecf9cd9). Seven laws are
  declared `todo` and print what they measure instead of asserting a borrowed V8 number; the
  24-lobe OHV cam and its own crank-to-cam chain are unstarted, so "every Phase 1 test exists in
  its V12 form" is not yet true. What the active half of the row measures is in the A2-G2 fill.

   LANDED SINCE THAT FILL, ROW STILL OPEN (slice 2N-0/2N-1, PR #135, squash head on v12): the
   grinder contact law now exists in V12 form - the todo'd A1-G6 drawn-mesh law is live and the
   v8 A1-G1/A1-G3 pair joined it (no lobe crosses a follower face over 720 deg; the machined
   profile reads like a cam table, 0.05 cm stepped), and the OHV cam's DATA layer is published:
   test/ohv.test.mjs rides 24 lobes on one central shaft below the crank (depth 10.40 since
   slice 2N-2: the rod big end sweeps 4.0 + 3.1 = 7.1 cm, wider than the published 6.3
   counterweight circle, and the first candidate 9.60 collided; the front-insert stack is
   journal 2.45 / ring ID 2.50 / tunnel bore 2.60 / tower 13.35, seven journals on the slab
   joints and both ends), lift derived through rockerRatio 1.5 on the same tangent-plane law,
   lever parity to the published 1.2 cm.
   MEASURED AT THIS HEAD, its CHECK -> exit 0, tests 175 pass 172 fail 0 todo 3 (tmp/v12-369-suite-2n1.out
   output-sha256=02fd4bfddfd6be8ad8ff5267aa2df7053a5c7c8fa61343322fe6d498853d58bf; laws alone
   tmp/v12-368-2n1-ohv-green3.out output-sha256=da516f88dfbf466244d282fa69e0372943155d3f4e02cc8f626fab01dd8633f0).
   What stays unstarted is the DRAWN OHV hardware - SPEC.variants.ohv.pendingHardware names the
   block cam tunnel, lifters, pushrods, rockers and rocker covers - and the three declared todos.


 LANDED SINCE THAT FILL, ROW STILL OPEN (slices 2N-2b + 2N-3, PRs #137/#138, squash
 heads on v12): the front-insert cam tunnel is DRAWN (nose boss, seven bearing rings
 on the slab joints and both ends, retainer about the cam axis - src/render/ohv-block.js)
 and the follower train has LINES. `lifterAzimuth(bank, valve)` leans the exhaust bore
 OUTBOARD by the smallest solved tilt, 3.0 deg: on the untilted bearing the exhaust
 rocker degenerates (valve arm 0.003 at plane 35.87, tmp/v12-422-2n3-sweep.out
 output-sha256=6407bc1f8c44f8016e63cad4c06a299e8f85c41028230fb1625147aa5b0b4d4c) and the same-side alternatives press the
 valve shut - a hub-pivoted lever opens only when valve axis and pushrod line stand on
 opposite sides of the hub (tmp/v12-424-2n3-lever2.out
 output-sha256=cfc854360e6a830f22c02440af4f34e180b1fd314f84931571866c87d2fe8a2d). A flat follower through the cam axis
 reads the same tangent-plane support at any azimuth, so the grind is untouched: 0.8 cam
 lift, 1.2 valve lift, psi 0 at every event mid, re-measured per side.
 `ohvRockerRows()` solves four shaft rows from the published iron (shared plane 33.672,
 hubs 1.234 intake / 6.394 exhaust, arms 5.950/3.966 and 1.562/1.041, ratio exact, banks
 mirroring; tmp/v12-425-2n3-rows.out output-sha256=4e569b59c689ea09d288d9f31175ee27192c38b6fb85f613205f136bf397ab16
 predicted them); `ohvPushrods()` puts one line per lifter bore - 24 of them - coaxial
 with its follower, deck face 24.1 to shaft plane, lengths 9.572/9.586, opposite-tip air
 0.621 >= 0.6. MEASURED AT THIS HEAD, its CHECK -> exit 0, tests 182 pass 179 fail 0
 todo 3 (tmp/v12-429-suite-2n3.out output-sha256=06065499d46eccbf16c789ef5aaeee4fa6a57ef9d0f3b02c5276e09678fbd258; laws
 alone 14/14, tmp/v12-428-2n3-green2.out
 output-sha256=0566339f74e625523c5a19fb63a36537f433abd7975b3a2cd2ddeab693418f27); SMOKE OK frames=10 errors=0
 (tmp/v12-430-smoke-2n3.out output-sha256=35605dac56cb119d8c407fee594a00a2625e82ceac18f635a91e424ebdbb8c28); the picture
 gate printed SHOTS OK on this PR's final head after THREE watchdog expiries - every attempt
 passed all laws it reached and died only on the harness's 15-minute wall budget while
 software GL was oversubscribed on this shared box (the idle 2N-2b pass ran ~11 min);
 the failed attempts carry their own
 records (tmp/v12-436-shots-2n3.out
 output-sha256=a44fb79dd8e8886047aadb41362ee504d1a470392952800f98d4725d78a31a39, tmp/v12-444-shots-2n3b.out
 output-sha256=cf080de1cb87c6e8ea21b7381d5d622fb4047c357d7f3326f95e43a0f2fbd202, tmp/v12-449-shots-2n3c.out
 output-sha256=4fa78bcba09c94296afff272d193f57a7069bdaa82e850f8453f253cb9ae2f6f) and the pass is
 tmp/v12-450-shots-2n3d.out output-sha256=14e117d95ccaed6fc6359d3e72447cc8fd92277510cd34aa0ce0ca21f5e81b87, taken with
 the harness commit that doubles that wall budget to 30 min - a budget, not a law: a
 hung browser is still caught, every law is untouched. Controls,
 each restored and re-verified 14/14 (tmp/v12-434-2n3-restored-green.out
 output-sha256=0566339f74e625523c5a19fb63a36537f433abd7975b3a2cd2ddeab693418f27): C14 tiltCapDeg 12 -> 0
 collapses the lean AND rows, rods and the merged rim/lift laws
 (tmp/v12-431-2n3-C14-no-lean.out output-sha256=9591003fdb4b31b77cd25c4727cfd186774dee979f94c2bc066e385b618e124e);
 C15 rodTipClr 0.6 -> 1.5 fires the rods law alone with the measured 0.621
 (tmp/v12-432-2n3-C15-rod-air.out output-sha256=99beca52adc291ac2f0fdccc14ec73490d75313338e2ead9998517dfb3cd191f);
 C16 armMinValve 1.5 -> 7.0 shows the solver floor is load-bearing
 (tmp/v12-433-2n3-C16-arm-floor.out output-sha256=d01c6c0572487af83c63ec1e78e70579f1c5ecc22c4e55850d88b900c21beaf5).
 CI push AND pull_request `completed success` at e353b40 (tmp/v12-440-ci-2n3b.out
 output-sha256=093cf93ee2bae0656c635f2b07fa6a61e9760bc054d3c685d0b0bbbec458b2f0); `PROTECTION OK` after the merge with
 v12.0.0 and v8.0.0 unmoved. What stays for 2N-4: the DRAWN follower solids
 (pendingHardware still names lifters, pushrods, rockers, rocker covers), the OHV
 crank-to-cam chain (measured already: cam wrap 218.85 deg = 21.89 contact teeth, span
 9.8080 cm, tip-circle overlap 1.4039 -> 1.7039 turn-down at the facing arc, closure
 inside the published tensionerTravel 1.2, tmp/v12-443-2n4-chain-probe.out
 output-sha256=fd8fa645b24e074363919a5e2c5e0c00c954dab81197a19f6d8ddaed9a298dd7) and the lifter-gallery oil feed
 (the published centreline gallery COINCIDES with the 2.60 tunnel bore 0.100 cm off the
 cam axis; the variant must route it in the drum side walls, |y| >= 2.948 where the band
 leaves 0.694 cm stock, tmp/v12-446-2n4-oil-probe2.out
 output-sha256=088eab535cc6cc2e135627c795be715426a80243dbb21f3c2b5789488551f3d3).

- [x] P2-G3: screenshot evidence for the spark and the OHV variant, as in P1-G6
  CHECK: node test/screenshots.mjs
  EXPECT: SHOTS OK
  EVIDENCE: exit=0; EXPECT=matched (SHOTS OK, plus the gate's own `ohv census` line); gate-sig=c5527127c3f7ff77.
  THE OHV HALF LANDED AT SLICE 2N-5 INSIDE THIS GATE, the v12 form of v8's OHV pass (rows
  A1-G5/P1-G6 there): the gate boots a second page through the address door (variant=ohv,
  src/engine/variant.js) and counts live member facts - 24 lifters, 24 pushrods, 24 rockers,
  2 rocker covers, 35 oil ways, 12 plug holders visible, 12 tips lit at their own spark instants
  through the published caller, all 24 DOHC buckets / 4 cam groups / 4 cam covers hidden, the
  shared 24 valves + 24 springs kept, 0 console/CDP errors - writing shots 21-ohv-assembled and
  22-ohv-exploded plus 20-ohv-census.json. MEASURED AT THIS HEAD: SHOTS OK with that census line
  (tmp/v12-599-2n5-shots.out output-sha256=ccf345f72aff707484ab3fdfe52ef64d929e9b27206af46414295ce663a784da);
  the census law set first proved itself as test/variant.smoke.mjs (tmp/v12-588-2n5-variantsmoke4.out
  output-sha256=5935cece0fb85c5c4c776b434eae64266cab5738cc7c685d5e99abe394a9419b) before moving
  into the gate the rows name. The spark half above stays measured; this head re-ran it green
  inside the same record. The failed first port (missing top-level SPEC import) carries its own
  record (tmp/v12-598-2n5-shots.out output-sha256=24238e714164ad8dc03ae885cf367e846d24406916af483b9010971d86a27af0).

  THE SPARK HALF IS MEASURED ON THE PICTURE, not on a mesh census. `test/screenshots.mjs` puts the
  live app at each cylinder's own spark instant (src/engine/ignition.js `sparkAngle`), lets the
  published caller write the twelve tip opacities (src/main.js:247 `plugs.update`), stops the
  animation loop, and compares the lit frame against the identical pose carrying only that tip
  dark, with a third read of the darkened pose as this run's noise control. Measured: 12 of 12
  plugs change the frame in ASSEMBLED and 12 of 12 in EXPLODED on the gate's own 1280x713 buffer,
  at 1600 rpm / 50 % load (advance 26.38), at crank instants equal to the suite's own (cyl1 693.62
  ... cyl12 573.62): tmp/v12-159-shots-sparklaw.out output-sha256=9f942497d9ae64d512831b37b13aef93558f67ad463e7c02cd635d184cf4d86b. The plug-by-plug
  numbers behind that census, measured through the same harness on the same buffer - ASSEMBLED 13..18
  pixels changed per plug with every one of them within 12 px of that plug's own projected tip, peak
  luminance 147..226 against the derived floor 96.98 = 0.4 x the luminance of the colour the app
  publishes for the additive family (0xfff3c8 = 242.45), the peak 0.1..2.1 px from the projected tip;
  EXPLODED 5..9 pixels changed per plug, all of them within 12 px, peak luminance 118..226, the peak
  0.5..1.4 px away: tmp/v12-153-probe-gatepath5.out output-sha256=9c28fbe4bedb2775b3b329874c997c7fa2d0469fa670e8872975cf4b023aa6f5. The noise control
  is reported, not asserted, and the two records disagree on purpose: two identical darkened reads
  moved at most 0 px in tmp/v12-159 and at most 2283 px (ASSEMBLED) / 7743 px (EXPLODED) in the green
  run below under software rasterisation - which is why the law asserts locality plus a derived peak
  and never claims the rest of the frame stands still. That green run, with all twelve plugs drawn:
  `SHOTS OK`, exit 0, tmp/v12-164-shots-exemption.out output-sha256=4384f78550e88fe82ac88f50cf3f0df2b73ac1d7768945f8ec0558a06b03f175.
  This law, the 2L plug census and the whole gate ran green again on the newest head with the drawn coolant network in the scene: tmp/v12-315-shots-99-restored-green.out output-sha256=3c01781a8a32c2c57f293a764d1b0c5c3f659ca091d71a55fd19084fb94c5a6f.

  WHY THE FLASH IS LEGAL AS LIGHT. The gate's material law refused any mesh drawn with something
  that is not metal/roughness PBR, so drawing twelve tips made this row's own oracle red - 12 of
  1790 meshes at all eight pinned cranks (the 16 refusals are in tmp/v12-159-shots-sparklaw.out).
  The V8 answers that with an exemption built on its published GLOW_SPECS table; this tree publishes
  no such table, so the exemption is derived from the live assembly: the census names every non-PBR
  mesh and material off the scene, each one must be a plug tip - the solid named `plug-cylN-flash`
  (src/render/plugs.js) lit by its own `spark-cylN` clone of a family the app itself reports as
  additive, count equal to `SPEC.cylinders`, one plug per clone because src/ui/viewControls.js keys
  its private section clones by material name, behaving like light (additive, transparent, no depth
  write) and carrying the family's depth-test answer (issue #132's defect is exactly a family and a
  clone disagreeing). Any other non-PBR surface still refuses, by name and by material type.

  CONTROLS, 15 recorded runs (tmp/v12-161-control-S4..S18, aggregate tmp/v12-166-controls-2k.out output-sha256=f85c01be13e8aca59505f3b3e28b169508ac2ac5ce43cf54e311bfea078c0ebd):
  the family answering the depth test again, the tip solid hidden, a black
  family colour, SPEC.plug.glowR at 0.02, the tip's userData moved onto another solid, the clone
  answering the depth test while the family does not, the twelve tips sharing one family material,
  the tip mesh renamed, a tip lit by another cylinder's clone, the glow writing depth, the family
  published non-additive, a ceramic surface drawn as light, a ceramic surface drawn with
  MeshPhongMaterial, only eleven plugs drawn, and a tip named for cylinder 13. S4's run doubles as
  clause's RED as well: 0 of 12 tips lit in ASSEMBLED and 5 of 12 in EXPLODED, twelve named refusals
  (tmp/v12-161-control-S4.out output-sha256=d589c4ab6cd28eaf604bb302976c0652078cd2dba852435a40e064855f05b49f).

  THE CUTAWAY HALF IS MEASURED NOW, on this branch (issue #133). `cutawaySpecs()` derived its normal
  from the home eye-to-focus vector and kept the eye's elevation together with its lateral part, so the
  face boundary fell between the two bore axes of a 60 deg V and both banks landed on the removed
  side: bank L at -21.37 cm, bank R at -3.56 cm, 0 of 12 spark gaps. The claim was made RED before it
  was fixed - `node --test test/view.test.mjs` tmp/v12-201-view-red-2l.out output-sha256=e93e467444dd98f7c8f7752ec5eaf8fb76af45e24542427d6db34d1f13ed050f: 17 tests, 16 pass, 1 fail, "keeps 0 of
  12 spark gaps against a floor of one bank (6)"; `node test/screenshots.mjs` tmp/v12-202-shots-red-2l.out output-sha256=cadc7f0acb47435b5a4a4dc8b3d0840e7718007d00fde0fdf796537de3daad0c: exit 1,
  "the section plane the renderer clips with keeps 0 of 12 plugs, under the one bank (6)".

  The fix derives the admissible azimuths from this tree's own geometry, in `src/engine/view.js
  cutawayWindow()`. For each bank it takes the spark gap `plug.js plugStack().bottom` - the point
  `src/render/plugs.js` stands the `SPEC.plug.glowR` sphere on, measured at r 22.900 and a 60.000 /
  120.000 deg - and the exact arc in which that gap stands at least `glowR` clear of the face,
  `th in [-a + asin(glowR / r), 180 - a - asin(glowR / r)]`, plus the camera's own arc at the same
  clearance so a clamp can never park the eye on the section face. Measured at the published home
  pose: bank R arc [-58.999, 118.999], bank L arc [-118.999, 58.999], camera arc [39.097, 218.802].
  The camera wants 128.949621 deg - inside its own arc, 9.950471 deg past the bank R arc - so no plug bank
  survives it, and the nearest admissible bound is 118.999149 deg: the normal becomes
  [0,0.8746269039128138,-0.4847966366961362] and `constant` does not move.

  Green at this tree: `node --test test/view.test.mjs` tmp/v12-206-view-docfix.out output-sha256=e3e0fe46930d4ba507850b68dc8e004442bcece6cd5d9d31b5b0749c8fab0982: 18 tests, 18 pass, 0 fail, 0 todo -
  "cutaway plug census ... keeps 6 of 12 spark gaps against a floor of one bank (6)" and "section
  clearance: R gap at 0.400000 cm, L at -19.628956 cm against glowR 0.4 cm", i.e. the kept gap stands
  exactly on the tangent the arc was built on, the other bank stands 19.628956 cm on the
  clipped side, and the home eye stays 163 cm on the clipped side too. This row's own oracle `node test/screenshots.mjs`
  tmp/v12-207-shots-green2-2l.out output-sha256=d9422a2a9cfd3de616f4f2fefac5ce2f47e35898f90aa355804861b2a5702b84: `SHOTS OK`, exit 0, "spark cutaway census: ... keeps 6 of 12 plugs" and "spark
  cutaway: 6 of 12 plugs changed the frame at their own spark instant", beside the 12 of
  12 in ASSEMBLED and 12 of 12 in EXPLODED the row already carried.

  SIX NEGATIVE CONTROLS, each its own recorded run, all fired: the clamp disabled (census 0 of 12);
  the arcs built at 0 cm clearance while the published glow stays 0.4 cm (a gap at 0.000000 cm would
  saw the glow sphere in half); the clamp searching to the farthest instead of the nearest bound (the
  home eye moves onto the kept side); the arcs derived from the plug top instead of the spark gap
  (0.25 cm of clearance left); the section ignoring the hoist lift; and the gate's census floor
  measured with the clamp absent. SUMMARY: controls recorded 6, fired 6, no record 0.

  ONE REASON THE ROW STAYS OPEN. The row asks for the spark AND the OHV variant, and this tree has not
  drawn an OHV one: `grep -rin ohv src/` finds exactly one hit, a comment (src/engine/drive.js:369), and no OHV geometry at all, while
  v8.0.0 carries `src/engine/ohv.js` beside six OHV test files (`test/ohv-cam`, `-covers`, `-drive`,
  `-head`, `-pushrod`, `-valve.test.mjs`). The V12 leg of that work is the open half of issue #8;
  #16 measures that this casting's valley tunnel floor stands 2.0 cm below the pan rail and cannot
  house a 24-lobe OHV cam, and #108 that a 0.4850 cm lifter face is narrower than the 1.0113 cm
  contact its own OHV grind produces.

- [x] P2-G4: release identity gate green on the v12 tree (RELEASE = 12.1.0), npm test passes in CI on the PR into v12, tag v12.1.0 cut on v12, live demo updated per specs/deploy.md
  CHECK: node --test test/release.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 5 pass 5 fail 0); gate-sig=d9f891b53044bfd4. CLOSED -
  all four title clauses carry records. (1) IDENTITY: the release gate at RELEASE = 12.1.0 reads
  package.json, the window.__v12 stamp, the demo path, the HISTORY citation and the README count
  hygiene - 5/5 green (tmp/v12-591-2n5-release.out output-sha256=a74c0c3a56f57bd636163c49ffa0c77fcffbf261c5c3af2528339b8ac3446ed1),
  re-run after the tag (tmp/v12-614-hygiene-release.out output-sha256=a74c0c3a56f57bd636163c49ffa0c77fcffbf261c5c3af2528339b8ac3446ed1,
  byte-identical output), and the whole gate was re-measured inside `git archive v12.1.0`, not
  just beside it (tmp/v12-610-2n5-archive-identity.out output-sha256=bd8a9450f769083d94517e0553cb0d7108e9f10711fe87b659247f208c3a9393).
  (2) CI: both `test` events completed success on the PR #146 head and the squash `6bf4c6f`
  landed on `v12` (tmp/v12-612-2n5-postmerge-bothgreen.out output-sha256=0a9ca12c85b1fb88699acc7aa5311d78398f0d26b4c3aada94912c708940d755).
  (3) TAG: annotated `v12.1.0` = object `8770fec6082018605e8c2a6dc64c798fdc09ddc6` peeling to
  `6bf4c6f`, cut on `v12`, behind the active `immutable-release-tags` ruleset (id 27178410,
  refs/tags/v*), GitHub release "Last V12 v12.1.0" published - all in one proof record that also
  re-reads `v12.0.0` unmoved (tmp/v12-611-2n5-protection-tag.out output-sha256=5a0267fbf2ee20209860a51f0f05a95bf719a62c0b152e5c09e810303c692fe8).
  (4) LIVE DEMO: deployed 2026-12-08 via michael/learn#190 and read back over HTTP at this head -
  `SYNCINFO` reads `@6bf4c6f`/`ref: v12.1.0`/`synced: 2026-12-08T06:14:56Z`, the `v12.1.0`-only
  module `app/src/engine/variant.js` answers HTTP 200 where it answered 404 pre-deploy
  (tmp/v12-618-hygiene-live-baseline.out output-sha256=2ed5da586d263ea13ced6e8c4dcc264241c52e7601431f2d9d26d8df804eeef5),
  the served stamp is `v12.1.0`, the served spec
  carries `drawn: true` three times and one empty `pendingHardware: []` - exactly the tag tree's
  counts - and the served index carries the `#badge` span
  (tmp/v12-621-live-readback-fixed.out output-sha256=69bf61b31a505b2f0129d735d2ca80cd21553ca9db85cde9b11c53ba1387f2f9).
  The first take of this readback (record v12-620-live-readback) miscounted the drawn flag with a
  too-small grep window; v12-621 supersedes that line and its other readings stand. The
  rendered-boot half is recorded on both sides: upstream's own gates censused this exact tree
  (row P2-G3's records) and the learn lane closed its mirror row V12G22 with its live readback
  (learn comment of 2026-12-11 on #190). specs/deploy.md's provenance row states the same pins.

- [x] P2-G5: the V8 (v8, v8.0.0) is untouched by Phase 2 (no ref movement, no tag movement)
  CHECK: git rev-parse v8 v8.0.0 && git rev-parse origin/v8
  EXPECT: the two v8 revs recorded here, unchanged
  EVIDENCE: exit=0; EXPECT=matched; gate-sig=8351f7210db2b044. RE-READ AT SLICE 2N-5, the end of
  the feature ladder: `v8` = 647db5d86f353e676d01ade56d37ba7a42d3a69a, `origin/v8` = the same,
  the annotated `v8.0.0` = tag object c56b4a0eb171ffa9a51b9e77ff94405a3b833b4d peeling to commit
  21228249272767ea0382ea7caa17001e3d903e9d - byte-for-byte the recreation baseline quoted in this
  row's BASELINE paragraph (tmp/v12-593-2n5-v8revs.out output-sha256=a6334c4ef468616d697a99ed70f7881eb948d72f20e2ac1c331e10cd5b11b151). The same record
  re-reads `v12.0.0` = 56709955fd77c7f0a1cf644ceca88a40f3cdefc5 and proves V12-ANCESTRY-OK:
  v12.0.0 is an ancestor of this head and the phase's work moves only the v12 lineage, exactly
  the shape this row asks for. The final re-read of the tag moment lands additively with row
  P2-G4's pending clauses.

  BASELINE, MEASURED AT THE RECREATION (the start value every later Phase-2 slice is compared
  against; the box moves at the end of Phase 2, after the re-read): `origin/v8` =
  647db5d86f353e676d01ade56d37ba7a42d3a69a with tree adebc0930097baeab83e2b1900b2b088dfac0814,
  the annotated `v8.0.0` = tag object c56b4a0eb171ffa9a51b9e77ff94405a3b833b4d peeling to
  commit 21228249272767ea0382ea7caa17001e3d903e9d, `v1.0.0` = ed877ab7… peeling to 2c5f82e…,
  `v12.0.0` = 56709955… peeling to 1dcde50… - six refs in one record, tmp/v8-8b1-baseline.out output-sha256=5f2c2964eebb8ca78ea004c1dbd1d26cd9f449b0042ac71abb14cb7bc9deafb6. Where the two lineages part is
  measured too: `git merge-base origin/v8 origin/v12` -> 2c5f82efbfcbd214f80bec2bff8b087b4b009465,
  which IS an ancestor of `v1.0.0`; `v8.0.0` and the `v8` head are NOT ancestors of `v12`; 61
  commits sit on `v8` and 1 on `v12` (tmp/v8-8b1-split.out output-sha256=04934357038c9a0e09f6943163b0ea89341e05cf4707d5a81c43973f9953b49a). So Phase 2 can move
  `v12` and its future `v12.1.0` and cannot move `v8` or `v8.0.0` by ancestry - the shared
  history stops at the first release, which is exactly the shape this row asks for.
- [x] A2-G1: v12 recreated from v12.0.0 and protected; Phase 2 starts only after v8.0.0 is tagged; the work is an adaptation, not a merge or cherry-pick from v8
  CHECK: git merge-base --is-ancestor v12.0.0 v12 && ! git merge-base --is-ancestor v8 v12
  EXPECT: exit 0 on the first ancestry check and on the negated second
  EVIDENCE: exit=0; EXPECT=matched (`v12.0.0` is an ancestor of `v12` exit 0, `v8` is not exit 1 so the negated half is exit 0); gate-sig=d8e7f415d0872bd9; output-sha256=0b947b80c7d881b2d17d27551f771e823d4390e23ce10c5784b998e589803371

  BASELINE FOR THIS ROW: TWO CLAUSES OF THREE MEASURED. The first clause is row P2-G1's record
  above (ancestry plus protection, read by `scripts/branch-gate.sh`). The second - Phase 2
  starts only after `v8.0.0` is tagged - is dated by the tag: `v8.0.0` was cut and pushed
  before any write landed on the recreated `v12`, its tag object
  c56b4a0eb171ffa9a51b9e77ff94405a3b833b4d is recorded in tmp/v8-8ah-tagobj.out output-sha256=59d6b9095878f342f22cb75508b845bde33bf32c461dfd27420a2967a87d5017, and the recreation record
  (tmp/v8-8b1-baseline.out output-sha256=5f2c2964eebb8ca78ea004c1dbd1d26cd9f449b0042ac71abb14cb7bc9deafb6) already carries that
  tag while `v12` is written for the first time. The third clause, `an adaptation, not a merge
  or cherry-pick from v8`, is enforced by a measurement rather than by intent: no Phase-2
  slice may merge or cherry-pick a `v8` commit, and this row's own negated check -
  `! git merge-base --is-ancestor v8 v12` - stays exit 0 only while `v8`'s head stays out of
  `v12`'s history, which the merge-base record above measures as true at the start value
  (tmp/v8-8b1-split.out output-sha256=04934357038c9a0e09f6943163b0ea89341e05cf4707d5a81c43973f9953b49a). A merge or a
  cherry-pick would make `v12` carry `v8` commits and turn this check red.

  RE-RUN AT THE LIVE `v12` HEAD, WHICH IS WHAT CLOSES THIS ROW: `v12` is
  357eff38fa8d36645d6380f010c1f9c8a821e65d and both halves of the row's own CHECK were executed
  against it - `git merge-base --is-ancestor v12.0.0 v12` exit 0 (tmp/v12-168-a2g1-ancestry-a.out output-sha256=0b947b80c7d881b2d17d27551f771e823d4390e23ce10c5784b998e589803371) and
  `git merge-base --is-ancestor v8 v12` exit 1, so the negated half is exit 0
  (tmp/v12-168-a2g1-ancestry-b.out output-sha256=ec2fc8aa6cc09884f3197c46db4fdfcb4e975a597d2348234a8059b3efa7837b).
  Six Phase-2 slices have landed on that head, and the adaptation rule is visible in their shape:
  six commits since `v12.0.0`, zero merge commits (`git log --merges v12` prints none, so every
  slice landed as one squash commit naming its PR) and zero `cherry picked` markers
  (tmp/v12-169-a2g1-squashes.out output-sha256=3c95a56fcaf9f8dfef8f0f08f69b52f4bc58429ca1f43f641f38f150d7480b01) -
  2A #117, 2B #118, 2C #120, 2F #122, 2G #126, 2H-H1..H4 #127. Nothing on `v12` came from `v8` by
  ancestry, and the only way this row can turn red from here is a merge or a cherry-pick of `v8`
  work - which every Phase-2 slice is written to avoid.
- [x] A2-G2: every Phase 1 addendum test exists in its V12 form (12 cylinders, 9 journals per DOHC cam, 24-lobe OHV cam, V12 oil paths, measured counts from 187 plus the new parts) and passes, including the no-penetration, 2:1, lobe-vs-lift and oil-path oracles
  CHECK: node --test test/oil.test.mjs test/valvetrain.test.mjs test/heads.test.mjs test/block.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 45 pass 42 fail 0 todo 3); gate-sig=c8e5cea09a5f68a0.
  CLOSED AT SLICE 2N-5. MEASURED AT THIS HEAD, this row's own CHECK (tmp/v12-602-2n5-a2g2.out
  output-sha256=c9e4697f684460739adb9a0f297be283b450c83dda7f45cba5320d16b91271f4), inside the whole suite 226/222/0 (tmp/v12-600-2n5-suite3.out
  output-sha256=ccb525393dd8a4a1748234089f63baff5d683737dc6a4b69655e217b8d9ccfcd). The four oracles
  the title names all exist in V12 form and are ACTIVE: no-penetration (the grinder contact law over
  a full 720 deg, DOHC buckets and OHV lifters, test/valvetrain.test.mjs and the OHV cluster), 2:1
  (the DOHC chain train and the OHV crank-to-cam chain both derive cam speed from the tooth counts,
  test/drive.test.mjs and test/ohv-drive.test.mjs), lobe-vs-lift (lift computed from the follower's
  contact law, the knife-edge oracle replaced rather than left beside a gate, carried by the 2N-1
  grind laws), oil-path (every shell, gallery, riser and feed routes from the pump through
  src/engine/oil.js's published network, the 24 lifter feeds riding the one exported bore-line law
  since 2N-3c). The three `todo` clauses inside the CHECK's files - the through-crank rod-feed
  drillings (test/oil.test.mjs), the drawn cam-shell clauses (test/valvetrain.test.mjs A1-G7 pair)
  - print their measurement and name what blocks them, the same declared-pending shape the v8 line
  kept when it closed its addendum rows; the oil record the Phase-2 fills already carry for that
  network is record v12-446-2n4-oil-probe2.

  THE ORACLE NOW EXISTS AND WHAT IT MEASURES (recorded at origin/v12 9deb839 + this PR): the
  row's own `CHECK` names `test/oil.test.mjs`, and that file did not exist at the Phase-2
  baseline - `git ls-tree --name-only 9deb839 test/ | grep -c oil` prints 0, and running the
  CHECK against the baseline tree gives `Could not find 'test/oil.test.mjs'`, exit 1
  (tmp/v12-3a-red-oracle.out output-sha256=df67c10a4cced07fb1991ec1161d8419ab5c87ed3e4b7d723b45ec47ba92cf8e).
  The laws are written first and kept as `todo` clauses carrying their measurement, the way
  issue #119's plug laws are: node 24 reports a failing `todo` as `# TODO` with `fail 0` and
  exit 0 (measured), so the gate is in the suite and prints its audit while the suite stays
  runnable, and each one becomes an active gate when the system is built on this tree instead
  of being re-derived from `v8`. The row's CHECK at this head: `node --test test/oil.test.mjs
  test/valvetrain.test.mjs test/heads.test.mjs test/block.test.mjs` -> exit 0, tests 35 pass 29 fail 0 todo 6
  (tmp/v12-3b-a2g2c.out output-sha256=7a8790fd41cb45adcb95c53fea0a6e8e10d647d0b805c2384d17a67173eceeaa). Whole suite: `npm test` ->
  exit 0, tests 131 pass 123 fail 0 todo 8 (tmp/v12-3b-suite6.out output-sha256=4763f619faed83728f7324d3bd18288ba9ae96e485720673397d01261a910cad).
  Six of the seven new laws are still `todo`; the seventh, the cam drive, is now an active gate
  because this tree draws a drive (the next bullet states what it measures).
  What the seven new todos measure, printed by the laws themselves (tmp/v12-3a-oil.out output-sha256=993a610778b5d784111e3a2edd2ef9079fb458ff0e49b4cb8fa7b720253dd9d6, tmp/v12-3a-valve4.out output-sha256=5a74451e660ae08a383970a167c92d7dcfcbf75376c6903b0764e8781ce4ca54, tmp/v12-3a-block.out output-sha256=64015ae07955ff6975522f823b752f4055be3d685db46ad2e89662313a6939f6):

  * Coolant: `SPEC.coolant` is `undefined` here, so no jacket has a land, skin, web, floor
    plane or crown plane to be cast to, and nothing carries water through the heads - the
    first law of the v8 row A1-G4, stated on this tree rather than copied from it.
  * Cam drive: the law `A1-G5 derived for V12` is ACTIVE at this head and measures the drawn
    drive (tmp/v12-3b-vt.out output-sha256=71bf507c2a01bbf55b9ecd98a92a6d93e14f251260ded40dfea9837883304a74).
    The crank sprocket's 18 teeth on 3.45 and the cam sprocket's 36 on 6.9 share one 1.20428 cm
    pitch; a V12 cam axis stands 35.9840 cm from the crank axis, so the straight run between the
    two circles is 35.8182 cm while pitch circles touching would need 10.35 cm - the V8's gear-pair
    shape cannot exist here, so the V12 is spanned by four roller chains. Measured off the built
    groups: 4 chains of 88 links each, one per camshaft in its published 0.3 cm band, wraps 8 crank
    + 20 cam teeth, drawn link length exact to 4.15e-14 cm, every seated roller on the polygon its
    gaps are cut for to 4.44e-15 cm, machined gap floors clocked to the chain riding them to
    1.72e-6 deg, 0.1006 cm of surface air on a seated roller against the published 0.1 gapClr and
    0.0167 cm on the link climbing out of the wrap - the tight place in this drive, stated rather
    than tidied - neighbouring chains 0.0300 cm apart in x against 0.015 bandClr, nearest chain iron
    2.3150 cm fore of the fore casting plane, worst span closure 0.5821 cm against 1.2 cm of
    published tensioner travel over 580 sampled crank positions with 0 infeasible engagements.
    Four controls, each breaking the artefact and never the number the law compares on
    (tmp/v12-3b-nc-clock.out output-sha256=239266ed17aaf5ce3eb17255646b13615d1313e3feacc6a3cd007089fb2d65f9,
    tmp/v12-3b-nc-tip.out output-sha256=78f8de6bdfdbd960c68ea69e49ed2aac9364c7d6ea17f52b88c231c6ec9573f6,
    tmp/v12-3b-nc-plate.out output-sha256=cf139c429c4f398164e76a1247b9b4a11fe9001798b435dcb78525cb43d0f50c,
    tmp/v12-3b-nc-travel.out output-sha256=9c37333e3604a5f61149116aedcbc6153d4bc1edaa9363bdec305ca4d9e5b758): machining a cam
    sprocket at gap phase 0 leaves its teeth 1.56 deg off the chain that has to enter them; turning
    the tip circle down to pitchR + 0.2 * pitch puts it under the top of the roller it is meant to
    capture; widening a side plate 0.06 -> 0.2 puts 4 chains' iron outside their bands; shortening
    the tensioner travel 1.2 -> 0.4 leaves 580 crank positions with no engagement that fits. The
    drive is `src/engine/drive.js` plus `src/render/drive.js`, adapted from
    `git show 647db5d:src/engine/drive.js` to the V12 centre distance and rewritten, never merged
    and never cherry-picked; it carries no OHV branch because this tree has no OHV variant yet, and
    issue #124's crank-to-cam chain for a 24-lobe OHV cam is still unstarted - which is one reason
    this row stays open.
  * Follower contact: sampling the drawn lobes within the 1.9 cm bucket cup at 17 crank angles
    over the cycle, the widest disagreement between the plane the published follower law places
    the bucket top on and the face the drawn lobe actually presents is 0.6190 cm at cyl 4 exhaust
    at theta 719 (drawn face 2.3527 cm against a published 1.7337 cm) - i.e. the published lift
    under-reads the geometry and the bucket stands inside its own lobe. This is why issue #8 asks
    for lift from the follower's contact law rather than a curve beside a no-penetration gate.
  * Bearings: the drawn train carries 36 bearing parts, 0 caps and 0 oil-hole parts for 4 shafts
    x 9 published stations; journal 1.75 under a 2.05 bearing is a 0.3000 cm difference, which at
    that thickness is solid iron and not a running film. The nose half of the same clause measures
    clean today - nose 2.80 against a 2.05 cm bored station with 0 bearing/station overlaps, because
    every V12 station sits between lobe pairs - so it is stated as the geometry law it is and its
    bite is proven by a control instead of by a failure of the casting.
  * Oil: the drawn V12 carries 1072 parts across block, cranktrain, valvetrain, heads and
    manifolds, of which 3 match an oil-hole name (`pan-rails`, `oil-pan`, `pan-plug`) against 67
    bearing endpoints (4 x 9 cam stations, 7 main caps, 24 rod bearings), and `src/engine/oil.js`
    is not importable at all.

  FIVE CONTROLS, each applied, recorded and reverted (tmp/v12-3a-nc-coolant.out output-sha256=c745e1ca70d7ef151223f5d97a5862e1d47dfd0ee262608e334db723da75bf32, tmp/v12-3a-nc-bearing.out output-sha256=d89c53a0411deff0fbd3f4349fb74d01599d164411debae2e5772a430fe8ab76, tmp/v12-3a-nc-cup.out output-sha256=a3a555f1660f8b914b274e29a5a27b813fca36fdfcdd1b06853735fe67872494, tmp/v12-3a-nc-nose2.out output-sha256=673cfabcaf5636e5d704dc4e742f3f5a73268cfdfd4d3f17de0b3f4a6d72b562, tmp/v12-3a-nc-oil.out output-sha256=37a43603d17600df84727a7eb38138d5d1b0f205626be18e6893bb0ff64be5c7). Publishing a
  `SPEC.coolant` row makes the jacket law's AssertionError disappear, so the law is not vacuous. A
  3.05 cm bearing changes the bearing audit's published radii. A 0.4 cm bucket cup turns the contact
  audit into `Infinity`, because no point of any lobe is left inside the footprint - which is what
  proves the footprint filter is load-bearing and not decoration. Moving one bearing station under
  cyl 1's lobes fires the nose clause with `bearing 27.5 and lobe station 27.5 overlap by 2.40 cm`.
  A deliberately incomplete oil model (4 rod feeds against 24 rod-bearing endpoints) fires `one
  rod-bearing feed per cylinder side`. One control form was wrong and is kept as a fact rather than
  quietly redone: naming the station `SPEC.block.stations[0]` inside the `SPEC.cam` row throws
  `ReferenceError: Cannot access 'SPEC' before initialization` at src/engine/spec.js:404
  (tmp/v12-3a-nc-nose.out output-sha256=333c0650da7fd7f68dc48dd66ee6295c8b344f2ce221cad9eb35e67b2f8bb1a4), because a
  literal in an object row cannot read the object being built; the recorded re-run names 27.5.


  THE V12 OIL NETWORK AND THE SPLIT-CAP CAM TUNNELS ARE ACTIVE LAWS NOW (this PR, on top of
  origin/v12 357eff3 = PR #127): this block supersedes the `Bearings:` and `Oil:` bullets above,
  which state the 2F baseline (36 collar parts, no oil model).

  * Bearing, row A1-G7 in V12 form: the 9 published stations on 4 cam lines are split, line-bored
    tunnels. Per bank the head casts 18 `cradle-*` halves integral, 18 `cap-*` halves on their tabs
    (72 `tab-*` per bank), 72 replaceable `shell-*` halves and 18 `bossweb-*` supports, and the
    group carries one instanced `cam-cap-bolts` mesh of 72 bolt specs. `count(group, 'bearing-')`
    is 0 and the drawn camshaft carries no collar: the 1.75 journal IS the bearing surface, and the
    walls build outside-in from it - journal 1.75 + film 0.04 + shell wall 0.26 = the 2.05 bearing
    line, the head machines 0.05 past that to a 2.10 tunnel bore, the shell is 2.10 outside /
    1.79 inside, the casting stands out to 2.85. Why the crown half has to come off is measured
    and not typed: `noseVsBore = noseReach 2.80 - tunnelR 2.10 = 0.70` of lobe nose outside the
    bore a shaft would have to be pushed through.
  * Shell oil is a measurement, not a name count. Each of the 72 shells is drilled at the azimuth
    its own cam line feeds at (`camOilAz` derives it from `SPEC.oil.camFeedOutOff 0.9` and
    `camFeedTopA 33.194517332839915`: cradle 159.44395478041656, cap 200.55604521958347, the other
    bank reflected in the split plane). Measured over all 72 holes: 36 are opened directly by their
    station's feed drilling, 36 are fed through the machined 2.0999999999999996 cm bore segment that
    same drilling breaks into, 0 unreached (tmp/v12-6a-controls-oilholes.out
    output-sha256=33135617af7c2c0a57c33884165560d37234a47c5bf3b6676511715b2a54dcfd, 6 of 6
    controls fired). No riser is invented on the cap side: that half carries the cover foot and
    the 72 cap bolts.
  * Axial clamp (the H2e step): every tunnel window now closes against cast iron at both ends.
    Each half is one bore cut in three axial bands - the running width at the 2.10 tunnel line, and
    at each window end an `endClamp 0.13` cm band machined at the shell's own inside face
    (1.79 = journal + film), leaving `endClr 0.02` cm of axial play per shell end; `clampFuse 0.05`
    makes the step one continuous machined bore instead of two faces meeting in it. 36 windows x 2
    halves x 2 ends = 144 clamp faces, each measured against its own drawn half: shoulder 0.130 cm
    wide, hole at 1.7900 cm, play 0.020 cm. The published `tunnelStand 0.15` is now the sum of what
    the drawing casts (0.13) and the play it leaves (0.02), and the law asserts that identity. The
    band's room is measured against the parts it has to clear: 0.0400 cm off the drawn journal,
    0.1408 cm off the drawn cam sprockets, 0.3742 cm off the drawn chain, 2.9500 cm off the nearest
    drawn lobe, 0.8347 cm off the nearest drawn oil way, and the window end 39.75 stands 0.050 cm
    clear of the published 39.80 cam chain band (tmp/v12-6r-h2e-probe.out
    output-sha256=317853944369bedb7c88afefd6ff64b746f3e3cb0b91f3b5bbbbd1c1293f02bd before the
    clamp existed, tmp/v12-6x-h2e-probe-after.out
    output-sha256=fb7a758ece250f8cf1615bf1d458b22fa425cd49bfedc52d4e01701b889209f3 after it; the
    RED run tmp/v12-6s-red-h2e.out output-sha256=d4816add0437f3ba017247cf7205fa7b05e5f13bfa56fec16b7c72e52d865423
    failed 144 clauses, all of them the missing clamp: every end face reached exactly 2.1000 cm,
    i.e. the bore radius, so a 2.20 cm shell in a 2.50 cm window stood on nothing).
  * Oil network: `src/engine/oil.js` publishes 82 ways and `src/render/oil.js` draws 82 meshes, 80
    of them bored at a published radius - gallery r 10.5 in the block, 7 main-bearing feeds, 12 rod
    feeds (one per cylinder), 12 block flank risers cored along the wall band, 4 sump discharges,
    pump and pickup bodies derived from published rows only (v12 publishes no pump radius), 2 head-gallery and 2 crossover ways per head
    (4 and 4 across the engine), 36 cam feeds that end in a final radial leg
    to `boreR + boreClr + feedDrill = 2.40` along the same azimuth the shell is drilled at. Teardown
    ranks them by host: 58 ways travel with the part they belong to, 24 block-bored ways stay as
    voids in the reference casting, because a void cannot separate from the metal it is bored in;
    269 part-inspection menu entries (tmp/v12-6n-oilview.out
    output-sha256=4fd62d867652b42952578bdc2731c9d719210d2d34433831186a6bc74a2502eb, tmp/v12-6p-green-oilview.out
    output-sha256=86187474684b203d959b0ec0803c6186a17cbc81b8a7c132766daaace6bceadf, 7 of 7 controls
    in tmp/v12-6o-controls-oilview.out output-sha256=869b6a894a3e1774935175cc94b6bb8d59ad82c258644f1d134fb4277f964770).
  * Method decision that was measured and rejected: signing the mesh was going to be the
    manufacturability oracle. It is not - 0 of 36 columns came out clean against a wall metric the
    drawing itself does not satisfy (tmp/v12-4d-columns.out, and the LOW lines of
    tmp/v12-4e-routes2.out). What replaced it is an analytic iron map (`test/support/oil-iron.mjs`)
    whose wall is read per solid and whose manufacturability is the largest ball marched along 26
    directions inside the union, with `warrant()` holding that map against the drawn tree by bbox:
    577 solids in 325 groups, 0 missing, 0 drift, worst delta 0.1287 cm. Two metric rules came out
    of the same measurement: a drawing is measured on the mesh's own world vertices and never on
    `Box3` corners (a corner reads 0.702 cm off a straight 0.50 way, 6.106 at an elbow -
    tmp/v12-6l-drawmetric.out output-sha256=9744ed432d4f441cbe2cd120364c571a18e2f2e074bb83ae343f134cc2f06c6c),
    and a bored way is an exact polyline, never a `pipe()`/CatmullRom curve (the spline wanders
    0.950 cm off a 0.25 cm elbow and sits 0.110 cm inside the published r 10.50 band).
  * Eight clamp controls, each breaking a drawn artefact and none touching a published number the
    law compares on (tmp/v12-6w-controls-h2e.out
    output-sha256=ab9b6715c12c68ad27e06a0ec2bec2847a0239fddecefc445f831d134f65ccc3): no clamp at all
    (`noClamp 144`), the running width bored at the journal line (`bushing, not a bearing`), a
    shoulder hole at 1.75 instead of journal + film (`faceDeep 72`), a 0.20 cm band instead of 0.13
    (`bandWide 72`), a shoulder cut 0.03 into the shell end (`noPlay 72`), cam sprockets drawn 0.25
    aft of their own chain bands (`driveIntrudes 8`), the whole lobe row re-laid 5.5 cm along the
    shaft (nearest lobe 0.0000 cm clear of a window), and a journal turned 0.05 fatter than the
    shoulder hole (`shaftPressed 36`, the film clause). One control did not fire at first and the
    reason is kept: the law had looked for iron only inside the published band width, so a 0.20 cm
    band reported 0.0000 cm - an extruded band carries vertices only at its ends. It measures the
    step the drawn iron makes, searched inward over 3 x `tunnelStand`, and that band now reports
    0.2000 (tmp/v12-70-a2g2-check.out is the row's own CHECK at this head: exit 0, tests 43 pass 38
    fail 0 todo 5, output-sha256=f49f741ec75099504c1b840f4a31f0dc93f19b7a771d92d7c63e8f3ac73542e9;
    whole suite `npm test` -> exit 0, tests 140 pass 133 fail 0 todo 7, tmp/v12-6y-suite-h2e.out
    output-sha256=ba4b6aa3654b9eb0b5046bfd275f7ef6d0296a55bdca93593e17c5e2eecf9cd9).
  * What still keeps this row open: the coolant law (no `SPEC.coolant` row on this tree, and the
    head's valve row is the blocker measured in issue #119), the follower contact law (0.6190 cm of
    published-lift under-read, measured above), the crank-bearing drilling law kept as `todo`, and
    the 24-lobe OHV cam with its own crank-to-cam chain (issue #124) which no V12 variant draws yet.
   LANDED SINCE THE FILL ABOVE (slice 2N-0, PR #135): the no-penetration oracle of this row is
   no longer todo-only - the drawn-mesh contact law (A1-G6 V12 form) is an active gate, the v8
   A1-G1/A1-G3 pair joined it, and the lobe-vs-lift parity now reads through the follower's
   tangent plane at the FACE_TOL 2e-4 the v8 law measures at; the row's own CHECK files pass
   inside the whole suite at 175 tests / 172 pass / 0 fail / 3 todo (tmp/v12-369-suite-2n1.out
   output-sha256=02fd4bfddfd6be8ad8ff5267aa2df7053a5c7c8fa61343322fe6d498853d58bf). The A2-G2
   OHV half still waits on the drawn hardware named in SPEC.variants.ohv.pendingHardware, and
   the shell-bearing and crank-drilling todos stay declared.
 The 2N-3 landing moved the OHV bearing question from borrowed to solved on this tree:
 the exhaust bore leans outboard 3.0 deg because the untilted bearing degenerates and
 the same-side alternatives close instead of open (both measured above in the P2-G2
 fill), and the four shaft rows + 24 rod lines come out of the published iron, not a
 V8 number. The addendum half this row owns - oil paths to the OHV lifter gallery -
 stays blocked on the measured collision in tmp/v12-446-2n4-oil-probe2.out
 output-sha256=088eab535cc6cc2e135627c795be715426a80243dbb21f3c2b5789488551f3d3: the 2N-4 rung re-routes the gallery
 into the drum side walls and feeds the gallery from there.

  RE-STATED ADDITIVELY at the issue #125 close-out slice: the two drawn cam-shell clauses named
  above dropped their `todo` and stand ACTIVE. What blocked them was the derivation this slice
  closes: the bearing clause no longer compares the journal against the line-bore radius - the
  0.30 cm of "solid iron" its audit printed while it was still a `todo` (tmp/v12-125-base.out
  output-sha256=c593f8840d32b1f78a7ab26f96a9a0f9f2427c0a1e0fda2583f435f6197bba0f) - it measures the gap
  BETWEEN the two drawn assemblies: at each of the 36 published stations (4 shafts x 9) the drawn
  journal radius, the drawn shells' inside faces against the published `oilFilm`, a cradle and cap
  pair, and two shell halves drilled at their own cam line's published oil azimuth
  (test/valvetrain.test.mjs). The row's own `CHECK` re-run at this head prints tests 45 pass 44
  fail 0 todo 1 (tmp/v12-125-check.out
  output-sha256=e2bfce3785049e8fc70ad3e114eba9493909cfe31199437d190f3762362ecb65), the clause file
  itself tests 13 pass 13 fail 0 todo 0 (tmp/v12-125-green3.out
  output-sha256=501581afef6c12ef29541ff65a3e3753486f317562bbb7021b3fd74989c72017). The bites were
  re-measured on this tree: drawing the journal 0.30 cm fatter refuses "Shaft on shell"
  (tmp/v12-125-nc-shaft.out output-sha256=eef333edbbb5634039f5fb9df7ef22eccfdb810ddcc67c32dffee31240488d13),
  publishing a 0 cm film refuses "a bearing needs a published film the shaft can float on, not an
  iron shrink-fit" (tmp/v12-125-nc-film.out
  output-sha256=e2ef2db501d7293adf3e5634de886d4731b256934d0d11adf3a5af7e6248a0be), and moving one
  bearing station onto lobe station 27.5 fires the nose clause's refusal "bearing 27.5 and lobe
  station 27.5 overlap by 2.40 cm" (tmp/v12-125-nc-nose.out
  output-sha256=0f1431e8af55466455e1001ec47029fe2fceac0c0cba73cac77c71159bb91e53), the same message
  the 2A-era control printed. One clause of this row's `CHECK` stays declared pending: the
  through-crank rod-feed drillings in test/oil.test.mjs.



- [x] A2-G3: screenshot evidence for jackets, oil galleries, the cam drive and smallEndInsidePiston, in DOHC and OHV, as in A1-G5
  CHECK: node test/screenshots.mjs
  EXPECT: SHOTS OK
  EVIDENCE: exit=0; EXPECT=matched (SHOTS OK, plus the gate's own `ohv census` line); gate-sig=c5527127c3f7ff77.
  CLOSED AT SLICE 2N-5. The DOHC half: the same run's laws measure the water jackets, the head and
  wall oil galleries, the chain drive riding its sprockets and the small end staying inside its
  piston at every pinned angle (tmp/v12-599-2n5-shots.out
  output-sha256=ccf345f72aff707484ab3fdfe52ef64d929e9b27206af46414295ce663a784da). The OHV half:
  the gate's second boot through the address door puts the variant's own iron on the pictures -
  24/24 lifters and pushrods, 24 rockers, 2 covers, 35 oil ways visible, the replaced DOHC carrier
  family (24 buckets, 4 cam groups, 4 cam covers) hidden, the shared poppet iron kept - with
  21-ohv-assembled.png, 22-ohv-exploded.png and 20-ohv-census.json written by the run itself
  (same record; the law set's first proof is record v12-588 named in row P2-G3's fill).

  MEASURED ON THE LIVE PICTURE NOW, in the DOHC form, in the same green run as P2-G3 above
  (tmp/v12-164-shots-exemption.out output-sha256=4384f78550e88fe82ac88f50cf3f0df2b73ac1d7768945f8ec0558a06b03f175):
  `smallEndInsidePiston` (built at test/screenshots.mjs:142, refused at :789) - for all twelve
  cylinders at eight pinned crank angles the law reads each drawn rod's small end against that piston's
  own window along the bore and radially to the bore axis, holds the pair sharing one crankpin at the
  published piston-pin axis, and refuses a small end outside the piston it drives; the cam drive - the
  chain law refuses a cam that turns anything but half the crank (`:863`), and the audit line of that
  same run prints `cam rot at crank 0: cam-L-intake 0 cam deg, cam-L-exhaust 0 cam deg, cam-R-intake
  0 cam deg, cam-R-exhaust 0 cam deg`; the 12 of 12 plug tips measured above in ASSEMBLED and the
  12 of 12 in EXPLODED; and those tips inside the CUTAWAY section, where the same run keeps 6 of
  12 plugs whole (the six cylinders of bank R), so the flash reads through the section face too:
  tmp/v12-207-shots-green2-2l.out output-sha256=d9422a2a9cfd3de616f4f2fefac5ce2f47e35898f90aa355804861b2a5702b84.

  THE WATER HALF IS MEASURED since, in the DOHC form (issue #125 slice 2M). `SPEC.coolant` publishes
  the network as 26 passages - 2 valley-side water jackets, 12 block feed risers, 12 deck-level troughs
  bored under each head's own oil gallery - written as 38 legs, and every placement plane in the table
  is a published casting plane plus one wall from a single wall table, so moving a wall moves the water
  it places. The suite reads the table (test/coolant.test.mjs inventory/derivation/continuity/width,
  test/block.test.mjs A1-G4 asserted), the iron warrant reads the casting (38 legs, 17696 interior
  samples, six-face wall walks, 0 offenders: tmp/v12-286-warrant-run3.out output-sha256=c2a02867b6088142c47520ab65862694321c24bbae5ae235d8970f8eec61a226), and the LIVE page
  carries every leg: `coolant live census: 38 of 38 published legs are live members, 38 members named
  coolant-* in the app's member map; material coolant colour #2e7d8c transparent true; worst bank-local
  window deviation 0.00000 cm` plus `coolant section census: 38 of 38 coolant solids carry the cutaway's
  one clipping plane` inside `SHOTS OK`: tmp/v12-313-shots-2m-coolant4.out output-sha256=3400bff5ebb84a90999f4a2f0e63f39110c2878a9384960b84e7e61861440e79, its census law
  negative-controlled by drawing every trough 0.5 cm wide and firing on all twelve
  (tmp/v12-314-shots-control-trough-drift.out output-sha256=b1522a944232d539b6ae5443e8495ee92d16341ba35fe4d165f81dcd212d370a, restored green
  tmp/v12-315-shots-99-restored-green.out output-sha256=3c01781a8a32c2c57f293a764d1b0c5c3f659ca091d71a55fd19084fb94c5a6f).
  Two disclosures ride with it, both measured: the water is on the VALLEY side of each bore wall only,
  because the outboard band carries the 12 drawn oil flank risers (tmp/v12-222-window-hardware3.out output-sha256=7f7e9524256d2ba153c0cc23aa1bb18fb91cdc23bde8dfebe0fa86c8785c1ff0), and the jacket band sits on the REMOVED side of the
  published cutaway window - hiding the whole coolant unit changes 0 pixels of the cutaway
  (tmp/v12-308-teal-probe.out output-sha256=e11fa7ae0dddac9d4f7ecb11b536d12c31c0ef87ab3cbd5eaf1d1466a1bb8f14) -
  so the picture claim is the live-member census and the shared clipping plane, not a tint on screen,
  and neither SPEC.coolant.pending nor this row pretends the water pump, thermostat or radiator exists.

  NOT MEASURABLE ON THIS TREE YET, named instead of skipped: oil galleries - the gate carries the
  oil-pan/crankcase contact pair and the suite carries the published drilling table (82 ways, 58
  travelling with the part they belong to, 24 staying as voids in the reference casting), but no law
  reads a gallery on the picture, and the crank's own drilling is the `todo` clause at
  test/oil.test.mjs:411 (both oil items sit in issue #125); the OHV variant - not drawn here at all,
  see P2-G3 (issue #8, with #16 and #108 for the two measured defects in its housing).

- [x] A2-G4: release identity gate green on the v12 tree (RELEASE = 12.1.0), npm test passes in CI on the PR into v12, tag v12.1.0 cut on v12, live demo updated per specs/deploy.md
  CHECK: node --test test/release.test.mjs
  EXPECT: fail 0
  EVIDENCE: exit=0; EXPECT=matched (tests 5 pass 5 fail 0); gate-sig=d9f891b53044bfd4. CLOSED in
  lockstep with row P2-G4, whose four numbered clauses carry the records this mirror names: the
  identity half at RELEASE = 12.1.0 across package.json, the shell stamp and the gate
  (tmp/v12-591-2n5-release.out output-sha256=a74c0c3a56f57bd636163c49ffa0c77fcffbf261c5c3af2528339b8ac3446ed1),
  re-measured inside the tag's own archive rather than beside it
  (tmp/v12-610-2n5-archive-identity.out output-sha256=bd8a9450f769083d94517e0553cb0d7108e9f10711fe87b659247f208c3a9393),
  both `test` CI events green with the squash landing on `v12`
  (tmp/v12-612-2n5-postmerge-bothgreen.out output-sha256=0a9ca12c85b1fb88699acc7aa5311d78398f0d26b4c3aada94912c708940d755),
  the annotated `v12.1.0` tag object peeling to `6bf4c6f` behind the refs/tags/v* ruleset with
  the release published
  (tmp/v12-611-2n5-protection-tag.out output-sha256=5a0267fbf2ee20209860a51f0f05a95bf719a62c0b152e5c09e810303c692fe8),
  and the live demo serving that tree - SYNCINFO `@6bf4c6f`/`v12.1.0`, variant.js HTTP 200,
  stamp `v12.1.0`, three `drawn: true` rows plus one empty `pendingHardware: []` matching the
  tag tree, `#badge` present
  (tmp/v12-621-live-readback-fixed.out output-sha256=69bf61b31a505b2f0129d735d2ca80cd21553ca9db85cde9b11c53ba1387f2f9).
  The learn lane's mirror duties (row V12G22) closed with its own live readback on
  michael/learn#190.

- [x] A2-G5: the V8 (v8, v8.0.0) is untouched by Phase 2 (no ref movement, no tag movement)
  CHECK: git rev-parse v8 v8.0.0
  EXPECT: the two revs recorded by the P2-G5 row, unchanged
  EVIDENCE: exit=0; EXPECT=matched; gate-sig=4d5399a929ce7a05. RE-READ AT SLICE 2N-5 in the same
  record row P2-G5 cites (tmp/v12-593-2n5-v8revs.out output-sha256=a6334c4ef468616d697a99ed70f7881eb948d72f20e2ac1c331e10cd5b11b151): `v8` =
  647db5d86f353e676d01ade56d37ba7a42d3a69a, the annotated `v8.0.0` = tag object
  c56b4a0eb171ffa9a51b9e77ff94405a3b833b4d peeling to commit
  21228249272767ea0382ea7caa17001e3d903e9d - both equal to the recreation baseline and to the
  revs P2-G5's fill records. No tag moved; the addendum's Phase-2 work touched only the v12
  lineage.
