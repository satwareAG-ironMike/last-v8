// Cross-plane 90 degree DOHC V8 - single source of truth for every dimension.
// Units: centimetres. Angles: degrees.
//
// World frame:  X = crankshaft axis (engine front at +X), Y = transverse, Z = up.
// Polar angle `az` is measured in the YZ plane from +Z toward +Y:
//   polarDir(az) = (0, sin az, cos az)
// A crank throw at az = 0 points straight up, az = 90 points to +Y (engine right).
//
// Bank R (cylinders 2,4,6,8) leans to +Y: bore axis az = +45.
// Bank L (cylinders 1,3,5,7) leans to -Y: bore axis az = -45.  -> 90 degree V.
// "outboard" of a bank = away from the V: +90 polar for bank R, -90 for bank L.
// Bank-local coordinates used throughout: `along` up the bore axis, `out` outboard.

export const DEG = Math.PI / 180;

export const polarDir = (azDeg) => [0, Math.sin(azDeg * DEG), Math.cos(azDeg * DEG)];

export const BANKS = {
  R: { az: 45, outSign: +1, cyls: [2, 4, 6, 8] },
  L: { az: -45, outSign: -1, cyls: [1, 3, 5, 7] },
};

export const SPEC = {
  banks: BANKS,

  stroke: 8.0,

  crank: {
    radius: 4.0, // half stroke
    mainRadius: 2.7,
    pinRadius: 2.4,
    pinWidth: 5.8, // pin ends s +/- 2.9; runs through both web slabs
    webIn: 1.4, // web slab occupies s +/- (1.4..2.5); rod gap is s +/- 1.4
    webOut: 2.5,
    webThickness: 1.1,
    webHalfU: 2.6, // web half-width perpendicular to the throw direction
    counterRadius: 6.3,
    counterLobeHalfX: 1.45, // one counter lobe per throw, s +/- 1.45, touches both webs
    counterInnerR: 2.2,
    counterArcDeg: 150,
    noseRadius: 3.0,
    flangeRadius: 5.2,
    flywheel: { radius: 9.4, x0: -30.0, x1: -27.8, ringRadius: 9.95 },
    // 18-tooth drive sprocket at the nose; cam sprockets have exactly 2x the
    // teeth AND 2x the pitch radius -> the 2:1 half-speed law is machined, not
    // faked, and both sprockets share one chain pitch (2 pi pitchR / teeth).
    // Four lanes, one per DOHC cam chain, all inside x 28.6..29.8. The bore is
    // the turned-down nose spigot the four bored sprocket hubs press onto;
    // src/engine/drive.js derives the hub, tip and gap-floor radii from
    // pitchR/teeth plus the chain profile, and the hub must clear every gap.
    sprocket: { radius: 3.15, bore: 2.4, teeth: 18, pitchR: 3.45, toothH: 0.55, x0: 28.6, x1: 29.8 },
    // Absolute throw azimuth per station, front -> rear.
    // Four throws 90 deg apart in azimuth -> cross-plane ("Chinese arm") crank.
    pinAz: [315, 225, 45, 135],
    // rotation: az(throw) = pinAz - crankAngle  -> crank turns toward -Y at the top
    sense: -1,
  },

  // pinOffCm: each crank pin carries two rods, one per bank, stood off from the pin
  // centre by this. src/render/cranktrain.js places every rod eye at station +/- this
  // and test/oil.test.mjs measures the drawn eye's own bbox centre against it, so the
  // number is read off the tree rather than typed beside it (slice 8Q-b, issue #8;
  // tmp/v8-8qb-red.out: cyl 1 (L bank) at station 16.5 measures x 15.8000).
  //
  // length is the crank pin to piston pin distance IN THE THROW'S OWN PLANE: it is what
  // pistonAlong() moves the piston on, and crankPinPoint()/pistonPinPoint() stand exactly
  // this far apart. spanCm is the line one rod is DRAWN on - from its own big end centre,
  // which stands at station +/- pinOffCm on the shared pin, to the piston pin it shares, which
  // stands at the station: the hypot of those two legs, 14.5169 cm, leaning asin(pinOffCm /
  // spanCm) = 2.7639 deg off the bore axis (issue #90; tmp/v8-90-measure.out). Deriving it here
  // means a rod's length cannot be re-published without its drawn skew moving with it.
  rod: {
    length: 14.5, bigEndRadius: 3.1, capRadius: 3.1, smallEndRadius: 1.7, beamWidth: 2.4, pinOffCm: 0.7,
    get spanCm() { return Math.hypot(this.length, this.pinOffCm); },
  },

  // Skirt must clear the counterweight tips: at BDC the pin sits 10.5 up the
  // bore, the skirt bottom 10.5 - skirtLength = 6.5 > counterRadius + 0.15.
  piston: { radius: 4.95, compressionHeight: 3.9, crownThickness: 1.6, skirtLength: 4.0 },

  block: {
    deckA: 24.1, // crank centreline -> deck face, up the bore axis
    boreStartA: 5.5, // bottom of the bore tunnel
    boreRadius: 5.1,
    boreShellRadius: 5.3,
    // the press-fit interference a cylinder liner slips into the bore wall columns
    // with: the liner's OD is the bore shell plus this (row A1-G6 slice 8E gates the
    // water jacket's cast land off this number, so it is published once here)
    linerWallCm: 0.15,
    stations: [16.5, 5.5, -5.5, -16.5], // front -> rear
    pitch: 11.0,
    crankcaseRadius: 9.4,
    caseOuterRadius: 11.6, // casting OD around the crankcase
    deckHalfWidth: 7.0,
    boreWallHalf: 5.35, // half width of the bore tunnel opening in the slab profile
    deckCornerR: 1.6, // deck corner radius (head bolt bosses)
    mainBossR: 4.6, // fore main bearing hole (nose journal passes it)
    aftMainBossR: 5.7, // aft main bearing hole (flywheel flange passes it)
    counterBayHalfX: 22.0, // all crank counterweights stay inside |x| < this, r <= counterRadius
    slabFront: 4.5, // accessory-drive slab, +X of the first station
    slabRear: 4.5, // rear main / bell housing slab, -X of the last station (symmetric)

    // ---- the two faces the test stand is allowed to bolt onto ----
    // panFlangeZ: top plane of the cast pan rails; panRailZ: their bottom face,
    // which is also the oil-pan's top face - the only flat plane under the block.
    panFlangeZ: -11.15,
    panRailZ: -11.6,
    panInset: 0.25, // the pan wall stands this far inboard of the pan-rail edge
    // A1-G7 / issue #16: the OHV variant casts its pan rails on its own skirt, at
    // its own depth under its own drum. A sump therefore hangs a DEPTH below the
    // rail plane it is cast on - never at an absolute z - or the two builds would
    // share a plane neither of them has.
    oilPanDepthCm: 3.0, // rail plane down to the pan's bottom face
    oilPanPlugDropCm: 0.45, // pan bottom down to the drain plug's lowest face
  },

  head: {
    deckA: 24.1,
    seatA: 24.1, // valve seat face is the deck plane
    // Inboard(-) / outboard(+) of the bore axis. Issue #11 measured what 2.2 did:
    // the two seat inserts of one cylinder stood 0.0324 cm apart on the cylinder
    // axis and the two machined spring floors 0.0376 cm apart, so no spark plug
    // could stand there (0.0340 cm of air on the axis at the chamber roof, cyl 3;
    // 0.0045 cm at cyl 4). 2.85 with the 4.4/4.0 discs below opens the channel
    // that test/heads.test.mjs now gates; the outboard limit is the bore tunnel
    // (reach = seatOffset + headDia/2 x cos 15 must stay under block.boreRadius).
    seatOffset: 2.85,
    valveAngle: 15, // valve axis tilt away from the bore axis, toward its cam
    stemToTip: 8.4, // seat -> valve tip along the axis, zero lift
    stemRadius: 0.34,
    // Re-proportioned with seatOffset above: 5.4/4.8 discs are what crowded the
    // cylinder axis. 4.4/4.0 keeps the intake disc edge 0.125 cm inside the
    // 5.1 bore tunnel at the seat plane (test/heads.test.mjs measures the reach).
    headDia: { intake: 4.4, exhaust: 4.0 },
    headThickness: 0.7,
    guideLength: 3.0,
    bucketRadius: 1.9,
    bucketHeight: 1.6,
    shim: 0.3,
    camBaseRadius: 2.0, // ground base circle a flat follower can be cut against:
    // the machined outline stays convex only while camBaseRadius + maxLift stays
    // above 2 p maxLift / halfCamRad^2. 1.6 failed it outright - the lobe reached
    // 0.5005 cm past every bucket face it drove (#8 item 3) - and 1.9 could not
    // hold the disc edge 0.20 cm clear of the crown at the events below
    // (measured 0.1982 cm there against 0.2093 cm at 2.0 - both figures belong to
    // the 2.2 seatOffset / 5.4-4.8 disc valve row and are history from row
    // P1-G13 on, which re-proportioned that row; the live figure is the one
    // test/heads.test.mjs prints and scripts/valve-train-audit.mjs --check publishes,
    // and test/release.test.mjs refuses a drift between the two (issue #57). The floor is enforced
    // by test/heads.test.mjs, the numbers generated by scripts/valve-train-audit.mjs).
    camJournalRadius: 1.75,
    camLobeWidth: 2.6, // extruded lobe thickness along the cam axis
    coverExtra: 3.4, // cam cover stand-off above the cam axis
    deckBoltRadius: 0.85,
    retainerGap: 0.4, // retainer thickness; spring top seat at stemToTip - retainerGap
    retainerRadius: 0.75,
    // the retainer's spring-side lip: its underside carries the coil ends, so the
    // disc is turned wider on that face than the pad face a rocker presses on
    // (test/ohv-valve.test.mjs measures both faces off the drawn metal)
    retainerFlare: 1.12,
    shimRadius: 1.75, // adjusting shim under the bucket
    bucketFlangeRadius: 2.15, // guide lip on the bucket skirt

    // ---- head casting topology (pinned by test/heads.test.mjs) ----
    gasketT: 0.15, // compressed head gasket between block deck and head face
    gasketId: 5.5, // gasket bore: outboard of the 5.3 bore shell, inboard of
    gasketOd: 7.0, // the deck rails the clamping load rides on
    railTopA: 27.0, // machined deck-rail top plane the head bolts stand on
    boltOut: 6.3, // bolt row |out|: mid of the gasket band 5.5..7.0
    boltXOff: 2.9, // bolt x offset from each cylinder station
    guideBoreR: 0.48, // valve-guide bore over the 0.34 stem
    floorT: 0.6, // spring-seat floor thickness; its top plane = guideLength
    bucketBoreR: 2.25, // bucket/guide bore: 0.10 over the 2.15 bucket flange,
    // 0.68 over the 1.57 spring coil OD - the spring rides inside this bore
    coverPlate: 0.7, // cam-cover plate thickness; ceiling = top - coverPlate
    // The two centre webs between the cylinder stations: their inboard and
    // outboard faces. The DOHC header bolts to the outboard stay face; the OHV
    // variant's exhaust leaves THROUGH these webs (SPEC.variants.ohv.exhaust),
    // so the plane the runner exits at is published here rather than typed in
    // two renderers.
    webOut0: 6.45, // inboard face of the centre webs
    webOut1: 7.95, // outboard face of the centre webs
    // The fore/aft faces of the casting. The OHV rocker cover bolts onto the crown these walls
    // are machined to, so the plane they stand behind is published here rather than typed in a
    // renderer (SPEC.variants.ohv.cover, src/engine/layout.js ohvCoverLayout).
    edgeX: 28.55, // inboard of the cam sprocket band at SPEC.crank.sprocket.x0 28.6
    // How far inboard of the block deck end (SPEC.block.stations end + pitch/2) the fore/aft
    // bulkheads stand. Their crowns are the only land wide enough for a rocker-cover foot
    // (SPEC.variants.ohv.cover, tmp/v8-8n-crown2.out), so the plane they start at is published.
    bulkheadInset: 2.0,
    stayTopA: 30.0, // top plane of the deck ribs the bucket towers stand on; the
    // plug boss face the spark plug's hex clamps against stands off this plane
    // Issue #65 (slice 8M-b): each valve row's coil leans toward the head centre as it
    // rises, and cast full-width deck ribs put iron in the way. tmp/65-coil.mjs ->
    // tmp/v8-65-coil.out measured the drawn coil per 0.5 cm band: the exhaust row crosses
    // the rib face 5.5000 in the along 28.0000 band (0.1135) and the intake row crosses in
    // the same band (0.1017). tmp/65-ribreach.mjs -> tmp/v8-65-ribreach.out then measured
    // the lean over the rib's own height, deck face 24.2500 to stayTopA 30.0000: the
    // deepest vertex of any drawn coil in that band stands at |out| 6.0546 (dohc bank L,
    // ohv 6.0422), 0.5546 past the cast face. The rib is therefore machined with a spring
    // pocket - its inboard face steps outboard by `step` above `alongA`, the last 0.5 cm
    // band the coil is still clear of the rib. The clamping band 5.5000..7.0000 under that
    // plane keeps the full rib width the head bolts ride on.
    springPocket: {
      alongA: 28.0, // the rib stays full width up to this plane
      step: 0.5546 + 0.3454, // deepest measured lean + the air kept over springFloorWall
    },

    // ---- machined rings around each valve axis ----
    // Each ring is a published wall over the bore it surrounds, not an outside
    // diameter remembered from the last casting. src/render/heads.js builds every
    // one of them from these, so re-proportioning the valve row - the fix issue
    // #11 asks for before a spark plug can stand on a cylinder axis - moves the
    // rings with the centres instead of leaving stale casting literals behind.
    // Reading: the insert flange stands this far inboard of its own valve disc
    // edge, so the flange is smaller than the disc it seats and the plug bore
    // gains air between the two inserts of a cylinder.
    seatInsertInset: { intake: 0.33, exhaust: 0.3 },
    guideWall: 0.57,       // guide OD over its 0.48 bore: 0.48 + 0.57 = 1.05
    seatPilotClr: 0.55,    // the insert's pilot boss stands this much proud of the guide OD
    springFloorWall: 0.3,  // spring-seat floor OD over the 2.25 bucket/spring bore
    springTubeClr: 0.33,   // spring-tube bore over the 1.57 compressed-coil OD
    springTubeWall: 0.3,   // spring-tube OD over its own bore
    collarWall: 0.55,      // bucket-bore collar OD over its bore
  },

  // ---- spark plug: one published silhouette on every cylinder axis (issue #11) ----
  // The channel law in test/heads.test.mjs measures the machined void against these
  // radii, so the plug the repo renders and the bore it screws into are the same
  // published numbers. M14-class proportions: 14 mm threaded reach, a hex of corner
  // radius 1.05, so 2 x 1.05 x cos 30 = 1.819 cm across flats: an 18 mm AF plug.
  // The stack is measured from the plug's seat face at PLUG_BOSS_A: the segments
  // below it stand in the head and the chamber, the segments above it stand in
  // air beside the two cam covers.
  plug: {
    bossOff: 0.5,      // plug-boss face stands this far above head.stayTopA
    clr: 0.05,         // air the channel must keep around the whole silhouette
    wallCasting: 0.25, // aluminium the head keeps between the bore and its own rings
    crownAir: 0.5,     // the plug's lowest point stays this far above the TDC crown plane
    // The additive tip glow is a sphere of this radius standing on the spark gap
    // (the stack's lowest point) and faded by firingProgress. Its size comes from
    // the air the glow has WHILE IT IS LIT: the flash only exists inside its burn
    // window, so the poses that bind are the union of every legal window - cycle
    // 720-advance..720 plus 0..burnDeg over advance 14..40, i.e. cycle 680..720 and
    // 0..20 at 0.25 deg steps (tmp/plug-glow-window.mjs). There the plug's own metal
    // keeps 0.5000 cm of air against its piston crown at cycle 0, 1.1967 cm from its
    // valve heads at cycle 680 and 1.9812 cm from the seat inserts, so the sphere may
    // reach 0.5000 - clr = 0.4500. The published value is the largest rung that keeps
    // twice clr: 0.40 leaves 0.1000 cm, 0.45 would sit on the limit with no headroom
    // and 0.50 reads 0.0000 and FAILS clr. A whole-cycle version of this law is
    // impossible - the gap point's whole-cycle minimum is 0.0968 cm at valve max lift
    // (intake cycle 480), and every legal window stands 226..261 crank degrees from
    // that pose. Tightest animated plug-solid-to-valve-head air: 0.0819 cm (cyl 1,
    // its intake head at cycle 408, stable from 4 to 80 bins and 3 deg to 0.1 deg
    // steps, tmp/plug-solid-refine.mjs).
    glowR: 0.4,        // floor: electrode.rTip 0.15, the glow must cover the live end
    thread: { r: 0.7, len: 4.9 },   // screwed into the head from the boss face down
    shell: { r: 0.58, len: 1.0 },   // smooth metal shell below the threads
    // Insulator nose standing in the combustion chamber between the two valve
    // heads of its cylinder: widest where it enters the bore mouth, tapering to
    // the tip exactly the way a ground insulator does. The taper is what lets a
    // real M14 nose live between two valve discs - a straight 0.45 cylinder stood
    // 0.393 cm from cyl 7's intake head where it needs 0.50 (measured, row P1-G13).
    nose: { r: 0.45, rTip: 0.3, len: 1.2 },
    // Live end: the centre electrode and its insulator tip, tapering to the spark
    // gap. Real plugs taper here too - the 0.25 body is the insulator, the gap end
    // is the thin electrode - and this model's chamber is only 1.85 cm tall, so a
    // blunt 0.25 cylinder at the tip stood 0.288 cm from cyl 3's intake valve head
    // where the law wants 0.30 (measured, row P1-G13).
    electrode: { r: 0.25, rTip: 0.15, len: 0.5 },
    hex: { r: 1.05, len: 1.6 },     // corner radius 1.05 -> 1.819 across flats, seated on the boss face
    boot: { r: 0.7, len: 2.5 },     // insulator boot above the hex
    terminal: { r: 0.45, len: 1.5 },
  },

  // ---- intake + exhaust topology (pinned by test/manifolds.test.mjs) ----
  // All bank-local: `along` up the bore axis, `out` outboard away from the V.
  // The block body bulges to out 12.24 at mid-height (measured, tmp/block-envelope.mjs);
  // the head casting reaches out 7.95 at its port bulkheads and -8.13 at the cam bosses.
  // Clearance is not decoration here: the voxel shell test measures every tube
  // vertex against the real block/head/valvetrain/cranktrain meshes, and a 1 cm
  // shell inflates an obstacle by up to half a cell, so the design keeps
  // >= 1.2 cm of real air everywhere the pipework runs beside the engine.
  manifold: {
    // ---- exhaust: 4-into-1 header per bank, outboard ----
    exFlangeT: 0.7, // flange plate standing on the head outboard stay face (out 7.00)
    exFlangeX: 1.55, // flange half width in x (the stay is 1.7, so 0.15 all round)
    exFlangeA0: 24.4,
    exFlangeA1: 29.6, // the stay face spans 24.25..30: the flange lands inside it
    exFlangeR: 0.35, // cast corner radius of the flange plate
    exPortR: 0.95, // port bore through flange and neck, coaxial with the seat
    exNeckR: 1.35, // hollow port neck boss standing on the flange
    exNeckT: 1.9, // neck length along the port axis; the primary butts onto it
    // Flange bolt pattern, bank-local offsets in `along` from the port axis.
    // The renderer drills these holes and places exactly these bolts, so the
    // count and the spacing are load-bearing, not decoration.
    boltOffsetsAlong: [1.7, -1.7],
    boltHoleR: 0.36,
    exPrimaryR: 1.05, // 4-into-1 primary tube
    // Pair merge sits exactly midway between its two cylinder stations, so all
    // four primaries travel the same 5.5 cm in x and come out the same length:
    // (16.5 + 5.5) / 2 = 11, mirror -11.
    exMergeX: 11.0,
    exPairR: 1.5, // pair outlet: r^2 2.25 >= 2 primaries 2 x 1.1025 = 2.205
    // A merged collector has to pass the flow of ALL four primaries, so its
    // area is sized against 4 x the primary area, not against one of them:
    // 2.15^2 = 4.62 >= 4 x 1.05^2 = 4.41.
    exCollectorR: 2.15,
    exOutletR: 2.7, // bolt-on outlet flange disc at the collector end
    exOutletT: 0.9,
    shieldOut0: 17.6, // heat shield: outboard of every primary tube surface (15.25)
    shieldOut1: 18.2,
    shieldA0: 14.5, // shield span in along: starts outboard of the collector
    shieldA1: 30.0,
    shieldXFront: [9.5, 18.5], // wide enough to cover both primaries of its pair
    shieldXAft: [-18.5, -9.5],
    shieldStayR: 0.35, // stand-off bracket from the clamp band up to the shield
    // Grip points along the two primaries a shield covers: the outer cylinder's
    // tube passes under the shield early, the inner cylinder's only near its
    // merge end, where its blended x reaches the shield footprint.
    clampBandT: [0.35, 0.8],
    clampBandR: 1.15, // band ring radius around the 1.05 primary
    clampBandTube: 0.35,
    // ---- intake: 4 runners into one plenum hanging in the V ----
    inFlangeT: 0.7, // intake flange plate standing on the head inboard face
    inFlangeX: 1.55,
    inFlangeA0: 24.4,
    inFlangeA1: 29.6,
    inFlangeR: 0.35,
    inPortR: 1.0, // intake port bore: matches the 4.6 intake valve disc seat
    inNeckR: 1.45, // hollow intake port neck boss
    inNeckT: 1.9,
    inRunnerR: 1.2, // intake runner tube
    // The plenum hangs in the V, inboard of the cam bosses (the boss OD reaches
    // |out| = 5.28 + 2.85 = 8.13 measured), so its outboard wall sits at -12.5:
    // 4.4 cm of real air past the whole casting.
    plenumOut0: -19.5,
    plenumOut1: -12.5,
    plenumA0: 30.5,
    plenumA1: 37.5,
    plenumX: 22.0, // half length: 6.6 cm clear of the 28.6 sprocket band
    plenumR: 1.4, // cast fillet of the plenum bar
    railAlong: 28.0, // fuel rail rides below + inboard of the plenum, out of its way
    railOut: -20.5,
    railR: 0.62,
    railX: 20.0,
    injR: 0.5, // injector body from the rail up-outboard into its own runner
    bracketX: [18.0, 19.2], // rail brackets cast into the plenum bar, hugging the rail
    bracketA: 1.2,     // bracket reach beside the rail in `along`
    bracketDrop: 1.1,  // how far below the rail axis its lower face sits
    bracketBite: 0.9,  // how deep it is cast into the plenum bar / starts into it
  },

  // ---- industrial test stand (routing solved against the measured casting
  // envelope: tmp/stand-lanes2.mjs, tmp/stand-faces.mjs, tmp/stand-candidate2.mjs)
  // The engine is carried on two real casting interfaces only:
  //   A. the oil-pan flange - the block's cast pan rails (flat pads,
  //      |y| <= panFlangeHalfWidth(panFlangeZ), z panRailZ..panFlangeZ) and the
  //      pan side wall at |y| = panWallHalfWidth(): 4 mounts, 2 clamp bolts each.
  //   B. the fore/aft end-disc flat x-faces at |x| = endDiscFaceX(): 4 locator
  //      jaws, one reaction frame per end, so crank torque has nowhere to go.
  // No cradle under the pan is possible: the pan bottom is z -14.6, its drain
  // plug reaches -15.05 and the floor is -16.5 - 1.45..1.90 cm of air. Every
  // frame member therefore travels the free lane floorZ..frameZ1 or the corridor
  // outside |x| > 22, and the fore/aft frame has to dodge the rotating hardware:
  // nose stub r 3.0, sprocket drum x 28.6..29.8 r 3.74, flywheel disc r 9.4 plus
  // ring gear r 9.95. Non-mount members keep >= minAir of real air; mounts mate.
  stand: {
    floorZ: -16.5, // test-cell floor plane: the stand's feet, nothing below
    frameZ1: -15.15, // top face of every frame beam (measured free lane ceiling)
    bedX: [-35.5, 35.5], // bed rails under the block, outboard of everything
    bedY: [13.2, 17.2],
    skidX: [-30.5, 30.5], // centre skid rails under the oil pan lane
    skidY: [4.4, 6.4],
    tieForeX: [33.0, 35.5], // fore/aft cross ties: the frame's torsion box
    tieAftX: [-35.5, -33.0],
    sideTieX: [22.4, 24.4], // ties from each bed rail down to its skid rail
    postX: [16.5, 19.5], // mount posts, one per corner, outboard of the pan
    postY: [4.4, 6.4], // its bottom face sits on frameZ1 (derived), its top on padZ0
    padInX: 15.5, // mount plate: its inboard edge and top face are DERIVED from
    padOutX: 20.5, // the pan wall and the pan-rail plane plus `bite`, not pinned
    padOutY: 6.4,
    padZ0: -12.6,
    colOutX: 27.6, // fore/aft locator pedestals, outboard of the flywheel ring gear
    colY: [13.2, 17.2],
    colZ1: -13.8, // their base is frameZ1 (derived), so they stand on the bed rails
    jawOutX: 27.0, // locator jaws clamping the end-disc faces; inboard face derived
    jawY: [6.0, 10.0],
    jawZ: [-12.6, -5.2],
    braceX: 18.0, // diagonal gussets: buried in the bed rail, buried in the mount post
    braceR: 0.55,
    braceFootY: 14.4,
    braceFootZ: -15.55,
    braceHeadY: 6.0,
    braceHeadZ: -13.2,
    bite: 0.1, // design engagement depth into the pan flange (both axes)
    jawBite: 0.05, // design engagement depth into the end-disc face
    minAir: 0.5, // real air every non-mount member keeps from the engine
    boltsPerMount: 2,
    boltTipY: 2.6, // clamp bolt tip, buried in the oil-pan wall: the shaft length
    // is DERIVED from padOutY - boltTipY in stand.js, so it can never be pinned wrong
    boltZ: -12.05,
    boltOffX: 2.0, // bolt offsets from the mount centre along x
    boltAcross: 1.3,
    boltHeadH: 0.9,
    boltShaftR: 0.42,
  },

  // Camera rig (src/ui/cameraRig.js). The home pose is the swept boot framing
  // recorded in G5d; every limit is published here, so the rig tests measure
  // what the rig actually does instead of what the author remembered.
  view: {
    homePos: [84.4, -117.6, 104.5], // solved against the engine+stand union bbox
    homeTarget: [-1.9, 1.9, 7.9],
    fov: 48,
    aspect: 1280 / 713, // the size the headless gates render at
    distMin: 42, // close enough to read a valve spring through the section
    distMax: 420, // inside the fog far plane (900) and the shadow camera (420)
    pitchLimit: 1.35, // rad, stays clear of the Z-up gimbal at 90 deg
    eyeMin: 2.0, // the camera never dips closer than this to the cell floor
    orbitSpeed: 0.0045, // rad per pixel of mouse travel
    zoomStep: 1.18, // per wheel notch, multiplicative: even zoom feel at any range
    walkSpeed: 45, // cm/s; Shift = walkBoost x
    walkBoost: 3.5,
    damping: 9, // 1/s, exponential: smooth orbit/zoom, frame-rate independent
    walkBounds: { x: 95, y: 95, zMax: 70 }, // its z floor is derived: floorZ + eyeMin
  },

  valves: {
    // 1.1 cm net lift at the tappet (was 1.2). This head leaves 0.325 cm between
    // the 5.4 cm intake disc edge and the flat piston crown at overlap TDC, so a
    // 1.2 cm lift over any realistic event cannot be held out of the crown: the
    // best window found in a 419340-row sweep of realistic ground angles
    // (IVO 10..35, EVC 10..35, EVO 35..75, IVC 40..75, LSA 108..118, durations
    // 225..290 crank deg) measured 0.1875 cm, inside the 0.20 cm floor
    // test/heads.test.mjs now enforces. 1.1 cm at base circle 2.0 measures the clearance
    // that law prints and scripts/valve-train-audit.mjs publishes (issue #57 re-derived
    // that published figure from a recorded run; the 0.2093 cm this comment used to quote
    // is the reading a 17 Nov record took on the valve row before row P1-G13 re-proportioned
    // it, and reads 0.3163 cm at every commit that carries the audit).
    maxLift: 1.1,
    // Ground nose arc radius of each lobe, the single machined value the lift
    // law is derived from in src/engine/timing.js (lobeNoseExponent). A flat
    // follower can only ride a profile whose outline curvature stays positive;
    // that curvature is exactly this radius at the nose and it holds 0.40 at
    // every point of the event at these values (GATES A1-G1 / A1-G3).
    lobeNoseRadius: 0.4,
    // Cycle angles in CRANK degrees, c = 0 at power TDC:
    //   0..180 POWER | 180..360 EXHAUST | 360..540 INTAKE | 540..720 COMPRESSION
    // Published as the four ground angles a cam grinder is given, and read back
    // as zero-lift durations: IVO 18 BTDC + IVC 76 ABDC -> 274 crank deg intake,
    // EVO 70 BBDC + EVC 26 ATDC -> 276 crank deg exhaust. Quoted at 0.050 in /
    // 0.127 cm of lift the same two lobes measure 230.54 and 231.36 crank deg
    // (test/timing.test.mjs A1-G3), i.e. 84 % of the zero-lift event, which is
    // how a 0.433 in lift flat-tappet cam is actually quoted.
    // Lobe separation 115.5 cam deg = half the 231 crank deg centre separation.
    exhaustOpen: 110, // 70 deg before exhaust BDC
    exhaustClose: 386, // 26 deg after overlap TDC -> 276 deg duration
    intakeOpen: 342, // 18 deg before overlap TDC
    intakeClose: 616, // 76 deg after intake BDC   -> 274 deg duration
    // Overlap = 18 + 26 = 44 crank deg, 43 whole crank degrees with both valves
    // off their seats (the timing test window is 40..70).
    // Spring data. A compression spring is installed SHORTER than its free
    // length: freeLength - installed = the seat preload at zero lift.
    // Installed length = stemToTip - retainerGap - guideLength = 5.0 cm.
    springFreeLength: 5.2, // 0.2 cm seat preload
    springRadius: 1.35,
    springCoils: 7,
    springWireRadius: 0.22,
  },

  cam: {
    halfSpeedRatio: 2,
    journalAft: -28.7, // continuous journal: aft bearing ... through all 4 sprocket bands
    journalFore: 29.95,
    bearings: [-27.5, -22, -11, 0, 11, 22, 27.5], // 7 journals per camshaft
    bearingR: 2.05, // the LINE BORE: both halves of every tunnel are machined to this
    bearingHalf: 1.1,
    // ---- the cam bearing stack (A1-G7, issue #8 addendum item 4) ----
    // Only the walls are published. journalR -> +oilFilm -> shellIdR, +shellWall ->
    // bearingR (the line bore), +castWall -> casting OD, +tabStand -> the bolt tab:
    // every radius, the cap bolt line and the nose clearance derive in
    // src/engine/bearings.js. The running clearance is the oil film under a
    // replaceable shell, never a number typed between the cam and a cast bore.
    bearing: {
      oilFilm: 0.04, // hydrodynamic film the journal rides on
      shellWall: 0.26, // replaceable shell: 1.79 inside, 2.05 outside against the bore
      castWall: 0.75, // head casting wall outside the line bore
      tabStand: 0.60, // the cap tab stands this far off the casting
      tabH: 1.90, // tab height along the split-plane normal; a cap bolt is 2 x this
      tabInset: 0.15, // tab half width along the cam axis: bearing width minus this
      boltHoleR: 0.24, // cap bolt hole machined through both tabs
      boltAcrossR: 0.52, // cap bolt head across flats
      oilHoleR: 0.10, // radial oil way drilled through every shell
      oilAz: { cradle: [150, 210], cap: [60, 300] }, // psi 0 crown-ward, 180 deck-ward
      wrenchClr: 0.35, // socket body standing outside the cap bolt head: the cam
      // bearing housing wall has to stand this much past the hex or no cap bolt can
      // be turned under the cover, and the cover bolts onto that wall
      housingWall: 0.60, // the cast cam bearing housing wall each column stands on,
      // past the wrench line; its top face at CAP_TOP is the cam cover seating plane
      shellBandHalf: 0.55, // each shell half is bored full width at its end bands; the
      // middle band of this half width is where the radial oil way is drilled
      oilBandDeg: 13, // azimuth the drilled radial band covers around the published
      // oil azimuth: three radial cuts, the centre one drilled
    },
    // 36 teeth = 2x the 18-tooth crank sprocket; one chain per camshaft, each
    // running in its own published band on the front face: four bands 0.3 cm wide
    // exactly filling the 28.6..29.8 sprocket stack (src/engine/drive.js).
    // The bore is exactly SPEC.head.camJournalRadius: the continuous 1.75 cm
    // camshaft journal runs through all four sprockets, so each one is a bored
    // ring on the journal rather than a part that has to be keyed beside it.
    sprocket: { teeth: 36, bore: 1.75, pitchR: 6.9, toothH: 0.55, width: 0.3, bands: [28.6, 28.9, 29.2, 29.5] },
  },

  // ---- the cam chain: one published roller-chain profile the whole drive uses ----
  // A chain sprocket gap is machined from the roller profile, so the published
  // numbers here ARE the tooth spaces: every gap is a cutter arc of
  // rollerR + gapClr centred on the pitch circle at the tooth valley, and the
  // chain's rollers sit in those gaps with gapClr of air. The link pitch is NOT
  // typed here: src/engine/drive.js derives it from the published pitch circles
  // and tooth counts above, which test/valvetrain.test.mjs already pins shared
  // between the two sprockets (2 * 18 teeth, 2 * 3.45 = 6.9).
  chain: {
    rollerR: 0.3,        // chain roller riding in the machined tooth space
    gapClr: 0.1,         // air the machined gap keeps around every roller
    hubClr: 0.15,        // air between the machined gap floor and the web it hangs on
    band: 0.3,           // one band's width in x = the cam band spacing
    plate: 0.06,         // one chain side-plate layer; two run per band
    channel: 0.15,       // inner width of the band: the sprocket tooth rides here
    toothW: 0.13,        // sprocket tooth thickness in x = channel - 2 * plateClr
    plateClr: 0.01,      // air between a tooth flank and its side plate
    bandClr: 0.015,      // least air between a chain and what stands beside it in x
    guidePad: 0.9,       // fixed guide shoe riding the inside of one chain span
    shoePad: 0.9,        // tensioner shoe riding the outside of the other span
    tensionerR: 2.2,     // idler the tensioned span bows around
    tensionerTravel: 1.2, // the idler arm's take-up: it must exceed the measured closure
    // Scale note, stated because it is a compromise and not a measurement: a real
    // 12 mm-pitch engineering chain is ~10 mm wide across its plates, which will not
    // fit four side by side into the 1.2 cm sprocket stack this engine publishes.
    // The drawn profile is therefore narrower than the real part (0.27 cm across the
    // two plate layers); the pitch, the tooth counts, the wrap and the clearances
    // that test/valvetrain.test.mjs gates are the real numbers.
  },

  // ---- ignition timing: the base is one named value, the two advance curves
  // and the load model keep every breakpoint here (#8 items 1, 3, 4).
  // Sources: baseDeg 14 is this repo's own v1.0.0 value (the retired
  // SPEC.ignitionAdvance); the curve shapes are ordinary small-block
  // distributor behaviour - mechanical advance starts just above idle and
  // reaches its cap below mid-range, vacuum advance only lives at part throttle,
  // and a distributor carries a total-advance limit.
  ignition: {
    baseDeg: 14, // crank degrees BTDC the spark fires at idle
    burnDeg: 20, // crank degrees the spark flash stays visible after TDC
    maxTotalDeg: 40, // total-advance limit: base + centrifugal + vacuum is clamped here
    centri: { startRpm: 800, fullRpm: 3200, maxDeg: 18 },
    vacuum: { startKpa: 25, fullKpa: 60, maxDeg: 12 },
    // Manifold model: two documented corners, a linear blend between them.
    //   closed throttle - the deepest vacuum, falling away as rpm rises because
    //     the same charge must be pulled past the same plate more times a second.
    //   wide-open throttle - the manifold sits near atmospheric and only the
    //     induction pumping loss remains, which grows with rpm.
    vacuumModel: { atmKpa: 101.325, closedKpa: 88, closedFall: 0.25, wotLossKpa: 20 },
  },

  // Firing pulses exactly 90 crank degrees apart: 1-8-7-3-6-5-4-2
  cylinders: [
    { num: 1, bank: 'L', station: 0, powerTDC: 0 },
    { num: 2, bank: 'R', station: 0, powerTDC: 630 },
    { num: 3, bank: 'L', station: 1, powerTDC: 270 },
    { num: 4, bank: 'R', station: 1, powerTDC: 540 },
    { num: 5, bank: 'L', station: 2, powerTDC: 450 },
    { num: 6, bank: 'R', station: 2, powerTDC: 360 },
    { num: 7, bank: 'L', station: 3, powerTDC: 180 },
    { num: 8, bank: 'R', station: 3, powerTDC: 90 },
  ],

  // ---------------------------------------------------------------------------
  // P1-G7 / P1-G5 (issue #8 addendum item 1, issue #16): THE BUILD SWITCH.
  // SPEC.build.variant selects which variant this tree draws. Every cam, lobe,
  // follower, drive, placement and naming reading derives from here through
  // the one helper src/engine/layout.js - no renderer, HTML or README may
  // type an engine name or count of its own.
  // The OHV placement is the band issue #16 sweeps against this casting: the
  // raw rod-big-end interference against the cam's widest outline starts at
  // crank.radius + rod.bigEndRadius + cam nose = 10.2 cm of centre distance,
  // and C = 10.8 is the smallest published band value where every crankcase
  // swing keeps >= 0.6 cm past the nose and >= 1.6 cm past the machined
  // bearing column (tmp/ohvband.mjs / tmp/v8-ohv-band.out).
  // drawn: false says the OHV geometry is a published contract, not a scene.
  // ---------------------------------------------------------------------------
  identity: { cell: 'SATWARE TEST CELL', serial: 'MULE 01', sn: 'S/N 0008-V8' },
  build: { variant: 'dohc' },
  variants: {
    dohc: { id: 'dohc', badgeWord: 'DOHC', centralCam: false, drawn: true },
    ohv: {
      id: 'ohv',
      badgeWord: 'OHV',
      centralCam: true,
      // Slice 8C-3b (issue #16 option B): the follower hardware whose host iron
      // this casting machines IS drawn - 16 lifters standing in the 16 bores
      // ohvLifterGallery() cuts. What is not drawn is named beside the flag, so
      // drawn: true cannot read as "the whole train is done". Slice 8H (issue #51
      // option B) declared the valve families the same way; slice 8J (issue #51
      // option A) drew them once #45 landed the lever they were waiting on, so
      // what is left below is the measured remainder - test/ohv-valve.test.mjs
      // refuses a family listed while drawn and a gap drawn while unlisted.
      drawn: true,
      // Slice 8N (issue #16, #46): the list is now empty, because every valvetrain family this
      // variant owes is drawn - lifters and their bores (8C-3b), valves and springs (8J),
      // pushrods and their gallery (8L-a), rockers and shafts (8M-e), and now one rocker cover
      // per bank in place of the DOHC cam bosses (src/render/heads.js rockerCover, sized by
      // src/engine/layout.js ohvCoverLayout on the envelope ohvRockerSweep publishes).
      // test/ohv-valve.test.mjs and test/valvetrain.test.mjs gate this list against the drawn
      // count, so a family listed while drawn - or a gap drawn while unlisted - fails there.
      // What this variant still owes is not hardware: it is machined iron. Slice 80 closed
      // the continuous sealing land at machinedTopA (ohvSealRim, drawn as seal-rim-<bank>-*
      // solids); what remains - the drilled roof/fastener holes and the cover fastener family
      // - is named where the iron is, SPEC.variants.ohv.cover.pendingLand, issue #80.
      pendingHardware: [],
      belowCrankCm: 10.8, // cam axis on the V bisector, below the crank centre
      // Issue #45 (slice 8I): the rocker lever ratio, valve arm over pushrod arm.
      // It is a measured number, not a preference (tmp/8c3c-rocker-fit.mjs ->
      // tmp/v8-8c3c-fit.out): a flat tappet of this cam stands at out 7.63675 off
      // its bank's bore axis, an intake valve tip at -5.024..-4.761, so the pivot
      // has to cross the cylinder axis - which is where the spark plug of issue
      // #11 stands. At 1:1 the rocker shaft would stand 0.1563 cm inside the
      // plug's own 0.70 boot; at 1.5:1 it stands 1.4224 cm clear of it. 1.6:1
      // buys 0.19 cm more air and grinds the lobe flatter than the train needs.
      // The ratio is what the cam grind derives from: valves.maxLift stays the
      // lift at the valve, and this variant's cam is ground to maxLift / ratio
      // (src/engine/timing.js camLiftCm, src/engine/ohv.js ohvCamLiftCm).
      rockerRatio: 1.5,
      // Issue #46 (slice 8K): the iron the rocker train stands on, and the clearances
      // its host casting has to machine around it. The shaft radius and the pad
      // stand-off are the two numbers issue #45 measured the lever against and
      // test/ohv-valve.test.mjs still measures its interface law with - they are
      // published here so the head, the layout and that law read one authority
      // (test/ohv-head.test.mjs refuses a drift between them). The stagger is measured,
      // not chosen: with both shafts on the one plane an intake rocker's pushrod arm
      // stands 0.4799 cm INSIDE the same cylinder's exhaust valve (tmp/8k-fit.mjs ->
      // tmp/v8-8k-fit.out); raising the intake shaft 2.0 cm along the bore axis is the
      // least step on that sweep that clears 1.0 cm of air, and it does not move a
      // shaft into the plug's terminal band (1.4224 cm against the boot is kept).
      rocker: {
        // Issue #74: the 10 mm rocker shaft, raised from the 9 mm the #45 decision
        // measured the lever against. The 0.4500 section bowed 0.03447 cm at the worst
        // instant of the published cam cycle - 1.15 x the shaftClear 0.0300 film this
        // journal runs on - so the shaft bent more than the oil it rides in and the
        // bearing closed. tmp/74-shaft.mjs -> tmp/v8-74-measure.out (output-sha256
        // 0bef07fd5c35a356322c55ac793b217cf0b5130a7e871330a1b8aa689ebf9597) measured the
        // drawn shaft as the continuous five-land beam it is, under the lift law
        // src/engine/ohv.js poses the valves with: 0.05024 cm = 1.67 x is the
        // isolated-span bound the issue filed, 0.02601 = 0.87 x every bay at peak,
        // 0.03370 = 1.12 x one bay at peak with the rest on their seats, 0.03447 = 1.15 x
        // over the whole cycle. tmp/74-floor.mjs -> tmp/v8-74-floor.out (output-sha256
        // 0afb996bb6f7a3b9dede545e8e0d2d6e55aef94c0aed00c7ab2c6a7630eecd8d) then walked
        // the gate through the published radius: r 0.4658 still refuses at 1.0004 x and
        // r 0.4660 holds at 0.9987 x, so the floor of this contract is measured and the
        // published section is the next whole millimetre of turned bar above it - r
        // 0.5000 reads 0.02259 cm = 0.75 x on the same cycle (tmp/74-beam.mjs ->
        // tmp/v8-74-beam.out, output-sha256
        // 0fc1832ff3f4e38443de3812ea1dbfad9cedbcc2e011979aa518560c71c8941f). Stated the
        // other way: at r 0.5000 the isolated-span bound is still 0.03293 cm = 1.10 x,
        // and that bound describes a span whose neighbouring lands carry nothing, which
        // is not a thing a one-piece shaft turning in five bores does.
        // The span is NOT the lever available here. An added intermediate support would
        // stand between the existing journal pairs, and ohvCoverLayout() publishes crown
        // land only on the fore/aft bulkhead crowns (x 20.3000..28.2500, out -7.6500..7.6500)
        // and on the 0.3000 cm pushrod-gallery spine (out 8.1868..8.4868) - tmp/v8-74-geom.out;
        // the ray-cast that named those owners is tmp/v8-8n-crown2.out, recorded on the slice
        // 8N row of GATES.md. Between one pair of lands and the next there is no iron to stand
        // a boot on, and that missing land is issue #80.
        // What moves with the radius, all of it derived: shaftBoreR 0.4800 -> 0.5300 and the
        // boot room 0.7800 -> 0.8300; the shaft planes along 32.1513 -> 32.2013 and
        // 34.1513 -> 34.2013, because iron.pad is the air between the shaft's own surface and
        // the highest the valve tip reaches; and ohvRockerLayout().machinedTopA 30.7513 ->
        // 30.8013 with it, the face the head crowns its chimneys to and the rocker cover
        // foots on. castingTopA 31.3713 stays: a bigger shaft grows its bore and its cast
        // wall by exactly what it grows the line. test/ohv-head.test.mjs gates the
        // deflection itself, through src/engine/stiffness.js.
        shaftR: 0.5,
        pad: 0.55, // stand-off from the shaft plane down to the pad under it
        shaftClear: 0.03, // running clearance: the pedestal bore is machined over the shaft
        armHalfWidth: 0.55, // half the rocker arm section across the shaft
        supportHalfWidth: 0.45, // half the support the shaft turns in
        castWall: 0.30, // least cast wall between a machined bore and other iron
        stagger: 2.0, // fore-aft offset between the intake and exhaust shaft planes
        // Slice 8M-e (issue #16): the boss each arm end carries where it presses its follower -
        // a rocker tip pad and a pushrod cup. src/render/valvetrain.js builds it as a cylinder
        // of armHalfWidth standing ON the follower's own axis with its outer face at the contact
        // plane, so no iron reaches deck-ward of the point the follower is pressed at. It is
        // published because test/ohv-head.test.mjs measures the arm's clearance through these
        // ends, and a wall it has to reach is not a thing a law may guess at.
        tipFoot: 0.12, // height of the foot boss each arm end stands on its follower with
        // Slice 8M-e (issue #16): an intake valve arm running straight from the shaft line
        // crosses its own cylinder's plug column. tmp/8me-elbow.mjs -> tmp/v8-8me-elbow.out
        // (output-sha256=21a1810b816aaf30381c984acf1f5212be23b9590a3e7c9b943a110844217c35,
        // the record sweeps keep radii 1.7500 .. 3.2000; every figure quoted here is read from
        // its keep 2.9000 section) measured that crossing 0.3310 cm (left bank) and 0.9761 cm
        // (right bank) off the plug axis at the shaft plane - straight through the plug's hex,
        // r 1.05 - so the arm walks around the plug on a keep circle about the plug axis and
        // takes the shorter of its two tangent arcs. Same floor test/ohv-valve.test.mjs holds
        // the shaft itself to: SPEC.variants.ohv.rocker.plugAir of surface air to a plug.
        plugAir: 1.0, // least surface air a rocker arm keeps to the spark plug it routes past
        // Slice 8M-e (issue #16): the keep circle that arm's route walks. It is published
        // beside plugAir instead of being hex.r + armHalfWidth + plugAir = 2.6000, because a
        // lever TURNING about its shaft line moves that arc relative to the plug axis: at
        // 2.6000 cm the rest arm keeps 1.2731 cm of surface air but its own swing carries it
        // to 0.8883 cm against a plug hex, inside plugAir (tmp/8me-keep.mjs ->
        // tmp/v8-8me-keep.out output-sha256=91bbeb25b7511c50e89b66269101b17c57d02665f77a33a6ad762c0a3d3948a2).
        // At the published 2.9000 the arcs read from the record quoted above, keep 2.9000
        // section: the chosen side gives rest air 1.4353 (left, 113.9 deg) and 1.4497 (right,
        // 94.3 deg) against the plug hex and 1.5708 / 1.5794 at max lift against the boot,
        // while the other side steps its bar into the shaft boot iron - 0.5433 against
        // shaft-boss-L-1 and 0.5454 against shaft-boss-R-2. src/engine/layout.js refuses a
        // plugKeep that no longer covers SPEC.plug.hex.r + armHalfWidth + plugAir.
        plugKeep: 2.9,
      },
      // Slice 8N (issue #46): the bolt-on rocker covers that replace this variant's cam
      // bosses. WHAT THEY HOLD is derived (src/engine/layout.js ohvCoverLayout solves it from
      // ohvRockerSweep, ohvRockerLayout and ohvPushrods); what is published here is the iron
      // the cover is made of and the air it owes, because those are the choices a law may
      // hold the drawn cover to but may not guess at.
      cover: {
        wall: 0.25, // plate and wall thickness of the cover itself
        foot: 0.25, // mounting flange each footed leg stands on: its underside IS the crown face
        air: 0.60, // air the cavity keeps off the iron it encloses: swept levers, shaft boots, plug
        castAir: 0.50, // air cover iron keeps off head iron it does not seat on
        accessAir: 0.20, // air inside each roof plug-access hole, against the plug iron through it
        // The fore/aft bulkheads are cast boxes, so their flat crown stops inside their own
        // faces by the fillet those boxes carry. Land is flat crown, so the land a cover may
        // stand on is the casting footprint less this much: tmp/8n-crown2.mjs ->
        // tmp/v8-8n-crown2.out ray-cast the crown at ohvRockerLayout().machinedTopA and read
        // land cells x 20.30..28.24 and out -7.64..7.64 against wall faces at 20.0/28.55 and
        // +/-7.95 (SPEC.head.bulkheadInset, SPEC.head.edgeX, SPEC.head.webOut1).
        landFillet: 0.30,
        landInset: 0.25, // how far inside the edge of the land it stands on a foot flange stops
        seatInset: 1.20, // least distance from a bolt seat to the edge of the flange it stands on
        // Issue #80 (slice 80): the machined sealing rim this crown carries at
        // ohvRockerLayout().machinedTopA. src/engine/layout.js ohvSealRim() derives every
        // rim face from these plus published planes (cavity faces, rail top, gallery band
        // top, spine crown, bolt row, outlet disc), and src/render/heads.js draws the rim
        // SHARP so its top face is flat land at exactly that plane.
        rim: {
          lip: 0.06, // how far proud of the cover's outer face the inboard rim band stands
          toolAir: 0.60, // the rim's inboard edge past the bolt axis line: over the 0.5398 cm socket recess of that row, so the hex stays wrenchable through the rim foot
          shelf: 0.25, // how far past the cover's outboard outer face the outboard leg runs
          tabEmbed: 0.10, // how far past the bulkhead flat-crown edge the fore/aft corner tabs bite into the flat
          bridgeAir: 0.10, // air each published land bridge keeps off the outlet-disc chord it excuses
        },
        // The envelope law samples the opening turn; the cover is sized on that sample, so the
        // renderer and every law have to sweep at the same pitch or they size two different
        // boxes (tmp/v8-8n-sweepsound.out compares derived against drawn at this pitch).
        sweepSteps: 48,
        pendingLand: {
          issue: '#80',
          why: 'the land is closed: ohvSealRim() derives the machined sealing rim at machinedTopA (inboard band on the rail, outboard leg on the gallery band butting the spine crown, fore/aft corner tabs into the bulkhead flats, two measured exhaust-outlet bridges per bank) and head-<bank> draws it as seal-rim-<bank>-* solids, gated end to end by test/ohv-crown-land.test.mjs over the cover wall loop. What this head still owes is on #80: the drilled roof/fastener holes and the cover fastener family - the 8 seats per bank are published and gated onto land, but no cap screw is drawn, and the inner head-bolt row will need its counterbore carried through the rim foot when the fasteners land',
        },
      },
      // Issue #46 (slice 8L-a): the pushrod, the bore its guide machines, and the
      // route the exhaust runner has to take to get out of this head. Every number
      // is measured off the drawn tree and the run that measured it is named beside
      // it; test/ohv-pushrod.test.mjs refuses a drift between the contract and the
      // iron built from it.
      pushrod: {
        // tmp/8l-fit.mjs -> tmp/v8-8l-fit.out: every rod is coax with its lifter
        // bore, standing at out 7.6368 in both banks, 35.2170..37.2170 cm long.
        // The bore the gallery machines over it is the rod plus the running
        // clearance a guide is machined with - written as the sum so the contract
        // cannot drift from its own derivation.
        rodRadius: 0.40,
        runningClear: 0.15,
        boreRadius: 0.40 + 0.15,
        // The air a rod keeps against runner and gallery iron. It is this variant's
        // published cast wall around every machined bore (rocker.castWall), not a
        // second opinion beside it.
        runnerAir: 0.30,
        castWall: 0.30,
        // The guided band is the head iron between the exhaust runner's crown and
        // the casting top the rocker shaft lines are machined to; bandClr is the
        // air the runner's crown keeps under it (tmp/8l-route.mjs).
        bandClr: 0.30,
      },
      // The cored exhaust runner this variant casts in its own head iron. The DOHC
      // header bolts to the outboard stay face at out 7.00 because nothing stands
      // between the seat and that face; in the OHV head the 16 pushrods stand there
      // (tmp/8l-flange.mjs -> tmp/v8-8l-flange.out: 2764 drawn vertices of runner
      // iron cut a gallery wall at that plane), so the exhaust leaves through the
      // head's own centre webs at the pair-merge station instead.
      // tmp/8l-route.mjs -> tmp/v8-8l-rowmatrix.out swept 24000 candidate ducts per
      // valve row against the machined rings, the 16 bolt bores, the liner shells,
      // the stays, the gasket band, the rail band and the 16 rod lines. The
      // spring-seat floor tower is the binding ring in every candidate of both rows.
      exhaust: {
        mouthDx: 2.80, // beside its own seat insert, inside the chamber void
        mouthOut: 3.00,
        mouthA: 26.40,
        holdOut: 3.00, // held inboard of the head-bolt line (its bores stand 5.72..6.88)
        riseX: 10.10, // ...until the centre-web window x 9..13 opens
        topA: 28.60, // the plane it crosses outboard on, under the gallery band
      },
      // A1-G7 / issue #16: the walls this variant's cam rides in. The tunnel the
      // lobes swing in is BORED - its machined face is the swept outline plus this
      // much air - and the room between the crank-side swings and the cam is the
      // air those swings are owed, so no cast wall may stand in it (tmp/ohvdrum.mjs
      // proves the relieved drum + skirt section that follows from these three).
      tunnel: {
        lobeAirCm: 0.3, // machined bore = swept outline + this air
        crankSideAirCm: 0.4, // least air any crank-side swing keeps off cast iron
        arcStepDeg: 0.5, // sampling step of every bored/relief arc this casting machines
        // issue #8 item 4 / slice 8B: one central cam runs 16 lobes AND five
        // bearings down one 44 cm cylinder span, so this variant publishes the air
        // a lobe group keeps off a bearing - the DOHC published lobe width cannot
        // fit it (16 x 2.6 cm is 41.6 of the 44 cm span with no room for a bearing)
        // and the lobe width law derives the narrower one from this.
        lobeAxialAirCm: 1.1,
        // issue #23 (slice 8Y): the axial contract of the five front-insert rings. The
        // measurement on #23 and in tmp/8y-locator.mjs refuses every stop inside this bore:
        // the shells are pressed in from the fore, so a shoulder, rib or clip standing proud
        // of the line bore blocks the shell seated further aft, a shell turned proud of that
        // bore cannot travel through the tunnel, and a collar on the cam is refused by the
        // retainer opening (8C-1). What is left, and what these floors gate, is the captive
        // press fit into the line bore plus the two drawn faces the tunnel closes against.
        // No force is claimed anywhere here: this repo carries no load model, so the press
        // fit is stated as a measured state, never as a capacity.
        locator: {
          pressInOrder: 'aft-first', // the aft station's shell goes in first, then fore-ward:
          // the order that keeps every shell's path clear of the shells that end further fore
          endPlayCm: 0, // the fore journal face stands on the retainer face and the aft ring
          // face on the machined aft tunnel face; test/ohv-cam.test.mjs measures both gaps
          seatDeg: 249, // least azimuth any ring seats its OD on the bored line bore, read at
          // the mid stations, where the crank-side relief machines the drum's bore away
        },
      },
    },
  },
};

