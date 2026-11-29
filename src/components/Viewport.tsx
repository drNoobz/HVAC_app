'use client';

/**
 * The 3D view, on React Three Fiber. It draws the list `buildScene()` makes from the project (the same helpers as the
 * Plan view), with the Visibility and graphics settings: categories hidden or see-through, ghosted surfaces, and the
 * phase fade. It renders on demand: nothing is drawn while the view is still.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, OrbitControls } from '@react-three/drei';
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { CATALOG_MIME } from '@/domain/catalog';
import { parseCatalogDrag } from '@/domain/catalogDrag';
import type { BuildStep } from '@/domain/checks';
import { SERVICE_COLOR } from '@/domain/ductCatalog';
import { buildScene, pieceSelected, SURFACE_CATEGORIES, type SceneCategory, type SceneLabel, type ScenePiece, type Vec3 } from '@/domain/scene3d';
import { sceneColor } from '@/domain/sceneColor';
import { ink, PLAN_COLOR, useTheme, wash, type Theme } from '@/domain/theme';
import type { DuctService, EditorTool, Project, Selection } from '@/domain/types';
import { categoryOpacity, GHOST_OPACITY, type LayerSwitches, type View3DSettings } from '@/domain/view3d';
import type { DuctClash } from '@/domain/clashes';
import type { UnitMaterial } from '@/domain/unitModels';
import { LABEL_ACTIVE } from '@/domain/viewRules';
import { MARK_COLOR, northDegrees, snapDrawnRect, snapPointToWalls } from '@/domain/walls';
import { airStreams, type SimulationSettings } from '@/domain/simulation';
import { castOf, type LookNeed } from '@/domain/simulationActors';
import { Simulation, WIND, type SimulationProps } from './Simulation';
import { useWalkWorld, WalkHud, WalkRig, type WalkReport } from './WalkRig';
import { walkStart } from '@/domain/walk';
import { AIR_KEY_LABEL, AIR_KEY_ORDER, AirKey, NorthGlyph, type AirKeyEntry } from './PlanView';
import { LINE_PULL, MARK_PULL, NO_PULL, WALL_PULL } from './depthPull';
import { shellEdges, shellGeometry } from './shellGeometry';
import { softDisc, surfaceMaps, type PatternFinish, type SurfaceLook } from './surfaceTextures';
import { foliageTexture, LEAF_CUT } from './foliageTextures';
import { unitGeometry } from './unitGeometry';

const SNAP_M = 0.05;
const MIN_DRAW_M = 0.4;
const DEFAULT_HEIGHT_M = 3.05;
const CLICK_PX = 10;
const OPENING_PICK_PX = 14;
const OPENING_BIAS_M = 0.45;
/** With air moving, ducts are see-through so it shows; roofs and ceilings nearly clear, so the rooms do. */
const SIMULATED_DUCT_OPACITY = 0.3;
const SEE_INSIDE_OPACITY = 0.06;
/** A click goes through anything fainter than this to what is behind it. */
const PICK_SOLID = 0.6;

export interface ViewportProps {
  project: Project;
  step: BuildStep;
  /** Duct clashes, marked in the Systems and Check phases. */
  clashes?: readonly DuctClash[];
  layers: LayerSwitches & { labels: boolean };
  view3d: View3DSettings;
  cameraPose?: 'orbit' | 'top';
  onCameraSettled?: (pose: 'orbit' | 'top') => void;
  selection: Selection;
  tool: EditorTool;
  fitToken: number;
  onSelect: (selection: Selection) => void;
  onDrawRoom: (rect: { xM: number; yM: number; lengthM: number; widthM: number }) => void;
  onPlace: (point: { xM: number; yM: number }, catalogId: string) => void;
  onPlaceLoad?: (point: { xM: number; yM: number }, loadId: string) => void;
  onPlaceOutdoor?: (point: { xM: number; yM: number }, kind: string) => void;
  onContextMenu: (selection: Selection, x: number, y: number) => void;
  /** Walking through the building, from this room; null looks from outside. */
  walk?: WalkRequest | null;
  onWalkEnd?: () => void;
  /** In the walk: fill the screen or not, and show or hide the ceilings. */
  onWalkFull?: () => void;
  onWalkCeilings?: () => void;
  /** Things move: air, people and vehicles. Null when nothing does. */
  simulation?: (SimulationSettings & { paused: boolean }) | null;
}

/** A walk through the building: where it starts, and whether it fills the screen. */
export interface WalkRequest {
  roomId: string | null;
  full: boolean;
}

interface Finish {
  color: number;
  roughness: number;
  metalness: number;
  /** Lights and hot things shine in their own colour by this much. */
  glow?: number;
  /** See-through materials (glass). */
  opacity?: number;
}

