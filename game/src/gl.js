// The renderer: one WebGL2 context, a handful of tiny programs, and one buffer per 16 x 16 chunk.
// It draws the sky as a full-screen ray sheet, the voxels with baked face shade and warmth, the
// Gloam as a dark rising sheet, a wire box around the aimed block, and the embers thrown by digging
// and by failing builds. No library and no network: every byte of the look is painted in code.
import { CHUNK, PLAYER, VIEW } from './config.js';
import { STRIDE, buildChunkMesh } from './mesh.js';
import { createAtlas } from './textures.js';

// ---- 4 x 4 matrices, column-major like WebGL wants them ----

function perspective(out, fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const range = 1 / (near - far);
  out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
  out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
  out[8] = 0; out[9] = 0; out[10] = (near + far) * range; out[11] = -1;
  out[12] = 0; out[13] = 0; out[14] = 2 * near * far * range; out[15] = 0;
  return out;
}

function normalize(v) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function lookAt(out, eye, target, up) {
  const z = normalize([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const x = normalize(cross(up, z));
  const y = cross(z, x);
  out[0] = x[0]; out[1] = y[0]; out[2] = z[0]; out[3] = 0;
  out[4] = x[1]; out[5] = y[1]; out[6] = z[1]; out[7] = 0;
  out[8] = x[2]; out[9] = y[2]; out[10] = z[2]; out[11] = 0;
  out[12] = -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]);
  out[13] = -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]);
  out[14] = -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]);
  out[15] = 1;
  return out;
}

// ---- shaders ----

const WORLD_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUV;
layout(location = 2) in float aShade;
layout(location = 3) in float aWarm;
layout(location = 4) in float aCold;
uniform mat4 uProj;
uniform mat4 uView;
out vec2 vUV;
out float vShade;
out float vWarm;
out float vCold;
out vec3 vWorld;
out float vDistance;
void main() {
  vec4 view = uView * vec4(aPos, 1.0);
  vUV = aUV;
  vShade = aShade;
  vWarm = aWarm;
  vCold = aCold;
  vWorld = aPos;
  vDistance = length(view.xyz);
  gl_Position = uProj * view;
}`;

const WORLD_FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
in float vShade;
in float vWarm;
in float vCold;
in vec3 vWorld;
in float vDistance;
uniform sampler2D uAtlas;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uTideY;
uniform float uTime;
out vec4 fragColor;
void main() {
  vec3 tex = texture(uAtlas, vUV).rgb;
  vec3 color = tex * vShade;
  color *= mix(vec3(0.86, 0.90, 1.10), vec3(1.20, 1.04, 0.86), clamp(vShade, 0.0, 1.0));
  float pulse = 0.82 + 0.18 * sin(uTime * 2.1 + vWorld.y * 1.7 + vWorld.x * 0.3);
  color += tex * vWarm * vec3(1.2, 0.5, 0.16) * pulse;
  float coldPulse = 0.55 + 0.2 * sin(uTime * 7.0 + vWorld.x + vWorld.z);
  color = mix(color, mix(color * 1.1, vec3(0.62, 0.78, 0.98), 0.6), vCold * coldPulse);
  float fog = smoothstep(uFogNear, uFogFar, vDistance);
  color = mix(color, uFogColor, fog);
  float gloom = smoothstep(uTideY + 3.0, uTideY - 2.0, vWorld.y);
  color = mix(color, vec3(0.028, 0.022, 0.048), gloom * 0.92);
  fragColor = vec4(color, 1.0);
}`;

