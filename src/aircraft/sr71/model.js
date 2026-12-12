import * as THREE from 'three';
import { DEG, clamp01, smooth, lerp, monotone } from '../../core/math.js';
import { loft, aerofoil2D, glowTexture, mesh, wheel, makeLight, callout, makeArrow } from '../../core/geometry.js';
import { SPIKE_TRAVEL } from './timeline.js';

// Procedural SR-71. Axes: +X forward, +Y up, +Z starboard. Units: metres.
// Measured from the US Air Force three-view (see index.js): 46.9 px per metre in the top view and 46.6 in the
// side view. Stations are given as d, the distance aft of the tip of the nose probe; model x = NOSE_X - d,
// so the main wheels sit at x = 0. Heights put the fin tips at the published 5.64 m.
// The plain black finish carries no national markings or unit insignia.

export const NOSE_X = 22.8;
const X = (d) => NOSE_X - d;
const MAIN = { d: 22.8, z: 2.4, r: 0.42 };            // three wheels abreast on each main leg
const NOSEW = { d: 10.5, r: 0.33 };
export const NAC = { z: 4.2, y: 1.85, lip: 18.45, end: 29.85 };
const WY = 1.8;                                        // wing and chine plane at the wing root
export const RECEPTACLE = { d: 11.2, y: 2.8 };        // air-refuelling receptacle on the spine
const CHUTE_AT = { d: 21.5, y: 2.82 };
export const CG = { x: 5.0, y: 2.0 };                  // centre of the aircraft, for the camera and banking
const SPIKE_TIP = 16.95, SPIKE_M = SPIKE_TRAVEL * 0.0254;

/* ---------------------------------------------------------------- materials */

