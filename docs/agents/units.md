# Units, numbers and words

Everything is stored in SI and shown in the project's units. `src/domain/units.ts` has the helpers.

| To do | Use |
|---|---|
| Show a figure | `formatLength`, `formatArea`, `formatFlow`, `formatPower`, `formatMoisture`, `formatGas`; `showNumber(value, digits)` for a bare one. They group thousands |
| Put a figure in a field | `formatNumber`: no thousands commas, so it can be typed over |
| Read a field | `readNumber`: takes `1,020` as well as `1020` |
| Count things | `plural(n, 'space')`: 1 space, 2 spaces |
| Temperatures | `cToTemp`, `tempToC`, `tempUnit`. A **difference** (the daily range) is K × 1.8, without the 32 |

- **A field that was only looked at stores nothing.** It shows a rounded value, so committing on every blur moves walls and changes
  temperatures by a hair and adds an undo step. Compare with what the field showed (`event.target.defaultValue`, or `shown`) first.
- **No unit of the other system.** In feet mode: ft, °F, mph, CFM, Btu/h, lb/h. CO stays mg/s. Product names and catalogue ratings keep the
  maker's units.
- **New sizes are round in the project's units:** a space is 10 ft or 3 m high (`newSpaceHeightM`), a door 3 × 7 ft or 0.9 × 2.1 m, a window
  4 × 4 ft or 1.2 × 1.2 m (`openingSize`).
- **The mouse snaps in the project's units** (`snapStepM`: 3 in or 5 cm; `snapTo`), in Plan and in 3D. A length is counted from where the drag
  started, and a move from where the item was, so things off the grid (the template is in metres) get round lengths and don't jump. Store
  positions with 4 decimals: 3 in is 0.0762 m, and 3 decimals drift with every move. The grid lines are feet in a feet project.
- **Zero or unset is left out.** Totals show sensible and latent. Moisture and CO₂ are shown for one space or load, and CO only when it is set.
- **Words.** A *space* is what users draw (the code says room); "room sensor" and "dining room" are the trade's words and stay. *Catalogue*,
  with a capital, is the tab. A *stackup* is layers of *materials*; a wall, floor or ceiling made of one is a *component*. The *tag* (RTU-1)
  names an item in lists; the maker's model is in its inspector.
- **Undo in a field is the browser's.** Ctrl/Cmd + Z reaches the project only when no text field has the focus. A name is stored once, on
  Enter or when the field is left.
- **New projects get a free name** (`freeProjectName`).
- **Small screens.** Up to 1100 px the inspector goes under the canvas; up to 720 px one of list, plan and details shows (`.pane-switch`).
- **Browser zoom is the user's.** Ctrl + wheel is only taken over the plan and the 3D view, where a pinch zooms those.
