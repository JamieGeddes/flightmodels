import * as THREE from 'three';
import { DEG, clamp01, smooth, lerp, monotone } from '../../core/math.js';
import { loft, superRing, liftingSurface, panelTexture, glowTexture, mesh, wheel, makeLight, callout, makeArrow } from '../../core/geometry.js';

// Procedural F-14 Tomcat. Axes: +X forward, +Y up, +Z starboard. Units: metres.
// Origin is on the ground; geometry was measured from a public-domain three-view
// (see index.js) at 13 px per metre, nose tip at x = 9.6.

export const NOSE_X = 9.6;
export const PIVOT = { x: -1.83, y: 2.2, z: 2.28 };  // outer-wing pivots
const MAIN = { x: -2.3, z: 2.5, r: 0.47 };            // main wheels
const NOSE = { x: 4.72, r: 0.29 };                    // nose wheels (wheelbase 7.02 m)
const CG = { x: -1.5, y: 1.9 };
const WING_Y = 2.2;

/* ---------------------------------------------------------------- materials */

function makeMaterials() {
  const panel = panelTexture({ cols: 5, lineAlpha: 0.36 });
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.22, map: panel, ...extra });
  return {
    skin: std(0x9aa3ab),
    skinDark: std(0x7e8790),
    radome: std(0x8d959c, { roughness: 0.5 }),
    walk: std(0x5d646b),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x8fa3b0, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.3, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide, depthWrite: false }),
    frame: new THREE.MeshStandardMaterial({ color: 0x5d646b, roughness: 0.5, metalness: 0.3 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.92 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc4cad0, roughness: 0.28, metalness: 0.95 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x23272a, roughness: 0.6, metalness: 0.35 }),
    nozzle: new THREE.MeshStandardMaterial({ color: 0x5b5650, roughness: 0.42, metalness: 0.85 }),
    opening: new THREE.MeshBasicMaterial({ color: 0x070809, side: THREE.DoubleSide }),
    pilot: new THREE.MeshStandardMaterial({ color: 0x4f5a3c, roughness: 0.85 }),
    helmet: new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: 0.4 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.7 }),
    hookStripe: new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.5 }),
    glow: glowTexture(),
  };
}

/* ------------------------------------------------------------------- body */

// Forebody: radome, cockpit section, blending into the centre body.
const FORE = {
  x: [9.6, 9.35, 9.0, 8.6, 8.0, 7.2, 6.4, 5.6, 4.6, 3.6, 2.4, 1.0, -0.5, -1.5],
  w: [0.04, 0.3, 0.46, 0.6, 0.86, 1.18, 1.44, 1.58, 1.62, 1.62, 1.62, 1.6, 1.5, 1.4],
  yb: [1.17, 1.06, 1.0, 0.95, 0.9, 0.86, 0.85, 0.86, 0.9, 0.98, 1.08, 1.2, 1.3, 1.35],
  yt: [1.2, 1.36, 1.5, 1.64, 1.86, 2.08, 2.34, 2.5, 2.55, 2.56, 2.58, 2.6, 2.58, 2.55],
  nt: [2, 2, 2.1, 2.2, 2.3, 2.4, 2.4, 2.4, 2.5, 2.6, 2.6, 2.6, 2.6, 2.6],
  nb: [2, 2, 2.2, 2.4, 2.6, 2.8, 2.9, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0],
};
const FF = Object.fromEntries(['w', 'yb', 'yt', 'nt', 'nb'].map((k) => [k, monotone(FORE.x, FORE[k])]));

function stationRings(x0, x1, K, ringAt, cosine = true) {
  const rings = [];
  for (let k = 0; k <= K; k++) {
    const u = cosine ? 0.5 - 0.5 * Math.cos(Math.PI * k / K) : k / K;
    rings.push(ringAt(x1 + (x0 - x1) * (1 - u)));
  }
  return rings;
}

function buildForebody(M) {
  const ring = (x) => {
    const yb = FF.yb(x), yt = FF.yt(x);
    return superRing(x, (yb + yt) / 2, 0, (yt - yb) / 2, FF.w(x) / 2, FF.nt(x), FF.nb(x), 56);
  };
  const rings = stationRings(9.6, -1.5, 90, ring).reverse();
  const g = new THREE.Group();
  const geo = loft(rings, { capStart: true, capEnd: true, smoothSeam: true, uv: (u, _v, p) => [p.x * 0.22, u * 1.6] });
  g.add(mesh(geo, M.skin));
  // slightly darker radome
  const rad = loft(stationRings(9.6, 7.6, 30, ring).reverse(), { capStart: true, smoothSeam: true, uv: (u, _v, p) => [p.x * 0.22, u * 1.6] });
  rad.scale(1, 1.002, 1.004);
  g.add(mesh(rad, M.radome));
  return g;
}

