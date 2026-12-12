import * as THREE from 'three';
import { rng } from './math.js';
import { canvasTex, glowTexture } from './geometry.js';

// A generic coastal airport, shared by flight models that need a runway: one long runway along +X
// from the threshold at x = 0, a parallel taxiway to the north (-Z) with link taxiways, an apron with
// stands, a terminal and a control tower, all on a patch of land that ends at an irregular coast.
// Timelines import AIRPORT for the layout; worlds call createAirport() for the scenery.
// Axes: +X along the runway, +Y up, +Z to the right of an aircraft taking off. Units: metres.

export const AIRPORT = {
  runway: { x0: 0, x1: 3600, width: 60 },
  taxiway: { z: -180, width: 23, x0: -80, x1: 3680 },
  links: [20, 2000, 3600],                        // link taxiways (x of their centrelines)
  apron: { x0: 480, x1: 1560, z0: -215, z1: -440 },
  stands: [580, 700, 820, 1000, 1150, 1300, 1450], // stand centres along the apron, nose-in at z = -300
  standZ: -300,
  terminal: { x0: 460, x1: 1580, z: -470, depth: 46 },
  land: { x0: -9000, x1: 11000, z0: -16000, z1: 16000 },  // rough extent; the coast is irregular
};

/* --------------------------------------------------------------- textures */

function noisy(g, S, base, amt = 16) {
  g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; g.fillRect(0, 0, S, S);
  const img = g.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = 8 + Math.random() * 50;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(20,20,20,0.10)'); grd.addColorStop(1, 'rgba(20,20,20,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}

const asphaltTex = (rep) => canvasTex(512, (g, S) => noisy(g, S, [78, 80, 82], 22), rep);
const concreteTex = (rep) => canvasTex(512, (g, S) => {
  noisy(g, S, [158, 158, 152], 18);
  g.strokeStyle = 'rgba(70,70,66,0.5)'; g.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    g.beginPath(); g.moveTo(i * S / 8, 0); g.lineTo(i * S / 8, S); g.stroke();
    g.beginPath(); g.moveTo(0, i * S / 8); g.lineTo(S, i * S / 8); g.stroke();
  }
}, rep);

/* ----------------------------------------------------------------- land */

