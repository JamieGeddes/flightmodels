import { KT, FT, SCHEDULE, scheduledSweep } from './timeline.js';

const PANEL = `
  <div class="inst-head">
    <span class="label">Wing sweep</span>
    <span class="mode" id="modeBadge" data-mode="OVERSWEEP">OVERSWEEP</span>
  </div>
  <div class="dial-wrap sweep-wrap">
    <svg id="sweepDial" viewBox="0 0 220 150"></svg>
    <div class="dial-val" id="sweepVal">75.0°</div>
    <div class="dial-sub" id="sweepSrc">AUTO</div>
  </div>
  <div class="readouts">
    <div><span>Airspeed</span><b id="rIas">0</b><em>kt</em></div>
    <div><span>Mach</span><b id="rMach">0.00</b><em></em></div>
    <div><span>Altitude</span><b id="rAlt">0</b><em>ft</em></div>
    <div><span>Load</span><b id="rLoad">1.0</b><em>g</em></div>
    <div><span>Thrust</span><b id="rThr">OFF</b><em></em></div>
    <div><span>Flaps</span><b id="rFlap">UP</b><em></em></div>
    <div><span>Gear</span><b id="rGear">DOWN</b><em></em></div>
    <div><span>Hook</span><b id="rHook">UP</b><em></em></div>
  </div>
  <div class="inst-head sub"><span class="label">Sweep schedule</span><span class="axis">sweep ° vs Mach</span></div>
  <canvas id="schedule"></canvas>`;

// Top-view planform for the dial, in metres (nose up); wing in the 20° position.
const BODY = [[0, 9.6], [0.3, 8.6], [0.62, 7.0], [0.8, 5.5], [0.8, 4.2], [1.62, 3.6], [1.88, 2.5], [3.4, -1.04], [3.4, -4.6], [2.05, -4.7], [2.05, -5.6], [5.0, -8.1], [4.85, -9.6], [1.9, -9.1], [1.3, -9.7], [0, -9.75]];
const PIV = [2.28, -1.83];
const WINGP = [[2.3, -0.61], [9.56, -3.32], [9.56, -4.55], [2.3, -4.61]];

function buildDial(svg) {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  const K = 6.2, cx = 92, cy = 72;
  const P = ([z, x]) => [cx + z * K, cy - x * K];
  const mirror = (pts) => [...pts, ...pts.slice().reverse().map(([z, x]) => [-z, x])];
  const path = (pts) => 'M' + pts.map((p) => P(p).map((v) => v.toFixed(1)).join(',')).join(' L') + ' Z';
  // sweep scale around the starboard pivot
  const [px, py] = P(PIV), R = 54;
  const pt = (sw, r) => [px + r * Math.cos(sw * Math.PI / 180), py + r * Math.sin(sw * Math.PI / 180)];
  const arc = (a0, a1, r) => { const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r); return `M${x0},${y0} A${r},${r} 0 0 1 ${x1},${y1}`; };
  el('path', { d: arc(20, 68, R), class: 'dial-track' });
  el('path', { d: arc(68, 75, R), class: 'dial-track over' });
  const prog = el('path', { d: '', class: 'dial-prog' });
  for (const a of [20, 30, 40, 50, 60, 68, 75]) {
    const [x0, y0] = pt(a, R - 5), [x1, y1] = pt(a, R + (a === 20 || a === 68 ? 7 : 4));
    el('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'dial-tick' });
  }
  for (const [a, t] of [[20, '20°'], [68, '68°'], [75, '75']]) {
    const [x, y] = pt(a, R + 15);
    el('text', { x, y: y + 4, class: 'dial-num', 'text-anchor': 'middle' }).textContent = t;
  }
  // wings (drawn under the body), body on top
  const wings = [1, -1].map((s) => {
    const g = el('g', {});
    el('path', { d: path(WINGP.map(([z, x]) => [z * s, x])), class: 'dial-nac' }, g);
    return { g, s };
  });
  el('path', { d: path(mirror(BODY)), class: 'dial-body' });
  for (const s of [1, -1]) { const [x, y] = P([PIV[0] * s, PIV[1]]); el('circle', { cx: x, cy: y, r: 2.6, class: 'dial-pivot' }); }
  return {
    set(sw) {
      for (const w of wings) {
        const [x, y] = P([PIV[0] * w.s, PIV[1]]);
        w.g.setAttribute('transform', `rotate(${(sw - 20) * w.s} ${x} ${y})`);
      }
      prog.setAttribute('d', sw > 20.2 ? arc(20, Math.min(75, sw), R) : '');
      prog.classList.toggle('over', sw > 68.5);
    },
  };
}

