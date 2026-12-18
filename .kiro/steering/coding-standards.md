---
inclusion: auto
name: coding-standards
description: JavaScript game coding standards for Flappy Kiro. Covers game loop patterns, naming conventions for classes and constants, and performance rules. Use when writing or reviewing code in app/.
---

# Coding Standards

Applies to all code in `app/` (plain JavaScript, HTML5 canvas, no build step).

## JavaScript game patterns

- Use `const` by default and `let` only when a value is reassigned. Never use `var`.
- Put every constant and tunable value in the single frozen `CONFIG` object at the top of `game.js`. Do not write magic numbers elsewhere.
- Run one loop with `requestAnimationFrame`. Compute `dt` in seconds from the frame timestamp and clamp it to `CONFIG.MAX_DT`.
- Keep `update(dt)` and `draw(ctx)` separate. `update` changes state and never draws. `draw` reads state and never changes it.
- Scale all movement by `dt` so behavior is the same at any frame rate.
- Model the game as a small state machine (`start`, `playing`, `gameOver`). Handle input per state in one place.
- Reset state by reusing existing objects (`reset()` methods). Do not recreate the game or its pools on restart.
- Browsers block audio before a user gesture. Create or resume the `AudioContext` on the first Space or click.
- Use relative asset paths (`assets/ghosty.png`) so the game works under `/app/`.
- Keep all code in `game.js` unless a file grows hard to read. Use plain objects or classes, not a framework.

## Naming conventions

| Item | Convention | Example |
|---|---|---|
| Classes | `PascalCase`, singular noun | `Ghost`, `TombstonePair`, `ParticlePool` |
| Methods and functions | `camelCase`, start with a verb | `flap()`, `update(dt)`, `spawnPair()` |
| Variables and properties | `camelCase` | `scoreHigh`, `particleHead` |
| Constants and `CONFIG` keys | `UPPER_SNAKE_CASE` | `GRAVITY`, `TARGET_FPS` |
| Booleans | prefix `is`, `has`, `can` | `isActive`, `hasScored` |
| Private members | prefix `_` | `_audioCtx` |
| Files and assets | `lowercase_snake_case` | `game_over.wav` |

- Name classes after what they are, and methods after what they do. Avoid abbreviations except `dt`, `ctx` and `fps`.
- Include the unit in a name when it is not obvious (`jumpVelocityPxPerSec`, `shakeDurationSec`). Use seconds and pixels throughout.
- Each class has one responsibility. Match the component names in the design (`Ghost`, `Tombstones`, `Background`, `Effects`, `Renderer`, `Sound`, `UI`).

## Performance guidelines

- Target 60 FPS. A frame should do its work in well under 16 ms.
- Do not allocate objects, arrays, closures or strings inside `update` or `draw`. Allocate once at startup.
- Use fixed-size pools for obstacles and popups, and a ring buffer for particles. Recycle items instead of creating and discarding them.
- Pre-render static content (sky gradient, stars, moon, tombstone sprite) to offscreen canvases at load. Draw them with `drawImage` each frame.
- Never create gradients or measure text every frame.
- Batch draw calls. Group by style or alpha so `fillStyle`, `globalAlpha` and similar state change as few times as possible per frame.
- Draw at integer pixel coordinates (`Math.round`) and set `imageSmoothingEnabled = false` for crisp pixel art.
- Create the canvas context with `{ alpha: false }`.
- Skip work for objects that are off-screen or inactive.
- Load images and audio once at startup and reuse them. Do not construct `Image` or `Audio` objects during play.
- Check performance with the browser profiler. Look for dropped frames and a growing heap before and after changes.