export const wrap360 = (d) => ((d % 360) + 360) % 360;
export const wrap720 = (d) => ((d % 720) + 720) % 720;
/** Signed angle difference into (-180, 180]. */
export const signedAngle = (d) => {
  let a = wrap360(d);
  if (a > 180) a -= 360;
  return a;
};

export const bankUp = (bank) => polarDir(BANKS[bank].az);
export const bankOut = (bank) => polarDir(BANKS[bank].az + BANKS[bank].outSign * 90);

/** World point of a bank-local (along, out) position at crank-axis station x. */
export function bankPoint(bank, along, out, x = 0) {
  const u = bankUp(bank);
  const p = bankOut(bank);
  return {
    x: x + along * u[0] + out * p[0],
    y: along * u[1] + out * p[1],
    z: along * u[2] + out * p[2],
    along,
    out,
    stationX: x,
  };
}

export const valveSide = (valve) => (valve === 'exhaust' ? +1 : -1);

/** Valve axis azimuth: bore axis tilted by valveAngle toward that valve's cam. */
export function valveAxisAz(bank, valve) {
  const b = BANKS[bank];
  return b.az + b.outSign * valveSide(valve) * SPEC.head.valveAngle;
}

const H = SPEC.head;
/** Seat -> cam axis distance measured along the valve axis, at zero lift. */
export const camAxisStation = H.stemToTip + H.shim + H.bucketHeight + H.camBaseRadius;

