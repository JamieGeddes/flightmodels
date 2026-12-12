import { DEG, clamp01, smooth, smoother, lerp, monotone, interp } from '../../core/math.js';
import { DECK, SKI, VL_SPOTS, rampHeight, rampSlope } from '../../core/carrier.js';

// Every quantity is a pure function of time, so the timeline can be scrubbed freely.
// Positions are worked out in the ship's frame (x towards the bow, z to starboard, y up from the
// waterline) and the ship steams along world +X. The aircraft's origin sits on the ground under the
// main wheels' axle line (see model.js), so `alt` is the height of the surface under the main wheels.
// Sim time τ is physical; demo time t runs faster over the circuit (time-lapse).

const G = 9.81;
export const KT = 1.943844, FT = 3.28084;
export const SHIP_SPEED = 7.7;     // m/s (15 kt) through the water
export const WOD = 12.86;          // wind over the deck, m/s (25 kt), straight down the deck
export const MAIN_X = -1.5;        // model x of the main wheels

// Thrust in the jet-borne (STOVL) configuration at full power, lbf (Rolls-Royce LiftSystem figures),
// and the engine's own dry thrust with the fan declutched. The weight is a representative landing weight.
export const THRUST = { fan: 20000, nozzle: 18000, rollPost: 1950, dry: 28000 };
export const W_LBF = 38500;        // about 17.5 t

// Nozzle angle schedule against airspeed in jet-borne flight (deg; 0 = straight back, 90 = straight down),
// and an illustrative corridor of usable nozzle angles for each airspeed (kt).
const SCHED = { kt: [0, 25, 40, 60, 90, 120, 150, 180], noz: [90, 90, 88, 80, 62, 40, 18, 0] };
export const nozzleSchedule = (kt) => interp(SCHED.kt, SCHED.noz, kt);
export const CORRIDOR = { kt: [0, 40, 80, 120, 160, 200, 250], lo: [78, 62, 34, 8, 0, 0, 0], hi: [95, 95, 95, 82, 58, 34, 12] };

const soundSpeed = (h) => Math.sqrt(1.4 * 287.05 * (288.15 - 0.0065 * Math.min(h, 11000)));

export const PHASES = [
  {
    id: 'deck', short: 'On deck', title: 'Parked on deck, engine start',
    text: 'The F-35B waits at the take-off spot with every door shut, looking much like the conventional F-35A. The canopy comes down and the single Pratt & Whitney F135 engine winds up.',
    fact: 'Length 15.6 m · span 10.7 m · height 4.4 m',
  },
  {
    id: 'stovl', short: 'STOVL mode', title: 'STOVL mode selected',
    text: 'At the press of a button the doors open: the big lift-fan door behind the cockpit, the auxiliary inlet above the engine, the fan\'s lower doors and the roll-post doors under the wings. A clutch couples the lift fan to the engine through a driveshaft and the fan spins up.',
    fact: 'The lift fan is 1.27 m across, with two stages turning in opposite directions.',
  },
  {
    id: 'sto', short: 'Ski-jump', title: 'Short take-off off the ski-jump',
    text: 'Brakes off at full power. After a run of about 150 m the 12° ramp throws the jet upwards, so it leaves the bow climbing even though it is far below wing-borne flying speed. As it reaches the ramp, the rear nozzle swivels down and the fan takes more of the weight.',
    fact: 'A ski-jump lets a STOVL jet take off heavier, or at a lower speed, than from a flat deck.',
  },
  {
    id: 'convert', short: 'Conversion', title: 'Conversion to wing-borne flight',
    text: 'As speed builds the wing takes over the lift. The nozzle swings back to straight aft, the clutch lets go, the lift fan winds down and the doors close flush. The gear comes up.',
    fact: 'With the doors shut the F-35B flies like a conventional fighter, up to Mach 1.6.',
  },
  {
    id: 'cruise', short: 'Circuit', title: 'Circuit around the ship',
    text: 'A wide left-hand circuit: downwind at 1,000 ft on the ship\'s port side, then a turn back towards the stern, descending to 500 ft. The engine now delivers all its thrust through the rear nozzle.',
    fact: 'Played as a time-lapse (up to 6×).',
  },
  {
    id: 'return', short: 'Decelerating', title: 'Conversion to jet-borne flight',
    text: 'Below 250 kt the doors open again and the clutch re-engages the fan. The jet slows along a decelerating approach parallel to the ship, off its port side. As the wing loses lift the nozzle rotates down, until fan, nozzle and roll posts carry the whole weight.',
    fact: 'The nozzle can point slightly forward of vertical, to 95°, to help slow down.',
  },
  {
    id: 'vl', short: 'Vertical landing', title: 'Hover and vertical landing',
    text: 'The jet holds a hover alongside, matching the ship\'s speed, then slides sideways over the deck to its landing spot and sinks onto it. Then the fan is declutched, the doors close, the nozzle returns to straight aft and the engine shuts down.',
    fact: 'In the hover: fan about 20,000 lbf, nozzle about 18,000 lbf, roll posts about 1,950 lbf each.',
  },
];

