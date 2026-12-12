import * as THREE from 'three';
import { rng, smooth, lerp, monotone } from '../../core/math.js';
import { canvasTex, loft, liftingSurface, mesh, makeLight, glowTexture } from '../../core/geometry.js';
import { createSkyAndLights } from '../../core/environment.js';
import { createAirport } from '../../core/airport.js';
import { createOcean } from '../../core/ocean.js';

function puffTexture() {
  return canvasTex(64, (g, S) => {
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.4)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
  });
}

// Soft world-space particles: tyre smoke at touchdown and exhaust from the start carts.
function createPuffs(scene, N = 900) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), alpha = new Float32Array(N), size = new Float32Array(N), col = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3), life = new Float32Array(N).fill(1), maxLife = new Float32Array(N).fill(1), base = new Float32Array(N), peak = new Float32Array(N);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTex: { value: puffTexture() }, uScale: { value: window.innerHeight } },
    vertexShader: `attribute float aAlpha; attribute float aSize; attribute vec3 aColor; uniform float uScale; varying float vA; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale * 0.6 / -mv.z; vA = aAlpha; vC = aColor; }`,
    fragmentShader: `uniform sampler2D uTex; varying float vA; varying vec3 vC;
      void main(){ float a = texture2D(uTex, gl_PointCoord).a; gl_FragColor = vec4(vC, a * vA); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  let cursor = 0;
  return {
    material: mat,
    emit(p, v, lifeS, sz, c, a = 0.45) {
      const i = cursor; cursor = (cursor + 1) % N;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      vel[i * 3] = v.x; vel[i * 3 + 1] = v.y; vel[i * 3 + 2] = v.z;
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      life[i] = 0; maxLife[i] = lifeS; base[i] = sz; peak[i] = a;
    },
    clear() { life.fill(1); alpha.fill(0); geo.attributes.aAlpha.needsUpdate = true; },
    update(dt) {
      if (dt <= 0) return;
      const drag = Math.exp(-1.6 * dt);
      for (let i = 0; i < N; i++) {
        if (life[i] >= maxLife[i]) { alpha[i] = 0; continue; }
        life[i] += dt;
        vel[i * 3] *= drag; vel[i * 3 + 2] *= drag; vel[i * 3 + 1] += (0.6 - vel[i * 3 + 1]) * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const u = life[i] / maxLife[i];
        alpha[i] = Math.sin(Math.PI * Math.min(1, u)) * peak[i];
        size[i] = base[i] * (1 + u * 2.4);
      }
      geo.attributes.position.needsUpdate = geo.attributes.aAlpha.needsUpdate = geo.attributes.aSize.needsUpdate = geo.attributes.aColor.needsUpdate = true;
    },
  };
}

// Fair-weather cumulus on a repeating tile that follows the aircraft.
function createClouds(scene) {
  const tex = canvasTex(256, (g, S) => {
    for (let i = 0; i < 18; i++) {
      const x = S * (0.22 + Math.random() * 0.56), y = S * (0.35 + Math.random() * 0.3), r = S * (0.1 + Math.random() * 0.16);
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, S, S);
    }
  });
  const rand = rng(57), TILE = 60000;
  const mat = new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(2.3, 2.3, 2.35), transparent: true, depthWrite: false, fog: true, opacity: 0.9 });
  const group = new THREE.Group(); scene.add(group);
  const items = [];
  for (let c = 0; c < 100; c++) {
    const cx = (rand() - 0.5) * TILE, cz = (rand() - 0.5) * TILE, cy = 1200 + rand() * 900;
    if (Math.abs(cz) < 1800 && Math.abs(cx) < 4500) continue; // keep the runway's patch of sky clear
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(mat), w = 380 + rand() * 420;
      s.scale.set(w, w * 0.5, 1);
      const p = new THREE.Vector3(cx + (rand() - 0.5) * 600, cy + (rand() - 0.5) * 90, cz + (rand() - 0.5) * 420);
      items.push({ s, p }); group.add(s);
    }
  }
  const wrap = (v, c) => c + ((((v - c) % TILE) + TILE * 1.5) % TILE) - TILE / 2;
  return { update(cg) { for (const { s, p } of items) s.position.set(wrap(p.x, cg.x), p.y, wrap(p.z, cg.z)); } };
}

/* ------------------------------------------------------------- tanker */

// A generic four-engined jet tanker with a flying boom, in plain grey with no markings. Its origin is the
// boom's pivot under the rear fuselage. Axes as the aircraft: +X forward, +Y up, +Z starboard.
function createTanker() {
  const root = new THREE.Group(); root.name = 'tanker';
  const grey = new THREE.MeshStandardMaterial({ color: 0x737980, roughness: 0.6, metalness: 0.15, envMapIntensity: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a3e42, roughness: 0.6, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1b252c, roughness: 0.15, metalness: 0.3 });
  const body = new THREE.Group(); root.add(body);

  // fuselage: a tube with a rounded nose and an upswept tail
  const rFus = monotone([-6, -3, 0, 4, 28, 33, 35.5, 36.6], [0.25, 0.9, 1.45, 1.85, 1.85, 1.6, 0.95, 0.15]);
  const yFus = monotone([-6, -2, 3, 30, 36.6], [3.1, 2.6, 2.0, 1.9, 1.75]);
  const rings = [];
  for (let k = 0; k <= 50; k++) {
    const x = -6 + 42.6 * k / 50, r = rFus(x), cy = yFus(x), ring = [];
    for (let i = 0; i < 28; i++) { const a = 2 * Math.PI * i / 28; ring.push(new THREE.Vector3(x, cy + r * Math.sin(a), r * Math.cos(a))); }
    rings.push(ring);
  }
  body.add(mesh(loft(rings, { capStart: true, capEnd: true, smoothSeam: true }), grey));
  const screen = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 2.0), glass); screen.position.set(34.6, 2.75, 0); screen.rotation.z = -0.5; body.add(screen);

  // swept wing, low on the fuselage, with dihedral
  for (const s of [1, -1]) {
    const w = liftingSurface([{ z: 0, xLE: 22.5, chord: 8.2, y: 0.9 }, { z: 6, xLE: 18.3, chord: 5.2, y: 1.6 }, { z: 19.9, xLE: 8.5, chord: 2.3, y: 3.3 }], { t: 0.11 });
    const g = mesh(w, grey); g.scale.z = s; body.add(g);
    for (const zz of [7.2, 13.4]) {
      const xLE = lerp(18.3, 8.5, (zz - 6) / 13.9), y = lerp(1.6, 3.3, (zz - 6) / 13.9);
      const pod = mesh(new THREE.CylinderGeometry(0.72, 0.62, 4.4, 20).rotateZ(Math.PI / 2), grey); pod.position.set(xLE + 1.2, y - 1.15, s * zz); body.add(pod);
      const intake = mesh(new THREE.CircleGeometry(0.62, 20).rotateY(Math.PI / 2), dark, false); intake.position.set(xLE + 3.41, y - 1.15, s * zz); body.add(intake);
      const pylon = mesh(new THREE.BoxGeometry(2.6, 0.9, 0.18), grey); pylon.position.set(xLE + 0.4, y - 0.5, s * zz); body.add(pylon);
    }
    const tail = liftingSurface([{ z: 0, xLE: 1.8, chord: 4.6, y: 3.0 }, { z: 6.7, xLE: -2.6, chord: 1.9, y: 3.4 }], { t: 0.09 });
    const tg = mesh(tail, grey); tg.scale.z = s; body.add(tg);
  }
  const fin = liftingSurface([{ z: 0, xLE: 4.5, chord: 6.6 }, { z: 7.5, xLE: -1.6, chord: 2.6 }], { t: 0.1 });
  fin.rotateX(-Math.PI / 2); const fm = mesh(fin, grey); fm.position.y = 3.6; body.add(fm);

  // flying boom: pivots in pitch and azimuth, telescopes, and steers with a pair of ruddervators
  const boom = new THREE.Group(); root.add(boom);
  const outer = mesh(new THREE.CylinderGeometry(0.26, 0.3, 1, 14).translate(0, -0.5, 0), grey); outer.scale.y = 8.5; boom.add(outer);
  const inner = mesh(new THREE.CylinderGeometry(0.13, 0.13, 1, 10).translate(0, -0.5, 0), dark); boom.add(inner);
  for (const s of [1, -1]) {
    const rv = mesh(new THREE.BoxGeometry(1.6, 0.06, 2.0), grey); rv.position.set(0.1, -6.2, s * 1.0); rv.rotation.set(s * 0.6, 0, 0); boom.add(rv);
  }
  const nozzleTip = mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.5, 8).translate(0, -0.25, 0), dark); boom.add(nozzleTip);
  const glow = glowTexture();
  const lights = [makeLight(new THREE.Color(5, 0.3, 0.25), 1.1, glow), makeLight(new THREE.Color(0.3, 4, 0.8), 1.1, glow), makeLight(new THREE.Color(6, 0.4, 0.3), 1.1, glow)];
  lights[0].position.set(8.6, 3.3, -19.85); lights[1].position.set(8.6, 3.3, 19.85); lights[2].position.set(20, 3.9, 0);
  for (const l of lights) body.add(l);

  const down = new THREE.Vector3(0, -1, 0);
  return {
    root,
    // point the boom from the pivot (origin) at a target in the tanker's frame
    setBoom(target, time) {
      const len = target.length(), dir = target.clone().divideScalar(len || 1);
      boom.quaternion.setFromUnitVectors(down, dir);
      const ext = Math.max(0, len - 8.5);
      inner.scale.y = Math.max(0.5, ext + 0.4); inner.position.y = -8.1;
      nozzleTip.position.y = -8.5 - ext;
      lights[2].material.opacity = ((time % 1.1) < 0.1) ? 1 : 0.05;
    },
  };
}

/* -------------------------------------------------------------- world */

export function createWorld(renderer, scene, aircraft) {
  const existing = new Set(scene.children);
  const env = createSkyAndLights(renderer, scene, {
    elevation: 40, azimuth: 200, turbidity: 2.2, rayleigh: 1.3, mie: 0.003, mieG: 0.86,
    envIntensity: 0.9, hemiSky: 0xc8dcf2, hemiGround: 0x34413a, hemiIntensity: 0.6, sunIntensity: 3.6, shadowSize: 30, shadowMap: 4096,
    // The shared sky darkens towards space with altitude; at 80,000 ft the sky overhead is a deep blue-black and
    // the curved Earth shows below the horizon. The fog thins so the sea still looks blue from cruise.
    fogFade: [3000, 18000], fogFloor: 0.25,
  });
  scene.fog = new THREE.FogExp2(0xa9bfd0, 0.00006);

  const ocean = createOcean(scene);
  const airport = createAirport();
  scene.add(airport.group);
  const clouds = createClouds(scene);
  const puffs = createPuffs(scene);
  const tanker = createTanker(); scene.add(tanker.root);
  const scenery = scene.children.filter((o) => !existing.has(o) && !o.isLight);
  const fog = scene.fog;
  // a fine grid keeps the stretched sea from flickering through the land (see the Concorde world)
  ocean.mesh.geometry.dispose();
  ocean.mesh.geometry = new THREE.PlaneGeometry(90000, 90000, 96, 96).rotateX(-Math.PI / 2);

  const tmp = new THREE.Vector3(), vel = new THREE.Vector3(), wheels = [new THREE.Vector3(), new THREE.Vector3()];
  const rec = new THREE.Vector3(), fwd = new THREE.Vector3(), boomT = new THREE.Vector3(), stowed = new THREE.Vector3();
  let smokeAcc = 0, cartAcc = 0, lastShift = 0;

  return {
    sunDir: env.sunDir, airport, sky: env,
    update(cg, st, dt, time) {
      env.follow(cg, 400);
      ocean.update(cg, time);
      ocean.mesh.position.y = -1.5;
      const span = Math.min(16, Math.max(1, cg.y / 1300));
      ocean.mesh.scale.set(span, 1, span);
      clouds.update(cg);
      if (st.shift !== lastShift) { puffs.clear(); lastShift = st.shift; }
      const dx = cg.x - 400, eye = cg.y + 2;
      airport.setPapi(dx < 0 ? Math.atan2(eye, -dx) : 0.2);

      // tanker: placed relative to the receptacle; its boom flies to the receptacle as the gap closes
      tanker.root.visible = !!st.tanker;
      if (st.tanker) {
        aircraft.root.updateMatrixWorld(true);
        aircraft.receptacleWorld(rec);
        fwd.set(Math.cos(st.heading), 0, -Math.sin(st.heading));
        const bob = 0.15 * Math.sin(time * 0.7) * (1 - st.tanker.contact);
        tanker.root.position.copy(rec).addScaledVector(fwd, st.tanker.f);
        tanker.root.position.y += st.tanker.u + bob;
        tanker.root.rotation.set(0, st.heading, 2.5 * Math.PI / 180);
        tanker.root.updateMatrixWorld(true);
        boomT.copy(rec); tanker.root.worldToLocal(boomT);
        stowed.set(-8.6, -4.6, 0);
        const k = smooth(32, 11, st.tanker.f) * (st.tanker.f > 0 ? 1 : 0);
        boomT.lerpVectors(stowed, boomT, Math.max(k, st.tanker.contact));
        tanker.setBoom(boomT, time);
      }

      // tyre smoke at touchdown
      if (st.ttd > 0 && st.ttd < 0.6 && dt > 0) {
        smokeAcc += 300 * dt * (1 - smooth(0.25, 0.6, st.ttd));
        aircraft.mainWheelsWorld(wheels);
        while (smokeAcc >= 1) {
          smokeAcc -= 1;
          const w = wheels[Math.random() < 0.5 ? 0 : 1];
          tmp.copy(w).setY(0.3); tmp.x += (Math.random() - 0.5) * 1.2;
          vel.set(st.v * 0.35 + (Math.random() - 0.5) * 3, 0.5 + Math.random(), (Math.random() - 0.5) * 2);
          puffs.emit(tmp, vel, 1.6 + Math.random(), 1.1 + Math.random(), [0.6, 0.6, 0.6], 0.5);
        }
      }
      // start-cart exhaust: two V8s working hard while they spin an engine
      const spin = st.cart ? Math.max(st.cartSpin[0], st.cartSpin[1]) : 0;
      if (spin > 0.05 && dt > 0) {
        cartAcc += 40 * dt * spin;
        while (cartAcc >= 1) {
          cartAcc -= 1;
          const s = Math.random() < 0.5 ? 1 : -1;
          aircraft.root.localToWorld(tmp.set(-3.9, 2.3, s * 7.6));   // the carts' exhaust stacks
          vel.set((Math.random() - 0.5) * 0.6, 1.2 + Math.random(), (Math.random() - 0.5) * 0.6);
          puffs.emit(tmp, vel, 1.6 + Math.random(), 0.5 + Math.random() * 0.4, [0.35, 0.35, 0.36], 0.35);
        }
      }
      puffs.update(dt);
    },
    resize() { puffs.material.uniforms.uScale.value = window.innerHeight; },
    setVisible(v) { for (const o of scenery) o.visible = v; scene.fog = v ? fog : null; },
  };
}
