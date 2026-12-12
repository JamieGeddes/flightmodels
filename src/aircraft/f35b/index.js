import { DEG } from '../../core/math.js';
import { createF35B, NOSE_X, BELLY } from './model.js';
import { buildTimeline } from './timeline.js';
import { createWorld, surfaceAt } from './world.js';
import { DECK } from '../../core/carrier.js';
import { createInstruments } from './instruments.js';
import { createAudio } from './audio.js';

// Blueprint reference: the JSF Program Office's side, top and front views of the F-35B, public domain
// (US Department of Defense, via Wikimedia Commons), one 3000 x 2400 render per view. All three are drawn
// at 178.6 px per metre, from the length (15.6 m) in the side and top views and the span (10.7 m) in the
// top and front views. The renders have no gear: the side view is anchored at the nose tip, and the
// front view at the belly line, BELLY above the ground in the model.
const SHEET = (v) => ({ url: `blueprints/f35b-${v}.jpg`, w: 3000, h: 2400, k: 1 });
const NOSE_Y = 0.87 + BELLY;
const BLUEPRINT = {
  sheet: SHEET('side'),
  unitsPerM: 178.6,
  storageKey: 'f35b-blueprint-calibration',
  credit: 'Reference drawings: “F-35B Side”, “F-35B Top” and “F-35B Front” (<a href="https://commons.wikimedia.org/wiki/File:F-35B_Side.jpg" target="_blank" rel="noopener">side</a>, <a href="https://commons.wikimedia.org/wiki/File:F-35B_Top.jpg" target="_blank" rel="noopener">top</a>, <a href="https://commons.wikimedia.org/wiki/File:F-35B_Front.jpg" target="_blank" rel="noopener">front</a>), F-35 Joint Strike Fighter Program Office, public domain, via Wikimedia Commons. Cropped, tinted and scaled for display.',
  views: [
    { id: 'side', label: 'Side', pose: 'ctol', sheet: SHEET('side'), crop: [30, 760, 2880, 1450], anchor: [60, 1424 - 0.87 * 178.6], model: [NOSE_X, NOSE_Y], dir: [0, 0, -1], up: [0, 1, 0] },
    { id: 'sideStovl', label: 'Side · STOVL', pose: 'stovl', sheet: SHEET('side'), crop: [30, 760, 2880, 1450], anchor: [60, 1424 - 0.87 * 178.6], model: [NOSE_X, NOSE_Y], dir: [0, 0, -1], up: [0, 1, 0] },
    { id: 'top', label: 'Top', pose: 'ctol', sheet: SHEET('top'), crop: [30, 190, 2880, 2160], anchor: [58, 1175], model: [NOSE_X, 0], dir: [0, 1, 0], up: [0, 0, 1] },
    { id: 'front', label: 'Front', pose: 'ctol', sheet: SHEET('front'), crop: [500, 760, 2500, 1450], anchor: [1497, 1424], model: [0, BELLY], dir: [1, 0, 0], up: [0, 1, 0] },
  ],
};

// A static pose: parked, everything shut (ctol), or with the doors open and the nozzle down (stovl).
function poseState(mode = 'ctol', gear = 1) {
  const s = mode === 'stovl' ? 1 : 0;
  return {
    t: 0, tau: 0, phase: 0, phaseU: 0, pos: { x: 0, z: 0 }, shipX: 0, alt: 0, heading: 0, pitch: 0, bank: 0,
    v: 0, a: 0, vs: 0, airspeed: 0, mach: 0, gamma: 0, alpha: 0, load: 1, wow: 1, gear, canopy: 0, flaperon: 0.4 * s,
    clutch: s, fan: 0, upperDoor: s, auxDoor: s, lowerDoor: s, rollDoor: s, nozzle: 90 * s, vane: 0,
    spool: 0, power: 0, rpm: 0, fanT: 0, nozT: 0, rollL: 0, rollR: 0, wingShare: 0, jetLift: 0, ttd: -1,
  };
}

export default {
  id: 'f35b',
  name: 'F-35B Lightning II',
  title: 'F-35B · Short take-off, vertical landing',
  tagline: 'How a shaft-driven lift fan and a swivelling nozzle let a supersonic fighter leap off a ski-jump and land vertically on a ship',
  loading: 'Building the F-35B and its ship…',
  exposure: 0.38,
  legend: [['#5fd4e6', 'Lift fan'], ['#ff6fa8', 'Rear nozzle'], ['#b48cff', 'Roll posts'], ['#7be08a', 'Wing lift'], ['#ffa94d', 'Weight']],

  create({ renderer, scene, instrumentsEl }) {
    const TL = buildTimeline();
    const aircraft = createF35B();
    const world = createWorld(renderer, scene, aircraft);
    const instruments = createInstruments(instrumentsEl, TL);
    const audio = createAudio();

    // parked jets on the starboard side, aft of the island: one posed model and clones sharing its geometry
    const parked = createF35B({ labels: false });
    parked.update(poseState('ctol'), 0, 0, {});
    [[-100, 24, 205], [-122, 22, 205], [-144, 18, 205]].forEach(([x, z, h], i) => {
      const r = i === 0 ? parked.root : parked.root.clone(true);
      r.position.set(x, DECK, z); r.rotation.y = h * DEG;
      world.carrier.root.add(r);
    });

    const [b0, b1, b2, b3, b4, b5, b6] = TL.bounds;
    const keys = [
      [b0, [18, 5, 16]], [b0 + 7, [-14, 4, 12]],
      [b1, [6, 9, 14]], [b1 + 6, [-3, 7, -12]], [b1 + 11, [-20, 4, -8]],
      [b2, [-24, 5, -9]], [b2 + 5.5, [8, 3, -22]], [b2 + 8.5, [26, 2, -24]], [b2 + 11, [-26, 6, -14]],
      [b3, [-28, 6, 10]], [b3 + 15, [8, 4, 20]], [b3 + 30, [-6, 9, -14]],
      [b4, [-30, 6, 0]], [b4 + 22, [8, 5, 30]],
      [b5, [-26, 5, 12]], [b5 + 30, [10, 4, 24]], [b5 + 55, [-6, 6, -26]],
      [b6, [-4, 8, -28]], [b6 + 10, [-30, 10, -6]], [b6 + 25, [14, 5, -20]], [b6 + 38, [12, 3, 16]], [b6 + 52, [16, 6, 14]],
    ];

    return {
      TL, aircraft, world, audio, instruments,
      camera: {
        keys, chase: [-26, 6, 0], maxDistance: 600,
        // stay above the deck, the ramp and the sea, and out of the island
        clamp(p, st) {
          const xs = p.x - st.shipX;
          let floor = surfaceAt(p.x, p.z, st.shipX) + 1.3;
          if (floor < 2) floor = 1.5;
          if (xs > -28 && xs < 8 && p.z > 27 && p.z < 37) floor = DECK + 25;
          p.y = Math.max(floor, p.y);
        },
      },
      cgOf: (st, out) => out.set(st.pos.x, st.alt + 1.8, st.pos.z),
      blueprint: { ...BLUEPRINT, pose: (view) => poseState(view.pose, 0) },
    };
  },
};
