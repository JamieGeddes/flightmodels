import * as THREE from 'three';
import { rng, smooth } from '../../core/math.js';
import { canvasTex } from '../../core/geometry.js';
import { createSkyAndLights } from '../../core/environment.js';
import { createOcean } from '../../core/ocean.js';
import { createCarrier, CAT, DECK, HULL, ESCORT } from '../../core/carrier.js';
import { SHIP_SPEED, WOD, TARGET_WIRE } from './timeline.js';

const AIR_DRIFT = SHIP_SPEED - WOD; // the air moves along world X at this speed (a 10 kt natural wind)

function puffTexture() {
  return canvasTex(64, (g, S) => {
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.4)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
  });
}

// Soft particles for catapult steam and tyre smoke, in world space.
function createPuffs(scene, N = 1600) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), alpha = new Float32Array(N), size = new Float32Array(N), col = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3), life = new Float32Array(N).fill(1), maxLife = new Float32Array(N).fill(1), base = new Float32Array(N), peak = new Float32Array(N);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTex: { value: puffTexture() }, uScale: { value: window.innerHeight } },
    vertexShader: `attribute float aAlpha; attribute float aSize; attribute vec3 aColor; uniform float uScale; varying float vA; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale * 0.6 / -mv.z; vA = aAlpha; vC = aColor; }`,
    fragmentShader: `uniform sampler2D uTex; varying float vA; varying vec3 vC;
      void main(){ float a = texture2D(uTex, gl_PointCoord).a; gl_FragColor = vec4(vC, a * vA); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  let cursor = 0;
  return {
    material: mat, points: pts,
    emit(p, v, lifeS, sz, c, a = 0.45) {
      const i = cursor; cursor = (cursor + 1) % N;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      vel[i * 3] = v.x; vel[i * 3 + 1] = v.y; vel[i * 3 + 2] = v.z;
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      life[i] = 0; maxLife[i] = lifeS; base[i] = sz; peak[i] = a;
    },
    update(dt) {
      if (dt <= 0) return;
      const drag = Math.exp(-1.4 * dt);
      for (let i = 0; i < N; i++) {
        if (life[i] >= maxLife[i]) { alpha[i] = 0; continue; }
        life[i] += dt;
        vel[i * 3] = AIR_DRIFT + (vel[i * 3] - AIR_DRIFT) * drag; vel[i * 3 + 2] *= drag; vel[i * 3 + 1] += (0.8 - vel[i * 3 + 1]) * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const u = life[i] / maxLife[i];
        alpha[i] = Math.sin(Math.PI * Math.min(1, u)) * peak[i];
        size[i] = base[i] * (1 + u * 2.4);
      }
      geo.attributes.position.needsUpdate = geo.attributes.aAlpha.needsUpdate = geo.attributes.aSize.needsUpdate = geo.attributes.aColor.needsUpdate = true;
    },
  };
}

function buildClouds(scene) {
  const tex = canvasTex(256, (g, S) => {
    for (let i = 0; i < 18; i++) {
      const x = S * (0.22 + Math.random() * 0.56), y = S * (0.35 + Math.random() * 0.3), r = S * (0.1 + Math.random() * 0.16);
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, S, S);
    }
  });
  const rand = rng(31);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: true, opacity: 0.92 });
  const group = new THREE.Group(); scene.add(group);
  for (let c = 0; c < 90; c++) {
    const cx = -12000 + rand() * 32000, cz = -16000 + rand() * 26000, cy = 900 + rand() * 700;
    if (Math.abs(cz) < 2500 && cx > -4000 && cx < 3000) continue; // keep the carrier's patch of sky clear
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(mat), w = 320 + rand() * 380;
      s.scale.set(w, w * 0.5, 1);
      s.position.set(cx + (rand() - 0.5) * 520, cy + (rand() - 0.5) * 80, cz + (rand() - 0.5) * 360);
      group.add(s);
    }
  }
  return group;
}

export function createWorld(renderer, scene, aircraft) {
  const existing = new Set(scene.children);
  const env = createSkyAndLights(renderer, scene, {
    elevation: 34, azimuth: 205, turbidity: 2.6, rayleigh: 1.4, mie: 0.003, mieG: 0.86,
    envIntensity: 0.75, hemiSky: 0xc8dcf2, hemiGround: 0x1f3442, hemiIntensity: 0.5, sunIntensity: 3.4, shadowSize: 34, shadowMap: 4096, groundRadius: 45000,
  });
  scene.fog = new THREE.FogExp2(0xa9bfd0, 0.000055);

  const ocean = createOcean(scene, { ships: [HULL, { ...ESCORT, wakeScale: 0.6 }] });
  const carrier = createCarrier();
  scene.add(carrier.root);
  buildClouds(scene);
  const puffs = createPuffs(scene);
  const scenery = scene.children.filter((o) => !existing.has(o) && !o.isLight);
  const fog = scene.fog;

  const tmp = new THREE.Vector3(), vel = new THREE.Vector3(), hook = new THREE.Vector3(), wheels = [new THREE.Vector3(), new THREE.Vector3()];
  let steamAcc = 0, smokeAcc = 0;

  return {
    sunDir: env.sunDir, carrier, sky: env,
    update(cg, st, dt, time) {
      env.follow(cg, 400);
      ocean.update(cg, time, [{ x: st.shipX, z: 0 }, { x: st.shipX + ESCORT.x, z: ESCORT.z }]);

      // hook tip in the ship frame, for the arresting wire
      aircraft.root.updateMatrixWorld(true);
      aircraft.hookTipWorld(hook);
      const wire = st.wire > 0 ? { index: TARGET_WIRE, pull: st.wire, hook: { x: hook.x - st.shipX, z: hook.z } } : null;
      carrier.update({ x: st.shipX, jbd: st.jbd, shuttle: st.shuttle, wire }, time);

      // catapult steam: a burst along the track during the stroke, and wisps while waiting
      const rate = dt > 0 ? (st.steam * 900 + (st.tau > 14 && st.tau < 26.2 ? 10 : 0)) : 0;
      steamAcc += rate * dt;
      while (steamAcc >= 1) {
        steamAcc -= 1;
        const along = st.steam > 0 ? CAT.start + Math.random() * Math.max(2, st.shuttle - CAT.start) : CAT.start - 2 + Math.random() * 4;
        tmp.set(st.shipX + along, DECK + 0.25, CAT.z + (Math.random() - 0.5) * 0.8);
        vel.set(SHIP_SPEED + (Math.random() - 0.5) * 2, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 3);
        puffs.emit(tmp, vel, 2.5 + Math.random() * 2.5, 1.6 + Math.random() * 2.2, [0.92, 0.94, 0.96], st.steam > 0 ? 0.42 : 0.18);
      }
      // tyre smoke at touchdown
      if (st.ttd > 0 && st.ttd < 0.45 && dt > 0) {
        smokeAcc += 260 * dt * (1 - smooth(0.2, 0.45, st.ttd));
        aircraft.mainWheelsWorld(wheels);
        while (smokeAcc >= 1) {
          smokeAcc -= 1;
          const w = wheels[Math.random() < 0.5 ? 0 : 1];
          tmp.copy(w).setY(DECK + 0.3);
          vel.set(SHIP_SPEED + (Math.random() - 0.5) * 3, 0.5 + Math.random(), (Math.random() - 0.5) * 2);
          puffs.emit(tmp, vel, 1.6 + Math.random(), 1.0 + Math.random(), [0.55, 0.55, 0.55], 0.5);
        }
      }
      puffs.update(dt);
    },
    resize() { puffs.material.uniforms.uScale.value = window.innerHeight; },
    setVisible(v) { for (const o of scenery) o.visible = v; scene.fog = v ? fog : null; },
  };
}
