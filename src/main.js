// App shell: WebGLRenderer, test-cell environment, lights, block casting,
// cranktrain, DOHC valvetrain, the two cylinder heads, the intake / exhaust
// manifolds and the industrial test stand that carries the engine. UI and
// camera rigs land in the following commit; everything visual here is
// procedural (see src/render/materials.js).
import * as THREE from 'three';
import { createEnvironment, createMaterials } from './render/materials.js';
import { createBlock } from './render/block.js';
import { createCranktrain } from './render/cranktrain.js';
import { createValvetrain } from './render/valvetrain.js';
import { createHeads } from './render/heads.js';
import { createManifolds } from './render/manifolds.js';
import { createOil } from './render/oil.js';
import { createCoolant } from './render/coolant.js';
import { createOhvHousing } from './render/ohv-block.js';
import { createOhvFollowers } from './render/ohv-followers.js';
import { createOhvCam } from './render/ohv-cam.js';
import { createOhvDrive } from './render/ohv-drive.js';
import { createOhvOil } from './render/ohv-oil.js';
import { createOhvRockers } from './render/ohv-rockers.js';
import { createDrive } from './render/drive.js';
import { createPlugs } from './render/plugs.js';
import { createStand } from './render/stand.js';
import { createEngineState } from './engine/animation.js';
import { createCameraRig } from './ui/cameraRig.js';
import { createPanel } from './ui/panel.js';
import { createViewControls } from './ui/viewControls.js';
import { SPEC, bankOut, bankUp } from './engine/spec.js';
import { variantFromSearch, variantEntry } from './engine/variant.js';

const container = document.getElementById('viewport');
const statusEl = document.getElementById('status');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio ?? 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft was removed in r187
renderer.localClippingEnabled = true;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0e1116);
scene.fog = new THREE.Fog(0x0e1116, 260, 900);
scene.environment = createEnvironment(renderer);

const materials = createMaterials();

// test-cell lighting: warm key with hard shadows, cool fill, warm rim from the front
const key = new THREE.DirectionalLight(0xfff1de, 3.2);
key.position.set(60, 95, 70);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
const EXTENT = 160;
key.shadow.camera.left = -EXTENT;
key.shadow.camera.right = EXTENT;
key.shadow.camera.top = EXTENT;
key.shadow.camera.bottom = -EXTENT;
key.shadow.camera.near = 10;
key.shadow.camera.far = 420;
key.shadow.bias = -0.0008;
scene.add(key);

const fill = new THREE.DirectionalLight(0x9fb6d4, 0.9);
fill.position.set(-90, 45, -60);
scene.add(fill);

const rim = new THREE.DirectionalLight(0xffc27a, 1.3);
rim.position.set(-35, 20, 110);
scene.add(rim);

// floor is the XY plane at SPEC.stand.floorZ (world Z is up, see engine/spec.js);
// the stand's feet sit exactly on it
const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), materials.floorPlate);
floor.position.z = SPEC.stand.floorZ;
floor.receiveShadow = true;
scene.add(floor);

// The page address can ask for a build - the v12 form of v8's `/?variant=ohv`
// door (issue #8 item 2): read once at boot through engine/variant.js, with the
// rejected word kept for the screenshot gate instead of a silent fallback. It is
// read here, before the stand: the stand's pan-flange pinning follows the build
// it carries (issue #163), so it must know which engine is coming.
const variantChoice = variantFromSearch(globalThis.location?.search ?? '');

// The test stand is fixed cell hardware: it goes into the scene, never into the
// engine group, and it has no update() - the engine hangs from it.
const stand = createStand(materials, variantChoice.id);
scene.add(stand.group);

const engine = createBlock(materials);
engine.name = 'v12-block';
scene.add(engine);

