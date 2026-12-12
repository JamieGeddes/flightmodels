import * as THREE from 'three';
import { clamp01, smooth } from '../../core/math.js';
import { createOsprey } from './model.js';
import { buildTimeline } from './timeline.js';
import { createWorld } from './world.js';
import { createInstruments } from './instruments.js';
import { createAudio } from './audio.js';

// Blueprint reference: "Bell Boeing MV-22 Osprey line drawing" by Jetijones, CC BY 3.0, via Wikimedia Commons.
// Coordinates are in the SVG's own units (762 x 854), measured from the file. Drawing units per metre:
// rotor diameter (11.6 m) in the side view and width across rotors (25.8 m) in the top view both give ~15.9-16.0.
const NOSE_X = 8.92; // model nose tip
// The drawing omits extended gear; its ground line is taken as the model's 0.2 m belly line.
const GROUND = 0.2;

const BLUEPRINT = {
  sheet: { url: '/blueprints/mv22-line-drawing.svg', w: 762, h: 854 },
  unitsPerM: 15.95,
  storageKey: 'osprey-blueprint-calibration',
  credit: 'Reference drawing: <a href="https://commons.wikimedia.org/wiki/File:Bell_Boeing_MV-22_Osprey_line_drawing.svg" target="_blank" rel="noopener">“Bell Boeing MV-22 Osprey line drawing”</a> by Jetijones, <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>, via Wikimedia Commons. Cropped, tinted and scaled for display.',
  views: [
    { id: 'sideVtol', label: 'Side · VTOL', pose: 90, crop: [420, 55, 704, 176], anchor: [426.75, 169], model: [NOSE_X, GROUND], dir: [0, 0, -1], up: [0, 1, 0] },
    { id: 'sideApl', label: 'Side · airplane', pose: 0, crop: [30, 4, 316, 197], anchor: [308, 169], model: [NOSE_X, GROUND], dir: [0, 0, 1], up: [0, 1, 0] },
    { id: 'frontVtol', label: 'Front · VTOL', pose: 90, crop: [382, 263, 762, 383], anchor: [565.6, 377], model: [0, GROUND], dir: [1, 0, 0], up: [0, 1, 0] },
    { id: 'frontApl', label: 'Front · airplane', pose: 0, crop: [0, 229, 380, 401], anchor: [205.5, 377], model: [0, GROUND], dir: [1, 0, 0], up: [0, 1, 0] },
    { id: 'topVtol', label: 'Top · VTOL', pose: 90, crop: [455, 428, 742, 845], anchor: [461, 637.5], model: [NOSE_X, 0], dir: [0, 1, 0], up: [0, 0, 1] },
    { id: 'topApl', label: 'Top · airplane', pose: 0, crop: [52, 430, 340, 854], anchor: [332.75, 642.6], model: [NOSE_X, 0], dir: [0, 1, 0], up: [0, 0, -1] },
  ],
};

export default {
  id: 'osprey',
  name: 'V-22 Osprey',
  title: 'V-22 Osprey · Tiltrotor flight modes',
  tagline: 'How a tiltrotor takes off like a helicopter and cruises like an aeroplane',
  loading: 'Building the Osprey…',
  legend: [['#5fd4e6', 'Rotor thrust'], ['#7be08a', 'Wing lift'], ['#ffa94d', 'Weight']],
  action: {
    label: 'Stow wing', key: 's', duration: 10,
    title: 'S: available when parked with rotors stopped',
  },

  create({ renderer, scene, instrumentsEl }) {
    const TL = buildTimeline();
    const END = TL.bounds[7];
    this.action.available = (st, S) => !S.playing && st.rotor < 0.001 && st.alt < 0.01 && (S.t < 4 || S.t > END - 3);
    const aircraft = createOsprey();
    const world = createWorld(renderer, scene);
    const instruments = createInstruments(instrumentsEl, TL);
    const audio = createAudio();

    const [, , , C0, C1, R0, R1, E, TOTAL] = TL.bounds;
    const keys = [
      [0, [16, 3.5, -15]], [3.6, [-14, 4, -15]], [7.5, [-5, 5, 22]], [10, [12, 2, 24]], [16, [10, -16, 32]],
      [C0 + 2.5, [0, -2, 32]], [C0 + 10, [-8, 2, 30]], [C1, [-32, 8, 10]], [C1 + 7, [-24, 5, -10]], [C1 + 14, [24, 2, -20]],
      [R0 - 1, [10, 4, -28]], [R0 + 5, [-2, 2, -30]], [R0 + 12, [-14, 1, -26]], [R1, [16, -12, 24]], [E - 1, [18, 2.5, 18]],
      [E + 4, [-10, 4, 20]], [TOTAL, [-20, 5, 12]],
    ];

    const hubs = [new THREE.Vector3(), new THREE.Vector3()];
    return {
      TL, aircraft, world, audio, instruments,
      camera: { keys, chase: [-30, 7, 3] },
      cgOf: (st, out) => out.set(st.pos.x, st.alt + 2.4, st.pos.z),
      afterUpdate(st, simDt) {
        // rotor-wash dust
        aircraft.root.updateMatrixWorld(true);
        aircraft.hubPositions(hubs);
        const hubH = Math.min(hubs[0].y, hubs[1].y);
        const vert = clamp01(Math.sin(st.nacelle * Math.PI / 180));
        const intensity = st.rotor ** 2 * vert * (1 - smooth(8, 36, hubH)) * (0.45 + 0.55 * (1 - st.wow));
        world.dust.update(simDt, hubs, intensity);
      },
      blueprint: {
        ...BLUEPRINT,
        pose(view) {
          const st = TL.state(0), n = view.pose;
          return Object.assign(st, { pos: new THREE.Vector3(), alt: 0, heading: 0, pitch: 0, bank: 0, wow: 1, nacelle: n, rotor: 0, nr: 100, gear: 1, ramp: 0, flap: 65 * THREE.MathUtils.smoothstep(n, 55, 85), v: 0 });
        },
      },
    };
  },
};
