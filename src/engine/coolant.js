// The V12 coolant network - issue #125 slice 2M, derived from issue #8 row A1-G4 as v8 closed it
// at 647db5d and adapted, not merged (see test/coolant.test.mjs for what differs and why).
//
// One jacket per bank side in the valley half of the wall band, one feed bore per cylinder up
// through the block deck and the gasket hole, and one deck-level trough per cylinder head bored
// under the published head oil gallery. Every passage is a chain of legs, one leg per casting it
// is bored in, each leg a window in its bank's own frame (a up the bore axis, o outboard, x along
// the crank axis) derived from SPEC.coolant. src/render/coolant.js draws exactly these windows.
//
// Nothing here reads the render tree. The iron these legs are bored in, and the iron standing
// behind every wall claim below, is measured by test/support/coolant-iron.mjs through the same
// analytic map the oil laws use (test/support/oil-iron.mjs), and the claims were set from runs
// recorded before this file existed:
//   jacket   tmp/v12-219-jacket-walk2.out six-face walk: land 0.41, skin 0.47, crown 1.01, floor 1.95 min,
//            ends >= 0.45;  tmp/v12-223-window-inside.out 65340 interior samples, 100.00 % casting iron
//   trough   tmp/v12-250-trough-tall.out four ways per pocket at a 24.375..24.575: floor 0.14, crown 2.45 to the
//            rail top face and 0.125 to the gallery cavity, rail side 0.37, skin side 0.47
//   feed bore tmp/v12-241-riser-scan.out fore and tmp/v12-246-riser-mid.out fore-middle-aft: 0 of 540 samples in open air at
//            every cylinder station, worst clearance 0.15 against the gallery cavity
// Each wall published below is the wall the row CLAIMS and every one of them is thinner than the
// iron that measured behind it.
//
// What is NOT here, stated rather than hidden (SPEC.coolant.pending):
//   nothing moves this water - no pump, no thermostat, no radiator or hose route, no drain;
//   the outboard half of each bore stays dry cast iron because the merged oil network's 12 flank
//   risers stand in that band (tmp/v12-222-window-hardware3.out);
//   the cavities are cast, not machined, except the feed throats, which open at a deck face.
import { SPEC } from './spec.js';

const B = SPEC.block;
const C = SPEC.coolant;

const BANKS = ['L', 'R'];

/** The window of one jacket band: the wall band this bank side carries water in. */
export const jacketLeg = (band) => ({
  a0: C.jacketFloorA, a1: C.jacketCrownA, o0: band.o0, o1: band.o1,
  x0: -C.jacketXHalfCm, x1: C.jacketXHalfCm,
});

/**
 * The walls a jacket is closed by. Every name says which casting face it is measured to, never a
 * left/right that flips between the banks: `skin` is the block's outer face on the valley side,
 * `land` the press-fit liner, `rail` the machined inboard face of the head's clamping rail.
 */
export const jacketWalls = () => ({
  floor: C.floorWallCm, // 1.5 of iron below the floor plane (walk 1.95 at its thinnest)
  crown: C.deckBandCm, // 1.0 up to the machined deck face (walk 1.01)
  skin: C.skinCm, // 0.45 to the casting skin (walk 0.47)
  land: C.landInCm, // 0.4 to the liner OD (walk 0.41)
  x0: C.bayClrCm, // 0.3 of end wall before the counter bay mouth opens
  x1: C.bayClrCm,
});

/** The walls of the block half of a feed bore: the same band, climbed through the deck band. */
const boreBlockWalls = () => ({
  skin: C.skinCm, land: C.landInCm, x0: C.wallMinCm, x1: C.wallMinCm,
});

/** The walls of the head half (the throat): it opens at the head deck face, so no floor claim. */
const boreHeadWalls = () => ({
  skin: C.skinCm, land: C.railWallCm, x0: C.wallMinCm, x1: C.wallMinCm,
});

/**
 * The walls of a cylinder-head trough, every face claimed against tmp/v12-250-trough-tall.out.
 * No floor claim: the trough's floor plane is where its feed throat arrives, so that face is a
 * joint inside the casting, not a wall - the continuity law in test/coolant.test.mjs is what proves
 * the throat tops out exactly there. What the walk measured below the floor plane (0.14 cm of head
 * iron down to the head's own deck face) is the material the throat is bored through, not a wall.
 */
