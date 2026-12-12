import { DEG, clamp01, smooth, lerp, monotone, interp } from '../../core/math.js';
import { AIRPORT } from '../../core/airport.js';

// Every quantity is a pure function of time, so the timeline can be scrubbed freely.
// The sortie is one straight track: start on the apron, taxi out, take off, refuel from a tanker, accelerate
// to Mach 3.2, cruise, then land at a second base (the same airport model, brought back to the origin by a
// floating-origin switch at cruise altitude, so positions stay small enough for 32-bit GPU maths).
// Sim time τ is physical (about 2 h 5 min); demo time t runs much faster through the refuelling, the
// acceleration, the cruise and the descent (time-lapse), so the flight fits in a few minutes.
// The optional inlet unstart is played in demo time from the moment it is triggered (setUnstart).

const G = 9.81;
export const KT = 1.943844, FT = 3.28084, LB = 2204.62;

const VLOF = 108;                       // unstick, about 210 kt
const ROLL_A = 4.1;                     // take-off acceleration in maximum afterburner (≈1,400 m roll)
const V_TAXI = 11;

// International Standard Atmosphere to 32 km
export const tempK = (h) => (h < 11000 ? 288.15 - 0.0065 * h : h < 20000 ? 216.65 : 216.65 + 0.001 * (h - 20000));
export const soundSpeed = (h) => Math.sqrt(1.4 * 287.05 * tempK(h));
export const densityRatio = (h) => (h < 11000 ? (tempK(h) / 288.15) ** 4.2559
  : h < 20000 ? 0.29707 * Math.exp(-(h - 11000) / 6341.6) : 0.07186 * (tempK(h) / 216.65) ** -35.163);

// Inlet spike: locked forward up to Mach 1.6, then moving aft with Mach to its 26 in (66 cm) limit at cruise.
export const SPIKE_TRAVEL = 26;         // inches
export const spikeSchedule = (m) => SPIKE_TRAVEL * clamp01((m - 1.6) / 1.6);
// Share of the thrust from the inlet, the engine and the ejector. Published figures: Mach 2.2 inlet 13%,
// engine 73%, ejector 14%; Mach 3+ inlet 54%, engine 17.6%, ejector 28.4%. Below Mach 2.2 the split
// here is illustrative: the engine does nearly all the work at low speed.
export const SPLIT = { mach: [0, 1.4, 2.2, 3.0], inlet: [0, 2, 13, 54], engine: [96, 88, 73, 17.6], ejector: [4, 10, 14, 28.4] };
export const thrustSplit = (m) => ({ inlet: interp(SPLIT.mach, SPLIT.inlet, m), engine: interp(SPLIT.mach, SPLIT.engine, m), ejector: interp(SPLIT.mach, SPLIT.ejector, m) });

const UNSTART_DUR = 9;                  // demo seconds

