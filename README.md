# Flight models

**Live demo: <https://jamiegeddes.github.io/flightmodels/>**

Interactive real-time 3D explainers (Three.js), one per aircraft. The main menu lists every aircraft; pick one there
(click, or press its number), or open `?aircraft=<id>` directly. **All aircraft**, under the title, returns to the menu.

| Aircraft | `?aircraft=` | What it shows |
| --- | --- | --- |
| V-22 Osprey | `osprey` | Tiltrotor: parked, vertical take-off, conversion, airplane-mode cruise, reconversion, vertical landing |
| F-14 Tomcat | `f14` | Variable-sweep wing, flown off and back onto an aircraft carrier at sea |
| Space Shuttle | `shuttle` | Unpowered re-entry from Mach 25 to wheels stop: plasma, roll reversals, the heading alignment cone and a drag-chute rollout |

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
    <td><img src="docs/screenshots/shuttle-plasma.jpg" alt="Space Shuttle orbiter at 40 degrees angle of attack high above the curved Earth, trailing a glowing plasma wake"></td>
    <td><img src="docs/screenshots/shuttle-forces.jpg" alt="Space Shuttle orbiter banked 64 degrees in a roll reversal with lift, drag and weight arrows and the lift split into vertical and sideways parts"></td>
  </tr>
  <tr>
    <td>Shuttle: peak heating at Mach 22 in the communications blackout, plotted on the entry corridor</td>
    <td>Shuttle: banked 64° during the S-turns, with force arrows (F) showing the lift tilted sideways</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/shuttle-approach.jpg" alt="Space Shuttle orbiter diving down the steep outer glideslope at 300 knots, with the heading alignment cone on the ground track"></td>
    <td><img src="docs/screenshots/shuttle-rollout.jpg" alt="Space Shuttle orbiter rolling out on the runway with its drag chute deployed"></td>
  </tr>
  <tr>
    <td>Shuttle: on the 20° outer glideslope after the heading alignment cone</td>
    <td>Shuttle: rollout with the drag chute streaming</td>
  </tr>
</table>

## Controls

| Key | Action |
| --- | --- |
| Space | Play / pause |
| ← / → | Seek 5 s |
| R | Restart |
| 1 / 2 / 3 | Cinematic / chase / orbit camera (dragging the view also switches to orbit) |
| L | Labelled callouts (Osprey: wing cross-shaft; F-14: sweep range fans and pivots; Shuttle: thermal protection and control surfaces) |
| F | Force arrows |
| M | Synthesised sound (engines; for the Shuttle, air rush, plasma crackle, RCS jets and the double sonic boom) |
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

## Space Shuttle: re-entry and landing

The orbiter is an unpowered glider from entry interface to wheels stop, so the explainer is about managing energy.
The 33 minutes play in under five, as a labelled time-lapse (up to 25× early in entry, slowing for each roll reversal,
real time from the pre-flare on):

1. Entry interface at 400,000 ft (~122 km) and Mach 25, about 31 minutes and 8,000 km before touchdown, nose 40° up
2. Peak heating at about 70 km behind a glowing plasma sheath; the communications blackout lasts about 12 minutes;
   reaction control jets hand over to the elevons as the air thickens
3. Roll reversals: steep banks of up to 80° tilt the lift sideways so the orbiter sinks into thicker air and slows,
   without changing the angle of attack; four reversals keep the heading error within a deadband
4. Terminal area energy management (TAEM) from Mach 2.5 and 25 km: the angle of attack comes down, the orbiter goes
   subsonic (the twin sonic boom is heard on the ground), and the split rudder opens as a speedbrake
5. The heading alignment cone: a spiral of nearly 300°, tightening from 6.4 km to 4.3 km radius
6. A 20° outer glideslope at about 300 kt, pre-flare at 2,000 ft onto a 1.5° inner glideslope, gear down at 300 ft
7. Touchdown at about 195 kt, 2,500 ft past the threshold of a 15,000 ft runway, drag chute, nose down, wheels stop
   after about 2.8 km

The instruments show bank and angle of attack, a heating bar with the leading-edge temperature, the trajectory on an
altitude-against-speed chart with an approximate entry corridor (too little lift above, too much heating or dynamic
pressure below), and a ground track that zooms from the whole entry to the heading alignment cone. Force arrows show
lift, drag and weight, with the lift split into the part holding the orbiter up and the part turning it.

Entry altitude and speed follow tables against time; the heading comes from integrating the turn that the banked lift
produces, with a roll reversal whenever the heading error leaves the deadband. The terminal area is built as a path
back from the runway. The landing site is a generic coastline, not a map of a real place, and the orbiter carries no
markings. Figures are approximate, from NASA's landing fact sheets and Wikipedia's orbiter and Shuttle Landing Facility
articles.

## Blueprint overlay

Press **B** (or the Blueprint button) to pose the aircraft at the origin and view it with an orthographic camera
against a scaled reference drawing. Use it to check proportions while editing a model.

- Model display: shaded, silhouette or wireframe; drawing opacity slider.
- Cursor readout gives model coordinates in metres.
- Per-view alignment sliders (offset and scale) are saved in local storage; "Copy calibration" puts them on the clipboard.

For precise readings, `npm run dev` and open `/tools/measure.html?a=osprey&v=sideVtol` (also `sideApl`, `topApl`,
`frontVtol`, `frontApl`), `/tools/measure.html?a=f14&v=top` (also `side`, `front`) or `/tools/measure.html?a=shuttle&v=top` (also `side`; try `&k=1`); add `&k=6` to zoom. It draws
the view enlarged with a grid in model metres. This page is a development aid only and is not part of the production build.

**Osprey:** six views (side, front and top, each in VTOL and airplane mode). Drawing scale 15.95 units per metre, from
the rotor diameter (11.6 m) and the width across rotors (25.8 m). The drawing omits extended gear, so its ground line
is treated as the model's 0.2 m belly line. Reference drawing: ["Bell Boeing MV-22 Osprey line drawing"](https://commons.wikimedia.org/wiki/File:Bell_Boeing_MV-22_Osprey_line_drawing.svg)
by Jetijones, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), via Wikimedia Commons.

**F-14:** four views (top with the wings at 20° and at 68°, side, front). Drawing scale 13.0 px per metre from the length
(19.1 m) and spread span (19.54 m); the front view is drawn at 12.4 px per metre. The top view's dashed swept-wing outline
was used to place the wing pivots (x −1.83 m, z ±2.28 m). Reference drawing: ["Grumman F-14 Tomcat"](https://commons.wikimedia.org/wiki/File:Grumman_F-14_Tomcat.png)
three-view, US Army, public domain, via Wikimedia Commons.

**Space Shuttle:** two views (top and side, gear down). Drawing scale 45.7 px per metre, from the length (37.24 m) in
both views; the front and rear views are drawn to a different, inconsistent scale and are not used. The model's fuselage,
wing, fin and gear stations were read off the drawing's outlines. Reference drawing: ["STS orbiter 4-view diagram (EG-0076-07)"](https://commons.wikimedia.org/wiki/File:STS_orbiter_4-view_diagram_(EG-0076-07).png),
NASA Dryden Flight Research Center, public domain, via Wikimedia Commons.

The files in `public/blueprints/` are unmodified; the demo shows cropped, tinted regions of them and credits them in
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
- `src/aircraft/shuttle/`: model (thermal protection shader, plasma sheath, drag chute), timeline, world (coastline and
  runway under the high-altitude sky), attitude display, entry corridor and ground track, air and boom sound

Each package's `index.js` exports the contract documented at the top of `src/core/app.js`.

Dependencies: three (MIT), vite (MIT).
