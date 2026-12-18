'use strict';

// ---------------------------------------------------------------------------
// CONFIG: single source of truth for every constant (px, px/s, px/s^2, s)
// ---------------------------------------------------------------------------
function deepFreeze(obj) {
  Object.getOwnPropertyNames(obj).forEach((key) => {
    const value = obj[key];
    if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
      deepFreeze(value);
    }
  });
  return Object.freeze(obj);
}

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
  PIXEL: 4,                       // size of one "art pixel" in the pre-rendered sprites
  STONE_VARIANTS: [               // engraved symbol + name per tombstone design
    { SYMBOL: 'cross', NAME: 'KIRO' },
    { SYMBOL: 'skull', NAME: 'CLIPPY' },
    { SYMBOL: 'heart', NAME: 'FLAPPY' },
    { SYMBOL: 'ankh', NAME: 'GHOSTY' },
  ],
  SATANIC_VARIANTS: [             // dark engravings, mixed in as the score climbs
    { SYMBOL: 'pentagram', NAME: 'BAAL' },
    { SYMBOL: 'invcross', NAME: '666' },
    { SYMBOL: 'horns', NAME: 'LILITH' },
    { SYMBOL: 'sigil', NAME: 'MAMMON' },
  ],
  HELL_START: 5, HELL_FULL: 10,  // scores where hell begins opening / is fully open
  SATANIC_CHANCE: { BASE: 0.2, START: 0.35, END: 0.7 },  // chance per new pair: <20, at 20, at 49
  PENTAGRAM_SCORES: 5,            // scores after HELL_FULL until the moon pentagram is complete
  PENTAGRAM_SPEED: 0.5,           // progress per second when easing between scores
  HELL_GLOW_HEIGHT: 260, HELL_GLOW_ALPHA: { START: 0.15, END: 0.3, FULL: 0.6 },
  STONE_ENGRAVE_Y: 40,            // distance from the cap edge to the symbol
  STONE_CAP_HEIGHT: 24,           // rounded cap on the end facing the gap
  CLOUD_LAYERS: [                 // speed px/s, alpha, count
    { SPEED: 12, ALPHA: 0.15, COUNT: 4 },
    { SPEED: 25, ALPHA: 0.25, COUNT: 4 },
    { SPEED: 45, ALPHA: 0.35, COUNT: 3 },
  ],
  CLOUD_Y_MIN: 30, CLOUD_Y_MAX: 300,   // vertical range for cloud tops
  CLOUD_WIDTH: 96,                     // bounding width of one cloud cluster
  CLOUD_RECTS: [                       // pixel-style cluster, relative to the cloud origin
    { x: 24, y: 0, w: 32, h: 8 },
    { x: 56, y: 8, w: 24, h: 8 },
    { x: 8, y: 8, w: 48, h: 8 },
    { x: 0, y: 16, w: 96, h: 8 },
  ],

  // Feedback
  SHAKE_TIME: 0.35, SHAKE_MAG: 10,        // mag decays to 0
  PARTICLE_LIFE: 0.7, PARTICLE_RATE: 14, PARTICLE_MAX: 24 /* ring buffer size */, PARTICLE_SIZE: 4,
  PARTICLE_SPREAD_X: 14,                  // random extra distance behind the ghost
  PARTICLE_ALPHA_BUCKETS: 3,              // particles are drawn in this many alpha groups
  POPUP_LIFE: 0.7, POPUP_RISE: 40,        // "+1" indicator
  POPUP_OFFSET_X: 24, POPUP_OFFSET_Y: -28, POPUP_FONT: 'bold 24px monospace',

  // Colors
  COLORS: {
    SKY_TOP: '#0b1026', SKY_BOTTOM: '#2a2f6b', MOON: '#f4f1de', STAR: '#ffffff',
    CLOUD: '#ffffff', STONE: '#6b7280', STONE_DARK: '#4b5563', ENGRAVE: '#374151', GROUND: '#1f2937',
    MOON_RED: '#d62828', MOON_PENTAGRAM: '#4a0505', ENGRAVE_SATANIC: '#8b1a1a', HELL: '#ff2a0a',
    TEXT: '#ffffff', POPUP: '#ffd166', PARTICLE: '#cbd5ff',
  },
  FONT: '16px monospace',

  // Audio
  AUDIO: {
    JUMP_SRC: 'assets/jump.wav', GAME_OVER_SRC: 'assets/game_over.wav',   // relative paths
    SFX_GAIN: 0.2, MUSIC_GAIN: 0.05,
    SCORE: { NOTES: [660, 880], NOTE_LEN: 0.075, WAVE: 'square' },        // Hz, s
    MUSIC: { NOTES: [220, 277, 330, 277, 247, 311, 370, 311], STEP: 0.2, WAVE: 'square',
      LOOKAHEAD: 0.5, TICK_MS: 100 },   // schedule window (s) and timer period (ms)
  },

  GHOST_SRC: 'assets/ghosty.png',
});

