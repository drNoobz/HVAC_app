/** How the 3D view looks in each theme: sky, light, and what things are made of. Shared with the small 3D pictures (`modelPictures.ts`). */
import type { Theme } from '@/domain/theme';
import type { UnitMaterial } from '@/domain/unitModels';
import type { PatternFinish, SurfaceLook } from './surfaceTextures';

export interface Finish {
  color: number;
  roughness: number;
  metalness: number;
  /** Lights and hot things shine in their own colour by this much. */
  glow?: number;
  /** See-through materials (glass). */
  opacity?: number;
}

export interface SceneLook {
  background: number;
  /** The sky from overhead down to the horizon, where it meets the background, and the far ground seen while walking. */
  zenith: number;
  horizon: number;
  field: number;
  sky: number;
  groundLight: number;
  light: number;
  sun: number;
  fill: number;
  /** Light from all round while walking inside, where the roof keeps the sun out. */
  indoor: number;
  gridMajor: number;
  gridMinor: number;
  edge: number;
  selectEdge: number;
  /** How strongly units mirror a soft studio around them, so metal reads as metal. */
  reflection: number;
  /** What equipment is made of. 'air' parts take the item's own air colour instead. */
  finishes: Record<Exclude<UnitMaterial, 'air'>, Finish>;
  /** Building materials: main colour and joint colour of each pattern (`surfaceTextures.ts`). */
  surfaces: Record<PatternFinish, SurfaceLook>;
  /** The ground around the building. */
  ground: number;
  /** Corner shading strength: 1 is as modelled. */
  shading: number;
  /** Light bounced onto building materials from all round, so rooms are not gloomy. */
  bounce: number;
}

const surface = (color: number, joint: number, roughness = 0.9, metalness = 0, relief = 1): SurfaceLook => ({ color, joint, roughness, metalness, relief });
export const finish = (color: number, roughness: number, metalness: number): Finish => ({ color, roughness, metalness });

/** The colour of a user's own model, held back as the app's own finishes are so white casings don't glare. */
export function paintOf(tint: string, theme: Theme): Finish {
  const keep = theme === 'light' ? 0.86 : 0.76;
  const rgb = parseInt(tint.slice(1), 16);
  const part = (shift: number) => Math.round(((rgb >> shift) & 255) * keep) << shift;
  return finish(part(16) | part(8) | part(0), 0.5, 0.1);
}

/**
 * Sky, light, grid, edges and equipment finishes for each theme. Data colours (rooms, walls, air, loads) are not here:
 * they come from the plan's colours through ink() / wash() and sceneColor(), so they match the plan in both themes.
 */
