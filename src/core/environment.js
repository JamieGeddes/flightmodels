import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { DEG, clamp01, smooth } from './math.js';

export const EARTH_RADIUS = 6371000;

// Additions to three's Preetham sky for flight from the ground to space. With uEarth and uSpace at 0
// the output is exactly the stock sky.
//   uEarth  0..1  shade the Earth below the true (dipped) horizon, hazing into the sky at the limb
//   uSpace  0..1  fade the sky to black above a thin bright limb, with stars
//   uDip    angle in radians of the true horizon below horizontal, acos(R / (R + h))
//   uLimb   angular width in radians of the bright atmosphere band at the limb
//   uEarthColor the Earth seen from high up, already hazed by the air in between
//   uHaze   the fog's own colour; the Earth turns from it to uEarthColor with uEarth, just as the fog does
const SKY_PARS = /* glsl */`
  uniform float uEarth, uSpace, uDip, uLimb;
  uniform vec3 uEarthColor, uHaze;
  float starHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  vec3 starField(vec3 d) {
    vec3 s = vec3(0.0);
    for (int l = 0; l < 2; l++) {
      float scale = l == 0 ? 180.0 : 420.0;
      vec3 p = d * scale, i = floor(p), f = fract(p);
      if (starHash(i + float(l) * 17.0) > 0.93) {
        vec3 c = vec3(starHash(i + 1.7), starHash(i + 4.3), starHash(i + 8.9)) * 0.6 + 0.2;
        float b = pow(starHash(i + 2.9), 6.0) * 0.9 + 0.04;
        vec3 tint = mix(vec3(1.0, 0.86, 0.72), vec3(0.75, 0.85, 1.0), starHash(i + 6.1));
        s += tint * b * smoothstep(0.11, 0.0, length(f - c));
      }
    }
    return s;
  }
`;

const SKY_MAIN = /* glsl */`
  if (uEarth > 0.0 || uSpace > 0.0) {
    float above = asin(clamp(direction.y, -1.0, 1.0)) + uDip; // angle above the true horizon
    float aa = max(fwidth(above), 1e-5);
    vec3 base = texColor - sundiscColor;
    // space: black above the bright limb band, with stars away from the sun's glare
    float limb = exp(-max(above, 0.0) / uLimb);
    vec3 stars = starField(direction) * uSpace * uSpace * smoothstep(0.02, 0.1, 1.0 - cosTheta) * 1.5;
    vec3 sky = mix(base, stars, uSpace * (1.0 - limb));
    // the Earth: the fog's colour turning to the Earth's (as the fog does), hazing into the horizon at the limb
    vec3 surface = mix(uHaze, uEarthColor, uEarth);
    vec3 earth = mix(surface, base, exp(min(above, 0.0) / (uLimb * 0.8)));
    float below = smoothstep(0.0, 0.15, uEarth) * (1.0 - smoothstep(-aa, aa, above));
    texColor = mix(sky, earth, below) + sundiscColor * (1.0 - below);
  }
`;

function patchSky(sky) {
  const m = sky.material;
  Object.assign(m.uniforms, {
    uEarth: { value: 0 }, uSpace: { value: 0 }, uDip: { value: 0 }, uLimb: { value: 0.05 },
    uEarthColor: { value: new THREE.Color() }, uHaze: { value: new THREE.Color(0xa9bfd0) },
  });
  const fs = m.fragmentShader
    .replace('void main() {', `${SKY_PARS}\n\t\tvoid main() {`)
    // optical depth measured from the true horizon, so the sky brightens down to it rather than to horizontal
    .replace('float zenithAngle = acos( max( 0.0, direction.y ) );',
      'float zenithAngle = acos( max( 0.0, uDip > 0.0 ? sin( asin( clamp( direction.y, -1.0, 1.0 ) ) + uDip ) : direction.y ) );')
    .replace('gl_FragColor = vec4( texColor, 1.0 );', `${SKY_MAIN}\n\t\t\tgl_FragColor = vec4( texColor, 1.0 );`);
  if (!fs.includes('uniform vec3 uEarthColor') || !fs.includes('float below') || !fs.includes('uDip > 0.0 ?')) throw new Error('environment: three.js Sky shader has changed; update patchSky');
  m.fragmentShader = fs;
  return sky;
}

/*
 * Physical sky dome, matching environment map for reflections, hemisphere fill and a shadow-casting sun.
 *
 * update(camera), called every frame by app.js for world.sky, keeps the dome centred on the camera
 * and adapts it to the camera's altitude. Below the lowest altitude range it changes nothing.
 * Each range is [start, end] in metres above sea level:
 *   fogFade     scene fog thins to fogFloor of its density and turns the Earth's colour (null: leave the fog alone)
 *               With groundRadius (how far the world's flat ground reaches from the camera, in metres) the fog
 *               stays thick enough to haze the ground's edge into the curved Earth drawn by the sky.
 *   cloudFade   the sky shader's own clouds fade out (it draws them as if above the camera)
 *   earthFade   the curved Earth appears below the true horizon
 *   spaceFade   the sky fades to black above a thin atmosphere band at the limb, and stars appear
 * earthColor is the Earth's surface colour from high up; earthGain scales it, along with the sun's elevation;
 * earthHaze is the share of the fog's own colour (the air between) mixed into it.
 * The environment intensity and hemisphere sky colour dim with spaceFade: a world that sets them itself
 * should stay below spaceFade[0] or keep its own values in step.
 */
