import * as THREE from 'three';
import { DEG, clamp01, smooth, lerp, monotone } from '../../core/math.js';
import { loft, superRing, liftingSurface, panelTexture, glowTexture, mesh, wheel, makeLight, callout, makeArrow } from '../../core/geometry.js';
import { MAIN_X, W_LBF } from './timeline.js';

// Procedural F-35B. Axes: +X forward, +Y up, +Z starboard. Units: metres. Origin on the ground.
// Outlines were measured from the public-domain JSF Program Office side, top and front views
// (see index.js) at 178.6 px per metre, nose tip at x = 8.0. Those drawings have no gear: their
// belly line sits BELLY above the ground here, which gives the published 4.36 m height to the fin tips.

export const NOSE_X = 8.0;
export const BELLY = 0.89;
const MAIN = { x: MAIN_X, z: 1.3, r: 0.38 };
const NOSE = { x: 4.4, r: 0.3 };
const CG = { x: -0.9, y: 1.8 };
export const FAN = { x: 2.9, r: 0.62 };                     // lift fan, 1.27 m across
export const ROLL_POST = { x: -1.6, z: 2.9 };
const NOZ = { x: -4.6, y: 1.9, r: 0.58, seg: 0.42 };     // three-bearing swivel module: first joint, duct radius, segment length

/* ---------------------------------------------------------------- materials */

function makeMaterials() {
  const panel = panelTexture({ cols: 6, lineAlpha: 0.22 });
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.12, map: panel, ...extra });
  return {
    skin: std(0x7d858c),
    skinDark: std(0x6c747b),
    edge: std(0x5f666c, { roughness: 0.6 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xb59a5c, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.55, envMapIntensity: 1.8, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide, depthWrite: false }),
    frame: new THREE.MeshStandardMaterial({ color: 0x5d646b, roughness: 0.5, metalness: 0.3 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.92 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc4cad0, roughness: 0.28, metalness: 0.95 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x23272a, roughness: 0.6, metalness: 0.35 }),
    bay: new THREE.MeshStandardMaterial({ color: 0x2c3034, roughness: 0.8, metalness: 0.2, side: THREE.DoubleSide }),
    nozzle: new THREE.MeshStandardMaterial({ color: 0x575049, roughness: 0.45, metalness: 0.8, side: THREE.DoubleSide }),
    fan: new THREE.MeshStandardMaterial({ color: 0x9aa1a6, roughness: 0.35, metalness: 0.85, side: THREE.DoubleSide }),
    opening: new THREE.MeshBasicMaterial({ color: 0x070809, side: THREE.DoubleSide }),
    intake: new THREE.MeshStandardMaterial({ color: 0x202428, roughness: 0.9, metalness: 0.1, side: THREE.DoubleSide }),
    pilot: new THREE.MeshStandardMaterial({ color: 0x4f5a3c, roughness: 0.85 }),
    helmet: new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.4 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.7 }),
    xray: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.0, 2.6), transparent: true, opacity: 0.35, depthTest: false, toneMapped: false }),
    clutchOff: new THREE.Color(0.6, 0.65, 0.7), clutchOn: new THREE.Color(3, 2, 0.4),
    glow: glowTexture(),
  };
}

/* ------------------------------------------------------------------- body */

// Fuselage: half width and top and bottom heights (above the drawing's belly line) against x.
const BODY = {
  x: [8.0, 7.75, 7.5, 7.0, 6.5, 6.0, 5.5, 5.0, 4.5, 4.0, 3.75, 3.0, 2.0, 1.0, 0.0, -1.0, -2.0, -3.0, -3.5, -4.0, -4.6, -5.2, -5.75],
  hw: [0.02, 0.13, 0.26, 0.46, 0.53, 0.58, 0.65, 0.7, 0.76, 0.83, 0.88, 1.0, 1.12, 1.25, 1.4, 1.5, 1.55, 1.55, 1.5, 1.42, 1.22, 0.95, 0.72],
  yt: [0.87, 0.98, 1.09, 1.25, 1.38, 1.47, 1.56, 1.62, 1.7, 1.95, 2.17, 2.13, 2.1, 2.06, 1.97, 1.94, 1.91, 1.89, 1.88, 1.82, 1.7, 1.55, 1.42],
  yb: [0.87, 0.73, 0.63, 0.46, 0.28, 0.31, 0.3, 0.28, 0.25, 0.23, 0.21, 0.18, 0.07, 0.02, 0.01, 0, 0, 0.01, 0.03, 0.07, 0.16, 0.3, 0.44],
  nt: [2, 2, 2, 2.1, 2.2, 2.3, 2.4, 2.4, 2.4, 2.5, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 2.5, 2.4, 2.3],
  nb: [2, 2, 2.2, 2.6, 3, 3.2, 3.4, 3.4, 3.4, 3.4, 3.4, 3.4, 3.4, 3.4, 3.4, 3.4, 3.4, 3.4, 3.4, 3.2, 3, 2.6, 2.3],
};
const BF = Object.fromEntries(['hw', 'yt', 'yb', 'nt', 'nb'].map((k) => [k, monotone(BODY.x, BODY[k])]));
// height of the upper skin above the ground at (x, z)
function topY(x, z) {
  const yt = BF.yt(x) + BELLY, yb = BF.yb(x) + BELLY, hw = BF.hw(x), n = BF.nt(x);
  const f = Math.max(0, 1 - Math.abs(z / hw) ** n) ** (1 / n);
  return (yt + yb) / 2 + (yt - yb) / 2 * f;
}
function bottomY(x, z) {
  const yt = BF.yt(x) + BELLY, yb = BF.yb(x) + BELLY, hw = BF.hw(x), n = BF.nb(x);
  const f = Math.max(0, 1 - Math.abs(z / hw) ** n) ** (1 / n);
  return (yt + yb) / 2 - (yt - yb) / 2 * f;
}