interface SceneLook {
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
const finish = (color: number, roughness: number, metalness: number): Finish => ({ color, roughness, metalness });

/**
 * Sky, light, grid, edges and equipment finishes for each theme. Data colours (rooms, walls, air, loads) are not here:
 * they come from the plan's colours through ink() / wash() and sceneColor(), so they match the plan in both themes.
 */
const SCENE_LOOK: Record<Theme, SceneLook> = {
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

const MOUSE_BUTTONS = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
const UP = new THREE.Vector3(0, 1, 0);
const noRaycast = () => undefined;
const NOTHING: Selection = { kind: 'project' };

/** Unit shapes, shared by every piece and scaled into place. */
let shapes: { box: THREE.BoxGeometry; boxEdges: THREE.EdgesGeometry; cylinder: THREE.CylinderGeometry; sphere: THREE.SphereGeometry; cone: THREE.ConeGeometry; chevron: THREE.ShapeGeometry } | null = null;
function unitShapes() {
  if (!shapes) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    shapes = {
      box,
      boxEdges: new THREE.EdgesGeometry(box),
      cylinder: new THREE.CylinderGeometry(1, 1, 1, 20),
      sphere: new THREE.SphereGeometry(1, 18, 12),
      cone: new THREE.ConeGeometry(1, 1, 18),
      // The air key's Flow mark: a ">" one unit long and wide, pointing +x, lying flat.
      chevron: new THREE.ShapeGeometry(
        new THREE.Shape([new THREE.Vector2(0.5, 0), new THREE.Vector2(-0.15, 0.5), new THREE.Vector2(-0.5, 0.5), new THREE.Vector2(0.15, 0), new THREE.Vector2(-0.5, -0.5), new THREE.Vector2(-0.15, -0.5)]),
      ),
    };
  }
  return shapes;
}

function snap(value: number): number {
  return Math.round(value / SNAP_M) * SNAP_M;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}

type Pose = { position: THREE.Vector3; target: THREE.Vector3 };

function viewPoses(bounds: { min: Vec3; max: Vec3 }): { top: Pose; orbit: Pose } {
  const min = new THREE.Vector3(...bounds.min);
  const max = new THREE.Vector3(...bounds.max);
  const center = min.clone().add(max).multiplyScalar(0.5);
  const size = max.clone().sub(min);
  const span = Math.max(size.x, size.y, size.z, 6);
  return {
    top: { position: new THREE.Vector3(center.x, center.y - span * 0.18, center.z + span * 1.45), target: center.clone() },
    orbit: { position: new THREE.Vector3(center.x + span * 0.85, center.y - span * 1.15, center.z + span * 0.85), target: center.clone() },
  };
}

/** Position, rotation and scale of a unit shape for a piece. */
function placement(piece: ScenePiece): { position: Vec3; quaternion: THREE.Quaternion; scale: Vec3 } {
  const turn = (yaw: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), yaw);
  if (piece.shape === 'box') return { position: piece.center, quaternion: turn(piece.yaw), scale: piece.size };
  if (piece.shape === 'chevron') return { position: piece.at, quaternion: turn(piece.yaw), scale: [piece.length, piece.width, 1] };
  if (piece.shape === 'ball') return { position: piece.at, quaternion: new THREE.Quaternion(), scale: [piece.radius, piece.radius, piece.radius] };
  if (piece.shape === 'puck') {
    return { position: piece.at, quaternion: new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(0, 0, 1)), scale: [piece.radius, piece.height, piece.radius] };
  }
  if (piece.shape === 'cone') {
    const dir = new THREE.Vector3(...piece.toward).normalize();
    const center = new THREE.Vector3(...piece.at).addScaledVector(dir, -piece.length / 2);
    return { position: [center.x, center.y, center.z], quaternion: new THREE.Quaternion().setFromUnitVectors(UP, dir), scale: [piece.radius, piece.length, piece.radius] };
  }
  if (piece.shape === 'tube' || piece.shape === 'beam') {
    const from = new THREE.Vector3(...piece.from);
    const to = new THREE.Vector3(...piece.to);
    const length = from.distanceTo(to);
    const mid = from.clone().add(to).multiplyScalar(0.5);
    const position: Vec3 = [mid.x, mid.y, mid.z];
    const dir = to.clone().sub(from).normalize();
    if (piece.shape === 'tube') return { position, quaternion: new THREE.Quaternion().setFromUnitVectors(UP, dir), scale: [piece.radius, length, piece.radius] };
    // A rectangular duct: width across, height up; a riser stands its length up the z axis.
    if (Math.abs(dir.z) > 0.7) return { position, quaternion: new THREE.Quaternion(), scale: [piece.width, piece.height, length] };
    return { position, quaternion: turn(Math.atan2(dir.y, dir.x)), scale: [length, piece.width, piece.height] };
  }
  return { position: [0, 0, 0], quaternion: new THREE.Quaternion(), scale: [1, 1, 1] };
}

function pieceColor(piece: ScenePiece): number {
  return sceneColor(piece.fill ? wash(piece.color) : ink(piece.color));
}

const Piece = memo(function Piece({ piece, opacity, selected, theme, shadows }: { piece: ScenePiece; opacity: number; selected: boolean; theme: Theme; shadows: boolean }) {
  const unit = unitShapes();
  const slab = useMemo(() => {
    if (piece.shape !== 'slab') return null;
    const shape = new THREE.Shape(piece.outline.map(point => new THREE.Vector2(point.x, point.y)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: piece.depth, bevelEnabled: false });
    return { geometry, edges: new THREE.EdgesGeometry(geometry, 30) };
  }, [piece]);
  useEffect(
    () => () => {
      slab?.geometry.dispose();
      slab?.edges.dispose();
    },
    [slab],
  );
  const color = useMemo(() => pieceColor(piece), [piece, theme]);
  const select = useMemo(() => sceneColor(PLAN_COLOR.select), [theme]);
  const shown = Math.min(piece.maxOpacity ?? 1, selected ? Math.max(opacity, 0.5) : opacity);
  const transparent = shown < 0.999;
  const material = piece.unlit ? (
    <meshBasicMaterial key={transparent ? 'see-through' : 'solid'} color={color} transparent={transparent} opacity={shown} depthWrite={!transparent} side={THREE.DoubleSide} defines={MARK_PULL} />
  ) : (
    <meshStandardMaterial
      key={transparent ? 'see-through' : 'solid'}
      color={color}
      emissive={selected ? select : 0x000000}
      emissiveIntensity={selected ? 0.55 : 0}
      roughness={piece.category === 'ducts' ? 0.5 : piece.category === 'equipment' || piece.category === 'terminals' ? 0.6 : 0.9}
      metalness={piece.category === 'ducts' ? 0.25 : 0.04}
      transparent={transparent}
      opacity={shown}
      depthWrite={!transparent}
      side={piece.shape === 'slab' || piece.category === 'walls' ? THREE.DoubleSide : THREE.FrontSide}
      defines={piece.category === 'walls' ? WALL_PULL : NO_PULL}
    />
  );
  const edgeColor = selected ? SCENE_LOOK[theme].selectEdge : SCENE_LOOK[theme].edge;
  // See-through surfaces keep only a faint outline, so ghosted walls don't turn into a mesh of lines.
  const edgeOpacity = transparent ? Math.min(0.5, shown * 0.6) : 1;
  // Only solid things cast shadows; marks and floors never do.
  const casts = shadows && !transparent && !piece.unlit && piece.category !== 'floors';
  const receives = shadows && !piece.unlit;
  const edgeMaterial = <lineBasicMaterial key={edgeOpacity < 1 ? 'faint' : 'solid'} color={edgeColor} transparent={edgeOpacity < 1} opacity={edgeOpacity} depthWrite={false} defines={LINE_PULL} />;
  const userData = { piece, opacity: shown };

  if (slab && piece.shape === 'slab') {
    return (
      <group position={[0, 0, piece.z]}>
        <mesh geometry={slab.geometry} userData={userData} renderOrder={transparent ? 2 : 0} castShadow={casts} receiveShadow={receives}>
          {material}
        </mesh>
        <lineSegments geometry={slab.edges} raycast={noRaycast} renderOrder={4}>
          {edgeMaterial}
        </lineSegments>
      </group>
    );
  }
  const { position, quaternion, scale } = placement(piece);
  const geometry =
    piece.shape === 'box' || piece.shape === 'beam' ? unit.box : piece.shape === 'ball' ? unit.sphere : piece.shape === 'cone' ? unit.cone : piece.shape === 'chevron' ? unit.chevron : unit.cylinder;
  return (
    <mesh geometry={geometry} position={position} quaternion={quaternion} scale={scale} userData={userData} renderOrder={transparent ? 2 : piece.unlit ? 1 : 0} castShadow={casts} receiveShadow={receives}>
      {material}
      {piece.edges && (
        <lineSegments geometry={unit.boxEdges} raycast={noRaycast} renderOrder={4}>
          {edgeMaterial}
        </lineSegments>
      )}
    </mesh>
  );
});

/** A soft studio that metal finishes mirror. Only units use it, so walls and ducts keep their flat plan colours. */
const ReflectionContext = createContext<THREE.Texture | null>(null);

