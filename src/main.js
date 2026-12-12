import { AIRCRAFT } from './aircraft/index.js';
import { showMenu } from './core/menu.js';

// ?aircraft=<id> opens that flight model; without it (or with an unknown id) the main menu
// shows. Choosing an aircraft reloads the page so each model starts with a clean scene and GPU state.
const id = new URLSearchParams(location.search).get('aircraft');
const entry = AIRCRAFT.find((a) => a.id === id);

if (entry) {
  entry.load()
    .then((mod) => import('./core/app.js').then(({ startApp }) => startApp(mod.default)));
} else {
  showMenu(AIRCRAFT);
}