// Black "iron ball" paint over titanium: faint panel joints, some sheen and a little heat-streaked wear.
function skinTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) {
    const l = Math.random() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${l},${l},${l},${0.02 + Math.random() * 0.05})`;
    g.fillRect(Math.random() * S, Math.random() * S, 60 + Math.random() * 260, 40 + Math.random() * 200);
  }
  g.strokeStyle = 'rgba(20,20,22,0.55)'; g.lineWidth = 2;
  const cols = 5;
  for (let i = 0; i < cols; i++) {
    const x = i * S / cols + 1;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke();
    for (let r = 0; r < 3; r++) { const y = ((i * 173) % 300 + r * S / 3) % S; g.beginPath(); g.moveTo(x, y); g.lineTo(x + S / cols, y); g.stroke(); }
  }
  g.fillStyle = 'rgba(15,15,15,0.4)';
  for (let i = 0; i < cols; i++) for (let y = 5; y < S; y += 11) g.fillRect(i * S / cols + 6, y, 2, 2);
  const img = g.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 12; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

function makeMaterials() {
  const panel = skinTexture();
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.08, envMapIntensity: 0.45, map: panel, ...extra });
  return {
    skin: std(0x17191d),
    skinShade: std(0x141619),
    nacelle: std(0x191b1f, { roughness: 0.45 }),
    spike: std(0x202227, { roughness: 0.4, metalness: 0.45 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x1a2630, roughness: 0.05, metalness: 0.3, clearcoat: 1, envMapIntensity: 1.6 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.92 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb8bec4, roughness: 0.3, metalness: 0.95 }),
    burnt: new THREE.MeshStandardMaterial({ color: 0x5a4c44, roughness: 0.45, metalness: 0.85, side: THREE.DoubleSide }),
    opening: new THREE.MeshStandardMaterial({ color: 0x060708, roughness: 0.9, side: THREE.DoubleSide }),
    cart: new THREE.MeshStandardMaterial({ color: 0x6f6a45, roughness: 0.75, metalness: 0.15 }),
    line: new THREE.LineBasicMaterial({ color: 0xc8c2b4, transparent: true, opacity: 0.8 }),
    chute: new THREE.MeshStandardMaterial({ color: 0xd8632b, roughness: 0.9, side: THREE.DoubleSide }),
    chuteBand: new THREE.MeshStandardMaterial({ color: 0xe9e2d4, roughness: 0.9, side: THREE.DoubleSide }),
    fuel: new THREE.MeshStandardMaterial({ color: 0x8a96a0, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.7 }),
    glow: glowTexture(),
  };
}

/* -------------------------------------------------------------- fuselage */

// Side profile (top, bottom, chine height), chine half-width and body half-width against d.
// The top line bulges over the two cockpits between d = 5 and 9.
const BODY = {
  d: [1.1, 1.5, 2, 3, 4, 4.8, 5.4, 6.2, 7, 8, 8.8, 9.5, 12, 16.5, 20, 27, 29, 30.5, 31.5, 32.3, 32.74],
  yt: [1.5, 1.66, 1.82, 2.03, 2.21, 2.32, 2.6, 2.84, 2.9, 2.9, 2.82, 2.79, 2.79, 2.8, 2.8, 2.79, 2.74, 2.66, 2.59, 2.49, 2.33],
  yb: [1.45, 1.4, 1.35, 1.22, 1.16, 1.14, 1.13, 1.13, 1.13, 1.14, 1.14, 1.14, 1.14, 1.14, 1.14, 1.14, 1.3, 1.7, 1.95, 2.14, 2.28],
  yc: [1.47, 1.52, 1.57, 1.6, 1.61, 1.63, 1.64, 1.65, 1.65, 1.65, 1.66, 1.66, 1.67, 1.78, 1.8, 1.82, 1.88, 2.0, 2.18, 2.27, 2.3],
  hw: [0.03, 0.36, 0.56, 0.92, 1.16, 1.33, 1.46, 1.58, 1.68, 1.77, 1.83, 1.87, 1.89, 1.89, 1.89, 1.89, 1.89, 0.95, 0.52, 0.33, 0.04],
  bw: [0.03, 0.14, 0.22, 0.34, 0.45, 0.52, 0.56, 0.62, 0.68, 0.76, 0.8, 0.84, 0.86, 0.86, 0.86, 0.86, 0.86, 0.62, 0.45, 0.3, 0.04],
};
const BF = Object.fromEntries(['yt', 'yb', 'yc', 'hw', 'bw'].map((k) => [k, monotone(BODY.d, BODY[k])]));

// A cross-section with sharp chines: a rounded body that flares into a thin edge at the chine height.
function fuselageRing(d, N = 64) {
  const yt = BF.yt(d), yb = BF.yb(d), yc = BF.yc(d), hw = BF.hw(d), bw = Math.min(BF.bw(d), hw);
  const ring = [];
  for (let i = 0; i < N; i++) {
    const th = -Math.PI / 2 + 2 * Math.PI * i / N, s = Math.sin(th), c = Math.cos(th), ac = Math.abs(c);
    let y, z;
    if (s >= 0) { y = yc + (yt - yc) * s ** 0.85; z = bw * ac ** 0.7 + (hw - bw) * ac ** 14; }
    else { y = yc - (yc - yb) * (-s) ** 0.75; z = bw * ac ** 0.55 + (hw - bw) * ac ** 14; }
    ring.push(new THREE.Vector3(X(d), y, Math.sign(c) * z));
  }
  return ring;
}
function stations(d0, d1, K, cosine = true) {
  const out = [];
  for (let k = 0; k <= K; k++) { const u = cosine ? 0.5 - 0.5 * Math.cos(Math.PI * k / K) : k / K; out.push(d0 + (d1 - d0) * u); }
  return out;
}
const uvBody = (u, _v, p) => [p.x * 0.14, u * 3];

function buildFuselage(M) {
  const g = new THREE.Group();
  const ds = [...stations(1.1, 4, 16), ...stations(4, 32.74, 120).slice(1)];
  g.add(mesh(loft(ds.map((d) => fuselageRing(d)), { capStart: true, capEnd: true, smoothSeam: true, uv: uvBody }), M.skin));
  // nose probe
  const probe = mesh(new THREE.CylinderGeometry(0.025, 0.06, 1.25, 10).rotateZ(Math.PI / 2), M.metal);
  probe.position.set(X(0.6), 1.48, 0); g.add(probe);
  // the two cockpits' windows: windscreen and side panes for the pilot, small side windows for the RSO
  const pane = (d0, d1, y0, y1, side) => {
    const r = [];
    for (const d of [d0, d1]) {
      const row = [];
      for (let k = 0; k <= 4; k++) {
        const y = lerp(y0, y1, k / 4), yt = BF.yt(d), yc = BF.yc(d), bw = BF.bw(d);
        const s = clamp01((y - yc) / (yt - yc)), c = Math.sqrt(Math.max(0, 1 - s ** (2 / 0.85)));
        row.push(new THREE.Vector3(X(d), y, side * (bw * c ** 0.7 + 0.012)));
      }
      r.push(row);
    }
    return mesh(loft(r, { closed: false, ref: new THREE.Vector3(X((d0 + d1) / 2), 2.2, 0) }), M.glass, false);
  };
  for (const s of [1, -1]) { g.add(pane(5.25, 6.3, 2.38, 2.78, s)); g.add(pane(7.15, 8.0, 2.55, 2.82, s)); }
  const screen = mesh(new THREE.BoxGeometry(0.5, 0.02, 0.5), M.glass, false);
  screen.position.set(X(5.35), 2.66, 0); screen.rotation.z = 0.62; g.add(screen);
  return g;
}

/* ------------------------------------------------------------------ wing */

// Planform from the top view: [half-span z, leading edge d, trailing edge d].
const INNER = [[0.9, 16.0, 31.6], [1.89, 16.5, 31.2], [2.4, 17.5, 31.0], [2.93, 18.5, 30.8], [3.36, 19.3, 30.25], [3.9, 20.2, 30.25]];
const OUTER = [[4.6, 18.8, 30.3], [5.13, 19.0, 30.3], [5.36, 19.5, 30.3], [5.79, 21.0, 30.3], [6.07, 23.0, 30.3], [6.3, 24.6, 30.3],
  [7.56, 27.0, 30.3], [8.0, 27.8, 30.25], [8.3, 28.4, 30.1], [8.47, 29.1, 29.85]];
const plan = (tab) => ({ le: monotone(tab.map((r) => r[0]), tab.map((r) => r[1])), te: monotone(tab.map((r) => r[0]), tab.map((r) => r[2])), z0: tab[0][0], z1: tab[tab.length - 1][0] });
const PIN = plan(INNER), POUT = plan(OUTER);
const ELEVONS = [{ p: PIN, z0: 1.15, z1: 3.15, hinge: 29.6 }, { p: POUT, z0: 5.7, z1: 8.0, hinge: 29.25 }];

// A piece of wing between spans z0 and z1 and chord fractions f0(z)..f1(z).
function wingPiece(P, z0, z1, f0, f1, t, K = 6) {
  const N = 12, rings = [];
  for (let k = 0; k <= K; k++) {
    const z = z0 + (z1 - z0) * k / K, le = P.le(z), ch = Math.max(0.2, P.te(z) - le);
    rings.push(aerofoil2D(f0(z), f1(z), t, 0, N).map(([xc, y]) => new THREE.Vector3(X(le) - xc * ch, WY + y * ch, z)));
  }
  return loft(rings, { capStart: true, capEnd: true, uv: (u, v, p) => [p.x * 0.14, p.z * 0.14] });
}
const hingeFrac = (P, hinge) => (z) => clamp01((hinge - P.le(z)) / (P.te(z) - P.le(z)));

function buildWingSide(sign, M) {
  const side = new THREE.Group(); side.scale.z = sign;
  const zero = () => 0, one = () => 1;
  const pieces = [[PIN, PIN.z0, 1.15, true, 0.03], [PIN, 1.15, 3.15, false, 0.03], [PIN, 3.15, PIN.z1, true, 0.03],
    [POUT, POUT.z0, 5.7, true, 0.025], [POUT, 5.7, 8.0, false, 0.025], [POUT, 8.0, POUT.z1 - 0.01, true, 0.025]];
  for (const [P, z0, z1, full, t] of pieces) {
    const e = ELEVONS.find((q) => q.p === P);
    side.add(mesh(wingPiece(P, z0, z1, zero, full ? one : hingeFrac(P, e.hinge), t), M.skin));
  }
  const elevons = ELEVONS.map((e) => {
    const geo = wingPiece(e.p, e.z0 + 0.03, e.z1 - 0.03, hingeFrac(e.p, e.hinge), one, e.p === PIN ? 0.03 : 0.025, 4);
    const p0 = new THREE.Vector3(X(e.hinge), WY, e.z0);
    geo.translate(-p0.x, -p0.y, -p0.z);
    const g = new THREE.Group(); g.position.copy(p0); g.add(mesh(geo, M.skinShade)); side.add(g);
    return g;
  });

  /* nacelle: round, with a translating spike, bypass and suck-in doors, and an ejector nozzle */
  const nacelle = new THREE.Group(); nacelle.position.set(0, NAC.y, NAC.z); side.add(nacelle);
  const R = monotone([18.45, 18.9, 19.6, 21, 27, 29, 29.85], [0.8, 0.84, 0.87, 0.9, 0.9, 0.88, 0.86]);
  const ring = (d, r, n = 40) => { const out = []; for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n; out.push(new THREE.Vector3(X(d), r * Math.sin(a), r * Math.cos(a))); } return out; };
  const nds = stations(NAC.lip, NAC.end, 30, false);
  nacelle.add(mesh(loft(nds.map((d) => ring(d, R(d))), { smoothSeam: true, uv: uvBody }), M.nacelle));
  // cowl lip and the duct behind it
  nacelle.add(mesh(loft([ring(NAC.lip, 0.8), ring(NAC.lip + 0.02, 0.74), ring(NAC.lip + 2.4, 0.7)], { closed: true }), M.opening, false));
  // engine face, deep in the duct
  const face = mesh(new THREE.CircleGeometry(0.66, 32).rotateY(Math.PI / 2), M.opening, false); face.position.x = X(21); nacelle.add(face);

  // spike: a cone that slides aft as Mach rises
  const spike = new THREE.Group(); nacelle.add(spike);
  const sp = monotone([0, 1.5, 2.6, 3.6, 4.4], [0, 0.48, 0.62, 0.6, 0.5]);
  const spRings = stations(0, 4.4, 24, false).map((u) => ring(SPIKE_TIP + u, Math.max(0.004, sp(u)), 32));
  spike.add(mesh(loft(spRings, { smoothSeam: true }), M.spike));
  // bleed slots on the spike (porous section)
  const bleed = mesh(new THREE.CylinderGeometry(0.505, 0.6, 0.6, 32, 1, true).rotateZ(Math.PI / 2), M.opening, false);
  bleed.position.x = X(SPIKE_TIP + 1.8); spike.add(bleed);

  // ring of louvred doors on the nacelle: forward bypass (out), suck-in (in), tertiary blow-in (in, on the ejector)
  const doorRing = (d, r, angles, len, w, inward) => angles.map((a) => {
    const g = new THREE.Group();
    g.position.set(X(d), r * Math.sin(a), r * Math.cos(a));
    g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, Math.sin(a), Math.cos(a)), new THREE.Vector3(0, -Math.cos(a), Math.sin(a))));
    const hole = mesh(new THREE.PlaneGeometry(len, w).rotateX(-Math.PI / 2).translate(-len / 2, 0.004, 0), M.opening, false);
    const door = new THREE.Group(); g.add(hole, door);
    door.add(mesh(new THREE.BoxGeometry(len, 0.03, w).translate(-len / 2, 0.02, 0), M.nacelle, false));
    nacelle.add(g);
    return { door, hole, inward };
  });
  const fwdBypass = doorRing(20.2, 0.875, [0.35, 0.75, 2.4, 2.8, -1.2, -1.95], 0.6, 0.32, false);
  const suckIn = doorRing(23.4, 0.9, [-0.5, -0.9, -1.3, -1.85, -2.25, -2.65, 0.4, 2.75], 0.42, 0.26, true);
  const tertiary = doorRing(28.6, 0.885, Array.from({ length: 12 }, (_, i) => i * Math.PI / 6 + 0.26), 0.36, 0.22, true);

  // ejector: a ring of flaps that open to a larger exit with Mach; the afterburner nozzle inside
  const ejector = [];
  for (let i = 0; i < 16; i++) {
    const a = 2 * Math.PI * i / 16, f = new THREE.Group();
    f.position.set(X(NAC.end), 0.86 * Math.sin(a), 0.86 * Math.cos(a));
    f.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, Math.sin(a), Math.cos(a)), new THREE.Vector3(0, -Math.cos(a), Math.sin(a))));
    f.add(mesh(new THREE.BoxGeometry(0.55, 0.025, 0.36).translate(-0.275, 0, 0), M.burnt, false));
    nacelle.add(f); ejector.push(f);
  }
  const nozzle = mesh(new THREE.CylinderGeometry(0.56, 0.6, 0.7, 28, 1, true).rotateZ(Math.PI / 2), M.burnt, false);
  nozzle.position.x = X(NAC.end - 0.25); nacelle.add(nozzle);
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.55, 28).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a1410, toneMapped: false }));
  core.position.x = X(NAC.end - 0.45); nacelle.add(core);
  const plume = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.55, 1, 28, 16, true).rotateZ(Math.PI / 2).translate(-0.5, 0, 0), flameMaterial());
  plume.position.x = X(NAC.end - 0.2); plume.renderOrder = 5; nacelle.add(plume);
  const teb = makeLight(new THREE.Color(0.6, 6, 1.2), 3.2, M.glow); teb.position.x = X(NAC.end + 0.3); teb.visible = false; nacelle.add(teb);

  // shock system (shown with the labels): the spike's conical shock and the normal shock
  const shockMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.4, 3.2), transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 40, 1, true).rotateZ(-Math.PI / 2).translate(-0.5, 0, 0), shockMat); cone.renderOrder = 7; cone.visible = false; nacelle.add(cone);
  const normal = new THREE.Mesh(new THREE.RingGeometry(0.3, 1, 40).rotateY(Math.PI / 2), shockMat.clone()); normal.renderOrder = 7; normal.visible = false; nacelle.add(normal);
  // unstart: the expelled shock as a bright ring bursting from the lip
  const burstMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3.2), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
  const burst = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.0, 48).rotateY(Math.PI / 2), burstMat); burst.visible = false; burst.renderOrder = 8; nacelle.add(burst);

  // fin: all-moving, on top of the nacelle, canted 15° inboard
  const fin = new THREE.Group(); fin.position.set(X(29), 0.82, 0); fin.rotation.x = -15 * DEG; nacelle.add(fin);
  const finGeo = (() => {
    const H = 2.85, rows = [];
    for (let k = 0; k <= 6; k++) {
      const h = H * k / 6, le = lerp(26.0, 28.3, k / 6), te = lerp(30.6, 30.45, k / 6), ch = te - le;
      rows.push(aerofoil2D(0, 1, 0.045, 0, 12).map(([xc, y]) => new THREE.Vector3(X(le) - xc * ch - X(29), h, y * ch)));
    }
    return loft(rows, { capStart: true, capEnd: true });
  })();
  const finMove = new THREE.Group(); fin.add(finMove); finMove.add(mesh(finGeo, M.skin));
  // fillet under the fin
  const fil = mesh(new THREE.BoxGeometry(4.0, 0.25, 0.22).translate(-0.6, 0.05, 0), M.nacelle); fin.add(fil);

  // main gear: three wheels abreast, the leg folding inboard into the fuselage
  const gear = new THREE.Group(); gear.position.set(X(MAIN.d), WY - 0.1, MAIN.z); side.add(gear);
  const legLen = WY - 0.1 - MAIN.r;
  const strut = mesh(new THREE.CylinderGeometry(0.11, 0.13, legLen, 12), M.metal); strut.position.y = -legLen / 2; gear.add(strut);
  const axle = mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 8).rotateX(Math.PI / 2), M.metal); axle.position.y = -legLen; gear.add(axle);
  for (const z of [-0.4, 0, 0.4]) { const w = wheel(MAIN.r, 0.3, M.tyre, M.metal); w.position.set(0, -legLen, z); gear.add(w); }

  const nav = makeLight(sign > 0 ? new THREE.Color(0.3, 4, 0.8) : new THREE.Color(5, 0.3, 0.25), 1.0, M.glow);
  nav.position.set(X(29.3), WY + 0.03, 8.42); side.add(nav);

  // start cart: a trolley on the ground beside the nacelle, a shaft up to the engine's gearbox
  const cart = new THREE.Group(); cart.position.set(X(25.5), 0, 7.6); side.add(cart);
  cart.add(mesh(new THREE.BoxGeometry(3.2, 1.3, 1.8).translate(0, 0.95, 0), M.cart));
  for (const x of [-1.1, 1.1]) for (const z of [-0.75, 0.75]) { const w = wheel(0.3, 0.2, M.tyre, M.metal); w.position.set(x, 0.3, z); cart.add(w); }
  const stacks = [];
  for (const z of [-0.4, 0.4]) { const s = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 8), M.metal); s.position.set(-1.2, 1.9, z); cart.add(s); stacks.push(s); }
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 8), M.metal);
  const a = new THREE.Vector3(1.4, 1.2, -0.9), b = new THREE.Vector3(X(24.5) - X(25.5), NAC.y - 0.86, NAC.z - 7.6);
  shaft.position.copy(a).add(b).multiplyScalar(0.5); shaft.scale.y = a.distanceTo(b);
  shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); cart.add(shaft);

  return { side, elevons, nacelle, spike, fwdBypass, suckIn, tertiary, ejector, core, plume, teb, cone, normal, burst, fin, finMove, gear, nav, cart, stacks, shaft };
}

// Afterburner flame with strong shock diamonds; uGreen tints it with the TEB flash.
function flameMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uAb: { value: 0 }, uTime: { value: 0 }, uGreen: { value: 0 }, uDiamonds: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform float uAb, uTime, uGreen, uDiamonds; varying vec2 vUv;
      void main(){
        float along = 1.0 - vUv.y, d = 1.0 - along;   // along: 1 at the nozzle
        float dia = pow(0.5 + 0.5 * cos(d * 44.0), 6.0) * smoothstep(0.92, 0.6, d);
        float diamonds = mix(0.55, 0.25 + 1.4 * dia, uDiamonds);
        float flick = 0.88 + 0.12 * sin(uTime * 53.0 + d * 9.0);
        float fade = smoothstep(0.0, 0.3, along) * (0.3 + 0.7 * along);
        float edge = pow(sin(vUv.x * 3.14159), 0.6);
        vec3 hot = vec3(1.0, 0.82, 0.62), mid = vec3(1.0, 0.42, 0.14), cool = vec3(0.4, 0.35, 1.0);
        vec3 col = mix(mid, hot, clamp(diamonds * along, 0.0, 1.0));
        col = mix(cool * 0.6, col, smoothstep(0.0, 0.25, along));
        col = mix(col, vec3(0.25, 1.0, 0.35), uGreen);
        float a = max(uAb, uGreen) * fade * edge * flick * (0.45 + 0.55 * diamonds);
        gl_FragColor = vec4(col * 2.4 * a, a);
      }`,
  });
}

