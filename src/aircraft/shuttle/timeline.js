import { DEG, clamp01, smooth, lerp, monotone, wrapAngle } from '../../core/math.js';

// Every quantity is a pure function of time, so the timeline can be scrubbed freely.
// World frame: the runway threshold is at the origin and the runway runs along +X (heading 0);
// a heading ψ points along (cos ψ, 0, -sin ψ), so a positive heading change is a left turn.
// Sim time τ is physical seconds from entry interface; demo time t runs up to 25 times faster over
// the long, slow stretches (time-lapse), so the 31 minutes from entry interface to wheels stop fit in under five.
//
// Figures are approximate, from NASA and Wikipedia sources (see README): entry interface at 400,000 ft
// (~122 km) and Mach 25, about 31 minutes before touchdown; 40° angle of attack through peak heating;
// four roll reversals; communications blackout from about 25 to 12 minutes before touchdown; terminal area
// energy management (TAEM) from about Mach 2.5 and 25 km; a heading alignment cone (HAC); a 20° outer
// glideslope, pre-flare at 2,000 ft onto a 1.5° inner glideslope; gear down at 300 ft; touchdown at about
// 195 kt about 2,500 ft past the threshold; drag chute; wheels stop about a minute later.

const G0 = 9.81;
export const EARTH_R = 6371000;
export const KT = 1.943844, FT = 3.28084;
export const RUNWAY = { length: 4572, width: 91, overrun: 305 }; // Shuttle Landing Facility: 15,000 x 300 ft
export const TD_X = 760;                                         // main gear touchdown, 2,500 ft past the threshold
const AIM_X = -2290;                                             // outer glideslope aim point, 7,500 ft short of the threshold
const OUTER = 20 * DEG, INNER = 1.5 * DEG;
const H_PREFLARE = 610;                                          // 2,000 ft
const H_GEAR = 91;                                               // 300 ft

/* ------------------------------------------------------------ atmosphere */

