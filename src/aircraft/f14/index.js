import { DEG } from '../../core/math.js';
import { createF14, NOSE_X } from './model.js';
import { buildTimeline } from './timeline.js';
import { createWorld } from './world.js';
import { DECK, insideDeck } from '../../core/carrier.js';
import { createInstruments } from './instruments.js';
import { createAudio } from './audio.js';

// Blueprint reference: "Grumman F-14 Tomcat" three-view, public domain (US Army, via Wikimedia Commons).
// Coordinates are in the PNG's own pixels (574 x 385). Scale: 13.0 px per metre, from the length
// (19.1 m) in the side and top views and the spread span (19.54 m) in the top view; the front view
// is drawn slightly smaller (12.4 px per metre). The drawing has no gear, so the side view is anchored
// at the nose tip, 1.185 m above the ground in the model.
const BLUEPRINT = {
  sheet: { url: 'blueprints/f14-three-view.png', w: 574, h: 385 },
  unitsPerM: 13.0,
  storageKey: 'f14-blueprint-calibration',
  credit: 'Reference drawing: <a href="https://commons.wikimedia.org/wiki/File:Grumman_F-14_Tomcat.png" target="_blank" rel="noopener">“Grumman F-14 Tomcat”</a> three-view, US Army, public domain, via Wikimedia Commons. Cropped, tinted and scaled for display.',
  views: [
    { id: 'top20', label: 'Top · 20°', pose: 20, crop: [25, 40, 300, 305], anchor: [161.75, 48], model: [NOSE_X, 0], dir: [0, 1, 0], up: [1, 0, 0] },
    { id: 'top68', label: 'Top · 68°', pose: 68, crop: [25, 40, 300, 305], anchor: [161.75, 48], model: [NOSE_X, 0], dir: [0, 1, 0], up: [1, 0, 0] },
    { id: 'side', label: 'Side', pose: 20, crop: [272, 208, 542, 292], anchor: [286, 273], model: [NOSE_X, 1.185], dir: [0, 0, -1], up: [0, 1, 0] },
    { id: 'front', label: 'Front', pose: 20, crop: [255, 64, 517, 138], anchor: [386, 107.4], model: [0, 2.2], dir: [1, 0, 0], up: [0, 1, 0], unitsPerM: 12.4 },
  ],
};

// A static pose: parked on the ground with everything stowed.
function parkedState(sweep) {
  return {
    t: 0, tau: 0, phase: 0, phaseU: 0, pos: { x: 0, z: 0 }, shipX: 0, alt: 0, heading: 0, pitch: 0, bank: 0,
    v: 0, a: 0, airspeed: 0, mach: 0, gamma: 0, alpha: 0, load: 1, wow: 1, sweep, gear: 1, flap: 0, hook: 0,
    speedbrake: 0, canopy: 0, launchBar: 0, kneel: 0, jbd: 0, rpm: 0, power: 0, ab: 0, wire: 0, shuttle: 0, steam: 0, ttd: -1,
  };
}

const SWEEP_RATE = 8; // deg/s

