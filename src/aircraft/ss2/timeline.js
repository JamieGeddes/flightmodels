import { DEG, clamp01, smooth, lerp, monotone, interp } from '../../core/math.js';

// Every quantity is a pure function of time, so the timeline can be scrubbed freely.
// The flight from release to the start of the glide is integrated once, up front, as a point mass
// (rocket thrust, drag, gravity and a commanded flight-path angle) and stored as tables; the mated
// climb and the glide home follow prescribed speed and height profiles along a ground route.
// Sim time τ is physical; demo time t runs faster than τ over the long climb and the glide
// (time-lapse), so the whole flight fits in a few minutes.
//
// World frame: x east, z south, y up from the runway. Heading ψ is measured from +x, turning left
// (north) positive, as in the other packages. Heights for the atmosphere are above sea level:
// the spaceport's runway sits at ELEV.

const G = 9.81;
export const FT = 3.28084, KT = 1.943844;
export const ELEV = 1400;                                  // runway elevation above sea level, m (about 4,600 ft)
export const RUNWAY = { x0: -1830, x1: 1830, z: 0, width: 61 }; // 3.66 km x 61 m (12,000 x 200 ft)

/* ---------------------------------------------------------------- atmosphere */

// 1976 US Standard Atmosphere, interpolated in log density between layer boundaries.
const ATM_H = [0, 11000, 20000, 32000, 47000, 51000, 71000, 86000, 120000];
const ATM_T = [288.15, 216.65, 216.65, 228.65, 270.65, 270.65, 214.65, 186.95, 186.95];
const ATM_LNR = [1.225, 0.3639, 0.08891, 0.01322, 0.001427, 0.0008615, 0.00006421, 0.000006958, 0.0000000222].map(Math.log);
export const density = (h) => Math.exp(interp(ATM_H, ATM_LNR, h));
export const soundSpeed = (h) => Math.sqrt(1.4 * 287.05 * interp(ATM_H, ATM_T, h));

/* ----------------------------------------------------------- vehicle numbers */

export const H_RELEASE = 13700;     // release height above sea level, m (about 45,000 ft)
const V_RELEASE = 165;              // carrier true airspeed at release, m/s (about Mach 0.55)
const M0 = 13150;                   // SpaceShipTwo at release, kg
const M_PROP = 5800;                // hybrid motor propellant (nitrous oxide and solid fuel), kg
const T_MAX = 260e3;                // motor thrust at ignition, N; it falls through the burn
const IGNITE = 3.5;                 // s after release
export const BURN = 60;             // motor burn, s
const GAMMA_UP = 86 * DEG;          // flight-path angle at the end of the pull-up
const PULL_T = 30;                  // pull-up duration, s
const UNLOCK_MACH = 1.4;            // feather unlocked at this Mach number in the boost
export const FEATHER_DEG = 60;      // feather angle
const RAISE_DELAY = 6, RAISE_T = 14;  // after burn-out
const LOWER_T = 20;                 // feather lowering, s
export const H_LOWER = 17000;       // feather lowered descending through this height above sea level
const CDA_CLEAN = 1.9;              // reference area x drag coefficient (at Cd = 1)
const CDA_FEATHER = 62;             // extra drag area with the feather fully raised, m²
const GLIDE_GAMMA = -9 * DEG;       // flight-path angle after the pull-out
const PULLOUT_DELAY = 10, PULLOUT_T = 32;
const BELLY = -12 * DEG;            // fuselage pitch while feathered (falling belly-first)
export const MASS_BURNOUT = M0 - M_PROP;

// Each model turns about its own pivot: SpaceShipTwo about its centre of gravity, the carrier about
// WK_PIVOT. MATE is SpaceShipTwo's origin in the carrier's frame while they fly together.
export const SS2_CG = { x: -0.3, y: 1.9 };
export const WK_PIVOT = { x: 0, y: 3.6 };
export const MATE = { x: 1.5, y: 1.0 };
const MAIN_X = -0.6; // SpaceShipTwo's main wheels

