import { DEG, clamp01, smooth, lerp, monotone, interp } from '../../core/math.js';
import { AIRPORT } from '../../core/airport.js';

// Every quantity is a pure function of time, so the timeline can be scrubbed freely.
// The sortie is one route along the ground: taxi out, a straight track across the ocean, taxi in.
// Departure and arrival use the same airport model. The far side of the ocean is brought back to
// the origin (a floating origin, switched mid-ocean at cruise altitude) so both airports render at
// x = 0 and positions stay small enough for 32-bit GPU maths.
// Sim time τ is physical (about 3 h 20 min); demo time t runs much faster over the climb, cruise and
// descent (time-lapse), so the flight fits in a few minutes.

const G = 9.81;
export const KT = 1.943844, FT = 3.28084;

// Reference chord for CG and centre of pressure: the wing root chord, 27.66 m, leading edge 21.57 m
// aft of the nose (approximate figures from published simulation data).
export const CHORD = { le: 21.57, len: 27.66 };

// Speeds (m/s true airspeed, still air)
const VR = 100.3;                      // rotation, 195 kt
const VLOF = 110;                      // lift-off, about 215 kt
const ROLL_A = 2.6;                    // take-off acceleration with full reheat
const V_TAXI = 12;

// International Standard Atmosphere, troposphere and lower stratosphere
export const tempK = (h) => (h < 11000 ? 288.15 - 0.0065 * h : 216.65);
export const soundSpeed = (h) => Math.sqrt(1.4 * 287.05 * tempK(h));
export const densityRatio = (h) => (h < 11000 ? (1 - 2.2558e-5 * h) ** 4.256 : 0.2971 * Math.exp(-(h - 11000) / 6341.6));

// Approximate permitted CG range (% of the reference chord) against Mach. Figures are representative,
// not taken from a flight manual: the band moves aft by about 6% of the chord (some 1.7 m) by Mach 2.
export const CG_LIMITS = {
  mach: [0, 0.6, 0.9, 1.1, 1.5, 2.0, 2.2],
  fwd: [51.5, 51.8, 52.6, 54.0, 56.0, 57.2, 57.4],
  aft: [54.5, 54.8, 55.6, 57.0, 58.6, 59.6, 59.8],
};
// Centre of pressure: moves aft through the transonic region and settles about 2 m further back.
const cpOf = (m) => interp([0, 0.85, 1.0, 1.2, 1.5, 1.8, 2.05], [53.1, 53.4, 54.6, 56.6, 58.0, 58.7, 59.0], m);
// CG schedules: fuel goes aft a little behind the centre of pressure while accelerating, and forward
// ahead of it while slowing down, so the two separate briefly and come back together.
const cgAccel = (m) => interp([0, 0.9, 1.15, 1.5, 1.8, 2.02], [53.5, 53.7, 54.6, 56.6, 58.0, 58.8], m);
const cgDecel = (m) => interp([0, 0.75, 1.0, 1.3, 1.7, 2.02], [53.0, 53.2, 54.4, 56.5, 58.3, 58.8], m);

