/**
 * Depth offsets that work with the logarithmic depth buffer. There, shaders write their own depth, and three.js's
 * `polygonOffset` does nothing. A material with `defines={{ ...pull(…) }}` is drawn as if that much nearer to the camera,
 * as a share of the distance, so it wins over a surface in the same plane.
 */
import * as THREE from 'three';

const CHUNK = THREE.ShaderChunk.logdepthbuf_fragment;
if (!CHUNK.includes('DEPTH_PULL')) {
  THREE.ShaderChunk.logdepthbuf_fragment = CHUNK.replace('log2( vFragDepth )', 'log2( vFragDepth * DEPTH_PULL )').replace('#if defined( USE_LOGDEPTHBUF )', '#ifndef DEPTH_PULL\n\t#define DEPTH_PULL 1.0\n#endif\n#if defined( USE_LOGDEPTHBUF )');
}

const pulled = (share: number) => (1 - share).toFixed(6);

/** Outlines, over the faces they outline. */
export const LINE_PULL = { DEPTH_PULL: pulled(0.0006) };
/** Marks painted on a surface. */
export const MARK_PULL = { DEPTH_PULL: pulled(0.0004) };
/** Walls, over the backs of things that stand in them. A standard material needs its own define too. */
export const WALL_PULL = { STANDARD: '', DEPTH_PULL: pulled(0.00015) };
export const NO_PULL = { STANDARD: '' };