export const HEAD_TOP_A =
  H.seatA + Math.cos(H.valveAngle * DEG) * camAxisStation + H.camBaseRadius + H.coverExtra;

/** Bank-local `along` of the machined plug-boss face the plug's hex seats on. */
export const PLUG_BOSS_A = H.stayTopA + SPEC.plug.bossOff;

/** Cam axis bank coordinates: [along, out]. */
export function camAxisBank(bank, valve) {
  const s = valveSide(valve);
  const d = camAxisStation;
  return [
    H.seatA + d * Math.cos(H.valveAngle * DEG),
    s * (H.seatOffset + d * Math.sin(H.valveAngle * DEG)),
  ];
}

/** Intake / exhaust cam axis azimuths and their separation. */
export function camAzimuths(bank) {
  return {
    intake: camAxisBank(bank, 'intake'),
    exhaust: camAxisBank(bank, 'exhaust'),
  };
}

// ---- block solid topology -------------------------------------------------
// The block casting is decomposed into solids that are axis-aligned in one
// bank's (along, out) frame or in world (y,z). Because bank axes are
// orthonormal and centred on the crank axis, radius from the crank axis is
// hypot(along, out) in bank frames - every tangent/chord below guarantees
// each solid mates exactly with the crankcase cylinder (no floating parts).

