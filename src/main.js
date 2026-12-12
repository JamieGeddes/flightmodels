import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { createWorld } from './world.js';
import { createOsprey } from './osprey.js';
import { buildTimeline, smooth, clamp01 } from './timeline.js';
import { createUI } from './ui.js';
import { createAudio } from './audio.js';
import { createBlueprint } from './blueprint.js';

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.46;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.5, 60000);
const world = createWorld(renderer, scene);
const osprey = createOsprey();
scene.add(osprey.root, osprey.forces);
const TL = buildTimeline();
const audio = createAudio();

const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new OutputPass());

const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.className = 'label-layer';
document.body.appendChild(labelRenderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enabled = false; controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.minDistance = 8; controls.maxDistance = 400; controls.enablePan = false;

let blueprint = null;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h); composer.setSize(w, h); labelRenderer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  world.resize();
  blueprint?.resize();
}
window.addEventListener('resize', resize);
resize();

/* ------------------------------------------------------------- app state */

const S = { t: 0, playing: true, speed: 1, cam: 'cinematic', labels: false, forces: false, sound: false, stow: 0, stowTarget: 0, pendingPlay: false, canStow: false };

// Cinematic camera keys: [time, [forward, up, right] offset from the aircraft in its heading frame]
const [, , , C0, C1, R0, R1, E, END] = TL.bounds;
const KEYS = [
  [0, [16, 3.5, -15]], [3.6, [-14, 4, -15]], [7.5, [-5, 5, 22]], [10, [12, 2, 24]], [16, [10, -16, 32]],
  [C0 + 2.5, [0, -2, 32]], [C0 + 10, [-8, 2, 30]], [C1, [-32, 8, 10]], [C1 + 7, [-24, 5, -10]], [C1 + 14, [24, 2, -20]],
  [R0 - 1, [10, 4, -28]], [R0 + 5, [-2, 2, -30]], [R0 + 12, [-14, 1, -26]], [R1, [16, -12, 24]], [E - 1, [18, 2.5, 18]],
  [E + 4, [-10, 4, 20]], [END, [-20, 5, 12]],
].map(([t, [f, u, r]]) => {
  const d = Math.hypot(f, u, r);
  return { t, d, az: Math.atan2(r, f), el: Math.asin(u / d) };
});

function cineOffset(t) {
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
  const a = KEYS[i], b = KEYS[i + 1], k = smooth(a.t, b.t, t);
  let daz = b.az - a.az; while (daz > Math.PI) daz -= 2 * Math.PI; while (daz < -Math.PI) daz += 2 * Math.PI;
  const d = a.d + (b.d - a.d) * k, az = a.az + daz * k, el = a.el + (b.el - a.el) * k;
  return [d * Math.cos(el) * Math.cos(az), d * Math.sin(el), d * Math.cos(el) * Math.sin(az)];
}

const fwd = new THREE.Vector3(), right = new THREE.Vector3(), cg = new THREE.Vector3(), lastCg = new THREE.Vector3();
const camPos = new THREE.Vector3(), look = new THREE.Vector3();
let blend = 1; const blendOff = new THREE.Vector3(), blendQuat = new THREE.Quaternion();

function framedCamera(st) {
  fwd.set(Math.cos(st.heading), 0, -Math.sin(st.heading));
  right.set(Math.sin(st.heading), 0, Math.cos(st.heading));
  const o = S.cam === 'chase' ? [-30, 7, 3] : cineOffset(st.t);
  camPos.copy(cg).addScaledVector(fwd, o[0]).addScaledVector(right, o[2]);
  camPos.y += o[1];
  camPos.y = Math.max(1.3, camPos.y);
  look.copy(cg).addScaledVector(fwd, Math.min(st.v * 0.04, 5));
  camera.position.copy(camPos);
  camera.lookAt(look);
}

function setCam(mode) {
  if (mode === S.cam) return;
  blendOff.copy(camera.position).sub(cg); blendQuat.copy(camera.quaternion); blend = mode === 'orbit' ? 1 : 0;
  S.cam = mode;
  controls.enabled = mode === 'orbit';
  if (mode === 'orbit') { controls.target.copy(cg); controls.update(); }
}

function seek(t, play) {
  if (S.stow > 0) { S.stowTarget = 0; S.pendingPlay = !!play; S.playing = false; S.t = Math.max(0, Math.min(TL.total, t)); return; }
  S.t = Math.max(0, Math.min(TL.total, t));
  if (play) S.playing = true;
}

