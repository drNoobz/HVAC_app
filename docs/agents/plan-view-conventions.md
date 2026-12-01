# Plan view conventions

How the main canvas (`src/components/PlanView.tsx`) draws air systems, and the decisions behind it. Keep these
consistent when adding equipment, packages or layers.

## Coordinates and sizes

- Plan units are metres with +y up. The SVG viewBox is `${minX} ${-(minY + h)} ${w} ${h}`, so text is drawn
  inside `scale(1,-1)` groups.
- `pxPerM` comes from the SVG width over `view.w`. Text and markers are **screen-sized**:
  - `font = 12 * zoomBoost / pxPerM`
  - zoomBoost runs from 1 to 1.4 as you zoom in
  - Do not add metre floors to marker sizes; they make overlaps at high zoom.
- Unit internals use `t = min(h * 0.2, 13 / pxPerM)`. Readable thresholds are `t * pxPerM >= 6` (readable) and
  `>= 9` (fine).

## Colours: one per kind of air

These are the light-theme values. In dark mode the plan draws every data colour through `ink()` or `wash()`, so new
colours must too: see [theme.md](theme.md).

- Ducts are coloured **only by air type**, never by system or room. `SERVICE_COLOR` in `src/domain/ductCatalog.ts`:
  - supply `#1d4e89` (blue)
  - return `#c47b12` (orange)
  - outdoor `#2f7d32` (green)
  - exhaust and relief `#7a4a2b` (brown)
  - mixed `#6f6a8a`
- `DUCT_STREAMS[].color` derives from it, and air inside units uses the same colours (`unitStreamColor`).
- Line dashes (`SERVICE_DASH`) also separate air types for colour-blind readers.
- Equipment is one neutral colour (`MARK_COLOR.equipment`). Only air terminals take a colour, the colour of the
  air they handle (`terminalAirColor`): diffuser supply, return grille return, exhaust grille or relief hood
  exhaust, outdoor-air louver or intake outdoor.
- The user asked for this explicitly: "We dont want to differentiate which ones are in the kitchen and which ones
  are in dining room". Do not reintroduce per-system palettes.

## Outside air

Every place air crosses the building envelope gets an `OutsideAirTag`: a solid tag reading **OUTSIDE AIR** and a
bold arrow.
- **Green `#2f7d32` = air coming in** (arrow points into the building).
- **Brown `#7a4a2b` = air going out** (arrow points away).
- These two colours are fixed (`OUTSIDE_IN_COLOR` / `OUTSIDE_OUT_COLOR`) whatever the system. The air key shows
  them as "Outside air in" and "Outside air out".
