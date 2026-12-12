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

Click or drag the timeline to scrub; every state is a pure function of time.

## Structure

- `src/osprey.js`: procedural aircraft model (lofted fuselage, aerofoil wing, tilting nacelles, proprotors, gear, ramp)
- `src/timeline.js`: flight profile, phase text, conversion corridor
- `src/world.js`: sky, procedural terrain shader, airbase, trees, clouds, rotor-wash dust
- `src/ui.js`, `src/audio.js`, `src/main.js`: instruments, sound, cameras and render loop

Dependencies: three (MIT), vite (MIT).