// ---------------------------------------------------------------------------
// Canvas context
// ---------------------------------------------------------------------------
const canvas = document.getElementById('game');
canvas.width = CONFIG.W;
canvas.height = CONFIG.H;
const ctx = canvas.getContext('2d', { alpha: false });
ctx.imageSmoothingEnabled = false;

// ---------------------------------------------------------------------------
// Renderer: offscreen canvases built once at load
//   Renderer.bg          static background (sky, stars, moon), W x H
//   Renderer.stoneBottom stone rising from the ground; cap on its top edge
//   Renderer.stoneTop    stone hanging from the ceiling; cap on its bottom edge
// Stone sprites are (H - GROUND) tall, so they cover any gap position. Draw
// stoneTop at y = gapTop - height and stoneBottom at y = gapBottom.
// ---------------------------------------------------------------------------
const Renderer = {
  bg: null,
  stoneTop: null,
  stoneBottom: null,
  stoneHeight: CONFIG.H - CONFIG.GROUND,
  variantList: CONFIG.STONE_VARIANTS.concat(CONFIG.SATANIC_VARIANTS),  // normal first, satanic after
  bgRed: null,
  hellGlow: null,

  _createCanvas(width, height) {
    const offscreen = document.createElement('canvas');
    offscreen.width = width;
    offscreen.height = height;
    const offCtx = offscreen.getContext('2d');
    offCtx.imageSmoothingEnabled = false;
    return { offscreen, offCtx };
  },

  _buildBackground() {
    const { offscreen, offCtx } = Renderer._createCanvas(CONFIG.W, CONFIG.H);
    const px = CONFIG.PIXEL;

    const sky = offCtx.createLinearGradient(0, 0, 0, CONFIG.H);
    sky.addColorStop(0, CONFIG.COLORS.SKY_TOP);
    sky.addColorStop(1, CONFIG.COLORS.SKY_BOTTOM);
    offCtx.fillStyle = sky;
    offCtx.fillRect(0, 0, CONFIG.W, CONFIG.H);

    // Stars: one art pixel each, snapped to the pixel grid
    offCtx.fillStyle = CONFIG.COLORS.STAR;
    const cols = Math.floor(CONFIG.W / px);
    const rows = Math.floor((CONFIG.H - CONFIG.GROUND) / px);
    for (let i = 0; i < CONFIG.STAR_COUNT; i++) {
      offCtx.fillRect(Math.floor(Math.random() * cols) * px, Math.floor(Math.random() * rows) * px, px, px);
    }

    Renderer._drawMoon(offCtx, CONFIG.COLORS.MOON);
    return offscreen;
  },
  // Full moon: filled disc made of art pixels
  _drawMoon(offCtx, color) {
    const px = CONFIG.PIXEL;
    const m = CONFIG.MOON;
    offCtx.fillStyle = color;
    for (let y = -m.R; y < m.R; y += px) {
      for (let x = -m.R; x < m.R; x += px) {
        const cx = x + px / 2;
        const cy = y + px / 2;
        if (cx * cx + cy * cy <= m.R * m.R) {
          offCtx.fillRect(Math.round((m.X + x) / px) * px, Math.round((m.Y + y) / px) * px, px, px);
        }
      }
    }
  },
  // Same scene with a red moon painted over the normal one
  moonProgress: 0,   // 0..1 pentagram reveal, eased toward the score-based target
  _lastMoonT: 0,
  // Pentagram slides in from the right edge of the red moon to its centre as score goes 50 -> 55
  drawMoonPentagram(context, score, now) {
    const dt = Math.min(0.1, (now - Renderer._lastMoonT) / 1000);
    Renderer._lastMoonT = now;
    const target = Math.max(0, Math.min(1, (score - CONFIG.HELL_FULL) / CONFIG.PENTAGRAM_SCORES));
    if (target === 0) Renderer.moonProgress = 0;
    else Renderer.moonProgress = Math.min(target, Renderer.moonProgress + CONFIG.PENTAGRAM_SPEED * dt);
    const p = Renderer.moonProgress;
    if (p <= 0) return;
    const m = CONFIG.MOON;
    const r = m.R - 5;
    context.save();
    // Clip to the moon disc: the pentagram sits behind the moon's right edge
    // and slides left into the centre, rolling like a wheel as it moves
    context.beginPath();
    context.arc(m.X, m.Y, m.R, 0, Math.PI * 2);
    context.clip();
    const offset = (1 - p) * (m.R + r);
    context.translate(m.X + offset, m.Y);
    context.rotate(offset / r);
    context.strokeStyle = CONFIG.COLORS.MOON_PENTAGRAM;
    context.lineWidth = 4;
    context.lineJoin = 'miter';
    context.beginPath();
    context.arc(0, 0, r, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 4 / 5;   // every second vertex draws the star
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) context.moveTo(x, y); else context.lineTo(x, y);
    }
    context.closePath();
    context.stroke();
    context.restore();
    context.globalAlpha = 1;
  },
  _buildRedBackground() {
    const { offscreen, offCtx } = Renderer._createCanvas(CONFIG.W, CONFIG.H);
    offCtx.drawImage(Renderer.bg, 0, 0);
    Renderer._drawMoon(offCtx, CONFIG.COLORS.MOON_RED);
    return offscreen;
  },
  _buildHellGlow() {
    const h = CONFIG.HELL_GLOW_HEIGHT;
    const { offscreen, offCtx } = Renderer._createCanvas(CONFIG.W, h);
    const g = offCtx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,42,10,0)');
    g.addColorStop(1, CONFIG.COLORS.HELL);
    offCtx.fillStyle = g;
    offCtx.fillRect(0, 0, CONFIG.W, h);
    return offscreen;
  },
  // Bottom stone: cap (rounded, with pixel-stepped corners) at the top edge.
  _buildStone(isFlipped, variant) {
    const w = CONFIG.STONE_WIDTH;
    const h = Renderer.stoneHeight;
    const px = CONFIG.PIXEL;
    const capH = CONFIG.STONE_CAP_HEIGHT;
    const { offscreen, offCtx } = Renderer._createCanvas(w, h);

    if (isFlipped) {
      offCtx.translate(0, h);
      offCtx.scale(1, -1);
    }

    // Body, with a darker edge on the right and an outline on the left
    offCtx.fillStyle = CONFIG.COLORS.STONE;
    offCtx.fillRect(0, 0, w, h);
    offCtx.fillStyle = CONFIG.COLORS.STONE_DARK;
    offCtx.fillRect(w - px * 2, 0, px * 2, h);
    offCtx.fillRect(0, 0, px, h);

    // Rounded top: clear corner pixels in a stepped curve
    const steps = Math.floor(capH / px);
    offCtx.clearRect(0, 0, w, capH);
    for (let row = 0; row < steps; row++) {
      const inset = row < 3 ? (3 - row) * px : 0;   // 3, 2, 1 art pixels, then straight
      const rowY = row * px;
      offCtx.fillStyle = CONFIG.COLORS.STONE;
      offCtx.fillRect(inset, rowY, w - inset * 2, px);
      offCtx.fillStyle = CONFIG.COLORS.STONE_DARK;
      offCtx.fillRect(w - px * 2 - inset, rowY, px * 2, px);   // keep the shaded right edge
      offCtx.fillRect(inset, rowY, px, px);                    // left outline
    }
    // Cap rim: dark line along the end facing the gap
    offCtx.fillStyle = CONFIG.COLORS.STONE_DARK;
    offCtx.fillRect(px * 3, 0, w - px * 6, px);
    // Engraving is drawn upright after the flip, so text is never mirrored
    offCtx.setTransform(1, 0, 0, 1, 0, 0);
    Renderer._engrave(offCtx, isFlipped, variant);
    return offscreen;
  },

  // Symbols as rows of art pixels ('#' = filled)
  SYMBOLS: {
    cross: ['..#..', '..#..', '#####', '..#..', '..#..', '..#..', '..#..'],
    skull: ['.###.', '#####', '#.#.#', '#####', '.###.', '.#.#.'],
    pentagram: ['..#..', '..#..', '#####', '.###.', '.#.#.', '#...#'],
    invcross: ['..#..', '..#..', '..#..', '..#..', '#####', '..#..', '..#..'],
    horns: ['#...#', '##.##', '#####', '.###.', '..#..'],
    sigil: ['.###.', '#.#.#', '.###.', '#.#.#', '..#..'],
    heart: ['.#.#.', '#####', '#####', '.###.', '..#..'],
    ankh: ['.###.', '#...#', '.###.', '..#..', '#####', '..#..', '..#..'],
  },
  _engrave(offCtx, isFlipped, variant) {
    const w = CONFIG.STONE_WIDTH;
    const h = Renderer.stoneHeight;
    const px = CONFIG.PIXEL;
    const v = Renderer.variantList[variant];
    const rows = Renderer.SYMBOLS[v.SYMBOL];
    const symH = rows.length * px;
    const textH = 12;
    const blockH = symH + 8 + textH;
    // Block sits STONE_ENGRAVE_Y from the cap edge, growing away from the gap
    const top = isFlipped ? h - CONFIG.STONE_ENGRAVE_Y - blockH : CONFIG.STONE_ENGRAVE_Y;
    offCtx.fillStyle = variant >= CONFIG.STONE_VARIANTS.length ? CONFIG.COLORS.ENGRAVE_SATANIC : CONFIG.COLORS.ENGRAVE;
    const x0 = Math.round((w - rows[0].length * px) / 2 / px) * px;
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < rows[r].length; c++) {
        if (rows[r][c] === '#') offCtx.fillRect(x0 + c * px, top + r * px, px, px);
      }
    }
    offCtx.font = 'bold 11px monospace';
    offCtx.textAlign = 'center';
    offCtx.textBaseline = 'top';
    offCtx.fillText(v.NAME, w / 2, top + symH + 8);
  },
  init() {
    Renderer.bg = Renderer._buildBackground();
    Renderer.bgRed = Renderer._buildRedBackground();
    Renderer.hellGlow = Renderer._buildHellGlow();
    const n = Renderer.variantList.length;
    Renderer.stoneBottom = [];
    Renderer.stoneTop = [];
    for (let i = 0; i < n; i++) {
      Renderer.stoneBottom.push(Renderer._buildStone(false, i));
      Renderer.stoneTop.push(Renderer._buildStone(true, i));
    }
  },
};