- The tag carries no "inlet" or "outlet" wording: colour and arrow say it (the user's request).
- Where it appears:
  - **Unit outdoor ports (OA and EA) that have no plan duct:** beside the hood, in the unit's frame. This applies
    on open units (internals drawn) and on closed boxes.
  - **Louvers, roof hoods and roof fans** (`outdoorOpening`): standing straight up from the item, past its name
    chip.

## Transfer grilles

`grille-transfer-door` (any `grille-transfer*` id) is an air terminal with no duct:
- **Plan drawing:** a slotted bar plus an arrow along its local +y, the direction the air passes. Set the item's
  yaw so that +y points into the room that pulls the air (the exhausted room).
- **Colour:** neutral; it is not a supply or exhaust terminal.
- **Label:** "TG", drawn on the upstream side so it stays clear of the arrow.
- **Check:** counts it as make-up for restroom exhaust fans in the same room.

## Flow arrows

- `flowChevrons(points, fontM, avoid?)`: one arrow per stretch of about 7 × font along a run, pointing toward
  the last point.
- An arrow that would land under an in-duct label slides along its slot to the nearest clear spot. It is not
  deleted.
- Ducts need a known direction (`ductFlows().runs.get(id).toward`). A network with no single source shows no
  arrows.
- Pipes draw arrows outward from the plant on supply and back on the dashed return (liquid loops only).

## Wide (double-line) ducts

- A duct is drawn double-line at its true width once `widthM * pxPerM >= 6`. Walls are a wide stroke, with the
  pale inside stroked over it, so that branches of **one network** share an outline.
- Each network (system + air type) is a separate layer, drawn in order exhaust → relief → outdoor → return →
  mixed → supply. Two networks that cross show one passing over the other. Never merge them into one outline: a
  merged crossing looks like the kitchen exhaust feeding the supply.

## Wall names

Users never see plan sides (top, left, right, bottom, or "Wall 3"). Name a wall with `wallName()` in
`src/domain/walls.ts`, or `wallNameInText()` mid-sentence and `wallPlaceLabel()` in pickers:

- An outside wall, or one only partly shared, is named by the compass point it faces: "North wall",
  "Southwest wall" (eight points). The direction comes from the project's **North** setting, so pass
  `project.northDeg`; changing North renames every wall, and nothing stores a name.
- A wall fully shared with one or two spaces is named after them: "Wall to Corridor", "Wall to Kitchen and Prep".
- Two walls of one room with the same name are numbered in plan order: "North wall 1", "North wall 2".
- The plan-side ids (`px`, `nx`, `py`, `ny`, edge indexes) stay internal. `PLAN_SIDES` and `WALL_FACES` labels
  are for geometry only.

## Labels and declutter

- Anything with `data-label="<priority>"` (text or a whole group) takes part in `declutterLabels`. It runs every
  render, and lower priority loses on overlap (`data-declutter="hidden"` → `visibility: hidden`).
- Priorities (`LABEL_PRIORITY`):
  - room 90
  - outside 85
  - duct 70
  - equipment 60
  - pipe 55
  - roomDetail 40
  - systemName 30
  - load 20
  - the selected item: 1000
- Duct labels sit inside a double duct when it is wide enough (`widthM >= size * 1.7`), otherwise beside it. A
  label too long for its segment shows only when its run is selected.

## Air key (legend)

- `AirKey` is a small wrapping strip at the bottom-right of the canvas. It lists only the air types **visible in
  the current view**, from plan ducts in view and units drawn open in view.
- It always adds "Outside air in", "Outside air out" and "Flow".
- It folds to colour dots. The fold state is kept in localStorage under `hvac-air-key-collapsed`.

## Symbols and pictures of equipment (`unitSymbols.tsx`, `itemSymbols.tsx`, `ItemPictures.tsx`, `modelPictures.ts`)

- Asked for by the user: a unit must be recognisable without zooming or reading its tag. No published symbol covers a
  whole packaged unit, so each is its **true-size outline holding the standard symbols of its own parts**, from
  `unitSections` and `unitLayout`: filter zigzag, coil diagonal (− cooling, + heating), burner flame, blower scroll,
  crossed core, condenser fans, compressor. A unit whose sections change changes its symbol. Never go back to a block
  with text.
- With less room on screen the least important parts drop out; under `LEAST_PX` only the outline is left. Flames and
  coil signs stay level when the unit is turned (`yaw`). Port arrowheads take the colour of their air.
- A new product: `symbolOf()` (or `terminalSymbol()`), a 3D model in `unitModels.ts`, and look at it in the Catalogue,
  the inspector and the Library.
- Tags stand clear of a turned outline (`tagReach` in `EquipmentMark`).
- Every Catalogue row has a picture of how the plan draws the item: `ProductSymbol`, `LoadPicture`, `WallPicture`,
  `OpeningPicture`, `OutdoorPicture`, `DuctPicture`, `PackagePicture`. They use the plan's own drawing code where there
  is one. In list size deep items lie on their side.
- The inspector and the Library show 2D and 3D side by side (`ItemPictures.tsx`). The 3D picture is the 3D view's own
  model (`itemLooks.ts`), drawn by one hidden renderer, one at a time, when it comes near the screen, and kept as an
  image per theme. Never mount a `Canvas` per row.

## Sidebar trees (`TreeNode.tsx`, `catalogTrees.tsx`, `Studio.tsx`)

- The same in every phase (asked for by the user): **Project** and **Catalogue** are `tn-tree` trees. A branch is bold
  with a +/− and a count or total; a leaf has its picture, name and one grey figure, in one column at the right. What is
  open is kept in the browser. A search opens everything it finds; a chip opens its category and groups; selecting on the
  canvas opens the branches above it and scrolls to the row (`showRow`). The arrow keys, Home and End walk the rows.
- **Catalogue rows** say what the thing is, its one figure, and the maker in small (`catalogNames.ts`); names wrap, never
  cut. `name` in `catalog.ts` is the full product name (inspector, Library, schedule) and other code reads words in it:
  a new product also gets a plain name. Lists group by `shelfOf(product)`, not `category`, which drop rules and the 3D
  view read. Empty groups and empty Project sections are hidden.
- **Search** (`catalogSearch.ts`, `projectSearch.ts`, `SideSearch.tsx`): every word typed starts a word of the item, with
  trade short forms in `ALIASES`. The Catalogue's points to other phases; the Project tab's covers all phases.
- The panel's width is the user's (`useSideWidth.ts`).
- **A click on a Catalogue row shows the item in the inspector** (asked for by the user): `Selection` kind `catalog`, with
  the row's drag token; `CatalogItemFields.tsx` draws it. Every row with a `dragId` does it by itself (`CatalogPick` in
  `TreeNode.tsx`). A new kind of Catalogue item needs its part there. It ends when something in the project is picked,
  the phase changes or the Project tab opens.
