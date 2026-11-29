// The reach itself: one finite floating island of voxels, grown from a seed. A soft noise coast
// gives the main mass its cliffs, a flat shelf in the middle is where a walker wakes, and three
// landmarks are cut by hand: a pointed spire, a drifting islet across a gap of void, and the three
// signal spires that light the run. Cinder ore, the only source of new hearthstones, hides in the
// rock, with a few veins bursting out of the surface where they can be seen.
import { AIR, ASH, BASALT, BEACON, BLOCKS, CINDER, isSolid } from './blocks.js';
import { WORLD } from './config.js';
import { createNoise, fbm } from './random.js';

const { size, height } = WORLD;
const CENTER = size / 2;

function smoothstep(edge0, edge1, value) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Build a fresh world from `seed`: its voxels, its landmark spires and where the walker wakes. */
export function createWorld(seed) {
  const data = new Uint8Array(size * size * height);
  const heights = new Int16Array(size * size);
  const noise = createNoise(seed);
  const randomBase = seed ^ 0x9e3779b9;

  const index = (x, y, z) => x + z * size + y * size * size;
  const inside = (x, y, z) => x >= 0 && x < size && z >= 0 && z < size && y >= 0 && y < height;

  function get(x, y, z) {
    if (!inside(x, y, z)) return AIR;
    return data[index(x, y, z)];
  }
  function set(x, y, z, id) {
    if (!inside(x, y, z)) return;
    data[index(x, y, z)] = id;
  }
  function isFilled(x, y, z) {
    return isSolid(get(x, y, z));
  }
  /** The highest solid block of a column, or 0 where the column is void. */
  function surfaceY(x, z) {
    for (let y = height - 1; y >= 0; y -= 1) if (isFilled(x, y, z)) return y;
    return 0;
  }
  /** Fill a column from `bottom` up to `top`, ash on the exposed cap. */
  function column(x, z, top, bottom = 2, cap = ASH) {
    for (let y = bottom; y <= top; y += 1) set(x, y, z, y === top ? cap : BASALT);
    heights[x + z * size] = top;
  }

  // ---- the main mass: a noise coast, a central shelf, and a cliff that falls away at the rim ----
  for (let z = 0; z < size; z += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x - CENTER;
      const dz = z - CENTER;
      const distance = Math.hypot(dx, dz);
      const angle = Math.atan2(dz, dx);
      const coast = 41 + noise(Math.cos(angle) * 2.1 + 40, Math.sin(angle) * 2.1 + 40) * 7;
      if (distance > coast) continue;
      const t = distance / coast;
      let top =
        16 +
        fbm(noise, x * 0.055 + 3, z * 0.055 + 7, 4) * 11 +
        fbm(noise, x * 0.14 + 19, z * 0.14 + 11, 3) * 3.5;
      top += 9.5 * Math.exp(-(distance * distance) / (2 * 12.5 * 12.5));
      top -= 14 * smoothstep(0.7, 1.0, t);
      top = Math.round(Math.min(43, Math.max(7, top)));
      const bottom = t > 0.84 ? Math.round(2 + (t - 0.84) * 120) : 2;
      column(x, z, top, Math.min(bottom, top), ASH);
    }
  }

  // A level shelf for the opening view: the walkable middle of the island.
  const spawnX = CENTER;
  const spawnZ = CENTER + 14;
  const shelf = Math.round(surfaceY(spawnX, spawnZ));
  for (let dz = -7; dz <= 7; dz += 1) {
    for (let dx = -8; dx <= 8; dx += 1) {
      const x = spawnX + dx;
      const z = spawnZ + dz;
      if (!inside(x, 0, z)) continue;
      const blend = 1 - smoothstep(4, 8, Math.max(Math.abs(dx), Math.abs(dz)));
      const target = Math.round(shelf * blend + surfaceY(x, z) * (1 - blend));
      if (target < 3) continue;
      column(x, z, target, Math.min(2, target), ASH);
    }
  }

  // ---- the spire: a pointed pinnacle within stair-building reach of the shelf ----
  const spireX = CENTER + 30;
  const spireZ = CENTER - 22;
  for (let dz = -6; dz <= 6; dz += 1) {
    for (let dx = -6; dx <= 6; dx += 1) {
      const distance = Math.hypot(dx, dz);
      if (distance > 6) continue;
      const top = distance < 2.6 ? 45 : Math.round(45 - (distance - 2.6) * 3.2);
      const x = spireX + dx;
      const z = spireZ + dz;
      const current = surfaceY(x, z);
      if (top > current) column(x, z, top, Math.min(Math.max(2, current - 1), top), ASH);
    }
  }

  // ---- the islet: a drifting shelf across a gap of void, holding the third signal ----
  const isletX = 8;
  const isletZ = 88;
  for (let dz = -7; dz <= 7; dz += 1) {
    for (let dx = -7; dx <= 7; dx += 1) {
      const distance = Math.hypot(dx, dz);
      if (distance > 7) continue;
      const top = Math.round(38 - Math.max(0, distance - 3.5) * 1.9);
      const bottom = Math.round(30 + distance * 0.35);
      const x = isletX + dx;
      const z = isletZ + dz;
      for (let y = bottom; y <= top; y += 1) set(x, y, z, y === top ? ASH : BASALT);
      heights[x + z * size] = top;
    }
  }

  // ---- cinder: buried veins, and a few blooms breaking the surface so a walker can see them ----
  let randomState = randomBase >>> 0;
  function random() {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 4294967296;
  }
  let cinderVeins = 0;
  for (let vein = 0; vein < 62; vein += 1) {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * 34;
    const x = Math.round(CENTER + Math.cos(angle) * radius);
    const z = Math.round(CENTER + Math.sin(angle) * radius);
    if (surfaceY(x, z) < 6) continue;
    const depth = 2 + Math.floor(random() * 9);
    const top = surfaceY(x, z) - depth;
    const run = 1 + Math.floor(random() * 3);
    for (let i = 0; i < run; i += 1) {
      const bx = x + Math.round((random() - 0.5) * 2);
      const bz = z + Math.round((random() - 0.5) * 2);
      const by = top - Math.floor(random() * 2);
      const here = get(bx, by, bz);
      if (here === BASALT || here === ASH) {
        set(bx, by, bz, CINDER);
        cinderVeins += 1;
      }
    }
  }
  for (let bloom = 0; bloom < 24; bloom += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 10 + Math.sqrt(random()) * 26;
    const x = Math.round(CENTER + Math.cos(angle) * radius);
    const z = Math.round(CENTER + Math.sin(angle) * radius);
    const y = surfaceY(x, z);
    if (y >= 20) {
      set(x, y, z, CINDER);
      cinderVeins += 1;
    }
  }

  // ---- signal spires: three tall iron lanterns, each given a levelled plinth and corner stones ----
  const beacons = [];
  function raiseSignal(x, z) {
    // Level a small court around the signal so a hearthstone can be set against it from any side.
    let baseTop = 0;
    for (let dz = -2; dz <= 2; dz += 1) {
      for (let dx = -2; dx <= 2; dx += 1) baseTop = Math.max(baseTop, surfaceY(x + dx, z + dz));
    }
    for (let dz = -2; dz <= 2; dz += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const columnX = x + dx;
        const columnZ = z + dz;
        const from = Math.max(2, surfaceY(columnX, columnZ) - 2);
        for (let y = from; y <= baseTop; y += 1) set(columnX, y, columnZ, y === baseTop ? ASH : BASALT);
        heights[columnX + columnZ * size] = Math.max(surfaceY(columnX, columnZ), baseTop);
      }
    }
    // Four worn corner stones frame the court and make the signal easy to read from a distance.
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      set(x + dx, baseTop + 1, z + dz, BASALT);
      set(x + dx, baseTop + 2, z + dz, BASALT);
    }
    for (let y = baseTop + 1; y <= baseTop + 4; y += 1) set(x, y, z, BEACON);
    beacons.push({ x, z, y: baseTop + 1, lit: false, top: baseTop + 4 });
  }
  raiseSignal(CENTER - 2, CENTER + 4);
  raiseSignal(spireX, spireZ);
  raiseSignal(isletX, isletZ);

  // ---- boulders: loose rock heaps that give the ash fields some relief (and the odd cinder cap) ----
  for (let rock = 0; rock < 130; rock += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 6 + Math.sqrt(random()) * 32;
    const x = Math.round(CENTER + Math.cos(angle) * radius);
    const z = Math.round(CENTER + Math.sin(angle) * radius);
    if (Math.hypot(x - spawnX, z - spawnZ) < 5.5) continue;
    if (beacons.some((signal) => Math.max(Math.abs(x - signal.x), Math.abs(z - signal.z)) < 4)) continue;
    const ground = surfaceY(x, z);
    if (ground < 22) continue;
    const height = 1 + Math.floor(random() * 3);
    const wide = random() < 0.3;
    for (let dz = 0; dz <= (wide ? 1 : 0); dz += 1) {
      for (let dx = 0; dx <= (wide ? 1 : 0); dx += 1) {
        const pile = height - Math.floor(random() * 2);
        for (let k = 1; k <= Math.max(1, pile); k += 1) set(x + dx, ground + k, z + dz, BASALT);
      }
    }
    if (random() < 0.22) set(x, ground + height + 1, z, CINDER);
  }

  const spawn = { x: spawnX + 0.5, y: shelf + 1.02, z: spawnZ + 0.5 };
  const countSolid = () => {
    let n = 0;
    for (let i = 0; i < data.length; i += 1) if (data[i] !== AIR) n += 1;
    return n;
  };

  return {
    seed,
    size,
    height,
    data,
    heights,
    beacons,
    spawn,
    cinderVeins,
    solidCount: countSolid(),
    index,
    get,
    set,
    isFilled,
    surfaceY,
    isInside: inside,
    blockName(id) {
      return BLOCKS[id] ? BLOCKS[id].name : 'Air';
    },
  };
}