function stationRings(x0, x1, K, ringAt) {
  const rings = [];
  for (let k = 0; k <= K; k++) { const u = 0.5 - 0.5 * Math.cos(Math.PI * k / K); rings.push(ringAt(x0 + (x1 - x0) * u)); }
  return rings;
}

function buildBody(M) {
  const ring = (x) => {
    const yt = BF.yt(x) + BELLY, yb = BF.yb(x) + BELLY;
    return superRing(x, (yt + yb) / 2, 0, (yt - yb) / 2, BF.hw(x), BF.nt(x), BF.nb(x), 64);
  };
  const g = new THREE.Group();
  g.add(mesh(loft(stationRings(-5.75, 8.0, 110, ring), { capStart: true, capEnd: true, smoothSeam: true, uv: (u, _v, p) => [p.x * 0.2, u * 1.8] }), M.skin));
  return g;
}

// A thin panel that follows the upper (or lower) skin over x0..x1, z0..z1, lifted by `off`.
function skinPatch(x0, x1, z0, z1, off, upper = true, N = 10) {
  const P = [], I = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = lerp(x0, x1, j / N), z = lerp(z0, z1, i / N);
    P.push(x, upper ? topY(x, z) + off : bottomY(x, z) - off, z);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; I.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I); geo.computeVertexNormals();
  return geo;
}

// Intake nacelles either side of the cockpit, from the inlet lip back into the wing root.
function buildIntake(M) {
  const T = { x: [3.9, 3.3, 2.4, 1.2, 0, -1.5], zc: [1.22, 1.22, 1.2, 1.18, 1.15, 1.1], hw: [0.36, 0.4, 0.43, 0.45, 0.45, 0.4], yb: [0.39, 0.33, 0.24, 0.16, 0.12, 0.1], yt: [1.28, 1.4, 1.55, 1.68, 1.72, 1.75] };
  const F = Object.fromEntries(['zc', 'hw', 'yb', 'yt'].map((k) => [k, monotone(T.x, T[k])]));
  // the lip is raked back above and below its leading point, a chevron in side view
  const rake = (r, x) => {
    const yb = F.yb(x) + BELLY, yt = F.yt(x) + BELLY, mid = (yb + yt) / 2, hh = (yt - yb) / 2, w = clamp01((x - 3.3) / 0.6);
    for (const p of r) p.x -= 0.5 * w * Math.min(1, Math.abs(p.y - mid) / hh);
    return r;
  };
  const ring = (x, inset = 0) => { const yb = F.yb(x) + BELLY, yt = F.yt(x) + BELLY; return rake(superRing(x, (yb + yt) / 2, F.zc(x), (yt - yb) / 2 - inset, F.hw(x) - inset, 3.5, 3.5, 36), x); };
  const g = new THREE.Group();
  g.add(mesh(loft(stationRings(-1.5, 3.9, 40, (x) => ring(x)), { smoothSeam: true, uv: (u, _v, p) => [p.x * 0.2, u] }), M.skin));
  const lip = ring(3.9), inner = ring(3.9, 0.07).map((p) => p.clone().setX(p.x - 0.8));
  g.add(mesh(loft([lip, inner], { capEnd: true }), M.intake, false));
  return g;
}

