import * as THREE from 'three';
import { DEG, rng } from './math.js';
import { loft, canvasTex, glowTexture, makeLight } from './geometry.js';

// A generic nuclear-carrier-sized ship, modelled in its own frame: x towards the bow,
// z to starboard, y up from the waterline. About 333 m long with a 9° angled deck.

// Deck layout (ship frame, metres)
export const DECK = 19.5;                                 // flight deck height above the waterline
export const CAT = { z: 9, start: 62, end: 156 };          // bow catapult 1: shuttle track along x
export const JBD = { x: 44, z: 9, len: 5, width: 11 };   // jet blast deflector hinge line
export const ANGLED = { x0: -160, z0: 3, psi: 9 * DEG };  // landing-area centreline, 9° to port
export const WIRES = [50, 62, 74, 86];                    // cross-deck pendants, distance along the landing axis

// Ski-jump variant (createCarrier({ skiJump: true })): a short take-off line along x at z = SKI.z ending
// in a ramp on the bow, and vertical-landing spots down the port side. It has no catapults, wires or lens.
export const SKI = { x0: 112, x1: 167, z: -2, width: 20, angle: 12 * DEG };
SKI.R = (SKI.x1 - SKI.x0) / SKI.angle;                    // ramp radius: a circular arc tangent to the deck
SKI.height = SKI.R * (1 - Math.cos(SKI.angle));
export const VL_SPOTS = [[-120, -15], [-90, -15], [-60, -15], [-30, -15]]; // (x, z) of each landing spot
// height of the ramp surface above the flight deck, and its slope angle, at ship x
export const rampHeight = (x) => { const u = Math.min(Math.max(x - SKI.x0, 0), SKI.x1 - SKI.x0); return SKI.R - Math.sqrt(SKI.R * SKI.R - u * u); };
export const rampSlope = (x) => { const u = Math.min(Math.max(x - SKI.x0, 0), SKI.x1 - SKI.x0); return Math.asin(u / SKI.R); };
export const onRamp = (x, z) => x > SKI.x0 && x < SKI.x1 && Math.abs(z - SKI.z) < SKI.width / 2;

// Hull size and escort station, for the ocean's wakes
export const HULL = { halfLength: 166, halfBeam: 20.5 };
export const ESCORT = { x: -650, z: -950, halfLength: 75, halfBeam: 9 }; // station relative to the carrier

const DECK_T = 1.2;
const X0 = -170, Z0 = -46, DW = 342, DD = 92;   // deck texture extent
const axisDir = new THREE.Vector2(Math.cos(ANGLED.psi), -Math.sin(ANGLED.psi));
const axisNrm = new THREE.Vector2(Math.sin(ANGLED.psi), Math.cos(ANGLED.psi));   // towards starboard
export const onAxis = (s, off = 0) => ({ x: ANGLED.x0 + s * axisDir.x + off * axisNrm.x, z: ANGLED.z0 + s * axisDir.y + off * axisNrm.y });

const OUTLINE = [ // flight deck outline (x, z), clockwise from the bow
  [167, 12], [160, 17], [140, 23], [110, 30], [70, 34], [20, 36], [-30, 37], [-90, 37], [-130, 34], [-160, 28], [-167, 22],
  [-167, -14], [-160, -22], [-120, -30], [-60, -36], [-10, -40], [35, -42.5], [55, -38], [70, -28], [110, -22], [140, -18], [160, -14], [167, -12],
];

