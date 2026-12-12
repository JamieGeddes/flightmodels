# Flight models

**Live demo: <https://jamiegeddes.github.io/flightmodels/>**

Interactive real-time 3D explainers (Three.js), one per aircraft. The main menu lists every aircraft; pick one there
(click, or press its number), or open `?aircraft=<id>` directly. **All aircraft**, under the title, returns to the menu.

| Aircraft | `?aircraft=` | What it shows |
| --- | --- | --- |
| V-22 Osprey | `osprey` | Tiltrotor: parked, vertical take-off, conversion, airplane-mode cruise, reconversion, vertical landing |
| F-14 Tomcat | `f14` | Variable-sweep wing, flown off and back onto an aircraft carrier at sea |
| SpaceShipTwo | `ss2` | Air-launched rocket plane: carrier climb, boost to about 87 km, feathered re-entry, glide home |

```sh
npm install
npm run dev      # opens http://localhost:5173
```

Pushes to `main` build and deploy the site to GitHub Pages (`.github/workflows/pages.yml`).

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/osprey-conversion.jpg" alt="V-22 Osprey tilting its nacelles forward during conversion, with the nacelle dial and conversion corridor chart"></td>
    <td width="50%"><img src="docs/screenshots/osprey-forces.jpg" alt="V-22 Osprey in airplane-mode cruise with rotor thrust, wing lift and weight arrows"></td>
  </tr>
  <tr>
    <td>Osprey: conversion from helicopter to airplane mode, plotted on the conversion corridor</td>
    <td>Osprey: airplane-mode cruise with force arrows (F)</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/f14-launch.jpg" alt="F-14 Tomcat leaving the carrier bow in full afterburner with wings spread to 20 degrees"></td>
    <td><img src="docs/screenshots/f14-supersonic.jpg" alt="F-14 Tomcat from behind at Mach 1.3 with wings swept to 68 degrees"></td>
  </tr>
  <tr>
    <td>F-14: catapult launch off the bow, wings at 20°</td>
    <td>F-14: supersonic dash with the wings swept to 68° (chase camera)</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/f14-trap.jpg" alt="F-14 Tomcat caught by the arrester wire on the carrier's angled deck"></td>
    <td><img src="docs/screenshots/f14-blueprint.jpg" alt="Blueprint overlay comparing the F-14 model's top view with a reference three-view drawing"></td>
  </tr>
  <tr>
    <td>F-14: arrested landing on the angled deck</td>
    <td>Blueprint overlay: the F-14 model against its reference drawing (B)</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/ss2-boost.jpg" alt="SpaceShipTwo climbing steeply under rocket power at Mach 1.5, trailing smoke"></td>
    <td><img src="docs/screenshots/ss2-apogee.jpg" alt="SpaceShipTwo at 87 km with its feather raised, black sky above the curved horizon"></td>
  </tr>
  <tr>
    <td>SpaceShipTwo: the pull-up after release, rocket burning</td>
    <td>SpaceShipTwo: coasting over the top at about 87 km, feather raised</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/ss2-reentry.jpg" alt="Feathered SpaceShipTwo falling belly-first with drag acting at the centre of pressure above the centre of gravity"></td>
    <td><img src="docs/screenshots/ss2-blueprint.jpg" alt="Blueprint overlay comparing the SpaceShipTwo model's top view with a reference three-view drawing"></td>
  </tr>
  <tr>
    <td>SpaceShipTwo: feathered re-entry with force arrows (F), centre of pressure and centre of gravity</td>
    <td>Blueprint overlay: the SpaceShipTwo model against its reference drawing</td>
  </tr>
</table>

## Controls

