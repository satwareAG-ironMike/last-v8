// View-control math: CUTAWAY, EXPLODED VIEW / ASSEMBLE, PART INSPECTION.
//
// This module is the law; src/ui/viewControls.js is the plumbing that measures
// the real scene graph and applies it. Nothing here knows about the DOM.
//
// Two principles the tests measure:
//
// 1. DERIVED, NOT INVENTED. Every cutaway plane comes from the published camera
//    home pose and the crank centreline; every explode direction comes from a
//    real assembly axis (a bank normal, the crank axis, the valve/bolt axis or
//    world vertical); every explode DISTANCE comes from the members' measured
//    extents along that axis plus two published scalars (gap, clearance). There
//    is no per-part magic number anywhere in this file.
//
// 2. THE CHAIN LAW. Along one build axis, parts separate in BUILD ORDER: the
//    part installed first moves least, the part installed last moves most, and a
//    part may never land closer to its neighbour than `clearance`, because two
//    parts whose footprints overlap along the axis cannot both be seen. So for a
//    family sorted by stage:
//
//        off(stage_k) = max( stage_k * gap,
//                             farExploded(stage_{k-1}) + clearance - near_k )
//
//    which is exactly what a service manual draws, and what makes an exploded
//    view legible rather than a pile.
import { SPEC, bankOut, bankUp, mainCapLug } from './spec.js';
import { ohvBearings, ohvCoverLayout, ohvHousing, ohvLifterGallery, ohvRockerLayout } from './layout.js';
import { chainLayout, ohvChainLayout, ohvSprocketTipR } from './drive.js';
import { shellDatums } from './variant.js';

const V = SPEC.view;

// ---------------------------------------------------------------- vectors ----
// Plain arrays: cm, world frame (X = crank axis, Z up). Same convention as
// src/engine/spec.js: L = -y, R = +y, fore = +x, aft = -x.
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = norm;
export const proj = dot;

// ---------------------------------------------------------------- cutaway ----
/**
 * The cutaway plane.
 *
 * A plane through the crank centreline has no X term in its normal (the crank
 * axis IS the X axis, so the normal must be perpendicular to it): the whole
 * plane is described by its polar azimuth in the YZ plane, exactly the same
 * convention src/engine/spec.js uses for bore axes.
 *
 * The azimuth is not chosen by taste: it is the home view's own direction. The
 * eye-to-focus vector is projected into the YZ plane and flipped, so the half
 * space the camera is standing in is the one that gets cut away, and the section
 * face turns towards the camera that asked for it.
 *
 * three clips the half space where normal.p + constant < 0 (the kept side is
 * where it is positive), so the normal points AWAY from the camera.
 */
export function cutawaySpecs(opts = {}) {
  const pos = opts.eye ?? V.homePos;
  const target = opts.target ?? V.homeTarget;
  const eyeToFocus = [pos[0] - target[0], pos[1] - target[1], pos[2] - target[2]];
  const lateral = norm([0, eyeToFocus[1], eyeToFocus[2]]);
  const normal = [-lateral[0], -lateral[1], -lateral[2]]; // points into the kept half
  const lift = opts.lift ?? 0;
  // the plane passes through the crank axis; when the assembly is hoisted by the
  // explode lift, the cut follows the assembly instead of cutting through mid-part
  const constant = -dot(normal, [0, 0, lift]);
  return {
    normal,
    constant,
    lift,
    azimuthDeg: (Math.atan2(normal[1], normal[2]) * 180) / Math.PI,
    // which side survives: the far side from the home eye
    keeps: (p) => dot(normal, p) + constant >= 0,
    source: 'SPEC.view.homePos/homeTarget projected into the YZ plane (the plane contains the crank axis)',
  };
}

// ------------------------------------------------------------- explode table --
/**
 * Bank of a part, read from its name: either an explicit -L-/-R- in the casting
 * name, or the cylinder number for the per-cylinder parts (cylinders 1,3,5,7 are
 * bank L: SPEC.banks.L.cyls).
 */
export function partBank(name) {
  const explicit = /(?:^|-)([LR])(?:$|-)/.exec(name);
  if (explicit) return explicit[1];
  const cyl = /cyl(\d+)/.exec(name);
  if (!cyl) return null;
  const c = SPEC.cylinders.find((k) => k.num === Number(cyl[1]));
  return c ? c.bank : null;
}

const DIRS = {
  'bank-L': () => bankUp('L'),
  'bank-R': () => bankUp('R'),
  'bore-L': () => bankUp('L'),
  'bore-R': () => bankUp('R'),
  'out-L': () => bankOut('L'),
  'out-R': () => bankOut('R'),
  fore: () => [1, 0, 0],
  aft: () => [-1, 0, 0],
  down: () => [0, 0, -1],
  top: () => [0, 0, 1],
  // a DOHC camshaft leaves the head along its own bearing axis, which is parallel
  // to the crank axis: it is pulled out of the cam towers fore, not lifted with
  // the head stack. That is a different axis, so it is a different family.
  cams: () => [1, 0, 0],
  // The OHV variant's front-insert cam tunnel (row A1-G7, issue #23): one bored
  // cylinder on the crank axis, closed at the fore face by a bolted cap. Its
  // pressed-in shells, that cap and its cap bolts all come out along the axis of
  // the cylinder they were machined into, which is neither a bank axis nor the
  // crank nose, so it is a family of its own.
  tunnel: () => [1, 0, 0],
  // Issue #40: the external coolant loop is bolted on fore of the timing case -
  // hoses, cross, thermostat and the keyed pump all leave off the nose. Same axis
  // as the cam pullers, but its own chain, so the loop travels without disturbing
  // the families it was measured beside.
  'coolant-loop': () => [1, 0, 0],
};

const rule = (re, family, stage) => ({ re, family, stage });

