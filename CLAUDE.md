# HVAC Project Planner — notes for agents

Next.js / React / TypeScript planning workspace for restaurant HVAC. Projects live in the browser's localStorage.
Run with `npm run dev` (port 3100). `npm run app` is the same app as a production build on port 3100 (5–10 times quicker
to use; `scripts/app.mjs`), for the user's own use: it needs the dev server stopped, builds into `.next-app`, and reuses the last build when
nothing changed. The user starts it by double-clicking `start-planner-production.command` (`start-planner.command` starts the
dev server; both stop whatever is on port 3100).

## Ground rules from the user

- **Regulations first.** When building or changing a template, start from the code basis and derive each space's
  requirements before placing equipment. See
  [docs/agents/regulations-first-templates.md](docs/agents/regulations-first-templates.md).
- **The solver, step by step.** Loads are worked out: hourly design loads of each space by ASHRAE's radiant time series
  method, with hours of use, temperatures per space, walls between spaces, shades and several months (`designLoads.ts`,
  [docs/agents/load-calculation.md](docs/agents/load-calculation.md)). Then the air through each unit and what its coils
  must do, with psychrometrics and the Air chart (`unitAir.ts`, [docs/agents/air-and-coils.md](docs/agents/air-and-coils.md)).
  Then the ducts: friction, fittings, equal-friction sizes, the worst path and the fan's static pressure, power and heat
  (`ductDesign.ts`, [docs/agents/ducts-and-fans.md](docs/agents/ducts-and-fans.md)). Fan curves and water loops come later
  ([docs/proposals/solver.md](docs/proposals/solver.md)). Templates use best-guess sizes (approximate CFM, Btu/h, tons)
  with the arithmetic in the notes, so the right equipment lands in the right places. Airflow bookkeeping (sums, balances, ventilation-rate checks) is fine. The user's
  numbers are never overwritten by a result (results show beside them, with Apply), every result says what it leaves
  out, and no ASHRAE table is copied.
- **Tests.** `npm test` runs `tests/*.test.ts`. A calculation is checked against a published worked example before the
  app shows it.
- **The Library is for users' own data.** Users load their own databases (equipment, materials, stackups, loads and
  so on) into it, and those items then appear in the Catalogue, ready to use. Built-in items are only a starter set:
  key new behaviour to an item's type or fields, not to a built-in id. See
  [docs/proposals/library-databases.md](docs/proposals/library-databases.md).
- **Everything happens on the main canvas.** Inspectors stay slim. Keep the phases Spaces, Loads, Systems,
  Controls and Check. Fixtures, between Spaces and Loads, is optional (`project.fixturesPhase`).
- Don't remove structure the user didn't ask to remove.
- **Commits:**
  - Commit only when asked.
  - End commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - End PR bodies with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Every number in a template is a planning assumption. Notes in the code and UI say so; keep that wording.
- **Units and numbers.** Show numbers with `formatLength`, `formatFlow`, `formatPower`, `showNumber` (58,168) and `plural` (1 space), in the
  project's units. A field shows `formatNumber` and stores nothing unless what is in it was changed. New sizes are round in those units. See
  [docs/agents/units.md](docs/agents/units.md).
- **Two themes.** Every colour must work in light and dark. Use the CSS tokens in `globals.css`; pass data colours
  (air, walls, loads) through `ink()` or `wash()`; never hard-code a hex in a component. Check both themes. See
  [docs/agents/theme.md](docs/agents/theme.md).
- **Keep the tutorials current.** **Help** (top right of every screen) is how users learn the app. Any change that adds, renames,
  moves or removes something a user sees (a button, field, catalogue item, menu, drop behaviour, phase) is not done
  until the tutorials match: update the steps in `src/tutorials/`, re-run `npm run tutorial:screenshots` and
  `npm run tutorial:docs`, and look at every picture. A new feature a user needs to learn gets a step or a new tutorial. Say in your wrap-up what changed
  in the tutorials, or why nothing had to. See [docs/agents/tutorials.md](docs/agents/tutorials.md).

