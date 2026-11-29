# Light and dark themes

Users pick **Settings → Appearance**: Match system (default), Light or Dark. The choice is stored in this browser as
`hvac-theme` (`light`, `dark`, or absent for system) and applied as `data-theme` on `<html>`. A boot script in the root
layout (`src/domain/themeBoot.ts`) applies it before the first paint, so a dark page never flashes light.
`useThemeSync()` in `App.tsx` follows the system setting live while the choice is "Match system".

## Where colours come from

| Kind of colour | Where | How it changes in dark |
|---|---|---|
| UI (panels, text, buttons, borders, states) | Tokens in `:root` and `:root[data-theme="dark"]` in `src/app/globals.css` | Hand-picked dark values |
| Plan neutrals (paper, ink, grid, selection, halos, dimension teal) | `--plan-*` tokens; `PLAN_COLOR` in `src/domain/theme.ts` | Hand-picked dark values |
| Data colours (air types, wall constructions, loads, loops, unit streams) | Hex in `ductCatalog.ts`, `walls.ts`, `loadCatalog.ts`, `PlanView.tsx` | `ink()` / `wash()` |
| 3D view (sky with its zenith, horizon and field, light, sun and fill, indoor light while walking, grid, edges, selection edge) | `SCENE_LOOK` in `Viewport.tsx` | Swapped on the theme event |
| 3D equipment and load finishes (painted casing, stainless, coil, wood, cloth, skin, glass, glowing lamps and burners…) | `SCENE_LOOK[theme].finishes` in `Viewport.tsx`; parts name a `UnitMaterial`, never a colour | Hand-picked darker values; `air` parts use `ink()` of the piece's own colour (its air, or its load category) |
| 3D plants (leaves, needles, bark) | `SCENE_LOOK[theme].finishes` (`leaf`, `leafDark`, `leafCore`, `needle`, `bark`); sprays and bark are drawn in `foliageTextures.ts`, close to white, and take the finish's colour | Hand-picked darker values |
| 3D building materials (brick, block, gypsum, carpet, membrane…), ground, corner shading | `SCENE_LOOK[theme].surfaces`, `.ground`, `.shading`, `.bounce` in `Viewport.tsx`: a main and a joint colour per pattern. Site ground (grass, soil, gravel, water, asphalt, paving, marking) uses the same lists. Patterns are drawn in `surfaceTextures.ts`, with no colour of their own | Hand-picked darker values; room fills only tint them (hue, not lightness); wall tops, roof caps and unassigned surfaces are `ink()` of the plan colour |
| 3D model colours (rooms, walls, openings, terminals, ducts, loads) | The plan's data colours on each piece of `buildScene()` (`src/domain/scene3d.ts`), resolved by `sceneColor()` in `src/domain/sceneColor.ts` | `sceneColor(wash(color))` for fills (floors, roofs, loads without a model), `sceneColor(ink(color))` for the rest; flow chevrons mix `ink()` of the air colour with `--flow-mark` (60 %), a pale token in both themes, because the halo is dark in dark; selection uses `--plan-select` |
| 3D labels and north arrow | HTML over the canvas: `.viewport-label` and the plan's `NorthGlyph` | Tokens (`--float-bg`, `--ink`, `--plan-compass`); OUTSIDE AIR tags use `ink()` of their colour |

Data colours stay hex so that both views can use them. three.js needs numbers, so the 3D view resolves the same CSS
(`ink(color)`, `wash(color)`, `var(--token)`) through `sceneColor()`, which asks the browser for the colour in the
current theme. Never hard-code a 3D colour in `Viewport.tsx` outside `SCENE_LOOK`. On the plan and in HTML swatches, wrap them:

- `ink(color)`: lines, text, markers, small swatches and translucent tints. Light: unchanged. Dark: OKLCH lightness
  becomes `0.48 + 0.55 L`, chroma × 0.9. Every colour reads on the dark paper, and a darker colour stays darker than a
  lighter one (a plain "at least L" lift made framed and masonry walls look the same).
- `wash(color)`: opaque pale fills such as room colours. Light: unchanged. Dark: lightness capped at 0.31, a dark tint
  of the same hue.
- `fade(color, amount)`: a colour mixed toward the plan background (white in light, the paper in dark). Use it instead
  of mixing toward white in JS.
- `ink()` and `wash()` pass through `none`, `transparent`, `currentColor`, `var(...)`, `color-mix(...)` and colours
  they already wrapped, so wrapping a value that might be one of those is safe.

These use CSS relative colour syntax (`oklch(from …)`), which works in SVG presentation attributes and inline styles.

Greys in the data colours must be exactly neutral (`#adadad`, not `#aeadab`): `oklch(from …)` gives a near-grey a
wandering hue, and it turns pink in dark.

## Rules

- Never hard-code a colour in a component or a new CSS rule. Use a token, or add one to **both** `:root` and the dark
  block, with a light value that keeps the light theme exactly as it was.
- White on the plan is almost always a halo or a hollow fill: use `PLAN_COLOR.halo` (white in light, the paper in dark),
  not `#fff`.
- Text on a coloured marker uses `PLAN_COLOR.halo` too, so it stays readable when `ink()` lightens the marker in dark.
- Dark palette principles: blue-slate neutrals; surfaces get lighter as they rise (background → panels → cards and
  menus → hover); text is off-white (`#e2e8ed`), never pure white; the accent teal is lifted for text (`#6ccbd3`) and
  kept deeper for filled buttons (`#17808a`, white text); warnings and errors are muted tints with light text; the
  selection orange is the same in both themes.
- The tutorial pictures are always light (see [tutorials.md](tutorials.md)).

## Checking a colour change

1. Typecheck.
2. Light: run `npm run tutorial:screenshots` and compare with the committed pictures; a token change that keeps light
   values should change no pixel beyond compression noise.
3. Dark: open the Full-service restaurant template with `hvac-theme` set to `dark` and look at every phase, the 3D view,
   Schedule, Library and Settings, in full resolution (the headless helper in `scripts/lib/cdp.mjs` is handy for this).
   Check that walls, air types and loads stay distinguishable and that labels read on the paper.
