/**
 * Small still pictures of 3D models, for the Library and the inspector. One hidden WebGL canvas draws them all, one at
 * a time, and each is kept as an image, so a page full of them costs no more than a page of images. Loaded only when
 * the first one is wanted (`ItemPictures.tsx`), with three.js.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ItemLook } from '@/domain/itemLooks';
import { sceneColor } from '@/domain/sceneColor';
import { ink, wash, type Theme } from '@/domain/theme';
import type { UnitMaterial } from '@/domain/unitModels';
import { foliageTexture, LEAF_CUT } from './foliageTextures';
import { finish, paintOf, SCENE_LOOK } from './sceneLook';
import { unitGeometry } from './unitGeometry';

/** Drawn at twice the size of the largest place they are shown in. */
export const PICTURE_W = 288;
export const PICTURE_H = 208;
const FOV = 24;
/** Free room kept round the model. */
const MARGIN = 1.06;
/** Kept pictures; the oldest go first. */
const MOST_KEPT = 400;

const PLANT: Partial<Record<UnitMaterial, 'leaf' | 'needle' | 'bark'>> = { leaf: 'leaf', leafDark: 'leaf', needle: 'needle', bark: 'bark' };
/** The studio's up is y; the model's is z. */
const STUDIO_TURN = new THREE.Euler(Math.PI / 2, 0, 0);

let studio: { gl: THREE.WebGLRenderer; env: THREE.Texture } | null = null;
/**
 * Materials kept from picture to picture. Disposing them let three.js free their shader programs, so every picture
 * compiled its shaders again (about 0.1 s each); there are only as many as there are finishes and colours.
 */
const materials = new Map<string, THREE.Material>();

function keptMaterial<T extends THREE.Material>(key: string, make: () => T): T {
  let material = materials.get(key) as T | undefined;
  if (!material) {
    material = make();
    materials.set(key, material);
  }
  return material;
}

function openStudio() {
  if (studio) return studio;
  const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  gl.setPixelRatio(1);
  gl.setSize(PICTURE_W, PICTURE_H, false);
  const generator = new THREE.PMREMGenerator(gl);
  const room = new RoomEnvironment();
  const env = generator.fromScene(room, 0.04).texture;
  generator.dispose();
  room.dispose();
  gl.domElement.addEventListener('webglcontextlost', () => {
    studio = null;
    materials.clear();
  });
  studio = { gl, env };
  return studio;
}

