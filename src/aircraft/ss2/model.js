import * as THREE from 'three';
import { DEG, clamp01, smooth, lerp, monotone } from '../../core/math.js';
import { loft, superRing, liftingSurface, panelTexture, glowTexture, mesh, wheel, makeLight, callout, makeArrow } from '../../core/geometry.js';
import { FEATHER_DEG, SS2_CG } from './timeline.js';

// Procedural SpaceShipTwo-class spaceplane. Axes: +X forward, +Y up, +Z starboard. Units: metres.
// The origin is on the ground, under the ship standing on its main wheels and nose skid.
// Proportions follow the CC BY-SA three-view in public/blueprints (see index.js): 18.3 m long
// overall, 8.3 m across the tail booms and about 11.4 m across the outboard tailplanes.
// The "feather" (the twin booms, their fins and tailplanes, and the rear of the inner wing)
// swings up to 60° about a spanwise hinge line at x = HINGE.x.

export const NOSE_X = 9.0;
export const TAIL_X = -9.3;
export const HINGE = { x: -1.3, y: 1.42 };
export const CG = SS2_CG;
const BOOM_Z = 3.32;                    // boom centreline
const WING_Y = 1.18;                    // wing chord plane
const MAIN = { x: -0.6, z: 1.55, r: 0.32 };
const SKID_X = 5.4;

/* ---------------------------------------------------------------- materials */

function makeMaterials() {
  const panel = panelTexture({ cols: 4, lineAlpha: 0.22 });
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.08, map: panel, ...extra });
  return {
    skin: std(0xf2f4f6),
    skinGrey: std(0xc9ced3),
    edge: std(0x8e959c, { roughness: 0.5 }),
    nozzle: new THREE.MeshStandardMaterial({ color: 0x2a2826, roughness: 0.8, metalness: 0.2, side: THREE.DoubleSide }),
    nozzleIn: new THREE.MeshBasicMaterial({ color: 0x0a0806, side: THREE.DoubleSide }),
    window: new THREE.MeshPhysicalMaterial({ color: 0x0d1418, roughness: 0.05, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.8 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.4, metalness: 0.5 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.92 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc4cad0, roughness: 0.3, metalness: 0.9 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2a2e31, roughness: 0.6, metalness: 0.3 }),
    glow: glowTexture(),
  };
}

/* ----------------------------------------------------------------- fuselage */

const FUS = {
  x: [9.0, 8.75, 8.3, 7.6, 6.6, 5.4, 4.2, 2.0, 0.0, -1.5, -3.0, -4.2, -5.0, -5.57],
  hw: [0.03, 0.3, 0.52, 0.76, 0.96, 1.08, 1.13, 1.14, 1.14, 1.11, 1.0, 0.82, 0.66, 0.55],
  yb: [1.72, 1.52, 1.34, 1.13, 0.95, 0.86, 0.82, 0.8, 0.8, 0.84, 0.96, 1.14, 1.27, 1.38],
  yt: [1.75, 1.98, 2.2, 2.48, 2.76, 2.95, 3.04, 3.08, 3.08, 3.04, 2.92, 2.7, 2.56, 2.46],
};
const FF = Object.fromEntries(['hw', 'yb', 'yt'].map((k) => [k, monotone(FUS.x, FUS[k])]));

function stationRings(x0, x1, K, ringAt) {
  const rings = [];
  for (let k = 0; k <= K; k++) { const u = 0.5 - 0.5 * Math.cos(Math.PI * k / K); rings.push(ringAt(x0 + (x1 - x0) * u)); }
  return rings;
}
const fusRing = (x, N = 56) => { const yb = FF.yb(x), yt = FF.yt(x); return superRing(x, (yb + yt) / 2, 0, (yt - yb) / 2, FF.hw(x), 2.1, 2.4, N); };
// point on the fuselage surface at station x and angle th (0 = starboard side, +90° = top)
function fusPoint(x, th) {
  const yb = FF.yb(x), yt = FF.yt(x), hh = (yt - yb) / 2, s = Math.sin(th), c = Math.cos(th);
  const e = 2 / (s >= 0 ? 2.1 : 2.4);
  return new THREE.Vector3(x, (yb + yt) / 2 + hh * Math.sign(s) * Math.abs(s) ** e, FF.hw(x) * Math.sign(c) * Math.abs(c) ** e);
}