const SKY_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aClip;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uForward;
uniform float uTanHalf;
uniform float uAspect;
out vec3 vDir;
void main() {
  vDir = normalize(uForward + uRight * (aClip.x * uTanHalf * uAspect) + uUp * (aClip.y * uTanHalf));
  gl_Position = vec4(aClip, 1.0, 1.0);
}`;

const SKY_FRAG = `#version 300 es
precision highp float;
in vec3 vDir;
uniform float uTime;
out vec4 fragColor;
float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  vec3 zenith = vec3(0.026, 0.030, 0.080);
  vec3 horizon = vec3(0.32, 0.14, 0.22);
  vec3 abyss = vec3(0.018, 0.012, 0.03);
  vec3 color = mix(horizon, zenith, smoothstep(0.02, 0.72, h));
  color = mix(abyss, color, smoothstep(-0.32, 0.03, h));
  vec3 sunDir = normalize(vec3(-0.5, 0.10, -0.86));
  float sun = max(dot(dir, sunDir), 0.0);
  color += vec3(1.0, 0.42, 0.16) * pow(sun, 160.0) * 1.6;
  color += vec3(0.6, 0.18, 0.10) * pow(sun, 6.0) * 0.30;
  vec3 starCell = floor(dir * 380.0);
  float star = step(0.9988, hash(starCell));
  float twinkle = 0.55 + 0.45 * sin(uTime * 1.6 + hash(starCell + 3.0) * 40.0);
  color += vec3(0.85, 0.88, 1.0) * star * twinkle * smoothstep(0.08, 0.45, h);
  color *= 1.0 - 0.18 * smoothstep(0.55, 1.0, -h);
  fragColor = vec4(color, 1.0);
}`;

const TIDE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aXZ;
uniform mat4 uProj;
uniform mat4 uView;
uniform float uTideY;
out vec2 vXZ;
out vec3 vWorld;
void main() {
  vXZ = aXZ;
  vWorld = vec3(aXZ.x, uTideY, aXZ.y);
  gl_Position = uProj * uView * vec4(vWorld, 1.0);
}`;

const TIDE_FRAG = `#version 300 es
precision highp float;
in vec2 vXZ;
in vec3 vWorld;
uniform float uTime;
uniform vec3 uViewPos;
out vec4 fragColor;
void main() {
  float swell = sin(vXZ.x * 0.31 + uTime * 0.55) * 0.5 + sin(vXZ.y * 0.24 - uTime * 0.42) * 0.5;
  float fine = sin(vXZ.x * 1.7 + vXZ.y * 1.3 + uTime * 1.7) * 0.5 + 0.5;
  float body = 0.16 + 0.09 * swell + 0.05 * fine;
  vec3 color = mix(vec3(0.05, 0.022, 0.08), vec3(0.24, 0.10, 0.30), body);
  vec3 toEye = normalize(uViewPos - vWorld);
  float grazing = pow(1.0 - abs(toEye.y), 2.4);
  color += vec3(0.30, 0.10, 0.40) * grazing * 0.85;
  color += vec3(0.10, 0.02, 0.14) * fine * 0.25;
  float toCamera = length(uViewPos - vWorld);
  float nearFade = smoothstep(0.0, 12.0, toCamera);
  float haze = smoothstep(60.0, 260.0, length(uViewPos.xz - vWorld.xz));
  color = mix(color, vec3(0.20, 0.09, 0.17), haze * 0.72);
  fragColor = vec4(color * (0.92 + 0.08 * nearFade), 0.94);
}`;

const LINE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uProj;
uniform mat4 uView;
uniform vec3 uOffset;
uniform float uScale;
void main() {
  gl_Position = uProj * uView * vec4(uOffset + (aPos - 0.5) * uScale + 0.5, 1.0);
}`;

const LINE_FRAG = `#version 300 es
precision highp float;
out vec4 fragColor;
void main() { fragColor = vec4(1.0, 0.86, 0.55, 0.85); }`;

const PART_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aColor;
layout(location = 2) in float aSize;
uniform mat4 uProj;
uniform mat4 uView;
out vec3 vColor;
void main() {
  vec4 view = uView * vec4(aPos, 1.0);
  gl_Position = uProj * view;
  gl_PointSize = clamp(aSize * 240.0 / max(1.0, -view.z), 1.5, 18.0);
  vColor = aColor;
}`;

