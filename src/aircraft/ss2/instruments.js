import { FT, KT, FEATHER_DEG, H_LOWER, ELEV } from './timeline.js';

const PANEL = `
  <div class="inst-head">
    <span class="label">Feather</span>
    <span class="mode" id="modeBadge" data-mode="LOCKED">LOCKED</span>
  </div>
  <div class="dial-wrap feather-wrap">
    <svg id="featherDial" viewBox="0 0 240 132"></svg>
    <div class="dial-val" id="featherVal">0°</div>
    <div class="dial-sub" id="lockState">LOCKS CLOSED</div>
  </div>
  <div class="readouts">
    <div><span>Altitude</span><b id="rAlt">0</b><em id="rAltU">ft</em></div>
    <div><span>Mach</span><b id="rMach">0.00</b><em></em></div>
    <div><span>Load</span><b id="rLoad">1.0</b><em>g</em></div>
    <div><span>Climb rate</span><b id="rVs">0</b><em>m/s</em></div>
    <div><span>Rocket</span><b id="rMotor">SAFE</b><em id="rMotorU"></em></div>
    <div><span>True airspeed</span><b id="rTas">0</b><em>kt</em></div>
  </div>
  <div class="inst-head sub"><span class="label">Flight profile</span><span class="axis">altitude vs minutes from release</span></div>
  <canvas id="profile"></canvas>`;

// Side-view silhouette for the dial, in metres (nose to the right): fuselage outline and the feather
// (boom and fin) drawn about the hinge.
const BODY = [[9.0, 1.73], [8.3, 2.2], [7.6, 2.48], [6.6, 2.76], [5.4, 2.95], [4.2, 3.04], [0, 3.08], [-3.0, 2.92], [-5.0, 2.56], [-5.6, 2.46],
  [-5.6, 1.38], [-4.2, 1.14], [-3.0, 0.96], [0, 0.8], [4.2, 0.82], [6.6, 0.95], [7.6, 1.13], [8.3, 1.34], [8.75, 1.52]];
const WINGSEC = [[4.6, 1.18], [-1.3, 1.32], [-1.3, 1.08]];
const FEATHER = [[-1.3, 1.62], [-2.6, 1.78], [-5.0, 3.75], [-7.4, 5.15], [-8.8, 5.15], [-9.3, 1.5], [-6.0, 1.05], [-1.3, 1.16]];
const HINGE = [-1.3, 1.42];

function buildDial(svg) {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  const K = 9.2, cx = 112, cy = 112;
  const P = ([x, y]) => [cx + x * K, cy - y * K];
  const path = (pts) => 'M' + pts.map((p) => P(p).map((v) => v.toFixed(1)).join(',')).join(' L') + ' Z';
  const [hx, hy] = P(HINGE), R = 66;
  // arc from 0° (feather down, pointing aft) to 60° up, around the hinge
  const pt = (a, r) => [hx - r * Math.cos(a * Math.PI / 180), hy - r * Math.sin(a * Math.PI / 180)];
  const arc = (a0, a1, r) => { const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r); return `M${x0},${y0} A${r},${r} 0 0 1 ${x1},${y1}`; };
  el('path', { d: arc(0, FEATHER_DEG, R), class: 'dial-track' });
  const prog = el('path', { d: '', class: 'dial-prog' });
  for (const a of [0, 15, 30, 45, 60]) {
    const [x0, y0] = pt(a, R - 5), [x1, y1] = pt(a, R + (a % 30 === 0 ? 7 : 4));
    el('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'dial-tick' });
  }
  for (const [a, t] of [[0, '0°'], [30, '30°'], [60, '60°']]) { const [x, y] = pt(a, R + 16); el('text', { x, y: y + 4, class: 'dial-num', 'text-anchor': 'middle' }).textContent = t; }
  const feather = el('g', {});
  el('path', { d: path(FEATHER), class: 'dial-nac' }, feather);
  el('path', { d: path(BODY), class: 'dial-body' });
  el('path', { d: path(WINGSEC), class: 'dial-wing' });
  const lock = el('circle', { cx: hx, cy: hy, r: 3.6, class: 'dial-pivot' });
  // the oncoming air while feathered: from below
  const wind = el('g', { class: 'dial-wind' });
  for (const dx of [-30, 0, 30]) el('path', { d: `M${cx + dx},${cy + 18} l0,-14 m-4,5 l4,-5 l4,5` }, wind);
  return {
    set(a, locked, windOn) {
      feather.setAttribute('transform', `rotate(${a} ${hx} ${hy})`);
      prog.setAttribute('d', a > 0.3 ? arc(0, Math.min(FEATHER_DEG, a), R) : '');
      lock.classList.toggle('unlocked', !locked);
      wind.style.opacity = windOn;
    },
  };
}

