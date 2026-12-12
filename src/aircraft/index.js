// Registry of flight models. Each package is loaded on demand and exports
// `createAircraftPackage({ renderer, scene })`; see src/core/app.js for the contract.
export const AIRCRAFT = [
  { id: 'osprey', name: 'V-22 Osprey', short: 'Tiltrotor', load: () => import('./osprey/index.js') },
  { id: 'f14', name: 'F-14 Tomcat', short: 'Swing wing', load: () => import('./f14/index.js') },
];

export const DEFAULT_AIRCRAFT = 'osprey';