function Reflections({ children }: { children: ReactNode }) {
  const gl = useThree(state => state.gl);
  const target = useMemo(() => {
    const generator = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const made = generator.fromScene(room, 0.04);
    generator.dispose();
    room.dispose();
    return made;
  }, [gl]);
  useEffect(() => () => target.dispose(), [target]);
  return <ReflectionContext.Provider value={target.texture}>{children}</ReflectionContext.Provider>;
}

/** The studio's up is y; the model's is z. */
const REFLECTION_TURN = new THREE.Euler(Math.PI / 2, 0, 0);

/** One mesh per copy of a model, drawn together: people, chairs and lights. */
function Copies({ geometry, copies, children, ...mesh }: { geometry: THREE.BufferGeometry; copies: { at: Vec3; yaw: number }[]; children: ReactNode; userData: object; renderOrder: number; castShadow: boolean; receiveShadow: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const instanced = ref.current;
    if (!instanced) return;
    const up = new THREE.Vector3(0, 0, 1);
    const one = new THREE.Vector3(1, 1, 1);
    copies.forEach((copy, index) => instanced.setMatrixAt(index, new THREE.Matrix4().compose(new THREE.Vector3(...copy.at), new THREE.Quaternion().setFromAxisAngle(up, copy.yaw), one)));
    instanced.instanceMatrix.needsUpdate = true;
    instanced.computeBoundingSphere();
    instanced.computeBoundingBox();
    invalidate();
  }, [copies, geometry, invalidate]);
  return (
    <instancedMesh key={copies.length} ref={ref} args={[geometry, undefined, copies.length]} {...mesh}>
      {children}
    </instancedMesh>
  );
}

