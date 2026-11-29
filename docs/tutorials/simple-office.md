# Tutorial: a simple office for 10–15 people

This tutorial takes you from an empty screen to a small office with its walls, heat loads, a rooftop unit and
its ducts, and a clean Check. It assumes you have never used the app. It takes about 20 minutes.

**What you will build:** one open-plan office, 60 × 40 ft (2,400 ft²), for 15 people, heated, cooled and
ventilated by one packaged rooftop unit (RTU).

> **In the app:** this tutorial, with annotated pictures of every step, is in **Settings → How to use** (bottom
> left of every screen). The in-app version (`src/tutorials/simpleOffice.ts`) is the one kept up to date; its pictures
> are in `public/tutorials/simple-office/`.

> Every number the app gives (airflows, capacities, loads) is a **planning value**, not a final design.
> Confirm equipment and code requirements with a mechanical engineer before using them for construction.

---

## Before you start: how the app is laid out

| Area | Where | What it's for |
|---|---|---|
| **Phase bar** | Across the top: **1 Spaces · 2 Loads · 3 Systems · 4 Check** | You work through these in order. The number beside each shows how many items it has, or the issue count on Check. |
| **Left panel** | Two tabs: **Project** (what is in your project) and **Catalogue** (things you can drag in) | The Catalogue changes with the phase: walls, doors, fixtures and furniture in Spaces, heat sources in Loads, equipment and ducts in Systems. Both tabs are trees (the **+** opens a group; a search opens what it finds), and each catalogue item shows how the plan draws it. |
| **Canvas** | The middle: the floor plan | Everything happens here. Drag items onto it, click to select, drag to move. **Plan / 3D** switch views; **Fit** zooms to the whole project. |
| **Right panel** | The inspector | Settings for whatever is selected. |

Useful to know:
- **Your work saves automatically** in this browser. There is no Save button.
- **Undo / Redo** are at the top right (or Ctrl/Cmd + Z).
- **Esc** stops whatever tool you are using.
- Scroll to zoom; drag empty canvas to pan.
- **Settings** (bottom left): **Appearance** for a light or dark theme, **How to use** for this tutorial with pictures.

---

## Step 1: Create the project

1. Open the app. On the start page, click **Blank project**.
2. The right panel shows **Project**. Fill in:
   - **Name:** for example "Small office".
   - **Location:** your city (just a label for now).
   - **Building type:** **Commercial**.
   - **Construction:** **Steel frame, brick or panel cladding** (how the shell is built; the app suggests floors,
     walls and ceilings that fit it). Leave it **Not set** if you don't know yet.
   - **Display units:** **IP (ft, CFM, Btu/h)** (or SI if you prefer metres and L/s).

**North** sets which way the plan faces. Outside walls are named by compass from it (North wall, East wall…), and
shared walls after the space behind them (Wall to Corridor). Change North and the walls are renamed.

You can get back to these settings any time from **⋯ → Project settings** (top right).

---

## Step 2: Add the office space (phase 1, Spaces)

**Why 60 × 40 ft?** Offices are usually planned at 150–175 ft² per person, including desks, aisles and a meeting
corner. 15 people × 160 ft² ≈ 2,400 ft².

1. Make sure **1 Spaces** is selected in the phase bar and the left panel shows **Project**.
2. Click **+ By size**. Enter **Length X 60**, **Width Y 40**, **Height Z 10** (ft) and click **Add space**.
   The room appears on the canvas, named "Space 1".
   - *Alternative:* click **+ Draw** and drag a rectangle on the canvas. Dimensions show while you drag, and you
     can type exact values afterwards.
3. With the space selected, set these in the right panel:
   - **Name:** "Open office"
   - **Use:** **Office**, in the **Office** group. Uses are grouped by kind of building; wet and cold rooms also change the suggested floors and ceilings.
   - **Floor:** "Slab on grade 4 in, carpet". Components are named by how they are built and grouped by
     construction class. The **Suggested** group at the top fits where the surface sits (ground floor, top
     floor, outside or shared wall) and the project's Construction; hover a field to see why.
   - **Floor finish:** Carpet (already set by the floor; change it to tile, vinyl, hardwood or bare concrete
     without changing the floor under it)
   - **Ceiling:** "Exposed roof deck, membrane on R-30 polyiso" (a single-storey building with no dropped ceiling)

---

## Step 3: Walls, a door and windows

