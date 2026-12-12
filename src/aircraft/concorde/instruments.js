import { KT, FT, CG_LIMITS } from './timeline.js';
import { interp } from '../../core/math.js';

const PANEL = `
  <div class="inst-head">
    <span class="label">Nose and visor</span>
    <span class="mode" id="modeBadge" data-mode="PARKED">PARKED</span>
  </div>
  <div class="dial-wrap nose-wrap">
    <svg id="noseDial" viewBox="0 0 280 112"></svg>
    <div class="dial-val" id="noseVal">0.0°</div>
    <div class="dial-sub" id="visorVal">VISOR UP</div>
  </div>
  <div class="detents" id="detents">
    <span data-d="0">UP · 0°</span><span data-d="1">DN · 0°</span><span data-d="2">DN · 5°</span><span data-d="3">DN · 12.5°</span>
  </div>
  <div class="readouts">
    <div><span>True airspeed</span><b id="rTas">0</b><em>kt</em></div>
    <div><span>Mach</span><b id="rMach">0.00</b><em></em></div>
    <div><span>Altitude</span><b id="rAlt">0</b><em>ft</em></div>
    <div><span>Reheat</span><b id="rRh">OFF</b><em></em></div>
    <div><span>Intake ramps</span><b id="rRamp">0</b><em>%</em></div>
    <div><span>Nozzle buckets</span><b id="rBkt">21°</b><em></em></div>
    <div><span>Nose skin</span><b id="rTemp">15</b><em>°C</em></div>
    <div><span>Gear</span><b id="rGear">DOWN</b><em></em></div>
  </div>
  <div class="inst-head sub"><span class="label">Fuel trim</span><span class="axis">CG % chord vs Mach</span></div>
  <div class="trim-row">
    <div class="tankbar"><i id="tankF"></i><span>Fwd 9 + 10</span></div>
    <div class="tankbar"><i id="tankA"></i><span>Tail 11</span></div>
    <div class="cgval"><b id="rCg">53.5</b><em>% CG</em></div>
  </div>
  <canvas id="cgChart"></canvas>`;

// Side view of the forebody for the nose indicator (metres: d aft of the nose, height above the hinge line).
const FWD = [[7, 1.45], [8.3, 2.32], [10, 2.52], [16, 2.97], [16, -0.3], [8.3, -0.02], [7, 0]];
const NOSE = [[0, 0.41], [2, 0.76], [4, 1.07], [6, 1.34], [7, 1.45], [7, 0], [6, 0.06], [4, 0.17], [2, 0.29], [0, 0.41]];
const VIS = [[3.0, 0.93], [4, 1.2], [5, 1.43], [6, 1.72], [7, 2.05], [8.3, 2.34], [8.6, 2.36], [7.4, 1.55], [5.4, 1.32], [3.0, 0.93]];

function buildNoseDial(svg) {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  const K = 12, hx = 44 + 7 * K, hy = 74;
  const P = ([d, y]) => [hx - (7 - d) * K, hy - y * K];
  const path = (pts) => 'M' + pts.map((p) => P(p).map((v) => v.toFixed(1)).join(',')).join(' L') + ' Z';
  // detent rays from the hinge
  for (const a of [0, 5, 12.5]) {
    const r = 7.6 * K, x = hx - r * Math.cos(a * Math.PI / 180), y = hy + 0.41 * K + r * Math.sin(a * Math.PI / 180) * 1;
    el('line', { x1: hx, y1: hy + 0.41 * K, x2: x, y2: y, class: 'dial-tick dim' });
    el('text', { x: x - 4, y: y + 3.5, class: 'dial-num', 'text-anchor': 'end' }).textContent = `${a}°`;
  }
  el('path', { d: path(FWD), class: 'dial-body' });
  const screen = el('path', { d: `M${P([7, 1.45]).join(',')} L${P([8.3, 2.32]).join(',')}`, class: 'dial-screen' });
  const g = el('g', {});
  el('path', { d: path(NOSE), class: 'dial-body' }, g);
  const vg = el('g', {}, g);
  el('path', { d: path(VIS), class: 'dial-visor' }, vg);
  el('circle', { cx: hx, cy: hy, r: 2.6, class: 'dial-pivot' });
  return {
    set(nose, visor) {
      g.setAttribute('transform', `rotate(${-nose} ${hx} ${hy})`);
      vg.setAttribute('transform', `translate(${(-0.18 * (1 - visor) * K).toFixed(1)} ${(0.64 * (1 - visor) * K).toFixed(1)})`);
      screen.classList.toggle('lit', visor < 0.5);
    },
  };
}

