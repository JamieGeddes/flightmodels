import { KT, FT, CORRIDOR, THRUST, W_LBF } from './timeline.js';

const PANEL = `
  <div class="inst-head">
    <span class="label">Propulsion</span>
    <span class="mode" id="modeBadge" data-mode="CTOL">CTOL</span>
  </div>
  <div class="dial-wrap stovl-wrap">
    <svg id="stovlDial" viewBox="0 0 260 112"></svg>
    <div class="dial-val" id="nozVal">0°</div>
    <div class="dial-sub" id="clutchVal">CLUTCH OUT</div>
  </div>
  <div class="readouts three">
    <div><span>Airspeed</span><b id="rIas">0</b><em>kt</em></div>
    <div><span>Altitude</span><b id="rAlt">0</b><em>ft</em></div>
    <div><span>Vert speed</span><b id="rVs">0</b><em>ft/min</em></div>
    <div><span>Thrust</span><b id="rThr">OFF</b><em></em></div>
    <div><span>Jet-borne</span><b id="rJet">0</b><em>%</em></div>
    <div><span>Gear</span><b id="rGear" class="small">DOWN</b><em></em></div>
  </div>
  <div class="inst-head sub"><span class="label">Thrust split</span><span class="axis">lbf · weight ${(W_LBF / 1000).toFixed(1)}k</span></div>
  <canvas id="thrustBars"></canvas>
  <div class="inst-head sub"><span class="label">Conversion</span><span class="axis">nozzle ° vs airspeed kt</span></div>
  <canvas id="nozChart"></canvas>`;

// Side view for the dial (metres, nose right): fuselage outline, fin, canopy.
const SIDE = [[8.0, 0.87], [7.0, 1.25], [6.15, 1.5], [5.5, 1.99], [4.5, 2.22], [3.8, 2.17], [2.0, 2.1], [0, 1.97], [-3.5, 1.88], [-5.75, 1.42], [-5.75, 0.44], [-4.6, 0.16], [-3.0, 0.01], [0, 0.01], [2.0, 0.07], [4.0, 0.23], [6.0, 0.31], [7.0, 0.46]];
const FIN = [[-3.8, 1.75], [-5.6, 3.48], [-6.82, 3.48], [-5.8, 1.75]];
const CANOPY = [[6.15, 1.5], [5.5, 1.99], [4.5, 2.22], [3.8, 2.17], [4.6, 2.0], [6.0, 1.55]];