export function createInstruments(el, TL) {
  el.innerHTML = PANEL;
  const $ = (id) => document.getElementById(id);
  const dial = buildDial($('sweepDial'));

  // sweep schedule chart
  const cv = $('schedule'), ctx = cv.getContext('2d');
  const trace = TL.trace();
  const CW = 272, CHh = 150, pad = { l: 30, r: 8, t: 10, b: 24 };
  const MMAX = 1.6;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = CW * dpr; cv.height = CHh * dpr; cv.style.width = CW + 'px'; cv.style.height = CHh + 'px';
  const X = (m) => pad.l + (m / MMAX) * (CW - pad.l - pad.r);
  const Yp = (s) => CHh - pad.b - ((s - 10) / 70) * (CHh - pad.t - pad.b);
  function draw(t, st, manual) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CW, CHh);
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.fillStyle = 'rgba(200,215,225,0.55)'; ctx.lineWidth = 1;
    for (let m = 0; m <= 1.6001; m += 0.4) { ctx.beginPath(); ctx.moveTo(X(m), Yp(10)); ctx.lineTo(X(m), Yp(80)); ctx.stroke(); ctx.fillText(m.toFixed(1), X(m) - (m ? 9 : 2), CHh - 9); }
    for (const s of [20, 45, 68]) { ctx.beginPath(); ctx.moveTo(X(0), Yp(s)); ctx.lineTo(X(MMAX), Yp(s)); ctx.stroke(); ctx.fillText(s + '°', 2, Yp(s) + 3); }
    // band between the schedule and full sweep: where the pilot may sweep manually
    ctx.beginPath();
    ctx.moveTo(X(0), Yp(68));
    for (let m = 0; m <= MMAX; m += 0.02) ctx.lineTo(X(m), Yp(68));
    for (let m = MMAX; m >= 0; m -= 0.02) ctx.lineTo(X(m), Yp(scheduledSweep(m)));
    ctx.closePath();
    ctx.fillStyle = manual ? 'rgba(95,212,230,0.16)' : 'rgba(95,212,230,0.08)'; ctx.fill();
    // oversweep band (on deck only)
    ctx.fillStyle = 'rgba(123,108,246,0.28)'; ctx.fillRect(X(0), Yp(75), X(0.12) - X(0), Yp(68) - Yp(75));
    // the schedule itself
    ctx.beginPath();
    SCHEDULE.mach.forEach((m, i) => { const x = X(Math.min(MMAX, m)), y = Yp(SCHEDULE.sweep[i]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.strokeStyle = 'rgba(95,212,230,0.75)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = 'rgba(95,212,230,0.8)'; ctx.fillText('auto schedule', X(0.98), Yp(60) + 16);
    ctx.fillStyle = 'rgba(95,212,230,0.55)'; ctx.fillText('manual aft', X(0.22), Yp(57));
    ctx.fillStyle = 'rgba(180,170,255,0.8)'; ctx.fillText('oversweep', X(0.14), Yp(72) + 3);
    const line = (pred, style, w) => {
      ctx.beginPath(); let first = true;
      for (const [tt, m, s] of trace) { if (!pred(tt)) continue; const x = X(Math.min(MMAX, m)), y = Yp(s); first ? ctx.moveTo(x, y) : ctx.lineTo(x, y); first = false; }
      ctx.strokeStyle = style; ctx.lineWidth = w; ctx.stroke();
    };
    line(() => true, 'rgba(255,255,255,0.14)', 1.2);
    line((tt) => tt <= t, 'rgba(255,181,71,0.9)', 2);
    const x = X(Math.min(MMAX, st.mach)), y = Yp(st.sweep);
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,181,71,0.22)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fillStyle = '#ffb547'; ctx.fill();
  }

  const txt = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };

  return {
    update(st, S) {
      const sw = st.sweep;
      dial.set(sw);
      txt('sweepVal', sw.toFixed(1) + '°');
      txt('sweepSrc', S.sweepManual != null ? 'MANUAL' : st.wow ? 'DECK' : 'AUTO · CADC');
      const mode = sw > 69 ? 'OVERSWEEP' : sw <= 20.5 ? 'SPREAD' : sw >= 67.5 ? 'SWEPT' : 'SWEEPING';
      const badge = $('modeBadge'); txt('modeBadge', mode); badge.dataset.mode = mode;
      txt('rIas', Math.round(st.airspeed * KT).toString());
      txt('rMach', st.mach.toFixed(2));
      txt('rAlt', Math.round(st.alt * FT).toString());
      txt('rLoad', st.load.toFixed(1));
      txt('rThr', st.rpm < 0.05 ? 'OFF' : st.ab > 0.5 ? 'MAX AB' : st.power > 0.97 ? 'MIL' : st.power < 0.08 ? 'IDLE' : Math.round(st.rpm * 100) + '%');
      const flapDeg = Math.round(st.flap * 35 * (sw > 21.5 ? 0 : 1));
      txt('rFlap', st.flap > 0.02 && sw > 21.5 ? 'LOCKED' : flapDeg < 1 ? 'UP' : flapDeg + '°');
      txt('rGear', st.gear > 0.99 ? 'DOWN' : st.gear < 0.01 ? 'UP' : 'TRANSIT');
      txt('rHook', st.wire > 0.5 ? 'WIRE' : st.hook > 0.99 ? 'DOWN' : st.hook < 0.01 ? 'UP' : 'TRANSIT');
      draw(st.t, st, S.sweepManual != null);
    },
  };
}