export function createInstruments(el, TL) {
  el.innerHTML = PANEL;
  const $ = (id) => document.getElementById(id);
  const dial = buildDial($('featherDial'));
  const ev = TL.events;

  // altitude profile chart: the whole free flight, from release to the stop
  const cv = $('profile'), ctx = cv.getContext('2d');
  const prof = TL.profile();
  const CW = 272, CH = 150, pad = { l: 30, r: 8, t: 10, b: 22 };
  const TMAX = Math.ceil(ev.flightTime / 60) * 60, HMAX = 100000;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = CW * dpr; cv.height = CH * dpr; cv.style.width = CW + 'px'; cv.style.height = CH + 'px';
  const X = (t) => pad.l + (t / TMAX) * (CW - pad.l - pad.r);
  const Y = (h) => CH - pad.b - (h / HMAX) * (CH - pad.t - pad.b);
  const burnEnd = ev.burnout, raiseAt = ev.raise, lowerAt = ev.lower;
  function draw(st) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CW, CH);
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.fillStyle = 'rgba(200,215,225,0.55)'; ctx.lineWidth = 1;
    for (let m = 0; m <= TMAX / 60; m += 2) { ctx.beginPath(); ctx.moveTo(X(m * 60), Y(0)); ctx.lineTo(X(m * 60), Y(HMAX)); ctx.stroke(); ctx.fillText(String(m), X(m * 60) - 3, CH - 8); }
    for (const h of [0, 25000, 50000, 75000, 100000]) { ctx.beginPath(); ctx.moveTo(X(0), Y(h)); ctx.lineTo(X(TMAX), Y(h)); ctx.stroke(); ctx.fillText(String(h / 1000), 4, Y(h) + 3); }
    // boundaries: 80 km (US astronaut wings), 100 km (Kármán line), feather-down height
    const dashed = (h, style, label) => {
      ctx.setLineDash([4, 4]); ctx.strokeStyle = style; ctx.beginPath(); ctx.moveTo(X(0), Y(h)); ctx.lineTo(X(TMAX), Y(h)); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = style; ctx.fillText(label, X(TMAX) - ctx.measureText(label).width - 2, Y(h) - 3);
    };
    dashed(80000, 'rgba(180,170,255,0.7)', '80 km');
    dashed(100000, 'rgba(255,255,255,0.35)', 'Kármán 100 km');
    dashed(H_LOWER, 'rgba(95,212,230,0.6)', 'feather down');
    // whole trajectory faint, flown part bright and coloured by configuration
    ctx.beginPath(); prof.forEach(([t, h], i) => (i ? ctx.lineTo(X(t), Y(h - ELEV)) : ctx.moveTo(X(t), Y(h - ELEV))));
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1.2; ctx.stroke();
    const seg = (t0, t1, style) => {
      const end = Math.min(t1, st.tff); if (end <= t0) return;
      ctx.beginPath(); let first = true;
      for (const [t, h] of prof) { if (t < t0 || t > end) continue; first ? ctx.moveTo(X(t), Y(h - ELEV)) : ctx.lineTo(X(t), Y(h - ELEV)); first = false; }
      ctx.strokeStyle = style; ctx.lineWidth = 2; ctx.stroke();
    };
    seg(0, burnEnd, 'rgba(255,181,71,0.95)');                  // rocket burning
    seg(burnEnd, raiseAt, 'rgba(255,255,255,0.75)');
    seg(raiseAt, lowerAt + 20, 'rgba(180,170,255,0.95)');     // feathered
    seg(lowerAt + 20, 1e9, 'rgba(95,212,230,0.95)');          // gliding
    ctx.fillStyle = 'rgba(255,181,71,0.85)'; ctx.fillText('burn', X(burnEnd) + 4, Y(35000));
    ctx.fillStyle = 'rgba(180,170,255,0.9)'; ctx.fillText('feathered', X(ev.apogee) - 24, Y(60000));
    ctx.fillStyle = 'rgba(95,212,230,0.9)'; ctx.fillText('glide', X(lowerAt + 120), Y(12000));
    if (st.tff >= 0) {
      const x = X(Math.min(TMAX, st.tff)), y = Y(st.alt);
      ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,181,71,0.22)'; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fillStyle = '#ffb547'; ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(200,215,225,0.7)';
      ctx.fillText(`release in ${Math.ceil(-st.tff / 60)} min`, X(0) + 6, Y(0) - 6);
    }
  }

  const txt = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  const fmt = (n) => Math.round(n).toLocaleString('en-GB');

  return {
    update(st) {
      const a = st.feather * FEATHER_DEG;
      const rising = st.tff > 0 && st.tff < ev.raise + 15 && st.feather > 0.002 && st.feather < 0.998;
      const lowering = st.tff > ev.lower && st.feather > 0.002 && st.feather < 0.998;
      const mode = rising ? 'RAISING' : lowering ? 'LOWERING' : st.feather >= 0.998 ? 'FEATHERED' : st.lock ? 'UNLOCKED' : 'LOCKED';
      const badge = $('modeBadge'); txt('modeBadge', mode); badge.dataset.mode = mode;
      dial.set(a, !st.lock, st.feather > 0.5 && st.q > 100 ? 1 : 0);
      txt('featherVal', a.toFixed(a < 10 && a > 0.05 ? 1 : 0) + '°');
      txt('lockState', st.lock ? 'LOCKS OPEN' : 'LOCKS CLOSED');
      const altFt = st.altMSL * FT;
      if (st.altMSL > 30000) { txt('rAlt', (st.altMSL / 1000).toFixed(1)); txt('rAltU', 'km'); } else { txt('rAlt', fmt(altFt)); txt('rAltU', 'ft'); }
      txt('rMach', st.mach.toFixed(2));
      txt('rLoad', st.load.toFixed(1));
      txt('rVs', (st.vs >= 0 ? '+' : '') + Math.round(st.vs));
      txt('rTas', fmt(st.airspeed * KT));
      if (st.motor > 0.02) { txt('rMotor', Math.round(st.thrust / 1000).toString()); txt('rMotorU', 'kN'); }
      else { txt('rMotor', st.tff > ev.burnout - 1 ? 'SPENT' : st.tff > 0 ? 'ARMED' : 'SAFE'); txt('rMotorU', ''); }
      draw(st);
    },
  };
}
