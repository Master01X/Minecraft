// The four screenshot scenes behind ?shot=title|signal|warmth|gloam. Each one starts a fresh reach
// from the seed and plays the real rules forward — placing ember blocks and hearthstones through the
// same placeAt the walker uses, lighting a signal the same way a player would — then sets the camera,
// the tide and the mode. The same seed always gives the same frame.
import { BASALT_BRICK, EMBER, HEARTH, HOTBAR, LUMEN } from './blocks.js';
import { MODE_LOST, MODE_PLAY, MODE_TITLE } from './game.js';

const slotOf = (id) => HOTBAR.indexOf(id);

function put(game, x, y, z, block) {
  game.run.slot = slotOf(block);
  return game.placeAt(Math.round(x), Math.round(y), Math.round(z));
}

function note(game, text) {
  game.run.toast = text;
  game.run.toastLeft = 4;
}

/** Stand the camera with `feetY` underfoot and aim the head at a point. */
function standAndLook(game, feetX, feetY, feetZ, atX, atY, atZ, yawOffset = 0) {
  const eyeY = feetY + 1.62;
  const dx = atX - feetX;
  const dy = atY - eyeY;
  const dz = atZ - feetZ;
  game.teleport(feetX, feetY, feetZ, Math.atan2(dx, -dz) + yawOffset, Math.atan2(dy, Math.hypot(dx, dz)));
}

/** Light a signal by setting a hearthstone against its iron, trying each face of the column. */
function lightSignal(game, index) {
  const signal = game.world.beacons[index];
  const candidates = [
    [signal.x - 1, signal.y + 1, signal.z],
    [signal.x + 1, signal.y + 1, signal.z],
    [signal.x, signal.y + 1, signal.z - 1],
    [signal.x, signal.y + 1, signal.z + 1],
    [signal.x - 1, signal.y, signal.z],
    [signal.x, signal.y, signal.z - 1],
  ];
  for (const [x, y, z] of candidates) {
    if (put(game, x, y, z, HEARTH)) break;
  }
  game.refreshTarget();
}

/**
 * Dress the first signal's court the way a walker would: ember paving on the levelled stone, two
 * brick lamp posts, a short warm apron, and a hearth set against the iron to light it.
 */
function dressCourt(game, apron = true) {
  const { world } = game;
  const signal = world.beacons[0];
  const padY = signal.y;
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dz === 0) continue;
      put(game, signal.x + dx, padY, signal.z + dz, EMBER);
    }
  }
  if (apron) {
    for (let i = 1; i <= 5; i += 1) {
      put(game, signal.x - 1, padY, signal.z + 1 + i, EMBER);
      if (i % 3 === 0) put(game, signal.x - 2, padY, signal.z + 1 + i, EMBER);
    }
  }
  for (const [dx, dz] of [[-1, -1], [1, 1]]) {
    put(game, signal.x + dx, padY, signal.z + dz, BASALT_BRICK);
    put(game, signal.x + dx, padY + 1, signal.z + dz, LUMEN);
  }
  lightSignal(game, 0);
  return signal;
}

function stageTitle(game, seed) {
  game.resetToTitle(seed);
  const { world } = game;
  const signal = dressCourt(game, false);
  game.run.time = 96;
  game.run.tide = 12.4;
  game.run.lit = 1;
  // Stand low on the approach, the lit signal framed to the right of the title card.
  const feetX = signal.x - 6;
  const feetZ = signal.z + 7;
  standAndLook(game, feetX, signal.y - 2, feetZ, signal.x, signal.top, signal.z, -0.14);
  game.run.mode = MODE_TITLE;
}

function stageSignal(game, seed) {
  game.resetToTitle(seed);
  game.start();
  const { world } = game;
  const signal = dressCourt(game);
  game.run.lit = 1;
  game.run.time = 86;
  game.run.tide = 17.2;
  // A wide look across the reach: the lit signal on its court, the Gloam sea all around, the HUD live.
  standAndLook(game, signal.x - 11, signal.y + 2.5, signal.z + 16, signal.x, signal.top - 1.5, signal.z, -0.18);
  note(game, 'Signal 1 of 3 lit — the Gloam falls back');
}

function stageWarmth(game, seed) {
  game.resetToTitle(seed);
  game.start();
  const { world } = game;
  const spawn = world.spawn;
  const x = Math.round(spawn.x);
  const z = Math.round(spawn.z);
  const y = world.surfaceY(x, z) + 1;
  // A warm table between two hearths, and a spur built out of any hearth's reach: it frosts over.
  put(game, x - 5, y, z + 1, HEARTH);
  put(game, x + 5, y, z + 1, HEARTH);
  for (let i = -4; i <= 4; i += 1) {
    for (let k = 0; k <= 2; k += 1) put(game, x + i, y, z + k, EMBER);
  }
  put(game, x - 2, y + 1, z + 1, EMBER);
  put(game, x + 2, y + 1, z + 1, EMBER);
  for (let i = 0; i < 3; i += 1) {
    for (let k = 0; k < 2; k += 1) {
      put(game, x + 11 + i, y, z + k, EMBER);
      put(game, x + 11 + i, y + 1, z + k, EMBER);
    }
  }
  put(game, x + 13, y + 2, z, LUMEN);
  game.run.time = 63;
  game.run.tide = 15.8;
  // Stand on the warm table itself, so the glow runs away toward the frosted spur.
  standAndLook(game, x - 3.2, y + 1, z + 2.2, x + 11, y + 1.4, z + 0.4, -0.05);
  note(game, 'Cold: no hearth reaches this block — it will shatter');
}

function stageGloam(game, seed) {
  game.resetToTitle(seed);
  game.start();
  const { world } = game;
  const signal = dressCourt(game);
  game.run.lit = 1;
  game.run.time = 112;
  // The sea has climbed the court: the signal's lower iron is drowned, its crown still burning.
  game.run.tide = signal.y - 1.2;
  standAndLook(game, signal.x - 9, signal.y + 3.4, signal.z + 14, signal.x, signal.top, signal.z, -0.2);
  game.run.mode = MODE_LOST;
  game.run.ending = 'The Gloam took you';
}

/** Stage the named scene on `game`; unknown names fall back to the title. */
export function stageShot(name, game, seed) {
  if (name === 'signal') stageSignal(game, seed);
  else if (name === 'warmth') stageWarmth(game, seed);
  else if (name === 'gloam') stageGloam(game, seed);
  else stageTitle(game, seed);
  if (game.run.mode === MODE_PLAY) game.refreshTarget();
}
