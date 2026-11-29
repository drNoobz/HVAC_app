/** Turns a building piece's flat faces (`buildingScene.ts`) into three.js geometry: one mesh per finish. */
import * as THREE from 'three';
import type { ShellFace, SurfaceFinish } from '@/domain/buildingScene';

export interface ShellMesh {
  finish: SurfaceFinish;
  geometry: THREE.BufferGeometry;
}

function triangles(face: ShellFace): [number, number, number][] {
  const count = face.outline.length;
  if (count === 4) return [[0, 1, 2], [0, 2, 3]];
  if (count === 3) return [[0, 1, 2]];
  // Flat on its own axes, so the triangles keep the outline's order.
  const flat = face.outline.map(point => new THREE.Vector2(dot(point, face.u), dot(point, face.v)));
  return THREE.ShapeUtils.triangulateShape(flat, []) as [number, number, number][];
}

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function shellGeometry(faces: readonly ShellFace[]): ShellMesh[] {
  const groups = new Map<SurfaceFinish, { position: number[]; normal: number[]; uv: number[]; color: number[] }>();
  for (const face of faces) {
    if (!groups.has(face.finish)) groups.set(face.finish, { position: [], normal: [], uv: [], color: [] });
    const group = groups.get(face.finish)!;
    const normal = new THREE.Vector3(...face.u).cross(new THREE.Vector3(...face.v)).normalize();
    for (const triangle of triangles(face)) {
      for (const index of triangle) {
        const point = face.outline[index];
        group.position.push(...point);
        group.normal.push(normal.x, normal.y, normal.z);
        group.uv.push(dot(point, face.u), dot(point, face.v));
        if (face.alpha) group.color.push(0, 0, 0, face.alpha[index]);
      }
    }
  }
  return [...groups].map(([finish, group]) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(group.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(group.normal, 3));
    if (finish === 'shade') geometry.setAttribute('color', new THREE.Float32BufferAttribute(group.color, 4));
    else geometry.setAttribute('uv', new THREE.Float32BufferAttribute(group.uv, 2));
    return { finish, geometry };
  });
}

/** How far inside its edge an outline runs, so it hides under what stands on that edge (a parapet). */
const EDGE_INSET_M = 0.012;

/** Crisp outlines of the plan-coloured tops: wall tops and roof caps. */
export function shellEdges(faces: readonly ShellFace[]): THREE.BufferGeometry | null {
  const position: number[] = [];
  for (const face of faces) {
    if (face.finish !== 'plan' || face.u[2] !== 0 || face.v[2] !== 0) continue;
    const count = face.outline.length;
    // Tops run counter-clockwise; the undersides of slabs need no outline.
    const area = face.outline.reduce((sum, point, index) => sum + point[0] * face.outline[(index + 1) % count][1] - face.outline[(index + 1) % count][0] * point[1], 0);
    if (area <= 0) continue;
    const inset = face.outline.map((point, index) => {
      const before = face.outline[(index + count - 1) % count];
      const after = face.outline[(index + 1) % count];
      const along = (a: readonly number[], b: readonly number[]) => {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      };
      const d0 = along(before, point);
      const d1 = along(point, after);
      return [point[0] - (d0[1] + d1[1]) * EDGE_INSET_M, point[1] + (d0[0] + d1[0]) * EDGE_INSET_M, point[2]];
    });
    inset.forEach((point, index) => position.push(...point, ...inset[(index + 1) % count]));
  }
  if (position.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  return geometry;
}