/**
 * The published teardown/build hierarchy. `stage` is the part's position in the
 * build order of its own interface stack - it comes from how the engine is put
 * together (see the comments), not from a distance. Parts sharing a family AND a
 * stage are siblings: they travel together as one level.
 *
 * build order per stack (what gets installed first -> last). A stack is one
 * family = one axis, and its stages are the order the parts are actually put in,
 * bottom-up, so a stage that is installed further outboard also ends up further
 * outboard when the stack is pulled apart:
 *
 *   bank-L / bank-R (up the bore axis of that bank):
 *          connecting rod -> piston -> head gasket -> head casting -> valves ->
 *          valve springs -> spring buckets (tappets) -> cam covers.
 *          ONE chain per bank, not two: the bores and the head sit on the same
 *          axis, so a piston pulled up its bore must clear the head that covers
 *          that bore. Splitting them into two chains lets a piston overtake the
 *          head it came out of, which is exactly what the first measurement of
 *          this table showed (pistons at 34.6 cm, heads at 12.0 cm).
 *   down : crank -> main bearing shell halves -> main caps -> cap bolts -> oil pan
 *          (+ its drain plug, which travels with the pan)
 *   fore : fore end disc -> fore main bushing -> cam drive sprocket (all slid off the nose)
 *   aft  : aft end disc -> aft main bushing -> flywheel (unbolted from the flange)
 *   out  : exhaust headers -> flange bolts (the bolts are the last thing at the flange)
 *   top  : head bolts -> intake plenums (the plenums sit over the valley, above everything)
 *   cams : each camshaft is pulled along its own bearing axis (fore), which is
 *          why it is not in the bank chain: it leaves the head sideways, not up.
 *   tunnel : (OHV) the pressed-in cam bearing shells -> the retainer that closes
 *          the bored cylinder -> the two cap bolts that hold it. All three leave
 *          along the axis of the bore they were machined into. The cam rides
 *          `cams` instead of riding here: it slides out through the same bored
 *          cylinder its shells stand in, and it is far too long to clear a level
 *          under it on a stage ladder.
 *   bore-L / bore-R : (OHV) up the same bank axis as the bank chain, but as the
 *          valvetrain's own stack: lifters in their block bores -> the pushrods
 *          standing on them -> the rockers riding the shafts, each shaft with the
 *          oil way bored inside it. A separate chain, because these are installed
 *          under the head: a pushrod cannot leave its guide bore before the rocker
 *          on top of it is off, and a lifter cannot leave before the pushrod
 *          standing on it is out.
 *
 * Parts deliberately NOT in the table, i.e. they stay with the reference casting
 * because they have no service interface in this model: crankcase, end-of-block
 * webs and support columns, cylinder liners (press-fit in the bore tunnel), the
 * main bearing necks/shells of the case itself (main-neck-*), and the pan rails,
 * which are cast integral with the block.
 */
export function explodeRules() {
  return [
    rule(/^crank$/, 'down', 1),
    rule(/^main-shell-x-?[\d.]+[-+]$/, 'down', 2), // issue #47 ask 1: a main shell is two line-bored halves, and both come off with it
    rule(/^main-cap-/, 'down', 3),
    rule(/^main-bolt-/, 'down', 4),
    rule(/^oil-pan$/, 'down', 5),
    rule(/^pan-plug$/, 'down', 5),
    // The pump and its pan pickup come off WITH the pan they stand on (slice 8D-2a):
    // same family, same stage, because they are bolted to the pan flange and lifted
    // out of the sump in one pull. The drilled feedings, galleries and links get no
    // rule on purpose - a drilling is metal removed from a casting, so it travels with
    // the casting it was bored in, exactly like the pan rails and the liners above.
    rule(/^oil-pump$/, 'down', 5),
    rule(/^oil-pan-pickup$/, 'down', 5),

    rule(/^rod-cyl\d+$/, (n) => `bank-${partBank(n)}`, 1),
    rule(/^piston-cyl\d+$/, (n) => `bank-${partBank(n)}`, 2),
    rule(/^gasket-[LR]$/, (n) => `bank-${partBank(n)}`, 3),
    // A spark plug is threaded INTO the head casting through the machined channel
    // row P1-G13 measures, so it comes off with that head: same family,
    // same stage. Measured rather than asserted - a later stage stands the plug
    // further out than the head it is screwed into and widens the framing the
    // camera has to fit, and a family of its own (bore-L/R or out-L/R) lets the
    // plug either overtake or interpenetrate the head it came out of. The numbers
    // are printed by the laws in test/view.test.mjs section 13 and by the
    // explode/framing laws above them.
    rule(/^plug-cyl\d+$/, (n) => `bank-${partBank(n)}`, 4),
    rule(/^head-[LR]$/, (n) => `bank-${partBank(n)}`, 4),
    // A cam bearing cap bolt is screwed down through the cap tab and the cradle
    // tab cast into ONE bank's head casting, so it leaves with that head: same
    // family, same stage, exactly like the spark plug above. Per-bank meshes are
    // what makes this rule possible at all - a single mesh named cam-cap-bolts
    // carries no bank, so partBank reads null and no family can be derived.
    rule(/^cam-cap-bolts-([LR])$/, (n) => `bank-${partBank(n)}`, 4),
    rule(/^valve-cyl\d+-(intake|exhaust)$/, (n) => `bank-${partBank(n)}`, 5),
    rule(/^spring-cyl\d+-(intake|exhaust)$/, (n) => `bank-${partBank(n)}`, 6),
    rule(/^bucket-cyl\d+-(intake|exhaust)$/, (n) => `bank-${partBank(n)}`, 7),
    rule(/^cam-cover-[LR]-(intake|exhaust)$/, (n) => `bank-${partBank(n)}`, 8),
    // A variant rocker cover is bolted onto ONE bank's fore/aft bulkhead crowns, so it
    // leaves up that bank's build axis exactly where a DOHC head lifts its cam cover off:
    // same family, same stage. Its published bolt seats are not drawn iron (issue #80), so
    // there is nothing to travel with it: the cover group carries its own solids, and a rule
    // naming a part the build does not draw would be a dead row in this table.
    rule(/^rocker-cover-[LR]$/, (n) => `bank-${partBank(n)}`, 8),

    rule(/^cam-[LR]-(intake|exhaust)$/, 'cams', 2),

    // The cam-drive sprocket is bolted to the crank nose and the flywheel to the
    // crank aft flange - in this model both are built INSIDE the crank group, so
    // they are not separate members and they travel with the crank. A rule naming
    // them would select nothing, which is exactly what the coverage test caught.
    rule(/^end-disc-fore$/, 'fore', 2),
    rule(/^main-bush-fore$/, 'fore', 3),

    rule(/^end-disc-aft$/, 'aft', 2),
    rule(/^main-bush-aft$/, 'aft', 3),

    rule(/^headers-[LR]$/, (n) => `out-${partBank(n)}`, 2),
    // the flange bolts travel WITH the headers: they are the joint that holds the
    // flange, exactly like the drain plug travels with the oil pan. Giving them a
    // later stage than the headers measured 43.5 cm of separation, which throws
    // the bolts off the flange they belong to for no informational gain.
    rule(/^flange-bolts-[LR]$/, (n) => `out-${partBank(n)}`, 2),

    rule(/^head-bolts$/, 'top', 2),
    rule(/^intake-[LR]$/, 'top', 3),

    // ---- the OHV variant's own service hardware (rows A1-G6 / A1-G7, issues #16 /
    // #23 / #46). The tunnel (issue #23, slice 8Y) is one bored cylinder at the line
    // bore: the shells are pressed in aft-first, the cam slides through them, and the
    // retainer closes the bore. Removal is that order reversed - bolts, retainer, cam,
    // shells - and every one of them leaves along the bore's own axis, so they ride
    // `tunnel`, and the cam rides `cams` on the same axis (a 53 cm shaft cannot clear
    // the level under it on a 6 cm stage ladder: tmp/8z-camstage.mjs measures the
    // shells at far x 26.5000 and the cam at near x -26.5000, so sharing the family
    // would force 61.50 cm of cam travel to hold the published 2.5 cm clearance,
    // against the 12 cm its own family asks for). The valvetrain rides its bank's
    // bore axis as its own chain: a lifter is in its block bore before the pushrod
    // stands on it, before the rocker rides the shaft, and the shaft cannot leave
    // before the rockers sliding on it are off, so it shares the rocker's level. The
    // oil way bored inside a shaft travels with that shaft, exactly like the flange
    // bolts travel with the headers.
    rule(/^cam-bushing-\d+$/, 'tunnel', 1),
    rule(/^cam-retainer$/, 'tunnel', 2),
    rule(/^cam-retainer-bolt-[+-]$/, 'tunnel', 3),
    rule(/^cam-V-central$/, 'cams', 2),
    rule(/^lifter-cyl\d+-(intake|exhaust)$/, (n) => `bore-${partBank(n)}`, 1),
    rule(/^pushrod-cyl\d+-(intake|exhaust)$/, (n) => `bore-${partBank(n)}`, 2),
    rule(/^rocker-cyl\d+-(intake|exhaust)$/, (n) => `bore-${partBank(n)}`, 3),
    rule(/^shaft-[LR]-(intake|exhaust)$/, (n) => `bore-${partBank(n)}`, 3),
    rule(/^shaft-[LR]-(intake|exhaust)-oil$/, (n) => `bore-${partBank(n)}`, 3),

    // ---- issue #40: the external coolant loop (GATES row A1-G6, flow half). The
    // hoses unbolt first, then the cross and the thermostat standing between them
    // and the pump, and the keyed pump last - all fore off the nose it is bolted
    // at. The cast supply ways, return takeoffs and drains are bored iron: they
    // get no rule, the same reading the 8E coolant passages get. Mesh names carry
    // the leg role as a suffix (`coolant-hose-supply-L-elbow`), so the (-|$) tails.
    rule(/^coolant-hose-(supply|return)-[LR](-|$)/, 'coolant-loop', 1),
    rule(/^coolant-return-cross-fore(-|$)/, 'coolant-loop', 2),
    rule(/^coolant-thermostat-fore(-|$)/, 'coolant-loop', 2),
    rule(/^coolant-pump(-|$)/, 'coolant-loop', 3),
  ];
}