// Rotating assembly lives in the same scene graph as the casting; the only
// animation clock is state.theta, posed through src/engine/timing.js math.
const state = createEngineState({ rpm: 1600, running: true });
const cranktrain = createCranktrain(materials);
engine.add(cranktrain.group);
const valvetrain = createValvetrain(materials);
engine.add(valvetrain.group);
const heads = createHeads(materials);
engine.add(heads.group);
const manifolds = createManifolds(materials);
engine.add(manifolds.group);
// The oil network is drawn from the routes src/engine/oil.js publishes: one solid per
// drilling, so the ways the laws measure are the ways the inspector shows.
const oil = createOil(materials);
engine.add(oil.group);
// The coolant network is drawn from the legs src/engine/coolant.js publishes: one translucent
// cavity solid per leg, so the windows the coolant laws measure are the windows the inspector
// shows (issue #125 slice 2M).
const coolant = createCoolant(materials);
engine.add(coolant.group);

// The OHV variant's housing solids (slice 2N-2b): cast FOR the variant, not
// re-cut from the DOHC drum. Dormant while the DOHC is active; setVariant
// lights the boss, rings and retainer (issue #8 item 2, switchable variant).
const ohvHousing = createOhvHousing(materials);
ohvHousing.visible = false;
engine.add(ohvHousing);
// The drawn follower solids (slice 2N-4a): 24 buckets and 24 pushrods on the
// lines 2N-3 publishes, posed by the same lift law the laws measure (issue #8
// item 2). Dormant while the DOHC variant rides its own overhead buckets.
const ohvFollowers = createOhvFollowers(materials);
ohvFollowers.visible = false;
engine.add(ohvFollowers);
// The drawn 24-lobe central cam (slice 2N-4c1): the follower train's source
// of lift, turning in the tunnel 2N-2b bored (issue #8 item 2/5).
const ohvCam = createOhvCam(materials);
ohvCam.group.visible = false;
engine.add(ohvCam.group);
// The drawn rocker levers, shafts and covers (slice 2N-4b): the bent iron on
// the 2N-3 rows that turns rod travel into valve lift (issue #8 item 2/5).
const ohvRockers = createOhvRockers(materials);
ohvRockers.visible = false;
engine.add(ohvRockers);
// The drawn crank-to-cam chain (slice 2N-4c2): the single chain that drives
// the central cam, in the foremost published band (issue #8 item 2/5).
const ohvDrive = createOhvDrive(materials);
ohvDrive.group.visible = false;
engine.add(ohvDrive.group);
// The drawn OHV oil ways (slice 2N-4e): the variant's wall galleries, risers
// and feeds from src/engine/oil.js, one solid per published route under one
// gate group (issue #8 item 2/5).
const ohvOil = createOhvOil(materials);
ohvOil.group.visible = false;
engine.add(ohvOil.group);
let activeVariant = SPEC.variants.dohc.id;
// Out with the other build's iron (the swap-out half of the door, issue #8
// item 2): in the OHV variant the DOHC cam carrier's family steps out - the
// four camshafts and their buckets, the heads' cam covers, the DOHC chain
// drive - so one build is ever on screen. The poppets, springs and retainers
// stay: the OHV lever drives the same valves. The head casting itself is the
// shared iron the 2N rungs declared, cam tunnels and all - the census in
// test/variant.smoke.mjs names what hides and what stays.
const dohcHiddenInOhv = (name) => /^bucket-cyl\d+-(intake|exhaust)$/.test(name)
  || /^cam-cover-[LR]-(intake|exhaust)$/.test(name)
  // issue #163: the OHV build draws its own sump iron off the ohv-housing unit
  // (ohv-pan/ohv-pan-plug/ohv-pump/ohv-pickup), so the DOHC pan, plug, pump and
  // pickup - hung on the DOHC rail plane and standing inside the variant boss -
  // go out with the other build's hardware.
  || /^(oil-pan|pan-plug|oil-pump|oil-pickup)$/.test(name);
