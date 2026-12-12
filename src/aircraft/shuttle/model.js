import * as THREE from 'three';
import { DEG, clamp01, smooth, lerp, monotone } from '../../core/math.js';
import { loft, superRing, aerofoil2D, glowTexture, mesh, wheel, makeLight, callout, makeArrow } from '../../core/geometry.js';

// Procedural Space Shuttle orbiter, in a generic white-and-black thermal protection scheme (no markings).
// Axes: +X forward, +Y up, +Z starboard. Units: metres. Origin on the ground with the gear down.
// Outlines were measured from NASA's public-domain four-view (see index.js) at 45.7 px per metre;
// D(x) converts a drawing station (metres aft of the nose tip, negative) to model x.

export const NOSE_X = 24.0;
const D = (xd) => NOSE_X + xd;
export const CG = { x: D(-23.4), y: 4.6 };          // centre of gravity, roughly 63% of the length aft of the nose
export const MAIN = { x: D(-25.2), z: 3.45, r: 0.57 }; // main gear axle (two wheels each side)
export const NOSE = { x: D(-6.33), r: 0.41 };          // nose gear axle
const CHUTE_AT = { x: D(-35.6), y: 9.5 };              // drag chute housing at the base of the fin

/* ---------------------------------------------------------- materials */

// Thermal protection: black tiles where the surface faces down (and around the windows), white tiles and
// blankets on top, grey reinforced carbon-carbon on the nose cap and leading edges. Tile joints are drawn
// procedurally in object space. uHeat and uFlow make the surfaces facing the oncoming air glow during entry.
// The orbiter's frame comes from the camera-relative position (uViewToModel, set per frame by createShuttle),
// never from world coordinates: thousands of km from the origin, float32 world positions are too coarse and
// the tile and window masks flicker.
function tpsMaterial(shared) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjP; varying vec3 vObjN; uniform mat4 uViewToModel;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vObjP = (uViewToModel * (modelViewMatrix * vec4(transformed, 1.0))).xyz;
        vObjN = mat3(uViewToModel) * transformedNormal;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vObjP; varying vec3 vObjN;
        uniform float uHeat; uniform vec3 uFlow;
        float th(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 P = vObjP;                                  // position in the orbiter's own frame
        vec3 N = normalize(vObjN);
        float black = smoothstep(-0.12, -0.42, N.y);
        black = max(black, step(${D(-7.0).toFixed(2)}, P.x) * step(P.x, ${D(-4.4).toFixed(2)}) * step(5.6, P.y) * step(-0.3, N.y)); // window surround
        black = max(black, step(${D(-1.4).toFixed(2)}, P.x) * step(N.y, 0.3));                        // chin of the nose
        float rcc = max(step(${D(-0.55).toFixed(2)}, P.x), smoothstep(0.62, 0.8, N.x) * step(P.y, 4.5));  // nose cap and wing leading edges
        // tiles: 15 cm squares on the two axes across the dominant normal
        vec3 a = abs(N);
        vec2 q = a.y > a.x && a.y > a.z ? P.xz : (a.z > a.x ? P.xy : P.zy);
        vec2 g = q / 0.152, f = abs(fract(g) - 0.5), w = fwidth(g);
        float joint = max(1.0 - smoothstep(0.46 - w.x, 0.5, f.x), 1.0 - smoothstep(0.46 - w.y, 0.5, f.y));
        joint *= clamp(1.0 - max(w.x, w.y) * 2.0, 0.0, 1.0);
        float shade = th(vec3(floor(g), 1.7));
        vec3 white = vec3(0.80, 0.80, 0.77) * (0.95 + 0.07 * shade);
        vec3 tileB = vec3(0.034, 0.034, 0.038) * (0.75 + 0.6 * shade);
        vec3 col = mix(white, tileB, black);
        col = mix(col, vec3(0.20, 0.20, 0.21), rcc);
        col = mix(col, black > 0.5 ? col * 2.2 + 0.015 : col * 0.82, joint * 0.55);
        // payload bay door seams along the top
        float bay = step(${D(-27.4).toFixed(2)}, P.x) * step(P.x, ${D(-8.6).toFixed(2)}) * step(7.2, P.y) * step(0.5, N.y);
        float seam = max(1.0 - smoothstep(0.015, 0.04, abs(P.z)), 1.0 - smoothstep(0.015, 0.04, abs(abs(P.z) - 2.45)));
        col *= 1.0 - 0.6 * bay * seam;
        diffuseColor.rgb *= col;
        float glowAmt = uHeat * pow(max(dot(N, uFlow), 0.0), 2.0) * (0.35 + 0.65 * black + rcc);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.36, 0.1) * glowAmt * 1.5;`);
  };
  return m;
}

function makeMaterials() {
  const shared = { uViewToModel: { value: new THREE.Matrix4() }, uHeat: { value: 0 }, uFlow: { value: new THREE.Vector3(1, 0, 0) } };
  return {
    shared,
    tps: tpsMaterial(shared),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0b0e12, roughness: 0.05, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03 }),
    nozzle: new THREE.MeshStandardMaterial({ color: 0x8b8f93, roughness: 0.38, metalness: 0.85, side: THREE.DoubleSide }),
    nozzleIn: new THREE.MeshStandardMaterial({ color: 0x2c2a28, roughness: 0.6, metalness: 0.6, side: THREE.BackSide }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.7, metalness: 0.3 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.3, metalness: 0.9 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.92 }),
    opening: new THREE.MeshBasicMaterial({ color: 0x070809, side: THREE.DoubleSide }),
    chute: new THREE.MeshStandardMaterial({ color: 0xe9e2d4, roughness: 0.9, side: THREE.DoubleSide }),
    chuteBand: new THREE.MeshStandardMaterial({ color: 0xd8632b, roughness: 0.9, side: THREE.DoubleSide }),
    line: new THREE.LineBasicMaterial({ color: 0xc9c2b4, transparent: true, opacity: 0.7 }),
    glow: glowTexture(),
  };
}

/* ------------------------------------------------------------ fuselage */

// Stations in drawing metres: half-width, belly and top heights, and superellipse exponents for the
// upper and lower halves (2 = ellipse, larger = boxier). From the top and side views.
const FUS = {
  x: [0, -0.25, -0.5, -0.9, -1.4, -2.2, -3.1, -4.0, -4.9, -5.3, -5.7, -6.2, -6.6, -7.1, -7.9, -9.0, -13, -18, -23, -27.2, -30.5, -32.6],
  hw: [0.03, 0.22, 0.36, 0.53, 0.72, 0.98, 1.28, 1.6, 1.9, 2.02, 2.13, 2.26, 2.37, 2.46, 2.6, 2.65, 2.65, 2.65, 2.65, 2.68, 2.8, 2.9],
  yb: [3.08, 2.72, 2.48, 2.28, 2.13, 2.0, 1.97, 1.95, 1.94, 1.93, 1.93, 1.93, 1.93, 1.91, 1.9, 1.9, 1.92, 2.01, 2.21, 2.43, 2.72, 2.95],
  yt: [3.14, 3.5, 3.8, 4.03, 4.3, 4.75, 5.21, 5.69, 6.15, 6.59, 6.91, 7.13, 7.29, 7.4, 7.53, 7.58, 7.83, 8.16, 8.51, 8.75, 8.85, 8.7],
  nt: [2, 2, 2.05, 2.1, 2.15, 2.2, 2.25, 2.3, 2.35, 2.4, 2.5, 2.6, 2.7, 2.8, 3.0, 3.2, 3.6, 3.6, 3.6, 3.6, 3.4, 3.2],
  nb: [2, 2.1, 2.3, 2.5, 2.8, 3.1, 3.4, 3.7, 4.0, 4.2, 4.4, 4.5, 4.6, 4.7, 4.8, 5, 5, 5, 5, 5, 4.6, 4],
};
const FF = Object.fromEntries(['hw', 'yb', 'yt', 'nt', 'nb'].map((k) => [k, monotone(FUS.x, FUS[k])]));
const fusRing = (xd, inflate = 0, N = 64) => {
  const yb = FF.yb(xd) - inflate, yt = FF.yt(xd) + inflate;
  return superRing(D(xd), (yb + yt) / 2, 0, (yt - yb) / 2, FF.hw(xd) + inflate, FF.nt(xd), FF.nb(xd), N);
};
function stations(x0, x1, K, cosine = true) {
  const out = [];
  for (let k = 0; k <= K; k++) { const u = cosine ? 0.5 - 0.5 * Math.cos(Math.PI * k / K) : k / K; out.push(x0 + (x1 - x0) * u); }
  return out;
}

function buildFuselage(M) {
  const g = new THREE.Group();
  // dense near the nose, where the shape changes fastest
  const xs = [...stations(0, -9, 70).slice(0, -1), ...stations(-9, -32.6, 40, false)];
  g.add(mesh(loft(xs.map((x) => fusRing(x)), { capStart: true, capEnd: true, smoothSeam: true }), M.tps));
  // aft bulkhead: dark, with the engines in front of it
  const bulk = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4).rotateY(Math.PI / 2), M.dark);
  bulk.position.set(D(-32.62), 5.8, 0); g.add(bulk);
  return g;
}

// Crew-module windows: six windscreen panes, two overhead and side windows, as dark patches just proud of the skin.
function buildWindows(M) {
  const g = new THREE.Group();
  const patch = (x0, x1, a0, a1) => {
    const rings = stations(x0, x1, 6, false).map((xd) => {
      const yb = FF.yb(xd) - 0.025, yt = FF.yt(xd) + 0.025, hw = FF.hw(xd) + 0.025, cy = (yb + yt) / 2, hh = (yt - yb) / 2;
      const r = [];
      for (let i = 0; i <= 6; i++) {
        const th = (a0 + (a1 - a0) * i / 6) * DEG, s = Math.sin(th), c = Math.cos(th), e = 2 / FF.nt(xd);
        r.push(new THREE.Vector3(D(xd), cy + hh * Math.sign(s) * Math.abs(s) ** e, hw * Math.sign(c) * Math.abs(c) ** e));
      }
      return r;
    });
    g.add(mesh(loft(rings, { closed: false, ref: new THREE.Vector3(D((x0 + x1) / 2), 4, 0) }), M.glass, false));
  };
  // windscreen: three panes each side of the centre post, on the sloping forward face
  for (const [a0, a1] of [[64, 80], [46, 61], [28, 43], [100, 116], [119, 134], [137, 152]]) patch(-5.0, -5.55, a0, a1);
  patch(-6.0, -6.55, 70, 86); patch(-6.0, -6.55, 94, 110);   // overhead
  patch(-5.2, -6.0, 8, 22); patch(-5.2, -6.0, 158, 172);       // side
  return g;
}

/* ---------------------------------------------------------- surfaces */

// A lifting surface lofted from per-station sections, each covering chord fractions c0..c1 of its full chord.
// Stations: { span, xLE, chord, h, t, c0?, c1? }, the section in the X-height plane. half: +1 or -1 keeps only one side
// of the section (for the split rudder), with a flat inner face.
function surface(st, { camber = 0, N = 24, half = 0, capStart = true, capEnd = true } = {}) {
  const rings = st.map((s) => aerofoil2D(s.c0 ?? 0, s.c1 ?? 1, s.t, camber, N).map(([xc, y]) => {
    let yy = y * s.chord;
    if (half) yy = half > 0 ? Math.max(0, yy) : Math.min(0, yy);
    return new THREE.Vector3(s.xLE - xc * s.chord, s.h + yy, s.span);
  }));
  return loft(rings, { capStart, capEnd });
}

// Wing planform (drawing metres, starboard): 81° glove, 45° wing, slightly forward-raked trailing edge.
const wingLE = (z) => (z < 5.1 ? -7.6 - (z - 2.62) / 2.48 * 12.8 : z < 11.19 ? -20.4 - (z - 5.1) / 6.09 * 6.8 : -27.2 - (z - 11.19) / 0.55 * 1.4);
const wingTE = (z) => -30.3 - (11.74 - z) * 0.245;
const wingH = (z) => 2.55 + Math.max(0, z - 2.65) * Math.tan(3.5 * DEG); // chord plane, with 3.5° dihedral
const wingT = monotone([2.4, 3.5, 5.1, 8, 11.74], [0.055, 0.06, 0.085, 0.1, 0.12]);
const ELEVON_C = 2.1;                                                       // elevon chord
const ELEVON_SPAN = [[3.4, 7.3], [7.3, 11.1]];                             // inboard, outboard

function buildWing(M) {
  const zs = [2.4, 2.65, 3.0, 3.5, 4.2, 5.1, 6.0, 7.0, 8.0, 9.0, 10.0, 10.8, 11.19, 11.5, 11.68, 11.74];
  // the main box stops at the elevon hinge line where the elevons are, and runs to the trailing edge elsewhere
  const hingeAt = (z) => (z >= ELEVON_SPAN[0][0] - 0.05 && z <= ELEVON_SPAN[1][1] + 0.05 ? ELEVON_C : 0);
  const st = zs.map((z) => {
    const le = wingLE(z), te = wingTE(z), chord = le - te;
    return { span: z, xLE: D(le), chord, h: wingH(z), t: wingT(z), c1: 1 - hingeAt(z) / chord };
  });
  const g = new THREE.Group();
  g.add(mesh(surface(st, { camber: 0.012 }), M.tps));
  // elevons, hinged at the line ELEVON_C ahead of the trailing edge
  const elevons = ELEVON_SPAN.map(([z0, z1]) => {
    const zz = stations(z0, z1, 4, false);
    const hinge = (z) => D(wingTE(z) + ELEVON_C);
    const p0 = new THREE.Vector3(hinge(z0), wingH(z0), z0), p1 = new THREE.Vector3(hinge(z1), wingH(z1), z1);
    const est = zz.map((z) => { const le = wingLE(z), te = wingTE(z), chord = le - te; return { span: z, xLE: D(le), chord, h: wingH(z), t: wingT(z), c0: 1 - ELEVON_C / chord, c1: 1 }; });
    const geo = surface(est, { camber: 0.012 });
    geo.translate(-p0.x, -p0.y, -p0.z);
    const grp = new THREE.Group(); grp.position.copy(p0);
    grp.add(mesh(geo, M.tps));
    g.add(grp);
    return { group: grp, axis: p1.clone().sub(p0).normalize() };
  });
  return { group: g, elevons };
}

// Fin: leading edge from (−27.4, 8.8) to (−34.5, 16.9), trailing edge at −37.0; the aft 38% is the split rudder.
const finLE = (y) => -27.4 - (y - 8.8) * 0.877;
const FIN_TE = -37.0, RUD = [9.9, 16.4], RUD_C = 0.38;
function buildFin(M) {
  const ys = [8.2, 8.8, 9.9, 11.5, 13.5, 15.2, 16.4, 16.9];
  const finSt = (y, c0, c1) => { const le = finLE(y), chord = le - FIN_TE; return { span: y, xLE: D(le), chord, h: 0, t: 0.09, c0, c1 }; };
  const inRud = (y) => y >= RUD[0] - 0.01 && y <= RUD[1] + 0.01;
  const geo = surface(ys.map((y) => finSt(y, 0, inRud(y) ? 1 - RUD_C : 1)));
  geo.rotateX(-Math.PI / 2); // span along +Y
  const g = new THREE.Group();
  g.add(mesh(geo, M.tps));
  // split rudder: two halves on a common hinge line, opening like a book to act as a speedbrake
  const hx = (y) => D(finLE(y) - (finLE(y) - FIN_TE) * (1 - RUD_C));
  const p0 = new THREE.Vector3(hx(RUD[0]), RUD[0], 0), p1 = new THREE.Vector3(hx(RUD[1]), RUD[1], 0);
  const rudder = [1, -1].map((side) => {
    const gg = surface(stations(RUD[0], RUD[1], 4, false).map((y) => finSt(y, 1 - RUD_C, 1)), { half: side });
    gg.rotateX(-Math.PI / 2);
    gg.translate(-p0.x, -p0.y, -p0.z);
    const grp = new THREE.Group(); grp.position.copy(p0);
    grp.add(mesh(gg, M.tps));
    g.add(grp);
    return { group: grp, side };
  });
  return { group: g, rudder, hingeAxis: p1.clone().sub(p0).normalize() };
}

/* -------------------------------------------------------------- aft */

function buildOmsPods(M) {
  const g = new THREE.Group();
  const T = { x: [-26.2, -27.2, -29, -31.5, -33.4, -34.2], r: [0.15, 0.75, 1.15, 1.25, 1.15, 0.95] };
  const R = monotone(T.x, T.r);
  for (const s of [1, -1]) {
    const rings = stations(-26.2, -34.2, 24).map((xd) => superRing(D(xd), 8.15 + 0.15 * smooth(-26.5, -29, xd), 2.15 * s, R(xd) * 0.9, R(xd), 2.4, 3, 32));
    g.add(mesh(loft(rings, { capStart: true, capEnd: true, smoothSeam: true }), M.tps));
    // OMS engine nozzle
    const bell = new THREE.LatheGeometry([new THREE.Vector2(0.18, 0), new THREE.Vector2(0.28, 0.4), new THREE.Vector2(0.48, 1.1)], 24).rotateZ(Math.PI / 2);
    const n = mesh(bell, M.nozzle); n.position.set(D(-34.1), 8.2, 2.15 * s); g.add(n);
  }
  return g;
}

function buildEngines(M) {
  const g = new THREE.Group();
  // bell profile: throat, then out to the exit at 1.15 m radius, 3.1 m back
  const pts = [];
  for (let i = 0; i <= 16; i++) { const u = i / 16; pts.push(new THREE.Vector2(0.32 + 0.83 * Math.sqrt(u) * (0.35 + 0.65 * u), u * 3.1)); }
  const bellGeo = new THREE.LatheGeometry(pts, 40).rotateZ(Math.PI / 2);
  const engines = [[7.85, 0], [4.6, 1.7], [4.6, -1.7]].map(([y, z]) => {
    const e = new THREE.Group(); e.position.set(D(-32.6), y, z);
    e.add(mesh(bellGeo, M.nozzle), new THREE.Mesh(bellGeo, M.nozzleIn));
    const powerhead = mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.5, 20).rotateZ(Math.PI / 2), M.dark); powerhead.position.x = 0.1; e.add(powerhead);
    g.add(e);
    return e;
  });
  return { group: g, engines };
}

// Body flap: a broad plate under the engines, trimming pitch.
function buildBodyFlap(M) {
  const st = [-3.1, -1.5, 0, 1.5, 3.1].map((z) => ({ span: z, xLE: 0, chord: 2.25, h: 0, t: 0.1 }));
  const geo = surface(st);
  const grp = new THREE.Group(); grp.position.set(D(-32.55), 2.95, 0);
  grp.add(mesh(geo, M.tps));
  return grp;
}

/* -------------------------------------------------------------- gear */

function buildGear(M) {
  const g = new THREE.Group();
  const legs = [];
  const leg = (x, z, r, len, twin, foldDir) => {
    const pivot = new THREE.Group(); pivot.position.set(x, r + len, z); g.add(pivot);
    const strut = mesh(new THREE.CylinderGeometry(0.11, 0.13, len, 12).translate(0, -len / 2, 0), M.metal); pivot.add(strut);
    const axle = new THREE.Group(); axle.position.y = -len; pivot.add(axle);
    for (const dz of twin) { const w = wheel(r, 0.32, M.tyre, M.metal); w.position.z = dz; axle.add(w); }
    legs.push({ pivot, foldDir });
  };
  leg(NOSE.x, 0, NOSE.r, 1.95 - NOSE.r + 0.1, [-0.24, 0.24], 1);
  for (const s of [1, -1]) leg(MAIN.x, MAIN.z * s, MAIN.r, 2.3 - MAIN.r + 0.1, [-0.36, 0.36], 1);
  // bay doors on the belly, hinged along their outboard edges
  const doors = [];
  const door = (x, z, len, w, ySkin, s) => {
    const hinge = new THREE.Group(); hinge.position.set(x, ySkin, z + s * w / 2); g.add(hinge);
    const p = mesh(new THREE.BoxGeometry(len, 0.05, w).translate(0, 0, -s * w / 2), M.tps); hinge.add(p);
    doors.push({ hinge, s });
  };
  door(NOSE.x + 0.6, 0.45, 2.6, 0.9, 1.93, 1); door(NOSE.x + 0.6, -0.45, 2.6, 0.9, 1.93, -1);
  for (const s of [1, -1]) { door(MAIN.x + 0.4, MAIN.z * s + 0.62 * s, 3.6, 1.3, 2.36, s); door(MAIN.x + 0.4, MAIN.z * s - 0.62 * s, 3.6, 1.3, 2.36, -s); }
  return { group: g, legs, doors };
}

/* -------------------------------------------------------------- chute */

// Drag chute: 12.2 m canopy on long risers, streaming from the housing at the base of the fin.
function buildChute(M) {
  const g = new THREE.Group(); g.visible = false;
  const canopyG = new THREE.Group(); g.add(canopyG);
  const prof = [];
  for (let i = 0; i <= 14; i++) { const a = i / 14 * 0.48 * Math.PI; prof.push(new THREE.Vector2(Math.sin(a) * 6.1, -Math.cos(a) * 4.2 + 4.2)); }
  const can = new THREE.LatheGeometry(prof, 32).rotateZ(-Math.PI / 2); // opening faces +X (towards the orbiter)
  canopyG.add(mesh(can, M.chute, false));
  const band = new THREE.LatheGeometry(prof.slice(9, 12), 32).rotateZ(-Math.PI / 2); band.scale(1.003, 1.003, 1.003);
  canopyG.add(mesh(band, M.chuteBand, false));
  const lines = new THREE.BufferGeometry();
  const P = [];
  for (let i = 0; i < 32; i++) P.push(0, 0, 0);
  lines.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const risers = new THREE.LineSegments(lines, M.line); risers.frustumCulled = false; g.add(risers);
  return { group: g, canopyG, risers };
}

/* ------------------------------------------------------------- plasma */

// Glowing shock layer and wake during entry. Drawn in the wind frame (+X along the velocity).
function plasmaMaterial(kind) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: kind === 'wake' ? THREE.DoubleSide : THREE.FrontSide, toneMapped: false,
    uniforms: { uAmt: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uAmt, uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
        ${kind === 'wake'
    ? `float along = clamp(-vP.x / 150.0, 0.0, 1.0);
        float streak = n2(vec2(atan(vP.z, vP.y) * 6.0, vP.x * 0.08 + uTime * 9.0));
        float a = uAmt * (1.0 - along) * (1.0 - along) * (0.25 + 0.75 * rim) * (0.5 + 0.7 * streak) * smoothstep(0.0, 0.08, along);
        vec3 c = mix(vec3(1.0, 0.55, 0.25), vec3(0.95, 0.35, 0.6), along);`
    : `float front = smoothstep(-0.2, 0.7, normalize(vP).x);
        float flick = 0.85 + 0.15 * n2(vec2(atan(vP.z, vP.y) * 5.0, uTime * 6.0));
        float a = uAmt * front * pow(rim, 2.2) * flick * 0.9;
        vec3 c = mix(vec3(1.0, 0.5, 0.75), vec3(1.0, 0.62, 0.3), front);`}
        gl_FragColor = vec4(c * a * 1.6, a);
      }`,
  });
}