const BLOCK = SPEC.block;
const OD2 = BLOCK.caseOuterRadius * BLOCK.caseOuterRadius;
const ID2 = BLOCK.crankcaseRadius * BLOCK.crankcaseRadius;

/** Max |out| that still fits a bearing stripe of half-width halfOut on the OD arc. */
export const OD = BLOCK.caseOuterRadius;
export const ID = BLOCK.crankcaseRadius;

/** Along-frame chord depth where the OD cylinder crosses out = +/-halfOut. */
export function arcHalfDepth(halfOut) {
  return Math.sqrt(OD2 - halfOut * halfOut);
}

/** World half-width where the OD cylinder crosses z = -|halfZ|. */
export function arcHalfWidth(halfZ) {
  return Math.sqrt(OD2 - halfZ * halfZ);
}

/** Along-frame chord depth where the ID (void) cylinder crosses out = +/-halfOut. */
export function idHalfDepth(halfOut) {
  return Math.sqrt(ID2 - halfOut * halfOut);
}

/**
 * Deck corner support column of a bank: from the OD chord plane up to the
 * deck, outboard of the bore tunnel. Bottom corners land ON the OD cylinder
 * (out = deckHalfWidth) and outside the crankcase void (out = boreWallHalf).
 */
export function supportColumn(bank) {
  const out0 = BLOCK.boreWallHalf;
  const out1 = BLOCK.deckHalfWidth;
  const along0 = arcHalfDepth(out1);
  return {
    bank,
    along0,
    along1: BLOCK.deckA,
    out0,
    out1,
    // clearance checks in radius terms
    rInnerBottom: Math.hypot(along0, out0),
    rOuterBottom: Math.hypot(along0, out1),
  };
}

