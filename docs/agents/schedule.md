# The Schedule

The Schedule tab shows the project as thirteen tables. The user asked for a full redesign (November 2026), then was
asked about the name ("Schedules", "Lists", "Takeoff") and chose to **keep "Schedule"**.

## What was wrong with the old one

- Five tables stacked in short scroll boxes, so rows were cut off and nothing could be compared.
- No tags (RTU-1, SD-3), and no row led to the item on the plan.
- "Needs confirmation" on every row hid the real problems. A link column took a third of the page.
- No search, sort, grouping or choice of columns. Units sat inside the cells, so numbers did not line up.
- No tables of spaces, floors and ceilings, loads, fixtures, systems or ducts. The bill of materials repeated the
  equipment table.
- Words from the code ("Interface", "Unassigned", "No layers"). One mixed CSV. Printing cut the tables.

## Where things are

| What | File |
|---|---|
| The tables: columns, rows, cells, totals, groups, text of a cell | `src/domain/scheduleTables.ts` |
| Excel files | `src/domain/xlsx.ts` (no dependency) |
| The screen, the print dialog and the printed pages | `src/components/SchedulePanel.tsx` |
| Styles, print rules | `.sched*` and `.print-doc` in `src/app/globals.css` |
| Export menu, Show on plan and in 3D | `src/components/Studio.tsx` |

## Rules

- **One source.** The screen, print, CSV and Excel all read `scheduleTables()`. A new column goes there once. Never
  build a table in the component.
- **A row is an item.** It carries a `Selection`. Picking it opens the app's own inspector, so there is nothing to keep
  in step and cells are not editable. Bill of materials lines have `parts` instead.
- **To fix** is the Check phase's issues for that item, plus data that is missing. Put a new rule in `checks.ts` first;
  add it to `fixes()` only when it is about a blank in the table. Advice that holds for every row goes in
  `SCHEDULE_NOTE`, never on the rows.
- **The unit is in the heading**, numbers are right-aligned and a column always shows the same number of decimals. Set
  `total` only where the sum means something; `'group'` where it means something only inside a group (floors and ceilings).
- A column that most people do not need is `off`: it waits in **Columns**.
- A view (group, sort, columns) is kept per table in localStorage, `hvac-schedule-views`. It is not project data, and a
  saved view may name a column that is gone (`viewIn`).
- **Print** is a `.print-doc` portal on `body`, in system colours (`Canvas`, `CanvasText`), so it is black on white in
  both themes.
- **Going to Build in 3D** must set the camera pose too (`setCameraPose('orbit')`). Left at `top`, the 3D view settles
  from above and drops back to the plan.
- **Design loads** reads `designLoads()` ([load-calculation.md](load-calculation.md)); a row's "To fix" is what its space's
  load leaves out.
- **Air at design** reads `unitAir()` ([air-and-coils.md](air-and-coils.md)): one row per unit and season, selecting
  its coil. A row's "To fix" is that season's warnings.
- **Ventilation** is worked out by `src/domain/ventilation.ts`. Issues whose id starts with `vent-` mark its rows, not the
  Spaces rows.
- Empty tables say what to do and link to their phase.

## Known limits

Duct length is length on plan; risers are not measured. Sizes are planning values. To edit, use the inspector.
