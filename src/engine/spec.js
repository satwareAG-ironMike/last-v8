// 60 degree DOHC V12 - single source of truth for every dimension.
// Units: centimetres. Angles: degrees.
//
// World frame:  X = crankshaft axis (engine front at +X), Y = transverse, Z = up.
// Polar angle `az` is measured in the YZ plane from +Z toward +Y:
//   polarDir(az) = (0, sin az, cos az)
// A crank throw at az = 0 points straight up, az = 90 points to +Y (engine right).
//
// Bank R (cylinders 2,4,6,8,10,12) leans to +Y: bore axis az = +30.
// Bank L (cylinders 1,3,5,7,9,11) leans to -Y: bore axis az = -30.  -> 60 degree V.
// "outboard" of a bank = away from the V: +90 polar for bank R, -90 for bank L.
// Bank-local coordinates used throughout: `along` up the bore axis, `out` outboard.
//
// Why 60 degrees: six pins 60 degrees apart in azimuth, each shared by one L and
// one R rod, put a power stroke every 60 crank degrees (test/v12.test.mjs). The
// primary and secondary shaking forces of a 60 degree V12 also cancel as a set,
// which is why the counterweights stay small.

export const DEG = Math.PI / 180;

export const polarDir = (azDeg) => [0, Math.sin(azDeg * DEG), Math.cos(azDeg * DEG)];

export const BANKS = {
  R: { az: 30, outSign: +1, cyls: [2, 4, 6, 8, 10, 12] },
  L: { az: -30, outSign: -1, cyls: [1, 3, 5, 7, 9, 11] },
};

// ---- the X layout, derived once -------------------------------------------
// Six cylinder stations at the published pitch. Every fore/aft plane downstream
// (deck ends, main journals, cam bearings, the sprocket stack, the flywheel) is a
// function of this row: lengthening or shortening the engine is one edit here and
// nothing else, and no downstream plane may re-derive it by hand.
const PITCH = 11.0;
const SLAB = 4.5; // accessory-drive / bell-housing slab, symmetric fore and aft
// Twin-rod pin geometry: each pin carries one L and one R big end side by side.
// A 1.3 cm big end at +/- ROD_OFF spans s +/- 1.43, the webs stand off at WEB_IN,
// and the pin runs through both slabs to +/- PIN_WIDTH/2 (test/v12.test.mjs).
const WEB_IN = 1.55;
const WEB_OUT = 2.65;
const PIN_WIDTH = 2 * WEB_OUT; // pin ends flush with the outer faces of both webs
const ROD_OFF = 0.78;
// The counterweight is integral with the web pair, so its fore/aft half extent
// is the web pair's own: nothing sticks out past WEB_OUT into the end discs.
const COUNTER_LOBE_HALF_X = WEB_OUT;
export const STATIONS = [27.5, 16.5, 5.5, -5.5, -16.5, -27.5]; // front -> rear
/** Slab joints between two cylinder stations: where the interior main caps stand. */
export const STATION_JOINTS_X = STATIONS.slice(0, -1).map((s, i) => (s + STATIONS[i + 1]) / 2);
/** |x| where the deck slab ends (half a pitch beyond the outermost station). */
export const DECK_END_X = Math.abs(STATIONS[0]) + PITCH / 2;
/** |x| of the fore/aft end-disc outer faces: the flat the stand's jaws clamp. */
const END_X = DECK_END_X + SLAB;
/** Nose sprocket plane; everything cam-driven hangs off this. */
const SPROCKET_X0 = END_X + 2.3;
const OUTER_CAM_BEARING = DECK_END_X + PITCH / 2; // on the head casting's overhang past the end disc
/** The seven main bearing journals, front -> rear: five on slab joints, two in the end discs. */
export const MAIN_JOURNALS = [
  [STATIONS[0] + WEB_OUT - 0.05, END_X],
  ...STATION_JOINTS_X.map((j) => [j - 3.05, j + 3.05]),
  [-END_X, -(STATIONS[0] + WEB_OUT - 0.05)],
];
/** Main cap centres, front -> rear: one per journal, the end ones inside their disc. */
export const MAIN_CAPS_X = [DECK_END_X + 2.25, ...STATION_JOINTS_X, -(DECK_END_X + 2.25)];
/** Free x windows between adjacent main cap lugs - the stand's mount stations. */
const CAP_GAPS = MAIN_CAPS_X.slice(0, -1).map((c, i) => (c + MAIN_CAPS_X[i + 1]) / 2);

