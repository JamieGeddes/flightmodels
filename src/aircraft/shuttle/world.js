import * as THREE from 'three';
import { rng, smooth } from '../../core/math.js';
import { canvasTex } from '../../core/geometry.js';
import { createSkyAndLights, EARTH_RADIUS } from '../../core/environment.js';
import { createOcean } from '../../core/ocean.js';
import { RUNWAY } from './timeline.js';
import { MAIN, NOSE } from './model.js';

// A generic coastal landing site: the runway (along +X from the threshold at the origin) on a strip of
// scrub and marsh between a lagoon and the ocean. Not a map of any real place.

const NOISE = /* glsl */`
  float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
    return mix(mix(h12(i), h12(i+vec2(1,0)), u.x), mix(h12(i+vec2(0,1)), h12(i+vec2(1,1)), u.x), u.y); }
  float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * vn(p); p *= 2.03; a *= .5; } return s; }
  // signed distance-like value: > 0 on land. Ocean on the +Z side, a lagoon between z ≈ 3.5 and 6 km.
  float landAt(vec2 p){
    float coast = 9000.0 + 1800.0 * (fbm(vec2(p.x * 0.00006, 3.1)) - 0.5) + 500.0 * (fbm(p * 0.0004) - 0.5);
    float lag0 = 3600.0 + 700.0 * (fbm(vec2(p.x * 0.0001, 8.7)) - 0.5) + 160.0 * (fbm(p * 0.002) - 0.5);
    float lag1 = lag0 + 1600.0 + 600.0 * (fbm(vec2(p.x * 0.00012, 1.3)) - 0.5);
    float lagoon = min(p.y - lag0, lag1 - p.y);                    // > 0 inside the lagoon
    float lagoonEnds = smoothstep(-30000.0, -26000.0, p.x) * (1.0 - smoothstep(26000.0, 30000.0, p.x));
    float l = min(coast - p.y, -lagoon * lagoonEnds + (1.0 - lagoonEnds) * 4000.0);
    l = min(l, 62000.0 + 9000.0 * (fbm(p * 0.00005) - 0.5) - length(p * vec2(1.0, 1.4)));   // and runs out far up and down the coast
    return l;
  }`;

function landMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${NOISE}`)
      .replace('#include <map_fragment>', `
        {
          vec2 p = vWPos.xz;
          float l = landAt(p);
          if (l < 0.0) discard;
          float pw = length(fwidth(p));
          float m = fbm(p * 0.0007), d = fbm(p * 0.004 + 3.0);
          vec3 scrub = vec3(0.24, 0.31, 0.16), marsh = vec3(0.36, 0.40, 0.22), pine = vec3(0.13, 0.21, 0.11), sand = vec3(0.72, 0.66, 0.50);
          vec3 c = mix(scrub, marsh, smoothstep(0.42, 0.6, m));
          c = mix(c, pine, smoothstep(0.55, 0.7, d) * 0.8);
          c *= mix(1.0, 0.82 + 0.36 * fbm(p * 0.05), clamp(1.0 - pw * 0.04, 0.0, 1.0));
          c = mix(c, sand, 1.0 - smoothstep(20.0, 90.0 + pw, l));   // beaches and banks
          // cleared grass around the runway
          vec2 r = p - vec2(${(RUNWAY.length / 2).toFixed(1)}, 0.0);
          float clear = 1.0 - smoothstep(0.0, 120.0, max(abs(r.x) - ${(RUNWAY.length / 2 + 900).toFixed(1)}, abs(r.y) - 260.0));
          c = mix(c, vec3(0.30, 0.40, 0.18) * (0.9 + 0.2 * fbm(p * 0.08)), clear);
          diffuseColor.rgb *= pow(c, vec3(2.2));
        }`);
  };
  return mat;
}

// Runway markings drawn procedurally from the runway's own coordinates: threshold bars, aiming points,
// touchdown-zone bars, centreline dashes, edge lines, and plain designator blocks (no real numbers).
function runwayMaterial() {
  const L = RUNWAY.length, W = RUNWAY.width, O = RUNWAY.overrun;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${NOISE}`)
      .replace('#include <map_fragment>', `
        {
          vec2 p = vWPos.xz;                    // x along the runway from the threshold, z across
          float pw = length(fwidth(p));
          float x = p.x, z = p.y, az = abs(z), L = ${L.toFixed(1)}, hw = ${(W / 2).toFixed(1)};
          float xe = min(x, L - x);             // distance from the nearer end
          vec3 c = vec3(0.50, 0.50, 0.48) * (0.85 + 0.25 * fbm(p * 0.06)) * (0.92 + 0.1 * fbm(p * 0.9));
          c *= 1.0 - 0.35 * smoothstep(0.0, 1.0, exp(-az * az / 90.0)) * smoothstep(300.0, 700.0, xe) * (1.0 - smoothstep(1400.0, 2400.0, xe)); // rubber
          float paint = 0.0;
          float aa = 0.5 + pw;
          float on = step(0.0, x) * step(x, L);
          paint += on * (1.0 - smoothstep(0.9 - aa, 0.9, abs(az - hw + 1.5)));                    // edge lines
          paint += on * step(60.0, xe) * (1.0 - smoothstep(0.45 - aa * 0.5, 0.45, az)) * step(0.5, fract((x - 60.0) / 60.0)); // centreline
          float bars = step(6.0, xe) * step(xe, 51.0) * step(3.0, az) * step(az, hw - 3.0);
          paint += bars * step(0.45, fract(az / 3.6));                                             // threshold bars
          paint += step(70.0, xe) * step(xe, 100.0) * step(az, 9.0) * step(4.0, az) * step(0.5, fract(az / 2.5)); // designator blocks
          paint += step(305.0, xe) * step(xe, 365.0) * step(7.0, az) * step(az, 17.0);             // aiming point
          for (int i = 0; i < 5; i++) {
            float x0 = 150.0 + float(i) * 150.0;
            if (abs(x0 - 335.0) < 20.0) continue;
            paint += step(x0, xe) * step(xe, x0 + 22.0) * step(8.0, az) * step(az, 18.0) * step(0.4, fract(az / 3.3));
          }
          c = mix(c, vec3(0.92), clamp(paint, 0.0, 1.0) * 0.9);
          // overruns: darker, with yellow chevrons
          float over = step(L, x) + step(x, 0.0);
          float ov = x < 0.0 ? -x : x - L;
          float chev = step(0.5, fract((ov + az * 0.7) / 60.0)) * step(az, hw - 2.0);
          c = mix(c, mix(vec3(0.30, 0.30, 0.29), vec3(0.75, 0.62, 0.18), chev * 0.8), over);
          diffuseColor.rgb *= pow(c, vec3(2.2));
        }`);
  };
  return mat;
}

