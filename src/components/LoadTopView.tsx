import { memo, type ReactElement } from 'react';
import type { LoadPlaced } from '@/domain/loadLayout';
import { furnitureModel, personModel } from '@/domain/loadModels';
import { ink, PLAN_COLOR } from '@/domain/theme';
import { topView, type TopShape } from '@/domain/topView';
import type { UnitModel } from '@/domain/unitModels';

/** How much of the load's colour each tone takes, percent; the rest is the paper. */
const SHARE = [4, 14, 30, 50, 74];
const tone = (shape: TopShape) => `color-mix(in srgb, currentColor ${SHARE[shape.tone]}%, ${PLAN_COLOR.paper})`;

/** The drawing of each model from above, made once: a room of people and chairs repeats a few models many times. */
const drawn = new Map<string, ReactElement>();

/** One model from above, round its own origin. Takes the colour of what it is drawn in. */
export const ModelTopView = memo(function ModelTopView({ model }: { model: UnitModel }) {
  let shapes = drawn.get(model.key);
  if (!shapes) {
    shapes = (
      <g stroke="currentColor" strokeOpacity={0.75} strokeWidth={0.7} strokeLinejoin="round">
        {topView(model).map((shape, index) =>
          shape.k === 'ellipse' ? (
            <ellipse key={index} cx={shape.x} cy={shape.y} rx={shape.rx} ry={shape.ry} fill={tone(shape)} vectorEffect="non-scaling-stroke" />
          ) : (
            <polygon key={index} points={shape.points.map(([x, y]) => `${x.toFixed(4)},${y.toFixed(4)}`).join(' ')} fill={tone(shape)} vectorEffect="non-scaling-stroke" />
          ),
        )}
      </g>
    );
    drawn.set(model.key, shapes);
  }
  return shapes;
});

const at = (part: LoadPlaced) => `translate(${part.x} ${part.y}) rotate(${(part.yaw * 180) / Math.PI})`;

/** Lights hang over everything, so the plan shows them see-through: an outline with its cross. */
function Light({ part }: { part: Extract<LoadPlaced, { k: 'light' }> }) {
  const line = { fill: 'currentColor', fillOpacity: 0.12, stroke: 'currentColor', strokeWidth: 1.2, vectorEffect: 'non-scaling-stroke' as const };
  if (part.fixture === 'troffer') {
    return (
      <g transform={at(part)}>
        <rect x={-0.61} y={-0.305} width={1.22} height={0.61} {...line} />
        <path d="M-0.61 -0.305 L0.61 0.305 M-0.61 0.305 L0.61 -0.305" {...line} strokeWidth={0.6} strokeOpacity={0.6} />
      </g>
    );
  }
  return (
    <g transform={at(part)}>
      <circle r={0.19} {...line} />
      <path d="M-0.13 0 H0.13 M0 -0.13 V0.13" {...line} />
    </g>
  );
}

/** What a load puts in the room, where it stands: tables, chairs, people, desks, lights. */
export const PlacedTopView = memo(function PlacedTopView({ placed, color }: { placed: readonly LoadPlaced[]; color: string }) {
  // People sit on their chairs, and tables stand over their knees.
  const order = (part: LoadPlaced) => (part.k === 'light' ? 3 : part.k === 'person' ? (part.pose === 'sit' || part.pose === 'watch' ? 1 : 2) : /chair|stool|seat|bench$/.test(part.kind) && part.kind !== 'bench' ? 0 : part.kind === 'booth' ? 0 : 2);
  return (
    <g color={ink(color)}>
      {[...placed].sort((a, b) => order(a) - order(b)).map((part, index) =>
        part.k === 'light' ? (
          <Light key={index} part={part} />
        ) : (
          <g key={index} transform={at(part)}>
            <ModelTopView model={part.k === 'person' ? personModel(part.variant, part.pose, part.outfit) : furnitureModel(part.kind, part.length)} />
          </g>
        ),
      )}
    </g>
  );
});