// World offset of SpaceShipTwo's origin from the carrier's, for a carrier attitude
function mateOffset(heading, pitch, bank, out) {
  const rx = MATE.x + SS2_CG.x - WK_PIVOT.x, ry = MATE.y + SS2_CG.y - WK_PIVOT.y; // SS2 pivot from the carrier's pivot
  const cb = Math.cos(bank), sb = Math.sin(bank), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const y1 = ry * cb, z1 = ry * sb;
  const x2 = rx * cp - y1 * sp, y2 = rx * sp + y1 * cp;
  const ch = Math.cos(heading), sh = Math.sin(heading);
  const dx = WK_PIVOT.x + x2 - SS2_CG.x, dy = WK_PIVOT.y + y2 - SS2_CG.y; // back from the pivot to the origin (unrotated)
  out.x = dx * ch + z1 * sh; out.z = -dx * sh + z1 * ch; out.y = dy;
  return out;
}
// Height of the origin that puts the main wheels on the ground, for a nose-up pitch (turning about the CG)
const wheelLift = (pitch) => -(MAIN_X - SS2_CG.x) * Math.sin(pitch) + SS2_CG.y * Math.cos(pitch) - SS2_CG.y;

// clean drag coefficient against Mach (transonic rise)
const cdOf = (m) => interp([0, 0.8, 1.05, 1.2, 2, 3.5], [0.22, 0.24, 0.55, 0.52, 0.38, 0.3], m);

/* ------------------------------------------------------------------- routes */

// Horizontal route of straight lines and turns: segs [{ L } | { R, ang }] (ang > 0 turns left).
function buildRoute(start, segsIn) {
  const segs = segsIn.map((g) => ({ ...g }));
  let s = 0, x = start.x, z = start.z, psi = start.psi;
  for (const g of segs) {
    g.s0 = s; g.x0 = x; g.z0 = z; g.psi0 = psi;
    if (g.R) {
      g.L = g.R * Math.abs(g.ang);
      const sg = Math.sign(g.ang);
      x += sg * g.R * (Math.sin(psi + g.ang) - Math.sin(psi)); z += sg * g.R * (Math.cos(psi + g.ang) - Math.cos(psi)); psi += g.ang;
    } else { x += g.L * Math.cos(psi); z -= g.L * Math.sin(psi); }
    s += g.L; g.s1 = s;
  }
  const at = (sIn, out) => {
    const sc = Math.min(Math.max(sIn, 0), s);
    let g = segs[segs.length - 1];
    for (const h of segs) if (sc <= h.s1) { g = h; break; }
    const d = sc - g.s0;
    if (g.R) {
      const sg = Math.sign(g.ang), p = g.psi0 + sg * d / g.R;
      out.x = g.x0 + sg * g.R * (Math.sin(p) - Math.sin(g.psi0)); out.z = g.z0 + sg * g.R * (Math.cos(p) - Math.cos(g.psi0)); out.psi = p;
    } else { out.x = g.x0 + d * Math.cos(g.psi0); out.z = g.z0 - d * Math.sin(g.psi0); out.psi = g.psi0; }
    if (sIn > s) { out.x += (sIn - s) * Math.cos(out.psi); out.z -= (sIn - s) * Math.sin(out.psi); } // straight on past the end
    return out;
  };
  // curvature (left positive), eased in and out over ±w metres so the bank rolls in smoothly
  const curvature = (sIn, w) => {
    let k = 0;
    for (const g of segs) if (g.R) k += Math.sign(g.ang) / g.R * (smooth(g.s0 - w, g.s0 + w, sIn) - smooth(g.s1 - w, g.s1 + w, sIn));
    return k;
  };
  return { segs, L: s, at, curvature };
}

// Distance-to-time tables along a route, for a speed profile v(s) and time-lapse rate.
function timeTable(L, vOf, ds = 5) {
  const N = Math.ceil(L / ds) + 1;
  const sA = new Float64Array(N), tA = new Float64Array(N);
  for (let i = 1; i < N; i++) {
    const s0 = (i - 1) * ds, s1 = Math.min(L, i * ds);
    sA[i] = s1;
    tA[i] = tA[i - 1] + (s1 - s0) / ((vOf(s0) + vOf(s1)) / 2);
  }
  return { sA, tA, N, T: tA[N - 1] };
}
function search(arr, v, n = arr.length) { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m; } return lo; }
function lookup(xs, v, ys) { const i = search(xs, v), k = clamp01((v - xs[i]) / (xs[i + 1] - xs[i] || 1)); return lerp(ys[i], ys[i + 1], k); }

/* ----------------------------------------------------------------- phases */