1. In the left panel, click the **Catalogue** tab, and open **Walls** and **Openings** with the **+**.
2. Drag **Exterior wall** onto each of the four walls of the office. Drop it right on the wall line; the wall
   changes colour when it is painted.
3. Drag a **Door** onto the **South wall**, the bottom of the plan (the entrance).
4. Drag a **Window** onto the **North wall**, the top of the plan, twice, to add two windows.
5. To adjust a door or window, click it. You can drag it along the wall, or change its size in the right panel.

If a drop lands off a wall, a short message at the cursor says "Drop on a wall". Try again closer to the line.

### Furnish the space (optional)

The Spaces **Catalogue** also has **Fixtures and furniture**: **Restrooms** (toilet, urinal, sink and mirror), **Tables and
seating**, **Sinks**, **Kitchen**, and **Storage and office**. They have no heat gain; they show how the space is used,
and people and desks keep clear of them. Sizes are planning assumptions.

1. Drag a **Sofa** next to a wall. Toilets, sinks, shelves and sofas turn their backs to a wall they are dropped beside.
2. Drag a **Meeting table** into the room. Drag it to move it; drag the round handle to turn it.
3. Change its **Length**, **Depth** and **Height** in the right panel. A longer table gets more chairs.

Fixtures can be placed and moved in **Spaces** and in **Loads** (the **Fixtures and furniture** chip). Table, booth, bar,
bench and desk furniture is empty; people loads bring their own tables and chairs, so use one or the other.

---

## Step 4: Heat sources (phase 2, Loads)

These are what heat (and humidify) the room from the inside: people, lights and computers.

1. Click **2 Loads** in the phase bar, then the **Catalogue** tab on the left.
2. **People:** click the **People** chip (it opens its groups; the heat beside each load is sensible and latent
   together), then drag **Moderately active office work** into the office.
   - In the right panel, set **People** to **15** and press Enter.
   - The **Type** list in the same panel changes the activity level if your office is different.
   - **Seating** is how they sit (desks, tables of four or two, booths, a bar counter, waiting benches, auditorium rows,
     standing) and **Clothing** what they wear (everyday, service staff, kitchen uniform, office, work gear).
     **Automatic** goes by the space's use. Both only change the drawing, not the heat gain.
   - A large people load is spread out for you, with ways between tables and clear of doors. To place each table, booth,
     bar or bench yourself, use one load for each; a load of one standing person stands exactly where you drop it.
3. **Lights:** click the **Lighting** chip and drag **Office, 13.9 m² or less** into the office.
   - It covers the whole room automatically (it is a per-square-foot value), and the plan shows the lights over it.
   - Click a light to select the load. **Lights** picks panels, pendants or round lights; **Columns** and **Rows** set
     how many (empty is automatic). Drag a single light to move it; **Put moved lights back** undoes that. The lights
     only change the drawing: the heat comes from the watts per area.
   - It is the closest office entry in the catalogue. It is written for small private offices, so it is a little
     higher than an open-plan allowance and errs on the safe side. If you know the installed lighting watts, use
     **Manual** in the right panel to enter them.
4. **Computers and plug loads:** click **Office and plug loads** and drag **Office, medium, 100% laptop
   docking** into the office (or "100% desktop" if staff use desktop PCs). It also covers the whole room.

The **Project** tab in this phase lists each space with its sensible (S) and latent (L) heat, then each kind of load in
it, as a tree like the other phases. Click a load to select it. With these three loads they are about **13,500 Btu/h sensible** and **3,000 Btu/h latent**.

---

## Step 5: Climate

The app needs your local weather to work out heat coming through walls, windows and the roof.

1. Still in **2 Loads**, click the **Project** tab, then **Site climate · Set exterior conditions**.
2. **Easiest:** click **Import .epw / .ddy / .stat** and choose the weather file for the station nearest your
   site. Free files are published by EnergyPlus and climate.onebuilding.org. The `.ddy` design-day file is the
   most useful.
3. **Or type the values.** As an example, for Chicago O'Hare:

| Field | Value |
|---|---|
| Latitude / Longitude | 41.98 / −87.92 |
| Time zone | −6 |
| Elevation | 201 m |
| Heating dry bulb (99.6%) | −4 °F |
| Cooling dry bulb (0.4%) | 91.9 °F |
| Coincident wet bulb | 74.7 °F |
| Daily range | 10.5 K |
| taub / taud | 0.455 / 2.05 |
| Infiltration default | 0.25 ACH |

