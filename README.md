# V-22 Osprey: tiltrotor flight modes

Interactive real-time 3D demo (Three.js) of the V-22 going from parked, through vertical take-off,
conversion and airplane-mode cruise, then reconversion, vertical landing and shutdown.

```sh
npm install
npm run dev      # opens http://localhost:5173
```

## Controls

| Key | Action |
| --- | --- |
| Space | Play / pause |
| ← / → | Seek 5 s |
| R | Restart |
| 1 / 2 / 3 | Cinematic / chase / orbit camera (dragging the view also switches to orbit) |
| L | Labelled callouts and the wing cross-shaft |
| F | Force arrows: rotor thrust, wing lift, weight |
| M | Synthesised rotor sound |
| S | Blade-fold and wing-stow sequence (when parked with rotors stopped) |
| B / Esc | Blueprint overlay: compare the model with a reference drawing |

Click or drag the timeline to scrub; every state is a pure function of time.

## Blueprint overlay

Press **B** (or the Blueprint button) to pose the aircraft at the origin and view it with an
orthographic camera against a scaled reference drawing, in six views: side, front and top, each in
VTOL and airplane mode. Use it to check proportions while editing `src/osprey.js`.

- Model display: shaded, silhouette or wireframe; drawing opacity slider.
- Cursor readout gives model coordinates in metres, matching the numbers in the `FUS` table and part positions.
- Per-view alignment sliders (offset and scale) are saved in local storage; "Copy calibration" puts them on the clipboard.
- Drawing scale: 15.95 drawing units per metre, from the rotor diameter (11.6 m) in the side view and the
  width across rotors (25.8 m) in the top view. Side and top views are anchored at the nose tip and ground line.

For precise readings, `npm run dev` and open `/tools/measure.html?v=sideVtol` (also `sideApl`, `topApl`,
`frontVtol`, `frontApl`; add `&k=6` to zoom). It draws the view enlarged with a grid in model metres.
This page is a development aid only and is not part of the production build.

The model's geometry (fuselage stations, wing, nacelles, sponsons, tail and gear) was measured this way.
The drawing omits extended gear, so its ground line is treated as the model's 0.2 m belly line.

The reference drawing is ["Bell Boeing MV-22 Osprey line drawing"](https://commons.wikimedia.org/wiki/File:Bell_Boeing_MV-22_Osprey_line_drawing.svg)
by Jetijones, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), via Wikimedia Commons.
The file in `public/blueprints/` is unmodified; the demo shows cropped, tinted regions of it and credits it
in the blueprint panel. See `public/blueprints/ATTRIBUTION.md`.

## Structure

- `src/osprey.js`: procedural aircraft model (lofted fuselage, aerofoil wing, tilting nacelles, proprotors, gear, ramp)
- `src/timeline.js`: flight profile, phase text, conversion corridor
- `src/world.js`: sky, procedural terrain shader, airbase, trees, clouds, rotor-wash dust
- `src/blueprint.js`: reference-drawing overlay
- `src/ui.js`, `src/audio.js`, `src/main.js`: instruments, sound, cameras and render loop

Dependencies: three (MIT), vite (MIT).