// US Standard Atmosphere 1976, roughly: temperature (K) and density (kg/m³) against altitude (km).
const ATM_H = [0, 11, 20, 32, 47, 51, 71, 86, 100, 110, 122];
// Above 86 km the temperature is held near 230 K: the Mach number up there is nominal, and this gives the usual "Mach 25" at entry.
const ATM_T = [288.15, 216.65, 216.65, 228.65, 270.65, 270.65, 214.65, 186.87, 220, 230, 230];
const ATM_LR = [1.225, 0.3639, 0.08803, 0.01322, 1.427e-3, 8.616e-4, 6.421e-5, 6.958e-6, 5.604e-7, 9.7e-8, 2.2e-8].map(Math.log);
function atm(table, hm) {
  const h = Math.max(0, Math.min(122, hm / 1000));
  let i = 0; while (i < ATM_H.length - 2 && h > ATM_H[i + 1]) i++;
  return lerp(table[i], table[i + 1], (h - ATM_H[i]) / (ATM_H[i + 1] - ATM_H[i]));
}
export const density = (h) => Math.exp(atm(ATM_LR, h));
export const soundSpeed = (h) => Math.sqrt(1.4 * 287.05 * atm(ATM_T, h));
export function altitudeOfDensity(rho) {
  let lo = 0, hi = 122000;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (density(m) > rho) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const gravity = (h) => G0 * (EARTH_R / (EARTH_R + h)) ** 2;

/* ----------------------------------------------------------------- phases */

export const PHASES = [
  {
    id: 'ei', short: 'Entry', title: 'Entry interface: 400,000 ft, Mach 25',
    text: 'Half an hour after the de-orbit burn, the orbiter meets the top of the atmosphere at about 7.5 km/s, nose 40° up and wings level. From here to the runway it is an unpowered glider: every manoeuvre spends energy, and the trick is to arrive with exactly enough.',
    fact: 'Entry interface is about 31 minutes and some 8,000 km before touchdown.',
  },
  {
    id: 'heat', short: 'Peak heating', title: 'Peak heating behind a plasma sheath',
    text: 'At 40° angle of attack the broad, tiled belly meets the air, building a shock layer so hot that the gas glows and ionises. Heating peaks at about 70 km, with the wing leading edges and nose cap near 1,600 °C. The plasma cuts off radio contact for around 12 minutes.',
    fact: 'Reaction control jets steer at first; the elevons take over pitch and roll as the air thickens.',
  },
  {
    id: 'reversal', short: 'Roll reversals', title: 'Roll reversals: S-turns to bleed energy',
    text: 'Banking tilts the lift sideways, so less of it holds the orbiter up and it sinks into thicker air to lose speed, without changing the 40° angle of attack. Banked one way the track curves off course, so the computers roll through to the other side whenever the heading error gets too big.',
    fact: 'Steep banks of up to about 80°, reversed typically four times.',
  },
  {
    id: 'taem', short: 'TAEM', title: 'Terminal area energy management',
    text: 'Below about Mach 2.5 and 25 km, guidance switches to managing energy against range to the runway. The angle of attack comes down, the orbiter goes subsonic, and the split rudder opens as a speedbrake to fine-tune the energy.',
    fact: 'The twin sonic boom of the orbiter\'s nose and tail is heard at the landing site a few minutes before touchdown.',
  },
  {
    id: 'hac', short: 'HAC', title: 'The heading alignment cone',
    text: 'The orbiter spirals around an imaginary cone, turning through almost 300° and tightening as it descends, to roll out lined up with the runway at about 10,000 ft. A wider or tighter turn is the last big adjustment to the glide range.',
    fact: 'Turn radius shrinks from about 6.4 km to 4.3 km around the cone.',
  },
  {
    id: 'final', short: 'Final', title: 'Steep glideslope, pre-flare, gear down',
    text: 'The orbiter dives at about 300 kt down a 20° outer glideslope, seven times steeper than an airliner\'s. At 2,000 ft the commander pulls up in a pre-flare onto a shallow 1.5° glideslope. The gear comes down at about 300 ft, only seconds before touchdown.',
    fact: 'There is no go-around: an unpowered glider gets one attempt.',
  },
  {
    id: 'rollout', short: 'Rollout', title: 'Touchdown, drag chute, wheels stop',
    text: 'The main gear touches down at about 195 kt, the drag chute streams out behind, and the nose is lowered onto the runway. The speedbrake opens fully and the brakes finish the job on the 4.6 km Shuttle Landing Facility runway.',
    fact: 'Turn on Forces (F) to see lift, drag and weight, and Blueprint (B) to compare the model with NASA\'s drawing.',
  },
];

/* ----------------------------------------------------------- entry tables */

const T_FIRST_BANK = 270;     // first roll, once drag has built up
const T_TAEM = 1520;          // terminal area energy management interface
const BLACKOUT = [300, 1130]; // communications blackout (sim s)

// altitude (m) and speed (m/s) against sim time through entry
const entryH = monotone(
  [0, 100, 200, 300, 420, 600, 800, 1000, 1100, 1180, 1260, 1350, 1430, T_TAEM],
  [121900, 104000, 90000, 81000, 76000, 72000, 67500, 61000, 56000, 51000, 45000, 37000, 30500, 25000],
);
const entryV = monotone(
  [0, 200, 300, 420, 600, 800, 1000, 1100, 1180, 1260, 1350, 1430, T_TAEM],
  [7550, 7540, 7490, 7330, 6820, 5850, 4600, 3550, 2600, 1800, 1220, 930, 745],
);
// bank-angle magnitude: steep through peak heating, shallower later, wings level for TAEM
const bankMag = monotone([T_FIRST_BANK, 600, 900, 1150, 1350, 1440, 1490], [80, 76, 68, 58, 44, 30, 0]);
// Heading error (deg) that triggers a roll reversal. The real deadband was narrower (about 10° widening to 17.5°),
// but real guidance also modulated the bank to control drag; with a fixed bank schedule this width gives the usual four reversals.
const DEADBAND = (v) => (v > 3000 ? 16 : 20); // heading error that triggers a roll reversal (deg)
const ROLL_RATE = 5 * DEG;                                        // during a reversal

/* ------------------------------------------------------- terminal geometry */

// Built backwards from the touchdown point: final approach along +X, a left-hand spiral around the
// heading alignment cone, and a straight TAEM leg; returned forwards as distance along the path.
function buildTerminal() {
  const A = 290 * DEG, R0 = 6400, R1 = 4300;                       // HAC turn, entry and exit radii
  const hExit = 3330;                                              // altitude at HAC exit, on the outer glideslope
  const xExit = AIM_X - hExit / Math.tan(OUTER);                   // HAC exit, on the extended centreline
  const L_TAEM = 74000;
  // spiral, integrated backwards from the exit; θ = angle turned back from the exit
  const N = 2000, sp = [];
  let x = xExit, z = 0, len = 0;
  for (let i = 0; i <= N; i++) {
    const th = A * i / N, psi = -th, r = lerp(R1, R0, th / A);
    sp.push({ x, z, psi, len, k: 1 / r });
    if (i < N) {
      const dth = A / N, rm = lerp(R1, R0, (th + dth / 2) / A), pm = -(th + dth / 2), ds = rm * dth;
      x -= ds * Math.cos(pm); z += ds * Math.sin(pm); len += ds;
    }
  }
  const L_HAC = len, entry = sp[N];
  const start = { x: entry.x - L_TAEM * Math.cos(entry.psi), z: entry.z + L_TAEM * Math.sin(entry.psi), psi: entry.psi };
  const sHac = L_TAEM, sExit = L_TAEM + L_HAC, sThr = sExit - xExit, sTD = sThr + TD_X;
  const at = (s, o) => {
    if (s <= sHac) { o.x = start.x + s * Math.cos(start.psi); o.z = start.z - s * Math.sin(start.psi); o.psi = start.psi; o.k = 0; }
    else if (s <= sExit) {
      const back = sExit - s; // distance before the exit, along the spiral
      let i = 0, lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sp[m].len <= back) lo = m; else hi = m; } i = lo;
      const a = sp[i], b = sp[i + 1], u = clamp01((back - a.len) / (b.len - a.len || 1));
      o.x = lerp(a.x, b.x, u); o.z = lerp(a.z, b.z, u); o.psi = lerp(a.psi, b.psi, u); o.k = lerp(a.k, b.k, u);
    } else { o.x = xExit + (s - sExit); o.z = 0; o.psi = 0; o.k = 0; }
    return o;
  };
  return { at, start, sHac, sExit, sThr, sTD, L: sTD, xExit, hExit, A, R0, R1, centre: { x: xExit, z: -R1 } };
}

