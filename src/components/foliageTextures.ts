/**
 * Leaves, needles and bark, drawn in code: nothing is downloaded. Drawn near white, so SCENE_LOOK's colours and each
 * plant's tint do the colouring in both themes. A foliage sheet holds four sprays; its smaller copies keep the same
 * share of leaf, so crowns do not thin out with distance.
 */
import * as THREE from 'three';

const SHEET = 1024;
const TILE = SHEET / 2;
/** The share of alpha a fragment needs to be leaf. */
export const LEAF_CUT = 0.5;

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Pen = CanvasRenderingContext2D;

/** One pointed leaf from its stalk at (x, y), with a lit half, a shaded half and a midrib. */
function leaf(pen: Pen, x: number, y: number, turn: number, long: number, tone: number, warm: number): void {
  const wide = long * 0.3;
  const color = (k: number) => `rgb(${Math.round(255 * Math.min(1, tone * k * (1 + warm * 0.1)))},${Math.round(255 * Math.min(1, tone * k))},${Math.round(255 * Math.min(1, tone * k * (0.86 - warm * 0.22)))})`;
  pen.save();
  pen.translate(x, y);
  pen.rotate(turn);
  for (const side of [-1, 1]) {
    pen.beginPath();
    pen.moveTo(0, 0);
    pen.bezierCurveTo(long * 0.22, side * wide, long * 0.65, side * wide * 0.95, long, 0);
    pen.closePath();
    pen.fillStyle = color(side < 0 ? 1 : 0.84);
    pen.fill();
  }
  pen.strokeStyle = color(1.04);
  pen.lineWidth = Math.max(1, long * 0.03);
  pen.beginPath();
  pen.moveTo(-long * 0.12, 0);
  pen.lineTo(long * 0.92, 0);
  pen.stroke();
  pen.restore();
}

/** A spray of leaves on a few twigs, round in outline and open at the rim. */
function leafSpray(pen: Pen, random: () => number): void {
  const mid = TILE / 2;
  const twigs = 9;
  const leaves: { x: number; y: number; turn: number; long: number; depth: number }[] = [];
  pen.strokeStyle = 'rgb(172,160,128)';
  for (let twig = 0; twig < twigs; twig += 1) {
    const way = (twig / twigs) * Math.PI * 2 + random() * 0.6;
    const reach = TILE * (0.3 + random() * 0.1);
    const bend = (random() - 0.5) * 0.9;
    pen.lineWidth = 3.5;
    pen.beginPath();
    pen.moveTo(mid, mid);
    for (let step = 1; step <= 8; step += 1) {
      const t = step / 8;
      const at = way + bend * t;
      const x = mid + Math.cos(at) * reach * t;
      const y = mid + Math.sin(at) * reach * t;
      pen.lineTo(x, y);
      if (step < 2) continue;
      for (const side of [-1, 1]) {
        if (random() < 0.12) continue;
        leaves.push({ x, y, turn: at + side * (0.55 + random() * 0.6), long: TILE * (0.085 + random() * 0.05), depth: random() });
      }
      if (step === 8) leaves.push({ x, y, turn: at + (random() - 0.5) * 0.4, long: TILE * 0.13, depth: 1 });
    }
    pen.stroke();
  }
  leaves.sort((a, b) => a.depth - b.depth);
  for (const item of leaves) leaf(pen, item.x, item.y, item.turn, item.long, 0.76 + item.depth * 0.18 + random() * 0.06, random());
}