export const insideDeck = (x, z) => {
  let inside = false;
  for (let i = 0, j = OUTLINE.length - 1; i < OUTLINE.length; j = i++) {
    const [xi, zi] = OUTLINE[i], [xj, zj] = OUTLINE[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};

function deckTexture(ski) {
  const K = 12;
  const c = document.createElement('canvas'); c.width = DW * K; c.height = DD * K;
  const g = c.getContext('2d');
  const P = (x, z) => [(x - X0) * K, (z - Z0) * K];
  const rand = rng(11);
  // non-skid surface
  g.fillStyle = '#3b3f43'; g.fillRect(0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rand() - 0.5) * 16; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  // worn, lighter landing area and stains
  const poly = (pts, fill) => { g.beginPath(); pts.forEach(([x, z], i) => { const [u, v] = P(x, z); i ? g.lineTo(u, v) : g.moveTo(u, v); }); g.closePath(); g.fillStyle = fill; g.fill(); };
  const quadAxis = (s0, s1, o0, o1) => [onAxis(s0, o0), onAxis(s1, o0), onAxis(s1, o1), onAxis(s0, o1)].map((p) => [p.x, p.z]);
  if (!ski) poly(quadAxis(0, 215, -12, 12), 'rgba(110,112,112,0.18)');
  for (let i = 0; i < (ski ? 0 : 160); i++) { // rubber streaks from landings
    const s = 30 + rand() * 120, o = (rand() - 0.5) * 9, L = 10 + rand() * 40;
    const p0 = onAxis(s, o), p1 = onAxis(s + L, o + (rand() - 0.5) * 0.6);
    g.strokeStyle = `rgba(12,12,12,${0.05 + rand() * 0.12})`; g.lineWidth = 2 + rand() * 4;
    g.beginPath(); g.moveTo(...P(p0.x, p0.z)); g.lineTo(...P(p1.x, p1.z)); g.stroke();
  }
  for (let i = 0; i < 70; i++) {
    const x = X0 + rand() * DW, z = Z0 + rand() * DD, r = (2 + rand() * 6) * K, [u, v] = P(x, z);
    const grd = g.createRadialGradient(u, v, 0, u, v, r); grd.addColorStop(0, 'rgba(15,15,15,0.16)'); grd.addColorStop(1, 'rgba(15,15,15,0)');
    g.fillStyle = grd; g.fillRect(u - r, v - r, 2 * r, 2 * r);
  }
  const line = (pts, style, w, dash = []) => {
    g.strokeStyle = style; g.lineWidth = w * K; g.setLineDash(dash.map((x) => x * K));
    g.beginPath(); pts.forEach(([x, z], i) => { const [u, v] = P(x, z); i ? g.lineTo(u, v) : g.moveTo(u, v); }); g.stroke(); g.setLineDash([]);
  };
  const axisLine = (s0, s1, o) => [onAxis(s0, o), onAxis(s1, o)].map((p) => [p.x, p.z]);
  if (ski) { skiMarkings(g, P, line, poly); return finishDeck(c, g, line); }
  // landing area: edge lines, dashed centreline, foul lines
  line(axisLine(2, 212, -12), 'rgba(235,235,230,0.9)', 0.35);
  line(axisLine(2, 212, 12), 'rgba(235,235,230,0.9)', 0.35);
  line(axisLine(0, 215, 0), 'rgba(235,235,230,0.85)', 0.3, [6, 6]);
  line(axisLine(2, 212, 13.2), 'rgba(226,190,40,0.9)', 0.3, [1.2, 0.8]);
  for (const w of WIRES) line([onAxis(w, -13), onAxis(w, 13)].map((p) => [p.x, p.z]), 'rgba(20,20,20,0.7)', 0.2);
  // stern ramp stripes
  for (let i = 0; i < 9; i++) line(axisLine(0.2, 3, -11 + i * 2.75), i % 2 ? 'rgba(235,235,230,0.8)' : 'rgba(226,190,40,0.8)', 1.2);
  // catapult tracks: bow 1 and 2, waist 3 and 4
  const track = (x0, z0, x1, z1) => {
    line([[x0, z0], [x1, z1]], 'rgba(12,12,12,0.85)', 0.35);
    const nx = -(z1 - z0), nz = x1 - x0, l = Math.hypot(nx, nz), ox = nx / l * 1.3, oz = nz / l * 1.3;
    line([[x0 + ox, z0 + oz], [x1 + ox, z1 + oz]], 'rgba(226,190,40,0.85)', 0.18, [2, 2]);
    line([[x0 - ox, z0 - oz], [x1 - ox, z1 - oz]], 'rgba(226,190,40,0.85)', 0.18, [2, 2]);
  };
  track(CAT.start, CAT.z, CAT.end + 6, CAT.z);
  track(CAT.start, -CAT.z, CAT.end + 6, -CAT.z);
  for (const o of [-3, -13]) { const a = onAxis(130, o), b = onAxis(200, o); track(a.x, a.z, b.x, b.z); }
  // elevator outlines with hazard edges
  for (const [x0, x1, z0, z1] of [[58, 76, 30, 40], [-58, -40, 31, 40], [-125, -107, -42, -30]]) {
    poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 'rgba(30,32,34,0.6)');
    line([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], 'rgba(226,190,40,0.85)', 0.3, [1, 1]);
  }
  // jet blast deflector footprints and yellow taxi guidance lines
  for (const z of [CAT.z, -CAT.z]) poly([[JBD.x - JBD.len, z - JBD.width / 2], [JBD.x, z - JBD.width / 2], [JBD.x, z + JBD.width / 2], [JBD.x - JBD.len, z + JBD.width / 2]], 'rgba(70,72,74,0.9)');
  const curve = (pts) => line(pts, 'rgba(226,190,40,0.8)', 0.22);
  curve([[0, 26], [15, 18], [28, CAT.z], [CAT.start, CAT.z]]);
  curve([[-30, -8], [0, -12], [25, -CAT.z], [CAT.start, -CAT.z]]);
  curve([[-20, 30], [-60, 28], [-95, 26]]);
  return finishDeck(c, g, line);
}

function finishDeck(c, g, line) {
  // deck-edge safety line
  line([...OUTLINE, OUTLINE[0]].map(([x, z]) => [x, z]), 'rgba(235,235,230,0.55)', 0.25);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  return t;
}

// Ski-jump deck: a take-off line to the ramp, and a row of numbered landing spots down the port side.
function skiMarkings(g, P, line, poly) {
  const rand = rng(23);
  // scorched, worn patches under the landing spots from jet blast
  for (const [x, z] of VL_SPOTS) {
    const [u, v] = P(x, z), r = 14 * 12;
    const grd = g.createRadialGradient(u, v, 0, u, v, r); grd.addColorStop(0, 'rgba(20,20,20,0.35)'); grd.addColorStop(1, 'rgba(20,20,20,0)');
    g.fillStyle = grd; g.fillRect(u - r, v - r, 2 * r, 2 * r);
  }
  for (let i = 0; i < 60; i++) { // tyre marks along the take-off line
    const x = -10 + rand() * 120, o = (rand() - 0.5) * 6, L = 8 + rand() * 30;
    line([[x, SKI.z + o], [x + L, SKI.z + o]], `rgba(12,12,12,${0.05 + rand() * 0.1})`, 0.15 + rand() * 0.25);
  }
  // take-off line: dashed centreline with edge lines, and numbered start positions
  line([[-20, SKI.z], [SKI.x0, SKI.z]], 'rgba(235,235,230,0.85)', 0.3, [5, 5]);
  for (const o of [-SKI.width / 2, SKI.width / 2]) line([[-20, SKI.z + o], [SKI.x0, SKI.z + o]], 'rgba(226,190,40,0.8)', 0.22, [1.5, 1.5]);
  g.font = `bold ${2.4 * 12}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(235,235,230,0.8)';
  for (const [i, x] of [0, 20, 40].entries()) {
    line([[x, SKI.z - 4], [x, SKI.z + 4]], 'rgba(235,235,230,0.85)', 0.3);
    const [u, v] = P(x - 2.5, SKI.z + 6);
    g.save(); g.translate(u, v); g.rotate(Math.PI / 2); g.fillText(String(i + 1), 0, 0); g.restore();
  }
  // landing spots: a circle with a cross and a lead-in line from the port deck edge
  g.font = `bold ${3 * 12}px sans-serif`;
  for (const [i, [x, z]] of VL_SPOTS.entries()) {
    const [u, v] = P(x, z);
    g.strokeStyle = 'rgba(235,235,230,0.85)'; g.lineWidth = 0.35 * 12;
    g.beginPath(); g.arc(u, v, 7 * 12, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(226,190,40,0.85)';
    g.beginPath(); g.arc(u, v, 4.5 * 12, 0, Math.PI * 2); g.stroke();
    line([[x - 2, z], [x + 2, z]], 'rgba(235,235,230,0.85)', 0.3);
    line([[x, z - 2], [x, z + 2]], 'rgba(235,235,230,0.85)', 0.3);
    line([[x, z - 8], [x, -34]], 'rgba(235,235,230,0.7)', 0.3, [2, 1.5]);
    const [tu, tv] = P(x + 9, z);
    g.fillStyle = 'rgba(235,235,230,0.8)';
    g.save(); g.translate(tu, tv); g.rotate(Math.PI / 2); g.fillText(String(i + 1), 0, 0); g.restore();
  }
  // elevators, as on the conventional deck
  for (const [x0, x1, z0, z1] of [[58, 76, 30, 40], [-58, -40, 31, 40]]) {
    poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 'rgba(30,32,34,0.6)');
    line([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], 'rgba(226,190,40,0.85)', 0.3, [1, 1]);
  }
}

// The ski-jump ramp: a circular-arc surface over the bow, with vertical sides and a front face.
function buildRamp(edgeMat) {
  const tex = canvasTex(512, (g, S) => {
    g.fillStyle = '#3b3f43'; g.fillRect(0, 0, S, S);
    const rand = rng(5);
    for (let i = 0; i < 4000; i++) { const l = 40 + rand() * 40; g.fillStyle = `rgba(${l},${l},${l},0.35)`; g.fillRect(rand() * S, rand() * S, 2, 2); }
    g.fillStyle = 'rgba(226,190,40,0.85)'; g.fillRect(0, 0, S, S * 0.03); g.fillRect(0, S * 0.97, S, S * 0.03);
    g.fillStyle = 'rgba(235,235,230,0.85)';
    for (let x = 0; x < S; x += S / 8) g.fillRect(x, S * 0.49, S / 16, S * 0.02);
  });
  const N = 24, W = SKI.width / 2, P = [], U = [], I = [];
  const push = (x, y, z, u, v) => { P.push(x, y, z); U.push(u, v); };
  for (let i = 0; i <= N; i++) {
    const x = SKI.x0 + (SKI.x1 - SKI.x0) * i / N, y = DECK + rampHeight(x);
    push(x, y, SKI.z - W, i / N, 0); push(x, y, SKI.z + W, i / N, 1);
  }
  for (let i = 0; i < N; i++) { const a = 2 * i; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const top = new THREE.BufferGeometry();
  top.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); top.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  top.setIndex(I); top.computeVertexNormals();
  if (top.attributes.normal.getY(0) < 0) { top.index.array.reverse(); top.computeVertexNormals(); }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(top, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0.05 })));
  // sides and the front face, as a shape extruded across the ramp's width
  const prof = new THREE.Shape();
  prof.moveTo(SKI.x0, DECK - 0.01);
  for (let i = 0; i <= N; i++) { const x = SKI.x0 + (SKI.x1 - SKI.x0) * i / N; prof.lineTo(x, DECK + rampHeight(x) - 0.02); }
  prof.lineTo(SKI.x1, DECK - 0.01);
  const side = new THREE.ExtrudeGeometry(prof, { depth: SKI.width - 0.04, bevelEnabled: false });
  side.translate(0, 0, SKI.z - W + 0.02);
  g.add(new THREE.Mesh(side, edgeMat));
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function hullTexture() {
  return canvasTex(512, (g, S) => {
    g.fillStyle = '#9ba2a8'; g.fillRect(0, 0, S, S);
    const rand = rng(3);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(0,0,0,${0.02 + rand() * 0.05})`; g.fillRect(rand() * S, 0, 1 + rand() * 4, S * (0.3 + rand() * 0.7)); }
    g.strokeStyle = 'rgba(40,44,48,0.25)'; g.lineWidth = 1;
    for (let x = 0; x < S; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }
    for (let y = 0; y < S; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
  }, [1, 1]);
}