function draw(look: ItemLook, theme: Theme): string {
  const { gl, env } = openStudio();
  const style = SCENE_LOOK[theme];
  const scene = new THREE.Scene();
  for (const part of look.parts) {
    const { meshes, edges } = unitGeometry(part.model);
    const group = new THREE.Group();
    group.position.set(...part.at);
    group.rotation.z = part.yaw;
    for (const { material, tint, geometry } of meshes) {
      const surface = tint ? paintOf(tint, theme) : material === 'air' ? finish(sceneColor(part.fill ? wash(part.color) : ink(part.color)), 0.5, 0.1) : style.finishes[material];
      const plant = PLANT[material];
      const leafy = plant === 'leaf' || plant === 'needle';
      const key = [theme, surface.color, surface.roughness, surface.metalness, surface.glow ?? '', surface.opacity ?? '', plant ?? ''].join('|');
      const skin = keptMaterial(key, () => new THREE.MeshStandardMaterial({
        color: surface.color,
        map: plant ? foliageTexture(plant) : null,
        vertexColors: leafy,
        alphaTest: leafy ? LEAF_CUT : 0,
        roughness: surface.roughness,
        metalness: surface.metalness,
        envMap: leafy ? null : env,
        envMapIntensity: style.reflection,
        envMapRotation: STUDIO_TURN,
        emissive: surface.glow || leafy ? surface.color : 0x000000,
        emissiveIntensity: surface.glow ?? (leafy ? 0.07 : 0),
        transparent: surface.opacity != null,
        opacity: surface.opacity ?? 1,
        depthWrite: surface.opacity == null,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }));
      group.add(new THREE.Mesh(geometry, skin));
    }
    if (edges) {
      const line = keptMaterial(`${theme}|edge`, () => new THREE.LineBasicMaterial({ color: style.edge, transparent: true, opacity: 0.5, depthWrite: false }));
      group.add(new THREE.LineSegments(edges, line));
    }
    scene.add(group);
  }
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(scene, true);
  const center = bounds.getCenter(new THREE.Vector3());

  const sky = new THREE.HemisphereLight(style.sky, style.groundLight, style.light * 1.15);
  sky.position.set(0, 0, 1);
  const sun = new THREE.DirectionalLight(0xffffff, style.sun * 1.15);
  sun.position.set(18, -24, look.below ? -14 : 28);
  const fill = new THREE.DirectionalLight(0xffffff, style.fill);
  fill.position.set(-20, 20, 12);
  scene.add(sky, sun, fill);

  // From the south-east and above, like the 3D view; far enough for every corner to be in the picture.
  const way = new THREE.Vector3(0.62, -1, look.below ? -0.62 : 0.6).normalize();
  const camera = new THREE.PerspectiveCamera(FOV, PICTURE_W / PICTURE_H, 0.01, 1000);
  camera.up.set(0, 0, 1);
  camera.position.copy(center).add(way);
  camera.lookAt(center);
  camera.updateMatrix();
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
  const tanV = Math.tan((FOV * Math.PI) / 360);
  const tanH = tanV * camera.aspect;
  const corner = new THREE.Vector3();
  let far = 0.1;
  // Twice: the first pass finds the middle of what is seen, so a tall or one-sided thing sits in the middle.
  const spread = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(index => new THREE.Vector3(index & 1 ? bounds.max.x : bounds.min.x, index & 2 ? bounds.max.y : bounds.min.y, index & 4 ? bounds.max.z : bounds.min.z));
  for (const at of corners) {
    corner.copy(at).sub(center);
    const x = corner.dot(right);
    const y = corner.dot(up);
    spread.x0 = Math.min(spread.x0, x);
    spread.x1 = Math.max(spread.x1, x);
    spread.y0 = Math.min(spread.y0, y);
    spread.y1 = Math.max(spread.y1, y);
  }
  center.addScaledVector(right, (spread.x0 + spread.x1) / 2).addScaledVector(up, (spread.y0 + spread.y1) / 2);
  for (const at of corners) {
    corner.copy(at).sub(center);
    far = Math.max(far, corner.dot(way) + (Math.abs(corner.dot(right)) * MARGIN) / tanH, corner.dot(way) + (Math.abs(corner.dot(up)) * MARGIN) / tanV);
  }
  camera.position.copy(center).addScaledVector(way, far);
  camera.near = far * 0.05;
  camera.far = far * 4;
  camera.updateProjectionMatrix();

  gl.setClearColor(0x000000, 0);
  gl.render(scene, camera);
  return gl.domElement.toDataURL('image/png');
}

const kept = new Map<string, string | null>();
const waiting = new Map<string, { look: ItemLook; theme: Theme; tell: Set<(image: string | null) => void> }>();
let drawing = false;

/** One picture at a time, so a long list never holds the page up. */
function drawNext(): void {
  const next = waiting.entries().next();
  if (next.done) {
    drawing = false;
    return;
  }
  const [key, job] = next.value;
  waiting.delete(key);
  if (job.tell.size > 0) {
    let image: string | null = null;
    try {
      image = draw(job.look, job.theme);
    } catch {
      // No WebGL here: the place stays empty, and the 2D picture says what it is.
      image = null;
    }
    kept.set(key, image);
    if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value!);
    job.tell.forEach(tell => tell(image));
  }
  setTimeout(drawNext, 0);
}

/** Calls back with the picture, at once when it is kept. Returns a way to stop waiting for it. */
export function wantPicture(look: ItemLook, theme: Theme, tell: (image: string | null) => void): () => void {
  const key = `${theme}|${look.key}`;
  if (kept.has(key)) {
    tell(kept.get(key)!);
    return () => undefined;
  }
  const job = waiting.get(key) ?? { look, theme, tell: new Set<(image: string | null) => void>() };
  job.tell.add(tell);
  waiting.set(key, job);
  if (!drawing) {
    drawing = true;
    setTimeout(drawNext, 0);
  }
  return () => {
    job.tell.delete(tell);
  };
}