export const SCENE_LOOK: Record<Theme, SceneLook> = {
  light: {
    background: 0xd7e1e8, zenith: 0x8fb9dc, horizon: 0xe6eef2, field: 0xb9c4ab, sky: 0xf7fafc, groundLight: 0xc5d0d6, light: 1.0, sun: 1.15, fill: 0.3, indoor: 0.75, gridMajor: 0x8aa0ae, gridMinor: 0xbfcbd3, edge: 0x5c6d78, selectEdge: 0xd9843f,
    reflection: 0.5,
    finishes: {
      cabinet: finish(0xa8a79c, 0.5, 0.1),
      panel: finish(0xb3b2a8, 0.48, 0.1),
      base: finish(0x6b7074, 0.55, 0.35),
      galvanized: finish(0xa2a9ad, 0.5, 0.35),
      stainless: finish(0xb2b8bb, 0.4, 0.5),
      aluminum: finish(0xb0b6ba, 0.42, 0.4),
      coil: finish(0x5d6468, 0.6, 0.4),
      dark: finish(0x24292c, 0.85, 0.1),
      motor: finish(0x3c4347, 0.5, 0.35),
      white: finish(0xd0d3d3, 0.45, 0),
      charcoal: finish(0x41474c, 0.45, 0.25),
      copper: finish(0xb06a3c, 0.32, 0.7),
      gas: finish(0xc79a2c, 0.5, 0.15),
      screen: finish(0x2d6f8a, 0.15, 0.2),
      iron: finish(0x2b2d2f, 0.6, 0.3),
      glass: { ...finish(0xa9c6cf, 0.08, 0.1), opacity: 0.28 },
      glow: { ...finish(0xd9581f, 0.6, 0), glow: 0.55 },
      flame: { ...finish(0x3d7fe0, 0.6, 0), glow: 0.7 },
      lamp: { ...finish(0xfff3d6, 0.6, 0), glow: 0.6 },
      wood: finish(0x8f6a45, 0.65, 0),
      food: finish(0xb98038, 0.75, 0),
      greens: finish(0x5f8a45, 0.8, 0),
      knob: finish(0xa83a30, 0.45, 0.05),
      linen: finish(0xd8d6cf, 0.85, 0),
      sand: finish(0xb7a27e, 0.85, 0),
      slate: finish(0x444c57, 0.85, 0),
      brick: finish(0x93493a, 0.85, 0),
      denim: finish(0x3f5574, 0.85, 0),
      skinA: finish(0xdcae8c, 0.7, 0),
      skinB: finish(0xa8744f, 0.7, 0),
      skinC: finish(0x6d4630, 0.7, 0),
      frame: finish(0x4b4640, 0.45, 0.4),
      glazing: { ...finish(0x7fa3ad, 0.06, 0.2), opacity: 0.38 },
      doorPaint: finish(0x77726a, 0.55, 0.05),
      doorFrame: finish(0x5c5852, 0.55, 0.1),
      hair: finish(0x33271f, 0.8, 0),
      leaf: finish(0x7da35c, 0.85, 0),
      leafDark: finish(0x739c57, 0.85, 0),
      leafCore: finish(0x37482a, 1, 0),
      needle: finish(0x6f8f66, 0.9, 0),
      bark: finish(0x8a7868, 1, 0),
      tyre: finish(0x2c2e30, 0.85, 0),
      carGlass: finish(0x3d4d56, 0.15, 0.2),
    },
    ground: 0xf1f4ef,
    shading: 1,
    bounce: 0.2,
    surfaces: {
      brick: surface(0xb06f55, 0xcabfae, 0.92, 0, 0.6),
      block: surface(0xcccbc5, 0xb3b2ab, 0.95, 0, 0.8),
      precast: surface(0xd6d3ca, 0x9d9a93, 0.9, 0, 1.5),
      stucco: surface(0xe6dcc7, 0xcfc5b0, 0.95, 0, 1.5),
      ribbed: surface(0xc3cacc, 0x9ba4a7, 0.55, 0.25, 3),
      imp: surface(0xd6dbdc, 0xb3babd, 0.5, 0.2, 2),
      coolerPanel: surface(0xe0e6e8, 0xadb7bc, 0.45, 0.25, 0.4),
      gypsum: surface(0xf0eee7, 0xe2e0d8, 0.95, 0, 0.3),
      trim: surface(0xfbfaf6, 0xdcdbd5, 0.6, 0, 0),
      carpet: surface(0xa8a39d, 0x8a8680, 1, 0, 1),
      tile: surface(0xd8cebf, 0xa59d90, 0.55, 0, 1.5),
      vinyl: surface(0xdddbd3, 0xbebcb4, 0.6, 0, 0.5),
      hardwood: surface(0xbf8e5c, 0x7d5936, 0.6, 0, 0.6),
      concrete: surface(0xcfcec9, 0xb5b4ae, 0.8, 0, 0.5),
      plywood: surface(0xdcbc8d, 0x9f8259, 0.85, 0, 0.6),
      floorPanel: surface(0xb4babd, 0xc8cdd0, 0.4, 0.4, 1.5),
      acoustic: surface(0xf2f1ec, 0xfbfbf7, 0.95, 0, 1),
      deck: surface(0xaab0b2, 0x80878a, 0.6, 0.3, 3),
      membrane: surface(0xebedea, 0xbcbfbc, 0.85, 0, 0.8),
      seam: surface(0x9aa6ab, 0x6f7b80, 0.5, 0.25, 3),
      shingle: surface(0x6f6a64, 0x4b4742, 0.95, 0, 2),
      grass: surface(0x8fb06a, 0x769a55, 1, 0, 1),
      soil: surface(0x8a6f55, 0x65503c, 1, 0, 2),
      gravel: surface(0xc9c3b6, 0x9d978b, 1, 0, 2),
      water: surface(0x7fb0c4, 0xa6cfdd, 0.12, 0.1, 0.4),
      asphalt: surface(0x8d9194, 0x7c8083, 0.95, 0, 0.6),
      paving: surface(0xd3d0c8, 0xa7a49c, 0.9, 0, 0.8),
      marking: surface(0xf2f1ea, 0xd9d8d0, 0.8, 0, 0),
    },
  },
  dark: {
    background: 0x0c1115, zenith: 0x16263a, horizon: 0x2a3742, field: 0x1c241d, sky: 0xdde6ee, groundLight: 0x33404b, light: 0.95, sun: 1.05, fill: 0.25, indoor: 0.75, gridMajor: 0x3b4a55, gridMinor: 0x222c34, edge: 0x8796a1, selectEdge: 0xd9843f,
    reflection: 0.4,
    finishes: {
      cabinet: finish(0x95958d, 0.5, 0.1),
      panel: finish(0xa2a299, 0.48, 0.1),
      base: finish(0x565c61, 0.55, 0.35),
      galvanized: finish(0x8b9398, 0.5, 0.35),
      stainless: finish(0x9ea5a9, 0.4, 0.5),
      aluminum: finish(0xa5acb0, 0.42, 0.4),
      coil: finish(0x484f54, 0.6, 0.4),
      dark: finish(0x15191c, 0.85, 0.1),
      motor: finish(0x33393d, 0.5, 0.35),
      white: finish(0xb4b9ba, 0.45, 0),
      charcoal: finish(0x3f464b, 0.45, 0.25),
      copper: finish(0xa9683f, 0.32, 0.7),
      gas: finish(0xb58c2a, 0.5, 0.15),
      screen: finish(0x3383a3, 0.15, 0.2),
      iron: finish(0x26292b, 0.6, 0.3),
      glass: { ...finish(0x8fb0ba, 0.08, 0.1), opacity: 0.28 },
      glow: { ...finish(0xd0591f, 0.6, 0), glow: 0.55 },
      flame: { ...finish(0x3d7fe0, 0.6, 0), glow: 0.7 },
      lamp: { ...finish(0xffeec8, 0.6, 0), glow: 0.6 },
      wood: finish(0x7d5d3d, 0.65, 0),
      food: finish(0xa57234, 0.75, 0),
      greens: finish(0x567c40, 0.8, 0),
      knob: finish(0xa83a30, 0.45, 0.05),
      linen: finish(0xb5b4ae, 0.85, 0),
      sand: finish(0x9c8b6c, 0.85, 0),
      slate: finish(0x4a535f, 0.85, 0),
      brick: finish(0x8a4638, 0.85, 0),
      denim: finish(0x435c7f, 0.85, 0),
      skinA: finish(0xc49a7b, 0.7, 0),
      skinB: finish(0x986947, 0.7, 0),
      skinC: finish(0x6a4530, 0.7, 0),
      frame: finish(0x4a4742, 0.45, 0.4),
      glazing: { ...finish(0x6f95a1, 0.06, 0.2), opacity: 0.38 },
      doorPaint: finish(0x6a665f, 0.55, 0.05),
      doorFrame: finish(0x514e49, 0.55, 0.1),
      hair: finish(0x33271f, 0.8, 0),
      leaf: finish(0x5b7848, 0.85, 0),
      leafDark: finish(0x547243, 0.85, 0),
      leafCore: finish(0x232f1b, 1, 0),
      needle: finish(0x4e6749, 0.9, 0),
      bark: finish(0x655749, 1, 0),
      tyre: finish(0x222426, 0.85, 0),
      carGlass: finish(0x1d282e, 0.15, 0.2),
    },
    ground: 0x1b2328,
    shading: 1.5,
    bounce: 0.12,
    surfaces: {
      brick: surface(0x7d4a39, 0x6f675d, 0.92, 0, 0.6),
      block: surface(0x7f7f7b, 0x696965, 0.95, 0, 0.8),
      precast: surface(0x85837d, 0x5b5954, 0.9, 0, 1.5),
      stucco: surface(0x958c7a, 0x7c7464, 0.95, 0, 1.5),
      ribbed: surface(0x777f83, 0x5a6165, 0.55, 0.25, 3),
      imp: surface(0x838a8d, 0x666d71, 0.5, 0.2, 2),
      coolerPanel: surface(0x8d9599, 0x667076, 0.45, 0.25, 0.4),
      gypsum: surface(0x97968f, 0x88877f, 0.95, 0, 0.3),
      trim: surface(0xa5a49e, 0x8f8e88, 0.6, 0, 0),
      carpet: surface(0x5a5754, 0x484542, 1, 0, 1),
      tile: surface(0x7d766b, 0x5b554d, 0.55, 0, 1.5),
      vinyl: surface(0x82807a, 0x6a6862, 0.6, 0, 0.5),
      hardwood: surface(0x7a5938, 0x4d3722, 0.6, 0, 0.6),
      concrete: surface(0x73736f, 0x605f5c, 0.8, 0, 0.5),
      plywood: surface(0x8d7552, 0x614f35, 0.85, 0, 0.6),
      floorPanel: surface(0x788084, 0x8c9498, 0.4, 0.4, 1.5),
      acoustic: surface(0x96958f, 0xa3a29d, 0.95, 0, 1),
      deck: surface(0x737a7d, 0x555b5e, 0.6, 0.3, 3),
      membrane: surface(0x7f8382, 0x616564, 0.85, 0, 0.8),
      seam: surface(0x66727a, 0x495359, 0.5, 0.25, 3),
      shingle: surface(0x4d4a46, 0x33302d, 0.95, 0, 2),
      grass: surface(0x3f5634, 0x334829, 1, 0, 1),
      soil: surface(0x4a3b2d, 0x362a1f, 1, 0, 2),
      gravel: surface(0x68655e, 0x4e4b45, 1, 0, 2),
      water: surface(0x2c4d5b, 0x3f6675, 0.12, 0.1, 0.4),
      asphalt: surface(0x3e4245, 0x34383a, 0.95, 0, 0.6),
      paving: surface(0x64625d, 0x4b4945, 0.9, 0, 0.8),
      marking: surface(0x9c9b94, 0x87867f, 0.8, 0, 0),
    },
  },
};