export const PHASES = [
  {
    id: 'takeoff', short: 'Take-off', title: 'Mated take-off',
    text: 'SpaceShipTwo has no engine for take-off. It hangs under the centre wing of its carrier, WhiteKnightTwo: a four-jet, twin-fuselage aircraft with a 43 m wing. The pair take off together from the desert spaceport.',
    fact: 'SpaceShipTwo: 18.3 m long, about 13 t at release · WhiteKnightTwo: 43 m span, four turbofans',
  },
  {
    id: 'climb', short: 'Climb', title: 'Climb to 45,000 ft',
    text: 'The carrier spends most of an hour climbing to about 45,000 ft (13.7 km), above most of the atmosphere\'s mass. Starting the rocket here saves the fuel it would take to fight thick, low air.',
    fact: 'At release the air is a quarter as dense as at sea level, and well below freezing (about -57 °C).',
  },
  {
    id: 'boost', short: 'Boost', title: 'Release, ignition and pull-up',
    text: 'The hooks open and SpaceShipTwo drops clear. A few seconds later the hybrid rocket lights: liquid nitrous oxide burning a solid rubbery fuel. The pilots pull up to nearly vertical and the ship goes supersonic within seconds.',
    fact: 'The feather is unlocked at Mach 1.4 in the climb, but must stay down: the locks are the only thing holding it in transonic flight.',
  },
  {
    id: 'feather', short: 'Feather up', title: 'Burn-out: the feather rises',
    text: 'After about a minute the motor burns out at around Mach 3, still climbing steeply. Now the actuators swing the whole tail (the twin booms, fins and the rear of the wing) up 60° about a hinge line across the wing.',
    fact: 'Up here the air is too thin to matter, so the change in shape costs nothing.',
  },
  {
    id: 'apogee', short: 'Apogee', title: 'Coasting over the top',
    text: 'With the motor out, ship and passengers fall freely together: a few minutes of weightlessness. The ship coasts up to about 87 km, above the US 50-mile (80 km) astronaut line, and small thrusters turn it belly-down for the fall.',
    fact: 'Unity\'s spaceflights peaked between about 83 and 90 km.',
  },
  {
    id: 'reentry', short: 'Re-entry', title: 'Feathered re-entry',
    text: 'Falling back at up to Mach 3, the feathered ship meets the atmosphere belly-first, like a shuttlecock. Drag on the raised tail sits behind the centre of gravity in the flow, so any tilt is turned back: the ship keeps its high-drag attitude with no pilot input.',
    fact: 'Drag, not heat shielding, does the work: the ship slows to below the speed of sound before the thick air. Try the Forces view (F).',
  },
  {
    id: 'glide', short: 'Glide', title: 'Feather down, glide home',
    text: 'At about 17 km the feather swings back down and locks, and SpaceShipTwo becomes a glider again. The pilots dive to pick up flying speed, pull out and glide back towards the spaceport.',
    fact: 'From release to landing, Unity\'s spaceflights took about 14 minutes.',
  },
  {
    id: 'landing', short: 'Landing', title: 'Approach and landing',
    text: 'A wide turn lines the ship up with the runway. With no engine there is one chance: the approach is steep, the gear comes down late, and a flare rounds out onto the main wheels and the nose skid.',
    fact: 'Landing is unpowered, like the Space Shuttle\'s, but on wheels and a skid on an ordinary runway.',
  },
];

/* --------------------------------------------------------------- free flight */