function buildSite(scene) {
  const g = new THREE.Group(); scene.add(g);
  const land = new THREE.Mesh(new THREE.PlaneGeometry(160000, 160000, 160, 160).rotateX(-Math.PI / 2), landMaterial());
  land.receiveShadow = true; g.add(land);
  const L = RUNWAY.length, O = RUNWAY.overrun;
  const rw = new THREE.Mesh(new THREE.PlaneGeometry(L + 2 * O, RUNWAY.width, 64, 4).rotateX(-Math.PI / 2), runwayMaterial());
  rw.position.set(L / 2, 0.06, 0); rw.receiveShadow = true; g.add(rw);
  // shoulders and a parallel taxiway
  const asphalt = new THREE.MeshStandardMaterial({ color: 0x55574f, roughness: 0.95 });
  for (const s of [1, -1]) { const sh = new THREE.Mesh(new THREE.PlaneGeometry(L + 2 * O, 15).rotateX(-Math.PI / 2), asphalt); sh.position.set(L / 2, 0.04, s * (RUNWAY.width / 2 + 7.5)); sh.receiveShadow = true; g.add(sh); }
  const twy = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.5, 30).rotateX(-Math.PI / 2), asphalt); twy.position.set(L * 0.55, 0.04, -230); twy.receiveShadow = true; g.add(twy);
  const link = new THREE.Mesh(new THREE.PlaneGeometry(30, 200).rotateX(-Math.PI / 2), asphalt); link.position.set(L * 0.8, 0.045, -130); g.add(link);
  // a plain hangar and tower by the taxiway
  const wall = new THREE.MeshStandardMaterial({ color: 0xd9d6cc, roughness: 0.8 });
  const hangar = new THREE.Mesh(new THREE.BoxGeometry(90, 28, 60), wall); hangar.position.set(L * 0.8, 14, -330); hangar.castShadow = hangar.receiveShadow = true; g.add(hangar);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(10, 26, 10), wall); tower.position.set(L * 0.65, 13, -300); tower.castShadow = true; g.add(tower);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(13, 5, 13), new THREE.MeshStandardMaterial({ color: 0x24313a, roughness: 0.2, metalness: 0.5 })); cab.position.set(L * 0.65, 28.5, -300); g.add(cab);
  return { group: g, land, runway: rw };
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
  const rand = rng(17);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: true, opacity: 0.9 });
  const group = new THREE.Group(); scene.add(group);
  for (let c = 0; c < 110; c++) {
    const cx = -60000 + rand() * 110000, cz = -50000 + rand() * 100000, cy = 1100 + rand() * 600;
    if (Math.abs(cz) < 3000 && cx > -16000 && cx < 7000) continue; // keep the approach clear
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(mat), w = 380 + rand() * 420;
      s.scale.set(w, w * 0.5, 1);
      s.position.set(cx + (rand() - 0.5) * 600, cy + (rand() - 0.5) * 90, cz + (rand() - 0.5) * 420);
      group.add(s);
    }
  }
  return group;
}

