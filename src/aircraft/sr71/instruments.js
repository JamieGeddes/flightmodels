import { KT, FT, LB, SPIKE_TRAVEL, spikeSchedule } from './timeline.js';

const PANEL = `
  <div class="inst-head">
    <span class="label">Inlet (port)</span>
    <span class="mode inlet-mode" id="modeBadge" data-mode="LOCKED">LOCKED</span>
  </div>
  <div class="dial-wrap inlet-wrap">
    <svg id="inletDiag" viewBox="0 0 280 128"></svg>
  </div>
  <div class="inlet-legend">
    <span><i class="k-spike"></i>Spike <b id="rSpike">0.0</b> in aft</span>
    <span><i class="k-shock"></i>Shocks</span>
    <span><i class="k-air"></i>Air through doors</span>
  </div>
  <div class="readouts">
    <div><span>True airspeed</span><b id="rTas">0</b><em>kt</em></div>
    <div><span>Mach</span><b id="rMach">0.00</b><em></em></div>
    <div><span>Altitude</span><b id="rAlt">0</b><em>ft</em></div>
    <div><span>Equiv. airspeed</span><b id="rKeas">0</b><em>kt</em></div>
    <div><span>Compressor inlet</span><b id="rCit">15</b><em>°C</em></div>
    <div><span>Skin, nose</span><b id="rSkin">15</b><em>°C</em></div>
    <div><span>Afterburner</span><b id="rAb">OFF</b><em></em></div>
    <div><span>Fuel</span><b id="rFuel">0</b><em>lb</em></div>
  </div>
  <div class="inst-head sub"><span class="label">Thrust comes from</span><span class="axis" id="splitNote"></span></div>
  <div class="split" id="split">
    <i class="s-inlet" id="sInlet"><span>Inlet</span></i><i class="s-engine" id="sEngine"><span>Engine</span></i><i class="s-ejector" id="sEjector"><span>Ejector</span></i>
  </div>
  <div class="inst-head sub"><span class="label">Spike schedule</span><span class="axis">spike aft (in) vs Mach</span></div>
  <canvas id="spikeChart"></canvas>`;

// Side section through the inlet (both halves), in SVG units: centreline y = 62, cowl lip at x = 95.
const CY = 62, LIP = 95, TIP0 = 30, TRAVEL = 28, FACE = 240;
const COWL_IN = [[LIP, 34], [130, 32.5], [165, 33], [200, 35], [FACE, 36]];
const COWL_OUT = [[LIP, 34.6], [120, 40], [170, 43], [FACE, 44]];
const SPIKE = [[0, 0], [55, 19], [85, 25], [110, 25.5], [140, 19], [170, 13], [215, 11]];
const DOORS = { fwd: [168, 184], suck: [204, 216], aft: [224, 234] };

