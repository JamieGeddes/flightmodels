import * as THREE from 'three';
import { rng, smooth } from '../../core/math.js';
import { canvasTex } from '../../core/geometry.js';
import { createSkyAndLights } from '../../core/environment.js';
import { createAirport } from '../../core/airport.js';
import { createOcean } from '../f14/ocean.js';

const FAR = 1e8; // the ocean shader's ships, parked out of sight

function puffTexture() {
  return canvasTex(64, (g, S) => {
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.4)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
  });
}

// Soft world-space particles: tyre smoke at touchdown and spray kicked up by reverse thrust.
function createPuffs(scene, N = 1400) {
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
    material: mat,
    emit(p, v, lifeS, sz, c, a = 0.45) {
      const i = cursor; cursor = (cursor + 1) % N;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      vel[i * 3] = v.x; vel[i * 3 + 1] = v.y; vel[i * 3 + 2] = v.z;
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      life[i] = 0; maxLife[i] = lifeS; base[i] = sz; peak[i] = a;
    },
    clear() { life.fill(1); alpha.fill(0); geo.attributes.aAlpha.needsUpdate = true; },
    update(dt) {
      if (dt <= 0) return;
      const drag = Math.exp(-1.6 * dt);
      for (let i = 0; i < N; i++) {
        if (life[i] >= maxLife[i]) { alpha[i] = 0; continue; }
        life[i] += dt;
        vel[i * 3] *= drag; vel[i * 3 + 2] *= drag; vel[i * 3 + 1] += (0.6 - vel[i * 3 + 1]) * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const u = life[i] / maxLife[i];
        alpha[i] = Math.sin(Math.PI * Math.min(1, u)) * peak[i];
        size[i] = base[i] * (1 + u * 2.4);
      }
      geo.attributes.position.needsUpdate = geo.attributes.aAlpha.needsUpdate = geo.attributes.aSize.needsUpdate = geo.attributes.aColor.needsUpdate = true;
    },
  };
}

// Fair-weather cumulus on a repeating tile that follows the aircraft, so there is weather below at
// both ends of the ocean crossing.
function createClouds(scene) {
  const tex = canvasTex(256, (g, S) => {
    for (let i = 0; i < 18; i++) {
      const x = S * (0.22 + Math.random() * 0.56), y = S * (0.35 + Math.random() * 0.3), r = S * (0.1 + Math.random() * 0.16);
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, S, S);
    }
  });
  const rand = rng(41), TILE = 60000;
  const mat = new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(2.3, 2.3, 2.35), transparent: true, depthWrite: false, fog: true, opacity: 0.9 });
  const group = new THREE.Group(); scene.add(group);
  const items = [];
  for (let c = 0; c < 110; c++) {
    const cx = (rand() - 0.5) * TILE, cz = (rand() - 0.5) * TILE, cy = 1100 + rand() * 900;
    if (Math.abs(cz) < 1800 && Math.abs(cx) < 4000) continue; // keep the runway's patch of sky clear
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(mat), w = 380 + rand() * 420;
      s.scale.set(w, w * 0.5, 1);
      const p = new THREE.Vector3(cx + (rand() - 0.5) * 600, cy + (rand() - 0.5) * 90, cz + (rand() - 0.5) * 420);
      items.push({ s, p }); group.add(s);
    }
  }
  const wrap = (v, c) => c + ((((v - c) % TILE) + TILE * 1.5) % TILE) - TILE / 2;
  return {
    group,
    update(cg) { for (const { s, p } of items) s.position.set(wrap(p.x, cg.x), p.y, wrap(p.z, cg.z)); },
  };
}

