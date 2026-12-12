import * as THREE from 'three';

// Open ocean: a large flat plane that follows the camera, shaded with analytic wave
// normals (no vertex displacement), sky reflections from the environment map, and foam
// for the wakes and bow waves of any ships on it.
//
// ships: one entry per ship whose wake to draw, each { halfLength, halfBeam, wakeScale = 1 } in metres,
// all steaming along world +X. Pass none for open water. Their positions come each frame through update().

const WAVES = [ // [heading of travel deg, wavelength m, amplitude m]; the wind blows towards -X
  [180, 140, 0.9], [165, 85, 0.5], [200, 47, 0.28], [150, 25, 0.13], [190, 13, 0.06], [230, 7, 0.03], [175, 3.6, 0.014], [120, 1.9, 0.007],
];

export function createOcean(scene, { ships = [] } = {}) {
  const uniforms = { uTime: { value: 0 } };
  const N = ships.length;
  // per ship: x, z of the ship origin; half length; half beam
  if (N) uniforms.uShips = { value: ships.map((s) => new THREE.Vector4(0, 0, s.halfLength, s.halfBeam)) };
  const shipDecl = N ? `uniform vec4 uShips[${N}];` : '';
  const foamDecl = ships.map((s, i) => `foam = max(foam, wake(p - uShips[${i}].xy, uShips[${i}].z, uShips[${i}].w, ${(s.wakeScale ?? 1).toFixed(4)}));`).join('\n        ');
  const waveDecl = WAVES.map(([a, L, A], i) => {
    const r = a * Math.PI / 180, k = 2 * Math.PI / L, w = Math.sqrt(9.81 * k);
    return `wave(p, pw, vec2(${Math.cos(r).toFixed(4)}, ${(-Math.sin(r)).toFixed(4)}), ${k.toFixed(5)}, ${w.toFixed(5)}, ${A.toFixed(4)}, ${L.toFixed(2)}, g);`;
  }).join('\n        ');

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;
        uniform float uTime; ${shipDecl}
        float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
          return mix(mix(h12(i), h12(i+vec2(1,0)), u.x), mix(h12(i+vec2(0,1)), h12(i+vec2(1,1)), u.x), u.y); }
        float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * vn(p); p *= 2.07; a *= .5; } return s; }
        void wave(vec2 p, float pw, vec2 d, float k, float w, float A, float L, inout vec2 g){
          float fade = 1.0 - smoothstep(L * 0.12, L * 0.45, pw);
          g += fade * A * k * cos(k * dot(d, p) - w * uTime) * d;
        }
        // foam behind and alongside a ship travelling along +X; s = position in the ship frame
        float wake(vec2 s, float halfLen, float halfBeam, float scale){
          float f = 0.0, d = -halfLen - s.x;
          if (d > 0.0) {
            float w = halfBeam * 0.7 + d * 0.035;
            float centre = (1.0 - smoothstep(w * 0.45, w, abs(s.y))) * exp(-d / (1400.0 * scale));
            float arm = abs(abs(s.y) - d * 0.354);
            float kelvin = (1.0 - smoothstep(0.0, 3.0 + d * 0.012, arm)) * exp(-d / (800.0 * scale)) * 0.55;
            f = max(centre, kelvin);
          }
          float bowK = smoothstep(halfLen * 0.55, halfLen, s.x);
          float hb = halfBeam * (1.0 - bowK * 0.97) + 0.5;
          if (s.x > -halfLen && s.x < halfLen * 1.04) {
            float e = abs(s.y) - hb;
            f = max(f, (1.0 - smoothstep(0.0, 5.0 + 6.0 * bowK, e)) * step(-1.5, e) * (0.3 + 0.7 * bowK));
          }
          return f;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p = vWPos.xz;
        float pw = length(fwidth(p));
        vec2 g = vec2(0.0);
        ${waveDecl}
        float micro = clamp(1.0 - pw * 0.6, 0.0, 1.0);
        vec2 mp = p * 0.9 + vec2(-uTime * 0.6, uTime * 0.25);
        g += micro * 0.05 * vec2(fbm(mp) - fbm(mp + vec2(0.37, 0.0)), fbm(mp) - fbm(mp + vec2(0.0, 0.37)));
        vec3 wn = normalize(vec3(-g.x, 1.0, -g.y));
        float foam = 0.0;
        ${foamDecl}
        float tex = fbm(p * 0.22 + vec2(uTime * 0.15, 0.0)) * 0.6 + fbm(p * 1.1) * 0.4;
        foam = clamp(foam * 1.6 - 0.15, 0.0, 1.0) * smoothstep(0.32, 0.62, tex + foam * 0.25);
        float crest = clamp(length(g) * 2.2, 0.0, 1.0);
        vec3 deep = vec3(0.006, 0.035, 0.06), shallow = vec3(0.01, 0.085, 0.1);
        diffuseColor.rgb = mix(mix(deep, shallow, crest), vec3(0.78, 0.82, 0.84), foam);
        float oceanRough = mix(0.06, 0.32, clamp(pw * 0.05, 0.0, 1.0));`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(oceanRough, 0.9, foam);`)
      .replace('#include <normal_fragment_maps>', `normal = normalize((viewMatrix * vec4(normalize(mix(wn, vec3(0.0, 1.0, 0.0), foam * 0.7)), 0.0)).xyz);`);
  };
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(90000, 90000).rotateX(-Math.PI / 2), mat);
  ocean.receiveShadow = true;
  scene.add(ocean);
  return {
    mesh: ocean, uniforms,
    // positions: world { x, z } of each ship, in the order given to createOcean
    update(camPos, time, positions = []) {
      ocean.position.set(Math.round(camPos.x / 100) * 100, 0, Math.round(camPos.z / 100) * 100);
      uniforms.uTime.value = time;
      for (let i = 0; i < N; i++) if (positions[i]) uniforms.uShips.value[i].setX(positions[i].x).setY(positions[i].z);
    },
  };
}