- **Branches and phases have icons too** (asked for by the user): `LineIcon.tsx`, in the text's colour. A branch whose
  items have pictures shows its first item's.
- **Every row of a Project tree has its symbol too** (asked for by the user), `TREE_W` × `TREE_H`: a space is its own
  shape in its use's fill (`RoomPicture`), floors and ceilings a section with that face heavy, walls and interfaces
  their construction, ducts their product in the colour of their air (`DuctRunPicture`), a system the unit at its head
  (`OutlineNode.equipmentId`), site items as placed. Air groups keep their colour dot. Open ports, Piping and Controls
  have them as well.
- The sidebar can be narrow. A leaf with a picture starts where a branch has its +. A wall's construction or a duct's size
  (`tree-meta is-note`) shortens before the name does; the whole line is the row's tooltip.
- Loads, Project tab: space, then kind of load, then load; a lone load of its kind has no branch. Leaf figures are
  sensible and latent together, space figures are S and L apart.

## Catalogue drops

Rules live in `src/domain/smartDrop.ts`; Studio's `placeEquipment`, `beginDuctAt` and `describeDrop` apply them.
- **Every drop joins a system** unless the user holds Alt or picks a system in "Place into":
  - `dropRole(product)`: unit (has a `unit` spec, or is an AHU, MAU, ERV or split), head (hood, exhaust fan,
    bath fan), member (terminals and air-path parts), free (plant, items with no ports).
  - Units ask, in a small menu at the drop point, "Pregenerated system: …" (a matching system package, with the
    dropped product swapped in, its terminals scaled to the new airflow, and its round ducts resized with
    the square root of the airflow, snapped to a listed size) or "… only, in a new system" (the
    user's decision, 2026-11-27).
  - Heads join a system of their kind within 6 m, otherwise they ask like a unit.
  - Members join the nearest system that carries their **main** air (port service, not `accepts`), so an
    exhaust grille never becomes an RTU's relief. With none, they drop unassigned and a note says so.
- **Ducts:** dropped on a run, they start a branch (a tee on that run, same system, air, product and size).
  Near an open port, they start there. Otherwise they go in the nearest system that can carry them, or a new
  one. A new system made for a duct is removed if the user leaves the duct tool without drawing.
  Right-click a run → "Draw branch" does the same as dropping on it.
- **Feedback:** while dragging, a dark chip at the cursor says what the drop will do and the target system's
  labels show (`DropHint`). A drop that did nothing useful leaves an amber note for about 3 s. Never fail
  silently.
- Browsers hide drag data until the drop. Drag sources call `setActiveCatalogDrag(token)` on dragstart, so
  the canvas can read the item during dragover.

## Interaction rules (from the user)

- **Selecting anything switches to its phase:** Spaces, Fixtures (when it is on), Loads, Systems or Controls (`stepForSelection` / `select()` in
  `Studio.tsx`). This includes tree and panel clicks. The Check phase stays put.
- **Lock positions** (`hvac-plan-positions-locked`): no dragging. A drag pans instead, clicks still select, and
  room-relative dimensions are hidden.
- **Everything happens on the main canvas.** Inspectors stay slim. Keep the phases (Spaces, Loads, Systems,
  Controls, Check) as they are; **Fixtures** is one more, optional (`project.fixturesPhase`, the **+ Fixtures** button).

## Loads, fixtures and furniture on the plan

- **One layout for both views.** `layoutLoads(project)` (`src/domain/loadLayout.ts`) says where every person, table, desk
  and light of a load stands; the plan and 3D both draw it. Never place things in only one view, and never read counts or
  gains from the layout.
- **The plan's symbol is the 3D model seen from above** (`topView.ts`, `LoadTopView.tsx`), in `LOAD_CATEGORY_COLOR`. A new
  model needs no plan symbol. A load with nothing to draw is a circle with its category icon.
- **A large people load is spread** with ways between tables and clear of doors. One table, booth, bar or bench
  (`people` up to what it seats), or one standing person, stands exactly at its point with its own `yawDeg`. A template
  that needs a set place for each table uses one load per table.
- `LoadItem.seating` and `.outfit` (inspector: Seating, Clothing) default to the space's use. `LoadItem.lights` holds the
  light type, columns, rows and the lights moved by hand. All three are drawing only. Automatic lights keep clear of
  diffusers, hoods and ducts; a grid the user set is drawn whole.
- **Fixtures and furniture** are the load category `fixtures` (ids `fix-*`): no heat gain, and left out of every load
  count and total (use `heatLoads()` / `isFixtureLoad()`). With the Fixtures phase on, they belong to it alone
  (`phaseOfLoad()`). Without it they belong to Spaces and to Loads: both catalogues list them, both phases move them
  (`data-fixture` on the hit), and `stepFade().fixtures` keeps them solid in both. Wall fixtures
  dropped beside a wall turn their backs to it and snap to it (`againstWall`; free-standing ones have `free` in the catalogue). `passable` ones (rugs, pictures,
  curtains) take no floor: people and tables share their place.
- **Order for clicks:** in Systems and Check, loads are under ducts and equipment, so a desk does not take a diffuser's
  click. In Spaces and Loads they are on top. Lights can be clicked only in Loads and Check, and under fixtures and
  other loads until their own load is selected. The selected load's handle is over every load.

## The 3D view

The 3D view follows these conventions too. It draws the list `buildScene(project)` makes in
`src/domain/scene3d.ts`, from the same helpers as the plan. When you add something to the plan, add it there too.

- **Colours:** the same data colours (`SERVICE_COLOR`, wall constructions, `MARK_COLOR`, `LOAD_CATEGORY_COLOR`,
  `OUTSIDE_IN_COLOR` / `OUTSIDE_OUT_COLOR`), resolved for the theme by `sceneColor(ink())` or `sceneColor(wash())`.
- **Ducts and risers:** a run sits at its `zM`. `ductElevation` puts a new run under the lowest ceiling it crosses,
  less half its depth and 50 mm. `endRise` gives the riser to the equipment at each end: to a rooftop unit's
  underside, or clamped to a unit's height in the space. The plan marks a riser over 50 mm with a circle at that end.
  Where a run meets a node at another height (a tee from a lower main), it rises or drops to the node with an elbow,
  so branches always meet their main.
- **Ceiling terminals hang from their duct.** A diffuser or grille linked to a duct end is drawn under that end on a
  short neck (`hangingTerminals` in `scene3d.ts`), not at its stored ceiling height, so the two always meet. The neck
  is part of the duct run: a click on it selects the run.
- **Rooftop items:** a duct ending at a rooftop unit, fan or hood carries on under the casing and rises into its
  underside (`roofEntry`), to where the item is drawn (`drawnBottom`, shared with the equipment). The collar under
  the unit is sized to the duct. Keep a template's rooftop connections on the unit's edge as before: the 3D view
  pulls them in.
- **Avoid clashes in templates:** a duct must not pass over a diffuser or grille it does not feed, and supply and
  return should not cross at the same height. Branch off beside a terminal, never run past it and double back. Check
  lists clashes (`clashIssues` in `checks.ts`, geometry in `clashes.ts`); a template must show none. Look in 3D too.
- **Units look like equipment** (`unitModels.ts`, drawn by `UnitModelPiece` in `Viewport.tsx`): rooftops, make-up air,
  ERVs, air handlers, fans, hoods, splits, plant, roof hoods and louvers are lists of parts (casing, doors, coils, fans,
  pipes), each with a material. Rules: every part stays inside the catalogue's stated size; the model is generic, not a
  manufacturer's drawing; it agrees with the plan (intake at −x, condenser on −y, a wall hood or high-wall unit backs
  onto +y). Ceiling diffusers and grilles stay simple blocks in their air colour; roof hoods and louvers carry a band or
  frame in it. A new catalogue product needs a line in `build()`, or it is drawn as a block.
