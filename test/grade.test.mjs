// Issue #121 (grade half, V12 line): the oracle for the grade rubric specs/grade.md.
//
// The first review (https://x.com/Bassmaster187/status/2121203346744778851, quoted in
// full in issue #8's addendum comment 6916707859) named five mechanical complaints and
// one thing worth keeping. The v8 line answers them under rows A1-G1..A1-G10; this
// file is the V12 line's own oracle: every claim token the rubric prints has to equal
// what test/support/grade-facts.mjs measures off THIS tree's published modules right
// now, and each law below re-checks the mechanical structure the rubric rests on -
// closed valley jackets whose feed bores cross the deck face, five roller chains (four
// DOHC, one OHV) whose engagement closes inside the published tensioner travel, a lobe
// ground with a base circle and a zero-slope closing ramp read through the follower's
// contact law, a split line-bored bearing stack no 2.8 cm nose can pass, and an oil
// route that walks back to the pump.
//
// What this file does NOT do: it does not re-gate geometry and it opens no ledger.
// The rows the rubric cites keep their own proofs - A2-G2 (the V12 forms of the
// no-penetration, 2:1, lobe-vs-lift and oil-path oracles), A2-G3 (the screenshot
// evidence for jackets, galleries, cam drive and smallEndInsidePiston), P2-G2 (the
// whole V12 test set passing) and G11 (the picture oracle). GATES.md stays
// byte-identical: this line has no rubric ledger row, and the rubric has to say so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { SPEC, MAIN_CAPS_X } from '../src/engine/spec.js';
import { chainPitch } from '../src/engine/drive.js';
import { bearingFacts, coolingFacts, driveFacts, lobeFacts, oilFacts, praiseFacts } from './support/grade-facts.mjs';
import { eventDuration, lobeContactLift } from '../src/engine/timing.js';
import { coolantNetwork } from '../src/engine/coolant.js';

const VALVES = ['intake', 'exhaust'];

const GRADE = '#121 GRADE';
const RUBRIC_URL = new URL('../specs/grade.md', import.meta.url);
let rubricText = null;

// The one text this rubric is written against. Reading it lazily is what makes the
// RED run name the missing rubric instead of dying on an import: tmp/v12-121b-red.out.
const rubric = () => {
  if (rubricText === null) {
    try {
      rubricText = readFileSync(RUBRIC_URL, 'utf8');
    } catch {
      throw new Error(
        `${RUBRIC_URL.pathname}: issue #121 has no rubric to gate. specs/grade.md must state each complaint of the review, the V12 gate row that owns it and the number this build measures.`,
      );
    }
  }
  return rubricText;
};

// Every token some law asked the rubric to justify, with the measurement attached,
// and which laws got that far. Law 7 reads both back: it refuses a rubric number that
// drifted from its measurement BY NAMING THE TOKEN, refuses a printed number no law
// measured with a message naming the laws that never reached their claims, and
// refuses a measured number the rubric stopped printing.
const gatedTokens = new Map();
const reached = new Set();

// One claim of the rubric: register the token with what this generator measures now.
// The value comparison itself is law 7's job, so a hand-changed number in the rubric
// fails THERE, naming the token (tmp/v12-121b-nc.out is that negative control).
const claim = (token, measured) => {
  gatedTokens.set(token, measured);
  rubric();
};