/** A bough seen flat: a stem up the tile, side twigs swept forward, needles all along them. */
function needleSpray(pen: Pen, random: () => number): void {
  const mid = TILE / 2;
  const needles = (x: number, y: number, way: number, long: number, dense: number) => {
    const count = Math.round(long * dense);
    for (let index = 0; index < count; index += 1) {
      const t = index / count;
      const px = x + Math.cos(way) * long * t;
      const py = y + Math.sin(way) * long * t;
      const side = index % 2 ? 1 : -1;
      const lean = way + side * (0.45 + random() * 0.5);
      const size = TILE * (0.026 + random() * 0.014);
      const tone = 0.68 + random() * 0.32;
      pen.strokeStyle = `rgb(${Math.round(232 * tone)},${Math.round(255 * tone)},${Math.round(226 * tone)})`;
      pen.lineWidth = 3.4;
      pen.beginPath();
      pen.moveTo(px, py);
      pen.lineTo(px + Math.cos(lean) * size, py + Math.sin(lean) * size);
      pen.stroke();
    }
  };
  const stem = (x: number, y: number, way: number, long: number, wide: number) => {
    pen.strokeStyle = 'rgb(140,122,96)';
    pen.lineWidth = wide;
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x + Math.cos(way) * long, y + Math.sin(way) * long);
    pen.stroke();
  };
  // Canvas rows run down: the tip is at the top of the tile.
  const up = -Math.PI / 2;
  stem(mid, TILE - 4, up, TILE * 0.9, 5);
  const pairs = 15;
  for (let pair = 0; pair < pairs; pair += 1) {
    const t = pair / pairs;
    const y = TILE - 8 - TILE * 0.84 * t;
    for (const side of [-1, 1]) {
      const long = TILE * 0.46 * (1 - t) ** 0.75 * Math.min(1, 0.45 + t * 3) * (0.8 + random() * 0.25) + TILE * 0.03;
      const way = up + side * (0.82 + random() * 0.22);
      const reach = Math.min(long, (mid - 12) / Math.abs(Math.cos(way)));
      stem(mid, y, way, reach * 0.94, 2.4);
      needles(mid, y, way, reach * 0.96, 0.42);
      for (const part of [0.4, 0.7]) {
        const x2 = mid + Math.cos(way) * reach * part;
        const y2 = y + Math.sin(way) * reach * part;
        needles(x2, y2, way - side * 0.6, reach * 0.26, 0.42);
      }
    }
  }
  needles(mid, TILE - 8, up, TILE * 0.9, 0.5);
}

/** The sheet's pixels, with every see-through pixel given the mean leaf colour so no edge goes dark. */
function pixels(draw: (pen: Pen, random: () => number) => void, seed: number): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SHEET;
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  pen.lineCap = 'round';
  for (let tile = 0; tile < 4; tile += 1) {
    pen.save();
    pen.beginPath();
    pen.rect((tile % 2) * TILE, Math.floor(tile / 2) * TILE, TILE, TILE);
    pen.clip();
    pen.translate((tile % 2) * TILE, Math.floor(tile / 2) * TILE);
    draw(pen, seeded(seed + tile * 101));
    pen.restore();
  }
  const data = pen.getImageData(0, 0, SHEET, SHEET).data;
  const sum = [0, 0, 0];
  let weight = 0;
  for (let at = 0; at < data.length; at += 4) {
    const a = data[at + 3];
    for (let k = 0; k < 3; k += 1) sum[k] += data[at + k] * a;
    weight += a;
  }
  const mean = sum.map(value => value / Math.max(1, weight));
  for (let at = 0; at < data.length; at += 4) if (data[at + 3] < 8) for (let k = 0; k < 3; k += 1) data[at + k] = mean[k];
  return data;
}

/** The share of pixels that would be drawn as leaf when alpha is scaled by `scale`. */
function coverage(data: Uint8ClampedArray, scale: number): number {
  let count = 0;
  for (let at = 3; at < data.length; at += 4) if (data[at] * scale >= LEAF_CUT * 255) count += 1;
  return count / (data.length / 4);
}

