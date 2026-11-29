/**
 * Simulation mode inside the 3D view: air marks along their streams, and the cast (people, doors, vehicles) drawn where
 * their scripts put them. What moves and where comes from `simulation.ts` and `simulationActors.ts`.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sceneColor } from '@/domain/sceneColor';
import { along, type AirStream, type SimulationSettings } from '@/domain/simulation';
import type { Cast, LookNeed, Pose3D } from '@/domain/simulationActors';
import type { Vec3 } from '@/domain/scene3d';
import { ink, type Theme } from '@/domain/theme';
import type { UnitMaterial } from '@/domain/unitModels';
import { unitGeometry } from './unitGeometry';

const noRaycast = () => undefined;
/** A slow frame is not caught up with: things would jump. */
const LONGEST_STEP_S = 0.1;

/** Leaves stir while a simulation runs: shared by every plant's material. */
export const WIND = { time: { value: 0 }, strength: { value: 0 } };

/** A dart pointing along +x, 1 m long. */
function dart(): THREE.BufferGeometry {
  const geometry = new THREE.ConeGeometry(0.2, 1, 8);
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}

const X = new THREE.Vector3(1, 0, 0);
/** Marks shrink over this much of the ends of a stream. */
const FADE_M = 0.5;
/** Nearer the eye than this, marks shrink, so walking through air does not block the view. */
const NEAR_M = 2.5;
/** Farther than this they grow, up to a limit, so they can still be made out from outside. */
const FAR_M = 11;
const FAR_GROWTH = 1.6;

