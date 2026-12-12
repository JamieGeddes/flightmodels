import { AIRCRAFT, DEFAULT_AIRCRAFT } from './aircraft/index.js';
import { startApp } from './core/app.js';

// Choose the flight model from ?aircraft=<id>; switching reloads the page so each
// model starts with a clean scene and GPU state.
const params = new URLSearchParams(location.search);
const entry = AIRCRAFT.find((a) => a.id === params.get('aircraft')) || AIRCRAFT.find((a) => a.id === DEFAULT_AIRCRAFT);

const picker = document.getElementById('picker');
for (const a of AIRCRAFT) {
  const link = document.createElement('a');
  link.href = `?aircraft=${a.id}`;
  link.className = a === entry ? 'on' : '';
  link.innerHTML = `<b></b><small></small>`;
  link.querySelector('b').textContent = a.name;
  link.querySelector('small').textContent = a.short;
  picker.appendChild(link);
}

entry.load().then((mod) => startApp(mod.default));
