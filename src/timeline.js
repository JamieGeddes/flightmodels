import * as THREE from 'three';

// Every quantity in the demo is a pure function of time, so the timeline can be
// scrubbed freely and the camera, instruments and model always agree.

export const VC = 125; // cruise speed, m/s (~243 kt)
const G = 9.81;
const DEG = Math.PI / 180;

export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const smoother = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
const lerp = (a, b, t) => a + (b - a) * t;

export const PHASES = [
  {
    id: 'parked', short: 'Parked', title: 'Parked in helicopter mode',
    text: 'On the ground the Osprey sits with its nacelles vertical at 90°. The rear ramp is down for loading: the cabin takes 24 seated troops or around 9,000 kg of internal cargo.',
    fact: 'Length 17.5 m · rotor diameter 11.6 m · width across rotors 25.8 m',
  },
  {
    id: 'startup', short: 'Start-up', title: 'Engine start and rotor engagement',
    text: 'Each wingtip nacelle houses a Rolls-Royce AE 1107C turboshaft of about 6,150 shp. The ramp closes and the proprotors spin up to 100% rotor speed. They turn in opposite directions, cancelling torque, so no tail rotor is needed.',
    fact: 'A cross-shaft through the wing links both rotors: either engine can drive both.',
  },
  {
    id: 'takeoff', short: 'Vertical take-off', title: 'Vertical take-off',
    text: 'With the nacelles at 90° the proprotors work like helicopter rotors and collective pitch lifts the aircraft straight up. Differential collective rolls it, cyclic pitches it and differential cyclic yaws it.',
    fact: 'The flaperons droop so the rotor downwash pushes down on less wing area.',
  },
  {
    id: 'conversion', short: 'Conversion', title: 'Conversion',
    text: 'The nacelles tilt forward as the aircraft accelerates, staying inside the conversion corridor: the safe band of airspeed for each nacelle angle. As speed builds the wing takes over lift from the rotors and the gear retracts.',
    fact: 'A full 90° conversion can take as little as 12 seconds.',
  },
  {
    id: 'cruise', short: 'Airplane mode', title: 'Airplane mode',
    text: 'Nacelles at 0°: the proprotors now act as propellers and the wing carries the weight. Rotor speed drops to about 84% for efficiency, and control passes to the flaperons, elevators and rudders.',
    fact: 'Cruise around 240 kt: roughly twice a conventional helicopter, with far greater range.',
  },
  {
    id: 'reconversion', short: 'Reconversion', title: 'Reconversion',
    text: 'To land, the nacelles rotate back up. They can tilt past vertical to 97.5°, angling rotor thrust rearward to slow the aircraft. Rotor speed returns to 100% and the gear comes down.',
    fact: 'It cannot land in airplane mode: the 11.6 m rotors would strike the ground.',
  },
  {
    id: 'landing', short: 'Vertical landing', title: 'Vertical landing',
    text: 'Back in helicopter mode the Osprey hovers and settles onto the pad. When space allows, pilots can instead make rolling landings with the nacelles partly tilted.',
    fact: 'Downwash in the hover is intense: expect dust and debris on unprepared sites.',
  },
  {
    id: 'shutdown', short: 'Shutdown', title: 'Shutdown',
    text: 'The rotors wind down and the ramp lowers. For shipboard stowage the blades fold and the whole wing swivels 90° to lie along the fuselage.',
    fact: 'Press Stow (or S) to watch the blade-fold and wing-stow sequence.',
  },
];

// Approximate conversion corridor (airspeed limits in kt for a given nacelle angle)
export const CORRIDOR = {
  n: [0, 15, 30, 45, 60, 75, 90, 97.5],
  lo: [110, 95, 75, 55, 35, 0, 0, 0],
  hi: [300, 280, 250, 215, 180, 140, 110, 80],
};

function makePath(target) {
  const raw = [[0, 0], [400, 0], [850, 0], [1200, -110], [1330, -420], [1200, -730], [850, -840], [0, -840],
    [-850, -840], [-1200, -730], [-1330, -420], [-1200, -110], [-850, 0], [-400, 0]];
  const mk = (k) => {
    const c = new THREE.CatmullRomCurve3(raw.map(([x, z]) => new THREE.Vector3(x * k, 0, z * k)), true, 'centripetal');
    c.arcLengthDivisions = 3000;
    return c;
  };
  const c = mk(1);
  return mk(target / c.getLength());
}

