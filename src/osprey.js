import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

// Procedural V-22 model. Axes: +X forward, +Y up, +Z starboard. Units: metres.
// Origin is on the ground under the wing, so wheels touch y = 0.

const DEG = Math.PI / 180;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/* ------------------------------------------------------------------ helpers */

function monotone(xs, ys) {
  const n = xs.length, d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

// Skin a list of equal-length rings into a mesh. Orientation is fixed automatically.
function loft(rings, o = {}) {
  const closed = o.closed ?? true;
  const m = rings.length, n = rings[0].length, cols = closed ? n + 1 : n;
  const P = [], U = [], I = [];
  const cent = rings.map((r) => r.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / r.length));
  for (let j = 0; j < m; j++) for (let i = 0; i < cols; i++) {
    const p = rings[j][i % n];
    P.push(p.x, p.y, p.z);
    const uv = o.uv ? o.uv(i / (cols - 1), j / (m - 1), p) : [i / (cols - 1), j / (m - 1)];
    U.push(uv[0], uv[1]);
  }
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const get = (k, v) => v.set(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
  let score = 0;
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    I.push(a, b, c, b, d, c);
    get(a, va); get(b, vb); get(c, vc);
    const nrm = e1.subVectors(vb, va).cross(e2.subVectors(vc, va));
    const ref = o.ref || cent[j];
    score += nrm.dot(va.add(vb).add(vc).multiplyScalar(1 / 3).sub(ref));
  }
  if (score < 0) for (let k = 0; k < I.length; k += 3) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; }

  const addCap = (j, away) => {
    const base = P.length / 3, c = cent[j];
    P.push(c.x, c.y, c.z); U.push(0.5, 0.5);
    for (let i = 0; i < n; i++) { const p = rings[j][i]; P.push(p.x, p.y, p.z); U.push(0.5, 0.5); }
    const want = new THREE.Vector3().subVectors(cent[j], cent[away]);
    for (let i = 0; i < n; i++) {
      const a = base, b = base + 1 + i, c2 = base + 1 + ((i + 1) % n);
      get(a, va); get(b, vb); get(c2, vc);
      const nn = e1.subVectors(vb, va).cross(e2.subVectors(vc, va));
      if (nn.dot(want) >= 0) I.push(a, b, c2); else I.push(a, c2, b);
    }
  };
  if (o.capStart) addCap(0, 1);
  if (o.capEnd) addCap(m - 1, m - 2);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  if (closed && o.smoothSeam) {
    const N = g.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let j = 0; j < m; j++) {
      const a = j * cols, b = a + n;
      v.fromBufferAttribute(N, a).add(w.fromBufferAttribute(N, b)).normalize();
      N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z);
    }
  }
  return g;
}

// NACA 4-digit style section, chord-normalised, as a closed loop from c1 (upper) to c0 and back.
function aerofoil2D(c0, c1, t, camber, N) {
  const xs = [];
  for (let k = 0; k <= N; k++) xs.push(c0 + (c1 - c0) * (1 - Math.cos(Math.PI * k / N)) / 2);
  const yt = (x) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const yc = (x) => camber * 4 * x * (1 - x);
  const pts = [];
  for (let k = N; k >= 0; k--) pts.push([xs[k], yc(xs[k]) + yt(xs[k])]);
  for (let k = 1; k < N; k++) pts.push([xs[k], yc(xs[k]) - yt(xs[k])]);
  return pts;
}

function liftingSurface(stations, o = {}) {
  const { c0 = 0, c1 = 1, t = 0.15, camber = 0, N = 26, capStart = true, capEnd = true } = o;
  const rings = stations.map((s) => aerofoil2D(c0, c1, s.t ?? t, camber, N)
    .map(([xc, y]) => new THREE.Vector3(s.xLE - xc * s.chord, (s.y || 0) + y * s.chord, s.z)));
  return loft(rings, { capStart, capEnd, uv: (u, v, p) => [p.x * 0.25, p.z * 0.25] });
}

/* ---------------------------------------------------------------- textures */

function panelTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) {
    const l = Math.random() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${l},${l},${l},${0.015 + Math.random() * 0.04})`;
    g.fillRect(Math.random() * S, Math.random() * S, 60 + Math.random() * 280, 40 + Math.random() * 220);
  }
  g.strokeStyle = 'rgba(35,38,40,0.42)'; g.lineWidth = 2;
  const cols = 4;
  for (let i = 0; i < cols; i++) {
    const x = i * S / cols + 2;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke();
    const rows = 2 + (i % 2), off = (i * 97) % 200;
    for (let r = 0; r < rows; r++) {
      const y = (off + r * S / rows) % S;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + S / cols, y); g.stroke();
    }
  }
  g.fillStyle = 'rgba(30,30,30,0.28)';
  for (let i = 0; i < cols; i++) for (let y = 6; y < S; y += 14) g.fillRect(i * S / cols + 8, y, 2, 2);
  for (let i = 0; i < 26; i++) { // faint streaks
    const x = Math.random() * S, grd = g.createLinearGradient(x, 0, x, S);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(0.5, 'rgba(0,0,0,0.05)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x, 0, 6 + Math.random() * 18, S);
  }
  const img = g.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 10; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

export function glowTexture() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.12)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}

function makeMaterials() {
  const panel = panelTexture();
  return {
    skin: new THREE.MeshStandardMaterial({ color: 0x75808a, roughness: 0.6, metalness: 0.3, map: panel }),
    skinDark: new THREE.MeshStandardMaterial({ color: 0x59626a, roughness: 0.6, metalness: 0.3, map: panel }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0a1217, roughness: 0.04, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.2, polygonOffset: true, polygonOffsetFactor: -2 }),
    blade: new THREE.MeshStandardMaterial({ color: 0x4a5156, roughness: 0.48, metalness: 0.3, vertexColors: true, transparent: true, side: THREE.DoubleSide }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.92 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb9c0c6, roughness: 0.28, metalness: 0.95 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1f2326, roughness: 0.55, metalness: 0.4 }),
    opening: new THREE.MeshBasicMaterial({ color: 0x050607, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }),
    glow: glowTexture(),
  };
}

const mesh = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; return m; };

/* ---------------------------------------------------------------- fuselage */

const FUS = {
  // Stations measured from the side, top and front views of the reference drawing
  x: [-6.4, -6.1, -5.5, -4.5, -3.0, -1.85, 5.9, 6.5, 7.0, 7.5, 7.9, 8.35, 8.75, 8.92],
  w: [0.15, 0.95, 1.5, 1.95, 2.1, 2.1, 2.1, 2.0, 1.8, 1.55, 1.35, 1.0, 0.65, 0.1],
  yb: [2.45, 2.35, 2.05, 1.59, 0.83, 0.25, 0.25, 0.25, 0.26, 0.32, 0.4, 0.53, 0.75, 1.05],
  yt: [2.53, 2.58, 2.6, 2.62, 2.7, 2.75, 2.75, 2.7, 2.55, 2.15, 1.85, 1.65, 1.45, 1.2],
  n: [2.0, 2.4, 3.0, 3.4, 3.6, 3.6, 3.6, 3.2, 2.8, 2.5, 2.3, 2.2, 2.0, 2.0],
};
const F = Object.fromEntries(['w', 'yb', 'yt', 'n'].map((k) => [k, monotone(FUS.x, FUS[k])]));

function fusPoint(x, th, off = 0) {
  const hw = F.w(x) / 2, yb = F.yb(x), yt = F.yt(x), cy = (yb + yt) / 2, hh = (yt - yb) / 2;
  const s = Math.sin(th), c = Math.cos(th);
  const e = 2 / (F.n(x) + (s < 0 ? 0.9 : 0));
  const p = new THREE.Vector3(x, cy + hh * Math.sign(s) * Math.abs(s) ** e, hw * Math.sign(c) * Math.abs(c) ** e);
  if (off) {
    const dx = fusPoint(x + 0.01, th).sub(fusPoint(x - 0.01, th));
    const dt = fusPoint(x, th + 0.01).sub(fusPoint(x, th - 0.01));
    const nrm = dt.cross(dx).normalize();
    if (nrm.dot(new THREE.Vector3(0, p.y - cy, p.z)) < 0) nrm.negate();
    p.addScaledVector(nrm, off);
  }
  return p;
}

function fusPatch(x0, x1, t0, t1, off, nx = 10, nt = 12) {
  const rings = [];
  for (let a = 0; a <= nx; a++) {
    const x = lerp(x0, x1, a / nx), ring = [];
    for (let b = 0; b <= nt; b++) ring.push(fusPoint(x, lerp(t0, t1, b / nt), off));
    rings.push(ring);
  }
  const xm = (x0 + x1) / 2;
  return loft(rings, { closed: false, ref: new THREE.Vector3(xm, (F.yb(xm) + F.yt(xm)) / 2, 0), uv: (u, v, p) => [p.x * 0.25, u] });
}

// Sponsons: lens-shaped in plan, flat-bottomed and boxy in section (top, front views)
function sponsonGeometry() {
  const X0 = -4.3, X1 = 1.7, K = 40, N = 32, rings = [];
  const xc = (X0 + X1) / 2, a = (X1 - X0) / 2;
  for (let k = 0; k <= K; k++) {
    const x = X1 - (X1 - X0) * (0.5 - 0.5 * Math.cos(Math.PI * k / K));
    const E = Math.sqrt(Math.max(1e-4, 1 - ((x - xc) / a) ** 2)) ** 0.6;
    const yb = 0.25 + Math.max(0, -1.0 - x) * 0.42, top = 0.25 + 1.44 * E ** 0.5;
    const hw = 0.58 * E, hh = Math.max(0.02, (top - yb) / 2), zc = 1.52, yc = yb + hh;
    const ring = [];
    for (let i = 0; i < N; i++) {
      const th = 2 * Math.PI * i / N, c = Math.cos(th), sn = Math.sin(th), e = 2 / (sn < 0 ? 4 : 2.6);
      ring.push(new THREE.Vector3(x, yc + hh * Math.sign(sn) * Math.abs(sn) ** e, zc + hw * Math.sign(c) * Math.abs(c) ** e));
    }
    rings.push(ring);
  }
  return loft(rings, { capStart: true, capEnd: true, smoothSeam: true, uv: (u, v, p) => [p.x * 0.25, u] });
}

function buildFuselage(M) {
  const K = 120, N = 76, rings = [];
  const x0 = FUS.x[0], x1 = FUS.x[FUS.x.length - 1];
  for (let k = 0; k <= K; k++) {
    const x = x0 + (x1 - x0) * (0.5 - 0.5 * Math.cos(Math.PI * k / K));
    const ring = [];
    for (let i = 0; i < N; i++) ring.push(fusPoint(x, -Math.PI / 2 + 2 * Math.PI * i / N));
    rings.push(ring);
  }
  return mesh(loft(rings, { capStart: true, capEnd: true, smoothSeam: true, uv: (u, v, p) => [p.x * 0.25, u * 1.9] }), M.skin);
}

/* ------------------------------------------------------------------- parts */

function wheel(r, w, M) {
  const g = new THREE.Group();
  const tyre = new THREE.CylinderGeometry(r, r, w, 28); tyre.rotateX(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 18); hub.rotateX(Math.PI / 2);
  g.add(mesh(tyre, M.tyre), mesh(hub, M.metal));
  return g;
}

function gearLeg(len, r, w, spread, M) {
  const pivot = new THREE.Group();
  const strut = mesh(new THREE.CylinderGeometry(0.07, 0.08, len, 12), M.metal);
  strut.position.y = -len / 2; pivot.add(strut);
  const axle = mesh(new THREE.CylinderGeometry(0.05, 0.05, spread * 2 + w, 10), M.metal);
  axle.rotation.x = Math.PI / 2; axle.position.y = -len; pivot.add(axle);
  for (const s of [-1, 1]) { const wh = wheel(r, w, M); wh.position.set(0, -len, s * spread); pivot.add(wh); }
  return pivot;
}

function bladeGeometry() {
  // [radius from fold hinge, chord, thickness ratio, built-in twist deg]
  const st = [[-0.35, 0.26, 0.5, 30], [0.0, 0.42, 0.35, 28], [0.4, 0.82, 0.18, 24], [1.2, 0.88, 0.14, 14],
    [2.5, 0.8, 0.11, 2], [3.8, 0.68, 0.09, -10], [4.6, 0.56, 0.085, -17], [4.97, 0.34, 0.08, -20]];
  const rings = st.map(([x, ch, tk, tw]) => {
    const c = Math.cos(tw * DEG), s = Math.sin(tw * DEG);
    return aerofoil2D(0, 1, tk, 0.03, 14).map(([xc, yv]) => {
      const z = (xc - 0.3) * ch, y = yv * ch;
      return new THREE.Vector3(x, y * c - z * s, y * s + z * c);
    });
  });
  const g = loft(rings, { capStart: true, capEnd: true });
  const pos = g.attributes.position, col = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    if (x > 4.55) col.push(2.6, 2.3, 1.1); else col.push(1, 1, 1);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function discMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uSpin: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform float uSpin; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard;
        float a = atan(p.y, p.x);
        float blades = pow(0.5 + 0.5 * cos(3.0 * a), 10.0);
        float body = smoothstep(0.08, 0.2, r) * (1.0 - smoothstep(0.92, 1.0, r));
        float tip = smoothstep(0.88, 0.94, r) * (1.0 - smoothstep(0.97, 1.0, r));
        float alpha = uSpin * ((0.07 + 0.12 * blades) * body + 0.18 * tip);
        vec3 col = mix(vec3(0.16, 0.18, 0.2), vec3(0.9, 0.82, 0.45), tip);
        gl_FragColor = vec4(col, alpha);
      }`,
  });
}