// Canopy bubble (upper half only), split into the fixed windscreen and the opening canopy.
const CAN = {
  x: [6.2, 5.9, 5.4, 4.8, 3.6, 2.6, 1.6, 0.9],
  top: [2.47, 2.68, 2.85, 2.95, 2.97, 2.9, 2.77, 2.62],
  hw: [0.42, 0.48, 0.52, 0.53, 0.53, 0.52, 0.47, 0.4],
};
const CF = Object.fromEntries(['top', 'hw'].map((k) => [k, monotone(CAN.x, CAN[k])]));
function canopyRing(x, inflate = 0) {
  const base = FF.yt(x) - 0.06, top = CF.top(x) + inflate, hw = CF.hw(x) + inflate, ring = [];
  const N = 24;
  for (let i = 0; i <= N; i++) {
    const th = Math.PI * i / N, c = Math.cos(th), s = Math.sin(th);
    ring.push(new THREE.Vector3(x, base + (top - base) * s ** 0.8, hw * Math.sign(c) * Math.abs(c) ** 0.85));
  }
  return ring;
}
function canopyGeo(x0, x1, inflate = 0, K = 14) {
  return loft(stationRings(x1, x0, K, (x) => canopyRing(x, inflate), false), { closed: false, ref: new THREE.Vector3((x0 + x1) / 2, 2.4, 0) });
}

function buildNacelle(M) {
  const T = {
    x: [3.9, 3.2, 2.0, 0.5, -1.5, -3.5, -5.5, -7.2, -8.4],
    zc: [1.3, 1.3, 1.32, 1.34, 1.36, 1.36, 1.34, 1.3, 1.27],
    hw: [0.44, 0.47, 0.52, 0.58, 0.64, 0.66, 0.64, 0.56, 0.5],
    yb: [0.95, 0.9, 0.87, 0.86, 0.88, 0.95, 1.08, 1.28, 1.38],
    yt: [2.42, 2.43, 2.44, 2.44, 2.42, 2.4, 2.36, 2.3, 2.34],
    n: [5, 4.5, 3.8, 3, 2.5, 2.2, 2.05, 2, 2],
  };
  const F = Object.fromEntries(['zc', 'hw', 'yb', 'yt', 'n'].map((k) => [k, monotone(T.x, T[k])]));
  const ring = (x, inset = 0) => {
    const yb = F.yb(x), yt = F.yt(x);
    return superRing(x, (yb + yt) / 2, F.zc(x), (yt - yb) / 2 - inset, F.hw(x) - inset, F.n(x), F.n(x), 40);
  };
  // the inlet lip is raked: the top edge sits further forward than the bottom
  const rake = (r, x) => { const yb = F.yb(x), yt = F.yt(x); for (const p of r) p.x += 0.75 * (p.y - yb) / (yt - yb) - 0.35; return r; };
  const rings = stationRings(3.9, -8.4, 60, (x) => ring(x)).reverse();
  rake(rings[0], 3.9); rake(rings[1], rings[1][0].x + 0.0001);
  const g = new THREE.Group();
  g.add(mesh(loft(rings, { smoothSeam: true, uv: (u, _v, p) => [p.x * 0.22, u * 1.4] }), M.skin));
  const lip = rake(ring(3.9), 3.9), inner = rake(ring(3.9, 0.06), 3.9).map((p) => p.clone().setX(p.x - 0.9));
  g.add(mesh(loft([lip, inner], { capEnd: true }), M.opening, false));
  return g;
}

function buildCentreBody(M) {
  const T = {
    x: [2.4, 1.2, 0.0, -2.0, -4.5, -6.5, -7.6, -8.2],
    hw: [0.7, 1.05, 1.3, 1.38, 1.4, 1.32, 1.12, 0.9],
    yb: [1.25, 1.35, 1.45, 1.5, 1.52, 1.56, 1.66, 1.78],
    yt: [2.56, 2.55, 2.54, 2.52, 2.48, 2.4, 2.24, 2.1],
  };
  const F = Object.fromEntries(['hw', 'yb', 'yt'].map((k) => [k, monotone(T.x, T[k])]));
  const ring = (x) => { const yb = F.yb(x), yt = F.yt(x); return superRing(x, (yb + yt) / 2, 0, (yt - yb) / 2, F.hw(x), 5, 6, 48); };
  const g = loft(stationRings(2.4, -8.2, 50, ring).reverse(), { capStart: true, capEnd: true, smoothSeam: true, uv: (u, _v, p) => [p.x * 0.22, u * 2] });
  return mesh(g, M.skin);
}

function buildSpine(M) {
  const T = { x: [1.4, 0.6, -1.5, -4.0, -6.2, -7.2], top: [2.6, 2.7, 2.72, 2.68, 2.58, 2.45], hw: [0.36, 0.44, 0.46, 0.42, 0.34, 0.22] };
  const F = Object.fromEntries(['top', 'hw'].map((k) => [k, monotone(T.x, T[k])]));
  const ring = (x) => {
    const r = [], base = 2.4, N = 20;
    for (let i = 0; i <= N; i++) { const th = Math.PI * i / N, c = Math.cos(th); r.push(new THREE.Vector3(x, base + (F.top(x) - base) * Math.sin(th) ** 0.7, F.hw(x) * c)); }
    return r;
  };
  return mesh(loft(stationRings(1.4, -7.2, 30, ring).reverse(), { closed: false, ref: new THREE.Vector3(-2, 2.2, 0), uv: (u, _v, p) => [p.x * 0.22, u] }), M.skin);
}

