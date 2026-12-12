# Flight models

**Live demo: <https://jamiegeddes.github.io/flightmodels/>**

Interactive real-time 3D explainers (Three.js), one per aircraft. The main menu lists every aircraft; pick one there
(click, or press its number), or open `?aircraft=<id>` directly. **All aircraft**, under the title, returns to the menu.

| Aircraft | `?aircraft=` | What it shows |
| --- | --- | --- |
| V-22 Osprey | `osprey` | Tiltrotor: parked, vertical take-off, conversion, airplane-mode cruise, reconversion, vertical landing |
| F-14 Tomcat | `f14` | Variable-sweep wing, flown off and back onto an aircraft carrier at sea |
| Concorde | `concorde` | Supersonic airliner: droop nose and visor, reheat, variable intakes, nozzle buckets and fuel-transfer trim, gate to gate across an ocean |
| Space Shuttle | `shuttle` | Unpowered re-entry from Mach 25 to wheels stop: plasma, roll reversals, the heading alignment cone and a drag-chute rollout |
| SpaceShipTwo | `ss2` | Air-launched rocket plane: carrier climb, boost to about 87 km, feathered re-entry, glide home |
| SR-71 Blackbird | `sr71` | Mach 3.2 inlets: moving spikes, bypass and suck-in doors, TEB start, refuelling from a tanker, the dipsy doodle and an optional inlet unstart |
| F-35B Lightning II | `f35b` | Short take-off off a ski-jump on a shaft-driven lift fan and swivelling nozzle, conversion, circuit, hover alongside the ship and vertical landing |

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
  <tr>
    <td><img src="docs/screenshots/sr71-refuel.jpg" alt="SR-71 Blackbird taking on fuel from a tanker's flying boom at 25,000 ft"></td>
    <td><img src="docs/screenshots/sr71-inlets.jpg" alt="SR-71 Blackbird accelerating through Mach 2.6 with labelled callouts and the inlet cross-section showing the spike moved aft"></td>
  </tr>
  <tr>
    <td>SR-71: refuelling from the tanker straight after take-off</td>
    <td>SR-71: accelerating at Mach 2.6 with labels (L); the inlet diagram shows the spike 16 in aft and the normal shock swallowed</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/sr71-forces.jpg" alt="SR-71 Blackbird cruising at Mach 3.2 with thrust arrows split into engine, inlet and ejector shares"></td>
    <td><img src="docs/screenshots/sr71-blueprint.jpg" alt="Blueprint overlay comparing the SR-71 model's top view with the US Air Force three-view drawing"></td>
  </tr>
  <tr>
    <td>SR-71: Mach 3.2 cruise with force arrows (F); most of the thrust now comes from the inlet and ejector</td>
    <td>Blueprint overlay: the SR-71 model against the US Air Force three-view (B)</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/f35b-skijump.jpg" alt="F-35B leaving the top of the ski-jump with lift fan, rear nozzle, roll post, wing lift and weight arrows"></td>
    <td><img src="docs/screenshots/f35b-hover.jpg" alt="F-35B hovering beside the ship with the nozzle pointing down and the thrust split shown in the instruments"></td>
  </tr>
  <tr>
    <td>F-35B: off the ski-jump with force arrows (F): fan, nozzle and roll posts carry over half the weight</td>
    <td>F-35B: jet-borne hover alongside, nozzle at 90°, before sliding across to the landing spot</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/f35b-stovl.jpg" alt="F-35B on deck in STOVL mode with its doors open and callouts naming the lift fan, driveshaft and clutch, engine and swivel module"></td>
    <td><img src="docs/screenshots/f35b-blueprint.jpg" alt="Blueprint overlay comparing the F-35B model's side view, doors open and nozzle down, with the reference side view"></td>
  </tr>
  <tr>
    <td>F-35B: STOVL mode selected on deck, with labels (L) and the see-through engine, driveshaft and clutch</td>
    <td>Blueprint overlay: the F-35B, doors open and nozzle down, against its reference side view</td>
  </tr>
</table>

## Controls

