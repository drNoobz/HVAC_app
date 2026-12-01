# Your first project: a small office: Systems

## 1. Drag in the rooftop unit

![Dragging the 4-ton rooftop unit onto the plan](../../../public/tutorials/simple-office/11-drag-rtu.webp)

1. Click phase **Systems**.
2. Click the **Catalogue** tab, then open **System equipment → Rooftop unit** in the tree (the **+** opens a group).
3. Find the **Rooftop unit** with **1,600 CFM** and **4 ton** (Carrier 48FC*M05). Drag it onto the left third of the room.
4. While you drag, a note at the cursor says what the drop will do.

To compare products first, open **Library** (top centre): **Space equipment**, **System equipment** and **Ducts** show each product on the plan and in 3D, and **System templates** shows the layout of each. To place your own products, see the guide **Use your own data** (the **Import** button above the Catalogue tree takes you there).

## 2. Choose a pregenerated system

When you drop a unit, the app asks how to place it.

![The placement menu for the rooftop unit](../../../public/tutorials/simple-office/12-place-menu.webp)

1. Choose **Pregenerated system: Rooftop unit, ducted supply and return**. You get the unit, 6 supply diffusers and 3 return grilles sized to its 1,600 CFM, the ducts that join them, and its control sensors (see **Controls**).
2. Or choose **… only, in a new system** to lay out every diffuser and duct yourself.

## 3. Name the system

The new system is selected, so the right panel shows it. The app names a new system by what it does and the spaces it serves, here **Heating and cooling · Open office**, and keeps that name up to date until you type your own.

![The placed rooftop system](../../../public/tutorials/simple-office/13-system.webp)

1. Change **Name** to "Office RTU".
2. The rooftop unit. Its symbol is its true-size outline with the parts inside it, in the order the air meets them: filter (zigzag), cooling coil (diagonal, −), burner (flame), fan, and the condenser fans along the side. Arrowheads show where air goes in and out, in the colour of that air.
3. A supply diffuser: blue, supply air.
4. A return grille: orange, return air. Drag diffusers and grilles to spread them evenly; their ducts follow.

Every unit is drawn this way: a make-up air unit has no condenser, an energy recovery unit has its crossed core, a hood its filters, a fan its wheel. Zoomed out, the smaller parts drop away and the outline and main parts stay.

Ducts are coloured by the air they carry: **blue supply**, **orange return**, **green outdoor air in** and **brown air out**. The key is at the bottom right of the canvas.

## 4. Set the fresh (outdoor) air

Codes require a minimum of fresh air for the people and the floor area.

![The rooftop unit selected, with its outdoor air setting](../../../public/tutorials/simple-office/14-outdoor-air.webp)

1. Click the rooftop unit on the plan. The right panel shows the unit.
2. **Supply airflow** is the unit’s total airflow, 1,600 CFM. Leave it.
3. Set **Minimum outdoor air** to **300 CFM** and press Enter.

| ASHRAE 62.1 / IMC office rates | CFM |
| --- | --- |
| People: 5 CFM × 15 | 75 |
| Floor: 0.06 CFM/ft² × 2,400 ft² | 144 |
| Total, ÷ 0.8 for ceiling supply in heating | 274 → **300** |

You don’t have to work this out by hand: **Check** does it for every space, and the **Ventilation** table in **Schedule** shows the numbers. Both use these rates for the space’s **Use**.

**Why 4 tons?** The room needs about 2.75 tons and the 300 CFM of outdoor air about one more. The unit’s gas heat (110 kBtu/h input, about 88 kBtu/h output) covers the room’s 32,300 Btu/h plus warming the outdoor air (about 24,000 Btu/h).

## 5. Find things by their tag

Every unit, diffuser and grille gets a tag, as on a drawing: RTU-1, SD-1, RG-1. The plan, the 3D view and the Systems tree all use it.

![A supply diffuser selected on the plan and in the Systems tree](../../../public/tutorials/simple-office/14b-tree.webp)

1. Click a diffuser on the plan. Its label is its tag.
2. The left panel’s **Project** tab opens the tree to the same diffuser, scrolls to it and highlights it. With a row selected by the keyboard, the arrow keys move through the tree.
3. The tree lists each system by the air it moves (supply, return, outdoor air, exhaust), then by room. Each row shows its symbol, tag, what it is and its airflow.
4. Each air has its ducts folded into one group, such as **Supply ducts**. Open it to see each run by what it serves, with its size in inches. Every duct is listed once, here. **Equipment** and **Ducts** at the top of the tree show only one kind; **All** shows both.
5. To rename an item, change **Tag** in the right panel. New items get the next free number.

A red **!** on a system, air group or duct row means a clash; **Check** lists it. Anything that belongs to no system is listed under **Not in a system** at the bottom of the tree.

## 6. Optional: branch a duct to a new diffuser

You can build pieces yourself. Anything you drop joins the right system on its own.

![Dragging a duct onto an existing supply duct](../../../public/tutorials/simple-office/15-branch.webp)

1. Drag **Supply diffuser, 24 × 24 in** (under **Space equipment → Air terminal**) into the room. While you drag, the note says **"Joins Office RTU"**: it becomes part of your system.
2. Drag **G90 galvanized single-wall round spiral** (under **Ducts**) onto a blue **supply** duct. The note says **"Branch off Office RTU · supply"**.

- Let go: a branch starts there, with the same air, duct type and size.
- Click along the route you want, then click the new diffuser. The duct connects and the run ends.
- Press **Esc** to stop at any time.
- Also: right-click any duct and choose **Draw branch**, then click the duct where the branch should start.

**Check** may list the new diffuser, for example while it has no duct, or because the diffusers now add up to more than the unit’s 1,600 CFM. Click the issue to see what to change (such as the diffusers’ **Terminal airflow**), or press **Undo** to take the diffuser out. The next sections continue without it.

[All guides](../README.md) · Previous: [Loads](04-loads.md) · Next: [Controls](06-controls.md)
