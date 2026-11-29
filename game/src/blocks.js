// The reach's materials: what each voxel is, whether it stops you or light, which tile of the atlas
// paints each face, and which four the walker carries. Nothing here is borrowed: basalt, ash, cinder
// and the fire-born blocks are Emberreach's own.

export const AIR = 0;
export const BASALT = 1;
export const ASH = 2;
export const CINDER = 3;
export const EMBER = 4;
export const BASALT_BRICK = 5;
export const LUMEN = 6;
export const HEARTH = 7;
export const BEACON = 8;
export const BEACON_LIT = 9;

/** Tile numbers in the 4 x 4 texture atlas painted by textures.js. */
export const TILE = {
  basaltTop: 0,
  basaltSide: 1,
  ashTop: 2,
  ashSide: 3,
  cinder: 4,
  ember: 5,
  brick: 6,
  lumen: 7,
  hearth: 8,
  beaconSide: 9,
  beaconTop: 10,
  beaconCore: 11,
};

/**
 * Each block: its name for the HUD, whether it is solid, whether you can see through it, how much
 * light of its own it gives (0 to 1, fed to the shader), and the atlas tile of each face.
 */
export const BLOCKS = [
  { name: 'Air', solid: false, opaque: false, glow: 0, faces: null },
  {
    name: 'Basalt',
    solid: true,
    opaque: true,
    glow: 0,
    faces: { top: TILE.basaltTop, side: TILE.basaltSide, bottom: TILE.basaltTop },
  },
  {
    name: 'Ash',
    solid: true,
    opaque: true,
    glow: 0,
    faces: { top: TILE.ashTop, side: TILE.ashSide, bottom: TILE.basaltTop },
  },
  {
    name: 'Cinder',
    solid: true,
    opaque: true,
    glow: 0.85,
    faces: { top: TILE.cinder, side: TILE.cinder, bottom: TILE.cinder },
  },
  {
    name: 'Emberstone',
    solid: true,
    opaque: true,
    glow: 0.1,
    faces: { top: TILE.ember, side: TILE.ember, bottom: TILE.ember },
  },
  {
    name: 'Basalt Brick',
    solid: true,
    opaque: true,
    glow: 0,
    faces: { top: TILE.brick, side: TILE.brick, bottom: TILE.brick },
  },
  {
    name: 'Lumen',
    solid: true,
    opaque: true,
    glow: 0.62,
    faces: { top: TILE.lumen, side: TILE.lumen, bottom: TILE.lumen },
  },
  {
    name: 'Hearthstone',
    solid: true,
    opaque: true,
    glow: 1,
    faces: { top: TILE.hearth, side: TILE.hearth, bottom: TILE.hearth },
  },
  {
    name: 'Signal',
    solid: true,
    opaque: true,
    glow: 0.45,
    faces: { top: TILE.beaconTop, side: TILE.beaconSide, bottom: TILE.beaconSide },
  },
  {
    name: 'Signal',
    solid: true,
    opaque: true,
    glow: 1,
    faces: { top: TILE.beaconTop, side: TILE.beaconCore, bottom: TILE.beaconSide },
  },
];

/** The four slots of the belt: three endless materials and the hearthstones you must find. */
export const HOTBAR = [EMBER, BASALT_BRICK, LUMEN, HEARTH];

/** A block the walker placed (as opposed to one the reach grew): only these can cool and fade. */
export function isPlacedKind(id) {
  return id === EMBER || id === BASALT_BRICK || id === LUMEN || id === HEARTH;
}

export function isSignalIron(id) {
  return id === BEACON || id === BEACON_LIT;
}

export function isSolid(id) {
  return BLOCKS[id].solid;
}
