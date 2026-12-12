import { KT, FT, RUNWAY, TD_X } from './timeline.js';

const PANEL = `
  <div class="inst-head">
    <span class="label">Attitude</span>
    <span class="mode" id="modeBadge" data-mode="ENTRY">ENTRY</span>
  </div>
  <svg id="attDial" class="att-dial" viewBox="0 0 272 92"></svg>
  <div class="heat-row"><span>Heating</span><div class="heat-bar"><i id="heatFill"></i></div><b id="heatVal">0 °C</b></div>
  <div class="readouts three">
    <div><span>Speed</span><b id="rV">0</b><em id="rVu">km/s</em></div>
    <div><span>Mach</span><b id="rMach">0</b><em></em></div>
    <div><span>Altitude</span><b id="rAlt">0</b><em id="rAltU">km</em></div>
    <div><span>Load</span><b id="rLoad">0</b><em>g</em></div>
    <div><span>Control</span><b id="rCtl" class="small">RCS</b><em></em></div>
    <div><span>Comms</span><b id="rCom" class="small">LINK</b><em></em></div>
  </div>
  <div class="inst-head sub"><span class="label">Entry corridor</span><span class="axis">altitude km vs speed km/s</span></div>
  <canvas id="corridor"></canvas>
  <div class="inst-head sub"><span class="label">Ground track</span><span class="axis" id="trackScale">scale</span></div>
  <canvas id="track"></canvas>`;

const NS = 'http://www.w3.org/2000/svg';

// Two small attitude pictures: the orbiter from behind (bank) and from the side against the velocity (angle of attack).
function buildAttitude(svg) {
  const el = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  // bank: rear silhouette, horizon line and scale
  const bx = 68, by = 50;
  el('line', { x1: bx - 58, y1: by, x2: bx + 58, y2: by, class: 'att-horizon' });
  for (const a of [-80, -60, -30, 0, 30, 60, 80]) {
    const r = 40, t = (a - 90) * Math.PI / 180;
    el('line', { x1: bx + (r - 4) * Math.cos(t), y1: by + (r - 4) * Math.sin(t), x2: bx + (r + (a % 60 === 0 ? 4 : 2)) * Math.cos(t), y2: by + (r + (a % 60 === 0 ? 4 : 2)) * Math.sin(t), class: 'dial-tick' });
  }
  const bank = el('g', {});
  el('path', { d: `M${bx - 46},${by + 3} L${bx - 8},${by - 1} L${bx - 7},${by - 8} L${bx - 2},${by - 10} L${bx - 1.2},${by - 30} L${bx + 1.2},${by - 30} L${bx + 2},${by - 10} L${bx + 7},${by - 8} L${bx + 8},${by - 1} L${bx + 46},${by + 3} L${bx + 8},${by + 5} L${bx - 8},${by + 5} Z`, class: 'dial-body' }, bank);
  el('path', { d: `M${bx - 46},${by + 3} L${bx + 46},${by + 3} L${bx + 8},${by + 5} L${bx - 8},${by + 5} Z`, class: 'att-belly' }, bank);
  const bankTxt = el('text', { x: bx, y: 88, class: 'att-val', 'text-anchor': 'middle' }); bankTxt.textContent = 'BANK 0°';
  el('text', { x: bx - 58, y: 14, class: 'dial-num' }).textContent = 'L';
  el('text', { x: bx + 52, y: 14, class: 'dial-num' }).textContent = 'R';
  // angle of attack: side silhouette pitched against a velocity arrow
  const ax = 206, ay = 50;
  const vel = el('g', {});
  el('line', { x1: ax - 58, y1: ay, x2: ax + 44, y2: ay, class: 'att-vel' }, vel);
  el('path', { d: `M${ax + 50},${ay} L${ax + 42},${ay - 4} L${ax + 42},${ay + 4} Z`, class: 'att-vel-head' }, vel);
  const arc = el('path', { d: '', class: 'att-arc' });
  const side = el('g', {});
  el('path', { d: `M${ax + 30},${ay + 1} Q${ax + 31},${ay - 3} ${ax + 24},${ay - 5} L${ax + 18},${ay - 7} L${ax - 22},${ay - 8} L${ax - 32},${ay - 24} L${ax - 37},${ay - 24} L${ax - 36},${ay - 8} L${ax - 36},${ay + 2} L${ax - 22},${ay + 4} Z`, class: 'dial-body' }, side);
  el('path', { d: `M${ax + 30},${ay + 1} L${ax - 22},${ay + 4} L${ax - 36},${ay + 2} L${ax - 36},${ay + 4} L${ax - 22},${ay + 6} L${ax + 26},${ay + 4} Z`, class: 'att-belly' }, side);
  const aoaTxt = el('text', { x: ax, y: 88, class: 'att-val', 'text-anchor': 'middle' }); aoaTxt.textContent = 'α 0°';
  return {
    set(bankRad, alphaRad, gammaRad) {
      const b = bankRad * 180 / Math.PI, a = alphaRad * 180 / Math.PI, gm = gammaRad * 180 / Math.PI;
      bank.setAttribute('transform', `rotate(${b.toFixed(2)} ${bx} ${by})`);
      bankTxt.textContent = `BANK ${Math.abs(b).toFixed(0)}°${Math.abs(b) > 0.5 ? (b > 0 ? ' R' : ' L') : ''}`;
      // velocity drawn at the flight-path angle (clamped to keep it in the box), the orbiter α above it
      const gv = Math.max(-25, Math.min(25, gm));
      vel.setAttribute('transform', `rotate(${(-gv).toFixed(2)} ${ax} ${ay})`);
      side.setAttribute('transform', `rotate(${(-(gv + a)).toFixed(2)} ${ax} ${ay})`);
      const r = 26, t0 = -gv * Math.PI / 180, t1 = -(gv + a) * Math.PI / 180;
      arc.setAttribute('d', Math.abs(a) > 1 ? `M${ax + r * Math.cos(t0)},${ay + r * Math.sin(t0)} A${r},${r} 0 0 ${a > 0 ? 0 : 1} ${ax + r * Math.cos(t1)},${ay + r * Math.sin(t1)}` : '');
      aoaTxt.textContent = `α ${a.toFixed(0)}°`;
    },
  };
}