/* ------------------------------------------------------------------ wings */

// Outer-wing planform in the 20° (spread) position, starboard side, measured from the top view.
const WING = { root: { z: 2.3, xLE: -0.61, chord: 4.0 }, tip: { z: 9.56, xLE: -3.32, chord: 1.23 } };
const wingAt = (z) => {
  const k = (z - WING.root.z) / (WING.tip.z - WING.root.z);
  return { z, xLE: lerp(WING.root.xLE, WING.tip.xLE, k), chord: lerp(WING.root.chord, WING.tip.chord, k), y: 0, t: lerp(0.058, 0.07, k) };
};

// A flap or slat on a hinge line through chord fraction c between spans z0 and z1, in pivot-local coordinates.
function hingedPiece(z0, z1, c0, c1, cHinge, mat, toLocal) {
  const s0 = wingAt(z0), s1 = wingAt(z1);
  const geo = liftingSurface([s0, s1].map(toLocal), { c0, c1, N: 8, camber: 0 });
  const a = toLocal({ z: z0, xLE: s0.xLE - cHinge * s0.chord, chord: 0 }), b = toLocal({ z: z1, xLE: s1.xLE - cHinge * s1.chord, chord: 0 });
  const p0 = new THREE.Vector3(a.xLE, 0, a.z), p1 = new THREE.Vector3(b.xLE, 0, b.z);
  geo.translate(-p0.x, -p0.y, -p0.z);
  const g = new THREE.Group(); g.position.copy(p0);
  g.add(mesh(geo, mat));
  return { group: g, axis: p1.sub(p0).normalize() };
}

function buildWingSide(sign, M) {
  const side = new THREE.Group(); side.scale.z = sign;

  // fixed glove, highly swept, from the intake to just outboard of the pivot
  const glove = liftingSurface([
    { z: 1.0, xLE: 4.0, chord: 9.0, y: WING_Y, t: 0.035 },
    { z: 1.62, xLE: 3.6, chord: 8.4, y: WING_Y, t: 0.04 },
    { z: 1.88, xLE: 2.52, chord: 7.3, y: WING_Y, t: 0.045 },
    { z: 2.5, xLE: 0.98, chord: 5.7, y: WING_Y, t: 0.056 },
    { z: 3.0, xLE: -0.17, chord: 4.5, y: WING_Y, t: 0.068 },
    { z: 3.4, xLE: -1.04, chord: 3.62, y: WING_Y, t: 0.08 },
  ], { N: 20, capStart: false });
  side.add(mesh(glove, M.skin));

  // outer wing panel on its pivot; pieces are built in pivot-local coordinates
  const pivot = new THREE.Group(); pivot.position.set(PIVOT.x, WING_Y, PIVOT.z); side.add(pivot);
  const toLocal = (s) => ({ ...s, xLE: s.xLE - PIVOT.x, z: s.z - PIVOT.z });
  const st = (z) => toLocal(wingAt(z));
  const ZS0 = 3.95, ZS1 = 9.15, ZF1 = 8.75;
  const surf = (list, o, mat = M.skin) => pivot.add(mesh(liftingSurface(list, { N: 18, ...o }), mat));
  surf([st(WING.root.z), st(WING.tip.z)], { c0: 0.14, c1: 0.72 });
  surf([st(WING.root.z), st(ZS0)], { c0: 0, c1: 0.14, N: 8 });
  surf([st(ZS1), st(WING.tip.z)], { c0: 0, c1: 0.14, N: 8 });
  surf([st(WING.root.z), st(ZS0)], { c0: 0.72, c1: 1, N: 8 }, M.skinDark);
  surf([st(ZF1), st(WING.tip.z)], { c0: 0.72, c1: 1, N: 8 }, M.skinDark);
  const slat = hingedPiece(ZS0, ZS1, 0, 0.14, 0.14, M.skin, toLocal);
  const flap = hingedPiece(ZS0, ZF1, 0.72, 1, 0.72, M.skinDark, toLocal);
  pivot.add(slat.group, flap.group);
  // spoilers: thin plates on the upper surface ahead of the flaps
  const spoilers = [];
  for (const [z0, z1] of [[4.2, 5.4], [5.5, 6.7], [6.8, 8.0]]) {
    const a = st(z0), b = st(z1);
    const hx0 = a.xLE - 0.6 * a.chord, hx1 = b.xLE - 0.6 * b.chord;
    const shape = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.1 * a.chord, 0, 0), new THREE.Vector3(hx1 - hx0 - 0.1 * b.chord, 0, b.z - a.z),
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(hx1 - hx0 - 0.1 * b.chord, 0, b.z - a.z), new THREE.Vector3(hx1 - hx0, 0, b.z - a.z),
    ]);
    shape.computeVertexNormals();
    const g = new THREE.Group(); g.position.set(hx0, 0.055 * a.chord * 0.62, a.z);
    const m = mesh(shape, M.walk); m.material = M.walk.clone(); m.material.side = THREE.DoubleSide; g.add(m);
    g.visible = false; pivot.add(g);
    spoilers.push({ group: g, axis: new THREE.Vector3(hx1 - hx0, 0, b.z - a.z).normalize() });
  }

  // glove nav light
  const nav = makeLight(sign > 0 ? new THREE.Color(0.3, 4, 0.8) : new THREE.Color(5, 0.3, 0.25), 0.9, M.glow);
  nav.position.set(-1.0, WING_Y, 3.42); side.add(nav);

  // all-moving tailplane
  const stab = new THREE.Group(); stab.position.set(-7.0, 1.82, 0); side.add(stab);
  const stabGeo = liftingSurface([
    { z: 1.95, xLE: -5.3, chord: 3.9, t: 0.045 }, { z: 2.52, xLE: -5.63, chord: 3.67, t: 0.045 }, { z: 5.0, xLE: -8.1, chord: 1.5, t: 0.05 },
  ], { N: 16 });
  stabGeo.translate(7.0, 0, 0);
  stab.add(mesh(stabGeo, M.skin));

  // fin, canted outboard 5°
  const fin = liftingSurface([{ z: 2.38, xLE: -5.7, chord: 2.95, t: 0.06 }, { z: 2.45, xLE: -5.94, chord: 2.7, t: 0.06 }, { z: 5.1, xLE: -7.71, chord: 1.07, t: 0.07 }], { N: 18 });
  fin.rotateX(-Math.PI / 2); fin.rotateX(5 * DEG); fin.translate(0, 0, 1.42);
  side.add(mesh(fin, M.skin));
  const rudder = liftingSurface([{ z: 2.8, xLE: -5.94 - 0.0, chord: 2.5 }, { z: 5.0, xLE: -7.65, chord: 1.1 }], { c0: 0.7, c1: 1, t: 0.064, N: 6 });
  rudder.rotateX(-Math.PI / 2); rudder.rotateX(5 * DEG); rudder.translate(0, 0, 1.425);
  side.add(mesh(rudder, M.skinDark));

  // ventral fin under the nacelle, canted outboard
  const ventral = liftingSurface([{ z: 0, xLE: -4.5, chord: 1.6 }, { z: 0.5, xLE: -5.2, chord: 0.9 }], { t: 0.07, N: 8 });
  ventral.rotateX(Math.PI / 2); ventral.rotateX(-22 * DEG); ventral.translate(0, 1.05, 1.62);
  side.add(mesh(ventral, M.skin));

  // nozzle (convergent-divergent), its glow and the afterburner plume
  const noz = new THREE.Group(); noz.position.set(-8.4, 1.86, 1.27); side.add(noz);
  const nozShell = mesh(new THREE.CylinderGeometry(0.47, 0.5, 0.95, 32, 1, true).rotateZ(Math.PI / 2).translate(-0.47, 0, 0), M.nozzle);
  const mat2 = M.nozzle.clone(); mat2.side = THREE.DoubleSide; nozShell.material = mat2;
  noz.add(nozShell);
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.4, 32).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a1410, toneMapped: false }));
  core.position.x = -0.55; noz.add(core);
  const plume = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.1, 1, 24, 12, true).rotateZ(Math.PI / 2).translate(-0.5, 0, 0), flameMaterial());
  plume.position.x = -0.92; plume.renderOrder = 5; noz.add(plume);

  return { side, pivot, slat, flap, spoilers, stab, noz, nozShell, core, plume };
}

function flameMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uAb: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform float uAb, uTime; varying vec2 vUv;
      void main(){
        float along = vUv.y;                       // 1 at the nozzle, 0 at the tip
        float d = 1.0 - along;
        float diamonds = 0.6 + 0.4 * cos(d * 26.0 - uTime * 2.0);
        float flick = 0.85 + 0.15 * sin(uTime * 53.0 + d * 9.0);
        float fade = smoothstep(0.0, 0.35, along) * (0.35 + 0.65 * along);
        float edge = pow(sin(vUv.x * 3.14159), 0.6);
        vec3 hot = vec3(1.0, 0.85, 0.6), mid = vec3(1.0, 0.45, 0.15), cool = vec3(0.35, 0.35, 1.0);
        vec3 col = mix(mid, hot, diamonds * along);
        col = mix(cool * 0.6, col, smoothstep(0.0, 0.25, along));
        float a = uAb * fade * edge * flick * (0.55 + 0.45 * diamonds);
        gl_FragColor = vec4(col * 2.4 * a, a);
      }`,
  });
}

function vapourMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uAmt: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform float uAmt, uTime; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        float a = n(vec2(vUv.x * 28.0, vUv.y * 5.0 - uTime * 3.0)) * 0.6 + n(vec2(vUv.x * 60.0, vUv.y * 9.0 + uTime)) * 0.4;
        float band = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        gl_FragColor = vec4(vec3(1.0), uAmt * band * smoothstep(0.25, 0.75, a) * 0.75);
      }`,
  });
}

/* -------------------------------------------------------------------- gear */