/** Main bearing cap lug: side plates whose top corners bear on the void edge. */
export function mainCapLug(halfOut0 = 3.0, halfOut1 = 4.6, zTop = -8.9, zBottom = -11.5) {
  return {
    y0: halfOut0,
    y1: halfOut1,
    zTop,
    zBottom,
    rCorner: Math.hypot(halfOut0, zTop), // must sit on the casting, not in the void
  };
}

/** X positions of the five main bearing caps (slab centres and slab joints). */
export const MAIN_CAPS_X = [24.25, 11, 0, -11, -24.25];

/** Oil pan flange half-width at its bolt plane z = flangeZ. */
export function panFlangeHalfWidth(flangeZ) {
  return arcHalfWidth(Math.abs(flangeZ));
}

/**
 * The two flat casting faces the test stand is allowed to bolt onto, derived
 * from the block topology above so the stand can never claim a face the casting
 * does not actually have (test/stand.test.mjs measures them off the block group).
 */
/** |y| half-width of the oil-pan side wall the mount pads clamp against. */
export const panWallHalfWidth = () =>
  panFlangeHalfWidth(SPEC.block.panFlangeZ) - SPEC.block.panInset;

/** z of the pan-rail bottom face = the oil-pan top face: the mount bearing plane. */
export const panRailPlane = () => SPEC.block.panRailZ;

