# Design Document

## Overview

Flappy Kiro is a single-page canvas game. It uses plain HTML and JavaScript with no build step. The entry point is `app/index.html`, which loads `app/game.js` through a relative path. The game is served on port 8081 under `/app/`, so every asset path is relative (`assets/ghosty.png`).

Design decisions:
- One canvas of 480x640 logical pixels, with `image-rendering: pixelated` and a retro monospace font. The source image `img/example-ui.png` could not be read as text, so the layout follows the requirements: a night sky with a full moon, tombstones, the ghost, and the score at top center.
- The score sound and the background music do not exist as files. Both are generated with the Web Audio API. `jump.wav` and `game_over.wav` are loaded from `assets/`.
- Every constant and tuning parameter lives in one frozen `CONFIG` object at the top of `app/game.js`. All modules read from `CONFIG`, and no magic numbers appear elsewhere in the code.

## Architecture

The game is a single fixed-structure script with a `requestAnimationFrame` loop and a three-state machine.

```mermaid
stateDiagram-v2
    [*] --> Start
    Start --> Playing: Space / click
    Playing --> GameOver: collision
    GameOver --> Playing: Space / click
```

Each frame: compute `dt` (clamped to `CONFIG.MAX_DT`), update the active state, then draw. The loop targets `CONFIG.TARGET_FPS` (60) using `requestAnimationFrame` only, with no `setInterval` or fixed sleeps. All motion uses `dt`, so behavior stays the same on displays at other refresh rates. See Performance and Optimization. Input only sets state transitions or the jump impulse. Browsers block audio until a user gesture, so the `AudioContext` is created or resumed on the first Space/click.

## Components and Interfaces

All components are plain objects or functions inside `game.js`. Values named in capitals below (for example `GRAVITY`, `GAP`) are `CONFIG` keys.

| Component | Responsibility |
|---|---|
| `CONFIG` | Single deep-frozen object (`Object.freeze`, applied recursively) holding all constants. Defined first in `game.js`; every other component reads from it and never hard-codes values (see Data Models). |
| `Input` | Listens for `keydown` (Space, with `preventDefault`) and canvas `mousedown`. Calls `onAction()`. |
| `Game` | State machine, main loop, score, session high score, reset on new round. |
| `Ghost` | Position, velocity, `flap()`, `update(dt)`, `draw()`. Drawn from `ghosty.png`. |
| `Tombstones` | Owns a fixed-size pool of pairs. Activates, scrolls and recycles pairs. Handles pass detection and collision. Draws stones from a pre-rendered sprite. |
| `Background` | Pre-rendered static layer (gradient, moon, stars) plus batched cloud layers. |
| `Effects` | Particle ring buffer, pooled "+1" indicators, screen shake. Particles are drawn in one batch. |
| `Renderer` | Builds the offscreen canvases at load (static background, stone sprite) and holds shared draw helpers. |
| `Sound` | `playJump()` and `playGameOver()` (wav), `playScore()` (synth blip), `startMusic()` and `stopMusic()` (synth loop). |
| `UI` | Draws the score, the start screen, and the game-over screen. |

### Core behaviors