function makeLight(color, size, M) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: M.glow, color, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
  s.scale.setScalar(size);
  return s;
}

function callout(title, sub) {
  const el = document.createElement('div');
  el.className = 'callout';
  el.innerHTML = `<span class="dot"></span><span class="stem"></span><div class="tag"><b>${title}</b><small>${sub}</small></div>`;
  const o = new CSS2DObject(el);
  o.center.set(0, 1);
  return o;
}

/* --------------------------------------------------------------- wing side */

function buildSide(sign, M, blade, disc) {
  const side = new THREE.Group(); side.scale.z = sign;
  const wf = new THREE.Group(); wf.position.set(1.9, 3.05, 0); wf.rotation.order = 'XYZ'; wf.rotation.set(-4 * DEG, 6.5 * DEG, 0);
  side.add(wf);
  const CH = 2.3, XLE = 1.0, T = 0.22, CAM = 0.02, SPAN = 6.05;
  wf.add(mesh(liftingSurface([{ z: 0, xLE: XLE, chord: CH }, { z: SPAN, xLE: XLE, chord: CH }], { c1: 0.74, t: T, camber: CAM, capStart: false }), M.skin));
  wf.add(mesh(liftingSurface([{ z: 0, xLE: XLE, chord: CH }, { z: 1.08, xLE: XLE, chord: CH }], { c0: 0.745, t: T, camber: CAM, N: 8 }), M.skin));

  const hx = XLE - 0.75 * CH, hy = CAM * 4 * 0.75 * 0.25 * CH;
  const flaperons = [];
  for (const [z0, z1] of [[1.1, 3.45], [3.5, 5.95]]) {
    const g = new THREE.Group(); g.position.set(hx, hy, 0);
    g.add(mesh(liftingSurface([{ z: z0, xLE: XLE - hx, chord: CH, y: -hy }, { z: z1, xLE: XLE - hx, chord: CH, y: -hy }], { c0: 0.75, t: T, camber: CAM, N: 8 }), M.skinDark));
    wf.add(g); flaperons.push(g);
  }

  // interconnect drive shaft (shown with labels)
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, SPAN + 0.6, 10).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.2, 2.8), transparent: true, opacity: 0.9, depthTest: false, toneMapped: false }));
  shaft.position.set(XLE - 0.4 * CH, 0, (SPAN + 0.6) / 2); shaft.renderOrder = 10; shaft.visible = false;
  wf.add(shaft);

  wf.updateMatrix();
  const pivotPos = new THREE.Vector3(XLE - 0.4 * CH, -0.14, 6.95).applyMatrix4(wf.matrix);
  const spindle = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.4, 24).rotateX(Math.PI / 2), M.skinDark);
  spindle.position.set(pivotPos.x, pivotPos.y, 6.05); side.add(spindle);

  // nacelle: local +Y is the rotor axis (helicopter mode = vertical)
  const nac = new THREE.Group(); nac.position.copy(pivotPos); side.add(nac);
  const prof = [[0.001, -2.55], [0.28, -2.52], [0.42, -2.42], [0.6, -2.0], [0.78, -1.4], [0.92, -0.7], [0.93, 0.6], [0.92, 1.25], [0.84, 1.45], [0.6, 1.5], [0.52, 1.6], [0.5, 1.95]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  nac.add(mesh(new THREE.LatheGeometry(prof, 44), M.skin));
  const band = mesh(new THREE.CylinderGeometry(0.935, 0.935, 0.16, 44, 1, true), M.dark); band.position.y = 0.95; nac.add(band);
  const exhaust = mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.7, 16, 1, true), M.dark);
  exhaust.position.set(0, -1.9, 0.66); exhaust.rotation.x = 28 * DEG; nac.add(exhaust);
  const intake = mesh(new THREE.SphereGeometry(1, 20, 12), M.skinDark);
  intake.scale.set(0.32, 0.6, 0.24); intake.position.set(0, 0.6, -0.88); nac.add(intake);

  const rotor = new THREE.Group(); rotor.position.y = 2.36; nac.add(rotor);
  const sp = [[0.5, -0.43], [0.62, -0.38], [0.6, -0.1], [0.5, 0.22], [0.32, 0.5], [0.13, 0.68], [0.001, 0.72]].map(([r, y]) => new THREE.Vector2(r, y));
  rotor.add(mesh(new THREE.LatheGeometry(sp, 36), M.skin));
  const blades = [];
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group(); arm.rotation.y = i * 2 * Math.PI / 3;
    const cuff = mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.5, 10).rotateZ(Math.PI / 2), M.dark); cuff.position.x = 0.6; arm.add(cuff);
    const hinge = new THREE.Group(); hinge.position.x = 0.78; arm.add(hinge);
    const pitch = new THREE.Group(); hinge.add(pitch);
    pitch.add(mesh(blade, M.blade));
    rotor.add(arm); blades.push({ hinge, pitch });
  }
  const discMesh = new THREE.Mesh(new THREE.CircleGeometry(5.78, 72).rotateX(-Math.PI / 2), disc);
  discMesh.renderOrder = 2; rotor.add(discMesh);

  const nav = makeLight(sign > 0 ? new THREE.Color(0.3, 4, 0.8) : new THREE.Color(5, 0.3, 0.25), 1.1, M);
  nav.position.set(pivotPos.x - 1.75, pivotPos.y - 0.05, 6.0); side.add(nav);

  return { side, wf, nac, rotor, blades, flaperons, shaft, pivotPos };
}