- **Loads look like what they are** (`loadModels.ts` for the shapes, `loadLayout.ts` for where they stand, `loadScene.ts`
  for the pieces). Same part
  lists and rules as units: an appliance stays inside its item's own size, front on −y; the front turns away from a wall
  right in front of it (`facing`). A thin floor outline in `LOAD_CATEGORY_COLOR` ties it to the plan's rectangle.
  Counter appliances (`standHeight`) stand on a plain table, or on the load they were dropped on. People are drawn one
  by one up to 200, area office loads as one workstation per 11.6 m², lights as fixtures. If nothing can be drawn, a floor marker is. Copies of one model share one piece
  (`copies`, drawn instanced). A new load product needs a line in `build()`, or it is drawn as a block.
  No `edge` lines on a part with a bevel of 0.025 or more: they read as a wireframe.
- **Clashes use envelopes, not models:** `scene.solids` holds each item's plain box. Push to it whenever equipment is
  drawn a new way; never make the clash check read model parts.
- **Keep models cheap:** `unitGeometry.ts` merges a model's parts into one mesh per material and caches it by model key.
- **Clash marks:** Studio finds clashes once (`projectClashes`) and passes them to Check, the plan and 3D. In the
  Systems and Check phases each clash gets a red ring with "!" (`PLAN_COLOR.clash`, `--plan-clash-fill`; in 3D the HTML
  `.viewport-clash`, drawn over everything so ceilings never hide it). Clicking a mark selects the duct. In Check, a
  selected duct ghosts the building surfaces in 3D, since Check draws them solid.