export const SPEC = {
  banks: BANKS,

  stroke: 8.0,

  crank: {
    radius: 4.0, // half stroke
    mainRadius: 2.7,
    pinRadius: 2.4,
    pinWidth: PIN_WIDTH, // pin ends s +/- 3.1; runs through both web slabs
    webIn: WEB_IN, // web slab occupies s +/- (1.55..2.65); rod gap is s +/- 1.55
    webOut: WEB_OUT,
    webThickness: 1.1,
    webHalfU: 2.6, // web half-width perpendicular to the throw direction
    // Each pin carries one L and one R big end side by side: the two 1.3 cm wide
    // big ends span s +/- 1.43 and the webs stand off at 1.55, so a pair fits a
    // pin with 0.13 cm of air per side and cannot rub a web (test/v12.test.mjs).
    rodOff: ROD_OFF,
    counterRadius: 6.3,
    counterLobeHalfX: COUNTER_LOBE_HALF_X, // one counter lobe per throw, keyed into both webs
    counterInnerR: 2.2,
    counterArcDeg: 150,
    noseRadius: 3.0,
    flangeRadius: 5.2,
    flywheel: { radius: 9.4, x0: -(END_X + 3.5), x1: -(END_X + 1.3), ringRadius: 9.95 },
    // 18-tooth drive sprocket at the nose; cam sprockets have exactly 2x the
    // teeth AND 2x the pitch radius -> the 2:1 half-speed law is machined, not
    // faked, and both sprockets share one chain pitch (2 pi pitchR / teeth).
    // bore: the turned-down spigot the bored 18-tooth lanes of this stack slide on.
    sprocket: { radius: 3.15, bore: 2.4, teeth: 18, pitchR: 3.45, toothH: 0.55, x0: SPROCKET_X0, x1: SPROCKET_X0 + 1.2 },
    // Absolute throw azimuth per station, front -> rear.
    // Six throws 60 deg apart in azimuth, one pin per station, both banks' rods
    // on it: with the 60 deg bank angle every power stroke lands 60 crank
    // degrees after the previous one, twelve to the cycle.
    pinAz: [330, 30, 90, 150, 210, 270],
    // rotation: az(throw) = pinAz - crankAngle  -> crank turns toward -Y at the top
    sense: -1,
  },

  rod: { length: 14.5, bigEndRadius: 3.1, bigEndWidth: 1.3, capRadius: 3.1, smallEndRadius: 1.7, beamWidth: 2.4 },

  // Skirt must clear the counterweight tips: at BDC the pin sits 10.5 up the
  // bore, the skirt bottom 10.5 - skirtLength = 6.5 > counterRadius + 0.15.
  piston: { radius: 4.95, compressionHeight: 3.9, crownThickness: 1.6, skirtLength: 4.0 },

  block: {
    deckA: 24.1, // crank centreline -> deck face, up the bore axis
    boreStartA: 5.5, // bottom of the bore tunnel
    boreRadius: 5.1,
    boreShellRadius: 5.3,
    linerWallCm: 0.15, // wall of the liner pressed into that shell: OD 5.45, the face the water land starts at
    stations: STATIONS, // front -> rear
    pitch: PITCH,
    crankcaseRadius: 9.4,
    caseOuterRadius: 11.6, // casting OD around the crankcase
    deckHalfWidth: 7.0,
    boreWallHalf: 5.35, // half width of the bore tunnel opening in the slab profile
    deckCornerR: 1.6, // deck corner radius (head bolt bosses)
    mainBossR: 4.6, // fore main bearing hole (nose journal passes it)
    aftMainBossR: 5.7, // aft main bearing hole (flywheel flange passes it)
    counterBayHalfX: STATIONS[0] + COUNTER_LOBE_HALF_X + 0.35, // every counterweight stays inside |x| < this, r <= counterRadius
    slabFront: SLAB, // accessory-drive slab, +X of the first station
    slabRear: SLAB, // rear main / bell housing slab, -X of the last station (symmetric)

    // ---- the two faces the test stand is allowed to bolt onto ----
    // panFlangeZ: top plane of the cast pan rails; panRailZ: their bottom face,
    // which is also the oil-pan's top face - the only flat plane under the block.
    panFlangeZ: -11.15,
    panRailZ: -11.6,
    panInset: 0.25, // the pan wall stands this far inboard of the pan-rail edge
  },

  head: {
    deckA: 24.1,
    seatA: 24.1, // valve seat face is the deck plane
    seatOffset: 3.12, // inboard(-) / outboard(+) of the bore axis
    valveAngle: 10, // valve axis tilt away from the bore axis, toward its cam
    stemToTip: 8.4, // seat -> valve tip along the axis, zero lift
    stemRadius: 0.34,
    headDia: { intake: 3.6, exhaust: 3.4 },
    headThickness: 0.7,
    guideLength: 3.0,
    // The face the cam grinds against: the published grind's contact patch
    // slides 1.7737 cm off axis at the nose of the closing ramp, and the A1-G1
    // bar keeps a flat follower with 0.15 cm edge reserve: 1.7737 + 0.15 ->
    // 1.95, the smallest 0.05 step that carries it. The 1.90 face this line
    // held before cannot carry ANY convex grind of the published lift/duration
    // (the least slide a convex profile reaches is 1.7632 cm, 0.15 short:
    // tmp/v12-342-2n-walk-probe.out). The guide lip below (2.15) and the head's
    // bucket bore (bucketBoreR 2.25) still lead the bore; the face stays inside
    // the skirt.
    bucketRadius: 1.95,

    bucketHeight: 1.6,
    shim: 0.3,
    camBaseRadius: 1.6,
    camJournalRadius: 1.75,
    camLobeWidth: 2.6, // extruded lobe thickness along the cam axis
    coverExtra: 3.4, // cam cover stand-off above the cam axis
    deckBoltRadius: 0.85,
    retainerGap: 0.4, // retainer thickness; spring top seat at stemToTip - retainerGap
    retainerRadius: 0.75,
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
    // ---- valve-row casting extents, derived from the bores and discs they hold
    // (issue #119: with the row spread wide enough for a plug channel the towers
    // are what stands beside it, so each one is published as its bore plus the
    // iron it keeps, and heads.js draws exactly that) ----
    seatMargin: 0.15, // seat insert OD over its own valve disc
    floorWall: 0.15, // iron the spring-seat floor casts outside the bucket bore
    collarWall: 0.55, // iron the bucket-bore collar casts outside its bore
    bossClr: 0.05, // cam-bearing running clearance inside each head boss
    coverPlate: 0.7, // cam-cover plate thickness; ceiling = top - coverPlate
  },

  // ---- spark plug: one published silhouette on every one of the twelve axes ----
  // Adapted from the V8's published plug (GATES rows P1-G5 / P1-G13, issue #11), not
  // copied: an M14-class plug is an M14-class plug, so the seven segments and their
  // radii carry over, while the SEAT PLANE is re-derived from this engine's own
  // planes below at PLUG_BOSS_A. Threaded reach 4.9 + shell 1.0 + nose 1.2 +
  // electrode 0.5 = 7.6 cm stand below the seat face. Hex corner radius 1.05 is
  // 2 x 1.05 x cos 30 = 1.819 cm across flats: an 18 mm AF plug.
  plug: {
    clr: 0.05,         // air the silhouette must keep against the parts it stands beside
    wallCasting: 0.25, // aluminium a head keeps around the bore it is machined into
    crownAir: 0.5,     // the plug's lowest point stays this far above the TDC crown plane
    seatOff: 3.5,      // consequence, not choice: see PLUG_BOSS_A below
    // The head iron the plug screws into: a boss cast in the slot between the two
    // valve towers of its cylinder, bored along the bore axis for the whole
    // threaded reach and counterbored for the hex. Its flange is overlapped into
    // both bucket-bore collars: on cyl 1 the collar iron stands 1.3610 cm off the
    // bore axis and the collar's machined bore face 1.9027, so a 1.75 flange is
    // fused 0.389 cm into cast iron while keeping 0.1527 cm of air from the bucket
    // bore it must not choke. The iron left beside the machined bore is 0.4021 to
    // the seat insert and 0.3757 to the spring floor, both over the 0.25 casting
    // wall (measured on the drawn meshes in tmp/v12-104-boss.out).
    boreR: 0.8,        // machined plug bore: thread 0.7 + 0.08 running fit
    wellR: 1.2,        // counterbore the plug's hex stands in: 1.05 corner + 0.15
    boss: { flangeR: 1.75, flangeLen: 1.0 }, // flange OD/height fused into the collars
    // The additive tip glow is a sphere of this radius standing on the spark gap (the
    // stack's lowest point) and faded by firingProgress over the burn window only. The
    // value is inherited from the V8's measured derivation; on THIS tree it is verified
    // by the glow law in test/plug.test.mjs, which measures the air the lit glow has
    // inside V12's own legal windows - cycle 720-advance..720 plus 0..burnDeg over
    // advance 0..maxTotalDeg = 0..40 - instead of repeating the V8's numbers.
    glowR: 0.4,        // floor: electrode.rTip 0.15, the glow must cover the live end
    thread: { r: 0.7, len: 4.9 },   // screwed into the head from the seat face down
    shell: { r: 0.58, len: 1.0 },   // smooth metal shell below the threads
    // Insulator nose standing in the combustion chamber between the two valve heads of
    // its cylinder, widest where it enters the bore mouth and tapering to the tip the
    // way a ground insulator does. The taper is what lets an M14 nose live between two
    // valve discs: the V8 measured a straight 0.45 cylinder standing 0.393 cm from a
    // valve head where the clearance law wants 0.50 (row P1-G13).
    nose: { r: 0.45, rTip: 0.3, len: 1.2 },
    // Live end: centre electrode and insulator tip, tapering to the spark gap.
    electrode: { r: 0.25, rTip: 0.15, len: 0.5 },
    hex: { r: 1.05, len: 1.6 },     // corner radius 1.05 -> 1.819 across flats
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
    // ---- exhaust: 6-into-1 header per bank, outboard ----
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
    exPrimaryR: 1.05, // primary tube, one per cylinder
    // Pair merges sit exactly midway between the two stations of each pair, so
    // every primary travels the same half pitch in x and all six come out the
    // same length. Derived from the station row: (27.5 + 16.5) / 2 = 22, etc.
    exMergeX: STATION_JOINTS_X.filter((_, i) => i % 2 === 0),
    exPairR: 1.5, // pair outlet: r^2 2.25 >= 2 primaries 2 x 1.1025 = 2.205
    // A merged collector has to pass the flow of ALL six primaries, so its area
    // is sized against 6 x the primary area, not against one of them:
    // 2.65^2 = 7.02 >= 6 x 1.05^2 = 6.62.
    exCollectorR: 2.65,
    exOutletR: 3.15, // bolt-on outlet flange disc at the collector end
    exOutletT: 0.9,
    shieldOut0: 17.6, // heat shield: outboard of every primary tube surface (15.25)
    shieldOut1: 18.2,
    shieldA0: 14.5, // shield span in along: starts outboard of the collector
    shieldA1: 30.0,
    shieldHalfX: 4.5, // one shield per pair merge, centred on it, wide enough to
    // cover both primaries of its pair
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
    // |out| = 5.28 + 2.85 = 8.13 measured), so its outboard wall sits at -11:
    // 2.9 cm of real air past the whole casting. A 60 degree bank is also much
    // narrower across the centre plane: a bank-local point (a, o) sits at
    // y = a sin 30 + o cos 30, so the bar's inner edge (33.5, -16.5) keeps 2.46
    // cm of air from the centre plane and 4.9 cm from its own mirror image.
    // Lower than this in `along` the bar would run into the other bank.
    plenumOut0: -16.5,
    plenumOut1: -11.0,
    plenumA0: 33.5,
    plenumA1: 40.0,
    plenumX: 30.0, // half length: 9.8 cm clear of the nose sprocket band
    plenumR: 1.4, // cast fillet of the plenum bar
    railAlong: 31.0, // fuel rail rides below + inboard of the plenum, out of its way
    railOut: -15.5,
    railR: 0.62,
    railX: 29.0, // past the end stations (27.5) so every injector has rail above it
    injR: 0.5, // injector body from the rail up-outboard into its own runner
    bracketX: [23.4, 24.6], // rail brackets cast into the plenum bar, hugging the rail
    bracketA: 1.2,     // bracket reach beside the rail in `along`
    bracketDrop: 1.1,  // how far below the rail axis its lower face sits
    bracketBite: 0.9,  // how deep it is cast into the plenum bar / starts into it
  },

  // ---- industrial test stand (routing re-solved for the six-station block;
  // tmp/stand-envelope-v12.mjs measures the frame against the rendered engine)
  // The engine is carried on two real casting interfaces only:
  //   A. the oil-pan flange - the block's cast pan rails (flat pads,
  //      |y| <= panFlangeHalfWidth(panFlangeZ), z panRailZ..panFlangeZ) and the
  //      pan side wall at |y| = panWallHalfWidth(): 6 mounts (3 per side under
  //      the longer pan), 2 clamp bolts each.
  //   B. the fore/aft end-disc flat x-faces at |x| = endDiscFaceX(): 4 locator
  //      jaws, one reaction frame per end, so crank torque has nowhere to go.
  // No cradle under the pan is possible: the pan bottom is z -14.6, its drain
  // plug reaches -15.05 and the floor is -16.5 - 1.45..1.90 cm of air. Every
  // frame member therefore travels the free lane floorZ..frameZ1 or the corridor
  // outside |x| > DECK_END_X, and the fore/aft frame has to dodge the rotating
  // hardware: nose stub r 3.0, sprocket drum r 4.0 beyond the end disc, flywheel
  // disc r 9.4 plus ring gear r 9.95. Non-mount members keep >= minAir of real
  // air; mounts mate. Every fore/aft number below derives from the station row.
  stand: {
    floorZ: -16.5, // test-cell floor plane: the stand's feet, nothing below
    frameZ1: -15.15, // top face of every frame beam (measured free lane ceiling)
    bedX: [-(END_X + 9.0), END_X + 9.0], // bed rails under the block, outboard of everything
    bedY: [13.2, 17.2],
    skidX: [-(DECK_END_X + 8.5), DECK_END_X + 8.5], // centre skid rails under the oil pan lane
    skidY: [4.4, 6.4],
    tieForeX: [END_X + 6.5, END_X + 9.0], // fore/aft cross ties: the frame's torsion box
    tieAftX: [-(END_X + 9.0), -(END_X + 6.5)],
    sideTieX: [DECK_END_X + 0.4, DECK_END_X + 2.4], // ties from each bed rail down to its skid rail
    // Mount stations along the pan flange: the midpoints between adjacent main
    // caps are the only x windows the cap lugs leave free (every cap lug reaches
    // exactly down to the pan-rail plane, so a mount may not share its x). Every
    // other gap is used, which keeps the row symmetric about the crank axis and
    // supports the longer casting at four points per side.
    mountX: [CAP_GAPS[0], CAP_GAPS[2], CAP_GAPS[3], CAP_GAPS[5]],
    postHalf: 1.5, // post: mx +/- postHalf
    padHalf: 2.5, // mount plate: mx +/- padHalf
    postY: [4.4, 6.4], // its bottom face sits on frameZ1 (derived), its top on padZ0
    padOutY: 6.4,
    padZ0: -12.6,
    colOutX: END_X + 1.1, // fore/aft locator pedestals, clear of the end disc
    colY: [13.2, 17.2],
    colZ1: -13.8, // their base is frameZ1 (derived), so they stand on the bed rails
    jawOutX: END_X + 0.5, // locator jaws clamping the end-disc faces; inboard face derived
    jawY: [6.0, 10.0],
    jawZ: [-12.6, -5.2],
    braceR: 0.55, // diagonal gusset per mount: buried in the bed rail, buried in the post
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
    // Solved against the measured engine+stand union bbox (x +-46.5, y +-30.66,
    // z -16.5..42.38 -> bounding sphere r 63.00, centre (0, 0, 12.94)): the target
    // IS that centre and the range is framingRange(r) with the published margin.
    // The direction is the original swept three-quarter view, kept so the home
    // framing still reads as the same test-cell photograph.
    homePos: [87.22, -120.78, 110.57],
    homeTarget: [0, 0, 12.94],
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

  // The two engine variants (issue #8 item 2, V12 form; test/ohv.test.mjs).
  // dohc is what this tree has drawn since v1.0.0. ohv is the variant slice
  // 2N machines: one central 24-lobe cam on the V bisector below the crank,
  // 2:1 off the crank, lifters on their offset-and-lean bores (2N-3c), the
  // valve lift handed over this lever ratio. drawn: true since 2N-5 - the
  // housing (2N-2), followers (2N-4a), rockers and covers (2N-4b), chain
  // drive (2N-4c) and oil network (2N-4d/e) all stand gated and labelled;
  // pendingHardware is the honest gap list and test/ohv.test.mjs refuses a
  // drawn flag beside a non-empty one.
  // camBelowCrankCm 10.40: the binding circle a shallow OHV cam collides with
  // is the ROD BIG END - crank radius 4.0 + rod bigEndRadius 3.1 = 7.1 cm
  // through a full 360 deg at every station - not the published 6.3
  // counterweight circle. At the first candidate 9.60 the lifter rim corner
  // stood 6.677, 0.423 INSIDE that circle, and the front-insert tunnel skin
  // reached -0.450 past it; at 10.40 rim clears +0.376, nose +0.900 and the
  // tunnel skin +0.350 (tmp/v12-383-2n2-stack-probe.out and the 2N-2 RED
  // record tmp/v12-385-2n2-housing-red2.out; test/ohv.test.mjs re-measures
  // both circles every run). The OHV grind reuses
  // valves.lobeNoseRadius at maxLift / rockerRatio: p 1.6107, float floor
  // 6.089e-9 cm, walk 1.1459 cm inside lifterFaceRadius less the 0.15 edge
  // reserve (tmp/v12-363 probe run, same records).
  variants: {
    dohc: { id: 'dohc', badgeWord: 'DOHC', centralCam: false, drawn: true },
    ohv: {
      id: 'ohv',
      badgeWord: 'OHV',
      centralCam: true,
      drawn: true,
      pendingHardware: [],
      rockerRatio: 1.5,
      camBelowCrankCm: 10.4,
      lifterFaceRadius: 1.7,
      // The lever iron the 2N-3 row solver reads (slice 2N-3, issue #8 item 2,
      // V12 form). padClr/shaftR: the shaft stands padClr above the highest the
      // valve tip ever reaches, with shaftR of its own iron; armMinValve/armMinCup
      // are declared grinder minima - a smaller lever is not manufacturable iron;
      // tiltCapDeg/tiltStepDeg bound the exhaust bore's outboard lean, which the
      // laws in test/ohv.test.mjs make mandatory: on the untilted bank azimuth the
      // exhaust lever degenerates (arm 0.003, tmp/v12-422-2n3-sweep.out) and the
      // same-side fixes close the valve instead of opening it
      // (tmp/v12-424-2n3-lever2.out). planeStepCm planes the search 0.05 at a
      // time like the tree turns; planeSearchCm how far above the minimum plane
      // it may climb; outboardMinCm how far the exhaust pushrod line must clear
      // the untilted bearing at the shaft plane (the valley band is the coolant
      // jacket's). rodTipClr: the air every rod keeps off the OPPOSITE valve tip.
      // The 2N-4a follower solids: the lifter body IS the published flat
    // follower face (head.bucketRadius 1.95) at the published bucket height,
    // running a 0.05 cm clearance in a 2.00 cm bore - inside the head's 2.25
    // bucket-bore lip row. The pushrod is a 0.8 cm steel rod; its drawn mesh
    // carries the whole deck-to-shaft-plane line ohvPushrods() publishes.
    // The 2N-4b rocker iron: shafts stand ON the 2N-3 rows (plane 33.672,
    // hubs 1.234 / 6.394) and span beyond the outermost stations (+-27.5),
    // the envelope measured in tmp/v12-447-2n4-envelope.out. The levers carry
    // the rows' own torque arms as perpendicular feet onto the rod line and
    // the valve axis; the covers close that swept iron at published air.
    rockerDrawn: {
      shaftR: 0.85, // drawn shaft under the published 0.9 cm bearing bore
      shaftFore: 28.75, // 0.05-step iron: past the +-27.5 station row
      shaftAft: -28.75,
      coverWall: 0.35,
      castAir: 0.5, // cover iron keeps half a cm off the swept lever iron
      cupBore: 1.0, // pushrod cup over the 0.8 cm rod
      leverR: 0.45,
    },
    follower: {
      // The 2N-3c offset-and-lean bore (issue #8 decision, probe series
      // v12-556/557/558): the bank-azimuth line through the cam axis stands
      // only D sin 30 = 5.200 cm off the crank axis, inside the 7.1 big-end
      // circle, and pure lean exhausts the 12 deg cap before the line clears
      // it. A flat-tappet bore need not pass over the cam axis at all: the
      // tangent-plane support holds for any PERPENDICULAR offset, so the line
      // leans AND stands off, its perpendicular becoming P = D sin psi + rho.
      // bodyR is the solved flange: the contact point stands rho off the line
      // centre and contactPatchCm of rim must remain outside it (law 2 of
      // test/ohv-sweep.test.mjs), so the flange shrinks 1.95 -> 1.75.
      bodyR: 1.75,
      boreOffCm: 1.3, // perpendicular stand-off of the bore line, outboard
      contactPatchCm: 0.4, // flange rim that must stay outside the contact point
      skirtR: 0.75, // guide barrel above the face
      flangeH: 0.5, // face slab thickness; all material above the contact
                    // plane, the valvetrain.js bucket pattern, so the lobe
                    // stays clear by the 2N-1 support law
      boreR: 2.0,
      boreClr: 0.25, // flange clearance in the machined bore: 2N-3c shrank the
                     // solved flange to 1.75, the bore row it runs in stayed
      bodyHeight: 1.6,
      rodR: 0.4,
      counts: { lifters: 24, pushrods: 24 },
    },
    rocker: {
        padClr: 0.4, shaftR: 0.9,
        armMinValve: 1.5, armMinCup: 1.0,
        tiltCapDeg: 12, tiltStepDeg: 0.5,
        planeStepCm: 0.05, planeSearchCm: 5.5, outboardMinCm: 0.5,
        rodTipClr: 0.6,
      },
    },
  },
  valves: {
    maxLift: 1.2,
    // The ground nose arc radius (issue #8 item 3, V12 form): the ONE machined
    // value the lobe's grinder exponent derives from (src/engine/timing.js
    // lobeNoseExponent), so it is stepped 0.05 cm like everything turned. v12
    // grinds the flattest nose the step allows, 0.05 - its 1.2 cm lift inside
    // the published 240 deg events needs the exponent's flank to close onto the
    // base circle fast: at v8's 0.40 grind the closing slope decays as
    // u^0.1195 and the lobe still stands 6.3e-4 cm proud of the base circle at
    // float64 precision (its zero-lift duration bleeds 6 cam deg:
    // tmp/v12-342-2n-walk-probe.out, tmp/v12-344-2n-contact-green.out), while at
    // p 1.2566 the same floor is 7.4e-8 cm (tmp/v12-345-2n-edge-probe2.out).
    // The cost is a 0.05 cm ground nose - positive curvature, the sharpest
    // convex grind this tree can lawfully claim, walk 1.774 cm measured.
    lobeNoseRadius: 0.05,
    // Cycle angles in CRANK degrees, c = 0 at power TDC:
    //   0..180 POWER | 180..360 EXHAUST | 360..540 INTAKE | 540..720 COMPRESSION
    // 240 deg duration, symmetric about the exhaust-stroke mid (270): the
    // 125..405 blowdown window leaves only ~0.75 mm between the exhaust valve
    // disc and the flat piston crown at overlap TDC - physically it would
    // clash. 145..385 keeps the same 265 deg event midpoint (the baked lobe
    // azimuth is unchanged) and restores >0.25 cm crown clearance.
    exhaustOpen: 145, // 35 deg before exhaust BDC
    exhaustClose: 385, // 25 deg after overlap TDC -> 240 deg duration
    intakeOpen: 340, // 20 deg before overlap TDC
    intakeClose: 580, // 40 deg after intake BDC    -> 240 deg duration
    // Overlap = 20 + 25 = 45 crank deg (the timing test window is 40..70).
    // Spring data. A compression spring is installed SHORTER than its free
    // length: freeLength - installed = the seat preload at zero lift.
    // Installed length = stemToTip - retainerGap - guideLength = 5.0 cm.
    springFreeLength: 5.2, // 0.2 cm seat preload
    springRadius: 1.35,
    springCoils: 7,
    springWireRadius: 0.22,
  },

  // ---- the cam chain the four DOHC camshafts ride (issue #124, row A1-G5 derived
  // for V12). The pitch is not here: it is fixed by the two published sprockets
  // (2 pi * 3.45 / 18 = 2 pi * 6.9 / 36 = 1.20428 cm), which is what v12.test.mjs
  // already pins. What this row publishes is the profile that has to fit the
  // published 0.3 cm chain band: two side plates plus the channel a tooth rides in
  // is 2 * 0.06 + 0.15 = 0.27, and the band leaves exactly 2 * bandClr = 0.03 of air
  // beside it, so four chains fill the 4 * 0.3 = 1.2 cm stack the sprocket row
  // publishes with nothing to spare. `toothW` is the tooth thickness that fits the
  // channel (channel - 2 * plateClr). Scale note, stated because it
  // is a compromise and not a measurement: a real 12 mm-pitch engineering chain is
  // about 10 mm wide across its plates, which will not fit four side by side into
  // the 1.2 cm sprocket stack this engine publishes.
  chain: {
    rollerR: 0.3, // chain roller riding in the machined tooth space
    gapClr: 0.1, // air the machined gap keeps around every roller
    hubClr: 0.15, // air between the machined gap floor and the web it hangs on
    band: 0.3, // one band's width in x = the cam band spacing
    plate: 0.06, // one chain side-plate layer; two run per band
    channel: 0.15, // inner width of the band: the sprocket tooth rides here
    toothW: 0.13, // sprocket tooth thickness in x = channel - 2 * plateClr
    plateClr: 0.01, // air between a tooth flank and its side plate
    bandClr: 0.015, // least air between a chain and what stands beside it in x
    guidePad: 0.9, // fixed guide shoe riding the inside of one chain span
    shoePad: 0.9, // tensioner shoe riding the outside of the other span
    tensionerR: 2.2, // idler the tensioned span bows around
    tensionerTravel: 1.2, // the idler arm's take-up: it must exceed the measured closure
  },

  cam: {
    halfSpeedRatio: 2,
    journalAft: -(OUTER_CAM_BEARING + 1.2), // continuous journal: aft bearing ... through all 4 sprocket bands
    journalFore: SPROCKET_X0 + 1.35, // lands 0.15 past the sprocket stack
    bearings: [
      OUTER_CAM_BEARING,
      DECK_END_X,
      ...STATION_JOINTS_X,
      -DECK_END_X,
      -OUTER_CAM_BEARING,
    ], // 9 journals per camshaft: one per slab joint, one per deck end, one per drive end
    bearingR: 2.05,
    bearingHalf: 1.1,
    // 36 teeth = 2x the 18-tooth crank sprocket; four flat chain bands on the
    // front face, each 0.3 cm wide, exactly filling the sprocket stack.
    sprocket: {
      teeth: 36,
      bore: 1.75, // = SPEC.head.camJournalRadius: the continuous cam journal runs through it
      pitchR: 6.9,
      toothH: 0.55,
      width: 0.3,
      bands: [0, 1, 2, 3].map((i) => SPROCKET_X0 + i * 0.3),
    },
  },

  // ---- ignition timing (Phase 2, the V12 form of row P1-G3/P1-G4): the base is
  // one named value, the two advance curves and the manifold load model keep every
  // breakpoint here. Carried from `v12.0.0`'s bare `ignitionAdvance: 14`, which this
  // block replaces so there is one authority for the spark, not two. The curve
  // shapes are ordinary small-block distributor behaviour: mechanical advance starts
  // just above idle and reaches its cap below mid-range, vacuum advance only lives at
  // part throttle, and a distributor carries a total-advance limit. On this engine the
  // ceiling is also a geometry law: 12 pulses 60 crank degrees apart, so a spark may
  // not be shifted 60 deg or more past the TDC it is timed to.
  ignition: {
    baseDeg: 14, // crank degrees BTDC the spark fires at idle - v12.0.0's value
    burnDeg: 20, // crank degrees the spark flash stays visible after power TDC
    maxTotalDeg: 40, // total-advance limit: base + centrifugal + vacuum is clamped here
    centri: { startRpm: 800, fullRpm: 3200, maxDeg: 18 },
    vacuum: { startKpa: 25, fullKpa: 60, maxDeg: 12 },
    // Manifold model: two documented corners, a linear blend between them.
    //   closed throttle - the deepest vacuum, falling away as rpm rises because
    //     the same charge must be pulled past the same plate more times a second.
    //   wide-open throttle - the manifold sits near atmospheric and only the
    //     induction pumping loss remains, which grows with rpm.
    // rpmRef: the crank speed both corners are measured at, so the blend is a
    // fraction of the product's own surface instead of a typed constant. It is the
    // same fact src/engine/animation.js publishes as RPM_MAX, and
    // test/ignition.test.mjs asserts the two names agree.
    vacuumModel: { atmKpa: 101.325, closedKpa: 88, closedFall: 0.25, wotLossKpa: 20, rpmRef: 4000 },
  },

  // Firing pulses exactly 60 crank degrees apart: 1-6-5-10-9-2-4-3-8-7-12-11.
  // The order is not typed in here: it is what timing.firingOrder() derives from
  // these power TDCs, and firingOrder() throws if any of them is not a physical
  // top dead centre of that cylinder's own crank throw. The per-column choice
  // (which rod of a pair fires in the first revolution, which in the second)
  // alternates banks, the closest a 6-pin 60 degree V can come to strict
  // alternation: two same-bank adjacencies are provably unavoidable, because the
  // two events of one pin are 360 degrees apart and therefore share a parity.
  cylinders: [
    { num: 1, bank: 'L', station: 0, powerTDC: 0 },
    { num: 2, bank: 'R', station: 0, powerTDC: 300 },
    { num: 3, bank: 'L', station: 1, powerTDC: 420 },
    { num: 4, bank: 'R', station: 1, powerTDC: 360 },
    { num: 5, bank: 'L', station: 2, powerTDC: 120 },
    { num: 6, bank: 'R', station: 2, powerTDC: 60 },
    { num: 7, bank: 'L', station: 3, powerTDC: 540 },
    { num: 8, bank: 'R', station: 3, powerTDC: 480 },
    { num: 9, bank: 'L', station: 4, powerTDC: 240 },
    { num: 10, bank: 'R', station: 4, powerTDC: 180 },
    { num: 11, bank: 'L', station: 5, powerTDC: 660 },
    { num: 12, bank: 'R', station: 5, powerTDC: 600 },
  ],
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

/**
 * Bank-local `along` of the seat face every plug's hex stands on. Derived from this
 * engine's own planes rather than picked: the live end must hang SPEC.plug.crownAir
 * above the flat-crown TDC plane (crank.radius + rod.length + piston.compressionHeight
 * = 22.40) and the four in-head/in-chamber segments measure 7.60, so the seat face sits
 * at 22.40 + 0.50 + 7.60 = 30.50 - which is head.railTopA 27.00 + SPEC.plug.seatOff 3.50.
 * test/plug.test.mjs pins both readings of that one fact. v12.0.0's head build casts no
 * plug boss and machines no plug bore at that plane, exactly the missing casting issue
 * #11 files for the V8; the aluminium-wall law the V8 gates there is therefore not
 * ported here, and the gap is filed as its own issue rather than written around.
 */
export const PLUG_BOSS_A = H.railTopA + SPEC.plug.seatOff;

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

/** X positions of the main bearing caps are derived at the head of this file
 * (MAIN_CAPS_X): one cap per main journal, interior caps on the slab joints. */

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

// ---- the cam bearing stack (issue #125; row A1-G7 in its V12 form) -----------
/**
 * The camshaft journal is the bearing surface, so this row publishes walls only:
 * journalR -> +oilFilm -> the shell's inside face -> +shellWall -> the line-bored
 * head bore -> +castWall -> the boss face src/render/heads.js casts. `boreR` is the
 * 2.05 SPEC.cam.bearingR this tree already machines in every head boss, re-derived
 * from the journal plus the two walls, so the running clearance is a film under a
 * replaceable shell and never a number typed between shaft and casting.
 *
 * Why a shell under a split cap and not the full 360 deg collar this build draws at
 * all 4 x 9 stations: the published lobe nose reaches camBaseRadius 1.60 +
 * SPEC.valves.maxLift 1.20 = 2.80, which is 0.70 cm wider than the 2.10 bore, so no
 * shaft can be pushed through a collar at that station. The V8 measured the same
 * fact and closed its row A1-G7 on exactly this stack (647db5d
 * test/valvetrain.test.mjs:122-131); the nose is re-measured here on this tree's own
 * lobe profile, and src/engine/bearings.js derives every radius from these walls.
 */
const BRG_JOURNAL_R = SPEC.head.camJournalRadius; // 1.75: the continuous journal all four sprockets are bored onto
const BRG_FILM = 0.04; // hydrodynamic film the journal rides on
const BRG_SHELL_WALL = 0.26; // replaceable shell: 1.79 inside, 2.05 outside against the bore
/**
 * Where the published cam riser arrives off its own cam line: `OIL_CAM_FEED_OUT`
 * outboard of the cam line, at along `OIL_CAM_FEED_A` on the machined 2.10 bore face. The
 * oil row publishes the same two stands (SPEC.oil.camFeedOutOff / camFeedTopA), so the
 * bearing row and the oil row read one measurement: src/engine/bearings.js turns this
 * arrival into the azimuth each shell half is drilled at.
 */
const OIL_CAM_FEED_OUT = 0.9; // measured: inside the drawn column, 1.62 cm clear of the nearest drawn fastener
const OIL_CAM_FEED_A = camAxisBank('L', 'intake')[0] - (BRG_JOURNAL_R + BRG_FILM + BRG_SHELL_WALL + SPEC.head.bossClr + 0.3); // 33.1945
SPEC.cam.bearing = {
  journalR: BRG_JOURNAL_R,
  oilFilm: BRG_FILM,
  shellWall: BRG_SHELL_WALL,
  boreR: BRG_JOURNAL_R + BRG_FILM + BRG_SHELL_WALL, // 2.05 = SPEC.cam.bearingR, pinned by test/oil.test.mjs
  boreClr: SPEC.head.bossClr, // 0.05: the head casts a 2.10 bore around the line-bored shell
  castWall: 0.75, // head casting between the 2.10 bore and the 2.85 boss face
  half: SPEC.cam.bearingHalf, // 1.1 shell width along the cam axis
  bandHalf: 0.55, // each shell half is bored full width at its end bands; the oil way is drilled in the middle band
  oilHoleR: 0.1, // radial oil way drilled through every shell: no wider than SPEC.oil.feedDrill
  oilBandDeg: 13, // azimuth the drilled band covers around the published oil azimuth
  oilFeed: { outOff: OIL_CAM_FEED_OUT, topA: OIL_CAM_FEED_A }, // where a cam riser arrives off its own cam line; src/engine/bearings.js camOilAz() derives the drilled azimuth of each shell half from it (0 deg crown-ward, 180 deg deck-ward)
  capBoltR: 0.24, // cap bolt hole machined through both cradle tabs
  capBoltAcrossR: 0.52, // cap bolt head across flats
  tunnelStand: 0.15, // the machined tunnel is bored this past each shell end: the axial shoulder a pressed shell locates against
  capTabFuse: 0.2, // a tab pad is cast this far into the column OD band, so it is fused iron and not a pad resting on it
  capBoltWall: 0.3, // tab metal between a cap bolt hole and the column OD face, and between it and the tab edge
  capTabH: 1.9, // tab height along the bolt axis; a cap bolt clamps 2 x (this + tabInset)
  capTabInset: 0.15, // machining inset: tab width off the shell width, and tab stand-off off the split plane
  wrenchClr: 0.35, // socket body outside the cap bolt head: the wall a cap bolt is turned under
  noseReach: SPEC.head.camBaseRadius + SPEC.valves.maxLift, // 2.80 > the 2.10 bore: the whole reason for the split
};

/**
 * The axial clamp each tunnel end closes against (issue #125 H2e). `tunnelStand` above
 * names the stand the machined window gives each shell end and says it is "the axial
 * shoulder a pressed shell locates against"; this is what stands in it. The window is
 * bored at the tunnel line over the bearing width and the last `endClamp` of that width
 * at the shell's own inside face (journal + film), so the shoulder backs the whole shell
 * wall and the 1.75 journal keeps its 0.04 film clear of the face - a shoulder bored at
 * the tunnel line instead would press on nothing, and one bored deeper than the shell
 * bore would be a bushing. `endClr` is the axial play the shell is left.
 *
 * Measured on the drawn tree against what stands beside such a band: 0.0200 cm off each
 * end of its own shell, 0.0400 cm off the drawn 1.75 journal, 0.1408 cm off the drawn cam
 * sprockets, 0.3742 cm off the drawn chain, 2.9500 cm off the nearest drawn lobe and
 * 0.8347 cm off the nearest drawn oil way - tmp/v12-6r-h2e-probe.out output-sha256
 * 131b1789c6cedfc14d48a5f7373f2f1693a40d5e5847896abac8671b924d80c0.
 */
SPEC.cam.bearing.endClamp = 0.13; // cast band width at each tunnel end: 1.3 mm of annular locating face
SPEC.cam.bearing.endClr = 0.02; // axial play left per shell end; endClamp + endClr is the tunnelStand above
SPEC.cam.bearing.clampFuse = 0.05; // the bore band runs this far into the clamp band, so the step is one continuous machined bore and not two faces meeting in it

// ---- the oil system's published contract (issue #125; row A1-G10 in V12 form) --
/**
 * Every stand below is a measured stand, not a typed one. test/support/oil-iron.mjs
 * describes each drawn casting solid once from these same published values, warrant()
 * proves that map against the drawn tree (289 analytic solids, 1430 drawn meshes, 217
 * warranted, worst bbox delta 0.129 cm), and each way was then sampled along its own
 * axis at its own drilling radius against the union of the casting plus the volumes no
 * drilling may enter (the 7 main shells, the 12 press-fit liners, and every drawn
 * fastener instance the head and manifold bolt rows index). Record:
 * tmp/v12-4m-published.out output-sha256
 * 5e2451285d93c84a63e2b5abfb1d7b30f2208f0ffb0bc6bd29086a3f01d141ac - 2113 published
 * drilling samples, every one inside casting iron, nearest liner 0.72, nearest drawn
 * fastener 0.83, worst iron ball on any way 0.30.
 *
 * What those samples rejected, and what this row therefore does not publish: an inboard
 * flank riser (30 of 32 samples clear, then the opposite bank's press-fit liner sits
 * 0.00 cm off the drill from along 9.50 up), a head gallery at the rail top 26.30 or
 * above (120 breaches of the drawn head bolts, nearest 0.00), the same gallery 0.60
 * lower at 24.40 (iron only 0.20 around the way), and a gallery segmented between
 * adjacent head bolts (11..13 samples per segment, worst ball 0.20). The inboard head
 * rail is fed only through the fore/aft crossovers.
 */
const OIL_WALL_MIN = 0.6; // least casting wall a bored way leaves to the face it opens onto
// The main bearing shell stack (issue #47 v12 port): journal + film + wall is the
// bore src/render/block.js machines and src/render/machining.js parts at.
const MAIN_SHELL_FILM = 0.05; // the oil film between the 2.7000 journal and the shell
const MAIN_SHELL_WALL = 0.7; // the shell wall itself: OD 3.4500, the seat bore line
SPEC.oil = {
  // the main gallery: one bore along x, mid of the casting wall band around the crankcase
  galleryR: (ID + OD) / 2, // 10.50 = mid of the 9.40..11.60 band; 321/321 samples hold it
  galleryWallMin: OIL_WALL_MIN, // 0.60 cm of wall left to the drum OD and to the crankcase ID
  galleryDrill: 0.5, // 321/321 samples hold it in the 2.20 cm band this block casts
  galleryHalfX: DECK_END_X - 1, // 32.00: the gallery stops 1.0 inside each block end face
  // the radial feed ways, every one bored at its published drill radius
  feedDrill: 0.3,
  riserDrill: 0.25,
  mainShellR: SPEC.crank.mainRadius + MAIN_SHELL_FILM + MAIN_SHELL_WALL, // 3.45: the bore src/render/block.js machines for a main shell
  mainStandOff: 0.3, // = feedDrill: the feed cap face stands on that shell, opening onto the journal
  flankOut: (SPEC.block.boreWallHalf + SPEC.block.deckHalfWidth) / 2, // 6.175: mid of the drawn support-column band
  headGalleryA: SPEC.block.deckA + SPEC.head.gasketT + 0.75, // 25.00: 0.75 into the head deck face, 0.83 clear of every drawn head bolt
  headGalleryOut: (SPEC.head.gasketId + SPEC.head.gasketOd) / 2, // 6.25: mid of the clamping band the rails are machined in
  camFeedOutOff: OIL_CAM_FEED_OUT, // |out| a cam riser stands off its own cam line: inside the drawn column, 1.62 clear of the nearest drawn fastener
  camFeedTopA: OIL_CAM_FEED_A, // 33.1945: the riser cap lands on the machined 2.10 cam bore; SPEC.cam.bearing.oilFeed is the same stand, and it is where each shell's oil way is drilled
  crossoverX: DECK_END_X - 0.5, // 32.50: through the fore/aft port bulkhead, 0.90 clear of a liner
  // the sump: pickup and pump stand in pan air, their discharge is bored into the drum
  panDepth: 3, // src/render/block.js:137 draws the oil pan from its floor up to the pan-rail face
  pickupX: 18,
  pickupClr: 0.7, // the pickup screen hangs this far above the drawn pan floor
  pumpClr: 1.6, // the pump body stands this far off the floor, 1.40 below the 11.60 drum OD
  sumpDischargeXs: [0, 12, 18, 24], // bored radially in from the 11.60 drum OD to the gallery: 4/4 hold 0.3
  // The OHV variant's own gallery half (slice 2N-4d, issue #8 items 2/5). The
  // centreline gallery above cannot exist in this variant: it stands 0.100 cm
  // off the cam axis, inside the 2.60 cam tunnel bore, and a stand clear of the
  // boss skin on that height leaves only 0.194 cm to the drum OD - under the
  // galleryWallMin every bored way keeps. The mid-band radius is the first
  // wall; the skin wall is the floor of the travel ohvGalleryStand() slides
  // along the band; these are the walls that solution publishes and
  // test/ohv-oil.test.mjs measures.
  ohv: {
    skinWallCm: 0.3, // gallery drilling face to the boss skin envelope: at least 3.75 = 2.95 + 0.5 + 0.3 off the cam line
    // 2N-3c: the bores now lean to psi 39/42 and stand off, so the followers'
    // travel envelope swings toward the band; the stand ohvGalleryStand()
    // derives slides DOWN the mid-band circle (its distance off the cam axis
    // grows, its band radius never moves) until the gallery surface keeps this
    // air from both bucket rows over the full lift.
    galleryFollowerAirCm: 0.35,
    // the skirt/stand relief: the drawn clamp-bolt line (tip |y| 2.6 at boltZ)
    // cuts the boss skin - 192 vertices, closest at r 2.8763 - so the variant
    // machines a window per clamp station, floor 0.15 off the skin
    reliefCutCm: 0.15,
    reliefFloorWallCm: 0.2, // the floor 2.80 keeps this over the 2.60 tunnel bore
    reliefAirCm: 0.05, // measured air off the floor to the drawn bolt iron: 0.0763
    feedStandOffCm: SPEC.cam.bearing.oilHoleR / 2, // the 8M-d/8O-a half-in stand: the oil way opens onto the face it feeds
  },
};

// The main bearing shell's own stack (issue #47 v12 port, slice 12A): the film and
// wall behind the 3.4500 mainShellR above, now published as its own row so
// src/render/block.js machines the shell from numbers instead of inline literals.
SPEC.oil.mainShell = { filmCm: MAIN_SHELL_FILM, wallCm: MAIN_SHELL_WALL };

/**
 * The main bearing seat and its carriers (issue #47 v12 port, slices 12A/12B).
 *
 * Ask 1: a closed 360 deg main shell cannot reach its journal along x - on the drawn
 * crank the first iron inside the (2.75, 3.45) assembly annulus stands at column
 * 37.00 nose-stub fore of station 35.25 and at -37.50 flywheel-flange aft of station
 * -35.25, and webs close every interior journal from both sides (tmp/v12-47-room.out
 * dfb55cf925668f978109f9846c940a70d54227242bbdb08f3a1051e9195d951e). Each shell is
 * therefore machined as two halves parted at the horizontal line-bore plane - az 90
 * in this tree's polar convention (azimuth from +Z toward +Y), the same plane v8
 * published as psi 0. The published feed azimuth is az 180 (src/engine/oil.js
 * mainFeeds), 90 deg clear of the gap at both ends of the plane, so no oil way is
 * halved: v8 measured the same for both its builds at psi 270.
 *
 * Ask 4: the neck tower's flat top stood at |z| 3.3500 against the 3.4500 shell bore
 * with the casting 0.1000 cm inside it (measured: tmp/v12-47-room.out, all five
 * interior mains at az 180.0000). The seat is now machined: src/render/machining.js
 * seatCutNeckX cuts the arc at the published bore, the measured depth below the
 * unmachined casting plane is boreCm - castTopCm, and the arc is the 27.6575 deg
 * crossing 2*acos(3.3500/3.4500) of that plane with that bore.
 */
SPEC.block.mainSeat = {
  boreCm: SPEC.oil.mainShellR, // 3.4500: the line-bored seat for a main shell
  castTopCm: 3.35, // src/render/block.js mainCapLug()-top neck: the unmachined casting plane
  interferenceCm: 0, // machined: the carrier stands this far inside the seat bore - nothing
  measuredDepthCm: SPEC.oil.mainShellR - 3.35, // 0.1000: measured drop from the casting plane to the seat face
  splitPlaneAzDeg: 90, // the horizontal parting plane: az from +Z toward +Y
  partGapDeg: 1.0, // angular gap per parting end; at bore 3.45 one gap is 0.0602 cm of arc
};

/**
 * The saddle for the upper half of an interior main bore (issue #47 ask 3, v12 form):
 * nothing cast stands over the five interior mains, so a carrier is built there -
 * a housing of the house bearing-wall thickness on the seat line plus ribs to the
 * crankcase drum wall. Rib windows are the azimuth runs measured through the drawn
 * casting between the liner-tube columns and the support columns: at every interior
 * main and every band x the path from the shell OD to the drum face at 9.40 is clear
 * over these runs and anchored into the wall iron above it (same probe record as
 * above; windows inset 0.5 deg from the measured open runs, which quantised at 0.5).
 */
SPEC.block.mainSaddle = {
  housingWallCm: SPEC.cam.bearing.castWall, // 0.75: the house bearing-wall casting
  ribOutR: SPEC.block.caseOuterRadius - 0.1, // 11.5: into the drum wall (9.40 face), 0.1 under the skin
  ribWindowsDeg: [[-42, -18], [-2, 2], [18, 42]], // measured open runs, upper half only
};

/**
 * The V12 water jackets and the coolant that keeps going through the heads (issue #125,
 * slice 2M, derived from issue #8 row A1-G4 as v8 closed it at 647db5d).
 *
 * Like SPEC.oil, this table only routes and dimensions cavities: it adds no geometry of
 * its own, and src/render/coolant.js will draw exactly what src/engine/coolant.js publishes
 * from it. Every value below is either a published casting plane read off this file or a
 * cast wall the row claims, and the geometry they place was measured against the drawn iron
 * before a single number was written down:
 *
 *   jacket band  tmp/v12-219-jacket-walk2.out (six-face walk out of every face in 0.02 cm:
 *                land 0.41, skin 0.47, crown 1.01, floor 1.95 at its thinnest, both ends
 *                0.45 or more, nothing anywhere under 0.25),
 *                tmp/v12-223-window-inside.out (65340 samples inside the band: 100.00 %
 *                casting iron, nearest off-limits volume 0.60 cm),
 *                tmp/v12-222-window-hardware3.out-window-hardware3.out (0 drawn functional parts inside the
 *                valley window against 12 oil flank risers inside the outboard one - that
 *                census is why this build casts one band per bank side and not three)
 *   head trough  tmp/v12-239-head-fit4.out (the rail band is whole at a 24.40..24.55 and
 *                splits into 0.60 / 0.65 cm slivers at the oil gallery level 24.60..25.40),
 *                tmp/v12-250-trough-tall.out (the published shape, all six troughs of each
 *                bank four ways at a 24.375..24.575: 100 % iron interior, 0 samples in open
 *                air, gallery cavity 0.125 cm, head deck face 0.125 cm, gasket row 0.125,
 *                liner 0.49, cam feed cavity 0.70, seat row 0.78, valve row 0.94, head bolt
 *                1.43), tmp/v12-247-trough-pockets.out (the same six at a 24.40..24.55)
 *   feed bore    tmp/v12-240-leg-open.out-leg-open.out (no bore 0.35 cm or wider reaches the pocket above
 *                the gallery: -0.21 into the oil cavity, or 264 samples in open air past
 *                out 7.00, so the head passage is a deck-level trough under that gallery),
 *                tmp/v12-241-riser-scan.out-riser-scan.out plus tmp/v12-246-riser-mid.out-riser-mid.out (the 0.70 cm bore
 *                is legal at every one of the 12 cylinder stations: fore run x 22.82..32.02,
 *                aft mirror, and four runs x 0.80..10.20, 11.80..21.20 and their mirrors
 *                between the cam feed riser cavities at x 0, +-11, +-22).
 *
 * The walls come in two kinds, the way v8's do: the placement walls (landInCm, skinCm,
 * bayClrCm, deckBandCm, floorClrCm, railClrCm, throatCm) say where a cavity sits and are
 * measured to the drawn face, the closure claims (wallMinCm, floorWallCm) say what the row
 * guarantees and are each published thinner than the iron the walk found behind that face.
 */
// The V12 coolant walls, written ONCE (issue #125 slice 2M). Every plane in the table below is a
// published casting plane plus one of these, so editing a wall moves the water it places instead of
// leaving the cavity where it was while the table starts claiming something else: the first draft
// typed each wall twice and the warrant controls read a clean pass on a 0.45 -> -0.2 skin edit
// (tmp/v12-288-W1-open-air.out). Placement walls are measured to a drawn face; the closure claims
// are each published thinner than the iron the walk found behind that face.
const COOLANT_WALLS = {
  land: 0.4, // cast land between the press-fit liner OD and the water (walk 0.41)
  skin: 0.45, // casting skin between the water and the valley face of the block (walk 0.47)
  bay: 0.3, // cast end wall between the jacket and the counter bay mouth
  deckBand: 1.0, // iron between the jacket crown and the machined deck face (walk 1.01)
  floorClr: 0.4, // between the jacket floor plane and the crankcase drum it stands over
  railClr: 0.125, // between the trough roof and the head oil gallery cavity it passes under
  throat: 0.125, // feed throat bored down from the head's own deck face into the trough
  railWall: 0.35, // between the trough and the machined inboard face of the head's clamping rail (walk 0.37)
  wallMin: 0.25, // least wall any jacket or trough face may claim (thinnest walk 0.37)
  floorWall: 1.5, // wall behind the jacket floor: the walk measured 1.95 at its thinnest
  bandMin: 0.2, // the narrowest way this row is willing to call a passage
};
SPEC.coolant = {
  // ---- placement walls: where the cavity sits, measured to the drawn face ----
  landInCm: COOLANT_WALLS.land,
  skinCm: COOLANT_WALLS.skin,
  bayClrCm: COOLANT_WALLS.bay,
  deckBandCm: COOLANT_WALLS.deckBand,
  floorClrCm: COOLANT_WALLS.floorClr,
  railClrCm: COOLANT_WALLS.railClr,
  throatCm: COOLANT_WALLS.throat,
  railWallCm: COOLANT_WALLS.railWall,
  // ---- closure claims: each one thinner than the iron measured behind that face ----
  wallMinCm: COOLANT_WALLS.wallMin,
  floorWallCm: COOLANT_WALLS.floorWall,
  bandMinCm: COOLANT_WALLS.bandMin,
  // ---- the planes the passages are bored between ----
  linerOdCm: SPEC.block.boreShellRadius + SPEC.block.linerWallCm, // 5.45: liner OD in the bore wall column
  waterInCm: SPEC.block.boreShellRadius + SPEC.block.linerWallCm + COOLANT_WALLS.land, // 5.85 off the bore axis
  waterOutCm: SPEC.block.deckHalfWidth - COOLANT_WALLS.skin, // 6.55, under the casting skin
  jacketFloorA: SPEC.block.caseOuterRadius + COOLANT_WALLS.floorClr, // 12.0 up the bore axis, clear of the drum
  jacketCrownA: SPEC.block.deckA - COOLANT_WALLS.deckBand, // 23.1, below the deck band
  jacketXHalfCm: SPEC.block.counterBayHalfX - COOLANT_WALLS.bay, // 30.2, inside the counter bay mouths
  deckA: SPEC.block.deckA, // 24.1: the block face a riser is bored up to
  headFloorA: SPEC.block.deckA + SPEC.head.gasketT, // 24.25: the head's own deck face
  headTroughFloorA: SPEC.block.deckA + SPEC.head.gasketT + COOLANT_WALLS.throat, // 24.375: one throat above the head deck face
  headCrownA: SPEC.oil.headGalleryA - SPEC.oil.feedDrill - COOLANT_WALLS.railClr, // 24.575: one roof under the gallery cavity floor
  headTroughHalfXcm: 4.5, // a trough spans its own cylinder station +- 4.5, inside the measured legal runs
  portHalfXcm: 0.35, // the 0.70 cm feed bore tmp/v12-241-riser-scan.out and tmp/v12-246-riser-mid.out scanned as legal
  // ---- the bands each bank casts water in ----
  // filled in right below from the two published water planes, so a band and the planes it is made
  // of cannot end up being different numbers
  bands: [],
  // what this row does NOT model, stated so the open gates are read for what they are
  // missing rather than as a closed jacket (the way v8 writes its own list).
  pending: {
    drawnHoles: [],
    open: [
      'outboard band: 12 drawn oil flank risers occupy out 5.85..6.55 at a 12..23.1 (tmp/v12-222-window-hardware3.out), so this build waters the valley half of each bore only and widening it is an oil re-layout, not a coolant number',
      'the pocket above the head oil gallery (a 25.45..25.85, 100 % iron in tmp/v12-231-head-window.out) is provably there, but no bore 0.35 cm or wider reaches it without cutting the gallery cavity or breaking out of the casting (tmp/v12-240-leg-open.out)',
      'trough depth: the published head oil gallery (axis SPEC.oil.headGalleryA 25.00 bored at radius SPEC.oil.feedDrill 0.30) and the head gasket leave 0.45 cm, so with the 0.125 cm wall this slice measures against the trough is exactly bandMinCm 0.2 cm tall and its roof and floor walls sit at that 0.125 cm minimum; deepening it means moving SPEC.oil.headGalleryA and re-proving the oil laws, which is an oil re-layout, not a coolant number',
      'water pump', 'thermostat', 'radiator and hose routes', 'jacket drain',
      'coolant flow or pressure (nothing in SPEC models a pump drive or a temperature)',
    ],
    issues: { outboardBand: '#125', headPocket: '#125', pump: '#125', externalLoop: '#125' },
  },
};
// the one band each bank side casts water in, spelled out of the two published water planes
SPEC.coolant.bands.push({ id: 'valley', o0: -SPEC.coolant.waterOutCm, o1: -SPEC.coolant.waterInCm });
