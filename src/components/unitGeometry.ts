/**
 * Turns a unit model's parts (`unitModels.ts`) into three.js geometry: one merged mesh per material, plus its crisp
 * edges. Built once per model and shared by every copy of it, so a project with many units stays cheap to draw.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { UnitMaterial, UnitModel, UnitPart } from '@/domain/unitModels';

export interface UnitGeometry {
  meshes: { material: UnitMaterial; geometry: THREE.BufferGeometry }[];
  edges: THREE.BufferGeometry | null;
}

/** An upright geometry (three's y axis) stood on z, or laid along x. */
function stand(geometry: THREE.BufferGeometry, axis: 'x' | 'y' | 'z'): THREE.BufferGeometry {
  if (axis === 'z') geometry.rotateX(Math.PI / 2);
  if (axis === 'x') geometry.rotateZ(Math.PI / 2);
  return geometry;
}

function place(geometry: THREE.BufferGeometry, part: UnitPart): THREE.BufferGeometry {
  if (part.rot) geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(part.rot[0], part.rot[1], part.rot[2], 'ZYX')));
  if (part.k !== 'prism' && part.k !== 'limb') geometry.translate(part.c[0], part.c[1], part.c[2]);
  return geometry;
}

function prism(part: Extract<UnitPart, { k: 'prism' }>): THREE.BufferGeometry {
  // ExtrudeGeometry draws the outline in x–y and pushes it along z. Both turns below keep it right-handed.
  const depth = Math.abs(part.to - part.from);
  const start = Math.min(part.from, part.to);
  const shape = new THREE.Shape(part.outline.map(([u, v]) => new THREE.Vector2(u, v)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  const basis = new THREE.Matrix4();
  if (part.plane === 'yz') {
    // u → y, v → z, push → x.
    basis.makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
    return geometry.applyMatrix4(basis).translate(start, 0, 0);
  }
  // u → x, v → z, push → −y.
  basis.makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));
  return geometry.applyMatrix4(basis).translate(0, start + depth, 0);
}

/** A tapered bar with round ends. */
function limb(part: Extract<UnitPart, { k: 'limb' }>): THREE.BufferGeometry {
  const a = new THREE.Vector3(...part.a);
  const b = new THREE.Vector3(...part.b);
  const r2 = part.r2 ?? part.r;
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const bar = new THREE.CylinderGeometry(r2, part.r, a.distanceTo(b), 9, 1, true).applyMatrix4(new THREE.Matrix4().compose(mid, turn, new THREE.Vector3(1, 1, 1)));
  return mergeGeometries([bar, new THREE.SphereGeometry(part.r, 9, 5).translate(a.x, a.y, a.z), new THREE.SphereGeometry(r2, 9, 5).translate(b.x, b.y, b.z)].map(plain));
}

function solid(part: UnitPart): THREE.BufferGeometry {
  switch (part.k) {
    case 'box': {
      const bevel = Math.min(part.bevel ?? 0, ...part.s.map(side => side * 0.45));
      return place(bevel > 0.001 ? new RoundedBoxGeometry(part.s[0], part.s[1], part.s[2], 2, bevel) : new THREE.BoxGeometry(part.s[0], part.s[1], part.s[2]), part);
    }
    case 'cyl':
      return place(stand(new THREE.CylinderGeometry(part.r2 ?? part.r, part.r, part.h, part.r > 0.08 ? 32 : 14), part.axis ?? 'z'), part);
    case 'ring':
      return place(new THREE.TorusGeometry(part.r, part.tube, 6, 36), part);
    case 'lathe':
      return place(stand(new THREE.LatheGeometry(part.profile.map(([r, z]) => new THREE.Vector2(r, z)), part.scale ? 18 : 40), 'z').scale(...(part.scale ?? ([1, 1, 1] as const))), part);
    case 'ball':
      return place(new THREE.SphereGeometry(part.r, 12, 8).scale(...(part.scale ?? ([1, 1, 1] as const))), part);
    case 'limb':
      return limb(part);
    case 'prism':
      return prism(part);
  }
}

/** Position and normal only, unindexed, so every kind of geometry merges. */
function plain(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(flat.attributes)) if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
  return flat;
}

function edgesOf(part: UnitPart): THREE.BufferGeometry | null {
  if (part.k === 'box' && part.edge) return new THREE.EdgesGeometry(place(new THREE.BoxGeometry(part.s[0], part.s[1], part.s[2]), part));
  if (part.k === 'prism' && part.edge) return new THREE.EdgesGeometry(prism(part), 10);
  return null;
}

const cache = new Map<string, UnitGeometry>();

export function unitGeometry(model: UnitModel): UnitGeometry {
  const hit = cache.get(model.key);
  if (hit) return hit;
  const byMaterial = new Map<UnitMaterial, THREE.BufferGeometry[]>();
  const lines: THREE.BufferGeometry[] = [];
  for (const part of model.parts) {
    if (!byMaterial.has(part.m)) byMaterial.set(part.m, []);
    byMaterial.get(part.m)!.push(plain(solid(part)));
    const edges = edgesOf(part);
    if (edges) lines.push(edges);
  }
  const result: UnitGeometry = {
    meshes: [...byMaterial].map(([material, list]) => ({ material, geometry: mergeGeometries(list) })),
    edges: lines.length > 0 ? mergeGeometries(lines) : null,
  };
  cache.set(model.key, result);
  return result;
}