/** |x| of the fore/aft end-disc flat faces the locator jaws clamp against. */
export const endDiscFaceX = () =>
  SPEC.block.stations[0] + SPEC.block.pitch / 2 + SPEC.block.slabFront;

/**
 * The oil system's published contract - issue #8 addendum item 5, slice 8D-1.
 * src/engine/oil.js derives every route from these values; test/oil.test.mjs gates
 * each one against the drawn iron through test/support/oil-iron.mjs. Radii and walls
 * are derived from the geometry above. The corridor waypoints are the heights and
 * offsets the sampled drills actually ran along (tmp/8d-published.mjs ->
 * tmp/8d-published5.out: 78 published routes, 78 clean, every one sampled at its own
 * drilling radius with only its own named terminus part and its own named oil space
 * allowed). They route the drills; they add no geometry of their own.
 */
// the gallery radius this build machines in the crankcase wall band, and the same
// radius the crank's own internal gallery stands at (SPEC.oil.crankThrow, slice 8Q-b):
// one way, one radius, so the two bores meet without a step in them
const OIL_GALLERY_R =
  (SPEC.block.caseOuterRadius - SPEC.block.crankcaseRadius) / 2 - SPEC.cam.bearing.housingWall;
// the radial way radius every feed drilling in this build is bored at: the same radius
// SPEC.cam.bearing.oilHoleR machines in every bearing shell, and the same radius the crank's
// own internal way is bored at (SPEC.oil.crankThrow, slice 8Q-b3)
const OIL_FEED_R = SPEC.cam.bearing.oilHoleR; // 0.10
// the x a branch drilling stands at: mid the 0.40 cm of pin end past its branch-side web face,
// derived from SPEC.crank.webOut and SPEC.crank.pinWidth (warrant tmp/v8-8qb-warrant.out)
const CRANK_BRANCH_STAND_CM = (SPEC.crank.webOut + SPEC.crank.pinWidth / 2) / 2; // 2.70