function setVariant(id) {
  const row = variantEntry(id);
  activeVariant = id;
  // the id plate speaks from the published row, never from a remembered word:
  // an OHV build shown as "DOHC" is the artifact-honesty failure release.test
  // exists to catch, one level below the version stamp.
  const badgeEl = document.getElementById('badge');
  if (badgeEl) badgeEl.textContent = `60 DEG V12 ${row.badgeWord} - MULE 01`;
  const ohv = id === SPEC.variants.ohv.id;
  ohvHousing.visible = ohv;
  ohvFollowers.visible = ohv;
  ohvCam.group.visible = ohv;
  ohvRockers.visible = ohv;
  ohvDrive.group.visible = ohv;
  ohvOil.group.visible = ohv;
  drive.group.visible = !ohv;
  for (const cam of valvetrain.cams) cam.visible = !ohv; // the 4 DOHC cam groups: journal, lobes, sprocket
  valvetrain.group.traverse((m) => { if (dohcHiddenInOhv(m.name)) m.visible = !ohv; });
  heads.group.traverse((m) => { if (dohcHiddenInOhv(m.name)) m.visible = !ohv; });
  engine.traverse((m) => { if (dohcHiddenInOhv(m.name)) m.visible = !ohv; });
  return activeVariant;
}
// The page address asked for a build (read above, before the stand) - apply it
// now that every unit setVariant toggles actually exists.
// The cam drive lives in the same graph as the sprockets it engages, so one clock
// poses both: src/engine/drive.js is the only source of either path.
const drive = createDrive(materials);
engine.add(drive.group);
// The page address asked for a build - apply it now that every gated unit exists.
setVariant(variantChoice.id);
// The twelve plugs are their own assembly, not head internals: they are service parts
// threaded into the bored bosses src/render/heads.js casts on every cylinder axis
// (issue #119), so they leave with that head in the teardown and each carries its own
// additive tip.
const plugs = createPlugs(materials);
engine.add(plugs.group);

// The camera and its rig. The pose is NOT written here: SPEC.view carries the
// swept boot framing (engine, manifolds and the whole test stand uncropped in a
// 16:9 frame) and the rig reproduces it, so the framing exists exactly once.
const camera = new THREE.PerspectiveCamera(SPEC.view.fov, window.innerWidth / window.innerHeight, 0.5, 3000);
const rig = createCameraRig(camera);
rig.update(0); // land the camera on the published home pose before the first render

// CUTAWAY / EXPLODED VIEW / ASSEMBLE / PART INSPECTION. The laws (section plane,
// fan-out chain, hoist, framing) all live in src/engine/view.js; this is the one
// place they are applied to the live scene. The stand is passed because the hoist
// is derived from the hardware that actually grips the casting, measured not
// declared. The view writes engine.position.z and wrapper offsets only - the
// animation above (state.theta -> cranktrain/valvetrain) is never touched.
const view = createViewControls({ engine, materials, rig, camera, scene, stand: stand.group });

// The control panel (START/STOP, RPM CONTROL, slow motion, CUTAWAY, EXPLODED VIEW,
// ASSEMBLE, PART INSPECTION, RESET CAMERA). It holds no state of its own: every
// control writes through the published setters and sync() repaints from them, so a
// widget can never disagree with the simulation. The status line is shared: a control
// writes a confirmation, and the loop below keeps writing the canonical readout that
// names the live state.
// The line is held by whoever wrote it last: a confirmation owns it for its window, and
// the canonical readout is written the frame its own text changes rather than on a fixed
// 30 frame tick. A tick is a phase, not a freshness rule: while the engine ran the HUD
// could name a crank angle up to 30 frames behind the CYL 1 line sitting next to it, and
// at 1800 rpm (180 crank degrees a frame) that is a whole half-cycle of disagreement.
// The G7 cutaway pair exposed it in the picture: the HUD read "crank 540°" beside
// "CYL 1 POWER 0° of 720°".
const STATUS_HOLD_MS = 500; // the same window the old 30 frame tick could take at most
let statusShown = ''; // the exact text the line is carrying
let statusUntil = 0; // until when a control confirmation owns the line

const say = (msg) => {
  statusEl.textContent = msg;
  statusShown = msg;
  statusUntil = performance.now() + STATUS_HOLD_MS;
};
const panel = createPanel({ state, view, rig, say });

