// Every tuning number of Emberreach in one place: the world's size, the player's body and speed,
// how far heat carries through a build, how fast the Gloam climbs, and the caps the game is played
// to. Blocks themselves live in blocks.js; lengths are in blocks, time in seconds.

/** The fixed simulation step, in seconds. */
export const STEP = 1 / 60;
/** The drawing surface, in pixels; the canvas is scaled to the window. */
export const VIEW = { width: 1280, height: 720 };

/** The voxel world: size x size columns, height blocks tall, meshed in CHUNK squares. */
export const WORLD = { size: 96, height: 64 };
export const CHUNK = 16;

/** The walker: a 0.6 x 1.8 block body with its eye 1.62 up, and how far it can reach. */
export const PLAYER = {
  width: 0.6,
  height: 1.8,
  eye: 1.62,
  speed: 5.1,
  sprint: 7.3,
  jump: 8.6,
  gravity: 26,
  reach: 6.5,
};

/**
 * Warmth, the game's one bent rule: a block you place only holds while a face-to-face path of
 * placed blocks reaches a hearth within `reach` steps. A block outside that chain cools, dims, and
 * after `cool` seconds shatters. Hearthstones themselves never cool.
 */
export const WARM = {
  reach: 12,
  cool: 2.6,
};

/** The Gloam: a rising dark tide. It climbs by `rise` blocks a second, faster as the run goes on. */
export const TIDE = {
  start: 7,
  rise: 0.135,
  accelerate: 0.00035,
  /** How far one lit signal drives it back, and the lowest it can be pushed. */
  beaconDrop: 5.5,
  lowest: 4,
  /** It kills at this many blocks above the walker's feet. */
  killGap: 1.1,
};

/** How many signal spires a run must light to win, and how many hearthstones it starts with. */
export const SIGNALS = 3;
export const START_HEARTHS = 5;

/** Heat checks the world in this many seconds' ticks; a cold block's dimming starts at once. */
export const DECAY_TICK = 0.25;

export const BEST_KEY = 'emberreach-best';
