import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Reference-drawing overlay for checking a model's likeness. Each aircraft package supplies a config:
//   { sheet: { url, w, h, k? }, unitsPerM, storageKey, credit (HTML), views: [...], pose(view) -> timeline state }
// sheet.k is the supersampling factor for the drawing (default 4; use 1 for large photos or renders).
// A view: { id, label, pose, crop: [x0, y0, x1, y1], anchor: [u, v], model: [along, height], dir, up, unitsPerM? }
// in the sheet's own pixel units; `anchor` is the drawing point that sits at model coordinates `model`.
// A view may carry its own `sheet`, for references that come as one image per view.

async function sheetTexture(SHEET) {
  const img = new Image();
  img.src = SHEET.url;
  await img.decode();
  const K = SHEET.k ?? 4, c = document.createElement('canvas');
  c.width = SHEET.w * K; c.height = SHEET.h * K;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  const data = g.getImageData(0, 0, c.width, c.height), d = data.data;
  for (let i = 0; i < d.length; i += 4) { // ink becomes opaque white, paper becomes transparent
    const a = 255 - (d[i] + d[i + 1] + d[i + 2]) / 3;
    d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = a;
  }
  g.putImageData(data, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function viewPlane(v, tex, material, SHEET, unitsPerM) {
  const s = 1 / (v.unitsPerM ?? unitsPerM);
  const [x0, y0, x1, y1] = v.crop, [au, av] = v.anchor;
  const geo = new THREE.PlaneGeometry((x1 - x0) * s, (y1 - y0) * s);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), py = pos.getY(i);
    uv.setXY(i, (cx + px / s) / SHEET.w, 1 - (cy - py / s) / SHEET.h);
  }
  geo.translate(s * (cx - au), -s * (cy - av), 0);
  const mesh = new THREE.Mesh(geo, material);
  const D = new THREE.Vector3(...v.dir), U = new THREE.Vector3(...v.up);
  const R = new THREE.Vector3().crossVectors(D.clone().negate(), U);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(R, U, D));
  // anchor in model space: v.model = [along-view-plane x, height y]
  const anchor = new THREE.Vector3();
  if (v.dir[1] !== 0) anchor.set(v.model[0], 0, v.model[1]);
  else anchor.set(v.dir[0] !== 0 ? 0 : v.model[0], v.model[1], 0);
  return { mesh, R, U, D, anchor, size: [(x1 - x0) * s, (y1 - y0) * s], centre: [s * (cx - au), -s * (cy - av)] };
}

function gridLines(color) {
  const pts = [], N = 30;
  for (let i = -N; i <= N; i++) { pts.push(i, -N, 0, i, N, 0, -N, i, 0, N, i, 0); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const major = [], M = 5;
  for (let i = -N; i <= N; i += M) { major.push(i, -N, 0, i, N, 0, -N, i, 0, N, i, 0); }
  const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute(major, 3));
  const grp = new THREE.Group();
  grp.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.12 })));
  grp.add(new THREE.LineSegments(gm, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.3 })));
  return grp;
}