function smaller(data: Uint8ClampedArray, size: number, cover: number): Uint8ClampedArray {
  const half = size / 2;
  const made = new Uint8ClampedArray(half * half * 4);
  for (let y = 0; y < half; y += 1) {
    for (let x = 0; x < half; x += 1) {
      const sum = [0, 0, 0, 0];
      let weight = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const at = ((y * 2 + dy) * size + x * 2 + dx) * 4;
        const a = data[at + 3] + 1;
        weight += a;
        for (let k = 0; k < 3; k += 1) sum[k] += data[at + k] * a;
        sum[3] += data[at + 3];
      }
      const to = (y * half + x) * 4;
      for (let k = 0; k < 3; k += 1) made[to + k] = sum[k] / weight;
      made[to + 3] = sum[3] / 4;
    }
  }
  if (half >= 4) {
    let low = 0.5;
    let high = 6;
    for (let step = 0; step < 9; step += 1) {
      const middle = (low + high) / 2;
      if (coverage(made, middle) < cover) low = middle;
      else high = middle;
    }
    for (let at = 3; at < made.length; at += 4) made[at] = made[at] * high;
  }
  return made;
}

function sheet(draw: (pen: Pen, random: () => number) => void, seed: number): THREE.Texture {
  const full = pixels(draw, seed);
  const cover = coverage(full, 1);
  const levels: { data: Uint8ClampedArray; width: number; height: number }[] = [{ data: full, width: SHEET, height: SHEET }];
  for (let size = SHEET; size > 1; size /= 2) levels.push({ data: smaller(levels[levels.length - 1].data, size, cover), width: size / 2, height: size / 2 });
  const made = new THREE.DataTexture(new Uint8Array(full), SHEET, SHEET, THREE.RGBAFormat);
  made.mipmaps = levels.map(level => ({ data: new Uint8Array(level.data), width: level.width, height: level.height })) as unknown as typeof made.mipmaps;
  made.generateMipmaps = false;
  made.magFilter = THREE.LinearFilter;
  made.minFilter = THREE.LinearMipmapLinearFilter;
  made.anisotropy = 4;
  made.colorSpace = THREE.SRGBColorSpace;
  made.needsUpdate = true;
  return made;
}

/** Ridged bark: long dark furrows, broken up. One repeat is 0.6 m round by 1.2 m up. */
function bark(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const pen = canvas.getContext('2d')!;
  const random = seeded(77);
  pen.fillStyle = 'rgb(205,200,194)';
  pen.fillRect(0, 0, 256, 512);
  for (let index = 0; index < 900; index += 1) {
    const x = random() * 256;
    const y = random() * 512;
    const long = 14 + random() * 60;
    const tone = random() < 0.62 ? 90 + random() * 60 : 215 + random() * 40;
    pen.strokeStyle = `rgba(${tone},${tone * 0.97},${tone * 0.93},${0.25 + random() * 0.45})`;
    pen.lineWidth = 1.5 + random() * 4;
    for (const ox of [0, 256, -256]) {
      for (const oy of [0, -512]) {
        pen.beginPath();
        pen.moveTo(x + ox, y + oy);
        pen.quadraticCurveTo(x + ox + (random() - 0.5) * 3 + Math.sin(index) * 6, y + oy + long / 2, x + ox + Math.sin(index * 3) * 4, y + oy + long);
        pen.stroke();
      }
    }
  }
  const made = new THREE.CanvasTexture(canvas);
  made.wrapS = THREE.RepeatWrapping;
  made.wrapT = THREE.RepeatWrapping;
  made.anisotropy = 4;
  made.colorSpace = THREE.SRGBColorSpace;
  return made;
}

export type FoliageKind = 'leaf' | 'needle' | 'bark';

const cache = new Map<FoliageKind, THREE.Texture>();

export function foliageTexture(kind: FoliageKind): THREE.Texture {
  const hit = cache.get(kind);
  if (hit) return hit;
  const made = kind === 'leaf' ? sheet(leafSpray, 11) : kind === 'needle' ? sheet(needleSpray, 23) : bark();
  cache.set(kind, made);
  return made;
}
