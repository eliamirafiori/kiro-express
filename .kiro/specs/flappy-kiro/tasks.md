# Implementation Plan: Flappy Kiro

## Overview

Plain HTML and JavaScript, no build step. Code lives in `app/game.js`, loaded by `app/index.html`. Assets use relative paths so the game works under `/app/` on port 8081. Tasks build on each other in order: CONFIG, ghost, tombstones, collision and scoring, state flow, rendering, effects and audio, wiring.

## Tasks

- [x] 1. Scaffold the page and CONFIG
  - [x] 1.1 Create `app/index.html`
    - Add a 480x640 canvas styled with `image-rendering: pixelated`
    - Load `game.js` with a relative path
    - _Requirements: 5.2_

  - [x] 1.2 Create `app/game.js` with CONFIG and the main loop
    - Define the deep-frozen `CONFIG` object first, using the keys from the design
    - Create the context with `{ alpha: false }` and disable image smoothing
    - Add the `requestAnimationFrame` loop with `dt` clamped to `MAX_DT`, and the runtime `state` object with fixed-size pools
    - _Requirements: 1.4, 5.2_

- [x] 2. Implement the ghost and input
  - [x] 2.1 Implement `Ghost` physics
    - Apply gravity, clamp velocity to terminal, update position from `dt`, and implement `flap()`
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [x] 2.2 Implement `Input`
    - Handle Space (with `preventDefault`) and canvas `mousedown`, both calling one `onAction()`
    - _Requirements: 1.1, 3.4_

- [x] 3. Implement the tombstone pool
  - [x] 3.1 Implement `Tombstones` spawning, scrolling and recycling
    - Reuse inactive pair slots, spawn every `SPAWN_DISTANCE`, randomize `gapY` within the margins, deactivate pairs that leave the left edge
    - _Requirements: 2.1_

- [x] 4. Implement collision and scoring
  - [x] 4.1 Implement collision detection
    - Test the ghost circle against each active pair's top and bottom rectangles, and against the ceiling and ground
    - _Requirements: 3.2_

  - [x] 4.2 Implement scoring
    - Add one point per pair when it passes the ghost, guarded by `passed`
    - _Requirements: 2.2_

- [x] 5. Implement the game state flow
  - [x] 5.1 Implement the start, playing and game over states
    - Start waits for input, collision ends the round and updates the session best, input on game over calls `reset()`
    - `reset()` deactivates pooled entries without reallocating
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [x] 6. Implement rendering
  - [x] 6.1 Implement `Renderer` offscreen canvases
    - Pre-render the static background (gradient, stars, full moon) and top and bottom tombstone sprites
    - _Requirements: 5.2, 5.3_

  - [x] 6.2 Implement `Background` cloud layers
    - Draw one batched layer per `CLOUD_LAYERS` entry at different speeds with semi-transparent pixel rectangles
    - _Requirements: 5.4_

  - [x] 6.3 Draw the ghost, tombstones, ground and `UI`
    - Draw `ghosty.png` from `GHOST_SRC`, stones from the sprites, the score during play, and the start and game over screens with final and best score
    - Round draw coordinates to integers
    - _Requirements: 2.3, 3.1, 3.3, 5.1, 5.2_

- [x] 7. Implement effects and audio
  - [x] 7.1 Implement `Effects`
    - Particle ring buffer trail behind the ghost, pooled "+1" indicators near the ghost, and screen shake on collision
    - _Requirements: 4.1, 4.3, 4.4_

  - [x] 7.2 Implement `Sound`
    - Create the `AudioContext` on the first gesture
    - Play `jump.wav` and `game_over.wav` from `assets/`, a synthesized score blip, and a looping synthesized music arpeggio that runs only while playing
    - _Requirements: 1.1, 3.2, 4.1, 4.2_

- [x] 8. Wire everything together
  - [x] 8.1 Connect all components in the game loop and state transitions
    - Hook the sounds, effects and score indicator to flap, score and collision events, and start or stop music on state changes
    - Confirm no orphaned code and that all asset paths are relative
    - _Requirements: 1.1, 2.2, 3.2, 4.1, 4.2, 4.3, 4.4_

- [x] 9. Final checkpoint
  - No tests exist in `tests/`, so mark this done if there is nothing to run. Otherwise ensure all tests pass, ask the user if questions arise.

## Notes

- Test tasks are omitted. `tests/` does not exist and the design plans no automated tests.
- Manual smoke check: serve on port 8081 and open `/app/`.
- Each task references specific requirements for traceability.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["4.1"] },
    { "id": 5, "tasks": ["4.2"] },
    { "id": 6, "tasks": ["5.1"] },
    { "id": 7, "tasks": ["6.1"] },
    { "id": 8, "tasks": ["6.2"] },
    { "id": 9, "tasks": ["6.3"] },
    { "id": 10, "tasks": ["7.1"] },
    { "id": 11, "tasks": ["7.2"] },
    { "id": 12, "tasks": ["8.1"] },
    { "id": 13, "tasks": ["9"] }
  ]
}
```
