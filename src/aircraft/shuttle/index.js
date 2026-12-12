import { createShuttle, NOSE_X, CG } from './model.js';
import { buildTimeline } from './timeline.js';
import { createWorld } from './world.js';
import { createInstruments } from './instruments.js';
import { createAudio } from './audio.js';

// Blueprint reference: "STS orbiter 4-view diagram (EG-0076-07)", NASA Dryden Flight Research Center,
// public domain, via Wikimedia Commons. Coordinates are in the PNG's own pixels (3000 x 2100). Scale: 45.7 px
// per metre, from the length (37.24 m) in the top and side views. The front and rear views are drawn to a
// different, inconsistent scale, so only the top and side views are used. The side view is anchored at the
// nose tip's station on the drawing's ground line.
const BLUEPRINT = {
  sheet: { url: 'blueprints/shuttle-four-view.png', w: 3000, h: 2100 },
  unitsPerM: 45.7,
  storageKey: 'shuttle-blueprint-calibration',
  credit: 'Reference drawing: <a href="https://commons.wikimedia.org/wiki/File:STS_orbiter_4-view_diagram_(EG-0076-07).png" target="_blank" rel="noopener">“STS orbiter 4-view diagram (EG-0076-07)”</a>, NASA Dryden Flight Research Center, public domain, via Wikimedia Commons. Cropped, tinted and scaled for display.',
  views: [
    { id: 'top', label: 'Top', crop: [1150, 110, 2900, 1245], anchor: [2879, 676.5], model: [NOSE_X, 0], dir: [0, 1, 0], up: [0, 0, -1] },
    { id: 'side', label: 'Side', crop: [1190, 1150, 2935, 1975], anchor: [1211, 1955], model: [NOSE_X, 0], dir: [0, 0, -1], up: [0, 1, 0] },
  ],
};

// A static pose: on the ground, gear down, everything stowed.
function parkedState() {
  return {
    t: 0, tau: 0, phase: 0, phaseU: 0, pos: { x: 0, z: 0 }, alt: 0, heading: 0, pitch: 0, gamma: 0, bank: 0,
    v: 0, airspeed: 0, mach: 0, eas: 0, q: 0, alpha: 0, load: 1, nLift: 0, nDrag: 0, wow: 1, gear: 1, speedbrake: 0,
    bodyFlap: 0, elevon: 0, chute: 0, chuteGone: 0, chuteSepX: 0, rcs: { roll: 0, pitch: 0, yaw: 0 }, rcsFire: 0,
    control: 'GROUND', heat: 0, tempK: 300, plasma: 0, blackout: 0, ttd: -1, s: -1, range: 0, tminus: 0, boom: -1,
  };
}

export default {
  id: 'shuttle',
  name: 'Space Shuttle',
  title: 'Space Shuttle · Re-entry and landing',
  tagline: 'How an unpowered orbiter sheds the energy of orbit, from Mach 25 to wheels stop',
  loading: 'Building the orbiter and its runway…',
  logDepth: true,
  legend: [['#7be08a', 'Lift'], ['#ff7b6b', 'Drag'], ['#ffa94d', 'Weight'], ['#5fd4e6', 'Lift holding it up'], ['#b48cff', 'Lift turning it']],

  create({ renderer, scene, instrumentsEl }) {
    const TL = buildTimeline();
    const aircraft = createShuttle();
    const world = createWorld(renderer, scene, aircraft);
    const instruments = createInstruments(instrumentsEl, TL);
    const audio = createAudio();

    // cinematic camera keys: [demo time, [forward, up, right] from the CG in the heading frame]
    const [b0, b1, b2, b3, b4, b5, b6, b7] = TL.bounds;
    const td = b6, at = (tau) => TL.demOf(tau);
    const { T_GEAR, T_PREFLARE, T_STOP } = TL.times;
    const keys = [
      [b0, [70, 14, 46]], [b0 + 6, [30, -22, 62]], [b1, [-30, -34, 58]], [b1 + 8, [36, -40, -30]], [b2, [-70, -6, 44]],
      [b2 + 14, [-60, 34, -40]], [b2 + 30, [18, -36, 66]], [b2 + 46, [-84, 12, -10]], [b3, [-60, 18, 50]], [b3 + 14, [44, -6, 70]],
      [b4, [-70, 30, -40]], [b4 + 20, [-36, 60, 30]], [b4 + 36, [60, 10, -60]], [b5, [-80, 16, 24]], [at(T_PREFLARE) - 4, [70, -8, 46]],
      [at(T_GEAR) - 2, [26, -3, 34]], [td - 1, [-30, 1, 44]], [td + 5, [10, 5, 70]], [td + 10, [70, 16, 62]], [td + 17, [78, 20, 52]], [td + 28, [-110, 22, 30]], [at(T_STOP), [60, 14, 54]], [b7, [72, 26, 40]],
    ];

    return {
      TL, aircraft, world, audio, instruments,
      camera: {
        keys, chase: [-90, 24, 0], minDistance: 25, maxDistance: 900, near: 0.5, far: 600000,
        clamp(p) { p.y = Math.max(1.5, p.y); },
      },
      cgOf: (st, out) => out.set(st.pos.x + CG.x * Math.cos(st.heading), st.alt + CG.y, st.pos.z - CG.x * Math.sin(st.heading)),
      blueprint: { ...BLUEPRINT, pose: () => parkedState() },
    };
  },
};
