/**
 * Turns a unit model's parts (`unitModels.ts`) into three.js geometry: one merged mesh per material, plus its crisp
 * edges. Built once per model and shared by every copy of it, so a project with many units stays cheap to draw.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { separateFaces } from '@/domain/coplanar';
import type { UnitMaterial, UnitModel, UnitPart } from '@/domain/unitModels';

export interface UnitGeometry {
  /** `tint` is a user's model's own colour. */
  meshes: { material: UnitMaterial; tint?: string; geometry: THREE.BufferGeometry }[];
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
  if ('c' in part) geometry.translate(part.c[0], part.c[1], part.c[2]);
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

/** A bent, tapered bar, with distances in metres along and around it for the bark. */
function tube(part: Extract<UnitPart, { k: 'tube' }>): THREE.BufferGeometry {
  const points = part.path.map(point => new THREE.Vector3(...point));
  const { sides, radii } = part;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const side = new THREE.Vector3(1, 0, 0);
  let along = 0;
  points.forEach((point, ring) => {
    const way = points[Math.min(points.length - 1, ring + 1)].clone().sub(points[Math.max(0, ring - 1)]).normalize();
    if (ring > 0) along += point.distanceTo(points[ring - 1]);
    // Carried on from ring to ring, so the tube does not twist.
    side.sub(way.clone().multiplyScalar(side.dot(way)));
    if (side.lengthSq() < 1e-6) side.set(0, 1, 0).sub(way.clone().multiplyScalar(way.y));
    side.normalize();
    const up = way.clone().cross(side);
    for (let turn = 0; turn <= sides; turn += 1) {
      const angle = (turn / sides) * Math.PI * 2;
      const out = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
      position.push(point.x + out.x * radii[ring], point.y + out.y * radii[ring], point.z + out.z * radii[ring]);
      normal.push(out.x, out.y, out.z);
      uv.push((turn / sides) * Math.max(1, Math.round((radii[0] * 2 * Math.PI) / 0.6)), along / 1.2);
    }
  });
  const step = sides + 1;
  for (let ring = 0; ring < points.length - 1; ring += 1) {
    for (let turn = 0; turn < sides; turn += 1) {
      const a = ring * step + turn;
      index.push(a, a + 1, a + step, a + 1, a + step + 1, a + step);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

/** Foliage cards: each shows one spray of the sheet, tinted by the plant and shaded by where it is in the crown. */
function leaves(part: Extract<UnitPart, { k: 'leaves' }>): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  for (const card of part.cards) {
    const start = position.length / 3;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      for (let k = 0; k < 3; k += 1) position.push(card.at[k] + card.u[k] * su + card.v[k] * sv);
      normal.push(...card.n);
      // The sheet's rows run down.
      uv.push(((card.tile % 2) + (su + 1) / 2) / 2, (Math.floor(card.tile / 2) + (1 - sv) / 2) / 2);
      const tone = card.tone * (sv < 0 ? card.inner ?? 1 : 1);
      color.push(part.tint[0] * tone, part.tint[1] * tone, part.tint[2] * tone);
    }
    index.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  return geometry;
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
    case 'tube':
      return tube(part);
    case 'leaves':
      return leaves(part);
    case 'prism':
      return prism(part);
    case 'mesh': {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(part.position, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(part.normal, 3));
      return geometry;
    }
  }
}

/** Position and normal only, unindexed, so every kind of geometry merges. */
function plain(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(flat.attributes)) if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
  return flat;
}

/** A model with more triangles than this shows no outlines: they would cost more than they say. */
const MOST_EDGED = 12_000;

function edgesOf(part: UnitPart): THREE.BufferGeometry | null {
  if (part.k === 'box' && part.edge) return new THREE.EdgesGeometry(place(new THREE.BoxGeometry(part.s[0], part.s[1], part.s[2]), part));
  if (part.k === 'prism' && part.edge) return new THREE.EdgesGeometry(prism(part), 10);
  if (part.k === 'mesh' && part.position.length / 9 < MOST_EDGED) return new THREE.EdgesGeometry(solid(part), 35);
  return null;
}

const cache = new Map<string, UnitGeometry>();

export function unitGeometry(model: UnitModel): UnitGeometry {
  const hit = cache.get(model.key);
  if (hit) return hit;
  const byMaterial = new Map<string, { material: UnitMaterial; tint?: string; list: THREE.BufferGeometry[] }>();
  const lines: THREE.BufferGeometry[] = [];
  for (const part of separateFaces(model.parts)) {
    const tint = part.k === 'mesh' ? part.tint : undefined;
    const skin = `${part.m}|${tint ?? ''}`;
    if (!byMaterial.has(skin)) byMaterial.set(skin, { material: part.m, tint, list: [] });
    byMaterial.get(skin)!.list.push(part.k === 'tube' || part.k === 'leaves' ? solid(part) : plain(solid(part)));
    const edges = edgesOf(part);
    if (edges) lines.push(edges);
  }
  const result: UnitGeometry = {
    meshes: [...byMaterial.values()].map(({ material, tint, list }) => ({ material, tint, geometry: mergeGeometries(list) })),
    edges: lines.length > 0 ? mergeGeometries(lines) : null,
  };
  cache.set(model.key, result);
  return result;
}