const PART_FRAG = `#version 300 es
precision highp float;
in vec3 vColor;
out vec4 fragColor;
void main() {
  vec2 offset = gl_PointCoord - 0.5;
  if (dot(offset, offset) > 0.25) discard;
  fragColor = vec4(vColor, 0.95);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

function program(gl, vertexSource, fragmentSource) {
  const handle = gl.createProgram();
  gl.attachShader(handle, compile(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(handle, compile(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(handle);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(handle));
  return handle;
}

function uniforms(gl, handle, names) {
  const found = {};
  for (const name of names) found[name] = gl.getUniformLocation(handle, name);
  return found;
}

const LINE_CUBE = (() => {
  const verts = [];
  const corners = [
    [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
    [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
  ];
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  for (const [a, b] of edges) verts.push(...corners[a], ...corners[b]);
  return new Float32Array(verts);
})();

/** Create the renderer. It keeps its own chunk buffers keyed by chunk column. */
export function createRenderer(canvas) {
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 is needed to walk the Emberreach');

  const worldProgram = program(gl, WORLD_VERT, WORLD_FRAG);
  const worldUniforms = uniforms(gl, worldProgram, [
    'uProj', 'uView', 'uAtlas', 'uFogColor', 'uFogNear', 'uFogFar', 'uTideY', 'uTime',
  ]);
  const skyProgram = program(gl, SKY_VERT, SKY_FRAG);
  const skyUniforms = uniforms(gl, skyProgram, ['uRight', 'uUp', 'uForward', 'uTanHalf', 'uAspect', 'uTime']);
  const tideProgram = program(gl, TIDE_VERT, TIDE_FRAG);
  const tideUniforms = uniforms(gl, tideProgram, ['uProj', 'uView', 'uTideY', 'uTime', 'uViewPos']);
  const lineProgram = program(gl, LINE_VERT, LINE_FRAG);
  const lineUniforms = uniforms(gl, lineProgram, ['uProj', 'uView', 'uOffset', 'uScale']);
  const partProgram = program(gl, PART_VERT, PART_FRAG);
  const partUniforms = uniforms(gl, partProgram, ['uProj', 'uView']);

  const atlas = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, atlas);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, createAtlas());
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const skyBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const tideBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, tideBuffer);
  // A sheet far wider than the reach, so the Gloam reads as a sea of dark past every cliff.
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-220, -220, 320, -220, -220, 320, 320, 320]), gl.STATIC_DRAW);

  const lineBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, LINE_CUBE, gl.STATIC_DRAW);

  const particleBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, 7 * 4 * 400, gl.DYNAMIC_DRAW);

  const chunks = new Map();
  let worldRef = null;
  const proj = new Float32Array(16);
  const view = new Float32Array(16);
  const FOV = (70 * Math.PI) / 180;
  const FOG_COLOR = [0.22, 0.11, 0.16];

  function dropChunks() {
    for (const entry of chunks.values()) gl.deleteBuffer(entry.buffer);
    chunks.clear();
  }

  function rebuildChunk(world, warmth, key) {
    const [cx, cz] = key.split(',').map(Number);
    const data = buildChunkMesh(world, warmth, cx, cz);
    let entry = chunks.get(key);
    if (!entry) {
      entry = { buffer: gl.createBuffer(), count: 0 };
      chunks.set(key, entry);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, entry.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    entry.count = data.length / STRIDE;
  }

  /** Rebuild every chunk of `world`, or just the ones named in `dirty`. */
  function sync(world, warmth, dirty) {
    if (world !== worldRef) {
      dropChunks();
      worldRef = world;
      for (let cz = 0; cz < world.size / CHUNK; cz += 1) {
        for (let cx = 0; cx < world.size / CHUNK; cx += 1) rebuildChunk(world, warmth, `${cx},${cz}`);
      }
      return;
    }
    if (!dirty) return;
    for (const key of dirty) rebuildChunk(world, warmth, key);
  }

  function cameraMatrices(player) {
    const cosPitch = Math.cos(player.pitch);
    const forward = [
      Math.sin(player.yaw) * cosPitch,
      Math.sin(player.pitch),
      -Math.cos(player.yaw) * cosPitch,
    ];
    const eye = [player.x, player.y + PLAYER.eye, player.z];
    perspective(proj, FOV, VIEW.width / VIEW.height, 0.04, 420);
    lookAt(view, eye, [eye[0] + forward[0], eye[1] + forward[1], eye[2] + forward[2]], [0, 1, 0]);
    return { forward, eye };
  }

  function drawSky(eye, forward, time) {
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    const right = normalize(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    gl.useProgram(skyProgram);
    gl.uniform3fv(skyUniforms.uRight, right);
    gl.uniform3fv(skyUniforms.uUp, up);
    gl.uniform3fv(skyUniforms.uForward, forward);
    gl.uniform1f(skyUniforms.uTanHalf, Math.tan(FOV / 2));
    gl.uniform1f(skyUniforms.uAspect, VIEW.width / VIEW.height);
    gl.uniform1f(skyUniforms.uTime, time);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  function drawWorld(time, tideY) {
    gl.useProgram(worldProgram);
    gl.uniformMatrix4fv(worldUniforms.uProj, false, proj);
    gl.uniformMatrix4fv(worldUniforms.uView, false, view);
    gl.uniform1f(worldUniforms.uTime, time);
    gl.uniform1f(worldUniforms.uTideY, tideY);
    gl.uniform1f(worldUniforms.uFogNear, 70);
    gl.uniform1f(worldUniforms.uFogFar, 190);
    gl.uniform3fv(worldUniforms.uFogColor, FOG_COLOR);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.uniform1i(worldUniforms.uAtlas, 0);

    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.enableVertexAttribArray(2);
    gl.enableVertexAttribArray(3);
    gl.enableVertexAttribArray(4);
    for (const entry of chunks.values()) {
      if (entry.count === 0) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, entry.buffer);
      const size = STRIDE * 4;
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, size, 0);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, size, 12);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, size, 20);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, size, 24);
      gl.vertexAttribPointer(4, 1, gl.FLOAT, false, size, 28);
      gl.drawArrays(gl.TRIANGLES, 0, entry.count);
    }
    gl.disableVertexAttribArray(4);
  }

  function drawTide(eye, time, tideY) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(tideProgram);
    gl.uniformMatrix4fv(tideUniforms.uProj, false, proj);
    gl.uniformMatrix4fv(tideUniforms.uView, false, view);
    gl.uniform1f(tideUniforms.uTideY, tideY);
    gl.uniform1f(tideUniforms.uTime, time);
    gl.uniform3fv(tideUniforms.uViewPos, eye);
    gl.bindBuffer(gl.ARRAY_BUFFER, tideBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function drawSelection(target) {
    if (!target) return;
    gl.useProgram(lineProgram);
    gl.uniformMatrix4fv(lineUniforms.uProj, false, proj);
    gl.uniformMatrix4fv(lineUniforms.uView, false, view);
    gl.uniform3f(lineUniforms.uOffset, target.x, target.y, target.z);
    gl.uniform1f(lineUniforms.uScale, 1.006);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.LINES, 0, 24);
  }

  function drawParticles(points) {
    if (!points || points.length === 0) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.useProgram(partProgram);
    gl.uniformMatrix4fv(partUniforms.uProj, false, proj);
    gl.uniformMatrix4fv(partUniforms.uView, false, view);
    gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
    gl.drawArrays(gl.POINTS, 0, points.length / 7);
    gl.disableVertexAttribArray(1);
    gl.disableVertexAttribArray(2);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  /**
   * Paint one frame of `game`. `dirty` is the set of chunk keys changed since the last frame;
   * the renderer rebuilds those (and everything when the world itself is new).
   */
  function draw(game, dirty, time) {
    sync(game.world, game.warmth, dirty);
    const { forward, eye } = cameraMatrices(game.player);
    gl.viewport(0, 0, VIEW.width, VIEW.height);
    gl.clearColor(FOG_COLOR[0], FOG_COLOR[1], FOG_COLOR[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);

    drawSky(eye, forward, time);
    drawWorld(time, game.run.tide);
    drawTide(eye, time, game.run.tide);
    if (game.target) drawSelection(game.target);
    drawParticles(game.particles.pack());
  }

  return { draw, gl };
}