// Canopy: one-piece bubble, hinged at the front and lifting at the rear.
const CAN = { x: [6.15, 5.9, 5.5, 5.0, 4.5, 4.1, 3.8], top: [1.5, 1.75, 1.99, 2.17, 2.22, 2.2, 2.12], hw: [0.3, 0.45, 0.55, 0.6, 0.6, 0.55, 0.42] };
const CF = Object.fromEntries(['top', 'hw'].map((k) => [k, monotone(CAN.x, CAN[k])]));
function canopyRing(x, inflate = 0) {
  const base = topY(x, 0) - 0.12, top = CF.top(x) + BELLY + inflate, hw = CF.hw(x) + inflate, r = [], N = 24;
  for (let i = 0; i <= N; i++) { const th = Math.PI * i / N, c = Math.cos(th), s = Math.sin(th); r.push(new THREE.Vector3(x, base + (Math.max(top, base + 0.02) - base) * s ** 0.75, hw * Math.sign(c) * Math.abs(c) ** 0.8)); }
  return r;
}

/* ------------------------------------------------------------- wings, tails */

// wing leading and trailing edges (34° and -14° sweep), measured span station by station from the top view
const LE = (z) => -0.39 - 0.68 * (z - 3.0);
const TE = (z) => -3.86 + 0.25 * (z - 4.0);
const WING_Y = (z) => lerp(2.19, 2.03, (z - 1.2) / (5.34 - 1.2));
const wingAt = (z, t = 0.05) => ({ z, xLE: LE(z), chord: LE(z) - TE(z), y: WING_Y(z), t });

function hinged(z0, z1, c0, c1, mat) {
  const s0 = wingAt(z0), s1 = wingAt(z1);
  const geo = liftingSurface([s0, s1], { c0, c1, N: 8 });
  const p0 = new THREE.Vector3(s0.xLE - c0 * s0.chord, s0.y, z0), p1 = new THREE.Vector3(s1.xLE - c0 * s1.chord, s1.y, z1);
  geo.translate(-p0.x, -p0.y, -p0.z);
  const g = new THREE.Group(); g.position.copy(p0); g.add(mesh(geo, mat));
  return { group: g, axis: p1.sub(p0).normalize() };
}

function buildSide(M) {
  const side = new THREE.Group();
  // wing: fixed box and leading edge, with a flaperon that droops in jet-borne flight
  const ZF0 = 1.95, ZF1 = 4.1;
  const surf = (list, o, mat = M.skin) => side.add(mesh(liftingSurface(list, { N: 18, ...o }), mat));
  surf([wingAt(1.2), wingAt(5.34, 0.045)], { c0: 0, c1: 0.78 });
  surf([wingAt(1.2), wingAt(ZF0)], { c0: 0.78, c1: 1, N: 8 }, M.skinDark);
  surf([wingAt(ZF1), wingAt(5.34, 0.045)], { c0: 0.78, c1: 1, N: 8 }, M.skinDark);
  const flaperon = hinged(ZF0, ZF1, 0.78, 1, M.skinDark);
  side.add(flaperon.group);

  // all-moving tailplane
  const stab = new THREE.Group(); stab.position.set(-5.9, 2.0, 0); side.add(stab);
  const sg = liftingSurface([{ z: 0.9, xLE: -4.15, chord: 3.45, t: 0.04 }, { z: 3.63, xLE: -6.08, chord: 0.88, t: 0.04 }], { N: 14 });
  sg.translate(5.9, 0, 0); stab.add(mesh(sg, M.skin));

  // fin, canted outboard about 25°
  const span = Math.hypot(2.24 - 1.44, 4.37 - 2.64), cant = Math.atan2(2.24 - 1.44, 4.37 - 2.64);
  const finGeo = (c0, c1, mat) => {
    const g = liftingSurface([{ z: 0, xLE: -3.8, chord: 2.0 }, { z: span, xLE: -5.6, chord: 1.22 }], { c0, c1, t: 0.055, N: 14 });
    g.rotateX(-Math.PI / 2); g.rotateX(cant); g.translate(0, 2.64, 1.44);
    return mesh(g, mat);
  };
  side.add(finGeo(0, 0.7, M.skin), finGeo(0.7, 1, M.skinDark));

  // roll post: door under the wing and the downward nozzle behind it
  const rp = new THREE.Group(); rp.position.set(ROLL_POST.x, WING_Y(ROLL_POST.z) - 0.12, ROLL_POST.z); side.add(rp);
  const rpDoor = new THREE.Group(); rpDoor.position.z = 0.22; rp.add(rpDoor);
  rpDoor.add(mesh(new THREE.BoxGeometry(0.5, 0.025, 0.44).translate(0, 0, -0.22), M.skinDark));
  const rpNoz = mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.12, 16, 1, true), M.nozzle); rpNoz.position.y = -0.02; rp.add(rpNoz);
  const rpCore = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a1410, toneMapped: false })); rpCore.position.y = -0.07; rp.add(rpCore);
  const rpPlume = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 1, 16, 6, true).translate(0, -0.5, 0), jetMaterial([0.9, 0.95, 1.0], 0.6)); rpPlume.position.y = -0.08; rpPlume.renderOrder = 5; rp.add(rpPlume);

  return { side, flaperon, stab, rp, rpDoor, rpCore, rpPlume };
}

