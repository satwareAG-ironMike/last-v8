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
import { SPEC, bankOut, bankUp, bankPoint } from './spec.js';
import { plugStack } from './plug.js';
import { ohvGalleryStand, ohvPanDatum } from './ohv.js';

const V = SPEC.view;
const OIL = SPEC.oil;
const COOL = SPEC.coolant;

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
 * Azimuth arcs a section plane through the crank axis may stand in.
 *
 * One convention, the one cutawaySpecs already publishes: azimuthDeg = atan2(normal.y, normal.z), so
 * normal = (0, sin th, cos th) and a point p is on the kept side where f(th) = sin th * p.y +
 * cos th * p.z is positive. Writing f(th) = r * sin(th + a) with r = hypot(p.y, p.z) and
 * a = atan2(p.z, p.y), the points standing at least `clear` cm off the face are exactly
 * th in [-a + asin(clear / r), 180 - a - asin(clear / r)].
 */
const DEG = (r) => (r * 180) / Math.PI;
const keepArc = (p, clear) => {
  const r = Math.hypot(p.y, p.z);
  const a = Math.atan2(p.z, p.y);
  const s = Math.asin(Math.min(1, clear / r));
  return { fromDeg: DEG(-a + s), toDeg: DEG(Math.PI - a - s), radiusCm: r, containsDeg: DEG(-a), point: p };
};
// the camera's own half has to stay the removed one, with the same clearance so a clamp can never
// park the eye on the section face: f(th) <= -clear  <=>  th in [180 - a + s, 360 - a - s]
const clippedArc = (p, clear) => {
  const r = Math.hypot(p.y, p.z);
  const a = Math.atan2(p.z, p.y);
  const s = Math.asin(Math.min(1, clear / r));
  return { fromDeg: DEG(Math.PI - a + s), toDeg: DEG(2 * Math.PI - a - s), radiusCm: r, containsDeg: DEG(-a), point: p };
};
export const inArc = (th, arc) => {
  const width = (((arc.toDeg - arc.fromDeg) % 360) + 360) % 360;
  const off = (((th - arc.fromDeg) % 360) + 360) % 360;
  return off <= width + 1e-9;
};
export const signedOff = (th, centre) => (((th - centre + 180) % 360) + 360) % 360 - 180;

/**
 * The section's admissible azimuths for one camera pose, measured against the plugs this tree draws.
 * A flash can only be pictured in CUTAWAY for a plug the plane keeps, and the glow sphere must not be
 * sliced in half, so at least one bank's spark gap has to stand `SPEC.plug.glowR` clear of the face
 * while the camera itself stays in the removed half.
 */
export function cutawayWindow(pose = {}) {
  const pos = pose.eye ?? V.homePos;
  const target = pose.target ?? V.homeTarget;
  const glow = SPEC.plug.glowR;
  const st = plugStack();
  const banks = Object.keys(SPEC.banks).map((id) => {
    const p = bankPoint(id, st.bottom, 0, 0);
    return { bank: id, ...keepArc(p, glow) };
  });
  const eye = clippedArc({ y: pos[1] - target[1], z: pos[2] - target[2] }, glow);
  return { glowCm: glow, banks, eye, admissibleAt: (th) => banks.some((b) => inArc(th, b)) && inArc(th, eye) };
}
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
 * face turns towards the camera that asked for it - unless the plugs this tree
 * draws cannot survive that cut, in which case cutawayWindow() turns it to the
 * nearest azimuth that keeps one bank's spark gap whole (issue #133).
 *
 * three clips the half space where normal.p + constant < 0 (the kept side is
 * where it is positive), so the normal points AWAY from the camera.
 */