export function createInstruments(el, TL) {
  el.innerHTML = PANEL;
  const $ = (id) => document.getElementById(id);
  const dial = buildNoseDial($('noseDial'));
  const detents = [...el.querySelectorAll('[data-d]')];

  // CG against Mach chart
  const cv = $('cgChart'), ctx = cv.getContext('2d');
  const trace = TL.trace();
  const CW = 272, CH = 150, pad = { l: 30, r: 8, t: 10, b: 22 };
  const MMAX = 2.2, C0 = 50.5, C1 = 60.5;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = CW * dpr; cv.height = CH * dpr; cv.style.width = CW + 'px'; cv.style.height = CH + 'px';
  const Xm = (m) => pad.l + (m / MMAX) * (CW - pad.l - pad.r);
  const Yc = (c) => CH - pad.b - ((c - C0) / (C1 - C0)) * (CH - pad.t - pad.b);
  function draw(t, st) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CW, CH);
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.fillStyle = 'rgba(200,215,225,0.55)'; ctx.lineWidth = 1;
    for (let m = 0; m <= 2.0001; m += 0.5) { ctx.beginPath(); ctx.moveTo(Xm(m), Yc(C0)); ctx.lineTo(Xm(m), Yc(C1)); ctx.stroke(); ctx.fillText(m.toFixed(1), Xm(m) - (m ? 9 : 2), CH - 8); }
    for (const c of [52, 54, 56, 58, 60]) { ctx.beginPath(); ctx.moveTo(Xm(0), Yc(c)); ctx.lineTo(Xm(MMAX), Yc(c)); ctx.stroke(); ctx.fillText(String(c), 6, Yc(c) + 3); }
    // permitted band (approximate)
    ctx.beginPath();
    for (let m = 0; m <= MMAX + 1e-6; m += 0.05) { const y = Yc(interp(CG_LIMITS.mach, CG_LIMITS.aft, m)); m ? ctx.lineTo(Xm(m), y) : ctx.moveTo(Xm(m), y); }
    for (let m = MMAX; m >= -1e-6; m -= 0.05) ctx.lineTo(Xm(m), Yc(interp(CG_LIMITS.mach, CG_LIMITS.fwd, m)));
    ctx.closePath(); ctx.fillStyle = 'rgba(123,224,138,0.10)'; ctx.fill();
    ctx.strokeStyle = 'rgba(123,224,138,0.45)'; ctx.stroke();
    ctx.fillStyle = 'rgba(123,224,138,0.75)'; ctx.fillText('permitted CG', Xm(0.08), Yc(55.4));
    ctx.fillStyle = 'rgba(200,215,225,0.5)'; ctx.fillText('aft ↑', Xm(1.82), Yc(51.6));
    const line = (pred, k, style, w, dash) => {
      ctx.beginPath(); let first = true;
      for (const row of trace) { if (!pred(row[0])) continue; const x = Xm(Math.min(MMAX, row[1])), y = Yc(row[k]); first ? ctx.moveTo(x, y) : ctx.lineTo(x, y); first = false; }
      ctx.setLineDash(dash || []); ctx.strokeStyle = style; ctx.lineWidth = w; ctx.stroke(); ctx.setLineDash([]);
    };
    line(() => true, 2, 'rgba(255,255,255,0.14)', 1.2);
    line((tt) => tt <= t, 2, 'rgba(255,181,71,0.9)', 2);
    // centre of pressure, now
    const xc = Xm(Math.min(MMAX, st.mach)), yp = Yc(st.cp), yg = Yc(st.cg);
    ctx.beginPath(); ctx.arc(xc, yp, 5, 0, Math.PI * 2); ctx.strokeStyle = '#7be08a'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.beginPath(); ctx.arc(xc, yg, 7, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,181,71,0.22)'; ctx.fill();
    ctx.beginPath(); ctx.arc(xc, yg, 3.5, 0, Math.PI * 2); ctx.fillStyle = '#ffb547'; ctx.fill();
    ctx.fillStyle = 'rgba(255,181,71,0.85)'; ctx.fillText('CG', xc + 8, yg + 4);
    ctx.fillStyle = 'rgba(123,224,138,0.85)'; ctx.fillText('CP', xc - 22, yp + 4);
  }

  const txt = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };

  return {
    update(st) {
      dial.set(st.nose, st.visor);
      txt('noseVal', st.nose.toFixed(1) + '°');
      txt('visorVal', st.visor > 0.98 ? 'VISOR UP' : st.visor < 0.02 ? 'VISOR DOWN' : 'VISOR MOVING');
      const moving = (st.visor > 0.02 && st.visor < 0.98) || [0, 5, 12.5].every((a) => Math.abs(st.nose - a) > 0.1);
      const det = moving ? -1 : st.visor > 0.5 ? 0 : st.nose < 1 ? 1 : st.nose < 6 ? 2 : 3;
      detents.forEach((d, i) => d.classList.toggle('on', i === det));
      const mode = moving ? 'MOVING' : ['SUPERSONIC', 'SUBSONIC', 'TAXI · T/O', 'LANDING'][det];
      const badge = $('modeBadge'); txt('modeBadge', mode); badge.dataset.mode = mode;
      txt('rTas', Math.round(st.airspeed * KT).toString());
      txt('rMach', st.mach.toFixed(2));
      txt('rAlt', Math.round(st.alt * FT).toString());
      txt('rRh', st.reheat > 0.5 ? 'ON ×4' : 'OFF');
      txt('rRamp', Math.round(st.ramps * 100).toString());
      txt('rBkt', st.reverse > 0.5 ? 'REVERSE' : st.bucket < 0.5 ? 'OPEN' : Math.round(st.bucket) + '°');
      txt('rTemp', Math.round(st.tempC).toString());
      txt('rGear', st.gear > 0.99 ? 'DOWN' : st.gear < 0.01 ? 'UP' : 'TRANSIT');
      txt('rCg', st.cg.toFixed(1));
      $('tankF').style.width = `${((1 - st.trimAft) * 100).toFixed(0)}%`;
      $('tankA').style.width = `${(st.trimAft * 100).toFixed(0)}%`;
      draw(st.t, st);
    },
  };
}