// Exhaust: a soft cone, hot (shock diamonds) or cool (a shimmer of fan air)
function jetMaterial(color, diamonds) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uAmt: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color(...color) }, uDiamonds: { value: diamonds } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform float uAmt, uTime, uDiamonds; uniform vec3 uColor; varying vec2 vUv;
      void main(){
        float along = vUv.y;                       // 1 at the nozzle, 0 at the far end
        float d = 1.0 - along;
        float diamonds = mix(1.0, 0.6 + 0.4 * cos(d * 30.0 - uTime * 2.0), uDiamonds);
        float flick = 0.85 + 0.15 * sin(uTime * 47.0 + d * 11.0);
        float fade = smoothstep(0.0, 0.5, along);
        float edge = pow(max(sin(vUv.x * 3.14159), 0.0), 0.7);
        float a = uAmt * fade * edge * flick * diamonds;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
}

/* -------------------------------------------------------------------- gear */

function buildGear(M) {
  const g = new THREE.Group();
  // nose gear: retracts forward into the bay under the cockpit
  const nose = new THREE.Group(); nose.position.set(NOSE.x, bottomY(NOSE.x, 0) + 0.02, 0); g.add(nose);
  const nl = nose.position.y - NOSE.r;
  const ns = mesh(new THREE.CylinderGeometry(0.06, 0.07, nl, 12), M.metal); ns.position.y = -nl / 2; nose.add(ns);
  for (const s of [-1, 1]) { const w = wheel(NOSE.r, 0.15, M.tyre, M.metal); w.position.set(0, -nl, s * 0.12); nose.add(w); }
  // main gear: legs fold inboard into bays in the fuselage sides
  const mains = [1, -1].map((s) => {
    const side = new THREE.Group(); side.scale.z = s; g.add(side);
    const leg = new THREE.Group(); leg.position.set(MAIN.x, bottomY(MAIN.x, MAIN.z) + 0.02, MAIN.z); side.add(leg);
    const ml = leg.position.y - MAIN.r;
    const st = mesh(new THREE.CylinderGeometry(0.08, 0.09, ml, 12), M.metal); st.position.y = -ml / 2; leg.add(st);
    const brace = mesh(new THREE.CylinderGeometry(0.035, 0.035, ml * 0.9, 8), M.metal); brace.position.set(0.25, -ml * 0.45, -0.15); brace.rotation.z = 0.5; leg.add(brace);
    const w = wheel(MAIN.r, 0.26, M.tyre, M.metal); w.position.set(0, -ml, 0.06); leg.add(w);
    const door = new THREE.Group(); door.position.set(MAIN.x + 0.1, bottomY(MAIN.x, MAIN.z + 0.25) + 0.01, MAIN.z + 0.25); side.add(door);
    door.add(mesh(new THREE.BoxGeometry(1.3, 0.025, 0.6).translate(0, 0, -0.3), M.skinDark));
    return { leg, door };
  });
  const noseDoors = [1, -1].map((s) => {
    const side = new THREE.Group(); side.scale.z = s; g.add(side);
    const d = new THREE.Group(); d.position.set(NOSE.x + 0.4, bottomY(NOSE.x, 0.25) + 0.01, 0.26); side.add(d);
    d.add(mesh(new THREE.BoxGeometry(1.2, 0.025, 0.25).translate(0, 0, -0.125), M.skinDark));
    return d;
  });
  return { g, nose, mains, noseDoors };
}

/* ------------------------------------------------------------------ public */