test(`${GRADE}: complaint 1 - the V12 casts a block with closed water jackets and feed bores that keep going through the head instead of stopping at the gasket`, () => {
  const f = coolingFacts();
  const net = f.net;
  const C = SPEC.coolant;
  assert.equal(net.variant, 'dohc', `coolantNetwork reported variant ${net.variant}`);
  assert.equal(net.counts.bands, C.bands.length, `${net.counts.bands} coolant bands against the ${C.bands.length} SPEC.coolant.bands publishes`);
  assert.equal(net.counts.jackets, 2 * C.bands.length, `${net.counts.jackets} jackets against the ${2 * C.bands.length} those bands give on two banks - the review's "you also could not build cooling of the engine block this way"`);
  assert.equal(net.counts.risers, SPEC.cylinders.length, `${net.counts.risers} feed bores against one per cylinder on this ${SPEC.cylinders.length}-cylinder block`);
  assert.equal(net.counts.troughs, SPEC.cylinders.length, `${net.counts.troughs} head troughs against one per cylinder's head`);
  // A water jacket is a void the casting closes on every side.
  for (const j of net.jackets) {
    for (const wall of ['floor', 'crown', 'skin', 'land', 'x0', 'x1']) {
      assert.ok(j.walls[wall] > 0, `${j.id}: its ${wall} wall measures ${j.walls[wall]}, so this jacket is open and is not a void the water can stand in`);
    }
    assert.ok(j.leg.a1 > j.leg.a0 && j.leg.x1 > j.leg.x0, `${j.id}: its leg has no extent (along ${j.leg.a0}..${j.leg.a1}, crankwise ${j.leg.x0}..${j.leg.x1})`);
    assert.deepEqual(j.opens, [], `${j.id}: a closed cavity hands water out only through the feed bores, but it already opens at ${JSON.stringify(j.opens)}`);
  }
  // The addendum's item 1 asks for passages that "keep going through the heads": the
  // same window carries on into the head casting - one block leg, one head leg.
  for (const p of net.ports) {
    const casts = p.legs.map((l) => l.cast);
    for (const cast of ['block', 'head']) {
      assert.ok(casts.includes(cast), `${p.id}: its legs run through ${casts.join(', ')} only, so the passage stops at the ${cast} side of the gasket`);
    }
    for (const side of ['o0', 'o1']) {
      const band = new Set(p.legs.map((l) => l.leg[side]));
      assert.equal(band.size, 1, `${p.id}: its legs differ at ${side} (${[...band].join('/')}), so the bore does not line up with the jacket it drains - the gasket would be clamped over a half-open passage`);
    }
    const a0 = Math.min(...p.legs.map((l) => l.leg.a0));
    const a1 = Math.max(...p.legs.map((l) => l.leg.a1));
    assert.ok(a0 < C.deckA && a1 > C.deckA, `${p.id}: its passage spans along ${a0}..${a1} and never crosses the deck face at ${C.deckA}, so the water cannot leave the block`);
  }
  assert.equal(net.counts.members, net.counts.legs, `${net.counts.members} inspectable coolant members against ${net.counts.legs} legs - row A2-G3's census wants each of these inspectable, not painted`);
  // The boundaries this line states instead of hiding: the OHV block publishes no
  // jacket yet, and the hydraulics are named pending in the spec itself.
  assert.throws(() => coolantNetwork('ohv'), /no measured jacket/, 'coolantNetwork("ohv") published a jacket on this head; the rubric\'s stated boundary (the OHV block gets its band when the cam moves into the V) is no longer true and must be re-worded, not kept');
  assert.ok(net.pending.open.some((s) => /water pump/i.test(s)), 'SPEC.coolant.pending no longer names the water pump, so the rubric\'s "castings, not hydraulics" limit needs re-reading');
  for (const [token, value] of [
    ['cooling.jackets', net.counts.jackets],
    ['cooling.bands', net.counts.bands],
    ['cooling.risers', net.counts.risers],
    ['cooling.troughs', net.counts.troughs],
    ['cooling.legs', net.counts.legs],
    ['cooling.members', net.counts.members],
    ['cooling.deckA', C.deckA],
    ['cooling.portSpanCm', Number(f.shortest.span.toFixed(6))],
  ]) claim(token, Number(value.toFixed(6)));
  reached.add('cooling');
  console.log(`${GRADE} cooling: ${net.counts.jackets} valley-band jackets on 2 banks, ${net.counts.risers} deck-crossing feed bores, ${net.counts.troughs} head troughs, ${net.counts.legs} legs in ${net.counts.members} members; every bore carries a block leg and a head leg across the deck face at ${C.deckA}, shortest span ${f.shortest.span.toFixed(3)} cm (${f.shortest.id}); the outboard band is declared occupied by the 12 oil flank risers in SPEC.coolant.pending`);
});