/* ------------------------------------------------------------------ route */

// Horizontal route in the ship frame, as straight lines and left turns from the top of the ski-jump
// to a point astern of the hover position, on the port side.
function buildRoute(start, endX, endZ, LE) {
  const R1 = 1800;
  const LA = 4000;
  const zAfterT1 = start.z - 2 * R1;
  const R2 = (endZ - zAfterT1) / 2;
  const LB = start.x + LA + LE - endX;
  const segs = [
    { id: 'A', L: LA }, { id: 'T1', R: R1, ang: Math.PI }, { id: 'B', L: LB }, { id: 'T2', R: R2, ang: Math.PI }, { id: 'E', L: LE },
  ];
  let s = 0, x = start.x, z = start.z, psi = 0;
  for (const g of segs) {
    g.s0 = s; g.x0 = x; g.z0 = z; g.psi0 = psi;
    if (g.R) {
      g.L = g.R * g.ang;
      x += g.R * (Math.sin(psi + g.ang) - Math.sin(psi)); z += g.R * (Math.cos(psi + g.ang) - Math.cos(psi)); psi += g.ang;
    } else { x += g.L * Math.cos(psi); z -= g.L * Math.sin(psi); }
    s += g.L; g.s1 = s;
  }
  const at = (sIn, out) => {
    const sc = Math.min(Math.max(sIn, 0), s);
    let g = segs[segs.length - 1];
    for (const h of segs) if (sc <= h.s1) { g = h; break; }
    const d = sc - g.s0;
    if (g.R) {
      const p = g.psi0 + d / g.R;
      out.x = g.x0 + g.R * (Math.sin(p) - Math.sin(g.psi0)); out.z = g.z0 + g.R * (Math.cos(p) - Math.cos(g.psi0)); out.psi = p; out.k = 1 / g.R;
    } else { out.x = g.x0 + d * Math.cos(g.psi0); out.z = g.z0 - d * Math.sin(g.psi0); out.psi = g.psi0; out.k = 0; }
    return out;
  };
  return { segs, seg: Object.fromEntries(segs.map((g) => [g.id, g])), L: s, at };
}

/* --------------------------------------------------------------- timeline */

