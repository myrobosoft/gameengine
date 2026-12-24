# animation-engine (PXE 2.0)

A small, dependency-free game engine in **one file** (`src/engine.js`). It is renderer-agnostic: use plain Canvas2D, the
bundled PS1-style software 3D renderer (`Engine.R3`), or your own. Built for two things:

1. **Games** of any genre (platformer, top-down, ...). Nothing in the engine knows about tiles, levels or a specific game.
2. **Filming**: a game can be recorded as an input log and later rendered *offline*, frame by frame, to GIF / PNG sequence / WebM.

## Use it

```html
<script src="src/engine.js"></script>   <!-- browser: global `Engine` -->
```
```js
const Engine = require('./src/engine.js');   // node
```

## Modules

| Module | What it gives you |
|---|---|
| `Engine.Loop` | fixed-timestep loop (default 60 Hz), render interpolation `alpha`, hit-stop, `advance()` for offline stepping |
| `Engine.Input` | actions mapped from keys / touch / replay, `down` `pressed` `released`, `lock()` |
| `Engine.Physics` | axis-separated AABB vs solids; tile semantics come from `configure({oneWay, canStep, gravity})` |
| `Engine.Camera` | follow, bounds, smoothing, shake (seedable jitter), interpolation |
| `Engine.Entities` / `Scene` / `Events` / `Timers` / `FSM` | typed entities with pluggable behaviours, groups, pub/sub, tweens, state machines |
| `Engine.random` / `seed` / `hash` / `RNG` | reproducible simulation randomness and checksums |
| `Engine.Replay` | record inputs + seed, play back bit-exactly, detect desync with hash checkpoints |
| `Engine.Timeline` | scrubbable keyframe tracks and events (cinematics) |
| `Engine.film` | offline renderer: fixed sim steps -> any output fps, optional motion blur |
| `Engine.Capture` | `zip`, `gif`, `png`, live WebM `Recorder` |
| `Engine.R3` | PS1-style software 3D renderer (flat shading, painter sort, fog, dithering) |
| `Engine.Save` / `Registry` / `Level` / `Debug` / `Audio` / `Particles` | persistence, assets, ASCII + JSON level formats, overlay, synth audio, particles |

## Making a film (the important part)

The simulation must be deterministic: use `Engine.random()` (not `Math.random`) for anything that affects gameplay, and advance
the game only through `Loop.advance()`.

```js
// 1. record
Engine.seed(seed); loop.rebase(); replay.record(seed, 0, {level: 1});   // play normally, input is logged
const data = replay.stop();                                              // JSON-serialisable

// 2. render offline, any fps, independent of real time
Engine.seed(data.seed); loop.rebase(); input.lock(true); replay.play(data, 0); loop.paused = true;
const frames = await Engine.film({
  hz: 60, fps: 30, frames: Math.ceil(data.length / 60 * 30) + 1,
  step: () => loop.advance(),
  grab: alpha => { draw(alpha); return ctx.getImageData(0, 0, w, h); },
});

// 3. export
const gif = Engine.Capture.gif(frames, { w, h, fps: 30 });               // or Capture.zip([...PNG files...])
```
Pure camera moves need no simulation: build an `Engine.Timeline`, `seek(t)` inside `grab(alpha, t)`.

## Tests
`npm test` (Node >= 18). GIF/ZIP checks additionally use `python3` with Pillow when available.

## Status
See [docs/ROADMAP.md](docs/ROADMAP.md).