/** Foliage is lit as the crown it belongs to: a card's back is as bright as its front. It stirs in a simulation's wind. */
function crownLit(shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }) {
  shader.uniforms.windTime = WIND.time;
  shader.uniforms.windStrength = WIND.strength;
  shader.vertexShader = `uniform float windTime;\nuniform float windStrength;\n${shader.vertexShader}`.replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
    vec3 windAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
    transformed.xy += windStrength * 0.012 * max( 0.0, transformed.z ) * vec2( sin( windTime * 1.4 + windAt.x * 0.7 + windAt.z ) + 0.4 * sin( windTime * 3.7 + windAt.y * 2.3 ), sin( windTime * 1.1 + windAt.y * 0.8 + windAt.z * 1.3 ) );`,
  );
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n\tnormal = normalize( vNormal );\n\tnonPerturbedNormal = normal;');
}
const crownLitKey = () => 'crown-lit';

/** Plants carry a drawn texture: leaves and needles cut out of their cards, and bark round their branches. */
const PLANT_TEXTURE: Partial<Record<UnitMaterial, 'leaf' | 'needle' | 'bark'>> = { leaf: 'leaf', leafDark: 'leaf', needle: 'needle', bark: 'bark' };

/** What a part of a model is made of, for the models a simulation moves. */
function SimulationLayer({ theme, opacityOf, ...rest }: Omit<SimulationProps, 'materialOf' | 'opacityOf'> & { opacityOf: (category: SceneCategory) => number }) {
  const reflections = useContext(ReflectionContext);
  const materials = useMemo(() => new Map<string, THREE.Material>(), [theme, opacityOf, reflections]);
  useEffect(() => () => materials.forEach(material => material.dispose()), [materials]);
  const materialOf = useCallback(
    (part: UnitMaterial, color: string, category: LookNeed['category']) => {
      const key = `${part}|${part === 'air' ? color : ''}|${category}`;
      let made = materials.get(key);
      if (!made) {
        const look = SCENE_LOOK[theme];
        const surface: Finish = part === 'air' ? finish(category === 'site' ? sceneColor(wash(color)) : sceneColor(ink(color)), 0.5, 0.1) : look.finishes[part];
        const opacity = opacityOf(category) * (surface.opacity ?? 1);
        made = new THREE.MeshStandardMaterial({
          color: surface.color,
          roughness: surface.roughness,
          metalness: surface.metalness,
          envMap: reflections,
          envMapIntensity: look.reflection,
          envMapRotation: REFLECTION_TURN,
          emissive: surface.glow ? surface.color : 0x000000,
          emissiveIntensity: surface.glow ?? 0,
          transparent: opacity < 0.999,
          opacity,
          depthWrite: surface.opacity == null,
          side: THREE.DoubleSide,
        });
        materials.set(key, made);
      }
      return made;
    },
    [materials, theme, opacityOf, reflections],
  );
  return <Simulation {...rest} theme={theme} materialOf={materialOf} opacityOf={opacityOf} />;
}

/** A unit or load drawn part by part: one mesh per material, and faint outlines on its main panels. */
const UnitModelPiece = memo(function UnitModelPiece({ piece, opacity, selected, theme, shadows }: { piece: Extract<ScenePiece, { shape: 'model' }>; opacity: number; selected: boolean; theme: Theme; shadows: boolean }) {
  const reflections = useContext(ReflectionContext);
  const geometry = unitGeometry(piece.model);
  const look = SCENE_LOOK[theme];
  // Car paint goes dark at night like other fills; air and load colours are inked to stand out.
  const air = useMemo(() => (piece.category === 'site' ? pieceColor({ ...piece, fill: true }) : sceneColor(ink(piece.color))), [piece.color, piece.category, theme]);
  const select = useMemo(() => sceneColor(PLAN_COLOR.select), [theme]);
  const shown = selected ? Math.max(opacity, 0.5) : opacity;
  const userData = { piece, opacity: shown };
  const meshes = geometry.meshes.map(({ material, geometry: shape }) => {
    const surface: Finish = material === 'air' ? finish(air, 0.5, 0.1) : look.finishes[material];
    const opacity = shown * (surface.opacity ?? 1);
    const seeThrough = opacity < 0.999;
    const plant = PLANT_TEXTURE[material];
    const leafy = plant === 'leaf' || plant === 'needle';
    // A crown's own shade is in its cards: shadows of single cards only speckle it.
    const shared = { userData, renderOrder: seeThrough ? 2 : 0, castShadow: shadows && !seeThrough && !piece.noShadow, receiveShadow: shadows && !leafy };
    const skin = leafy ? (
      <meshStandardMaterial
        key={seeThrough ? 'see-through' : 'solid'}
        color={surface.color}
        map={foliageTexture(plant)}
        vertexColors
        roughness={surface.roughness}
        metalness={0}
        // Light through the leaves on the shaded side.
        emissive={selected ? select : surface.color}
        emissiveMap={selected ? null : foliageTexture(plant)}
        emissiveIntensity={selected ? 0.3 : 0.07}
        alphaTest={LEAF_CUT * opacity}
        alphaToCoverage={!seeThrough}
        transparent={seeThrough}
        opacity={opacity}
        side={THREE.DoubleSide}
        onBeforeCompile={crownLit}
        customProgramCacheKey={crownLitKey}
      />
    ) : (
      <meshStandardMaterial
        key={seeThrough ? 'see-through' : 'solid'}
        color={surface.color}
        map={plant ? foliageTexture(plant) : null}
        roughness={surface.roughness}
        metalness={surface.metalness}
        envMap={reflections}
        envMapIntensity={look.reflection}
        envMapRotation={REFLECTION_TURN}
        emissive={selected ? select : surface.glow ? surface.color : 0x000000}
        emissiveIntensity={selected ? 0.3 : surface.glow ?? 0}
        transparent={seeThrough}
        opacity={opacity}
        depthWrite={surface.opacity == null}
        side={THREE.DoubleSide}
      />
    );
    return piece.copies ? (
      <Copies key={material} geometry={shape} copies={piece.copies} {...shared}>
        {skin}
      </Copies>
    ) : (
      <mesh key={material} geometry={shape} {...shared}>
        {skin}
      </mesh>
    );
  });
  if (piece.copies) return <group>{meshes}</group>;
  return (
    <group position={piece.at} rotation={[0, 0, piece.yaw]}>
      {meshes}
      {geometry.edges && (
        <lineSegments geometry={geometry.edges} raycast={noRaycast} renderOrder={4}>
          <lineBasicMaterial color={selected ? look.selectEdge : look.edge} transparent opacity={(selected ? 0.9 : 0.45) * shown} depthWrite={false} defines={LINE_PULL} />
        </lineSegments>
      )}
    </group>
  );
});

/** Walls, floors, ceilings and roofs in their materials: one mesh per finish, and outlines on the plan-coloured parts. */
const ShellPiece = memo(function ShellPiece({ piece, opacity, selected, theme, shadows }: { piece: Extract<ScenePiece, { shape: 'shell' }>; opacity: number; selected: boolean; theme: Theme; shadows: boolean }) {
  const look = SCENE_LOOK[theme];
  const reflections = useContext(ReflectionContext);
  // The same faces make the same geometry, however often the project is rebuilt around them.
  const built = useMemo(() => {
    const meshes = shellGeometry(piece.faces);
    return { meshes, edges: shellEdges(piece.faces) };
  }, [piece.sig]);
  useEffect(
    () => () => {
      built.meshes.forEach(mesh => mesh.geometry.dispose());
      built.edges?.dispose();
    },
    [built],
  );
  const flat = useMemo(() => pieceColor(piece), [piece.color, piece.fill, theme]);
  // The plan colour as a tint: only its hue, so a material keeps its own lightness in both themes.
  const tint = useMemo(() => {
    const color = new THREE.Color(1, 1, 1);
    if (!piece.tint) return color;
    const hue = new THREE.Color(flat);
    return color.lerp(hue.multiplyScalar(1 / Math.max(hue.r, hue.g, hue.b, 0.01)), piece.tint);
  }, [flat, piece.tint]);
  const select = useMemo(() => sceneColor(PLAN_COLOR.select), [theme]);
  const shown = selected ? Math.max(opacity, 0.5) : opacity;
  const transparent = shown < 0.999;
  const userData = { piece, opacity: shown };
  return (
    <group>
      {built.meshes.map(({ finish, geometry }) => {
        if (finish === 'shade') {
          return (
            <mesh key={finish} geometry={geometry} raycast={noRaycast} renderOrder={3}>
              <meshBasicMaterial vertexColors transparent opacity={shown * look.shading} depthWrite={false} />
            </mesh>
          );
        }
        const surface = finish === 'plan' ? null : look.surfaces[finish];
        const maps = surface && finish !== 'plan' ? surfaceMaps(finish, surface) : null;
        return (
          <mesh key={finish} geometry={geometry} userData={userData} renderOrder={transparent ? (piece.category === 'site' ? 1 : 2) : 0} castShadow={shadows && !transparent && finish !== 'trim' && piece.category !== 'floors' && piece.category !== 'site'} receiveShadow={shadows}>
            <meshStandardMaterial
              key={`${theme}${transparent}${maps ? 'map' : ''}`}
              color={maps ? tint : flat}
              map={maps?.map ?? null}
              bumpMap={surface && surface.relief > 0 ? maps?.bumpMap ?? null : null}
              bumpScale={surface?.relief ?? 0}
              roughness={surface?.roughness ?? 0.9}
              metalness={surface?.metalness ?? 0.04}
              envMap={maps ? reflections : null}
              envMapIntensity={look.bounce}
              envMapRotation={REFLECTION_TURN}
              emissive={selected ? select : 0x000000}
              emissiveIntensity={selected ? 0.4 : 0}
              transparent={transparent}
              opacity={shown}
              depthWrite={!transparent}
              shadowSide={THREE.DoubleSide}
              defines={piece.category === 'walls' ? WALL_PULL : NO_PULL}
            />
          </mesh>
        );
      })}
      {built.edges && (
        <lineSegments geometry={built.edges} raycast={noRaycast} renderOrder={4}>
          <lineBasicMaterial color={selected ? look.selectEdge : look.edge} transparent opacity={(selected ? 0.9 : 0.5) * shown} depthWrite={false} defines={LINE_PULL} />
        </lineSegments>
      )}
    </group>
  );
});

/** Soft ground under and around the building, fading out into the grid. */
function Ground({ theme, bounds, shadows }: { theme: Theme; bounds: { min: Vec3; max: Vec3 }; shadows: boolean }) {
  const disc = useMemo(softDisc, []);
  useEffect(() => () => disc.dispose(), [disc]);
  const width = bounds.max[0] - bounds.min[0];
  const depth = bounds.max[1] - bounds.min[1];
  const apron = Math.max(8, Math.max(width, depth) * 0.7);
  return (
    <mesh position={[(bounds.min[0] + bounds.max[0]) / 2, (bounds.min[1] + bounds.max[1]) / 2, -0.04]} raycast={noRaycast} receiveShadow={shadows} renderOrder={-1}>
      <planeGeometry args={[width + apron * 2, depth + apron * 2]} />
      <meshStandardMaterial color={SCENE_LOOK[theme].ground} emissive={SCENE_LOOK[theme].ground} emissiveIntensity={0.12} alphaMap={disc} transparent depthWrite={false} roughness={1} />
    </mesh>
  );
}

const SKY_VERTEX = `
varying vec3 vWay;
void main() {
  vWay = position;
  vec4 at = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = at.xyww;
}`;
const SKY_FRAGMENT = `
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 below;
uniform float haze;
varying vec3 vWay;
void main() {
  float up = normalize(vWay).z;
  vec3 color = up > 0.0 ? mix(horizon, zenith, pow(min(1.0, up * 1.6), 0.6)) : mix(horizon, below, clamp(-up / haze, 0.0, 1.0));
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}`;

/** A sky that stays put round the camera. Below the horizon is the plain background, or far ground while walking. */
function Sky({ theme, walking }: { theme: Theme; walking: boolean }) {
  const look = SCENE_LOOK[theme];
  const uniforms = useMemo(
    () => ({
      zenith: { value: new THREE.Color(look.zenith) },
      horizon: { value: new THREE.Color(look.horizon) },
      below: { value: new THREE.Color(walking ? look.field : look.background) },
      haze: { value: walking ? 0.05 : 0.22 },
    }),
    [look, walking],
  );
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => invalidate(), [uniforms, invalidate]);
  return (
    <mesh raycast={noRaycast} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[10, 32, 20]} />
      <shaderMaterial key={`${theme}${walking}`} uniforms={uniforms} vertexShader={SKY_VERTEX} fragmentShader={SKY_FRAGMENT} side={THREE.BackSide} depthTest={false} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

type Blend = { fromPos: THREE.Vector3; fromTarget: THREE.Vector3; toPos: THREE.Vector3; toTarget: THREE.Vector3; start: number; duration: number; pose: 'orbit' | 'top' };

function CameraRig({ pose, fitToken, bounds, walking, onSettled }: { pose: 'orbit' | 'top'; fitToken: number; bounds: { min: Vec3; max: Vec3 }; walking: boolean; onSettled?: (pose: 'orbit' | 'top') => void }) {
  const camera = useThree(state => state.camera);
  const controls = useThree(state => state.controls) as OrbitControlsImpl | null;
  const invalidate = useThree(state => state.invalidate);
  const blend = useRef<Blend | null>(null);
  const entered = useRef(false);
  const boundsRef = useRef(bounds);
  const settledRef = useRef(onSettled);
  const walkingRef = useRef(walking);
  walkingRef.current = walking;
  boundsRef.current = bounds;
  settledRef.current = onSettled;

  useEffect(() => {
    if (!controls) return;
    const poses = viewPoses(boundsRef.current);
    const dest = pose === 'top' ? poses.top : poses.orbit;
    // The first orbit comes down from the plan's overhead view.
    const fromPlan = pose === 'orbit' && !entered.current;
    entered.current = true;
    if (walkingRef.current) {
      // A walk from here starts at once, and comes back to this view.
      camera.position.copy(dest.position);
      controls.target.copy(dest.target);
      camera.lookAt(controls.target);
      return;
    }
    const fromPos = (fromPlan ? poses.top.position : camera.position).clone();
    const fromTarget = (fromPlan ? poses.top.target : controls.target).clone();
    camera.position.copy(fromPos);
    controls.target.copy(fromTarget);
    blend.current = { fromPos, fromTarget, toPos: dest.position.clone(), toTarget: dest.target.clone(), start: performance.now(), duration: 720, pose };
    invalidate();
  }, [pose, fitToken, controls, camera, invalidate]);

  useEffect(() => {
    const current = blend.current;
    if (!walking || !current || !controls) return;
    blend.current = null;
    camera.position.copy(current.toPos);
    controls.target.copy(current.toTarget);
    camera.lookAt(controls.target);
  }, [walking, controls, camera]);

  useEffect(() => {
    if (!controls) return;
    const stop = () => {
      blend.current = null;
    };
    controls.addEventListener('start', stop);
    return () => controls.removeEventListener('start', stop);
  }, [controls]);

  useFrame(() => {
    const current = blend.current;
    if (!current || !controls) return;
    const t = Math.min(1, (performance.now() - current.start) / current.duration);
    const eased = easeInOut(t);
    camera.position.lerpVectors(current.fromPos, current.toPos, eased);
    controls.target.lerpVectors(current.fromTarget, current.toTarget, eased);
    camera.lookAt(controls.target);
    if (t >= 1) {
      blend.current = null;
      controls.update();
      settledRef.current?.(current.pose);
    }
    invalidate();
  });
  return null;
}

type Api = { camera: THREE.Camera; controls: OrbitControlsImpl | null; invalidate: () => void; size: { width: number; height: number } };

/** Hands the camera and controls to the DOM handlers outside the canvas. */
function Bridge({ apiRef }: { apiRef: MutableRefObject<Api | null> }) {
  const camera = useThree(state => state.camera);
  const controls = useThree(state => state.controls) as OrbitControlsImpl | null;
  const invalidate = useThree(state => state.invalidate);
  const size = useThree(state => state.size);
  apiRef.current = { camera, controls, invalidate, size };
  return null;
}

/**
 * Labels are HTML on top of the canvas, so they stay crisp and use the app's type. Each frame they follow their
 * point; on overlap the lower priority hides, as on the plan.
 */
function LabelProjector({ labels, elements }: { labels: (SceneLabel & { rank: number })[]; elements: MutableRefObject<Map<string, HTMLDivElement>> }) {
  const camera = useThree(state => state.camera);
  const size = useThree(state => state.size);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => invalidate(), [labels, invalidate]);
  useFrame(() => {
    const point = new THREE.Vector3();
    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const items = labels
      .map(label => ({ label, el: elements.current.get(label.key) }))
      .filter((item): item is { label: SceneLabel & { rank: number }; el: HTMLDivElement } => !!item.el)
      .map(item => ({ ...item, w: item.el.offsetWidth, h: item.el.offsetHeight }))
      .sort((a, b) => b.label.rank - a.label.rank);
    for (const item of items) {
      point.set(...item.label.at).project(camera);
      const x = ((point.x + 1) / 2) * size.width;
      const y = ((1 - point.y) / 2) * size.height;
      const box = { x0: x - item.w / 2 - 2, y0: y - item.h - 2, x1: x + item.w / 2 + 2, y1: y + 2 };
      const off = point.z > 1 || x < -item.w || x > size.width + item.w || y < 0 || y > size.height + item.h;
      const covered = placed.some(other => box.x0 < other.x1 && box.x1 > other.x0 && box.y0 < other.y1 && box.y1 > other.y0);
      const hide = off || (covered && item.label.rank < LABEL_ACTIVE);
      item.el.style.visibility = hide ? 'hidden' : 'visible';
      if (hide) continue;
      placed.push(box);
      item.el.style.transform = `translate(${Math.round(x - item.w / 2)}px, ${Math.round(y - item.h)}px)`;
    }
  });
  return null;
}

const clashKey = (clash: DuctClash) => `clash:${clash.runId}:${clash.otherId}`;

/** Places marks centred on their points every frame, never decluttered; hidden behind the camera or off screen. */
function MarkProjector({ marks, elements }: { marks: { key: string; at: Vec3 }[]; elements: MutableRefObject<Map<string, HTMLDivElement>> }) {
  const camera = useThree(state => state.camera);
  const size = useThree(state => state.size);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => invalidate(), [marks, invalidate]);
  useFrame(() => {
    const point = new THREE.Vector3();
    for (const mark of marks) {
      const el = elements.current.get(mark.key);
      if (!el) continue;
      point.set(...mark.at).project(camera);
      const x = ((point.x + 1) / 2) * size.width;
      const y = ((1 - point.y) / 2) * size.height;
      const off = point.z > 1 || x < 0 || x > size.width || y < 0 || y > size.height;
      el.style.visibility = off ? 'hidden' : 'visible';
      if (!off) el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }
  });
  return null;
}

/**
 * The north arrow in the canvas corner, as on the plan. Each frame it turns to where north points on screen from the
 * point the camera orbits.
 */
function NorthProjector({ northDeg, glyph }: { northDeg: number; glyph: MutableRefObject<SVGGElement | null> }) {
  const camera = useThree(state => state.camera);
  const controls = useThree(state => state.controls) as OrbitControlsImpl | null;
  const size = useThree(state => state.size);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => invalidate(), [northDeg, invalidate]);
  useFrame(() => {
    const el = glyph.current;
    if (!el) return;
    const rad = (northDegrees(northDeg) * Math.PI) / 180;
    const origin = (controls?.target ?? new THREE.Vector3()).clone();
    const tip = origin.clone().add(new THREE.Vector3(Math.sin(rad), Math.cos(rad), 0));
    const a = origin.project(camera);
    const b = tip.project(camera);
    const dx = (b.x - a.x) * size.width;
    const dy = -(b.y - a.y) * size.height;
    if (Math.hypot(dx, dy) < 1e-6) return;
    el.setAttribute('transform', `rotate(${((Math.atan2(dx, -dy) * 180) / Math.PI).toFixed(1)} 40 40)`);
  });
  return null;
}

function labelActive(label: SceneLabel, selection: Selection): boolean {
  if (!label.pick) return false;
  if (label.pick.kind === 'room') return selection.kind === 'room' && selection.id === label.pick.id;
  return pieceSelected({ pick: label.pick }, selection);
}

/** How much further sun shadows reach with a site around the building. */
const SITE_SHADOW_M = 14;

/** Sky light, a sun from the south-east that can cast shadows over the whole project, and a soft fill opposite it. */
function Lights({ theme, bounds, shadows, wide }: { theme: Theme; bounds: { min: Vec3; max: Vec3 }; shadows: boolean; wide: boolean }) {
  const look = SCENE_LOOK[theme];
  const sun = useRef<THREE.DirectionalLight>(null);
  const invalidate = useThree(state => state.invalidate);
  const center = new THREE.Vector3(...bounds.min).add(new THREE.Vector3(...bounds.max)).multiplyScalar(0.5);
  const span = Math.max(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], 8);
  const from = new THREE.Vector3(18, -24, 28).normalize().multiplyScalar(span * 1.6).add(center);
  useEffect(() => {
    const light = sun.current;
    if (!light) return;
    light.target.position.copy(center);
    light.target.updateMatrixWorld();
    const camera = light.shadow.camera;
    // With a site to light, the shadows reach past the building.
    const reach = span * 0.85 + (wide ? SITE_SHADOW_M : 0);
    camera.left = -reach;
    camera.right = reach;
    camera.top = reach;
    camera.bottom = -reach;
    camera.near = wide ? -SITE_SHADOW_M : 0.5;
    camera.far = span * 4 + (wide ? SITE_SHADOW_M : 0);
    camera.updateProjectionMatrix();
    light.shadow.needsUpdate = true;
    invalidate();
  });
  return (
    <>
      <color attach="background" args={[look.background]} />
      <hemisphereLight color={look.sky} groundColor={look.groundLight} intensity={look.light} />
      <directionalLight
        key={wide ? 'wide' : 'near'}
        ref={sun}
        position={[from.x, from.y, from.z]}
        intensity={look.sun}
        castShadow={shadows}
        shadow-mapSize={wide ? [4096, 4096] : [2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={3}
      />
      <directionalLight position={[center.x - span, center.y + span, center.z + span * 0.6]} intensity={look.fill} />
    </>
  );
}

export default function Viewport({ project, step, clashes = [], layers, view3d, selection, tool, fitToken, cameraPose = 'orbit', onCameraSettled, onSelect, onDrawRoom, onPlace, onPlaceLoad, onPlaceOutdoor, onContextMenu, walk = null, onWalkEnd, onWalkFull, onWalkCeilings, simulation = null }: ViewportProps) {
  const theme = useTheme();
  const hostRef = useRef<HTMLDivElement>(null);
  const piecesRef = useRef<THREE.Group>(null);
  const previewRef = useRef<THREE.Mesh>(null);
  const apiRef = useRef<Api | null>(null);
  const labelEls = useRef(new Map<string, HTMLDivElement>());
  const northRef = useRef<SVGGElement | null>(null);
  const handlersRef = useRef({ onSelect, onDrawRoom, onPlace, onPlaceLoad, onPlaceOutdoor, onContextMenu });
  handlersRef.current = { onSelect, onDrawRoom, onPlace, onPlaceLoad, onPlaceOutdoor, onContextMenu };
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const roomsRef = useRef(project.rooms);
  roomsRef.current = project.rooms;

  const scene = useMemo(() => buildScene(project, { realistic: view3d.realistic }), [project, view3d.realistic]);
  const walking = walk !== null;
  const walkWorld = useWalkWorld(project, walking);
  // Only a new walk moves the start; editing the project meanwhile does not.
  const start = useMemo(() => (walk && walkWorld ? walkStart(project, walkWorld, walk.roomId, scene.pieces) : null), [walking, walk?.roomId]);
  const walkReport = useRef<WalkReport | null>(null);
  const walkingRef = useRef(walking);
  walkingRef.current = walking;
  // Inside, what is selected is not lit up: the whole room would glow. It stays selected for when the walk ends.
  const shownSelection: Selection = walking ? NOTHING : selection;

  // In Check every layer is solid, so ceilings hide the ducts. With a duct selected (a clash, or a duct just hopped),
  // the building surfaces turn see-through, as with Ghost surfaces, so the duct can be seen.
  const ghostForClash = step === 'check' && shownSelection.kind === 'duct';
  const simulating = simulation !== null;
  const showAir = simulation?.air ?? false;
  const seeInside = simulating && simulation.seeInside && !walking;
  const opacityOf = useMemo(() => {
    const cache = new Map<SceneCategory, number>();
    return (category: SceneCategory) => {
      if (!cache.has(category)) {
        // Nothing recedes by phase while walking or simulating: the rooms look as they are.
        let opacity = categoryOpacity(walking || simulating ? { ...view3d, fadeByPhase: false } : view3d, category, step, layers);
        if (showAir && category === 'ducts') opacity = Math.min(opacity, SIMULATED_DUCT_OPACITY);
        if (seeInside && (category === 'roofs' || category === 'ceilings')) opacity = Math.min(opacity, SEE_INSIDE_OPACITY);
        cache.set(category, ghostForClash && SURFACE_CATEGORIES.includes(category) ? Math.min(opacity, GHOST_OPACITY) : opacity);
      }
      return cache.get(category)!;
    };
  }, [view3d, step, layers, ghostForClash, walking, simulating, showAir, seeInside]);
  const wantPeople = simulation?.people ?? false;
  const wantVehicles = simulation?.vehicles ?? false;
  const cast = useMemo(() => (simulating ? castOf(project, scene, { people: wantPeople, vehicles: wantVehicles }) : null), [simulating, wantPeople, wantVehicles, project, scene]);
  const streams = useMemo(() => (showAir ? airStreams(project, scene) : []), [showAir, project, scene]);
  const clashMarks = !walking && (step === 'systems' || step === 'check') && opacityOf('ducts') > 0 ? clashes : [];
  const clashEls = useRef(new Map<string, HTMLDivElement>());

  const labels = useMemo(
    () =>
      (walking ? [] : scene.labels).flatMap(label => {
        const opacity = opacityOf(label.category);
        if (opacity <= 0) return [];
        const active = labelActive(label, selection);
        if (label.detailOnly && !layers.labels && !active) return [];
        return [{ ...label, rank: active ? LABEL_ACTIVE : label.priority, opacity }];
      }),
    [scene, opacityOf, selection, layers.labels, walking],
  );

  const airKey = useMemo<AirKeyEntry[]>(() => {
    if (walking || opacityOf('ducts') <= 0) return [];
    const groups = new Set<DuctService>(scene.services.map(service => (service === 'relief' ? 'exhaust' : service)));
    return [...groups]
      .sort((a, b) => AIR_KEY_ORDER.indexOf(a) - AIR_KEY_ORDER.indexOf(b))
      .map(service => ({ label: AIR_KEY_LABEL[service], color: SERVICE_COLOR[service], service, double: false }));
  }, [scene, opacityOf, walking]);

  useEffect(() => {
    if (tool.kind !== 'draw' && previewRef.current) previewRef.current.visible = false;
    apiRef.current?.invalidate();
  }, [tool]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const raycaster = new THREE.Raycaster();
    const ground = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    let drawing = false;
    let start: THREE.Vector2 | null = null;
    let downX = 0;
    let downY = 0;
    let rightX = 0;
    let rightY = 0;
    let sawRight = false;

    const aim = (clientX: number, clientY: number): boolean => {
      const api = apiRef.current;
      const rect = host.getBoundingClientRect();
      if (!api || rect.width < 1 || rect.height < 1) return false;
      raycaster.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), api.camera);
      return true;
    };
    const groundAt = (clientX: number, clientY: number): THREE.Vector3 | null => {
      if (!aim(clientX, clientY)) return null;
      return raycaster.ray.intersectPlane(ground, new THREE.Vector3());
    };
    /** The first solid piece under the ray; faint ones (other phases, see-through categories) let the click through. */
    const firstHit = (): { selection: Selection; distance: number } | null => {
      const group = piecesRef.current;
      if (!group) return null;
      const hits = raycaster.intersectObjects(group.children, true).filter(hit => hit.object.userData.piece);
      const solid = hits.find(hit => (hit.object.userData.opacity as number) >= PICK_SOLID) ?? hits[0];
      return solid ? { selection: (solid.object.userData.piece as ScenePiece).pick, distance: solid.distance } : null;
    };
    const pickAt = (clientX: number, clientY: number): Selection => {
      if (!aim(clientX, clientY)) return { kind: 'project' };
      const center = firstHit();
      // Doors and windows are thin: a click near one picks it rather than the wall around it.
      let opening = center?.selection.kind === 'opening' ? center : null;
      const limit = (center?.distance ?? Number.POSITIVE_INFINITY) + OPENING_BIAS_M;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        if (!aim(clientX + dx * OPENING_PICK_PX, clientY + dy * OPENING_PICK_PX)) continue;
        const found = firstHit();
        if (found?.selection.kind !== 'opening') continue;
        if (found.distance <= limit && (!opening || found.distance < opening.distance)) opening = found;
      }
      return opening?.selection ?? center?.selection ?? { kind: 'project' };
    };
    const showPreview = (end: THREE.Vector3) => {
      const preview = previewRef.current;
      if (!start || !preview) return;
      const rect = snapDrawnRect(start.x, start.y, snap(end.x), snap(end.y), roomsRef.current);
      const length = Math.max(rect.lengthM, SNAP_M);
      const width = Math.max(rect.widthM, SNAP_M);
      preview.visible = true;
      preview.scale.set(length, width, DEFAULT_HEIGHT_M);
      preview.position.set(rect.xM + length / 2, rect.yM + width / 2, DEFAULT_HEIGHT_M / 2);
      apiRef.current?.invalidate();
    };

    /** Clash marks take their own clicks. */
    const onMark = (event: Event) => !!(event.target as Element | null)?.closest?.('.viewport-clash');
    const onPointerDown = (event: PointerEvent) => {
      if (walkingRef.current || onMark(event)) return;
      if (event.button === 2) {
        sawRight = true;
        rightX = event.clientX;
        rightY = event.clientY;
        return;
      }
      if (event.button !== 0) return;
      downX = event.clientX;
      downY = event.clientY;
      if (toolRef.current.kind !== 'draw') return;
      const point = groundAt(event.clientX, event.clientY);
      if (!point) return;
      const origin = snapPointToWalls(snap(point.x), snap(point.y), roomsRef.current);
      drawing = true;
      start = new THREE.Vector2(origin.x, origin.y);
      // Drawing, not orbiting: stop the controls from seeing this press.
      event.stopPropagation();
      if (apiRef.current?.controls) apiRef.current.controls.enabled = false;
      host.setPointerCapture(event.pointerId);
      showPreview(new THREE.Vector3(origin.x, origin.y, 0));
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!drawing) return;
      const point = groundAt(event.clientX, event.clientY);
      if (point) showPreview(point);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (walkingRef.current || event.button !== 0 || onMark(event)) return;
      if (drawing) {
        const point = groundAt(event.clientX, event.clientY);
        if (start && point) {
          const rect = snapDrawnRect(start.x, start.y, snap(point.x), snap(point.y), roomsRef.current);
          if (rect.lengthM >= MIN_DRAW_M && rect.widthM >= MIN_DRAW_M) handlersRef.current.onDrawRoom(rect);
        }
        drawing = false;
        start = null;
        if (previewRef.current) previewRef.current.visible = false;
        if (apiRef.current?.controls) apiRef.current.controls.enabled = true;
        apiRef.current?.invalidate();
        return;
      }
      const clicked = Math.hypot(event.clientX - downX, event.clientY - downY) < CLICK_PX;
      if (clicked && toolRef.current.kind === 'outdoor') {
        const point = groundAt(event.clientX, event.clientY);
        if (point) handlersRef.current.onPlaceOutdoor?.({ xM: snap(point.x), yM: snap(point.y) }, toolRef.current.outdoorId);
        return;
      }
      if (clicked && toolRef.current.kind !== 'draw') {
        handlersRef.current.onSelect(pickAt(event.clientX, event.clientY));
      }
    };
    const onContextMenu = (event: MouseEvent) => {
      event.preventDefault();
      if (walkingRef.current) return;
      const dragged = sawRight && Math.hypot(event.clientX - rightX, event.clientY - rightY) > CLICK_PX;
      sawRight = false;
      if (dragged) return;
      const picked = pickAt(event.clientX, event.clientY);
      if (picked.kind === 'project') return;
      handlersRef.current.onContextMenu(picked, event.clientX, event.clientY);
    };
    const onDragOver = (event: DragEvent) => {
      if (![...(event.dataTransfer?.types ?? [])].includes(CATALOG_MIME)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      host.dataset.drop = 'catalog';
    };
    const onDragLeave = () => {
      host.dataset.drop = '';
    };
    const onDrop = (event: DragEvent) => {
      host.dataset.drop = '';
      const drag = parseCatalogDrag(event.dataTransfer?.getData(CATALOG_MIME) ?? '');
      if (!drag || (drag.kind !== 'equipment' && drag.kind !== 'load' && drag.kind !== 'outdoor')) return;
      event.preventDefault();
      const hit = groundAt(event.clientX, event.clientY);
      if (!hit) return;
      const point = { xM: snap(hit.x), yM: snap(hit.y) };
      if (drag.kind === 'outdoor') handlersRef.current.onPlaceOutdoor?.(point, drag.id);
      else if (drag.kind === 'load') handlersRef.current.onPlaceLoad?.(point, drag.id);
      else handlersRef.current.onPlace(point, drag.id);
    };
    host.addEventListener('pointerdown', onPointerDown, true);
    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerup', onPointerUp);
    host.addEventListener('contextmenu', onContextMenu);
    host.addEventListener('dragover', onDragOver);
    host.addEventListener('dragleave', onDragLeave);
    host.addEventListener('drop', onDrop);
    return () => {
      host.removeEventListener('pointerdown', onPointerDown, true);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', onPointerUp);
      host.removeEventListener('contextmenu', onContextMenu);
      host.removeEventListener('dragover', onDragOver);
      host.removeEventListener('dragleave', onDragLeave);
      host.removeEventListener('drop', onDrop);
    };
  }, []);

  const look = SCENE_LOOK[theme];
  const initial = useMemo(() => viewPoses(scene.bounds).top, []);
  const previewColor = useMemo(() => sceneColor(ink(MARK_COLOR.equipment)), [theme]);

  return (
    <>
      <div ref={hostRef} className="viewport-canvas" data-tool={tool.kind} data-walking={walking || undefined}>
        <Canvas
          frameloop="demand"
          flat
          shadows={{ type: THREE.PCFSoftShadowMap }}
          dpr={walking ? [1, 1.5] : [1, 2]}
          gl={{ antialias: true, logarithmicDepthBuffer: true }}
          camera={{ fov: 45, near: 0.1, far: 500, up: [0, 0, 1], position: [initial.position.x, initial.position.y, initial.position.z] }}
        >
          <Lights theme={theme} bounds={scene.bounds} shadows={view3d.shadows} wide={(project.outdoor ?? []).some(item => item.heightM > 0.2) && opacityOf('site') > 0} />
          {view3d.sky && <Sky theme={theme} walking={walking} />}
          {walking && <ambientLight color={look.sky} intensity={look.indoor} />}
          <OrbitControls makeDefault enableDamping dampingFactor={0.08} zoomSpeed={1} zoomToCursor mouseButtons={MOUSE_BUTTONS} />
          <CameraRig pose={cameraPose} fitToken={fitToken} bounds={scene.bounds} walking={walking} onSettled={onCameraSettled} />
          <WalkRig start={start} world={walkWorld} host={hostRef} full={walk?.full ?? false} report={walkReport} onExit={() => onWalkEnd?.()} onFull={() => onWalkFull?.()} onCeilings={() => onWalkCeilings?.()} />
          <Bridge apiRef={apiRef} />
          {/* Through a window the grid would read as tiles on the ground. */}
          {!(walking && view3d.sky) && (
            <Grid
              args={[200, 200]}
              rotation={[Math.PI / 2, 0, 0]}
              position={[0, 0, -0.03]}
              cellSize={1}
              sectionSize={5}
              cellColor={look.gridMinor}
              sectionColor={look.gridMajor}
              cellThickness={0.6}
              sectionThickness={1}
              fadeDistance={90}
              fadeStrength={1.4}
              infiniteGrid
              side={THREE.DoubleSide}
            />
          )}
          {view3d.realistic && scene.pieces.length > 0 && opacityOf('floors') > 0 && <Ground theme={theme} bounds={scene.bounds} shadows={view3d.shadows} />}
          <Reflections>
          <group ref={piecesRef}>
            {scene.pieces.map(piece => {
              const opacity = opacityOf(piece.category);
              if (opacity <= 0 || cast?.hidden.has(piece.key)) return null;
              const selected = shownSelection.kind !== 'project' && pieceSelected(piece, shownSelection);
              if (piece.shape === 'model') return <UnitModelPiece key={piece.key} piece={piece} opacity={opacity} selected={selected} theme={theme} shadows={view3d.shadows} />;
              if (piece.shape === 'shell') return <ShellPiece key={piece.key} piece={piece} opacity={opacity} selected={selected} theme={theme} shadows={view3d.shadows} />;
              return <Piece key={piece.key} piece={piece} opacity={opacity} selected={selected} theme={theme} shadows={view3d.shadows} />;
            })}
          </group>
          {simulation && cast && <SimulationLayer cast={cast} streams={streams} settings={simulation} paused={simulation.paused} theme={theme} shadows={view3d.shadows} airShown={opacityOf('ducts') > 0} opacityOf={opacityOf} />}
          </Reflections>
          <mesh ref={previewRef} visible={false} raycast={noRaycast}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color={previewColor} transparent opacity={0.35} roughness={0.8} depthWrite={false} />
          </mesh>
          <LabelProjector labels={labels} elements={labelEls} />
          <MarkProjector marks={clashMarks.map(clash => ({ key: clashKey(clash), at: clash.at }))} elements={clashEls} />
          <NorthProjector northDeg={project.northDeg ?? 0} glyph={northRef} />
        </Canvas>
        <div className="viewport-labels" aria-hidden="true">
          {labels.map(label => (
            <div
              key={label.key}
              ref={el => {
                if (el) labelEls.current.set(label.key, el);
                else labelEls.current.delete(label.key);
              }}
              className={['viewport-label', label.rank >= LABEL_ACTIVE ? 'is-active' : '', label.color ? 'is-tag' : ''].filter(Boolean).join(' ')}
              style={{ opacity: Math.max(0.45, label.opacity), ...(label.color ? { color: ink(label.color), borderColor: ink(label.color) } : {}) }}
            >
              {label.text}
              {label.detail && <small>{label.detail}</small>}
            </div>
          ))}
        </div>
        {clashMarks.length > 0 && (
          <div className="viewport-labels">
            {clashMarks.map(clash => (
              <div
                key={clashKey(clash)}
                ref={el => {
                  if (el) clashEls.current.set(clashKey(clash), el);
                  else clashEls.current.delete(clashKey(clash));
                }}
                className="viewport-clash"
                role="button"
                aria-label="Clash: show the duct"
                title="Clash: see Check"
                onClick={() => onSelect({ kind: 'duct', id: clash.runId })}
              >
                !
              </div>
            ))}
          </div>
        )}
        {!walking && (
          <div className="viewport-north" role="img" aria-label="North">
            <NorthGlyph degrees={0} groupRef={northRef} />
          </div>
        )}
        {walking && walkWorld && <WalkHud project={project} world={walkWorld} report={walkReport} />}
      </div>
      <AirKey entries={airKey} mixed={false} />
    </>
  );
}
