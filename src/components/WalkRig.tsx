'use client';

/**
 * Walking in the 3D view: the camera at eye height, WASD to walk, the mouse to look around, Esc to leave. The mouse is
 * captured (pointer lock), so there is no cursor; where the browser refuses, the cursor is hidden and moving the mouse
 * still looks around. F fills the screen, C shows or hides the ceilings. Nothing is drawn while standing still.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { PLAN_COLOR, wash } from '@/domain/theme';
import type { Project } from '@/domain/types';
import { EYE_M, FLOOR_TOP_M, roomAt, walkBy, walkWorld, type Walker, type WalkStart, type WalkWorld } from '@/domain/walk';
import { roomFill } from '@/domain/walls';

const WALK_M_S = 1.7;
const RUN_M_S = 5;
const TURN_RAD_S = 1.9;
const LOOK_RAD_PX = 0.0024;
const PITCH_MAX = (80 * Math.PI) / 180;
const WALK_FOV = 62;
const WALK_NEAR = 0.05;
const FLY_MS = 900;
/** A jump the browser sometimes reports when it captures the mouse; not a real movement. */
const SPIKE_PX = 200;

const MOVES: Record<string, 'forward' | 'back' | 'left' | 'right' | 'turnLeft' | 'turnRight' | 'run'> = {
  KeyW: 'forward',
  KeyS: 'back',
  KeyA: 'left',
  KeyD: 'right',
  ArrowUp: 'forward',
  ArrowDown: 'back',
  ArrowLeft: 'turnLeft',
  ArrowRight: 'turnRight',
  ShiftLeft: 'run',
  ShiftRight: 'run',
};

/** Where the walker is, for the mini-map and the room name. Called on every frame that moves. */
export type WalkReport = (at: Walker & { yaw: number; roomId: string | null }) => void;

interface View {
  position: THREE.Vector3;
  rotation: THREE.Quaternion;
  fov: number;
  near: number;
}

const readView = (camera: THREE.PerspectiveCamera): View => ({ position: camera.position.clone(), rotation: camera.quaternion.clone(), fov: camera.fov, near: camera.near });

function writeView(camera: THREE.PerspectiveCamera, view: View): void {
  camera.position.copy(view.position);
  camera.quaternion.copy(view.rotation);
  camera.fov = view.fov;
  camera.near = view.near;
  camera.updateProjectionMatrix();
}

