import { DEG, clamp01, smooth, smoother, lerp, monotone, interp } from '../../core/math.js';

// Every quantity is a pure function of time, so the timeline can be scrubbed freely.
// Positions are worked out in the carrier's frame (x towards the bow, z to starboard,
// y up from the waterline) and the carrier steams along world +X.
// Sim time τ is physical; demo time t runs faster than τ over the far-off part of the
// flight (time-lapse), so the whole sortie fits in about three minutes.

const G = 9.81;
export const KT = 1.943844, FT = 3.28084;
export const SHIP_SPEED = 7.7;     // m/s (15 kt) through the water
export const WOD = 12.86;          // wind over the deck, m/s (25 kt), blowing straight down the deck
export const DECK = 19.5;          // flight deck height above the waterline, m

// Deck layout (ship frame, metres)
export const CAT = { z: 9, start: 62, end: 156 };          // bow catapult 1: shuttle track along x
export const NOSE_GEAR_X = 4.72;                          // model x of the nose gear (launch bar)
export const JBD = { x: 44, z: 9, len: 5, width: 11 };   // jet blast deflector hinge line
export const ANGLED = { x0: -160, z0: 3, psi: 9 * DEG };  // landing-area centreline, 9° to port
export const WIRES = [50, 62, 74, 86];                    // cross-deck pendants, distance along the landing axis
const TARGET_WIRE = 2;                                    // index of the 3-wire

// Approximate CADC wing-sweep schedule (sweep vs Mach, low-to-medium altitude).
export const SCHEDULE = { mach: [0, 0.4, 0.6, 0.7, 0.8, 0.9, 1.0, 2.4], sweep: [20, 20, 25, 32, 45, 60, 68, 68] };
export const scheduledSweep = (m) => interp(SCHEDULE.mach, SCHEDULE.sweep, m);
const SWEEP_RATE = 8; // deg/s, rate limit used for the animation

export const soundSpeed = (h) => Math.sqrt(1.4 * 287.05 * (288.15 - 0.0065 * Math.min(h, 11000)));
const densityRatio = (h) => (1 - 2.2558e-5 * Math.min(h, 11000)) ** 4.256;

