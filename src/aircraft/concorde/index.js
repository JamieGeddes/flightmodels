import { createConcorde, NOSE_X } from './model.js';
import { buildTimeline } from './timeline.js';
import { createWorld } from './world.js';
import { createInstruments } from './instruments.js';
import { createAudio } from './audio.js';

// Blueprint reference: "Concorde v1.0.png" by Julien.scavini, CC BY-SA 3.0, via Wikimedia Commons.
// Coordinates are in the PNG's own pixels (2004 x 1297). Scale: 21.29 px per metre, from the length
// (61.66 m) in the side and top views, which also gives the 25.6 m span. The side views stand on the
// drawing's ground line, so they are anchored at the nose tip on the ground (model y = 0).
const BLUEPRINT = {
  sheet: { url: 'blueprints/concorde-three-view.png', w: 2004, h: 1297 },
  unitsPerM: 21.29,
  storageKey: 'concorde-blueprint-calibration',
  credit: 'Reference drawing: <a href="https://commons.wikimedia.org/wiki/File:Concorde_v1.0.png" target="_blank" rel="noopener">“Concorde v1.0”</a> by Julien.scavini, <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC BY-SA 3.0</a>, via Wikimedia Commons. Cropped, tinted and scaled for display.',
  views: [
    { id: 'side', label: 'Side · nose up', pose: 'up', crop: [8, 15, 1345, 292], anchor: [25, 282], model: [NOSE_X, 0], dir: [0, 0, -1], up: [0, 1, 0] },
    { id: 'sideDroop', label: 'Side · 12.5°', pose: 'land', crop: [8, 300, 1345, 627], anchor: [25, 617], model: [NOSE_X, 0], dir: [0, 0, -1], up: [0, 1, 0] },
    { id: 'top', label: 'Top', pose: 'up', crop: [8, 690, 1345, 1285], anchor: [24, 996], model: [NOSE_X, 0], dir: [0, 1, 0], up: [0, 0, 1] },
    { id: 'front', label: 'Front', pose: 'up', crop: [1415, 12, 1990, 292], anchor: [1702.5, 282], model: [0, 0], dir: [1, 0, 0], up: [0, 1, 0] },
  ],
};

export default {
  id: 'concorde',
  name: 'Concorde',
  title: 'Concorde · Supersonic airliner',
  tagline: 'How a Mach 2 airliner reshapes itself between the runway and 60,000 ft',
  loading: 'Building Concorde and its airport…',
  exposure: 0.4,
  legend: [['#5fd4e6', 'Thrust'], ['#ff6b4a', 'Thrust in reheat'], ['#7be08a', 'Lift, at the centre of pressure (ring)'], ['#ffa94d', 'Weight, at the CG (ball)']],

  create({ renderer, scene, instrumentsEl }) {
    const TL = buildTimeline();
    const aircraft = createConcorde();
    const world = createWorld(renderer, scene, aircraft);
    const instruments = createInstruments(instrumentsEl, TL);
    const audio = createAudio();

    const [b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10] = TL.bounds;
    const keys = [
      [b0, [70, 14, 72]], [b0 + 8, [38, 6, 40]], [b1 + 2, [-60, 26, 80]], [b1 + 17, [95, 14, -60]],
      [b2, [100, 7, 48]], [b2 + 14, [-85, 7, 40]], [b2 + 34, [-50, 5, -70]], [b2 + 58, [55, -9, 80]],
      [b3 + 4, [-30, 9, 75]], [b3 + 22, [24, 12, 68]], [b4 + 2, [-105, 14, 22]], [b4 + 18, [-36, 40, 50]],
      [b4 + 32, [-95, 6, -34]], [b5 + 4, [66, 12, 78]], [b5 + 20, [-18, 70, 30]], [b6 + 5, [-80, 9, -50]],
      [b6 + 32, [40, 6, 72]], [b7 + 4, [88, -14, 62]], [b7 + 38, [16, 3, 95]], [b7 + 70, [-100, 14, 34]],
      [b8, [-70, 6, 46]], [b8 + 9, [66, 7, 56]], [b9 + 4, [-50, 30, 66]], [b10 - 8, [56, 15, 50]], [b10, [72, 16, 66]],
    ];

    return {
      TL, aircraft, world, audio, instruments,
      camera: {
        keys, chase: [-110, 18, 0], minDistance: 25, maxDistance: 1200,
        far: 600000, // the horizon is some 480 km away from 60,000 ft
        clamp(p) { p.y = Math.max(1.6, p.y); },
      },
      // look at the middle of the aircraft rather than the main wheels
      cgOf: (st, out) => out.set(st.pos.x + Math.cos(st.heading) * 5 * Math.cos(st.pitch), st.alt + 5.3 + 5 * Math.sin(st.pitch), st.pos.z - Math.sin(st.heading) * 5 * Math.cos(st.pitch)),
      blueprint: {
        ...BLUEPRINT,
        pose(view) {
          const st = TL.state(0);
          const land = view.pose === 'land';
          return Object.assign(st, { pos: { x: 0, z: 0 }, alt: 0, heading: 0, pitch: 0, bank: 0, wow: 1, gear: 1, v: 0, rpm: 0, reheat: 0, reverse: 0, bucket: 21, nose: land ? 12.5 : 0, visor: land ? 0 : 1 });
        },
      },
    };
  },
};