export function buildTimeline() {
  const path = makePath(5200);
  const L = path.getLength();
  const TC = 18, TR = 18;
  const dC = VC * TC / 2, dR = VC * TR / 2; // integral of a smoothstep speed ramp
  const Tcr = (L - dC - dR) / VC;

  const b = [0, 4, 10, 17, 35];
  b.push(35 + Tcr, 35 + Tcr + TR);
  b.push(b[6] + 8, b[6] + 17);
  const [, , , C0, C1, R0, R1, E, total] = b;
  const phases = PHASES.map((p, i) => ({ ...p, t0: b[i], t1: b[i + 1] }));

  function kin(t) {
    if (t <= C0) return [0, 0];
    if (t <= C1) { const u = (t - C0) / TC; return [VC * TC * (u ** 3 - u ** 4 / 2), VC * (3 * u * u - 2 * u ** 3)]; }
    if (t <= R0) return [dC + VC * (t - C1), VC];
    if (t <= R1) { const u = (t - R0) / TR; return [dC + VC * Tcr + VC * TR * (u - u ** 3 + u ** 4 / 2), VC * (1 - (3 * u * u - 2 * u ** 3))]; }
    return [L, 0];
  }
  function altAt(t) {
    if (t < C0) return 25 * smoother(10, 15.5, t);
    if (t < C1) return 25 + 125 * smoother(C0, C1, t);
    if (t < R0) return 150;
    if (t < R1) return 150 - 125 * smoother(R0, R1, t);
    return 25 * (1 - smoother(R1 + 1.5, R1 + 7.5, t));
  }
  function nacelleAt(t) {
    if (t < C0) return 90;
    if (t < C1) return 90 * (1 - smoother(0.05, 0.9, (t - C0) / TC));
    if (t < R0) return 0;
    if (t < R1) { const u = (t - R0) / TR; return 97 * smoother(0.1, 0.8, u) - 7 * smooth(0.82, 1.0, u); }
    return 90;
  }

  // Heading and bank tables (bank smoothed so it eases in and out of turns)
  const DT = 0.05, NS = Math.ceil(total / DT) + 2;
  const head = new Float32Array(NS), bankRaw = new Float32Array(NS), bank = new Float32Array(NS);
  const tan = new THREE.Vector3();
  const psiAt = (s) => { const u = (((s % L) + L) % L) / L; path.getTangentAt(u, tan); return Math.atan2(-tan.z, tan.x); };
  const wrap = (d) => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  let prev = null;
  for (let i = 0; i < NS; i++) {
    const t = Math.min(i * DT, total);
    const [s, v] = kin(t);
    let psi = psiAt(Math.min(s, L - 0.01));
    if (prev !== null) psi = prev + wrap(psi - prev);
    head[i] = psi; prev = psi;
    const k = wrap(psiAt(s + 4) - psiAt(s - 4)) / 8;
    bankRaw[i] = -Math.max(-50 * DEG, Math.min(50 * DEG, Math.atan((v * v * k) / G)));
  }
  const sig = 1.2 / DT, R = Math.ceil(sig * 3);
  for (let i = 0; i < NS; i++) {
    let sw = 0, sv = 0;
    for (let k = -R; k <= R; k++) {
      const j = Math.min(NS - 1, Math.max(0, i + k)); const w = Math.exp(-(k * k) / (2 * sig * sig));
      sw += w; sv += w * bankRaw[j];
    }
    bank[i] = sv / sw;
  }
  const table = (arr, t) => { const f = Math.min(NS - 1.001, Math.max(0, t / DT)); const i = Math.floor(f); return lerp(arr[i], arr[i + 1], f - i); };

  const pos = new THREE.Vector3();
  function state(tIn) {
    const t = Math.min(total, Math.max(0, tIn));
    const [s, v] = kin(t);
    const h = 0.05;
    const a = (kin(t + h)[1] - kin(t - h)[1]) / (2 * h);
    const alt = altAt(t);
    const vy = (altAt(t + h) - altAt(t - h)) / (2 * h);
    const nacelle = nacelleAt(t);
    path.getPointAt(Math.min(1, s / L), pos);

    const apl = clamp01(1 - nacelle / 90);
    const gamma = Math.atan2(vy, Math.max(v, 1));
    let pitch = (1 - apl) * 2.5 * DEG + apl * (gamma * 0.8 + 3 * DEG) - 0.6 * DEG * a;
    pitch = Math.max(-12 * DEG, Math.min(12 * DEG, pitch));

    const rotor = smooth(6, 10, t) * (1 - smooth(E + 0.5, E + 6.5, t));
    const nr = 100 - 16 * (1 - smooth(5, 40, nacelle));
    let gear = 1;
    if (t > C0 + 1 && t < R0 + 9) gear = 1 - smooth(C0 + 1, C0 + 4, t);
    else if (t >= R0 + 9) gear = smooth(R0 + 9, R0 + 12, t);
    const ramp = t < 7 ? 1 - smooth(4, 6.5, t) : smooth(E + 5, E + 8, t);
    const flap = 65 * smooth(55, 85, nacelle);
    const wow = 1 - smooth(0.02, 0.5, alt);

    let phase = 0;
    for (let i = 0; i < phases.length; i++) if (t >= phases[i].t0) phase = i;
    const ph = phases[phase];

    return {
      t, s, v, a, alt, vy, nacelle, rotor, nr, gear, ramp, flap, wow, pitch,
      heading: table(head, t), bank: table(bank, t),
      pos: pos.clone(), phase, phaseU: (t - ph.t0) / (ph.t1 - ph.t0),
    };
  }

  return { path, L, total, phases, bounds: b, state, kin, nacelleAt };
}
