// Paints the block atlas in code, so the game ships no borrowed textures: chunky 2 px cells of
// basalt, ash, cinder and the fire-born blocks, drawn once into a 4 x 4 sheet the mesher maps faces
// onto. Each tile is 32 px, drawn from its own little seeded grain so it repeats without tiling seams
// shouting.

export const ATLAS_TILES = 4;
export const ATLAS_TILE_PX = 32;
export const ATLAS_PX = ATLAS_TILES * ATLAS_TILE_PX;

function grain(seed) {
  let s = seed >>> 0;
  return function random() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function onTile(context, index, draw) {
  const x = (index % ATLAS_TILES) * ATLAS_TILE_PX;
  const y = Math.floor(index / ATLAS_TILES) * ATLAS_TILE_PX;
  context.save();
  context.beginPath();
  context.rect(x, y, ATLAS_TILE_PX, ATLAS_TILE_PX);
  context.clip();
  context.translate(x, y);
  draw(context);
  context.restore();
}

/** Scatter `count` square flecks of a colour over the tile, 2 px at a time, like coarse stone. */
function flecks(context, random, colour, count, size = 2, alpha = 1) {
  context.save();
  context.globalAlpha = alpha;
  context.fillStyle = colour;
  for (let i = 0; i < count; i += 1) {
    const x = Math.floor(random() * (32 / size)) * size;
    const y = Math.floor(random() * (32 / size)) * size;
    context.fillRect(x, y, size, size);
  }
  context.restore();
}

/** Faint darker motes that break a flat fill into grain. */
function mottle(context, random, dark, light) {
  flecks(context, random, dark, 34, 2, 0.5);
  flecks(context, random, light, 26, 2, 0.32);
}

function paintBasaltTop(context) {
  context.fillStyle = '#3c4459';
  context.fillRect(0, 0, 32, 32);
  mottle(context, grain(11), '#2b3346', '#515b78');
  context.fillStyle = '#232a3b';
  context.fillRect(6, 8, 2, 12);
  context.fillRect(8, 20, 9, 2);
  context.fillRect(22, 4, 2, 10);
  context.fillRect(16, 4, 6, 2);
  context.fillStyle = '#5b6785';
  context.fillRect(13, 25, 5, 2);
  context.fillRect(25, 18, 3, 2);
}

function paintBasaltSide(context) {
  context.fillStyle = '#363e52';
  context.fillRect(0, 0, 32, 32);
  context.fillStyle = '#2a3142';
  context.fillRect(0, 10, 32, 2);
  context.fillRect(0, 22, 32, 2);
  context.fillStyle = '#46506a';
  context.fillRect(0, 12, 32, 1);
  context.fillRect(0, 24, 32, 1);
  flecks(context, grain(23), '#525d7b', 26, 2, 0.45);
  flecks(context, grain(24), '#202636', 24, 2, 0.55);
}

function paintAshTop(context) {
  context.fillStyle = '#6a6151';
  context.fillRect(0, 0, 32, 32);
  mottle(context, grain(31), '#564e40', '#7d735f');
  flecks(context, grain(32), '#9c9078', 20, 2, 0.5);
  context.fillStyle = '#8a7f68';
  context.fillRect(20, 6, 7, 2);
  context.fillRect(3, 19, 9, 2);
  context.fillStyle = '#4b4439';
  context.fillRect(12, 12, 5, 3);
}

function paintAshSide(context) {
  context.fillStyle = '#554d40';
  context.fillRect(0, 0, 32, 32);
  context.fillStyle = '#443d32';
  context.fillRect(0, 9, 32, 3);
  context.fillRect(0, 21, 32, 2);
  context.fillStyle = '#655c4b';
  context.fillRect(0, 12, 32, 1);
  flecks(context, grain(44), '#786e5a', 24, 2, 0.5);
  flecks(context, grain(45), '#847a66', 10, 2, 0.35);
}

function paintCinder(context) {
  context.fillStyle = '#241f2b';
  context.fillRect(0, 0, 32, 32);
  mottle(context, grain(55), '#1b1721', '#332b3d');
  const spots = [
    [8, 9, 3],
    [21, 6, 2],
    [17, 20, 4],
    [27, 25, 2],
    [5, 24, 2],
  ];
  for (const [x, y, r] of spots) {
    const glow = context.createRadialGradient(x, y, 0, x, y, r * 3.2);
    glow.addColorStop(0, 'rgba(255, 196, 96, 0.95)');
    glow.addColorStop(0.35, 'rgba(255, 128, 44, 0.55)');
    glow.addColorStop(1, 'rgba(255, 92, 32, 0)');
    context.fillStyle = glow;
    context.fillRect(x - r * 3.2, y - r * 3.2, r * 6.4, r * 6.4);
    context.fillStyle = '#ffb347';
    context.fillRect(x - r, y - r, r * 2, r * 2);
    context.fillStyle = '#ffe6ac';
    context.fillRect(x - 1, y - 1, 2, 2);
  }
}

function paintEmber(context) {
  context.fillStyle = '#8f4a32';
  context.fillRect(0, 0, 32, 32);
  // Rough fired bricks, two courses, offset like a kiln wall.
  context.fillStyle = '#5f2f23';
  context.fillRect(0, 10, 32, 2);
  context.fillRect(0, 21, 32, 2);
  context.fillRect(15, 0, 2, 10);
  context.fillRect(7, 12, 2, 9);
  context.fillRect(24, 12, 2, 9);
  context.fillRect(15, 23, 2, 9);
  context.fillStyle = '#a85a3b';
  context.fillRect(2, 2, 11, 6);
  context.fillRect(19, 3, 9, 5);
  context.fillRect(11, 14, 10, 5);
  context.fillRect(2, 24, 10, 6);
  context.fillRect(20, 25, 9, 5);
  context.fillStyle = '#c06a45';
  context.fillRect(4, 3, 4, 2);
  context.fillRect(21, 25, 5, 2);
  flecks(context, grain(66), '#d07a52', 16, 2, 0.3);
  flecks(context, grain(67), '#552a1f', 20, 2, 0.4);
}

function paintBrick(context) {
  context.fillStyle = '#4a506b';
  context.fillRect(0, 0, 32, 32);
  context.fillStyle = '#2c3044';
  context.fillRect(0, 7, 32, 2);
  context.fillRect(0, 15, 32, 2);
  context.fillRect(0, 23, 32, 2);
  context.fillRect(0, 31, 32, 1);
  context.fillRect(9, 0, 2, 7);
  context.fillRect(23, 0, 2, 7);
  context.fillRect(15, 9, 2, 6);
  context.fillRect(2, 17, 2, 6);
  context.fillRect(27, 25, 2, 6);
  flecks(context, grain(77), '#5c6383', 20, 2, 0.45);
}

function paintLumen(context) {
  context.fillStyle = '#7fa5a3';
  context.fillRect(0, 0, 32, 32);
  mottle(context, grain(88), '#6d9391', '#a5cbc7');
  context.strokeStyle = '#7fd8d6';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(4, 2);
  context.lineTo(9, 11);
  context.lineTo(6, 19);
  context.lineTo(12, 30);
  context.moveTo(22, 0);
  context.lineTo(18, 9);
  context.lineTo(24, 16);
  context.lineTo(20, 25);
  context.lineTo(26, 32);
  context.stroke();
  context.fillStyle = '#eafaf6';
  context.fillRect(8, 10, 3, 3);
  context.fillRect(19, 15, 3, 3);
  context.fillRect(11, 27, 2, 2);
  context.fillStyle = '#5fb9b8';
  context.fillRect(28, 4, 2, 6);
  context.fillRect(2, 12, 2, 4);
}

function paintHearth(context) {
  context.fillStyle = '#2a1d1a';
  context.fillRect(0, 0, 32, 32);
  mottle(context, grain(99), '#1d1412', '#3b2822');
  // Iron corners and crossbars holding the fire.
  context.fillStyle = '#171214';
  context.fillRect(0, 0, 32, 3);
  context.fillRect(0, 29, 32, 3);
  context.fillRect(0, 0, 3, 32);
  context.fillRect(29, 0, 3, 32);
  context.fillRect(14, 3, 4, 26);
  context.fillStyle = '#5a2a1c';
  context.fillRect(6, 6, 20, 20);
  const fire = context.createRadialGradient(16, 17, 1, 16, 17, 12);
  fire.addColorStop(0, '#fff2b0');
  fire.addColorStop(0.3, '#ffd166');
  fire.addColorStop(0.62, '#ff8a2b');
  fire.addColorStop(1, '#7d2f16');
  context.fillStyle = fire;
  context.fillRect(6, 6, 20, 20);
  context.fillStyle = '#ffe9a8';
  context.fillRect(13, 9, 3, 9);
  context.fillRect(17, 14, 3, 6);
  flecks(context, grain(100), '#ff7a1e', 10, 2, 0.85);
}

function paintBeaconSide(context) {
  context.fillStyle = '#262231';
  context.fillRect(0, 0, 32, 32);
  mottle(context, grain(111), '#1a1722', '#332e42');
  // A dark iron casing with one tall slit of signal-light.
  context.fillStyle = '#17141f';
  context.fillRect(3, 0, 4, 32);
  context.fillRect(25, 0, 4, 32);
  context.fillStyle = '#3d3749';
  context.fillRect(10, 2, 12, 2);
  context.fillRect(10, 28, 12, 2);
  const slit = context.createLinearGradient(11, 0, 21, 0);
  slit.addColorStop(0, '#8a4a1c');
  slit.addColorStop(0.4, '#ffb347');
  slit.addColorStop(0.6, '#ffe3a0');
  slit.addColorStop(1, '#a8581f');
  context.fillStyle = slit;
  context.fillRect(11, 5, 10, 22);
  context.fillStyle = 'rgba(255, 243, 190, 0.85)';
  context.fillRect(14, 7, 3, 18);
  context.fillStyle = '#4c4459';
  context.fillRect(7, 12, 2, 2);
  context.fillRect(23, 18, 2, 2);
}

function paintBeaconTop(context) {
  context.fillStyle = '#2b2738';
  context.fillRect(0, 0, 32, 32);
  mottle(context, grain(122), '#211d2c', '#3a344a');
  context.fillStyle = '#17141f';
  context.fillRect(0, 0, 32, 3);
  context.fillRect(0, 29, 32, 3);
  context.fillRect(0, 0, 3, 32);
  context.fillRect(29, 0, 3, 32);
  const bowl = context.createRadialGradient(16, 16, 1, 16, 16, 11);
  bowl.addColorStop(0, '#fff0b8');
  bowl.addColorStop(0.45, '#ffb347');
  bowl.addColorStop(1, '#5c2c17');
  context.fillStyle = bowl;
  context.beginPath();
  context.arc(16, 16, 10, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#3d3749';
  context.fillRect(5, 15, 4, 2);
  context.fillRect(23, 15, 4, 2);
}

function paintBeaconCore(context) {
  context.fillStyle = '#17141f';
  context.fillRect(0, 0, 32, 32);
  const core = context.createRadialGradient(16, 16, 1, 16, 16, 13);
  core.addColorStop(0, '#fff8dc');
  core.addColorStop(0.35, '#ffe08a');
  core.addColorStop(0.7, '#ff9b3d');
  core.addColorStop(1, '#7d3517');
  context.fillStyle = core;
  context.fillRect(3, 3, 26, 26);
  context.strokeStyle = '#ffcf6e';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(8, 8);
  context.lineTo(12, 16);
  context.lineTo(8, 24);
  context.moveTo(24, 8);
  context.lineTo(20, 16);
  context.lineTo(24, 24);
  context.stroke();
}

/** Paint the whole atlas and hand back its canvas for the renderer to upload. */
export function createAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_PX;
  canvas.height = ATLAS_PX;
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = false;
  const painters = [
    paintBasaltTop,
    paintBasaltSide,
    paintAshTop,
    paintAshSide,
    paintCinder,
    paintEmber,
    paintBrick,
    paintLumen,
    paintHearth,
    paintBeaconSide,
    paintBeaconTop,
    paintBeaconCore,
  ];
  painters.forEach((paint, index) => onTile(context, index, paint));
  return canvas;
}