## Where things are

| Area | Files |
|---|---|
| Canvas, ducts, units, legend | `src/components/PlanView.tsx` |
| App shell, phases, selection | `src/components/Studio.tsx` |
| Templates (rooms, loads, which packages are dropped) | `src/domain/templates.ts` |
| System packages (equipment + ducts dropped as one) | `src/domain/systemPackages.ts` |
| Equipment catalogue and ports | `src/domain/catalog.ts` |
| 2D symbols of units; of every other catalogue item | `src/components/unitSymbols.tsx`, `src/components/itemSymbols.tsx` |
| 2D and 3D pictures (inspector, Library): what is shown; drawing the 3D ones | `src/components/ItemPictures.tsx`, `src/domain/itemLooks.ts`, `src/components/modelPictures.ts` |
| Sidebar trees (Project and Catalogue tabs) | `src/components/TreeNode.tsx`, `src/components/catalogTrees.tsx`, `src/components/Studio.tsx` |
| A Catalogue item in the inspector; phase and branch icons | `src/components/CatalogItemFields.tsx`; `src/components/LineIcon.tsx` |
| Sidebar search; catalogue row names and groups; panel width | `src/domain/catalogSearch.ts`, `src/domain/projectSearch.ts`, `src/components/SideSearch.tsx`; `src/domain/catalogNames.ts`, `shelfOf` in `src/domain/catalog.ts`; `src/components/useSideWidth.ts` |
| Users' own databases, item types, import; an item's own image and STP model; premade STP files | `src/domain/itemStore.ts`, `equipmentTypes.ts`, `importTable.ts`, `itemFiles.ts`, `stepFile.ts`; `src/components/ImportPanel.tsx`, `LookDialog.tsx`, `stepReader.ts`; `public/models` |
| Users' materials and stackups: import, on and off, Spaces Catalogue, pictures; Library backup | `src/domain/importKinds.ts`, `importConstruction.ts`, `itemSources.ts`, `spaceShelves.ts`, `materialLooks.ts`; `src/components/StackPictures.tsx`, `libraryBackup.ts` |
| Duct catalogue, air types, colours | `src/domain/ductCatalog.ts` |
| Duct flow directions and sums | `src/domain/ducts.ts` |
| Keeping projects: reading and saving this browser's store; project files; questions before deleting | `src/domain/projectStore.ts`; `src/domain/projectFiles.ts`; `src/components/ConfirmDialog.tsx`, `DeleteProject.tsx`, `SaveNotice.tsx`, `src/app/error.tsx` |
| Help window (guides, problems, search); Settings (preferences only) | `src/components/Help.tsx`, `src/tutorials/`; `src/components/Settings.tsx`, `src/domain/preferences.ts` |
| Schedule tab: its tables; Excel files; screen and print | `src/domain/scheduleTables.ts`, `src/domain/xlsx.ts`, `src/components/SchedulePanel.tsx` |
| Check phase issues, duct clashes and headroom | `src/domain/checks.ts`, `src/domain/issues.ts`, `src/domain/clashes.ts` |
| Outdoor air and exhaust per space; unit capacity against loads | `src/domain/ventilation.ts`; `src/domain/capacity.ts` |
| Design loads: hourly per space, building peak; surfaces and U-values; heat stored (RTS series); hours of use; how a space is kept | `src/domain/designLoads.ts`; `src/domain/envelope.ts`; `src/domain/heatStorage.ts`; `src/domain/spaceHours.ts`; `src/domain/indoor.ts` |
| A space's Conditions and Design load; climate, other months | `src/components/RoomConditions.tsx`; `src/components/SiteClimateFields.tsx`, `src/domain/climate.ts` |
| Moist air (psychrometrics); the air through a unit at design; its results in the inspector; the Air chart on the canvas | `src/domain/psychrometrics.ts`; `src/domain/unitAir.ts`; `src/components/UnitAirFields.tsx`; `src/components/AirChart.tsx` |
| Ducts and fans: friction and sizes; runs, worst paths, fan pressure and heat; their results on a duct and a unit | `src/domain/ductFriction.ts`; `src/domain/ductDesign.ts`; `src/components/DuctResults.tsx` |
| Tests (`npm test`) | `tests/`, `scripts/test.mjs` |
| Doors and windows on any wall, box or drawn; placing and moving both sides of a shared one | `src/domain/openingWalls.ts`; `src/domain/projectOps.ts`, `doorSwing.ts`, `spanFit.ts` |
| Controls phase: what can be placed; drops and moves; points list; 3D look; plan marks, trees, pictures | `src/domain/controlCatalog.ts`, `controlDrops.ts`, `controls.ts`, `controlModels.ts`; `src/components/ControlMarks.tsx`, `ControlTrees.tsx`, `ControlPictures.tsx` |
| Equipment tags (RTU-1, SD-3), Systems tree grouping, automatic system names | `src/domain/tags.ts`, `src/domain/systemTree.ts`, `src/domain/systemNames.ts` |
| Floors, walls, ceilings (components, families, suggestions) | `src/domain/construction-assemblies.json`, `src/domain/envelopeDefaults.ts` |
| Space uses (grouped Use list, occupied / wet / cold / cooking flags, ventilation rates, plan fills) | `src/domain/spaceUses.ts` |
| 3D look of units (parts and materials; merged geometry) | `src/domain/unitModels.ts`, `src/components/unitGeometry.ts` |
| Loads, fixtures and furniture: catalogue; where people, tables and lights stand (plan and 3D); 3D look; plan symbols (the models from above) | `src/domain/loadCatalog.ts`, `src/domain/loadLayout.ts`, `src/domain/loadModels.ts` + `src/domain/loadScene.ts`, `src/domain/topView.ts` + `src/components/LoadTopView.tsx` |
| 3D colours and finishes in each theme | `src/components/sceneLook.ts` |
| 3D building look: walls, openings, floors, roofs from their constructions; material patterns | `src/domain/buildingScene.ts`, `src/components/surfaceTextures.ts`, `src/components/shellGeometry.ts` |
| Site around the building (lawn, road, trees, cars; default surroundings); its 3D look; plan marks and handles | `src/domain/outdoor.ts`, `src/domain/outdoorScene.ts`, `src/components/OutdoorMarks.tsx` |
| Trees, shrubs and hedges in 3D | `src/domain/plantModels.ts`, `src/components/foliageTextures.ts` |
| Walking in 3D: walls and doors, start points; camera, keys, map | `src/domain/walk.ts`, `src/components/WalkRig.tsx` |
| Simulation in 3D: air streams; people, doors and cars; walkable floor; drawing them | `src/domain/simulation.ts`, `src/domain/simulationActors.ts`, `src/domain/navGrid.ts`, `src/components/Simulation.tsx` |
| No flicker between faces in one place (3D) | `src/components/depthPull.ts`, `src/domain/coplanar.ts` |
| 3D view (React Three Fiber), its scene list and Visibility and graphics | `src/components/Viewport.tsx`, `src/domain/scene3d.ts`, `src/domain/view3d.ts` |