export function createBlueprint({ renderer, scene, world, aircraft, config }) {
  const { sheet: SHEET, unitsPerM: UNITS_PER_M, views: VIEWS, storageKey: STORE } = config;
  document.getElementById('bpCredit').innerHTML = config.credit;
  const overlay = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 400);
  const controls = new OrbitControls(cam, renderer.domElement);
  controls.enableRotate = false; controls.screenSpacePanning = true; controls.enabled = false;
  controls.zoomToCursor = true;

  const drawMat = new THREE.MeshBasicMaterial({ color: 0xffb547, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, toneMapped: false });
  const drawMats = [];
  const grid = gridLines(0x7fb8d8);
  const background = new THREE.Color(0x0c1c2c);
  const overrides = {
    shaded: null,
    silhouette: new THREE.MeshBasicMaterial({ color: 0x3d6f93 }),
    wireframe: new THREE.MeshBasicMaterial({ color: 0x9fd3f0, wireframe: true, transparent: true, opacity: 0.5 }),
  };

  let planes = null, ready = null;
  const calib = Object.assign(Object.fromEntries(VIEWS.map((v) => [v.id, { dx: 0, dy: 0, scale: 1 }])), JSON.parse(localStorage.getItem(STORE) || '{}'));
  const B = { active: false, view: VIEWS[0].id, display: 'shaded', opacity: 0.85, camera: cam };

  async function load() {
    // one texture and material per sheet; views without their own sheet use the shared one
    const sheets = new Map();
    for (const v of VIEWS) {
      const sh = v.sheet ?? SHEET;
      if (!sheets.has(sh.url)) {
        const mat = sheets.size ? drawMat.clone() : drawMat;
        mat.map = await sheetTexture(sh); mat.needsUpdate = true;
        sheets.set(sh.url, mat);
        drawMats.push(mat);
      }
    }
    planes = Object.fromEntries(VIEWS.map((v) => { const sh = v.sheet ?? SHEET; return [v.id, viewPlane(v, sheets.get(sh.url).map, sheets.get(sh.url), sh, UNITS_PER_M)]; }));
    for (const p of Object.values(planes)) { p.mesh.visible = false; p.mesh.renderOrder = 10; overlay.add(p.mesh); }
    overlay.add(grid);
  }

  const view = () => VIEWS.find((v) => v.id === B.view);

  function applyCalib() {
    const v = view(), p = planes[v.id], c = calib[v.id];
    for (const q of Object.values(planes)) q.mesh.visible = q === p;
    p.mesh.position.copy(p.anchor).addScaledVector(p.R, c.dx).addScaledVector(p.U, c.dy);
    // scale about the anchor
    p.mesh.scale.setScalar(c.scale);
    localStorage.setItem(STORE, JSON.stringify(calib));
    syncPanel();
  }

  function frameView() {
    const v = view(), p = planes[v.id];
    const target = p.anchor.clone().addScaledVector(p.R, p.centre[0]).addScaledVector(p.U, p.centre[1]);
    cam.up.copy(p.U);
    cam.position.copy(target).addScaledVector(p.D, 150);
    cam.lookAt(target);
    controls.target.copy(target);
    const aspect = window.innerWidth / window.innerHeight;
    // fit into the area left of the 340 px panel
    const freeAspect = (window.innerWidth - 360) / window.innerHeight;
    const half = Math.max(p.size[1] / 2, p.size[0] / 2 / freeAspect) * 1.25;
    cam.left = -half * aspect; cam.right = half * aspect; cam.top = half; cam.bottom = -half;
    const shift = (180 / window.innerWidth) * (cam.right - cam.left);
    cam.position.addScaledVector(p.R, shift); controls.target.addScaledVector(p.R, shift);
    cam.zoom = 1; cam.updateProjectionMatrix();
    controls.update();
    grid.quaternion.copy(p.mesh.quaternion);
    grid.position.copy(p.anchor).addScaledVector(p.D, -40);
  }

  function setView(id) { B.view = id; applyCalib(); frameView(); }

  function pose() {
    aircraft.update(config.pose(view()), 0, 0, { action: 0, labels: false, forces: false });
  }

  /* ------------------------------------------------------------- panel */
  const panel = document.getElementById('bpPanel');
  panel.querySelector('.bp-views').innerHTML = VIEWS.map((v) => `<button data-bpview="${v.id}">${v.label}</button>`).join('');
  panel.querySelectorAll('[data-bpview]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.bpview)));
  panel.querySelectorAll('[data-bpdisplay]').forEach((b) => b.addEventListener('click', () => { B.display = b.dataset.bpdisplay; syncPanel(); }));
  const inputs = { opacity: panel.querySelector('#bpOpacity'), dx: panel.querySelector('#bpDx'), dy: panel.querySelector('#bpDy'), scale: panel.querySelector('#bpScale') };
  inputs.opacity.addEventListener('input', () => { B.opacity = +inputs.opacity.value; for (const m of drawMats) m.opacity = B.opacity; syncPanel(); });
  for (const k of ['dx', 'dy']) inputs[k].addEventListener('input', () => { calib[B.view][k] = +inputs[k].value; applyCalib(); });
  inputs.scale.addEventListener('input', () => { calib[B.view].scale = +inputs.scale.value / 100; applyCalib(); });
  panel.querySelector('#bpReset').addEventListener('click', () => { calib[B.view] = { dx: 0, dy: 0, scale: 1 }; applyCalib(); });
  panel.querySelector('#bpRefit').addEventListener('click', frameView);
  panel.querySelector('#bpCopy').addEventListener('click', () => {
    const txt = JSON.stringify(calib, null, 2);
    navigator.clipboard?.writeText(txt).catch(() => {});
    console.log('[blueprint] calibration', txt);
    const b = panel.querySelector('#bpCopy'); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy calibration'; }, 1200);
  });
  const cursorEl = panel.querySelector('#bpCursor');

  function syncPanel() {
    const c = calib[B.view];
    panel.querySelectorAll('[data-bpview]').forEach((b) => b.classList.toggle('on', b.dataset.bpview === B.view));
    panel.querySelectorAll('[data-bpdisplay]').forEach((b) => b.classList.toggle('on', b.dataset.bpdisplay === B.display));
    inputs.dx.value = c.dx; inputs.dy.value = c.dy; inputs.scale.value = (c.scale * 100).toFixed(1);
    panel.querySelector('#bpDxV').textContent = `${c.dx >= 0 ? '+' : ''}${c.dx.toFixed(2)} m`;
    panel.querySelector('#bpDyV').textContent = `${c.dy >= 0 ? '+' : ''}${c.dy.toFixed(2)} m`;
    panel.querySelector('#bpScaleV').textContent = `${(c.scale * 100).toFixed(1)}%`;
    panel.querySelector('#bpOpacityV').textContent = `${Math.round(B.opacity * 100)}%`;
  }

  // model coordinates under the cursor
  const ndc = new THREE.Vector2(), hit = new THREE.Vector3();
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!B.active || !planes) return;
    ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    hit.set(ndc.x, ndc.y, 0).unproject(cam);
    const v = view();
    const axes = v.dir[1] !== 0 ? ['x', 'z'] : v.dir[0] !== 0 ? ['z', 'y'] : ['x', 'y'];
    cursorEl.textContent = axes.map((a) => `${a} ${hit[a].toFixed(2)}`).join('  ·  ') + ' m';
  });

  return {
    state: B,
    async toggle(on = !B.active) {
      if (on && !planes) { ready = ready || load(); await ready; }
      B.active = on;
      document.body.classList.toggle('bp-mode', on);
      world.setVisible(!on);
      scene.background = on ? background : null;
      controls.enabled = on;
      if (on) { applyCalib(); frameView(); }
      return on;
    },
    render() {
      pose();
      const sprites = [];
      scene.traverse((o) => { if (o.isSprite && o.visible) { sprites.push(o); o.visible = false; } });
      scene.overrideMaterial = overrides[B.display];
      renderer.setRenderTarget(null);
      renderer.autoClear = true;
      renderer.render(scene, cam);
      scene.overrideMaterial = null;
      renderer.autoClear = false;
      renderer.render(overlay, cam);
      for (const o of sprites) o.visible = true;
      renderer.autoClear = true;
      controls.update();
    },
    resize() { if (B.active) frameView(); },
  };
}