function buildFuselage(M) {
  const g = new THREE.Group();
  const rings = stationRings(-5.57, 9.0, 90, (x) => fusRing(x));
  g.add(mesh(loft(rings, { capStart: true, smoothSeam: true, uv: (u, _v, p) => [p.x * 0.25, u * 1.8] }), M.skin));
  // grey nose cap
  const cap = loft(stationRings(8.1, 9.0, 16, (x) => fusRing(x)), { capEnd: true, smoothSeam: true });
  cap.scale(1, 1, 1.004); cap.translate(0, 0, 0);
  g.add(mesh(cap, M.skinGrey));
  // rocket nozzle: a short bell at the tail
  const bell = new THREE.LatheGeometry([[0.47, 0.25], [0.5, 0.0], [0.55, -0.3], [0.6, -0.55]].map(([r, y]) => new THREE.Vector2(r, y)), 32).rotateZ(Math.PI / 2);
  const noz = mesh(bell, M.nozzle); noz.position.set(-5.5, (FF.yb(-5.57) + FF.yt(-5.57)) / 2, 0); g.add(noz);
  const throat = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32).rotateY(-Math.PI / 2), M.nozzleIn); throat.position.set(-5.6, noz.position.y, 0); g.add(throat);

  // cabin windows: two rows of big round windows each side, two cockpit windows each side
  const winGeo = new THREE.CircleGeometry(0.2, 28), ringGeo = new THREE.RingGeometry(0.2, 0.26, 28);
  const n = new THREE.Vector3(), q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
  const addWindow = (x, th, side, scale = 1) => {
    const p = fusPoint(x, th), pa = fusPoint(x, th + 0.02), pb = fusPoint(x + 0.02, th);
    n.subVectors(pa, p).cross(new THREE.Vector3().subVectors(pb, p)).normalize();
    if (n.z < 0) n.negate();
    p.z *= side; n.z *= side;
    q.setFromUnitVectors(Z, n);
    const w = new THREE.Mesh(winGeo, M.window); w.position.copy(p).addScaledVector(n, 0.012); w.quaternion.copy(q); w.scale.setScalar(scale);
    const r = new THREE.Mesh(ringGeo, M.frame); r.position.copy(p).addScaledVector(n, 0.008); r.quaternion.copy(q); r.scale.setScalar(scale);
    g.add(w, r);
  };
  for (const side of [1, -1]) {
    for (const x of [1.3, 2.7, 4.1]) { addWindow(x, 8 * DEG, side); addWindow(x, 58 * DEG, side, 0.9); }
    addWindow(6.05, 38 * DEG, side, 0.95); addWindow(6.75, 52 * DEG, side, 0.7);
  }
  return { group: g, nozzle: noz };
}

/* -------------------------------------------------------------------- wings */

// Leading edge of the strake and wing, from the fuselage side to the boom
const xLE = (z) => 4.04 - 1.425 * (z - 1.01);

function buildWing(M) {
  const g = new THREE.Group();
  // fixed wing: leading edge to the hinge line, from inside the fuselage out to the boom
  const st = [0.6, 1.1, 2.0, 2.9, 3.62].map((z) => {
    const le = Math.min(xLE(Math.max(z, 1.01)), 4.6);
    return { z, xLE: le, chord: le - HINGE.x, y: WING_Y, t: 0.09 * Math.min(1, 5.5 / (le - HINGE.x)) };
  });
  g.add(mesh(liftingSurface(st, { t: 0.08, N: 22 }), M.skin));
  // fixed boom nose: a fairing along the wing tip, ahead of the hinge
  const pod = boomGeo(0.32, HINGE.x + 0.02, true);
  g.add(mesh(pod, M.skin));
  return g;
}