function buildDial(svg) {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  const K = 13.2, ox = 112, oy = 84;
  const P = ([x, y]) => [ox + x * K, oy - y * K];
  const path = (pts, close = true) => 'M' + pts.map((p) => P(p).map((v) => v.toFixed(1)).join(',')).join(' L') + (close ? ' Z' : '');
  el('path', { d: path(FIN), class: 'dial-wing' });
  el('path', { d: path(SIDE), class: 'dial-body' });
  el('path', { d: path(CANOPY), class: 'dial-canopy' });
  // fan: a disc seen edge-on, with the drive shaft and clutch running forward from the engine
  const [fx, fy] = P([2.9, 1.75]);
  el('line', { x1: P([0.2, 1.1])[0], y1: P([0.2, 1.1])[1], x2: P([2.3, 1.1])[0], y2: P([2.3, 1.1])[1], class: 'dial-shaft' });
  const clutch = el('rect', { x: P([2.15, 1.3])[0], y: P([2.15, 1.3])[1], width: 0.35 * K, height: 0.4 * K, rx: 2, class: 'dial-clutch' });
  const fan = el('rect', { x: fx - 0.62 * K, y: fy - 2, width: 1.24 * K, height: 4, rx: 2, class: 'dial-fan' });
  // fan-air and exhaust direction arrows
  const fanJet = el('path', { d: '', class: 'dial-jet fan' });
  const nozJet = el('path', { d: '', class: 'dial-jet' });
  // doors: lift-fan door hinged at its rear, lower doors, auxiliary inlet
  const [dx, dy] = P([2.06, 2.12]);
  const door = el('line', { x1: dx, y1: dy, x2: dx + 1.67 * K, y2: dy, class: 'dial-door' });
  const [ax, ay] = P([0.04, 2.0]);
  const aux = el('line', { x1: ax, y1: ay, x2: ax + 1.32 * K, y2: ay, class: 'dial-door thin' });
  const [lx, ly] = P([2.3, 0.15]);
  const lower = el('line', { x1: lx, y1: ly, x2: lx + 1.2 * K, y2: ly, class: 'dial-door thin' });
  // nozzle: a bent duct from the end of the engine
  const noz = el('path', { d: '', class: 'dial-nozzle' });
  // angle scale around the nozzle
  const [nx, ny] = P([-4.6, 1.0]);
  const R = 30, pt = (a, r) => [nx - r * Math.cos(a * Math.PI / 180), ny + r * Math.sin(a * Math.PI / 180)];
  const arc = (a0, a1, r) => { const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r); return `M${x0},${y0} A${r},${r} 0 0 ${a1 > a0 ? 0 : 1} ${x1},${y1}`; };
  el('path', { d: arc(0, 95, R), class: 'dial-track thin' });
  const prog = el('path', { d: '', class: 'dial-prog thin' });
  for (const a of [0, 45, 90]) { const [x0, y0] = pt(a, R - 4), [x1, y1] = pt(a, R + 4); el('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'dial-tick' }); }
  for (const [a, t] of [[0, '0'], [90, '90']]) { const [x, y] = pt(a, R + 9); el('text', { x, y: y + 4, class: 'dial-num', 'text-anchor': 'middle' }).textContent = t; }

  return {
    set(st) {
      const rot = (x0, y0, len, deg) => [x0 + len * Math.cos(deg * Math.PI / 180), y0 - len * Math.sin(deg * Math.PI / 180)];
      const [x2, y2] = rot(dx, dy, 1.67 * K, st.upperDoor * 68);
      door.setAttribute('x2', x2); door.setAttribute('y2', y2);
      const [x3, y3] = rot(ax, ay, 1.32 * K, st.auxDoor * 32);
      aux.setAttribute('x2', x3); aux.setAttribute('y2', y3);
      const [x4, y4] = rot(lx, ly, 1.2 * K, -st.lowerDoor * 75);
      lower.setAttribute('x2', x4); lower.setAttribute('y2', y4);
      fan.classList.toggle('on', st.fan > 0.1);
      clutch.classList.toggle('on', st.clutch > 0.5);
      clutch.classList.toggle('mid', st.clutch > 0.02 && st.clutch < 0.98);
      // nozzle: three segments, each bent by a third of the angle
      let x = nx, y = ny, a = 0;
      const pts = [[x, y]], seg = 0.5 * K;
      for (let i = 0; i < 3; i++) { a += st.nozzle / 3; x -= seg * Math.cos(a * Math.PI / 180); y += seg * Math.sin(a * Math.PI / 180); pts.push([x, y]); }
      noz.setAttribute('d', 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' L'));
      prog.setAttribute('d', st.nozzle > 0.5 ? arc(0, Math.min(95, st.nozzle), R) : '');
      // exhaust arrows scaled with thrust
      const nl = 34 * Math.min(1, st.nozT / THRUST.dry);
      nozJet.setAttribute('d', nl > 2 ? `M${x},${y} L${x - nl * Math.cos(a * Math.PI / 180)},${y + nl * Math.sin(a * Math.PI / 180)}` : '');
      const fl = 30 * Math.min(1, st.fanT / THRUST.fan), va = (90 + st.vane) * Math.PI / 180, [bx, by] = P([2.9, 0.1]);
      fanJet.setAttribute('d', fl > 2 ? `M${bx},${by} L${bx - fl * Math.cos(va)},${by + fl * Math.sin(va)}` : '');
    },
  };
}