// Point-mass flight from release (τ = 0) to the end of the pull-out, integrated in a vertical plane.
// s is horizontal distance flown, h height above sea level.
function simulate() {
  const dt = 0.005, SAMPLE = 0.05, every = Math.round(SAMPLE / dt);
  let t = 0, s = 0, h = H_RELEASE, vx = V_RELEASE, vh = 0, mode = 'drop', step = 0;
  let gIgn = 0, gLow = 0;
  const ev = { unlock: -1, burnout: IGNITE + BURN, raise: IGNITE + BURN + RAISE_DELAY, apogee: -1, hApogee: 0, lower: -1, glide: -1, end: -1, maxMach: 0, maxG: 0, maxQ: 0, reentryG: 0, qOnset: -1 };
  const rows = [];
  const feather = (tt) => smooth(ev.raise, ev.raise + RAISE_T, tt) * (ev.lower < 0 ? 1 : 1 - smooth(ev.lower, ev.lower + LOWER_T, tt));
  // commanded flight-path angle and its rate, for a smoothstep from g0 to g1 between t0 and t1
  const ramp = (g0, g1, t0, t1, tt) => {
    const u = clamp01((tt - t0) / (t1 - t0));
    return [g0 + (g1 - g0) * u * u * (3 - 2 * u), (g1 - g0) * 6 * u * (1 - u) / (t1 - t0)];
  };
  for (;;) {
    const v = Math.hypot(vx, vh), gam = Math.atan2(vh, vx);
    const rho = density(h), mach = v / soundSpeed(h), q = 0.5 * rho * v * v;
    const burnU = clamp01((t - IGNITE) / BURN);
    const motor = smooth(IGNITE, IGNITE + 1.2, t) * (1 - smooth(IGNITE + BURN - 2, IGNITE + BURN, t));
    const thrust = motor * T_MAX * (1 - 0.32 * burnU);
    const mass = M0 - M_PROP * burnU;
    const f = feather(t);
    let drag = q * (CDA_CLEAN * cdOf(mach) + f * CDA_FEATHER);
    // normal (lift) acceleration, perpendicular to the velocity
    let an = 0;
    if (mode === 'drop') an = 0.8 * G * Math.cos(gam);
    else if (mode === 'boost') {
      const [c, cd] = ramp(gIgn, GAMMA_UP, IGNITE + 1.2, IGNITE + 1.2 + PULL_T, t);
      an = v * (cd + 3 * (c - gam)) + G * Math.cos(gam) * (t < IGNITE + 1.2 + PULL_T + 4 ? 1 : 1 - smooth(IGNITE + PULL_T + 5, IGNITE + PULL_T + 25, t));
    } else if (mode === 'glide') {
      const [c, cd] = ramp(gLow, GLIDE_GAMMA, ev.glide, ev.glide + PULLOUT_T, t);
      an = Math.max(0, Math.min(4 * G, v * (cd + 1.5 * (c - gam)) + G * Math.cos(gam)));
      drag += mass * an * (1 - f) / 5; // lift-dependent drag at a lift-to-drag ratio of about 5
    }
    const ta = (thrust - drag) / mass;
    const ax = ta * Math.cos(gam) - an * Math.sin(gam);
    const ah = ta * Math.sin(gam) + an * Math.cos(gam) - G;
    const felt = Math.hypot(ta, an) / G;

    if (step % every === 0) {
      rows.push([t, s, h, vx, vh, mach, q, mass, thrust, drag, an * mass, ta, an, f, motor]);
      ev.maxMach = Math.max(ev.maxMach, mach); ev.maxG = Math.max(ev.maxG, felt); ev.maxQ = Math.max(ev.maxQ, q);
      if (ev.apogee > 0 && ev.lower < 0) ev.reentryG = Math.max(ev.reentryG, felt);
    }
    if (mode === 'drop' && t >= IGNITE) { mode = 'boost'; gIgn = gam; }
    if (mode === 'boost' && ev.unlock < 0 && mach >= UNLOCK_MACH) ev.unlock = t;
    if (mode === 'boost' && t >= IGNITE + BURN) mode = 'coast';
    if (mode === 'coast' && ev.apogee < 0 && vh <= 0) { ev.apogee = t; ev.hApogee = h; }
    if (ev.apogee > 0 && ev.qOnset < 0 && q > 250) ev.qOnset = t;
    if (mode === 'coast' && ev.apogee > 0 && ev.lower < 0 && h <= H_LOWER) ev.lower = t;
    if (ev.lower > 0 && mode === 'coast' && t >= ev.lower + PULLOUT_DELAY) { mode = 'glide'; ev.glide = t; gLow = gam; }
    if (mode === 'glide' && t >= ev.glide + PULLOUT_T + 12) { ev.end = t; break; }
    if (t > 2000) throw new Error('ss2 timeline: free flight did not converge');

    vx += ax * dt; vh += ah * dt;
    s += vx * dt; h += vh * dt; t += dt; step++;
  }
  ev.locked = ev.lower + LOWER_T + 1;
  return { rows, ev, dt: SAMPLE };
}

/* --------------------------------------------------------------- timeline */

