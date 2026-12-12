import * as THREE from 'three';
import { DEG, clamp01, smooth, lerp, monotone } from '../../core/math.js';
import { loft, superRing, aerofoil2D, liftingSurface, glowTexture, mesh, wheel, makeLight, callout, makeArrow } from '../../core/geometry.js';
import { CHORD } from './timeline.js';

// Procedural Concorde. Axes: +X forward, +Y up, +Z starboard. Units: metres.
// Measured from a CC BY-SA three-view (see index.js) at 21.29 px per metre. Stations are given as
// d, the distance aft of the nose tip; model x = NOSE_X - d, so the main-gear bogies sit at x = 0.
// The plain white finish carries no operator markings.

export const NOSE_X = 37.25;
const X = (d) => NOSE_X - d;
const HINGE = { d: 7.0, y: 4.1 };                    // droop-nose hinge, under the front of the windscreen
const MAIN = { z: 3.85, r: 0.6, wb: 1.3 };           // bogie: track 7.7 m, wheelbase 1.3 m
const NOSE = { d: 18.86, r: 0.42 };
const CG = { x: 0.6, y: 5.3 };                       // nominal pivot for banking
export const cgX = (pct) => X(CHORD.le + pct / 100 * CHORD.len);

/* ---------------------------------------------------------------- materials */

// Clean painted skin: faint panel joints and rivet lines on near-white, with very little grime.
function skinTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#e9e9e9'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(0,0,0,${0.008 + Math.random() * 0.014})`;
    g.fillRect(Math.random() * S, Math.random() * S, 80 + Math.random() * 300, 60 + Math.random() * 200);
  }
  g.strokeStyle = 'rgba(40,44,48,0.22)'; g.lineWidth = 1.5;
  const cols = 6;
  for (let i = 0; i < cols; i++) {
    const x = i * S / cols + 1;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke();
    for (let r = 0; r < 2; r++) { const y = ((i * 131) % 300 + r * S / 2) % S; g.beginPath(); g.moveTo(x, y); g.lineTo(x + S / cols, y); g.stroke(); }
  }
  g.fillStyle = 'rgba(40,40,40,0.12)';
  for (let i = 0; i < cols; i++) for (let y = 5; y < S; y += 12) g.fillRect(i * S / cols + 6, y, 1.5, 1.5);
  const img = g.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 5; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

function makeMaterials() {
  const panel = skinTexture();
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.08, map: panel, ...extra });
  return {
    skin: std(0xf0f1ef),
    skinShade: std(0xd9dcdc),
    under: std(0xc9cdce, { roughness: 0.55 }),
    screen: new THREE.MeshPhysicalMaterial({ color: 0x16222a, roughness: 0.05, metalness: 0.2, clearcoat: 1, envMapIntensity: 1.4 }),
    window: new THREE.MeshStandardMaterial({ color: 0x1b252c, roughness: 0.15, metalness: 0.3 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.92 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc4cad0, roughness: 0.28, metalness: 0.95 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x23272a, roughness: 0.6, metalness: 0.35 }),
    nozzle: new THREE.MeshStandardMaterial({ color: 0x6d6862, roughness: 0.4, metalness: 0.85, side: THREE.DoubleSide }),
    opening: new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.8, side: THREE.DoubleSide }),
    ramp: new THREE.MeshStandardMaterial({ color: 0x8a9096, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }),
    glow: glowTexture(),
  };
}

/* -------------------------------------------------------------- fuselage */