// --- input: mouse orbit, wheel zoom, WASD + QE walk, R = RESET CAMERA --------
// Every input is a GOAL for the rig; the loop chases it, which is what makes the
// motion smooth and frame-rate independent (src/ui/cameraRig.js).
const canvas = renderer.domElement;
const keys = new Set();
let dragging = false;
let lastPx = 0;
let lastPy = 0;
let travel = 0; // how far this press has slid; a press that never slid is a click
const CLICK_SLOP_PX = 6;

canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  travel = 0;
  lastPx = e.clientX;
  lastPy = e.clientY;
  canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastPx;
  const dy = e.clientY - lastPy;
  travel += Math.hypot(dx, dy);
  rig.orbit(dx, dy);
  lastPx = e.clientX;
  lastPy = e.clientY;
});
const endDrag = () => {
  dragging = false;
};
canvas.addEventListener('pointerup', (e) => {
  // A press that never travelled is a CLICK: point at a part and PART INSPECTION
  // selects it. A press that travelled was an orbit, and orbiting is not selecting.
  const clicked = dragging && travel <= CLICK_SLOP_PX;
  dragging = false;
  if (!clicked) return;
  const hit = view.pickAt(e.clientX, e.clientY, canvas.getBoundingClientRect());
  if (!hit) return;
  panel.selectPart(hit.name); // the menu names whatever the ray actually resolved
  statusEl.textContent = `inspecting ${hit.label} - frame range ${hit.range} cm`;
});
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('pointerleave', endDrag);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const lines = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
  rig.zoom(THREE.MathUtils.clamp((e.deltaY * lines) / 100, -3, 3));
}, { passive: false });

