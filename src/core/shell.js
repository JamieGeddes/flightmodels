// Shared page chrome: brand, phase card, timeline, playback buttons, legend and the
// optional model action button. Aircraft-specific instruments live in each package.

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Timeline segments get a minimum share of the bar so short phases stay legible;
// time maps to bar position piecewise-linearly through the segment boundaries.
function barMapping(phases, total) {
  const minW = total * 0.05;
  const w = phases.map((p) => Math.max(p.t1 - p.t0, minW));
  const sum = w.reduce((a, b) => a + b, 0);
  const edges = [0];
  for (const x of w) edges.push(edges[edges.length - 1] + x / sum);
  return {
    weights: w,
    toBar(t) {
      for (let i = 0; i < phases.length; i++) {
        const p = phases[i];
        if (t <= p.t1 || i === phases.length - 1) return edges[i] + (edges[i + 1] - edges[i]) * Math.min(1, Math.max(0, (t - p.t0) / (p.t1 - p.t0)));
      }
      return 1;
    },
    toTime(u) {
      for (let i = 0; i < phases.length; i++) {
        if (u <= edges[i + 1] || i === phases.length - 1) {
          const p = phases[i], k = (u - edges[i]) / (edges[i + 1] - edges[i]);
          return p.t0 + Math.min(1, Math.max(0, k)) * (p.t1 - p.t0);
        }
      }
      return total;
    },
  };
}

export function createShell(pkg, TL, H) {
  const $ = (id) => document.getElementById(id);
  document.title = pkg.title;
  $('brandName').textContent = pkg.name;
  $('brandTagline').textContent = pkg.tagline;
  $('loadingText').textContent = pkg.loading;
  $('phaseCount').textContent = String(TL.phases.length).padStart(2, '0');

  const legend = $('legend');
  for (const [color, label] of pkg.legend) {
    const s = document.createElement('span');
    const i = document.createElement('i'); i.style.background = color;
    s.append(i, label);
    legend.appendChild(s);
  }

  const map = barMapping(TL.phases, TL.total);
  const bar = $('tlBar'), fill = $('tlFill'), segs = [];
  TL.phases.forEach((p, i) => {
    const s = document.createElement('button');
    s.className = 'seg'; s.style.flexGrow = map.weights[i].toFixed(2);
    const span = document.createElement('span'); span.textContent = p.short; s.appendChild(span);
    s.title = p.title;
    bar.appendChild(s); segs.push(s);
  });

  let dragging = false;
  const seekEv = (e) => { const r = bar.getBoundingClientRect(); H.seek(map.toTime(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)))); };
  bar.addEventListener('pointerdown', (e) => { dragging = true; bar.setPointerCapture(e.pointerId); seekEv(e); });
  bar.addEventListener('pointermove', (e) => { if (dragging) seekEv(e); });
  bar.addEventListener('pointerup', () => { dragging = false; });

  $('btnPlay').addEventListener('click', H.togglePlay);
  $('btnRestart').addEventListener('click', () => H.seek(0, true));
  document.querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => H.speed(+b.dataset.speed)));
  document.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => H.cam(b.dataset.cam)));
  document.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', () => H.toggle(b.dataset.toggle)));

  let actionBtn = null;
  if (pkg.action) {
    actionBtn = document.createElement('button');
    actionBtn.id = 'btnAction';
    actionBtn.textContent = pkg.action.label;
    actionBtn.title = pkg.action.title;
    actionBtn.addEventListener('click', H.action);
    $('modelControls').appendChild(actionBtn);
  }

  let lastPhase = -1;
  const txt = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };

  return {
    update(st, S) {
      if (st.phase !== lastPhase) {
        lastPhase = st.phase;
        const p = TL.phases[st.phase], card = $('phaseCard');
        card.classList.remove('enter'); void card.offsetWidth; card.classList.add('enter');
        txt('phaseNum', String(st.phase + 1).padStart(2, '0'));
        txt('phaseName', p.title); txt('phaseText', p.text); txt('phaseFact', p.fact);
        segs.forEach((s, i) => s.classList.toggle('active', i === st.phase));
      }
      $('phaseProg').style.width = `${(st.phaseU * 100).toFixed(1)}%`;
      fill.style.width = `${(map.toBar(S.t) * 100).toFixed(2)}%`;
      txt('tlTime', `${fmtTime(S.t)} / ${fmtTime(TL.total)}`);
      const lapse = TL.timeScale ? TL.timeScale(S.t) : 1;
      const chip = $('lapse');
      chip.classList.toggle('show', lapse > 1.45);
      if (lapse > 1.45) txt('lapse', `Time-lapse ${Math.round(lapse)}×`);

      $('btnPlay').dataset.state = S.playing ? 'playing' : 'paused';
      document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('on', +b.dataset.speed === S.speed));
      document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('on', b.dataset.cam === S.cam));
      document.querySelectorAll('[data-toggle]').forEach((b) => b.classList.toggle('on', !!S[b.dataset.toggle]));
      legend.classList.toggle('show', !!S.forces);
      if (actionBtn) {
        actionBtn.disabled = !S.canAction;
        actionBtn.classList.toggle('on', S.actionTarget === 1);
      }
    },
  };
}