Renderer.init();

// ---------------------------------------------------------------------------
// Background: batched cloud layers drawn over Renderer.bg.
// One layer per CONFIG.CLOUD_LAYERS entry. Cloud positions live in typed
// arrays allocated once at load; update() and draw() allocate nothing.
// The main loop calls update() only while playing.
// ---------------------------------------------------------------------------
const Background = {
  layers: null,

  init() {
    const n = CONFIG.CLOUD_LAYERS.length;
    Background.layers = new Array(n);
    const span = CONFIG.W + CONFIG.CLOUD_WIDTH;     // wrap distance
    for (let i = 0; i < n; i++) {
      const cfg = CONFIG.CLOUD_LAYERS[i];
      const xs = new Float32Array(cfg.COUNT);
      const ys = new Float32Array(cfg.COUNT);
      for (let c = 0; c < cfg.COUNT; c++) {
        xs[c] = (c / cfg.COUNT) * span - CONFIG.CLOUD_WIDTH + Math.random() * (span / cfg.COUNT);
        ys[c] = CONFIG.CLOUD_Y_MIN + Math.random() * (CONFIG.CLOUD_Y_MAX - CONFIG.CLOUD_Y_MIN);
      }
      Background.layers[i] = { speed: cfg.SPEED, alpha: cfg.ALPHA, count: cfg.COUNT, xs, ys };
    }
  },

  update(dt) {
    const span = CONFIG.W + CONFIG.CLOUD_WIDTH;
    const layers = Background.layers;
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      const xs = layer.xs;
      const dx = layer.speed * dt;
      for (let c = 0; c < layer.count; c++) {
        xs[c] -= dx;
        if (xs[c] + CONFIG.CLOUD_WIDTH < 0) xs[c] += span;   // wrap to the right edge
      }
    }
  },

  draw(context) {
    const layers = Background.layers;
    const rects = CONFIG.CLOUD_RECTS;
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      context.globalAlpha = layer.alpha;              // once per layer
      context.fillStyle = CONFIG.COLORS.CLOUD;        // once per layer
      for (let c = 0; c < layer.count; c++) {
        const ox = Math.round(layer.xs[c]);
        const oy = Math.round(layer.ys[c]);
        for (let r = 0; r < rects.length; r++) {
          const rect = rects[r];
          context.fillRect(ox + rect.x, oy + rect.y, rect.w, rect.h);
        }
      }
    }
    context.globalAlpha = 1;
  },
};