// Boom cross-section: a rounded box, z centred on BOOM_Z
function boomRing(x, x0, x1, nose) {
  const u = clamp01((x0 - x) / (x0 - x1));
  const fwd = nose ? smooth(0, 0.6, u) : 1;
  const aft = nose ? 1 : 1 - 0.55 * smooth(0.55, 1, u);
  const hw = 0.3 * (0.25 + 0.75 * fwd) * aft;
  const yb = WING_Y - 0.18 * fwd;
  const yt = WING_Y + (0.12 + 0.5 * fwd) * aft;
  return superRing(x, (yb + yt) / 2, BOOM_Z, (yt - yb) / 2, hw, 3, 3, 28);
}
function boomGeo(x0, x1, nose) {
  return loft(stationRings(x0, x1, 24, (x) => boomRing(x, x0, x1, nose)), { capStart: true, capEnd: true, smoothSeam: true, uv: (u, _v, p) => [p.x * 0.25, u] });
}

// The feather: everything aft of the hinge line that rotates. Coordinates relative to the hinge.
function buildFeather(M) {
  const g = new THREE.Group(); g.position.set(HINGE.x, HINGE.y, 0);
  const inner = new THREE.Group(); inner.position.set(-HINGE.x, -HINGE.y, 0); g.add(inner);
  // feather flap: the rear of the inner wing, across the top of the aft fuselage
  const flap = liftingSurface([
    { z: 0, xLE: HINGE.x, chord: 2.15, y: WING_Y + 0.62 },
    { z: 0.95, xLE: HINGE.x, chord: 2.15, y: WING_Y + 0.55 },
    { z: 1.25, xLE: HINGE.x, chord: 2.1, y: WING_Y + 0.1 },
    { z: 3.1, xLE: HINGE.x, chord: 2.05, y: WING_Y + 0.02 },
  ], { t: 0.07, N: 18, c0: 0.0 });
  const fl = mesh(flap, M.skin); inner.add(fl);
  const flL = fl.clone(); flL.scale.z = -1; inner.add(flL);
  // spar fairing along the hinge
  const spar = mesh(new THREE.CylinderGeometry(0.14, 0.14, 2 * BOOM_Z, 16).rotateX(Math.PI / 2), M.skinGrey);
  spar.position.set(0, 0, 0); g.add(spar);

  const sides = [1, -1].map((s) => {
    const side = new THREE.Group(); side.scale.z = s; inner.add(side);
    side.add(mesh(boomGeo(HINGE.x, TAIL_X, false), M.skin));
    // vertical fin, swept, rising from the top of the boom
    const FIN_Y = WING_Y + 0.55;
    const fin = liftingSurface([
      { z: 0, xLE: -2.6, chord: 6.7, t: 0.05 },
      { z: 2.0, xLE: -5.0, chord: 3.4, t: 0.06 },
      { z: 3.4, xLE: -7.4, chord: 1.4, t: 0.06 },
    ], { N: 16 });
    fin.rotateX(-Math.PI / 2);                  // span up
    const finM = mesh(fin, M.skin); finM.position.set(0, FIN_Y, BOOM_Z); side.add(finM);
    // outboard tailplane, two thirds of the way up the fin
    const stab = liftingSurface([
      { z: BOOM_Z, xLE: -5.1, chord: 3.0, y: FIN_Y + 2.0, t: 0.06 },
      { z: 5.69, xLE: -7.75, chord: 0.36, y: FIN_Y + 2.0, t: 0.06 },
    ], { N: 16 });
    side.add(mesh(stab, M.skin));
    // reaction-control thruster pod on the boom tip
    const rcs = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 10).rotateZ(Math.PI / 2), M.dark); rcs.position.set(TAIL_X + 0.15, WING_Y + 0.4, BOOM_Z); side.add(rcs);
    return side;
  });
  return { group: g, sides, flap: fl };
}

/* -------------------------------------------------------------------- gear */

function buildGear(M) {
  const mains = [1, -1].map((s) => {
    const g = new THREE.Group(); g.position.set(MAIN.x, WING_Y - 0.12, MAIN.z * s);
    const leg = new THREE.Group(); g.add(leg);
    const len = WING_Y - 0.12 - MAIN.r;
    const strut = mesh(new THREE.CylinderGeometry(0.06, 0.07, len, 10), M.metal); strut.position.y = -len / 2; leg.add(strut);
    const w = wheel(MAIN.r, 0.2, M.tyre, M.metal); w.position.set(0, -len, 0.08 * s); leg.add(w);
    return g;
  });
  const skid = new THREE.Group(); skid.position.set(SKID_X, FF.yb(SKID_X) + 0.05, 0);
  const sLen = FF.yb(SKID_X) + 0.05 - 0.06;
  const sStrut = mesh(new THREE.BoxGeometry(0.12, sLen, 0.12).translate(0, -sLen / 2, 0), M.metal); skid.add(sStrut);
  const pad = mesh(new THREE.BoxGeometry(0.9, 0.08, 0.28).translate(-0.1, -sLen - 0.0, 0), M.dark); skid.add(pad);
  return { mains, skid, sLen };
}

