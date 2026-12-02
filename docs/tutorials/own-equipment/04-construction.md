# Use your own data: Materials and stackups

## 1. Import your materials

A material is one layer: a block, a board, an insulation, a glazing unit, a door leaf. In the Library, drop a CSV or JSON list of them on **Your databases**, the same way as equipment.

![Matching the columns of a list of materials](../../../public/tutorials/own-equipment/06-materials.webp)

1. **This list holds** says what kind of items the file has. The app works it out from your columns; change it here if it is wrong.
2. Check **What it is** for each column. A material needs a name, and an **R-value**, a **U-factor** or a **conductivity** with a thickness.
3. Pick the unit where it is orange.
4. Choose the database under **Add to**, click **Check items**, then **Add**, as for equipment.

A material with none of those figures is kept, but a stackup that uses it has no R-value. A single glazing unit or door leaf also becomes a window or door you can drag.

A **Density** and a **Specific heat** say how much heat a layer stores, which delays the heat through a wall and back out of a room. Without them the app estimates both from how well the layer conducts.

One JSON file can hold equipment, materials and stackups together: each part is checked in turn.

## 2. Import your stackups

A stackup is a floor, wall, ceiling or roof, layer by layer. Import the materials first, so its layers find them by name.

![Matching the columns of a list of stackups](../../../public/tutorials/own-equipment/07-stackups.webp)

1. Give each layer its own column, with its thickness beside it. One row per layer works too, or all layers in one cell with `;` between them.
2. A layer whose material isn’t in the Library by that name: pick the one it means. Until then its stackup can’t be used.
3. **Add to** puts the stackups in a database you have, or starts a new one.

## 3. Use them in a project

![An imported wall on the plan, with its layers in the right panel](../../../public/tutorials/own-equipment/08-use.webp)

1. In phase **Spaces**, open the **Catalogue**. **From** lists one database, the built-in items, or everything.
2. Drag a wall onto a wall. Drag a floor, ceiling or roof into a space, and a window or door onto a wall or onto a window or door that is there already.
3. The right panel shows the layers, thickness and R-value. They are planning values.

They are also in the **Floor**, **Ceiling** and **Component** lists of the right panel, and you can drop them in the 3D view.

[All guides](../README.md) · Previous: [Place your items](03-place.md) · Next: [Manage your databases](05-manage.md)