export const PHASES = [
  {
    id: 'deck', short: 'On deck', title: 'Parked, wings in oversweep',
    text: 'On a crowded deck the Tomcat parks with its wings at 75°, further back than they ever go in flight. In this "oversweep" position the wing trailing edges tuck over the tailplanes, cutting the span from 19.5 m to about 10 m.',
    fact: 'Length 19.1 m · span 19.5 m at 20°, 11.6 m at 68°, 10.2 m in oversweep',
  },
  {
    id: 'spread', short: 'Wings spread', title: 'Engine start and wing spread',
    text: 'The two afterburning turbofans spool up and the canopy comes down. The wings swing forward to 20°, their fully spread position, and the leading-edge slats and trailing-edge flaps drop for a low-speed launch.',
    fact: 'The high-lift slats and flaps work only with the wings fully forward.',
  },
  {
    id: 'hookup', short: 'Catapult', title: 'Onto the catapult',
    text: 'The jet taxis over the lowered blast deflector onto the bow catapult. The nose gear kneels so the launch bar drops into the shuttle, the deflector rises behind, and the pilot runs the engines up to full afterburner.',
    fact: 'A holdback fitting restrains the aircraft until the catapult fires.',
  },
  {
    id: 'launch', short: 'Launch', title: 'Catapult launch',
    text: 'The steam catapult flings around 30 t of fighter down a 94 m stroke, from standstill to about 155 kt in under three seconds. The ship steams into the wind, adding about 25 kt of wind over the deck.',
    fact: 'Off the bow, the wings at 20° give the most lift at low speed.',
  },
  {
    id: 'climb', short: 'Climb-out', title: 'Climb-out and clean-up',
    text: 'Gear and flaps come up and the afterburners come out. With the wings spread, the Tomcat has a long, slender wing: efficient lift for take-off, loiter and landing.',
    fact: 'Spread, the wingspan (19.5 m) is wider than the jet is long (19.1 m).',
  },
  {
    id: 'sweep', short: 'Sweeping back', title: 'Wings sweep back automatically',
    text: 'As speed builds, the Central Air Data Computer sweeps the wings to suit the Mach number. Sweeping back delays the shock waves and drag rise near the speed of sound, while the wing roots slide into the fixed fuselage "glove".',
    fact: 'The pilot can sweep the wings further back than the schedule, never further forward. Try Manual sweep.',
  },
  {
    id: 'dash', short: 'Supersonic', title: 'Supersonic: wings at 68°',
    text: 'Fully swept, the wings and tailplanes form a slender arrowhead with low wave drag. At high sweep the all-moving tailplanes do most of the rolling by moving in opposite directions. The Tomcat could reach Mach 2.34 at altitude.',
    fact: 'Watch for the vapour cone as the jet passes through Mach 1.',
  },
  {
    id: 'recover', short: 'Return', title: 'Slowing down, wings forward',
    text: 'Throttles back and speed brakes out. As the Mach number falls the wings come forward again. The jet descends to 800 ft and runs in along the ship\'s starboard side at around 350 kt.',
    fact: 'Both wings are mechanically linked, so they always sweep together.',
  },
  {
    id: 'pattern', short: 'Break', title: 'Overhead break and downwind',
    text: 'Over the ship the pilot rolls into a hard left break, trading speed for turn. On the downwind leg at 600 ft the gear, flaps, slats and tail hook come down.',
    fact: 'Wings back at 20°: maximum lift for a slow, controlled approach.',
  },
  {
    id: 'approach', short: 'The groove', title: 'In the groove',
    text: 'A descending left turn lines the jet up with the angled deck. The pilot flies the "meatball" of the optical landing system down a 3.5° glideslope at about 135 kt, holding a steady angle of attack.',
    fact: 'The angled deck lets a jet that misses the wires go round again without hitting aircraft parked forward.',
  },
  {
    id: 'trap', short: 'Trap', title: 'Arrested landing',
    text: 'The hook catches the target 3-wire. The pilot goes to full power at touchdown in case the hook skips the wires (a "bolter"); the wire pays out and stops the jet in under 100 m.',
    fact: 'There is no flare: carrier jets fly firmly onto the deck to make sure the hook engages.',
  },
  {
    id: 'park', short: 'Clear deck', title: 'Clear of the landing area',
    text: 'Power back to idle, the hook rises and the wire drops clear. The jet taxis forward out of the landing area, sweeping its wings into oversweep to save space, and the canopy opens.',
    fact: 'Use Manual sweep to try any wing position, or the Blueprint view to compare 20° and 68°.',
  },
];

/* ------------------------------------------------------------------ route */

// Horizontal route in the ship frame, as straight lines and left turns from the end of the catapult.
function buildRoute(start) {
  const segs = [];
  const R = 2400, Rb = 700, Rf = 760;
  const cosA = Math.cos(ANGLED.psi), sinA = Math.sin(ANGLED.psi);
  const tdAxis = WIRES[TARGET_WIRE] + 2.7;            // main gear touchdown, distance along the landing axis
  const TD = { x: ANGLED.x0 + tdAxis * cosA, z: ANGLED.z0 - tdAxis * sinA };
  const finalTurn = Math.PI + ANGLED.psi;
  // groove length so the final turn joins the downwind leg at z = start.z - 2 Rb
  const LE = (start.z - 2 * Rb + Rf * (1 + cosA) - TD.z) / sinA;
  const x0f = TD.x - Rf * sinA - LE * cosA;            // start of the final turn
  const xBreak = 250, xT1 = start.x + 6000, xT2 = -2600;
  segs.push({ id: 'A', L: xT1 - start.x });
  segs.push({ id: 'T1', R, ang: Math.PI });
  segs.push({ id: 'B', L: xT1 - xT2 });
  segs.push({ id: 'T2', R, ang: Math.PI });
  segs.push({ id: 'C', L: xBreak - xT2 });
  segs.push({ id: 'Tb', R: Rb, ang: Math.PI });
  segs.push({ id: 'D', L: xBreak - x0f });
  segs.push({ id: 'Tf', R: Rf, ang: finalTurn });
  segs.push({ id: 'E', L: LE });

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
      out.x = g.x0 + g.R * (Math.sin(p) - Math.sin(g.psi0)); out.z = g.z0 + g.R * (Math.cos(p) - Math.cos(g.psi0)); out.psi = p;
      out.k = 1 / g.R;
    } else { out.x = g.x0 + d * Math.cos(g.psi0); out.z = g.z0 - d * Math.sin(g.psi0); out.psi = g.psi0; out.k = 0; }
    return out;
  };
  const seg = Object.fromEntries(segs.map((g) => [g.id, g]));
  return { segs, seg, L: s, at, TD, tdAxis, LE };
}