function buildDiagram(svg) {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  const pts = (list) => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  // cowl walls, upper and lower, with gaps for the doors
  const wall = (s) => {
    const inner = COWL_IN.map(([x, r]) => [x, CY - s * r]), outer = COWL_OUT.slice().reverse().map(([x, r]) => [x, CY - s * r]);
    el('polygon', { points: pts([...inner, ...outer]), class: 'in-cowl' });
  };
  wall(1); wall(-1);
  el('line', { x1: 8, y1: CY, x2: FACE + 30, y2: CY, class: 'in-axis' });
  el('rect', { x: FACE, y: CY - 36, width: 8, height: 72, rx: 2, class: 'in-face' });
  el('text', { x: FACE + 12, y: CY + 4, class: 'in-txt', 'text-anchor': 'start' }).textContent = 'engine';
  const rIn = (x) => { for (let i = 0; i < COWL_IN.length - 1; i++) { const [x0, r0] = COWL_IN[i], [x1, r1] = COWL_IN[i + 1]; if (x <= x1) return r0 + (r1 - r0) * (x - x0) / (x1 - x0); } return 36; };
  const rOut = (x) => { for (let i = 0; i < COWL_OUT.length - 1; i++) { const [x0, r0] = COWL_OUT[i], [x1, r1] = COWL_OUT[i + 1]; if (x <= x1) return r0 + (r1 - r0) * (x - x0) / (x1 - x0); } return 44; };
  // door openings (dark gaps) and doors (lines that swing)
  const doors = {};
  for (const [k, [x0, x1]] of Object.entries(DOORS)) {
    doors[k] = [1, -1].map((s) => {
      el('polygon', { points: pts([[x0, CY - s * rIn(x0)], [x1, CY - s * rIn(x1)], [x1, CY - s * rOut(x1)], [x0, CY - s * rOut(x0)]]), class: 'in-gap' });
      const r = (rIn(x0) + rOut(x0)) / 2;
      const line = el('line', { x1: x0, y1: CY - s * r, x2: x1, y2: CY - s * r, class: 'in-door' });
      const air = el('path', { d: '', class: 'in-air' });
      return { line, air, s, x0, x1, r };
    });
  }
  el('text', { x: DOORS.fwd[1] + 2, y: 10, class: 'in-txt', 'text-anchor': 'end' }).textContent = 'fwd bypass';
  el('text', { x: (DOORS.suck[0] + DOORS.suck[1]) / 2 - 2, y: 124, class: 'in-txt', 'text-anchor': 'middle' }).textContent = 'suck-in';
  el('text', { x: DOORS.aft[0] - 2, y: 10, class: 'in-txt', 'text-anchor': 'start' }).textContent = 'aft bypass';
  // spike
  const spike = el('polygon', { points: '', class: 'in-spike' });
  const oblique = [1, -1].map(() => el('line', { class: 'in-shock' }));
  const normal = el('line', { class: 'in-shock normal' });
  const shockTxt = el('text', { class: 'in-txt shock', 'text-anchor': 'middle' });

  return {
    set(inl, mach) {
      const tip = TIP0 + TRAVEL * inl.spike / SPIKE_TRAVEL;
      const upper = SPIKE.map(([x, r]) => [Math.min(FACE, tip + x), CY - r]), lower = SPIKE.slice().reverse().map(([x, r]) => [Math.min(FACE, tip + x), CY + r]);
      spike.setAttribute('points', pts([...upper, ...lower]));
      // doors: forward and aft bypass swing out, suck-in doors swing in
      const swing = (d, open, sign) => {
        const a = open * 0.55 * sign, len = d.x1 - d.x0;
        const x2 = d.x0 + len * Math.cos(a), y2 = CY - d.s * (d.r + len * Math.sin(a));
        d.line.setAttribute('x2', x2.toFixed(1)); d.line.setAttribute('y2', y2.toFixed(1));
        const show = open > 0.05;
        d.air.style.opacity = show ? Math.min(1, open * 1.5).toFixed(2) : '0';
        if (show) {
          const xm = (d.x0 + d.x1) / 2;
          d.air.setAttribute('d', sign > 0
            ? `M${xm - 8},${CY - d.s * (d.r - 8)} Q${xm},${CY - d.s * d.r} ${xm + 10},${CY - d.s * (d.r + 14)}`
            : `M${xm + 6},${CY - d.s * (d.r + 14)} Q${xm},${CY - d.s * d.r} ${xm + 10},${CY - d.s * (d.r - 10)}`);
        }
      };
      for (const d of doors.fwd) swing(d, inl.fwd, 1);
      for (const d of doors.aft) swing(d, inl.aft, 1);
      for (const d of doors.suck) swing(d, inl.suck, -1);
      // shocks: the cone off the spike tip and the normal shock
      const sup = mach > 1.02;
      const beta = Math.min(1.35, Math.asin(1 / Math.max(1.02, mach)) + 0.12);
      oblique.forEach((l, i) => {
        const s = i === 0 ? 1 : -1, reach = 36, x2 = tip + reach / Math.tan(beta);
        l.style.opacity = sup ? 1 : 0;
        l.setAttribute('x1', tip); l.setAttribute('y1', CY); l.setAttribute('x2', x2.toFixed(1)); l.setAttribute('y2', (CY - s * reach).toFixed(1));
      });
      const showN = sup && inl.shock !== 0;
      normal.style.opacity = showN ? 1 : 0;
      shockTxt.style.opacity = showN ? 1 : 0;
      if (showN) {
        const xN = inl.shock > 0 ? Math.max(tip + 118, 150) : LIP - 16 - 22 * Math.max(0, 1.7 - Math.min(1.7, mach));
        const h = inl.shock > 0 ? 33 : 42;
        normal.setAttribute('x1', xN.toFixed(1)); normal.setAttribute('x2', xN.toFixed(1));
        normal.setAttribute('y1', CY - h); normal.setAttribute('y2', CY + h);
        shockTxt.setAttribute('x', (inl.shock > 0 ? xN - 3 : xN + 3).toFixed(1)); shockTxt.setAttribute('y', 124);
        shockTxt.setAttribute('text-anchor', inl.shock > 0 ? 'end' : 'start');
        shockTxt.textContent = inl.shock > 0 ? 'normal shock' : 'shock outside';
      }
    },
  };
}