- **Hop under** (`hopUnder` in `projectOps.ts`): the shallower duct of a clash (`clashHopper`) is split on both sides
  of the crossing and the middle piece lowered to pass under the other with a 50 mm gap. Near equipment at a run end
  the low piece runs on to the end, so the drop never lands inside a diffuser. `pruneNodes` never merges runs at
  different heights, so a hop survives later edits.
- **Tags, not model names:** equipment is named by its stored tag (`PlacedEquipment.tag`, `src/domain/tags.ts`):
  RTU-1, SD-3, RG-2, EF-1. Plan labels, 3D labels (model as detail) and tree rows show the tag; the model and
  manufacturer stay in the inspector. `assignTags` runs on every edit and load and only fills missing tags, so a
  user's rename is never changed. Templates need not set tags.
- **Duct sizes** read in whole inches in IP (`ø 14 in`, `16 × 10 in`) and mm in SI (`ductSizeLabel`).
- **Systems tree** (`systemOutline` in `src/domain/systemTree.ts`): system → head equipment, then one group per air
  (supply, return, outdoor, mixed, exhaust, relief) → room → terminals by tag, with a folded duct group per air
  ("Supply ducts") whose rows name what each run serves ("Main · SD-1–6", "H-2 → EF-4"). Each duct is listed once,
  there: the user asked for no separate duct list (the old "Duct runs" panel was removed). **All · Equipment ·
  Ducts** chips narrow the tree; in Ducts the runs sit straight under their air. Equipment and ducts in no system (or a
  deleted one) go under **Not in a system** at the bottom, and Check lists each. Never list items by product name
  alone, and never show a row of identical names. A clash puts a red "!" on the duct row and on every group above
  it. Selecting on the canvas opens the path (`outlinePath`) and highlights the row.