/* --------------------------------------------------------------- timeline */

export function buildTimeline() {
  // ---- deck sequence before launch (sim seconds)
  const parkX = CAT.start - NOSE_GEAR_X - 26;           // behind the blast deflector
  const shuttleX = CAT.start - NOSE_GEAR_X;             // aircraft origin when hooked to the shuttle
  const T_TAXI0 = 15, T_TAXI1 = 21, T_FIRE = 26;
  const V_END = 67;                                     // speed relative to the ship at the end of the stroke
  const STROKE = CAT.end - CAT.start;
  const A_CAT = V_END * V_END / (2 * STROKE);
  const T_END = T_FIRE + V_END / A_CAT;                 // end of the stroke

  // ---- airborne route
  const start = { x: shuttleX + STROKE, z: CAT.z };
  const route = buildRoute(start);
  const S = route.seg;
  const sDecel = S.B.s0 + 6500;

  // Airspeed (m/s) and altitude (m) against distance flown
  const va = monotone(
    [0, 600, 2000, 4000, S.A.s1, S.T1.s0 + S.T1.L / 2, S.T1.s1, S.B.s0 + 2500, sDecel - 1000, sDecel, S.B.s1, S.T2.s1, S.C.s0 + 800, S.C.s1, S.Tb.s1, S.D.s1, S.Tf.s1, S.E.s1],
    [V_END + WOD, 100, 150, 200, 250, 290, 320, 400, 430, 430, 300, 210, 185, 180, 85, 75, 70, 69.4],
  );
  const glide = Math.tan(3.5 * DEG);
  const hFinal = DECK + route.LE * glide;
  const alt = monotone(
    [0, 500, 2000, S.A.s1, S.T1.s1, S.B.s0 + 4000, S.B.s1, S.T2.s1, S.C.s0 + 1800, S.C.s1, S.Tb.s1, S.D.s1, S.Tf.s1],
    [DECK, 40, 300, 1800, 5000, 5500, 4200, 600, 244, 244, 183, 183, hFinal],
  );
  const altAt = (s) => (s >= S.E.s0 ? hFinal - (s - S.E.s0) * glide : alt(s));
  // time-lapse rate against distance flown
  // ×2 while the wings sweep back and for the supersonic leg, ×5 for the return, ×1 for the run-in and break,
  // ×2 on the downwind leg and early in the final turn, ×1 again for the groove and the trap
  const lapse = (s) => 1 + smooth(1500, 3500, s) + 3 * smooth(sDecel, sDecel + 1500, s) - 4 * smooth(S.C.s0 - 800, S.C.s0 + 1000, s)
    + smooth(S.Tb.s1 - 300, S.Tb.s1 + 200, s) - smooth(S.Tf.s0 + 0.45 * S.Tf.L, S.Tf.s0 + 0.65 * S.Tf.L, s);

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

  // ---- after touchdown
  const T_TD = T_END + airTau;
  const vTD = vRel(route.L);
  const STOP_DIST = 95;
  const A_TRAP = vTD * vTD / (2 * STOP_DIST);
  const T_STOP = T_TD + vTD / A_TRAP;
  const T_TOTAL_SIM = T_STOP + 19;

  // ---- demo-time mapping (demo = sim before launch and after touchdown)
  const D_END = T_END, D_TD = T_END + airDem;
  const simOf = (t) => {
    if (t <= D_END) return t;
    if (t >= D_TD) return T_TD + (t - D_TD);
    return T_END + lookup(demArr, t - D_END, tauArr);
  };
  const demOf = (tau) => {
    if (tau <= T_END) return tau;
    if (tau >= T_TD) return D_TD + (tau - T_TD);
    return D_END + lookup(tauArr, tau - T_END, demArr);
  };
  const total = demOf(T_TOTAL_SIM);

  // ---- engine / configuration schedules (sim time)
  const tauAt = (s) => T_END + tauOfS(s);
  const T_BREAK = tauAt(S.Tb.s0), T_DOWNWIND = tauAt(S.D.s0), T_FINAL = tauAt(S.Tf.s0);
  const T_DECEL = tauAt(sDecel);

  // ---- per-sample tables: sweep (rate limited) and bank (smoothed)
  const DT = 0.05, NT = Math.ceil(T_TOTAL_SIM / DT) + 2;
  const sweepTab = new Float32Array(NT), bankTab = new Float32Array(NT), bankRaw = new Float32Array(NT);

  const kin = (tau) => {
    // returns ship-frame position, heading, ground speed (rel ship), longitudinal accel, altitude, curvature
    const o = { x: parkX, z: CAT.z, psi: 0, v: 0, a: 0, h: DECK, k: 0, s: -1, onDeck: true };
    if (tau < T_TAXI1) {
      const u = smooth(T_TAXI0, T_TAXI1, tau);
      o.x = parkX + 26 * u;
      o.v = 26 * 6 * u * (1 - u) / (T_TAXI1 - T_TAXI0) * (tau > T_TAXI0 && tau < T_TAXI1 ? 1 : 0);
    } else if (tau < T_FIRE) { o.x = shuttleX; }
    else if (tau < T_END) {
      const d = tau - T_FIRE;
      o.x = shuttleX + 0.5 * A_CAT * d * d; o.v = A_CAT * d; o.a = A_CAT;
    } else if (tau < T_TD) {
      const s = sOfTau(tau - T_END);
      route.at(s, o);
      o.s = s; o.v = vRel(s); o.h = altAt(s); o.onDeck = false;
      const h = 0.05;
      o.a = (vRel(sOfTau(tau - T_END + h)) - vRel(sOfTau(Math.max(0, tau - T_END - h)))) / (2 * h);
    } else {
      const d = Math.min(tau, T_STOP) - T_TD;
      let axis = route.tdAxis + vTD * d - 0.5 * A_TRAP * d * d;
      o.v = tau < T_STOP ? vTD - A_TRAP * d : 0;
      o.a = tau < T_STOP ? -A_TRAP : 0;
      axis -= 1.5 * smooth(T_STOP + 0.2, T_STOP + 1.6, tau); // wire pulls the jet back a little
      const cosA = Math.cos(ANGLED.psi), sinA = Math.sin(ANGLED.psi);
      o.x = ANGLED.x0 + axis * cosA; o.z = ANGLED.z0 - axis * sinA; o.psi = ANGLED.psi;
      // taxi clear: a gentle right turn forward out of the landing area
      const u = smoother(T_STOP + 4, T_STOP + 12, tau);
      if (u > 0) {
        const Rt = 47, dpsi = (28 * u) / Rt, p0 = ANGLED.psi, p = p0 - dpsi;
        o.x -= Rt * (Math.sin(p) - Math.sin(p0)); o.z -= Rt * (Math.cos(p) - Math.cos(p0)); o.psi = p;
        o.v = 28 * 30 * (u ** 2) * (1 - u) ** 2 / 8; // taxi speed (derivative of the smootherstep)
      }
    }
    return o;
  };

  const machOf = (k) => (k.onDeck ? 0 : va(k.s) / soundSpeed(k.h));
  let sw = 75;
  for (let i = 0; i < NT; i++) {
    const tau = i * DT;
    const k = kin(tau);
    let cmd;
    if (tau < 8) cmd = 75;
    else if (tau < T_TD) cmd = k.onDeck ? 20 : scheduledSweep(machOf(k));
    else cmd = tau > T_STOP + 8 ? 75 : 20;
    const step = SWEEP_RATE * DT;
    sw += Math.max(-step, Math.min(step, cmd - sw));
    sweepTab[i] = sw;
    bankRaw[i] = k.onDeck ? 0 : -Math.max(-80 * DEG, Math.min(80 * DEG, Math.atan(k.v * k.v * k.k / G))); // left turns bank negative
  }
  const sig = 0.9 / DT, RB = Math.ceil(sig * 3);
  for (let i = 0; i < NT; i++) {
    let sw2 = 0, sv = 0;
    for (let k = -RB; k <= RB; k++) {
      const j = Math.min(NT - 1, Math.max(0, i + k)); const w = Math.exp(-(k * k) / (2 * sig * sig));
      sw2 += w; sv += w * bankRaw[j];
    }
    bankTab[i] = sv / sw2;
  }
  const table = (arr, tau) => { const f = Math.min(NT - 1.001, Math.max(0, tau / DT)); const i = Math.floor(f); return lerp(arr[i], arr[i + 1], f - i); };

  // ---- phase boundaries (sim) and their demo times
  let tSweep0 = T_END + 2, tDash = T_END + 30;
  for (let i = 0; i < NT; i++) { const tau = i * DT; if (tau > T_END + 3 && sweepTab[i] > 20.3) { tSweep0 = tau; break; } }
  for (let i = 0; i < NT; i++) { const tau = i * DT; if (tau > tSweep0 && sweepTab[i] > 67.9) { tDash = tau; break; } }
  const simBounds = [0, 7, T_TAXI0, T_FIRE, T_END + 2.2, Math.max(T_END + 6, tSweep0 - 1), tDash, T_DECEL, T_BREAK, T_FINAL, T_TD, T_STOP + 1.6, T_TOTAL_SIM];
  const bounds = simBounds.map(demOf);
  const phases = PHASES.map((p, i) => ({ ...p, t0: bounds[i], t1: bounds[i + 1] }));

  function state(tIn) {
    const t = Math.min(total, Math.max(0, tIn));
    const tau = simOf(t);
    const k = kin(tau);
    const air = !k.onDeck;
    const h = air ? k.h : DECK;
    const vaNow = air ? va(k.s) : Math.hypot(k.v * Math.cos(k.psi) + WOD, k.v * Math.sin(k.psi));
    const mach = vaNow / soundSpeed(h);
    // climb angle
    let gamma = 0;
    if (air) {
      const ds = 2;
      gamma = Math.atan2(altAt(k.s + ds) - altAt(Math.max(0, k.s - ds)), 2 * ds);
    }
    const bank = table(bankTab, tau);
    const nNormal = 1 / Math.max(0.2, Math.cos(bank));
    // angle of attack: grows with load factor and falls with dynamic pressure
    const alpha = air ? Math.min(12, Math.max(1, 50570 * nNormal / (densityRatio(h) * vaNow * vaNow))) * DEG : 0;
    const rotate = smooth(T_END - 0.1, T_END + 1.4, tau); // rotation off the bow
    const kneel = smooth(T_TAXI1, T_TAXI1 + 1.5, tau) * (1 - smooth(T_FIRE, T_FIRE + 0.25, tau));
    let pitch;
    if (!air && tau < T_TD) pitch = -2.85 * DEG * kneel;
    else if (air) pitch = (gamma + alpha) * rotate;
    else pitch = (gamma + 7.2 * DEG) * (1 - smooth(T_TD, T_TD + 0.7, tau)); // nose comes down after the trap
    const ttd = tau - T_TD;
    const height = air ? h : DECK;

    // configuration
    const gear = air ? (tau < T_DOWNWIND ? 1 - smooth(T_END + 2, T_END + 6, tau) : smooth(T_DOWNWIND + 1, T_DOWNWIND + 5, tau)) : 1;
    const flap = tau < T_DOWNWIND ? smooth(13.5, 15.5, tau) * (1 - smooth(T_END + 6, T_END + 10, tau)) : smooth(T_DOWNWIND + 2, T_DOWNWIND + 6, tau) * (1 - smooth(T_STOP + 2, T_STOP + 5, tau));
    const hook = smooth(T_DOWNWIND + 3, T_DOWNWIND + 6, tau) * (1 - smooth(T_STOP + 2.2, T_STOP + 4, tau));
    const speedbrake = smooth(T_DECEL, T_DECEL + 2, tau) * (1 - smooth(tauAt(S.T2.s0 + 3000), tauAt(S.T2.s0 + 4500), tau));
    const canopy = (1 - smooth(4.5, 7, tau)) + smooth(T_TOTAL_SIM - 6, T_TOTAL_SIM - 3, tau);
    const launchBar = smooth(T_TAXI1 - 0.6, T_TAXI1 + 0.6, tau) * (1 - smooth(T_END, T_END + 0.4, tau));
    const jbd = smooth(T_TAXI1 + 1, T_TAXI1 + 3.5, tau) * (1 - smooth(T_END + 3, T_END + 6, tau));
    // engines: rpm 0..1 (idle ≈ 0.68), afterburner 0..1
    const spool = smooth(2.5, 7, tau) * (1 - smooth(T_TOTAL_SIM - 5, T_TOTAL_SIM, tau));
    let power = 0.0;
    if (tau < T_TAXI0) power = 0;
    else if (tau < T_TAXI1) power = 0.25 * (1 - smooth(T_TAXI1 - 1.5, T_TAXI1, tau)) * smooth(T_TAXI0 - 0.5, T_TAXI0 + 0.8, tau);
    else if (tau < T_END) power = smooth(T_FIRE - 3, T_FIRE - 2.2, tau);
    else if (tau < T_DECEL) power = 1 - 0.15 * smooth(T_END + 8, T_END + 11, tau) * (1 - smooth(tauAt(2600), tauAt(3600), tau));
    else if (tau < T_BREAK) power = smooth(tauAt(S.T2.s0 + 2000), tauAt(S.C.s0), tau) * 0.7;
    else if (tau < T_DOWNWIND) power = 0.05;
    else if (tau < T_TD) power = 0.7 + 0.08 * smooth(T_FINAL, T_FINAL + 8, tau);
    else power = 1 - smooth(T_STOP + 0.5, T_STOP + 1.5, tau) + 0.12 * smooth(T_STOP + 4, T_STOP + 5, tau) * (1 - smooth(T_STOP + 11, T_STOP + 13, tau));
    const ab = tau < T_DECEL
      ? smooth(T_FIRE - 1.4, T_FIRE - 0.8, tau) * (1 - smooth(T_END + 6, T_END + 8, tau)) + smooth(tauAt(3000), tauAt(4200), tau) * (1 - smooth(T_DECEL - 1, T_DECEL, tau))
      : 0;
    const rpm = spool * (0.68 + 0.32 * power);

    // loads
    const nLong = k.a / G;
    const load = Math.hypot(air ? nNormal : 1, nLong);

    // arresting gear and catapult
    const wire = tau >= T_TD && tau < T_STOP + 2.2 ? (tau < T_STOP + 1.6 ? 1 : 1 - smooth(T_STOP + 1.6, T_STOP + 2.2, tau)) : 0;
    const shuttle = tau < T_FIRE ? CAT.start : tau < T_END ? CAT.start + (k.x - shuttleX) : CAT.end - (CAT.end - CAT.start) * smooth(T_END + 1, T_END + 9, tau);
    const steam = smooth(T_FIRE, T_FIRE + 0.3, tau) * (1 - smooth(T_END + 1, T_END + 8, tau));

    const sweep = table(sweepTab, tau);
    const shipX = SHIP_SPEED * tau;

    let phase = 0;
    for (let i = 0; i < phases.length; i++) if (t >= phases[i].t0) phase = i;
    const ph = phases[phase];

    return {
      t, tau, phase, phaseU: clamp01((t - ph.t0) / (ph.t1 - ph.t0)),
      x: k.x, z: k.z, heading: k.psi, alt: height, v: k.v, a: k.a,
      pos: { x: shipX + k.x, z: k.z }, shipX,
      airspeed: vaNow, mach, gamma, alpha, pitch, bank: bank, load,
      wow: air ? 0 : 1, sweep, gear, flap, hook, speedbrake, canopy, launchBar, kneel, jbd,
      rpm, power, ab, wire, shuttle, steam, ttd, s: k.s,
    };
  }

  return {
    total, phases, bounds, state, simOf, demOf, route,
    timeScale(t) { const tau = simOf(t), d = 0.02; return (simOf(t + d) - tau) / d; },
    // trajectory for the sweep-schedule chart: [demo t, mach, sweep]
    trace() { const out = []; for (let t = 0; t <= total; t += 0.25) { const s = state(t); out.push([t, s.mach, s.sweep]); } return out; },
    debug: { T_END, T_TD, T_STOP, T_TOTAL_SIM, airTau, airDem, route, simBounds, vTD, A_CAT, A_TRAP },
  };
}