export const PHASES = [
  {
    id: 'gate', short: 'Start-up', title: 'Engine start: visor down, nose to 5°',
    text: 'Towed off the stand, Concorde starts its four Olympus 593 engines. Parked, the nose is up and the glazed visor raised over the windscreen. For taxiing the visor slides down into the nose and the whole nose droops 5° so the pilots can see the ground over the long forebody.',
    fact: 'Length 61.66 m · span 25.6 m · first flight 2 March 1969',
  },
  {
    id: 'taxi', short: 'Taxi', title: 'Taxi out with the nose at 5°',
    text: 'The pilots sit almost 38 m ahead of the main wheels, so they steer wide round the turns. The fuel load sets the centre of gravity at about 53.5% of the wing root chord for take-off, just ahead of the main gear.',
    fact: 'Some 95 t of fuel: more than half the take-off weight of 185 t.',
  },
  {
    id: 'takeoff', short: 'Take-off', title: 'Take-off with reheat',
    text: 'Reheat (afterburning) lights on all four engines for about 20% more thrust. Rotation comes at about 195 kt and the aircraft lifts off at about 215 kt, nose high. Reheat is cancelled around 500 ft and power is cut back to reduce noise over the ground.',
    fact: 'The secondary nozzle "buckets" sit at 21° for take-off and every subsonic speed below about Mach 0.55.',
  },
  {
    id: 'climb', short: 'Climb', title: 'Subsonic climb: nose and visor up',
    text: 'Clean of the airport the nose comes up to 0°, then the visor rises to fair the windscreen into a smooth, sharp nose. Concorde climbs at subsonic speed, over the ocean, to about 28,000 ft and Mach 0.95.',
    fact: 'Visor up and nose at 0° is the supersonic configuration; with the visor down the forward view is far better.',
  },
  {
    id: 'transonic', short: 'Transonic', title: 'Reheat relit: through Mach 1 to Mach 2',
    text: 'Reheat comes back on at Mach 0.95 to push through the high drag of the transonic region, and off again at Mach 1.7. As the Mach number rises the centre of pressure moves aft by about 2 m; the flight engineer pumps fuel from the forward trim tanks to the tail tank to move the CG after it. Above about Mach 1.3 the intake ramps lower to keep the shock waves in place in front of the engines.',
    fact: 'Moving fuel trims the aircraft without deflecting the elevons, which would add drag.',
  },
  {
    id: 'cruise', short: 'Mach 2', title: 'Cruise at Mach 2.02',
    text: 'Concorde cruise-climbs from about 50,000 ft towards 60,000 ft as it burns fuel, at 1,150 kt true airspeed. Friction with the thin air heats the skin to over 100 °C at the nose, and the fuselage grows longer as it heats; a gap opened on the flight-deck panel that closed again on the ground.',
    fact: 'The hot fuselage stretches by roughly 15-30 cm (sources differ). Cruise speed was limited to Mach 2.02 to save the airframe.',
  },
  {
    id: 'descent', short: 'Descent', title: 'Deceleration and descent',
    text: 'Throttles back well before the coast. As the aircraft slows, fuel moves forward again ahead of the centre of pressure, the ramps open up and the buckets close back to 21°. Subsonic, the visor comes down and later the nose drops to 5°.',
    fact: 'Deceleration from Mach 2 starts some 200 nautical miles out, so the sonic boom stays offshore.',
  },
  {
    id: 'approach', short: 'Approach', title: 'Approach: nose at 12.5°, high angle of attack',
    text: 'The ogival delta wing has no flaps or slats. At low speed it makes lift by flying at a high angle of attack, nose up some 10-11°, where vortices roll up over the sharp leading edges. To see past the raised nose the pilots droop it to 12.5°.',
    fact: 'Approach at about 160 kt on a 3° glideslope; the main gear touches first, well behind the pilots.',
  },
  {
    id: 'landing', short: 'Landing', title: 'Touchdown and reverse thrust',
    text: 'The main wheels touch, the nose comes down and the buckets close behind the inboard and outboard engines to reverse the jet. Reverse is cancelled at low speed; the nose goes back to 5° to taxi.',
    fact: 'In reverse the buckets swing to 73°, across the jet pipe, and turn the exhaust forward.',
  },
  {
    id: 'taxiin', short: 'Taxi in', title: 'Taxi in and shut down',
    text: 'Concorde turns off the runway and taxis to its stand. On shutdown the nose comes up to 0° and the visor rises again, ready to be parked.',
    fact: 'Press B for the blueprint view: nose straight and nose drooped against a reference drawing.',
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

// Distance along a straight-ish path with a trapezoidal speed profile: speed V, acceleration A.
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

  // ---- airborne profile against time since lift-off: true airspeed (m/s) and altitude (m)
  const AIR = [
    // τA      v     h
    [0, VLOF, 0],
    [8, 114, 25],
    [22, 122, 150],      // ~500 ft: reheat off
    [45, 132, 380],      // noise-abatement cutback
    [100, 150, 1300],
    [220, 200, 3800],
    [420, 255, 6800],
    [600, 288, 8500],    // M 0.95 at 28,000 ft: reheat on
    [700, 300, 9000],
    [1000, 410, 11800],
    [1340, 502, 14000],  // M 1.7: reheat off
    [1720, 590, 15500],  // M 2.0, 51,000 ft
    [1850, 596, 15800],
    [8900, 596, 17900],  // end of cruise climb, 58,700 ft: deceleration starts
    [9150, 560, 17300],
    [9500, 420, 15000],
    [9850, 290, 11200],
    [10400, 232, 6600],
    [10850, 175, 3200],
    [11150, 128, 1200],
    [11330, 92, 470],    // join the 3° glideslope at about 1,500 ft
    [11380, 86, 230],
    [11415, 83, 45],
    [11423, 82, 12],
    [11428, 81.5, 0.6],
    [11429.3, 81.4, 0],
  ];
  const tA = AIR.map((r) => r[0]);
  const vAir = monotone(tA, AIR.map((r) => r[1]));
  const hAir = monotone(tA, AIR.map((r) => r[2]));
  const AIR_T = tA[tA.length - 1];
  const A_DECEL = 8900, A_GS = 11330;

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
  const T_VR = VR / ROLL_A;
  const vTD = vAir(AIR_T);
  const X_EXIT = AIRPORT.links[1], R_EXIT = 60, V_EXIT = 15;
  const ROLLOUT_S = X_EXIT - R_EXIT;      // end of the roll-out, metres past the arrival threshold

  // ---- the route
  const STAND_DEP = AIRPORT.stands[3], STAND_ARR = AIRPORT.stands[1];
  const start = { x: STAND_DEP, z: AIRPORT.standZ + 20, psi: -90 * DEG };   // towed off the stand, facing the taxiway
  const lineup = { x: AIRPORT.links[0] + RT };
  const TD_X = 420;                        // touchdown, metres past the arrival threshold
  const longStraight = (ROLL_S + AIR_S) + (ROLLOUT_S - TD_X);
  const segs = [
    { L: (TW - RT) - start.z },            // to the taxiway
    { R: RT, ang: -90 * DEG },             // right, heading west
    { L: start.x - RT - AIRPORT.links[0] - RT },
    { R: RT, ang: 90 * DEG },              // left, onto the link
    { L: -TW - 2 * RT },
    { R: RT, ang: 90 * DEG },              // left, lined up on the runway
    { id: 'track', L: longStraight },      // take-off roll, the flight, roll-out
    { R: R_EXIT, ang: 90 * DEG },          // left off the runway
    { L: -TW - R_EXIT - RT },
    { R: RT, ang: 90 * DEG },              // left, heading west on the taxiway
    { L: X_EXIT - RT - (STAND_ARR + RT) },
    { R: RT, ang: -90 * DEG },             // right, onto the stand
    { L: (TW - RT) - AIRPORT.standZ },       // up to the stand
  ];
  const route = buildRoute(start, segs);
  const trackSeg = segs[6];
  const S_LINE = trackSeg.s0, S_LOF = S_LINE + ROLL_S, S_TD = S_LOF + AIR_S, S_EXIT = trackSeg.s1;
  // where the far threshold lies in the departure frame, and the floating-origin switch
  const X_ARR = lineup.x + (S_TD - S_LINE) - TD_X;
  const X_SWITCH = X_ARR / 2;

  const taxiOut = trapezoid(S_LINE, V_TAXI, 0.6);
  const rollOutA = (vTD * vTD - V_EXIT * V_EXIT) / (2 * (S_EXIT - S_TD));
  const ROLLOUT_T = (vTD - V_EXIT) / rollOutA;
  const taxiInL = route.L - S_EXIT;
  // taxi in: start at V_EXIT, settle to taxi speed, stop at the stand
  const taxiIn = (() => {
    const A = 0.5, tSlow = (V_EXIT - V_TAXI) / A, dSlow = (V_EXIT + V_TAXI) / 2 * tSlow, tStop = V_TAXI / A, dStop = V_TAXI * tStop / 2;
    const cruise = (taxiInL - dSlow - dStop) / V_TAXI, T = tSlow + cruise + tStop;
    return {
      T,
      s(t) {
        t = Math.min(Math.max(t, 0), T);
        if (t < tSlow) return V_EXIT * t - 0.5 * A * t * t;
        if (t < tSlow + cruise) return dSlow + V_TAXI * (t - tSlow);
        const u = T - t; return taxiInL - 0.5 * A * u * u;
      },
      v(t) { t = Math.min(Math.max(t, 0), T); return t < tSlow ? V_EXIT - A * t : t < tSlow + cruise ? V_TAXI : A * (T - t); },
    };
  })();

  // ---- key sim times
  const T_TAXI0 = 16;
  const T_LINE = T_TAXI0 + taxiOut.T;
  const T_BR = T_LINE + 5;                 // brake release
  const T_LOF = T_BR + ROLL_T;
  const T_TD = T_LOF + AIR_T;
  const T_EXIT = T_TD + ROLLOUT_T;
  const T_STAND = T_EXIT + taxiIn.T;
  const T_TOTAL_SIM = T_STAND + 14;
  const T_DEC = T_LOF + A_DECEL;
  const T_GS = T_LOF + A_GS;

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
    } else if (tau < T_EXIT) { const d = tau - T_TD; s = S_TD + vTD * d - 0.5 * rollOutA * d * d; o.v = vTD - rollOutA * d; o.a = -rollOutA; }
    else { const d = tau - T_EXIT; s = S_EXIT + taxiIn.s(d); o.v = taxiIn.v(d); }
    route.at(s, o);
    o.s = s;
    return o;
  };

  // ---- time-lapse: demo seconds per sim second, piecewise log-linear in sim time
  const LAPSE = [
    [0, 1], [T_TAXI0 + 4, 1], [T_TAXI0 + 12, 8], [T_LINE - 8, 8], [T_LINE - 1, 1],
    [T_LOF + 20, 1], [T_LOF + 45, 6], [T_LOF + 100, 14], [T_LOF + 560, 24], [T_LOF + 640, 32], [T_LOF + 1700, 36],
    [T_LOF + 1900, 280], [T_DEC - 300, 280], [T_DEC, 70], [T_LOF + 10600, 70], [T_LOF + 11000, 20], [T_TD - 70, 5],
    [T_TD - 28, 1], [T_TD + 12, 1], [T_TD + 20, 2.5], [T_EXIT, 2.5], [T_EXIT + 8, 10], [T_STAND - 10, 10], [T_STAND - 2, 1], [T_TOTAL_SIM, 1],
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
  const ramp = (a, b, tau) => smooth(a, b, tau);
  // visor: 1 = up (faired over the windscreen); nose: droop angle in degrees
  const visorOf = (tau) => 1 - ramp(7, 10, tau) + ramp(T_LOF + 100, T_LOF + 104, tau) - ramp(T_LOF + 10880, T_LOF + 10884, tau) + ramp(T_TOTAL_SIM - 6, T_TOTAL_SIM - 2, tau);
  const noseOf = (tau) => 5 * ramp(10, 14, tau) - 5 * ramp(T_LOF + 55, T_LOF + 61, tau) + 5 * ramp(T_LOF + 10980, T_LOF + 10986, tau)
    + 7.5 * ramp(T_LOF + 11140, T_LOF + 11148, tau) - 7.5 * ramp(T_TD + 22, T_TD + 29, tau) - 5 * ramp(T_TOTAL_SIM - 13, T_TOTAL_SIM - 7, tau);
  const gearOf = (tau) => (tau < T_LOF + 200 ? 1 - ramp(T_LOF + 5, T_LOF + 13, tau) : ramp(T_LOF + 11160, T_LOF + 11170, tau));
  const reheatOf = (tau) => ramp(T_BR - 2.5, T_BR - 0.8, tau) * (1 - ramp(T_LOF + 21, T_LOF + 23, tau))
    + ramp(T_LOF + 600, T_LOF + 603, tau) * (1 - ramp(T_LOF + 1338, T_LOF + 1341, tau));
  const spool = (tau) => smooth(2, 12, tau) * (1 - smooth(T_TOTAL_SIM - 9, T_TOTAL_SIM - 1, tau));
  const powerOf = (tau) => {
    if (tau < T_TAXI0 - 1) return 0;
    if (tau < T_LINE) return 0.12 * smooth(T_TAXI0 - 1, T_TAXI0 + 1, tau) * (1 - smooth(T_LINE - 6, T_LINE - 1, tau));
    if (tau < T_LOF + 30) return smooth(T_BR - 4, T_BR - 1.5, tau);
    if (tau < T_DEC) return 1 - 0.3 * smooth(T_LOF + 43, T_LOF + 47, tau) * (1 - smooth(T_LOF + 120, T_LOF + 135, tau)) - 0.08 * smooth(T_LOF + 1720, T_LOF + 1800, tau);
    if (tau < T_LOF + 11000) return 0.92 - 0.8 * smooth(T_DEC, T_DEC + 40, tau) + 0.15 * smooth(T_LOF + 10500, T_LOF + 10700, tau);
    if (tau < T_TD) return 0.27 + 0.3 * smooth(T_LOF + 11150, T_LOF + 11300, tau) - 0.5 * smooth(T_TD - 4, T_TD - 0.5, tau);
    return 0.07 + 0.7 * smooth(T_TD + 2, T_TD + 4, tau) * (1 - smooth(T_TD + 17, T_TD + 21, tau)) + 0.06 * smooth(T_EXIT - 4, T_EXIT, tau) * (1 - smooth(T_STAND - 5, T_STAND, tau));
  };
  const reverseOf = (tau) => smooth(T_TD + 1, T_TD + 2.5, tau) * (1 - smooth(T_TD + 21, T_TD + 23, tau));
  const fuelOf = (tau) => interp([0, T_BR, T_LOF, T_LOF + 1720, T_DEC, T_TD, T_TOTAL_SIM], [96.2, 95.4, 94.0, 66, 32, 12.6, 12.2], tau);
  const DRY = 90; // operating weight with passengers, tonnes (approximate)

  // ---- phase boundaries (sim) and their demo times
  const simBounds = [0, T_TAXI0, T_LINE - 2, T_LOF + 35, T_LOF + 600, T_LOF + 1720, T_DEC, T_LOF + 11100, T_TD, T_EXIT, T_TOTAL_SIM];
  const bounds = simBounds.map(demOf);
  const phases = PHASES.map((p, i) => ({ ...p, t0: bounds[i], t1: bounds[i + 1] }));

  const k0 = {};
  function state(tIn) {
    const t = Math.min(total, Math.max(0, tIn));
    const tau = simOf(t);
    const k = kin(tau, k0);
    const air = k.air;
    const h = k.h;
    const v = k.v;
    const mach = v / soundSpeed(h);
    let gamma = 0;
    if (air) { const vs = climbRate(k.tA); gamma = Math.asin(Math.max(-0.3, Math.min(0.5, vs / Math.max(1, v)))); }
    const fuel = fuelOf(tau), mass = DRY + fuel;
    // angle of attack: grows with weight and falls with dynamic pressure (≈13.5° on approach, ≈3° at Mach 2)
    const alpha = air ? Math.min(15, 93300 * (mass / 105) / (densityRatio(h) * v * v)) * DEG : 0;
    const lofPitch = 12 * DEG;
    let pitch = 0;
    if (tau >= T_BR + T_VR && tau < T_LOF) pitch = lofPitch * smooth(T_BR + T_VR, T_LOF, tau);
    else if (air) pitch = lerp(lofPitch, gamma + alpha, smooth(0, 4, k.tA));
    else if (tau >= T_TD) {
      const tdPitch = 10.5 * DEG;
      pitch = tdPitch * (1 - smooth(T_TD + 1.5, T_TD + 6.5, tau)); // nose comes down onto the runway
    }
    if (air) pitch = Math.min(pitch, 16 * DEG);
    if (air && tau > T_TD - 4) pitch = lerp(Math.min(pitch, 11 * DEG), 10.5 * DEG, smooth(T_TD - 4, T_TD, tau)); // flare

    const reheat = reheatOf(tau), power = powerOf(tau), rev = reverseOf(tau);
    const rpm = spool(tau) * (0.6 + 0.4 * Math.max(power, rev * 0.8));
    // secondary nozzle buckets: 21° below Mach 0.55, opening to 0° by Mach 1.1; 73° in reverse
    const bucket = lerp(21 * (1 - smooth(0.55, 1.1, mach)), 73, rev);
    // intake: the ramps lower above about Mach 1.3; the spill door opens near Mach 2 and while slowing down
    const ramps = smooth(1.3, 2.0, mach);
    const spill = 0.5 * smooth(1.75, 2.0, mach) * (tau < T_DEC ? 1 : 0) + (tau >= T_DEC ? 0.6 * smooth(1.2, 1.6, mach) * smooth(T_DEC, T_DEC + 60, tau) : 0);
    const cg = tau < T_DEC ? cgAccel(mach) : cgDecel(mach);
    const cp = cpOf(mach);
    const gear = gearOf(tau);
    const visor = visorOf(tau), nose = noseOf(tau);
    const tempC = tempK(h) * (1 + 0.2 * 0.95 * mach * mach) - 273.15; // stagnation temperature at the nose (recovery 0.95)
    const nLong = k.a / G;
    const load = Math.hypot(1, nLong);

    // floating origin: render the far side of the ocean relative to the arrival airport
    const shift = k.x > X_SWITCH ? X_ARR : 0;
    const height = h;

    let phase = 0;
    for (let i = 0; i < phases.length; i++) if (t >= phases[i].t0) phase = i;
    const ph = phases[phase];

    return {
      t, tau, phase, phaseU: clamp01((t - ph.t0) / (ph.t1 - ph.t0)),
      heading: k.psi, alt: height, v, a: k.a, airspeed: v, mach, gamma, alpha, pitch, bank: 0, load,
      pos: { x: k.x - shift, z: k.z }, shift, distance: k.x - lineup.x,
      wow: air ? 0 : 1, gear, visor, nose, rpm, power, reheat, reverse: rev, bucket, ramps, spill,
      cg, cp, fuel, mass, trimAft: clamp01((cg - 53) / 6), tempC, ttd: tau - T_TD,
    };
  }

  return {
    total, phases, bounds, state, simOf, demOf, route,
    timeScale(t) { const tau = simOf(t), d = 0.02; return (simOf(t + d) - tau) / d; },
    // trajectory for the CG chart: [demo t, mach, cg, cp]
    trace() { const out = []; const step = total / 900; for (let t = 0; t <= total; t += step) { const s = state(t); out.push([t, s.mach, s.cg, s.cp]); } return out; },
    debug: { T_TAXI0, T_LINE, T_BR, T_LOF, T_TD, T_EXIT, T_STAND, T_TOTAL_SIM, T_DEC, AIR_S, ROLL_S, X_ARR, rollOutA, simBounds, S_LINE, S_EXIT },
  };
}