// Fields, hedges and a sandy shore; fragments beyond the noisy coastline are discarded so the sea shows.
function landMaterial(L) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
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
          // signed distance inside the land rectangle, roughened into a coastline
          vec2 lo = vec2(${L.x0.toFixed(1)}, ${L.z0.toFixed(1)}), hi = vec2(${L.x1.toFixed(1)}, ${L.z1.toFixed(1)});
          vec2 dd = min(p - lo, hi - p);
          float inside = min(dd.x, dd.y) + (fbm(p * 0.00045) - 0.5) * 5200.0 + (fbm(p * 0.004) - 0.5) * 500.0;
          if (inside < 0.0) discard;
          vec2 q = mat2(0.951, 0.309, -0.309, 0.951) * p;
          vec2 fs = vec2(230.0, 150.0);
          vec2 qq = q + vec2(fbm(p * 0.002), fbm(p * 0.002 + 7.3)) * 90.0;
          vec2 cell = floor(qq / fs), f = fract(qq / fs);
          float h = h12(cell);
          vec3 c;
          if (h < 0.34) c = vec3(0.27, 0.37, 0.16);
          else if (h < 0.55) c = vec3(0.35, 0.42, 0.19);
          else if (h < 0.70) c = vec3(0.58, 0.53, 0.32);
          else if (h < 0.82) c = vec3(0.40, 0.33, 0.24);
          else c = vec3(0.30, 0.39, 0.21);
          c *= 0.82 + 0.38 * fbm(p * 0.008);
          c *= mix(1.0, 0.85 + 0.3 * fbm(p * 0.2), clamp(1.0 - pw * 0.25, 0.0, 1.0));
          vec2 e = min(f, 1.0 - f) * fs;
          float hedge = 1.0 - smoothstep(1.5, 3.5 + pw, min(e.x, e.y));
          c = mix(c, vec3(0.12, 0.17, 0.08), hedge * 0.8);
          // mown grass across the airfield
          vec2 af = max(vec2(-400.0, -900.0) - p, p - vec2(4000.0, 500.0));
          float field = 1.0 - smoothstep(0.0, 120.0, max(af.x, af.y));
          vec3 grass = vec3(0.30, 0.42, 0.18) * (0.88 + 0.22 * fbm(p * 0.05)) * (0.94 + 0.06 * sin(p.x * 0.21));
          c = mix(c, grass, field);
          // sand, then wet sand, at the shore
          c = mix(c, vec3(0.70, 0.64, 0.48), 1.0 - smoothstep(30.0, 140.0, inside));
          c = mix(c, vec3(0.42, 0.40, 0.33), 1.0 - smoothstep(0.0, 25.0, inside));
          diffuseColor.rgb *= pow(c, vec3(2.2));
        }`);
  };
  return mat;
}

/* ---------------------------------------------------------------- build */

export function createAirport() {
  const A = AIRPORT;
  const group = new THREE.Group(); group.name = 'airport';
  const rand = rng(11);

  const L = A.land;
  const land = new THREE.Mesh(new THREE.PlaneGeometry(L.x1 - L.x0 + 6000, L.z1 - L.z0 + 6000, 64, 96).rotateX(-Math.PI / 2), landMaterial(L));
  land.position.set((L.x0 + L.x1) / 2, 0, (L.z0 + L.z1) / 2); land.receiveShadow = true;
  group.add(land);

  // flat pavements, layered with polygon offsets above the land
  const flat = (w, d, mat, x, z, layer = 1) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat);
    m.position.set(x, 0.03 * layer, z); m.receiveShadow = true; group.add(m); return m;
  };
  const pave = (tex, layer, extra = {}) => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 - layer, polygonOffsetUnits: -4 - 4 * layer, ...extra });
  const paint = (color, layer = 3) => new THREE.MeshBasicMaterial({ color, polygonOffset: true, polygonOffsetFactor: -1 - layer, polygonOffsetUnits: -4 - 4 * layer, fog: true });

  const R = A.runway, rl = R.x1 - R.x0;
  flat(rl + 120, R.width + 14, pave(concreteTex([rl / 60, 1]), 1, { color: 0xb8b8b0 }), (R.x0 + R.x1) / 2, 0, 1); // shoulders
  flat(rl, R.width, pave(asphaltTex([rl / 40, 1.5]), 2), (R.x0 + R.x1) / 2, 0, 2);
  const T = A.taxiway, tl = T.x1 - T.x0;
  flat(tl, T.width, pave(asphaltTex([tl / 40, 0.6]), 2), (T.x0 + T.x1) / 2, T.z, 2);
  for (const x of A.links) flat(T.width, -T.z + 10, pave(asphaltTex([0.6, 4]), 2), x, T.z / 2, 2);
  const ap = A.apron;
  flat(ap.x1 - ap.x0, ap.z0 - ap.z1, pave(concreteTex([(ap.x1 - ap.x0) / 60, (ap.z0 - ap.z1) / 60]), 2), (ap.x0 + ap.x1) / 2, (ap.z0 + ap.z1) / 2, 2);
  for (const x of [700, 1350]) flat(T.width, ap.z0 - T.z + 10, pave(concreteTex([0.4, 0.6]), 2), x, (T.z + ap.z0) / 2, 2);

  // markings
  const white = paint(0xe8e8e2), yellow = paint(0xd9b23a);
  const instanced = (geo, mat, list) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length), m = new THREE.Matrix4();
    list.forEach(([x, z, ry = 0], i) => im.setMatrixAt(i, m.makeRotationY(ry).setPosition(x, 0.09, z)));
    im.receiveShadow = true; group.add(im); return im;
  };
  const strip = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  const dashes = [];
  for (let x = R.x0 + 90; x < R.x1 - 60; x += 50) dashes.push([x + 15, 0]);
  instanced(strip(30, 0.9), white, dashes);                                          // centreline
  flat(rl, 0.9, white, (R.x0 + R.x1) / 2, R.width / 2 - 1.2, 3); flat(rl, 0.9, white, (R.x0 + R.x1) / 2, -R.width / 2 + 1.2, 3); // edges
  const keys = [];
  for (const [x0, dir] of [[R.x0 + 6, 1], [R.x1 - 6, -1]]) {
    for (let i = 0; i < 8; i++) { const z = 3.2 + i * 3.4; keys.push([x0 + dir * 22, z], [x0 + dir * 22, -z]); }  // piano keys
  }
  instanced(strip(30, 1.8), white, keys);
  const aim = [], tdz = [];
  for (const [x0, dir] of [[R.x0, 1], [R.x1, -1]]) {
    aim.push([x0 + dir * 400, 13], [x0 + dir * 400, -13]);                          // aiming point
    for (const d of [150, 300, 600, 750, 900]) for (const zz of (d < 500 ? [6.5, 9.5, 12.5] : [6.5, 9.5])) tdz.push([x0 + dir * d, zz], [x0 + dir * d, -zz]); // touchdown zone
  }
  instanced(strip(45, 10), white, aim);
  instanced(strip(22, 1.8), white, tdz);
  // taxiway centrelines and stand lead-in lines
  flat(tl, 0.3, yellow, (T.x0 + T.x1) / 2, T.z, 3);
  for (const x of A.links) flat(0.3, -T.z, yellow, x, T.z / 2, 3);
  for (const x of A.stands) flat(0.3, A.standZ - T.z - 20, yellow, x, (A.standZ + T.z) / 2 - 10, 3);
  for (const x of A.stands) flat(10, 0.4, yellow, x, A.standZ - 34, 3);              // stop bars at the stands

  // lights: runway edges, approach lights and PAPI
  const glow = glowTexture();
  const sprite = (color, size) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: true })); s.scale.setScalar(size); return s; };
  const edgeCol = new THREE.Color(2.2, 2.1, 1.7);
  for (let x = R.x0; x <= R.x1; x += 60) for (const s of [-1, 1]) { const l = sprite(edgeCol, 1.4); l.position.set(x, 0.5, s * (R.width / 2 + 2)); group.add(l); }
  for (let d = 60; d <= 900; d += 30) {
    for (let k = -2; k <= 2; k++) { const l = sprite(new THREE.Color(3, 2.8, 2.2), 1.6); l.position.set(-d, 0.8, k * 1.5); group.add(l); }
    if (d === 300) for (let k = -7; k <= 7; k++) { const l = sprite(new THREE.Color(3, 2.8, 2.2), 1.5); l.position.set(-d, 0.8, k * 1.6); group.add(l); }
  }
  const papi = [];
  for (let i = 0; i < 4; i++) { const l = sprite(new THREE.Color(3, 3, 3), 2.2); l.position.set(R.x0 + 400, 0.9, -R.width / 2 - 15 - i * 9); group.add(l); papi.push(l); }
  // approach light gantries over the sea and land
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x6b6f72, roughness: 0.7 });
  for (let d = 60; d <= 900; d += 30) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.8, 7), poleMat); p.position.set(-d, 0.4, 0); group.add(p); }

  // buildings
  const tm = A.terminal, tlen = tm.x1 - tm.x0;
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x2a3a44, roughness: 0.08, metalness: 0.4, clearcoat: 1, envMapIntensity: 1.3 });
  const wall = new THREE.MeshStandardMaterial({ color: 0xc9c6bd, roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x7d8186, roughness: 0.55, metalness: 0.5 });
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; group.add(m); return m; };
  box(tlen, 9, tm.depth, wall, (tm.x0 + tm.x1) / 2, 4.5, tm.z - tm.depth / 2);
  box(tlen - 4, 6.5, 0.4, glass, (tm.x0 + tm.x1) / 2, 5.6, tm.z + 0.1);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(70, 70, tlen + 10, 48, 1, false, -0.34, 0.68).rotateZ(Math.PI / 2), roofMat);
  roof.position.set((tm.x0 + tm.x1) / 2, 9 - 70 * Math.cos(0.34) + 0.2, tm.z - tm.depth / 2); roof.castShadow = roof.receiveShadow = true; group.add(roof);
  // piers with jet bridges to the stands
  for (const x of A.stands) {
    const pier = box(4, 4.5, 40, wall, x - 22, 5.2, A.standZ - 72); pier.material = glass;
    box(3, 3, 22, wall, x - 12, 5, A.standZ - 44).rotation.y = -0.45;
  }
  // tower
  const tw = new THREE.Group(); tw.position.set(1680, 0, -500); group.add(tw);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4, 46, 16), wall); shaft.position.y = 23; shaft.castShadow = true; tw.add(shaft);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 6, 5, 12), glass); cab.position.y = 48.5; tw.add(cab);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, 1, 12), roofMat); cap.position.y = 51.5; tw.add(cap);
  // hangars and sheds west of the terminal
  const shed = new THREE.MeshStandardMaterial({ color: 0x9ea6a8, roughness: 0.6, metalness: 0.35 });
  for (const [x, w] of [[150, 90], [290, 110]]) box(w, 24, 70, shed, x, 12, -320);
  for (let i = 0; i < 26; i++) box(20 + rand() * 40, 6 + rand() * 10, 16 + rand() * 30, i % 3 ? wall : shed, 1800 + rand() * 1600, 5, -560 - rand() * 400);
  // service vehicles on the apron
  const vehMat = [0xe8e2d0, 0xd8b23a, 0x50565c].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
  for (let i = 0; i < 18; i++) {
    const x = ap.x0 + 30 + rand() * (ap.x1 - ap.x0 - 60), z = -390 - rand() * 40;
    const v = box(6 + rand() * 4, 2.4, 2.5, vehMat[i % 3], x, 1.4, z); v.rotation.y = rand() * Math.PI;
  }
  // windsock
  const pole = box(0.2, 7, 0.2, new THREE.MeshStandardMaterial({ color: 0xdddddd }), 300, 3.5, 60);
  pole.castShadow = false;
  const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.25, 3.4, 16, 1, true).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xff6a1a, side: THREE.DoubleSide }));
  sock.position.set(298.3, 6.6, 60); group.add(sock);

  return {
    group,
    // PAPI: two white and two red when on a 3° glideslope; elevation angle (rad) of the eye above the PAPI
    setPapi(angle) {
      const set = [2.5, 2.83, 3.17, 3.5].map((a) => angle * 180 / Math.PI > a);
      papi.forEach((l, i) => l.material.color.setRGB(set[3 - i] ? 3 : 3.2, set[3 - i] ? 3 : 0.25, set[3 - i] ? 3 : 0.2));
    },
  };
}
