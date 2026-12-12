import * as THREE from 'three';
import { rng, smooth } from '../../core/math.js';
import { canvasTex } from '../../core/geometry.js';
import { createSkyAndLights } from '../../core/environment.js';
import { createOcean } from '../../core/ocean.js';
import { createPuffs } from '../../core/puffs.js';
import { createCarrier, DECK, HULL, ESCORT, insideDeck, rampHeight, onRamp } from '../../core/carrier.js';
import { SHIP_SPEED, WOD } from './timeline.js';

const AIR_DRIFT = SHIP_SPEED - WOD; // the air moves along world X at this speed (a 10 kt natural wind)

function buildClouds(scene) {
  const tex = canvasTex(256, (g, S) => {
    for (let i = 0; i < 18; i++) {
      const x = S * (0.22 + Math.random() * 0.56), y = S * (0.35 + Math.random() * 0.3), r = S * (0.1 + Math.random() * 0.16);
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, S, S);
    }
  });
  const rand = rng(47);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: true, opacity: 0.92 });
  const group = new THREE.Group(); scene.add(group);
  for (let c = 0; c < 80; c++) {
    const cx = -14000 + rand() * 34000, cz = -16000 + rand() * 26000, cy = 800 + rand() * 600;
    if (cz > -5500 && cz < 2500 && cx > -9000 && cx < 7000) continue; // keep the circuit's patch of sky clear
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(mat), w = 320 + rand() * 380;
      s.scale.set(w, w * 0.5, 1);
      s.position.set(cx + (rand() - 0.5) * 520, cy + (rand() - 0.5) * 80, cz + (rand() - 0.5) * 360);
      group.add(s);
    }
  }
  return group;
}

// Height of the surface (deck, ramp or sea) at a world point, given the ship's position.
export function surfaceAt(x, z, shipX) {
  const xs = x - shipX;
  if (onRamp(xs, z)) return DECK + rampHeight(xs);
  return insideDeck(xs, z) ? DECK : 0;
}

export function createWorld(renderer, scene, aircraft) {
  const existing = new Set(scene.children);
  const env = createSkyAndLights(renderer, scene, {
    elevation: 30, azimuth: 150, turbidity: 3.0, rayleigh: 1.5, mie: 0.004, mieG: 0.86,
    envIntensity: 0.75, hemiSky: 0xc8dcf2, hemiGround: 0x1f3442, hemiIntensity: 0.5, sunIntensity: 3.4, shadowSize: 30, shadowMap: 4096, groundRadius: 45000,
  });
  scene.fog = new THREE.FogExp2(0xa9bfd0, 0.00005);

  const ocean = createOcean(scene, { ships: [HULL, { ...ESCORT, wakeScale: 0.6 }] });
  const carrier = createCarrier({ skiJump: true });
  scene.add(carrier.root);
  buildClouds(scene);
  const puffs = createPuffs(scene, { N: 2400, drift: AIR_DRIFT });
  const scenery = scene.children.filter((o) => !existing.has(o) && !o.isLight);
  const fog = scene.fog;

  const tmp = new THREE.Vector3(), vel = new THREE.Vector3(), wheels = [new THREE.Vector3(), new THREE.Vector3()];
  const ex = { fan: new THREE.Vector3(), nozzle: new THREE.Vector3() };
  let sprayAcc = 0, smokeAcc = 0;

  return {
    sunDir: env.sunDir, carrier, sky: env,
    update(cg, st, dt, time) {
      env.follow(cg, 400);
      ocean.update(cg, time, [{ x: st.shipX, z: 0 }, { x: st.shipX + ESCORT.x, z: ESCORT.z }]);
      carrier.update({ x: st.shipX }, time);

      // jet blast on the surface below: grey haze on the deck, white spray on the sea
      if (dt > 0 && st.fanT + st.nozT * Math.sin(st.nozzle * Math.PI / 180) > 4000) {
        aircraft.root.updateMatrixWorld(true);
        aircraft.exhaustsWorld(ex);
        const ground = surfaceAt(ex.fan.x, ex.fan.z, st.shipX);
        const hgt = ex.fan.y - ground;
        const strength = (1 - smooth(6, 40, hgt)) * Math.min(1, (st.fanT + st.nozT) / 30000);
        sprayAcc += strength * 420 * dt;
        const sea = ground < 1;
        while (sprayAcc >= 1) {
          sprayAcc -= 1;
          const src = Math.random() < 0.55 ? ex.fan : ex.nozzle;
          const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 5;
          tmp.set(src.x + Math.cos(a) * r, ground + 0.4, src.z + Math.sin(a) * r);
          const out = 10 + Math.random() * 14;
          vel.set(SHIP_SPEED * (sea ? 0 : 1) + Math.cos(a) * out, 0.6 + Math.random() * (sea ? 4 : 1.5), Math.sin(a) * out);
          puffs.emit(tmp, vel, 1.6 + Math.random() * 1.8, 1.4 + Math.random() * 2.2, sea ? [0.9, 0.93, 0.95] : [0.62, 0.62, 0.6], sea ? 0.32 : 0.18);
        }
      }
      // a puff of tyre smoke at touchdown
      if (st.ttd > 0 && st.ttd < 0.4 && dt > 0) {
        smokeAcc += 140 * dt;
        aircraft.mainWheelsWorld(wheels);
        while (smokeAcc >= 1) {
          smokeAcc -= 1;
          tmp.copy(wheels[Math.random() < 0.5 ? 0 : 1]).setY(DECK + 0.3);
          vel.set(SHIP_SPEED + (Math.random() - 0.5) * 2, 0.4 + Math.random(), (Math.random() - 0.5) * 2);
          puffs.emit(tmp, vel, 1.2 + Math.random(), 0.8 + Math.random(), [0.55, 0.55, 0.55], 0.35);
        }
      }
      puffs.update(dt);
    },
    resize() { puffs.material.uniforms.uScale.value = window.innerHeight; },
    setVisible(v) { for (const o of scenery) o.visible = v; scene.fog = v ? fog : null; },
  };
}