test(`${GRADE}: complaint 2 - the cam drive is one roller-chain profile at 18/36 teeth that engages, closes and takes up its slack inside the published travel, on all four DOHC chains and the OHV central cam`, () => {
  const f = driveFacts();
  const travel = SPEC.chain.tensionerTravel;
  assert.equal(f.pitch, chainPitch(SPEC.cam.sprocket), `the crank sprocket cuts ${f.pitch.toFixed(6)} cm and the cam sprocket ${chainPitch(SPEC.cam.sprocket).toFixed(6)} cm, so this build does not run one chain profile`);
  assert.ok(Math.abs(f.pitch - (2 * Math.PI * SPEC.crank.sprocket.pitchR) / SPEC.crank.sprocket.teeth) < 1e-12, `the shared pitch ${f.pitch.toFixed(6)} is not what the published ${SPEC.crank.sprocket.teeth}-tooth sprocket at ${SPEC.crank.sprocket.pitchR} cm pitch radius gives`);
  assert.equal(f.dohc.chainCount, SPEC.cam.sprocket.bands.length, `${f.dohc.chainCount} DOHC chains against the ${SPEC.cam.sprocket.bands.length} published cam sprocket bands - the review's "the camshaft gears naturally do not work like this" wants every camshaft driven`);
  for (const r of f.dohc.runs) {
    assert.equal(r.teeth.crank, SPEC.crank.sprocket.teeth, `${r.bank}-${r.valve}: its crank sprocket carries ${r.teeth.crank} teeth against the published ${SPEC.crank.sprocket.teeth}`);
    assert.equal(r.teeth.cam, SPEC.cam.sprocket.teeth, `${r.bank}-${r.valve}: its cam sprocket carries ${r.teeth.cam} teeth against the published ${SPEC.cam.sprocket.teeth}`);
    assert.equal(r.teeth.cam / r.teeth.crank, SPEC.cam.halfSpeedRatio, `${r.bank}-${r.valve}: ${r.teeth.cam}/${r.teeth.crank} teeth is not the 1:${SPEC.cam.halfSpeedRatio} the cam has to turn at`);
    assert.ok(r.wrap.crank > 0 && r.wrap.cam > 0, `${r.bank}-${r.valve}: the chain engages ${r.wrap.crank} crank and ${r.wrap.cam} cam teeth, so nothing connects the two sprockets`);
    assert.ok(r.engagement.feasible, `${r.bank}-${r.valve}: its engagement at crank 0 is not feasible, so a span falls outside the ${travel} cm tensioner travel`);
    const t = f.takeUp(r);
    assert.ok(t > 0 && t <= travel, `${r.bank}-${r.valve}: take-up ${t.toFixed(6)} cm outside the published (0, ${travel}] cm tensioner travel`);
    assert.equal(r.linkCount, Math.round(r.loop / f.pitch), `${r.bank}-${r.valve}: ${r.linkCount} links do not come to its ${r.loop.toFixed(4)} cm loop at ${f.pitch.toFixed(4)} cm pitch`);
  }
  const o = f.ohv;
  assert.ok(Math.abs(o.D - SPEC.variants.ohv.camBelowCrankCm) < 1e-12, `the OHV chain spans ${o.D.toFixed(6)} cm against the published ${SPEC.variants.ohv.camBelowCrankCm} cm crank-to-cam distance`);
  assert.equal(o.teeth.crank * SPEC.cam.halfSpeedRatio, o.teeth.cam, `the OHV chain runs ${o.teeth.crank}/${o.teeth.cam} teeth, not the 1:${SPEC.cam.halfSpeedRatio}`);
  assert.ok(o.wrap.crank > 0 && o.wrap.cam > 0, `the OHV chain engages ${o.wrap.crank} crank and ${o.wrap.cam} cam teeth, so the variant's cam has no drive`);
  assert.ok(o.engagement.feasible, 'the OHV chain engagement at crank 0 is not feasible');
  assert.ok(f.takeUp(o) > 0 && f.takeUp(o) <= travel, `the OHV chain takes up ${f.takeUp(o).toFixed(6)} cm against the published ${travel} cm travel`);
  assert.equal(o.linkCount, Math.round(o.loop / f.pitch), `the OHV chain's ${o.linkCount} links do not come to its ${o.loop.toFixed(4)} cm loop`);
  // The four sprockets v12.0.0 left stacked in 0.3 cm bands with nothing between
  // them now each ride their own chain in their own band, further apart than wide.
  assert.ok(f.bandPitch > f.width, `neighbour cam sprocket bands stand ${f.bandPitch.toFixed(4)} cm apart while a chain this build cuts is ${f.width.toFixed(4)} cm wide, so two chains would stand in one another`);
  for (const [token, value] of [
    ['drive.pitchCm', f.pitch],
    ['drive.chainWidthCm', f.width],
    ['drive.bandPitchCm', f.bandPitch],
    ['drive.chainsDohc', f.dohc.chainCount],
    ['drive.chainsOhv', 1],
    ['drive.centreDohcCm', f.dohc.runs[0].D],
    ['drive.centreOhvCm', o.D],
    ['drive.linksDohc', f.dohc.runs[0].linkCount],
    ['drive.linksOhv', o.linkCount],
    ['drive.worstTakeUpCm', f.takeUp(f.worst.chain)],
    ['drive.tensionerTravelCm', travel],
  ]) claim(token, Number(value.toFixed(6)));
  reached.add('cam drive');
  console.log(`${GRADE} cam drive: ${f.runs.map((r) => `${r.id}: D ${r.chain.D.toFixed(4)} cm, ${r.chain.teeth.crank}/${r.chain.teeth.cam} teeth, wrap ${r.chain.wrap.crank}+${r.chain.wrap.cam}, ${r.chain.linkCount} links, take-up ${f.takeUp(r.chain).toFixed(4)} cm`).join('; ')}; one shared profile at ${f.pitch.toFixed(4)} cm pitch, band pitch ${f.bandPitch.toFixed(4)} against a ${f.width.toFixed(4)} cm chain width; v12.0.0 left four cam sprockets in 0.3 cm bands across a 35.984 cm gap with no chain at all`);
});