- **System names** (`src/domain/systemNames.ts`): a system the app creates (drop, system template, + Add system) has
  `autoName` and is named "kind · spaces it serves" ("Heating and cooling · Open office", two spaces then "+n"),
  kept up to date on every edit and numbered when taken. Typing a name turns `autoName` off; clearing it turns it
  back on. Project templates (the restaurant) keep their written names.
- **Flow marks:** flat chevrons painted on the top of the duct, about one every 3 m, like the air key's Flow mark.
  They are unlit, so they read the same from any angle. No arrows or cones stand outside a duct.
- **Look:** a sun with soft shadows and a cool fill light. Shadows is a setting (Layers → Visibility and graphics);
  only solid pieces cast them.
- **Phase fade:** `stepFade` (in `src/domain/viewRules.ts`) for both views. In 3D, ceilings fade twice as far, so
  ducts read in Systems.
- **Visibility and graphics** (`src/domain/view3d.ts`): the categories, ghost surfaces and transparency, stored as
  `hvac-3d-view`. A category also follows its Layers row (Spaces and walls, Loads and fixtures, Equipment,
  Ducts, Site).
- **Picking:** a click goes through pieces under 60 % opaque to the first solid one. Doors and windows win within
  14 px. Selecting switches to the item's phase, as on the plan.
- **Labels:** HTML, decluttered with `LABEL_PRIORITY`. Room names and OUTSIDE AIR always show; duct, equipment and
  load labels show on the selection or with Details on all items.
- **North:** the plan's `NorthGlyph` in the bottom-left corner, turned to where north points on screen.

## Hung ceilings in 3D (`hungCeilings` in `scene3d.ts`)

- The project stores one height per room, to the structure. The 3D view draws a hung ceiling under the ducts where the
  Ceiling construction has one (`hasHungCeiling`: acoustic tile, gypsum, or unassigned), so ducts are hidden as in a
  real building. A bare roof or floor above is open to the structure and its ducts show. Cold rooms have none.
- Its height is just under the lowest duct, hanging diffuser and concealed unit in the room, never under the door heads
  or 2.3 m. Nothing to hide: the ceiling stays at the top of the room.
- Diffusers, grilles and bathroom fans are set in it, troffers are recessed, pendants are shortened, wall units hang
  under it, and kitchen hoods hang with their lip at 2.03 m (`shownBottom`). `drawnBottom` is where an item is mounted;
  `scene.solids` and the clash check use that, and skip pieces marked `lookOnly`, so ceilings never change a clash.
- **Ceilings** and **Roofs** are separate categories. The realistic ceiling has no top face, so hiding Roofs looks down
  onto the ducts.

## The site (`outdoor.ts`, `outdoorScene.ts`, `OutdoorMarks.tsx`)

- The UI says **Site**; the code says `outdoor` (`Project.outdoor`), because `Project.site` is the climate. Drawing only:
  no load, check or clash reads it, and its pieces are `lookOnly`. Heights are stored for a later shading calculation.
- `OUTDOOR_CATALOG` has three forms: `area` (dragged as a rectangle), `round` (tree, shrub) and `box`. Areas are drawn in
  catalogue order (lawn under road under sidewalk), objects after them. x and y are the centre; yaw turns the item.
