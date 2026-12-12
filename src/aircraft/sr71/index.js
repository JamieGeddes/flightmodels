import { createSR71, NOSE_X, CG } from './model.js';
import { buildTimeline } from './timeline.js';
import { createWorld } from './world.js';
import { createInstruments } from './instruments.js';
import { createAudio } from './audio.js';

// Blueprint reference: "Lockheed SR-71A 3view", United States Air Force, public domain, via Wikimedia Commons.
// Coordinates are in the PNG's own pixels (1854 x 1419). Scales: top view 46.9 px per metre, from the length
// (32.74 m, nose probe to tail cone), which also gives the 16.94 m span; side view 46.64 px per metre from the
// same length; front view about 69.2 px per metre from the span. The drawing's ground lines do not agree with
// the published height (5.64 m), so the side view is anchored at the tip of the nose probe and the front view
// at the belly on the centreline.
const BLUEPRINT = {
  sheet: { url: 'blueprints/sr71-three-view.png', w: 1854, h: 1419 },
  unitsPerM: 46.9,
  storageKey: 'sr71-blueprint-calibration',
  credit: 'Reference drawing: <a href="https://commons.wikimedia.org/wiki/File:Lockheed_SR-71A_3view.png" target="_blank" rel="noopener">“Lockheed SR-71A 3view”</a>, United States Air Force, public domain, via Wikimedia Commons. Cropped, tinted and scaled for display.',
  views: [
    { id: 'top', label: 'Top', crop: [300, 0, 1854, 800], anchor: [317, 397.5], model: [NOSE_X, 0], dir: [0, 1, 0], up: [0, 0, 1] },
    { id: 'side', label: 'Side', crop: [300, 1125, 1854, 1419], unitsPerM: 46.64, anchor: [326, 1327], model: [NOSE_X, 1.48], dir: [0, 0, -1], up: [0, 1, 0] },
    { id: 'front', label: 'Front', crop: [0, 680, 1170, 1075], unitsPerM: 69.2, anchor: [576.5, 940], model: [0, 1.14], dir: [1, 0, 0], up: [0, 1, 0] },
  ],
};

export default {
  id: 'sr71',
  name: 'SR-71 Blackbird',
  title: 'SR-71 Blackbird · Mach 3.2 inlets',
  tagline: 'How moving spikes and doors let a turbojet fly at Mach 3.2 above 80,000 ft',
  loading: 'Building the Blackbird, its tanker and the base…',
  exposure: 0.42,
  legend: [['#5fd4e6', 'Thrust from the engine'], ['#b48cff', 'Thrust from the inlet'], ['#f06bd0', 'Thrust from the ejector'], ['#7be08a', 'Lift'], ['#ff7b6b', 'Drag'], ['#ffa94d', 'Weight']],

  create({ renderer, scene, instrumentsEl, controlsEl }) {
    const TL = buildTimeline();
    const aircraft = createSR71();
    const world = createWorld(renderer, scene, aircraft);
    const instruments = createInstruments(instrumentsEl, TL);
    const audio = createAudio();

    // optional inlet unstart, during the high-Mach part of the flight
    const btn = document.createElement('button');
    btn.id = 'btnAction'; btn.textContent = 'Unstart'; btn.title = 'U: unstart the port inlet (above Mach 2.5)';
    controlsEl.appendChild(btn);
    let tNow = 0;
    const unstart = () => { if (TL.canUnstart(tNow)) TL.setUnstart(tNow); };
    btn.addEventListener('click', unstart);

    // cinematic camera keys: [demo time, [forward, up, right] from the centre of the aircraft in the heading frame]
    const [b0, b1, b2, b3, b4, b5, b6, b7, b8] = TL.bounds;
    const at = (tau) => TL.demOf(tau);
    const { T_BR, T_LOF, T_TD } = TL.times;
    const dBR = at(T_BR), dLOF = at(T_LOF), dTD = at(T_TD);
    const keys = [
      [b0, [30, 7, 28]], [b0 + 10, [10, 3, 22]], [b0 + 24, [-20, 3, 16]], [b0 + 34, [-18, 3, -18]], [b0 + 48, [22, 8, -24]],
      [b1, [30, 8, 26]], [b1 + 14, [-30, 6, 20]], [dBR - 3, [-26, 4, 12]], [dBR + 8, [24, 3, 26]], [dLOF + 2, [38, 4, 34]],
      [dLOF + 16, [-55, 12, 30]], [b2 - 2, [-40, 18, -36]],
      [b2 + 4, [-50, 14, 36]], [at(T_LOF + 380), [-48, 16, 30]], [at(T_LOF + 430), [-36, 28, 52]], [at(T_LOF + 900), [6, 24, 62]],
      [at(T_LOF + 1250), [-34, 26, -30]], [b3, [-60, 10, 30]],
      [b3 + 12, [50, 8, 40]], [b3 + 32, [-70, 18, 20]], [b3 + 52, [30, -8, 50]],
      [b4, [-40, 10, 30]], [b4 + 12, [34, 4, 22]], [b4 + 28, [22, 6, 15]], [b5 - 3, [-60, 16, 30]],
      [b5 + 6, [-55, 40, 40]], [b5 + 20, [60, 6, -40]],
      [b6 + 5, [-70, 10, -30]], [b6 + 30, [50, 15, 50]],
      [b7, [-60, 8, 40]], [dTD - 22, [40, -2, 40]], [dTD - 3, [22, 1, 30]], [dTD + 6, [-14, 8, 50]], [dTD + 22, [-58, 14, 34]], [b8, [50, 18, 40]],
    ];

    return {
      TL, aircraft, world, audio, instruments,
      camera: {
        keys, chase: [-60, 11, 0], minDistance: 15, maxDistance: 900,
        far: 700000, // the horizon is some 560 km away from 80,000 ft
        clamp(p) { p.y = Math.max(1.5, p.y); },
      },
      cgOf: (st, out) => out.set(
        st.pos.x + Math.cos(st.heading) * (CG.x * Math.cos(st.pitch) - CG.y * Math.sin(st.pitch)),
        st.alt + CG.y * Math.cos(st.pitch) + CG.x * Math.sin(st.pitch),
        st.pos.z - Math.sin(st.heading) * (CG.x * Math.cos(st.pitch) - CG.y * Math.sin(st.pitch))),
      onKey(k) { if (k === 'u') unstart(); },
      afterUpdate(st, dt, S) {
        tNow = S.t;
        btn.disabled = !TL.canUnstart(S.t);
        btn.classList.toggle('on', st.unstart !== null);
      },
      blueprint: {
        ...BLUEPRINT,
        pose() {
          return Object.assign(TL.state(0), { pos: { x: 0, z: 0 }, alt: 0, heading: 0, pitch: 0, bank: 0, yaw: 0, cart: 0, leak: 0, rpm: [0, 0], teb: [0, 0], tanker: null });
        },
      },
    };
  },
};