Background.init();

// ---------------------------------------------------------------------------
// Runtime state: pools are allocated once and never grow or shrink
// ---------------------------------------------------------------------------
const state = {
  mode: 'start',                  // 'start' | 'playing' | 'gameover'
  score: 0,
  best: 0,                        // session high score
  ghost: { y: CONFIG.H / 2, vy: 0 },
  pairs: Array.from({ length: CONFIG.PAIR_POOL_SIZE }, () => ({
    active: false, x: 0, gapY: 0, passed: false, variant: 0,
  })),
  particles: Array.from({ length: CONFIG.PARTICLE_MAX }, () => ({ x: 0, y: 0, age: 0 })),
  particleHead: 0,
  particleCount: 0,
  popups: Array.from({ length: CONFIG.POPUP_POOL_SIZE }, () => ({
    active: false, x: 0, y: 0, age: 0,
  })),
  shakeLeft: 0,
};

// ---------------------------------------------------------------------------
// Ghost: physics operate on state.ghost ({ y, vy }); velocity carries over
// ---------------------------------------------------------------------------
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

const Ghost = {
  update(dt) {
    const g = state.ghost;
    g.vy = clamp(g.vy + CONFIG.GRAVITY * dt, -CONFIG.TERMINAL, CONFIG.TERMINAL);
    g.y += g.vy * dt;
  },
  flap() {
    state.ghost.vy = CONFIG.JUMP_VELOCITY;
    Sound.playJump();
  },
};