Once the "Still needed" line disappears, **Design loads** at the bottom of the panel shows the room's peaks.
With the Chicago example, they are about **27,400 Btu/h sensible + 5,600 latent for cooling** (about 2.75 tons)
and **32,300 Btu/h for heating**.

---

## Step 6: Heating, cooling and fresh air (phase 3, Systems)

1. Click **3 Systems**, then the **Catalogue** tab.
2. Open **System equipment → System equipment** in the tree and find **WeatherMaker packaged rooftop** with
   **1600 CFM** and **4 ton** in its description (there are three sizes: 4, 7.5 and 12.5 tons).
3. Drag it onto the **left third of the office** and let go.
4. A small menu asks how to place it. Choose **Pregenerated system: Rooftop unit, ducted supply and return**.
   You get:
   - the rooftop unit
   - 6 supply diffusers (about 265 CFM each) and 3 return grilles, sized to the unit's 1,600 CFM
   - the supply and return ducts joining them, sized for that airflow
   - its control sensors (room temperature and supply air)

   (Choose "*… only, in a new system*" instead if you want to lay out every diffuser and duct yourself.)
5. **Rename the system:** right after the drop, the new system is selected and the right panel shows it. The app
   named it by what it does and the spaces it serves, **Heating and cooling · Open office**, and keeps that name up
   to date until you type your own. Change **Name** to "Office RTU". (Later you can find it in the left panel's **Project** tab, under **Systems**.)
   The rooftop unit's symbol is its true-size outline with its parts inside, in the order the air meets them: filter
   (zigzag), cooling coil (diagonal, −), burner (flame), fan, and the condenser fans along the side; arrowheads show
   where air goes in and out, in its colour. Other units are drawn the same way from their own parts, and the smaller
   parts drop away when zoomed out. The right panel shows any selected equipment, duct, load, furniture or site item on
   the plan (**2D**) and in **3D**; the **Library** (top centre) shows both for every product, and the layout of each
   system template.
6. **Set the fresh (outdoor) air.** Click the rooftop unit. In the right panel set **Minimum outdoor air** to
   **300 CFM**. Where that comes from (ASHRAE 62.1 / IMC office rates):
   - People: 5 CFM × 15 = 75 CFM
   - Floor area: 0.06 CFM/ft² × 2,400 = 144 CFM
   - Total 219 CFM; divided by 0.8 for ceiling supply in heating mode = 274 CFM. Round up to 300.
7. **Spread the diffusers** so they cover the room evenly: drag each one into place. Their ducts follow.

**Why 4 tons?** The room itself needs about 2.75 tons (Step 5). Cooling the 300 CFM of outdoor air adds roughly
another ton, so a 4-ton unit fits. Its gas heat (110 kBtu/h input, about 88 kBtu/h output) covers the room's
32,300 Btu/h plus warming the outdoor air (about 24,000 Btu/h). The unit's 1,600 CFM is a planning value (400 CFM
per ton). The app will size equipment itself once its solver is connected.

### Find things by their tag

Every unit, diffuser and grille gets a tag, as on a drawing: **RTU-1**, **SD-1**, **RG-1**. The plan, the 3D view
and the Systems tree all use it.
1. Click a diffuser on the plan. Its label is its tag.
2. The left panel's **Project** tab opens the tree to the same diffuser and highlights it. The tree lists each
   system by the air it moves (supply, return, outdoor air, exhaust), then by room; each row shows the tag, what it
   is and its airflow.
3. Each air has its ducts folded into one group, such as **Supply ducts**. Open it to see each run by what it
   serves, with its size in inches. Every duct is listed once, here. **Equipment** and **Ducts** at the top of the
   tree show only one kind; **All** shows both.
4. To rename an item, change **Tag** in the right panel. New items get the next free number.

A red **!** on a system, air group or duct row means a clash; **Check** lists it. Anything that belongs to no
system is listed under **Not in a system** at the bottom of the tree.

### Optional: add one more diffuser and route a duct to it

This shows how to build pieces yourself.
1. Drag **Square ceiling supply diffuser** (under **Space equipment → Air terminal**) into the room. The note at the
   cursor says **"Joins Office RTU"**: it becomes part of your system automatically.
2. Drag **G90 galvanized single-wall round spiral** (under **Ducts**) onto an existing **supply** duct. The note
   says **"Branch off … supply"**.