const troughWalls = () => ({
  crown: C.railClrCm, // 0.125 up to the head oil gallery cavity (walk 0.125)
  skin: C.skinCm, // 0.45 to the rail's outboard face (walk 0.47)
  land: C.railWallCm, // 0.35 to the rail's machined inboard face (walk 0.37)
  x0: C.wallMinCm, x1: C.wallMinCm, // iron for at least 5.99 behind every sampled point (walk)
});

/**
 * @param variantId 'dohc' - this tree builds one variant today; the OHV block of issue #108 gets
 *   its own jacket band when the cam moves into the V, so the argument is here and refuses
 *   anything the table has not been measured for.
 */
export function coolantNetwork(variantId = 'dohc') {
  if (variantId !== 'dohc') {
    throw new Error(`coolantNetwork: no measured jacket for variant ${variantId} (issue #125, slice 2M measures the dohc block and heads only)`);
  }
  const jackets = [];
  const ports = [];
  const troughs = [];

  for (const bank of BANKS) {
    for (const band of C.bands) {
      jackets.push({
        id: `coolant-jacket-${bank}-${band.id}`,
        kind: 'jacket',
        member: `coolant-jacket-${bank}-${band.id}`,
        bank,
        band: band.id,
        cast: 'block',
        leg: jacketLeg(band),
        walls: jacketWalls(),
        opens: [], // a closed cavity: it hands water out only through the feed bores below
      });
    }

    // one feed bore per cylinder, and the trough it fills in that cylinder's head
    for (const cyl of SPEC.cylinders.filter((c) => c.bank === bank)) {
      const station = B.stations[cyl.station];
      const x0 = station - C.portHalfXcm;
      const x1 = station + C.portHalfXcm;
      const id = `coolant-port-cyl${cyl.num}`;
      ports.push({
        id,
        kind: 'riser',
        bank,
        cyl: cyl.num,
        station,
        band: C.bands[0].id,
        // the water leaves the jacket crown up through the deck face and re-enters the head on the
        // far side of the gasket: the same 0.70 cm window in both castings, so the gasket is
        // clamped over a hole that lines up instead of a half-open passage
        legs: [
          {
            cast: 'block',
            member: `${id}-block`,
            leg: { a0: C.jacketCrownA, a1: C.deckA, o0: C.bands[0].o0, o1: C.bands[0].o1, x0, x1 },
            walls: boreBlockWalls(),
            opens: ['crown'], // the hole in the block deck face
          },
          {
            cast: 'head',
            member: `${id}-head`,
            leg: { a0: C.headFloorA, a1: C.headTroughFloorA, o0: C.bands[0].o0, o1: C.bands[0].o1, x0, x1 },
            walls: boreHeadWalls(),
            opens: ['floor'], // the hole in the head deck face
          },
        ],
      });
      const tid = `coolant-trough-cyl${cyl.num}`;
      troughs.push({
        id: tid,
        kind: 'trough',
        member: tid,
        bank,
        cyl: cyl.num,
        station,
        band: C.bands[0].id,
        cast: 'head',
        leg: {
          a0: C.headTroughFloorA, a1: C.headCrownA, o0: C.bands[0].o0, o1: C.bands[0].o1,
          x0: station - C.headTroughHalfXcm, x1: station + C.headTroughHalfXcm,
        },
        walls: troughWalls(),
        opens: [],
      });
    }
  }

  const members = [
    ...jackets.map((j) => j.member),
    ...ports.flatMap((p) => p.legs.map((L) => L.member)),
    ...troughs.map((t) => t.member),
  ];
  const legs = jackets.length + ports.reduce((n, p) => n + p.legs.length, 0) + troughs.length;

  return {
    variant: variantId,
    spec: C,
    jackets,
    ports,
    troughs,
    members,
    counts: {
      jackets: jackets.length,
      risers: ports.length,
      troughs: troughs.length,
      legs,
      members: members.length,
      bands: C.bands.length,
      banks: BANKS.length,
    },
    pending: C.pending,
  };
}