test(`${GRADE}: complaint 3 - every lobe is machined with a base circle, ramps, flanks and a nose, and the lift its follower rides on comes from the contact law instead of the radius along the follower ray`, () => {
  const facts = VALVES.map((v) => lobeFacts(v));
  const drawn = readFileSync(new URL('./valvetrain.test.mjs', import.meta.url), 'utf8');
  const read = [];
  for (const l of facts) {
    assert.equal(l.duration, eventDuration(l.valve), `${l.valve}: its grind facts name ${l.duration} crank deg of event while timing.js publishes ${eventDuration(l.valve)}`);
    assert.ok(l.nose > l.base, `${l.valve}: its nose stands at ${l.nose} cm against a ${l.base} cm base circle, so this is not a lobe`);
    assert.equal(l.base, SPEC.head.camBaseRadius, `${l.valve}: its base circle is ${l.base} cm, not the published ${SPEC.head.camBaseRadius} cm`);
    assert.ok(Math.abs(l.lift - SPEC.valves.maxLift) < 1e-9, `${l.valve}: the lift at its nose is ${l.lift} cm, not the published ${SPEC.valves.maxLift} cm`);
    assert.ok(l.baseArc >= 180, `${l.valve}: its base circle covers ${l.baseArc} of the 360 cam deg, so the follower has no base circle to sit on between events`);
    assert.ok(Math.abs(2 * l.half - l.duration / 2) < 1e-9, `${l.valve}: the lift runs over ${2 * l.half} cam deg while its event lasts ${l.duration} crank deg = ${l.duration / 2} cam deg - the grind and the event disagree`);
    // A grinder's profile: steepest through the flank, back onto the base circle
    // with a shallow ramp and zero slope - not a step.
    assert.ok(l.rampSlope * 4 < l.midSlope, `${l.valve}: 0.01 cam deg before its base circle the lift still falls ${l.rampSlope.toFixed(4)} cm per cam deg against ${l.midSlope.toFixed(4)} cm through its flank, so the profile closes like a step rather than a ramp`);
    assert.ok(l.edgeLift < 1e-3, `${l.valve}: it still carries ${l.edgeLift.toFixed(6)} cm of lift 0.01 cam deg before its base circle, so the outline does not close onto the base circle`);
    assert.equal(l.edgeRadius, l.base, `${l.valve}: past its half-duration its outline measures ${l.edgeRadius} cm instead of the ${l.base} cm base circle`);
    let prev = l.lift;
    let rise = 0;
    for (let psi = 0.25; psi <= l.half; psi += 0.25) {
      const x = lobeContactLift(l.valve, psi);
      rise = Math.max(rise, x - prev);
      prev = x;
    }
    assert.equal(rise, 0, `${l.valve}: its lift rises again by ${rise.toFixed(6)} cm somewhere between nose and base circle, so the profile is not a single machined flank`);
    // An undercut is a flat face cutting into the lobe: h + h'' <= 0. The tightest
    // curvature IS the published ground nose radius by the way p is derived.
    assert.ok(l.curvature > 0, `${l.valve}: its tightest outline curvature is ${l.curvature} cm, so a flat follower intersects this lobe instead of riding it`);
    assert.ok(Math.abs(l.curvature - SPEC.valves.lobeNoseRadius) < 1e-6, `${l.valve}: its tightest curvature measures ${l.curvature} cm against the published ground nose radius SPEC.valves.lobeNoseRadius ${SPEC.valves.lobeNoseRadius} cm`);
    assert.ok(l.walk < SPEC.head.bucketRadius, `${l.valve}: its contact point walks ${l.walk.toFixed(4)} cm off the follower ray while the published bucket face is ${SPEC.head.bucketRadius} cm across, so the follower would ride off the lobe`);
    // The two laws are different numbers: reading lift off the polar radius
    // mis-states it, which is what made lifters sink into the lobes (v12 measured
    // that old plane 0.6190 cm into the bucket, tmp/v12-343-2n-contact-red.out).
    assert.ok(l.radialErr > 0.05, `${l.valve}: the contact lift and the polar radius agree everywhere (worst ${l.radialErr.toFixed(6)} cm at psi ${l.radialAt.toFixed(1)} cam deg), so this build is back to reading lift off the radius`);
    read.push(`${l.valve}: base ${l.base} cm, nose ${l.nose} cm, ${l.duration} crank deg, base circle ${l.baseArc} cam deg, walk ${l.walk.toFixed(4)} cm, tightest curvature ${l.curvature.toFixed(4)} cm, contact-vs-radius ${l.radialErr.toFixed(4)} cm at psi ${l.radialAt.toFixed(1)}`);
  }
  // The knife-edge oracle is replaced, not left beside a no-penetration gate: what
  // the cam is cut to is measured against the drawn lobe iron through the machined
  // outline - test/valvetrain.test.mjs keeps naming both.
  assert.match(drawn, /lobeProfileRadius/, 'test/valvetrain.test.mjs no longer names the machined outline (lobeProfileRadius), so nothing gates the profile the cam is cut to against the drawn lobe');
  assert.match(drawn, /geometry\.attributes\.position/, 'test/valvetrain.test.mjs no longer reads the drawn lobe vertices, so the profile claim has no drawn-iron half left');
  // The OHV cam is ground to the lift its lever multiplies up, and stays rideable.
  const grind = SPEC.valves.maxLift / SPEC.variants.ohv.rockerRatio;
  const ohvGrind = lobeFacts('intake', grind);
  assert.ok(Math.abs(ohvGrind.lift - grind) < 1e-12, `the OHV cam carries ${ohvGrind.lift} cm at its nose while its ${SPEC.variants.ohv.rockerRatio} lever needs ${SPEC.valves.maxLift} cm at the valve`);
  for (const v of VALVES) {
    const l = lobeFacts(v, grind);
    assert.ok(l.curvature > 0, `${v} at the OHV grind: tightest curvature ${l.curvature} cm, so the OHV lifter would intersect this lobe`);
    assert.ok(l.walk < SPEC.variants.ohv.lifterFaceRadius, `${v} at the OHV grind: walk ${l.walk.toFixed(4)} cm off the ray against a ${SPEC.variants.ohv.lifterFaceRadius} cm lifter face`);
  }
  for (const [token, value] of [
    ['lobe.baseCm', facts[0].base],
    ['lobe.noseCm', facts[0].nose],
    ['lobe.liftCm', facts[0].lift],
    ['lobe.intakeHalfCamDeg', facts[0].half],
    ['lobe.exhaustHalfCamDeg', facts[1].half],
    ['lobe.intakeDurationCrankDeg', facts[0].duration],
    ['lobe.exhaustDurationCrankDeg', facts[1].duration],
    ['lobe.baseArcCamDeg', facts[0].baseArc],
    ['lobe.minCurvatureCm', Math.min(facts[0].curvature, facts[1].curvature)],
    ['lobe.maxWalkCm', Math.max(facts[0].walk, facts[1].walk)],
    ['lobe.bucketRadiusCm', SPEC.head.bucketRadius],
    ['lobe.radialLawErrorCm', Math.max(facts[0].radialErr, facts[1].radialErr)],
    ['lobe.ohvGrindCm', grind],
  ]) claim(token, Number(value.toFixed(6)));
  reached.add('lobes');
  console.log(`${GRADE} lobes: ${read.join('; ')}; the OHV cam is ground to ${grind.toFixed(6)} cm for its ${SPEC.variants.ohv.rockerRatio} lever; v12.0.0 read lift off the polar radius - the same knife-edge law the addendum saw as lifters sinking into the lobes`);
});