// A control in the panel (the RPM slider, a button) keeps keyboard focus while
// it is in use: movement keys must not fire into the camera from a form field.
const formFocused = () => {
  const el = document.activeElement;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA');
};
const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight']);
window.addEventListener('keydown', (e) => {
  if (formFocused()) return;
  if (e.code === 'KeyR') {
    rig.reset();
    return;
  }
  if (!MOVE_CODES.has(e.code)) return;
  keys.add(e.code);
  e.preventDefault(); // the page must not scroll while walking
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

/** The walk vector from the held keys, in the rig's own floor-parallel basis. */
function readKeys() {
  const held = (c) => (keys.has(c) ? 1 : 0);
  return {
    fwd: held('KeyW') - held('KeyS'),
    strafe: held('KeyD') - held('KeyA'),
    rise: held('KeyQ') - held('KeyE'),
    boost: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  };
}

let lastT = performance.now();
let frameCount = 0;

function renderFrame() {
  renderer.render(scene, camera);
  frameCount += 1;
}

function loop() {
  const now = performance.now();
  const dt = Math.min((now - lastT) / 1000, 0.05);
  lastT = now;
  state.step(dt);
  cranktrain.update(state.theta);
  valvetrain.update(state.theta);
  drive.update(state.theta); // every link re-seats in the gap its sprocket turns to
  // The tips read the live advance law rather than a copy of it: `advance().total` is
  // the same clamped centrifugal + vacuum number the HUD prints, so a spark that
  // lights here and a number on the dial cannot drift apart.
  plugs.update(state.theta, state.advance().total);
  // the OHV followers ride the same clock: the group re-reads the published
  // lift law for every bucket and pushrod, so the drawn travel and the laws
  // cannot drift apart
  if (activeVariant === SPEC.variants.ohv.id) {
    ohvCam.update(state.theta);
    ohvFollowers.userData.setLift(state.theta);
    ohvRockers.userData.setLift(state.theta);
    ohvDrive.update(state.theta); // the single chain re-seats off the same solved frame
  }
  const w = readKeys();
  if (w.fwd || w.strafe || w.rise) rig.walk(w, dt); // held keys walk every frame
  view.update(dt); // eases the exploded view and keeps the section on the hoisted engine
  rig.update(dt); // writes the camera pose the renderer is about to use
  panel.sync(); // widgets repaint from the authorities: rpm, run state, view state, cycle
  renderFrame();
  if (now >= statusUntil) {
    const vs = view.state();
    const tags = [];
    if (vs.cutaway) tags.push('cutaway');
    if (vs.fraction > 0.001) tags.push(`exploded ${(vs.fraction * 100).toFixed(0)}%`);
    if (vs.inspected) tags.push(`inspecting ${vs.inspected}`);
    const suffix = tags.length ? ` - ${tags.join(' - ')}` : '';
    const want = (state.running
      ? `${state.rpm} rpm - crank ${state.theta.toFixed(0)}°${state.slowmo < 1 ? ` - slowmo ${state.slowmo}` : ''}`
      : `engine stopped - crank ${state.theta.toFixed(0)}°`) + suffix;
    if (want !== statusShown) {
      statusShown = want;
      statusEl.textContent = want;
    }
  }
  requestAnimationFrame(loop);
}
loop();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/**
 * Renders one frame and reads back the drawing buffer: the non-blank proof
 * the headless gates assert on. Returns luminance stats over a sampled grid.
 */
function grabFrame() {
  renderer.render(scene, camera);
  frameCount += 1;
  const gl = renderer.getContext();
  const w = gl.drawingBufferWidth;
  const h = gl.drawingBufferHeight;
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let min = 255;
  let max = 0;
  let sum = 0;
  let sq = 0;
  let n = 0;
  for (let i = 0; i < px.length; i += 4 * 97) {
    const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    if (l < min) min = l;
    if (l > max) max = l;
    sum += l;
    sq += l * l;
    n += 1;
  }
  const mean = sum / n;
  return {
    frames: frameCount,
    width: w,
    height: h,
    samples: n,
    mean,
    min,
    max,
    contrast: max - min,
    stddev: Math.sqrt(Math.max(0, sq / n - mean * mean)),
    drawCalls: renderer.info.render.calls,
    webgl2: renderer.capabilities.isWebGL2,
  };
}

window.__v12 = {
  version: 'v12.1.0',
  SPEC,
  bankOut,
  bankUp,
  THREE,
  renderer,
  scene,
  camera,
  rig,
  materials,
  engine,
  cranktrain,
  valvetrain,
  drive,
  heads,
  manifolds,
  plugs,
  stand,
  state,
  view,
  start: () => state.start(),
  stop: () => state.stop(),
  setVariant,
  variant: () => activeVariant,
  variantRejected: () => variantChoice.rejected,
  setRpm: (v) => state.setRpm(v),
  setSlowmo: (f) => state.setSlowmo(f),
  orbitBy: (dx, dy) => rig.orbit(dx, dy),
  zoomBy: (notches) => rig.zoom(notches),
  walkBy: (o, dt) => rig.walk(o, dt),
  focusCameraOn: (point, range) => rig.focusOn(point, range),
  resetCamera: () => rig.reset(),
  cameraPose: () => rig.state(),
  // --- CUTAWAY / EXPLODED VIEW / ASSEMBLE / PART INSPECTION ------------------
  cutaway: (on) => view.setCutaway(on),
  isCutaway: () => view.isCutaway(),
  explode: () => view.explode(),
  assemble: () => view.assemble(),
  inspect: (name) => view.focusPart(name),
  clearInspect: () => view.clearInspect(),
  inspectables: () => view.inspectables(),
  pickPart: (x, y) => view.pickAt(x, y, canvas.getBoundingClientRect()),
  viewState: () => view.state(),
  explodedBounds: () => view.explodedBounds(),
  stepView: (dt) => view.update(dt),
  /** Run the easing to rest at a fixed dt: the headless gates need a settled
   * assembly, not one still in flight when the shutter opens. The threshold is
   * finer than the view's own 1e-6 snap-to-zero, because ASSEMBLE is only truly
   * finished once the explode wrappers have been detached. */
  settleView: () => {
    let f = view.state().fraction;
    for (let i = 0; i < 900; i++) {
      f = view.update(1 / 60);
      const st = view.state();
      if (Math.abs(st.goal - f) < 1e-9 && (st.goal !== 0 || st.moved === 0)) break;
    }
    return f;
  },
  panel,
  panelMenu: () => panel.menu.map((p) => p.name),
  frameCount: () => frameCount,
  grabFrame,
};
