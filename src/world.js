import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { glowTexture } from './osprey.js';

const DEG = Math.PI / 180;

function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x, y) { let s = 0, a = 0.5; for (let i = 0; i < 5; i++) { s += a * vnoise(x, y); x *= 2.03; y *= 2.03; a *= 0.5; } return s; }

function canvasTex(size, draw, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

function concrete(g, S, base = 150) {
  g.fillStyle = `rgb(${base},${base},${base - 4})`; g.fillRect(0, 0, S, S);
  const img = g.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 18; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = 10 + Math.random() * 60;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(40,40,35,0.12)'); grd.addColorStop(1, 'rgba(40,40,35,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}

/* ------------------------------------------------------------- terrain */

function groundMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 });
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
          vec2 q = mat2(0.951, 0.309, -0.309, 0.951) * p;
          vec2 fs = vec2(210.0, 140.0);
          vec2 qq = q + vec2(fbm(p * 0.002), fbm(p * 0.002 + 7.3)) * 90.0;
          vec2 cell = floor(qq / fs), f = fract(qq / fs);
          float h = h12(cell);
          vec3 c;
          if (h < 0.30) c = vec3(0.26, 0.36, 0.15);
          else if (h < 0.50) c = vec3(0.36, 0.43, 0.18);
          else if (h < 0.66) c = vec3(0.62, 0.55, 0.32);
          else if (h < 0.80) c = vec3(0.42, 0.33, 0.23);
          else c = vec3(0.30, 0.38, 0.20);
          float rowsAA = clamp(1.0 - pw * 0.7, 0.0, 1.0);
          float rows = sin((h12(cell + 3.1) > 0.5 ? qq.x : qq.y) * 1.7);
          if (h >= 0.5) c *= 1.0 + 0.12 * rows * rowsAA;
          c *= 0.8 + 0.42 * fbm(p * 0.008);
          c *= mix(1.0, 0.84 + 0.32 * fbm(p * 0.18), clamp(1.0 - pw * 0.25, 0.0, 1.0));
          vec2 e = min(f, 1.0 - f) * fs;
          float hedge = 1.0 - smoothstep(1.5, 3.5 + pw, min(e.x, e.y));
          c = mix(c, vec3(0.12, 0.17, 0.08), hedge * 0.85);
          float base = 1.0 - smoothstep(260.0, 420.0, length(p - vec2(10.0, 70.0)));
          c = mix(c, vec3(0.30, 0.40, 0.18) * (0.9 + 0.2 * fbm(p * 0.3)), base);
          diffuseColor.rgb *= pow(c, vec3(2.2));
        }`);
  };
  return mat;
}

/* ---------------------------------------------------------------- base */

function buildBase(scene) {
  const group = new THREE.Group(); scene.add(group);
  const decal = (geo, tex, y, extra = {}) => {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...extra }));
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; group.add(m); return m;
  };
  const slabs = (rep) => canvasTex(512, (g, S) => {
    concrete(g, S);
    g.strokeStyle = 'rgba(60,60,58,0.55)'; g.lineWidth = 2;
    for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * S / 8, 0); g.lineTo(i * S / 8, S); g.stroke(); g.beginPath(); g.moveTo(0, i * S / 8); g.lineTo(S, i * S / 8); g.stroke(); }
  }, rep);

  const apron = decal(new THREE.PlaneGeometry(220, 120), slabs([5.5, 3]), 0.02); apron.position.set(15, 0.02, 92);
  const link = decal(new THREE.PlaneGeometry(18, 30), slabs([0.45, 0.75]), 0.025); link.position.set(0, 0.025, 25);
  // yellow taxi line
  const line = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 52), new THREE.MeshBasicMaterial({ color: 0xd8b13a, polygonOffset: true, polygonOffsetFactor: -4 }));
  line.rotation.x = -Math.PI / 2; line.position.set(0, 0.03, 44); group.add(line);

  const padTex = canvasTex(1024, (g, S) => {
    concrete(g, S, 128);
    g.translate(S / 2, S / 2);
    g.strokeStyle = 'rgba(240,240,235,0.95)'; g.lineWidth = 14; g.beginPath(); g.arc(0, 0, S * 0.47, 0, 2 * Math.PI); g.stroke();
    g.strokeStyle = 'rgba(232,186,52,0.95)'; g.lineWidth = 22; g.beginPath(); g.arc(0, 0, S * 0.3, 0, 2 * Math.PI); g.stroke();
    g.fillStyle = 'rgba(240,240,235,0.95)';
    const u = S * 0.05;
    g.fillRect(-3 * u, -4 * u, 1.5 * u, 8 * u); g.fillRect(1.5 * u, -4 * u, 1.5 * u, 8 * u); g.fillRect(-1.5 * u, -0.7 * u, 3 * u, 1.4 * u);
  });
  decal(new THREE.CircleGeometry(22, 64), padTex, 0.04);

  // pad edge lights
  const gl = glowTexture();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: gl, color: new THREE.Color(3, 2.2, 0.6), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    s.position.set(Math.cos(a) * 22.5, 0.25, Math.sin(a) * 22.5); s.scale.setScalar(0.7); group.add(s);
  }

  // hangars
  const corr = canvasTex(256, (g, S) => {
    g.fillStyle = '#9ea39c'; g.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 8) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x, 0, 3, S); }
  }, [16, 4]);
  const hangarMat = new THREE.MeshStandardMaterial({ map: corr, roughness: 0.7, metalness: 0.35, side: THREE.DoubleSide });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8d918a, roughness: 0.85 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x3a4045, roughness: 0.6, metalness: 0.4 });
  for (const x of [-55, 0, 55]) {
    const r = 14, len = 36;
    const h = new THREE.Group(); h.position.set(x, 0, 152 + len / 2);
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 32, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), hangarMat);
    shell.castShadow = shell.receiveShadow = true; h.add(shell);
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.CircleGeometry(r, 32, 0, Math.PI), wallMat); w.position.z = s * len / 2; w.receiveShadow = true; h.add(w);
    }
    const door = new THREE.Mesh(new THREE.PlaneGeometry(r * 1.4, r * 0.7), doorMat); door.position.set(0, r * 0.35, -len / 2 - 0.05); door.rotation.y = Math.PI; h.add(door);
    group.add(h);
  }
  // control tower
  const tower = new THREE.Group(); tower.position.set(140, 0, 60);
  const shaftM = new THREE.Mesh(new THREE.BoxGeometry(6, 16, 6), wallMat); shaftM.position.y = 8; shaftM.castShadow = true;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(9, 3.4, 9), new THREE.MeshPhysicalMaterial({ color: 0x1a2a33, roughness: 0.05, metalness: 0.3, clearcoat: 1 })); cab.position.y = 17.7;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(10, 0.6, 10), doorMat); roof.position.y = 19.7;
  tower.add(shaftM, cab, roof); group.add(tower);
  // vehicles
  const vehMat = [0x4f5a3c, 0xc9b23a, 0x5a5f63].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
  [[60, 70, 0.3, 0], [70, 72, 0.25, 1], [-50, 110, 1.2, 2], [90, 120, -0.5, 0]].forEach(([x, z, r, m]) => {
    const v = new THREE.Group(); v.position.set(x, 0, z); v.rotation.y = r;
    const b = new THREE.Mesh(new THREE.BoxGeometry(7, 2.4, 2.5), vehMat[m]); b.position.y = 1.6; b.castShadow = true;
    const c = new THREE.Mesh(new THREE.BoxGeometry(2, 2.6, 2.5), vehMat[2]); c.position.set(4.3, 1.7, 0);
    v.add(b, c); group.add(v);
  });
  // windsock
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6, 8), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
  pole.position.set(-45, 3, 18); group.add(pole);
  const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.25, 3, 16, 1, true).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xff6a1a, side: THREE.DoubleSide }));
  sock.position.set(-43.4, 5.8, 18.6); sock.rotation.y = -0.4; group.add(sock);
  return group;
}

/* --------------------------------------------------------------- scenery */

function buildTrees(scene) {
  const rand = rng(7);
  const items = [];
  for (let c = 0; c < 90; c++) {
    let cx, cz;
    do { cx = (rand() - 0.5) * 11000; cz = (rand() - 0.5) * 11000; } while (Math.hypot(cx - 10, cz - 70) < 600);
    const n = 30 + Math.floor(rand() * 110), sig = 50 + rand() * 120;
    for (let i = 0; i < n; i++) {
      const r = sig * Math.sqrt(-2 * Math.log(rand() + 1e-6)), a = rand() * Math.PI * 2;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (Math.hypot(x - 10, z - 70) < 450) continue;
      items.push([x, z, 0.7 + rand() * 0.6, rand() < 0.4, rand()]);
    }
  }
  for (let i = 0; i < 900; i++) { // scattered singles near the base for scale
    const a = rand() * Math.PI * 2, r = 470 + rand() * 900;
    items.push([10 + Math.cos(a) * r, 70 + Math.sin(a) * r, 0.7 + rand() * 0.6, rand() < 0.3, rand()]);
  }
  const conifer = items.filter((t) => t[3]), broad = items.filter((t) => !t[3]);
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 3, 6).translate(0, 1.5, 0);
  const coneGeo = new THREE.ConeGeometry(3, 11, 7).translate(0, 8, 0);
  const blobGeo = new THREE.IcosahedronGeometry(4.2, 1).scale(1, 0.85, 1).translate(0, 7, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true, envMapIntensity: 0.4 });
  const make = (geo, mat, list, tint) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
    list.forEach(([x, z, k, , r], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r * 6.28);
      m.compose(p.set(x, 0, z), q, s.set(k, k * (0.85 + r * 0.4), k));
      im.setMatrixAt(i, m);
      if (tint) im.setColorAt(i, col.setRGB(tint[0] * (0.7 + 0.6 * r), tint[1] * (0.75 + 0.5 * r), tint[2], THREE.LinearSRGBColorSpace));
    });
    im.receiveShadow = true;
    scene.add(im);
  };
  make(trunkGeo, trunkMat, items);
  make(coneGeo, leafMat, conifer, [0.018, 0.045, 0.02]);
  make(blobGeo, leafMat, broad, [0.04, 0.07, 0.02]);
}

function buildHills(mat, scene) {
  const g = new THREE.RingGeometry(5600, 12000, 180, 14).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
    const k = THREE.MathUtils.smoothstep(r, 5600, 8200);
    p.setY(i, k * (120 + 820 * Math.pow(fbm(x * 0.0005 + 3, z * 0.0005), 1.6)) - 1);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m);
}

function buildClouds(scene) {
  const tex = canvasTex(256, (g, S) => {
    for (let i = 0; i < 16; i++) {
      const x = S * (0.25 + Math.random() * 0.5), y = S * (0.35 + Math.random() * 0.3), r = S * (0.12 + Math.random() * 0.16);
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, S, S);
    }
  });
  const rand = rng(21);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: true, opacity: 0.9 });
  for (let c = 0; c < 46; c++) {
    const cx = (rand() - 0.5) * 14000, cz = (rand() - 0.5) * 14000, cy = 480 + rand() * 450;
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Sprite(mat);
      const w = 260 + rand() * 320;
      s.scale.set(w, w * 0.55, 1);
      s.position.set(cx + (rand() - 0.5) * 380, cy + (rand() - 0.5) * 60, cz + (rand() - 0.5) * 260);
      scene.add(s);
    }
  }
}

/* ------------------------------------------------------------------ dust */

function createDust(scene) {
  const N = 2400;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), alpha = new Float32Array(N), size = new Float32Array(N);
  const vel = new Float32Array(N * 3), life = new Float32Array(N).fill(1), maxLife = new Float32Array(N).fill(1), base = new Float32Array(N);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const tex = canvasTex(64, (g, S) => {
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.4)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
  });
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTex: { value: tex }, uScale: { value: window.innerHeight } },
    vertexShader: `attribute float aAlpha; attribute float aSize; uniform float uScale; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale * 0.6 / -mv.z; vA = aAlpha; }`,
    fragmentShader: `uniform sampler2D uTex; varying float vA;
      void main(){ float a = texture2D(uTex, gl_PointCoord).a; gl_FragColor = vec4(0.66, 0.6, 0.5, a * vA); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  let cursor = 0, acc = 0;

  return {
    material: mat,
    update(dt, sources, intensity) {
      acc += intensity * 1300 * dt;
      while (acc >= 1) {
        acc -= 1;
        const i = cursor; cursor = (cursor + 1) % N;
        const src = sources[i % sources.length];
        const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * 4;
        pos[i * 3] = src.x + Math.cos(a) * r; pos[i * 3 + 1] = 0.3 + Math.random() * 0.5; pos[i * 3 + 2] = src.z + Math.sin(a) * r;
        const sp = 9 + Math.random() * 16;
        vel[i * 3] = Math.cos(a) * sp; vel[i * 3 + 1] = 0.4 + Math.random() * 2.5; vel[i * 3 + 2] = Math.sin(a) * sp;
        life[i] = 0; maxLife[i] = 1.6 + Math.random() * 1.8; base[i] = 3 + Math.random() * 4;
      }
      if (dt <= 0) return;
      const drag = Math.exp(-0.9 * dt);
      for (let i = 0; i < N; i++) {
        if (life[i] >= maxLife[i]) { alpha[i] = 0; continue; }
        life[i] += dt;
        vel[i * 3] *= drag; vel[i * 3 + 2] *= drag; vel[i * 3 + 1] += (0.6 - vel[i * 3 + 1]) * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const u = life[i] / maxLife[i];
        alpha[i] = Math.sin(Math.PI * Math.min(1, u)) * 0.38;
        size[i] = base[i] * (1 + u * 2.2);
      }
      geo.attributes.position.needsUpdate = geo.attributes.aAlpha.needsUpdate = geo.attributes.aSize.needsUpdate = true;
    },
  };
}

