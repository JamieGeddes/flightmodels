import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

// Shared modelling helpers. Axes for every aircraft: +X forward, +Y up, +Z starboard. Units: metres.

// Skin a list of equal-length rings into a mesh. Orientation is fixed automatically.
export function loft(rings, o = {}) {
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

// Superellipse ring: centre (cy, cz) in the YZ plane at station x.
// nTop/nBot shape the upper and lower halves (2 = ellipse, larger = boxier).
export function superRing(x, cy, cz, hh, hw, nTop, nBot, N) {
  const ring = [];
  for (let i = 0; i < N; i++) {
    const th = -Math.PI / 2 + 2 * Math.PI * i / N, s = Math.sin(th), c = Math.cos(th);
    const e = 2 / (s >= 0 ? nTop : nBot);
    ring.push(new THREE.Vector3(x, cy + hh * Math.sign(s) * Math.abs(s) ** e, cz + hw * Math.sign(c) * Math.abs(c) ** e));
  }
  return ring;
}

// NACA 4-digit style section, chord-normalised, as a closed loop from c1 (upper) to c0 and back.
export function aerofoil2D(c0, c1, t, camber, N) {
  const xs = [];
  for (let k = 0; k <= N; k++) xs.push(c0 + (c1 - c0) * (1 - Math.cos(Math.PI * k / N)) / 2);
  const yt = (x) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const yc = (x) => camber * 4 * x * (1 - x);
  const pts = [];
  for (let k = N; k >= 0; k--) pts.push([xs[k], yc(xs[k]) + yt(xs[k])]);
  for (let k = 1; k < N; k++) pts.push([xs[k], yc(xs[k]) - yt(xs[k])]);
  return pts;
}

// Stations: [{ z, xLE, chord, y?, t? }] with z increasing; the section lies in the XY plane.
export function liftingSurface(stations, o = {}) {
  const { c0 = 0, c1 = 1, t = 0.15, camber = 0, N = 26, capStart = true, capEnd = true } = o;
  const rings = stations.map((s) => aerofoil2D(c0, c1, s.t ?? t, camber, N)
    .map(([xc, y]) => new THREE.Vector3(s.xLE - xc * s.chord, (s.y || 0) + y * s.chord, s.z)));
  return loft(rings, { capStart, capEnd, uv: (u, v, p) => [p.x * 0.25, p.z * 0.25] });
}

/* ---------------------------------------------------------------- textures */

export function canvasTex(size, draw, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

// Light grey skin with panel lines, rivets, streaks and noise; tint it with the material colour.
export function panelTexture({ cols = 4, lineAlpha = 0.42 } = {}) {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) {
    const l = Math.random() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${l},${l},${l},${0.015 + Math.random() * 0.04})`;
    g.fillRect(Math.random() * S, Math.random() * S, 60 + Math.random() * 280, 40 + Math.random() * 220);
  }
  g.strokeStyle = `rgba(35,38,40,${lineAlpha})`; g.lineWidth = 2;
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

/* ------------------------------------------------------------------- parts */

export const mesh = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; return m; };

export function wheel(r, w, tyreMat, hubMat) {
  const g = new THREE.Group();
  const tyre = new THREE.CylinderGeometry(r, r, w, 28); tyre.rotateX(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 18); hub.rotateX(Math.PI / 2);
  g.add(mesh(tyre, tyreMat), mesh(hub, hubMat));
  return g;
}

export function makeLight(color, size, glow) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
  s.scale.setScalar(size);
  return s;
}

export function callout(title, sub) {
  const el = document.createElement('div');
  el.className = 'callout';
  el.innerHTML = `<span class="dot"></span><span class="stem"></span><div class="tag"><b>${title}</b><small>${sub}</small></div>`;
  const o = new CSS2DObject(el);
  o.center.set(0, 1);
  return o;
}

// World-space force arrow; set(origin, unitDir, length).
export function makeArrow(color, scale = 1) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, depthTest: false, toneMapped: false });
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * scale, 0.09 * scale, 1, 10).translate(0, 0.5, 0), mat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.32 * scale, 0.9 * scale, 16).translate(0, 0.45 * scale, 0), mat);
  shaft.renderOrder = head.renderOrder = 20;
  g.add(shaft, head);
  const up = new THREE.Vector3(0, 1, 0);
  return {
    group: g,
    set(origin, dir, len) {
      g.visible = len > 0.25 * scale;
      g.position.copy(origin);
      g.quaternion.setFromUnitVectors(up, dir);
      const sl = Math.max(0.01, len - 0.9 * scale);
      shaft.scale.set(1, sl, 1); head.position.y = sl;
    },
  };
}
