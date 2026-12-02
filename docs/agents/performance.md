# Keeping the app quick

What made navigating slow (2026-12-02) and the rules that keep it quick. Measured on the Full-service restaurant
template, 12 spaces and about 4,500 elements on the page.

## Where the time went

Every click (a unit, a duct, a phase) renders the whole studio once: the plan, the side tree and the inspector. Before
the fixes, one such render took 550–800 ms on the dev server and a phase switch up to 1.9 s. Most of it was work for
things that did not change:

- **The side tree built rows nobody sees.** `ProjectTree` built every space's walls, openings and interfaces on the
  Systems tab, where it shows none of them, and the children of collapsed rows, which `TreeNode` never draws.
- **Every plan layer redrew on every click,** although a duct layer only cares whether a duct is selected.
- **`toLocaleString` with options** builds a new number formatter on every call; on a busy plan that was over 1 s.
- **3D pictures disposed their materials,** so three.js freed and recompiled its shaders for every picture
  (about 0.1 s each).

The dev server (`npm run dev`) is 5–10 times slower than a production build: React's development build checks every
element. A click that takes 0.3 s on the dev server takes about 0.05–0.1 s in production. `npm run app` runs the production
build on port 3100 (`scripts/app.mjs`).

## Rules

- **Build tree children only when the row is open:** `{!closed && children}`. The same for rows that belong to
  another tab.
- **A plan layer that is `memo`ed gets only what it needs:**
  - its own selection, through `ownSelection('duct')` in `PlanView`; anything else selected hands it the same
    `NOT_MINE`, so it does not redraw;
  - the stable handlers `layerSelect` and `layerMenu`, not `onSelect` and `onContextMenu`, which are new on every
    render;
  - arrays kept with `useMemo` (`planLoads`, `outdoorItems`, `loadProject`, `ductedPorts`), never a fresh `[]`,
    `.map()` or `{ ...project }` in JSX.
  - `DuctLayer`, `LoadMarks`, `OutdoorMarks`, `EquipmentMark` and `OpeningMarks` work this way. A new prop on one of
    them must be stable too, or the layer redraws on every click again.
- **Numbers:** `showNumber` and `scheduleNumber` use `numberFormat(digits)`, which keeps one `Intl.NumberFormat` per
  pattern. Don't call `toLocaleString` with options in render.
- **Drawings that repeat** (people and furniture from above) are built once per model: `ModelTopView` keeps its
  element by `model.key`.
- **3D pictures** keep their materials (`keptMaterial` in `modelPictures.ts`); never dispose them after a picture.
- Pure results that many components read are cached per project object (`ductDesign`, `designLoads`).

## How to measure

The scripts live in the scratchpad, not in the repository; the method is what matters.

- Drive Chrome through `scripts/lib/cdp.mjs`. Time an action from the click to the second animation frame after it.
- Count React commits per click with a stub `__REACT_DEVTOOLS_GLOBAL_HOOK__` installed before the page loads.
  `onCommitFiberRoot` gives each commit's `actualDuration`.
- Take a CPU profile (`Profiler.start` / `Profiler.stop`) and add up inclusive time per function. Development
  builds name compiled lines: read the module's code out of `/_next/static/chunks/app/page.js` to find the line.
- Compare with a production build in a copy of the project, never in this folder while the dev server runs: both
  write `.next`. Projects live in the browser's storage per address, so a build on another port shows none of the
  user's projects.