function setupCanvas(cv, w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const ctx = cv.getContext('2d');
  return { ctx, dpr };
}

export function createInstruments(el, TL) {
  el.innerHTML = PANEL;
  const $ = (id) => document.getElementById(id);
  const att = buildAttitude($('attDial'));
  const trace = TL.trace(0.25);
  const corridor = TL.corridor();

  /* ---------------------------------------------- altitude against speed */
  const CW = 272, CH = 132, pad = { l: 30, r: 8, t: 8, b: 20 };
  const C = setupCanvas($('corridor'), CW, CH);
  const VX = 8, HY = 125;
  const X = (v) => pad.l + (v / 1000 / VX) * (CW - pad.l - pad.r);
  const Y = (h) => CH - pad.b - (h / 1000 / HY) * (CH - pad.t - pad.b);
  function drawCorridor(t, st) {
    const g = C.ctx;
    g.setTransform(C.dpr, 0, 0, C.dpr, 0, 0);
    g.clearRect(0, 0, CW, CH);
    g.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    g.strokeStyle = 'rgba(255,255,255,0.07)'; g.fillStyle = 'rgba(200,215,225,0.55)'; g.lineWidth = 1;
    for (let v = 0; v <= 8; v += 2) { g.beginPath(); g.moveTo(X(v * 1000), Y(0)); g.lineTo(X(v * 1000), Y(HY * 1000)); g.stroke(); g.fillText(v, X(v * 1000) - (v ? 3 : 1), CH - 7); }
    for (let h = 0; h <= 120; h += 40) { g.beginPath(); g.moveTo(X(0), Y(h * 1000)); g.lineTo(X(VX * 1000), Y(h * 1000)); g.stroke(); g.fillText(h, 6, Y(h * 1000) + 3); }
    g.beginPath();
    corridor.forEach(([v, , hi], i) => (i ? g.lineTo(X(v), Y(hi)) : g.moveTo(X(v), Y(hi))));
    for (let i = corridor.length - 1; i >= 0; i--) g.lineTo(X(corridor[i][0]), Y(corridor[i][1]));
    g.closePath();
    g.fillStyle = 'rgba(95,212,230,0.12)'; g.fill();
    g.strokeStyle = 'rgba(95,212,230,0.45)'; g.stroke();
    g.fillStyle = 'rgba(95,212,230,0.75)'; g.fillText('corridor', X(5200), Y(80000));
    g.fillStyle = 'rgba(200,215,225,0.45)'; g.fillText('too little lift', X(2300), Y(102000)); g.fillText('too hot', X(5600), Y(40000));
    const line = (pred, style, w) => {
      g.beginPath(); let first = true;
      for (const [tt, v, h] of trace) { if (!pred(tt)) continue; first ? g.moveTo(X(v), Y(h)) : g.lineTo(X(v), Y(h)); first = false; }
      g.strokeStyle = style; g.lineWidth = w; g.stroke();
    };
    line(() => true, 'rgba(255,255,255,0.16)', 1.2);
    line((tt) => tt <= t, 'rgba(255,181,71,0.9)', 2);
    const x = X(st.v), y = Y(st.alt);
    g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fillStyle = 'rgba(255,181,71,0.22)'; g.fill();
    g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fillStyle = '#ffb547'; g.fill();
  }

  /* --------------------------------------------------------- ground track */
  // North-up map that zooms to keep both the orbiter and the runway in view.
  const TW = 272, TH = 132;
  const T = setupCanvas($('track'), TW, TH);
  const NICE = [1, 2, 5];
  const niceStep = (span) => { const p = 10 ** Math.floor(Math.log10(span)); for (const n of NICE) if (n * p >= span) return n * p; return 10 * p; };
  function drawTrack(t, st) {
    const g = T.ctx;
    g.setTransform(T.dpr, 0, 0, T.dpr, 0, 0);
    g.clearRect(0, 0, TW, TH);
    const rx = TD_X, rz = 0, px = st.pos.x, pz = st.pos.z;
    const dist = Math.hypot(px - rx, pz - rz);
    const half = Math.max(9000, dist * 0.62);                 // metres from the centre to the shorter edge
    const k = (TH / 2 - 10) / half;                           // px per metre
    const cx = (rx + px) / 2, cz = (rz + pz) / 2;
    const M = (x, z) => [TW / 2 + (x - cx) * k, TH / 2 + (z - cz) * k];
    // the trace, faint ahead and bright behind, skipping points far off the map
    const line = (pred, style, w) => {
      g.beginPath(); let first = true;
      for (const [tt, , , x, z] of trace) {
        if (!pred(tt)) continue;
        const [u, v] = M(x, z);
        if (u < -400 || u > TW + 400 || v < -400 || v > TH + 400) { first = true; continue; }
        first ? g.moveTo(u, v) : g.lineTo(u, v); first = false;
      }
      g.strokeStyle = style; g.lineWidth = w; g.stroke();
    };
    line(() => true, 'rgba(255,255,255,0.16)', 1.2);
    line((tt) => tt <= t, 'rgba(255,181,71,0.9)', 2);
    // runway
    const [a0, b0] = M(0, 0), [a1, b1] = M(RUNWAY.length, 0);
    g.strokeStyle = '#dfe6ea'; g.lineWidth = Math.max(2, RUNWAY.width * k); g.beginPath(); g.moveTo(a0, b0); g.lineTo(Math.max(a1, a0 + 3), b1); g.stroke();
    // heading alignment cone, once it is in range
    const TT = TL.terminal;
    if (half < 60000) {
      const [hx, hz] = M(TT.centre.x, TT.centre.z);
      g.setLineDash([3, 3]); g.strokeStyle = 'rgba(95,212,230,0.6)'; g.lineWidth = 1;
      g.beginPath(); g.arc(hx, hz, TT.R1 * k, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.fillStyle = 'rgba(95,212,230,0.8)'; g.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.fillText('HAC', hx - 9, hz - TT.R1 * k - 4);
    }
    // orbiter marker pointing along the heading
    const [u, v] = M(px, pz), h = st.heading;
    g.save(); g.translate(u, v); g.rotate(-h);
    g.beginPath(); g.moveTo(7, 0); g.lineTo(-5, -4.5); g.lineTo(-3, 0); g.lineTo(-5, 4.5); g.closePath();
    g.fillStyle = '#ffb547'; g.fill(); g.restore();
    // scale bar
    const step = niceStep(half * 0.5), w = step * k;
    g.strokeStyle = 'rgba(200,215,225,0.7)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(8, TH - 8); g.lineTo(8 + w, TH - 8); g.moveTo(8, TH - 11); g.lineTo(8, TH - 5); g.moveTo(8 + w, TH - 11); g.lineTo(8 + w, TH - 5); g.stroke();
    g.fillStyle = 'rgba(200,215,225,0.7)'; g.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    const label = step >= 1000 ? `${step / 1000} km` : `${step} m`;
    g.fillText(label, 12 + w, TH - 5);
    txt('trackScale', `range ${dist > 10000 ? (dist / 1000).toFixed(0) + ' km' : (dist / 1000).toFixed(1) + ' km'}`);
  }

  const txt = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let lastBank = 0;

  return {
    update(st, S) {
      att.set(st.bank, st.pitch - st.gamma, st.gamma);
      const tC = st.tempK - 273;
      $('heatFill').style.width = `${(Math.min(1, st.heat) * 100).toFixed(1)}%`;
      txt('heatVal', `${Math.round(tC / 10) * 10} °C`);
      // speed: km/s while fast, then knots of true airspeed
      if (st.v > 1000) { txt('rV', (st.v / 1000).toFixed(2)); txt('rVu', 'km/s'); } else { txt('rV', Math.round(st.v * KT).toString()); txt('rVu', 'kt'); }
      txt('rMach', st.mach >= 10 ? st.mach.toFixed(1) : st.mach.toFixed(2));
      if (st.alt > 10000) { txt('rAlt', (st.alt / 1000).toFixed(1)); txt('rAltU', 'km'); } else { txt('rAlt', Math.round(st.alt * FT).toString()); txt('rAltU', 'ft'); }
      txt('rLoad', st.load.toFixed(2));
      txt('rCtl', st.control);
      txt('rCom', st.blackout ? 'BLACKOUT' : 'LINK');
      $('rCom').classList.toggle('warn', !!st.blackout);
      // mode badge
      const rolling = Math.abs(st.bank - lastBank) > 0.002 && st.tau < 1500 && st.tau > 300;
      lastBank = st.bank;
      const p = TL.phases[st.phase].id;
      let mode = 'ENTRY';
      if (st.wow) mode = st.v > 0.1 ? 'ROLLOUT' : 'WHEELS STOP';
      else if (p === 'final') mode = st.alt < 610 ? (st.gear > 0.5 ? 'GEAR DOWN' : 'PRE-FLARE') : 'APPROACH';
      else if (p === 'hac') mode = 'HAC';
      else if (p === 'taem') mode = st.mach > 1 ? 'TAEM' : 'TAEM SUBSONIC';
      else if (rolling && Math.abs(st.bank) < 60 * Math.PI / 180) mode = 'ROLL REVERSAL';
      else if (st.blackout) mode = 'BLACKOUT';
      const badge = $('modeBadge');
      txt('modeBadge', st.tminus > 0 && mode !== 'ROLL REVERSAL' && !st.wow ? `${mode} · T−${fmtT(st.tminus)}` : mode);
      badge.dataset.mode = mode;
      drawCorridor(st.t, st);
      drawTrack(st.t, st);
    },
  };
}