/* ---------------------------------------------------------------- public */

export function createWorld(renderer, scene) {
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, (90 - 30) * DEG, 135 * DEG);
  const existing = new Set(scene.children);

  const makeSky = (scale) => {
    const s = new Sky(); s.scale.setScalar(scale);
    const u = s.material.uniforms;
    u.turbidity.value = 3.5; u.rayleigh.value = 1.1; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.85;
    u.sunPosition.value.copy(sunDir);
    return s;
  };
  scene.add(makeSky(40000));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(makeSky(1000));
  scene.environment = pmrem.fromScene(envScene, 0, 0.1, 3000).texture;
  scene.environmentIntensity = 0.6;
  scene.fog = new THREE.FogExp2(0xb4c6d6, 0.000105);

  const hemi = new THREE.HemisphereLight(0xc4dcff, 0x56603e, 0.55); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0dc, 3.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 600 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const gmat = groundMaterial();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(13000, 13000).rotateX(-Math.PI / 2), gmat);
  ground.receiveShadow = true; scene.add(ground);
  buildHills(gmat, scene);
  buildBase(scene);
  buildTrees(scene);
  buildClouds(scene);
  const dust = createDust(scene);
  const scenery = scene.children.filter((o) => !existing.has(o) && !o.isLight);
  const fog = scene.fog;

  return {
    sunDir, dust,
    update(cg) {
      sun.target.position.copy(cg);
      sun.position.copy(cg).addScaledVector(sunDir, 300);
    },
    resize() { dust.material.uniforms.uScale.value = window.innerHeight; },
    setVisible(v) { for (const o of scenery) o.visible = v; scene.fog = v ? fog : null; },
  };
}
