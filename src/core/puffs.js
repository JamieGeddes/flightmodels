import * as THREE from 'three';
import { canvasTex } from './geometry.js';

function puffTexture() {
  return canvasTex(64, (g, S) => {
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.4)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
  });
}

// Soft particles (steam, smoke, spray) in world space. They slow to the air's own motion,
// drift metres per second along world X (for example the natural wind over a moving ship), and rise gently.
export function createPuffs(scene, { N = 1600, drift = 0 } = {}) {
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
    material: mat, points: pts,
    emit(p, v, lifeS, sz, c, a = 0.45) {
      const i = cursor; cursor = (cursor + 1) % N;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      vel[i * 3] = v.x; vel[i * 3 + 1] = v.y; vel[i * 3 + 2] = v.z;
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      life[i] = 0; maxLife[i] = lifeS; base[i] = sz; peak[i] = a;
    },
    update(dt) {
      if (dt <= 0) return;
      const drag = Math.exp(-1.4 * dt);
      for (let i = 0; i < N; i++) {
        if (life[i] >= maxLife[i]) { alpha[i] = 0; continue; }
        life[i] += dt;
        vel[i * 3] = drift + (vel[i * 3] - drift) * drag; vel[i * 3 + 2] *= drag; vel[i * 3 + 1] += (0.8 - vel[i * 3 + 1]) * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const u = life[i] / maxLife[i];
        alpha[i] = Math.sin(Math.PI * Math.min(1, u)) * peak[i];
        size[i] = base[i] * (1 + u * 2.4);
      }
      geo.attributes.position.needsUpdate = geo.attributes.aAlpha.needsUpdate = geo.attributes.aSize.needsUpdate = geo.attributes.aColor.needsUpdate = true;
    },
  };
}