const looking = new THREE.Matrix4();
function rotationFor(yaw: number, pitch: number, up: THREE.Vector3): THREE.Quaternion {
  const ahead = new THREE.Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch));
  return new THREE.Quaternion().setFromRotationMatrix(looking.lookAt(new THREE.Vector3(), ahead, up));
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/** Moves the camera while `start` is set, and gives the orbit view back when it is cleared. */
export function WalkRig({ start, world, host, full, report, onExit, onFull, onCeilings }: { start: WalkStart | null; world: WalkWorld | null; host: RefObject<HTMLElement | null>; full: boolean; report: MutableRefObject<WalkReport | null>; onExit: () => void; onFull: () => void; onCeilings: () => void }) {
  const camera = useThree(state => state.camera) as THREE.PerspectiveCamera;
  const controls = useThree(state => state.controls) as OrbitControlsImpl | null;
  const invalidate = useThree(state => state.invalidate);
  const worldRef = useRef(world);
  worldRef.current = world;
  const actions = useRef({ onExit, onFull, onCeilings });
  actions.current = { onExit, onFull, onCeilings };
  /** Leaving full view on purpose, so it does not end the walk as Esc does. */
  const leaving = useRef(false);
  const walker = useRef<(Walker & { yaw: number; pitch: number; eye: number; vx: number; vy: number; turn: number }) | null>(null);
  const keys = useRef(new Set<string>());
  const orbit = useRef<View | null>(null);
  const fly = useRef<{ from: View; to: () => View; started: number; done?: () => void } | null>(null);

  useEffect(() => {
    if (!start || !controls) return;
    const element = host.current;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const held = keys.current;
    leaving.current = false;
    if (!orbit.current) orbit.current = readView(camera);
    controls.enabled = false;
    walker.current = { x: start.x, y: start.y, z: start.z, yaw: start.yaw, pitch: 0, eye: start.z + FLOOR_TOP_M + EYE_M, vx: 0, vy: 0, turn: 0 };
    const view = (): View => {
      const at = walker.current!;
      return { position: new THREE.Vector3(at.x, at.y, at.eye), rotation: rotationFor(at.yaw, at.pitch, camera.up), fov: WALK_FOV, near: WALK_NEAR };
    };
    if (still) writeView(camera, view());
    else fly.current = { from: readView(camera), to: view, started: performance.now() };
    invalidate();

    // The Walk button keeps no focus, so Space and Enter cannot press it again.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const capture = () => {
      if (!element || document.pointerLockElement === element) return;
      // Refused (too soon after the last one, or not allowed): the hidden cursor still looks around.
      try {
        const asked = element.requestPointerLock() as Promise<void> | undefined;
        asked?.catch?.(() => undefined);
      } catch {
        // As above.
      }
    };
    capture();
    let locked = document.pointerLockElement === element;
    const onLock = () => {
      const now = document.pointerLockElement === element;
      // Esc releases the mouse without a key press reaching the page. Losing it by leaving the window does not end the walk.
      // Nor does going to full view, which may let go of the mouse on the way.
      if (locked && !now && performance.now() - grown < 1500) capture();
      else if (locked && !now && document.hasFocus() && !document.hidden) actions.current.onExit();
      locked = now;
    };
    let grown = -Infinity;
    const onFullscreen = () => {
      if (document.fullscreenElement) {
        grown = performance.now();
        capture();
      } else if (leaving.current) leaving.current = false;
      else actions.current.onExit();
    };
    const onMove = (event: MouseEvent) => {
      const at = walker.current;
      if (!at || (!locked && !(event.target instanceof Node && element?.contains(event.target)))) return;
      if (Math.abs(event.movementX) > SPIKE_PX || Math.abs(event.movementY) > SPIKE_PX) return;
      at.yaw -= event.movementX * LOOK_RAD_PX;
      at.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, at.pitch - event.movementY * LOOK_RAD_PX));
      invalidate();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (typing(event.target)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) {
        held.clear();
        // No undo behind the walker's back; the browser's own shortcuts still work.
        event.stopPropagation();
        return;
      }
      // Walking owns the keyboard: Delete must not remove the selected space.
      event.stopPropagation();
      if (event.key === 'Escape') {
        actions.current.onExit();
        return;
      }
      if (!event.repeat && event.code === 'KeyF') actions.current.onFull();
      if (!event.repeat && event.code === 'KeyC') actions.current.onCeilings();
      if (MOVES[event.code]) {
        event.preventDefault();
        held.add(event.code);
        invalidate();
      } else if (event.code === 'Space') event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      held.delete(event.code);
    };
    const release = () => held.clear();
    // Clicks do nothing but capture the mouse again after the window lost it.
    const onPress = (event: PointerEvent) => {
      event.stopPropagation();
      capture();
    };
    document.addEventListener('pointerlockchange', onLock);
    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('mousemove', onMove);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', release);
    element?.addEventListener('pointerdown', onPress, true);
    return () => {
      document.removeEventListener('pointerlockchange', onLock);
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('mousemove', onMove);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', release);
      element?.removeEventListener('pointerdown', onPress, true);
      held.clear();
      if (document.pointerLockElement === element) document.exitPointerLock();
      const back = orbit.current;
      walker.current = null;
      const done = () => {
        orbit.current = null;
        controls.enabled = true;
        controls.update();
      };
      if (!back) return;
      if (still) {
        writeView(camera, back);
        done();
      } else fly.current = { from: readView(camera), to: () => back, started: performance.now(), done };
      invalidate();
    };
  }, [start, controls, camera, host, invalidate]);

  // After the mouse is captured: going full screen uses up the click that allows both.
  useEffect(() => {
    const stage = host.current?.closest('.stage-canvas');
    if (!full || !start || !stage) return;
    // Refused: the view still fills the window.
    if (document.fullscreenElement !== stage) void stage.requestFullscreen?.().catch(() => undefined);
    return () => {
      if (document.fullscreenElement !== stage) return;
      leaving.current = true;
      void document.exitFullscreen().catch(() => undefined);
    };
  }, [full, start, host]);

  useFrame((_, delta) => {
    const at = walker.current;
    // A slow frame still covers its time, so the pace holds on a slow machine; the first one after a rest does not jump.
    const dt = Math.min(delta, 0.12);
    let moving = false;
    if (at && worldRef.current) {
      const held = keys.current;
      const want = (move: string) => [...held].some(code => MOVES[code] === move);
      const ahead = (want('forward') ? 1 : 0) - (want('back') ? 1 : 0);
      const side = (want('right') ? 1 : 0) - (want('left') ? 1 : 0);
      const turn = (want('turnLeft') ? 1 : 0) - (want('turnRight') ? 1 : 0);
      const speed = (want('run') ? RUN_M_S : WALK_M_S) / Math.max(1, Math.hypot(ahead, side));
      // Ease in and out of every movement.
      const ease = 1 - Math.exp(-dt * 12);
      const cos = Math.cos(at.yaw);
      const sin = Math.sin(at.yaw);
      at.vx += ((cos * ahead + sin * side) * speed - at.vx) * ease;
      at.vy += ((sin * ahead - cos * side) * speed - at.vy) * ease;
      at.turn += (turn * TURN_RAD_S - at.turn) * ease;
      at.yaw += at.turn * dt;
      if (Math.hypot(at.vx, at.vy) > 0.01) Object.assign(at, walkBy(worldRef.current, at, at.vx * dt, at.vy * dt));
      else at.vx = at.vy = 0;
      if (Math.abs(at.turn) < 0.01) at.turn = 0;
      const eye = at.z + FLOOR_TOP_M + EYE_M;
      at.eye = Math.abs(eye - at.eye) < 0.002 ? eye : at.eye + (eye - at.eye) * ease;
      moving = at.vx !== 0 || at.vy !== 0 || at.turn !== 0 || at.eye !== eye || ahead !== 0 || side !== 0 || turn !== 0;
    }
    const flight = fly.current;
    if (flight) {
      const t = Math.min(1, (performance.now() - flight.started) / FLY_MS);
      const eased = easeInOut(t);
      const to = flight.to();
      writeView(camera, {
        position: flight.from.position.clone().lerp(to.position, eased),
        rotation: flight.from.rotation.clone().slerp(to.rotation, eased),
        fov: THREE.MathUtils.lerp(flight.from.fov, to.fov, eased),
        near: t < 1 ? Math.min(flight.from.near, to.near) : to.near,
      });
      if (t >= 1) {
        fly.current = null;
        flight.done?.();
      }
      moving = true;
    } else if (at) {
      camera.position.set(at.x, at.y, at.eye);
      camera.quaternion.copy(rotationFor(at.yaw, at.pitch, camera.up));
    }
    if (at) report.current?.({ x: at.x, y: at.y, z: at.z, yaw: at.yaw, roomId: worldRef.current ? roomAt(worldRef.current, at.x, at.y, at.z)?.id ?? null : null });
    if (moving) invalidate();
  });
  return null;
}