- Catalogue → Site areas and Site objects: click a row to pick it, then drag an area or click to place objects, repeatedly,
  until Esc; or drag the row onto the canvas. **Default surroundings** (Project tab) adds an editable set around the
  entrance side (`defaultSurroundings`); it needs a space or wall (`canSurround`)
  and gives way to Remove all once there are site items.
- The plan draws the site under the rooms, with a paper polygon under each room so the lawn never tints a room fill.
- Site items are hit only in Spaces and Check. Dragging an unselected area pans the plan, because a lawn lies under
  everything; a selected one moves. Handles resize and rotate. The lock hides them.
- A named area shows its name only where it fits inside the area (3D: with Details on all items); a named object always
  does.
- The full-service template has its own site (`fullServiceOutdoor` in `templates.ts`). Saved templates and copies keep
  theirs (`cloneProject`).
- `site` fades to 0.25 in Loads and Systems (`viewRules.ts`). Layers has a Site row, Visibility and graphics a Site
  category.
- 3D ground heights: the grid is at -30 mm; areas start at -18 mm (`GROUND_M`) and sit 3 mm apart by rank (and 0.3 mm within a rank), under the floors (12 mm) and under the contact shade
  (`GROUND_SHADE_Z`, 8 mm). Keep a new layer inside that stack. The sun's shadow box is wider when there is a site.

## Walking in 3D (`walk.ts`, `WalkRig.tsx`)

- **Walk** (canvas toolbar, 3D) and **Walk in here** (right-click a space) set `walk` in Studio; `WalkRig` moves the
  camera. The user asked for: WASD, no cursor, no click-to-go, Esc to leave. Keep it so; this is the one place where
  keys drive the canvas. Arrow keys also walk and turn, holding Shift is about three times as fast. A slow frame covers
  up to 0.12 s of movement, so the pace holds on a slow machine; the canvas draws at 1.5× at most while walking.
- **Full view** (the corners button next to Walk, F while walking): `.stage-canvas.is-full` covers the window, and the
  stage asks for the real full screen. Ask after the pointer lock: full screen uses up the click. Esc leaves both, so
  leaving full screen other than with F ends the walk.
- **C** flips the Ceilings category in Visibility and graphics, so Layers shows the same.
- The mouse is captured (pointer lock). Esc then releases it without a key event, so losing the lock while the window
  has focus ends the walk; losing it by switching windows does not, and a click captures it again. Where the lock is
  refused (headless Chrome, or within about a second of the last Esc) the cursor is hidden by CSS and plain mouse
  movement looks around. Headless tests always run this way: mock `requestPointerLock` to test the other.
- While walking, all keys stop at `WalkRig` (Delete must not remove the selected space), clicks select nothing, and
  labels, clash marks, highlights, the phase fade, the compass, the air key and the canvas toolbars are off. Hidden
  categories and Ghost surfaces still count. `SCENE_LOOK[theme].indoor` adds light under the roof.
- `walkWalls()` in `buildingScene.ts` gives the solid wall boxes from the same edges and holes the walls are drawn
  with; doors and doorways near the floor and at least 1.5 m tall are gaps, windows never are. `walkBy()` slides along
  walls and refuses steps over 0.5 m. Furniture, people and equipment do not block on purpose.
- Per-frame movement never sets React state (`WalkReport` moves the map marker); the HUD re-renders only when the room
  or level changes. Standing still must draw nothing.

- Site items stop you too (`outdoorWalls`: solid objects, tree trunks, lamps; not shrubs or areas), and the walk may go
  5 m past the site's ground. The map shows rooms only; outside it, the marker stays at the map's edge. With **Sky and
  horizon** on, walking shows the sky and hides the grid.

## 3D building look (`buildingScene.ts`)

- `buildScene(project, { realistic })`: with **Realistic materials** on (Layers → Visibility and graphics, default),
  `addBuilding()` replaces the flat boxes. It is only a look: no area, load, check or clash reads it. Off must stay the
  plain plan-coloured scene.
