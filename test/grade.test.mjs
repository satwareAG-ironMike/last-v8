// Slice 8AE (issue #8 addendum, GATES row A1-G10): the oracle for the grade rubric.
//
// The first review (https://x.com/Bassmaster187/status/2121203346744778851, quoted in full
// in issue #8's addendum comment 6916707859) named five mechanical complaints and one thing
// worth keeping. `specs/grade.md` answers each one with a number and points at the gate row
// that owns it. This file is what makes that answer refuse to rot: every claim token in the
// rubric has to equal what `test/support/grade-facts.mjs` measures off the published engine
// modules right now, and each law below re-checks the mechanical structure the rubric rests
// on - closed jackets that cross the deck face, a chain long enough for the distance it
// spans, a lobe with a base circle and a real closing ramp read through the follower's
// contact law, a bearing stack that is split where a nose cannot pass a bore, an oil feed
// that walks back to the pump.
//
// What this file does NOT do: it does not re-gate geometry. Row A1-G1 keeps the no-penetration
// proofs (and its stated refusal to claim the contact-patch walk, issue #108), A1-G2 the chain
// mesh, A1-G3 the machined profile against the drawn iron, A1-G4 the drilled oil ways against
// drawn iron, A1-G6 the inspectable census, A1-G7 the housing halves and shells. It reads the
// contracts those rows published. Issue #79's open drive-angle question and rows P1-G6 / A1-G5's
// open screenshot evidence stay exactly as those rows state them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { SPEC } from '../src/engine/spec.js';
import { chainPitch } from '../src/engine/drive.js';
import { bearingFacts, coolingFacts, driveFacts, lobeFacts, oilFacts, praiseFacts, VARIANTS } from './support/grade-facts.mjs';
import { camLiftCm, eventDuration, lobeContactLift } from '../src/engine/timing.js';

const VALVES = ['intake', 'exhaust'];

const GRADE = 'A1-G10 GRADE';
const RUBRIC_URL = new URL('../specs/grade.md', import.meta.url);
let rubricText = null;

// The one text this rubric is written against. Reading it lazily is what makes the row's
// RED run name the missing rubric instead of dying on an import.
const rubric = () => {
  if (rubricText === null) {
    try {
      rubricText = readFileSync(RUBRIC_URL, 'utf8');
    } catch {
      throw new Error(
        `${RUBRIC_URL.pathname}: row A1-G10 has no rubric to gate. specs/grade.md must state each complaint of the review, the gate row that owns it and the number this build measures.`,
      );
    }
  }
  return rubricText;
};

// Every token some law asked the rubric to justify, and which laws got that far. Law 7 reads
// both back: a number the rubric prints without any law measuring it fails the file, and the
// failure names the laws that never reached their claims, so a red law above is not reported
// as a rubric problem without saying so.
const gatedTokens = new Set();
const reached = new Set();

// One claim of the rubric, checked against this generator's measurement of the same name.
const claim = (token, measured) => {
  gatedTokens.add(token);
  const named = token.replace(/[.]/g, '\\.');
  const m = rubric().match(new RegExp(`\`${named} = (-?\\d+(?:\\.\\d+)?)\``));
  assert.ok(m, `specs/grade.md carries no \`${token} = ...\` claim, so the rubric does not state the number this law measures (${measured})`);
  const wrote = Number(m[1]);
  assert.ok(
    Math.abs(wrote - measured) < 1e-6,
    `specs/grade.md claims \`${token} = ${wrote}\` while test/support/grade-facts.mjs measures ${measured} at this head - the rubric has drifted from its generator`,
  );
  return wrote;
};