- **Ghost physics** (per frame, `dt` in seconds): `vy += GRAVITY * dt; vy = clamp(vy, -TERMINAL, TERMINAL); y += vy * dt`. `flap()` sets `vy = JUMP_VELOCITY` and plays `jump.wav`. Velocity carries over between frames.
- **Tombstone pairs**: a pair is `{x, gapY, passed}`. A new pair is taken from the pool (an inactive slot is reused, not allocated) and placed at the right edge when the last active pair has moved `SPAWN_DISTANCE` pixels left. `gapY` (the gap center) is random within `[GAP_MARGIN + GAP/2, H - GROUND - GAP_MARGIN - GAP/2]`, using `CONFIG.W`, `H`, and `GROUND`. A pair is marked inactive, and so returned to the pool, once fully off-screen on the left.
- **Scoring**: when `pair.x + WIDTH < ghost.x` and `!pair.passed`, set `passed = true` and add one to the score. The check is per pair, so the top and bottom stones are never counted twice. This triggers `playScore()`, a "+1" indicator near the ghost, and the score display update.
- **Collision**: the ghost hitbox is a circle (radius slightly smaller than the sprite) tested against the top and bottom stone rectangles of each pair. The round also ends if `y - r < 0` or `y + r > H - GROUND`. On collision: `playGameOver()`, `stopMusic()`, trigger shake, update `best = max(best, score)`, and switch to GameOver.
- **Round flow**: the Start screen waits for input. GameOver shows the final score and the session best. Space/click then calls `reset()` and starts a new round with music.
- **Music**: a looping square-wave arpeggio (`AUDIO.MUSIC`: notes, step length, wave type, gain) scheduled with `setInterval` against `AudioContext.currentTime`. It runs only in the Playing state.
- **Score sound**: a short two-note square-wave blip (`AUDIO.SCORE`: notes, note length, wave type, gain).
- **Parallax clouds**: one layer per entry in `CLOUD_LAYERS` (speed, alpha, count) of semi-transparent rectangles in a pixel style.
- **Moon and colors**: moon position, radius, and all fill colors come from `MOON` and `COLORS`.
- **Screen shake**: for `SHAKE_TIME` seconds after a collision, the whole scene is translated by a random offset scaled by the remaining time. The GameOver text is drawn without the shake offset.
- **Particle trail**: each frame while Playing, emit one or two small translucent squares behind the ghost. Each has a lifetime that fades and shrinks it. The particle count is capped.

## Data Models

### CONFIG

`CONFIG` is the single source of truth for every constant and tuning value. It is declared first in `app/game.js` and deep-frozen with `Object.freeze`. All modules read from it, and no magic numbers appear elsewhere. Units: px, px/s, px/s², seconds. Colors, moon, and audio parameters are initial values to tune.

```js
const CONFIG = deepFreeze({
  // Canvas
  W: 480, H: 640, GROUND: 48, MAX_DT: 0.05,

  // Ghost and physics
  GHOST_X: 120, GHOST_SIZE: 40,
  HIT_RADIUS: 14,                 // circle hitbox, smaller than the sprite
  GRAVITY: 1500, JUMP_VELOCITY: -460, TERMINAL: 640,

  // Performance
  TARGET_FPS: 60,                 // frame budget = 1000 / TARGET_FPS ms
  PAIR_POOL_SIZE: 4,              // >= ceil((W + STONE_WIDTH) / SPAWN_DISTANCE) + 1
  POPUP_POOL_SIZE: 4,             // pooled "+1" indicators

  // Tombstones
  SPEED: 160, STONE_WIDTH: 64, GAP: 170,
  GAP_MARGIN: 70,                 // min gap-edge distance from ceiling and ground
  SPAWN_DISTANCE: 240,            // px between pair x positions

  // Scoring
  SCORE_PER_PAIR: 1,

  // Background
  MOON: { X: 360, Y: 110, R: 36 },
  STAR_COUNT: 40,
  CLOUD_LAYERS: [                 // speed px/s, alpha, count
    { SPEED: 12, ALPHA: 0.15, COUNT: 4 },
    { SPEED: 25, ALPHA: 0.25, COUNT: 4 },
    { SPEED: 45, ALPHA: 0.35, COUNT: 3 },
  ],

  // Feedback
  SHAKE_TIME: 0.35, SHAKE_MAG: 10,        // mag decays to 0
  PARTICLE_LIFE: 0.5, PARTICLE_RATE: 60, PARTICLE_MAX: 60 /* ring buffer size */, PARTICLE_SIZE: 6,
  POPUP_LIFE: 0.7, POPUP_RISE: 40,        // "+1" indicator

  // Colors
  COLORS: {
    SKY_TOP: '#0b1026', SKY_BOTTOM: '#2a2f6b', MOON: '#f4f1de', STAR: '#ffffff',
    CLOUD: '#ffffff', STONE: '#6b7280', STONE_DARK: '#4b5563', GROUND: '#1f2937',
    TEXT: '#ffffff', POPUP: '#ffd166', PARTICLE: '#cbd5ff',
  },
  FONT: '16px monospace',

  // Audio
  AUDIO: {
    JUMP_SRC: 'assets/jump.wav', GAME_OVER_SRC: 'assets/game_over.wav',   // relative paths
    SFX_GAIN: 0.2, MUSIC_GAIN: 0.05,
    SCORE: { NOTES: [660, 880], NOTE_LEN: 0.075, WAVE: 'square' },        // Hz, s
    MUSIC: { NOTES: [220, 277, 330, 277, 247, 311, 370, 311], STEP: 0.2, WAVE: 'square' },
  },

  GHOST_SRC: 'assets/ghosty.png',
});
```

