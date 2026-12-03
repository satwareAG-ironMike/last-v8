// Engine running state - pure math, no Three.js. The crank angle theta (deg,
// wrapped to the 720 degree four-stroke cycle) is the ONLY animation clock;
// src/engine/timing.js converts it to every part pose, and src/render/*
// places meshes from it. The published product surface is rpm 0..4000 and
// throttle 0..100 %, the load the ignition model in src/engine/ignition.js reads.
import { SPEC, wrap720 } from './spec.js';
import { centrifugalAdvance, manifoldVacuum, vacuumAdvance, totalAdvance } from './ignition.js';

export const RPM_MIN = 0;
export const RPM_MAX = 4000;
export const THROTTLE_MIN = 0; // 0 % = closed throttle, the deep-vacuum corner
export const THROTTLE_MAX = 100; // 100 % = wide open, the corner the vacuum model zeroes at
export const THROTTLE_DEFAULT = 50;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/**
 * @param {object} opts  rpm (0..4000), throttle (0..100 %), slowmo (0.02..1),
 *                       running (bool)
 */
export function createEngineState(opts = {}) {
  const state = {
    theta: 0, // crank degrees on the 720 cycle
    rpm: clamp(opts.rpm ?? 1600, RPM_MIN, RPM_MAX),
    throttle: clamp(opts.throttle ?? THROTTLE_DEFAULT, THROTTLE_MIN, THROTTLE_MAX),
    slowmo: clamp(opts.slowmo ?? 1, 0.02, 1),
    running: opts.running ?? false,
  };

  const fireListeners = [];
  // monotone total angle -> firing targets stay exact multiples, immune to
  // wrap720 float drift; frame-dt clamping is the render loop's job.
  let total = 0;
  const nextFire = new Map(SPEC.cylinders.map((c) => [c.num, c.powerTDC]));

  state.start = () => {
    state.running = true;
  };
  state.stop = () => {
    state.running = false;
  };
  state.setRpm = (v) => {
    state.rpm = clamp(v, RPM_MIN, RPM_MAX);
  };
  state.setSlowmo = (f) => {
    state.slowmo = clamp(f, 0.02, 1);
  };
  /** fn(cyl, atCrankDeg) on every power-stroke TDC crossing. */
  /** Load: 0 % closed throttle .. 100 % wide open. Returns the clamped value. */
  state.setThrottle = (v) => {
    state.throttle = clamp(v, THROTTLE_MIN, THROTTLE_MAX);
    return state.throttle;
  };

  /**
   * The live advance breakdown the HUD prints and the plug flash is drawn from:
   * every term named, in crank degrees, over the SPEC.ignition breakpoints.
   */
  state.advance = () => {
    const base = SPEC.ignition.baseDeg;
    const centrifugal = centrifugalAdvance(state.rpm);
    const vacuumKpa = manifoldVacuum(state.rpm, state.throttle);
    const vacuum = vacuumAdvance(vacuumKpa);
    return {
      rpm: state.rpm,
      throttle: state.throttle,
      vacuumKpa,
      base,
      centrifugal,
      vacuum,
      total: totalAdvance(state.rpm, state.throttle),
    };
  };

  /**
   * fn(cyl, atCrankDeg) on every power-stroke TDC crossing - the crank's own
   * 60 degree grid, which no rpm or load change moves. The *spark* of that stroke
   * fires `advance().total` crank degrees earlier, at `powerTDC - total`
   * (src/engine/ignition.js sparkAngle); that is what the plug flash window in
   * timing.firingProgress opens on.
   */
  state.onFire = (fn) => {
    fireListeners.push(fn);
  };

  /** Advance one frame; returns degrees travelled. */
  state.step = (dt) => {
    if (!state.running || !(dt > 0)) return 0;
    const dTheta = state.rpm * 6 * state.slowmo * dt; // rpm*6 = deg/s
    if (dTheta <= 0) return 0;
    const before = total;
    total += dTheta;
    state.theta = wrap720(total);
    if (fireListeners.length) {
      for (const cyl of SPEC.cylinders) {
        let nf = nextFire.get(cyl.num);
        while (nf < before - 1e-9) nf += 720; // fast-forward huge frames
        while (nf < total - 1e-9 && nf >= before - 1e-9) {
          for (const fn of fireListeners) fn(cyl, cyl.powerTDC);
          nf += 720;
        }
        nextFire.set(cyl.num, nf);
      }
    }
    return dTheta;
  };

  return state;
}
