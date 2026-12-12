// Registry of flight models, in menu order. Each package is loaded on demand; its default
// export follows the contract at the top of src/core/app.js.
// The other fields drive the main menu (src/core/menu.js):
//   short   role shown as the card's tag
//   blurb   one or two sentences on what the explainer shows
//   facts   up to three [label, value] pairs
//   image   optional 16:9 card picture, relative to public/ (a drawn placeholder is used without one)
export const AIRCRAFT = [
  {
    id: 'osprey',
    name: 'V-22 Osprey',
    short: 'Tiltrotor',
    blurb: 'Takes off like a helicopter, tilts its rotors forward and cruises like an aeroplane.',
    facts: [['First flight', '1989'], ['Rotor', '11.6 m'], ['Cruise', '240 kt']],
    image: 'menu/osprey.jpg',
    load: () => import('./osprey/index.js'),
  },
  {
    id: 'f14',
    name: 'F-14 Tomcat',
    short: 'Swing wing',
    blurb: 'Launches off a carrier, sweeps its wings back to go supersonic, then traps on a moving deck.',
    facts: [['First flight', '1970'], ['Sweep', '20–68°'], ['Top speed', 'Mach 2.34']],
    image: 'menu/f14.jpg',
    load: () => import('./f14/index.js'),
  },
  {
    id: 'concorde',
    name: 'Concorde',
    short: 'Supersonic airliner',
    blurb: 'Droops its nose to see the runway, relights its reheat for Mach 2 and pumps fuel aft to stay in trim.',
    facts: [['First flight', '1969'], ['Length', '61.7 m'], ['Cruise', 'Mach 2.02']],
    image: 'menu/concorde.jpg',
    load: () => import('./concorde/index.js'),
  },
  {
    id: 'shuttle',
    name: 'Space Shuttle',
    short: 'Re-entry glider',
    blurb: 'Meets the atmosphere at Mach 25, S-turns through the plasma to shed energy, then glides to a runway.',
    facts: [['First flight', '1981'], ['Entry', 'Mach 25'], ['Touchdown', '~195 kt']],
    image: 'menu/shuttle.jpg',
    load: () => import('./shuttle/index.js'),
  },
  {
    id: 'ss2',
    name: 'SpaceShipTwo',
    short: 'Feathered re-entry',
    blurb: 'Air-launched rocket plane: folds its tail up 60° to fall back from space like a shuttlecock, then glides home.',
    facts: [['Powered flight', '2013'], ['Apogee', '≈ 87 km'], ['Top speed', 'Mach 2.9']],
    image: 'menu/ss2.jpg',
    load: () => import('./ss2/index.js'),
  },
  {
    id: 'sr71',
    name: 'SR-71 Blackbird',
    short: 'Mach 3 inlets',
    blurb: 'Refuels straight after take-off, dives through Mach 1, then slides its inlet spikes aft to cruise at Mach 3.2.',
    facts: [['First flight', '1964'], ['Spike travel', '26 in'], ['Cruise', 'Mach 3.2']],
    image: 'menu/sr71.jpg',
    load: () => import('./sr71/index.js'),
  },
  {
    id: 'f35b',
    name: 'F-35B Lightning II',
    short: 'STOVL',
    blurb: 'Leaps off a ski-jump on a shaft-driven lift fan and swivelling nozzle, then hovers alongside the ship and lands vertically.',
    facts: [['First flight', '2008'], ['Lift fan', '1.27 m'], ['Hover thrust', '≈ 41,900 lbf']],
    image: 'menu/f35b.jpg',
    load: () => import('./f35b/index.js'),
  },
];
