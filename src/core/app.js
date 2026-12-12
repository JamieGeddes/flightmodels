import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { smooth } from './math.js';
import { createShell } from './shell.js';
import { createBlueprint } from './blueprint.js';
import { addLogDepthToShaders } from './logdepth.js';
import { createAltitudeDebug } from './debug.js';

/*
 * Generic player for a flight-model package. A package's default export is
 *   { id, name, title, tagline, loading, legend: [[css colour, label]], exposure?, logDepth?, action?, create(ctx) }
 * logDepth: true uses a logarithmic depth buffer, for scenes from 0.5 m to 1,000+ km (see logdepth.js).
 * and create({ renderer, scene, instrumentsEl, controlsEl }) returns
 *   TL          timeline: { total, phases, state(t), timeScale?(t) }; every quantity is a pure function of time
 *   aircraft    { root, forces, update(st, dt, time, opts) }
 *   world       { update(cg, st, dt, time), resize(), setVisible(v), sky? }
 *   audio       { enable(), disable(), update(st, dist, playing) }
 *   instruments { update(st, S) }
 *   camera      { keys: [[t, [forward, up, right]]], chase: [f, u, r], cgHeight, clamp?(pos, st), minDistance?, maxDistance?, near?, far? }
 *   blueprint?  reference-drawing config, see blueprint.js
 *   beforeUpdate?(st, dt, S), afterUpdate?(st, dt, S, elapsed)
 * The optional action (e.g. the Osprey's wing stow) animates S.action from 0 to 1 while paused.
 * world.sky is the object from createSkyAndLights (environment.js); its update(camera) runs every frame
 * once the camera is placed, keeping the sky dome on the camera and adapting sky, fog and Earth to altitude.
 * camera.near and camera.far set the clipping planes in metres (default 0.5 and 90,000).
 * ?altitude=<metres> in the URL lifts the aircraft by that much and shows a slider to change it,
 * with log depth on and a far plane of at least 400 km, to try the sky without a high-flying aircraft.
 */