## Guides

- [docs/agents/regulations-first-templates.md](docs/agents/regulations-first-templates.md): where codes come
  from, the code basis, deriving requirements per space, and designing a template to them.
- [docs/agents/plan-view-conventions.md](docs/agents/plan-view-conventions.md): colours, outside-air tags, flow
  arrows, duct layering, labels, interaction rules.
- [docs/agents/ventilation-review-guide.md](docs/agents/ventilation-review-guide.md): how to check that every
  space is ventilated (rates, system outdoor air, exhaust, pressure map).
- [docs/agents/restaurant-template-ventilation-review.md](docs/agents/restaurant-template-ventilation-review.md):
  the latest review of the full-service template, with open findings.
- [docs/agents/load-calculation.md](docs/agents/load-calculation.md): how design loads are worked out (RTS), the
  rules, the tests and how close they come to ASHRAE's examples.
- [docs/proposals/solver.md](docs/proposals/solver.md): the solver's stages: loads and air and coils with the Air chart
  (built), ducts, ThermoNode, EnergyPlus.
- [docs/agents/air-and-coils.md](docs/agents/air-and-coils.md): how the air through a unit is worked out (outdoor,
  return, mixed, coil, supply, reheat), what wins over what, Apply, the Air chart, and the tests.
- [docs/agents/ducts-and-fans.md](docs/agents/ducts-and-fans.md): duct friction (checked against ASHRAE's Example 6),
  fittings, equal-friction sizes with Apply, worst paths on the plan, fan static, power and the fan heat in the air.
- [docs/agents/performance.md](docs/agents/performance.md): what made clicks and phase switches slow, the rules that
  keep the plan and the side tree quick (memoed layers get only their own selection and stable props), and how to measure.
- [docs/agents/browser-testing.md](docs/agents/browser-testing.md): typecheck command, and the localStorage-safe
  test routine.
- [docs/agents/units.md](docs/agents/units.md): units, numbers, fields, words and small screens.
- [docs/agents/theme.md](docs/agents/theme.md): light and dark themes, colour tokens, `ink()` / `wash()`, the 3D scene
  look, and how to check a colour change.
- [docs/agents/constructions.md](docs/agents/constructions.md): floors, walls and ceilings named by how they are
  built and grouped by energy-code class, floor finishes, suggestions by position and construction, and how to add a component.
- [docs/agents/tutorials.md](docs/agents/tutorials.md): Help (the guides window), what belongs in Settings, tutorial content, and the script that
  captures the annotated pictures. Re-run it when the UI a tutorial shows changes.
- [docs/agents/library-items.md](docs/agents/library-items.md): imported items, types, pictures and STP models: the rules
  that keep them working like built-in ones, and `npm run models`.
- [docs/agents/schedule.md](docs/agents/schedule.md): the Schedule tab: one source for screen, print and downloads, what
  "To fix" means, and why it is built this way.
- [docs/agents/saving.md](docs/agents/saving.md): the rules that keep users' projects from being lost. Read it before touching
  anything that stores, opens or deletes.
- [docs/reviews/app-review-2026-11-30.md](docs/reviews/app-review-2026-11-30.md): the review of the whole app, what is fixed and
  what is open.
- [docs/proposals/3d-view-makeover.md](docs/proposals/3d-view-makeover.md): the plan to make the 3D view match the
  Plan view (ducts, air colours, labels, layers) and then modernise it (look, cutaways, navigation, 3D checks).
  Phases 0 and 1 are built; "Phase 1 as built" says how.
- [docs/proposals/duct-layout-tool.md](docs/proposals/duct-layout-tool.md): the plan for one duct tool that works
  the same in Plan and 3D (snap to ports, height steps, automatic hops over crossings, drag to edit, a Connect
  assistant), from how Revit, AutoCAD MEP, Wrightsoft, MagiCAD and others do it.
- [docs/proposals/user-built-spaces-loads-systems.md](docs/proposals/user-built-spaces-loads-systems.md): the plan
  for users building spaces, loads, units and systems by drag and drop (smart drops, space types, unit builder).
- [docs/proposals/library-databases.md](docs/proposals/library-databases.md): what the Library is for, what importing
  can and can't do today, and the plan for users' own databases to reach the Catalogue.
- [docs/proposals/controls-phase.md](docs/proposals/controls-phase.md): the Controls phase after Systems. Stages 1 and
  2 are built ("As built" says how); controllers, interlocks and users' own controls are proposed.

When you learn something a future agent would need (a user preference, a pitfall, a code rule), add it to the
matching guide, or start a new one in `docs/agents/` and link it here.