test(`${GRADE}: complaint 1 - both builds cast closed water jackets and coolant risers that keep going through the head instead of stopping at the gasket`, () => {
  const want = {
    jackets: 2 * SPEC.coolant.bands.length,
    risers: 2 * SPEC.coolant.bands.length * (SPEC.block.stations.length + 2),
  };
  const facts = coolingFacts();
  const read = [];
  for (const id of VARIANTS) {
    const net = facts.nets[id];
    assert.equal(net.variant, id, `coolantNetwork(${id}) reported variant ${net.variant}`);
    assert.equal(net.counts.jackets, want.jackets, `${id}: ${net.counts.jackets} jackets against the ${want.jackets} the published ${SPEC.coolant.bands.length} bands on two banks give - the review's "you also could not build cooling of the engine block this way"`);
    assert.equal(net.counts.risers, want.risers, `${id}: ${net.counts.risers} risers against the ${want.risers} those bands give over ${SPEC.block.stations.length} cylinder stations plus one end port each side`);
    // A water jacket is a void the casting closes on every side.
    for (const j of net.jackets) {
      for (const wall of ['floor', 'crown', 'inner', 'outer']) {
        assert.ok(j.walls[wall] > 0, `${id}/${j.id}: its ${wall} wall measures ${j.walls[wall]}, so this jacket is open and is not a void the water can stand in`);
      }
      assert.ok(j.leg.a1 > j.leg.a0 && j.leg.x1 > j.leg.x0, `${id}/${j.id}: its leg has no extent (along ${j.leg.a0}..${j.leg.a1}, across ${j.leg.x0}..${j.leg.x1})`);
    }
    // The addendum's item 1 asks for passages that "keep going through the heads": the same
    // window has to carry on into the head casting, which is a block leg and a head leg.
    for (const p of net.ports) {
      const casts = p.legs.map((l) => l.cast);
      for (const cast of ['block', 'head']) {
        assert.ok(casts.includes(cast), `${id}/${p.id}: its legs run through ${casts.join(', ')} only, so the passage stops at the ${cast} side of the gasket`);
      }
      for (const side of ['o0', 'o1']) {
        const band = new Set(p.legs.map((l) => l.leg[side]));
        assert.equal(band.size, 1, `${id}/${p.id}: its legs differ at ${side} (${[...band].join('/')}), so the riser does not line up with the jacket it drains`);
      }
      const a0 = Math.min(...p.legs.map((l) => l.leg.a0));
      const a1 = Math.max(...p.legs.map((l) => l.leg.a1));
      assert.ok(a0 < SPEC.coolant.deckA && a1 > SPEC.coolant.deckA, `${id}/${p.id}: its passage spans along ${a0.toFixed(4)}..${a1.toFixed(4)} and never crosses the deck face at ${SPEC.coolant.deckA}, so the water cannot leave the block`);
    }
    assert.equal(net.counts.members, net.counts.legs, `${id}: ${net.counts.members} inspectable coolant members against ${net.counts.legs} legs - the addendum's item 6 wants each of these inspectable, not painted`);
    read.push(`${id}: ${net.counts.jackets} jackets, ${net.counts.risers} risers, ${net.counts.links} head links, ${net.counts.galleries} head galleries, ${net.counts.legs} legs in ${net.counts.members} members`);
  }
  claim('cooling.jackets', facts.nets.dohc.counts.jackets);
  claim('cooling.risers', facts.nets.dohc.counts.risers);
  claim('cooling.headLinks', facts.nets.dohc.counts.links);
  claim('cooling.headGalleries', facts.nets.dohc.counts.galleries);
  claim('cooling.legs', facts.nets.dohc.counts.legs);
  claim('cooling.members', facts.nets.dohc.counts.members);
  claim('cooling.deckA', SPEC.coolant.deckA);
  claim('cooling.shortestRiserCm', Number(facts.shortest.span.toFixed(6)));
  reached.add('cooling'); console.log(`${GRADE} cooling: ${read.join('; ')}; every riser carries a block leg and a head leg across the deck face at ${SPEC.coolant.deckA}, shortest ${facts.shortest.span.toFixed(4)} cm (${facts.shortest.id}); at v1.0.0 the addendum's grep for jacket|coolant|cooling matched nothing in src or test`);
});