- Pieces are `shell`s: flat faces, each with a named finish, in world metres, so brick courses run on from one room to
  the next. Same `sig`, same geometry. They keep the same picks, `roomId`, `wallFace`, `edge` and `interfaceKey` as the
  flat pieces, so clicking and highlighting work alike.
- Walls take their thickness from the construction's layers (least thickness per class where layers leave out studs).
  Outside walls sit inside the room's outline; each room draws its own half of a shared wall. Corners are mitred, so
  partitions never show on the façade.
- Every opening cuts each wall on its line: both rooms', outline rooms' and drawn walls'. A door or window stored in
  both rooms is drawn once.
- Plan colours stay on wall tops and roof caps, and tint floors and roofs. An unassigned surface stays flat.
- Finishes come from the layers (`wallFinish`, `floorFinish`, `ceilingFinish`). A new material id needs a rule there
  when its name does not already say what it is, and a new finish needs a pattern in `surfaceTextures.ts` and colours in
  both themes of `SCENE_LOOK`.
- **No two planes in one place (z-fighting).** The renderer writes logarithmic depth, so `polygonOffset` does nothing.
  Lap faces over each other or inset lines instead of letting two planes share an edge. Where that cannot be done:
  - `depthPull.ts` pulls a material toward the eye through a `DEPTH_PULL` define in the depth shader: lines
    (`LINE_PULL`), unlit marks (`MARK_PULL`), walls (`WALL_PULL`, so a unit standing against a wall does not flicker).
    Always pass one of them or `NO_PULL`; a material that gains or loses the define later keeps its old shader.
  - `separateFaces()` (`coplanar.ts`, called in `unitGeometry`) moves same-place faces of different materials apart by
    0.8 mm steps, for every unit and load model.
  - Site areas step up by kind and by order in the list; markings sit above their area (`outdoorScene.ts`).

## Simulation in 3D (`simulation.ts`, `simulationActors.ts`, `navGrid.ts`, `Simulation.tsx`)

- Asked for by the user: things move. **Simulate** (canvas toolbar, 3D) sets `simulating` in Studio; the bar under it has
  pause, speed, Air, People, Vehicles and See inside (kept in `hvac-simulation`, not in the project). Buttons only, no
  keys. It is off in the Plan view and on leaving 3D, and runs on while walking.
- **A picture, not a calculation.** Keep the caption. Nothing here may be read by loads, checks, schedules or tags.
- `airStreams()` takes directions from the same duct flow directions, terminal airflows and pressure map as the rest of
  the app. Room streams go from supply to return or exhaust, through doors by the sign of the balance, and never
  through a wall (`walkWalls`). Colours are those of the kind of air, through `ink()`.
- `castOf()` decides who moves and lists the static pieces to hide (`cast.hidden`). A door turns by swapping six
  pre-built angles, a walk is twelve pre-built frames, so everything is instanced: one `InstancedMesh` per look and
  material. A `LookNeed.most` too low drops instances silently.
- People walk on a grid of the free floor (`navGrid`), through doors only. The scene itself never changes while running:
  no React state per frame. The canvas is drawn on demand, so `Simulation` asks for the next frame; paused or off
  draws nothing.
- While running: no phase fade, ducts at most 0.3 opaque when Air is on, roofs and ceilings 0.06 with See inside (not
  while walking). Hidden categories still count. Marks nearer than 2.5 m shrink so walking through air stays clear.

## Controls

- Sensors are ISA-5.1 bubbles (`ControlMarks.tsx`): on the wall, on the duct, or beside the unit. What is inside a
  unit (sensors, valves) shows in Controls and Check. Dashed lines from a sensor to its unit show in Controls, and for the
  selected sensor or unit. The **Controls** chip and the Layers row **Sensors and valves**
  hide them, in Plan and 3D.
- They can be dragged in Controls only. Room sensors turn to the wall they are near and may go to another space; duct sensors
  slide along the ducts of their air and refuse other places.
- A drop that can't work says why at the cursor ("AHU-1 has no coil this valve suits."). The next drop clears it.
- A Check fix that does something needs its kind in the list that shows its button (`check-row` in `Studio.tsx`).
