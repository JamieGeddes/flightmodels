import * as THREE from 'three';
import { createSS2, NOSE_X } from './model.js';
import { createWK2 } from './wk2.js';
import { buildTimeline } from './timeline.js';
import { createWorld } from './world.js';
import { createInstruments } from './instruments.js';
import { createAudio } from './audio.js';

// Blueprint reference: "SS2 Orthos" three-view by Iac74205, CC BY-SA 3.0, via Wikimedia Commons.
// Coordinates are in the SVG's own units (792 x 612). The drawing's views are not quite to one scale:
// 40.9 units per metre in the top view (18.3 m from the nose to the boom tips), 37.6 in the side view
// (2.28 m cabin depth) and 39.5 in the front view (2.28 m cabin circle).
const BLUEPRINT = {
  sheet: { url: 'blueprints/ss2-three-view.svg', w: 792, h: 612 },
  unitsPerM: 40.9,
  storageKey: 'ss2-blueprint-calibration',
  credit: 'Reference drawing: <a href="https://commons.wikimedia.org/wiki/File:SS2_Orthos.svg" target="_blank" rel="noopener">“SS2 Orthos”</a> three-view by Iac74205, <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC BY-SA 3.0</a>, via Wikimedia Commons, with its hidden raster layer removed. Cropped, tinted and scaled for display.',
  views: [
    { id: 'top', label: 'Top', crop: [28, 30, 790, 506], anchor: [781.8, 267.7], model: [NOSE_X, 0], dir: [0, 1, 0], up: [0, 0, -1] },
    { id: 'side', label: 'Side', crop: [24, 426, 796, 592], anchor: [789, 552], model: [NOSE_X, 1.73], dir: [0, 0, 1], up: [0, 1, 0], unitsPerM: 37.6 },
    { id: 'front', label: 'Front', crop: [312, 14, 792, 186], anchor: [552.07, 133.9], model: [0, 1.94], dir: [1, 0, 0], up: [0, 1, 0], unitsPerM: 39.5 },
  ],
};

// A static pose: on its wheels and skid at the origin, feather down, no carrier.
function parkedState() {
  return {
    t: 0, tau: 0, phase: 0, phaseU: 0, pos: { x: 0, z: 0 }, x: 0, z: 0, alt: 0, altMSL: 0, heading: 0, pitch: 0, bank: 0, gamma: 0,
    v: 0, a: 0, airspeed: 0, mach: 0, load: 1, q: 0, thrust: 0, drag: 0, lift: 0, mass: 7000, motor: 0, feather: 0, lock: 0,
    mated: 0, gear: 1, wow: 1, ttd: -1, tff: 0, vs: 0, wk: { visible: 0 },
  };
}

export default {
  id: 'ss2',
  name: 'SpaceShipTwo',
  title: 'SpaceShipTwo · Feathered re-entry',
  tagline: 'How a spaceplane folds its tail up to fall back from space like a shuttlecock, then glides home',
  loading: 'Building SpaceShipTwo, its carrier and the spaceport…',
  exposure: 0.4,
  logDepth: true,
  legend: [['#5fd4e6', 'Rocket thrust'], ['#7be08a', 'Lift'], ['#ff6b6b', 'Drag'], ['#ffa94d', 'Weight'], ['#b48cff', 'Carrier pylon'], ['#9fc3ff', 'Oncoming air']],

  create({ renderer, scene, instrumentsEl }) {
    const TL = buildTimeline();
    const ss2 = createSS2();
    const wk2 = createWK2();
    const root = new THREE.Group(); root.add(ss2.root, wk2.root);
    const aircraft = {
      root, forces: ss2.forces, ss2, wk2,
      update(st, dt, time, o = {}) {
        ss2.update(st, dt, time, o);
        wk2.update(st.wk, time, { labels: o.labels, mated: st.mated });
      },
    };
    const world = createWorld(renderer, scene, aircraft);
    const instruments = createInstruments(instrumentsEl, TL);
    const audio = createAudio();

    const [b0, b1, b2, b3, b4, b5, b6, b7, b8] = TL.bounds;
    const keys = [
      [b0, [34, 9, 38]], [b0 + 7, [-36, 10, 32]], [b0 + 26, [26, 4, 30]], [b0 + 38, [-12, 4, 34]], [b1 - 4, [-46, 14, -26]],
      [b1 + 2, [-30, 22, 50]], [b1 + 14, [12, 26, -52]], [b2 - 2, [-16, -6, 12]],
      [b2 + 8, [-12, -4, 18]], [b2 + 12, [-28, 6, 14]], [b2 + 22, [-20, -10, 20]], [b2 + 40, [-12, -24, 12]], [b2 + 62, [-8, -18, 20]],
      [b3 + 6, [-4, 6, 40]], [b3 + 18, [-10, 10, 36]],
      [b4 + 4, [-18, 3, 16]], [b4 + 22, [10, 1.5, -24]], [b4 + 36, [18, 4, 22]],
      [b5 + 8, [6, -6, 34]], [b5 + 28, [0, 2, 38]], [b5 + 48, [-16, 8, 30]], [b5 + 62, [12, 3, 32]],
      [b6 + 8, [0, 3, 26]], [b6 + 30, [-26, 6, 10]], [b6 + 52, [10, 10, -28]],
      [b7 + 4, [-30, 10, 18]], [b7 + 34, [-22, 5, -14]], [b8 - 30, [16, 3, 24]], [b8 - 18, [-14, 3, 18]], [b8 - 6, [8, 5, 26]], [b8, [22, 7, 26]],
    ];

    return {
      TL, aircraft, world, audio, instruments,
      camera: {
        keys, chase: [-30, 7, 0], minDistance: 6, maxDistance: 700, near: 0.5, far: 400000,
        clamp(p) { p.y = Math.max(1.4, p.y); },
      },
      cgOf: (st, out) => ss2.cgWorld(out),
      blueprint: { ...BLUEPRINT, pose: () => parkedState() },
    };
  },
};