function buildPlasma() {
  const g = new THREE.Group(); g.visible = false;
  const shellMat = plasmaMaterial('shell');
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), shellMat);
  shell.scale.set(17, 14, 19); shell.position.set(2, -3, 0);
  const wakeMat = plasmaMaterial('wake');
  const wakeGeo = new THREE.CylinderGeometry(15, 4, 150, 32, 12, true).rotateZ(Math.PI / 2).translate(-75, 0, 0);
  const wake = new THREE.Mesh(wakeGeo, wakeMat); wake.position.set(-4, -1.5, 0);
  shell.renderOrder = wake.renderOrder = 5;
  g.add(shell, wake);
  return { group: g, mats: [shellMat, wakeMat] };
}

/* ------------------------------------------------------------ assembly */

export function createShuttle({ labels: withLabels = true } = {}) {
  const M = makeMaterials();
  const root = new THREE.Group(); root.name = 'shuttle';
  // root: position and heading; then flight-path angle, bank about the velocity, angle of attack, about the CG
  const gammaG = new THREE.Group(); gammaG.position.set(CG.x, CG.y, 0); root.add(gammaG);
  const bankG = new THREE.Group(); gammaG.add(bankG);
  const alphaG = new THREE.Group(); bankG.add(alphaG);
  const model = new THREE.Group(); model.position.set(-CG.x, -CG.y, 0); alphaG.add(model);

  model.add(buildFuselage(M), buildWindows(M), buildOmsPods(M));
  const sides = [1, -1].map((s) => {
    const grp = new THREE.Group(); grp.scale.z = s; model.add(grp);
    const w = buildWing(M); grp.add(w.group);
    return { s, elevons: w.elevons };
  });
  const fin = buildFin(M); model.add(fin.group);
  const eng = buildEngines(M); model.add(eng.group);
  const bodyFlap = buildBodyFlap(M); model.add(bodyFlap);
  const gear = buildGear(M); model.add(gear.group);
  const chute = buildChute(M); root.add(chute.group);
  const plasma = buildPlasma(); bankG.add(plasma.group);

  // camera space to the orbiter's frame, for the tile shader; worked out in double precision just before drawing
  const modelInv = new THREE.Matrix4();
  const setViewToModel = (renderer, scene, camera) => {
    M.shared.uViewToModel.value.multiplyMatrices(modelInv.copy(model.matrixWorld).invert(), camera.matrixWorld);
  };
  model.traverse((o) => { if (o.material === M.tps) o.onBeforeRender = setViewToModel; });

  // reaction control jets: forward module in the nose, aft modules in the OMS pods
  const rcsJets = [];
  const jet = (x, y, z, size) => { const s = makeLight(0xd6e8ff, size, M.glow); s.position.set(x, y, z); s.material.opacity = 0; model.add(s); rcsJets.push(s); };
  for (const s of [1, -1]) { jet(D(-1.6), 3.9, 0.95 * s, 2.2); jet(D(-2.1), 3.3, 1.05 * s, 2.2); jet(D(-33.6), 8.4, 3.35 * s, 2.6); jet(D(-33.2), 7.3, 2.6 * s, 2.6); }
  jet(D(-1.2), 4.25, 0, 2); jet(D(-33.0), 9.4, 2.0, 2.4); jet(D(-33.0), 9.4, -2.0, 2.4);

  // callouts
  const R = sides[0];
  const labels = !withLabels ? [] : [
    [model, [D(-0.2), 3.2, 0], 'Nose cap', 'Reinforced carbon-carbon, up to ~1,600 °C'],
    [model, [D(-12), 1.95, -1.8], 'Black tiles', 'Silica tiles on the belly take the heat'],
    [model, [D(-16), 7.95, 1.2], 'White tiles and blankets', 'Cooler upper surfaces'],
    [model, [D(-23.6), 2.75, -8.6], 'Wing leading edge', 'Carbon-carbon panels, the hottest edges'],
    [R.elevons[1].group, [-0.6, 0.1, 1.8], 'Elevons', 'Pitch and roll once the air is thick enough'],
    [fin.rudder[0].group, [-0.6, 3.0, 0.2], 'Split rudder', 'Opens like a book as a speedbrake'],
    [bodyFlap, [-1.6, -0.1, 2.0], 'Body flap', 'Trims pitch and shields the engines'],
    [model, [D(-2.0), 3.6, 1.05], 'Forward RCS jets', 'Steer in the thin upper air'],
    [model, [D(-31), 9.2, 2.3], 'OMS pods', 'Orbital engines and aft RCS jets'],
    [eng.engines[0], [-2.6, 0.6, 0], 'Main engines', 'Unpowered: the orbiter is a glider'],
    [model, [D(-5.4), 6.9, 0.8], 'Crew module', 'Commander and pilot fly the final approach'],
  ].map(([parent, p, t, s]) => { const o = callout(t, s); o.position.set(...p); o.visible = false; parent.add(o); return o; });

  // force arrows live in world space
  const forces = new THREE.Group(); forces.visible = false;
  const arrows = {
    lift: makeArrow(0x7be08a, 2.4), drag: makeArrow(0xff7b6b, 2.4), weight: makeArrow(0xffa94d, 2.4),
    up: makeArrow(0x5fd4e6, 1.6), side: makeArrow(0xb48cff, 1.6),
  };
  Object.values(arrows).forEach((a) => forces.add(a.group));

  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q = new THREE.Quaternion();
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
  const wheelLocal = new THREE.Vector3();
  let lastBank = 0, rollRate = 0;
  // animation clock for the plasma, jets and chute: follows real time while playing and stops when paused
  let anim = 0, lastTime = null;

  function update(st, dt, wallTime, o = {}) {
    if (dt > 0 && lastTime !== null) anim += Math.min(wallTime - lastTime, 0.05);
    lastTime = wallTime;
    const time = anim;
    const alpha = st.pitch - st.gamma;
    root.position.set(st.pos.x, st.alt, st.pos.z);
    root.rotation.y = st.heading;
    gammaG.rotation.z = st.gamma;
    bankG.rotation.x = st.bank;
    alphaG.rotation.z = alpha;
    // keep the wheels out of the runway when the nose is up near the ground
    if (st.alt < 60 && st.gear > 0.5) {
      root.updateMatrixWorld(true);
      model.localToWorld(wheelLocal.set(MAIN.x, 0, MAIN.z));
      const low = wheelLocal.y - root.position.y;
      if (low < 0) root.position.y -= low;
    }
    if (dt > 0) { rollRate = lerp(rollRate, (st.bank - lastBank) / dt, Math.min(1, dt * 4)); lastBank = st.bank; }

    // control surfaces
    const roll = Math.max(-6 * DEG, Math.min(6 * DEG, rollRate * 1.5));
    for (const sd of sides) for (const e of sd.elevons) e.group.quaternion.setFromAxisAngle(e.axis, -(st.elevon + roll * sd.s));
    bodyFlap.rotation.z = -st.bodyFlap;
    const sb = st.speedbrake * 43 * DEG;
    for (const r of fin.rudder) r.group.quaternion.setFromAxisAngle(fin.hingeAxis, r.side * sb);

    // gear: doors open first, then the legs swing down; the doors stay open with the gear down
    const doorOpen = smooth(0, 0.3, st.gear);
    for (const d of gear.doors) d.hinge.rotation.x = d.s * 88 * DEG * doorOpen;
    const legDown = smooth(0.2, 1, st.gear);
    gear.group.visible = st.gear > 0.001;
    for (const l of gear.legs) l.pivot.rotation.z = -(1 - legDown) * 92 * DEG * l.foldDir;

    // heating glow and the plasma sheath
    root.updateMatrixWorld(true);
    M.shared.uHeat.value = st.plasma > 0 ? Math.min(1, st.heat * 1.15) * smooth(1800, 4000, st.v) : 0;
    M.shared.uFlow.value.set(Math.cos(alpha), -Math.sin(alpha), 0); // the oncoming air, in the orbiter's frame
    plasma.group.visible = st.plasma > 0.01;
    for (const m of plasma.mats) { m.uniforms.uAmt.value = st.plasma; m.uniforms.uTime.value = time; }

    // reaction control jet firings
    for (let i = 0; i < rcsJets.length; i++) {
      const on = st.rcsFire > 0.05 && Math.sin(time * 37 + i * 2.3) + Math.sin(time * 23.7 + i * 5.1) > 0.9;
      rcsJets[i].material.opacity = on ? st.rcsFire : 0;
    }

    // drag chute, kept level behind the orbiter (in the heading frame)
    const showChute = st.chute > 0 || (st.chuteGone > 0 && st.chuteGone < 1);
    chute.group.visible = showChute;
    if (showChute) {
      model.localToWorld(v1.set(CHUTE_AT.x, CHUTE_AT.y, 0));
      root.worldToLocal(v1);
      const u = st.chute;
      let L = 34 * smooth(0, 0.35, u), open = smooth(0.25, 0.55, u) * 0.45 + smooth(0.7, 0.95, u) * 0.55; // reefed, then fully open
      let cx = v1.x - L, cy = Math.max(6.6, v1.y - 2.4 * smooth(0, 0.6, u)), cz = Math.sin(time * 0.9) * 0.6;
      let collapse = 0;
      if (st.chuteGone > 0) { // jettisoned: left behind on the runway, collapsing
        cx = st.chuteSepX - 36 - st.pos.x; collapse = st.chuteGone; open = 1 - 0.75 * collapse; cy = lerp(6.6, 0.4, smooth(0, 0.8, collapse)); L = 0;
      }
      chute.canopyG.position.set(cx, cy, cz);
      chute.canopyG.scale.set(1 - 0.6 * collapse, Math.max(0.02, open), Math.max(0.02, open));
      // risers run from the housing to the canopy's skirt
      chute.risers.visible = st.chuteGone === 0 && u > 0.02;
      if (chute.risers.visible) {
        const P = chute.risers.geometry.attributes.position, r = 6.1 * Math.max(0.05, open);
        for (let i = 0; i < 16; i++) {
          const a = i / 16 * Math.PI * 2;
          P.setXYZ(i * 2, v1.x, v1.y, v1.z);
          P.setXYZ(i * 2 + 1, cx + 4.2 * open, cy + r * Math.cos(a), cz + r * Math.sin(a));
        }
        P.needsUpdate = true;
        chute.risers.geometry.computeBoundingSphere();
      }
    }

    for (const l of labels) l.visible = !!o.labels;

    forces.visible = !!o.forces;
    if (o.forces) {
      const W = 11;
      root.updateMatrixWorld(true);
      gammaG.getWorldPosition(v1);
      bankG.getWorldQuaternion(q);
      const liftDir = v2.copy(Y).applyQuaternion(q);
      const velDir = v3.copy(X).applyQuaternion(q);
      const L = st.nLift * W;
      arrows.lift.set(v1.clone().addScaledVector(liftDir, 3), liftDir.clone(), L);
      arrows.drag.set(v1.clone().addScaledVector(velDir, -6), velDir.clone().negate(), st.nDrag * W);
      arrows.weight.set(v1.clone().addScaledVector(DOWN, 3), DOWN, W);
      // the lift split into the part holding the orbiter up and the part turning it
      const vert = liftDir.y * L, sideV = liftDir.clone().setY(0), sideL = sideV.length() * L;
      const show = st.wow < 0.5 && Math.abs(st.bank) > 5 * DEG;
      arrows.up.set(v1.clone().addScaledVector(liftDir, 3), Y.clone(), show ? vert : 0);
      arrows.side.set(v1.clone().addScaledVector(liftDir, 3), sideL > 0.01 ? sideV.normalize() : X.clone(), show ? sideL : 0);
    }
  }

  return { root, forces, update, materials: M, model };
}
