import * as THREE from 'three';
import { smooth } from '../../core/math.js';
import { canvasTex } from '../../core/geometry.js';
import { createSkyAndLights } from '../../core/environment.js';
import { RUNWAY } from './timeline.js';

// High desert around an inland spaceport: a long concrete runway, a low terminal and hangar,
// scrubland that reaches to the horizon in every direction, and mountain ranges to east and west.

function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x, y) { let s = 0, a = 0.5; for (let i = 0; i < 5; i++) { s += a * vnoise(x, y); x *= 2.03; y *= 2.03; a *= 0.5; } return s; }

/* ---------------------------------------------------------------- ground */

// Desert floor drawn from world position, so the mesh can follow the camera without the pattern moving.
function desertMaterial(rock = false) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.97, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;
        float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
          return mix(mix(h12(i), h12(i+vec2(1,0)), u.x), mix(h12(i+vec2(0,1)), h12(i+vec2(1,1)), u.x), u.y); }
        float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * vn(p); p *= 2.03; a *= .5; } return s; }`)
      .replace('#include <map_fragment>', `
        {
          vec2 p = vWPos.xz;
          float pw = length(fwidth(p));
          // broad changes of soil: pale sand, ochre, darker basalt and scrub
          float big = fbm(p * 0.00004 + 3.1), mid = fbm(p * 0.0004), fine = fbm(p * 0.02);
          vec3 sand = vec3(0.70, 0.60, 0.45), ochre = vec3(0.62, 0.47, 0.32), scrub = vec3(0.45, 0.43, 0.32), dark = vec3(0.33, 0.30, 0.26);
          vec3 c = mix(sand, ochre, smoothstep(0.35, 0.65, big));
          c = mix(c, scrub, 0.55 * smoothstep(0.45, 0.7, mid));
          c = mix(c, dark, 0.7 * smoothstep(0.66, 0.78, fbm(p * 0.00012 + 9.0)));
          ${rock ? 'c = mix(c, vec3(0.42, 0.36, 0.3), 0.6); c *= 0.75 + 0.5 * fbm(p * 0.002);' : ''}
          // dry washes: thin pale channels
          float w = abs(fbm(p * 0.0006 + 5.0) - 0.5);
          c = mix(c, vec3(0.78, 0.71, 0.58), (1.0 - smoothstep(0.0, 0.012 + pw * 0.00002, w)) * 0.6);
          // scattered creosote bushes, faded out where they would shimmer
          float bush = step(0.82, h12(floor(p / 6.0))) * smoothstep(0.35, 0.0, length(fract(p / 6.0) - 0.5));
          c = mix(c, vec3(0.24, 0.26, 0.17), bush * 0.8 * clamp(1.0 - pw * 0.35, 0.0, 1.0));
          c *= 0.86 + 0.28 * mix(fine, 0.5, clamp(pw * 0.1, 0.0, 1.0));
          diffuseColor.rgb *= pow(c, vec3(2.2));
        }`);
  };
  return mat;
}

function buildMountains(scene) {
  // two ranges, east and west of the spaceport, as a broken ring
  const g = new THREE.RingGeometry(16000, 70000, 260, 30).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x);
    const ridge = Math.max(Math.abs(Math.cos(a)) ** 3, 0.18);                  // higher to east and west
    const k = smooth(16000, 26000, r) * (1 - smooth(52000, 70000, r));
    const n = fbm(x * 0.00012 + 3, z * 0.00012);
    p.setY(i, k * ridge * (300 + 2200 * Math.pow(n, 2.2)) - 5);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, desertMaterial(true)); m.receiveShadow = true; scene.add(m);
  return m;
}

/* -------------------------------------------------------------- spaceport */

function concrete(g, S, base = 160) {
  g.fillStyle = `rgb(${base},${base - 2},${base - 8})`; g.fillRect(0, 0, S, S);
  const img = g.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 16; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = 10 + Math.random() * 60;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(40,38,34,0.12)'); grd.addColorStop(1, 'rgba(40,38,34,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}

function buildSpaceport(scene) {
  const group = new THREE.Group(); scene.add(group);
  const L = RUNWAY.x1 - RUNWAY.x0, W = RUNWAY.width, cx = (RUNWAY.x0 + RUNWAY.x1) / 2;
  const flat = (w, l, mat, x, z, y) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), mat);
    m.position.set(x, y, z); m.receiveShadow = true; group.add(m); return m;
  };
  const slabs = (rx, ry) => canvasTex(512, (g, S) => {
    concrete(g, S);
    g.strokeStyle = 'rgba(70,68,62,0.45)'; g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * S / 4, 0); g.lineTo(i * S / 4, S); g.stroke(); g.beginPath(); g.moveTo(0, i * S / 4); g.lineTo(S, i * S / 4); g.stroke(); }
  }, [rx, ry]);
  const deco = (extra = {}) => ({ roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...extra });
  // graded shoulder, runway, taxiway and apron
  flat(L + 400, W + 120, new THREE.MeshStandardMaterial({ color: 0xb59d7c, ...deco({ polygonOffsetFactor: -1, polygonOffsetUnits: -1 }) }), cx, RUNWAY.z, 0.02);
  flat(L, W, new THREE.MeshStandardMaterial({ map: slabs(L / 30, 2), ...deco() }), cx, RUNWAY.z, 0.04);
  flat(L - 300, 23, new THREE.MeshStandardMaterial({ map: slabs((L - 300) / 23, 1), ...deco() }), cx, RUNWAY.z - 190, 0.04);
  for (const x of [RUNWAY.x0 + 160, 0, RUNWAY.x1 - 160]) flat(23, 160, new THREE.MeshStandardMaterial({ map: slabs(1, 7), ...deco() }), x, RUNWAY.z - 110, 0.035);
  flat(420, 200, new THREE.MeshStandardMaterial({ map: slabs(10, 5), ...deco() }), 0, RUNWAY.z - 360, 0.04);

  // runway markings: centreline dashes, edge lines, threshold bars, touchdown zones and numbers
  const paint = new THREE.MeshBasicMaterial({ color: 0xd9d8d2, ...deco({ polygonOffsetFactor: -4, polygonOffsetUnits: -4 }) });
  const bars = [];
  const rect = (x, z, w, l) => bars.push(new THREE.PlaneGeometry(l, w).rotateX(-Math.PI / 2).translate(x, 0, z));
  for (let x = RUNWAY.x0 + 140; x < RUNWAY.x1 - 140; x += 60) rect(x + 18, RUNWAY.z, 0.9, 36);
  for (const s of [1, -1]) rect(cx, RUNWAY.z + s * (W / 2 - 1.5), 0.9, L - 20);
  for (const [x0, dir] of [[RUNWAY.x0 + 6, 1], [RUNWAY.x1 - 6, -1]]) {
    for (let i = 0; i < 8; i++) for (const s of [1, -1]) rect(x0 + dir * 25, RUNWAY.z + s * (3 + i * 3.6), 1.8, 45);
    for (const d of [300, 450, 600]) for (const s of [1, -1]) for (const k of [0, 1]) rect(x0 + dir * (d + 11), RUNWAY.z + s * (8 + k * 3), 1.8, 22);
    for (const s of [1, -1]) rect(x0 + dir * 420, RUNWAY.z + s * 10, 8, 45);
  }
  const marks = new THREE.Mesh(mergeGeos(bars), paint); marks.position.y = 0.06; group.add(marks);
  const numTex = (txt) => canvasTex(256, (g, S) => { g.fillStyle = '#d9d8d2'; g.font = 'bold 200px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, S / 2, S / 2 + 10); });
  for (const [x, txt, rot] of [[RUNWAY.x0 + 100, '09', -Math.PI / 2], [RUNWAY.x1 - 100, '27', Math.PI / 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: numTex(txt), transparent: true, ...deco({ polygonOffsetFactor: -4, polygonOffsetUnits: -4 }) }));
    m.rotation.y = rot; m.position.set(x, 0.065, RUNWAY.z); group.add(m);
  }

  // terminal: a long, low building with a curved roof and a glass front facing the runway
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xb79a78, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9a8f84, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x1b2a33, roughness: 0.06, metalness: 0.4, clearcoat: 1 });
  const term = new THREE.Group(); term.position.set(0, 0, RUNWAY.z - 540); group.add(term);
  const shape = new THREE.Shape();
  shape.moveTo(-60, 0); shape.lineTo(60, 0); shape.lineTo(60, 9); shape.bezierCurveTo(30, 18, -20, 22, -60, 13); shape.closePath();
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 110, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-55, 0, 0), wallMat);
  body.castShadow = body.receiveShadow = true; term.add(body);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(100, 11), glassMat); glass.position.set(0, 6, 60.1); term.add(glass);
  const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-64, 12.6), new THREE.Vector2(-20, 22.6), new THREE.Vector2(30, 18.6), new THREE.Vector2(64, 9.2), new THREE.Vector2(64, 8.6), new THREE.Vector2(30, 18), new THREE.Vector2(-20, 22), new THREE.Vector2(-64, 12)]), { depth: 116, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-58, 0, 0), roofMat);
  roof.castShadow = true; term.add(roof);
  // hangars and support buildings
  const hangarMat = new THREE.MeshStandardMaterial({ color: 0xcfc6ba, roughness: 0.75, metalness: 0.2 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x5d6064, roughness: 0.5, metalness: 0.5 });
  for (const [x, z, w, d, h] of [[260, -520, 80, 60, 18], [380, -520, 60, 50, 14], [-250, -500, 50, 40, 10], [-330, -510, 30, 30, 8]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hangarMat); b.position.set(x, h / 2, RUNWAY.z + z); b.castShadow = b.receiveShadow = true; group.add(b);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, h * 0.75), doorMat); door.position.set(x, h * 0.375, RUNWAY.z + z + d / 2 + 0.05); group.add(door);
  }
  // fuel farm
  const tankMat = new THREE.MeshStandardMaterial({ color: 0xe8e8e4, roughness: 0.4, metalness: 0.3 });
  for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 9, 24), tankMat); t.position.set(-450 - i * 14, 4.5, RUNWAY.z - 430); t.castShadow = true; group.add(t); }
  // windsock
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6, 8), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
  pole.position.set(RUNWAY.x0 + 400, 3, RUNWAY.z + 70); group.add(pole);
  const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.25, 3, 16, 1, true).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xff6a1a, side: THREE.DoubleSide }));
  sock.position.set(RUNWAY.x0 + 401.6, 5.8, RUNWAY.z + 70.4); sock.rotation.y = 0.5; group.add(sock);
  return group;
}

function mergeGeos(geos) {
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), idx = []; let o = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, o * 3);
    for (const i of g.index.array) idx.push(i + o);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setIndex(idx);
  return out;
}

/* ------------------------------------------------------------- particles */

function puffTexture() {
  return canvasTex(64, (g, S) => {
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.4)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
  });
}

// Soft particles in world space for the rocket's smoke trail and tyre smoke.
function createPuffs(scene, N) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), alpha = new Float32Array(N), size = new Float32Array(N), col = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3), life = new Float32Array(N).fill(1), maxLife = new Float32Array(N).fill(1), base = new Float32Array(N), grow = new Float32Array(N), peak = new Float32Array(N);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTex: { value: puffTexture() }, uScale: { value: window.innerHeight } },
    vertexShader: `attribute float aAlpha; attribute float aSize; attribute vec3 aColor; uniform float uScale; varying float vA; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = min(aSize * uScale * 0.6 / -mv.z, 512.0); vA = aAlpha; vC = aColor; }`,
    fragmentShader: `uniform sampler2D uTex; varying float vA; varying vec3 vC;
      void main(){ float a = texture2D(uTex, gl_PointCoord).a; gl_FragColor = vec4(vC, a * vA); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  let cursor = 0;
  return {
    material: mat, points: pts,
    emit(p, v, lifeS, sz, growK, c, a) {
      const i = cursor; cursor = (cursor + 1) % N;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      vel[i * 3] = v.x; vel[i * 3 + 1] = v.y; vel[i * 3 + 2] = v.z;
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      life[i] = 0; maxLife[i] = lifeS; base[i] = sz; grow[i] = growK; peak[i] = a;
    },
    clear() { life.fill(1); maxLife.fill(1); alpha.fill(0); geo.attributes.aAlpha.needsUpdate = true; },
    update(dt) {
      if (dt <= 0) return;
      const drag = Math.exp(-1.2 * dt);
      for (let i = 0; i < N; i++) {
        if (life[i] >= maxLife[i]) { alpha[i] = 0; continue; }
        life[i] += dt;
        vel[i * 3] *= drag; vel[i * 3 + 1] *= drag; vel[i * 3 + 2] *= drag;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const u = life[i] / maxLife[i];
        alpha[i] = Math.min(1, u * 12) * (1 - u) * peak[i];
        size[i] = base[i] * (1 + u * grow[i]);
      }
      geo.attributes.position.needsUpdate = geo.attributes.aAlpha.needsUpdate = geo.attributes.aSize.needsUpdate = geo.attributes.aColor.needsUpdate = true;
    },
  };
}

