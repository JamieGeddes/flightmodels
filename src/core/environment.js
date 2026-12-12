import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { DEG } from './math.js';

// Physical sky dome, matching environment map for reflections, hemisphere fill and a shadow-casting sun.
export function createSkyAndLights(renderer, scene, o = {}) {
  const {
    elevation = 30, azimuth = 135, turbidity = 3.5, rayleigh = 1.1, mie = 0.004, mieG = 0.85,
    envIntensity = 0.6, hemiSky = 0xc4dcff, hemiGround = 0x56603e, hemiIntensity = 0.55,
    sunColor = 0xfff0dc, sunIntensity = 3.3, shadowSize = 17, shadowMap = 2048,
  } = o;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, (90 - elevation) * DEG, azimuth * DEG);
  const makeSky = (scale) => {
    const s = new Sky(); s.scale.setScalar(scale);
    const u = s.material.uniforms;
    u.turbidity.value = turbidity; u.rayleigh.value = rayleigh; u.mieCoefficient.value = mie; u.mieDirectionalG.value = mieG;
    u.sunPosition.value.copy(sunDir);
    return s;
  };
  const sky = makeSky(40000);
  scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(makeSky(1000));
  scene.environment = pmrem.fromScene(envScene, 0, 0.1, 3000).texture;
  scene.environmentIntensity = envIntensity;

  const hemi = new THREE.HemisphereLight(hemiSky, hemiGround, hemiIntensity); scene.add(hemi);
  const sun = new THREE.DirectionalLight(sunColor, sunIntensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowMap, shadowMap);
  Object.assign(sun.shadow.camera, { left: -shadowSize, right: shadowSize, top: shadowSize, bottom: -shadowSize, near: 1, far: 600 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  return {
    sky, sun, hemi, sunDir,
    follow(cg, dist = 300) {
      sun.target.position.copy(cg);
      sun.position.copy(cg).addScaledVector(sunDir, dist);
    },
  };
}