test(`${GRADE}: complaint 4 - the cam bearings are a split, line-bored stack with running clearance and drilled oil ways, the OHV cam a front-insert tunnel stack, and no closed ring has to pass the nose the cam carries`, () => {
  const facts = bearingFacts();
  const s = facts.stack;
  // The review's defect: a full 360-degree boss whose 2.10 cm bore is smaller than
  // its 2.80 cm lobe nose. The bore still sits under the nose, so the ring is split.
  assert.ok(s.tunnelR < s.noseReach, `the DOHC line bore measures ${s.tunnelR} cm against a ${s.noseReach} cm nose: a bored bearing on a closed boss would no longer be an assembly problem but a fiction`);
  assert.ok(s.tabR > s.noseReach, `the split's bolt tabs stand at ${s.tabR.toFixed(4)} cm while the cam carries a ${s.noseReach} cm nose, so the halves could not be bolted together around it`);
  assert.ok(s.tabHalf < SPEC.cam.bearingHalf, `the tab spans ${s.tabHalf} cm against a ${SPEC.cam.bearingHalf} cm bearing half, so it is not inset in the split plane and the two halves are not a cap and a cradle`);
  // A shell with running clearance, not a cast bore the cam turns in: every wall
  // in order, journal < shell inside < line < bore, and the film is the only clearance.
  assert.ok(s.oilFilm > 0 && s.shellWall > 0, `the stack publishes ${s.oilFilm} cm of oil film and ${s.shellWall} cm of shell wall`);
  assert.ok(s.journalR < s.shellIdR && s.shellIdR < s.lineR && s.lineR < s.tunnelR, `the stack is out of order: journal ${s.journalR}, shell inside ${s.shellIdR}, line ${s.lineR}, bore ${s.tunnelR}`);
  assert.ok(Math.abs(s.lineR - SPEC.cam.bearingR) < 1e-12, `the walls build to ${s.lineR} cm while SPEC.cam.bearingR publishes ${SPEC.cam.bearingR} cm of bearing radius`);
  assert.ok(Math.abs(s.runningClearance - s.oilFilm) < 1e-12, `the running clearance ${s.runningClearance} is not the published ${s.oilFilm} cm film`);
  assert.ok(s.noseVsBore > 0, `nose ${s.noseReach} no longer stands over the ${s.tunnelR} cm bore, so the stated reason this tunnel is split is gone and the rubric line needs re-deriving`);
  // Each half carries its own oil way on its own side of the split plane.
  for (const [side, az] of Object.entries(facts.oilAz)) {
    assert.ok(az.cradle > 90 && az.cradle < 270, `bank ${side}: the cradle drilling stands at ${az.cradle.toFixed(3)} deg, outside the deck-side half (90..270) its tunnel cradle is bored over`);
    const cap = ((az.cap % 360) + 360) % 360;
    assert.ok(cap <= 90 || cap >= 270, `bank ${side}: the cap drilling stands at ${cap.toFixed(3)} deg, on the cradle's side of the split plane, so the two halves share one oil way`);
  }
  assert.ok(s.oilHoleR > 0, `the shell oil hole measures ${s.oilHoleR} cm, so no shell is fed`);
  assert.equal(facts.columns, SPEC.cam.bearings.length * 4, `${facts.columns} DOHC bearing columns against the ${SPEC.cam.bearings.length} stations this build publishes per cam line on 2 cam lines per bank and 2 banks`);
  // The OHV variant puts its cam in the block: nose under the retainer opening, so
  // the cam slides in from the front past press-fit rings, and every lobe group
  // keeps axial air off its neighbour journals.
  const o = facts.ohvStack;
  assert.ok(Math.abs(o.nose - (SPEC.head.camBaseRadius + SPEC.valves.maxLift / SPEC.variants.ohv.rockerRatio)) < 1e-12, `the OHV cam's swept nose is ${o.nose} cm, not base circle plus the lever-reduced grind`);
  assert.ok(o.nose < o.ringId, `the OHV nose ${o.nose} cm does not clear the ${o.ringId} cm retainer opening, so this cam cannot be slid into its tunnel from the front`);
  assert.ok(o.ringId < o.tunnelBore && o.tunnelBore < o.skinEnv, `the OHV stack is out of order: retainer opening ${o.ringId}, tunnel bore ${o.tunnelBore}, boss skin ${o.skinEnv}`);
  assert.ok(o.journalR > o.nose, `the OHV journal ${o.journalR} cm does not stand over the ${o.nose} cm nose the shell has to run inside of`);
  assert.equal(facts.journals.journals.length, 7, `the OHV cam carries ${facts.journals.journals.length} press-fit journals on ${SPEC.block.stations.length} lobe-group stations, not one between and beside every group`);
  assert.ok(facts.minJournalAir >= 0.2 - 1e-9, `the OHV lobe groups keep ${facts.minJournalAir.toFixed(4)} cm of axial air off a journal, under the 0.2 cm grinder fillet room ohv.js derives with`);
  for (const [token, value] of [
    ['bearing.oilFilmCm', s.oilFilm],
    ['bearing.shellWallCm', s.shellWall],
    ['bearing.lineBoreCm', s.tunnelR],
    ['bearing.castOutCm', s.castOdR],
    ['bearing.tabRingCm', s.tabR],
    ['bearing.dohcNoseCm', s.noseReach],
    ['bearing.oilHoleCm', s.oilHoleR],
    ['bearing.dohcColumns', facts.columns],
    ['bearing.ohvTunnelBoreCm', o.tunnelBore],
    ['bearing.ohvRingOpenCm', o.ringId],
    ['bearing.ohvNoseCm', o.nose],
    ['bearing.ohvJournals', facts.journals.journals.length],
  ]) claim(token, Number(value.toFixed(6)));
  reached.add('bearings');
  console.log(`${GRADE} bearings: DOHC line bore ${s.tunnelR.toFixed(4)} cm under a ${s.noseReach} cm nose (${s.noseVsBore.toFixed(2)} cm why-split), split bolt ring ${s.tabR.toFixed(4)} cm clear of it, ${s.oilFilm} cm film under a ${s.shellWall} cm shell, cradle oil azimuths ${Object.entries(facts.oilAz).map(([k, v]) => `${k} ${v.cradle.toFixed(2)}`).join('/')}, ${facts.columns} columns; OHV nose ${o.nose} cm through a ${o.ringId} cm retainer opening into a ${o.tunnelBore} cm tunnel with ${facts.journals.journals.length} press-fit journals, min axial air ${facts.minJournalAir.toFixed(2)} cm; v12.0.0 stood a full 360 deg ring bored to 2.10 cm under the same 2.80 cm nose`);
});