export function startApp(pkg) {
  const altParam = new URLSearchParams(location.search).get('altitude');
  const debugAlt = altParam === null ? null : createAltitudeDebug(Number(altParam) || 0);
  const logDepth = !!pkg.logDepth || !!debugAlt;
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', logarithmicDepthBuffer: logDepth });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = pkg.exposure ?? 0.46;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.getElementById('app').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.5, 90000);
  const P = pkg.create({ renderer, scene, instrumentsEl: document.getElementById('instruments'), controlsEl: document.getElementById('modelControls') });
  const { TL, aircraft, world, audio, instruments } = P;
  scene.add(aircraft.root, aircraft.forces);
  camera.near = P.camera.near ?? 0.5;
  camera.far = debugAlt ? Math.max(P.camera.far ?? 0, 400000) : P.camera.far ?? 90000;
  camera.updateProjectionMatrix();
  if (logDepth) addLogDepthToShaders(scene);

  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new OutputPass());

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = 'label-layer';
  document.body.appendChild(labelRenderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enabled = false; controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = P.camera.minDistance ?? 8; controls.maxDistance = P.camera.maxDistance ?? 400; controls.enablePan = false;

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

  /* ----------------------------------------------------------- app state */

  const S = { t: 0, playing: true, speed: 1, cam: 'cinematic', labels: false, forces: false, sound: false, action: 0, actionTarget: 0, pendingPlay: false, canAction: false };
  const actionDur = pkg.action?.duration ?? 10;

  // Cinematic camera keys: [time, [forward, up, right] offset from the aircraft in its heading frame]
  const KEYS = P.camera.keys.map(([t, [f, u, r]]) => {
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
  const clampCam = P.camera.clamp || ((p) => { p.y = Math.max(1.3, p.y); });

  function framedCamera(st) {
    fwd.set(Math.cos(st.heading), 0, -Math.sin(st.heading));
    right.set(Math.sin(st.heading), 0, Math.cos(st.heading));
    const o = S.cam === 'chase' ? P.camera.chase : cineOffset(S.t);
    camPos.copy(cg).addScaledVector(fwd, o[0]).addScaledVector(right, o[2]);
    camPos.y += o[1];
    clampCam(camPos, st);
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
    if (S.action > 0) { S.actionTarget = 0; S.pendingPlay = !!play; S.playing = false; S.t = Math.max(0, Math.min(TL.total, t)); return; }
    S.t = Math.max(0, Math.min(TL.total, t));
    if (play) S.playing = true;
  }

  const handlers = {
    togglePlay() {
      if (S.action > 0) { S.actionTarget = 0; S.pendingPlay = true; return; }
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
    action() {
      if (!pkg.action || (!S.canAction && S.actionTarget === 0)) return;
      S.playing = false;
      S.actionTarget = S.actionTarget ? 0 : 1;
      S.pendingPlay = false;
    },
  };
  const shell = createShell(pkg, TL, handlers);

  blueprint = P.blueprint ? createBlueprint({ renderer, scene, world, aircraft, TL, config: P.blueprint }) : null;
  const bpActive = () => !!blueprint?.state.active;
  const btnBlueprint = document.getElementById('btnBlueprint');
  if (!blueprint) btnBlueprint.disabled = true;
  async function toggleBlueprint() {
    if (!blueprint) return;
    if (!blueprint.state.active) { S.playing = false; S.action = S.actionTarget = 0; S.pendingPlay = false; controls.enabled = false; }
    const on = await blueprint.toggle();
    if (!on) { controls.enabled = S.cam === 'orbit'; }
  }
  btnBlueprint.addEventListener('click', toggleBlueprint);
  document.getElementById('bpClose').addEventListener('click', toggleBlueprint);

  renderer.domElement.addEventListener('pointerdown', () => { if (!bpActive() && S.cam !== 'orbit') setCam('orbit'); });
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'b' || (k === 'escape' && bpActive())) { toggleBlueprint(); return; }
    if (bpActive()) return;
    if (k === ' ') { e.preventDefault(); handlers.togglePlay(); }
    else if (k === 'arrowright') seek(S.t + 5);
    else if (k === 'arrowleft') seek(S.t - 5);
    else if (k === '1') setCam('cinematic');
    else if (k === '2') setCam('chase');
    else if (k === '3') setCam('orbit');
    else if (k === 'l') handlers.toggle('labels');
    else if (k === 'f') handlers.toggle('forces');
    else if (k === 'm') handlers.toggle('sound');
    else if (k === 'r') seek(0, true);
    else if (pkg.action && k === pkg.action.key) handlers.action();
    else P.onKey?.(k, S);
  });

  /* ---------------------------------------------------------------- loop */

  const clock = new THREE.Clock();
  let elapsed = 0, first = true;

  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;
    if (bpActive()) {
      blueprint.render();
      labelRenderer.render(scene, blueprint.state.camera);
      return;
    }

    if (S.action !== S.actionTarget) {
      const step = dt / actionDur;
      S.action = S.actionTarget > S.action ? Math.min(S.actionTarget, S.action + step) : Math.max(S.actionTarget, S.action - step);
      if (S.action === 0 && S.pendingPlay) { S.pendingPlay = false; S.playing = true; if (S.t >= TL.total - 0.01) S.t = 0; }
    }
    if (S.playing) {
      S.t += dt * S.speed;
      if (S.t >= TL.total) { S.t = TL.total; S.playing = false; }
    }
    // simulated seconds this frame (time-lapse stretches it)
    const simDt = S.playing ? dt * S.speed * (TL.timeScale ? TL.timeScale(S.t) : 1) : 0;
    const st = TL.state(S.t);
    S.canAction = !!pkg.action && pkg.action.available(st, S);
    P.beforeUpdate?.(st, dt, S);

    aircraft.update(st, simDt, elapsed, { action: S.action, labels: S.labels, forces: S.forces });
    P.cgOf(st, cg);
    if (debugAlt) { aircraft.root.position.y += debugAlt.value; aircraft.forces.position.y = debugAlt.value; cg.y += debugAlt.value; }
    world.update(cg, st, simDt, elapsed);
    P.afterUpdate?.(st, simDt, S, elapsed);

    if (S.cam === 'orbit') {
      camera.position.add(lastCg.subVectors(cg, lastCg));
      controls.target.copy(cg);
      controls.update();
      clampCam(camera.position, st);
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
    world.sky?.update(camera);

    audio.update(st, camera.position.distanceTo(cg), S.playing);
    shell.update(st, S);
    instruments.update(st, S);
    composer.render();
    labelRenderer.render(scene, camera);

    if (first) { first = false; document.getElementById('loading').classList.add('gone'); }
  }
  frame();

  // expose for debugging in the console
  window.__flight = { S, TL, camera, scene, renderer, pkg: P };
}