/* --------------------------------------------------------------- force arrows */

function makeArrow(color) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, depthTest: false, toneMapped: false });
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1, 10).translate(0, 0.5, 0), mat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.9, 16).translate(0, 0.45, 0), mat);
  shaft.renderOrder = head.renderOrder = 20;
  g.add(shaft, head);
  const up = new THREE.Vector3(0, 1, 0);
  return {
    group: g,
    set(origin, dir, len) {
      g.visible = len > 0.25;
      g.position.copy(origin);
      g.quaternion.setFromUnitVectors(up, dir);
      const sl = Math.max(0.01, len - 0.9);
      shaft.scale.set(1, sl, 1); head.position.y = sl;
    },
  };
}

/* ------------------------------------------------------------------ public */

export function createOsprey() {
  const M = makeMaterials();
  const root = new THREE.Group(); root.name = 'osprey';
  const att = new THREE.Group(); att.position.set(1.6, 2.1, 0); att.rotation.order = 'ZXY'; root.add(att);
  const model = new THREE.Group(); model.position.set(-1.6, -2.1, 0); att.add(model);

  model.add(buildFuselage(M));

  // glazing
  const glass = (x0, x1, t0, t1) => model.add(mesh(fusPatch(x0, x1, t0, t1, 0.012, 8, 8), M.glass, false));
  const P = Math.PI;
  glass(6.6, 7.55, 0.55, 1.53); glass(6.6, 7.55, P - 1.53, P - 0.55);
  glass(5.95, 6.55, 0.38, 1.0); glass(5.95, 6.55, P - 1.0, P - 0.38);
  glass(7.65, 8.3, -0.12, 0.32); glass(7.65, 8.3, P - 0.32, P + 0.12);
  for (const x of [3.9, 0.5, -1.2]) glass(x - 0.2, x + 0.2, 0.2, 0.44);
  for (const x of [3.9, 0.5]) glass(x - 0.2, x + 0.2, P - 0.44, P - 0.2);
  // crew door outline (starboard)
  model.add(mesh(fusPatch(4.5, 5.4, P - 0.58, P + 0.36, 0.006, 4, 6), M.skinDark, false));

  // rear ramp and the opening it reveals
  const RX0 = -4.9, RX1 = -1.95, RT = 0.8;
  const opening = mesh(fusPatch(RX0, RX1, -P / 2 - RT, -P / 2 + RT, 0.004, 10, 10), M.opening, false);
  model.add(opening);
  const hingeP = fusPoint(RX1, -P / 2, 0.02);
  const ramp = new THREE.Group(); ramp.position.copy(hingeP); model.add(ramp);
  const rampGeo = fusPatch(RX0, RX1, -P / 2 - RT, -P / 2 + RT, 0.02, 10, 10); rampGeo.translate(-hingeP.x, -hingeP.y, -hingeP.z);
  const rampMat = M.skin.clone(); rampMat.side = THREE.DoubleSide;
  ramp.add(mesh(rampGeo, rampMat));

  // sponsons, wing fairing, dorsal hump
  const blob = (sx, sy, sz, x, y, z, mat = M.skin) => { const m = mesh(new THREE.SphereGeometry(1, 40, 20), mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); model.add(m); return m; };
  const sponson = sponsonGeometry();
  for (const s of [-1, 1]) { const m = mesh(sponson, M.skin); m.scale.z = s; model.add(m); } // object mirror keeps faces outward
  blob(2.7, 0.62, 1.0, 1.4, 2.85, 0); blob(2.6, 0.3, 0.72, -0.8, 2.72, 0);
  blob(0.2, 0.2, 0.2, 8.25, 0.55, 0, M.glass); // sensor turret
  // refuelling probe (starboard)
  const probe = mesh(new THREE.CylinderGeometry(0.05, 0.055, 2.0, 10).rotateZ(Math.PI / 2), M.metal);
  probe.position.set(8.2, 1.62, 0.6); probe.rotation.y = 0.03; model.add(probe);
  blob(0.7, 0.12, 0.12, 7.5, 1.64, 0.62);
  const nozzle = mesh(new THREE.SphereGeometry(0.09, 12, 8), M.dark); nozzle.position.set(9.2, 1.62, 0.57); model.add(nozzle);
  // antennas
  for (const [x, y, s] of [[4.6, 2.78, 1], [-3.3, 2.7, 1], [3.0, 0.25, -1]]) {
    const a = mesh(new THREE.BoxGeometry(0.4, 0.3, 0.04), M.dark); a.position.set(x, y + s * 0.15, 0); a.rotation.z = 0.35; model.add(a);
  }

  // empennage
  model.add(mesh(liftingSurface([{ z: -2.5, xLE: -6.05, chord: 2.0, y: 2.45 }, { z: 0, xLE: -6.0, chord: 2.05, y: 2.45 }, { z: 2.5, xLE: -6.05, chord: 2.0, y: 2.45 }], { t: 0.12 }), M.skin));
  for (const s of [-1, 1]) {
    const g = liftingSurface([{ z: 1.75, xLE: -6.35, chord: 1.7 }, { z: 2.45, xLE: -6.05, chord: 2.0 }, { z: 5.2, xLE: -6.9, chord: 1.15 }], { t: 0.1 });
    g.rotateX(-Math.PI / 2); g.translate(0, 0, s * 2.5);
    model.add(mesh(g, M.skin));
  }

  // landing gear
  const noseGear = gearLeg(0.55, 0.3, 0.2, 0.17, M); noseGear.position.set(7.3, 0.85, 0); model.add(noseGear);
  const mains = [-1, 1].map((s) => { const g = gearLeg(0.75, 0.4, 0.22, 0.16, M); g.position.set(-1.0, 1.15, s * 1.5); model.add(g); return g; });

  // wing, nacelles, rotors (built once, mirrored for port)
  const wingStow = new THREE.Group(); wingStow.position.set(1.75, 0, 0); model.add(wingStow);
  const wingInner = new THREE.Group(); wingInner.position.set(-1.75, 0, 0); wingStow.add(wingInner);
  const blade = bladeGeometry();
  const disc = discMaterial();
  const sides = [1, -1].map((s) => { const b = buildSide(s, M, blade, disc); wingInner.add(b.side); return b; });

  // lights
  const beaconTop = makeLight(new THREE.Color(6, 0.4, 0.3), 1.0, M); beaconTop.position.set(-0.6, 3.05, 0); model.add(beaconTop);
  const beaconBot = makeLight(new THREE.Color(6, 0.4, 0.3), 1.0, M); beaconBot.position.set(1.5, 0.2, 0); model.add(beaconBot);
  const tailLight = makeLight(new THREE.Color(4, 4, 4), 0.8, M); tailLight.position.set(-8.1, 2.45, 0); model.add(tailLight);

  // callouts
  const R = sides[0];
  const labels = [
    [R.rotor, [0, 0.7, 0], 'Proprotor', '3 blades · 11.6 m diameter'],
    [R.nac, [0, -0.6, 0.8], 'Tilting nacelle', 'Engine + gearbox rotate 0° to 97.5°'],
    [R.wf, [0.2, 0.35, 3.6], 'Wing + cross-shaft', 'Links both rotors'],
    [R.flaperons[1], [-0.3, 0, 5.2], 'Flaperons', 'Droop in VTOL to cut download'],
    [ramp, [-1.4, -0.4, 0], 'Rear cargo ramp', '24 troops or ~9 t cargo'],
    [model, [-7.4, 5.3, 2.5], 'Twin fins + tailplane', 'Used in airplane mode'],
    [mains[0], [0, -0.6, 0.4], 'Retractable gear', 'Tricycle, stows in sponsons'],
    [model, [6.6, 2.9, 0], 'Two-pilot cockpit', 'Fly-by-wire controls'],
  ].map(([parent, p, t, s]) => { const o = callout(t, s); o.position.set(...p); o.visible = false; parent.add(o); return o; });

  // force arrows live in world space
  const forces = new THREE.Group(); forces.visible = false;
  const arrows = { tR: makeArrow(0x5fd4e6), tL: makeArrow(0x5fd4e6), lift: makeArrow(0x7be08a), weight: makeArrow(0xffa94d) };
  Object.values(arrows).forEach((a) => forces.add(a.group));

  let rotorAngle = 0.4;
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);

  function update(st, dt, time, o) {
    const s = o.stow;
    root.position.set(st.pos.x, st.alt, st.pos.z);
    root.rotation.y = st.heading;
    const air = 1 - st.wow;
    const hov = st.rotor * air * smooth(60, 85, st.nacelle);
    att.rotation.z = st.pitch * air + hov * 0.5 * DEG * Math.sin(time * 0.9 + 1);
    att.rotation.x = st.bank * air + hov * 0.7 * DEG * Math.sin(time * 1.3);

    const nacDeg = lerp(st.nacelle, 0, smooth(0.5, 0.72, s));
    const fold = smooth(0.25, 0.5, s);
    wingStow.rotation.y = -Math.PI / 2 * smooth(0.74, 1, s);

    rotorAngle = (rotorAngle + st.rotor * (st.nr / 100) * 2 * Math.PI * 3.0 * dt) % (2 * Math.PI);
    const step = 2 * Math.PI / 3, idx = 30 * DEG + step * Math.round((rotorAngle - 30 * DEG) / step);
    const ang = lerp(rotorAngle, idx, smooth(0, 0.22, s));
    const apl = clamp01(1 - st.nacelle / 90);
    const collective = lerp(lerp(1, 10, air), 34, apl) * DEG;
    const flap = st.flap * DEG * (1 - smooth(0.4, 0.5, s));
    const spin = smooth(0.35, 0.9, st.rotor);
    disc.uniforms.uSpin.value = spin;
    M.blade.opacity = 1 - 0.82 * smooth(0.45, 0.95, st.rotor);
    M.blade.depthWrite = M.blade.opacity > 0.9;

    for (const sd of sides) {
      sd.nac.rotation.z = (nacDeg - 90) * DEG;
      sd.rotor.rotation.y = ang;
      for (const b of sd.blades) { b.pitch.rotation.x = collective; b.hinge.rotation.z = -fold * Math.PI / 2; }
      for (const f of sd.flaperons) f.rotation.z = flap;
      sd.shaft.visible = o.labels;
    }

    noseGear.rotation.z = -1.45 * (1 - st.gear);
    for (const m of mains) m.rotation.z = 1.5 * (1 - st.gear);
    ramp.rotation.z = 31 * DEG * st.ramp;
    opening.visible = st.ramp > 0.005;

    const blink = (period, phase) => ((time + phase) % period) < 0.12 ? 1 : 0.05;
    const powered = st.rotor > 0.05 ? 1 : 0;
    beaconTop.material.opacity = powered * blink(1.1, 0);
    beaconBot.material.opacity = powered * blink(1.1, 0.55);
    tailLight.material.opacity = powered;
    for (const sd of sides) sd.side.children.forEach((c) => { if (c.isSprite) c.material.opacity = powered; });

    for (const l of labels) l.visible = o.labels;

    forces.visible = o.forces;
    if (o.forces) {
      root.updateMatrixWorld(true);
      const W = 7;
      const wingFrac = clamp01((st.v / 65) ** 2) * air;
      const sinN = Math.max(Math.sin(nacDeg * DEG), 0.25);
      const T = st.rotor * (air * Math.max((1 - wingFrac) * 0.5 / sinN, 0.12) + st.wow * 0.15);
      [[sides[0], arrows.tR], [sides[1], arrows.tL]].forEach(([sd, a]) => {
        sd.rotor.getWorldPosition(v1);
        sd.nac.getWorldQuaternion(q);
        v2.copy(Y).applyQuaternion(q);
        a.set(v1.addScaledVector(v2, 0.7), v2, T * W * 1.6);
      });
      model.localToWorld(v1.set(0.3, 4.2, 0));
      arrows.lift.set(v1, Y, wingFrac * W);
      model.localToWorld(v1.set(0.3, 1.2, 0));
      arrows.weight.set(v1, v2.set(0, -1, 0), W * 0.8);
    }
  }

  function hubPositions(out) {
    sides[0].rotor.getWorldPosition(out[0]);
    sides[1].rotor.getWorldPosition(out[1]);
    return out;
  }

  return { root, forces, update, hubPositions };
}