test(`${GRADE}: complaint 5 - pump, pickup, gallery and a drilled feed to every main, rod and cam bearing, through the crank to the rod bearings and on to the OHV wall galleries, lifters and journals, every route walking back to the pump`, () => {
  const o = oilFacts();
  const brg = bearingFacts();
  assert.ok(o.net.pump?.id && o.net.pickup?.id, `no pump (${o.net.pump?.id}) or pan pickup (${o.net.pickup?.id}) - the addendum's "no oil supply" half is still open`);
  assert.equal(o.dohc.kinds['main-feed'], MAIN_CAPS_X.length, `${o.dohc.kinds['main-feed']} main feeds against the ${MAIN_CAPS_X.length} main caps this seven-main V12 stands on`);
  assert.equal(o.dohc.kinds['rod-feed'], SPEC.cylinders.length, `${o.dohc.kinds['rod-feed']} rod feeds against ${SPEC.cylinders.length} cylinders`);
  assert.equal(o.dohc.kinds['cam-feed'], brg.columns, `${o.dohc.kinds['cam-feed']} DOHC cam feeds for the ${brg.columns} cam bearing columns this build casts - one bearing without a feed is a bearing without oil`);
  assert.equal(o.dohc.kinds['flank-riser'], 2 * SPEC.block.stations.length, `${o.dohc.kinds['flank-riser']} flank risers against 2 banks x ${SPEC.block.stations.length} cylinder stations`);
  assert.equal(o.dohc.kinds['head-gallery'], SPEC.cam.sprocket.bands.length, `${o.dohc.kinds['head-gallery']} head galleries against the 2 banks x 2 cam lines that carry the ${SPEC.cam.sprocket.bands.length} sprocket bands`);
  assert.equal(o.ohv.kinds['cam-feed'], brg.journals.journals.length, `${o.ohv.kinds['cam-feed']} OHV journal feeds for the ${brg.journals.journals.length} press-fit rings the variant's tunnel takes`);
  assert.equal(o.ohv.kinds['lifter-feed'], 2 * SPEC.cylinders.length, `${o.ohv.kinds['lifter-feed']} lifter feeds against 2 valves on each of ${SPEC.cylinders.length} cylinders`);
  const dry = [...o.dohc.dry, ...o.ohv.dry];
  assert.equal(dry.length, 0, `${dry.length} of ${o.dohc.total + o.ohv.total} routes cannot walk back to the pump - ${dry.slice(0, 3).map((w) => w.chain.join(' <- ')).join('; ')}`);
  const unpathed = [...o.dohc.unpathed, ...o.ohv.unpathed];
  assert.equal(unpathed.length, 0, `${unpathed.length} of ${o.dohc.total + o.ohv.total} routes have no drilled path (a path of at least two points at a positive drilling radius) - ${unpathed.slice(0, 3).join(', ')}`);
  for (const [token, value] of [
    ['oil.mains', o.dohc.kinds['main-feed']],
    ['oil.rods', o.dohc.kinds['rod-feed']],
    ['oil.camsDohc', o.dohc.kinds['cam-feed']],
    ['oil.camsOhv', o.ohv.kinds['cam-feed']],
    ['oil.liftersOhv', o.ohv.kinds['lifter-feed']],
    ['oil.flankRisers', o.dohc.kinds['flank-riser']],
    ['oil.headGalleries', o.dohc.kinds['head-gallery']],
    ['oil.feedsDohc', o.dohc.total],
    ['oil.feedsOhv', o.ohv.total],
    ['oil.dryRoutes', dry.length],
  ]) claim(token, Number(value.toFixed(6)));
  reached.add('oil');
  console.log(`${GRADE} oil: DOHC ${o.dohc.total} bored routes (${Object.entries(o.dohc.kinds).map(([k, v]) => `${v} ${k}`).join(', ')}), OHV ${o.ohv.total} ways (${Object.entries(o.ohv.kinds).map(([k, v]) => `${v} ${k}`).join(', ')}); every route walks back to ${o.net.pump.id} through the from-chain the model publishes (longest chain ${Math.max(...o.dohc.walks.concat(o.ohv.walks).map((w) => w.chain.length))} members, e.g. ${o.dohc.walks.find((w) => w.chain.length === Math.max(...o.dohc.walks.map((x) => x.chain.length))).chain.join(' <- ')}); v12.0.0 had no pump, pickup, gallery or feed drilling anywhere`);
});