export function explodeSpecs() {
  return {
    gap: 6, // cm of deliberate separation per build stage: the visible gap
    clearance: 2.5, // cm a part must keep from the part it follows along its axis
    floorMargin: 3, // cm the hoisted assembly keeps above the cell floor plate
    explodeFamilies: Object.keys(DIRS),
  };
}

export const explodeDirection = (family) => norm(DIRS[family]());

/** Which family/stage a member belongs to; null = it stays with the casting. */
export function explodeRuleFor(name) {
  for (const r of explodeRules()) {
    if (r.re.test(name)) {
      const family = typeof r.family === 'function' ? r.family(name) : r.family;
      if (!(family in DIRS)) throw new Error(`explode rule for "${name}" selects unknown family "${family}"`);
      return { name, family, stage: r.stage, dir: explodeDirection(family) };
    }
  }
  return null;
}

/**
 * Apply the chain law to measured extents.
 *
 * @param {Map<string,{near:number,far:number}>} extents  per member, its extent
 *   along its own family direction (measured on the real triangles by
 *   src/ui/viewControls.js - not a world axis-aligned box, which would inflate a
 *   diagonal direction).
 * @returns {{offsets:Map<string,{family,stage,dir,dist}>, families:Map<string,Array>}}
 */
export function explodeOffsets(extents, opts = {}) {
  const S = { ...explodeSpecs(), ...opts };
  const members = [...extents.keys()].map((name) => ({ name, ...explodeRuleFor(name), ...extents.get(name) })).filter((m) => m.family);
  const families = new Map();
  for (const m of members) {
    if (!families.has(m.family)) families.set(m.family, []);
    families.get(m.family).push(m);
  }
  const offsets = new Map();
  for (const [family, list] of families) {
    const dir = explodeDirection(family);
    // one LEVEL per stage: siblings (same interface, same stage) travel together
    const stages = [...new Set(list.map((m) => m.stage))].sort((a, b) => a - b);
    let prevFar = -Infinity;
    let prevDist = 0;
    for (const stage of stages) {
      const level = list.filter((m) => m.stage === stage);
      let dist = stage * S.gap;
      for (const m of level) {
        const geo = prevFar + S.clearance - m.near;
        if (geo > dist) dist = geo;
      }
      // MONOTONE CARRY: a stack fans out, it never folds back. Two levels can
      // have different installed positions along the axis (a bearing shell sits
      // deeper than the cap above it), so the raw clearance requirement for a
      // later stage can come out SMALLER than an earlier stage already achieved -
      // measured 21.90 cm for the shells and 18.95 cm for the caps above them,
      // which would have parked the caps inside the shells they sit on. A stage
      // installed further out therefore never travels less than the one under it.
      if (dist < prevDist) dist = prevDist;
      if (dist < 0) dist = 0;
      let levelFar = -Infinity;
      for (const m of level) {
        offsets.set(m.name, { family, stage, dir, dist });
        levelFar = Math.max(levelFar, m.far + dist);
      }
      prevFar = levelFar;
      prevDist = dist;
    }
  }
  return { offsets, families, spec: S };
}

/**
 * How far the whole assembly has to be hoisted so no exploded member sinks
 * through the test-cell floor plate. Derived from the same measured extents that
 * produced the offsets: it is a consequence of the chain, never a tuned number.
 *
 * @param {Array<{name:string, minZ:number}>} lowest per member, its lowest world z
 *   once its offset has been applied (fraction 1).
 */
export function explodeLift(lowest, opts = {}) {
  const S = { ...explodeSpecs(), ...opts };
  const floor = shellDatums().floorZ + S.floorMargin;
  let min = Infinity;
  for (const l of lowest) min = Math.min(min, l.minZ);
  if (!Number.isFinite(min)) return 0;
  return Math.max(0, floor - min);
}

/**
 * The extra hoist a member needs so it does not come to rest INSIDE the stand's
 * mount hardware - the plates and locator jaws the assembled engine is actually
 * clamped by. The hoist is a pure +Z translation, so the only escape from a mount
 * envelope is above or below it; the law returns the smallest hoist that
 * separates, and null when the member can be lifted clear but the choice has to
 * be reported rather than guessed.
 *
 * @param {{min:number[],max:number[]}} box member box with its offset applied,
 *   measured at hoist 0
 * @param {number[]} shift     dir * dist already applied to the member
 * @param {{min:number[],max:number[]}} mount one mount-hardware box
 * @param {number} at          the hoist already required by the floor law
 */
export function mountClearLift(box, shift, mount, at = 0, clearance = SPEC.stand.minAir) {
  const x0 = box.min[0] + shift[0];
  const x1 = box.max[0] + shift[0];
  const y0 = box.min[1] + shift[1];
  const y1 = box.max[1] + shift[1];
  const z0 = box.min[2] + shift[2];
  const z1 = box.max[2] + shift[2];
  const disjoint = (a0, a1, b0, b1) => a1 <= b0 || b1 <= a0;
  if (disjoint(x0, x1, mount.min[0], mount.max[0])) return 0;
  if (disjoint(y0, y1, mount.min[1], mount.max[1])) return 0;
  const clearBelow = z1 + at <= mount.min[2] - clearance;
  const clearAbove = z0 + at >= mount.max[2] + clearance;
  if (clearBelow || clearAbove) return 0;
  const below = mount.min[2] - clearance - z1;
  const above = mount.max[2] + clearance - z0;
  const feasible = [below, above].filter((L) => Number.isFinite(L) && L > at);
  return feasible.length ? Math.min(...feasible) : null;
}