export function buildTimeline() {
  const sim = simulate();
  const { rows, ev } = sim;
  const NR = rows.length, DTR = sim.dt;
  const col = (k) => Float64Array.from(rows, (r) => r[k]);
  const R = { s: col(1), h: col(2), vx: col(3), vh: col(4), mach: col(5), q: col(6), mass: col(7), thrust: col(8), drag: col(9), lift: col(10), ta: col(11), an: col(12), f: col(13), motor: col(14) };
  const ffAt = (arr, tt) => { const u = Math.min(NR - 1.0001, Math.max(0, tt / DTR)); const i = Math.floor(u); return lerp(arr[i], arr[i + 1], u - i); };
  const last = rows[NR - 1];
  const sPE = last[1], hPE = last[2], vPE = Math.hypot(last[3], last[4]), gPE = Math.atan2(last[4], last[3]);

  // body pitch in free flight, from the flight-path angle (a pure function of time since release)
  const gammaFF = (tt) => Math.atan2(ffAt(R.vh, tt), ffAt(R.vx, tt));
  const reorient0 = ev.raise + 4, reorient1 = ev.raise + 40;
  const pitchFF = (tt) => {
    const gam = gammaFF(tt);
    const pull = smooth(IGNITE + 1, IGNITE + 4, tt) * (1 - smooth(IGNITE + PULL_T - 2, IGNITE + PULL_T + 4, tt));
    let p = gam + (tt < IGNITE ? 2.5 * DEG : (2 + 6 * pull) * DEG);
    // coasting: thrusters turn the ship from nose-up to belly-down
    const ro = smooth(reorient0, reorient1, tt);
    // as the air thickens the feathered ship weathervanes: a small oscillation that dies away
    const tq = ev.qOnset;
    const wob = tt > tq ? 7 * DEG * Math.exp(-(tt - tq) / 9) * Math.sin(2 * Math.PI * (tt - tq) / 4.5) * smooth(tq, tq + 1.5, tt) : 0;
    p = lerp(p, BELLY + wob, ro);
    // feather down: the nose drops into a dive, then follows the flight path
    const nose = smooth(ev.lower + 6, ev.lower + 18, tt);
    if (nose > 0) p = lerp(p, gam + 7 * DEG * (1 - 0.4 * smooth(ev.glide, ev.glide + PULLOUT_T, tt)), nose);
    return p;
  };

  /* ---- glide route, built back from the touchdown point */
  const TD_X = RUNWAY.x0 + 500;
  const R_TURN = 4500, L_FINAL = 14000;
  const GLIDE_AFTER = 5.4 * (hPE - ELEV);                 // horizontal distance from the pull-out to touchdown
  const L1 = sPE + GLIDE_AFTER - Math.PI * R_TURN - L_FINAL;
  // release point: L1 east of the turn, on a westbound line 2R north of the runway
  const P_R = { x: TD_X - L_FINAL + L1, z: RUNWAY.z - 2 * R_TURN, psi: Math.PI };
  const routeF = buildRoute(P_R, [{ L: L1 }, { R: R_TURN, ang: Math.PI }, { L: L_FINAL }]);
  const sTD = routeF.L, sTurn0 = L1, sTurn1 = L1 + Math.PI * R_TURN;
  const hTurn0 = ELEV + 5200, hTurn1 = ELEV + 3000;
  const lead = 800;
  const hG = monotone(
    [sPE, sPE + lead, sPE + 0.5 * (sTurn0 - sPE), sTurn0, sTurn1, sTD - 3000, sTD - 900, sTD - 250, sTD],
    [hPE, hPE + lead * Math.tan(gPE), lerp(hPE, hTurn0, 0.55), hTurn0, hTurn1, ELEV + 600, ELEV + 90, ELEV + 6, ELEV],
  );
  const V_TD = 82;
  const vG = monotone([sPE, sPE + 4000, sTurn0, sTurn1, sTD - 2500, sTD], [vPE, Math.max(vPE, 205), 165, 140, 115, V_TD]);
  const glideTab = timeTable(sTD - sPE, (d) => vG(sPE + d) * Math.cos(Math.atan(-(hG(sPE + d + 2) - hG(sPE + d)) / 2)));

  /* ---- mated take-off and climb */
  const X_START = RUNWAY.x0 + 120, T_HOLD = 6, A_ROLL = 1.9, V_LO = 60;
  const T_ROLL = V_LO / A_ROLL, X_LO = X_START + 0.5 * A_ROLL * T_ROLL * T_ROLL;
  const WK_ALPHA = 2.5 * DEG;
  const relOff = mateOffset(Math.PI, WK_ALPHA, 0, {});
  const wkRel = { x: P_R.x - relOff.x, z: P_R.z - relOff.z, h: H_RELEASE - ELEV - relOff.y }; // carrier origin at release (world y)
  const S_CLIMB = 300000;
  const L_OUT = (S_CLIMB - Math.PI * R_TURN - X_LO + wkRel.x) / 2;
  const L_BACK = X_LO + L_OUT - wkRel.x;
  const routeM = buildRoute({ x: X_LO, z: RUNWAY.z, psi: 0 }, [{ L: L_OUT }, { R: R_TURN, ang: Math.PI }, { L: L_BACK }]);
  const SM = routeM.L;
  const hM = monotone([0, 1500, 6000, 20000, 0.3 * SM, 0.6 * SM, 0.85 * SM, SM - 5000, SM], [0, 60, 450, 2000, 6000, 9800, 11900, wkRel.h, wkRel.h]);
  const vM = monotone([0, 3000, 20000, 0.5 * SM, 0.85 * SM, SM], [V_LO, 72, 92, 128, 158, V_RELEASE]);
  const climbTab = timeTable(SM, vM, 10);

  /* ---- sim-time events */
  const T_LO = T_HOLD + T_ROLL;
  const T_R = T_LO + climbTab.T;                          // release
  const T_PE = T_R + ev.end;                              // end of the integrated flight
  const T_TD = T_PE + glideTab.T;
  const A_BRAKE = 2.8, T_STOP = T_TD + V_TD / A_BRAKE;
  const T_END = T_STOP + 6;
  const ffT = (k) => T_R + k;
  const sOfTauG = (tau) => sPE + lookup(glideTab.tA, tau - T_PE, glideTab.sA);
  const tauOfSG = (s) => T_PE + lookup(glideTab.sA, s - sPE, glideTab.tA);
  const T_TURN0 = tauOfSG(sTurn0), T_TURN1 = tauOfSG(sTurn1), T_GEAR = tauOfSG(sTD - 5200);

  /* ---- carrier after release: a descending right turn away to the north-west */
  const WK_N = 1200, WK_DT = 0.5;
  const wkTab = { x: new Float64Array(WK_N), z: new Float64Array(WK_N), psi: new Float64Array(WK_N), bank: new Float64Array(WK_N) };
  {
    let x = wkRel.x, z = wkRel.z;
    for (let i = 0; i < WK_N; i++) {
      const d = i * WK_DT, psi = Math.PI - 1.1 * smooth(6, 70, d);
      const rate = -1.1 * 6 * clamp01((d - 6) / 64) * (1 - clamp01((d - 6) / 64)) / 64;
      wkTab.x[i] = x; wkTab.z[i] = z; wkTab.psi[i] = psi; wkTab.bank[i] = Math.atan(V_RELEASE * rate / G);
      x += V_RELEASE * Math.cos(psi) * WK_DT; z -= V_RELEASE * Math.sin(psi) * WK_DT;
    }
  }
  const wkAt = (arr, d) => { const u = Math.min(WK_N - 1.0001, Math.max(0, d / WK_DT)); const i = Math.floor(u); return lerp(arr[i], arr[i + 1], u - i); };

  /* ---- time-lapse */
  const lapse = (tau) => 1
    + 239 * smooth(T_LO + 8, T_LO + 100, tau) * (1 - smooth(T_R - 160, T_R - 12, tau))
    + 4 * smooth(ffT(ev.raise + RAISE_T + 2), ffT(ev.raise + RAISE_T + 14), tau) * (1 - smooth(ffT(ev.qOnset - 30), ffT(ev.qOnset - 8), tau))
    + 1 * smooth(ffT(ev.qOnset + 30), ffT(ev.qOnset + 45), tau) * (1 - smooth(ffT(ev.lower - 12), ffT(ev.lower - 2), tau))
    + 11 * smooth(T_PE - 6, T_PE + 10, tau) * (1 - smooth(T_TURN0 - 30, T_TURN0 + 10, tau))
    + 5 * smooth(T_TURN0 - 30, T_TURN0 + 10, tau) * (1 - smooth(T_TD - 30, T_TD - 9, tau))
    + 1 * smooth(T_TD + 5, T_TD + 9, tau) * (1 - smooth(T_STOP - 8, T_STOP - 3, tau));
  const DTD = 0.1, ND = Math.ceil(T_END / DTD) + 2;
  const tauD = new Float64Array(ND), demD = new Float64Array(ND);
  for (let i = 1; i < ND; i++) { tauD[i] = i * DTD; demD[i] = demD[i - 1] + DTD / ((lapse(tauD[i - 1]) + lapse(tauD[i])) / 2); }
  const simOf = (t) => lookup(demD, t, tauD);
  const demOf = (tau) => lookup(tauD, tau, demD);
  const total = demOf(T_END);

  /* ---- phases */
  const simBounds = [0, T_LO + 12, T_R - 8, ffT(ev.burnout), ffT(ev.raise + RAISE_T + 2), ffT(ev.qOnset - 8), ffT(ev.lower), T_TURN0, T_END];
  const bounds = simBounds.map(demOf);
  const phases = PHASES.map((p, i) => ({ ...p, t0: bounds[i], t1: bounds[i + 1] }));

  const pt = {};
  const wkClimbPitch = (s) => Math.atan((hM(Math.min(SM, s + 20)) - hM(Math.max(0, s - 20))) / 40);

  function state(tIn) {
    const t = Math.min(total, Math.max(0, tIn));
    const tau = simOf(t);
    const o = {
      t, tau, x: 0, z: 0, alt: 0, heading: 0, pitch: 0, bank: 0, v: 0, a: 0, airspeed: 0, mach: 0, gamma: 0, alpha: 0,
      load: 1, fLong: 0, fNorm: 1, q: 0, thrust: 0, drag: 0, lift: 0, mass: M0, motor: 0, feather: 0, lock: 0,
      mated: 1, gear: 0, wow: 1, ttd: -1, tff: tau - T_R, vs: 0,
      wk: { x: 0, z: 0, alt: 0, heading: 0, pitch: 0, bank: 0, gear: 1, power: 0, visible: 1 },
    };
    const wk = o.wk;
    const spool = smooth(1, 6, tau);

    if (tau < T_R) {
      // ---- mated: the carrier's pose, SpaceShipTwo rides along
      if (tau < T_LO) {
        const d = Math.max(0, tau - T_HOLD);
        wk.x = X_START + 0.5 * A_ROLL * d * d; wk.z = RUNWAY.z; wk.alt = 0; wk.heading = 0;
        o.v = A_ROLL * d; o.a = tau > T_HOLD ? A_ROLL : 0;
        wk.pitch = WK_ALPHA * smooth(T_LO - 2.5, T_LO, tau);
        o.airspeed = o.v;
        o.fLong = o.a / G;
      } else {
        const s = lookup(climbTab.tA, tau - T_LO, climbTab.sA);
        routeM.at(s, pt);
        wk.x = pt.x; wk.z = pt.z; wk.heading = pt.psi; wk.alt = hM(s);
        const v = vM(s), gam = wkClimbPitch(s);
        o.v = v; o.airspeed = v; o.gamma = gam;
        wk.pitch = gam + WK_ALPHA;
        const k = routeM.curvature(s, v * 5);
        wk.bank = -Math.atan(v * v * k / G);
        o.vs = v * Math.sin(gam);
        o.fNorm = Math.cos(gam) / Math.cos(wk.bank);
      }
      wk.gear = tau < T_LO + 6 ? 1 : 1 - smooth(T_LO + 6, T_LO + 14, tau);
      wk.power = spool * (0.35 + 0.65 * smooth(T_HOLD - 2, T_HOLD + 1, tau)) * (1 - 0.15 * smooth(T_LO + 60, T_LO + 200, tau));
      // SpaceShipTwo's pose from the carrier's
      o.heading = wk.heading; o.pitch = wk.pitch; o.bank = wk.bank;
      const off = mateOffset(wk.heading, wk.pitch, wk.bank, pt);
      o.x = wk.x + off.x; o.z = wk.z + off.z; o.alt = wk.alt + off.y;
      o.alpha = WK_ALPHA;
      o.wow = tau < T_LO ? 1 : 0;
      o.mach = o.airspeed / soundSpeed(o.alt + ELEV);
      o.load = Math.hypot(o.fLong, o.fNorm);
      o.lift = o.mass * G * o.fNorm; // carried by the pylon
    } else {
      o.mated = 0; o.wow = 0;
      // ---- carrier after release
      const d = tau - T_R;
      wk.x = wkAt(wkTab.x, d); wk.z = wkAt(wkTab.z, d); wk.heading = wkAt(wkTab.psi, d); wk.bank = wkAt(wkTab.bank, d);
      wk.alt = wkRel.h - 4 * Math.max(0, d - 8) * smooth(8, 30, d); wk.pitch = WK_ALPHA - 1.5 * DEG * smooth(8, 30, d);
      wk.gear = 0; wk.power = 0.75 * spool; wk.visible = d < WK_N * WK_DT - 1 ? 1 : 0;

      if (tau < T_PE) {
        // ---- integrated free flight
        const tt = tau - T_R;
        const s = ffAt(R.s, tt), h = ffAt(R.h, tt), vx = ffAt(R.vx, tt), vh = ffAt(R.vh, tt);
        routeF.at(s, pt);
        o.x = pt.x; o.z = pt.z; o.heading = pt.psi; o.alt = h - ELEV;
        const v = Math.hypot(vx, vh), gam = Math.atan2(vh, vx);
        o.v = v; o.airspeed = v; o.gamma = gam; o.vs = vh;
        o.mach = ffAt(R.mach, tt); o.q = ffAt(R.q, tt); o.mass = ffAt(R.mass, tt);
        o.thrust = ffAt(R.thrust, tt); o.drag = ffAt(R.drag, tt); o.lift = ffAt(R.lift, tt);
        o.motor = ffAt(R.motor, tt); o.feather = ffAt(R.f, tt);
        o.pitch = pitchFF(tt); o.alpha = o.pitch - gam;
        // specific force (what an accelerometer feels) along and normal to the flight path, in g
        const ta = ffAt(R.ta, tt) / G, an = ffAt(R.an, tt) / G;
        o.fLong = ta * Math.cos(o.alpha) + an * Math.sin(o.alpha);
        o.fNorm = -ta * Math.sin(o.alpha) + an * Math.cos(o.alpha);
        o.load = Math.hypot(ta, an);
        o.a = ta * G;
      } else if (tau < T_TD) {
        // ---- prescribed glide home
        const s = sOfTauG(tau);
        routeF.at(s, pt);
        o.x = pt.x; o.z = pt.z; o.heading = pt.psi;
        const h = hG(s), v = vG(s), gam = Math.atan((hG(s + 2) - hG(s - 2)) / 4);
        o.alt = h - ELEV; o.v = v; o.airspeed = v; o.gamma = gam; o.vs = v * Math.sin(gam);
        o.mach = v / soundSpeed(h); o.q = 0.5 * density(h) * v * v; o.mass = MASS_BURNOUT;
        const k = routeF.curvature(s, v * 5);
        o.bank = -Math.atan(v * v * k / G);
        o.fNorm = Math.cos(gam) / Math.cos(o.bank);
        // flare: the nose comes up over the last few hundred metres
        const flare = smooth(sTD - 900, sTD - 60, s);
        o.alpha = (4.2 + 2.6 * flare) * DEG;
        o.pitch = gam * (1 - 0.92 * flare) + o.alpha;
        o.lift = o.mass * G * o.fNorm; o.drag = o.lift / 5;
        o.load = o.fNorm;
        o.alt += wheelLift(o.pitch) * smooth(sTD - 300, sTD, s); // main wheels, not the origin, meet the runway
      } else {
        // ---- rollout on the main wheels and the nose skid
        const d = Math.min(tau, T_STOP) - T_TD;
        const xTD = routeF.at(sTD, pt).x;
        o.x = xTD + V_TD * d - 0.5 * A_BRAKE * d * d; o.z = RUNWAY.z; o.heading = 0;
        o.v = tau < T_STOP ? V_TD - A_BRAKE * d : 0; o.airspeed = o.v; o.a = tau < T_STOP ? -A_BRAKE : 0;
        o.mach = o.v / soundSpeed(ELEV); o.mass = MASS_BURNOUT;
        const flareP = 6.8 * DEG * (1 - smooth(T_TD + 0.3, T_TD + 2.6, tau));
        o.pitch = flareP; o.alt = wheelLift(flareP);
        o.wow = 1; o.ttd = tau - T_TD;
        o.fLong = o.a / G; o.fNorm = 1; o.load = Math.hypot(o.fLong, 1);
        o.drag = o.mass * A_BRAKE * (tau < T_STOP ? 1 : 0);
      }
      // feather locks: unlocked at Mach 1.4 in the boost, locked again once the feather is down
      const tt = tau - T_R;
      o.lock = tt >= ev.unlock && tt < ev.locked ? 1 : 0;
      o.gear = smooth(T_GEAR, T_GEAR + 4, tau);
    }
    o.altMSL = o.alt + ELEV;
    o.pos = { x: o.x, z: o.z };

    let phase = 0;
    for (let i = 0; i < phases.length; i++) if (t >= phases[i].t0) phase = i;
    const ph = phases[phase];
    o.phase = phase; o.phaseU = clamp01((t - ph.t0) / (ph.t1 - ph.t0));
    return o;
  }

  // altitude above sea level against time since release, for the flight-profile chart
  const profile = () => {
    const out = [];
    for (let tau = T_R; tau <= T_STOP; tau += 1) {
      let h;
      if (tau < T_PE) h = ffAt(R.h, tau - T_R); else if (tau < T_TD) h = hG(sOfTauG(tau)); else h = ELEV;
      out.push([tau - T_R, h]);
    }
    return out;
  };

  return {
    total, phases, bounds, state, simOf, demOf, profile,
    timeScale(t) { const d = 0.02; return (simOf(t + d) - simOf(t)) / d; },
    events: { ...ev, T_R, T_PE, T_TD, T_STOP, T_LO, flightTime: T_STOP - T_R, climbTime: climbTab.T },
    debug: { sPE, hPE, vPE, gPE, L1, P_R, L_OUT, L_BACK, routeF, routeM },
  };
}