const KEYS: { keys: string[]; label: string }[] = [
  { keys: ['W', 'A', 'S', 'D'], label: 'walk' },
  { keys: ['Mouse'], label: 'look around' },
  { keys: ['Shift'], label: 'hold to go faster' },
  { keys: ['C'], label: 'ceilings' },
  { keys: ['F'], label: 'full view' },
  { keys: ['Esc'], label: 'exit' },
];

const MAP_PX = 168;

/** Over the canvas while walking: the room you are in, the keys, and a small map with you on it. */
export function WalkHud({ project, world, report }: { project: Project; world: WalkWorld; report: MutableRefObject<WalkReport | null> }) {
  const [here, setHere] = useState<{ roomId: string | null; level: number }>({ roomId: null, level: 0 });
  const hereRef = useRef(here);
  const marker = useRef<SVGGElement | null>(null);
  const map = useMemo(() => {
    const floor = world.rooms.filter(room => Math.abs(room.z - here.level) < 1.5);
    const points = (floor.length > 0 ? floor : world.rooms).flatMap(room => room.loop);
    const x0 = Math.min(...points.map(point => point.x));
    const x1 = Math.max(...points.map(point => point.x));
    const y0 = Math.min(...points.map(point => point.y));
    const y1 = Math.max(...points.map(point => point.y));
    const span = Math.max(x1 - x0, y1 - y0, 4);
    return { floor, x0, x1, y0, y1, pad: span * 0.07, span };
  }, [world, here.level]);
  useEffect(() => {
    report.current = at => {
      // Out on the site, the marker waits at the map's edge.
      const x = Math.min(map.x1 + map.pad / 2, Math.max(map.x0 - map.pad / 2, at.x));
      const y = Math.min(map.y1 + map.pad / 2, Math.max(map.y0 - map.pad / 2, at.y));
      marker.current?.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${((at.yaw * 180) / Math.PI).toFixed(1)})`);
      if (hereRef.current.roomId === at.roomId && Math.abs(hereRef.current.level - at.z) < 0.01) return;
      hereRef.current = { roomId: at.roomId, level: at.z };
      setHere(hereRef.current);
    };
    return () => {
      report.current = null;
    };
  }, [report, map]);

  const room = project.rooms.find(item => item.id === here.roomId);
  const uses = useMemo(() => new Map(project.rooms.map(item => [item.id, item.use])), [project.rooms]);
  const width = map.x1 - map.x0 + map.pad * 2;
  const height = map.y1 - map.y0 + map.pad * 2;
  const scale = MAP_PX / Math.max(width, height);
  const mark = map.span * 0.045;
  return (
    <div className="walk-hud">
      <div className="walk-room" role="status">{room ? room.name : 'Outside'}</div>
      <div className="walk-map">
        <svg width={width * scale} height={height * scale} viewBox={`${map.x0 - map.pad} ${-(map.y1 + map.pad)} ${width} ${height}`} role="img" aria-label="Where you are">
          <g transform="scale(1 -1)">
            {map.floor.map(item => (
              <polygon
                key={item.id}
                points={item.loop.map(point => `${point.x},${point.y}`).join(' ')}
                fill={wash(roomFill(uses.get(item.id) ?? ''))}
                stroke={PLAN_COLOR.ink}
                strokeWidth={item.id === here.roomId ? 2 : 1}
                strokeOpacity={item.id === here.roomId ? 1 : 0.45}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <g ref={marker}>
              <path d={`M${mark * 1.5} 0L${-mark} ${mark}L${-mark * 0.45} 0L${-mark} ${-mark}Z`} fill={PLAN_COLOR.select} stroke={PLAN_COLOR.halo} strokeWidth={1.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </g>
          </g>
        </svg>
      </div>
      <div className="walk-keys">
        {KEYS.map(entry => (
          <span key={entry.label}>
            {entry.keys.map(key => (
              <kbd key={key}>{key}</kbd>
            ))}
            {entry.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The walking world, kept while the rooms and walls stay the same. */
export function useWalkWorld(project: Project, walking: boolean): WalkWorld | null {
  return useMemo(() => (walking ? walkWorld(project) : null), [project, walking]);
}