/* --------------------------------------------------------------- timeline */

export function buildTimeline() {
  const T = buildTerminal();

  // ---- terminal-area profiles against distance along the path
  // altitude: TAEM descent, then about 20° around the cone and down the outer glideslope,
  // pre-flare onto the 1.5° inner glideslope, and a final flare to the runway
  const xPre = AIM_X - H_PREFLARE / Math.tan(OUTER);
  const innerAim = TD_X + 250;
  const hInner = (x) => (innerAim - x) * Math.tan(INNER);
  const sx = (x) => T.sThr + x;                                   // path distance of a runway x
  const finH = monotone(
    [sx(T.xExit), sx(T.xExit / 2 + xPre / 2), sx(xPre), sx(xPre + 700), sx(xPre + 1400), sx(-1500), sx(-600), sx(0), sx(400), sx(620), sx(TD_X)],
    [T.hExit, (AIM_X - (T.xExit / 2 + xPre / 2)) * Math.tan(OUTER), H_PREFLARE, 395, 230, hInner(-1500) + 32, hInner(-600) + 6, hInner(0), 5, 1.0, 0],
  );
  const taemH = monotone(
    [0, 8000, 20000, 45000, T.sHac, (T.sHac + T.sExit) / 2, T.sExit],
    [25000, 24250, 21800, 16800, 13000, (13000 + T.hExit) / 2 + 300, T.hExit],
  );
  const altAt = (s) => (s >= T.sExit ? finH(Math.min(s, T.sTD)) : taemH(s));
  // true airspeed (m/s)
  const vAt = monotone(
    [0, 12000, 25000, 40000, 52000, T.sHac, T.sExit, sx(xPre), sx(-1200), sx(0), sx(TD_X)],
    [745, 610, 500, 400, 320, 250, 178, 152, 128, 111, 100.5],
  );

  // ---- entry: bank with roll reversals, heading and ground track, integrated in an entry frame
  const DT = 0.25, NE = Math.round(T_TAEM / DT) + 1;
  const eX = new Float64Array(NE), eZ = new Float64Array(NE), ePsi = new Float64Array(NE), eBank = new Float64Array(NE);
  const reversals = [];
  let x = 0, z = 0, psi = 4 * DEG, bank = 0, side = 1;
  for (let i = 0; i < NE; i++) {
    const tau = i * DT, v = entryV(tau), h = entryH(tau);
    // the bank command follows the magnitude schedule; reverse when the heading error leaves the deadband
    if (tau >= T_FIRST_BANK) {
      const err = psi / DEG; // heading error from the target azimuth (0 in this frame), positive = left of it
      if (side > 0 && err < -DEADBAND(v) && bankMag(tau) > 45) { side = -1; reversals.push(tau); }
      else if (side < 0 && err > DEADBAND(v) && bankMag(tau) > 45) { side = 1; reversals.push(tau); }
    }
    const cmd = tau < T_FIRST_BANK ? 0 : side * bankMag(tau) * DEG; // positive bank = right wing down, turning right
    bank += Math.max(-ROLL_RATE * DT, Math.min(ROLL_RATE * DT, cmd - bank));
    eX[i] = x; eZ[i] = z; ePsi[i] = psi; eBank[i] = bank;
    // equilibrium glide: lift holds the orbiter up against gravity less the centrifugal relief of orbital speed
    const lift = Math.max(0, gravity(h) - v * v / (EARTH_R + h)) / Math.max(0.2, Math.cos(bank));
    psi -= lift * Math.sin(bank) / v * DT;                   // a right bank turns right (heading decreases)
    x += v * Math.cos(psi) * DT; z -= v * Math.sin(psi) * DT;
  }
  // place the entry track so its end meets the start of the TAEM leg, heading and all
  const rot = T.start.psi - ePsi[NE - 1], cr = Math.cos(rot), srt = Math.sin(rot);
  const ex = eX[NE - 1], ez = eZ[NE - 1];
  for (let i = 0; i < NE; i++) {
    const dx = eX[i] - ex, dz = eZ[i] - ez;
    eX[i] = T.start.x + dx * cr + dz * srt; eZ[i] = T.start.z - dx * srt + dz * cr; ePsi[i] += rot;
  }
  const eTab = (arr, tau) => { const f = Math.min(NE - 1.0001, Math.max(0, tau / DT)), i = Math.floor(f); return lerp(arr[i], arr[i + 1], f - i); };

  // ---- terminal: sim time against distance flown
  const DS = 5, NS = Math.ceil(T.L / DS) + 1;
  const sArr = new Float64Array(NS), tArr = new Float64Array(NS);
  for (let i = 1; i < NS; i++) {
    const s0 = (i - 1) * DS, s1 = Math.min(T.L, i * DS);
    sArr[i] = s1;
    tArr[i] = tArr[i - 1] + (s1 - s0) / ((vAt(s0) + vAt(s1)) / 2);
  }
  const search = (arr, v, n) => { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m; } return lo; };
  const lookup = (xs, ys, v, n) => { const i = search(xs, v, n), k = clamp01((v - xs[i]) / (xs[i + 1] - xs[i] || 1)); return lerp(ys[i], ys[i + 1], k); };
  const sOfTerm = (dt) => lookup(tArr, sArr, dt, NS);
  const tOfS = (s) => T_TAEM + lookup(sArr, tArr, s, NS);
  const T_HAC = tOfS(T.sHac), T_EXIT = tOfS(T.sExit), T_TD = tOfS(T.sTD);
  // the moment of passing below a height on final
  const tAtH = (h) => { let lo = T.sExit, hi = T.sTD; for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (altAt(m) > h) lo = m; else hi = m; } return tOfS(lo); };
  const T_PREFLARE = tAtH(H_PREFLARE), T_GEAR = tAtH(H_GEAR);

  // ---- rollout: deceleration (m/s²) against time since touchdown, integrated
  const V_TD = vAt(T.sTD);
  const T_NOSE = 7.5, T_CHUTE = 2.5;
  const decel = (u, v) => {
    const aero = 0.00012 * v * v + 0.15;                                  // drag with the speedbrake open, rolling friction
    const chute = smooth(T_CHUTE, T_CHUTE + 2.5, u) * (v > 31 ? 0.00006 * v * v + 0.15 : 0);  // jettisoned at about 60 kt
    const brakes = smooth(72, 64, v) * 1.7;                             // wheel brakes below about 140 kt
    return aero + chute + brakes;
  };
  const RDT = 0.05, roll = [{ u: 0, x: TD_X, v: V_TD, a: 0 }];
  let rv = V_TD, rx = TD_X, ru = 0;
  while (rv > 0 && ru < 120) {
    const a = decel(ru, rv);
    rv = Math.max(0, rv - a * RDT); rx += rv * RDT; ru += RDT;
    roll.push({ u: ru, x: rx, v: rv, a });
  }
  const T_STOP = T_TD + ru, X_STOP = rx;
  const T_CHUTE_SEP = T_TD + (roll.find((r) => r.v < 31)?.u ?? ru);
  const X_CHUTE_SEP = roll.find((r) => r.v < 31)?.x ?? rx;
  const T_END = T_STOP + 8;
  const rollAt = (u) => { const f = Math.min(roll.length - 1.0001, Math.max(0, u / RDT)), i = Math.floor(f), k = f - i; const a = roll[i], b = roll[i + 1]; return { x: lerp(a.x, b.x, k), v: lerp(a.v, b.v, k), a: lerp(a.a, b.a, k) }; };

  // ---- sonic boom: the moment the orbiter passes Mach 1.3 on the way down
  let T_BOOM = T_TAEM;
  for (let s = 0; s < T.sHac; s += 50) if (vAt(s) / soundSpeed(taemH(s)) < 1.3) { T_BOOM = tOfS(s); break; }

  // ---- time-lapse: demo seconds per sim second, and the mapping between the two
  const revDip = (tau) => reversals.reduce((m, r) => Math.max(m, Math.exp(-(((tau - r - 14) / 22) ** 2))), 0);
  const lapse = (tau) => {
    let L = 25 - 5 * smooth(T_FIRST_BANK - 120, T_FIRST_BANK, tau);   // ×25 before the first bank, ×20 through entry
    L -= (L - 6) * revDip(tau);                                       // slow down to watch each roll reversal
    L = lerp(L, 6, smooth(T_TAEM - 60, T_TAEM, tau));                 // ×6 for TAEM
    L = lerp(L, 3, smooth(T_HAC - 30, T_HAC, tau));                   // ×3 around the cone
    L = lerp(L, 1.5, smooth(T_EXIT - 15, T_EXIT, tau));               // ×1.5 down the outer glideslope
    L = lerp(L, 1, smooth(T_PREFLARE - 12, T_PREFLARE - 2, tau));     // real time from pre-flare on
    return L;
  };
  const NT = Math.ceil(T_END / DT) + 2, simT = new Float64Array(NT), demT = new Float64Array(NT);
  for (let i = 1; i < NT; i++) {
    simT[i] = i * DT;
    demT[i] = demT[i - 1] + DT / ((lapse((i - 1) * DT) + lapse(i * DT)) / 2);
  }
  const simOf = (t) => lookup(demT, simT, t, NT);
  const demOf = (tau) => lookup(simT, demT, tau, NT);
  const total = demOf(T_END);

  // ---- phases
  const simBounds = [0, BLACKOUT[0], reversals[0] - 15, T_TAEM, T_HAC, T_EXIT, T_TD, T_END];
  const bounds = simBounds.map(demOf);
  const phases = PHASES.map((p, i) => ({ ...p, t0: bounds[i], t1: bounds[i + 1] }));

  // ---- heating: Sutton-Graves stagnation heating, √ρ V³, normalised to its peak
  let qMax = 0, T_PEAK = 0;
  for (let tau = 0; tau < T_TAEM; tau += 2) { const q = Math.sqrt(density(entryH(tau))) * entryV(tau) ** 3; if (q > qMax) { qMax = q; T_PEAK = tau; } }

  // ---- kinematics at a sim time
  const pt = {};
  function kin(tau) {
    const o = { x: 0, z: 0, psi: 0, h: 0, v: 0, s: -1, k: 0, air: true };
    if (tau < T_TAEM) {
      o.x = eTab(eX, tau); o.z = eTab(eZ, tau); o.psi = eTab(ePsi, tau); o.h = entryH(tau); o.v = entryV(tau);
    } else if (tau < T_TD) {
      const s = sOfTerm(tau - T_TAEM);
      T.at(s, pt);
      Object.assign(o, { x: pt.x, z: pt.z, psi: pt.psi, k: pt.k, s, h: altAt(s), v: vAt(s) });
    } else {
      const r = rollAt(tau - T_TD);
      Object.assign(o, { x: r.x, z: 0, psi: 0, h: 0, v: r.v, air: false, a: -r.a });
    }
    return o;
  }

  const alphaOfMach = (m) => (m > 12 ? 40 : m > 2.5 ? lerp(14, 40, (m - 2.5) / 9.5) : null);

  let pitchTD = 9 * DEG; // set below, once state() exists

  function state(tIn) {
    const t = Math.min(total, Math.max(0, tIn));
    const tau = simOf(t);
    const k = kin(tau);
    const h = k.h, v = k.v, rho = density(h), a = soundSpeed(h);
    const mach = v / a, q = 0.5 * rho * v * v;
    const eas = Math.sqrt(2 * q / 1.225);

    // flight-path angle from the altitude profile
    let gamma = 0;
    if (tau < T_TAEM) { const d = 1; gamma = Math.atan2(entryH(tau + d) - entryH(tau - d), entryV(tau) * 2 * d); }
    else if (tau < T_TD) { const d = 4; gamma = Math.atan2(altAt(k.s + d) - altAt(Math.max(0, k.s - d)), 2 * d); }

    // bank: the entry table, then coordinated turns in the terminal area (left turns bank negative)
    let bank = 0;
    if (tau < T_TAEM) bank = eTab(eBank, tau);
    else if (tau < T_TD) {
      // spread the turn's bank over its entry and exit (a pure function of path distance)
      const bAt = (s) => { if (s < T.sHac || s > T.sExit) return 0; T.at(s, pt); return -Math.atan(vAt(s) ** 2 * pt.k / G0); };
      let sum = 0, wsum = 0;
      for (let j = -6; j <= 6; j++) { const w = Math.exp(-(j * j) / 12); sum += w * bAt(k.s + j * 500); wsum += w; }
      bank = sum / wsum;
    }

    // angle of attack: 40° through peak heating, ramping down with Mach; subsonic, what the glide needs
    let alpha;
    const aM = alphaOfMach(mach);
    if (k.air) {
      const nz = 1 / Math.max(0.25, Math.cos(bank));
      // lift = weight × load factor; about 95 t on 250 m² of wing, lift slope about 0.045 per degree
      const glideAlpha = Math.min(12, Math.max(3, 1.5 + 75000 * nz / Math.max(1, q)));
      alpha = (aM ?? lerp(14, glideAlpha, smooth(2.5, 1.2, mach))) * DEG;
    } else alpha = 0;
    // after touchdown the nose comes down onto the runway
    const ttd = tau - T_TD;
    let pitch;
    if (k.air) pitch = gamma + alpha;
    else pitch = pitchTD * (1 - smoother01(ttd / T_NOSE));

    // configuration
    const gear = tau < T_GEAR - 0.5 ? 0 : smooth(T_GEAR - 0.5, T_GEAR + 4, tau);
    let speedbrake = smooth(10, 8, mach) * 0.85;                                  // opens through Mach 10
    speedbrake = lerp(speedbrake, 0.65, smooth(3.5, 2.5, mach) * (tau > 900 ? 1 : 0));
    speedbrake = lerp(speedbrake, 0.5, smooth(T_HAC - 20, T_HAC + 20, tau));
    speedbrake = lerp(speedbrake, 0.2, smooth(T_PREFLARE - 3, T_PREFLARE + 4, tau)); // closed up to keep the touchdown energy
    speedbrake = lerp(speedbrake, 1, smooth(T_TD + T_NOSE - 1, T_TD + T_NOSE + 2, tau));
    speedbrake *= 1 - smooth(T_STOP + 1, T_STOP + 5, tau);
    const bodyFlap = (tau < T_TAEM ? lerp(12, 6, smooth(900, 1400, tau)) : lerp(6, 0, smooth(T_TAEM, T_EXIT, tau))) * DEG; // trailing edge down
    const elevon = (tau < 600 ? 2 : lerp(2, -4, smooth(900, T_TAEM, tau))) * DEG + (tau > T_PREFLARE - 2 && tau < T_TD ? -3 * DEG * smooth(T_PREFLARE - 2, T_PREFLARE + 3, tau) : 0);
    const chute = tau < T_CHUTE_SEP ? clamp01((tau - T_TD - T_CHUTE) / 5) : 0;    // 0..1 through deployment and inflation
    const chuteGone = tau >= T_CHUTE_SEP ? Math.min(1, (tau - T_CHUTE_SEP) / 6) : 0;

    // reaction control: roll jets until q ≈ 10 psf, pitch until ≈ 40 psf, yaw until about Mach 1
    const psf = q / 47.88;
    const rcs = { roll: psf < 10 ? 1 : 0, pitch: psf < 40 ? 1 : 0, yaw: mach > 1 && tau < T_TAEM + 400 ? 1 : 0 };
    const control = !k.air ? 'GROUND' : psf < 10 ? 'RCS' : mach > 1 ? 'RCS + AERO' : 'AERO';
    // jet firings during roll manoeuvres, from the bank rate
    const d = 0.5;
    const rollRate = tau < T_TAEM ? (eTab(eBank, tau + d) - eTab(eBank, tau - d)) / (2 * d) : 0;
    const rcsFire = rcs.yaw ? clamp01(Math.abs(rollRate) / (2 * DEG)) : 0;

    // heating and plasma
    const heatQ = k.air ? Math.sqrt(rho) * v ** 3 / qMax : 0;
    const heat = Math.min(1, heatQ);
    const tempK = 300 + (1873 - 300) * heat ** 0.25 * smooth(0.002, 0.05, heat); // leading-edge equilibrium temperature
    const plasma = tau < T_TAEM ? clamp01(heat * 1.4) * smooth(2200, 4500, v) : 0;
    const blackout = tau > BLACKOUT[0] && tau < BLACKOUT[1] ? 1 : 0;

    // loads: lift, drag and weight as multiples of the weight
    const g = gravity(h);
    const nLift = k.air ? Math.max(0, g - v * v / (EARTH_R + h)) / Math.max(0.25, Math.cos(bank)) / G0 * (tau < T_TAEM ? 1 : Math.cos(gamma)) : 0;
    const dv = 1;
    let accel;
    if (tau < T_TAEM) accel = (entryV(tau + dv) - entryV(tau - dv)) / (2 * dv);
    else if (tau < T_TD) accel = (vAt(sOfTerm(tau - T_TAEM + dv)) - vAt(sOfTerm(Math.max(0, tau - T_TAEM - dv)))) / (2 * dv);
    else accel = k.a ?? 0;
    const nDrag = k.air ? Math.max(0, -accel / G0 - Math.sin(gamma) * g / G0) : Math.max(0, -accel / G0);
    const load = Math.hypot(nLift, nDrag);

    let phase = 0;
    for (let i = 0; i < phases.length; i++) if (t >= phases[i].t0) phase = i;
    const ph = phases[phase];

    return {
      t, tau, phase, phaseU: clamp01((t - ph.t0) / (ph.t1 - ph.t0)),
      pos: { x: k.x, z: k.z }, alt: h, heading: k.psi, v, airspeed: v, mach, eas, q, gamma, alpha, pitch, bank, load, nLift, nDrag,
      wow: k.air ? 0 : 1, gear, speedbrake, bodyFlap, elevon, chute, chuteGone, rcs, rcsFire, control,
      heat, tempK, plasma, blackout, ttd, s: k.s, chuteSepX: X_CHUTE_SEP,
      range: Math.hypot(k.x - TD_X, k.z), tminus: T_TD - tau,
      boom: tau >= T_BOOM ? tau - T_BOOM : -1,
    };
  }

  pitchTD = state(demOf(T_TD - 0.01)).pitch;

  return {
    total, phases, bounds, state, simOf, demOf, terminal: T, reversals,
    timeScale(t) { const tau = simOf(t), d = 0.02; return (simOf(t + d) - tau) / d; },
    // trajectory for the instruments: [demo t, speed m/s, altitude m, x, z]
    trace(step = 0.25) { const out = []; for (let t = 0; t <= total; t += step) { const s = state(t); out.push([t, s.v, s.alt, s.pos.x, s.pos.z]); } return out; },
    // approximate entry corridor for the altitude-velocity chart: [speed m/s, lower altitude, upper altitude].
    // Above the upper edge even full lift cannot hold the orbiter up against gravity (an equilibrium glide at
    // high lift); below the lower edge heating (1.25 × the nominal peak) or dynamic pressure (16 kPa) is too high.
    corridor() {
      const out = [], WS = 380; // wing loading, kg/m²: about 95 t on 250 m²
      for (let v = 700; v <= 7800; v += 100) {
        const g = gravity(70000), relief = Math.max(0.3, g - v * v / (EARTH_R + 70000));
        const rhoUp = 2 * WS * relief / (1.6 * v * v);
        const rhoLow = Math.min((1.25 * qMax / v ** 3) ** 2, 2 * 16000 / (v * v));
        out.push([v, altitudeOfDensity(rhoLow), altitudeOfDensity(rhoUp)]);
      }
      return out;
    },
    times: { T_FIRST_BANK, T_TAEM, T_HAC, T_EXIT, T_PREFLARE, T_GEAR, T_TD, T_STOP, T_END, T_PEAK, T_BOOM, T_CHUTE_SEP, X_STOP, BLACKOUT },
  };
}

function smoother01(u) { const t = clamp01(u); return t * t * t * (t * (t * 6 - 15) + 10); }
export { wrapAngle };