// ---------------------------------------------------------------------------
// Tombstones: fixed pool of pairs in state.pairs; inactive slots are reused
// ---------------------------------------------------------------------------
const Tombstones = {
  // Gap center range, from the design: [GAP_MARGIN + GAP/2, H - GROUND - GAP_MARGIN - GAP/2]
  randomGapY() {
    const min = CONFIG.GAP_MARGIN + CONFIG.GAP / 2;
    const max = CONFIG.H - CONFIG.GROUND - CONFIG.GAP_MARGIN - CONFIG.GAP / 2;
    return min + Math.random() * (max - min);
  },

  // Satanic engravings: occasional early, more after HELL_START, always from HELL_FULL
  pickVariant(score) {
    const c = CONFIG.SATANIC_CHANCE;
    let chance;
    if (score >= CONFIG.HELL_FULL) chance = 1;
    else if (score >= CONFIG.HELL_START) {
      chance = c.START + (c.END - c.START) * (score - CONFIG.HELL_START) / (CONFIG.HELL_FULL - CONFIG.HELL_START);
    } else chance = c.BASE;
    const normal = CONFIG.STONE_VARIANTS.length;
    const dark = CONFIG.SATANIC_VARIANTS.length;
    if (Math.random() < chance) return normal + ((Math.random() * dark) | 0);
    return (Math.random() * normal) | 0;
  },
  // Activate the first inactive slot at the right edge. No allocation.
  spawn() {
    const pairs = state.pairs;
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[i];
      if (!p.active) {
        p.active = true;
        p.x = CONFIG.W;
        p.gapY = Tombstones.randomGapY();
        p.passed = false;
        p.variant = Tombstones.pickVariant(state.score);
        return;
      }
    }
  },

  update(dt) {
    const pairs = state.pairs;
    const dx = CONFIG.SPEED * dt;
    let rightmost = -Infinity;
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[i];
      if (!p.active) continue;
      p.x -= dx;
      if (p.x + CONFIG.STONE_WIDTH < 0) {
        p.active = false;                 // fully off the left edge: back to the pool
      } else if (p.x > rightmost) {
        rightmost = p.x;
      }
    }
    // Spawn when there is no pair, or the newest one has moved SPAWN_DISTANCE left
    if (rightmost <= CONFIG.W - CONFIG.SPAWN_DISTANCE) {
      Tombstones.spawn();
    }
  },
};

// ---------------------------------------------------------------------------
// Collision: ghost circle vs stone rectangles, ceiling and ground. No allocation.
// ---------------------------------------------------------------------------
// True when the circle (cx, cy, r) overlaps the rectangle [left, right] x [top, bottom].
function circleHitsRect(cx, cy, r, left, top, right, bottom) {
  const dx = cx - clamp(cx, left, right);
  const dy = cy - clamp(cy, top, bottom);
  return dx * dx + dy * dy < r * r;
}

const Collision = {
  check() {
    const r = CONFIG.HIT_RADIUS;
    const cx = CONFIG.GHOST_X;
    const cy = state.ghost.y;
    const groundY = CONFIG.H - CONFIG.GROUND;

    if (cy - r < 0 || cy + r > groundY) return true;

    const pairs = state.pairs;
    const halfGap = CONFIG.GAP / 2;
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[i];
      if (!p.active) continue;
      const right = p.x + CONFIG.STONE_WIDTH;
      if (circleHitsRect(cx, cy, r, p.x, 0, right, p.gapY - halfGap)) return true;
      if (circleHitsRect(cx, cy, r, p.x, p.gapY + halfGap, right, groundY)) return true;
    }
    return false;
  },
};

// ---------------------------------------------------------------------------
// Scoring: one point per pair, guarded by pair.passed (spawn() resets it)
// ---------------------------------------------------------------------------
const Scoring = {
  // Returns true when at least one point was scored in this call.
  update() {
    const pairs = state.pairs;
    let scored = false;
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[i];
      if (!p.active || p.passed) continue;
      if (p.x + CONFIG.STONE_WIDTH < CONFIG.GHOST_X) {
        p.passed = true;
        state.score += CONFIG.SCORE_PER_PAIR;
        scored = true;
      }
    }
    return scored;
  },
};