function buildHull(mat) {
  const T = { x: [-167, -160, -120, -60, 0, 60, 110, 140, 160, 171], bw: [15, 17.5, 20, 20.5, 20.5, 20, 16, 10, 4, 0.6], tw: [21, 23, 26, 27, 27, 26, 23, 19, 14, 9] };
  const at = (k, x) => { const xs = T.x, ys = T[k]; for (let i = 0; i < xs.length - 1; i++) if (x <= xs[i + 1]) return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i]); return ys[ys.length - 1]; };
  const top = DECK - DECK_T;
  const rings = [];
  for (let k = 0; k <= 80; k++) {
    const x = -167 + (171 + 167) * k / 80;
    const bw = at('bw', x), tw = at('tw', x);
    const bowRake = Math.max(0, x - 150) * 0.25; // the bow overhangs the waterline
    const pts = [[-bw * 0.9, -3], [-bw, 0.8], [-(bw * 0.55 + tw * 0.45), 8], [-tw, top], [tw, top], [bw * 0.55 + tw * 0.45, 8], [bw, 0.8], [bw * 0.9, -3]];
    rings.push(pts.map(([z, y]) => new THREE.Vector3(x + Math.max(0, y / top) * bowRake * 0.2, y, z)));
  }
  const geo = loft(rings, { capStart: true, capEnd: true, uv: (u, v, p) => [p.x / 40, p.y / 20] });
  const pos = geo.attributes.position, col = [];
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); const boot = y < 1.0 ? 0.13 : 1; col.push(boot, boot, boot); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
  return m;
}

