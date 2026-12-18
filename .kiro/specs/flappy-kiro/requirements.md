# Requirements Document

## Introduction

Flappy Kiro is a retro, browser-based endless scroller. The player guides a ghost through gaps between tombstones. Entry point is `app/index.html`; assets are in `app/assets/`.

## Glossary

- **Game**: The Flappy Kiro browser application.
- **Ghost**: The player character, drawn with `ghosty.png`.
- **Tombstone**: An obstacle with a gap the Ghost must pass through.
- **Tombstone_Pair**: One top Tombstone and one bottom Tombstone with a gap between them.
- **Score**: The count of Tombstone_Pairs the Ghost has passed.
- **Cloud**: A semi-transparent background element that scrolls at a speed set by its layer.

## Requirements

### Requirement 1: Ghost Control and Physics

**User Story:** As a player, I want the ghost to move with smooth, weighty physics, so that one-button control feels natural.

#### Acceptance Criteria

1. WHEN the player presses the space key or clicks the mouse, THE Game SHALL set the Ghost to a fixed upward velocity and play `jump.wav`.
2. WHILE a round is in progress, THE Game SHALL apply a constant downward gravity acceleration to the Ghost.
3. WHILE a round is in progress, THE Game SHALL cap the Ghost's rising speed and falling speed at a terminal velocity.
4. WHILE a round is in progress, THE Game SHALL carry the Ghost's velocity over between frames and update its position using the elapsed frame time.

### Requirement 2: Tombstones and Scoring

**User Story:** As a player, I want endless tombstones and a score, so that I can try to beat my best.

#### Acceptance Criteria

1. WHILE a round is in progress, THE Game SHALL scroll Tombstones from right to left, generating new Tombstones with gaps at varying heights.
2. WHEN the Ghost passes a Tombstone_Pair, THE Game SHALL increase the Score by one, regardless of the two Tombstones in that pair.
3. WHILE a round is in progress, THE Game SHALL display the Score on screen.

### Requirement 3: Round Flow

**User Story:** As a player, I want to lose on collision and restart quickly, so that the game is a challenge I can replay.

#### Acceptance Criteria

1. WHEN the page loads, THE Game SHALL display a start screen that waits for player input.
2. IF the Ghost touches a Tombstone or the top or bottom edge of the screen, THEN THE Game SHALL end the round and play `game_over.wav`.
3. WHEN a round ends, THE Game SHALL display the final Score and the highest Score of the session.
4. WHEN the player presses the space key or clicks the mouse on the game over screen, THE Game SHALL start a new round.

### Requirement 4: Audio and Visual Feedback

**User Story:** As a player, I want sound and visual feedback for my actions, so that the game feels lively and responsive.

#### Acceptance Criteria

1. WHEN the Score increases, THE Game SHALL play a score sound effect and display a visual score indicator near the Ghost.
2. WHILE a round is in progress, THE Game SHALL play looping background music.
3. WHEN the Ghost collides with a Tombstone or screen edge, THE Game SHALL shake the screen.
4. WHILE a round is in progress, THE Game SHALL emit a particle trail behind the Ghost.

### Requirement 5: Graphic Specification

**User Story:** As a player, I want a retro night-sky scene, so that the game feels atmospheric like a classic.

#### Acceptance Criteria

1. THE Game SHALL render the Ghost using `app/assets/ghosty.png`.
2. THE Game SHALL render Tombstones and the background in a retro pixel-art style.
3. THE Game SHALL render a night sky background with a full moon.
4. WHILE a round is in progress, THE Game SHALL scroll multiple semi-transparent Cloud layers at different speeds to create a parallax effect.