SPEC.oil = {
  // the crankcase wall band the main gallery is bored in: at its mid radius, leaving
  // the published housing wall of iron between the bore and every machined face
  galleryMidR: (SPEC.block.crankcaseRadius + SPEC.block.caseOuterRadius) / 2,
  wallMinCm: SPEC.cam.bearing.housingWall,
  galleryR: OIL_GALLERY_R,
  galleryFaceClrCm: 0.5, // the gallery stops this inside the block's own end faces
  feedDrillR: OIL_FEED_R, // the published radial shell way, every feed
  pumpDrillR: 0.3, // the pump's own discharge way
  mainShell: { filmCm: 0.05, wallCm: 0.7 }, // the shell src/render/block.js presses in
  rodFilmMidCm: 0.025, // a through-crank way ends mid the film over the pin
  // Slice 8Q-b (issue #8 item 5, row A1-G4): the internal way the crank is machined so
  // its own rod bearings are fed from the mains that carry them. Warrant
  // tmp/8qb-warrant.mjs -> tmp/v8-8qb-warrant.out: every pin is drawn solid to its own
  // OD, and a pin's iron plus the iron of the main journal that feeds it stand together
  // over 0.45 cm of x - the pin end that runs past the web - and nowhere else. So the
  // turn out of the journal and into the pin is bored in that window, and the rest of
  // the way runs along the pin's own axis in a bore, out through one exit drilling per
  // rod at the x that rod's eye stands at.
  crankThrow: {
    galleryR: OIL_GALLERY_R, // one way, one radius: the crank's longitudinal gallery
    // is the bore the block's gallery feeds it from
    branchDrillR: OIL_FEED_R, // 0.10: the drilling that bridges journal void to pin
    // bore is bored at the same way radius every other feed in this build is bored at, and it is
    // the widest one the 0.40 cm branch window can host at all: a cut has to stand wider than the
    // hole it carries (measured 0.22 cm of cut in a 0.45 cm band, tmp/8qb3-cutwidth.mjs ->
    // tmp/v8-8qb3-cutwidth.out), and a 0.5 cm gallery drilling would need a 1.0 cm band.
    pinBoreR: 1.2, // bored down each fed pin's axis: leaves SPEC.crank.pinRadius -
    // pinBoreR = 1.2 cm of wall, over the SPEC.oil.mainShell.wallCm this repo
    // machines a bearing wall at, and the same wall its machined carriers stand in
    branchStandCm: CRANK_BRANCH_STAND_CM, // 2.70: the x a branch drilling stands at, mid the
    // 0.40 cm of pin end past the web face
    branchBandHalfCm: (SPEC.crank.pinWidth / 2 - SPEC.crank.webOut) / 2, // 0.20: half of that
    // 0.40 cm window, which is the widest band the branch drilling can be bored in without
    // cutting into the web face or running out through the journal face
    mainBandHalfCm: 0.4, // half the band the cap feed is broken into the gallery at
    exitBandHalfCm: 0.3, // half the band a rod's exit drilling is bored in, at SPEC.rod.pinOffCm
    entryBandHalfCm: OIL_FEED_R + 0.05, // 0.15: half the band the entry drilling is bored in. A
    // machined band has to stand wider than the hole it carries: measured over one cut at this
    // drilling radius, a band standing 1e-9 short of it read 2 wall crossings and a 0.0000 cm
    // implied hole - the drilling simply was not bored (tmp/8qb3-band-host.mjs ->
    // tmp/v8-8qb3-band-host.out). 0.15 leaves the 0.05 cm of iron between the drilling and the
    // pin's own face, which is what plugs the bore against that face.
    farLandCm: SPEC.crank.pinWidth / 2 - SPEC.crank.webIn, // 1.50: how far inboard of a pin's
    // far end face its bore stops - the land starts at the far web face, so the bore never
    // has to be bored through a web that carries no passage
  },
  // the head deck rail the block->head legs and the cam galleries share, derived
  railOut: (SPEC.head.gasketId + SPEC.head.gasketOd) / 2,
  railBand: (SPEC.block.deckA + SPEC.head.gasketT + SPEC.head.railTopA) / 2,
  railTopCm: SPEC.head.railTopA,
  linkFloorCm: 9.25, // where a flank column leaves the wall-band arc, beside its liner
  deckFaceClrCm: 0.05, // a column breaks into the deck passage this below the deck face
  deckRiseCm: 0.8, // and stands this above it, into the rail
  // slice 8O-a (issues #28, #75): the crown gallery each bank's own flank has beside
  // it, and the ways that feed the lifter ribs beside it. The stands are the corridor
  // points the sampled drills actually ran along (tmp/8o-inboard.out, tmp/8o-disc.out,
  // tmp/8o-feed.out): the only iron between the two flanks at the crown plane runs
  // OVER the crown of the wall band at its mid radius - the skirt flank is the
  // machined cam tunnel, the deck flank is the liners - and a lifter way leaves its
  // gallery at its follower bore's own x, crosses the drum to the rib's outboard face
  // and breaks inboard until its surface stands inside the machined bore.
  crownLinkStepDeg: 3, // a drum arc is bored in 3 degree legs, the flankLeg step
  lifterFeed: {
    alongLeadCm: 1.0, // how far up the rib's mouth row the way crosses its outboard face
    ribClearCm: 0.25, // and this far outside that face, in the rib's own cast skin
    mouthInCm: 0.6, // where it turns inboard: this up from the mouth of the bore
    standOffCm: SPEC.cam.bearing.oilHoleR / 2, // the 8M-d tipFoot stand off: half the drilling is in the bore
  },
  // slice 8O-d (issues #16, #75): the corridor the OHV HEAD drills for its own twenty
  // rocker-shaft bearing lands - a link up one bearing column over the drum and through
  // the deck passage, a gallery bored in the head's own deck rail band, a riser up that
  // column to the machined pushrod band plane, a band way along it, and one outlet per
  // journal station. No waypoint is typed here: each is derived from this block plus
  // ohvRockerLayout(), ohvCoverLayout() and ohvPushrods() in src/engine/oil.js. Measured
  // at the real drilling radii against the drawn iron before being published:
  // tmp/8od-corridor.mjs -> tmp/v8-8od-corridor.out (28 bores, 28 clean, and every allow
  // list reduced to the entries a route actually needs), tmp/8od-mid.mjs (a riser at a
  // middle boot's own column reads open air x995, which is why four lands are fed off the
  // band way), tmp/8od-rail.mjs -> tmp/v8-8od-rail.out (the deck rail band is 1.45 cm of
  // iron on its mid line, which is what fixes the head gallery at the feed drilling).
  // (the stand offs repeat SPEC.cam.bearing.oilHoleR / 2 rather than naming
  // SPEC.oil.lifterFeed: an object literal cannot read SPEC.oil while it is being built)
  shaftFeed: {
    standOffCm: SPEC.cam.bearing.oilHoleR / 2, // half in the land it feeds, the 8M-d/8O-a convention
    guideClrCm: SPEC.cam.bearing.oilHoleR / 2, // the column row keeps this off a machined guide bore's wall
    bossClearCm: 0.15, // above the plane the shaft bores are machined to, where a way turns inboard
    inboardRunCm: 2 * SPEC.cam.bearing.oilHoleR, // the approach column stands this inboard of the outboard shaft line's bore
    notchLeadCm: 0.25, // the intake way leads this past the exhaust line's bore + cast wall before turning inboard
  },
  camFeedCrossCm: SPEC.manifold.exFlangeA1 + 0.7, // the crossing over the housing tie rib
  camFeedOutRunCm: 3.0, // how far past the cam axis it crosses, clear of the riser
  camFeedStandCm: 4.4, // its approach stands off the line bore, at the cradle azimuth
  camFeedPsiDeg: SPEC.cam.bearing.oilAz.cradle[0],
  // the sump each variant bolts on: its pickup screen hangs this above its own floor
  pickupX: 18,
  pickupDropCm: 0.8,
  pump: {
    // Each variant stands its pump on the iron its own casting offers beside its own
    // pan wall. Both stands were fixed by classifying the drawn tree at the clearance
    // law 1 measures (tmp/8d-pumpbody.mjs -> tmp/8d-pumpbody.out).
    x: 18,
    r: 0.3,
    stand: {
      dohc: { y: 3.8, z: -10.5 }, // on the gallery plane, outboard of the pan wall
      ohv: { y: 4.05, z: -10.8 }, // on its drum skirt, below the tunnel crown plane
    },
  },
  // the OHV mid-main corridor its cast boot legs leave free (tmp/8d-ohvmain.out),
  // out of the crown gallery in and down to the journal, y/z off the crank axis
  ohvMainLeg: [
    [8.0006, -6.8], [6.75, -6.8], [5.75, -7.8], [5.5, -7.8], [5.0, -8.3], [4.75, -8.3],
    [4.5, -8.55], [4.25, -8.55], [4.0, -8.3], [4.0, -6.8], [3.75, -6.55], [3.25, -6.55],
    [0.0, -3.45],
  ],
  ohvMainStationsX: MAIN_CAPS_X, // every main this build casts: each end wall carries its own (slice 8Q-a, issue #28)
  ohvCamFeed: { inCm: 6.75, shelfZ: -9.55 }, // the run from the crown gallery to the wall
  bridgeStationsX: [MAIN_CAPS_X[0], MAIN_CAPS_X[MAIN_CAPS_X.length - 1]],
  counts: {
    dohc: {
      mains: MAIN_CAPS_X.length,
      rods: SPEC.cylinders.length,
      cams: Object.keys(SPEC.banks).length * 2 * SPEC.cam.bearings.length,
    },
    ohv: {
      mains: MAIN_CAPS_X.length,
      rods: SPEC.cylinders.length,
      // one bushing at each machined tunnel face plus one in each gap between the
      // published cylinder stations - the same window list src/engine/layout.js bores
      cams: SPEC.block.stations.length + 1,
      // every cylinder is driven by an intake and an exhaust follower bored in its rib
      lifters: SPEC.cylinders.length * 2,
      // slice 8O-d: the bearing lands the rocker shafts are machined into. Each shaft row
      // (one bank, one valve) stands one journal in every gap between its rockers plus one
      // at each outboard end, so a row has one more journal than that bank has cylinders,
      // and there are two rows per bank - test/oil.test.mjs re-derives the same number
      // from ohvRockerLayout().shafts[].journals, which is where layout.js places them
      shafts: Object.keys(SPEC.banks).length * 2 * (SPEC.cylinders.length / Object.keys(SPEC.banks).length + 1),
    },
  },
  pendingIssues: ['#8'],
  pending: {
    drawnHoles: {
      // 8D-2a drew the oil assembly; 8D-2b drills the iron it feeds: main shells
      // and the OHV tunnel bushings are done (test/block.test.mjs), these are not.
      // Slice 8O-d removed the third clause: the corridor each OHV head drills stands on
      // its own flank gallery and bores through that bank's outboard gasket passage
      // (oil-link-ohv-head-L/R), so the way through the deck is a published bore now.
      // Slice 8Q-b3 removed the crank clause: the three mains a rod rides on and the four
      // pins they feed are bored in the drawn crank (src/render/cranktrain.js, read back by
      // test/cranktrain.test.mjs). Slice 8Q-c removed the last clause: the 5 OHV tunnel
      // bushings are machined with their own drilling (src/render/block.js), and the facet
      // collision that held it open is resolved by measuring the turned grid on the turned
      // bands outside the machined window (tmp/8qc-warrant.mjs -> tmp/v8-8qc-warrant.out).
      // An empty list says there is no unwritten drilled hole left in this network; the row
      // A1-G4 stays open for the clauses its own fills name, not for a hole.
      issue: '#8',
      open: [],
    },
    // slice 8Q-a closed the ohvMains clause this carried for #28: both end walls cast
    // iron from their machined main bore out to the drum face (tmp/v8-8q-web.out,
    // tmp/v8-8q-web2.out), so every main of both builds has a corridor to be bored along.
  },
};

/**
 * A1-G7 / issue #18 ask 1 (slice 8C-3d): the main bearing seat this block machines for the
 * three central mains it carries itself, and the air its cast iron keeps from everything
 * the crank swings. Both are published here because until now neither was a fact of the
 * build: the only crank-side air in this file (SPEC.variants.ohv.tunnel.crankSideAirCm) is
 * a cam tunnel fact, and no number anywhere stated what bore a block-side main rides in.
 *
 * The seat bore IS the bearing shell's own outside face, so its radius is derived from the
 * shell contract above (film + wall on the journal) rather than written as a second number
 * beside it - src/render/block.js, src/engine/oil.js and test/support/oil-iron.mjs all
 * derive the same 3.4500 from these three published values.
 *
 * The seat is LINE BORED, not an interference fit: the casting is machined to the shell OD
 * and the shell is pressed into that bore, so the intended interference is 0.0000. The
 * central supports are CAST with their flat top on castTopCm, this far below the crank
 * axis; the bore dips past that plane and machines a dish out of it. That dish is the iron
 * the 8C-3d slice removes - 0.1000 cm at the DOHC necks and 0.0907 cm at the OHV cap lugs,
 * measured off the drawn faces by tmp/8c3d-red.mjs and now gated by
 * test/crankblock.test.mjs.
 */
SPEC.block.mainSeat = {
  boreCm: SPEC.crank.mainRadius + SPEC.oil.mainShell.filmCm + SPEC.oil.mainShell.wallCm, // 3.4500
  castTopCm: 3.35, // the nominal plane the central main supports are cast on, 0.1000 short of the bore bottom
  interferenceCm: 0, // line contact at the bore: decision recorded on #18 (2026-11-24), machine it out
  // issue #47 ask 1 (slice 8V): the shell is machined as two halves parted at the line-bore
  // plane, the horizontal plane the seat bore is bored in, because issue #47 measures that a
  // full 360 deg shell cannot reach its journal (crank iron at r 6.4000 / 7.1000 in the x
  // columns a ring would have to slide through; fc7ed0629423ee3e8ef17a3c2249437377eda214915e0ccb17e331ccb5cdc113
  // tmp/v8-8v-clearance.out). The gap is published in degrees because a parting between two
  // bore halves is an angular fact - a linear one would be ambiguous between the arc at the OD
  // and the axial band width. Decision recorded under the standing instruction on #8: 1.0 deg
  // at the 3.4500 bore is 0.0602 cm of arc, wide enough for two distinct machined faces on a
  // 40-facet ring (9 deg facets) and 0.016x the 0.05 cm oil film the bore runs, so it does not
  // open a leak path; measured basis for the split itself: every main feed in both builds
  // arrives at az 270.0000, 90 deg clear of this plane (e32013ba58d5963935cd2466544e0133487125853c112c2fe933fb196cf2a858
  // tmp/v8-8v-az.out), so all machining stays in the lower half. Gated by test/block.test.mjs.
  lineBorePlaneDeg: 0, // psi 0 = +y, 90 = +z in src/render/machining.js arcRingX: the +/-y plane through the crank axis
  partGapDeg: 1.0,
};

/**
 * The least air any cast-iron face of this block keeps from any outline the crank swings
 * (src/engine/layout.js crankSwings(): the rod big end at 7.1000, the counterweight lobe
 * tip at 6.3000, the crank pin sweep at 6.4000, each over its own x bands). It is an axial
 * clearance, not a radial one: an OHV main cap lug reaches MAIN_CAPS_X 11 plus 2.3000 to x
 * 13.300, and the crank pin at throw 16.5000 half-width SPEC.crank.pinWidth/2 2.9000
 * sweeps from x 13.600. test/crankblock.test.mjs measures the drawn iron against it in both
 * builds and prints the tightest reading. Issue #47 records why the cap cannot simply move
 * further inboard: the swept bands are the room the crank itself needs.
 */
/**
 * The cast housing the UPPER half of a split main bearing stands in (issue #47 ask 3, slice 8W).
 * Slice 8V parted every main shell at SPEC.block.mainSeat.lineBorePlaneDeg; issue #47 Measured 2
 * reads that no iron stands over a central main bore, and test/block.test.mjs measures it off the
 * drawn triangles: 0 of 89 azimuths over a central main's upper half are backed at the 3.4500 seat
 * bore in either build, and the first cast iron straight up (psi 90) stands at 9.4000 - the
 * crankcase drum's own inner wall, 5.9500 cm above the bearing it was supposed to hold
 * (018e4462d813602c593e12fc07a5886cb81228395514e4d3d41c994d246c4baa tmp/v8-8w-red.out). The mirror
 * image below the bore already exists: main-neck-x{c} runs from the seat bore out to the drum wall
 * and ends inside it at mainCapLug().zBottom -11.5000.
 *
 * What the room allows is measured, not assumed. Walking outward from the seat bore across the
 * published main band, the space is open to the drum wall only in the psi windows below, and the
 * cylinder liner columns lean into the band at the bank angles: the ceiling is 5.40 cm at psi 45 and
 * 135 and 5.50 cm at psi 35, identical in both builds (76e195c428b841e8f658934a5f41e237a4d7419d246
 * ecaa3e19e010edd4e77ff tmp/v8-8w-maxr.out, aae269c7ff538e7319a7dfbcafd942c2f52ade3b883f967ab08e0f
 * 9aaff6e9f7 tmp/v8-8w-ribs.out). So the housing is a thin machined arc across the whole upper half
 * and reaches the casting wall only through ribs in the open windows: its outer face stands at
 * 4.0500, 1.3500 cm clear of the tightest measured ceiling, and the ribs end at 11.5000 inside the
 * drum wall, the depth the neck below the bore reaches. Measured on the drawn tree, the saddle's
 * iron spans the 9.4000 wall over 66 deg of the upper half (16 + 34 + 16, the three windows).
 *
 * The half it carries is not a number here: it is the window src/render/machining.js partWindows()
 * derives from SPEC.block.mainSeat.lineBorePlaneDeg and partGapDeg, the same derivation that names
 * the shell halves, so the housing can never stand across the parting plane. Its seat face is cut at
 * the compensated radius src/render/machining.js machinedSeatFaceR publishes, because a faceted arc
 * machined with its vertices on 3.4500 puts every facet 0.0105 cm INSIDE the bore.
 * Gate: test/block.test.mjs, the issue #47 ask 3 laws, and the seat arc law in
 * test/crankblock.test.mjs.
 */