test(`${GRADE}: the one thing the review praised is still there - the cutaway, its press-fit liners and the rod small end visible inside the piston`, () => {
  const shots = readFileSync(new URL('./screenshots.mjs', import.meta.url), 'utf8');
  const p = praiseFacts();
  // The gate the review's praise depends on has to keep measuring it, not mention it.
  assert.match(shots, /smallEndInsidePiston:/, 'test/screenshots.mjs no longer captures smallEndInsidePiston, so the rod-in-piston cutaway the review praised is no longer measured');
  assert.match(shots, /if \(!c\.smallEndInsidePiston\)/, 'test/screenshots.mjs captures smallEndInsidePiston but no longer refuses a piston whose rod small end sits outside it');
  assert.match(shots, /CUTAWAY/, 'test/screenshots.mjs no longer takes a CUTAWAY view, so the half of the build the review liked best has no evidence left');
  // The liner the cutaway shows is press-fit iron, and the water stands off it on a
  // cast land - the same walls the jacket laws read.
  assert.ok(Math.abs(p.linerOd - (p.boreShell + p.linerWall)) < 1e-9, `the liner is ${p.linerOd} cm OD while the machined bore wall is ${p.boreShell} cm and the published press-fit interference is ${p.linerWall} cm`);
  assert.ok(p.linerWall > 0, `the published press-fit interference is ${p.linerWall} cm, so nothing holds this liner in its bore`);
  assert.ok(Math.abs(p.waterIn - (p.linerOd + p.land)) < 1e-9, `the water's inner face sits at ${p.waterIn} cm while the liner is ${p.linerOd} cm OD and the land between them measures ${p.land} cm`);
  assert.ok(Math.abs(p.land - p.landPublished) < 1e-9, `the derived water land is ${p.land} cm while SPEC.coolant.landInCm publishes ${p.landPublished} cm`);
  for (const [token, value] of [
    ['praise.linerOdCm', p.linerOd],
    ['praise.linerWallCm', p.linerWall],
    ['praise.waterLandCm', p.land],
  ]) claim(token, Number(value.toFixed(6)));
  reached.add('cutaway kept');
  console.log(`${GRADE} cutaway kept: a ${p.boreShell} cm machined bore wall carries a ${p.linerWall} cm press-fit interference up to a ${p.linerOd} cm liner OD, with a ${p.land.toFixed(2)} cm cast land between that liner and the water at ${p.waterIn} cm; test/screenshots.mjs still captures and still refuses smallEndInsidePiston, and row A2-G3 measures it on all twelve cylinders`);
});

