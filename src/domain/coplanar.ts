/**
 * Two faces of different materials in one plane flicker in 3D (z-fighting). This moves the smaller one out by a hair, so
 * the detail shows on top of the panel it sits on. Where two parts meet face to face it moves into the other, out of
 * sight: glass on a panel would show both. Works on whole part lists, so no model has to look out for it.
 */
import type { UnitPart } from './unitModels';

/** How far one face is moved off another: well under anything drawn, well over what the depth buffer mixes up. */
const STEP_M = 0.0008;
/** Faces closer than this are taken as one plane. */
const SAME_M = 0.0005;
/** Faces that only touch along their edges do not flicker. */
const TOUCH_M = 0.002;

interface Face {
  part: number;
  axis: 0 | 1 | 2;
  sign: 1 | -1;
  at: number;
  /** Extent on the other two axes. */
  lo: [number, number];
  hi: [number, number];
  fixed: boolean;
}

const others = (axis: number): [number, number] => (axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1]);

function facesOf(part: UnitPart, index: number): Face[] {
  const pair = (axis: 0 | 1 | 2, from: number, to: number, lo: [number, number], hi: [number, number], fixed = false): Face[] => [
    { part: index, axis, sign: -1, at: from, lo, hi, fixed },
    { part: index, axis, sign: 1, at: to, lo, hi, fixed },
  ];
  if (part.rot) return [];
  if (part.k === 'box') {
    return ([0, 1, 2] as const).flatMap(axis => {
      const [u, v] = others(axis);
      const { c, s } = part;
      return pair(axis, c[axis] - s[axis] / 2, c[axis] + s[axis] / 2, [c[u] - s[u] / 2, c[v] - s[v] / 2], [c[u] + s[u] / 2, c[v] + s[v] / 2]);
    });
  }
  if (part.k === 'cyl') {
    const axis = part.axis === 'x' ? 0 : part.axis === 'y' ? 1 : 2;
    const [u, v] = others(axis);
    const r = Math.max(part.r, part.r2 ?? part.r);
    return pair(axis, part.c[axis] - part.h / 2, part.c[axis] + part.h / 2, [part.c[u] - r, part.c[v] - r], [part.c[u] + r, part.c[v] + r]);
  }
  if (part.k === 'prism') {
    const along = part.plane === 'xz' ? 1 : 0;
    const flat = part.plane === 'xz' ? 0 : 1;
    const us = part.outline.map(point => point[0]);
    const vs = part.outline.map(point => point[1]);
    const ends: [number, number] = [Math.min(part.from, part.to), Math.max(part.from, part.to)];
    const faces = pair(along, ends[0], ends[1], [Math.min(...us), Math.min(...vs)], [Math.max(...us), Math.max(...vs)], true);
    // Its level and upright sides.
    part.outline.forEach(([u0, v0], i) => {
      const [u1, v1] = part.outline[(i + 1) % part.outline.length];
      if (Math.abs(v1 - v0) < 1e-6 && Math.abs(u1 - u0) > TOUCH_M) {
        const sign = v0 >= (Math.min(...vs) + Math.max(...vs)) / 2 ? 1 : -1;
        const span: [number, number] = [Math.min(u0, u1), Math.max(u0, u1)];
        faces.push({ part: index, axis: 2, sign, at: v0, lo: flat === 0 ? [span[0], ends[0]] : [ends[0], span[0]], hi: flat === 0 ? [span[1], ends[1]] : [ends[1], span[1]], fixed: true });
      } else if (Math.abs(u1 - u0) < 1e-6 && Math.abs(v1 - v0) > TOUCH_M) {
        const sign = u0 >= (Math.min(...us) + Math.max(...us)) / 2 ? 1 : -1;
        const span: [number, number] = [Math.min(v0, v1), Math.max(v0, v1)];
        faces.push({ part: index, axis: flat, sign, at: u0, lo: [ends[0], span[0]], hi: [ends[1], span[1]], fixed: true });
      }
    });
    return faces;
  }
  return [];
}

const area = (face: Face) => (face.hi[0] - face.lo[0]) * (face.hi[1] - face.lo[1]);

/** The same parts, with no two faces of different materials in one plane. */
export function separateFaces(parts: readonly UnitPart[]): UnitPart[] {
  const result = [...parts];
  const byAxis = new Map<number, Face[]>();
  parts.forEach((part, index) => {
    for (const face of facesOf(part, index)) {
      if (!byAxis.has(face.axis)) byAxis.set(face.axis, []);
      byAxis.get(face.axis)!.push(face);
    }
  });
  for (const faces of byAxis.values()) {
    const placed: Face[] = [];
    // Big panels stay where they are; what sits on them moves. Of two alike, the one listed later is on top.
    faces.sort((a, b) => Number(b.fixed) - Number(a.fixed) || (Math.abs(area(b) - area(a)) > 1e-6 ? area(b) - area(a) : a.part - b.part));
    for (const face of faces) {
      const clashes = (at: number) =>
        placed.some(
          other =>
            parts[other.part].m !== parts[face.part].m &&
            Math.abs(other.at - at) < SAME_M &&
            [0, 1].every(k => Math.min(other.hi[k], face.hi[k]) - Math.max(other.lo[k], face.lo[k]) > TOUCH_M),
        );
      let out = 0;
      while (!face.fixed && out < STEP_M * 6 && clashes(face.at + face.sign * out)) out += STEP_M;
      if (out > 0) {
        const part = result[face.part];
        if (part.k === 'box') {
          const s: typeof part.s = [...part.s];
          const c: typeof part.c = [...part.c];
          s[face.axis] += out;
          c[face.axis] += (face.sign * out) / 2;
          result[face.part] = { ...part, s, c };
        } else if (part.k === 'cyl') {
          const c: typeof part.c = [...part.c];
          c[face.axis] += (face.sign * out) / 2;
          result[face.part] = { ...part, h: part.h + out, c };
        }
      }
      placed.push(out > 0 ? { ...face, at: face.at + face.sign * out } : face);
    }
  }
  return result;
}