test(`${GRADE}: complaint 2 - the cam drive is one roller-chain profile that spans the measured centre distance on 18/36 teeth and drives every DOHC camshaft and the OHV central cam`, () => {
  const facts = driveFacts();
  assert.equal(facts.pitch, chainPitch(SPEC.cam.sprocket), `the crank sprocket cuts ${facts.pitch.toFixed(6)} cm and the cam sprocket ${chainPitch(SPEC.cam.sprocket).toFixed(6)} cm, so this build does not run one chain profile`);
  assert.ok(Math.abs(facts.pitch - (2 * Math.PI * SPEC.crank.sprocket.pitchR) / SPEC.crank.sprocket.teeth) < 1e-12, `the shared pitch ${facts.pitch.toFixed(6)} is not what the published ${SPEC.crank.sprocket.teeth}-tooth sprocket at ${SPEC.crank.sprocket.pitchR} cm pitch radius gives`);
  for (const id of VARIANTS) {
    const d = facts.contracts[id];
    const wantChains = id === 'dohc' ? SPEC.cam.sprocket.bands.length : 1;
    assert.equal(d.chainCount, wantChains, `${id}: ${d.chainCount} chains, so ${wantChains - d.chainCount} of this build's camshafts has no drive from the crank - the review's "the camshaft gears naturally do not work like this"`);
    assert.equal(d.pitch, facts.pitch, `${id}: its chain is cut at ${d.pitch.toFixed(6)} cm, not the ${facts.pitch.toFixed(6)} cm profile this build publishes`);
    assert.equal(d.runs.length, wantChains, `${id}: driveContract published ${d.runs.length} chain runs for ${wantChains} chains`);
    for (const r of d.runs) {
      assert.equal(r.teeth.crank, SPEC.crank.sprocket.teeth, `${id}/${r.bank}-${r.valve}: its crank sprocket carries ${r.teeth.crank} teeth against the published ${SPEC.crank.sprocket.teeth}`);
      assert.equal(r.teeth.cam, SPEC.cam.sprocket.teeth, `${id}/${r.bank}-${r.valve}: its cam sprocket carries ${r.teeth.cam} teeth against the published ${SPEC.cam.sprocket.teeth}`);
      assert.equal(r.teeth.cam / r.teeth.crank, SPEC.cam.halfSpeedRatio, `${id}/${r.bank}-${r.valve}: ${r.teeth.cam}/${r.teeth.crank} teeth is not the 1:${SPEC.cam.halfSpeedRatio} the cam has to turn at`);
      assert.ok(r.wrap.crank > 0 && r.wrap.cam > 0, `${id}/${r.bank}-${r.valve}: the chain engages ${r.wrap.crank} crank and ${r.wrap.cam} cam teeth, so nothing connects the two sprockets`);
      assert.ok(r.D > 0 && r.loop > 0, `${id}/${r.bank}-${r.valve}: centre distance ${r.D} cm and chain loop ${r.loop} cm`);
      assert.equal(r.linkCount, Math.round(r.loop / facts.pitch), `${id}/${r.bank}-${r.valve}: ${r.linkCount} links do not come to its ${r.loop.toFixed(4)} cm loop at ${facts.pitch.toFixed(4)} cm pitch`);
    }
  }
  // The four sprockets the review found stacked with no drive now each get their own chain in
  // their own band, and the bands are further apart than the chain is wide.
  const bands = SPEC.cam.sprocket.bands;
  let bandPitch = Infinity;
  for (let i = 1; i < bands.length; i++) bandPitch = Math.min(bandPitch, bands[i] - bands[i - 1]);
  assert.equal(bandPitch, facts.bandPitch, `the nearest pair of cam sprocket bands measures ${bandPitch} cm while the drive facts report ${facts.bandPitch} cm`);
  assert.ok(facts.bandPitch > facts.width, `neighbour cam sprocket bands stand ${facts.bandPitch.toFixed(4)} cm apart while a chain this build cuts is ${facts.width.toFixed(4)} cm wide, so two chains would stand in one another`);
  assert.ok(facts.worst.error < 1e-6, `the chain whose link count agrees least with its loop is ${facts.worst.id}: ${facts.worst.error.toFixed(6)} cm short at ${facts.pitch.toFixed(4)} cm pitch`);
  for (const [token, value] of [
    ['drive.pitchCm', facts.pitch],
    ['drive.chainWidthCm', facts.width],
    ['drive.bandPitchCm', facts.bandPitch],
    ['drive.chainsDohc', facts.contracts.dohc.chainCount],
    ['drive.chainsOhv', facts.contracts.ohv.chainCount],
    ['drive.centreDohcCm', facts.contracts.dohc.runs[0].D],
    ['drive.centreOhvCm', facts.contracts.ohv.runs[0].D],
    ['drive.linksDohc', facts.contracts.dohc.runs[0].linkCount],
    ['drive.linksOhv', facts.contracts.ohv.runs[0].linkCount],
    ['drive.worstLoopErrorCm', Number(facts.worst.error.toFixed(6))],
  ]) claim(token, Number(value.toFixed(6)));
  reached.add('cam drive'); console.log(`${GRADE} cam drive: ${facts.runs.map((r) => `${r.id}: D ${r.D.toFixed(4)} cm, ${r.teeth.crank}/${r.teeth.cam} teeth, wrap ${r.wrap.crank}+${r.wrap.cam}, ${r.linkCount} links, loop ${r.loop.toFixed(4)} cm`).join('; ')}; one shared profile at ${facts.pitch.toFixed(4)} cm pitch, band pitch ${facts.bandPitch.toFixed(4)} against a ${facts.width.toFixed(4)} cm chain width; at v1.0.0 the addendum measured a 35.984 cm centre distance against a 10.350 cm pitch-radius sum and no chain at all`);
});