// ---------------------------------------------------------------------------
// Effects: particle trail (ring buffer), pooled "+1" popups, screen shake.
// Everything lives in preallocated state arrays; nothing allocates per frame.
// The main loop calls Effects.update(dt, emitting) every frame.
// ---------------------------------------------------------------------------
const Effects = {
  shakeX: 0,
  shakeY: 0,
  _emitAcc: 0,

  update(dt, emitting) {
    const life = CONFIG.PARTICLE_LIFE;
    const parts = state.particles;
    const max = CONFIG.PARTICLE_MAX;

    // Age and scroll particles with the world
    const dx = CONFIG.SPEED * dt;
    for (let i = 0; i < parts.length; i++) {
      parts[i].age += dt;
      parts[i].x -= dx;
    }
    // Oldest entries expire first: drop them from the tail of the ring
    while (state.particleCount > 0) {
      const oldest = (state.particleHead - state.particleCount + max) % max;
      if (parts[oldest].age < life) break;
      state.particleCount--;
    }

    // Emit at PARTICLE_RATE per second, behind the ghost; overwrite the oldest when full
    if (emitting) {
      Effects._emitAcc += CONFIG.PARTICLE_RATE * dt;
      while (Effects._emitAcc >= 1) {
        Effects._emitAcc -= 1;
        const p = parts[state.particleHead];
        // Sparse pixels: random height across the whole ghost, random distance behind it
        p.x = CONFIG.GHOST_X - CONFIG.GHOST_SIZE / 2 - Math.random() * CONFIG.PARTICLE_SPREAD_X;
        p.y = state.ghost.y + (Math.random() - 0.5) * CONFIG.GHOST_SIZE;
        p.age = 0;
        state.particleHead = (state.particleHead + 1) % max;
        if (state.particleCount < max) state.particleCount++;
      }
    } else {
      Effects._emitAcc = 0;
    }

    // Popups rise and expire
    const pops = state.popups;
    for (let i = 0; i < pops.length; i++) {
      const pop = pops[i];
      if (!pop.active) continue;
      pop.age += dt;
      if (pop.age >= CONFIG.POPUP_LIFE) pop.active = false;
    }

    // Shake: random offset scaled by remaining time (decays to 0)
    if (state.shakeLeft > 0) {
      state.shakeLeft = Math.max(0, state.shakeLeft - dt);
      const mag = CONFIG.SHAKE_MAG * (state.shakeLeft / CONFIG.SHAKE_TIME);
      Effects.shakeX = Math.round((Math.random() * 2 - 1) * mag);
      Effects.shakeY = Math.round((Math.random() * 2 - 1) * mag);
    } else {
      Effects.shakeX = 0;
      Effects.shakeY = 0;
    }
  },

  // Take a free popup slot, or recycle the oldest one when all are in use.
  spawnPopup() {
    const pops = state.popups;
    let slot = pops[0];
    for (let i = 0; i < pops.length; i++) {
      const pop = pops[i];
      if (!pop.active) { slot = pop; break; }
      if (pop.age > slot.age) slot = pop;
    }
    slot.active = true;
    slot.x = CONFIG.GHOST_X + CONFIG.POPUP_OFFSET_X;
    slot.y = state.ghost.y + CONFIG.POPUP_OFFSET_Y;
    slot.age = 0;
  },

  startShake() {
    state.shakeLeft = CONFIG.SHAKE_TIME;
  },

  // Scene shake: wrap scene drawing in beginScene / endScene (UI text stays outside)
  beginScene(context) {
    context.translate(Effects.shakeX, Effects.shakeY);
  },

  endScene(context) {
    context.setTransform(1, 0, 0, 1, 0, 0);
  },

  // One batch: fillStyle set once, alpha stepped into a few buckets, size shrinks with age.
  drawParticles(context) {
    const parts = state.particles;
    const max = CONFIG.PARTICLE_MAX;
    const count = state.particleCount;
    if (count === 0) return;
    const buckets = CONFIG.PARTICLE_ALPHA_BUCKETS;
    const life = CONFIG.PARTICLE_LIFE;
    const start = (state.particleHead - count + max) % max;
    context.fillStyle = CONFIG.COLORS.PARTICLE;
    for (let b = 0; b < buckets; b++) {
      context.globalAlpha = (buckets - b) / buckets;
      for (let k = 0; k < count; k++) {
        const p = parts[(start + k) % max];
        const t = p.age / life;
        if (t >= 1 || Math.min(buckets - 1, (t * buckets) | 0) !== b) continue;
        const size = CONFIG.PARTICLE_SIZE;
        context.fillRect(Math.round(p.x / size) * size, Math.round(p.y / size) * size, size, size);
      }
    }
    context.globalAlpha = 1;
  },

  drawPopups(context) {
    const pops = state.popups;
    context.fillStyle = CONFIG.COLORS.POPUP;
    context.font = CONFIG.POPUP_FONT;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (let i = 0; i < pops.length; i++) {
      const pop = pops[i];
      if (!pop.active) continue;
      const t = pop.age / CONFIG.POPUP_LIFE;
      context.globalAlpha = 1 - t;
      context.fillText('+1', Math.round(pop.x), Math.round(pop.y - CONFIG.POPUP_RISE * t));
    }
    context.globalAlpha = 1;
  },
};