test(`${GRADE}: rubric integrity - every number the rubric prints equals what grade-facts measures now, every V12 row it leans on exists and says what GATES.md says, this line's ledger owns nothing it does not, and every complaint of the review is answered by name`, () => {
  const text = rubric();
  const gates = readFileSync(new URL('../GATES.md', import.meta.url), 'utf8');

  // 1. The number census. Each law above registered the tokens it measured with the
  //    measurement attached. A rubric number outside that set is an ungated claim;
  //    a token printed twice is two claims; and every registered token has to be
  //    printed back at exactly its measured value - that comparison is what refuses
  //    a hand-edited number BY ITS NAME.
  const wrote = [...text.matchAll(/`([a-z]+(?:\.[A-Za-z0-9]+)+) = (-?\d+(?:\.\d+)?)`/g)];
  const seen = new Map();
  for (const [, token, value] of wrote) {
    assert.ok(!seen.has(token), `specs/grade.md prints \`${token}\` twice (${seen.get(token)} and ${value}), so one of them is stale`);
    seen.set(token, value);
  }
  assert.ok(seen.size >= 45, `specs/grade.md prints ${seen.size} measured claims; the rubric owes one line per complaint it answers (five complaints, the praise it keeps, and the grade it claims)`);
  const ungated = [...seen.keys()].filter((t) => !gatedTokens.has(t));
  const silent = ['cooling', 'cam drive', 'lobes', 'bearings', 'oil', 'cutaway kept'].filter((n) => !reached.has(n));
  assert.equal(ungated.length, 0, `specs/grade.md prints ${ungated.map((t) => `\`${t}\``).join(', ')} with no law above measuring ${ungated.length > 1 ? 'them' : 'it'}${silent.length ? `; the laws that never reached their claims in this run are ${silent.join(', ')}, and one of them going red first is what left these claims unmeasured` : ''}`);
  assert.equal(gatedTokens.size, seen.size, `the laws measure ${gatedTokens.size} claims while the rubric prints ${seen.size} - one of the two is out of step with the other`);
  for (const [token, measured] of gatedTokens) {
    const printed = seen.get(token);
    assert.ok(printed !== undefined, `test/support/grade-facts.mjs measures \`${token}\` at ${measured} but specs/grade.md never prints that claim`);
    assert.ok(
      Math.abs(Number(printed) - measured) < 1e-6,
      `specs/grade.md claims \`${token} = ${printed}\` while test/support/grade-facts.mjs measures ${measured} at this head - the rubric has drifted from its generator`,
    );
  }

  // 2. The rows the rubric leans on. Every backticked row id has to be a row THIS
  //    line's GATES.md carries, and the rubric has to call it closed or open the way
  //    the checkbox has it. A rubric that quietly cites an open row as proof is
  //    worse than no rubric; a rubric that cites a v8-line row must label it as
  //    cross-line history, because this ledger does not carry it.
  const rows = new Map([...gates.matchAll(/^- \[([x ])\] ((?:[A-Z][0-9]+-)?G[0-9]+[a-z]*):/gm)].map((m) => [m[2], m[1] === 'x']));
  assert.ok(rows.size >= 20, `parsed ${rows.size} rows out of GATES.md; the oracle's own parsing rotted`);
  assert.ok([...rows.keys()].every((id) => !/^(A1|P1)-G/.test(id)), 'GATES.md carries A1-*/P1-* rows, so the v8-line cross-references below are no longer cross-line and the rubric wording must be updated, not kept');
  assert.ok(!/specs\/grade\.md/.test(gates), 'a GATES.md row now cites specs/grade.md, so the rubric\'s "no row of this ledger owns it" sentence is stale and must be updated in the same change that lands the row');
  const cited = new Map();
  for (const m of text.matchAll(/`((?:[A-Z][0-9]+-)?G[0-9]+[a-z]*)`/g)) {
    const id = m[1];
    if (!cited.has(id)) cited.set(id, new Set());
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 130).replace(/\s+/g, ' ');
    const status = after.match(/^\s*\((closed|open)\b/);
    if (status) cited.get(id).add(status[1] === 'closed');
  }
  assert.ok(cited.size >= 5, `specs/grade.md cites ${cited.size} gate rows; each of the five complaints names an owning V12 row and the grade names the picture and release rows`);
  for (const [id, stated] of cited) {
    assert.ok(rows.has(id), `specs/grade.md cites row ${id}, which this line's GATES.md does not carry`);
    assert.ok(stated.size > 0, `specs/grade.md cites row ${id} without saying whether it is closed or open, so a reader cannot tell what the rubric leans on`);
    assert.equal(stated.size, 1, `specs/grade.md calls ${id} both closed and open, so the reader cannot tell which side of the ledger the rubric leans on`);
    const [wroteStatus] = [...stated];
    assert.equal(wroteStatus, rows.get(id), `specs/grade.md says ${id} is ${wroteStatus ? 'closed' : 'open'} while GATES.md has it ${rows.get(id) ? 'closed' : 'open'}`);
  }
  // Cross-line history (the v8 rows and the reviewer's grade) may be cited but must
  // be labeled, never backticked into this ledger.
  for (const m of text.matchAll(/\b[AP]1-G[0-9]+\b/g)) {
    const window = text.slice(Math.max(0, m.index - 160), m.index + 200);
    assert.match(window, /v8 line/, `specs/grade.md cites v8-line row ${m[0]} without the words "v8 line" beside it, so a reader could take it for a row of this ledger`);
  }

  // 3. Each complaint of the review is answered under its own heading, in the
  //    reviewer's words, and the thing he praised is quoted rather than paraphrased.
  const sections = text.split(/^## /m).slice(1);
  assert.ok(sections.length >= 7, `specs/grade.md has ${sections.length} sections; the rubric owes one per complaint, one for the praise and one for the grade`);
  const phrases = [
    'not what an engine block looks like',
    'gears naturally do not work like this',
    'lobes are also unrealistic',
    'sink into the lobes',
    'camshaft bearings are also unrealistic',
    'oil supply to the bearing shells',
    'cutaway is the one I like best',
    'connecting rod also has to be supported',
  ];
  for (const phrase of phrases) {
    assert.ok(text.includes(phrase), `specs/grade.md never quotes "${phrase}" out of the review, so one of its complaints is not answered under its own words`);
  }
  for (const s of sections.slice(0, 6)) {
    const heading = s.split('\n')[0];
    assert.match(heading, /^[0-9]+\./, `specs/grade.md section "${heading}" is not numbered as a complaint of the review`);
    const ids = [...s.matchAll(/`((?:[A-Z][0-9]+-)?G[0-9]+[a-z]*)`/g)].map((m) => m[1]).filter((id) => rows.has(id));
    assert.ok(ids.length >= 1, `specs/grade.md section "${heading}" names no row of this line's GATES.md, so nothing on this line owns its proof`);
    assert.match(s, /Measured at this head:/, `specs/grade.md section "${heading}" answers without stating what this head measures`);
  }

  // 4. The grade and its limits. The target is the review's own scale, the reviewer's
  //    later B+ is cited as v8-line history, and what this rubric refuses to claim
  //    for v12 is stated beside it (AGENTS.md honesty: the caveat sits next to the
  //    claim). This line has no rubric ledger row, and the text has to say so.
  const grade = sections.find((s) => s.startsWith('Grade'));
  assert.ok(grade, 'specs/grade.md has no Grade section, so the rubric measures everything and grades nothing');
  assert.match(grade, /`2\+`/, 'specs/grade.md does not state the `2+` grade target of the addendum');
  assert.match(grade, /`3-`/, 'specs/grade.md does not name the `3-` grade the review gave at the baseline tags');
  assert.match(grade, /v8 line row A1-G9/, 'specs/grade.md does not cite the reviewer\'s reported B+ as v8-line row A1-G9 history, labeled as the cross-line report it is');
  assert.match(grade, /no rubric ledger row/, 'specs/grade.md does not state plainly that this line has no rubric ledger row of its own');
  const limits = [...grade.matchAll(/^- /gm)];
  assert.ok(limits.length >= 4, `specs/grade.md's Grade section lists ${limits.length} things it does not claim; the pending hydraulics, the occupied outboard jacket band, the landed release row G16 (not the rubric's claim) and the drawn-mesh todo clauses each owe one line`);
  reached.add('rubric');
  console.log(`${GRADE} rubric: ${seen.size} measured claims, all re-checked against their measurements; ${cited.size} cited V12 rows agree with GATES.md; ${sections.length} sections; ${limits.length} stated limits; target 2+ against 3- at the baseline tags, the reviewer's B+ cited as v8-line history, no ledger row claimed here`);
});
