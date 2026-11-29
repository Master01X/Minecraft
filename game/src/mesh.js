// Turns voxels into triangles. Only faces that meet air are emitted; each face bakes a directional
// shade and a corner ambient-occlusion value, plus two attributes the shader needs: how much warmth
// the block carries (its glow, or how near a hearth the heat reaches) and whether it has gone cold
// and is waiting to shatter. One chunk of 16 x 16 x 64 is one buffer, so an edit rebuilds a small
// mesh and nothing else.
import { AIR, BLOCKS, isPlacedKind } from './blocks.js';
import { CHUNK, WARM } from './config.js';
import { ATLAS_TILES } from './textures.js';

/** Floats per vertex: position 3, atlas uv 2, shade 1, warmth 1, cold 1. */
export const STRIDE = 8;

const TILE_UV = 1 / ATLAS_TILES;
const INSET = 0.0025;

/** The six faces: which axis they look along, which way, and their baked brightness. */
const FACES = [
  { axis: 0, dir: 1, shade: 0.90 },
  { axis: 0, dir: -1, shade: 0.76 },
  { axis: 1, dir: 1, shade: 1.0 },
  { axis: 1, dir: -1, shade: 0.58 },
  { axis: 2, dir: 1, shade: 0.84 },
  { axis: 2, dir: -1, shade: 0.70 },
];

function tileUV(tile) {
  const column = tile % ATLAS_TILES;
  const row = Math.floor(tile / ATLAS_TILES);
  return {
    u0: column * TILE_UV + INSET,
    v0: row * TILE_UV + INSET,
    span: TILE_UV - INSET * 2,
  };
}

/**
 * Build the triangle data for chunk (cx, cz). `warmth` may be null while a world is first meshed,
 * in which case placed-block warmth falls back to the block's own glow.
 */
export function buildChunkMesh(world, warmth, cx, cz) {
  const out = [];
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;
  const x1 = Math.min(x0 + CHUNK, world.size);
  const z1 = Math.min(z0 + CHUNK, world.size);

  const opaqueAt = (x, y, z) => BLOCKS[world.get(x, y, z)].opaque;

  for (let z = z0; z < z1; z += 1) {
    for (let x = x0; x < x1; x += 1) {
      for (let y = 0; y < world.height; y += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const block = BLOCKS[id];
        const isPlaced = isPlacedKind(id) && warmth !== null && warmth.isPlaced(x, y, z);
        let warm = block.glow;
        let cold = 0;
        if (isPlaced) {
          const heat = warmth.warmAt(x, y, z);
          if (heat > 0) {
            // A warm run reads as a faint banked glow, while a hearth or lumen keeps its full light.
            const carried = 0.08 + 0.2 * Math.max(0, 1 - (heat - 1) / WARM.reach);
            warm = Math.max(warm, carried);
          } else {
            warm = block.glow * 0.2;
            cold = 1;
          }
        }

        for (const face of FACES) {
          const nx = x + (face.axis === 0 ? face.dir : 0);
          const ny = y + (face.axis === 1 ? face.dir : 0);
          const nz = z + (face.axis === 2 ? face.dir : 0);
          if (opaqueAt(nx, ny, nz)) continue;
          const uAxis = (face.axis + 1) % 3;
          const vAxis = (face.axis + 2) % 3;
          const tile = face.axis === 1 ? (face.dir > 0 ? block.faces.top : block.faces.bottom) : block.faces.side;
          const { u0, v0, span } = tileUV(tile);

          // Four corners in (u, v) order: (-,-), (+,-), (+,+), (-,+).
          const corners = [];
          for (const [su, sv] of [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ]) {
            const position = [0, 0, 0];
            position[face.axis] = face.dir > 0 ? 1 : 0;
            position[uAxis] = su;
            position[vAxis] = sv;

            // Ambient occlusion from the two edge neighbours and the diagonal one beyond this face.
            const stepU = su === 1 ? 1 : -1;
            const stepV = sv === 1 ? 1 : -1;
            const base = [nx, ny, nz];
            const sideA = base.slice();
            sideA[uAxis] += stepU;
            const sideB = base.slice();
            sideB[vAxis] += stepV;
            const corner = base.slice();
            corner[uAxis] += stepU;
            corner[vAxis] += stepV;
            const a = opaqueAt(sideA[0], sideA[1], sideA[2]) ? 1 : 0;
            const b = opaqueAt(sideB[0], sideB[1], sideB[2]) ? 1 : 0;
            const c = opaqueAt(corner[0], corner[1], corner[2]) ? 1 : 0;
            const ao = a && b ? 0 : 3 - (a + b + c);
            const shade = face.shade * (0.55 + 0.15 * ao);
            corners.push({ position, u: u0 + su * span, v: v0 + sv * span, shade });
          }

          for (const order of [
            [0, 1, 2],
            [0, 2, 3],
          ]) {
            for (const k of order) {
              const corner = corners[k];
              out.push(
                x + corner.position[0],
                y + corner.position[1],
                z + corner.position[2],
                corner.u,
                corner.v,
                corner.shade,
                warm,
                cold,
              );
            }
          }
        }
      }
    }
  }
  return new Float32Array(out);
}