function buildDeck(deckTex, edgeMat) {
  const shape = new THREE.Shape(OUTLINE.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: DECK_T, bevelEnabled: false, curveSegments: 1 });
  geo.rotateX(-Math.PI / 2); geo.translate(0, DECK - DECK_T, 0);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - X0) / DW, 1 - (pos.getZ(i) - Z0) / DD);
  const top = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.88, metalness: 0.05 });
  const m = new THREE.Mesh(geo, [top, edgeMat]); m.receiveShadow = true; m.castShadow = true;
  return m;
}

function windowTexture() {
  return canvasTex(256, (g, S) => {
    g.fillStyle = '#8f969c'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#121a20';
    for (let r = 0; r < 4; r++) for (let i = 0; i < 16; i++) g.fillRect(i * 16 + 3, r * 64 + 22, 10, 14);
  });
}

function buildIsland(mat, darkMat) {
  const g = new THREE.Group(); g.position.set(-10, DECK, 32);
  const winTex = windowTexture(); winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
  const winMat = new THREE.MeshStandardMaterial({ map: winTex, roughness: 0.6, metalness: 0.2 });
  const box = (w, h, d, x, y, z, m = mat) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y + h / 2, z); b.castShadow = b.receiveShadow = true; g.add(b); return b; };
  box(34, 9, 9, 0, 0, 0, winMat).material.map.repeat.set(2, 1);
  box(26, 5, 8, 2, 9, 0, winMat);
  const bridge = box(20, 3.2, 9.4, 6, 14, 0, new THREE.MeshPhysicalMaterial({ color: 0x1d2a32, roughness: 0.08, metalness: 0.4, clearcoat: 1 }));
  box(21, 0.5, 10, 6, 17.2, 0);
  box(12, 3, 7, 4, 17.7, 0);
  // mast and sensors
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 16, 10), mat); mast.position.set(4, 28.7, 0); g.add(mast);
  box(0.6, 0.6, 9, 4, 30, 0, darkMat);
  const radar = new THREE.Group(); radar.position.set(4, 36.8, 0); g.add(radar);
  const dish = new THREE.Mesh(new THREE.BoxGeometry(1, 2.6, 6.4), darkMat); dish.position.x = 0.6; radar.add(dish);
  for (const [x, y, z, r] of [[-6, 21, 2.5, 1.4], [12, 21, 2.5, 1.2], [4, 26, 3.5, 0.9]]) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshStandardMaterial({ color: 0xe6e6e0, roughness: 0.5 }));
    dome.position.set(x, y, z); g.add(dome);
  }
  const panel = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 0.3), darkMat); panel.position.set(-8, 12, -4.7); g.add(panel);
  return { group: g, radar };
}