// Side profile (top and bottom heights) and half-width against d. The top line between d = 7 and 8.3
// is the windscreen, normally hidden under the raised visor.
const BODY = {
  d: [6.4, 7.0, 7.6, 8.3, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 61, 61.66],
  yt: [5.42, 5.55, 5.9, 6.42, 6.51, 6.62, 6.76, 6.86, 7.0, 7.07, 7.09, 7.07, 7.02, 6.98, 6.95, 6.9, 6.83, 6.81, 6.79, 6.76, 6.72, 6.69, 6.65, 6.6, 6.58, 6.53, 6.46, 6.42, 6.33],
  yb: [4.2, 4.13, 4.1, 4.08, 4.04, 3.99, 3.97, 3.92, 3.88, 3.8, 3.78, 3.75, 3.71, 3.66, 3.62, 3.54, 3.46, 3.43, 3.43, 3.5, 3.72, 3.99, 4.3, 4.63, 5.0, 5.43, 5.87, 6.12, 6.3],
  hw: [0.85, 1.0, 1.06, 1.12, 1.15, 1.22, 1.29, 1.34, 1.41, 1.42, 1.43, 1.43, 1.43, 1.43, 1.43, 1.43, 1.42, 1.4, 1.35, 1.28, 1.18, 1.07, 0.95, 0.79, 0.62, 0.43, 0.22, 0.12, 0.03],
};
const BF = Object.fromEntries(['yt', 'yb', 'hw'].map((k) => [k, monotone(BODY.d, BODY[k])]));
// The drooping nose, d = 0..7, without the visor.
const NOSEP = {
  d: [0, 0.4, 1, 2, 3, 4, 5, 6, 7],
  yt: [4.51, 4.58, 4.68, 4.86, 5.02, 5.17, 5.31, 5.44, 5.55],
  yb: [4.51, 4.48, 4.45, 4.39, 4.32, 4.27, 4.21, 4.16, 4.13],
  hw: [0.01, 0.07, 0.15, 0.32, 0.48, 0.63, 0.76, 0.88, 1.0],
};
const NF = Object.fromEntries(['yt', 'yb', 'hw'].map((k) => [k, monotone(NOSEP.d, NOSEP[k])]));
// Outer line of the raised visor (and the smooth supersonic nose it makes).
const VISOR = { d: [3.0, 4, 5, 6, 7, 7.6, 8.3, 8.9], yt: [5.03, 5.3, 5.53, 5.82, 6.15, 6.3, 6.44, 6.51] };
const VF = monotone(VISOR.d, VISOR.yt);

const ringAt = (F, d, N = 48, n = [2.4, 2.2]) => {
  const yt = F.yt(d), yb = F.yb(d);
  return superRing(X(d), (yt + yb) / 2, 0, Math.max(0.005, (yt - yb) / 2), Math.max(0.005, F.hw(d)), n[0], n[1], N);
};
function stations(d0, d1, K, cosine = true) {
  const out = [];
  for (let k = 0; k <= K; k++) { const u = cosine ? 0.5 - 0.5 * Math.cos(Math.PI * k / K) : k / K; out.push(d0 + (d1 - d0) * u); }
  return out;
}
const uvBody = (u, _v, p) => [p.x * 0.12, u * 2.4];

function buildFuselage(M) {
  const g = new THREE.Group();
  const ds = [...stations(6.4, 9, 14, false), ...stations(9, 61.66, 110).slice(1)];
  g.add(mesh(loft(ds.map((d) => ringAt(BF, d)), { capStart: true, capEnd: true, smoothSeam: true, uv: uvBody }), M.skin));
  // windscreen panels: the upper part of the body between d = 7.05 and 8.3
  const screen = ds.filter((d) => d >= 7.0 && d <= 8.3).map((d) => {
    const r = [], yt = BF.yt(d), yb = BF.yb(d), cy = (yt + yb) / 2, hh = (yt - yb) / 2, hw = BF.hw(d);
    for (let i = 0; i <= 12; i++) {
      const th = (0.28 + 0.44 * i / 12) * Math.PI, s = Math.sin(th), c = Math.cos(th);
      r.push(new THREE.Vector3(X(d), cy + hh * 1.004 * s ** (2 / 2.4), hw * 1.006 * Math.sign(c) * Math.abs(c) ** (2 / 2.4)));
    }
    return r;
  });
  g.add(mesh(loft(screen, { closed: false, ref: new THREE.Vector3(X(7.6), 4.8, 0) }), M.screen, false));
  // flight-deck side windows and the rows of small cabin windows
  const winGeo = new THREE.PlaneGeometry(0.17, 0.25);
  const list = [];
  for (let d = 10.6; d < 44.5; d += 0.5) if (!(d > 12.2 && d < 13.4) && !(d > 26.0 && d < 27.6) && !(d > 31.2 && d < 33.6)) list.push(d);
  const im = new THREE.InstancedMesh(winGeo, M.window, list.length * 2);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 0, 1);
  let n = 0;
  for (const d of list) for (const s of [1, -1]) {
    const yt = BF.yt(d), yb = BF.yb(d), cy = (yt + yb) / 2, hh = (yt - yb) / 2, y = 6.28;
    const sv = (y - cy) / hh, c = (1 - Math.abs(sv) ** 2.4) ** (1 / 2.4), z = s * (BF.hw(d) * c + 0.012);
    q.setFromUnitVectors(up, new THREE.Vector3(0, 0.25, s).normalize());
    m4.compose(new THREE.Vector3(X(d), y, z), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(n++, m4);
  }
  g.add(im);
  for (const s of [1, -1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.32), M.window);
    side.position.set(X(8.95), 6.15, s * 1.08); side.rotation.set(0, s > 0 ? 0 : Math.PI, s * 0.25); side.rotation.order = 'YXZ'; g.add(side);
  }
  return g;
}