export function buildTimeline() {
  // ---- on deck (sim seconds)
  const SPOT = VL_SPOTS[2];
  const X_M0 = 17;                                      // main wheels at the take-off position
  const RUN = SKI.x1 - X_M0;                            // to the top of the ramp
  const A_RUN = 4.4;                                    // m/s², about 0.45 g
  const T_STOVL = 12, T_ROLL = 24;
  const T_EXIT = T_ROLL + Math.sqrt(2 * RUN / A_RUN);
  const V_EXIT = A_RUN * (T_EXIT - T_ROLL);             // relative to the ship
  const T_RAMP = T_ROLL + Math.sqrt(2 * (SKI.x0 - X_M0) / A_RUN);

  // ---- approach and hover geometry
  const H_HOVER = DECK + 18;                            // about 60 ft above the deck
  const Z_ALONG = -60;                                  // hover alongside, off the port deck edge
  const X_HOVER = SPOT[0] - MAIN_X;                     // origin x with the main wheels over the spot
  const V_E = 15, A_DEC = 1.5;                          // closing speed at the end of the route, deceleration
  const D_DEC = V_E * V_E / (2 * A_DEC), T_DEC = V_E / A_DEC;
  const V0_E = 129, VEND = V_E + WOD;                   // airspeed at the start of the final leg (250 kt) and at its end
  const LE = (V0_E * V0_E - VEND * VEND) / (2 * A_DEC);

  const start = { x: SKI.x1 - MAIN_X, z: SKI.z };
  const route = buildRoute(start, X_HOVER - D_DEC, Z_ALONG, LE);
  const S = route.seg;

  // airspeed (m/s) against distance: a spline up to the final leg, then a steady deceleration
  const vaSpline = monotone(
    [0, 1500, S.A.s1 - 800, S.T1.s1, S.B.s1 - 3000, S.B.s1, S.E.s0],
    [V_EXIT + WOD, 82, 150, 150, 150, V0_E, V0_E],
  );
  const va = (s) => (s <= S.E.s0 ? vaSpline(s) : Math.sqrt(Math.max(VEND * VEND, V0_E * V0_E - 2 * A_DEC * (s - S.E.s0))));
  const h0 = DECK + SKI.height;
  const altAt = monotone(
    [0, 40, 120, 400, 1200, 2600, S.A.s1, S.B.s1 - 3000, S.B.s1, S.E.s0 + 1000, S.E.s1 - 1500, S.E.s1],
    [h0, h0 + 7, h0 + 14, h0 + 30, 120, 300, 300, 300, 150, 145, 50, H_HOVER],
  );
  // time-lapse rate against distance: ×6 downwind, ×3 in the final turn, easing to ×1 late in the approach
  const lapse = (s) => 1 + 5 * smooth(2500, 4000, s) - 3 * smooth(S.B.s1 - 3000, S.B.s1, s) - 2 * smooth(S.E.s0 + 1500, S.E.s1 - 1200, s);

  // integrate sim time and demo time along the route
  const DS = 2, NS = Math.ceil(route.L / DS) + 1;
  const sArr = new Float64Array(NS), tauArr = new Float64Array(NS), demArr = new Float64Array(NS);
  const pt = {};
  const vRel = (s) => { route.at(s, pt); return va(s) - WOD * Math.cos(pt.psi); };
  for (let i = 1; i < NS; i++) {
    const s0 = (i - 1) * DS, s1 = Math.min(route.L, i * DS);
    sArr[i] = s1;
    const dtau = (s1 - s0) / ((vRel(s0) + vRel(s1)) / 2);
    tauArr[i] = tauArr[i - 1] + dtau;
    demArr[i] = demArr[i - 1] + dtau / ((lapse(s0) + lapse(s1)) / 2);
  }
  const airTau = tauArr[NS - 1], airDem = demArr[NS - 1];
  const search = (arr, v) => { let lo = 0, hi = NS - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m; } return lo; };
  const lookup = (arr, v, out) => { const i = search(arr, v), k = clamp01((v - arr[i]) / (arr[i + 1] - arr[i] || 1)); return lerp(out[i], out[i + 1], k); };
  const sOfTau = (tau) => lookup(tauArr, tau, sArr);
  const tauOfS = (s) => lookup(sArr, s, tauArr);
  const tauAt = (s) => T_EXIT + tauOfS(s);

  // ---- after the route: deceleration to the hover, translation and vertical landing
  const T_E1 = T_EXIT + airTau;                         // end of the route
  const T_ARR = T_E1 + T_DEC;                           // hovering alongside
  const T_TR0 = T_ARR + 3, T_TR1 = T_TR0 + 10;          // sideways over the deck
  const T_VL0 = T_TR1 + 3, T_VL = 14, T_TD = T_VL0 + T_VL;
  const T_TOTAL_SIM = T_TD + 24;

  // ---- demo-time mapping (demo = sim before the ramp and after the route)
  const D_TD = T_EXIT + airDem;
  const simOf = (t) => (t <= T_EXIT ? t : t >= D_TD ? T_E1 + (t - D_TD) : T_EXIT + lookup(demArr, t - T_EXIT, tauArr));
  const demOf = (tau) => (tau <= T_EXIT ? tau : tau >= T_E1 ? D_TD + (tau - T_E1) : T_EXIT + lookup(tauArr, tau - T_EXIT, demArr));
  const total = demOf(T_TOTAL_SIM);

  // ---- events along the route
  const sAtKt = (kt, s0, s1) => { let lo = s0, hi = s1; const up = va(s1) > va(s0); for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if ((va(m) * KT < kt) === up) lo = m; else hi = m; } return lo; };
  const T_DECLUTCH = tauAt(sAtKt(186, 0, S.A.s1 - 800));
  const T_SHUT0 = T_DECLUTCH + 3, T_SHUT1 = T_SHUT0 + 3.5; // doors close once the fan has stopped
  const T_E0 = tauAt(S.E.s0);
  const T_OPEN0 = T_E0 + 2, T_CLUTCH = T_E0 + 6;
  const T_GEARDN = tauAt(sAtKt(200, S.E.s0, S.E.s1));
  const T_B0 = tauAt(S.B.s0), T_B1 = tauAt(S.B.s1);

  // ---- kinematics: ship-frame position, heading, speed along the heading, height of the surface
  // under the main wheels, path curvature, sideways acceleration and the distance along the route
  const kin = (tau) => {
    const o = { x: X_M0 - MAIN_X, z: SKI.z, psi: 0, v: 0, a: 0, h: DECK, k: 0, aLat: 0, s: -1, onDeck: true, ramp: 0 };
    if (tau < T_EXIT) {
      if (tau > T_ROLL) { const d = tau - T_ROLL; o.x += 0.5 * A_RUN * d * d; o.v = A_RUN * d; o.a = A_RUN; }
      const xm = o.x + MAIN_X;
      o.h = DECK + rampHeight(xm); o.ramp = rampSlope(xm);
    } else if (tau < T_E1) {
      const s = sOfTau(tau - T_EXIT);
      route.at(s, o);
      o.s = s; o.v = vRel(s); o.h = altAt(s); o.onDeck = false;
      const e = 0.05;
      o.a = (vRel(sOfTau(tau - T_EXIT + e)) - vRel(sOfTau(Math.max(0, tau - T_EXIT - e)))) / (2 * e);
    } else {
      o.onDeck = false; o.s = route.L;
      const d = Math.min(tau, T_ARR) - T_E1;
      o.x = X_HOVER - D_DEC + V_E * d - 0.5 * A_DEC * d * d;
      o.v = tau < T_ARR ? V_E - A_DEC * d : 0;
      o.a = tau < T_ARR ? -A_DEC : 0;
      // sideways over the deck: smootherstep in z, with its acceleration for the bank
      const span = SPOT[1] - Z_ALONG, Tt = T_TR1 - T_TR0, u = clamp01((tau - T_TR0) / Tt);
      o.z = Z_ALONG + span * smoother(T_TR0, T_TR1, tau);
      o.aLat = tau > T_TR0 && tau < T_TR1 ? span * (120 * u ** 3 - 180 * u ** 2 + 60 * u) / (Tt * Tt) : 0;
      // vertical landing: no sink rate at the start, about 1.9 m/s at touchdown
      const w = clamp01((tau - T_VL0) / T_VL);
      o.h = tau < T_TD ? DECK + (H_HOVER - DECK) * (1 - (3 * w * w - w * w * w) / 2) : DECK;
      o.onDeck = tau >= T_TD;
    }
    return o;
  };

  // ---- bank, smoothed
  const DT = 0.05, NT = Math.ceil(T_TOTAL_SIM / DT) + 2;
  const bankRaw = new Float32Array(NT), bankTab = new Float32Array(NT);
  for (let i = 0; i < NT; i++) {
    const k = kin(i * DT);
    bankRaw[i] = k.onDeck ? 0 : -Math.max(-75 * DEG, Math.min(75 * DEG, Math.atan(k.v * k.v * k.k / G))) + Math.atan(k.aLat / G);
  }
  const sig = 0.8 / DT, RB = Math.ceil(sig * 3);
  for (let i = 0; i < NT; i++) {
    let sw = 0, sv = 0;
    for (let k = -RB; k <= RB; k++) { const j = Math.min(NT - 1, Math.max(0, i + k)), w = Math.exp(-(k * k) / (2 * sig * sig)); sw += w; sv += w * bankRaw[j]; }
    bankTab[i] = sv / sw;
  }
  const table = (arr, tau) => { const f = Math.min(NT - 1.001, Math.max(0, tau / DT)); const i = Math.floor(f); return lerp(arr[i], arr[i + 1], f - i); };

  // ---- phases
  const simBounds = [0, T_STOVL, T_ROLL, T_EXIT + 3, T_SHUT1 + 1, T_E0, T_ARR, T_TOTAL_SIM];
  const bounds = simBounds.map(demOf);
  const phases = PHASES.map((p, i) => ({ ...p, t0: bounds[i], t1: bounds[i + 1] }));

  // ---- configuration schedules (sim time); each door 0 shut, 1 open
  const open = (a, b, c, d, tau) => smooth(a, b, tau) * (1 - smooth(c, d, tau));
  const TDn = T_TD;
  const doors = (tau, lag) => tau < T_E0
    ? open(T_STOVL + 0.5 + lag, T_STOVL + 4 + lag, T_SHUT0 + lag, T_SHUT1 + lag, tau)
    : open(T_OPEN0 + lag, T_OPEN0 + 3.5 + lag, TDn + 9 + lag, TDn + 12 + lag, tau);
  const clutchAt = (tau) => tau < T_E0
    ? open(T_STOVL + 4, T_STOVL + 5.5, T_DECLUTCH, T_DECLUTCH + 0.6, tau)
    : open(T_CLUTCH, T_CLUTCH + 1.5, TDn + 5, TDn + 5.6, tau);
  const fanAt = (tau) => tau < T_E0
    ? open(T_STOVL + 4.5, T_STOVL + 8.5, T_DECLUTCH, T_DECLUTCH + 3, tau)
    : open(T_CLUTCH + 0.5, T_CLUTCH + 4.5, TDn + 5, TDn + 9, tau);

  function state(tIn) {
    const t = Math.min(total, Math.max(0, tIn));
    const tau = simOf(t);
    const k = kin(tau);
    const air = !k.onDeck;
    const vaNow = air ? (k.s < route.L ? va(k.s) : k.v + WOD) : k.v + WOD;
    const kt = vaNow * KT;
    const mach = vaNow / soundSpeed(k.h);

    // climb angle and vertical speed
    const e = 0.05, hp = kin(tau + e).h, hm = kin(Math.max(0, tau - e)).h;
    const vs = (hp - hm) / (tau + e - Math.max(0, tau - e));
    const gamma = air ? Math.atan2(vs, Math.max(5, vaNow)) : 0;

    // lift fan, doors and nozzle
    const clutch = clutchAt(tau), fan = fanAt(tau);
    const upperDoor = doors(tau, 0), auxDoor = doors(tau, 0.4), lowerDoor = doors(tau, 0.8), rollDoor = doors(tau, 1.0);
    let nozzle;
    if (tau < T_ROLL) nozzle = 60 * open(T_STOVL + 1, T_STOVL + 3, T_STOVL + 6.5, T_STOVL + 8.5, tau) + 10 * smooth(T_STOVL + 6.5, T_STOVL + 8.5, tau);
    else if (tau < T_EXIT) nozzle = lerp(10, nozzleSchedule((V_EXIT + WOD) * KT), smooth(T_RAMP, T_EXIT, tau));
    else if (tau < T_E1) nozzle = nozzleSchedule(kt) * (tau < T_E0 ? 1 : clutch);
    else if (tau < T_TD) nozzle = nozzleSchedule(kt) + 5 * Math.sin(Math.PI * clamp01((tau - T_E1) / T_DEC));
    else nozzle = 90 * (1 - smooth(TDn + 6, TDn + 9, tau));
    const vane = clutch > 0 ? Math.min(35, Math.max(0, (90 - nozzle) * 0.4)) * fan : 0; // fan exhaust tilted aft

    // share of the weight carried by the wing; the rest is jet-borne
    const wingShare = air ? 1 - clutch * (1 - smooth(30, 175, kt)) : 0;

    // engine: spool 0..1 (running), power 0..1
    const spool = smooth(4, 10, tau) * (1 - smooth(TDn + 12, TDn + 17, tau));
    let power;
    if (tau < T_STOVL) power = 0;
    else if (tau < T_ROLL) power = 0.1 * smooth(T_STOVL, T_STOVL + 2, tau) + 0.9 * smooth(T_ROLL - 1.6, T_ROLL - 0.4, tau);
    else if (tau < T_B0) power = 1 - 0.2 * smooth(T_DECLUTCH, T_DECLUTCH + 4, tau) - 0.05 * smooth(tauAt(S.T1.s0), tauAt(S.T1.s0 + 600), tau);
    else if (tau < T_E0) power = 0.75 - 0.4 * smooth(T_B1 - 25, T_B1 - 12, tau);
    else if (tau < T_TD) power = 0.35 + 0.5 * (1 - wingShare) * smooth(T_CLUTCH, T_CLUTCH + 4, tau) + 0.07 * smooth(T_E0 + 2, T_E0 + 10, tau);
    else power = 0.92 - 0.82 * smooth(TDn + 0.6, TDn + 2.5, tau);
    const rpm = spool * (0.65 + 0.35 * power);

    // thrusts (lbf): the fan only turns with the clutch in; roll posts bleed fan air from the engine
    const run = spool * power;
    const fanT = THRUST.fan * fan * run;
    const nozT = lerp(THRUST.dry, THRUST.nozzle, fan) * run;
    const rollCmd = (1 - wingShare) * air * (0.35 * Math.sin(tau * 1.3) + 0.2 * Math.sin(tau * 3.1 + 1)) + 2.5 * table(bankTab, tau + 0.4) - 2.5 * table(bankTab, tau);
    const rollBase = THRUST.rollPost * rollDoor * fan * run;
    const rollL = rollBase * (1 + Math.max(-0.4, Math.min(0.4, rollCmd))), rollR = rollBase * (1 - Math.max(-0.4, Math.min(0.4, rollCmd)));
    const jetLift = (fanT * Math.cos(vane * DEG) + nozT * Math.sin(nozzle * DEG) + rollL + rollR) / W_LBF;

    // attitude
    const bank = table(bankTab, tau);
    const nNormal = 1 / Math.max(0.25, Math.cos(bank));
    const alpha = air ? Math.min(10, Math.max(1, 56250 * nNormal * wingShare / (vaNow * vaNow))) * DEG : 0;
    let pitch;
    if (!air && tau < T_EXIT) pitch = k.ramp;
    else if (air && tau < T_E1) pitch = lerp(SKI.angle, lerp(4 * DEG, gamma + alpha, wingShare), smooth(T_EXIT, T_EXIT + 2.5, tau));
    else if (air) pitch = 4 * DEG + 2.5 * DEG * Math.sin(Math.PI * clamp01((tau - T_E1) / T_DEC));
    else pitch = 4 * DEG * (1 - smooth(TDn, TDn + 0.8, tau));

    const gear = air ? (tau < T_GEARDN ? 1 - smooth(T_EXIT + 6, T_EXIT + 10, tau) : smooth(T_GEARDN, T_GEARDN + 4, tau)) : 1;
    const canopy = (1 - smooth(3, 6, tau)) + smooth(TDn + 17, TDn + 20, tau);
    const flaperon = clutch * (1 - smooth(110, 175, kt)) * (air ? 1 : 0.4 + 0.6 * smooth(T_ROLL - 3, T_ROLL - 1, tau)) * (1 - smooth(TDn + 1, TDn + 4, tau));

    const shipX = SHIP_SPEED * tau;
    let phase = 0;
    for (let i = 0; i < phases.length; i++) if (t >= phases[i].t0) phase = i;
    const ph = phases[phase];

    return {
      t, tau, phase, phaseU: clamp01((t - ph.t0) / (ph.t1 - ph.t0)),
      x: k.x, z: k.z, heading: k.psi, alt: k.h, v: k.v, a: k.a, vs,
      pos: { x: shipX + k.x, z: k.z }, shipX,
      airspeed: vaNow, mach, gamma, alpha, pitch, bank, load: Math.hypot(air ? nNormal : 1, k.a / G),
      wow: air ? 0 : 1, gear, canopy, flaperon,
      clutch, fan, upperDoor, auxDoor, lowerDoor, rollDoor, nozzle, vane,
      spool, power, rpm, fanT, nozT, rollL, rollR, wingShare, jetLift, ttd: tau - T_TD, s: k.s,
    };
  }

  return {
    total, phases, bounds, state, simOf, demOf, route,
    timeScale(t) { const tau = simOf(t), d = 0.02; return (simOf(t + d) - tau) / d; },
    // for the nozzle chart: [demo t, airspeed kt, nozzle angle]
    trace() { const out = []; for (let t = 0; t <= total; t += 0.25) { const s = state(t); out.push([t, s.airspeed * KT, s.nozzle]); } return out; },
    debug: { T_ROLL, T_RAMP, T_EXIT, V_EXIT, T_DECLUTCH, T_E0, T_E1, T_ARR, T_TD, T_TOTAL_SIM, airTau, airDem, LE, simBounds },
  };
}