3. Click along the route you want, then click the new diffuser. The duct connects to it and the run finishes.
   Press **Esc** at any time to stop.

You can also right-click any duct and choose **Draw branch**, then click the duct where the branch should start.

---

## Step 7: Check your work (phase 4, Check)

1. Click **4 Check**. The left panel lists anything missing or inconsistent, for example a wall without
   construction, missing climate data, terminals that don't add up to the unit's airflow, or two ducts that clash
   where they cross at the same height.
2. Click an issue to jump to it on the plan, fix it, and watch the count go down.
   A clash is also marked with a red **!** on the plan and in 3D. Click the mark to select the duct, or click
   **Hop under** on the issue to drop the smaller duct under the other where they cross.
3. When everything is in order, the phase bar shows **Check OK**.

---

## Step 8: Share the results

- **Schedule** (top centre) lists the equipment, construction and a bill of materials.
- **Export** (top right): **Schedule CSV**, **Project summary JSON**, or **Print schedule**.
- **3D** (top of the canvas) shows the building, the loads, the equipment and the ducts in their air colours. Walls,
  floors and roofs show the materials of the constructions you picked; wall tops and roof edges keep the plan's colours,
  and a surface with no construction stays plain. Doors stand open the way the plan shows. Units, fans and
  hoods are drawn as the kind of equipment they are, in their catalogue size; they are generic shapes, not a
  manufacturer's drawing. Loads look like what they are too: appliances in their own size, with an outline on the
  floor in their category colour, and people, tables, desks, lights, fixtures and furniture; the plan shows the same
  things from above. The numbers come from the load itself. Drag to orbit, right-drag to pan, scroll to zoom. Click to select; layers outside the current phase recede and let clicks through.
  Pale chevrons on each duct point the way the air flows; diffusers and grilles hang from the end of their duct.
- In 3D, **Layers → Visibility and graphics**: **Fade by phase**, **Ghost surfaces** (see-through walls, floors,
  ceilings, doors and windows), **Realistic materials** (off gives plain plan colours), **Shadows** (sun shadows on or off), **Sky and horizon**, and per category a tick box to hide it and a **Transparency** slider.
- **Site** (optional): in phase 1 Spaces, **Project** tab, **Default surroundings** puts a lawn, a street, parking and
  trees around the building; **Remove all** takes them away. The Spaces **Catalogue** has the same items one by one
  under **Site areas** and **Site objects**: drag them in, or click an area and draw it on the plan. Select one to
  move, turn or resize it. They are drawn only (loads and checks do not change), and the **Site** row in **Layers** hides
  them.
- In 3D, **Simulate** sets the view in motion: air marks move along the ducts, across the spaces, through doors and in
  and out of the building the way the planned airflows go; people walk, doors open for them, and cars drive on the
  site's roads. The bar has **Pause**, **½× / 1× / 2×**, **Air**, **People**, **Vehicles** and **See inside** (roofs and
  ceilings nearly clear). It is a picture, not a calculation: passers-by, visitors and passing cars are not in the loads.
  It keeps running while you walk.
- In 3D, **Walk** takes you inside: **W A S D** to walk, the mouse to look around (the cursor is hidden), **Shift** to go
  faster, **C** to show or hide the ceilings, **F** for full view (or start in it with the corners button next to
  **Walk**), **Esc** to leave. It starts in the selected space, or at the way in; right-click a space and choose **Walk in
  here** to start there. Walls and windows stop you, doors and openings let you through. People, furniture and equipment
  do not stop you; on the site, cars, fences, hedges, tree trunks and neighbouring buildings do. The arrow keys work too. Ducts run hidden above a hung ceiling
  (a **Ceiling** construction with acoustic tile or gypsum), drawn just under them; under a bare roof they show.

---

## If something goes wrong

| Problem | Fix |
|---|---|
| A dropped item didn't appear | Read the note at the cursor. Loads must land inside a space; walls, doors and windows on a wall. |
| An item landed in the wrong system | Select it and change **System** in the right panel. Hold **Alt** while dropping to place it with no system. |
| Something moved by accident | **Undo** (Ctrl/Cmd + Z). The padlock button on the canvas toolbar locks positions. |
| A duct tool won't stop | Press **Esc**. |
| You want a fresh start | **‹ Projects** (top left) → **Blank project**. Old projects stay listed on the start page. |