function buildNose(M) {
  const nose = new THREE.Group(); nose.position.set(X(HINGE.d), HINGE.y, 0);
  const local = (geo) => geo.translate(-X(HINGE.d), -HINGE.y, 0);
  const ds = stations(0, 7.0, 40);
  nose.add(mesh(local(loft(ds.map((d) => ringAt(NF, d, 40)), { capStart: true, capEnd: true, smoothSeam: true, uv: uvBody })), M.skin));
  const probe = mesh(new THREE.CylinderGeometry(0.02, 0.045, 0.7, 8).rotateZ(Math.PI / 2), M.metal);
  probe.position.set(X(0) + 0.3 - X(HINGE.d), 4.51 - HINGE.y, 0); nose.add(probe);

  // visor: a hood over the top of the nose, glazed at the back, that slides down to uncover the windscreen
  const visor = new THREE.Group(); nose.add(visor);
  const hood = (d0, d1, K, th0 = 0, th1 = 1, grow = 0) => stations(d0, d1, K, false).map((d) => {
    const inNose = d <= 7, yt = VF(d);
    const base = inNose ? (NF.yt(d) + NF.yb(d)) / 2 + 0.05 : (BF.yt(d) + BF.yb(d)) / 2 + 0.6;
    const hw = (inNose ? NF.hw(d) : BF.hw(d)) * 1.03 + 0.01;
    const r = [];
    for (let i = 0; i <= 16; i++) {
      const th = Math.PI * (th0 + (th1 - th0) * i / 16), s = Math.sin(th), c = Math.cos(th);
      r.push(new THREE.Vector3(X(d), base + (yt - base + grow) * s ** 0.75, (hw + grow) * Math.sign(c) * Math.abs(c) ** 0.85));
    }
    return r;
  });
  visor.add(mesh(local(loft(hood(3.0, 8.9, 22), { closed: false, ref: new THREE.Vector3(X(5), 4.6, 0) })), M.skin));
  // the visor's own windows: a pair of long, narrow panes either side of the centre line
  for (const [a0, a1] of [[0.3, 0.44], [0.56, 0.7]]) {
    visor.add(mesh(local(loft(hood(6.1, 8.5, 6, a0, a1, 0.012), { closed: false, ref: new THREE.Vector3(X(7), 4.8, 0) })), M.screen, false));
  }
  return { nose, visor };
}

/* ------------------------------------------------------------------ wing */

// Ogival planform (starboard), from the top view: leading edge d against half-span, trailing edge,
// elevon hinge line at d = 45.21, and the chord-plane height (the outer wing droops).
const LE = monotone([0, 1.0, 1.43, 1.55, 2.07, 2.58, 3.08, 3.69, 4.3, 5.03, 5.82, 6.79, 8.01, 9.39, 10.73, 11.88, 12.59, 12.75, 12.8],
  [14.2, 15.9, 17.0, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40, 42, 44, 45, 46.0]);
const TE = monotone([0, 4, 7, 9, 11, 12, 12.5, 12.7, 12.8], [47.75, 47.5, 47.2, 47.06, 46.88, 46.67, 46.36, 46.24, 46.1]);
const WY = monotone([0, 4, 6, 8, 10, 12, 12.8], [4.32, 4.3, 4.2, 3.99, 3.72, 3.44, 3.32]);
const HINGE_D = 45.21;
const TIP = 12.8;
const ELEVONS = [[1.55, 3.6], [7.12, 9.3], [9.3, 12.4]];

const wingStation = (z) => {
  const dle = LE(z), dte = Math.max(dle + 0.25, TE(z));
  const t = lerp(0.028, 0.024, z / TIP);
  return { z, xLE: X(dle), chord: dte - dle, y: WY(z), t };
};
// A piece of the wing between spans z0 and z1 and chord fractions f0(z)..f1(z), lofted from aerofoil sections.
function wingPiece(z0, z1, f0, f1, K = 6) {
  const N = 14, rings = [];
  for (let k = 0; k <= K; k++) {
    const z = z0 + (z1 - z0) * k / K, s = wingStation(z);
    rings.push(aerofoil2D(f0(z), f1(z), s.t, 0, N).map(([xc, y]) => new THREE.Vector3(s.xLE - xc * s.chord, s.y + y * s.chord, z)));
  }
  return loft(rings, { capStart: true, capEnd: true, uv: (u, v, p) => [p.x * 0.12, p.z * 0.12] });
}
const hingeFrac = (z) => { const s = wingStation(z); return clamp01((HINGE_D - LE(z)) / s.chord); };

