# Proposal: the Library holds the user's own databases

Status: Stages 1 and 2 are built (2026-11-30, see sections 8 and 9), with pictures and STP models for equipment and ducts.
Stages 3 to 5 are proposed. Section 2 is how things were before.

## 1. What the Library is for (from the user)

Users load their **own** items into the Library: equipment, materials, stackups (constructions), loads and so on, one
database or several. Everything loaded **appears in the Catalogue, ready to be used**. That is the whole point of the
Library. The built-in items are a starter database, not the product.

- **Library** = where databases come in and are looked after (import, check, fix, update, export, turn on and off).
- **Catalogue** = where items from the databases that are on are placed, in the phase they belong to.
- A test of any Library change: *can a user bring a file in, see what was read, and drag the item onto the plan?*

## 2. What works today (tested 2026-11-30, headless browser)

| Kind | Import | Reaches the Catalogue | Reaches the inspector |
|---|---|---|---|
| Materials | JSON only | No (not placed on their own) | Yes, in layer pickers |
| Stackups | JSON only, undocumented key `assemblies` | No: the Walls branch lists fixed wall types | Yes, under "Other walls" |
| Equipment | No | Built-in only | Built-in only |
| Loads, lights, furniture | No | Built-in only | Built-in only |
| Ducts | No | Built-in only | Built-in only |
| System templates | No file; "Save as template" | Yes | – |
| Site items, controls, space uses | No | Built-in only | Built-in only |

Problems seen:

- **CSV is refused** ("That file is not valid JSON"). Schedules and price lists are spreadsheets.
- **Equipment and load files are refused** with a message about a `materials` array. In a mixed file they are
  dropped with **no message**.
- **A newer file never updates.** The same id with R-12 instead of R-10 is skipped and R-10 stays.
- **Broken references are accepted.** A stackup whose material does not exist imports as a success.
- **Nothing says which file an item came from**, so a database cannot be updated, turned off or removed as one.
- **Download JSON leaves stackups out**, so a backup loses them.
- **No template file or list of columns**, so a user cannot know what to prepare.
- Walls from imported stackups have no family, so the plan draws them plain grey. Families, symbols and 3D models
  are keyed to built-in ids (`assemblyFamily`, `unitModels.ts` `build`, `unitSymbols.tsx`, `loadModels.ts`).
- Projects store only the product id. A project opened without the database would lose the item's data.

## 3. How it should work

> Sections 2 and 3 describe the app before Stage 1 and the whole plan; section 8 says what is built.

### 3.1 Import in four steps

1. **Choose files.** Drop one or more CSV, Excel (.xlsx) or JSON files. "Download a template" gives a ready file per
   kind with every column, its unit and an example row.
2. **Match columns.** The app guesses the kind and the columns ("Airflow CFM" → airflow) and the units. The user
   corrects it, and the mapping is kept for the next file from that source.
3. **Check.** A table with every row: ready, needs attention, can't be used, and why. Fix in place or leave the row
   out. Nothing is guessed silently: a missing value stays "Not stated".
4. **Done.** "182 items added. **See them in the Catalogue**", which opens Build at the new items.

A single item is added with the same fields in a form. Any item, including a built-in one, can be duplicated and
changed.

### 3.2 Databases

Each import is a named database: name, version, date, file, number of items, on or off.

- **On or off** decides whether its items show in the Catalogue and pickers. The built-in database can be off too.
- **Update** with a newer file shows what is new, changed and gone before anything changes.
- **Same item in two databases:** both are kept, with the database name shown. Ids are stored as `database:id`.
- **Remove** warns when projects use its items.
- **Back up** exports everything: all kinds, all databases, mappings.

### 3.3 Catalogue

- Imported items sit in the same branches as built-in ones, under the same plain names, with the database as the
  second line. A filter at the top picks All or one database.
- Search, drag, smart drop, ports, systems, tags, Schedule and Check treat them the same.
- Stackups join the Spaces Catalogue: walls as today, plus floors, ceilings, roofs, windows and doors, dropped on the
  surface they fit. Materials stay in the layer editor: they are not placed on their own.

### 3.4 Projects keep what they use

A placed item stores a copy of the product it came from. A project then opens anywhere, with or without the database.
When the database changes, Check says "3 items have newer data" and the user picks Update or Keep.

## 4. What each kind needs to be usable