const handlers = {
  togglePlay() {
    if (S.stow > 0) { S.stowTarget = 0; S.pendingPlay = true; return; }
    if (!S.playing && S.t >= TL.total - 0.01) S.t = 0;
    S.playing = !S.playing;
  },
  seek,
  speed(v) { S.speed = v; },
  cam: setCam,
  toggle(k) {
    S[k] = !S[k];
    if (k === 'sound') S.sound ? audio.enable() : audio.disable();
  },
  stow() {
    if (!S.canStow && S.stowTarget === 0) return;
    S.playing = false;
    S.stowTarget = S.stowTarget ? 0 : 1;
    S.pendingPlay = false;
  },
};
const ui = createUI(TL, handlers);
blueprint = createBlueprint({ renderer, scene, world, osprey, TL });
async function toggleBlueprint() {
  if (!blueprint.state.active) { S.playing = false; S.stow = S.stowTarget = 0; S.pendingPlay = false; controls.enabled = false; }
  const on = await blueprint.toggle();
  if (!on) { controls.enabled = S.cam === 'orbit'; }
}
document.getElementById('btnBlueprint').addEventListener('click', toggleBlueprint);
document.getElementById('bpClose').addEventListener('click', toggleBlueprint);

renderer.domElement.addEventListener('pointerdown', () => { if (!blueprint.state.active && S.cam !== 'orbit') setCam('orbit'); });
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === 'b' || (k === 'escape' && blueprint.state.active)) { toggleBlueprint(); return; }
  if (blueprint.state.active) return;
  if (k === ' ') { e.preventDefault(); handlers.togglePlay(); }
  else if (k === 'arrowright') seek(S.t + 5);
  else if (k === 'arrowleft') seek(S.t - 5);
  else if (k === '1') setCam('cinematic');
  else if (k === '2') setCam('chase');
  else if (k === '3') setCam('orbit');
  else if (k === 'l') handlers.toggle('labels');
  else if (k === 'f') handlers.toggle('forces');
  else if (k === 'm') handlers.toggle('sound');
  else if (k === 's') handlers.stow();
  else if (k === 'r') seek(0, true);
});

/* ------------------------------------------------------------------ loop */

const clock = new THREE.Clock();
const hubs = [new THREE.Vector3(), new THREE.Vector3()];
let elapsed = 0, first = true;

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  if (blueprint.state.active) {
    blueprint.render();
    labelRenderer.render(scene, blueprint.state.camera);
    return;
  }

  if (S.stow !== S.stowTarget) {
    const step = dt / 10;
    S.stow = S.stowTarget > S.stow ? Math.min(S.stowTarget, S.stow + step) : Math.max(S.stowTarget, S.stow - step);
    if (S.stow === 0 && S.pendingPlay) { S.pendingPlay = false; S.playing = true; if (S.t >= TL.total - 0.01) S.t = 0; }
  }
  if (S.playing) {
    S.t += dt * S.speed;
    if (S.t >= TL.total) { S.t = TL.total; S.playing = false; }
  }
  const simDt = S.playing ? dt * S.speed : 0;
  const st = TL.state(S.t);
  S.canStow = !S.playing && st.rotor < 0.001 && st.alt < 0.01 && (S.t < 4 || S.t > END - 3);
  S.stowNacelle = S.stow > 0 ? st.nacelle * (1 - smooth(0.5, 0.72, S.stow)) : null;

  osprey.update(st, simDt, elapsed, { stow: S.stow, labels: S.labels, forces: S.forces });
  cg.set(st.pos.x, st.alt + 2.4, st.pos.z);
  world.update(cg);

  // rotor-wash dust
  osprey.root.updateMatrixWorld(true);
  osprey.hubPositions(hubs);
  const hubH = Math.min(hubs[0].y, hubs[1].y);
  const vert = clamp01(Math.sin(st.nacelle * Math.PI / 180));
  const intensity = st.rotor ** 2 * vert * (1 - smooth(8, 36, hubH)) * (0.45 + 0.55 * (1 - st.wow));
  world.dust.update(simDt, hubs, intensity);

  if (S.cam === 'orbit') {
    camera.position.add(lastCg.subVectors(cg, lastCg));
    controls.target.copy(cg);
    controls.update();
  } else {
    framedCamera(st);
    if (blend < 1) {
      blend = Math.min(1, blend + dt / 1.2);
      const e = smooth(0, 1, blend);
      camera.position.lerpVectors(look.copy(cg).add(blendOff), camera.position, e);
      camera.quaternion.slerpQuaternions(blendQuat, camera.quaternion, e);
    }
  }
  lastCg.copy(cg);

  audio.update(st, camera.position.distanceTo(cg), S.playing);
  ui.update(st, S);
  composer.render();
  labelRenderer.render(scene, camera);

  if (first) { first = false; document.getElementById('loading').classList.add('gone'); }
}
frame();

// expose for debugging in the console
window.__osprey = { S, TL, camera, scene, renderer };