| Key | Action |
| --- | --- |
| Space | Play / pause |
| ← / → | Seek 5 s |
| R | Restart |
| 1 / 2 / 3 | Cinematic / chase / orbit camera (dragging the view also switches to orbit) |
| L | Labelled callouts (Osprey: wing cross-shaft; F-14: sweep range fans and pivots; Concorde: trim tanks filling and emptying; Shuttle: thermal protection and control surfaces; SR-71: the inlets' conical and normal shocks; F-35B: a see-through engine, driveshaft, clutch and roll-post ducts) |
| F | Force arrows |
| M | Synthesised sound (engines; for the Shuttle, air rush, plasma crackle, RCS jets and the double sonic boom; for the SR-71, the start carts and the bang of an unstart) |
| B / Esc | Blueprint overlay: compare the model with a reference drawing |
| S | Osprey: blade-fold and wing-stow sequence (when parked with rotors stopped) |
| W, ↑ / ↓ | F-14: toggle manual wing sweep, and sweep back / forward by hand |
| U | SR-71: unstart the port inlet (above about Mach 2.5, in the acceleration and cruise) |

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

## SR-71 Blackbird: inlets for Mach 3.2

A complete sortie, apron to runway, of a little over two hours in under eight minutes. The explainer is about the
inlets: at Mach 3.2 the J58 engine itself makes less than a fifth of the thrust.

1. Engine start: a start cart (two V8 car engines on one shaft) spins each J58 in turn and a shot of triethylborane
   (TEB) lights the JP-7 with a green flash; fuel drips from the tanks, which only seal once the airframe is hot
2. Taxi and take-off in maximum afterburner (lit with TEB) with a partial fuel load, unstick at about 210 kt after some
   1,400 m; the forward bypass doors, open with the gear down, close as it retracts
3. Rendezvous with a tanker at 25,000 ft and refuel to some 80,000 lb; minimum afterburner as the SR-71 grows heavy,
   and the pair descend together towards the end
4. Climb to about 34,000 ft, then the "dipsy doodle": a shallow dive through Mach 1, before climbing away at a constant
   equivalent airspeed (450 kt here)
5. Acceleration to Mach 3.2: the spikes unlock at Mach 1.6 and move aft, 26 in in all; the inlets start (the normal
   shock is swallowed) around Mach 1.7; forward bypass doors open from Mach 1.4 and modulate above Mach 2.2; the
   ejector flaps open fully by Mach 2.4 (time-lapse up to 20×)
6. Cruise-climb at Mach 3.2 from about 70,000 to 82,000 ft, in afterburner throughout (time-lapse up to 120×);
   compressor inlet air at about 400 °C
7. Deceleration and descent: spikes forward with falling Mach, bypass doors open to keep the inlets started
8. Approach at about 175 kt on a 3° glideslope, touchdown at about 170 kt at a second base, drag chute, jettisoned
   on the runway

The instruments show a live cross-section of the port inlet (spike position, the conical shock off the spike tip, the
normal shock ahead of the lip or swallowed behind the throat, and the forward bypass, aft bypass and suck-in doors),
the spike position against Mach with its schedule, and a bar showing how the thrust splits between the inlet, the
engine and the ejector. With force arrows on (F) each nacelle has three thrust arrows in those shares.

**Unstart** (U, or the Unstart button, above about Mach 2.5): the normal shock is expelled from the port inlet and
the aircraft yaws towards it; both spikes go forward and both forward bypass doors open (the good inlet is unstarted
on purpose to stop the yaw), the port afterburner blows out, then both inlets restart and the afterburner relights.
It plays over nine seconds of demo time from the moment you trigger it, so inside a time-lapse it covers more flight.

The tanker is a generic four-engined jet with a flying boom, in plain grey; it is placed relative to the receptacle on
the SR-71's spine, and its boom flies to the receptacle as the gap closes. Both ends of the flight use the shared
airport (`src/core/airport.js`), with a floating-origin switch at cruise altitude, as in the Concorde sortie.

Figures are approximate and drawn from public sources (Wikipedia's SR-71 and J58 articles and Peter Law's 2013 AEHS
paper on the SR-71 propulsion system): length 32.74 m, span 16.94 m, height 5.64 m, first flight 22 December 1964,
two Pratt & Whitney J58 engines, spike travel 26 in, thrust split at Mach 2.2 (inlet 13%, engine 73%, ejector 14%) and
above Mach 3 (inlet 54%, engine 17.6%, ejector 28.4%), maximum fuel about 80,000 lb. Sources differ on some door
schedules (the tertiary doors close somewhere between Mach 1.2 and 1.5); the aft bypass door steps, the suck-in door
schedule, the thrust split below Mach 2.2, the take-off fuel load and the refuelling and climb timings are
illustrative.

## F-35B Lightning II: short take-off, vertical landing

A sortie from a ski-jump ship, in about four minutes:

1. Parked at the take-off spot with every door shut, canopy down, engine start
2. STOVL mode selected: the lift-fan door, auxiliary inlet, the fan's lower doors and the roll-post doors open; the
   clutch couples the lift fan to the engine through its driveshaft and the fan spins up; the nozzle cycles down and back
3. Short take-off: a 150 m run at full power to a 12° ski-jump, leaving the bow at about 95 kt airspeed (25 kt of it
   wind over the deck). The nozzle swivels down on the ramp and fan, nozzle and roll posts carry over half the weight
4. Conversion: the nozzle returns to straight aft as the wing takes over, the clutch lets go at about 185 kt, the fan
   winds down and the doors close; gear up
5. A left-hand circuit at 1,000 ft on the ship's port side (time-lapse up to 6×), descending to 500 ft
6. Conversion back to jet-borne flight below 250 kt and a decelerating approach parallel to the ship off its port
   side; the nozzle follows airspeed down to 90°, briefly to 95° to slow down
7. Hover alongside at about 60 ft above the deck, matching the ship's speed, a sideways slide over the landing spot
   and a vertical landing at about 2 m/s; then the fan is declutched, the doors close, the nozzle returns to straight
   aft and the engine shuts down

The instruments show a side view with the nozzle angle, the doors, the fan and the clutch; a thrust split for the fan,
the nozzle and each roll post against the aircraft's weight; and the flight plotted as nozzle angle against airspeed,
in the style of the Osprey's conversion corridor. With force arrows (F) each lift source gets its own arrow, and the
wing lift fades as the jet slows. The roll posts trade thrust between them to hold the wings level in the hover.

The ship is the shared carrier with its ski-jump deck (`createCarrier({ skiJump: true })`): a bow ramp, a take-off
line and four vertical-landing spots down the port side, with no catapults, wires or landing lens. It is generic,
not a model of a particular ship.

Figures are approximate and from public sources. The lift fan (50 in, two counter-rotating stages, over
20,000 lbf), the three-bearing swivel module (95° in 2.5 s, 18,000 lbf) and the roll posts (1,950 lbf each) are
Rolls-Royce's published LiftSystem figures; length 15.6 m, span 10.7 m and first flight (2008) are from Wikipedia.
The 12° ramp, the take-off run, the nozzle schedule and corridor, the clutch speeds and the weight (about 17.5 t) are
representative, not taken from a flight manual.

## Blueprint overlay

Press **B** (or the Blueprint button) to pose the aircraft at the origin and view it with an orthographic camera
against a scaled reference drawing. Use it to check proportions while editing a model.

- Model display: shaded, silhouette or wireframe; drawing opacity slider.
- Cursor readout gives model coordinates in metres.
- Per-view alignment sliders (offset and scale) are saved in local storage; "Copy calibration" puts them on the clipboard.

For precise readings, `npm run dev` and open `/tools/measure.html?a=osprey&v=sideVtol` (also `sideApl`, `topApl`,
`frontVtol`, `frontApl`), `/tools/measure.html?a=f14&v=top` (also `side`, `front`),
`/tools/measure.html?a=concorde&v=side` (also `sideDroop`, `top`, `front`), `/tools/measure.html?a=shuttle&v=top`
(also `side`; try `&k=1`) or `/tools/measure.html?a=sr71&v=top` (also `side`, `front`); add `&k=6` to zoom. It draws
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

**Space Shuttle:** two views (top and side, gear down). Drawing scale 45.7 px per metre, from the length (37.24 m) in
both views; the front and rear views are drawn to a different, inconsistent scale and are not used. The model's fuselage,
wing, fin and gear stations were read off the drawing's outlines. Reference drawing: ["STS orbiter 4-view diagram (EG-0076-07)"](https://commons.wikimedia.org/wiki/File:STS_orbiter_4-view_diagram_(EG-0076-07).png),
NASA Dryden Flight Research Center, public domain, via Wikimedia Commons.

**SpaceShipTwo:** three views (top, side, front). The drawing's views are not quite to one scale: 40.9 units per metre in
the top view (18.3 m from the nose to the boom tips), 37.6 in the side view and 39.5 in the front view (both from the
2.28 m cabin). Reference drawing: ["SS2 Orthos"](https://commons.wikimedia.org/wiki/File:SS2_Orthos.svg) three-view by
Iac74205, licensed [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), via Wikimedia Commons. Its hidden
traced-over raster layer has been removed; the line drawing itself is unchanged.

**SR-71:** three views (top, side, front). Drawing scale 46.9 px per metre in the top view, from the length (32.74 m,
nose probe to tail cone), which also gives the 16.94 m span; 46.64 px per metre in the side view and about 69.2 in the
front view. The drawing's ground lines disagree with the published 5.64 m height, so the side view is anchored at the
nose probe's tip and the front view at the belly. Reference drawing: ["Lockheed SR-71A 3view"](https://commons.wikimedia.org/wiki/File:Lockheed_SR-71A_3view.png),
United States Air Force, public domain, via Wikimedia Commons.

**F-35B:** four views (side, side with the doors open and the nozzle down, top, front), one 3000 × 2400 render per view,
all at 178.6 px per metre from the length (15.6 m) and the span (10.7 m). The renders have no gear, so their belly line
is treated as 0.89 m above the ground, which gives the published 4.36 m height to the fin tips. The fuselage, wing and
tail outlines were measured from them. Reference drawings: ["F-35B Side"](https://commons.wikimedia.org/wiki/File:F-35B_Side.jpg),
["F-35B Top"](https://commons.wikimedia.org/wiki/File:F-35B_Top.jpg) and ["F-35B Front"](https://commons.wikimedia.org/wiki/File:F-35B_Front.jpg),
F-35 Joint Strike Fighter Program Office, public domain, via Wikimedia Commons. A blueprint view may now name its own
image (`sheet`), for references like these that come one image per view.

The other files in `public/blueprints/` are unmodified; the demo shows cropped, tinted regions of them and credits them in
the blueprint panel. See `public/blueprints/ATTRIBUTION.md`.

## Structure

- `src/main.js`: shows the main menu, or the aircraft named in the URL
- `src/aircraft/index.js`: registry of flight models and their menu cards (add a new aircraft here, with a 16:9
  picture in `public/menu/`; without one the card gets a drawn placeholder)
- `src/core/`: main menu (`menu.js`), shared player (`app.js`: render loop, cameras, keys), page chrome (`shell.js`), blueprint overlay,
  sky and lights, airport, modelling helpers (lofts, aerofoils, arrows, callouts) and maths
- `src/core/ocean.js`: open sea that follows the camera, with foam wakes for any list of ships (or none)
- `src/core/carrier.js`: aircraft carrier and escort, with its deck layout (deck height, catapult, blast deflector,
  angled deck, arresting wires), or with `skiJump: true` a bow ramp and vertical-landing spots instead
- `src/core/puffs.js`: soft particles for steam, smoke, spray and jet-blast haze
- `src/core/airport.js`: a generic coastal airport (runway, taxiways, apron, terminal, tower) and its layout, for any
  model that needs one
- `src/aircraft/osprey/`: model, timeline, airbase world, nacelle dial and conversion corridor, rotor sound
- `src/aircraft/f14/`: model, timeline, world (carrier at sea, steam and tyre smoke), sweep dial and schedule chart, jet sound
- `src/aircraft/concorde/`: model, timeline, world (airport at both ends of an ocean), nose-and-visor indicator and CG chart, Olympus sound
- `src/aircraft/shuttle/`: model (thermal protection shader, plasma sheath, drag chute), timeline, world (coastline and
  runway under the high-altitude sky), attitude display, entry corridor and ground track, air and boom sound
- `src/aircraft/ss2/`: spaceplane and carrier models (`model.js`, `wk2.js`), timeline with the integrated boost and
  re-entry, desert spaceport world with a smoke trail, feather dial and flight-profile chart, rocket and jet sound
- `src/aircraft/sr71/`: model (translating spikes, bypass, suck-in and tertiary doors, ejector, shocks, start carts,
  drag chute), timeline with the optional unstart, world (tanker with flying boom, airport at both ends), inlet
  cross-section and spike schedule, J58 and start-cart sound
- `src/aircraft/f35b/`: model (lift fan and its doors, three-bearing swivel module, roll posts), timeline, world (ski-jump
  ship at sea, jet-blast spray and haze), propulsion side view, thrust split and nozzle chart, engine and lift-fan sound

Each package's `index.js` exports the contract documented at the top of `src/core/app.js`.

Dependencies: three (MIT), vite (MIT).
