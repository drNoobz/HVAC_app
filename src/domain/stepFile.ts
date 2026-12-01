/**
 * Writes a 3D model as a STEP (.stp) file, AP214, millimetres: every part a true solid with its colour, so a CAD program
 * opens the same thing the 3D view draws. Boxes, prisms, cylinders, turned parts and rings are exact; bevelled boxes are
 * written with square edges, and the few parts of other kinds (balls, bars) are left as turned or faceted shapes.
 */
import type { UnitPart, V3 } from './unitModels';

export interface StepPart {
  part: UnitPart;
  /** 0xrrggbb */
  color: number;
  at: V3;
  yaw: number;
}

type Frame = (p: V3) => V3;

/** A part's own turn (three's 'ZYX' order: x first, then y, then z). */
function turned(rot: V3 | undefined): Frame {
  if (!rot) return p => p;
  const [cx, sx, cy, sy, cz, sz] = rot.flatMap(a => [Math.cos(a), Math.sin(a)]);
  return ([x, y, z]) => {
    const [y1, z1] = [y * cx - z * sx, y * sx + z * cx];
    const [x2, z2] = [x * cy + z1 * sy, -x * sy + z1 * cy];
    return [x2 * cz - y1 * sz, x2 * sz + y1 * cz, z2];
  };
}

/** A solid's local z turned to lie along an axis. Right-handed. */
const along: Record<'x' | 'y' | 'z', Frame> = {
  x: ([x, y, z]) => [z, x, y],
  y: ([x, y, z]) => [y, z, x],
  z: p => p,
};

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** The tip of a cone is written this blunt, so it has an edge. */
const BLUNT_M = 0.0004;
const BALL_STEPS = 8;

const number = (value: number): string => {
  const text = (Math.abs(value) < 1e-9 ? 0 : value).toFixed(6).replace(/0+$/, '');
  return text === '-0.' ? '0.' : text;
};
const quoted = (text: string): string => `'${text.replace(/[^\x20-\x7e]/g, char => ({ '×': 'x', '–': '-', '—': '-', '₂': '2' })[char] ?? ' ').replace(/\\/g, '/').replace(/'/g, "''")}'`;

class Writer {
  lines: string[] = [];
  private points = new Map<string, number>();

  add(text: string): number {
    this.lines.push(text);
    return this.lines.length;
  }

  /** Metres in, millimetres out. */
  point(p: V3): number {
    const text = p.map(value => number(value * 1000)).join(',');
    const hit = this.points.get(text);
    if (hit) return hit;
    const id = this.add(`CARTESIAN_POINT('',(${text}))`);
    this.points.set(text, id);
    return id;
  }

  direction(d: V3): number {
    return this.add(`DIRECTION('',(${unit(d).map(number).join(',')}))`);
  }

  placement(at: V3, axis: V3, ref: V3): number {
    return this.add(`AXIS2_PLACEMENT_3D('',#${this.point(at)},#${this.direction(axis)},#${this.direction(ref)})`);
  }

  vertex(p: V3): number {
    return this.add(`VERTEX_POINT('',#${this.point(p)})`);
  }

  line(a: V3, b: V3, va: number, vb: number): number {
    const vector = this.add(`VECTOR('',#${this.direction(sub(b, a))},1.)`);
    const curve = this.add(`LINE('',#${this.point(a)},#${vector})`);
    return this.add(`EDGE_CURVE('',#${va},#${vb},#${curve},.T.)`);
  }