/* --------------------------------------------------------------- materials */

function plumeMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uOn: { value: 0 }, uTime: { value: 0 }, uThin: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform float uOn, uTime, uThin; varying vec2 vUv;
      void main(){
        float along = vUv.y;                       // 1 at the nozzle, 0 at the tail of the flame
        float d = 1.0 - along;
        float diamonds = mix(0.65 + 0.35 * cos(d * 30.0 - uTime * 3.0), 1.0, uThin);
        float flick = 0.82 + 0.18 * sin(uTime * 61.0 + d * 11.0) * sin(uTime * 23.0);
        float fade = smoothstep(0.0, 0.5, along) * (0.25 + 0.75 * along);
        float edge = pow(sin(vUv.x * 3.14159), mix(0.7, 1.6, uThin));
        vec3 hot = vec3(1.0, 0.92, 0.75), mid = vec3(1.0, 0.55, 0.2);
        vec3 col = mix(mid, hot, diamonds * along * along);
        float a = uOn * fade * edge * flick * mix(1.0, 0.45, uThin);
        gl_FragColor = vec4(col * 2.2 * a, a);
      }`,
  });
}

/* ------------------------------------------------------------------- build */

export function createSS2({ labels: withLabels = true } = {}) {
  const M = makeMaterials();
  const root = new THREE.Group();
  const pitchG = new THREE.Group(); root.add(pitchG);
  const bankG = new THREE.Group(); pitchG.add(bankG);
  // rotate about the centre of gravity: the model hangs under it
  const model = new THREE.Group(); model.position.set(-CG.x, -CG.y, 0); bankG.add(model);
  pitchG.position.set(CG.x, CG.y, 0);

  const fus = buildFuselage(M); model.add(fus.group);
  const wing = buildWing(M); model.add(wing);
  const wingL = wing.clone(); wingL.scale.z = -1; model.add(wingL);
  const feather = buildFeather(M); model.add(feather.group);
  const gear = buildGear(M); gear.mains.forEach((m) => model.add(m)); model.add(gear.skid);

  // rocket flame and nozzle glow
  const plume = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.32, 1, 28, 8, true).rotateZ(Math.PI / 2).translate(-0.5, 0, 0), plumeMaterial());
  plume.position.set(-6.05, fus.nozzle.position.y, 0); plume.renderOrder = 5; plume.visible = false; model.add(plume);
  const glow = makeLight(new THREE.Color(5, 3, 1.4), 3.2, M.glow); glow.position.set(-6.1, fus.nozzle.position.y, 0); model.add(glow);
  // reaction-control puffs at the nose and boom tips
  const rcs = [[8.2, 2.3, 0.45], [8.2, 2.3, -0.45], [TAIL_X + 0.1, WING_Y + 0.4, BOOM_Z], [TAIL_X + 0.1, WING_Y + 0.4, -BOOM_Z]].map(([x, y, z]) => {
    const s = makeLight(new THREE.Color(2.2, 2.4, 2.6), 0.9, M.glow); s.position.set(x, y, z); s.material.opacity = 0; model.add(s); return s;
  });
  // navigation lights
  const navR = makeLight(new THREE.Color(5, 0.3, 0.2), 0.45, M.glow); navR.position.set(-1.0, WING_Y + 0.4, -BOOM_Z - 0.32); model.add(navR);
  const navG = makeLight(new THREE.Color(0.2, 5, 0.6), 0.45, M.glow); navG.position.set(-1.0, WING_Y + 0.4, BOOM_Z + 0.32); model.add(navG);

  // centre of gravity and centre of pressure markers (shown with the forces)
  const markers = new THREE.Group(); markers.visible = false; model.add(markers);
  const cgMark = cgMarker(); cgMark.position.set(CG.x, CG.y, 0); markers.add(cgMark);
  const cpMark = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.5, 0.5), depthTest: false, toneMapped: false }));
  cpMark.renderOrder = 22; markers.add(cpMark);
  const cpLabel = callout('Centre of pressure', 'Where the drag acts'); cpMark.add(cpLabel);
  const cgLabel = callout('Centre of gravity', 'Where the weight acts'); cgMark.add(cgLabel);

  // callouts
  const R = feather.sides[0];
  const labels = !withLabels ? [] : [
    [R, [-4.2, WING_Y + 1.6, BOOM_Z + 0.1], 'The feather', 'Booms, fins and rear wing swing up 60°'],
    [feather.group, [0, 0.25, 1.4], 'Feather hinge and locks', 'Unlocked at Mach 1.4, raised after burn-out'],
    [model, [-5.9, fus.nozzle.position.y - 0.4, 0], 'Hybrid rocket motor', 'Nitrous oxide burning a solid fuel'],
    [model, [2.7, 2.4, 1.05], 'Cabin', 'Two pilots, up to six seats, big round windows'],
    [R, [TAIL_X + 0.2, WING_Y + 0.5, BOOM_Z + 0.2], 'Reaction control', 'Small gas jets steer in near-vacuum'],
    [gear.skid, [0.2, -gear.sLen, 0], 'Nose skid', 'Lands on two wheels and a skid'],
  ].map(([parent, p, t, s]) => { const o = callout(t, s); o.position.set(...p); o.visible = false; parent.add(o); return o; });

  // force arrows live in world space
  const forces = new THREE.Group(); forces.visible = false;
  const arrows = { thrust: makeArrow(0x5fd4e6), lift: makeArrow(0x7be08a), drag: makeArrow(0xff6b6b), weight: makeArrow(0xffa94d), pylon: makeArrow(0xb48cff), wind: makeArrow(0x9fc3ff, 0.7) };
  Object.values(arrows).forEach((a) => forces.add(a.group));

  let lastPitch = null, pitchRate = 0;
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q = new THREE.Quaternion();
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
  const cpClean = new THREE.Vector3(-1.2, 1.5, 0), cpFeather = new THREE.Vector3();

  function update(st, dt, time, o = {}) {
    root.position.set(st.pos.x, st.alt, st.pos.z);
    root.rotation.y = st.heading;
    pitchG.rotation.z = st.pitch;
    bankG.rotation.x = st.bank;
    if (dt > 0 && lastPitch !== null) pitchRate = lerp(pitchRate, (st.pitch - lastPitch) / dt, Math.min(1, dt * 5));
    lastPitch = st.pitch;

    const fa = st.feather * FEATHER_DEG * DEG;
    feather.group.rotation.z = -fa;

    // gear: mains fold forward into the wing, the skid swings back into the nose
    const shown = st.gear > 0.04;
    for (const m of gear.mains) { m.visible = shown; m.rotation.z = (1 - st.gear) * 1.45; }
    gear.skid.visible = shown; gear.skid.rotation.z = -(1 - st.gear) * 1.35;

    // rocket
    const on = st.motor;
    plume.visible = on > 0.01;
    const thin = smooth(20000, 60000, st.altMSL ?? st.alt);
    plume.scale.set(7 + 9 * thin + 3 * on, 1 + 3.2 * thin, 1 + 3.2 * thin);
    plume.material.uniforms.uOn.value = on;
    plume.material.uniforms.uThin.value = thin;
    plume.material.uniforms.uTime.value = time;
    glow.material.opacity = on;
    glow.scale.setScalar(3.2 + 1.2 * Math.sin(time * 47) * on);

    // RCS jets fire while the ship turns in thin air
    const fire = (st.q ?? 0) < 400 && st.mated === 0 && st.wow === 0 ? clamp01((Math.abs(pitchRate) - 0.01) * 20) : 0;
    rcs.forEach((s, i) => { s.material.opacity = fire * (((time * 9 + i * 0.37) % 1) < 0.5 ? 1 : 0.3) * ((pitchRate < 0) === (i < 2) ? 1 : 0.15); });

    const blink = ((time % 1.4) < 0.08) ? 1 : 0.2;
    navR.material.opacity = navG.material.opacity = 0.4 + 0.6 * blink;

    for (const l of labels) l.visible = !!o.labels;

    forces.visible = !!o.forces;
    markers.visible = !!o.forces && st.mated === 0;
    if (o.forces) {
      root.updateMatrixWorld(true);
      model.getWorldQuaternion(q);
      const fwdW = v2.copy(X).applyQuaternion(q);
      const W = 6;
      const weightN = st.mass * 9.81, cap = (x) => Math.min(x, 4.5);
      model.localToWorld(v1.set(CG.x, CG.y, 0));
      const cgW = v1.clone();
      arrows.weight.set(cgW, DOWN, W);
      // thrust along the body axis, from the nozzle
      model.localToWorld(v3.set(-6.2, fus.nozzle.position.y, 0));
      arrows.thrust.set(v3.clone().addScaledVector(fwdW, -cap(st.thrust / weightN) * W), fwdW, cap(st.thrust / weightN) * W);
      // the velocity direction in world space (heading frame, climb angle gamma)
      const ch = Math.cos(st.heading), sh = Math.sin(st.heading), cgm = Math.cos(st.gamma), sgm = Math.sin(st.gamma);
      const velW = new THREE.Vector3(ch * cgm, sgm, -sh * cgm);
      // centre of pressure: between the clean position and the raised feather's
      cpFeather.set(HINGE.x - 2.4 * Math.cos(fa) + 0.0, HINGE.y + 2.4 * Math.sin(fa) + 0.4, 0);
      const cpL = v3.copy(cpClean).lerp(cpFeather, st.feather);
      cpMark.position.copy(cpL);
      const cpW = model.localToWorld(cpL.clone());
      const dragN = st.mated ? 0 : st.drag;
      arrows.drag.set(cpW, velW.clone().negate(), cap(dragN / weightN) * W);
      // lift normal to the flight path, in the plane of symmetry
      const upW = Y.clone().applyQuaternion(q);
      const liftDir = upW.clone().addScaledVector(velW, -upW.dot(velW)).normalize();
      arrows.lift.set(model.localToWorld(v3.set(-0.4, WING_Y + 0.6, 0)), liftDir, st.mated ? 0 : cap(Math.abs(st.lift) / weightN) * W * 0.9);
      arrows.pylon.set(model.localToWorld(v3.set(0.3, 3.1, 0)), upW, st.mated ? W * (st.fNorm ?? 1) : 0);
      // the oncoming air, drawn upstream of the centre of gravity
      const windLen = st.mated || (st.q ?? 0) < 30 ? 0 : 5;
      arrows.wind.set(cgW.clone().addScaledVector(velW, 8), velW.clone().negate(), windLen);
      cpLabel.visible = cgLabel.visible = st.feather > 0.5;
    }
  }

  // world positions used by the world (smoke trail, camera)
  function cgWorld(out) { root.updateMatrixWorld(true); return model.localToWorld(out.set(CG.x, CG.y, 0)); }
  function nozzleWorld(out) { return model.localToWorld(out.set(-6.3, fus.nozzle.position.y, 0)); }
  function wheelsWorld(out) { model.localToWorld(out[0].set(MAIN.x, 0.05, MAIN.z)); model.localToWorld(out[1].set(MAIN.x, 0.05, -MAIN.z)); model.localToWorld(out[2].set(SKID_X - 0.1, 0.03, 0)); return out; }

  return { root, forces, update, cgWorld, nozzleWorld, wheelsWorld, materials: M, model };
}

function cgMarker() {
  const g = new THREE.Group();
  const mk = (c) => new THREE.MeshBasicMaterial({ color: c, depthTest: false, toneMapped: false });
  const a = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14, 0, Math.PI / 2, 0, Math.PI / 2), mk(0x111111));
  const parts = [];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 2; j++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8, i * Math.PI / 2, Math.PI / 2, j * Math.PI / 2, Math.PI / 2), mk((i + j) % 2 ? 0xffffff : 0x111111));
      m.renderOrder = 22; parts.push(m);
    }
  }
  g.add(...parts);
  a.geometry.dispose();
  return g;
}