/* ---------------------------------------------------------------- public */

export function createWorld(renderer, scene, aircraft) {
  const existing = new Set(scene.children);
  const env = createSkyAndLights(renderer, scene, {
    elevation: 38, azimuth: 200, turbidity: 2.2, rayleigh: 1.2, mie: 0.003, mieG: 0.85,
    envIntensity: 0.65, hemiSky: 0xcfe0f5, hemiGround: 0x8a7458, hemiIntensity: 0.55, sunIntensity: 3.4,
    shadowSize: 28, shadowMap: 4096, groundRadius: 30000, earthColor: 0x6e5c44, earthGain: 2.0,
  });
  scene.fog = new THREE.FogExp2(0xbac9d6, 0.000045);

  const gmat = desertMaterial();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), gmat);
  ground.receiveShadow = true; scene.add(ground);
  buildMountains(scene);
  buildSpaceport(scene);
  const smoke = createPuffs(scene, 5000);
  const scenery = scene.children.filter((o) => !existing.has(o) && !o.isLight);
  const fog = scene.fog;

  const nozzle = new THREE.Vector3(), lastNoz = new THREE.Vector3(), tmp = new THREE.Vector3(), vel = new THREE.Vector3();
  const wheels = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let hasLast = false, smokeAcc = 0;

  return {
    sunDir: env.sunDir, sky: env,
    update(cg, st, dt, time) {
      env.follow(cg, 400);
      // the desert floor follows the camera's patch of the world
      ground.position.set(Math.round(cg.x / 100) * 100, 0, Math.round(cg.z / 100) * 100);

      // smoke trail from the hybrid motor: puffs laid along the nozzle's path this frame
      aircraft.ss2.nozzleWorld(nozzle);
      const step = nozzle.distanceTo(lastNoz);
      if (st.motor > 0.05 && dt > 0 && hasLast && step < 2000) {
        const thin = smooth(20000, 60000, st.altMSL);
        const spacing = 4 + 8 * thin, n = Math.min(400, Math.floor(step / spacing));
        for (let i = 0; i < n; i++) {
          tmp.lerpVectors(lastNoz, nozzle, (i + Math.random()) / n);
          vel.set((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
          const shade = 0.42 + 0.12 * Math.random();
          smoke.emit(tmp, vel, 20 + 15 * Math.random(), 5 + 4 * thin, 8 + 14 * thin, [shade, shade * 0.95, shade * 0.88], st.motor * (0.65 - 0.35 * thin));
        }
      }
      // tyre and skid smoke at touchdown
      if (st.ttd > 0 && st.ttd < 1.2 && dt > 0) {
        smokeAcc += 200 * dt * (1 - smooth(0.4, 1.2, st.ttd));
        aircraft.ss2.wheelsWorld(wheels);
        while (smokeAcc >= 1) {
          smokeAcc -= 1;
          const w = wheels[st.ttd > 0.6 && Math.random() < 0.4 ? 2 : Math.random() < 0.5 ? 0 : 1];
          tmp.copy(w).setY(0.3);
          vel.set(st.v * 0.3 + (Math.random() - 0.5) * 3, 0.5 + Math.random(), (Math.random() - 0.5) * 2);
          smoke.emit(tmp, vel, 1.6 + Math.random(), 1.0 + Math.random(), 2.4, [0.6, 0.57, 0.52], 0.5);
        }
      }
      if (dt === 0 && step > 2000) smoke.clear(); // a seek far from the trail
      lastNoz.copy(nozzle); hasLast = true;
      smoke.update(dt);
    },
    resize() { smoke.material.uniforms.uScale.value = window.innerHeight; },
    setVisible(v) { for (const o of scenery) o.visible = v; scene.fog = v ? fog : null; },
  };
}
