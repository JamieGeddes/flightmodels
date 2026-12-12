# Flight models

**Live demo: <https://jamiegeddes.github.io/flightmodels/>**

Interactive real-time 3D explainers (Three.js), one per aircraft. The main menu lists every aircraft; pick one there
(click, or press its number), or open `?aircraft=<id>` directly. **All aircraft**, under the title, returns to the menu.

| Aircraft | `?aircraft=` | What it shows |
| --- | --- | --- |
| V-22 Osprey | `osprey` | Tiltrotor: parked, vertical take-off, conversion, airplane-mode cruise, reconversion, vertical landing |
| F-14 Tomcat | `f14` | Variable-sweep wing, flown off and back onto an aircraft carrier at sea |
| Concorde | `concorde` | Supersonic airliner: droop nose and visor, reheat, variable intakes, nozzle buckets and fuel-transfer trim, gate to gate across an ocean |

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
    <td><img src="docs/screenshots/concorde-takeoff.jpg" alt="Concorde lifting off the runway with reheat lit on all four engines and the nose drooped 5 degrees"></td>
    <td><img src="docs/screenshots/concorde-transonic.jpg" alt="Concorde accelerating through Mach 1.4 with reheat, showing thrust, lift at the centre of pressure and weight at the centre of gravity"></td>
  </tr>
  <tr>
    <td>Concorde: take-off with reheat, nose at 5°</td>
    <td>Concorde: transonic acceleration with force arrows (F); the centre of pressure (ring) has moved aft of the CG (ball)</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/concorde-approach.jpg" alt="Concorde on final approach with the nose drooped 12.5 degrees and a high nose-up attitude"></td>
    <td><img src="docs/screenshots/concorde-blueprint.jpg" alt="Blueprint overlay comparing the Concorde model's side view, nose drooped, with a reference drawing"></td>
  </tr>
  <tr>
    <td>Concorde: approach at high angle of attack, nose at 12.5°</td>
    <td>Blueprint overlay: Concorde, nose drooped, against its reference drawing (B)</td>
  </tr>
</table>

## Controls

| Key | Action |
| --- | --- |
| Space | Play / pause |
| ← / → | Seek 5 s |
| R | Restart |
| 1 / 2 / 3 | Cinematic / chase / orbit camera (dragging the view also switches to orbit) |
| L | Labelled callouts (Osprey: wing cross-shaft; F-14: sweep range fans and pivots; Concorde: trim tanks filling and emptying) |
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

## Concorde: Mach 2 across the ocean

A full transatlantic sortie, gate to gate, compressed into about six and a half minutes:

1. Engine start on a remote stand: the visor slides down and the nose droops to 5° for taxiing
2. Taxi out, then take-off with reheat on all four engines: rotation at about 195 kt, lift-off at about 215 kt; reheat
   off around 500 ft and a noise-abatement power cutback
3. Subsonic climb over the sea: nose up to 0°, then visor up, to about 28,000 ft and Mach 0.95
4. Reheat relit at Mach 0.95 to push through the transonic drag rise, off again at Mach 1.7; the intake ramps lower
   above about Mach 1.3 and the secondary nozzle buckets open from 21° to 0°
5. Cruise climb at Mach 2.02 from about 51,000 to 59,000 ft (time-lapse up to 280×); the nose skin reaches over 100 °C
6. Deceleration and descent: fuel moves forward, visor down, nose to 5°
7. Approach at about 160 kt on a 3° glideslope with the nose at 12.5° and some 10° nose-up attitude; leading-edge
   vortices show over the wing
8. Touchdown, reverse thrust with the buckets at 73°, then taxi in, nose and visor up at the stand

The instruments show the nose and visor on a side-view indicator with its four positions, and plot the centre of
gravity against Mach inside an approximate permitted band. As the centre of pressure moves about 2 m aft through the
transonic region, fuel is pumped from the forward trim tanks (9 and 10) to the tail tank (11) to move the CG after it;
on deceleration it goes forward again. With force arrows on (F), the lift arrow stands on a ring at the centre of
pressure and the weight hangs from a ball at the CG, so you can watch them separate and come back together.

Both ends of the flight use the same generic coastal airport (`src/core/airport.js`), built to be reused. The track
covers about 5,650 km; the far side of the ocean is brought back to the origin mid-cruise so both airports render at
the same place.