export function createInstruments(el, TL) {
  el.innerHTML = PANEL;
  const $ = (id) => document.getElementById(id);
  const diag = buildDiagram($('inletDiag'));

  // spike position against Mach, with the schedule
  const cv = $('spikeChart'), ctx = cv.getContext('2d');
  const trace = TL.trace();
  const CW = 272, CH = 132, pad = { l: 26, r: 8, t: 8, b: 22 };
  const MMAX = 3.4, S1 = 28;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = CW * dpr; cv.height = CH * dpr; cv.style.width = CW + 'px'; cv.style.height = CH + 'px';
  const Xm = (m) => pad.l + (m / MMAX) * (CW - pad.l - pad.r);
  const Ys = (s) => CH - pad.b - (s / S1) * (CH - pad.t - pad.b);
  function draw(t, st) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CW, CH);
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.fillStyle = 'rgba(200,215,225,0.55)'; ctx.lineWidth = 1;
    for (let m = 0; m <= 3.0001; m += 1) { ctx.beginPath(); ctx.moveTo(Xm(m), Ys(0)); ctx.lineTo(Xm(m), Ys(S1)); ctx.stroke(); ctx.fillText(m.toFixed(0), Xm(m) - 3, CH - 8); }
    for (const s of [0, 10, 20]) { ctx.beginPath(); ctx.moveTo(Xm(0), Ys(s)); ctx.lineTo(Xm(MMAX), Ys(s)); ctx.stroke(); ctx.fillText(String(s), 4, Ys(s) + 3); }
    // the started region and the schedule
    ctx.fillStyle = 'rgba(95,212,230,0.06)'; ctx.fillRect(Xm(1.7), Ys(S1), Xm(MMAX) - Xm(1.7), Ys(0) - Ys(S1));
    ctx.fillStyle = 'rgba(95,212,230,0.6)'; ctx.fillText('inlet started', Xm(1.76), Ys(S1) + 10);
    ctx.beginPath();
    for (let m = 0; m <= MMAX + 1e-6; m += 0.02) { const y = Ys(spikeSchedule(m)); m ? ctx.lineTo(Xm(m), y) : ctx.moveTo(Xm(m), y); }
    ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(123,224,138,0.6)'; ctx.lineWidth = 1.3; ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(123,224,138,0.8)'; ctx.fillText('locked', Xm(0.5), Ys(0) - 5); ctx.fillText('schedule', Xm(2.1), Ys(13) - 4);
    const line = (pred, style, w) => {
      ctx.beginPath(); let first = true;
      for (const row of trace) { if (!pred(row[0])) continue; const x = Xm(Math.min(MMAX, row[1])), y = Ys(row[2]); first ? ctx.moveTo(x, y) : ctx.lineTo(x, y); first = false; }
      ctx.strokeStyle = style; ctx.lineWidth = w; ctx.stroke();
    };
    line(() => true, 'rgba(255,255,255,0.12)', 1.2);
    line((tt) => tt <= t, 'rgba(255,181,71,0.9)', 2);
    const x = Xm(Math.min(MMAX, st.mach)), y = Ys(st.inlets[1].spike);
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,181,71,0.22)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fillStyle = '#ffb547'; ctx.fill();
  }

  const txt = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  const names = { sInlet: 'Inlet', sEngine: 'Engine', sEjector: 'Ejector' };

  return {
    update(st) {
      const inl = st.inlets[1];
      diag.set(inl, st.mach);
      txt('rSpike', inl.spike.toFixed(1));
      const mode = st.unstart !== null && !inl.started && st.mach > 1.7 ? 'UNSTART' : st.mach < 1.6 ? 'LOCKED' : inl.started ? 'STARTED' : 'SCHEDULING';
      const badge = $('modeBadge'); txt('modeBadge', mode); badge.dataset.mode = mode;
      txt('rTas', Math.round(st.airspeed * KT).toString());
      txt('rMach', st.mach.toFixed(2));
      txt('rAlt', Math.round(st.alt * FT).toLocaleString('en-GB'));
      txt('rKeas', Math.round(st.keas * KT).toString());
      txt('rCit', Math.round(st.ciT).toString());
      txt('rSkin', Math.round(st.skinC).toString());
      const ab = Math.max(st.reheat[0], st.reheat[1]);
      txt('rAb', ab > 0.8 ? 'MAX' : ab > 0.5 ? 'ON' : ab > 0.05 ? 'MIN' : 'OFF');
      txt('rFuel', (Math.round(st.fuel * LB / 100) * 100).toLocaleString('en-GB'));
      for (const [id, k] of [['sInlet', 'inlet'], ['sEngine', 'engine'], ['sEjector', 'ejector']]) {
        const e = $(id), pct = st.split[k];
        e.style.width = `${pct.toFixed(1)}%`;
        e.querySelector('span').textContent = pct >= 10 ? `${names[id]} ${Math.round(pct)}%` : '';
      }
      txt('splitNote', st.mach >= 2.2 ? 'published split' : st.mach > 1.4 ? 'approaching Mach 2.2' : 'illustrative below Mach 2');
      draw(st.t, st);
    },
  };
}