/* --------------------------------------------------------------- chute */

// Drag chute: canopy on risers, streaming from the compartment on the spine.
function buildChute(M) {
  const g = new THREE.Group(); g.visible = false;
  const canopyG = new THREE.Group(); g.add(canopyG);
  const prof = [];
  for (let i = 0; i <= 14; i++) { const a = i / 14 * 0.48 * Math.PI; prof.push(new THREE.Vector2(Math.sin(a) * 4.0, -Math.cos(a) * 2.8 + 2.8)); }
  const can = new THREE.LatheGeometry(prof, 28).rotateZ(-Math.PI / 2); // opening faces +X (towards the aircraft)
  canopyG.add(mesh(can, M.chute, false));
  const band = new THREE.LatheGeometry(prof.slice(8, 11), 28).rotateZ(-Math.PI / 2); band.scale(1.004, 1.004, 1.004);
  canopyG.add(mesh(band, M.chuteBand, false));
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(new Array(32 * 3).fill(0), 3));
  const risers = new THREE.LineSegments(lines, M.line); risers.frustumCulled = false; g.add(risers);
  return { group: g, canopyG, risers };
}

/* ------------------------------------------------------------------ public */

export function createSR71({ labels: withLabels = true } = {}) {
  const M = makeMaterials();
  const root = new THREE.Group(); root.name = 'sr71';
  const yawG = new THREE.Group(); root.add(yawG);
  const pitchG = new THREE.Group(); yawG.add(pitchG);                    // pivot on the main wheels
  const bankG = new THREE.Group(); bankG.position.set(CG.x, CG.y, 0); pitchG.add(bankG);
  const model = new THREE.Group(); model.position.set(-CG.x, -CG.y, 0); bankG.add(model);

  model.add(buildFuselage(M));
  const sides = [1, -1].map((s) => { const b = buildWingSide(s, M); model.add(b.side); return b; });

  // nose gear, folding forward
  const noseGear = new THREE.Group(); noseGear.position.set(X(NOSEW.d), 1.2, 0); model.add(noseGear);
  const nLen = 1.2 - NOSEW.r;
  const nStrut = mesh(new THREE.CylinderGeometry(0.08, 0.09, nLen, 12), M.metal); nStrut.position.y = -nLen / 2; noseGear.add(nStrut);
  for (const s of [-1, 1]) { const w = wheel(NOSEW.r, 0.22, M.tyre, M.metal); w.position.set(0, -nLen, s * 0.18); noseGear.add(w); }
  const taxiLight = makeLight(new THREE.Color(4, 4, 3.6), 0.9, M.glow); taxiLight.position.set(0.12, -nLen * 0.5, 0); noseGear.add(taxiLight);

  // spine fittings: refuelling receptacle doors and the drag chute compartment doors
  const recept = new THREE.Group(); recept.position.set(X(RECEPTACLE.d), BF.yt(RECEPTACLE.d) + 0.005, 0); model.add(recept);
  recept.add(mesh(new THREE.PlaneGeometry(1.1, 0.34).rotateX(-Math.PI / 2), M.opening, false));
  const receptDoor = new THREE.Group(); recept.add(receptDoor);
  receptDoor.add(mesh(new THREE.BoxGeometry(1.1, 0.02, 0.34).translate(-0.55, 0.01, 0), M.skin, false)); receptDoor.position.x = 0.55;
  const chuteDoors = [1, -1].map((s) => {
    const dg = new THREE.Group(); dg.position.set(X(CHUTE_AT.d), BF.yt(CHUTE_AT.d) + 0.005, s * 0.3); model.add(dg);
    dg.add(mesh(new THREE.BoxGeometry(1.3, 0.02, 0.3).translate(0, 0.01, -s * 0.15), M.skin, false));
    return { dg, s };
  });
  const chuteWell = mesh(new THREE.PlaneGeometry(1.3, 0.6).rotateX(-Math.PI / 2), M.opening, false);
  chuteWell.position.set(X(CHUTE_AT.d), BF.yt(CHUTE_AT.d) + 0.002, 0); model.add(chuteWell);
  const chute = buildChute(M); yawG.add(chute.group);

  // lights
  const beaconTop = makeLight(new THREE.Color(6, 0.4, 0.3), 0.9, M.glow); beaconTop.position.set(X(14), 2.82, 0); model.add(beaconTop);
  const beaconBot = makeLight(new THREE.Color(6, 0.4, 0.3), 0.9, M.glow); beaconBot.position.set(X(17), 1.1, 0); model.add(beaconBot);

  // fuel dripping from the tanks on the ground, with small puddles
  const drips = new THREE.Group(); model.add(drips);
  const dripGeo = new THREE.SphereGeometry(0.035, 6, 4), puddleGeo = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
  const dripList = [];
  for (let i = 0; i < 26; i++) {
    const side = i % 2 ? 1 : -1, d = 12 + (i * 7.31) % 16, z = side * (0.3 + ((i * 3.7) % 10) / 10 * 3.2);
    const y0 = z * side < 0.86 ? BF.yb(d) : WY - 0.12;
    const drop = new THREE.Mesh(dripGeo, M.fuel); drop.position.set(X(d), y0, z);
    const pud = new THREE.Mesh(puddleGeo, M.fuel); pud.position.set(X(d), 0.02, z); pud.scale.setScalar(0.15 + ((i * 5.3) % 10) / 30);
    drips.add(drop, pud); dripList.push({ drop, y0, ph: (i * 0.377) % 1, rate: 0.9 + ((i * 2.3) % 10) / 12 });
  }

  // callouts
  const [R] = sides;
  const labels = !withLabels ? [] : [
    [R.spike, [X(SPIKE_TIP) - 0.2, 0.3, 0.9], 'Inlet spike', 'Locked forward to Mach 1.6, then 26 in (66 cm) aft'],
    [R.nacelle, [X(20.2), 1.0, 0.6], 'Forward bypass doors', 'Spill air to hold the normal shock in place'],
    [R.nacelle, [X(23.4), -1.15, 0.5], 'Suck-in doors', 'Extra air for the engine at low speed'],
    [R.nacelle, [X(29.6), 0.2, 1.1], 'Ejector and tertiary doors', 'Doors shut by ram air; nozzle fully open by Mach 2.4'],
    [R.fin, [-0.6, 2.9, 0], 'All-moving fins', 'Canted 15° inwards over the nacelles'],
    [model, [X(8), 1.68, 1.9], 'Chines', 'Lift ahead of the wing, a smaller radar return'],
    [recept, [0, 0.4, 0], 'Refuelling receptacle', 'The tanker\'s boom plugs in here'],
    [model, [X(CHUTE_AT.d), 3.1, 0], 'Drag chute', 'Compartment on the spine'],
  ].map(([parent, p, t, s]) => { const o = callout(t, s); o.position.set(...p); o.visible = false; parent.add(o); return o; });

  // forces live in world space
  const forces = new THREE.Group(); forces.visible = false;
  const arrows = {
    engine: [makeArrow(0x5fd4e6, 1.2), makeArrow(0x5fd4e6, 1.2)],
    inlet: [makeArrow(0xb48cff, 1.2), makeArrow(0xb48cff, 1.2)],
    ejector: [makeArrow(0xf06bd0, 1.2), makeArrow(0xf06bd0, 1.2)],
    lift: makeArrow(0x7be08a, 1.6), drag: makeArrow(0xff7b6b, 1.6), weight: makeArrow(0xffa94d, 1.6),
  };
  [...arrows.engine, ...arrows.inlet, ...arrows.ejector, arrows.lift, arrows.drag, arrows.weight].forEach((a) => forces.add(a.group));

  let lastBank = 0, rollRate = 0;
  const v1 = new THREE.Vector3(), q = new THREE.Quaternion();
  const XA = new THREE.Vector3(1, 0, 0), YA = new THREE.Vector3(0, 1, 0);
  const fwdW = new THREE.Vector3(), upW = new THREE.Vector3(), backW = new THREE.Vector3();

  function setDoors(list, open, maxAng) {
    for (const d of list) {
      d.door.rotation.z = (d.inward ? 1 : -1) * open * maxAng;
      d.door.position.y = d.inward ? -0.04 * open : 0;
      d.hole.visible = open > 0.02;
    }
  }

  function update(st, dt, time, o = {}) {
    const shake = st.shake || 0;
    root.position.set(st.pos.x, st.alt + shake * 0.15 * Math.sin(time * 61), st.pos.z);
    root.rotation.y = st.heading;
    yawG.rotation.y = st.yaw || 0;
    pitchG.rotation.z = st.pitch + shake * 0.01 * Math.sin(time * 47);
    bankG.rotation.x = st.bank;
    if (dt > 0) { rollRate = lerp(rollRate, (st.bank - lastBank) / dt, Math.min(1, dt * 6)); lastBank = st.bank; }

    const parked = st.wow > 0.5 && st.rpm[0] < 0.3 && st.rpm[1] < 0.3;
    sides.forEach((sd, i) => {
      const inl = st.inlets[i];
      // elevons: a little up-elevon with angle of attack; roll from roll rate; drooped with no hydraulics
      const roll = Math.max(-8 * DEG, Math.min(8 * DEG, rollRate * 0.5)) * (i === 0 ? 1 : -1);
      for (const e of sd.elevons) e.rotation.z = parked ? 5 * DEG : -st.alpha * 0.2 + roll;
      // fins: rudder to hold off the yaw of an unstart
      sd.finMove.rotation.y = -(st.yaw || 0) * 1.6;

      sd.spike.position.x = -SPIKE_M * inl.spike / SPIKE_TRAVEL;
      setDoors(sd.fwdBypass, inl.fwd, 22 * DEG);
      setDoors(sd.suckIn, inl.suck, 25 * DEG);
      setDoors(sd.tertiary, st.tertiary * (st.rpm[i] > 0.3 ? 1 : 0.3), 25 * DEG);
      for (const f of sd.ejector) f.rotation.z = 0.18 - 0.26 * st.ejector;

      const rh = st.reheat[i], power = st.power, rpm = st.rpm[i], teb = Math.min(1, st.teb[i]);
      sd.core.material.color.setRGB(0.1 + 2.4 * rh + 0.3 * power * rpm + 0.5 * teb, 0.07 + 1.1 * rh + 0.12 * power * rpm + 2.5 * teb, 0.05 + 0.25 * rh + 0.6 * teb);
      sd.plume.visible = rh > 0.02 || teb > 0.02;
      sd.plume.scale.set(5.5 + 5 * rh + 2 * st.mach / 3, 1 + 0.15 * rh, 1 + 0.15 * rh);
      const u = sd.plume.material.uniforms;
      u.uAb.value = rh; u.uTime.value = time; u.uGreen.value = teb; u.uDiamonds.value = 0.6 + 0.4 * clamp01(st.mach / 2);
      sd.teb.visible = teb > 0.02; sd.teb.material.opacity = teb;

      // shocks: cone from the spike tip; the normal shock behind the throat when started, ahead of the lip when not
      const show = !!o.labels && st.mach > 1.02;
      const tipX = X(SPIKE_TIP) + sd.spike.position.x;
      const beta = Math.min(80 * DEG, Math.asin(1 / Math.max(1.02, st.mach)) + 7 * DEG);
      const lipX = X(NAC.lip);
      const reach = Math.min(1.6, (tipX - lipX) * Math.tan(beta) + 0.05);
      sd.cone.visible = show;
      if (show) { const len = reach / Math.tan(beta); sd.cone.position.x = tipX; sd.cone.scale.set(len, reach, reach); }
      sd.normal.visible = show && inl.shock !== 0;
      if (sd.normal.visible) {
        const ahead = inl.shock < 0;
        sd.normal.position.x = ahead ? lipX + 0.5 + 0.6 * (1.7 - Math.min(1.7, st.mach)) : X(19.4);
        sd.normal.scale.setScalar(ahead ? 1.15 : 0.72);
      }
      // unstart burst at the port inlet
      const bu = st.unstart !== null && st.unstart !== undefined && i === 1 ? st.unstart : -1;
      sd.burst.visible = bu >= 0 && bu < 0.7;
      if (sd.burst.visible) { sd.burst.position.x = lipX + 0.3 + bu * 9; sd.burst.scale.setScalar(1 + bu * 5); sd.burst.material.opacity = 0.9 * (1 - bu / 0.7); }

      // start cart: shaft spinning while it turns the engine; it is driven away before taxiing
      sd.cart.visible = !!st.cart;
      if (st.cart) { const spin = st.cartSpin[i]; sd.shaft.rotation.y = time * 40 * spin; for (const s of sd.stacks) s.position.y = 1.9 + 0.02 * spin * Math.sin(time * 70); }
    });

    // gear: mains fold inboard into the fuselage, the nose leg forward; hidden once stowed
    const fold = 1 - clamp01((st.gear - 0.1) / 0.8), shown = st.gear > 0.04;
    for (const sd of sides) { sd.gear.visible = shown; sd.gear.rotation.x = Math.PI / 2 * smooth(0, 1, fold); }
    noseGear.visible = shown; noseGear.rotation.z = 1.6 * smooth(0, 1, fold);
    const lit = st.rpm[0] > 0.3 || st.rpm[1] > 0.3;
    taxiLight.visible = lit && (st.wow > 0.5 || st.alt < 400);

    // spine doors
    const refuel = st.tanker ? smooth(0, 0.2, 1 - Math.abs(st.tanker.f - 10.4) / 60) : 0;
    receptDoor.rotation.z = -1.4 * refuel;
    const chuteOpen = st.chute > 0 || st.chuteGone > 0 ? 1 : 0;
    for (const c of chuteDoors) c.dg.rotation.x = c.s * 1.3 * chuteOpen;
    chuteWell.visible = chuteOpen > 0;

    // drag chute, kept level behind the aircraft (in the heading frame)
    const showChute = st.chute > 0 || (st.chuteGone > 0 && st.chuteGone < 1);
    chute.group.visible = showChute;
    if (showChute) {
      model.localToWorld(v1.set(X(CHUTE_AT.d), CHUTE_AT.y + 0.1, 0));
      yawG.worldToLocal(v1);
      const u = st.chute;
      let L = 26 * smooth(0, 0.35, u), open = smooth(0.25, 0.55, u) * 0.45 + smooth(0.7, 0.95, u) * 0.55;
      let cx = v1.x - L, cy = Math.max(4.2, v1.y + 1.2 * smooth(0, 0.6, u)), cz = Math.sin(time * 0.9) * 0.4;
      let collapse = 0;
      if (st.chuteGone > 0) { // jettisoned on the runway, collapsing
        cx = st.chuteSepX - 28 - st.pos.x; collapse = st.chuteGone; open = 1 - 0.75 * collapse; cy = lerp(4.2, 0.3, smooth(0, 0.8, collapse)); L = 0;
      }
      chute.canopyG.position.set(cx, cy, cz);
      chute.canopyG.scale.set(1 - 0.6 * collapse, Math.max(0.02, open), Math.max(0.02, open));
      chute.risers.visible = st.chuteGone === 0 && u > 0.02;
      if (chute.risers.visible) {
        const P = chute.risers.geometry.attributes.position, r = 4.0 * Math.max(0.05, open);
        for (let i = 0; i < 16; i++) {
          const a = i / 16 * Math.PI * 2;
          P.setXYZ(i * 2, v1.x, v1.y, v1.z);
          P.setXYZ(i * 2 + 1, cx + 2.8 * open, cy + r * Math.cos(a), cz + r * Math.sin(a));
        }
        P.needsUpdate = true;
        chute.risers.geometry.computeBoundingSphere();
      }
    }

    // fuel drips
    drips.visible = st.leak > 0;
    if (st.leak > 0) for (const d of dripList) { const f = (time * d.rate + d.ph) % 1; d.drop.position.y = d.y0 * (1 - f * f); }

    const blink = (period, phase) => ((time + phase) % period) < 0.1 ? 1 : 0.05;
    beaconTop.material.opacity = lit ? blink(1.2, 0) : 0;
    beaconBot.material.opacity = lit ? blink(1.2, 0.6) : 0;
    for (const sd of sides) sd.nav.material.opacity = lit ? 1 : 0;

    for (const l of labels) l.visible = !!o.labels;

    forces.visible = !!o.forces;
    if (o.forces) {
      root.updateMatrixWorld(true);
      const W = 13;
      model.getWorldQuaternion(q);
      fwdW.copy(XA).applyQuaternion(q); upW.copy(YA).applyQuaternion(q); backW.copy(fwdW).negate();
      let total = 0;
      sides.forEach((sd, i) => {
        const T = st.rpm[i] * (0.2 + 0.45 * st.power + 0.35 * st.reheat[i]) * (st.inlets[i].started || st.mach < 1.7 ? 1 : 0.35);
        total += T;
        const s = i === 0 ? 1 : -1;
        model.localToWorld(v1.set(X(NAC.end) - 0.2, NAC.y, s * NAC.z));
        arrows.engine[i].set(v1.clone().addScaledVector(upW, 0.25), fwdW, T * W * st.split.engine / 100 * 2.2);
        model.localToWorld(v1.set(X(NAC.end) - 0.2, NAC.y, s * NAC.z));
        arrows.ejector[i].set(v1.clone().addScaledVector(upW, -0.35), fwdW, T * W * st.split.ejector / 100 * 2.2);
        model.localToWorld(v1.set(X(NAC.lip) + 0.6, NAC.y + 1.1, s * NAC.z));
        arrows.inlet[i].set(v1, fwdW, T * W * st.split.inlet / 100 * 2.2);
      });
      const thrust = total / 2;
      model.localToWorld(v1.set(X(19), 3.0, 0));
      arrows.lift.set(v1, upW, (1 - st.wow) * st.load * W);
      model.localToWorld(v1.set(X(19), 1.0, 0));
      arrows.weight.set(v1, new THREE.Vector3(0, -1, 0), W * (st.mass / 68));
      const drag = Math.max(0, thrust * 1.4 - st.a / 9.81 * (st.mass / 68) * 1.2) * (1 - st.wow * 0.5) + st.chute * 0.8;
      model.localToWorld(v1.set(X(32.3), 2.3, 0));
      arrows.drag.set(v1, backW, drag * W * 0.9);
    }
  }

  function mainWheelsWorld(out) { model.localToWorld(out[0].set(X(MAIN.d), 0.05, MAIN.z)); model.localToWorld(out[1].set(X(MAIN.d), 0.05, -MAIN.z)); return out; }
  function receptacleWorld(out) { return model.localToWorld(out.set(X(RECEPTACLE.d), RECEPTACLE.y + 0.05, 0)); }
  function inletWorld(i, out) { return model.localToWorld(out.set(X(NAC.lip), NAC.y, (i === 0 ? 1 : -1) * NAC.z)); }

  return { root, forces, update, mainWheelsWorld, receptacleWorld, inletWorld, materials: M };
}