function buildWingSide(sign, M) {
  const side = new THREE.Group(); side.scale.z = sign;
  const zero = () => 0, one = () => 1;
  // fixed wing: full chord where there are no elevons, forward of the hinge where there are
  const spans = [[0, 1.55, true], [1.55, 3.6, false], [3.6, 7.12, true], [7.12, 9.3, false], [9.3, 12.4, false], [12.4, TIP - 0.02, true]];
  for (const [z0, z1, full] of spans) side.add(mesh(wingPiece(z0, z1, zero, full ? one : hingeFrac, full && z1 > 12 ? 4 : 8), M.skin));
  // elevons, hinged on their leading edge
  const elevons = ELEVONS.map(([z0, z1]) => {
    const geo = wingPiece(z0 + 0.03, z1 - 0.03, hingeFrac, one, 4);
    const p0 = new THREE.Vector3(X(HINGE_D), WY(z0), z0), p1 = new THREE.Vector3(X(HINGE_D), WY(z1), z1);
    geo.translate(-p0.x, -p0.y, -p0.z);
    const g = new THREE.Group(); g.position.copy(p0); g.add(mesh(geo, M.skinShade)); side.add(g);
    return { group: g, axis: p1.sub(p0).normalize() };
  });

  // nacelle: two engines side by side under the wing, with raked rectangular intakes
  const NAC = { zc: 5.38, hw: 1.74, d0: 35.8, d1: 46.9, top: 4.06 };
  const nb = monotone([35.8, 37, 38, 41, 44, 46.9], [2.68, 2.62, 2.6, 2.48, 2.38, 2.42]);
  const nacelleRing = (d, inset = 0) => {
    const yb = nb(d) + inset, yt = NAC.top - inset * 0.3;
    return superRing(X(d), (yt + yb) / 2, NAC.zc, (yt - yb) / 2, NAC.hw - inset, 5, 6, 44);
  };
  const ds = stations(NAC.d0, NAC.d1, 28, false);
  const rings = ds.map((d) => nacelleRing(d));
  const rake = (r) => { for (const p of r) p.x += 1.1 * (p.y - 2.6) / 1.46 - 0.2; return r; }; // top lip further forward
  rake(rings[0]);
  const nacelle = new THREE.Group(); side.add(nacelle);
  nacelle.add(mesh(loft(rings, { smoothSeam: true, uv: uvBody }), M.under));
  // intake mouths with the splitter, and the ramps in their roofs
  const lip = rake(nacelleRing(NAC.d0)), inner = rake(nacelleRing(NAC.d0, 0.07)).map((p) => p.clone().setX(p.x - 1.4));
  nacelle.add(mesh(loft([lip, inner], { capEnd: true }), M.opening, false));
  const splitter = mesh(new THREE.BoxGeometry(2.2, 1.32, 0.06), M.under); splitter.position.set(X(36.9) + 0.2, 3.32, NAC.zc); nacelle.add(splitter);
  const ramps = [];
  for (const dz of [-0.87, 0.87]) {
    const r = new THREE.Group(); r.position.set(X(37.1), 3.92, NAC.zc + dz); nacelle.add(r);
    r.add(mesh(new THREE.BoxGeometry(2.4, 0.03, 1.5).translate(-1.2, 0, 0), M.ramp, false));
    ramps.push(r);
  }
  // spill (dump) doors in the floor of the intakes
  const spill = [];
  for (const dz of [-0.87, 0.87]) {
    const s = new THREE.Group(); s.position.set(X(39.3), nb(39.3) - 0.005, NAC.zc + dz); nacelle.add(s);
    s.add(mesh(new THREE.BoxGeometry(1.1, 0.03, 1.2).translate(-0.55, 0, 0), M.skinShade));
    spill.push(s);
  }

  // engines: nozzles, secondary-nozzle buckets and reheat plumes
  const engines = [-0.87, 0.87].map((dz) => {
    const e = new THREE.Group(); e.position.set(X(46.9), 3.2, NAC.zc + dz); nacelle.add(e);
    e.add(mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.5, 28, 1, true).rotateZ(Math.PI / 2).translate(-0.2, 0, 0), M.nozzle));
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.55, 28).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a1410, toneMapped: false }));
    core.position.x = -0.3; e.add(core);
    // two eyelids, hinged at the top and bottom of the nozzle exit
    const buckets = [1, -1].map((s) => {
      const b = new THREE.Group(); b.position.set(-0.42, s * 0.64, 0); e.add(b);
      const shell = new THREE.CylinderGeometry(0.66, 0.66, 0.95, 20, 1, true, s > 0 ? 0 : Math.PI, Math.PI).rotateZ(Math.PI / 2).translate(-0.47, -s * 0.64, 0);
      b.add(mesh(shell, M.nozzle));
      return { b, s };
    });
    const plume = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.56, 1, 24, 12, true).rotateZ(Math.PI / 2).translate(-0.5, 0, 0), flameMaterial());
    plume.position.x = -0.6; plume.renderOrder = 5; e.add(plume);
    return { e, core, buckets, plume };
  });

  // main gear: four-wheel bogie on a leg that swings inboard into the wing and fuselage
  const gear = new THREE.Group(); gear.position.set(0.25, 3.95, MAIN.z); side.add(gear);
  const legLen = 3.95 - MAIN.r;
  const strut = mesh(new THREE.CylinderGeometry(0.13, 0.15, legLen, 12), M.metal); strut.position.y = -legLen / 2; gear.add(strut);
  const brace = mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), M.metal); brace.position.set(0, -1.1, -0.55); brace.rotation.x = -0.5; gear.add(brace);
  const bogie = new THREE.Group(); bogie.position.set(-0.25, -legLen, 0); gear.add(bogie);
  bogie.add(mesh(new THREE.BoxGeometry(MAIN.wb + 0.3, 0.16, 0.16), M.metal));
  for (const x of [-MAIN.wb / 2, MAIN.wb / 2]) for (const z of [-0.36, 0.36]) { const w = wheel(MAIN.r, 0.38, M.tyre, M.metal); w.position.set(x, 0, z); bogie.add(w); }

  // wingtip light
  const nav = makeLight(sign > 0 ? new THREE.Color(0.3, 4, 0.8) : new THREE.Color(5, 0.3, 0.25), 1.2, M.glow);
  nav.position.set(X(46.1), WY(TIP) + 0.05, TIP - 0.05); side.add(nav);

  return { side, elevons, nacelle, ramps, spill, engines, gear, nav };
}

function flameMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uAb: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform float uAb, uTime; varying vec2 vUv;
      void main(){
        float along = 1.0 - vUv.y, d = 1.0 - along;   // along: 1 at the nozzle
        float diamonds = 0.6 + 0.4 * cos(d * 30.0 - uTime * 2.0);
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

// Misty spiral for the leading-edge vortices on approach (they show in humid air).
function vortexMaterial() {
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
        float sw = vUv.x * 6.2832 * 3.0 + vUv.y * 40.0 - uTime * 14.0;
        float a = n(vec2(vUv.x * 14.0 + vUv.y * 12.0 - uTime * 2.0, vUv.y * 30.0 - uTime * 6.0)) * (0.55 + 0.45 * sin(sw));
        float band = smoothstep(0.0, 0.2, vUv.y) * (1.0 - smoothstep(0.7, 1.0, vUv.y));
        gl_FragColor = vec4(vec3(0.95), uAmt * band * smoothstep(0.3, 0.8, a) * 0.5);
      }`,
  });
}

/* --------------------------------------------------------------- tail */

function buildFin(M) {
  const g = new THREE.Group();
  const leD = monotone([6.8, 7.56, 8.29, 9.44, 11.25, 12.0], [43.5, 46, 48, 50, 52, 53.4]);
  const teD = (y) => lerp(58.2, 56.6, (y - 6.8) / 5.2);
  const ys = stations(6.6, 12.0, 14, false);
  const st = (y) => ({ z: y, xLE: X(leD(Math.max(6.8, y))), chord: teD(y) - leD(Math.max(6.8, y)), t: 0.045 });
  const fin = liftingSurface(ys.map((y) => st(y)), { c1: 0.86, N: 18 });
  fin.rotateX(-Math.PI / 2); g.add(mesh(fin, M.skin));
  const rudders = [];
  for (const [y0, y1] of [[7.0, 9.4], [9.4, 11.9]]) {
    const geo = liftingSurface([st(y0), st(y1)], { c0: 0.86, c1: 1, N: 6, t: 0.045 });
    geo.rotateX(-Math.PI / 2);
    const hx = X(leD(y0)) - 0.86 * (teD(y0) - leD(y0));
    geo.translate(-hx, 0, 0);
    const r = new THREE.Group(); r.position.x = hx; r.add(mesh(geo, M.skinShade)); g.add(r); rudders.push(r);
  }
  return { g, rudders };
}

/* ------------------------------------------------------------------ public */

export function createConcorde({ labels: withLabels = true } = {}) {
  const M = makeMaterials();
  const root = new THREE.Group(); root.name = 'concorde';
  const pitchG = new THREE.Group(); root.add(pitchG);                     // pivot on the main wheels
  const bankG = new THREE.Group(); bankG.position.set(CG.x, CG.y, 0); pitchG.add(bankG);
  const model = new THREE.Group(); model.position.set(-CG.x, -CG.y, 0); bankG.add(model);

  model.add(buildFuselage(M));
  const { nose, visor } = buildNose(M); model.add(nose);
  const sides = [1, -1].map((s) => { const b = buildWingSide(s, M); model.add(b.side); return b; });
  const fin = buildFin(M); model.add(fin.g);

  // nose gear (folds forward) and tail bumper
  const noseGear = new THREE.Group(); noseGear.position.set(X(NOSE.d), 3.85, 0); model.add(noseGear);
  const nLen = 3.85 - NOSE.r;
  const nStrut = mesh(new THREE.CylinderGeometry(0.1, 0.11, nLen, 12), M.metal); nStrut.position.y = -nLen / 2; noseGear.add(nStrut);
  for (const s of [-1, 1]) { const w = wheel(NOSE.r, 0.26, M.tyre, M.metal); w.position.set(0, -nLen, s * 0.24); noseGear.add(w); }
  const taxiLight = makeLight(new THREE.Color(4, 4, 3.6), 1.1, M.glow); taxiLight.position.set(0.15, -nLen * 0.55, 0); noseGear.add(taxiLight);
  const tail = new THREE.Group(); tail.position.set(X(55), BF.yb(55), 0); model.add(tail);
  const tStrut = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 8), M.metal); tStrut.position.y = -0.27; tail.add(tStrut);
  for (const s of [-1, 1]) { const w = wheel(0.13, 0.08, M.tyre, M.metal); w.position.set(0, -0.58, s * 0.08); tail.add(w); }

  // lights
  const beaconTop = makeLight(new THREE.Color(6, 0.4, 0.3), 1.1, M.glow); beaconTop.position.set(X(30), 7.0, 0); model.add(beaconTop);
  const beaconBot = makeLight(new THREE.Color(6, 0.4, 0.3), 1.1, M.glow); beaconBot.position.set(X(25), 3.66, 0); model.add(beaconBot);
  const tailLight = makeLight(new THREE.Color(4, 4, 4), 0.9, M.glow); tailLight.position.set(X(61.7), 6.32, 0); model.add(tailLight);

  // leading-edge vortices: cones from the wing apex, along and above each leading edge
  const vortices = [1, -1].map((s) => {
    const a = new THREE.Vector3(X(18.5), 4.75, s * 1.6), b = new THREE.Vector3(X(44), 4.6, s * 11.3);
    const len = a.distanceTo(b);
    const geo = new THREE.CylinderGeometry(1.5, 0.12, len, 24, 16, true).translate(0, len / 2, 0);
    const v = new THREE.Mesh(geo, vortexMaterial());
    v.position.copy(a); v.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    v.position.y += 0.35; v.visible = false; v.renderOrder = 6; model.add(v);
    return v;
  });

  // trim tanks (shown with labels): forward tanks 9 and 10 and tail tank 11, filling and emptying
  const tankMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.6, 2.2), transparent: true, opacity: 0.16, depthTest: false, toneMapped: false });
  const fuelMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.5, 0.4), transparent: true, opacity: 0.55, depthTest: false, toneMapped: false });
  const tanks = new THREE.Group(); tanks.visible = false; model.add(tanks);
  const tank = (d0, d1, y0, y1, hw) => {
    const t = new THREE.Group(); t.position.set(X(d1), y0, 0);
    const shell = new THREE.Mesh(new THREE.BoxGeometry(d1 - d0, y1 - y0, hw * 2).translate((d1 - d0) / 2, (y1 - y0) / 2, 0), tankMat); shell.renderOrder = 11;
    const fill = new THREE.Mesh(new THREE.BoxGeometry(d1 - d0 - 0.1, y1 - y0 - 0.1, hw * 2 - 0.1).translate((d1 - d0) / 2, (y1 - y0) / 2, 0), fuelMat); fill.renderOrder = 12;
    t.add(shell, fill); tanks.add(t);
    return { t, fill };
  };
  const tankFwd = tank(18.5, 23.0, 3.9, 4.6, 2.6);
  const tankAft = tank(47.5, 53.5, 4.0, 5.6, 0.75);

  // callouts
  const R = sides[0];
  const labels = !withLabels ? [] : [
    [nose, [-2.6, 1.6, 0], 'Droop nose and visor', 'Nose 0°, 5° or 12.5°; visor up for Mach 2'],
    [R.nacelle, [X(37.6), 2.65, 5.38 + 1.8], 'Variable intakes', 'Ramps move with Mach to hold the shocks'],
    [R.engines[1].e, [-0.9, 0.7, 0.5], 'Secondary nozzle buckets', '21° subsonic, open supersonic, 73° reverse'],
    [R.engines[0].e, [-1.6, -0.6, -0.4], 'Reheat', 'Take-off and Mach 0.95 to 1.7 only'],
    [model, [X(33), 4.6, 8.2], 'Ogival delta wing', 'No flaps: vortex lift at high angle of attack'],
    [R.elevons[2].group, [-1.0, 0.1, 2.4], 'Elevons', 'Six surfaces for pitch and roll'],
    [model, [X(50.5), 5.6, 0], 'Trim tanks', 'Fuel moves fore and aft to balance'],
    [model, [X(26), 7.15, 0], 'Thermal expansion', 'Fuselage grows some 15-30 cm at Mach 2'],
  ].map(([parent, p, t, s]) => { const o = callout(t, s); o.position.set(...p); o.visible = false; parent.add(o); return o; });

  // forces and the CG / centre-of-pressure markers live in world space
  const forces = new THREE.Group(); forces.visible = false;
  const arrows = {
    thrust: [makeArrow(0x5fd4e6, 1.8), makeArrow(0x5fd4e6, 1.8)],
    lift: makeArrow(0x7be08a, 2.2), weight: makeArrow(0xffa94d, 2.2),
  };
  [...arrows.thrust, arrows.lift, arrows.weight].forEach((a) => forces.add(a.group));
  const markerMat = (c) => new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true, toneMapped: false });
  const cgMark = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), markerMat(0xffa94d)); cgMark.renderOrder = 21;
  const cpMark = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.16, 10, 28), markerMat(0x7be08a)); cpMark.renderOrder = 21;
  forces.add(cgMark, cpMark);
  const thrustCol = new THREE.Color(), dryCol = new THREE.Color(0x5fd4e6), rhCol = new THREE.Color(0xff6b4a);

  let lastBank = 0, rollRate = 0, lastPitch = 0, pitchRate = 0;
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q = new THREE.Quaternion();
  const XA = new THREE.Vector3(1, 0, 0), YA = new THREE.Vector3(0, 1, 0);

  function update(st, dt, time, o = {}) {
    root.position.set(st.pos.x, st.alt, st.pos.z);
    root.rotation.y = st.heading;
    pitchG.rotation.z = st.pitch;
    bankG.rotation.x = st.bank;
    if (dt > 0) {
      rollRate = lerp(rollRate, (st.bank - lastBank) / dt, Math.min(1, dt * 6)); lastBank = st.bank;
      pitchRate = lerp(pitchRate, (st.pitch - lastPitch) / dt, Math.min(1, dt * 4)); lastPitch = st.pitch;
    }

    // nose and visor
    nose.rotation.z = -st.nose * DEG;
    visor.position.set(0.18 * (1 - st.visor), -0.64 * (1 - st.visor), 0);

    // elevons: trim with the CG-CP offset, a little up-elevon at high angle of attack, roll from roll rate
    const trim = -(st.cp - st.cg) * 1.2 * DEG - st.alpha * 0.18 + Math.max(-6 * DEG, Math.min(6 * DEG, -pitchRate * 1.5));
    const parked = st.wow > 0.5 && st.rpm < 0.25;
    for (const [i, sd] of sides.entries()) {
      for (const [j, e] of sd.elevons.entries()) {
        const roll = Math.max(-8 * DEG, Math.min(8 * DEG, rollRate * 0.6)) * (i === 0 ? 1 : -1) * (j === 0 ? 0.4 : 1);
        e.group.quaternion.setFromAxisAngle(e.axis, parked ? 4 * DEG : trim + roll); // drooped when the hydraulics are off
      }
      for (const r of sd.ramps) r.rotation.z = st.ramps * 9 * DEG;
      for (const s of sd.spill) s.rotation.z = st.spill * 30 * DEG;
      for (const en of sd.engines) {
        for (const b of en.buckets) b.b.rotation.z = b.s * st.bucket * DEG;
        en.core.material.color.setRGB(0.1 + 2.4 * st.reheat + 0.3 * st.power * st.rpm, 0.07 + 1.1 * st.reheat + 0.12 * st.power * st.rpm, 0.05 + 0.25 * st.reheat);
        en.plume.visible = st.reheat > 0.02;
        en.plume.scale.set(4.5 + 3 * st.reheat, 1 + 0.15 * st.reheat, 1 + 0.15 * st.reheat);
        en.plume.material.uniforms.uAb.value = st.reheat;
        en.plume.material.uniforms.uTime.value = time;
      }
    }
    for (const r of fin.rudders) r.rotation.y = 0;

    // gear: legs swing inboard (mains) and forward (nose); hidden once stowed
    const fold = 1 - clamp01((st.gear - 0.1) / 0.8), shown = st.gear > 0.04;
    for (const sd of sides) { sd.gear.visible = shown; sd.gear.rotation.x = Math.PI / 2 * smooth(0, 1, fold); }
    noseGear.visible = shown; noseGear.rotation.z = 1.62 * smooth(0, 1, fold);
    tail.visible = shown; tail.rotation.z = -1.4 * smooth(0, 1, fold);
    taxiLight.visible = st.rpm > 0.1 && (st.wow > 0.5 || st.alt < 600);

    const vort = (1 - st.wow) * smooth(8, 12, st.alpha / DEG) * (1 - smooth(800, 2000, st.alt));
    for (const v of vortices) { v.visible = vort > 0.01; v.material.uniforms.uAmt.value = vort; v.material.uniforms.uTime.value = time; }

    const blink = (period, phase) => ((time + phase) % period) < 0.1 ? 1 : 0.05;
    const powered = st.rpm > 0.1 ? 1 : 0;
    beaconTop.material.opacity = powered * blink(1.3, 0);
    beaconBot.material.opacity = powered * blink(1.3, 0.65);
    tailLight.material.opacity = powered;
    for (const sd of sides) sd.nav.material.opacity = powered;

    for (const l of labels) l.visible = !!o.labels;
    tanks.visible = !!o.labels;
    tankFwd.fill.scale.y = Math.max(0.02, 1 - st.trimAft);
    tankAft.fill.scale.y = Math.max(0.02, st.trimAft);

    forces.visible = !!o.forces;
    if (o.forces) {
      root.updateMatrixWorld(true);
      const W = 16;
      model.getWorldQuaternion(q);
      const fwdW = v2.copy(XA).applyQuaternion(q);
      const thrust = st.rpm * (0.15 + 0.6 * st.power + 0.3 * st.reheat) * (1 - st.reverse);
      thrustCol.copy(dryCol).lerp(rhCol, st.reheat);
      sides.forEach((sd, i) => {
        model.localToWorld(v1.set(X(49), 3.2, (i === 0 ? 1 : -1) * 5.38));
        arrows.thrust[i].set(v1, fwdW.clone(), thrust * W * 0.8);
        for (const c of arrows.thrust[i].group.children) c.material.color.copy(thrustCol);
      });
      const upW = YA.clone().applyQuaternion(q);
      const xcg = cgX(st.cg), xcp = cgX(st.cp);
      model.localToWorld(v1.set(xcp, 7.6, 0));
      arrows.lift.set(v1, upW, (1 - st.wow) * st.load * W);
      model.localToWorld(cpMark.position.set(xcp, 5.3, 0));
      cpMark.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(XA, Math.PI / 2));
      model.localToWorld(cgMark.position.set(xcg, 5.3, 0));
      model.localToWorld(v1.set(xcg, 3.0, 0));
      arrows.weight.set(v1, new THREE.Vector3(0, -1, 0), W * (st.mass / 185));
    }
  }

  function mainWheelsWorld(out) { model.localToWorld(out[0].set(0, 0.05, MAIN.z)); model.localToWorld(out[1].set(0, 0.05, -MAIN.z)); return out; }
  function nozzlesWorld(out) { let k = 0; for (const sd of sides) for (const en of sd.engines) { out[k] = en.e.getWorldPosition(out[k] || new THREE.Vector3()); k++; } return out; }

  return { root, forces, update, mainWheelsWorld, nozzlesWorld, materials: M };
}
