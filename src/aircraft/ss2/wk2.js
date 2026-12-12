import * as THREE from 'three';
import { monotone } from '../../core/math.js';
import { loft, superRing, liftingSurface, panelTexture, glowTexture, mesh, wheel, makeLight, callout } from '../../core/geometry.js';
import { WK_PIVOT, MATE } from './timeline.js';

// Lower-detail WhiteKnightTwo-class carrier: twin fuselages, a straight 43 m wing, four turbofans
// on underwing pylons, a tail on each fuselage. SpaceShipTwo hangs under the centre wing.
// Axes: +X forward, +Y up, +Z starboard. Origin on the ground, gear down.

const FUS_Z = 7.4;          // fuselage centrelines at ±FUS_Z
const FUS_Y = 3.6;
const WING_Y = 4.55;
const SPAN = 43;
const ENGINES = [11.2, 14.9];

function makeMaterials() {
  const panel = panelTexture({ cols: 5, lineAlpha: 0.2 });
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.08, map: panel, ...extra });
  return {
    skin: std(0xf1f3f5),
    grey: std(0xb9bfc5),
    nacelle: std(0xdfe3e7, { metalness: 0.25, roughness: 0.35 }),
    intake: new THREE.MeshBasicMaterial({ color: 0x0b0c0d, side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0d1418, roughness: 0.05, metalness: 0.2, clearcoat: 1, envMapIntensity: 1.6 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.92 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc4cad0, roughness: 0.3, metalness: 0.9 }),
    glow: glowTexture(),
  };
}

const FX = [12.0, 11.6, 10.9, 9.8, 8.3, 6.5, 2.0, -3.0, -7.0, -10.0, -12.4];
const FT = {
  hw: [0.03, 0.42, 0.72, 0.96, 1.1, 1.15, 1.15, 1.12, 0.92, 0.62, 0.28],
  yb: [3.45, 3.12, 2.86, 2.62, 2.5, 2.46, 2.46, 2.52, 2.86, 3.4, 4.0],
  yt: [3.5, 3.9, 4.2, 4.48, 4.7, 4.76, 4.76, 4.74, 4.66, 4.56, 4.42],
};
const FF = Object.fromEntries(Object.keys(FT).map((k) => [k, monotone(FX, FT[k])]));

function fuselage(M) {
  const g = new THREE.Group();
  const rings = [];
  for (let k = 0; k <= 70; k++) {
    const u = 0.5 - 0.5 * Math.cos(Math.PI * k / 70), x = -12.4 + 24.4 * u;
    const yb = FF.yb(x), yt = FF.yt(x);
    rings.push(superRing(x, (yb + yt) / 2, 0, (yt - yb) / 2, FF.hw(x), 2.1, 2.4, 40));
  }
  g.add(mesh(loft(rings, { capStart: true, capEnd: true, smoothSeam: true, uv: (u, _v, p) => [p.x * 0.25, u * 1.8] }), M.skin));
  // cockpit windscreen and a few round windows
  const ws = mesh(new THREE.SphereGeometry(1, 20, 10, -0.6, 1.2, 0.55, 0.5).scale(0.9, 0.9, 0.9), M.glass, false);
  ws.rotation.z = -Math.PI / 2 + 0.25; ws.position.set(9.4, 3.62, 0); g.add(ws);
  for (const x of [4.2, 5.6, 7.0]) for (const s of [1, -1]) {
    const w = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), M.glass); w.position.set(x, 3.75, 1.155 * s); w.rotation.y = s > 0 ? 0 : Math.PI; g.add(w);
  }
  // vertical fin and tailplanes
  const fin = liftingSurface([
    { z: 0, xLE: -8.6, chord: 3.8, t: 0.1 },
    { z: 3.6, xLE: -11.3, chord: 1.5, t: 0.1 },
  ], { N: 14 });
  fin.rotateX(-Math.PI / 2);
  const finM = mesh(fin, M.skin); finM.position.set(0, 4.45, 0); g.add(finM);
  for (const s of [1, -1]) {
    const tp = liftingSurface([
      { z: 0.3, xLE: -9.4, chord: 2.4, y: 4.3, t: 0.09 },
      { z: 3.4, xLE: -10.6, chord: 1.2, y: 4.45, t: 0.09 },
    ], { N: 14 });
    const m = mesh(tp, M.skin); m.scale.z = s; g.add(m);
  }
  return g;
}

function nacelle(M) {
  const g = new THREE.Group();
  const prof = [[0.4, -1.4], [0.55, -0.8], [0.6, 0.4], [0.56, 1.2], [0.46, 1.5]].map(([r, x]) => new THREE.Vector2(r, x));
  g.add(mesh(new THREE.LatheGeometry(prof, 28).rotateZ(-Math.PI / 2), M.nacelle));
  const intake = new THREE.Mesh(new THREE.CircleGeometry(0.45, 24).rotateY(Math.PI / 2), M.intake); intake.position.x = 1.49; g.add(intake);
  const exh = new THREE.Mesh(new THREE.CircleGeometry(0.39, 24).rotateY(-Math.PI / 2), M.intake); exh.position.x = -1.39; g.add(exh);
  const pylon = mesh(new THREE.BoxGeometry(1.6, 0.6, 0.14), M.grey); pylon.position.set(0.2, 0.62, 0); g.add(pylon);
  return g;
}