function setupCanvas(cv, w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export function createInstruments(el, TL) {
  el.innerHTML = PANEL;
  const $ = (id) => document.getElementById(id);
  const dial = buildDial($('stovlDial'));
  const mono = '10px ui-monospace, SFMono-Regular, Menlo, monospace';

  // thrust split: fan, nozzle, roll posts, against the weight
  const BW = 272, BH = 104;
  const bctx = setupCanvas($('thrustBars'), BW, BH);
  const BARS = [['Lift fan', 'fanT', '#5fd4e6'], ['Nozzle', 'nozT', '#ff6fa8'], ['Roll L', 'rollL', '#b48cff'], ['Roll R', 'rollR', '#b48cff']];
  const XB = (lbf) => 52 + (lbf / 30000) * (BW - 60);
  function drawBars(st) {
    bctx.clearRect(0, 0, BW, BH);
    bctx.font = mono;
    bctx.strokeStyle = 'rgba(255,255,255,0.07)'; bctx.fillStyle = 'rgba(200,215,225,0.55)';
    for (let k = 0; k <= 30000; k += 10000) { bctx.beginPath(); bctx.moveTo(XB(k), 4); bctx.lineTo(XB(k), BH - 18); bctx.stroke(); bctx.fillText(k / 1000 + 'k', XB(k) - (k ? 8 : 2), BH - 5); }
    BARS.forEach(([name, key, col], i) => {
      const y = 6 + i * 20;
      bctx.fillStyle = 'rgba(200,215,225,0.7)'; bctx.fillText(name, 0, y + 10);
      bctx.fillStyle = 'rgba(255,255,255,0.05)'; bctx.fillRect(XB(0), y, XB(30000) - XB(0), 13);
      bctx.fillStyle = col; bctx.globalAlpha = 0.85; bctx.fillRect(XB(0), y, XB(st[key]) - XB(0), 13); bctx.globalAlpha = 1;
      if (st[key] > 50) {
        const label = Math.round(st[key]).toLocaleString('en-GB'), inside = XB(st[key]) - XB(0) > 48;
        bctx.fillStyle = inside ? 'rgba(10,14,18,0.85)' : 'rgba(200,215,225,0.8)';
        bctx.fillText(label, inside ? XB(0) + 4 : XB(st[key]) + 4, y + 10);
      }
    });
  }

  // nozzle angle against airspeed, with the corridor and the flight's trace
  const CW = 272, CHh = 140, pad = { l: 30, r: 8, t: 8, b: 22 };
  const cctx = setupCanvas($('nozChart'), CW, CHh);
  const trace = TL.trace();
  const KMAX = 250;
  const X = (kt) => pad.l + (Math.min(kt, KMAX) / KMAX) * (CW - pad.l - pad.r);
  const Yp = (n) => CHh - pad.b - (n / 100) * (CHh - pad.t - pad.b);
  function drawChart(t, st) {
    const c = cctx;
    c.clearRect(0, 0, CW, CHh);
    c.font = mono;
    c.strokeStyle = 'rgba(255,255,255,0.07)'; c.fillStyle = 'rgba(200,215,225,0.55)'; c.lineWidth = 1;
    for (let kt = 0; kt <= KMAX; kt += 50) { c.beginPath(); c.moveTo(X(kt), Yp(0)); c.lineTo(X(kt), Yp(100)); c.stroke(); c.fillText(kt, X(kt) - (kt ? 9 : 2), CHh - 7); }
    for (let n = 0; n <= 90; n += 30) { c.beginPath(); c.moveTo(X(0), Yp(n)); c.lineTo(X(KMAX), Yp(n)); c.stroke(); c.fillText(n + '°', 2, Yp(n) + 3); }
    c.beginPath();
    CORRIDOR.kt.forEach((kt, i) => { const x = X(kt), y = Yp(CORRIDOR.hi[i]); i ? c.lineTo(x, y) : c.moveTo(x, y); });
    for (let i = CORRIDOR.kt.length - 1; i >= 0; i--) c.lineTo(X(CORRIDOR.kt[i]), Yp(CORRIDOR.lo[i]));
    c.closePath();
    c.fillStyle = 'rgba(95,212,230,0.12)'; c.fill();
    c.strokeStyle = 'rgba(95,212,230,0.45)'; c.stroke();
    c.fillStyle = 'rgba(95,212,230,0.7)'; c.fillText('jet-borne', X(6), Yp(70)); c.fillText('wing-borne', X(150), Yp(16));
    const line = (pred, style, w) => {
      c.beginPath(); let first = true;
      for (const [tt, kt, n] of trace) { if (!pred(tt)) continue; const x = X(kt), y = Yp(n); first ? c.moveTo(x, y) : c.lineTo(x, y); first = false; }
      c.strokeStyle = style; c.lineWidth = w; c.stroke();
    };
    line(() => true, 'rgba(255,255,255,0.14)', 1.2);
    line((tt) => tt <= t, 'rgba(255,181,71,0.9)', 2);
    const x = X(st.airspeed * KT), y = Yp(st.nozzle);
    c.beginPath(); c.arc(x, y, 7, 0, Math.PI * 2); c.fillStyle = 'rgba(255,181,71,0.22)'; c.fill();
    c.beginPath(); c.arc(x, y, 3.5, 0, Math.PI * 2); c.fillStyle = '#ffb547'; c.fill();
  }

  const txt = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };

  return {
    update(st) {
      dial.set(st);
      txt('nozVal', st.nozzle.toFixed(0) + '°');
      txt('clutchVal', st.clutch > 0.98 ? 'CLUTCH IN · FAN ' + Math.round(st.fan * 100) + '%' : st.clutch > 0.02 ? 'CLUTCH ENGAGING' : st.fan > 0.02 ? 'FAN WINDING DOWN' : 'CLUTCH OUT');
      const doors = st.upperDoor;
      const mode = doors < 0.01 ? 'CTOL' : doors < 0.99 ? 'CONVERTING' : st.wow ? 'STOVL' : st.airspeed * KT < 40 ? 'HOVER' : st.wingShare < 0.98 ? 'JET-BORNE' : 'STOVL';
      const badge = $('modeBadge'); txt('modeBadge', mode); badge.dataset.mode = mode;
      txt('rIas', Math.round(st.airspeed * KT).toString());
      txt('rAlt', Math.round(st.alt * FT).toString());
      txt('rVs', (Math.round(st.vs * FT * 60 / 10) * 10).toString());
      txt('rThr', st.rpm < 0.05 ? 'OFF' : st.power > 0.97 ? 'MAX' : st.power < 0.12 ? 'IDLE' : Math.round(st.power * 100) + '%');
      txt('rJet', st.wow ? '–' : Math.round(Math.min(1, 1 - st.wingShare) * 100).toString());
      txt('rGear', st.gear > 0.99 ? 'DOWN' : st.gear < 0.01 ? 'UP' : 'TRANSIT');
      drawBars(st);
      drawChart(st.t, st);
    },
  };
}
