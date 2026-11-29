/**
 * Building material patterns, drawn in code at true scale: brick courses, block, tiles, boards, seams. Nothing is
 * downloaded. Each finish is drawn once per theme, in the two colours SCENE_LOOK gives it, with a matching relief map.
 */
import * as THREE from 'three';
import type { SurfaceFinish } from '@/domain/buildingScene';

export type PatternFinish = Exclude<SurfaceFinish, 'plan' | 'shade'>;

export interface SurfaceLook {
  /** Main colour, and the colour of joints, grout, ribs or flecks. */
  color: number;
  joint: number;
  roughness: number;
  metalness: number;
  /** How deep the relief reads. */
  relief: number;
}

export interface SurfaceMaps {
  map: THREE.Texture;
  bumpMap: THREE.Texture;
}

interface Pen {
  /** Pattern size, metres. */
  w: number;
  h: number;
  /** A filled rectangle in metres from the lower left; `light` shifts the colour, `height` is 0 (deep) to 1. */
  rect: (x: number, y: number, w: number, h: number, color: string, height: number) => void;
  /** Fine mottling over everything. */
  speckle: (count: number, size: number, strength: number, height?: number) => void;
  base: string;
  joint: string;
  /** The main colour, lighter or darker at random by up to `amount`. */
  vary: (amount: number) => string;
  random: () => number;
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Units in courses, every other course shifted by half. */
function courses(pen: Pen, unitW: number, unitH: number, gap: number, vary: number, bond = 0.5): void {
  pen.rect(0, 0, pen.w, pen.h, pen.joint, 0.25);
  const rows = Math.round(pen.h / unitH);
  const columns = Math.round(pen.w / unitW);
  for (let row = 0; row < rows; row += 1) {
    const shift = (row % 2) * unitW * bond;
    for (let column = 0; column < columns; column += 1) {
      const color = pen.vary(vary);
      const height = 0.8 + pen.random() * 0.2;
      const x = column * unitW + shift + gap / 2;
      pen.rect(x, row * unitH + gap / 2, unitW - gap, unitH - gap, color, height);
      if (x + unitW - gap > pen.w) pen.rect(x - pen.w, row * unitH + gap / 2, unitW - gap, unitH - gap, color, height);
    }
  }
}

/** Upright ribs: each a bright crown between two flanks. */
function ribs(pen: Pen, pitch: number, rib: number): void {
  pen.rect(0, 0, pen.w, pen.h, pen.base, 0.2);
  for (let x = pitch / 2; x < pen.w; x += pitch) {
    pen.rect(x - rib, 0, rib * 0.6, pen.h, pen.joint, 0.5);
    pen.rect(x - rib * 0.4, 0, rib * 0.8, pen.h, pen.base, 1);
    pen.rect(x + rib * 0.4, 0, rib * 0.6, pen.h, pen.joint, 0.5);
  }
}

const PATTERNS: Record<PatternFinish, { w: number; h: number; draw: (pen: Pen) => void }> = {
  brick: {
    w: 1.6256,
    h: 1.0836,
    draw: pen => {
      courses(pen, 0.2032, 0.0677, 0.0105, 0.1);
      pen.speckle(4000, 0.005, 0.1);
    },
  },
  block: {
    w: 1.6256,
    h: 0.8128,
    draw: pen => {
      courses(pen, 0.4064, 0.2032, 0.011, 0.05);
      pen.speckle(5000, 0.006, 0.09);
    },
  },
  precast: {
    w: 3,
    h: 3,
    draw: pen => {
      pen.rect(0, 0, 3, 3, pen.base, 0.8);
      pen.speckle(6000, 0.02, 0.05);
      pen.rect(0, 0, 0.02, 3, pen.joint, 0.1);
      pen.rect(0, 0.75, 3, 0.012, pen.joint, 0.4);
    },
  },
  stucco: {
    w: 1.6,
    h: 1.6,
    draw: pen => {
      pen.rect(0, 0, 1.6, 1.6, pen.base, 0.5);
      pen.speckle(16000, 0.009, 0.08, 0.5);
    },
  },
  ribbed: { w: 0.6096, h: 0.6096, draw: pen => ribs(pen, 0.2032, 0.032) },
  imp: {
    w: 1.0668,
    h: 1.0668,
    draw: pen => {
      pen.rect(0, 0, pen.w, pen.h, pen.base, 0.8);
      for (let x = 0.0889; x < pen.w; x += 0.1778) pen.rect(x, 0, 0.004, pen.h, pen.joint, 0.7);
      pen.rect(0, 0, 0.018, pen.h, pen.joint, 0.1);
    },
  },
  coolerPanel: {
    w: 1.1684,
    h: 1.1684,
    draw: pen => {
      pen.rect(0, 0, pen.w, pen.h, pen.base, 0.7);
      pen.speckle(9000, 0.011, 0.05, 0.3);
      pen.rect(0, 0, 0.01, pen.h, pen.joint, 0.1);
    },
  },
  gypsum: {
    w: 1.2,
    h: 1.2,
    draw: pen => {
      pen.rect(0, 0, 1.2, 1.2, pen.base, 0.5);
      pen.speckle(5000, 0.012, 0.018, 0.1);
    },
  },
  trim: { w: 1, h: 1, draw: pen => pen.rect(0, 0, 1, 1, pen.base, 0.5) },
  carpet: {
    w: 0.9,
    h: 0.9,
    draw: pen => {
      pen.rect(0, 0, 0.9, 0.9, pen.base, 0.5);
      pen.speckle(26000, 0.008, 0.2, 0.6);
    },
  },
  tile: {
    w: 1.2192,
    h: 1.2192,
    draw: pen => {
      courses(pen, 0.3048, 0.3048, 0.007, 0.06, 0);
      pen.speckle(2500, 0.012, 0.04);
    },
  },
  vinyl: {
    w: 1.2192,
    h: 1.2192,
    draw: pen => {
      courses(pen, 0.3048, 0.3048, 0.0025, 0.05, 0);
      pen.speckle(7000, 0.007, 0.09);
    },
  },
  hardwood: {
    w: 1.9,
    h: 0.664,
    draw: pen => {
      pen.rect(0, 0, pen.w, pen.h, pen.joint, 0.2);
      for (let row = 0; row < 8; row += 1) {
        const cutAt = 0.3 + pen.random() * 1.3;
        for (const [x, width] of [[0, cutAt], [cutAt, pen.w - cutAt]] as const) {
          pen.rect(x + 0.001, row * 0.083 + 0.001, width - 0.002, 0.081, pen.vary(0.12), 0.8);
          for (let grain = 0; grain < 5; grain += 1) pen.rect(x + pen.random() * width * 0.6, row * 0.083 + pen.random() * 0.075, width * 0.35, 0.0025, pen.vary(0.18), 0.75);
        }
      }
    },
  },
  concrete: {
    w: 3,
    h: 3,
    draw: pen => {
      pen.rect(0, 0, 3, 3, pen.base, 0.5);
      pen.speckle(700, 0.14, 0.02, 0);
      pen.speckle(9000, 0.012, 0.04, 0.2);
    },
  },
  plywood: {
    w: 2.4384,
    h: 2.4384,
    draw: pen => {
      for (const row of [0, 1]) pen.rect(0, row * 1.2192, 2.4384, 1.2192, pen.vary(0.06), 0.7);
      for (let grain = 0; grain < 260; grain += 1) pen.rect(pen.random() * 2.2, pen.random() * 2.43, 0.25 + pen.random() * 0.4, 0.005, pen.vary(0.12), 0.68);
      pen.rect(0, 0, 2.4384, 0.006, pen.joint, 0.2);
      pen.rect(0, 1.2192, 2.4384, 0.006, pen.joint, 0.2);
      pen.rect(0, 0, 0.006, 1.2192, pen.joint, 0.2);
      pen.rect(1.2192, 1.2192, 0.006, 1.2192, pen.joint, 0.2);
    },
  },
  floorPanel: {
    w: 0.96,
    h: 0.96,
    draw: pen => {
      pen.rect(0, 0, pen.w, pen.h, pen.base, 0.4);
      for (let y = 0; y < 12; y += 1) {
        for (let x = 0; x < 12; x += 1) pen.rect(x * 0.08 + 0.02, y * 0.08 + 0.02, (x + y) % 2 ? 0.04 : 0.012, (x + y) % 2 ? 0.012 : 0.04, pen.joint, 0.9);
      }
    },
  },
  acoustic: {
    w: 1.2192,
    h: 1.2192,
    draw: pen => {
      pen.rect(0, 0, pen.w, pen.h, pen.base, 0.4);
      pen.speckle(9000, 0.006, 0.14, 0.4);
      for (const at of [0, 0.6096]) {
        pen.rect(at, 0, 0.022, pen.h, pen.joint, 1);
        pen.rect(0, at, pen.w, 0.022, pen.joint, 1);
      }
    },
  },
  deck: { w: 0.6096, h: 0.6096, draw: pen => ribs(pen, 0.1524, 0.04) },
  membrane: {
    w: 3.6,
    h: 3.6,
    draw: pen => {
      pen.rect(0, 0, 3.6, 3.6, pen.base, 0.5);
      pen.speckle(7000, 0.012, 0.02, 0.1);
      for (const at of [0, 1.8]) {
        pen.rect(0, at, 3.6, 0.05, pen.vary(0.02), 0.9);
        pen.rect(0, at, 3.6, 0.012, pen.joint, 0.2);
      }
    },
  },
  seam: {
    w: 0.9144,
    h: 0.9144,
    draw: pen => {
      pen.rect(0, 0, pen.w, pen.h, pen.base, 0.2);
      for (const at of [0.2286, 0.6858]) {
        pen.rect(at - 0.02, 0, 0.02, pen.h, pen.joint, 0.4);
        pen.rect(at, 0, 0.022, pen.h, pen.base, 1);
        pen.rect(at + 0.022, 0, 0.014, pen.h, pen.joint, 0.4);
      }
    },
  },
  shingle: {
    w: 0.96,
    h: 0.56,
    draw: pen => {
      courses(pen, 0.32, 0.14, 0.008, 0.14);
      pen.speckle(6000, 0.006, 0.12);
    },
  },
  grass: {
    w: 6,
    h: 6,
    draw: pen => {
      pen.rect(0, 0, 6, 6, pen.base, 0.5);
      // Blades: short strokes of the two greens, then fine mottling.
      for (let index = 0; index < 26000; index += 1) {
        pen.rect(pen.random() * 6, pen.random() * 6, 0.012 + pen.random() * 0.012, 0.04 + pen.random() * 0.06, pen.random() < 0.3 ? pen.joint : pen.vary(0.1), 0.35 + pen.random() * 0.5);
      }
      pen.speckle(5000, 0.03, 0.08);
    },
  },
  soil: {
    w: 2,
    h: 2,
    draw: pen => {
      pen.rect(0, 0, 2, 2, pen.joint, 0.3);
      for (let index = 0; index < 5200; index += 1) pen.rect(pen.random() * 2, pen.random() * 2, 0.02 + pen.random() * 0.05, 0.01 + pen.random() * 0.015, pen.vary(0.2), 0.4 + pen.random() * 0.6);
    },
  },
  gravel: {
    w: 2,
    h: 2,
    draw: pen => {
      pen.rect(0, 0, 2, 2, pen.joint, 0.2);
      for (let index = 0; index < 9000; index += 1) {
        const size = 0.014 + pen.random() * 0.02;
        pen.rect(pen.random() * 2, pen.random() * 2, size, size * (0.7 + pen.random() * 0.4), pen.vary(0.2), 0.5 + pen.random() * 0.5);
      }
    },
  },
  water: {
    w: 5,
    h: 5,
    draw: pen => {
      pen.rect(0, 0, 5, 5, pen.base, 0.5);
      for (let index = 0; index < 900; index += 1) pen.rect(pen.random() * 5, pen.random() * 5, 0.2 + pen.random() * 0.5, 0.012, pen.random() < 0.25 ? pen.joint : pen.vary(0.06), 0.4 + pen.random() * 0.3);
    },
  },
  asphalt: {
    w: 3,
    h: 3,
    draw: pen => {
      pen.rect(0, 0, 3, 3, pen.base, 0.5);
      pen.speckle(26000, 0.012, 0.16);
      pen.speckle(500, 0.02, 0.22);
    },
  },
  paving: {
    w: 3,
    h: 3,
    draw: pen => {
      for (const x of [0, 1.5]) for (const y of [0, 1.5]) pen.rect(x, y, 1.5, 1.5, pen.vary(0.03), 0.9);
      pen.speckle(9000, 0.012, 0.08);
      for (const at of [0, 1.5]) {
        pen.rect(at, 0, 0.014, 3, pen.joint, 0);
        pen.rect(0, at, 3, 0.014, pen.joint, 0);
      }
    },
  },
  marking: {
    w: 1,
    h: 1,
    draw: pen => {
      pen.rect(0, 0, 1, 1, pen.base, 0.5);
      pen.speckle(3000, 0.012, 0.1);
    },
  },
};

const PX = 1024;

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** A colour lighter (+) or darker (−) by a share. */
function shade(color: number, amount: number): string {
  const mixed = new THREE.Color(color);
  mixed.lerp(new THREE.Color(amount >= 0 ? 0xffffff : 0x000000), Math.abs(amount));
  return `#${mixed.getHexString()}`;
}

function texture(canvas: HTMLCanvasElement, w: number, h: number, color: boolean): THREE.Texture {
  const made = new THREE.CanvasTexture(canvas);
  made.wrapS = THREE.RepeatWrapping;
  made.wrapT = THREE.RepeatWrapping;
  // Faces carry their own distances in metres.
  made.repeat.set(1 / w, 1 / h);
  made.anisotropy = 16;
  if (color) made.colorSpace = THREE.SRGBColorSpace;
  return made;
}

const cache = new Map<string, SurfaceMaps>();

export function surfaceMaps(finish: PatternFinish, look: SurfaceLook): SurfaceMaps {
  const key = `${finish}|${look.color}|${look.joint}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const pattern = PATTERNS[finish];
  const colors = document.createElement('canvas');
  const heights = document.createElement('canvas');
  colors.width = colors.height = heights.width = heights.height = PX;
  const ink = colors.getContext('2d')!;
  const deep = heights.getContext('2d')!;
  const sx = PX / pattern.w;
  const sy = PX / pattern.h;
  const random = seeded(finish.length * 7919 + finish.charCodeAt(0));
  const base = hex(look.color);
  const rect: Pen['rect'] = (x, y, w, h, color, height) => {
    // Canvas rows run down; the pattern's run up.
    const box = [x * sx, PX - (y + h) * sy, w * sx, h * sy] as const;
    ink.fillStyle = color;
    ink.fillRect(...box);
    const grey = Math.round(height * 255);
    deep.fillStyle = `rgb(${grey},${grey},${grey})`;
    deep.fillRect(...box);
  };
  const speckle: Pen['speckle'] = (count, size, strength, height = 0.25) => {
    for (let index = 0; index < count; index += 1) {
      const x = random() * PX;
      const y = random() * PX;
      const s = size * (0.4 + random() * 0.9);
      const tone = random() < 0.5 ? 0 : 255;
      const strong = strength * random();
      // Drawn again across the edges, so the pattern repeats without a seam.
      for (const ox of x > PX - s * sx ? [0, -PX] : [0]) {
        for (const oy of y > PX - s * sy ? [0, -PX] : [0]) {
          ink.fillStyle = `rgba(${tone},${tone},${tone},${strong})`;
          ink.fillRect(x + ox, y + oy, s * sx, s * sy);
          if (height > 0) {
            deep.fillStyle = `rgba(${tone},${tone},${tone},${height * random()})`;
            deep.fillRect(x + ox, y + oy, s * sx, s * sy);
          }
        }
      }
    }
  };
  pattern.draw({ w: pattern.w, h: pattern.h, rect, speckle, base, joint: hex(look.joint), random, vary: amount => shade(look.color, (random() * 2 - 1) * amount) });
  const maps = { map: texture(colors, pattern.w, pattern.h, true), bumpMap: texture(heights, pattern.w, pattern.h, false) };
  cache.set(key, maps);
  return maps;
}

/** A soft round patch, strong in the middle and gone at its edge. */
export function softDisc(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ink = canvas.getContext('2d')!;
  const gradient = ink.createRadialGradient(128, 128, 40, 128, 128, 128);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.35, '#dddddd');
  gradient.addColorStop(1, '#000000');
  ink.fillStyle = gradient;
  ink.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}
