// G5 oracle: serve the app, boot it in headless Chromium over raw CDP (machinery
// in test/support/browser.mjs), then assert zero console/CDP errors, a real WebGL2
// context, animation frames, and a non-blank rendered buffer; saves
// shots/01-shell-boot.png as evidence.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHROMIUM, ROOT, withPage } from './support/browser.mjs';

const fail = (why) => {
  console.error(`SMOKE FAIL: ${why}`);
  process.exitCode = 1;
};

try {
  await withPage({ minFrames: 8, watchdogMs: 90000 }, async ({ evalJs, capture, pageUrl, errors, warnings }) => {
    const stats = JSON.parse(await evalJs('JSON.stringify(window.__v12.grabFrame())'));
    const version = await evalJs('window.__v12.version');
    const envOk = await evalJs('window.__v12.scene.environment ? window.__v12.scene.environment.isPMREMTexture === true || !!window.__v12.scene.environment.mapping : false');
    const materialCount = await evalJs('Object.keys(window.__v12.materials).length');

    const shotDir = join(ROOT, 'shots');
    mkdirSync(shotDir, { recursive: true });
    const shotPath = join(shotDir, '01-shell-boot.png');
    writeFileSync(shotPath, await capture());

    console.log(`chromium: ${CHROMIUM}`);
    console.log(`page:     ${pageUrl} (shell ${version})`);
    console.log(`gl:       webgl2=${stats.webgl2} buffer=${stats.width}x${stats.height} drawCalls=${stats.drawCalls}`);
    console.log(`env:      pmrem=${envOk} materials=${materialCount}`);
    console.log(
      `frame:    mean=${stats.mean.toFixed(1)} min=${stats.min.toFixed(1)} max=${stats.max.toFixed(1)} contrast=${stats.contrast.toFixed(1)} stddev=${stats.stddev.toFixed(1)} samples=${stats.samples}`
    );
    console.log(`screenshot: ${shotPath} (${existsSync(shotPath) ? 'written' : 'MISSING'})`);
    if (warnings.length) console.log(`warnings: ${warnings.length} (${warnings.slice(0, 3).join(' | ')})`);

    if (errors.length) throw new Error(`${errors.length} console/CDP error(s):\n  ${errors.join('\n  ')}`);
    if (!stats.webgl2) throw new Error('renderer is not WebGL2');
    if (stats.frames < 9) throw new Error(`too few frames: ${stats.frames}`);
    if (stats.mean < 5 || stats.mean > 250) throw new Error(`frame mean out of range: ${stats.mean}`);
    if (stats.contrast < 40) throw new Error(`blank frame: contrast ${stats.contrast}`);
    if (stats.stddev < 8) throw new Error(`uniform frame: stddev ${stats.stddev}`);
    if (stats.drawCalls < 5) throw new Error(`too few draw calls: ${stats.drawCalls}`);
    if (!existsSync(shotPath)) throw new Error('screenshot missing');

    // ---- the additive spark family, read off the live app (row A2-G3) -------------
    // test/plug.test.mjs proves the drawn plug and the firing, but it has to inject its
    // own stand-in material set, because src/render/materials.js builds canvas textures
    // and needs a document. Measured: that stand-in hands out a MeshStandardMaterial per
    // family key (test/support/engine-triangles.mjs:20), so no Node law can ever see the
    // additive family the app publishes or the material the app draws with. This gate
    // reads the running scene instead.
    const spark = await evalJs(`(() => {
      const { materials, engine, SPEC, THREE } = window.__v12;
      if (!materials || !materials.spark) return { error: 'window.__v12 publishes no spark family' };
      if (!window.__v12.plugs) return { error: 'window.__v12 does not expose the plug assembly' };
      const read = (m) => (m ? {
        name: m.name,
        type: m.type,
        color: m.color.getHex(),
        opacity: m.opacity,
        transparent: m.transparent,
        depthWrite: m.depthWrite,
        depthTest: m.depthTest,
        blending: m.blending,
      } : null);
      const tips = [];
      for (const c of SPEC.cylinders) {
        let holder = null;
        engine.traverse((o) => { if (!holder && o.isGroup && o.name === 'plug-cyl' + c.num) holder = o; });
        if (!holder) { tips.push({ cyl: c.num, error: 'no plug-cyl' + c.num + ' group in the live engine tree' }); continue; }
        let glow = null;
        holder.traverse((o) => { if (o.isMesh && o.userData.kind === 'spark glow') glow = glow || o; });
        tips.push({
          cyl: c.num,
          glow: glow ? glow.name : null,
          mat: read(glow && glow.material),
          sharesFamily: glow ? glow.material === materials.spark : false,
        });
      }
      const others = {};
      for (const key of ['flame', 'exhaustGlow']) others[key] = read(materials[key]);
      return { family: read(materials.spark), others, additive: THREE.AdditiveBlending, tips };
    })()`);
    if (spark.error) throw new Error(spark.error);
    const want = {
      type: 'MeshBasicMaterial',
      color: 0xfff3c8,
      transparent: true,
      depthWrite: false,
      // The gap the glow stands on is enclosed by the plug's own nose (r 0.45 / rTip 0.3)
      // and electrode (r 0.25 / rTip 0.15) segments, so a depth test rejects the light its
      // own housing contains. Measured on THIS tree over all twelve tips in EXPLODED, one
      // lit at a time against an all-dark reference frame (tmp/probe-spark-pixels9.mjs,
      // tmp/v12-141-probe-spark9.out): 3 of 12 tips put light on the frame with the test
      // answered on, 9 of 12 with it off. The V8 measured the same 3-of-8 / 8-of-8 split
      // and published the family depth-test-free under issue #52; that is what issue #132
      // files here.
      depthTest: false,
      blending: spark.additive,
    };
    for (const [k, v] of Object.entries(want)) {
      if (spark.family[k] !== v) {
        throw new Error(`the published spark family has ${k} = ${spark.family[k]}, want ${v}: a plug flash is only additive if the family the app builds is`);
      }
    }
    if (spark.family.opacity > 1e-9) {
      throw new Error(`the published spark family starts at opacity ${spark.family.opacity}: the glow family is published dark, and a spark that is always on is not a spark`);
    }
    if (spark.tips.length !== 12) throw new Error(`the live tree carries ${spark.tips.length} plug tips, want 12`);
    for (const tip of spark.tips) {
      if (tip.error) throw new Error(`cyl ${tip.cyl}: ${tip.error}`);
      if (tip.glow !== `plug-cyl${tip.cyl}-flash`) {
        throw new Error(`cyl ${tip.cyl} carries its glow solid as "${tip.glow}": the published solid is plug-cylN-flash (src/render/plugs.js:115)`);
      }
      if (tip.mat.name !== `spark-cyl${tip.cyl}`) {
        throw new Error(`cyl ${tip.cyl} draws its glow with the material "${tip.mat.name}": every plug has to carry its own clone named spark-cylN, or one firing plug would light all twelve`);
      }
      for (const [k, v] of Object.entries(want)) {
        if (tip.mat[k] !== v) {
          throw new Error(`plug-cyl${tip.cyl} glow has ${k} = ${tip.mat[k]}, want ${v} (family ${JSON.stringify(spark.family)}): a tip that is not its family is not the published additive spark`);
        }
      }
      if (tip.sharesFamily) {
        throw new Error(`plug-cyl${tip.cyl} still draws on the shared M.spark: twelve plugs fire at twelve different crank angles and need twelve material instances`);
      }
    }
    // The exemption is one family wide, not "all glows": flame and exhaustGlow are effects
    // inside the chamber and the ports, where the metal around them is what makes them read
    // as being inside, so they stay depth-tested.
    for (const [key, m] of Object.entries(spark.others)) {
      if (!m) throw new Error(`the app publishes no ${key} family to compare against`);
      if (m.blending !== spark.additive) throw new Error(`${key} has blending ${m.blending}, want the same additive family as spark`);
      if (m.depthTest !== true) throw new Error(`${key} has depthTest ${m.depthTest}: only the plug gap light is answered by the depth test, and only because its own housing encloses the gap it stands in`);
    }

    // One pose per cylinder, driven through the exposed assembly and read back off the
    // materials the live meshes carry. The engine is stopped first and the whole sweep
    // runs inside ONE evaluate, so no animation frame can rewrite a pose between
    // writing it and reading it. The expectation is pose identity, not a number: a tip
    // is lit at its own spark instant and dark once its burn window has closed, whatever
    // the advance law happens to read at that rpm and throttle.
    const firing = await evalJs(`(() => {
      const { plugs, state, engine, SPEC } = window.__v12;
      window.__v12.stop();
      const wrap = (x) => ((x % 720) + 720) % 720;
      const adv = state.advance().total;
      const glowOf = (cyl) => {
        let holder = null;
        engine.traverse((o) => { if (!holder && o.isGroup && o.name === 'plug-cyl' + cyl) holder = o; });
        let glow = null;
        holder.traverse((o) => { if (o.isMesh && o.userData.kind === 'spark glow') glow = glow || o; });
        return glow;
      };
      const read = () => {
        const lit = [];
        let maxOpacity = 0;
        for (const c of SPEC.cylinders) {
          const o = glowOf(c.num).material.opacity;
          if (o > 1e-9) lit.push(c.num);
          if (o > maxOpacity) maxOpacity = o;
        }
        return { lit, maxOpacity };
      };
      const rows = [];
      for (const c of SPEC.cylinders) {
        const sparkAt = wrap(c.powerTDC - adv);
        plugs.update(sparkAt, adv);
        const at = read();
        const afterPose = wrap(c.powerTDC + SPEC.ignition.burnDeg + 1);
        plugs.update(afterPose, adv);
        const after = read();
        rows.push({ cyl: c.num, station: c.station, sparkAt, afterPose, at, after });
      }
      plugs.update(0, adv); // hand the app back its own home pose
      return { adv, burn: SPEC.ignition.burnDeg, rows };
    })()`);
    for (const r of firing.rows) {
      if (r.at.lit.length !== 1) {
        throw new Error(`cyl ${r.cyl} fires at crank ${r.sparkAt.toFixed(2)} (station ${r.station}) and the live tree shows ${r.at.lit.length} tip(s) lit (${r.at.lit.join(', ') || 'none'}): one plug has to flash at its own spark instant`);
      }
      if (r.at.lit[0] !== r.cyl) {
        throw new Error(`at crank ${r.sparkAt.toFixed(2)} the lit tip is cyl ${r.at.lit[0]}, not cyl ${r.cyl}: the flash is not following this cylinder's published firing slot`);
      }
      if (r.at.maxOpacity < 0.99) {
        throw new Error(`cyl ${r.cyl}'s tip only reaches opacity ${r.at.maxOpacity} at its spark instant: the burn window opens at the spark, so the spark instant has to be the brightest frame`);
      }
      if (r.after.lit.length !== 0) {
        throw new Error(`${r.after.lit.length} tip(s) (${r.after.lit.join(', ')}) still lit at crank ${r.afterPose.toFixed(2)}, ${firing.burn + 1} deg past cyl ${r.cyl}'s power TDC: a burn window that never closes is a permanently lit plug`);
      }
    }
    console.log(
      `spark:    family=${JSON.stringify(spark.family)} tips=${spark.tips.length} clones; ` +
      `advance ${firing.adv.toFixed(3)} burn ${firing.burn} deg; cyl1 lit at ${firing.rows[0].sparkAt.toFixed(2)} deg ` +
      `opacity ${firing.rows[0].at.maxOpacity.toFixed(3)}, dark at ${firing.rows[0].afterPose.toFixed(2)} deg`
    );

    console.log(`SMOKE OK frames=${stats.frames} errors=0 warnings=${warnings.length} shot=${shotPath}`);
  });
} catch (err) {
  fail(err.message);
}