| Kind | Must have | Filled in if blank | Needed for it to look and behave right |
|---|---|---|---|
| Material | Name, category, and R, U or conductivity with thickness | Thickness, source | – |
| Stackup | Name, surface, layers in order | Family (guessed, can be changed) | Family: plan colour, 3D pattern |
| Equipment | Name, type | 0.6 m marker size, catalogue airflow of its type | Type: ports, system kind, symbol, 3D model |
| Load | Name, category, basis, sensible W or Btu/h | Latent 0 is never assumed: "Not stated" (`LoadProduct.latentW` becomes nullable) | Looks like: symbol and 3D model; size |
| Duct | Name, shape, sizes or "made to size" | Roughness "Not stated" | Allowed air types |
| Diffuser or grille | Name, role (supply, return, exhaust) | Neck size, airflow | Role: symbol, colour, port |
| System template | Saved from a system, or JSON | – | Its products must be in a database |

**Type and "looks like" are the key fields.** A new product picks a type ("Rooftop unit", "Kitchen hood", "Fryer").
The type gives ports, symbol and 3D model, drawn at the product's own size. Without it an import is a grey box that
joins nothing.

## 5. Code changes

- `src/domain/itemStore.ts`: databases and merged lookups. `getProduct`, `getLoadProduct`, `getDuctProduct`,
  `findAssembly` and the catalogue lists read it. Call sites (about 130) keep the same functions.
- Storage in IndexedDB (localStorage holds about 5 MB in all and also holds projects). Read into memory before the
  workspace opens, so lookups stay synchronous.
- `src/domain/itemTypes.ts`: types with their ports, system kind, symbol and model. Replaces id prefixes in
  `unitModels.ts`, `unitSymbols.tsx`, `loadModels.ts`; families come from the item, not `builtinAssembly`.
- `src/domain/importTable.ts`: parse, match columns, convert units, check rows. One description per kind also makes
  the form, the template file and the export.
- `.xlsx` needs a reader library (new dependency, to be agreed). CSV and JSON need none.
- Old keys (`hvac-construction-library-v1`, `hvac-construction-assemblies-v1`, `hvac-system-templates-v1`) move into a
  database called "My items". Keep a copy until the move is checked.

## 6. Stages

| # | Stage | Size | What the user gets |
|---|---|---|---|
| 1 | **Equipment end to end** | L | CSV and JSON import with template, matching and check; types; items in the Systems Catalogue with symbol, ports and 3D; projects keep copies |
| 2 | **Databases, and stackups and materials through them** | M | Named databases, on and off, update with differences, full backup; stackups in the Spaces Catalogue |
| 3 | **Loads, lights, furniture, ducts, terminals** | M | The same import for the rest |
| 4 | **Excel, duplicate and edit forms, single-item add** | M | .xlsx; change a built-in item; edit in a form |
| 5 | **Library layout** | M | One search, list and details pane, "Place on plan", "Used in this project" |

Stage 1 builds the pieces the others reuse. Each stage adds its own tutorial step.

## 7. Open decisions

- Which files users really have: spreadsheets they keep, manufacturer schedules, or exports from another program. The
  column matching should be built from two or three real ones.
- Databases stay in this browser for now, moved by file. Shared or account databases later (the same choice as My
  units and My systems).
- Custom 3D models: STP is built (section 8). GLB and Revit families are left out.

## 8. Stage 1 as built

How to work on it: [docs/agents/library-items.md](../agents/library-items.md).

- **Your databases** is the first tab of the Library, on the start page and in a project. CSV, TSV and JSON; a template;
  column and unit matching that is remembered; a check table with fixes in place; add to a new database or update one.
- Imported equipment is in the Systems Catalogue with ports, tags, systems, Schedule and Check. **From** filters by database.
- Projects keep copies; Check offers **Update** when a database has newer data.
- **Pictures and models** (asked for by the user): each item shows 2D and 3D in the Library. Any item, built-in too, can
  use another built-in symbol or model, or the user's own image (SVG, PNG, JPG) or STP file. Every built-in product and
  duct has a premade STP file in `public/models`.

Not built: own pictures for loads and site items (they are not imported yet) and 3D pictures of system templates.

## 9. Stage 2 as built

- **Materials and stackups** import from CSV and JSON, one column or one row per layer, or all in one cell; a JSON file can
  hold all three kinds. Layers are found by name; one that isn't found must be picked. Old added materials became **My items**.
- The Spaces Catalogue lists them with the built-in ones: walls, doors and windows by construction, floors, ceilings and
  roofs by family. They drop on a wall, a space or an opening, in Plan and in 3D, and are in the pickers.
- **Databases on and off**, Built in too. **A newer file** shows what is new, changed and the same, and offers to remove
  what is gone. Projects keep copies; Check offers **Update**.
- **Back up the Library**: one file with databases, pictures, STP models and system templates, restored by dropping it.