// ---------------------------------------------------------------------------
// Sound: wav effects through HTMLAudioElement, synthesized score blip and music
// loop through Web Audio. The AudioContext is created lazily by unlock(), which
// onAction() invokes on every Space/click.
// ---------------------------------------------------------------------------
const Sound = {
  audioCtx: null,
  jumpAudio: new Audio(CONFIG.AUDIO.JUMP_SRC),
  gameOverAudio: new Audio(CONFIG.AUDIO.GAME_OVER_SRC),
  musicTimer: 0,
  musicBus: null,
  musicRunning: false,
  musicStep: 0,
  musicNextTime: 0,

  // Create or resume the AudioContext. Safe to call on every gesture.
  unlock() {
    if (!Sound.audioCtx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      Sound.audioCtx = new Ctor();
    }
    if (Sound.audioCtx.state === 'suspended') Sound.audioCtx.resume();
  },

  _playClip(audio) {
    audio.volume = CONFIG.AUDIO.SFX_GAIN;
    audio.currentTime = 0;                 // restart on replay
    const result = audio.play();
    if (result && result.catch) result.catch(() => {});
  },

  playJump() {
    Sound._playClip(Sound.jumpAudio);
  },

  playGameOver() {
    Sound._playClip(Sound.gameOverAudio);
  },

  // One short enveloped note at an absolute AudioContext time.
  _note(freq, wave, gain, start, length, dest) {
    const ac = Sound.audioCtx;
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(gain, start);
    amp.gain.linearRampToValueAtTime(0, start + length);
    osc.connect(amp);
    amp.connect(dest || ac.destination);
    osc.start(start);
    osc.stop(start + length);
  },

  // Two-note square blip
  playScore() {
    const ac = Sound.audioCtx;
    if (!ac) return;
    const s = CONFIG.AUDIO.SCORE;
    const t0 = ac.currentTime;
    for (let i = 0; i < s.NOTES.length; i++) {
      Sound._note(s.NOTES[i], s.WAVE, CONFIG.AUDIO.SFX_GAIN, t0 + i * s.NOTE_LEN, s.NOTE_LEN);
    }
  },

  // Schedule every note that starts within the lookahead window.
  _scheduleMusic() {
    const ac = Sound.audioCtx;
    const m = CONFIG.AUDIO.MUSIC;
    while (Sound.musicNextTime < ac.currentTime + m.LOOKAHEAD) {
      const freq = m.NOTES[Sound.musicStep % m.NOTES.length];
      Sound._note(freq, m.WAVE, CONFIG.AUDIO.MUSIC_GAIN, Sound.musicNextTime, m.STEP, Sound.musicBus);
      Sound.musicNextTime += m.STEP;
      Sound.musicStep++;
    }
  },

  startMusic() {
    if (Sound.musicRunning || !Sound.audioCtx) return;
    Sound.musicRunning = true;
    Sound.musicBus = Sound.audioCtx.createGain();
    Sound.musicBus.connect(Sound.audioCtx.destination);
    Sound.musicStep = 0;
    Sound.musicNextTime = Sound.audioCtx.currentTime;
    Sound._scheduleMusic();
    Sound.musicTimer = setInterval(Sound._scheduleMusic, CONFIG.AUDIO.MUSIC.TICK_MS);
  },

  stopMusic() {
    if (!Sound.musicRunning) return;
    Sound.musicRunning = false;
    clearInterval(Sound.musicTimer);
    Sound.musicBus.disconnect();          // silences notes already scheduled
    Sound.musicBus = null;
  },
};

// ---------------------------------------------------------------------------
// Game: state machine 'start' -> 'playing' -> 'gameover' -> 'playing'
// ---------------------------------------------------------------------------
const Game = {
  // Deactivate pooled entries and reset ghost, score and shake. No reallocation.
  reset() {
    state.score = 0;
    state.ghost.y = CONFIG.H / 2;
    state.ghost.vy = 0;
    state.shakeLeft = 0;
    for (let i = 0; i < state.pairs.length; i++) {
      state.pairs[i].active = false;
      state.pairs[i].passed = false;
    }
    for (let i = 0; i < state.popups.length; i++) {
      state.popups[i].active = false;
    }
    state.particleHead = 0;
    state.particleCount = 0;
  },

  startRound() {
    state.mode = 'playing';
    Ghost.flap();                 // first action of a round also flaps
    Sound.startMusic();
  },

  action() {
    if (state.mode === 'start') {
      Game.startRound();
    } else if (state.mode === 'playing') {
      Ghost.flap();
    } else {
      Game.reset();
      Game.startRound();
    }
  },

  endRound() {
    state.mode = 'gameover';
    state.best = Math.max(state.best, state.score);
    Sound.playGameOver();
    Sound.stopMusic();
    Effects.startShake();
  },

  update(dt) {
    if (state.mode !== 'playing') return;
    Ghost.update(dt);
    Tombstones.update(dt);
    if (Scoring.update()) {
      Sound.playScore();
      Effects.spawnPopup();
    }
    if (Collision.check()) Game.endRound();
  },
};

// ---------------------------------------------------------------------------
// Input: Space keydown and canvas mousedown both call onAction().
// Each action unlocks audio (browser autoplay rules), then runs Game.action().
// ---------------------------------------------------------------------------
function onAction() {
  Sound.unlock();
  Game.action();
}