function Air({ streams, theme, clock }: { streams: readonly AirStream[]; theme: Theme; clock: { current: number } }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(dart, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const total = streams.reduce((sum, stream) => sum + stream.count, 0);
  const colors = useMemo(() => {
    const cache = new Map<string, THREE.Color>();
    const of = (hex: string) => {
      if (!cache.has(hex)) cache.set(hex, new THREE.Color(sceneColor(ink(hex))));
      return cache.get(hex)!;
    };
    return streams.map(stream => [of(stream.from), of(stream.to)] as const);
  }, [streams, theme]);
  const work = useMemo(() => ({ spot: { p: [0, 0, 0] as Vec3, d: [1, 0, 0] as Vec3 }, matrix: new THREE.Matrix4(), turn: new THREE.Quaternion(), at: new THREE.Vector3(), dir: new THREE.Vector3(), scale: new THREE.Vector3(), color: new THREE.Color() }), []);
  useFrame(({ camera }) => {
    const mesh = ref.current;
    if (!mesh) return;
    let index = 0;
    streams.forEach((stream, which) => {
      const length = stream.at[stream.at.length - 1];
      const moved = clock.current * stream.speed;
      for (let n = 0; n < stream.count; n += 1) {
        const s = (((n + stream.phase) / stream.count) * length + moved) % length;
        along(stream.points, stream.at, s, work.spot);
        const { p, d } = work.spot;
        work.dir.set(d[0], d[1], d[2]).normalize();
        work.at.set(p[0] - d[1] * stream.side, p[1] + d[0] * stream.side, p[2]);
        work.turn.setFromUnitVectors(X, work.dir);
        const shown = stream.fade ? Math.min(1, s / FADE_M, (length - s) / FADE_M) : 1;
        const away = work.at.distanceTo(camera.position);
        const seen = Math.min(1, away / NEAR_M) * Math.max(1, Math.min(FAR_GROWTH, away / FAR_M));
        const size = Math.max(0.001, stream.size * shown * seen);
        work.matrix.compose(work.at, work.turn, work.scale.set(size, size, size));
        mesh.setMatrixAt(index, work.matrix);
        mesh.setColorAt(index, work.color.copy(colors[which][0]).lerp(colors[which][1], s / length));
        index += 1;
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  if (total === 0) return null;
  return (
    <instancedMesh key={total} ref={ref} args={[geometry, undefined, total]} frustumCulled={false} raycast={noRaycast} renderOrder={3}>
      <meshBasicMaterial transparent opacity={0.9} depthWrite={false} />
    </instancedMesh>
  );
}

interface Drawn {
  matrices: THREE.InstancedBufferAttribute;
  meshes: THREE.InstancedMesh[];
  count: number;
}

const Z = new THREE.Vector3(0, 0, 1);

function Crowd({ cast, materialOf, shadows, opacityOf }: { cast: Cast; materialOf: (material: UnitMaterial, color: string, category: LookNeed['category']) => THREE.Material; shadows: boolean; opacityOf: (category: LookNeed['category']) => number }) {
  const drawn = useMemo(() => {
    const result = new Map<string, Drawn>();
    for (const need of cast.looks) {
      if (opacityOf(need.category) <= 0) continue;
      const matrices = new THREE.InstancedBufferAttribute(new Float32Array(need.most * 16), 16);
      matrices.setUsage(THREE.DynamicDrawUsage);
      const meshes = unitGeometry(need.model).meshes.map(({ material, geometry }) => {
        const mesh = new THREE.InstancedMesh(geometry, materialOf(material, need.color, need.category), need.most);
        // One list of places for every material of the model.
        mesh.instanceMatrix = matrices;
        mesh.frustumCulled = false;
        mesh.raycast = noRaycast;
        mesh.castShadow = shadows && need.category !== 'openings';
        mesh.receiveShadow = shadows;
        mesh.visible = false;
        return mesh;
      });
      result.set(need.key, { matrices, meshes, count: 0 });
    }
    return result;
  }, [cast, materialOf, shadows, opacityOf]);
  const list = useMemo(() => [...drawn.values()].flatMap(entry => entry.meshes), [drawn]);
  useEffect(() => () => list.forEach(mesh => mesh.dispose()), [list]);
  const work = useMemo(() => ({ matrix: new THREE.Matrix4(), turn: new THREE.Quaternion(), lean: new THREE.Quaternion(), at: new THREE.Vector3(), one: new THREE.Vector3(1, 1, 1) }), []);
  useFrame(() => {
    drawn.forEach(entry => (entry.count = 0));
    const push = (pose: Pose3D) => {
      const entry = drawn.get(pose.look);
      if (!entry || entry.count >= entry.matrices.count) return;
      work.turn.setFromAxisAngle(Z, pose.yaw);
      if (pose.lean) work.turn.multiply(work.lean.setFromAxisAngle(X, pose.lean));
      work.matrix.compose(work.at.set(...pose.at), work.turn, work.one);
      work.matrix.toArray(entry.matrices.array, entry.count * 16);
      entry.count += 1;
    };
    for (const actor of cast.actors) actor.show(push);
    drawn.forEach(entry => {
      entry.matrices.needsUpdate = true;
      for (const mesh of entry.meshes) {
        mesh.count = entry.count;
        mesh.visible = entry.count > 0;
      }
    });
  });
  return (
    <group>
      {list.map(mesh => (
        <primitive key={mesh.uuid} object={mesh} />
      ))}
    </group>
  );
}

export interface SimulationProps {
  cast: Cast;
  streams: readonly AirStream[];
  settings: SimulationSettings;
  paused: boolean;
  theme: Theme;
  shadows: boolean;
  airShown: boolean;
  materialOf: (material: UnitMaterial, color: string, category: LookNeed['category']) => THREE.Material;
  opacityOf: (category: LookNeed['category']) => number;
}

export function Simulation({ cast, streams, settings, paused, theme, shadows, airShown, materialOf, opacityOf }: SimulationProps) {
  const invalidate = useThree(state => state.invalidate);
  const clock = useRef(0);
  useEffect(() => invalidate(), [invalidate, paused, cast, streams]);
  useEffect(() => {
    WIND.strength.value = 1;
    return () => {
      WIND.strength.value = 0;
      invalidate();
    };
  }, [invalidate]);
  useFrame((_, delta) => {
    if (paused) return;
    const dt = Math.min(delta, LONGEST_STEP_S) * settings.speed;
    clock.current += dt;
    WIND.time.value = clock.current;
    for (const actor of cast.actors) actor.step(dt, clock.current);
    // The view draws only when asked: this keeps it going.
    invalidate();
  });
  return (
    <>
      {settings.air && airShown && <Air streams={streams} theme={theme} clock={clock} />}
      <Crowd cast={cast} materialOf={materialOf} shadows={shadows} opacityOf={opacityOf} />
    </>
  );
}