function buildJBD(mat, z) {
  const g = new THREE.Group(); g.position.set(JBD.x, DECK + 0.02, z);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(JBD.len, 0.22, JBD.width).translate(-JBD.len / 2, 0.11, 0), mat);
  panel.castShadow = panel.receiveShadow = true; g.add(panel);
  for (let i = -2; i <= 2; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(JBD.len * 0.96, 0.12, 0.18).translate(-JBD.len / 2, 0.25, 0), mat);
    rib.position.z = i * JBD.width / 5.2; g.add(rib);
  }
  return g;
}

function crewFigure(color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.75, 4, 8), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  body.position.y = 0.65; g.add(body);
  const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.55, 4, 8), new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.9 }));
  legs.position.y = 0.0; g.add(legs);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
  head.position.y = 1.32; g.add(head);
  g.traverse((o) => { o.castShadow = true; });
  g.position.y = 0.45;
  return g;
}

function buildEscort(mat, darkMat) {
  // a generic destroyer-sized escort, ~150 m
  const g = new THREE.Group();
  const rings = [];
  for (let k = 0; k <= 40; k++) {
    const x = -75 + 150 * k / 40, u = (x + 75) / 150;
    const bw = 9 * Math.min(1, (1 - u) * 6, Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 0.35 + 0.15);
    const h = 8 + 3 * Math.max(0, u - 0.7);
    rings.push([[-bw * 0.8, -2], [-bw, 1], [-bw, h], [bw, h], [bw, 1], [bw * 0.8, -2]].map(([z, y]) => new THREE.Vector3(x, y, z)));
  }
  const hull = new THREE.Mesh(loft(rings, { capStart: true, capEnd: true }), mat); hull.castShadow = true; g.add(hull);
  const box = (w, h, d, x, y) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y + h / 2, 0); b.castShadow = true; g.add(b); };
  box(40, 8, 13, 10, 8); box(18, 6, 11, 14, 16); box(20, 6, 12, -25, 8);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.8, 14, 8), darkMat); mast.position.set(14, 29, 0); g.add(mast);
  const stack = new THREE.Mesh(new THREE.BoxGeometry(5, 7, 4), darkMat); stack.position.set(-6, 19.5, 0); g.add(stack);
  return g;
}