| Key | Action |
| --- | --- |
| Space | Play / pause |
| ← / → | Seek 5 s |
| R | Restart |
| 1 / 2 / 3 | Cinematic / chase / orbit camera (dragging the view also switches to orbit) |
| L | Labelled callouts (Osprey: wing cross-shaft; F-14: sweep range fans and pivots) |
| F | Force arrows |
| M | Synthesised engine sound |
| B / Esc | Blueprint overlay: compare the model with a reference drawing |
| S | Osprey: blade-fold and wing-stow sequence (when parked with rotors stopped) |
| W, ↑ / ↓ | F-14: toggle manual wing sweep, and sweep back / forward by hand |

Click or drag the timeline to scrub; every state is a pure function of time.

## F-14 Tomcat: swing wing at sea

The sortie runs from the bow catapult to an arrested landing on the angled deck:

1. Parked with the wings in 75° oversweep, then engine start and wing spread to 20°, flaps and slats down
2. Taxi over the jet blast deflector, nose-gear kneel and launch bar, deflector up, full afterburner (the gear later folds into bays: mains twist flat into the gloves, the nose leg folds forward; the bay doors open only while the gear moves, and small doors on the legs show when it is down)
3. Catapult launch: 94 m stroke to about 155 kt (2.4 g), 25 kt of wind over the deck
4. Climb-out and clean-up, then the wings sweep back on the Mach schedule; supersonic dash at 68° with a vapour cone at Mach 1
5. Return: wings forward, run-in at 800 ft, overhead break, downwind at 600 ft with gear, flaps and hook down
6. Final turn and a 3.5° glideslope ("the groove") to the 3-wire, then arrestment in 95 m
7. Taxi clear and back into oversweep

The instruments show the sweep on a top-view dial and plot the flight on a sweep-against-Mach chart with the
(approximate) automatic schedule. **Manual sweep** lets you sweep by hand: anywhere on deck, but in flight only
further back than the schedule, as in the real aircraft. Flaps and slats lock out once the wings leave 20°.

Positions are worked out in the carrier's frame (the ship steams at 15 kt), so airspeed includes the wind over
the deck. The far-off part of the flight plays as a labelled time-lapse (2× to 5×) so the sortie fits in about
three minutes; the launch, break, groove and trap run in real time.

## SpaceShipTwo: feathered re-entry

A suborbital flight from a desert spaceport (based on Spaceport America, New Mexico, with the runway 1,400 m above sea level):

1. Mated take-off: SpaceShipTwo hangs under the centre wing of its twin-fuselage, four-jet carrier
2. Climb to about 45,000 ft (13.7 km), shown as a time-lapse (up to 240×)
3. Release, then a hybrid rocket burn of 60 s: a pull-up to about 86°, supersonic within seconds, the feather
   unlocked at Mach 1.4 and burn-out at about Mach 2.9 and 45 km
4. Burn-out: the feather (twin booms, fins, outboard tailplanes and the rear of the inner wing) swings up 60°
5. Coast to about 87 km (a few minutes of weightlessness); reaction-control jets turn the ship belly-down
6. Feathered re-entry: the ship falls belly-first, peaking at about 4 g, and slows to below Mach 0.5 by 17 km
7. Feather lowered and locked at 17 km, a dive and pull-out into the glide, a wide turn and a steep approach
8. Flare onto the main wheels and nose skid, rollout on the runway

The boost, coast and feathered descent are one point-mass integration (thrust, drag with a transonic rise, a
1976 Standard Atmosphere, gravity and a commanded flight path in the boost), done once when the page loads and
then looked up, so scrubbing still works everywhere. Thrust, propellant and drag figures are approximate, tuned
to give apogee, peak Mach and flight time close to VSS Unity's spaceflights. The take-off, climb and glide follow
prescribed profiles along a ground route.

The instruments show the feather angle and lock state on a side-view dial, with the oncoming air drawn while the ship
is feathered, and plot altitude against minutes from release with the 80 km and 100 km lines. With **Forces** (F)
during the feathered descent, markers show the centre of gravity and the centre of pressure: drag on the raised
tail acts downstream of the centre of gravity, so the ship weathervanes into its belly-first attitude without
active control.

## Blueprint overlay