// Soft particles for tyre smoke, in world space.
function createPuffs(scene, N = 600) {
  const tex = canvasTex(64, (g, S) => {
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.4)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
  });
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), alpha = new Float32Array(N), size = new Float32Array(N);
  const vel = new Float32Array(N * 3), life = new Float32Array(N).fill(1), maxLife = new Float32Array(N).fill(1), base = new Float32Array(N);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTex: { value: tex }, uScale: { value: window.innerHeight } },
    vertexShader: `attribute float aAlpha; attribute float aSize; uniform float uScale; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * uScale * 0.6 / -mv.z; vA = aAlpha; }`,
    fragmentShader: `uniform sampler2D uTex; varying float vA;
      void main(){ float a = texture2D(uTex, gl_PointCoord).a; gl_FragColor = vec4(vec3(0.6), a * vA); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  let cursor = 0;
  return {
    material: mat,
    emit(p, v, lifeS, sz) {
      const i = cursor; cursor = (cursor + 1) % N;
      pos.set([p.x, p.y, p.z], i * 3); vel.set([v.x, v.y, v.z], i * 3);
      life[i] = 0; maxLife[i] = lifeS; base[i] = sz;
    },
    update(dt) {
      if (dt <= 0) return;
      const drag = Math.exp(-1.6 * dt);
      for (let i = 0; i < N; i++) {
        if (life[i] >= maxLife[i]) { alpha[i] = 0; continue; }
        life[i] += dt;
        vel[i * 3] *= drag; vel[i * 3 + 2] *= drag; vel[i * 3 + 1] += (0.6 - vel[i * 3 + 1]) * dt;
        for (let k = 0; k < 3; k++) pos[i * 3 + k] += vel[i * 3 + k] * dt;
        const u = life[i] / maxLife[i];
        alpha[i] = Math.sin(Math.PI * Math.min(1, u)) * 0.5;
        size[i] = base[i] * (1 + u * 3);
      }
      geo.attributes.position.needsUpdate = geo.attributes.aAlpha.needsUpdate = geo.attributes.aSize.needsUpdate = true;
    },
  };
}

export function createWorld(renderer, scene, aircraft) {
  const existing = new Set(scene.children);
  const GROUND_R = 630000;
  const env = createSkyAndLights(renderer, scene, {
    elevation: 38, azimuth: 150, turbidity: 3.2, rayleigh: 1.25, mie: 0.004, mieG: 0.85,
    envIntensity: 0.7, hemiSky: 0xc4dcff, hemiGround: 0x4a5a3a, hemiIntensity: 0.5, sunIntensity: 3.3,
    shadowSize: 34, shadowMap: 4096, groundRadius: GROUND_R, earthColor: 0x2b5a86,
  });
  scene.fog = new THREE.FogExp2(0xaec3d2, 0.00004);

  const ocean = createOcean(scene);
  // a fine mesh stops slivers of sea flickering through the land when it is stretched (see the Concorde world)
  ocean.mesh.geometry.dispose();
  ocean.mesh.geometry = new THREE.RingGeometry(1, 45000, 192, 64).rotateX(-Math.PI / 2); // a disc, so its edge is round
  const site = buildSite(scene);
  const clouds = buildClouds(scene);
  const puffs = createPuffs(scene);
  const scenery = scene.children.filter((o) => !existing.has(o) && !o.isLight);
  const fog = scene.fog;

  const tmp = new THREE.Vector3(), vel = new THREE.Vector3();
  let smokeAcc = 0, noseSmokeAcc = 0, seaSpan = 1;
  // after the sky has set the fog for the camera's height, thicken it so the sea's edge (wherever it is)
  // is hazed into the colour of the Earth beyond it
  const sky = {
    ...env,
    update(camera) {
      env.update(camera);
      const H = camera.position.y;
      if (scene.fog && H > 8000) {
        const edge = 1.75 / Math.hypot(H, 45000 * seaSpan);
        scene.fog.density += Math.max(0, edge - scene.fog.density) * smooth(8000, 13000, H);
      }
    },
  };

  return {
    sunDir: env.sunDir, sky, site,
    update(cg, st, dt, time) {
      env.follow(cg, 400);
      ocean.update(cg, time);
      ocean.mesh.position.y = -1.5; // keep the sea clearly below the land and runway
      // The sea grows with height, up to 1,260 km across, but its round edge stays just below the true (dipped)
      // horizon, so the flat sea never shows above the curved Earth's limb that the sky draws.
      // The land patch is only drawn below 30 km.
      const H = Math.max(cg.y, 1), edgeAngle = 1.03 * Math.acos(EARTH_RADIUS / (EARTH_RADIUS + H));
      seaSpan = Math.max(1, Math.min(14, cg.y / 1300, H / Math.tan(edgeAngle) / 45000));
      ocean.mesh.scale.set(seaSpan, 1, seaSpan);
      site.group.visible = cg.y < 30000;
      clouds.visible = cg.y < 40000;

      // tyre smoke as the main gear and then the nose gear touch down
      if (dt > 0 && st.ttd > 0 && st.ttd < 0.6) {
        smokeAcc += 220 * dt * (1 - smooth(0.25, 0.6, st.ttd));
        while (smokeAcc >= 1) {
          smokeAcc -= 1;
          const s = Math.random() < 0.5 ? 1 : -1;
          tmp.set(st.pos.x + MAIN.x - 0.4 + Math.random() * 0.8, 0.4, MAIN.z * s + (Math.random() - 0.5) * 0.8);
          vel.set(-3 + Math.random() * 2, 0.5 + Math.random(), (Math.random() - 0.5) * 2);
          puffs.emit(tmp, vel, 1.6 + Math.random(), 1.4 + Math.random());
        }
      }
      if (dt > 0 && st.ttd > 7.3 && st.ttd < 7.9) {
        noseSmokeAcc += 90 * dt;
        while (noseSmokeAcc >= 1) {
          noseSmokeAcc -= 1;
          tmp.set(st.pos.x + NOSE.x, 0.3, (Math.random() - 0.5) * 0.6);
          vel.set(-2 + Math.random(), 0.4 + Math.random() * 0.6, (Math.random() - 0.5) * 1.5);
          puffs.emit(tmp, vel, 1.2 + Math.random(), 1.0 + Math.random() * 0.6);
        }
      }
      puffs.update(dt);
    },
    resize() { puffs.material.uniforms.uScale.value = window.innerHeight; },
    setVisible(v) { for (const o of scenery) o.visible = v; scene.fog = v ? fog : null; },
  };
}