export const PHASES = [
  {
    id: 'start', short: 'Start', title: 'Engine start: start cart and a green flash',
    text: 'The J58s cannot start themselves. A start cart, two big V8 car engines driving one shaft, spins each engine in turn. JP-7 fuel is so hard to light that a squirt of triethylborane (TEB), which burns on contact with air, ignites it with a green flash. On the ground the fuel tanks drip: the skin panels only seal once the airframe heats and expands.',
    fact: 'Length 32.74 m · span 16.94 m · first flight 22 December 1964',
  },
  {
    id: 'takeoff', short: 'Take-off', title: 'Taxi and take-off with partial fuel',
    text: 'The Blackbird takes off with only part of its fuel, easing the load on the tyres and brakes. In maximum afterburner (lit with another shot of TEB) it lifts off at about 210 kt after a roll of some 1,400 m. The gear comes up and the forward bypass doors, open while the gear is down, close.',
    fact: 'The inlet spikes stay locked fully forward at low speed.',
  },
  {
    id: 'refuel', short: 'Refuel', title: 'Rendezvous and refuel from a tanker',
    text: 'Straight after take-off the SR-71 meets a specially modified tanker at about 25,000 ft and takes on JP-7 to fill its tanks. The tanker flies near its top speed and the SR-71 near the bottom of its range; as the Blackbird grows heavy it may need minimum afterburner, and the pair can descend together to keep up speed.',
    fact: 'A full load is some 80,000 lb (36 t) of JP-7, about half the take-off weight.',
  },
  {
    id: 'transonic', short: 'Dipsy doodle', title: 'Climb, then the "dipsy doodle" through Mach 1',
    text: 'Full afterburner. The SR-71 climbs subsonic to the mid-30,000s of feet, then noses over into a shallow dive so gravity helps it through the drag rise around Mach 1, before climbing away supersonic on a constant equivalent airspeed. The tertiary doors on the ejector, open at low speed, are closed by ram pressure.',
    fact: 'Diving through the transonic region saves fuel and time compared with forcing through in a climb.',
  },
  {
    id: 'accel', short: 'Mach 3', title: 'Acceleration to Mach 3.2: the spikes move aft',
    text: 'At Mach 1.6 the spikes unlock and start to move aft, 26 in (66 cm) in all by cruise, keeping the cone of the oblique shock on the inlet lip. Around Mach 1.7 the inlet "starts": the normal shock is swallowed and sits just behind the throat. The forward bypass doors open from Mach 1.4 and modulate above Mach 2.2 to hold it there; some compressor air bypasses the core straight into the afterburner.',
    fact: 'At Mach 2.2 the engine gives 73% of the thrust; above Mach 3 only about 18%.',
  },
  {
    id: 'cruise', short: 'Cruise', title: 'Cruise at Mach 3.2 above 80,000 ft',
    text: 'In afterburner the whole time, the Blackbird cruise-climbs at over 3,100 ft/s. At Mach 3.2 the inlet itself produces 54% of the thrust and the ejector 28%; the J58 core only 18%. Air reaches the compressor at about 400 °C and the titanium skin passes 260 °C. Press U for an inlet unstart.',
    fact: 'A cruise leg lasted no more than about 90 minutes before the next tanker.',
  },
  {
    id: 'descent', short: 'Descent', title: 'Deceleration and descent',
    text: 'Throttles back from afterburner and a long, careful deceleration: the spikes creep forward with falling Mach and the bypass doors open to keep the inlets started with the engines at low airflow. Below Mach 1.6 the spikes lock forward again. Subsonic, the Blackbird descends to the base.',
    fact: 'The aft bypass doors were added to prevent unstarts during descents with low engine flow.',
  },
  {
    id: 'landing', short: 'Landing', title: 'Approach at 175 kt, drag chute',
    text: 'The delta wing has no flaps, so the approach is fast and nose-high: about 175 kt on a 3° glideslope, touching down at about 170 kt. A drag chute streams from its compartment on the spine and is jettisoned at taxi speed on the runway.',
    fact: 'Press B for the blueprint view: the model against a US Air Force three-view.',
  },
];

/* ------------------------------------------------------------------ route */

// Straight lines { L } and turns { R, ang } (ang > 0 turns left), from a start pose.
// Heading ψ: 0 along +X; forward is (cos ψ, -sin ψ) in (x, z), so left turns increase ψ.
function buildRoute(start, segs) {
  let s = 0, x = start.x, z = start.z, psi = start.psi;
  for (const g of segs) {
    g.s0 = s; g.x0 = x; g.z0 = z; g.psi0 = psi;
    if (g.R) {
      g.k = Math.sign(g.ang) / g.R; g.L = g.R * Math.abs(g.ang);
      x += (Math.sin(psi + g.ang) - Math.sin(psi)) / g.k; z += (Math.cos(psi + g.ang) - Math.cos(psi)) / g.k; psi += g.ang;
    } else { x += g.L * Math.cos(psi); z -= g.L * Math.sin(psi); }
    s += g.L; g.s1 = s;
  }
  const at = (sIn, out) => {
    const sc = Math.min(Math.max(sIn, 0), s);
    let g = segs[segs.length - 1];
    for (const h of segs) if (sc <= h.s1) { g = h; break; }
    const d = sc - g.s0;
    if (g.R) {
      const p = g.psi0 + d * g.k;
      out.x = g.x0 + (Math.sin(p) - Math.sin(g.psi0)) / g.k; out.z = g.z0 + (Math.cos(p) - Math.cos(g.psi0)) / g.k; out.psi = p;
    } else { out.x = g.x0 + d * Math.cos(g.psi0); out.z = g.z0 - d * Math.sin(g.psi0); out.psi = g.psi0; }
    return out;
  };
  return { segs, L: s, at };
}