Figures are approximate and drawn from public sources (Wikipedia, Heritage Concorde and published simulation data):
length 61.66 m, span 25.6 m, first flight 2 March 1969, cruise Mach 2.02, ceiling 60,000 ft, four Rolls-Royce/Snecma
Olympus 593 Mk 610 engines (about 140 kN dry, 169 kN with reheat each). V-speeds vary with weight; the 195 kt rotation
and 160 kt approach are representative. The CG limits, the centre of pressure schedule and the amount the fuselage
stretches when hot (sources give 15 to 30 cm) are illustrative rather than taken from a flight manual.

## Blueprint overlay

Press **B** (or the Blueprint button) to pose the aircraft at the origin and view it with an orthographic camera
against a scaled reference drawing. Use it to check proportions while editing a model.

- Model display: shaded, silhouette or wireframe; drawing opacity slider.
- Cursor readout gives model coordinates in metres.
- Per-view alignment sliders (offset and scale) are saved in local storage; "Copy calibration" puts them on the clipboard.

For precise readings, `npm run dev` and open `/tools/measure.html?a=osprey&v=sideVtol` (also `sideApl`, `topApl`,
`frontVtol`, `frontApl`), `/tools/measure.html?a=f14&v=top` (also `side`, `front`) or
`/tools/measure.html?a=concorde&v=side` (also `sideDroop`, `top`, `front`); add `&k=6` to zoom. It draws
the view enlarged with a grid in model metres. This page is a development aid only and is not part of the production build.

**Osprey:** six views (side, front and top, each in VTOL and airplane mode). Drawing scale 15.95 units per metre, from
the rotor diameter (11.6 m) and the width across rotors (25.8 m). The drawing omits extended gear, so its ground line
is treated as the model's 0.2 m belly line. Reference drawing: ["Bell Boeing MV-22 Osprey line drawing"](https://commons.wikimedia.org/wiki/File:Bell_Boeing_MV-22_Osprey_line_drawing.svg)
by Jetijones, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), via Wikimedia Commons.

**F-14:** four views (top with the wings at 20° and at 68°, side, front). Drawing scale 13.0 px per metre from the length
(19.1 m) and spread span (19.54 m); the front view is drawn at 12.4 px per metre. The top view's dashed swept-wing outline
was used to place the wing pivots (x −1.83 m, z ±2.28 m). Reference drawing: ["Grumman F-14 Tomcat"](https://commons.wikimedia.org/wiki/File:Grumman_F-14_Tomcat.png)
three-view, US Army, public domain, via Wikimedia Commons.

**Concorde:** four views (side with the nose up and with it drooped 12.5°, top, front). Drawing scale 21.29 px per
metre from the length (61.66 m), which also gives the 25.6 m span; the side views stand on the drawing's ground line.
Reference drawing: ["Concorde v1.0"](https://commons.wikimedia.org/wiki/File:Concorde_v1.0.png) by Julien.scavini,
licensed [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), via Wikimedia Commons.

The files in `public/blueprints/` are unmodified; the demo shows cropped, tinted regions of them and credits them in
the blueprint panel. See `public/blueprints/ATTRIBUTION.md`.

## Structure

- `src/main.js`: shows the main menu, or the aircraft named in the URL
- `src/aircraft/index.js`: registry of flight models and their menu cards (add a new aircraft here, with a 16:9
  picture in `public/menu/`; without one the card gets a drawn placeholder)
- `src/core/`: main menu (`menu.js`), shared player (`app.js`: render loop, cameras, keys), page chrome (`shell.js`), blueprint overlay,
  sky and lights, airport, modelling helpers (lofts, aerofoils, arrows, callouts) and maths
- `src/core/ocean.js`: open sea that follows the camera, with foam wakes for any list of ships (or none)
- `src/core/carrier.js`: aircraft carrier and escort, with its deck layout (deck height, catapult, blast deflector,
  angled deck, arresting wires)
- `src/core/airport.js`: a generic coastal airport (runway, taxiways, apron, terminal, tower) and its layout, for any
  model that needs one
- `src/aircraft/osprey/`: model, timeline, airbase world, nacelle dial and conversion corridor, rotor sound
- `src/aircraft/f14/`: model, timeline, world (carrier at sea, steam and tyre smoke), sweep dial and schedule chart, jet sound
- `src/aircraft/concorde/`: model, timeline, world (airport at both ends of an ocean), nose-and-visor indicator and CG chart, Olympus sound

Each package's `index.js` exports the contract documented at the top of `src/core/app.js`.

Dependencies: three (MIT), vite (MIT).