Press **B** (or the Blueprint button) to pose the aircraft at the origin and view it with an orthographic camera
against a scaled reference drawing. Use it to check proportions while editing a model.

- Model display: shaded, silhouette or wireframe; drawing opacity slider.
- Cursor readout gives model coordinates in metres.
- Per-view alignment sliders (offset and scale) are saved in local storage; "Copy calibration" puts them on the clipboard.

For precise readings, `npm run dev` and open `/tools/measure.html?a=osprey&v=sideVtol` (also `sideApl`, `topApl`,
`frontVtol`, `frontApl`) or `/tools/measure.html?a=f14&v=top` (also `side`, `front`); add `&k=6` to zoom. It draws
the view enlarged with a grid in model metres. This page is a development aid only and is not part of the production build.

**Osprey:** six views (side, front and top, each in VTOL and airplane mode). Drawing scale 15.95 units per metre, from
the rotor diameter (11.6 m) and the width across rotors (25.8 m). The drawing omits extended gear, so its ground line
is treated as the model's 0.2 m belly line. Reference drawing: ["Bell Boeing MV-22 Osprey line drawing"](https://commons.wikimedia.org/wiki/File:Bell_Boeing_MV-22_Osprey_line_drawing.svg)
by Jetijones, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), via Wikimedia Commons.

**F-14:** four views (top with the wings at 20° and at 68°, side, front). Drawing scale 13.0 px per metre from the length
(19.1 m) and spread span (19.54 m); the front view is drawn at 12.4 px per metre. The top view's dashed swept-wing outline
was used to place the wing pivots (x −1.83 m, z ±2.28 m). Reference drawing: ["Grumman F-14 Tomcat"](https://commons.wikimedia.org/wiki/File:Grumman_F-14_Tomcat.png)
three-view, US Army, public domain, via Wikimedia Commons.

**SpaceShipTwo:** three views (top, side, front). The drawing's views are not quite to one scale: 40.9 units per metre in
the top view (18.3 m from the nose to the boom tips), 37.6 in the side view and 39.5 in the front view (both from the
2.28 m cabin). Reference drawing: ["SS2 Orthos"](https://commons.wikimedia.org/wiki/File:SS2_Orthos.svg) three-view by
Iac74205, licensed [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), via Wikimedia Commons. Its hidden
traced-over raster layer has been removed; the line drawing itself is unchanged.

The other files in `public/blueprints/` are unmodified; the demo shows cropped, tinted regions of them and credits them in
the blueprint panel. See `public/blueprints/ATTRIBUTION.md`.

## Structure

- `src/main.js`: shows the main menu, or the aircraft named in the URL
- `src/aircraft/index.js`: registry of flight models and their menu cards (add a new aircraft here, with a 16:9
  picture in `public/menu/`; without one the card gets a drawn placeholder)
- `src/core/`: main menu (`menu.js`), shared player (`app.js`: render loop, cameras, keys), page chrome (`shell.js`), blueprint overlay,
  sky and lights, modelling helpers (lofts, aerofoils, arrows, callouts) and maths
- `src/core/ocean.js`: open sea that follows the camera, with foam wakes for any list of ships (or none)
- `src/core/carrier.js`: aircraft carrier and escort, with its deck layout (deck height, catapult, blast deflector,
  angled deck, arresting wires)
- `src/aircraft/osprey/`: model, timeline, airbase world, nacelle dial and conversion corridor, rotor sound
- `src/aircraft/f14/`: model, timeline, world (carrier at sea, steam and tyre smoke), sweep dial and schedule chart, jet sound
- `src/aircraft/ss2/`: spaceplane and carrier models (`model.js`, `wk2.js`), timeline with the integrated boost and
  re-entry, desert spaceport world with a smoke trail, feather dial and flight-profile chart, rocket and jet sound

Each package's `index.js` exports the contract documented at the top of `src/core/app.js`.

Dependencies: three (MIT), vite (MIT).