SPEC.block.mainSaddle = {
  housingWallCm: SPEC.cam.bearing.housingWall, // 0.6000: the bearing housing wall this repo already machines cam bearings with
  bandHalfCm: 0.85, // the 0.90 main band half less the 0.05 machining margin the shell halves are bored at
  ribOutR: SPEC.block.caseOuterRadius - 0.1, // 11.5000: inside the drum wall (9.4000..11.6000), the depth main-neck-x{c} reaches at mainCapLug().zBottom
  ribWindowsDeg: [[1, 17], [73, 107], [163, 179]], // the measured open windows; the outer two stand 0.5 deg clear of the 1.0 deg parting gap
};

SPEC.block.crankCastAirCm = 0.3;

/**
 * The cooling of both builds (issue #8 addendum item 1, GATES row A1-G6 slice 8E):
 * the walls a water jacket is cast in and the planes its passages are bored between.
 * Like SPEC.oil, this table routes and dimensions the cavities; it adds no geometry
 * of its own, and src/render/coolant.js draws exactly what src/engine/coolant.js
 * publishes from it.
 *
 * Every value below is either a published casting dimension read off this file or a
 * cast wall the row claims, and the geometry they place was proven against the drawn
 * iron before it was written: tmp/8e-warrant3.mjs samples every leg of every passage
 * in both variants (WARRANT OK, 394952 samples, 0 offender kinds, 0 leg-joint gaps).
 * The walls the row *claims* are the conservative ones (wallMinCm, floorWallCm); the
 * placement walls (skinCm, landCm, bayClrCm, deckBandCm, railClrCm) are where the
 * cavity sits, and test/support/coolant-iron.mjs measures both against the tree.
 */
SPEC.coolant = {
  // ---- the walls the jacket is closed by ----
  landCm: 0.4, // cast land between the press-fit liner OD and the water
  skinCm: 0.35, // cast skin between the water and the block's outer casting face
  webCm: 0.1, // cast web between the water and any bore the oil network drills
  tunnelWebCm: 0.2, // cast web between the water and the machined cylinder bore
  boltWebCm: 0.1, // cast web between the water and a head bolt shank
  bayClrCm: 0.3, // cast end wall between the jacket and a counter bay mouth
  deckBandCm: 2.6, // iron between the jacket crown and the machined deck face
  railClrCm: 0.125, // between the head's coolant roof and the cam feed gallery it passes under
  floorClrCm: 0.4, // between the jacket floor plane and the crankcase drum it stands over
  // the closure claims row A1-G6 measures: iron this thick must stand behind a face
  wallMinCm: 0.25,
  floorWallCm: 4.0,
  // the narrowest coolant way this row is willing to call a passage
  bandMinCm: 0.2,
  // ---- the planes the passages are bored between ----
  linerOdCm: SPEC.block.boreShellRadius + SPEC.block.linerWallCm, // 5.45
  waterInCm: SPEC.block.boreShellRadius + SPEC.block.linerWallCm + 0.4, // 5.85 off the bore axis
  waterOutCm: SPEC.block.deckHalfWidth - 0.35, // 6.65, under the casting skin
  feedLegInCm: SPEC.oil.railOut - SPEC.oil.feedDrillR, // 6.15: this build's outboard feed drilling
  feedLegOutCm: SPEC.oil.railOut + SPEC.oil.feedDrillR, // 6.35
  jacketFloorA: SPEC.block.caseOuterRadius + 0.4, // 12.0 up the bore axis
  jacketCrownA: SPEC.block.deckA - 2.6, // 21.5, below the deck band
  jacketXHalfCm: SPEC.block.counterBayHalfX - 0.3, // 21.7, inside the counter bays
  endPortWidthCm: 0.7, // the outermost slab of each jacket rises through the deck at each end
  deckA: SPEC.block.deckA, // 24.1: the block face a riser is bored up to
  headFloorA: SPEC.block.deckA + SPEC.head.gasketT, // 24.25: the head deck face
  headCrownA: SPEC.oil.railBand - SPEC.oil.feedDrillR - 0.125, // 25.4, under the cam feed gallery
  crossX0Cm: 23.0, // the head end cross gallery is bored from here...
  crossX1Cm: 27.0, // ...to here, outboard of the block's counter bay mouth
  linkIntoGalleryCm: 0.4, // how deep each end link is bored into that gallery, so the
  // two windows share water instead of just touching at a plane
  crossFloorClrCm: 0.35, // the cast floor this gallery stands on: out over the block's
  // end there is no deck under it, so it is bored as a bore in the head's end wall
  crossFloorA: SPEC.block.deckA + SPEC.head.gasketT + 0.35, // 24.6
  portHalfXcm: 1.7, // a deck riser is as wide as the head stay standing over it
  boltA0Cm: SPEC.block.deckA, // the drawn head bolts occupy a 24.1..28.0 along the bore axis
  boltA1Cm: 28.0,
  // ---- the bands each bank carries water in ----
  // the valley side of the wall band, then the two flanks the cast boss holding
  // this build's outboard feed drilling splits it into
  bands: [
    { id: 'in', o0: -(SPEC.block.deckHalfWidth - 0.35), o1: -(SPEC.block.boreShellRadius + SPEC.block.linerWallCm + 0.4) },
    { id: 'out-in', o0: SPEC.block.boreShellRadius + SPEC.block.linerWallCm + 0.4, o1: SPEC.oil.railOut - SPEC.oil.feedDrillR - 0.1 },
    { id: 'out-out', o0: SPEC.oil.railOut + SPEC.oil.feedDrillR + 0.1, o1: SPEC.block.deckHalfWidth - 0.35 },
  ],
  // ---- issue #40: the flow side - a crank-driven pump and the external loop ----
  // Every plane below is one window of the loop, measured against the DRAWN engine
  // by tmp/v8-40-warranty.mjs: nothing inside 3 cm of a loop window touches it
  // except the named mates, and every rotating part keeps at least 0.8 cm.
  // World-frame legs read a = y, o = z (the bank frames differ from the world only
  // by a rotation about x).
  pump: {
    member: 'coolant-pump',
    // keyed straight to the crank nose spigot: the ratio is the key, not a typed 1
    drive: { from: 'crank', keyed: true, keyedTo: 'nose-spigot', ratio: 1 },
    body: { a0: -4.2, a1: 4.2, o0: -4.2, o1: 4.2, x0: 30.9, x1: 33.9 },
    coupling: { a0: -1.0, a1: 1.0, o0: -1.0, o1: 1.0, x0: 29.9, x1: 30.9 },
    inlet: { a0: -1.6, a1: 1.6, o0: 3.0, o1: 5.2, x0: 31.4, x1: 33.0 },
    outlet: { a0: -4.2, a1: 4.2, o0: 3.0, o1: 4.2, x0: 30.9, x1: 33.9 },
  },
  loop: {
    // cast supply way: a cored mouth in the block fore face at the low corner and
    // a riser through the end-disc iron into the bottom of the out-out jacket band
    mouth: { a0: 10.3, a1: 11.3, o0: 5.55, o1: 6.75, x0: 22.15, x1: 22.3 },
    riser: { a0: 10.3, a1: 12.05, o0: 6.4, o1: 6.75, x0: 21.35, x1: 22.25 },
    // cast return takeoff through the head end wall into the fore cross gallery
    takeoff: { a0: 24.6, a1: 25.4, o0: -0.9, o1: 1.2, x0: 26.9, x1: 28.55 },
    // cast drain at the lowest jacket corner; the mouth breaks the casting skin
    drain: { a0: 10.4, a1: 12.0, o0: 6.3, o1: 6.98, x0: 19.6, x1: 21.0 },
    drainMouth: { a0: 10.4, a1: 12.0, o0: 6.9, o1: 7.05, x0: 20.0, x1: 20.6 },
    // bolt-on supply hose: elbow on the pump housing, a bend, a run inboard of
    // both cam chain runs, and a flange across the fore face onto the cast mouth
    hoseSupply: [
      { role: 'elbow', a0: 3.4, a1: 7.6, o0: 0.7, o1: 2.1, x0: 30.9, x1: 31.9 },
      { role: 'bend', a0: 6.5, a1: 9.0, o0: -0.5, o1: 2.1, x0: 30.9, x1: 31.9 },
      { role: 'run', a0: 7.0, a1: 13.0, o0: -0.5, o1: 0.5, x0: 22.35, x1: 30.9 },
      { role: 'flange', a0: 9.8, a1: 13.0, o0: -0.5, o1: 6.75, x0: 22.15, x1: 23.5 },
    ],
    // bolt-on return hose stub through the corridor outboard of the supply run
    hoseReturn: { a0: 24.4, a1: 25.2, o0: 1.0, o1: 1.35, x0: 28.3, x1: 31.35 },
    // the world-frame Y-cross: two arms off the stubs, a trough across the nose
    // centre and a drop that carries all the return water down into the thermostat.
    // The legs stand fore of x 31.0 so the supply run's outer corner shares no
    // quad with them - the only way around the thermostat runs back through iron.
    cross: [
      { role: 'arm-upper', sign: +1, a0: 12.0, a1: 19.4, o0: 12.8, o1: 17.8, x0: 31.0, x1: 31.6 },
      { role: 'arm-lower', sign: +1, a0: 7.0, a1: 12.4, o0: 9.4, o1: 14.2, x0: 31.0, x1: 31.6 },
      { role: 'arm-upper', sign: -1, a0: 12.0, a1: 19.4, o0: 12.8, o1: 17.8, x0: 31.0, x1: 31.6 },
      { role: 'arm-lower', sign: -1, a0: 7.0, a1: 12.4, o0: 9.4, o1: 14.2, x0: 31.0, x1: 31.6 },
      { role: 'trough', a0: -7.0, a1: 7.0, o0: 8.6, o1: 10.6, x0: 31.0, x1: 33.0 },
      { role: 'drop', a0: -3.0, a1: 3.0, o0: 6.3, o1: 9.0, x0: 31.0, x1: 31.6 },
    ],
    // the restriction: a housing across the drop with an open window smaller than it
    thermostat: { a0: -1.4, a1: 1.4, o0: 5.2, o1: 6.6, x0: 31.4, x1: 33.0 },
    thermostatOpen: { a0: -0.7, a1: 0.7, o0: 5.6, o1: 6.2, x0: 31.4, x1: 33.0 },
  },
  // what this row does NOT model, stated so the open gates are read for what they
  // are missing: the loop moves water only as far as geometry goes - the pump drive
  // is modelled since issue #40, the flow rate and temperature are not.
  pending: {
    drawnHoles: [],
    open: [
      'radiator - the loop has no heat exchanger, so the water returns to the pump as hot as it left',
      'coolant flow or temperature (the pump drive is modelled, how much water moves and what it costs in degrees is not)',
    ],
    issues: { pump: '#40', externalLoop: '#40', radiator: '#8', flowModel: '#8' },
  },
};
