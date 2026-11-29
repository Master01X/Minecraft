// The run itself: the world, the walker, the warmth of every block you place, the Gloam climbing
// below, and the three signal spires. It owns every rule the title card promises — place, dig,
// light, cool, shatter, rise, drown — and holds no drawing or DOM code.
import {
  AIR,
  ASH,
  BASALT,
  BASALT_BRICK,
  BEACON,
  BEACON_LIT,
  BLOCKS,
  CINDER,
  EMBER,
  HEARTH,
  HOTBAR,
  LUMEN,
  isPlacedKind,
  isSignalIron,
} from './blocks.js';
import { DECAY_TICK, SIGNALS, START_HEARTHS, TIDE } from './config.js';
import { createParticles } from './particles.js';
import { createPlayer } from './player.js';
import { createWarmth } from './warmth.js';
import { createWorld } from './world.js';

export const MODE_TITLE = 'title';
export const MODE_PLAY = 'play';
export const MODE_PAUSED = 'paused';
export const MODE_WON = 'won';
export const MODE_LOST = 'lost';

const DUST = {
  [BASALT]: [0.33, 0.36, 0.46],
  [ASH]: [0.46, 0.4, 0.53],
  [CINDER]: [1, 0.66, 0.26],
  [EMBER]: [0.78, 0.38, 0.24],
  [BASALT_BRICK]: [0.34, 0.37, 0.48],
  [LUMEN]: [0.62, 0.92, 0.9],
  [HEARTH]: [1, 0.62, 0.2],
  [BEACON]: [0.85, 0.72, 0.42],
};

const DIG_EVERY = 0.19;
const PLACE_EVERY = 0.16;
const TOAST_SECONDS = 3.4;

