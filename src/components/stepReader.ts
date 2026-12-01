'use client';

/**
 * Reads a STEP (.stp, .step) file into triangles, in the browser, with OpenCascade (occt-import-js, loaded only when a
 * file is read; `scripts/copy-step-reader.mjs` puts it in public/step-reader). Nothing is sent anywhere.
 */
import type { ModelMesh } from '@/domain/itemFiles';
import type { UnitMaterial, V3 } from '@/domain/unitModels';
import { SCENE_LOOK } from './sceneLook';

const MOST_BYTES = 80e6;
/** A model with more than this is read again, coarser; with more than MOST it is refused. */
const MANY_TRIANGLES = 120_000;
const MOST_TRIANGLES = 250_000;

interface OcctMesh {
  color?: [number, number, number];
  attributes: { position: { array: number[] }; normal?: { array: number[] } };
  index: { array: number[] };
  brep_faces?: { first: number; last: number; color: [number, number, number] | null }[];
}
interface OcctResult {
  success: boolean;
  meshes?: OcctMesh[];
}

export interface StepModel {
  size: V3;
  triangles: number;
  meshes: ModelMesh[];
}

function run(buffer: Uint8Array, deflection: number, angle: number): Promise<OcctResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker('/step-reader/occt-import-js-worker.js');
    worker.onmessage = event => {
      worker.terminate();
      resolve(event.data as OcctResult);
    };
    worker.onerror = event => {
      event.preventDefault();
      worker.terminate();
      reject(new Error('reader'));
    };
    worker.postMessage({ format: 'step', buffer, params: { linearUnit: 'meter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: deflection, angularDeflection: angle } });
  });
}

const count = (result: OcctResult) => (result.meshes ?? []).reduce((sum, mesh) => sum + mesh.index.array.length / 3, 0);

/** The reader gives linear light. */
const byte = (linear: number): number => Math.round(255 * Math.min(1, Math.max(0, linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055)));

const FINISHES = Object.entries(SCENE_LOOK.light.finishes).filter(([, look]) => look.opacity == null && look.glow == null) as [UnitMaterial, { color: number }][];

/** The app's own materials come back as themselves; another colour is kept as it is. */
function skin(color: readonly number[] | null | undefined): Pick<ModelMesh, 'm' | 'tint'> {
  if (!color) return { m: 'cabinet' };
  const rgb = color.map(byte);
  const own = FINISHES.find(([, look]) => [16, 8, 0].every((shift, k) => Math.abs(((look.color >> shift) & 255) - rgb[k]) <= 1));
  return own ? { m: own[0] } : { m: 'air', tint: `#${rgb.map(value => value.toString(16).padStart(2, '0')).join('')}` };
}

export type StepRead = { ok: true; model: StepModel } | { ok: false; error: string };

export async function readStep(name: string, source: ArrayBuffer): Promise<StepRead> {
  if (source.byteLength > MOST_BYTES) return { ok: false, error: `${name} is ${Math.round(source.byteLength / 1e6)} MB. The most that can be read is ${MOST_BYTES / 1e6} MB: save a simpler version from your CAD program.` };
  if (!new TextDecoder('latin1').decode(source.slice(0, 200)).includes('ISO-10303-21')) return { ok: false, error: `${name} is not a STEP file. In your CAD program, save it as STEP (.stp or .step).` };
  let result: OcctResult;
  try {
    const bytes = new Uint8Array(source);
    result = await run(bytes, 0.002, 0.5);
    if (count(result) > MANY_TRIANGLES) result = await run(bytes, 0.01, 1);
  } catch {
    return { ok: false, error: `${name} could not be read. Save it again as STEP AP214 or AP242 from your CAD program.` };
  }
  const triangles = count(result);
  if (!result.success || triangles === 0) return { ok: false, error: `No solid or surface was found in ${name}. It may hold only lines, or be damaged.` };
  if (triangles > MOST_TRIANGLES) return { ok: false, error: `${name} is too detailed to draw (${triangles.toLocaleString('en-US')} triangles). Save a simplified version, without screws, threads and insides.` };
  const groups = new Map<string, { look: Pick<ModelMesh, 'm' | 'tint'>; position: number[]; normal: number[] }>();
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const mesh of result.meshes!) {
    const index = mesh.index.array;
    const at = mesh.attributes.position.array;
    const normals = mesh.attributes.normal?.array;
    const base = skin(mesh.color);
    const faces = mesh.brep_faces ?? [];
    let next = 0;
    for (let t = 0; t < index.length / 3; t += 1) {
      while (next < faces.length && faces[next].last < t) next += 1;
      const face = faces[next];
      const look = face && face.first <= t && face.color ? skin(face.color) : base;
      const key = `${look.m}|${look.tint ?? ''}`;
      if (!groups.has(key)) groups.set(key, { look, position: [], normal: [] });
      const group = groups.get(key)!;
      const corners = [0, 1, 2].map(k => {
        const i = index[t * 3 + k] * 3;
        return [at[i], at[i + 1], at[i + 2]] as V3;
      });
      const [a, b, c] = corners;
      const flat: V3 = [
        (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
        (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
        (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
      ];
      corners.forEach((p, k) => {
        const i = index[t * 3 + k] * 3;
        group.position.push(...p);
        group.normal.push(...(normals ? [normals[i], normals[i + 1], normals[i + 2]] : flat));
        for (let j = 0; j < 3; j += 1) {
          lo[j] = Math.min(lo[j], p[j]);
          hi[j] = Math.max(hi[j], p[j]);
        }
      });
    }
  }
  const size = hi.map((value, k) => value - lo[k]) as V3;
  if (!size.every(Number.isFinite) || Math.max(...size) < 1e-4) return { ok: false, error: `${name} has no size.` };
  return { ok: true, model: { size, triangles, meshes: [...groups.values()].map(({ look, position, normal }) => ({ ...look, position: new Float32Array(position), normal: new Float32Array(normal) })) } };
}