const Input = {
  init() {
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Space') {
        event.preventDefault();   // keep the page from scrolling
        onAction();
      }
    });
    canvas.addEventListener('mousedown', () => {
      onAction();
    });
  },
};

Input.init();

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
let lastTimestampMs = 0;

function update(dt) {
  const playing = state.mode === 'playing';
  if (playing) Background.update(dt);       // clouds scroll only during a round
  Game.update(dt);
  Effects.update(dt, state.mode === 'playing');   // runs in every mode so shake decays
}

// ---------------------------------------------------------------------------
// Ghost sprite and UI drawing
// ---------------------------------------------------------------------------
const ghostImage = new Image();
ghostImage.src = CONFIG.GHOST_SRC;

const UI = {
  scoreText: '0',
  scoreTextFor: 0,
  finalText: '',
  bestText: '',
  textFor: -1,             // score and best the game over strings were built for
  textBestFor: -1,

  drawCentered(context, text, y, font) {
    context.font = font;
    context.fillText(text, CONFIG.W >> 1, y | 0);
  },

  draw(context) {
    const cx = CONFIG.W >> 1;
    context.fillStyle = CONFIG.COLORS.TEXT;
    context.textAlign = 'center';
    context.textBaseline = 'middle';

    if (state.mode === 'playing') {
      if (UI.scoreTextFor !== state.score) {          // rebuild only on change
        UI.scoreTextFor = state.score;
        UI.scoreText = String(state.score);
      }
      UI.drawCentered(context, UI.scoreText, 48, 'bold 40px monospace');
    } else if (state.mode === 'start') {
      UI.drawCentered(context, 'FLAPPY KIRO', 220, 'bold 40px monospace');
      UI.drawCentered(context, 'Press Space or click to start', 280, CONFIG.FONT);
    } else {
      if (UI.textFor !== state.score || UI.textBestFor !== state.best) {
        UI.textFor = state.score;
        UI.textBestFor = state.best;
        UI.finalText = 'Score: ' + state.score;
        UI.bestText = 'Best: ' + state.best;
      }
      UI.drawCentered(context, 'GAME OVER', 200, 'bold 40px monospace');
      UI.drawCentered(context, UI.finalText, 260, '24px monospace');
      UI.drawCentered(context, UI.bestText, 295, '24px monospace');
      UI.drawCentered(context, 'Press Space or click to restart', 350, CONFIG.FONT);
    }
  },
};

function draw(context) {
  Effects.beginScene(context);
  const score = state.score;
  context.drawImage(score >= CONFIG.HELL_FULL ? Renderer.bgRed : Renderer.bg, 0, 0);
  if (score >= CONFIG.HELL_FULL || Renderer.moonProgress > 0) Renderer.drawMoonPentagram(context, score, performance.now());
  else Renderer._lastMoonT = performance.now();
  Background.draw(context);
  // Hell opening: red light rising from the ground
  if (score >= CONFIG.HELL_START) {
    const a = CONFIG.HELL_GLOW_ALPHA;
    context.globalAlpha = score >= CONFIG.HELL_FULL ? a.FULL
      : a.START + (a.END - a.START) * (score - CONFIG.HELL_START) / (CONFIG.HELL_FULL - CONFIG.HELL_START);
    context.drawImage(Renderer.hellGlow, 0, CONFIG.H - CONFIG.GROUND - CONFIG.HELL_GLOW_HEIGHT);
    context.globalAlpha = 1;
  }

  // Tombstones
  const pairs = state.pairs;
  const halfGap = CONFIG.GAP / 2;
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!p.active) continue;
    const x = Math.round(p.x);
    context.drawImage(Renderer.stoneTop[p.variant], x, Math.round(p.gapY - halfGap - Renderer.stoneHeight));
    context.drawImage(Renderer.stoneBottom[p.variant], x, Math.round(p.gapY + halfGap));
  }

  Effects.drawParticles(context);

  // Ghost, centered on GHOST_X / ghost.y
  const size = CONFIG.GHOST_SIZE;
  context.drawImage(
    ghostImage,
    Math.round(CONFIG.GHOST_X - size / 2),
    Math.round(state.ghost.y - size / 2),
    size,
    size
  );

  // Ground drawn after stones so it covers any overshoot
  context.fillStyle = CONFIG.COLORS.GROUND;
  context.fillRect(0, CONFIG.H - CONFIG.GROUND, CONFIG.W, CONFIG.GROUND);

  Effects.drawPopups(context);
  Effects.endScene(context);

  UI.draw(context);   // drawn without the shake offset
}

function frame(timestampMs) {
  const dt = Math.min((timestampMs - lastTimestampMs) / 1000, CONFIG.MAX_DT);
  lastTimestampMs = timestampMs;
  update(dt);
  draw(ctx);
  requestAnimationFrame(frame);
}

function startLoop(timestampMs) {
  lastTimestampMs = timestampMs;
  requestAnimationFrame(frame);
}

requestAnimationFrame(startLoop);