// Nose gear: folds forward into the forebody, ahead of its pivot.
const NOSE_PIVOT_Y = 1.3;
function buildNoseGear(M) {
  const g = new THREE.Group(); g.position.set(NOSE.x, NOSE_PIVOT_Y, 0);
  const leg = new THREE.Group(); g.add(leg);
  const len = NOSE_PIVOT_Y - NOSE.r;
  const strut = mesh(new THREE.CylinderGeometry(0.07, 0.08, len, 12), M.metal); strut.position.y = -len / 2; leg.add(strut);
  // strut door: rides on the leg and closes the slot the leg passes through when it is down
  const sd = mesh(new THREE.BoxGeometry(0.03, len * 0.6, 0.34), M.skinDark); sd.position.set(-0.13, -len * 0.32, 0); leg.add(sd);
  const axle = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8).rotateX(Math.PI / 2), M.metal); axle.position.y = -len; leg.add(axle);
  for (const s of [-1, 1]) { const w = wheel(NOSE.r, 0.17, M.tyre, M.metal); w.position.set(0, -len, s * 0.19); leg.add(w); }
  // launch bar, pivoting at the front of the strut
  const bar = new THREE.Group(); bar.position.set(0.1, -len + 0.25, 0); leg.add(bar);
  const barM = mesh(new THREE.BoxGeometry(1.25, 0.08, 0.1).translate(0.62, 0, 0), M.metal); bar.add(barM);
  const indexer = makeLight(new THREE.Color(5, 3.2, 0.4), 0.45, M.glow); indexer.position.set(0.05, -len * 0.45, 0.12); leg.add(indexer);
  return { g, leg, bar, len, indexer };
}

// Main gear (starboard; mirrored for port): the leg swings forward while the wheel twists
// flat about the leg, so it lies in a shallow bay under the glove.
const MAIN_PIVOT = { y: 2.12, z: 2.15 };
function buildMainGear(M) {
  const g = new THREE.Group(); g.position.set(MAIN.x, MAIN_PIVOT.y, MAIN_PIVOT.z);
  const top = new THREE.Vector3(0, 0, 0), bottom = new THREE.Vector3(0, MAIN.r - MAIN_PIVOT.y, MAIN.z - MAIN_PIVOT.z);
  const len = top.distanceTo(bottom);
  const strut = mesh(new THREE.CylinderGeometry(0.08, 0.09, len, 12), M.metal);
  strut.position.copy(bottom).multiplyScalar(0.5);
  strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(bottom).normalize());
  g.add(strut);
  // strut door: rides on the leg, aft of it; flush with the bay door once retracted
  const sd = mesh(new THREE.BoxGeometry(0.03, len * 0.55, 0.42), M.skinDark);
  sd.position.copy(bottom).multiplyScalar(0.3).add(new THREE.Vector3(-0.17, 0, 0)); sd.quaternion.copy(strut.quaternion); g.add(sd);
  const brace = mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 8), M.metal);
  brace.position.set(-0.32, -0.5, 0.08); brace.rotation.z = -0.65; g.add(brace);
  const hub = new THREE.Group(); hub.position.copy(bottom); g.add(hub);
  hub.add(wheel(MAIN.r, 0.3, M.tyre, M.metal));
  return { g, hub, axis: bottom.clone().normalize() };
}

// A gear door hinged along its outboard edge (local z = 0), extending inboard; opens downwards.
function gearDoor(len, width, M) {
  const hinge = new THREE.Group();
  hinge.add(mesh(new THREE.BoxGeometry(len, 0.03, width).translate(0, 0, -width / 2), M.skinDark));
  return hinge;
}

/* ------------------------------------------------------------------ public */