// Distance along a path with a trapezoidal speed profile: speed V, acceleration A.
function trapezoid(L, V, A) {
  const tA = V / A, dA = 0.5 * A * tA * tA;
  const T = L > 2 * dA ? 2 * tA + (L - 2 * dA) / V : 2 * Math.sqrt(L / A);
  return {
    T,
    s(t) {
      t = Math.min(Math.max(t, 0), T);
      if (L <= 2 * dA) { const h = T / 2; return t < h ? 0.5 * A * t * t : L - 0.5 * A * (T - t) ** 2; }
      if (t < tA) return 0.5 * A * t * t;
      if (t > T - tA) return L - 0.5 * A * (T - t) ** 2;
      return dA + V * (t - tA);
    },
    v(t) { t = Math.min(Math.max(t, 0), T); return Math.min(V, A * t, A * (T - t)); },
  };
}

/* --------------------------------------------------------------- timeline */

export function buildTimeline() {
  const TW = AIRPORT.taxiway.z, RT = 40;

  // ---- airborne profile against time since lift-off: Mach and altitude (m)
  const AIR = [
    // τA     Mach   h
    [0, 0.318, 0],
    [6, 0.335, 18],
    [20, 0.39, 200],
    [60, 0.5, 1200],
    [150, 0.62, 4200],
    [300, 0.71, 7300],     // tanker in sight
    [360, 0.71, 7620],     // 25,000 ft
    [1000, 0.71, 7620],
    [1260, 0.7, 7150],     // descending with the tanker as the SR-71 grows heavy; disconnect
    [1330, 0.75, 7350],
    [1500, 0.88, 9300],
    [1620, 0.95, 10400],   // top of the subsonic climb, 34,000 ft
    [1650, 0.98, 10300],   // push over
    [1710, 1.12, 9550],
    [1750, 1.2, 9300],     // bottom of the dive
    [1810, 1.3, 9950],
    [1880, 1.4, 10650],    // on the 450 KEAS climb line from here
    [1990, 1.6, 12340],
    [2090, 1.8, 13840],
    [2190, 2.0, 15170],
    [2290, 2.2, 16380],
    [2390, 2.4, 17480],
    [2480, 2.6, 18500],
    [2570, 2.8, 19440],
    [2650, 3.0, 20310],
    [2730, 3.2, 21140],
    [2900, 3.2, 23000],
    [3100, 3.2, 24400],    // 80,000 ft
    [5200, 3.2, 25000],    // cruise climb as the fuel burns
    [5300, 3.1, 24700],    // deceleration
    [5500, 2.6, 21600],
    [5700, 2.0, 17600],
    [5900, 1.4, 14000],
    [6050, 0.95, 11500],
    [6200, 0.85, 9000],
    [6500, 0.7, 5500],
    [6800, 0.5, 2500],
    [6950, 0.32, 900],
    [7020, 0.272, 480],    // on the 3° glideslope
    [7070, 0.265, 240],
    [7110, 0.262, 30],
    [7116, 0.261, 8],
    [7120.5, 0.259, 0.5],
    [7121.5, 0.258, 0],
  ];
  const tA = AIR.map((r) => r[0]);
  const machAir = monotone(tA, AIR.map((r) => r[1]));
  const hAir = monotone(tA, AIR.map((r) => r[2]));
  const vAir = (t) => machAir(t) * soundSpeed(hAir(t));
  const AIR_T = tA[tA.length - 1];
  const A_DECEL = 5200, A_GEAR = 6880;

  // horizontal distance flown since lift-off
  const DA = 0.5, NA = Math.ceil(AIR_T / DA) + 1;
  const sAirTab = new Float64Array(NA);
  const climbRate = (t) => { const a = Math.max(0, t - 0.25), b = Math.min(AIR_T, t + 0.25); return (hAir(b) - hAir(a)) / (b - a); };
  const horiz = (t) => { const v = vAir(t), vs = climbRate(t); return Math.sqrt(Math.max(0, v * v - vs * vs)); };
  for (let i = 1; i < NA; i++) { const t0 = (i - 1) * DA, t1 = Math.min(AIR_T, i * DA); sAirTab[i] = sAirTab[i - 1] + (t1 - t0) * (horiz(t0) + horiz(t1)) / 2; }
  const sAir = (t) => { const f = Math.min(NA - 1.0001, Math.max(0, t / DA)), i = Math.floor(f); return lerp(sAirTab[i], sAirTab[i + 1], f - i); };
  const AIR_S = sAir(AIR_T);

  // ---- ground runs
  const ROLL_T = VLOF / ROLL_A, ROLL_S = 0.5 * ROLL_A * ROLL_T * ROLL_T;
  const vTD = vAir(AIR_T);
  const V_SLOW = 9, A1 = 2.3, A2 = 0.7;                     // chute and brakes, then a gentle stop
  const R1_T = (vTD - V_SLOW) / A1, R1_S = (vTD + V_SLOW) / 2 * R1_T;
  const R2_T = V_SLOW / A2, R2_S = V_SLOW * R2_T / 2;
  const ROLLOUT_T = R1_T + R2_T, ROLLOUT_S = R1_S + R2_S;

  // ---- the route: from the apron, west along the taxiway, onto the runway, then one long straight
  const STAND = AIRPORT.stands[2];
  const start = { x: STAND, z: AIRPORT.standZ + 20, psi: -90 * DEG };   // facing the taxiway
  const lineup = { x: AIRPORT.links[0] + RT };
  const TD_X = 400;                          // touchdown, metres past the arrival threshold
  const segs = [
    { L: (TW - RT) - start.z },              // to the taxiway
    { R: RT, ang: -90 * DEG },               // right, heading west
    { L: start.x - RT - AIRPORT.links[0] - RT },
    { R: RT, ang: 90 * DEG },                // left, onto the link
    { L: -TW - 2 * RT },
    { R: RT, ang: 90 * DEG },                // left, lined up on the runway
    { id: 'track', L: ROLL_S + AIR_S + ROLLOUT_S },
  ];
  const route = buildRoute(start, segs);
  const trackSeg = segs[6];
  const S_LINE = trackSeg.s0, S_LOF = S_LINE + ROLL_S, S_TD = S_LOF + AIR_S;
  const X_ARR = lineup.x + (S_TD - S_LINE) - TD_X;          // the arrival threshold in the departure frame
  const X_SWITCH = X_ARR / 2;

  const taxiOut = trapezoid(S_LINE, V_TAXI, 0.6);

  // ---- key sim times
  const T_TAXI0 = 62;
  const T_LINE = T_TAXI0 + taxiOut.T;
  const T_BR = T_LINE + 6;                   // brake release
  const T_LOF = T_BR + ROLL_T;
  const T_TD = T_LOF + AIR_T;
  const T_STOP = T_TD + ROLLOUT_T;
  const T_TOTAL_SIM = T_STOP + 10;
  const T_DEC = T_LOF + A_DECEL;
  const T_IGN = [16, 34];                     // TEB ignition: starboard engine, then port
  const T_CHUTE = T_TD + 1.5, T_JETT = T_TD + R1_T + 1;

  // ---- kinematics
  const kin = (tau, o = {}) => {
    o.h = 0; o.v = 0; o.a = 0; o.air = false; o.tA = -1;
    let s;
    if (tau < T_TAXI0) s = 0;
    else if (tau < T_LINE) { s = taxiOut.s(tau - T_TAXI0); o.v = taxiOut.v(tau - T_TAXI0); }
    else if (tau < T_BR) s = S_LINE;
    else if (tau < T_LOF) { const d = tau - T_BR; s = S_LINE + 0.5 * ROLL_A * d * d; o.v = ROLL_A * d; o.a = ROLL_A; }
    else if (tau < T_TD) {
      const d = tau - T_LOF;
      s = S_LOF + sAir(d); o.v = vAir(d); o.h = hAir(d); o.air = true; o.tA = d;
      o.a = (vAir(d + 0.5) - vAir(Math.max(0, d - 0.5))) / 1;
    } else if (tau < T_TD + R1_T) { const d = tau - T_TD; s = S_TD + vTD * d - 0.5 * A1 * d * d; o.v = vTD - A1 * d; o.a = -A1; }
    else { const d = Math.min(R2_T, tau - T_TD - R1_T); s = S_TD + R1_S + V_SLOW * d - 0.5 * A2 * d * d; o.v = V_SLOW - A2 * d; o.a = d < R2_T ? -A2 : 0; }
    route.at(s, o);
    o.s = s;
    return o;
  };

  const X_JETT = kin(T_JETT).x - X_ARR;      // where the chute is dropped, in the arrival frame

  // ---- time-lapse: demo seconds per sim second, piecewise log-linear in sim time
  const L0 = T_LOF;
  const LAPSE = [
    [0, 1], [T_TAXI0 - 14, 1], [T_TAXI0 - 4, 1.6], [T_TAXI0 + 4, 1.6], [T_TAXI0 + 12, 10], [T_LINE - 8, 10], [T_LINE - 1, 1],
    [L0 + 25, 1], [L0 + 50, 6], [L0 + 120, 16], [L0 + 300, 16], [L0 + 360, 5], [L0 + 410, 5], [L0 + 440, 70], [L0 + 1240, 70],
    [L0 + 1265, 5], [L0 + 1300, 5], [L0 + 1340, 16], [L0 + 1600, 16], [L0 + 1640, 6], [L0 + 1780, 6], [L0 + 1860, 16],
    [L0 + 1990, 20], [L0 + 2700, 20], [L0 + 2780, 30], [L0 + 3000, 120], [T_DEC - 200, 120], [T_DEC, 28],
    [L0 + 5950, 28], [L0 + 6100, 60], [L0 + 6800, 60], [L0 + 6950, 12], [T_TD - 60, 5], [T_TD - 22, 1],
    [T_TD + 6, 1], [T_TD + 14, 2.5], [T_STOP - 4, 2.5], [T_TOTAL_SIM, 1],
  ];
  const lx = LAPSE.map((k) => k[0]), ly = LAPSE.map((k) => Math.log(k[1]));
  const lapse = (tau) => Math.exp(interp(lx, ly, tau));
  const DT = 0.25, NT = Math.ceil(T_TOTAL_SIM / DT) + 2;
  const demTab = new Float64Array(NT);
  for (let i = 1; i < NT; i++) demTab[i] = demTab[i - 1] + DT * 0.5 * (1 / lapse((i - 1) * DT) + 1 / lapse(i * DT));
  const demOf = (tau) => { const f = Math.min(NT - 1.0001, Math.max(0, tau / DT)), i = Math.floor(f); return lerp(demTab[i], demTab[i + 1], f - i); };
  const simOf = (t) => {
    let lo = 0, hi = NT - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (demTab[m] <= t) lo = m; else hi = m; }
    return (lo + clamp01((t - demTab[lo]) / (demTab[hi] - demTab[lo] || 1))) * DT;
  };
  const total = demOf(T_TOTAL_SIM);

  // ---- configuration schedules (sim time)
  const ramp = smooth;
  // a quick pulse in demo time, so flashes show even inside a time-lapse
  const pulse = (t, tEv, len = 0.9) => { const d = t - tEv; return d < 0 || d > len ? 0 : Math.exp(-d * 5) * smooth(0, 0.04, d); };
  const dIgn = T_IGN.map(demOf), dBR = demOf(T_BR - 1.2), dRelight = [demOf(L0 + 1110), demOf(L0 + 1272)];

  const gearOf = (tau) => (tau < T_LOF + 200 ? 1 - ramp(T_LOF + 4, T_LOF + 12, tau) : ramp(T_LOF + A_GEAR, T_LOF + A_GEAR + 10, tau));
  // engine speed per side: the cart spins each engine up, TEB lights it; both run down at the end
  const spoolSide = (tau, i) => (0.25 * smooth(T_IGN[i] - 10, T_IGN[i] - 1, tau) + 0.75 * smooth(T_IGN[i], T_IGN[i] + 9, tau)) * (1 - smooth(T_TOTAL_SIM - 8, T_TOTAL_SIM, tau));
  const reheatOf = (tau) => {
    const to = ramp(T_BR - 1.5, T_BR - 0.5, tau) * (1 - ramp(T_LOF + 40, T_LOF + 45, tau));
    const heavy = 0.35 * ramp(T_LOF + 1105, T_LOF + 1112, tau) * (1 - ramp(T_LOF + 1256, T_LOF + 1262, tau)); // minimum burner, heavy on the boom
    const main = ramp(T_LOF + 1268, T_LOF + 1275, tau) * (1 - 0.3 * ramp(T_LOF + 2730, T_LOF + 2900, tau)) * (1 - ramp(T_DEC, T_DEC + 20, tau));
    return Math.max(to, heavy, main);
  };
  const powerOf = (tau) => {
    if (tau < T_TAXI0 - 1) return 0;
    if (tau < T_LINE) return 0.12 * smooth(T_TAXI0 - 1, T_TAXI0 + 1, tau) * (1 - smooth(T_LINE - 6, T_LINE - 1, tau));
    if (tau < T_LOF + 50) return smooth(T_BR - 4, T_BR - 1.5, tau);
    if (tau < T_LOF + 1265) return 1 - 0.25 * smooth(T_LOF + 50, T_LOF + 60, tau);
    if (tau < T_DEC) return 1;
    if (tau < T_TD) return 0.82 - 0.6 * smooth(T_DEC, T_DEC + 30, tau) + 0.2 * smooth(T_LOF + 6900, T_LOF + 6960, tau) - 0.3 * smooth(T_TD - 4, T_TD - 0.5, tau);
    return 0.1;
  };
  // fuel in tonnes; JP-7 drips from the tanks on the ground until they warm and seal
  const fuelOf = (tau) => interp([0, T_BR, T_LOF + 420, T_LOF + 1260, T_LOF + 2730, T_DEC, T_TD, T_TOTAL_SIM],
    [18.6, 18.4, 16.4, 36.4, 25.6, 13.4, 6.4, 6.3], tau);
  const DRY = 31.5; // empty weight with crew and sensors, tonnes (approximate)

  // tanker position relative to the SR-71's refuelling receptacle, in its heading frame [forward, up] (m)
  const TK = [
    [L0 + 260, 2600, 520], [L0 + 330, 420, 70], [L0 + 380, 34, 14], [L0 + 405, 16, 8], [L0 + 425, 10.4, 6.0],
    [L0 + 1258, 10.4, 6.0], [L0 + 1272, 40, 18], [L0 + 1300, 120, 40], [L0 + 1345, -900, 260],
  ];
  const tkF = monotone(TK.map((k) => k[0]), TK.map((k) => k[1])), tkU = monotone(TK.map((k) => k[0]), TK.map((k) => k[2]));
  const contactOf = (tau) => smooth(L0 + 418, L0 + 425, tau) * (1 - smooth(L0 + 1256, L0 + 1259, tau));

  // ---- phase boundaries (sim) and their demo times
  const simBounds = [0, T_TAXI0, L0 + 60, L0 + 1290, L0 + 1880, L0 + 2730, T_DEC, L0 + 6950, T_TOTAL_SIM];
  const bounds = simBounds.map(demOf);
  const phases = PHASES.map((p, i) => ({ ...p, t0: bounds[i], t1: bounds[i + 1] }));

  // optional inlet unstart (port inlet), in demo time
  let unstartAt = null;
  const canUnstart = (t) => { const tau = simOf(t); return tau > L0 + 2300 && tau < T_DEC - 100; };

  // inlet state for one side: spike (in), forward / aft bypass doors, suck-in doors (0..1), started, and
  // the normal shock: 0 none (subsonic), -1 standing ahead of the lip, 1 swallowed (just behind the throat)
  function inlet(mach, tau, gear, u, side) {
    const spikeN = spikeSchedule(mach);
    let fwd = Math.max(gear, smooth(1.4, 2.2, mach) * (0.45 + 0.1 * Math.sin(tau * 0.07 + side)) * (mach > 2.2 ? 1 : smooth(1.4, 2.2, mach) * 0.8));
    if (tau > T_DEC) fwd = Math.max(fwd, 0.7 * smooth(1.2, 1.6, mach) * smooth(T_DEC, T_DEC + 40, tau));
    let aft = mach < 1.6 ? 0 : mach < 2.0 ? 0.33 : mach < 2.6 ? 0.67 : 1;
    if (tau > T_DEC) aft = Math.max(aft, 0.67 * smooth(0.9, 1.3, mach));
    const suck = (1 - smooth(0.35, 0.55, mach)) * (gear > 0.5 || mach < 0.55 ? 1 : 0);
    let started = mach > 1.7 ? 1 : 0;
    let spike = spikeN;
    if (u !== null) {
      // the shock pops out of the port inlet; both spikes go forward and both forward doors open
      // (the good inlet is unstarted on purpose so the yaw stops), then both restart
      const hit = side === 1 ? 1 : smooth(0.35, 0.6, u);
      const reset = smooth(0.25, 0.9, u) * (1 - smooth(3.4, 6.2, u));
      const out = hit * (1 - smooth(3.6, 4.4, u));
      spike = lerp(spikeN, 0, Math.max(reset, side === 1 ? smooth(0, 0.25, u) * (1 - smooth(3.4, 6.2, u)) : 0));
      fwd = Math.max(fwd, reset);
      started = out > 0.5 ? 0 : started;
    }
    const shock = mach < 1 ? 0 : started ? 1 : -1;
    return { spike, fwd, aft, suck, started, shock };
  }

  const k0 = {};
  function state(tIn) {
    const t = Math.min(total, Math.max(0, tIn));
    const tau = simOf(t);
    const k = kin(tau, k0);
    const air = k.air, h = k.h, v = k.v;
    const mach = v / soundSpeed(h);
    const sigma = densityRatio(h);
    let gamma = 0;
    if (air) { const vs = climbRate(k.tA); gamma = Math.asin(Math.max(-0.3, Math.min(0.5, vs / Math.max(1, v)))); }
    const fuel = fuelOf(tau), mass = DRY + fuel;
    // angle of attack: grows with weight and falls with dynamic pressure (≈10° on approach, ≈4° at Mach 3.2)
    const alpha = air ? Math.min(14, 2130 * mass / (sigma * v * v)) * DEG : 0;
    const lofPitch = 10 * DEG, T_VR = T_LOF - 5;
    let pitch = 0;
    if (tau >= T_VR && tau < T_LOF) pitch = lofPitch * smooth(T_VR, T_LOF, tau);
    else if (air) pitch = lerp(lofPitch, gamma + alpha, smooth(0, 4, k.tA));
    else if (tau >= T_TD) pitch = 10 * DEG * (1 - smooth(T_TD + 1, T_TD + 5, tau));
    if (air) pitch = Math.min(pitch, 15 * DEG);
    if (air && tau > T_TD - 4) pitch = lerp(Math.min(pitch, 11 * DEG), 10 * DEG, smooth(T_TD - 4, T_TD, tau)); // flare

    const gear = gearOf(tau);
    const u = unstartAt !== null && t >= unstartAt && t < unstartAt + UNSTART_DUR ? t - unstartAt : null;
    const inlets = [inlet(mach, tau, gear, u, 0), inlet(mach, tau, gear, u, 1)];
    const reheatAll = reheatOf(tau), power = powerOf(tau);
    const reheat = [reheatAll, reheatAll];
    if (u !== null) reheat[1] *= smooth(5.2, 5.8, u);              // the port afterburner blows out, relit with TEB
    const rpm = [0, 1].map((i) => spoolSide(tau, i) * (0.62 + 0.38 * power));
    // yaw towards the unstarted inlet (its drag rises and thrust falls), with a roll; damped out
    let yaw = 0, bank = 0, shake = 0;
    if (u !== null) {
      const kick = smooth(0, 0.35, u) * (1 - smooth(0.5, 2.2, u));
      yaw = 5.5 * DEG * kick + 1.2 * DEG * Math.sin(u * 4.5) * smooth(0.3, 0.6, u) * (1 - smooth(1.5, 3.5, u));
      bank = -7 * DEG * smooth(0.1, 0.5, u) * (1 - smooth(0.8, 3, u));
      shake = (1 - smooth(0, 1.6, u)) * smooth(0, 0.05, u);
    }
    const split = thrustSplit(mach);
    // compressor inlet temperature (stagnation, recovery ≈ 1) and skin near the nose (recovery 0.9)
    const ciT = tempK(h) * (1 + 0.2 * mach * mach) - 273.15;
    const skinC = tempK(h) * (1 + 0.2 * 0.9 * mach * mach) - 273.15;
    const nLong = k.a / G, load = Math.hypot(1, nLong);
    const ejector = smooth(1.5, 2.4, mach), tertiary = 1 - smooth(1.1, 1.5, mach);
    const chute = tau >= T_CHUTE && tau < T_JETT ? clamp01((tau - T_CHUTE) / 3) : 0;
    const chuteGone = tau >= T_JETT ? Math.min(1, (tau - T_JETT) / 5) : 0;

    // floating origin: render the far end of the flight relative to the arrival base
    const shift = k.x > X_SWITCH ? X_ARR : 0;
    const tk = tau > L0 + 250 && tau < L0 + 1350 ? { f: tkF(tau), u: tkU(tau), contact: contactOf(tau) } : null;

    let phase = 0;
    for (let i = 0; i < phases.length; i++) if (t >= phases[i].t0) phase = i;
    const ph = phases[phase];

    return {
      t, tau, phase, phaseU: clamp01((t - ph.t0) / (ph.t1 - ph.t0)),
      heading: k.psi, yaw, alt: h, v, a: k.a, airspeed: v, mach, keas: v * Math.sqrt(sigma), gamma, alpha, pitch, bank, load, shake,
      pos: { x: k.x - shift, z: k.z }, shift, distance: k.x - lineup.x,
      wow: air ? 0 : 1, gear, rpm, power, reheat, inlets, split, ejector, tertiary,
      // TEB flashes: engine light-up, afterburner light at brake release, relights after refuelling
      teb: [pulse(t, dIgn[0]) + pulse(t, dBR) + pulse(t, dRelight[0]) + pulse(t, dRelight[1]),
        pulse(t, dIgn[1]) + pulse(t, dBR) + pulse(t, dRelight[0]) + pulse(t, dRelight[1]) + (u !== null ? pulse(u, 5.2) : 0)],
      cart: tau < T_TAXI0 - 4 ? 1 : 0, cartSpin: [0, 1].map((i) => smooth(T_IGN[i] - 10, T_IGN[i] - 7, tau) * (1 - smooth(T_IGN[i] + 2, T_IGN[i] + 5, tau))),
      leak: tau < T_LOF ? 1 : 0,
      fuel, mass, ciT, skinC, chute, chuteGone, chuteSepX: X_JETT, tanker: tk,
      unstart: u, ttd: tau - T_TD,
    };
  }

  return {
    total, phases, bounds, state, simOf, demOf, route,
    timeScale(t) { const tau = simOf(t), d = 0.02; return (simOf(t + d) - tau) / d; },
    // trajectory for the spike chart: [demo t, mach, spike]
    trace() { const out = []; const step = total / 900; for (let t = 0; t <= total; t += step) { const s = state(t); out.push([t, s.mach, s.inlets[0].spike]); } return out; },
    canUnstart,
    setUnstart(t) { unstartAt = t; },
    get unstartAt() { return unstartAt; },
    UNSTART_DUR,
    times: { T_TAXI0, T_LINE, T_BR, T_LOF, T_TD, T_STOP, T_TOTAL_SIM, T_DEC, T_CHUTE, T_JETT, T_IGN },
    debug: { AIR_S, ROLL_S, X_ARR, ROLLOUT_S, simBounds, S_LINE },
  };
}