export function cutawaySpecs(opts = {}) {
  const pos = opts.eye ?? V.homePos;
  const target = opts.target ?? V.homeTarget;
  const eyeToFocus = [pos[0] - target[0], pos[1] - target[1], pos[2] - target[2]];
  const lateral = norm([0, eyeToFocus[1], eyeToFocus[2]]);
  const raw = [-lateral[0], -lateral[1], -lateral[2]]; // the camera's own direction, into the kept half
  const wantedDeg = (Math.atan2(raw[1], raw[2]) * 180) / Math.PI;
  const win = cutawayWindow({ eye: pos, target });
  // The camera's direction is used as-is whenever the plugs can survive it. When they cannot, the
  // face turns to the nearest azimuth that keeps one bank whole - a boundary is the only candidate,
  // because every constraint here is one arc and the nearest admissible azimuth to a forbidden one
  // lies on an arc boundary.
  let azimuthDeg = wantedDeg;
  let clamped = false;
  let admissible = win.admissibleAt(wantedDeg);
  if (!admissible) {
    const bounds = win.banks.flatMap((b) => [b.fromDeg, b.toDeg]).concat([win.eye.fromDeg, win.eye.toDeg]);
    const legal = bounds
      .filter((th) => win.admissibleAt(th))
      .sort((a, b) => Math.abs(signedOff(a, wantedDeg)) - Math.abs(signedOff(b, wantedDeg)));
    if (legal.length) {
      azimuthDeg = ((legal[0] + 180) % 360 + 360) % 360 - 180; // the published azimuth convention
      clamped = true;
      admissible = true;
    }
  }
  const th = (azimuthDeg * Math.PI) / 180;
  const normal = [0, Math.sin(th), Math.cos(th)];
  const lift = opts.lift ?? 0;
  // the plane passes through the crank axis; when the assembly is hoisted by the
  // explode lift, the cut follows the assembly instead of cutting through mid-part
  const constant = -dot(normal, [0, 0, lift]);
  return {
    normal,
    constant,
    lift,
    azimuthDeg,
    wantedDeg, // the camera's own lateral azimuth, before the window
    clamped, // true when the camera wanted a cut the drawn plugs cannot survive
    admissible, // false when no azimuth keeps a plug bank whole AND keeps the camera removed
    azimuthWindow: { glowCm: win.glowCm, banks: win.banks, eye: win.eye },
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
 *          connecting rod (+ its oil feed) -> piston -> head gasket -> head casting
 *          (+ every drilling bored in that head) -> valves -> valve springs ->
 *          spring buckets (tappets) -> cam covers.
 *          ONE chain per bank, not two: the bores and the head sit on the same
 *          axis, so a piston pulled up its bore must clear the head that covers
 *          that bore. Splitting them into two chains lets a piston overtake the
 *          head it came out of, which is exactly what the first measurement of
 *          this table showed (pistons at 34.6 cm, heads at 12.0 cm).
 *   down : crank -> main bearing shells -> main caps -> cap bolts -> oil pan
 *          (+ its drain plug, which travels with the pan)
 *   fore : fore end disc -> fore main bushing -> cam drive sprocket (all slid off the nose)
 *   aft  : aft end disc -> aft main bushing -> flywheel (unbolted from the flange)
 *   out  : exhaust headers -> flange bolts (the bolts are the last thing at the flange)
 *   top  : head bolts -> intake plenums (the plenums sit over the valley, above everything)
 *   cams : each camshaft is pulled along its own bearing axis (fore), which is
 *          why it is not in the bank chain: it leaves the head sideways, not up.
 *
 * Parts deliberately NOT in the table, i.e. they stay with the reference casting
 * because they have no service interface in this model: crankcase, end-of-block
 * webs and support columns, cylinder liners (press-fit in the bore tunnel), the
 * main bearing necks and saddle carriers cast into the case itself (main-neck-*,
 * main-saddle-*), the pan rails, which
 * are cast integral with the block, and the oil drillings bored in the casting
 * (oil-gallery, oil-sump-*, oil-main-*, oil-flank-*) and the coolant passages cast or bored in
 * it (coolant-jacket-*, coolant-port-cyl*-block): a hole cannot be separated from the metal it
 * is bored in.
 */
export function explodeRules() {
  return [
    rule(/^crank$/, 'down', 1),
    rule(/^main-shell-x(-?[\d.]+)[+-]$/, 'down', 2),
    rule(/^main-cap-/, 'down', 3),
    rule(/^main-bolt-/, 'down', 4),
    rule(/^oil-pan$/, 'down', 5),
    rule(/^pan-plug$/, 'down', 5),

    rule(/^rod-cyl\d+$/, (n) => `bank-${partBank(n)}`, 1),
    rule(/^piston-cyl\d+$/, (n) => `bank-${partBank(n)}`, 2),
    rule(/^gasket-[LR]$/, (n) => `bank-${partBank(n)}`, 3),
    // A spark plug is threaded into the head casting through the bored plug boss
    // (issue #119), so it leaves with that head: same family, same stage. Siblings of
    // one level get one distance from explodeOffsets(), which is what makes the plug
    // and its head travel together - measured in test/view.test.mjs.
    rule(/^plug-cyl\d+$/, (n) => `bank-${partBank(n)}`, 4),
    rule(/^head-[LR]$/, (n) => `bank-${partBank(n)}`, 4),
    rule(/^valve-cyl\d+-(intake|exhaust)$/, (n) => `bank-${partBank(n)}`, 5),
    rule(/^spring-cyl\d+-(intake|exhaust)$/, (n) => `bank-${partBank(n)}`, 6),
    rule(/^bucket-cyl\d+-(intake|exhaust)$/, (n) => `bank-${partBank(n)}`, 7),
    rule(/^cam-cover-[LR]-(intake|exhaust)$/, (n) => `bank-${partBank(n)}`, 8),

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

    // Oil drillings (issue #125 slice 2H). A way travels with the part it is bored in and
    // with the bearing it feeds: every drilling bored in a head - its own gallery, the
    // crossover to the other cam line, the riser up to each cam bearing - leaves with that
    // head at the head's stage; a rod feed leaves with the rod whose big end it feeds; the
    // pump and its pickup unbolt off the sump and travel with the pan. Ways bored in the
    // reference casting get no rule, exactly like the liners and webs above.
    rule(/^oil-(head|cross|cam)-/, (n) => `bank-${partBank(n)}`, 4),
    rule(/^oil-rod-cyl\d+$/, (n) => `bank-${partBank(n)}`, 1),
    rule(/^oil-(pump|pickup)$/, 'down', 5),

    // Coolant passages (issue #125 slice 2M). Same law as the drillings: a water passage cast
    // or bored in the reference casting - the jackets and the block half of each feed bore -
    // gets no rule, and each head's trough plus its throat leaves with that head at the head's
    // stage, so a hoisted head carries the water holes bored in it instead of leaving them
    // hanging where the head was.
    rule(/^coolant-(port-cyl\d+-head|trough-)/, (n) => `bank-${partBank(n)}`, 4),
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
  const floor = SPEC.stand.floorZ + S.floorMargin;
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
  const perCyl = /^(piston|rod|valve|spring|bucket|plug)-cyl(\d+)(?:-(intake|exhaust))?$/.exec(name);
  if (perCyl) {
    const c = SPEC.cylinders.find((k) => k.num === Number(perCyl[2]));
    const what = { piston: 'Piston', rod: 'Connecting rod', valve: 'Valve', spring: 'Valve spring', bucket: 'Spring bucket (tappet)', plug: 'Spark plug' }[perCyl[1]];
    const side = perCyl[3] ? ` ${perCyl[3]}` : '';
    const station = c ? `station ${SPEC.block.stations[c.station]}, ${c.bank === 'L' ? 'left' : 'right'} bank, fire ${c.powerTDC}\u00b0` : '';
    return `${what} - cylinder ${perCyl[2]}${side} - ${station}`;
  }
  const cam = /^cam-([LR])-(intake|exhaust)$/.exec(name);
  if (cam) return `Camshaft - ${cam[1] === 'L' ? 'left' : 'right'} bank ${cam[2]} (half crank speed)`;
  const cover = /^cam-cover-([LR])-(intake|exhaust)$/.exec(name);
  if (cover) return `Cam cover - ${cover[1] === 'L' ? 'left' : 'right'} bank ${cover[2]}`;
  const head = /^head-([LR])$/.exec(name);
  if (head) return `Cylinder head - ${head[1] === 'L' ? 'left' : 'right'} bank`;
  const gasket = /^gasket-([LR])$/.exec(name);
  if (gasket) return `Head gasket - ${gasket[1] === 'L' ? 'left' : 'right'} bank`;
  const intake = /^intake-([LR])$/.exec(name);
  if (intake) return `Intake plenum - ${intake[1] === 'L' ? 'left' : 'right'} bank`;
  const header = /^headers-([LR])$/.exec(name);
  if (header) {
    const n = SPEC.block.stations.length;
    return `Exhaust headers (${n} into 1) - ${header[1] === 'L' ? 'left' : 'right'} bank`;
  }
  if (name === 'head-bolts') return 'Head bolts (both banks)';
  // The throw list is printed from SPEC.crank.pinAz, so the identity the part
  // reports is the geometry the renderer was actually built from.
  if (name === 'crank') {
    const az = SPEC.crank.pinAz.join('/');
    return `Crankshaft - ${SPEC.cylinders.length / 2}-cylinder V, ${SPEC.crank.pinAz.length} pins at ${az}\u00b0, twin rods per pin`;
  }
  if (name === 'flywheel') return 'Flywheel and ring gear';
  if (name === 'sprocket') return 'Cam drive sprocket (18 teeth -> cams turn at half crank)';
  if (/^main-cap-/.test(name)) return `Main bearing cap - station ${name.slice(9)}`;
  if (/^main-bolt-/.test(name)) return `Main cap bolts - station ${name.slice(10)}`;
  const shell = /^main-shell-x(-?[\d.]+)([+-])$/.exec(name);
  if (shell)
    return `Main bearing shell - station ${shell[1]} ${shell[2] === '+' ? 'upper' : 'lower'} half - line-bored, parted at the horizontal plane (issue #47)`;
  const saddle = /^main-saddle-x(-?[\d.]+)$/.exec(name);
  if (saddle)
    return `Main bearing saddle - station ${saddle[1]} - the cast carrier behind the upper half of the seat, ribbed into the drum wall`;
  if (/^main-bush-/.test(name)) return `Front/rear main bushing (${name.slice(10)})`;
  if (/^end-disc-/.test(name)) return `Block end disc (${name.slice(9)}) - the face the stand locates on`;
  if (name === 'oil-pan') return 'Oil pan (cast steel, on the pan rails)';
  if (name === 'pan-plug') return 'Oil drain plug';
  // The variant's own sump iron (issue #163): labels generated from the published
  // datum rows, so a moved flange cannot leave a stale plane in the menu.
  if (name === 'ohv-pan')
    return `OHV oil pan (cast steel, sealing on the variant flange face z ${ohvPanDatum().panSealZ.toFixed(2)}, the ${OIL.panDepth} cm sump down to z ${ohvPanDatum().sumpFloorZ.toFixed(2)})`;
  if (name === 'ohv-pan-plug') return 'OHV oil drain plug (flush with the variant sump floor)';
  if (name === 'ohv-pump')
    return `OHV oil pump (at ${OIL.pumpClr} cm off the variant sump floor, discharging into the ${OIL.galleryDrill} cm gallery)`;
  if (name === 'ohv-pickup')
    return `OHV pan oil pickup (screen ${OIL.pickupClr} cm above the variant sump floor, feeding the pump)`;
  // The oil network (issue #125 slice 2H). Every label is generated from the published row
  // and the route id, so a drilling that moves or a radius that changes cannot leave a menu
  // entry naming a number the model no longer publishes.
  if (name === 'oil-gallery')
    return `Main oil gallery (${OIL.galleryDrill} cm drilling in a ${OIL.galleryR} cm wall band, ${OIL.galleryHalfX} cm each side of centre, leaving ${OIL.galleryWallMin} cm of wall)`;
  if (name === 'oil-pump')
    return `Oil pump (at ${OIL.pumpClr} cm off the sump floor, discharging into the ${OIL.galleryDrill} cm gallery)`;
  if (name === 'oil-pickup')
    return `Pan oil pickup (screen ${OIL.pickupClr} cm above the sump floor, feeding the pump)`;
  const sump = /^oil-sump-x(-?[\d.]+)$/.exec(name);
  if (sump)
    return Number(sump[1]) === OIL.pickupX
      ? `Pump discharge into the gallery (x ${sump[1]}, ${OIL.feedDrill} cm drilling)`
      : `Sump drain into the gallery (x ${sump[1]}, ${OIL.feedDrill} cm drilling)`;
  const mainFeed = /^oil-main-x(-?[\d.]+)$/.exec(name);
  if (mainFeed)
    return `Main bearing oil feed - station ${mainFeed[1]} (${OIL.feedDrill} cm drilling to the ${OIL.mainShellR} cm shell stand)`;
  const flank = /^oil-flank-([LR])-(-?[\d.]+)$/.exec(name);
  if (flank)
    return `Block flank oil riser - ${flank[1] === 'L' ? 'left' : 'right'} bank, station ${flank[2]} (${OIL.riserDrill} cm riser up the ${OIL.flankOut} cm flank band to the head gallery)`;
  const headGal = /^oil-head-([LR])-(intake|exhaust)$/.exec(name);
  if (headGal)
    return `Head cam oil gallery - ${headGal[1] === 'L' ? 'left' : 'right'} bank ${headGal[2]} (${OIL.feedDrill} cm drilling in the head at along ${OIL.headGalleryA}, out ${OIL.headGalleryOut})`;
  const cross = /^oil-cross-([LR])-(fore|aft)$/.exec(name);
  if (cross)
    return `Cam gallery crossover - ${cross[1] === 'L' ? 'left' : 'right'} bank ${cross[2]} (${OIL.feedDrill} cm drilling at x ${OIL.crossoverX}, feeding the ${SPEC.cam.bearings.length} bearing stations of that line)`;
  const camFeed = /^oil-cam-([LR])-(intake|exhaust)-x(-?[\d.]+)$/.exec(name);
  if (camFeed)
    return `Cam bearing oil riser - ${camFeed[1] === 'L' ? 'left' : 'right'} bank ${camFeed[2]} cam, station ${camFeed[3]} (${OIL.feedDrill} cm riser to the shell at ${SPEC.cam.bearing.boreR} cm bore, ${SPEC.cam.bearing.oilHoleR} cm oil hole)`;
  const rodFeed = /^oil-rod-cyl(\d+)$/.exec(name);
  if (rodFeed) {
    const c = SPEC.cylinders.find((k) => k.num === Number(rodFeed[1]));
    return `Rod bearing oil feed - cylinder ${rodFeed[1]} - ${c ? `station ${SPEC.block.stations[c.station]}, ${c.bank === 'L' ? 'left' : 'right'} bank` : ''} (${OIL.feedDrill} cm drilling through the crank to the ${SPEC.rod.bigEndRadius} cm big end)`;
  }
  // The OHV variant's own network (slice 2N-4e). Same discipline: every number
  // comes out of SPEC.oil, SPEC.oil.ohv and the solved gallery stand, so a
  // re-solved stand updates the menu instead of leaving it stale beside it.
  const ohvGal = /^oil-ohv-gallery-([LR])$/.exec(name);
  if (ohvGal) {
    const g = ohvGalleryStand();
    return `OHV wall oil gallery - ${ohvGal[1] === 'L' ? 'left' : 'right'} bank drum wall (${OIL.galleryDrill} cm drilling bored along x at r ${g.r} mid-band, (${Math.abs(g.y).toFixed(2)}, ${g.z.toFixed(2)}) standing ${g.d.toFixed(2)} cm off the cam line, ${SPEC.oil.ohv.skinWallCm} cm clear of the boss skin)`;
  }
  const ohvRiser = /^oil-ohv-riser-([LR])$/.exec(name);
  if (ohvRiser)
    return `OHV oil riser - ${ohvRiser[1] === 'L' ? 'left' : 'right'} bank (${OIL.riserDrill} cm drilling: along the pan under the boss, then straight up its wall gallery - the straight chord from the pickup dips inside the skin, ${SPEC.oil.pickupX} cm out from the pickup screen)`;
  const ohvJ = /^oil-ohv-jfeed-(\d+)$/.exec(name);
  if (ohvJ)
    return `OHV cam journal feed ${ohvJ[1]} (${OIL.feedDrill} cm drilling bored at its wall gallery's own azimuth, through the drum wall and boss iron, capping on the press-fit ring bore face)`;
  const ohvL = /^oil-ohv-lfeed-cyl(\d+)-(intake|exhaust)$/.exec(name);
  if (ohvL)
    return `OHV lifter feed - cylinder ${ohvL[1]} ${ohvL[2]} (${OIL.feedDrill} cm drilling from the bank's wall gallery, bored perpendicular to the ${SPEC.variants.ohv.follower.boreR} cm bucket bore, tip half in the bore face)`;
  // The coolant network (issue #125 slice 2M). Labels are generated from SPEC.coolant the way
  // the oil ones come from SPEC.oil: a passage that moves cannot leave a menu entry naming a
  // number the table no longer publishes.
  const jacket = /^coolant-jacket-([LR])-(\w+)$/.exec(name);
  if (jacket)
    return `Water jacket - ${jacket[1] === 'L' ? 'left' : 'right'} bank ${jacket[2]} side (water at ${COOL.waterInCm}-${COOL.waterOutCm} cm off the bore axis, cast from along ${COOL.jacketFloorA} to ${COOL.jacketCrownA}, ${COOL.skinCm} cm casting skin, every wall claims at least ${COOL.wallMinCm} cm)`;
  const port = /^coolant-port-cyl(\d+)-(block|head)$/.exec(name);
  if (port) {
    const side = partBank(name) === 'L' ? 'left' : 'right';
    return port[2] === 'block'
      ? `Cylinder ${port[1]} coolant feed bore - ${side} bank block riser (${(COOL.deckA - COOL.jacketCrownA).toFixed(2)} cm climbed through the deck band from the jacket crown at along ${COOL.jacketCrownA}, ${2 * COOL.portHalfXcm} cm wide)`
      : `Cylinder ${port[1]} coolant feed bore - ${side} bank head throat (from the head deck face down ${COOL.throatCm} cm to the trough floor at along ${COOL.headTroughFloorA}, ${2 * COOL.portHalfXcm} cm wide)`;
  }
  const trough = /^coolant-trough-cyl(\d+)$/.exec(name);
  if (trough)
    return `Deck coolant trough - cylinder ${trough[1]} (${COOL.headTroughFloorA}-${COOL.headCrownA} cm, bored under the head's ${SPEC.oil.headGalleryA} cm oil gallery, ${2 * COOL.headTroughHalfXcm} cm across its station)`;
  if (/^liner-cyl/.test(name)) return `Cylinder liner - cylinder ${name.slice(9)}`;
  if (/^column-/.test(name)) return `Bank support column (${name})`;
  if (/^web-/.test(name)) return `Block web (${name})`;
  if (name === 'crankcase') return 'Crankcase casting (the reference casting)';
  if (name === 'pan-rails') return 'Pan rail flange (cast integral with the block)';
  if (/^flange-bolts-/.test(name)) return `Header flange bolts - ${partBank(name) === 'L' ? 'left' : 'right'} bank`;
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