export function createF14({ labels: withLabels = true } = {}) {
  const M = makeMaterials();
  const root = new THREE.Group(); root.name = 'f14';
  const pitchG = new THREE.Group(); pitchG.position.set(MAIN.x, 0, 0); root.add(pitchG);
  const bankG = new THREE.Group(); bankG.position.set(CG.x - MAIN.x, CG.y, 0); pitchG.add(bankG);
  const model = new THREE.Group(); model.position.set(-CG.x, -CG.y, 0); bankG.add(model);

  model.add(buildForebody(M), buildCentreBody(M), buildSpine(M));
  for (const s of [1, -1]) { const n = buildNacelle(M); n.scale.z = s; model.add(n); }

  // chin pod and pitot
  const pod = mesh(new THREE.SphereGeometry(1, 20, 12), M.dark); pod.scale.set(0.45, 0.1, 0.13); pod.position.set(7.55, 0.82, 0); model.add(pod);
  const pitot = mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.5, 6).rotateZ(Math.PI / 2), M.metal); pitot.position.set(9.8, 1.18, 0); model.add(pitot);

  // cockpit: tub, seats, crew, windscreen and canopy
  const tub = mesh(new THREE.BoxGeometry(4.6, 0.04, 0.78), M.dark, false); tub.position.set(3.7, 2.53, 0); model.add(tub);
  for (const [x, h] of [[5.0, 0.0], [3.55, 0.05]]) {
    const seat = mesh(new THREE.BoxGeometry(0.45, 0.6, 0.48), M.seat); seat.position.set(x - 0.3, 2.42 + h, 0); model.add(seat);
    const body = mesh(new THREE.CapsuleGeometry(0.16, 0.2, 4, 10), M.pilot); body.position.set(x - 0.05, 2.5 + h, 0); model.add(body);
    const helmet = mesh(new THREE.SphereGeometry(0.13, 16, 12), M.helmet); helmet.position.set(x - 0.02, 2.76 + h, 0); model.add(helmet);
    const visor = mesh(new THREE.SphereGeometry(0.137, 16, 12, -0.9, 1.8, 1.2, 0.7), M.dark); visor.position.copy(helmet.position); visor.rotation.y = Math.PI / 2; model.add(visor);
  }
  model.add(mesh(canopyGeo(6.2, 5.35), M.glass, false));
  const frameArch = (x) => { const r = canopyRing(x, 0.012).map((p) => p); return loft([r, r.map((p) => p.clone().setX(p.x - 0.07))], { closed: false, ref: new THREE.Vector3(x, 2.4, 0) }); };
  model.add(mesh(frameArch(5.4), M.frame, false));
  const canopy = new THREE.Group(); canopy.position.set(0.95, 2.62, 0); model.add(canopy);
  const cg = canopyGeo(5.33, 0.95, 0.01); cg.translate(-0.95, -2.62, 0); canopy.add(mesh(cg, M.glass, false));
  for (const x of [4.25, 1.05]) { const a = frameArch(x); a.translate(-0.95, -2.62, 0); canopy.add(mesh(a, M.frame, false)); }

  // wings, tails, nozzles (built once, mirrored for port)
  const sides = [1, -1].map((s) => { const b = buildWingSide(s, M); model.add(b.side); return b; });

  // beaver tail with speed brakes
  const beaver = liftingSurface([{ z: -0.75, xLE: -7.6, chord: 2.1, y: 1.9 }, { z: 0, xLE: -7.6, chord: 2.2, y: 1.9 }, { z: 0.75, xLE: -7.6, chord: 2.1, y: 1.9 }], { t: 0.09, N: 10 });
  beaver.rotateX(0); model.add(mesh(beaver, M.skin));
  const brakeUp = new THREE.Group(); brakeUp.position.set(-8.05, 1.99, 0); model.add(brakeUp);
  brakeUp.add(mesh(new THREE.BoxGeometry(1.25, 0.03, 0.95).translate(-0.62, 0, 0), M.skinDark));
  const brakeDn = new THREE.Group(); brakeDn.position.set(-8.05, 1.81, 0); model.add(brakeDn);
  brakeDn.add(mesh(new THREE.BoxGeometry(1.1, 0.03, 0.8).translate(-0.55, 0, 0), M.skinDark));

  // landing gear and hook
  const nose = buildNoseGear(M); model.add(nose.g);
  const mains = [1, -1].map((s) => {
    const side = new THREE.Group(); side.scale.z = s; model.add(side); // mirror for port
    const m = buildMainGear(M); side.add(m.g);
    return m;
  });
  // gear doors: a pair under the forebody for the nose gear, one under each glove for the mains
  const doors = [];
  for (const s of [1, -1]) {
    const side = new THREE.Group(); side.scale.z = s; model.add(side);
    const nd = gearDoor(1.7, 0.3, M); nd.position.set(5.3, 0.87, 0.31); side.add(nd);
    const md = gearDoor(2.2, 1.0, M); md.position.set(-1.3, 1.95, 2.98); side.add(md);
    doors.push(nd, md);
  }
  const hook = new THREE.Group(); hook.position.set(-6.6, 1.47, 0); model.add(hook);
  const HOOK_L = 2.9;
  hook.add(mesh(new THREE.BoxGeometry(HOOK_L, 0.09, 0.09).translate(-HOOK_L / 2, 0, 0), M.hookStripe));
  const hookTipM = mesh(new THREE.BoxGeometry(0.28, 0.16, 0.14).translate(-HOOK_L - 0.06, -0.04, 0), M.dark); hook.add(hookTipM);
  const hookTip = new THREE.Object3D(); hookTip.position.set(-HOOK_L - 0.1, -0.09, 0); hook.add(hookTip);

  // lights
  const beaconTop = makeLight(new THREE.Color(6, 0.4, 0.3), 0.8, M.glow); beaconTop.position.set(-3.0, 2.78, 0); model.add(beaconTop);
  const beaconBot = makeLight(new THREE.Color(6, 0.4, 0.3), 0.8, M.glow); beaconBot.position.set(0.5, 1.4, 0); model.add(beaconBot);
  const tailLight = makeLight(new THREE.Color(4, 4, 4), 0.6, M.glow); tailLight.position.set(-9.8, 1.9, 0); model.add(tailLight);

  // vapour cone at transonic speed
  const vapour = new THREE.Mesh(new THREE.LatheGeometry([[2.0, 3.6], [2.7, 2.0], [3.4, 0.2], [4.0, -1.6], [4.5, -3.2]].map(([r, x]) => new THREE.Vector2(r, x)), 40).rotateZ(Math.PI / 2), vapourMaterial());
  vapour.position.set(0, 2.0, 0); vapour.scale.set(1, 0.62, 1); vapour.visible = false; vapour.renderOrder = 6; model.add(vapour);

  // sweep fans and pivot pins (shown with labels)
  const fans = new THREE.Group(); fans.visible = false; model.add(fans);
  const fanMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.2, 2.8), transparent: true, opacity: 0.22, depthTest: false, side: THREE.DoubleSide, toneMapped: false });
  const overMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.6, 0.4), transparent: true, opacity: 0.25, depthTest: false, side: THREE.DoubleSide, toneMapped: false });
  const pinMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.2, 2.8), depthTest: false, toneMapped: false });
  for (const s of [1, -1]) {
    const grp = new THREE.Group(); grp.scale.z = s; grp.position.set(PIVOT.x, WING_Y + 0.25, 0); fans.add(grp);
    const fan = new THREE.Mesh(new THREE.RingGeometry(1.2, 7.4, 40, 1, (-90 - 68) * DEG, 48 * DEG).rotateX(-Math.PI / 2), fanMat); fan.position.z = PIVOT.z; fan.renderOrder = 9; grp.add(fan);
    const over = new THREE.Mesh(new THREE.RingGeometry(1.2, 7.4, 10, 1, (-90 - 75) * DEG, 7 * DEG).rotateX(-Math.PI / 2), overMat); over.position.z = PIVOT.z; over.renderOrder = 9; grp.add(over);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.7, 16), pinMat); pin.position.set(0, -0.25, PIVOT.z); pin.renderOrder = 10; grp.add(pin);
  }
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, PIVOT.z * 2, 10).rotateX(Math.PI / 2), pinMat);
  shaft.position.set(PIVOT.x, WING_Y, 0); shaft.renderOrder = 10; fans.add(shaft);

  // callouts
  const R = sides[0];
  const labels = !withLabels ? [] : [
    [R.pivot, [-3.2, 0.2, 5.2], 'Variable-sweep wing', '20° to 68° in flight, 75° parked'],
    [model, [PIVOT.x, WING_Y + 0.3, PIVOT.z], 'Wing pivot', 'Titanium box links both pivots'],
    [R.flap.group, [-0.3, 0, 2.2], 'Flaps and slats', 'Only with the wings fully forward'],
    [R.stab, [-0.6, 0.1, 3.6], 'All-moving tailplanes', 'Pitch, plus roll at high sweep'],
    [R.noz, [-0.6, 0.45, 0.2], 'Afterburning turbofans', 'Nozzles open wide in afterburner'],
    [hook, [-HOOK_L - 0.1, -0.1, 0], 'Arrestor hook', 'Catches a cross-deck wire'],
    [nose.bar, [1.2, 0, 0], 'Launch bar', 'Links the nose gear to the catapult'],
    [model, [4.3, 3.1, 0], 'Pilot and RIO', 'Tandem two-seat cockpit'],
  ].map(([parent, p, t, s]) => { const o = callout(t, s); o.position.set(...p); o.visible = false; parent.add(o); return o; });

  // force arrows live in world space
  const forces = new THREE.Group(); forces.visible = false;
  const arrows = { thrust: makeArrow(0x5fd4e6), lift: makeArrow(0x7be08a), weight: makeArrow(0xffa94d), ext: makeArrow(0xb48cff) };
  Object.values(arrows).forEach((a) => forces.add(a.group));

  let lastBank = 0, rollRate = 0;
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q = new THREE.Quaternion();
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

  function update(st, dt, time, o = {}) {
    root.position.set(st.pos.x, st.alt, st.pos.z);
    root.rotation.y = st.heading;
    pitchG.rotation.z = st.pitch;
    bankG.rotation.x = st.bank;
    if (dt > 0) { rollRate = lerp(rollRate, (st.bank - lastBank) / dt, Math.min(1, dt * 6)); lastBank = st.bank; }

    const sweep = st.sweep;
    const lockout = 1 - smooth(20.5, 22, sweep);       // high-lift devices only with the wings forward
    const flapAng = st.flap * lockout * 35 * DEG, slatAng = st.flap * lockout * 17 * DEG;
    const spoilerOk = sweep < 57;
    for (const [i, sd] of sides.entries()) {
      sd.pivot.rotation.y = -(sweep - 20) * DEG;
      sd.flap.group.quaternion.setFromAxisAngle(sd.flap.axis, flapAng);
      sd.slat.group.quaternion.setFromAxisAngle(sd.slat.axis, -slatAng);
      // tailplanes: symmetric for pitch, differential for roll
      const sym = -(st.alpha * 0.35) - 3 * DEG * st.kneel;
      const diff = Math.max(-10 * DEG, Math.min(10 * DEG, -rollRate * 0.5)) * (i === 0 ? 1 : -1);
      sd.stab.rotation.z = sym + diff;
      // spoilers rise on the down-going wing (port down = negative roll rate)
      const sp = spoilerOk ? clamp01((i === 0 ? rollRate : -rollRate) * 1.5) * 40 * DEG : 0;
      for (const s of sd.spoilers) { s.group.visible = sp > 0.01; s.group.quaternion.setFromAxisAngle(s.axis, -sp); }
      // nozzles open in afterburner
      const open = 1 + 0.16 * st.ab - 0.06 * (st.power * (1 - st.ab));
      sd.nozShell.scale.set(1, open, open);
      sd.core.material.color.setRGB(0.1 + 2.4 * st.ab + 0.25 * st.power * st.rpm, 0.07 + 1.1 * st.ab + 0.1 * st.power * st.rpm, 0.05 + 0.25 * st.ab);
      sd.plume.visible = st.ab > 0.02;
      sd.plume.scale.set(3.2 + 1.8 * st.ab, 1, 1);
      sd.plume.material.uniforms.uAb.value = st.ab;
      sd.plume.material.uniforms.uTime.value = time;
    }

    canopy.rotation.z = st.canopy * 22 * DEG;
    // gear cycle, symmetric in gear travel: the bay doors open, the legs move, the doors shut again.
    // They are closed with the gear fully down (only the strut doors on the legs show) and fully up.
    const doorOpen = smooth(0, 0.12, st.gear) * (1 - smooth(0.88, 1, st.gear));
    const fold = 1 - clamp01((st.gear - 0.15) / 0.7);
    const shown = st.gear > 0.06; // once the doors are mostly shut nothing should poke through the skin
    for (const d of doors) d.rotation.x = -85 * DEG * doorOpen;
    nose.g.visible = shown;
    nose.g.rotation.z = 1.6 * smooth(0, 1, fold);
    nose.leg.position.y = 0.33 * st.kneel;
    const barDown = Math.asin(Math.min(1, (NOSE.r + 0.25 - 0.33 * st.kneel - 0.03) / 1.25));
    nose.bar.rotation.z = lerp(65 * DEG, -barDown, st.launchBar);
    nose.indexer.visible = st.gear > 0.99 && st.wow < 0.5 && st.hook > 0.5;
    for (const m of mains) {
      m.g.visible = shown;
      m.g.rotation.z = Math.PI / 2 * smooth(0, 1, fold);
      m.hub.quaternion.setFromAxisAngle(m.axis, Math.PI / 2 * smooth(0.15, 0.85, fold));
    }
    hook.rotation.z = (st.hook * 31 + (st.wire > 0 ? 3 : 0)) * DEG;
    brakeUp.rotation.z = st.speedbrake * 55 * DEG;
    brakeDn.rotation.z = -st.speedbrake * 50 * DEG;

    const vap = st.wow < 0.5 ? Math.exp(-(((st.mach - 0.99) / 0.035) ** 2)) : 0;
    vapour.visible = vap > 0.01;
    vapour.material.uniforms.uAmt.value = vap;
    vapour.material.uniforms.uTime.value = time;

    const blink = (period, phase) => ((time + phase) % period) < 0.1 ? 1 : 0.05;
    const powered = st.rpm > 0.1 ? 1 : 0;
    beaconTop.material.opacity = powered * blink(1.2, 0);
    beaconBot.material.opacity = powered * blink(1.2, 0.6);
    tailLight.material.opacity = powered;
    for (const sd of sides) sd.side.children.forEach((c) => { if (c.isSprite) c.material.opacity = powered; });

    for (const l of labels) l.visible = !!o.labels;
    fans.visible = !!o.labels;

    forces.visible = !!o.forces;
    if (o.forces) {
      root.updateMatrixWorld(true);
      const W = 7;
      model.getWorldQuaternion(q);
      const fwdW = v2.copy(X).applyQuaternion(q);
      const thrust = st.rpm * (0.25 + 0.55 * st.power + 0.45 * st.ab);
      model.localToWorld(v1.set(-9.6, 1.9, 0));
      arrows.thrust.set(v1, fwdW.clone(), thrust * W * 1.1);
      const liftN = (1 - st.wow) * st.load;
      const upW = Y.clone().applyQuaternion(q);
      model.localToWorld(v1.set(-1.4, 3.0, 0));
      arrows.lift.set(v1, upW, liftN * W * 0.85);
      model.localToWorld(v1.set(-1.4, 1.0, 0));
      arrows.weight.set(v1, new THREE.Vector3(0, -1, 0), W * 0.85);
      // catapult pull at the launch bar, or arresting-wire pull at the hook
      const cat = st.v > 0.5 && st.a > 1 && st.wow > 0.5 ? st.a / 9.81 : 0;
      const trap = st.wire > 0 && st.a < -1 ? -st.a / 9.81 : 0;
      if (cat > 0) { model.localToWorld(v1.set(NOSE.x + 1.2, 0.4, 0)); arrows.ext.set(v1, fwdW.clone(), cat * W * 0.8); }
      else if (trap > 0) { hookTip.getWorldPosition(v1); arrows.ext.set(v1, fwdW.clone().negate(), trap * W * 0.8); }
      else arrows.ext.set(v1, fwdW, 0);
    }
  }

  function hookTipWorld(out) { return hookTip.getWorldPosition(out); }
  function mainWheelsWorld(out) { model.localToWorld(out[0].set(MAIN.x, 0.05, MAIN.z)); model.localToWorld(out[1].set(MAIN.x, 0.05, -MAIN.z)); return out; }
  function nozzleWorld(out) { out[0] = sides[0].noz.getWorldPosition(out[0] || new THREE.Vector3()); out[1] = sides[1].noz.getWorldPosition(out[1] || new THREE.Vector3()); return out; }

  return { root, forces, update, hookTipWorld, mainWheelsWorld, nozzleWorld, materials: M };
}
