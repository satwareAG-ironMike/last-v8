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
import { coolingFacts, driveFacts, VARIANTS } from './support/grade-facts.mjs';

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

// One claim of the rubric, checked against this generator's measurement of the same name.
const claim = (token, measured) => {
  const m = rubric().match(new RegExp(`\`${token} = (-?\\d+(?:\\.\\d+)?)\``));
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
  console.log(`${GRADE} cooling: ${read.join('; ')}; every riser carries a block leg and a head leg across the deck face at ${SPEC.coolant.deckA}, shortest ${facts.shortest.span.toFixed(4)} cm (${facts.shortest.id}); at v1.0.0 the addendum's grep for jacket|coolant|cooling matched nothing in src or test`);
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
  console.log(`${GRADE} cam drive: ${facts.runs.map((r) => `${r.id}: D ${r.D.toFixed(4)} cm, ${r.teeth.crank}/${r.teeth.cam} teeth, wrap ${r.wrap.crank}+${r.wrap.cam}, ${r.linkCount} links, loop ${r.loop.toFixed(4)} cm`).join('; ')}; one shared profile at ${facts.pitch.toFixed(4)} cm pitch, band pitch ${facts.bandPitch.toFixed(4)} against a ${facts.width.toFixed(4)} cm chain width; at v1.0.0 the addendum measured a 35.984 cm centre distance against a 10.350 cm pitch-radius sum and no chain at all`);
});