// options.escort: add the destroyer at its station (default true).
// options.skiJump: the short take-off and vertical landing deck: a bow ramp and landing spots, with
// no catapults, blast deflectors, arresting wires or landing lens (see SKI and VL_SPOTS).
export function createCarrier({ escort: withEscort = true, skiJump: ski = false } = {}) {
  const root = new THREE.Group(); root.name = 'carrier';
  const grey = new THREE.MeshStandardMaterial({ color: 0x8a9197, map: hullTexture(), roughness: 0.72, metalness: 0.15, vertexColors: true });
  const deckEdge = new THREE.MeshStandardMaterial({ color: 0x6f767c, roughness: 0.8 });
  const plain = new THREE.MeshStandardMaterial({ color: 0x8a9197, roughness: 0.75, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b3035, roughness: 0.7, metalness: 0.3 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x6d7378, roughness: 0.5, metalness: 0.6 });

  root.add(buildHull(grey));
  root.add(buildDeck(deckTexture(ski), deckEdge));
  if (ski) root.add(buildRamp(deckEdge));
  const island = buildIsland(plain, dark); root.add(island.group);

  // hangar openings beneath the elevators, and the elevators themselves
  for (const [x0, x1, side] of [[58, 76, 1], [-58, -40, 1], [-125, -107, -1]]) {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 2, 8), new THREE.MeshBasicMaterial({ color: 0x07090b, side: THREE.DoubleSide }));
    door.position.set((x0 + x1) / 2, DECK - 6, side * 26.9); root.add(door);
  }

  // catapult and arrested-landing fittings, left off the ski-jump deck
  const fit = new THREE.Group(); if (!ski) root.add(fit);
  // jet blast deflectors: the one behind catapult 1 moves
  const jbd1 = buildJBD(steel, CAT.z); fit.add(jbd1);
  const jbd2 = buildJBD(steel, -CAT.z); jbd2.rotation.z = -50 * DEG; fit.add(jbd2);
  const shuttle = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.25, 0.5), dark); shuttle.position.set(CAT.start, DECK + 0.12, CAT.z); fit.add(shuttle);
  const shuttle2 = shuttle.clone(); shuttle2.position.z = -CAT.z; fit.add(shuttle2);

  // arresting wires: two segments each, so the engaged wire can be pulled into a V
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x1b1d1f, roughness: 0.4, metalness: 0.7 });
  const wires = WIRES.map((s) => {
    const a = onAxis(s, -13), b = onAxis(s, 13);
    const A = new THREE.Vector3(a.x, DECK + 0.12, a.z), B = new THREE.Vector3(b.x, DECK + 0.12, b.z);
    const segs = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 6), wireMat); m.castShadow = true; fit.add(m); return m; });
    for (const p of [A, B]) { const sup = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.6), dark); sup.position.copy(p).setY(DECK + 0.15); fit.add(sup); }
    return { s, A, B, segs };
  });
  const setSeg = (m, p, q) => {
    m.position.copy(p).add(q).multiplyScalar(0.5);
    const d = q.clone().sub(p); m.scale.set(1, d.length(), 1);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  };
  const mid = new THREE.Vector3();

  // Fresnel lens optical landing system on the port side, and drop lights on the stern
  const glow = glowTexture();
  const lens = new THREE.Group(); const lp = onAxis(70, -24); lens.position.set(lp.x, DECK, lp.z); fit.add(lens);
  const lensBox = new THREE.Mesh(new THREE.BoxGeometry(1.2, 4.2, 1.6), dark); lensBox.position.y = 2.4; lens.add(lensBox);
  const ball = makeLight(new THREE.Color(6, 3.5, 0.4), 1.6, glow); ball.position.set(-0.8, 2.4, 0); lens.add(ball);
  for (let i = -5; i <= 5; i++) { if (Math.abs(i) < 2) continue; const l = makeLight(new THREE.Color(0.4, 5, 0.8), 0.9, glow); l.position.set(-0.8, 2.4, i * 0.9); lens.add(l); }
  const sternAxis = onAxis(-7, 0);
  for (let i = 0; i < 5; i++) { const l = makeLight(new THREE.Color(5, 3.6, 0.8), 0.9, glow); l.position.set(-167.3, DECK - 1.5 - i * 1.6, sternAxis.z); root.add(l); }
  if (ski) for (const [x, z] of VL_SPOTS) for (let k = 0; k < 8; k++) { // spot lights around each landing circle
    const a = k * Math.PI / 4, l = makeLight(new THREE.Color(2.5, 2.5, 2.2), 0.45, glow); l.position.set(x + 7.4 * Math.cos(a), DECK + 0.08, z + 7.4 * Math.sin(a)); root.add(l);
  }
  else for (let s = 10; s < 210; s += 12) { const p = onAxis(s); const l = makeLight(new THREE.Color(2.5, 2.5, 2.2), 0.45, glow); l.position.set(p.x, DECK + 0.08, p.z); root.add(l); }

  // deck crew: around the bow catapult and the landing area, or clear of the take-off line and landing spots
  const crew = ski
    ? [[70, 16, 0xd8c23a], [52, -20, 0x3f8a3f], [30, 18, 0xe6e6e0], [-45, 4, 0x8a3fb0], [-75, 2, 0xe6e6e0], [-60, 22, 0x6b3a2a], [-20, 22, 0xd8c23a], [-100, 5, 0x2f5fa8]]
    : [[70, 0.5, 0xd8c23a], [64, 16, 0x3f8a3f], [52, -1, 0x3f8a3f], [78, 18, 0xe6e6e0], [38, 18, 0x8a3fb0], [-96, -27, 0xe6e6e0], [-60, 22, 0x6b3a2a], [20, -18, 0x2f5fa8], [-20, 22, 0xd8c23a]];
  for (const [x, z, c] of crew) { const f = crewFigure(c); f.position.set(x, DECK + 0.45, z); f.rotation.y = Math.atan2(z - CAT.z, x - 60); root.add(f); }

  // close-in weapon domes on the sponsons
  for (const [x, z] of [[150, 22], [-150, 30], [-150, -24], [120, -21]]) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), new THREE.MeshStandardMaterial({ color: 0xe6e6e0, roughness: 0.5 }));
    dome.position.set(x, DECK + 1.2, z); root.add(dome);
  }

  if (withEscort) {
    const escort = buildEscort(plain, dark);
    escort.position.set(ESCORT.x, 0, ESCORT.z); root.add(escort);
  }

  root.traverse((o) => { if (o.isMesh && !o.material?.isMeshBasicMaterial) { o.receiveShadow = true; } });

  return {
    root,
    // s.x: ship position along world X; s.jbd: blast deflector raised, 0-1; s.shuttle: catapult 1 shuttle x
    // (both optional, and ignored on the ski-jump deck);
    // s.wire: engaged wire, or null: { index, pull (0-1), hook (hook tip in the ship frame) }
    update(s, time) {
      root.position.set(s.x, 0, 0);
      jbd1.rotation.z = -50 * DEG * (s.jbd ?? 0);
      shuttle.position.x = s.shuttle ?? CAT.start;
      island.radar.rotation.y = time * 1.6;
      const eng = s.wire;
      for (const [i, w] of wires.entries()) {
        let p = null;
        if (eng && i === eng.index && eng.pull > 0) {
          const along = (eng.hook.x - ANGLED.x0) * axisDir.x + (eng.hook.z - ANGLED.z0) * axisDir.y;
          if (along > w.s) {
            p = mid.set(eng.hook.x, DECK + 0.15, eng.hook.z);
            p.lerpVectors(w.A.clone().lerp(w.B, 0.5), p, eng.pull);
          }
        }
        if (p) { setSeg(w.segs[0], w.A, p); setSeg(w.segs[1], p, w.B); }
        else { mid.copy(w.A).lerp(w.B, 0.5); setSeg(w.segs[0], w.A, mid); setSeg(w.segs[1], mid, w.B); }
      }
      ball.material.opacity = 0.75 + 0.25 * Math.sin(time * 9);
    },
  };
}
