// Embers and dust: tiny point sprites with gravity, used for a block breaking, a block placed, a
// cold block shattering, a signal catching, and the sparks a hearth sheds. The list is small and
// rebuilt each frame into the layout the particle program expects (position, colour, size).
const MAX = 400;

export function createParticles() {
  const points = [];

  /**
   * Throw `count` motes from a block's middle. `colour` is [r, g, b]; `power` is their spread in
   * blocks a second; `rise` biases them upward for embers.
   */
  function burst(x, y, z, colour, count, power = 3, rise = 1.6, life = 0.9) {
    for (let i = 0; i < count; i += 1) {
      if (points.length >= MAX) points.shift();
      points.push({
        x: x + (Math.random() - 0.5) * 0.8,
        y: y + (Math.random() - 0.5) * 0.8,
        z: z + (Math.random() - 0.5) * 0.8,
        vx: (Math.random() - 0.5) * power,
        vy: Math.random() * power * 0.7 + rise,
        vz: (Math.random() - 0.5) * power,
        r: colour[0] * (0.75 + Math.random() * 0.45),
        g: colour[1] * (0.75 + Math.random() * 0.45),
        b: colour[2] * (0.75 + Math.random() * 0.45),
        size: 0.10 + Math.random() * 0.14,
        life,
        maxLife: life,
      });
    }
  }

  function update(dt) {
    for (let i = points.length - 1; i >= 0; i -= 1) {
      const point = points[i];
      point.life -= dt;
      if (point.life <= 0) {
        points.splice(i, 1);
        continue;
      }
      point.vy -= 16 * dt;
      point.vx *= 1 - 1.4 * dt;
      point.vz *= 1 - 1.4 * dt;
      point.x += point.vx * dt;
      point.y += point.vy * dt;
      point.z += point.vz * dt;
    }
  }

  /** Pack the live motes into the seven floats a particle vertex holds. */
  function pack() {
    const data = new Float32Array(points.length * 7);
    let offset = 0;
    for (const point of points) {
      const fade = Math.min(1, point.life / point.maxLife + 0.15);
      data[offset] = point.x;
      data[offset + 1] = point.y;
      data[offset + 2] = point.z;
      data[offset + 3] = point.r * fade;
      data[offset + 4] = point.g * fade;
      data[offset + 5] = point.b * fade;
      data[offset + 6] = point.size;
      offset += 7;
    }
    return data;
  }

  function clear() {
    points.length = 0;
  }

  return { burst, update, pack, clear, count: () => points.length };
}