export default {
  id: 'f14',
  name: 'F-14 Tomcat',
  title: 'F-14 Tomcat · Swing-wing carrier operations',
  tagline: 'How a variable-sweep wing lets one fighter launch from a carrier, fly supersonic and land on a moving deck',
  loading: 'Building the Tomcat and its carrier…',
  exposure: 0.38,
  legend: [['#5fd4e6', 'Engine thrust'], ['#7be08a', 'Wing lift'], ['#ffa94d', 'Weight'], ['#b48cff', 'Catapult / arresting wire']],

  create({ renderer, scene, instrumentsEl, controlsEl }) {
    const TL = buildTimeline();
    const aircraft = createF14();
    const world = createWorld(renderer, scene, aircraft);
    const instruments = createInstruments(instrumentsEl, TL);
    const audio = createAudio();

    // parked Tomcats, wings in oversweep: one posed model and clones that share its geometry
    const parked = createF14({ labels: false });
    parked.update(parkedState(75), 0, 0, {});
    const spots = [[10, 27, 60], [-45, 27.5, 60], [-62, 27.5, 60], [-79, 27.5, 60]];
    spots.forEach(([x, z, h], i) => {
      const r = i === 0 ? parked.root : parked.root.clone(true);
      r.position.set(x, DECK, z); r.rotation.y = h * DEG;
      world.carrier.root.add(r);
    });

    // manual wing-sweep control
    controlsEl.innerHTML = `<span class="glabel">Wing sweep</span><button data-sweep="auto" title="W: computer schedules the sweep">Auto</button><button data-sweep="manual" title="W: sweep by hand (up/down arrows)">Manual</button><input type="range" id="sweepSlider" min="20" max="75" step="0.5" value="20" title="Manual sweep angle"><b class="sweep-set" id="sweepSet">20°</b>`;
    const slider = controlsEl.querySelector('#sweepSlider'), setLabel = controlsEl.querySelector('#sweepSet');
    let S = null, lastAuto = 20;
    const setManual = (on) => {
      if (!S) return;
      if (on && S.sweepManual == null) { S.sweepManual = Math.round(S.sweepActual ?? lastAuto); slider.value = S.sweepManual; }
      if (!on && S.sweepManual != null) { S.sweepManual = null; S.sweepReturning = true; }
    };
    controlsEl.querySelectorAll('[data-sweep]').forEach((b) => b.addEventListener('click', () => setManual(b.dataset.sweep === 'manual')));
    slider.addEventListener('input', () => { if (!S) return; setManual(true); S.sweepManual = +slider.value; });

    const [b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b12] = TL.bounds;
    const keys = [
      [b0, [22, 6, 18]], [b0 + 3.5, [6, 24, 9]], [b1 + 1, [1, 27, 3]], [b1 + 7, [-14, 7, 17]], [b2 + 4, [-20, 4, -12]], [b2 + 9, [16, 3, -15]],
      [b3, [9, 2.5, -16]], [b3 + 2.5, [-6, 3, -22]], [b4, [-30, 6, -8]], [b4 + 8, [-12, 3, 18]], [b5 + 2, [0, 24, 7]], [b5 + 14, [-4, 26, -4]],
      [b5 + 24, [-22, 6, 14]], [b6 + 1, [18, 4, 22]], [b6 + 6, [-20, 3, 6]], [b7 + 4, [4, 22, -6]], [b7 + 14, [-30, 6, 10]], [b8, [-24, 4, -8]],
      [b8 + 8, [10, 16, -20]], [b8 + 16, [-26, 5, 14]], [b9 + 6, [-18, 4, -16]], [b9 + 26, [-32, 4, 4]], [b10 - 2, [-22, 3, -12]], [b10 + 1, [14, 4, -18]],
      [b11 + 2, [12, 8, -16]], [b11 + 9, [2, 24, 2]], [b12, [-18, 10, 14]],
    ];

    return {
      TL, aircraft, world, audio, instruments,
      camera: {
        keys, chase: [-28, 6, 0], maxDistance: 600,
        // stay above the flight deck and the sea, and out of the island
        clamp(p, st) {
          const xs = p.x - st.shipX;
          let floor = 1.5;
          if (insideDeck(xs, p.z)) floor = DECK + 1.3;
          if (xs > -28 && xs < 8 && p.z > 27 && p.z < 37) floor = DECK + 25;
          p.y = Math.max(floor, p.y);
        },
      },
      cgOf: (st, out) => out.set(st.pos.x, st.alt + 2.0, st.pos.z),
      beforeUpdate(st, dt, state) {
        S = state;
        const auto = st.sweep;
        lastAuto = auto;
        if (S.sweepActual == null) S.sweepActual = auto;
        if (S.sweepManual == null && !S.sweepReturning) S.sweepActual = auto;
        else {
          // by hand: anywhere on deck, but never forward of the schedule (or past 68°) in flight
          const target = S.sweepManual == null ? auto : st.wow ? S.sweepManual : Math.max(auto, Math.min(68, S.sweepManual));
          const step = SWEEP_RATE * dt;
          S.sweepActual += Math.max(-step, Math.min(step, target - S.sweepActual));
          if (S.sweepReturning && Math.abs(S.sweepActual - auto) < 0.3) S.sweepReturning = false;
        }
        st.sweep = S.sweepActual;
        controlsEl.querySelectorAll('[data-sweep]').forEach((b) => b.classList.toggle('on', (b.dataset.sweep === 'manual') === (S.sweepManual != null)));
        slider.classList.toggle('dim', S.sweepManual == null);
        const lbl = (S.sweepManual ?? Math.round(auto)) + '°';
        if (setLabel.textContent !== lbl) setLabel.textContent = lbl;
      },
      onKey(k) {
        if (!S) return;
        if (k === 'w') setManual(S.sweepManual == null);
        else if ((k === 'arrowup' || k === 'arrowdown') && S.sweepManual != null) {
          S.sweepManual = Math.max(20, Math.min(75, S.sweepManual + (k === 'arrowup' ? 2 : -2)));
          slider.value = S.sweepManual;
        }
      },
      blueprint: { ...BLUEPRINT, pose: (view) => parkedState(view.pose) },
    };
  },
};