/** A fresh game. `seed` fixes the reach; without one the title screen gets a random coast. */
export function createGame({ seed = 1, audio = null } = {}) {
  const particles = createParticles();
  const dirty = new Set();
  const run = {
    mode: MODE_TITLE,
    seed,
    time: 0,
    tide: TIDE.start,
    slot: 0,
    hearths: START_HEARTHS,
    lit: 0,
    dug: 0,
    placed: 0,
    toast: '',
    toastLeft: 0,
    objective: 'Mine glowing cinder for a hearthstone',
    ending: '',
    crumbled: 0,
  };

  let world = null;
  let warmth = null;
  let mover = null;
  let digCooldown = 0;
  let placeCooldown = 0;
  let decayClock = 0;
  let warnClock = 0;
  let sparkClock = 0;
  let crumbleNoteClock = 0;
  let stride = 0;
  let target = null;

  function setToast(text) {
    run.toast = text;
    run.toastLeft = TOAST_SECONDS;
  }

  function regenerate(nextSeed) {
    run.seed = nextSeed;
    world = createWorld(nextSeed);
    warmth = createWarmth(world);
    mover = createPlayer(world);
    particles.clear();
    dirty.clear();
    run.time = 0;
    run.tide = TIDE.start;
    run.slot = 0;
    run.hearths = START_HEARTHS;
    run.lit = 0;
    run.dug = 0;
    run.placed = 0;
    run.toast = '';
    run.toastLeft = 0;
    run.objective = 'Mine glowing cinder for a hearthstone';
    run.ending = '';
    run.crumbled = 0;
    digCooldown = 0;
    placeCooldown = 0;
    decayClock = 0;
    warnClock = 0;
    stride = 0;
    target = null;
  }

  function markDirty(x, z) {
    dirty.add(warmth.chunkKeyOf(x, z));
  }

  function blockColor(id) {
    return DUST[id] ?? [0.6, 0.5, 0.6];
  }

  /** Put a block down, from the walker's hand or from a staged scene, with all placement rules. */
  function setBlock(x, y, z, id) {
    world.set(x, y, z, id);
    if (isPlacedKind(id)) warmth.remember(x, y, z, id);
    markDirty(x, z);
    for (const key of warmth.recompute()) dirty.add(key);
  }

  function clearBlock(x, y, z) {
    const id = world.get(x, y, z);
    world.set(x, y, z, AIR);
    warmth.forget(x, y, z);
    markDirty(x, z);
    for (const key of warmth.recompute()) dirty.add(key);
    return id;
  }

  /** Light a signal if a hearthstone touches any block of its iron column. */
  function checkSignals(x, y, z) {
    if (world.get(x, y, z) !== HEARTH) return;
    for (const signal of world.beacons) {
      if (signal.lit) continue;
      let touching = false;
      for (let sy = signal.y; sy <= signal.top; sy += 1) {
        if (Math.abs(x - signal.x) + Math.abs(z - signal.z) + Math.abs(y - sy) === 1) touching = true;
      }
      if (!touching) continue;
      signal.lit = true;
      run.lit += 1;
      world.set(signal.x, signal.top, signal.z, BEACON_LIT);
      markDirty(signal.x, signal.z);
      run.tide = Math.max(TIDE.lowest, run.tide - TIDE.beaconDrop);
      particles.burst(signal.x + 0.5, signal.top + 0.8, signal.z + 0.5, [1, 0.85, 0.45], 34, 5, 3.4, 1.6);
      particles.burst(signal.x + 0.5, signal.y + 0.5, signal.z + 0.5, [1, 0.5, 0.16], 26, 4, 2.4, 1.4);
      if (run.lit >= SIGNALS) {
        run.objective = 'The reach is lit';
        setToast('Every signal burns. The reach is lit.');
        run.mode = MODE_WON;
        run.ending = 'The reach is lit';
        // The win fanfare already climbs through the signal's arpeggio; do not stack both.
        if (audio) audio.win();
      } else {
        run.objective = run.lit === 1
          ? 'Climb to the north-east spire and light signal 2'
          : 'Cross to the south-west islet and light signal 3';
        if (audio) audio.signal();
        setToast(`Signal ${run.lit} of ${SIGNALS} lit — the Gloam falls back`);
      }
    }
  }

  function placeAt(x, y, z) {
    const id = HOTBAR[run.slot];
    if (id === HEARTH && run.hearths <= 0) {
      setToast('No hearthstones left — mine a cinder vein');
      if (audio) audio.denied();
      return false;
    }
    if (BLOCKS[world.get(x, y, z)].solid) return false;
    // Never seal the walker inside a block.
    const insideX = x + 1 > mover.player.x - 0.3 && x < mover.player.x + 0.3;
    const insideZ = z + 1 > mover.player.z - 0.3 && z < mover.player.z + 0.3;
    const insideY = y + 1 > mover.player.y && y < mover.player.y + 1.8;
    if (insideX && insideZ && insideY) {
      setToast('You are standing there');
      return false;
    }
    setBlock(x, y, z, id);
    run.placed += 1;
    if (id === HEARTH) {
      run.hearths -= 1;
      if (run.lit < SIGNALS) run.objective = 'Touch the hearthstone to the signal iron';
      if (audio) audio.hearth();
    } else if (audio) {
      audio.place();
    }
    particles.burst(x + 0.5, y + 0.5, z + 0.5, blockColor(id), 8, 2.2, 0.8, 0.5);
    if (id === HEARTH) {
      if (run.lit < SIGNALS) setToast('Hearthstone set — warmth follows your build');
    } else if (warmth.warmAt(x, y, z) === 0) {
      setToast('Cold: no hearth reaches this block — it will shatter');
    }
    checkSignals(x, y, z);
    return true;
  }

  function digAt(x, y, z) {
    const id = world.get(x, y, z);
    if (id === AIR) return false;
    if (isSignalIron(id)) {
      setToast('The signal iron will not yield');
      if (audio) audio.denied();
      return false;
    }
    if (id === CINDER) {
      run.hearths += 1;
      run.objective = 'Place a hearthstone beside the near signal';
      setToast(`Cinder split — hearthstone ${run.hearths}`);
    } else if (id === HEARTH && warmth.isPlaced(x, y, z)) {
      run.hearths += 1;
      setToast('Hearthstone lifted');
    }
    clearBlock(x, y, z);
    run.dug += 1;
    particles.burst(x + 0.5, y + 0.5, z + 0.5, blockColor(id), 12, 3.2, 1.1, 0.7);
    if (audio) audio.dig(id === EMBER || id === CINDER ? 'ember' : 'stone');
    return true;
  }

  /** Aim from the eyes along the current yaw and pitch; refresh the highlighted block. */
  function refreshTarget() {
    if (!mover) return;
    const cosPitch = Math.cos(mover.player.pitch);
    const direction = [
      Math.sin(mover.player.yaw) * cosPitch,
      Math.sin(mover.player.pitch),
      -Math.cos(mover.player.yaw) * cosPitch,
    ];
    target = mover.target(direction);
  }

  function lose(reason) {
    if (run.mode !== MODE_PLAY) return;
    run.mode = MODE_LOST;
    run.ending = reason;
    if (audio) audio.hurt();
    particles.burst(mover.player.x, mover.player.y + 1, mover.player.z, [0.35, 0.2, 0.45], 30, 4, 1.6, 1.2);
  }

  function look(dx, dy) {
    const sensitivity = 0.0022;
    mover.player.yaw += dx * sensitivity;
    mover.player.pitch -= dy * sensitivity;
    const limit = Math.PI / 2 - 0.02;
    mover.player.pitch = Math.max(-limit, Math.min(limit, mover.player.pitch));
  }

  /** One fixed step of play. `move` carries the held controls for this step. */
  function step(dt, move) {
    if (run.mode !== MODE_PLAY) {
      if (run.toastLeft > 0) run.toastLeft = Math.max(0, run.toastLeft - dt);
      particles.update(dt);
      return;
    }
    run.time += dt;
    run.tide += (TIDE.rise + TIDE.accelerate * run.time) * dt;
    if (run.toastLeft > 0) run.toastLeft = Math.max(0, run.toastLeft - dt);

    const fromX = mover.player.x;
    const fromZ = mover.player.z;
    mover.update(dt, {
      forward: move.forward,
      strafe: move.strafe,
      jump: move.jump,
      sprint: move.sprint,
    });
    // A bootfall every couple of paces, only while actually covering ground on foot.
    if (mover.player.onGround) {
      stride += Math.hypot(mover.player.x - fromX, mover.player.z - fromZ);
      if (stride >= 2.1) {
        stride = 0;
        if (audio) audio.step();
      }
    }
    refreshTarget();

    digCooldown = Math.max(0, digCooldown - dt);
    placeCooldown = Math.max(0, placeCooldown - dt);
    if (move.dig && target && digCooldown === 0) {
      if (digAt(target.x, target.y, target.z)) digCooldown = DIG_EVERY;
      refreshTarget();
    }
    if (move.place && target && placeCooldown === 0) {
      const px = target.x + target.nx;
      const py = target.y + target.ny;
      const pz = target.z + target.nz;
      if (placeAt(px, py, pz)) placeCooldown = PLACE_EVERY;
      else placeCooldown = 0.1;
    }

    decayClock += dt;
    if (decayClock >= DECAY_TICK) {
      decayClock = 0;
      const before = run.crumbled;
      for (const key of warmth.tick(DECAY_TICK, (x, y, z) => {
        run.crumbled += 1;
        particles.burst(x + 0.5, y + 0.5, z + 0.5, [0.55, 0.72, 0.95], 9, 2.4, 0.6, 0.8);
      })) {
        dirty.add(key);
      }
      if (run.crumbled > before) {
        if (audio) audio.cold();
        crumbleNoteClock += DECAY_TICK;
        if (crumbleNoteClock >= 4) {
          crumbleNoteClock = 0;
          setToast('A cold block shattered — warmth must reach what you build');
        }
      }
    }

    // A lit signal sheds embers all run long.
    sparkClock += dt;
    if (sparkClock >= 0.35) {
      sparkClock = 0;
      for (const signal of world.beacons) {
        if (signal.lit) particles.burst(signal.x + 0.5, signal.top + 0.9, signal.z + 0.5, [1, 0.6, 0.22], 2, 1, 2.2, 1.1);
      }
    }

    warnClock += dt;
    const tideGap = mover.player.y - run.tide;
    if (warnClock >= 1.4 && tideGap < 6.5 && audio) {
      warnClock = 0;
      audio.warn();
    }

    particles.update(dt);

    if (mover.player.y < -2) lose('You fell into the dark');
    else if (run.tide >= mover.player.y + TIDE.killGap) lose('The Gloam took you');
  }

  /** Begin a run on the reach already built for the title screen. */
  function start() {
    run.mode = MODE_PLAY;
    run.time = 0;
    run.tide = TIDE.start;
    run.objective = 'Mine glowing cinder for a hearthstone';
    setToast('1. Mine glowing cinder  ·  2. Place hearthstones  ·  3. Light three signals');
  }

  /** A new reach and a new run. */
  function restart(seedValue) {
    regenerate(seedValue ?? ((Math.random() * 2 ** 31) | 0));
    start();
  }

  function resetToTitle(seedValue = run.seed) {
    regenerate(seedValue);
    run.mode = MODE_TITLE;
  }

  function pause() {
    if (run.mode === MODE_PLAY) run.mode = MODE_PAUSED;
  }

  function resume() {
    if (run.mode === MODE_PAUSED) run.mode = MODE_PLAY;
  }

  /** Take and clear the chunk keys changed since the last frame. */
  function consumeDirty() {
    const taken = [...dirty];
    dirty.clear();
    return taken;
  }

  regenerate(seed);

  return {
    run,
    particles,
    get world() {
      return world;
    },
    get warmth() {
      return warmth;
    },
    get player() {
      return mover.player;
    },
    get target() {
      return target;
    },
    look,
    teleport(x, y, z, yaw, pitch) {
      mover.teleport(x, y, z, yaw, pitch);
      refreshTarget();
    },
    step,
    start,
    restart,
    resetToTitle,
    pause,
    resume,
    placeAt,
    digAt,
    setBlock,
    clearBlock,
    refreshTarget,
    consumeDirty,
  };
}
