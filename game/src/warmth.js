// The bent rule, made mechanical. Heat leaves a hearthstone only along blocks the walker placed,
// face to face, and fades by distance: a placed block is warm when a chain of placed blocks reaches
// a hearth within WARM.reach steps. Warm blocks hold; cold ones dim at once and shatter after
// WARM.cool seconds. Hearthstones themselves are always warm, and the reach's own rock is untouched
// by any of this, so only what you build can betray you.
import { AIR, HEARTH } from './blocks.js';
import { CHUNK, WARM } from './config.js';

export function createWarmth(world) {
  const field = new Uint8Array(world.data.length);
  const placed = new Map();
  const coldTime = new Map();
  const height = world.height;
  const size = world.size;
  const area = size * size;

  const decode = (i) => {
    const y = Math.floor(i / area);
    const rest = i - y * area;
    const z = Math.floor(rest / size);
    return { x: rest - z * size, y, z };
  };
  const chunkKeyOf = (x, z) => `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;

  function remember(x, y, z, id) {
    placed.set(world.index(x, y, z), id);
  }
  function forget(x, y, z) {
    const i = world.index(x, y, z);
    placed.delete(i);
    coldTime.delete(i);
  }
  function isPlaced(x, y, z) {
    return placed.has(world.index(x, y, z));
  }
  function warmAt(x, y, z) {
    return field[world.index(x, y, z)];
  }
  function cooling(x, y, z) {
    return coldTime.get(world.index(x, y, z)) ?? 0;
  }

  /**
   * Flood heat from every placed hearthstone along placed blocks. Returns the chunk keys whose
   * blocks changed warmth, so only those meshes need rebuilding.
   */
  function recompute() {
    const before = new Uint8Array(field);
    field.fill(0);
    const queue = [];
    for (const [i, id] of placed) {
      if (id === HEARTH) {
        field[i] = 1;
        queue.push(i);
      }
    }
    let head = 0;
    while (head < queue.length) {
      const i = queue[head];
      head += 1;
      const distance = field[i];
      if (distance > WARM.reach) continue;
      const { x, y, z } = decode(i);
      const neighbours = [
        [x + 1, y, z],
        [x - 1, y, z],
        [x, y + 1, z],
        [x, y - 1, z],
        [x, y, z + 1],
        [x, y, z - 1],
      ];
      for (const [nx, ny, nz] of neighbours) {
        if (nx < 0 || nx >= size || nz < 0 || nz >= size || ny < 0 || ny >= height) continue;
        const ni = world.index(nx, ny, nz);
        if (field[ni] !== 0 || !placed.has(ni)) continue;
        field[ni] = distance + 1;
        queue.push(ni);
      }
    }
    const dirty = new Set();
    for (const i of placed.keys()) {
      if (before[i] === field[i]) continue;
      const { x, z } = decode(i);
      dirty.add(chunkKeyOf(x, z));
    }
    // A block that just cooled should also look cold in whichever chunk it left.
    for (let i = 0; i < field.length; i += 1) {
      if (before[i] !== 0 && field[i] === 0) {
        const { x, z } = decode(i);
        dirty.add(chunkKeyOf(x, z));
      }
    }
    return dirty;
  }

  /**
   * Advance the cold clocks. `onCrumble(x, y, z, id)` is called for each block that shatters.
   * Returns the chunk keys that need a new mesh.
   */
  function tick(dt, onCrumble) {
    const dirty = new Set();
    let shattered = false;
    for (const [i, id] of placed) {
      if (id === HEARTH) continue;
      if (field[i] !== 0) {
        coldTime.delete(i);
        continue;
      }
      const warmFor = (coldTime.get(i) ?? 0) + dt;
      if (warmFor < WARM.cool) {
        coldTime.set(i, warmFor);
        continue;
      }
      const { x, y, z } = decode(i);
      coldTime.delete(i);
      placed.delete(i);
      world.set(x, y, z, AIR);
      dirty.add(chunkKeyOf(x, z));
      shattered = true;
      if (onCrumble) onCrumble(x, y, z, id);
    }
    if (shattered) for (const key of recompute()) dirty.add(key);
    return dirty;
  }

  return {
    field,
    placed,
    remember,
    forget,
    isPlaced,
    warmAt,
    cooling,
    recompute,
    tick,
    chunkKeyOf,
  };
}
