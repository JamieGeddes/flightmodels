// Debug altitude slider, shown with ?altitude=<metres> in the URL. app.js adds `value` to the
// aircraft's height so the sky, fog and Earth can be tried at any altitude with any flight model.
const MAX = 150000;

export function createAltitudeDebug(initial) {
  const state = { value: Math.min(MAX, Math.max(0, initial)) };
  const el = document.createElement('div');
  el.className = 'panel debug-alt';
  el.innerHTML = `<label><span class="label">Debug altitude</span><b></b></label>
    <input type="range" min="0" max="${MAX}" step="250" value="${state.value}" aria-label="Debug altitude in metres">`;
  const out = el.querySelector('b'), input = el.querySelector('input');
  const show = () => { out.textContent = `+${(state.value / 1000).toFixed(1)} km · ${Math.round(state.value * 3.28084).toLocaleString('en-GB')} ft`; };
  input.addEventListener('input', () => {
    state.value = Number(input.value);
    show();
    const url = new URL(location.href); url.searchParams.set('altitude', state.value); history.replaceState(null, '', url);
  });
  show();
  document.body.appendChild(el);
  return state;
}
