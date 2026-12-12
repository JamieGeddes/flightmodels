import { CORRIDOR } from './timeline.js';
import { smooth } from '../../core/math.js';

const KT = 1.943844, FT = 3.28084;

function buildDial(svg) {
  const cx = 78, cy = 112, R = 86, NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  const pt = (a, r) => [cx + r * Math.cos(a * Math.PI / 180), cy - r * Math.sin(a * Math.PI / 180)];
  const arc = (a0, a1, r) => { const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r); return `M${x0},${y0} A${r},${r} 0 0 0 ${x1},${y1}`; };
  el('path', { d: arc(0, 97.5, R), class: 'dial-track' });
  const prog = el('path', { d: arc(0, 90, R), class: 'dial-prog' });
  for (const a of [0, 15, 30, 45, 60, 75, 90, 97.5]) {
    const [x0, y0] = pt(a, R - 6), [x1, y1] = pt(a, R + (a % 45 === 0 ? 7 : 4));
    el('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'dial-tick' });
  }
  for (const [a, t] of [[0, '0°'], [45, '45°'], [90, '90°']]) {
    const [x, y] = pt(a, R + 17);
    el('text', { x, y: y + 4, class: 'dial-num', 'text-anchor': 'middle' }).textContent = t;
  }
  el('path', { d: 'M48,114 Q78,104 116,112 Q78,120 48,114 Z', class: 'dial-wing' });
  const g = el('g', {});
  el('rect', { x: cx - 26, y: cy - 9, width: 60, height: 18, rx: 9, class: 'dial-nac' }, g);
  el('path', { d: `M${cx + 34},${cy - 6} Q${cx + 44},${cy} ${cx + 34},${cy + 6} Z`, class: 'dial-nac' }, g);
  el('line', { x1: cx + 38, y1: cy - 44, x2: cx + 38, y2: cy + 44, class: 'dial-rotor' }, g);
  el('circle', { cx, cy, r: 3, class: 'dial-pivot' });
  return {
    set(n) {
      g.setAttribute('transform', `rotate(${-n} ${cx} ${cy})`);
      prog.setAttribute('d', n > 0.2 ? arc(0, n, R) : '');
    },
  };
}

const PANEL = `
  <div class="inst-head">
    <span class="label">Nacelle angle</span>
    <span class="mode" id="modeBadge" data-mode="VTOL">VTOL MODE</span>
  </div>
  <div class="dial-wrap">
    <svg id="dial" viewBox="-10 0 200 130"></svg>
    <div class="dial-val" id="nacVal">90.0°</div>
  </div>
  <div class="readouts">
    <div><span>Airspeed</span><b id="rIas">0</b><em>kt</em></div>
    <div><span>Altitude</span><b id="rAlt">0</b><em>ft</em></div>
    <div><span>Rotor</span><b id="rNr">0</b><em>% Nr</em></div>
    <div><span>Pitch</span><b id="rPitch">0</b><em></em></div>
    <div><span>Gear</span><b id="rGear">DOWN</b><em></em></div>
    <div><span>Flaperons</span><b id="rFlap">0°</b><em></em></div>
  </div>
  <div class="inst-head sub"><span class="label">Conversion corridor</span><span class="axis">nacelle ° vs airspeed kt</span></div>
  <canvas id="corridor"></canvas>`;

export function createInstruments(el, TL) {
  el.innerHTML = PANEL;
  const $ = (id) => document.getElementById(id);
  const dial = buildDial($('dial'));

  // conversion corridor chart
  const cv = $('corridor'), ctx = cv.getContext('2d');
  const traj = [];
  for (let t = 0; t <= TL.total; t += 0.2) traj.push([t, TL.kin(t)[1] * KT, TL.nacelleAt(t)]);
  const CW = 272, CHh = 150, pad = { l: 30, r: 8, t: 10, b: 24 };
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = CW * dpr; cv.height = CHh * dpr; cv.style.width = CW + 'px'; cv.style.height = CHh + 'px';
  const X = (kt) => pad.l + (kt / 300) * (CW - pad.l - pad.r);
  const Yp = (n) => CHh - pad.b - (n / 100) * (CHh - pad.t - pad.b);
  function drawCorridor(t, st) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CW, CHh);
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.fillStyle = 'rgba(200,215,225,0.55)'; ctx.lineWidth = 1;
    for (let kt = 0; kt <= 300; kt += 100) { ctx.beginPath(); ctx.moveTo(X(kt), Yp(0)); ctx.lineTo(X(kt), Yp(100)); ctx.stroke(); ctx.fillText(kt, X(kt) - (kt ? 9 : 2), CHh - 9); }
    for (let n = 0; n <= 90; n += 30) { ctx.beginPath(); ctx.moveTo(X(0), Yp(n)); ctx.lineTo(X(300), Yp(n)); ctx.stroke(); ctx.fillText(n + '°', 4, Yp(n) + 3); }
    ctx.beginPath();
    CORRIDOR.n.forEach((n, i) => { const x = X(CORRIDOR.hi[i]), y = Yp(n); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    for (let i = CORRIDOR.n.length - 1; i >= 0; i--) ctx.lineTo(X(CORRIDOR.lo[i]), Yp(CORRIDOR.n[i]));
    ctx.closePath();
    ctx.fillStyle = 'rgba(95,212,230,0.12)'; ctx.fill();
    ctx.strokeStyle = 'rgba(95,212,230,0.45)'; ctx.stroke();
    ctx.fillStyle = 'rgba(95,212,230,0.7)'; ctx.fillText('corridor', X(150), Yp(62));
    const line = (pred, style, w) => {
      ctx.beginPath(); let first = true;
      for (const [tt, kt, n] of traj) { if (!pred(tt)) continue; const x = X(kt), y = Yp(n); first ? ctx.moveTo(x, y) : ctx.lineTo(x, y); first = false; }
      ctx.strokeStyle = style; ctx.lineWidth = w; ctx.stroke();
    };
    line(() => true, 'rgba(255,255,255,0.14)', 1.2);
    line((tt) => tt <= t, 'rgba(255,181,71,0.9)', 2);
    const x = X(st.v * KT), y = Yp(st.nacelle);
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,181,71,0.22)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fillStyle = '#ffb547'; ctx.fill();
  }

  const txt = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };

  return {
    update(st, S) {
      const stowNacelle = S.action > 0 ? st.nacelle * (1 - smooth(0.5, 0.72, S.action)) : null;
      const n = stowNacelle ?? st.nacelle;
      dial.set(n);
      txt('nacVal', n.toFixed(1) + '°');
      const mode = S.action > 0.02 ? 'STOWING' : n >= 85 ? 'VTOL' : n <= 0.5 ? 'AIRPLANE' : 'CONVERSION';
      const badge = $('modeBadge'); txt('modeBadge', mode + ' MODE'); badge.dataset.mode = mode;
      txt('rIas', Math.round(st.v * KT).toString());
      txt('rAlt', Math.round(st.alt * FT).toString());
      txt('rNr', Math.round(st.rotor * st.nr).toString());
      txt('rGear', st.gear > 0.99 ? 'DOWN' : st.gear < 0.01 ? 'UP' : 'TRANSIT');
      txt('rFlap', Math.round(st.flap * (1 - (S.action > 0.4 ? 1 : 0))) + '°');
      txt('rPitch', (st.pitch * (1 - st.wow) * 57.2958).toFixed(1) + '°');
      drawCorridor(st.t, st);
    },
  };
}