export function createF35B({ labels: withLabels = true } = {}) {
  const M = makeMaterials();
  const root = new THREE.Group(); root.name = 'f35b';
  const pitchG = new THREE.Group(); pitchG.position.set(MAIN.x, 0, 0); root.add(pitchG);
  const bankG = new THREE.Group(); bankG.position.set(CG.x - MAIN.x, CG.y, 0); pitchG.add(bankG);
  const model = new THREE.Group(); model.position.set(-CG.x, -CG.y, 0); bankG.add(model);

  model.add(buildBody(M));
  for (const s of [1, -1]) { const n = buildIntake(M); n.scale.z = s; model.add(n); }
  const sides = [1, -1].map((s) => { const b = buildSide(M); b.side.scale.z = s; model.add(b.side); return b; });

  // pitot and electro-optical window under the nose
  const eots = mesh(new THREE.SphereGeometry(1, 16, 10), M.glass); eots.scale.set(0.3, 0.1, 0.16); eots.position.set(6.6, bottomY(6.6, 0) + 0.02, 0); model.add(eots);

  // cockpit: tub, seat, pilot, canopy and its frame
  const tub = mesh(new THREE.BoxGeometry(2.0, 0.04, 0.8), M.dark, false); tub.position.set(4.9, topY(4.9, 0) - 0.12, 0); model.add(tub);
  const seat = mesh(new THREE.BoxGeometry(0.5, 0.7, 0.5), M.seat); seat.position.set(4.35, topY(4.35, 0) + 0.15, 0); model.add(seat);
  const body = mesh(new THREE.CapsuleGeometry(0.17, 0.22, 4, 10), M.pilot); body.position.set(4.62, topY(4.6, 0) + 0.25, 0); model.add(body);
  const helmet = mesh(new THREE.SphereGeometry(0.14, 16, 12), M.helmet); helmet.position.set(4.65, topY(4.6, 0) + 0.56, 0); model.add(helmet);
  const canopy = new THREE.Group(); canopy.position.set(6.15, topY(6.15, 0) - 0.12, 0); model.add(canopy);
  const cGeo = loft(stationRings(3.8, 6.15, 18, (x) => canopyRing(x)), { closed: false, ref: new THREE.Vector3(5, 2.4, 0) });
  cGeo.translate(-canopy.position.x, -canopy.position.y, 0);
  canopy.add(mesh(cGeo, M.glass, false));
  for (const x of [5.3, 3.84]) {
    const r = canopyRing(x, 0.012);
    const a = loft([r, r.map((p) => p.clone().setX(p.x - 0.06))], { closed: false, ref: new THREE.Vector3(x, 2.4, 0) });
    a.translate(-canopy.position.x, -canopy.position.y, 0); canopy.add(mesh(a, M.frame, false));
  }

  // lift-fan bay: a dark opening in the spine, the fan itself and the big rear-hinged door
  const FD = { x0: 2.06, x1: 3.73, hw: 0.72 };
  const bay = new THREE.Mesh(skinPatch(FD.x0, FD.x1, -FD.hw, FD.hw, 0.006), M.bay); model.add(bay);
  const fan = new THREE.Group(); fan.position.set(FAN.x, topY(FAN.x, 0) + 0.02, 0); model.add(fan);
  const ring = mesh(new THREE.TorusGeometry(FAN.r, 0.035, 8, 40).rotateX(Math.PI / 2), M.fan); fan.add(ring);
  const stages = [0, 1].map((k) => {
    const g = new THREE.Group(); g.position.y = -0.03 * k; fan.add(g);
    for (let i = 0; i < 12; i++) {
      const b = mesh(new THREE.BoxGeometry(FAN.r - 0.14, 0.012, 0.09).translate((FAN.r - 0.14) / 2 + 0.13, 0, 0), M.fan, false);
      b.rotation.set(k ? -0.45 : 0.45, i * Math.PI / 6, 0, 'YXZ'); g.add(b);
    }
    return g;
  });
  fan.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 20), M.dark, false));
  fan.visible = false;
  const fanDoor = new THREE.Group(); fanDoor.position.set(FD.x0, topY(FD.x0, 0), 0); model.add(fanDoor);
  const fdGeo = skinPatch(FD.x0, FD.x1, -FD.hw, FD.hw, 0.012); fdGeo.translate(-FD.x0, -topY(FD.x0, 0), 0);
  fanDoor.add(mesh(fdGeo, M.skinDark.clone()));
  fanDoor.children[0].material.side = THREE.DoubleSide;

  // auxiliary inlet: two rear-hinged doors over the engine's own intake plenum
  const AX = { x0: 0.04, x1: 1.36, hw: 0.47 };
  const auxBay = new THREE.Mesh(skinPatch(AX.x0, AX.x1, -AX.hw, AX.hw, 0.006), M.opening); model.add(auxBay);
  const auxDoors = [[0, AX.hw], [-AX.hw, 0]].map(([z0, z1]) => {
    const d = new THREE.Group(); d.position.set(AX.x0, topY(AX.x0, 0), 0); model.add(d);
    const geo = skinPatch(AX.x0, AX.x1, z0 + 0.02, z1 - 0.02, 0.012, true, 6); geo.translate(-AX.x0, -topY(AX.x0, 0), 0);
    const m = mesh(geo, M.skinDark.clone()); m.material.side = THREE.DoubleSide; d.add(m);
    return d;
  });

  // lift fan's underside: a bay with louvred vanes that vector the fan air, behind two side-hinged doors
  const LD = { x0: 2.3, x1: 3.5, hw: 0.55 };
  const lowBay = new THREE.Mesh(skinPatch(LD.x0, LD.x1, -LD.hw, LD.hw, 0.006, false), M.bay); model.add(lowBay);
  const vanes = [];
  for (let i = 0; i < 5; i++) {
    const v = mesh(new THREE.BoxGeometry(0.03, 0.26, LD.hw * 1.8), M.dark, false);
    v.position.set(lerp(LD.x0 + 0.15, LD.x1 - 0.15, i / 4), bottomY(2.9, 0) - 0.1, 0); model.add(v); vanes.push(v);
  }
  const lowerDoors = [1, -1].map((s) => {
    const side = new THREE.Group(); side.scale.z = s; model.add(side);
    const d = new THREE.Group(); d.position.set(LD.x0, bottomY(2.9, LD.hw), LD.hw); side.add(d);
    const geo = skinPatch(LD.x0, LD.x1, 0, LD.hw, 0.012, false, 6); geo.translate(-LD.x0, -bottomY(2.9, LD.hw), -LD.hw);
    const m = mesh(geo, M.skinDark.clone()); m.material.side = THREE.DoubleSide; d.add(m);
    return d;
  });
  const fanPlume = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 1, 24, 8, true).translate(0, -0.5, 0), jetMaterial([0.75, 0.82, 0.9], 0));
  fanPlume.position.set(FAN.x, bottomY(2.9, 0) - 0.15, 0); fanPlume.renderOrder = 5; model.add(fanPlume);

  // three-bearing swivel module: three duct segments; each joint bends a third of the nozzle angle
  const swivel = new THREE.Group(); swivel.position.set(NOZ.x, NOZ.y, 0); model.add(swivel);
  const joints = [];
  let parent = swivel;
  for (let i = 0; i < 3; i++) {
    const j = new THREE.Group(); if (i) j.position.x = -NOZ.seg; parent.add(j); joints.push(j);
    const r0 = NOZ.r * (1 - 0.03 * i), r1 = NOZ.r * (1 - 0.03 * (i + 1));
    const duct = mesh(new THREE.CylinderGeometry(r1, r0, NOZ.seg, 32, 1, true).rotateZ(Math.PI / 2).translate(-NOZ.seg / 2, 0, 0), M.nozzle);
    j.add(duct);
    const band = mesh(new THREE.TorusGeometry(r0 + 0.01, 0.022, 6, 32).rotateY(Math.PI / 2), M.metal); j.add(band);
    parent = j;
  }
  const exit = new THREE.Group(); exit.position.x = -NOZ.seg; parent.add(exit);
  const petals = mesh(new THREE.CylinderGeometry(NOZ.r * 0.8, NOZ.r * 0.9, 0.3, 24, 1, true).rotateZ(Math.PI / 2).translate(-0.15, 0, 0), M.nozzle); exit.add(petals);
  const core = new THREE.Mesh(new THREE.CircleGeometry(NOZ.r * 0.8, 24).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a1410, toneMapped: false })); core.position.x = -0.12; exit.add(core);
  const plume = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.12, 1, 24, 10, true).rotateZ(-Math.PI / 2).translate(-0.5, 0, 0), jetMaterial([1.0, 0.55, 0.3], 0.8));
  plume.position.x = -0.3; plume.renderOrder = 5; exit.add(plume);

  const gear = buildGear(M); model.add(gear.g);

  // lights
  const beaconTop = makeLight(new THREE.Color(6, 0.4, 0.3), 0.6, M.glow); beaconTop.position.set(-1.0, topY(-1, 0) + 0.04, 0); model.add(beaconTop);
  const beaconBot = makeLight(new THREE.Color(6, 0.4, 0.3), 0.6, M.glow); beaconBot.position.set(0.5, bottomY(0.5, 0) - 0.04, 0); model.add(beaconBot);
  const navs = [[1, new THREE.Color(0.3, 4, 0.8)], [-1, new THREE.Color(5, 0.3, 0.25)]].map(([s, c]) => {
    const l = makeLight(c, 0.6, M.glow); l.position.set(TE(5.34) + 0.3, WING_Y(5.34), 5.36 * s); model.add(l); return l;
  });

  // see-through propulsion layout, shown with the labels: engine, driveshaft and clutch, roll-post ducts
  const xray = new THREE.Group(); xray.visible = false; model.add(xray);
  const xr = (geo, x, y, z) => { const m = new THREE.Mesh(geo, M.xray); m.position.set(x, y, z); m.renderOrder = 12; xray.add(m); return m; };
  xr(new THREE.CylinderGeometry(0.55, 0.6, 4.6, 24, 1, true).rotateZ(Math.PI / 2), -2.3, NOZ.y, 0);
  xr(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 8).rotateZ(Math.PI / 2), 1.25, 2.3, 0);
  const clutchMat = M.xray.clone(); clutchMat.opacity = 0.9;
  const clutch = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 20).rotateZ(Math.PI / 2), clutchMat); clutch.position.set(2.25, 2.3, 0); clutch.renderOrder = 13; xray.add(clutch);
  xr(new THREE.CylinderGeometry(0.06, 0.06, FAN.x - 2.4, 8), 2.6, 2.6, 0).rotation.z = -Math.PI / 4;
  for (const s of [1, -1]) {
    const d = xr(new THREE.CylinderGeometry(0.07, 0.07, 1, 8), 0, 0, 0);
    const a = new THREE.Vector3(-1.2, NOZ.y, 0.5 * s), b = new THREE.Vector3(ROLL_POST.x, WING_Y(ROLL_POST.z) - 0.1, ROLL_POST.z * s);
    d.position.copy(a).add(b).multiplyScalar(0.5); d.scale.y = a.distanceTo(b); d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  }

  // callouts
  const R = sides[0];
  const labels = !withLabels ? [] : [
    [fan, [0, 0.15, 0], 'Lift fan', 'Two stages, 1.27 m, ~20,000 lbf'],
    [fanDoor, [1.6, 0.05, 0], 'Lift-fan door', 'Hinged at the rear'],
    [auxDoors[0], [1.0, 0.05, 0.25], 'Auxiliary inlet', 'Extra air for the engine in the hover'],
    [exit, [-0.2, -0.3, 0], 'Three-bearing swivel module', 'Straight back to 95° down, ~18,000 lbf'],
    [R.rp, [0, -0.15, 0], 'Roll post', '~1,950 lbf each, for roll control'],
    [clutch, [0, 0.2, 0], 'Driveshaft and clutch', 'Couple the fan to the engine'],
    [model, [-2.6, NOZ.y + 0.5, 0], 'F135 engine', 'Single engine powers everything'],
    [R.flaperon.group, [-0.2, 0, 1.0], 'Flaperons', 'Droop in jet-borne flight'],
  ].map(([parentObj, p, t, s]) => { const o = callout(t, s); o.position.set(...p); o.visible = false; parentObj.add(o); return o; });

  // force arrows live in world space
  const forces = new THREE.Group(); forces.visible = false;
  const arrows = {
    fan: makeArrow(0x5fd4e6), nozzle: makeArrow(0xff6fa8), rollL: makeArrow(0xb48cff, 0.7), rollR: makeArrow(0xb48cff, 0.7),
    lift: makeArrow(0x7be08a), weight: makeArrow(0xffa94d),
  };
  Object.values(arrows).forEach((a) => forces.add(a.group));

  let fanAngle = 0;
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0);

  function update(st, dt, time, o = {}) {
    root.position.set(st.pos.x, st.alt, st.pos.z);
    root.rotation.y = st.heading;
    pitchG.rotation.z = st.pitch;
    bankG.rotation.x = st.bank;

    // doors: the fan door and auxiliary doors lift at the front; the others swing down
    fanDoor.rotation.z = st.upperDoor * 68 * DEG;
    for (const d of auxDoors) d.rotation.z = st.auxDoor * 32 * DEG;
    for (const d of lowerDoors) d.rotation.x = -st.lowerDoor * 82 * DEG;
    fan.visible = bay.visible = st.upperDoor > 0.02;
    auxBay.visible = st.auxDoor > 0.02;
    lowBay.visible = st.lowerDoor > 0.02;
    for (const v of vanes) { v.visible = st.lowerDoor > 0.3; v.rotation.z = -st.vane * DEG; }
    if (dt > 0) fanAngle += dt * st.fan * 45;
    stages[0].rotation.y = fanAngle; stages[1].rotation.y = -fanAngle;

    // swivel nozzle: each of the three joints takes a third of the angle
    for (const j of joints) j.rotation.z = st.nozzle / 3 * DEG;
    const hot = st.spool * (0.25 + 0.75 * st.power);
    core.material.color.setRGB(0.1 + 0.5 * hot, 0.07 + 0.22 * hot, 0.05 + 0.05 * hot);
    plume.visible = st.nozT > 300;
    plume.scale.set(1.6 + 2.2 * st.nozT / 18000, 1, 1);
    plume.material.uniforms.uAmt.value = 0.35 * Math.min(1, st.nozT / 18000);
    plume.material.uniforms.uTime.value = time;
    fanPlume.visible = st.fanT > 300 && st.lowerDoor > 0.5;
    fanPlume.rotation.z = -st.vane * DEG;
    fanPlume.scale.set(1, 2.2 + 2.8 * st.fanT / 20000, 1);
    fanPlume.material.uniforms.uAmt.value = 0.12 * Math.min(1, st.fanT / 20000);
    fanPlume.material.uniforms.uTime.value = time;

    for (const [i, sd] of sides.entries()) {
      sd.flaperon.group.quaternion.setFromAxisAngle(sd.flaperon.axis, st.flaperon * 25 * DEG);
      sd.stab.rotation.z = -st.alpha * 0.3 + 2 * DEG * (1 - st.wingShare) * Math.sin(time * 0.7);
      sd.rpDoor.rotation.x = -st.rollDoor * 80 * DEG;
      const rt = i === 0 ? st.rollR : st.rollL;
      sd.rpPlume.visible = rt > 50;
      sd.rpPlume.scale.y = 1.2 + 1.5 * rt / 1950;
      sd.rpPlume.material.uniforms.uAmt.value = 0.25 * Math.min(1, rt / 1950);
      sd.rpPlume.material.uniforms.uTime.value = time;
      sd.rpCore.material.color.setRGB(0.1 + 0.3 * st.rollDoor * hot, 0.08 + 0.12 * st.rollDoor * hot, 0.06);
    }

    canopy.rotation.z = -st.canopy * 18 * DEG;
    // gear: bay doors open while the legs move, and are shut with the gear fully up or down
    const doorOpen = smooth(0, 0.12, st.gear) * (1 - smooth(0.88, 1, st.gear));
    const fold = 1 - clamp01((st.gear - 0.15) / 0.7);
    const shown = st.gear > 0.06;
    gear.nose.visible = shown;
    gear.nose.rotation.z = 1.55 * smooth(0, 1, fold);
    for (const m of gear.mains) { m.leg.visible = shown; m.leg.rotation.x = 1.5 * smooth(0, 1, fold); m.door.rotation.x = -85 * DEG * doorOpen; }
    for (const d of gear.noseDoors) d.rotation.x = -80 * DEG * doorOpen;

    const blink = (period, phase) => ((time + phase) % period) < 0.1 ? 1 : 0.05;
    const powered = st.rpm > 0.1 ? 1 : 0;
    beaconTop.material.opacity = powered * blink(1.2, 0);
    beaconBot.material.opacity = powered * blink(1.2, 0.6);
    for (const n of navs) n.material.opacity = powered;

    for (const l of labels) l.visible = !!o.labels;
    xray.visible = !!o.labels;
    if (o.labels) clutch.material.color.lerpColors(M.clutchOff, M.clutchOn, st.clutch);

    forces.visible = !!o.forces;
    if (o.forces) {
      root.updateMatrixWorld(true);
      const W = 7, k = W / W_LBF;
      model.getWorldQuaternion(q);
      const dir = (x, y) => v2.set(x, y, 0).normalize().applyQuaternion(q).clone();
      model.localToWorld(v1.set(FAN.x, topY(FAN.x, 0) + 0.2, 0));
      arrows.fan.set(v1, dir(Math.sin(st.vane * DEG), Math.cos(st.vane * DEG)), st.fanT * k);
      exit.getWorldPosition(v1);
      arrows.nozzle.set(v1, dir(Math.cos(st.nozzle * DEG), Math.sin(st.nozzle * DEG)), st.nozT * k);
      model.localToWorld(v1.set(ROLL_POST.x, WING_Y(ROLL_POST.z), ROLL_POST.z));
      arrows.rollR.set(v1, dir(0, 1), st.rollR * k * 1.5);
      model.localToWorld(v1.set(ROLL_POST.x, WING_Y(ROLL_POST.z), -ROLL_POST.z));
      arrows.rollL.set(v1, dir(0, 1), st.rollL * k * 1.5);
      model.localToWorld(v1.set(CG.x, 3.0, 0));
      arrows.lift.set(v1, Y.clone().applyQuaternion(q), st.wingShare * st.load * W);
      model.localToWorld(v1.set(CG.x, 1.2, 0));
      arrows.weight.set(v1, new THREE.Vector3(0, -1, 0), W);
    }
  }

  // world positions of the exhausts, for spray and haze on the surface below
  function exhaustsWorld(out) {
    model.localToWorld(out.fan.set(FAN.x, bottomY(FAN.x, 0), 0));
    exit.getWorldPosition(out.nozzle);
    return out;
  }
  function mainWheelsWorld(out) { model.localToWorld(out[0].set(MAIN.x, 0.05, MAIN.z)); model.localToWorld(out[1].set(MAIN.x, 0.05, -MAIN.z)); return out; }

  return { root, forces, update, exhaustsWorld, mainWheelsWorld, materials: M };
}