### Runtime state

```js
state = {
  mode: 'start' | 'playing' | 'gameover',
  score, best,                          // best = session high score
  ghost: { y, vy },
  pairs: [{ active, x, gapY, passed }],   // fixed length PAIR_POOL_SIZE
  particles: [{ x, y, age }],             // fixed length PARTICLE_MAX, ring buffer
  particleHead, particleCount,
  popups: [{ active, x, y, age }],        // fixed length POPUP_POOL_SIZE
  shakeLeft
}
```

All three arrays are allocated once at startup and never grow or shrink.

With the initial `CONFIG` values, one flap rises about `v²/(2g)` = 70 px, so the 170 px gap leaves comfortable tolerance. The time between pairs is `240 / 160` = 1.5 s.

## Performance and Optimization

The goal is a steady 60 FPS (about 16.7 ms per frame) on a typical desktop browser, with no garbage-collection pauses during play. The frame budget is `1000 / CONFIG.TARGET_FPS`.

**Frame loop**
- One `requestAnimationFrame` callback drives update and draw. The existing `dt` update is kept, so a slower or faster display changes smoothness but not game speed.
- The loop reuses the same `state` object and does not create closures, arrays, or objects per frame.

**Sprite batching and draw cost**
- `Renderer` builds offscreen canvases once at load: the static background (sky gradient, stars, moon) and one tombstone sprite for each of the top and bottom orientations. Each frame draws the background with one `drawImage`, and each stone with one `drawImage`. No gradient is created per frame.
- Clouds are drawn per layer. Each layer sets `globalAlpha` and `fillStyle` once, then draws all of its rectangles. Particles are drawn in one batch with a single `fillStyle`, and their fade is stepped into a few alpha buckets instead of per-particle alpha changes. Canvas state changes are kept to a minimum.
- All draw coordinates are rounded to integers (`x | 0`) to avoid sub-pixel resampling and keep the pixel-art edges sharp.
- The canvas context is created with `{ alpha: false }`, and `imageSmoothingEnabled` is set to `false` once at startup.

**Memory management and pooling**
- `Tombstones` keeps `PAIR_POOL_SIZE` pair objects. Spawning activates an inactive slot. A pair that scrolls off the left edge is deactivated and reused. The pool size covers the pairs that can be on screen at once (`W + STONE_WIDTH` over `SPAWN_DISTANCE`, plus one spare).
- `Effects` keeps particles in a ring buffer of `PARTICLE_MAX` entries. Emitting overwrites the oldest slot, so the count is capped and no particle is allocated or freed. The "+1" indicators use a small pool of `POPUP_POOL_SIZE` entries in the same way.
- `reset()` for a new round deactivates the pooled entries and does not rebuild them.
- Strings for the score text are only rebuilt when the score changes.

## Error Handling

Asset and audio failure handling is out of scope for this prototype. Only these safeguards apply:
- `dt` is clamped to `CONFIG.MAX_DT` so a background tab does not teleport the ghost.
- Space calls `preventDefault` so the page does not scroll.
- Audio is created lazily on the first gesture to satisfy autoplay rules.

## Testing Strategy

Property-based testing does not apply. The game is mostly rendering, input handling, and audio side effects, with few pure functions, so a Correctness Properties section is omitted. Tests are optional in this workshop and `tests/` does not exist yet, so no tests are planned.

Manual smoke check, run at `http://<host>/app/` on port 8081:
- The start screen appears and waits for input.
- Space and click flap the ghost with a jump sound.
- Score increments once per pair, with a score sound and a "+1" indicator.
- Colliding with a stone, the ceiling, or the ground plays the game-over sound, shakes the screen, and shows the final and best score.
- Space/click on the game-over screen starts a new round.
- Music loops during play and the particle trail and parallax clouds are visible.
- Performance: the browser's performance panel shows about 60 FPS during play, and the memory timeline shows no growing heap or frequent garbage collection over a few minutes of play.