test(`${GRADE}: complaint 3 - every lobe is machined with a base circle, ramps, flanks and a nose, and the lift its follower rides on comes from the contact law instead of the radius along the follower ray`, () => {
  const facts = VALVES.map((v) => lobeFacts(v));
  const drawn = readFileSync(new URL('./valvetrain.test.mjs', import.meta.url), 'utf8');
  const read = [];
  for (const l of facts) {
    assert.equal(l.duration, eventDuration(l.valve), `${l.valve}: its grind facts name ${l.duration} crank deg of event while the timing module publishes ${eventDuration(l.valve)}`);
    assert.ok(l.nose > l.base, `${l.valve}: its nose stands at ${l.nose} cm against a ${l.base} cm base circle, so this is not a lobe`);
    assert.equal(l.base, SPEC.head.camBaseRadius, `${l.valve}: its base circle is ${l.base} cm, not the published ${SPEC.head.camBaseRadius} cm`);
    assert.equal(l.lift, SPEC.valves.maxLift, `${l.valve}: the lift at its nose is ${l.lift} cm, not the published ${SPEC.valves.maxLift} cm`);
    assert.ok(l.baseArc >= 180, `${l.valve}: its base circle covers ${l.baseArc} of the 360 cam deg, so the follower has no base circle to sit on between events`);
    assert.ok(Math.abs(2 * l.half - l.duration / 2) < 1e-9, `${l.valve}: the lift runs over ${2 * l.half} cam deg while its event lasts ${l.duration} crank deg = ${l.duration / 2} cam deg - the grind and the event disagree`);
    // A grinder's profile: full lift at the nose, steepest through the flank, back onto the
    // base circle with a shallow ramp and zero slope - not a step.
    assert.ok(l.rampSlope * 4 < l.midSlope, `${l.valve}: 1 cm before its base circle the lift still falls ${l.rampSlope.toFixed(4)} cm per cam deg against ${l.midSlope.toFixed(4)} cm through its flank, so the profile closes like a knife edge rather than a ramp`);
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
    // An undercut is a flat face cutting into the lobe: h + h'' <= 0.
    assert.ok(l.curvature > 0, `${l.valve}: its tightest outline curvature is ${l.curvature} cm, so a flat follower intersects this lobe instead of riding it`);
    assert.ok(Math.abs(l.curvature - SPEC.valves.lobeNoseRadius) < 1e-9, `${l.valve}: its tightest curvature measures ${l.curvature} cm against the published machined nose radius ${SPEC.valves.lobeNoseRadius} cm`);
    assert.ok(l.walk < SPEC.head.bucketRadius, `${l.valve}: its contact point walks ${l.walk.toFixed(4)} cm off the follower ray while the published bucket face is ${SPEC.head.bucketRadius} cm across, so the follower would ride off the lobe`);
    // The two laws are different numbers: reading lift off the outline instead of the
    // contact plane mis-states it, which is what made lifters sink into the lobes.
    assert.ok(l.radialErr > 0.05, `${l.valve}: the contact lift and the outline rise agree everywhere (worst ${l.radialErr.toFixed(6)} cm at psi ${l.radialAt.toFixed(1)} cam deg), so this build is back to reading lift off the radius`);
    read.push(`${l.valve}: base ${l.base} cm, nose ${l.nose} cm, ${l.duration} crank deg, base circle ${l.baseArc} cam deg, walk ${l.walk.toFixed(4)} cm, tightest curvature ${l.curvature.toFixed(4)} cm, contact-vs-outline ${l.radialErr.toFixed(4)} cm at psi ${l.radialAt.toFixed(1)}`);
  }
  // The knife-edge oracle is replaced, not left beside a no-penetration gate: what the cam is
  // actually cut to is measured against the drawn lobe iron through the machined outline.
  assert.match(drawn, /lobeProfileRadius/, 'test/valvetrain.test.mjs no longer names the machined outline (lobeProfileRadius), so nothing gates the profile the cam is cut to against the drawn lobe');
  assert.match(drawn, /geometry\.attributes\.position/, 'test/valvetrain.test.mjs no longer reads the drawn lobe vertices, so the profile claim has no drawn-iron half left');
  // The OHV cam is ground to the lift its lever multiplies up, and stays machinable there.
  const grind = camLiftCm('ohv');
  assert.ok(Math.abs(grind - SPEC.valves.maxLift / SPEC.variants.ohv.rockerRatio) < 1e-12, `the OHV cam is ground to ${grind} cm while its lever of ${SPEC.variants.ohv.rockerRatio} needs ${SPEC.valves.maxLift} cm at the valve`);
  for (const v of VALVES) {
    const l = lobeFacts(v, grind);
    assert.ok(l.curvature > 0, `${v} at the OHV grind: tightest curvature ${l.curvature} cm, so the OHV lifter would intersect this lobe`);
    assert.ok(l.lift < SPEC.valves.maxLift, `${v} at the OHV grind: the cam carries ${l.lift} cm of lift against a ${SPEC.valves.maxLift} cm valve lift with a ${SPEC.variants.ohv.rockerRatio} lever in between`);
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
  reached.add('lobes'); console.log(`${GRADE} lobes: ${read.join('; ')}; the OHV cam is ground to ${grind.toFixed(6)} cm for its ${SPEC.variants.ohv.rockerRatio} lever; at v1.0.0 lift came off the radius along the follower ray, which the addendum saw as lifters sinking into the lobes`);
});

test(`${GRADE}: complaint 4 - the cam bearings are a split, line-bored stack with running clearance and drilled oil ways, and no closed ring has to pass the nose the cam carries`, () => {
  const facts = bearingFacts();
  const s = facts.stack;
  const B = SPEC.cam.bearing;
  // The review's defect: a full 360-degree boss whose 2.10 cm bore is smaller than its
  // 2.80 cm lobe nose. The bore still sits under the nose, so the ring cannot be a ring.
  assert.ok(s.boreR < s.noseR, `the DOHC line bore measures ${s.boreR} cm against a ${s.noseR} cm nose: a bored bearing on a closed boss would no longer be an assembly problem but a fiction`);
  assert.ok(s.tabR > s.noseR, `the split's bolt tabs stand at ${s.tabR} cm while the cam carries a ${s.noseR} cm nose, so the halves could not be bolted together around it`);
  assert.ok(s.tabHalf < SPEC.cam.bearingHalf, `the tab spans ${s.tabHalf} cm against a ${SPEC.cam.bearingHalf} cm bearing half, so it is not inset in the split plane and the two halves are not a cap and a cradle`);
  // A shell with running clearance, not a cast bore the cam turns in.
  assert.ok(s.oilFilm > 0 && s.shellWall > 0, `the stack publishes ${s.oilFilm} cm of oil film and ${s.shellWall} cm of shell wall`);
  assert.ok(s.shellIdR > s.journalR && s.boreR > s.shellIdR, `the stack is out of order: journal ${s.journalR}, shell inside ${s.shellIdR}, line bore ${s.boreR}`);
  assert.equal(s.boreR, SPEC.cam.bearingR, `the tunnel is bored to ${s.boreR} cm while SPEC.cam.bearingR publishes ${SPEC.cam.bearingR} cm of bearing radius`);
  // Each half carries its own oil way on its own side of the split plane.
  for (const half of ['cradle', 'cap']) {
    const [a, b] = B.oilAz[half];
    assert.ok(B.oilHoleR > 0, `the ${half} publishes an oil band at ${a}/${b} deg while its oil hole radius is ${B.oilHoleR} cm`);
    const onItsSide = half === 'cradle' ? (az) => az > 90 && az < 270 : (az) => az <= 90 || az >= 270;
    for (const az of [a, b]) {
      assert.ok(onItsSide(az), `the ${half}'s oil azimuth ${az} deg stands on the other half's side of the split plane, so the two halves share one oil way`);
    }
  }
  assert.equal(facts.columns, SPEC.cam.bearings.length * 4, `${facts.columns} DOHC bearing columns against the ${SPEC.cam.bearings.length} bearings this build publishes per cam line on 2 cam lines and 2 banks`);
  // The OHV variant puts its cam in the block: a bored tunnel, full-round inserts pressed in
  // from the front, each window keeping the published air off its neighbour lobe group.
  const o = facts.ohv;
  const tunnel = facts.tunnel;
  assert.equal(o.windows.length, SPEC.oil.counts.ohv.cams, `the OHV block bores ${o.windows.length} bearing windows while the oil map publishes ${SPEC.oil.counts.ohv.cams} OHV cam bearings`);
  assert.ok(tunnel.tunnelBoreR >= o.boreR, `the OHV cam tunnel is bored to ${tunnel.tunnelBoreR} cm while its bearing inserts measure ${o.boreR} cm outside, so nothing can press an insert into it`);
  assert.ok(o.boreR > o.shellIdR && o.shellIdR > o.journalR, `the OHV stack is out of order: journal ${o.journalR}, shell inside ${o.shellIdR}, tunnel bore ${o.boreR}`);
  assert.ok(o.oilFilm > 0 && o.oilHoleR > 0, `the OHV insert publishes ${o.oilFilm} cm of oil film and an oil hole of ${o.oilHoleR} cm`);
  // The layout derives this air by subtracting published widths, so it carries floating noise
  // (1.0999999999999996 against the published 1.1); a 1e-9 band sits below any iron this build
  // draws. The first version of this law read a strict >= and red on that 4e-16.
  assert.ok(o.minAxialAir >= SPEC.variants.ohv.tunnel.lobeAxialAirCm - 1e-9, `the OHV lobe groups keep ${o.minAxialAir} cm of axial air off a bearing against the published ${SPEC.variants.ohv.tunnel.lobeAxialAirCm} cm`);
  assert.ok(o.noseR < tunnel.tunnelBoreR, `the OHV cam's swept outline reaches ${o.noseR} cm against a ${tunnel.tunnelBoreR} cm bore, so this cam cannot be slid into its tunnel from the front`);
  for (const [token, value] of [
    ['bearing.oilFilmCm', s.oilFilm],
    ['bearing.shellWallCm', s.shellWall],
    ['bearing.lineBoreCm', s.boreR],
    ['bearing.castOutCm', s.castOdR],
    ['bearing.tabRingCm', s.tabR],
    ['bearing.dohcNoseCm', s.noseR],
    ['bearing.oilHoleCm', s.oilHoleR],
    ['bearing.dohcColumns', facts.columns],
    ['bearing.ohvTunnelBoreCm', tunnel.tunnelBoreR],
    ['bearing.ohvJournalCm', o.journalR],
    ['bearing.ohvWindows', o.windows.length],
  ]) claim(token, Number(value.toFixed(6)));
  reached.add('bearings'); console.log(`${GRADE} bearings: DOHC line bore ${s.boreR.toFixed(4)} cm under a ${s.noseR.toFixed(4)} cm nose, split bolt ring ${s.tabR.toFixed(4)} cm clear of it, ${s.oilFilm} cm film under a ${s.shellWall} cm shell, oil ways at ${JSON.stringify(B.oilAz)}, ${facts.columns} columns; OHV tunnel bored to ${tunnel.tunnelBoreR.toFixed(4)} cm over a ${o.journalR.toFixed(4)} cm journal in ${o.windows.length} windows; at v1.0.0 a 2.10 cm full-ring boss stood under a 2.80 cm nose`);
});

test(`${GRADE}: complaint 5 - pump, pickup, gallery and a drilled feed to every main, rod and cam bearing, through the crank to the rod bearings and on to the OHV lifter gallery, each feed walking back to the pump`, () => {
  const brg = bearingFacts();
  const read = [];
  for (const id of VARIANTS) {
    const o = oilFacts(id);
    const net = o.net;
    assert.ok(net.pump?.id && net.pickup?.id, `${id}: no pump (${net.pump?.id}) or pan pickup (${net.pickup?.id}) - the addendum's "no oil supply" half is still open`);
    assert.ok(net.gauge?.id, `${id}: no pressure gauge member in the published network`);
    assert.equal(net.supply.from, net.pump.id, `${id}: the supply leg starts at ${net.supply.from} instead of the pump ${net.pump.id}`);
    assert.equal(o.mismatched.length, 0, `${id}: the feeds this network drills do not match the bearings and followers it publishes - ${o.mismatched.map(([name, want]) => `${name} wants ${want} feeds, ${o.kinds[name] ?? 0} exist`).join('; ')}`);
    assert.equal(o.dry.length, 0, `${id}: ${o.dry.length} of ${o.total} feeds cannot walk back to the pump - ${o.dry.slice(0, 3).map((w) => w.chain.join(' <- ')).join('; ')}`);
    assert.equal(o.unpathed.length, 0, `${id}: ${o.unpathed.length} of ${o.total} feeds have no drilled path (a path of at least two points at a published drilling radius)`);
    if (id === 'dohc') {
      assert.equal(o.kinds.cam, brg.columns, `${id}: ${o.kinds.cam} cam feeds for the ${brg.columns} cam bearing columns this build casts - one bearing without a feed is a bearing without oil`);
      assert.ok(net.lifterGallery === null, `${id}: a DOHC build has no lifters, so its ${net.lifterGallery?.id} gallery belongs to the other variant`);
    } else {
      assert.equal(o.kinds.cam, brg.ohv.windows.length, `${id}: ${o.kinds.cam} cam feeds for the ${brg.ohv.windows.length} bearing windows its tunnel bores`);
      assert.ok(net.lifterGallery?.id, `${id}: no lifter gallery, so the ${o.kinds.lifter} lifter drillings of this variant have nothing to come out of - the review's OHV half stays unanswered`);
      assert.equal(net.lifterGallery.pending, null, `the ${net.lifterGallery.id} gallery still reports pending hardware ${net.lifterGallery.pending}`);
      const lifters = net.feeds.filter((f) => f.kind === 'lifter');
      assert.deepEqual([...net.lifterGallery.feeds].sort(), lifters.map((f) => f.id).sort(), `the ${net.lifterGallery.id} gallery names ${net.lifterGallery.feeds.length} feeds while the network drills ${lifters.length} lifter feedings`);
      for (const up of net.lifterGallery.fedBy) {
        assert.ok(net.galleries.some((g) => g.id === up), `the lifter gallery names ${up} as its supply, which is not a gallery this network publishes`);
      }
    }
    read.push(`${id}: ${o.total} feeds (${Object.entries(o.kinds).map(([k, v]) => `${v} ${k}`).join(', ')}) over pump ${net.pump.id}, pickup ${net.pickup.id}, gallery ${net.galleries[0]?.id}${net.lifterGallery ? ` + ${net.lifterGallery.id}` : ''}`);
  }
  const dohc = oilFacts('dohc');
  const ohv = oilFacts('ohv');
  for (const [token, value] of [
    ['oil.mains', dohc.kinds.main],
    ['oil.rods', dohc.kinds.rod],
    ['oil.camsDohc', dohc.kinds.cam],
    ['oil.camsOhv', ohv.kinds.cam],
    ['oil.liftersOhv', ohv.kinds.lifter],
    ['oil.shaftsOhv', ohv.kinds.shaft],
    ['oil.feedsDohc', dohc.total],
    ['oil.feedsOhv', ohv.total],
  ]) claim(token, Number(value.toFixed(6)));
  reached.add('oil'); console.log(`${GRADE} oil: ${read.join('; ')}; every feed walks back to its pump through the origins the network publishes (longest chain ${Math.max(...dohc.walks.concat(ohv.walks).map((w) => w.chain.length))} members); at v1.0.0 no pump, pickup, gallery or feed drilling existed anywhere`);
});

test(`${GRADE}: the one thing the review praised is still there - the cutaway, its press-fit liners and the rod small end visible inside the piston`, () => {
  const shots = readFileSync(new URL('./screenshots.mjs', import.meta.url), 'utf8');
  const p = praiseFacts();
  // The gate the review's praise depends on has to keep measuring it, not mention it.
  assert.match(shots, /smallEndInsidePiston:/, 'test/screenshots.mjs no longer captures smallEndInsidePiston, so the rod-in-piston cutaway the review praised is no longer measured');
  assert.match(shots, /if \(!c\.smallEndInsidePiston\)/, 'test/screenshots.mjs captures smallEndInsidePiston but no longer refuses a piston whose rod small end sits outside it');
  assert.match(shots, /CUTAWAY/, 'test/screenshots.mjs no longer takes a CUTAWAY view, so the half of the build the review liked best has no evidence left');
  // The liner the cutaway shows is press-fit iron, and the water stands off it on a cast land.
  assert.ok(Math.abs(p.linerOd - (p.boreShell + p.linerWall)) < 1e-9, `the liner is ${p.linerOd} cm OD while the machined bore wall is ${p.boreShell} cm and the published press-fit interference is ${p.linerWall} cm`);
  assert.ok(p.linerWall > 0, `the published press-fit interference is ${p.linerWall} cm, so nothing holds this liner in its bore`);
  assert.ok(Math.abs(p.waterIn - (p.linerOd + p.land)) < 1e-9, `the water's inner face sits at ${p.waterIn} cm while the liner is ${p.linerOd} cm OD and the published cast land between them is ${p.land} cm`);
  for (const [token, value] of [
    ['praise.linerOdCm', p.linerOd],
    ['praise.linerWallCm', p.linerWall],
    ['praise.waterLandCm', p.land],
  ]) claim(token, Number(value.toFixed(6)));
  reached.add('cutaway kept'); console.log(`${GRADE} cutaway kept: a ${p.boreShell} cm machined bore wall carries a ${p.linerWall} cm press-fit interference up to a ${p.linerOd} cm liner OD, with a ${p.land} cm cast land between that liner and the water at ${p.waterIn} cm; test/screenshots.mjs still captures and still refuses smallEndInsidePiston`);
});

test(`${GRADE}: rubric integrity - every number the rubric prints is measured by a law above, every row it leans on exists and says what GATES.md says, and every complaint of the review is answered by name`, () => {
  const text = rubric();
  const gates = readFileSync(new URL('../GATES.md', import.meta.url), 'utf8');

  // 1. The number census. Each law above registered the tokens it measured; a rubric number
  //    outside that set is an ungated claim, and a token printed twice is two claims.
  const wrote = [...text.matchAll(/`([a-z]+(?:\.[A-Za-z0-9]+)+) = (-?\d+(?:\.\d+)?)`/g)];
  const seen = new Map();
  for (const [, token, value] of wrote) {
    assert.ok(!seen.has(token), `specs/grade.md prints \`${token}\` twice (${seen.get(token)} and ${value}), so one of them is stale`);
    seen.set(token, value);
  }
  assert.ok(seen.size >= 40, `specs/grade.md prints ${seen.size} measured claims; the rubric owes one line per complaint it answers (five complaints, the praise it keeps, and the grade it claims)`);
  const ungated = [...seen.keys()].filter((t) => !gatedTokens.has(t));
  const silent = ['cooling', 'cam drive', 'lobes', 'bearings', 'oil', 'cutaway kept'].filter((n) => !reached.has(n));
  assert.equal(ungated.length, 0, `specs/grade.md prints ${ungated.map((t) => `\`${t}\``).join(', ')} with no law above measuring ${ungated.length > 1 ? 'them' : 'it'}${silent.length ? `; the laws that never reached their claims in this run are ${silent.join(', ')}, and one of them going red first is what left these claims unmeasured` : ''}`);
  assert.equal(gatedTokens.size, seen.size, `the laws measure ${gatedTokens.size} claims while the rubric prints ${seen.size} - one of the two is out of step with the other`);

  // 2. The rows the rubric leans on have to exist, and the rubric has to say which of them are
  //    still open. A rubric that quietly cites an open row as proof is worse than no rubric.
  const rows = new Map([...gates.matchAll(/^- \[([x ])\] ([A-Z][0-9]+-G[0-9a-z]+):/gm)].map((m) => [m[2], m[1] === 'x']));
  assert.match(text, /GATES row `A1-G10` owns this file/, 'specs/grade.md does not name the gate row that owns it, so a reader cannot tell which oracle answers to it');
  assert.ok(rows.has('A1-G10'), `GATES.md has no A1-G10 row for the ${seen.size} claims specs/grade.md prints`);
  assert.equal(rows.get('A1-G10'), true, 'the A1-G10 box is open while its own oracle is what this rubric is gated by, so the rubric is gated by nothing');
  const cited = new Map();
  for (const m of text.matchAll(/`([A-Z][0-9]+-G[0-9a-z]+)`/g)) {
    const id = m[1];
    if (id === 'A1-G10') continue; // this file's owner row, checked separately above
    if (!cited.has(id)) cited.set(id, new Set());
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 130).replace(/\s+/g, ' ');
    const status = after.match(/^\s*\((closed|open)\b/);
    if (status) cited.get(id).add(status[1] === 'closed');
  }
  assert.ok(cited.size >= 7, `specs/grade.md cites ${cited.size} gate rows; each of the five complaints names an owning row and the grade names the set`);
  for (const [id, stated] of cited) {
    assert.ok(rows.has(id), `specs/grade.md cites row ${id}, which GATES.md does not carry`);
    assert.ok(stated.size > 0, `specs/grade.md cites row ${id} without saying whether it is closed or open, so a reader cannot tell what the rubric leans on`);
    assert.equal(stated.size, 1, `specs/grade.md calls ${id} both closed and open, so the reader cannot tell which side of the ledger the rubric leans on`);
    const [wrote] = [...stated];
    assert.equal(wrote, rows.get(id), `specs/grade.md says ${id} is ${wrote ? 'closed' : 'open'} while GATES.md has it ${rows.get(id) ? 'closed' : 'open'}`);
  }

  // 3. Each complaint of the review is answered under its own heading, in the reviewer's words,
  //    and the thing he praised is quoted rather than paraphrased.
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
    const ids = [...s.matchAll(/`([A-Z][0-9]+-G[0-9a-z]+)`/g)].map((m) => m[1]).filter((id) => id !== 'A1-G10');
    assert.ok(ids.length >= 1, `specs/grade.md section "${heading}" names no gate row, so nothing owns its proof`);
    assert.match(s, /Measured at this head:/, `specs/grade.md section "${heading}" answers without stating what this head measures`);
  }

  // 4. The grade and its limits. The target is a number, and what the rubric refuses to claim
  //    is stated beside it (AGENTS.md honesty: the caveat sits next to the claim).
  const grade = sections.find((s) => s.startsWith('Grade'));
  assert.ok(grade, 'specs/grade.md has no Grade section, so the rubric measures everything and grades nothing');
  assert.match(grade, /`2\+`/, 'specs/grade.md does not state the `2+` grade target of issue #8');
  assert.match(grade, /`3-`/, 'specs/grade.md does not name the `3-` grade the review gave at v1.0.0');
  const limits = [...grade.matchAll(/^- /gm)];
  assert.ok(limits.length >= 4, `specs/grade.md's Grade section lists ${limits.length} things it does not claim; the open screenshot rows, issue #108, issue #79 and the pending hydraulics each owe one line`);
  reached.add('rubric'); console.log(`${GRADE} rubric: ${seen.size} measured claims, all ${seen.size} gated by a law above; ${cited.size} cited rows agree with GATES.md; ${sections.length} sections; ${limits.length} stated limits; target 2+ against 3- at v1.0.0`);
});
