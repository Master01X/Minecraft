// The walker: a small box with weight, a pair of eyes, and a hand that can reach 6.5 blocks. It
// collides with the voxel grid one axis at a time, steps onto single-block ledges so stairs feel
// climbable, and casts a voxel ray for the block under the crosshair.
import { BLOCKS } from './blocks.js';
import { PLAYER } from './config.js';

const HALF = PLAYER.width / 2;
const EPS = 1e-4;

function boxHits(world, x, y, z) {
  const minX = Math.floor(x - HALF + EPS);
  const maxX = Math.floor(x + HALF - EPS);
  const minY = Math.floor(y + EPS);
  const maxY = Math.floor(y + PLAYER.height - EPS);
  const minZ = Math.floor(z - HALF + EPS);
  const maxZ = Math.floor(z + HALF - EPS);
  for (let by = minY; by <= maxY; by += 1) {
    for (let bz = minZ; bz <= maxZ; bz += 1) {
      for (let bx = minX; bx <= maxX; bx += 1) {
        if (BLOCKS[world.get(bx, by, bz)].solid) return true;
      }
    }
  }
  return false;
}

/** Cast a ray from `origin` along `direction` and return the first block it hits, with its face. */
export function raycast(world, origin, direction, maxDistance) {
  let x = Math.floor(origin[0]);
  let y = Math.floor(origin[1]);
  let z = Math.floor(origin[2]);
  const stepX = Math.sign(direction[0]);
  const stepY = Math.sign(direction[1]);
  const stepZ = Math.sign(direction[2]);
  const deltaX = stepX === 0 ? Infinity : Math.abs(1 / direction[0]);
  const deltaY = stepY === 0 ? Infinity : Math.abs(1 / direction[1]);
  const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / direction[2]);
  let maxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin[0] : origin[0] - x) * deltaX;
  let maxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin[1] : origin[1] - y) * deltaY;
  let maxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin[2] : origin[2] - z) * deltaZ;
  let normal = [0, 0, 0];
  let distance = 0;

  for (let guard = 0; guard < 256; guard += 1) {
    if (distance > maxDistance) return null;
    if (BLOCKS[world.get(x, y, z)].solid) return { x, y, z, nx: normal[0], ny: normal[1], nz: normal[2], distance };
    if (maxX < maxY && maxX < maxZ) {
      x += stepX;
      distance = maxX;
      maxX += deltaX;
      normal = [-stepX, 0, 0];
    } else if (maxY < maxZ) {
      y += stepY;
      distance = maxY;
      maxY += deltaY;
      normal = [0, -stepY, 0];
    } else {
      z += stepZ;
      distance = maxZ;
      maxZ += deltaZ;
      normal = [0, 0, -stepZ];
    }
  }
  return null;
}

export function createPlayer(world) {
  const player = {
    x: world.spawn.x,
    y: world.spawn.y,
    z: world.spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0.62,
    pitch: -0.04,
    onGround: false,
    sprinting: false,
  };

  function moveHorizontal(axis, amount) {
    const testX = axis === 0 ? player.x + amount : player.x;
    const testZ = axis === 2 ? player.z + amount : player.z;
    if (!boxHits(world, testX, player.y, testZ)) {
      player.x = testX;
      player.z = testZ;
      return true;
    }
    // Step assist: a single-block lip is walked up rather than jumped at.
    if (player.onGround && !boxHits(world, testX, player.y + 1.0, testZ)) {
      player.x = testX;
      player.z = testZ;
      player.y += 1.0;
      return true;
    }
    return false;
  }

  function update(dt, move) {
    const cos = Math.cos(player.yaw);
    const sin = Math.sin(player.yaw);
    const forward = move.forward;
    const strafe = move.strafe;
    let wishX = sin * forward + cos * strafe;
    let wishZ = -cos * forward + sin * strafe;
    const wishLength = Math.hypot(wishX, wishZ);
    if (wishLength > 0) {
      wishX /= wishLength;
      wishZ /= wishLength;
    }
    const speed = move.sprint ? PLAYER.sprint : PLAYER.speed;
    const control = player.onGround ? 1 - Math.pow(0.0008, dt) : 1 - Math.pow(0.35, dt);
    player.vx += (wishX * speed - player.vx) * control;
    player.vz += (wishZ * speed - player.vz) * control;

    if (move.jump && player.onGround) {
      player.vy = PLAYER.jump;
      player.onGround = false;
    }
    player.vy -= PLAYER.gravity * dt;
    if (player.vy < -58) player.vy = -58;

    // Horizontal motion, axis by axis, so a wall slides rather than stopping the walk.
    const stepX = player.vx * dt;
    const stepZ = player.vz * dt;
    if (stepX !== 0 && !moveHorizontal(0, stepX)) player.vx = 0;
    if (stepZ !== 0 && !moveHorizontal(2, stepZ)) player.vz = 0;

    // Vertical motion: fall until the feet meet the highest rock under the whole footprint.
    const stepY = player.vy * dt;
    if (!boxHits(world, player.x, player.y + stepY, player.z)) {
      player.y += stepY;
      player.onGround = false;
    } else {
      if (player.vy < 0) {
        const top = groundTop(player.x, player.y, player.z);
        if (top !== null) player.y = top;
        player.onGround = true;
      }
      player.vy = 0;
    }
  }

  /** The highest block top under the body's footprint that the feet can rest on. */
  function groundTop(x, y, z) {
    const minX = Math.floor(x - HALF + EPS);
    const maxX = Math.floor(x + HALF - EPS);
    const minZ = Math.floor(z - HALF + EPS);
    const maxZ = Math.floor(z + HALF - EPS);
    let top = null;
    for (let bz = minZ; bz <= maxZ; bz += 1) {
      for (let bx = minX; bx <= maxX; bx += 1) {
        for (let by = Math.floor(y); by >= 0; by -= 1) {
          if (!BLOCKS[world.get(bx, by, bz)].solid) continue;
          const surface = by + 1;
          if (surface <= y + 0.05 && (top === null || surface > top)) top = surface;
          break;
        }
      }
    }
    return top;
  }

  /** The block under the crosshair, or null when the reach is empty or too far. */
  function target(direction) {
    return raycast(world, [player.x, player.y + PLAYER.eye, player.z], direction, PLAYER.reach);
  }

  function teleport(x, y, z, yaw = player.yaw, pitch = player.pitch) {
    player.x = x;
    player.y = y;
    player.z = z;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.yaw = yaw;
    player.pitch = pitch;
  }

  return { player, update, target, teleport };
}