export function createWK2({ labels: withLabels = true } = {}) {
  const M = makeMaterials();
  const root = new THREE.Group();
  const pitchG = new THREE.Group(); pitchG.position.set(WK_PIVOT.x, WK_PIVOT.y, 0); root.add(pitchG);
  const bankG = new THREE.Group(); pitchG.add(bankG);
  const model = new THREE.Group(); model.position.set(-WK_PIVOT.x, -WK_PIVOT.y, 0); bankG.add(model);

  const fusR = fuselage(M); fusR.position.z = FUS_Z; model.add(fusR);
  const fusL = fusR.clone(); fusL.position.z = -FUS_Z; model.add(fusL);

  // one straight wing right across, slight dihedral outboard of the fuselages
  const half = liftingSurface([
    { z: 0, xLE: 2.5, chord: 3.0, y: WING_Y, t: 0.15 },
    { z: FUS_Z, xLE: 2.5, chord: 3.0, y: WING_Y, t: 0.15 },
    { z: SPAN / 2, xLE: 2.1, chord: 1.45, y: WING_Y + 0.7, t: 0.12 },
  ], { N: 20, capStart: false });
  model.add(mesh(half, M.skin));
  const halfL = mesh(half, M.skin); halfL.scale.z = -1; model.add(halfL);
  // centre-wing pylon carrying the release hooks
  const pylon = mesh(new THREE.BoxGeometry(2.4, 0.5, 0.5), M.grey); pylon.position.set(MATE.x + 0.6, WING_Y - 0.42, 0); model.add(pylon);

  for (const z of ENGINES) for (const s of [1, -1]) {
    const n = nacelle(M); n.position.set(2.6, WING_Y - 0.95 + (z - FUS_Z) / (SPAN / 2 - FUS_Z) * 0.25, z * s); model.add(n);
  }

  // gear: two-wheel mains and a nose wheel under each fuselage
  const legs = [];
  for (const s of [1, -1]) {
    const main = new THREE.Group(); main.position.set(-0.6, 2.5, FUS_Z * s); model.add(main);
    const len = 2.5 - 0.45;
    const strut = mesh(new THREE.CylinderGeometry(0.09, 0.1, len, 10), M.metal); strut.position.y = -len / 2; main.add(strut);
    for (const dz of [-0.32, 0.32]) { const w = wheel(0.45, 0.28, M.tyre, M.metal); w.position.set(0, -len, dz); main.add(w); }
    const nose = new THREE.Group(); nose.position.set(8.4, 2.62, FUS_Z * s); model.add(nose);
    const nl = 2.62 - 0.3;
    const ns = mesh(new THREE.CylinderGeometry(0.06, 0.07, nl, 10), M.metal); ns.position.y = -nl / 2; nose.add(ns);
    const nw = wheel(0.3, 0.2, M.tyre, M.metal); nw.position.y = -nl; nose.add(nw);
    legs.push({ g: main, dir: 1 }, { g: nose, dir: -1 });
  }

  // lights: red beacons, wingtip navigation lights
  const beacons = [1, -1].map((s) => { const b = makeLight(new THREE.Color(6, 0.4, 0.3), 0.9, M.glow); b.position.set(-3, 4.95, FUS_Z * s); model.add(b); return b; });
  const navG = makeLight(new THREE.Color(0.2, 5, 0.6), 0.6, M.glow); navG.position.set(1.4, WING_Y + 0.72, SPAN / 2); model.add(navG);
  const navR = makeLight(new THREE.Color(5, 0.3, 0.2), 0.6, M.glow); navR.position.set(1.4, WING_Y + 0.72, -SPAN / 2); model.add(navR);
  // engine exhaust shimmer
  const heat = [];
  for (const z of ENGINES) for (const s of [1, -1]) {
    const h = makeLight(new THREE.Color(0.6, 0.45, 0.35), 1.1, M.glow); h.position.set(1.0, WING_Y - 0.95, z * s); model.add(h); heat.push(h);
  }

  const labels = !withLabels ? [] : [
    [model, [2.5, WING_Y + 0.9, FUS_Z + 6], 'WhiteKnightTwo carrier', 'Twin fuselages, four jets, 43 m wing'],
    [model, [MATE.x + 0.6, WING_Y - 0.6, 0.4], 'Release hooks', 'Hold SpaceShipTwo under the centre wing'],
  ].map(([parent, p, t, s]) => { const o = callout(t, s); o.position.set(...p); o.visible = false; parent.add(o); return o; });

  function update(w, time, o = {}) {
    root.visible = !!w.visible;
    if (!w.visible) return;
    root.position.set(w.x, w.alt, w.z);
    root.rotation.y = w.heading;
    pitchG.rotation.z = w.pitch;
    bankG.rotation.x = w.bank;
    const fold = 1 - w.gear;
    for (const l of legs) { l.g.visible = w.gear > 0.04; l.g.rotation.z = l.dir * fold * 1.5; }
    const blink = (time % 1.2) < 0.1 ? 1 : 0.05;
    beacons.forEach((b, i) => { b.material.opacity = w.power > 0.05 ? (i ? ((time + 0.6) % 1.2 < 0.1 ? 1 : 0.05) : blink) : 0; });
    navG.material.opacity = navR.material.opacity = w.power > 0.05 ? 1 : 0;
    for (const h of heat) h.material.opacity = 0.25 * w.power;
    for (const l of labels) l.visible = !!o.labels && !!o.mated;
  }

  return { root, update, materials: M };
}