  loop(edges: [edge: number, forward: boolean][]): number {
    const oriented = edges.map(([edge, forward]) => this.add(`ORIENTED_EDGE('',*,*,#${edge},${forward ? '.T.' : '.F.'})`));
    return this.add(`EDGE_LOOP('',(${oriented.map(id => `#${id}`).join(',')}))`);
  }

  face(outer: number, inner: number[], surface: number, same: boolean): number {
    const bounds = [this.add(`FACE_OUTER_BOUND('',#${outer},.T.)`), ...inner.map(loop => this.add(`FACE_BOUND('',#${loop},.T.)`))];
    return this.add(`ADVANCED_FACE('',(${bounds.map(id => `#${id}`).join(',')}),#${surface},${same ? '.T.' : '.F.'})`);
  }

  /** A solid from faces that close up, or a surface from faces that don't. */
  body(name: string, faces: number[], closed: boolean): number {
    const list = faces.map(id => `#${id}`).join(',');
    if (closed) return this.add(`MANIFOLD_SOLID_BREP(${quoted(name)},#${this.add(`CLOSED_SHELL('',(${list}))`)})`);
    return this.add(`SHELL_BASED_SURFACE_MODEL(${quoted(name)},(#${this.add(`OPEN_SHELL('',(${list}))`)}))`);
  }
}

/** A solid of flat faces: corners, and each face's corners in order, seen from outside anticlockwise. */
function polyhedron(w: Writer, name: string, corners: V3[], faces: number[][]): number {
  const vertices = corners.map(p => w.vertex(p));
  const edges = new Map<string, number>();
  const made = faces.map(face => {
    const loop = w.loop(
      face.map((a, i): [number, boolean] => {
        const b = face[(i + 1) % face.length];
        const key = a < b ? `${a}-${b}` : `${b}-${a}`;
        const [from, to] = a < b ? [a, b] : [b, a];
        if (!edges.has(key)) edges.set(key, w.line(corners[from], corners[to], vertices[from], vertices[to]));
        return [edges.get(key)!, a < b];
      })
    );
    // Newell's normal: right for an outline that turns in and out.
    const normal: V3 = [0, 0, 0];
    face.forEach((a, i) => {
      const [p, q] = [corners[a], corners[face[(i + 1) % face.length]]];
      normal[0] += (p[1] - q[1]) * (p[2] + q[2]);
      normal[1] += (p[2] - q[2]) * (p[0] + q[0]);
      normal[2] += (p[0] - q[0]) * (p[1] + q[1]);
    });
    const plane = w.add(`PLANE('',#${w.placement(corners[face[0]], normal, sub(corners[face[1]], corners[face[0]]))})`);
    return w.face(loop, [], plane, true);
  });
  return w.body(name, made, true);
}

/** An outline (anticlockwise) pushed from z0 to z1. */
function extruded(w: Writer, name: string, outline: [number, number][], z0: number, z1: number, frame: Frame): number {
  const area = outline.reduce((sum, [x, y], i) => sum + x * outline[(i + 1) % outline.length][1] - outline[(i + 1) % outline.length][0] * y, 0);
  const ring = area < 0 ? [...outline].reverse() : outline;
  const n = ring.length;
  const corners = [z0, z1].flatMap(z => ring.map(([x, y]) => frame([x, y, z])));
  const side = ring.map((_, i) => [i, (i + 1) % n, n + ((i + 1) % n), n + i]);
  const index = ring.map((_, i) => i);
  return polyhedron(w, name, corners, [[...index].reverse(), index.map(i => n + i), ...side]);
}

/** A profile of [radius, height] points turned about local z. */
function revolved(w: Writer, name: string, profile: [number, number][], frame: Frame): number | null {
  let points = profile.map(([r, z]): [number, number] => [Math.max(0, r), z]).filter(([r, z], i, all) => i === 0 || Math.hypot(r - all[i - 1][0], z - all[i - 1][1]) > 1e-6);
  if (points.length < 2) return null;
  const area = points.reduce((sum, [r, z], i) => {
    const [r2, z2] = points[(i + 1) % points.length];
    return sum + r * z2 - r2 * z;
  }, 0);
  if (area < 0) points = points.reverse();
  // A cone's tip gets a small flat.
  points = points.flatMap(([r, z], i): [number, number][] => {
    if (r > 1e-9) return [[r, z]];
    const beside = points[i === 0 ? 1 : i - 1];
    if (Math.abs(beside[1] - z) < 1e-9) return [[0, z]];
    return i === 0 ? [[0, z], [BLUNT_M, z]] : [[BLUNT_M, z], [0, z]];
  });
  const closed = points[0][0] === 0 && points[points.length - 1][0] === 0;
  const origin = frame([0, 0, 0]);
  const way = (d: V3): V3 => sub(frame(d), origin);
  const up = way([0, 0, 1]);
  const ref = way([1, 0, 0]);
  const circles = points.map(([r, z]) => {
    if (r === 0) return null;
    const at = frame([r, 0, z]);
    const vertex = w.vertex(at);
    const circle = w.add(`CIRCLE('',#${w.placement(frame([0, 0, z]), up, ref)},${number(r * 1000)})`);
    return { at, vertex, edge: w.add(`EDGE_CURVE('',#${vertex},#${vertex},#${circle},.T.)`) };
  });
  const faces: number[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [[r0, z0], [r1, z1]] = [points[i], points[i + 1]];
    const [a, b] = [circles[i], circles[i + 1]];
    if (!a && !b) continue;
    if (Math.abs(z1 - z0) < 1e-9) {
      // Flat: the outside is right of the way the profile goes.
      const upward = r1 < r0;
      const [big, small] = r0 > r1 ? [a!, b] : [b!, a];
      const plane = w.add(`PLANE('',#${w.placement(frame([0, 0, z0]), upward ? up : way([0, 0, -1]), ref)})`);
      faces.push(w.face(w.loop([[big.edge, upward]]), small ? [w.loop([[small.edge, !upward]])] : [], plane, true));
      continue;
    }
    if (!a || !b) continue;
    const outward = z1 > z0;
    const [low, high] = outward ? [a, b] : [b, a];
    const [rLow, rHigh, zLow, zHigh] = outward ? [r0, r1, z0, z1] : [r1, r0, z1, z0];
    const seam = w.line(low.at, high.at, low.vertex, high.vertex);
    const ring: [number, boolean][] = [[low.edge, true], [seam, true], [high.edge, false], [seam, false]];
    const loop = w.loop(outward ? ring : [...ring].reverse().map(([edge, forward]): [number, boolean] => [edge, !forward]));
    let surface: number;
    if (Math.abs(rLow - rHigh) < 1e-7) surface = w.add(`CYLINDRICAL_SURFACE('',#${w.placement(frame([0, 0, zLow]), up, ref)},${number(rLow * 1000)})`);
    else {
      const widens = rHigh > rLow;
      const angle = number(Math.atan2(Math.abs(rHigh - rLow), zHigh - zLow));
      surface = w.add(`CONICAL_SURFACE('',#${w.placement(frame([0, 0, widens ? zLow : zHigh]), widens ? up : way([0, 0, -1]), ref)},${number(Math.min(rLow, rHigh) * 1000)},${angle})`);
    }
    faces.push(w.face(loop, [], surface, outward));
  }
  return faces.length > 0 ? w.body(name, faces, closed) : null;
}

/** A ring: one face that closes on itself both ways. */
function torus(w: Writer, name: string, r: number, tube: number, frame: Frame): number {
  const origin = frame([0, 0, 0]);
  const way = (d: V3): V3 => sub(frame(d), origin);
  const [up, ref] = [way([0, 0, 1]), way([1, 0, 0])];
  const vertex = w.vertex(frame([r + tube, 0, 0]));
  const big = w.add(`EDGE_CURVE('',#${vertex},#${vertex},#${w.add(`CIRCLE('',#${w.placement(origin, up, ref)},${number((r + tube) * 1000)})`)},.T.)`);
  const small = w.add(`EDGE_CURVE('',#${vertex},#${vertex},#${w.add(`CIRCLE('',#${w.placement(frame([r, 0, 0]), way([0, -1, 0]), ref)},${number(tube * 1000)})`)},.T.)`);
  const surface = w.add(`TOROIDAL_SURFACE('',#${w.placement(origin, up, ref)},${number(r * 1000)},${number(tube * 1000)})`);
  return w.body(name, [w.face(w.loop([[big, true], [small, true], [big, false], [small, false]]), [], surface, true)], true);
}

function solidOf(w: Writer, { part, at, yaw }: StepPart): number | null {
  const turn = turned(part.rot);
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const placed: Frame = p => {
    const t = turn(p);
    const q: V3 = 'c' in part ? [t[0] + part.c[0], t[1] + part.c[1], t[2] + part.c[2]] : t;
    return [q[0] * c - q[1] * s + at[0], q[0] * s + q[1] * c + at[1], q[2] + at[2]];
  };
  const name = part.m;
  switch (part.k) {
    case 'box': {
      const [x, y, z] = part.s.map(side => side / 2);
      return extruded(w, name, [[-x, -y], [x, -y], [x, y], [-x, y]], -z, z, placed);
    }
    case 'cyl': {
      const r2 = part.r2 ?? part.r;
      return revolved(w, name, [[0, -part.h / 2], [part.r, -part.h / 2], [r2, part.h / 2], [0, part.h / 2]], p => placed(along[part.axis ?? 'z'](p)));
    }
    case 'lathe': {
      const scale = part.scale ?? [1, 1, 1];
      // A stretched turned part keeps its mean radius.
      const round = (scale[0] + scale[1]) / 2;
      return revolved(w, name, part.profile.map(([r, z]) => [r * round, z * scale[2]]), placed);
    }
    case 'ball': {
      const scale = part.scale ?? [1, 1, 1];
      const round = (scale[0] + scale[1]) / 2;
      const profile = Array.from({ length: BALL_STEPS + 1 }, (_, i): [number, number] => {
        const angle = -Math.PI / 2 + (Math.PI * i) / BALL_STEPS;
        return [i === 0 || i === BALL_STEPS ? 0 : part.r * Math.cos(angle) * round, part.r * Math.sin(angle) * scale[2]];
      });
      return revolved(w, name, profile, placed);
    }
    case 'ring':
      return torus(w, name, part.r, part.tube, placed);
    case 'limb': {
      const axis = unit(sub(part.b, part.a));
      const x = unit(cross(Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], axis));
      const y = cross(axis, x);
      const length = Math.hypot(...sub(part.b, part.a));
      const bar: Frame = ([px, py, pz]) => placed([0, 1, 2].map(k => part.a[k] + x[k] * px + y[k] * py + axis[k] * pz) as V3);
      return revolved(w, name, [[0, 0], [part.r, 0], [part.r2 ?? part.r, length], [0, length]], bar);
    }
    case 'prism': {
      const [z0, z1] = [Math.min(part.from, part.to), Math.max(part.from, part.to)];
      // u → x, v → z, push → −y; or u → y, v → z, push → x.
      if (part.plane === 'xz') return extruded(w, name, part.outline, -z1, -z0, ([u, v, push]) => placed([u, -push, v]));
      return extruded(w, name, part.outline, z0, z1, ([u, v, push]) => placed([push, u, v]));
    }
    default:
      return null;
  }
}

/** The whole model as the text of a STEP file. */
export function stepFile(name: string, parts: readonly StepPart[], notes: string): string {
  const w = new Writer();
  const context = w.add(`APPLICATION_CONTEXT('automotive design')`);
  w.add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#${context})`);
  const productContext = w.add(`PRODUCT_CONTEXT('',#${context},'mechanical')`);
  const product = w.add(`PRODUCT(${quoted(name)},${quoted(name)},${quoted(notes)},(#${productContext}))`);
  w.add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(#${product}))`);
  const formation = w.add(`PRODUCT_DEFINITION_FORMATION('','',#${product})`);
  const definitionContext = w.add(`PRODUCT_DEFINITION_CONTEXT('part definition',#${context},'design')`);
  const definition = w.add(`PRODUCT_DEFINITION('design','',#${formation},#${definitionContext})`);
  const shape = w.add(`PRODUCT_DEFINITION_SHAPE('','',#${definition})`);
  const mm = w.add('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))');
  const radian = w.add('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))');
  const steradian = w.add('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())');
  const fine = w.add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(0.001),#${mm},'distance_accuracy_value','')`);
  const units = w.add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${fine}))GLOBAL_UNIT_ASSIGNED_CONTEXT((#${mm},#${radian},#${steradian}))REPRESENTATION_CONTEXT('',''))`);
  const origin = w.placement([0, 0, 0], [0, 0, 1], [1, 0, 0]);
  const styles = new Map<number, number>();
  const styled: number[] = [];
  const bodies = parts.flatMap(entry => {
    const body = solidOf(w, entry);
    if (body == null) return [];
    if (!styles.has(entry.color)) {
      const rgb = [16, 8, 0].map(shift => number(((entry.color >> shift) & 255) / 255)).join(',');
      const colour = w.add(`COLOUR_RGB('',${rgb})`);
      const fill = w.add(`FILL_AREA_STYLE('',(#${w.add(`FILL_AREA_STYLE_COLOUR('',#${colour})`)}))`);
      const side = w.add(`SURFACE_SIDE_STYLE('',(#${w.add(`SURFACE_STYLE_FILL_AREA(#${fill})`)}))`);
      styles.set(entry.color, w.add(`PRESENTATION_STYLE_ASSIGNMENT((#${w.add(`SURFACE_STYLE_USAGE(.BOTH.,#${side})`)}))`));
    }
    styled.push(w.add(`STYLED_ITEM('',(#${styles.get(entry.color)}),#${body})`));
    return [body];
  });
  const solid = bodies.every(id => w.lines[id - 1].startsWith('MANIFOLD'));
  const representation = w.add(`${solid ? 'ADVANCED_BREP_' : ''}SHAPE_REPRESENTATION(${quoted(name)},(${[origin, ...bodies].map(id => `#${id}`).join(',')}),#${units})`);
  w.add(`SHAPE_DEFINITION_REPRESENTATION(#${shape},#${representation})`);
  w.add(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styled.map(id => `#${id}`).join(',')}),#${units})`);
  return [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION((${quoted(notes)}),'2;1');`,
    `FILE_NAME(${quoted(`${name}.stp`)},'',(''),(''),'','HVAC Project Planner','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    'ENDSEC;',
    'DATA;',
    ...w.lines.map((line, index) => `#${index + 1}=${line};`),
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
}