export function createWorld(renderer, scene, aircraft) {
  const existing = new Set(scene.children);
  const env = createSkyAndLights(renderer, scene, {
    elevation: 38, azimuth: 215, turbidity: 2.4, rayleigh: 1.3, mie: 0.003, mieG: 0.86,
    envIntensity: 0.8, hemiSky: 0xc8dcf2, hemiGround: 0x34413a, hemiIntensity: 0.55, sunIntensity: 3.4, shadowSize: 44, shadowMap: 4096,
  });
  const FOG = 0.00006;
  scene.fog = new THREE.FogExp2(0xa9bfd0, FOG);

  const ocean = createOcean(scene);
  const airport = createAirport();
  scene.add(airport.group);
  const clouds = createClouds(scene);
  const puffs = createPuffs(scene);
  const scenery = scene.children.filter((o) => !existing.has(o) && !o.isLight);
  const envI = scene.environmentIntensity;
  const fog = scene.fog, fogLow = fog.color.clone(), fogHigh = new THREE.Color(0xc4d2de);
  // The shared ocean is a single quad. Stretched to the horizon, its two huge triangles lose so much depth
  // precision that slivers of sea flicker through the land, so give it a fine grid and only grow it with height.
  ocean.mesh.geometry.dispose();
  ocean.mesh.geometry = new THREE.PlaneGeometry(90000, 90000, 96, 96).rotateX(-Math.PI / 2);
  const u = env.sky.material.uniforms;
  const sky0 = { rayleigh: u.rayleigh.value, turbidity: u.turbidity.value };

  const tmp = new THREE.Vector3(), vel = new THREE.Vector3(), wheels = [new THREE.Vector3(), new THREE.Vector3()], noz = [];
  let smokeAcc = 0, sprayAcc = 0, lastShift = 0;

  return {
    sunDir: env.sunDir, airport,
    update(cg, st, dt, time) {
      env.follow(cg, 500);
      env.sky.position.copy(cg);                       // the sky box travels with the aircraft up to 60,000 ft
      ocean.update(cg, time, FAR, { x: FAR, z: 0 });
      ocean.mesh.position.y = -1.5;                   // keep the sea clearly below the land and runway
      const span = Math.min(14, Math.max(1, cg.y / 1300)); // 90 km across near the ground, 1,260 km (to the horizon) at 60,000 ft
      ocean.mesh.scale.set(span, 1, span);
      clouds.update(cg);
      if (st.shift !== lastShift) { puffs.clear(); lastShift = st.shift; }

      // thinner air: a darker, less hazy sky and less fog towards 60,000 ft; the fog pales towards the
      // sky's colour so the far sea melts into the horizon haze
      const k = smooth(2000, 17000, cg.y);
      u.rayleigh.value = sky0.rayleigh * (1 - 0.55 * k);
      u.turbidity.value = sky0.turbidity * (1 - 0.6 * k);
      fog.density = FOG * (1 - 0.75 * k);
      scene.environmentIntensity = envI * (1 - 0.5 * k); // less bright sky reflected by the sea far below
      fog.color.copy(fogLow).lerp(fogHigh, k);

      // PAPI as seen from the cockpit
      const dx = cg.x - 400, eye = cg.y + 2;
      airport.setPapi(dx < 0 ? Math.atan2(eye, -dx) : 0.2);

      // tyre smoke at touchdown
      if (st.ttd > 0 && st.ttd < 0.6 && dt > 0) {
        smokeAcc += 380 * dt * (1 - smooth(0.25, 0.6, st.ttd));
        aircraft.mainWheelsWorld(wheels);
        while (smokeAcc >= 1) {
          smokeAcc -= 1;
          const w = wheels[Math.random() < 0.5 ? 0 : 1];
          tmp.copy(w).setY(0.4); tmp.x += (Math.random() - 0.5) * 1.5;
          vel.set(st.v * 0.35 + (Math.random() - 0.5) * 3, 0.5 + Math.random(), (Math.random() - 0.5) * 2);
          puffs.emit(tmp, vel, 1.8 + Math.random(), 1.4 + Math.random(), [0.6, 0.6, 0.6], 0.5);
        }
      }
      // spray and dust blown forward by the reversers
      if (st.reverse > 0.5 && st.v > 8 && dt > 0) {
        sprayAcc += 160 * dt * st.reverse;
        aircraft.nozzlesWorld(noz);
        while (sprayAcc >= 1) {
          sprayAcc -= 1;
          const n = noz[Math.floor(Math.random() * noz.length)];
          tmp.copy(n).setY(0.6 + Math.random());
          vel.set(st.v * 0.5 + 8 * Math.cos(st.heading), 1 + Math.random() * 2, (Math.random() - 0.5) * 9);
          puffs.emit(tmp, vel, 1.5 + Math.random(), 2.2 + Math.random() * 2, [0.72, 0.7, 0.66], 0.22);
        }
      }
      puffs.update(dt);
    },
    resize() { puffs.material.uniforms.uScale.value = window.innerHeight; },
    setVisible(v) { for (const o of scenery) o.visible = v; scene.fog = v ? fog : null; },
  };
}