export function createSkyAndLights(renderer, scene, o = {}) {
  const {
    elevation = 30, azimuth = 135, turbidity = 3.5, rayleigh = 1.1, mie = 0.004, mieG = 0.85,
    envIntensity = 0.6, hemiSky = 0xc4dcff, hemiGround = 0x56603e, hemiIntensity = 0.55,
    sunColor = 0xfff0dc, sunIntensity = 3.3, shadowSize = 17, shadowMap = 2048,
    fogFade = [8000, 40000], fogFloor = 0.04, groundRadius = null, cloudFade = [8000, 12000],
    earthFade = [8000, 25000], spaceFade = [15000, 90000],
    earthColor = 0x2a5f8f, earthGain = 1.6, earthHaze = 0.25,
  } = o;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, (90 - elevation) * DEG, azimuth * DEG);
  const makeSky = (scale) => {
    const s = patchSky(new Sky()); s.scale.setScalar(scale);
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

  /* ------------------------------------------------------ high altitude */

  const u = sky.material.uniforms;
  const cloud0 = u.cloudCoverage.value, hemiSky0 = hemi.color.clone();
  const earthLit = new THREE.Color(earthColor).multiplyScalar(earthGain * (0.15 + 0.85 * Math.max(sunDir.y, 0)));
  const setEarthColor = (haze) => u.uEarthColor.value.copy(earthLit).lerp(haze, earthHaze);
  setEarthColor(new THREE.Color(0xa9bfd0));
  const fogBase = new WeakMap(); // fog -> its density, far and colour as the world set them
  const lowest = Math.min(fogFade ? fogFade[0] : Infinity, cloudFade[0], earthFade[0], spaceFade[0]);
  let wasHigh = false;

  function setAltitude(h) {
    const high = h > lowest;
    if (!high && !wasHigh) return; // leave everything exactly as the world set it
    wasHigh = high;
    // the sky darkens quickly at first: it is already deep blue at 30 km and black by about 90 km
    const H = Math.max(h, 0), space = 1 - (1 - clamp01((h - spaceFade[0]) / (spaceFade[1] - spaceFade[0]))) ** 3;
    u.uDip.value = Math.acos(EARTH_RADIUS / (EARTH_RADIUS + H));
    // the atmosphere's visible depth (~25 km) seen from the distance of the horizon
    u.uLimb.value = Math.min(0.15, Math.atan2(25000, Math.sqrt(2 * EARTH_RADIUS * H + H * H) + 1));
    u.uEarth.value = smooth(earthFade[0], earthFade[1], h);
    u.uSpace.value = space;
    u.cloudCoverage.value = cloud0 * (1 - smooth(cloudFade[0], cloudFade[1], h));
    // thinner air above: less scattering and haze, so a deeper blue
    const thin = smooth(earthFade[0], spaceFade[1], h);
    u.rayleigh.value = rayleigh * (1 - 0.6 * thin);
    u.turbidity.value = turbidity + (1.2 - turbidity) * thin;
    // less sky light to fill and reflect as the sky turns black; the sun itself is unchanged
    scene.environmentIntensity = envIntensity * (1 - 0.8 * space);
    hemi.color.copy(hemiSky0).multiplyScalar(1 - 0.85 * space);

    const fog = scene.fog;
    if (fog && fogFade) {
      if (!fogBase.has(fog)) fogBase.set(fog, { density: fog.density, far: fog.far, color: fog.color.clone() });
      const b = fogBase.get(fog), mult = 1 - (1 - fogFloor) * smooth(fogFade[0], fogFade[1], h);
      if (fog.isFogExp2) {
        let density = b.density * mult;
        if (groundRadius) { // ~95% fog at the flat ground's edge, blended in above the start of fogFade
          const edge = 1.75 / Math.hypot(H, groundRadius);
          density += Math.max(0, edge - density) * smooth(fogFade[0], fogFade[0] + 5000, h);
        }
        fog.density = density;
      } else fog.far = b.far / mult;
      // aloft the fog takes the colour of the hazy Earth seen from above, so the ground melts into it
      setEarthColor(b.color);
      u.uHaze.value.copy(b.color);
      fog.color.copy(b.color).lerp(u.uEarthColor.value, u.uEarth.value);
    }
  }

  return {
    sky, sun, hemi, sunDir, setAltitude,
    follow(cg, dist = 300) {
      sun.target.position.copy(cg);
      sun.position.copy(cg).addScaledVector(sunDir, dist);
    },
    // keep the dome on the camera and match its altitude
    update(camera) {
      sky.position.copy(camera.position);
      setAltitude(camera.position.y);
    },
  };
}