// --------------------------------------------------------------- inspection ---
/** Human-readable identity of a pickable part, read from its name. */
export function partLabel(name) {
  // `pushrod` is in this family because the OHV variant draws 16 of them under the
  // tree's per-valve name (slice 8L-a, issue #46): a member partLabel cannot name is
  // dropped from the inspection menu by src/ui/viewControls.js, so 16 drawn parts were
  // uninspectable. `rod` alone stays the connecting rod - the pattern is anchored.
  const perCyl = /^(piston|rod|pushrod|valve|spring|bucket|lifter)-cyl(\d+)(?:-(intake|exhaust))?$/.exec(name);
  if (perCyl) {
    const c = SPEC.cylinders.find((k) => k.num === Number(perCyl[2]));
    const what = { piston: 'Piston', rod: 'Connecting rod', pushrod: 'Pushrod (in its guide bore)', valve: 'Valve', spring: 'Valve spring', bucket: 'Spring bucket (tappet)', lifter: 'Lifter (flat tappet, in its block bore)' }[perCyl[1]];
    const side = perCyl[3] ? ` ${perCyl[3]}` : '';
    const station = c ? `station ${SPEC.block.stations[c.station]}, ${c.bank === 'L' ? 'left' : 'right'} bank, fire ${c.powerTDC}\u00b0` : '';
    return `${what} - cylinder ${perCyl[2]}${side} - ${station}`;
  }
  const cam = /^cam-([LR])-(intake|exhaust)$/.exec(name);
  if (cam) return `Camshaft - ${cam[1] === 'L' ? 'left' : 'right'} bank ${cam[2]} (half crank speed)`;
  // Slice 8M-e (issue #16): the 16 rocker levers riding those shafts. Same reason as the
  // shaft branch below - an uninspectable part is one partLabel cannot name.
  const lever = /^rocker-cyl(\d+)-(intake|exhaust)$/.exec(name);
  if (lever) {
    const c = SPEC.cylinders.find((k) => k.num === Number(lever[1]));
    const L = ohvRockerLayout();
    const row = L.sides[lever[2]];
    const rk = row.rockers.find((r) => r.cyl === Number(lever[1]));
    const K = SPEC.variants.ohv.rocker;
    const route = rk.route.kind === 'walked'
      ? `walks ${rk.route.arcDeg.toFixed(2)} deg around plug-cyl${c.num} on the ${rk.route.keepR.toFixed(4)} cm keep circle SPEC.variants.ohv.rocker.plugKeep publishes, whose floor is SPEC.plug.hex.r + armHalfWidth + plugAir = ${(SPEC.plug.hex.r + K.armHalfWidth + K.plugAir).toFixed(4)} cm`
      : `runs straight from its hub to its tip`;
    return `Rocker lever - cylinder ${c.num} ${lever[2]} (${c.bank === 'L' ? 'left' : 'right'} bank): a ${K.armHalfWidth.toFixed(4)} cm round bar on a ${K.supportHalfWidth.toFixed(4)} cm hub bored ${L.shaftBoreR.toFixed(4)} cm for the ${K.shaftR.toFixed(4)} cm shaft and machined to ${(L.shaftBoreR + K.castWall).toFixed(4)} cm over that bore; arms ${row.armValve.toFixed(4)} cm to this cylinder's valve axis and ${row.armPushrod.toFixed(4)} cm to its pushrod = SPEC.variants.ohv.rockerRatio ${SPEC.variants.ohv.rockerRatio}, and the valve arm ${route}`;
  }
  // Slice 8M-d (issue #69): the four OHV rocker shafts and the oil volume drilled inside them.
  // Without this branch partLabel() answers with the name itself, which src/ui/viewControls.js
  // reads as "unlabelled" and keeps off the PART INSPECTION menu (slice 8L-a, issue #46).
  const shaft = /^shaft-([LR])-(intake|exhaust)(-oil)?$/.exec(name);
  if (shaft) {
    const bank = shaft[1] === 'L' ? 'left' : 'right';
    const row = ohvRockerLayout().shafts.find((s) => s.bank === shaft[1] && s.valve === shaft[2]);
    const K = SPEC.variants.ohv.rocker;
    if (shaft[3]) {
      return `Rocker shaft oil way - ${bank} bank ${shaft[2]} line: a ${SPEC.oil.feedDrillR.toFixed(4)} cm drilling bored along the shaft from end to end, opening at the ${row.journals.length} journals on the deck-ward side (SPEC.cam.bearing.oilAz.cradle); its supply drilling is owed - SPEC.oil.pending names the lifter gallery feed on #16 and issue #75 owns the route to these bores`;
    }
    return `Rocker shaft - ${bank} bank ${shaft[2]} line: a ${row.r.toFixed(4)} cm turned journal running in a ${row.boreR.toFixed(4)} cm line bore bored through ${row.journals.length} bearing lands at x ${row.x0.toFixed(4)}..${row.x1.toFixed(4)}, ${K.shaftClear.toFixed(4)} cm of running clearance against its bore`;
  }
  // Slice 8Z (rows A1-G6 / A1-G7, issues #16 / #23): the drawn hardware of this
  // variant's front-insert cam tunnel. src/ui/viewControls.js drops a member whose
  // label is its own name, so a part partLabel() cannot name is not an inspectable
  // part - and row A1-G7 claims this tunnel as service hardware: five pressed-in
  // shells, the cap that closes the bored cylinder, the two bolts that hold that
  // cap, and the cam that slides through all of it. Every figure below comes from
  // ohvBearings(), which derives them from SPEC.cam.bearing and this variant's own
  // bored tunnel; none of it is typed here.
  const tunnelShell = /^cam-bushing-(\d+)$/.exec(name);
  if (tunnelShell) {
    const B = ohvBearings();
    const [a, b] = B.windows[Number(tunnelShell[1]) - 1];
    return `Cam bearing shell - OHV tunnel ring ${tunnelShell[1]}: a ${B.shellWall.toFixed(4)} cm wall shell pressed into the ${B.boreR.toFixed(4)} cm bored tunnel at x ${a.toFixed(4)}..${b.toFixed(4)}, leaving a ${B.shellIdR.toFixed(4)} cm bore around the ${B.journalR.toFixed(4)} cm journal with ${B.oilFilm.toFixed(4)} cm of film, seated on that line bore over at least ${B.locator.seatDeg} of 360 deg and held axially by the press fit plus the two drawn tunnel faces (issue #23 measures that no stop can be machined inside this bore)`;
  }
  const tunnelCap = /^cam-retainer$/.exec(name);
  if (tunnelCap) {
    const B = ohvBearings();
    return `Cam tunnel cap - the ${B.plateThkCm.toFixed(2)} cm drawn plate closing the bored cam tunnel at its machined fore face x ${B.foreFaceX.toFixed(4)}, bored out to ${B.plateInR.toFixed(4)} cm so the whole cam and every lobe nose slide through it, standing ${B.plateBottomZ.toFixed(4)}..${B.plateTopZ.toFixed(4)} across the loaded half of the mouth; unbolted before any shell can leave the tunnel`;
  }
  const tunnelBolt = /^cam-retainer-bolt-([+-])$/.exec(name);
  if (tunnelBolt) {
    const B = ohvBearings();
    const sgn = tunnelBolt[1] === '+' ? 1 : -1;
    return `Cam tunnel cap bolt - the y ${sgn > 0 ? '+' : '-'} bolt of the loaded cradle: its centre stands ${B.boltOutRel.toFixed(4)} cm off the cam axis at y ${(sgn * B.boltLocalY).toFixed(4)} and ${B.boltDropCm.toFixed(4)} cm below that axis, it engages ${B.boltEngageCm.toFixed(2)} cm into the machined fore face and its head bears ${B.boltHeadCm.toFixed(2)} cm proud of the cap`;
  }
  if (name === 'cam-V-central') {
    const B = ohvBearings();
    return `Camshaft - the single cam this variant turns in the V at half crank speed: ${SPEC.cylinders.length * 2} lobes ${B.lobeWidthCm.toFixed(4)} cm wide and ${B.stations.length} line-bore bearings down one ${B.spanCm.toFixed(4)} cm span, its journals ground to ${B.journalR.toFixed(4)} cm - the cam's own widest nose - so the whole shaft passes the ${B.shellIdR.toFixed(4)} cm shell bores with ${B.oilFilm.toFixed(4)} cm of film`;
  }
  // Slice 8AB (issue #103): the lifter gallery this variant casts, the two carriers every
  // split main bearing stands on, and the chains that turn the cams. src/ui/viewControls.js
  // keeps off the PART INSPECTION menu any member whose label is its own internal name, so
  // these 37 drawn members (10 in the DOHC tree, 27 in the OHV tree) were not inspectable
  // parts at all while standing in the tree - which is what row A1-G6's own nouns
  // "galleries" and "cam-drive parts" were measured against. Every figure below is read off
  // the helper that cuts or sizes it: ohvLifterGallery() for the ribs, SPEC.block.mainSaddle
  // and mainCapLug() for the carriers, chainLayout / ohvChainLayout for the chains.
  const galleryRib = /^gallery-([LR])-(\d+)(-guide)?$/.exec(name);
  if (galleryRib) {
    const G = ohvLifterGallery();
    const bank = galleryRib[1] === 'L' ? 'left' : 'right';
    const g = G.banks[galleryRib[1]];
    const i = Number(galleryRib[2]) - 1;
    const [x0, x1] = g.clusters[i];
    const bores = g.bores.filter((b) => b.x >= x0 && b.x <= x1);
    const carried = [...new Set(bores.map((b) => Number(/cyl(\d+)/.exec(b.name)?.[1])).filter((n) => Number.isFinite(n)))]
      .sort((a, b) => a - b);
    const ribOut = g.axisOut + G.boreRadius + G.castWallCm;
    if (galleryRib[3]) {
      const pb = SPEC.variants.ohv.pushrod.boreRadius;
      return `Lifter gallery guide wall - ${bank} bank cluster ${galleryRib[2]}: the outer prism of that rib, `
        + `standing from the ${g.stepT.toFixed(4)} cm step face up to ${g.guideTo.toFixed(4)} cm along the bore `
        + `and counter-bored at ${pb.toFixed(4)} cm, the published running clearance a pushrod guide is machined `
        + `with, over the ${bores.length} lifter bores of cylinder ${carried.join('/')} (x ${x0.toFixed(4)}..`
        + `${x1.toFixed(4)} cm)`;
    }
    return `Lifter gallery rib - ${bank} bank cluster ${galleryRib[2]}: ${g.ribIn.toFixed(4)} cm of iron face at `
      + `${ribOut.toFixed(4)} cm out, between x ${x0.toFixed(4)} and x ${x1.toFixed(4)} cm, bored through its own `
      + `iron with the ${bores.length} lifter bores of cylinder ${carried.join('/')} at ${G.boreRadius.toFixed(4)} cm`;
  }
  const saddle = /^main-saddle-x(-?\d+(?:\.\d+)?)$/.exec(name);
  if (saddle) {
    const SAD = SPEC.block.mainSaddle;
    const windows = SAD.ribWindowsDeg.map(([a, b]) => `${a}\u00b0..${b}\u00b0`).join(', ');
    return `Main bearing saddle - crank station x ${saddle[1]}: a ${SAD.bandHalfCm.toFixed(4)} cm half-band of `
      + `${SAD.housingWallCm.toFixed(4)} cm cast iron machined on the main seat bore, sunk to r `
      + `${SAD.ribOutR.toFixed(4)} cm into the drum wall through the open windows ${windows}, and parted on the `
      + `same planes as the shell halves it backs. The carrier the UPPER half of this split main bearing stands `
      + `on (issue #47 ask 3); its mirror below the bore is main-neck-x${saddle[1]}.`;
  }
  const neck = /^main-neck-x(-?\d+(?:\.\d+)?)([+-])?$/.exec(name);
  if (neck) {
    if (neck[2]) {
      const H = ohvHousing();
      return `Main bearing boot leg - crank station x ${neck[1]}, ${neck[2] === '+' ? 'upper' : 'lower'} side: a `
        + `leg standing on the housing wall beside this variant's bored cam tunnel, from the skirt tie-in at z `
        + `${H.skirtCornerZ.toFixed(4)} cm up to the bearing shell flank; it carries main-cap-x${neck[1]}${neck[2]} `
        + `and its bolt, and it is the iron the saddle's parting plane leans on.`;
    }
    const lug = mainCapLug();
    return `Main bearing neck - crank station x ${neck[1]}: iron from the machined seat bore out through the `
      + `crankcase drum wall, ending inside it at mainCapLug().zBottom ${lug.zBottom.toFixed(4)} cm and bored at `
      + `the seat arc SPEC.block.mainSeat.castTopCm ${SPEC.block.mainSeat.castTopCm.toFixed(4)} cm puts, the `
      + `carrier UNDER the lower half of this split main bearing.`;
  }
  const chain = /^cam-chain-([LRV])-(intake|exhaust|central)$/.exec(name);
  if (chain) {
    const lay = chain[1] === 'V' ? ohvChainLayout() : chainLayout(chain[1], chain[2]);
    const side = chain[1] === 'V'
      ? `the single cam this variant turns in the V`
      : `${chain[1] === 'L' ? 'left' : 'right'} bank ${chain[2]} cam`;
    return `Cam chain - ${side}: ${lay.linkCount} links on the ${lay.pitch.toFixed(4)} cm pitch both sprockets `
      + `share, wrapping ${lay.wrap.crank} teeth of the ${lay.pitchR.crank.toFixed(4)} cm crank nose sprocket `
      + `and ${lay.wrap.cam} teeth of the ${lay.pitchR.cam.toFixed(4)} cm cam sprocket - the ${lay.teeth.cam}`
      + `:${lay.teeth.crank} ratio that makes this cam turn at half crank speed`;
  }
  if (name === 'cam-V-drive') {
    const lay = ohvChainLayout();
    const tip = ohvSprocketTipR();
    return `OHV cam drive - the pilot, locating shoulder, retaining collar and the ${lay.teeth.cam}-tooth `
      + `sprocket standing on the cam axis, its tip circle machined down to ${tip.toFixed(4)} cm over the relief `
      + `arc so the chain and its own hub clear the bored tunnel and the shells inside it, driven off the crank `
      + `nose by the ${lay.linkCount}-link chain wrapping ${lay.wrap.crank} teeth there.`;
  }
  const plug = /^plug-cyl(\d+)$/.exec(name);
  if (plug) {
    const c = SPEC.cylinders.find((k) => k.num === Number(plug[1]));
    const station = c ? `station ${SPEC.block.stations[c.station]}, ${c.bank === 'L' ? 'left' : 'right'} bank, fire ${c.powerTDC}\u00b0` : '';
    return `Spark plug - cylinder ${plug[1]} - ${station}`;
  }
  const ohvCover = /^rocker-cover-([LR])$/.exec(name);
  if (ohvCover) {
    const side = ohvCover[1] === 'L' ? 'left' : 'right';
    const C = SPEC.variants.ohv.cover;
    const lay = ohvCoverLayout('ohv', C.sweepSteps).banks[ohvCover[1]];
    return `Rocker cover - ${side} bank: a ${C.wall.toFixed(2)} cm cast aluminium closure standing on ${lay.feet.length} foot pads at the head's machined crown plane ${lay.footA.toFixed(4)} with its roof plate at ${lay.ceilingA.toFixed(4)}, holding ${C.air.toFixed(2)} cm of cover air around the ${SPEC.cylinders.length / 2} intake and ${SPEC.cylinders.length / 2} exhaust rocker arms this bank sweeps through their lift, drilled with ${lay.holes.length} plug-access holes through the roof and seated on ${lay.seats.length} bolt seats; the sealing land it stands on is machined, and ${C.pendingLand.issue} now carries only the drilled holes and the fastener family (${C.pendingLand.why})`;
  }
  const cover = /^cam-cover-([LR])-(intake|exhaust)$/.exec(name);
  if (cover) return `Cam cover - ${cover[1] === 'L' ? 'left' : 'right'} bank ${cover[2]}`;
  const capBolt = /^cam-cap-bolts-([LR])$/.exec(name);
  if (capBolt) {
    const side = capBolt[1] === 'L' ? 'left' : 'right';
    const columns = SPEC.cam.bearings.length * 2; // 7 journals per cam x 2 cam lines per bank
    return `Cam bearing cap bolts - ${side} bank: ${columns * 2} bolts, one each side of the line bore at the ${columns} split bearing columns of this bank`;
  }
  const head = /^head-([LR])$/.exec(name);
  if (head) return `Cylinder head - ${head[1] === 'L' ? 'left' : 'right'} bank`;
  const gasket = /^gasket-([LR])$/.exec(name);
  if (gasket) return `Head gasket - ${gasket[1] === 'L' ? 'left' : 'right'} bank`;
  const intake = /^intake-([LR])$/.exec(name);
  if (intake) return `Intake plenum - ${intake[1] === 'L' ? 'left' : 'right'} bank`;
  const header = /^headers-([LR])$/.exec(name);
  if (header) return `Exhaust headers (4 into 1) - ${header[1] === 'L' ? 'left' : 'right'} bank`;
  if (name === 'head-bolts') return 'Head bolts (both banks)';
  if (name === 'crank') return 'Crankshaft - crossplane, throws at 315/225/45/135\u00b0';
  if (name === 'flywheel') return 'Flywheel and ring gear';
  if (name === 'sprocket') return 'Cam drive sprocket (18 teeth -> cams turn at half crank)';
  if (/^main-cap-/.test(name)) return `Main bearing cap - station ${name.slice(9)}`;
  if (/^main-bolt-/.test(name)) return `Main cap bolts - station ${name.slice(10)}`;
  const mainShell = /^main-shell-x(-?[\d.]+)([-+])?$/.exec(name);
  if (mainShell)
    return `Main bearing shell - station ${mainShell[1]}${mainShell[2] ? ` (${mainShell[2] === '+' ? 'upper' : 'lower'} half, parted at the line bore)` : ''}`;
  if (/^main-bush-/.test(name)) return `Front/rear main bushing (${name.slice(10)})`;
  if (/^end-disc-/.test(name)) return `Block end disc (${name.slice(9)}) - the face the stand locates on`;
  if (name === 'oil-pan') return 'Oil pan (cast steel, on the pan rails)';
  if (name === 'pan-plug') return 'Oil drain plug';
  if (/^liner-cyl/.test(name)) return `Cylinder liner - cylinder ${name.slice(9)}`;
  if (/^column-/.test(name)) return `Bank support column (${name})`;
  if (/^web-/.test(name)) return `Block web (${name})`;
  if (name === 'crankcase') return 'Crankcase casting (the reference casting)';
  if (name === 'pan-rails') return 'Pan rail flange (cast integral with the block)';
  if (/^flange-bolts-/.test(name)) return `Header flange bolts - ${partBank(name) === 'L' ? 'left' : 'right'} bank`;
  // The oil system (slice 8D-2a, src/render/oil.js): every member is a drilling the
  // network in src/engine/oil.js publishes, so each label names the route it is and
  // the bearing it feeds. The radii quoted are the published drill radii, not numbers
  // typed here.
  const oilGallery = /^oil-gallery-cam-([LR])-(intake|exhaust)$/.exec(name);
  if (oilGallery) {
    return `Cam feed gallery - ${oilGallery[1] === 'L' ? 'left' : 'right'} bank ${oilGallery[2]} rail, `
      + `${SPEC.cam.bearings.length} journals bored at ${SPEC.oil.feedDrillR} cm`;
  }
  const oilLink = /^oil-link-([LR])-out-x(-?[\d.]+)$/.exec(name);
  if (oilLink) {
    return `Block-to-head feed - ${oilLink[1] === 'L' ? 'left' : 'right'} bank outboard flank at station ${oilLink[2]}, `
      + `wall band up to the deck passage at ${SPEC.oil.feedDrillR} cm`;
  }
  const oilBridge = /^oil-bridge-([LR])-(fore|aft)$/.exec(name);
  if (oilBridge) {
    return `Head cross feed - ${oilBridge[1] === 'L' ? 'left' : 'right'} bank ${oilBridge[2]}, bored across the head at `
      + `the machined rail plane ${SPEC.oil.railTopCm} cm, fills this bank's inboard cam gallery`;
  }
  const oilMain = /^oil-main-x(-?[\d.]+)$/.exec(name);
  if (oilMain) {
    return `Main bearing feed - station ${oilMain[1]}, gallery to main shell at ${SPEC.oil.feedDrillR} cm`;
  }
  const oilRod = /^oil-rod-cyl(\d+)$/.exec(name);
  if (oilRod) {
    const c = SPEC.cylinders.find((k) => k.num === Number(oilRod[1]));
    const station = c ? `station ${SPEC.block.stations[c.station]}` : '';
    return `Rod bearing feed - through-crank drilling, main ${station} to the pin, ends mid the film`;
  }
  const oilCam = /^oil-cam-([LR])-(intake|exhaust)-(-?[\d.]+)$/.exec(name);
  if (oilCam) {
    return `Cam bearing feed - ${oilCam[1] === 'L' ? 'left' : 'right'} bank ${oilCam[2]} journal at x ${oilCam[3]}`;
  }
  const oilCamOhv = /^oil-cam-ohv-(-?[\d.]+)$/.exec(name);
  if (oilCamOhv) return `Cam bushing feed - OHV tunnel bushing at x ${oilCamOhv[1]}`;
  if (name === 'oil-supply-main') {
    return `Oil pump discharge way - pump to the main gallery at ${SPEC.oil.pumpDrillR} cm`;
  }
  if (name === 'oil-gallery-main' || name === 'oil-gallery-main-out') {
    return `Oil main gallery - bored in the crankcase wall band at radius ${SPEC.oil.galleryMidR}, `
      + `${SPEC.oil.galleryR} cm drill, feeding ${SPEC.oil.counts[SPEC.build.variant].mains} mains and this build's cam feeds`;
  }
  if (name === 'oil-gallery-main-in') {
    return `Oil main gallery - the OHV inboard flank's twin of the outboard gallery, bored in the crankcase wall `
      + `band at radius ${SPEC.oil.galleryMidR} on the tunnel crown plane, ${SPEC.oil.galleryR} cm drill, filled by `
      + 'the crown link and feeding the lifter ribs on this flank';
  }
  if (name === 'oil-link-ohv-crown') {
    return `Crown supply link - OHV wall-band way from the outboard gallery over the crown of the drum at radius `
      + `${SPEC.oil.galleryMidR}, bored in ${SPEC.oil.crownLinkStepDeg} degree legs at ${SPEC.oil.pumpDrillR} cm to the inboard gallery`;
  }
  // The OHV head's own corridor (slice 8O-d, src/engine/oil.js ohvHeadCorridor): each
  // label names the column, band and drill radius the published bore carries.
  const oilHeadLink = /^oil-link-ohv-head-([LR])$/.exec(name);
  if (oilHeadLink) {
    const CV = ohvCoverLayout().banks[oilHeadLink[1]];
    const boot = CV.bootBands[Math.floor(CV.bootBands.length / 2) + 1];
    return `Head supply link - OHV corridor from this bank's flank gallery up the crankcase wall band on the `
      + `${boot.name} column, through the bank's outboard gasket passage into the deck rail band at `
      + `${SPEC.oil.feedDrillR} cm - the way that keeps the ${SPEC.coolant.webCm} cm SPEC.coolant.webCm web to `
      + 'this block\'s water jacket';
  }
  const oilHeadGallery = /^oil-gallery-head-([LR])$/.exec(name);
  if (oilHeadGallery) {
    return `Head oil gallery - this bank's own gallery, bored along the machined deck rail band at `
      + `${SPEC.oil.railBand} cm plane, ${SPEC.oil.feedDrillR} cm drill, feeding the shaft outlets fore and `
      + 'aft of the riser column';
  }
  const oilHeadRiser = /^oil-riser-ohv-head-([LR])$/.exec(name);
  if (oilHeadRiser) {
    return `Head riser - up the same column from the head gallery to the machined pushrod band plane, standing `
      + `${SPEC.oil.shaftFeed.guideClrCm} cm inboard of the nearest guide bore at ${SPEC.oil.feedDrillR} cm`;
  }
  const oilHeadBand = /^oil-band-ohv-head-([LR])$/.exec(name);
  if (oilHeadBand) {
    return `Head band way - bored along the machined pushrod band under the rocker shaft line, filling the `
      + `outlets of the two boots the riser column stands between at ${SPEC.oil.feedDrillR} cm`;
  }
  const oilShaft = /^oil-feed-shaft-([LR])-(intake|exhaust)-(\d+)$/.exec(name);
  if (oilShaft) {
    return `Rocker shaft feed - journal ${oilShaft[3]} of the ${oilShaft[1] === 'L' ? 'left' : 'right'} bank `
      + `${oilShaft[2]} shaft, breaking ${SPEC.oil.shaftFeed.standOffCm} cm inside its bearing land at `
      + `${SPEC.oil.feedDrillR} cm`;
  }
  const oilLifter = /^oil-feed-(lifter-cyl\d+-(intake|exhaust))$/.exec(name);
  if (oilLifter) {
    return `Lifter gallery feed - crown gallery to the rib that machines the ${oilLifter[1]} follower bore, breaking `
      + `${SPEC.oil.lifterFeed.standOffCm} cm inside its wall at ${SPEC.oil.feedDrillR} cm`;
  }
  if (name === 'oil-pump') {
    return `Oil pump - stands at the published sump train, feeds the main gallery at ${SPEC.oil.pump.r} cm `
      + '(its drive is not modelled in this build)';
  }
  if (name === 'oil-pan-pickup') return 'Oil pan pickup - screen hanging in the sump, stem to the pump inlet';
  if (name === 'oil-pressure-gauge') return 'Oil pressure gauge - bored tap reading the main gallery';
  // The cooling (slice 8E, src/render/coolant.js): every member is one published leg
  // of the network src/engine/coolant.js publishes, so each label names the casting it
  // is bored in, the wall band it waters and the passage it hands its water to. The
  // thicknesses quoted are SPEC.coolant's published walls, not numbers typed here.
  const C = SPEC.coolant;
  const bandName = (id) => (id === 'in' ? 'valley side of the wall band'
    : id === 'out-in' ? 'outboard flank, inboard of the cast feed boss'
      : 'outboard flank, outboard of the cast feed boss');
  const coolantJacket = /^coolant-jacket-([LR])-(in|out-in|out-out)$/.exec(name);
  if (coolantJacket) {
    return `Water jacket - ${partBank(coolantJacket[1]) === 'L' ? 'left' : 'right'} bank ${bandName(coolantJacket[2])}, `
      + `|o| ${C.waterInCm}..${C.waterOutCm} off the bore line, a ${C.jacketFloorA}..${C.jacketCrownA} band closed by `
      + `${C.landCm} cm of cast land on the liner and ${C.skinCm} cm under the casting skin`;
  }
  const coolantRiser = /^coolant-port-([LR])-(in|out-in|out-out)-(s\d+|endfore|endaft)-(block|head)$/.exec(name);
  if (coolantRiser) {
    const bank = coolantRiser[1] === 'L' ? 'left' : 'right';
    const where = /^s\d+$/.test(coolantRiser[3])
      ? `cylinder station ${SPEC.block.stations[Number(coolantRiser[3].slice(1))]}`
      : `the ${coolantRiser[3] === 'endfore' ? 'fore' : 'aft'} end of the jacket`;
    const cast = coolantRiser[4];
    const span = cast === 'block' ? `${C.jacketCrownA}..${C.deckA}` : `${C.headFloorA}..${C.headCrownA}`;
    return `Deck riser - ${bank} bank ${bandName(coolantRiser[2])} at ${where}, bored ${cast === 'block' ? 'up out of the jacket crown to the machined deck' : 'on through the head deck'} at a ${span}`;
  }
  const coolantLink = /^coolant-headlink-([LR])-(in|out-in|out-out)-(fore|aft)$/.exec(name);
  if (coolantLink) {
    return `Coolant link - ${coolantLink[1] === 'L' ? 'left' : 'right'} bank ${bandName(coolantLink[2])}, `
      + `${coolantLink[3]} end riser to that end's head cross gallery, bored in the head at a ${C.headFloorA}..${C.headCrownA}`;
  }
  const coolantGallery = /^coolant-headgallery-([LR])-(fore|aft)$/.exec(name);
  if (coolantGallery) {
    return `Head cross gallery - ${coolantGallery[1] === 'L' ? 'left' : 'right'} bank ${coolantGallery[3]} end wall, `
      + `one passage bridging the valley side and both outboard flanks out to |o| ${C.waterOutCm}, standing `
      + `${C.crossFloorClrCm} cm of cast floor above the head deck face`;
  }
  // Issue #40: the external loop - pump, cast ways, bolt-on hoses, cross, thermostat
  // and drains. Meshes carry their leg role as a suffix (`coolant-hose-supply-L-elbow`),
  // so every branch matches the published member with or without it.
  const L = C.loop;
  const roleTail = (m) => (m ? ` (${m.replace(/-/g, ' ')})` : '');
  const clPump = /^coolant-pump(?:-(body|coupling|inlet|impeller(?:-hub|-blade-\d+)?))?$/.exec(name);
  if (clPump) {
    const P = C.pump;
    return `Water pump - the ${P.drive.ratio}:1 pump keyed to the ${P.drive.keyedTo} and turned by the crank `
      + `(SPEC.coolant.pump.drive): inlet at z ${P.inlet.o0}..${P.inlet.o1}, outlet for both banks' supply hoses `
      + `at the housing top${roleTail(clPump[1])}`;
  }
  const clWay = /^coolant-supply-way-([LR])(?:-(mouth|riser))?$/.exec(name);
  if (clWay) {
    return `Cast supply way - ${clWay[1] === 'L' ? 'left' : 'right'} bank: the cored mouth in the block fore face `
      + `at a ${L.mouth.a0}..${L.mouth.a1} and the riser through the end-disc iron up to the jacket floor `
      + `a ${C.jacketFloorA}, where the pump's water enters the ${bandName('out-out')}`;
  }
  const clTake = /^coolant-return-takeoff-([LR])(?:-takeoff)?$/.exec(name);
  if (clTake) {
    return `Cast return takeoff - ${clTake[1] === 'L' ? 'left' : 'right'} bank: bored through the head fore end `
      + `wall at the cross gallery plane a ${L.takeoff.a0}..${L.takeoff.a1}, handing the gallery's water to `
      + `the return hose`;
  }
  const clDrain = /^coolant-drain-([LR])(?:-drain)?$/.exec(name);
  if (clDrain) {
    return `Jacket drain - ${clDrain[1] === 'L' ? 'left' : 'right'} bank: drilled at the lowest corner of the `
      + `jacket (a ${C.jacketFloorA}, ${bandName('out-out')}) out through the casting skin, its open mouth at `
      + `|o| ${L.drainMouth.o1} outside the ${SPEC.block.deckHalfWidth} cm skin face`;
  }
  const clHoseS = /^coolant-hose-supply-([LR])(?:-(elbow|bend|run|flange))?$/.exec(name);
  if (clHoseS) {
    return `Supply hose - ${clHoseS[1] === 'L' ? 'left' : 'right'} bank: the bolt-on leg from the pump housing `
      + `to the cast supply-way mouth, routed inboard of both cam chain runs${roleTail(clHoseS[2])}`;
  }
  const clHoseR = /^coolant-hose-return-([LR])(?:-stub)?$/.exec(name);
  if (clHoseR) {
    return `Return hose - ${clHoseR[1] === 'L' ? 'left' : 'right'} bank: the bolt-on stub from the cast takeoff `
      + `through the corridor outboard of the supply run into the return cross`;
  }
  const clCross = /^coolant-return-cross-fore(?:-(arm-upper-R|arm-lower-R|arm-upper-L|arm-lower-L|trough|drop))?$/.exec(name);
  if (clCross) {
    return `Return cross - the world-frame Y at the nose: two arms off the bank return hoses, a trough across `
      + `the centre line and the drop that carries all return water into the thermostat${roleTail(clCross[1])}`;
  }
  const clTherm = /^coolant-thermostat-fore(?:-housing)?$/.exec(name);
  if (clTherm) {
    const open = (L.thermostatOpen.a1 - L.thermostatOpen.a0) * (L.thermostatOpen.o1 - L.thermostatOpen.o0);
    const drop = L.cross.find((c) => c.role === 'drop');
    const duct = (drop.a1 - drop.a0) * (drop.o1 - drop.o0);
    return `Thermostat - the restriction across the return cross's drop: an open window of ${open.toFixed(2)} cm2 `
      + `in the ${duct.toFixed(2)} cm2 drop, the only return spine from the cross back to the pump `
      + `(SPEC.coolant.pending: no flow rate or temperature is modelled)`;
  }
  return name;
}

// ------------------------------------------------------------------ framing ---
/**
 * The range at which a body of a given bounding-sphere radius just fits the
 * published frustum with margin. The vertical field is the tighter one at the
 * gate aspect, so the law uses it; bounding-sphere fitting is deliberately
 * conservative (a part is never cropped) and monotone (bigger body -> further
 * camera), which is what the tests assert.
 */
export function framingRange(radius, opts = {}) {
  const halfV = ((opts.fov ?? V.fov) / 2) * (Math.PI / 180);
  const halfH = Math.atan(Math.tan(halfV) * (opts.aspect ?? V.aspect));
  const tight = Math.min(halfV, halfH);
  const want = (radius / Math.sin(tight)) * (opts.margin ?? 1.15);
  const lo = opts.distMin ?? V.distMin;
  const hi = opts.distMax ?? V.distMax;
  return Math.min(hi, Math.max(lo, want));
}

/** Bounding-sphere radius of a world-space bbox given as {min:[x,y,z], max:[x,y,z]}. */
export function bboxRadius(box) {
  const r = [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]];
  const c = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
  return { radius: Math.hypot(r[0], r[1], r[2]) / 2, centre: c };
}
