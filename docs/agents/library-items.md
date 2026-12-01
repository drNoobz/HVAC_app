# Library items: databases, types, pictures and models

The Library is for users' own data ([the plan](../proposals/library-databases.md)). These rules keep imported items
working like built-in ones.

## Rules

- **List products with `listProducts()`**, look them up with `getProduct()`. Never loop over `CATALOG` in the UI.
- **Ask what a thing is with `kindId(id)` or `prototypeOf(product)`**, never by its own id or name. An imported product
  stands on a built-in one (`like`, from its type in `equipmentTypes.ts`), which lends ports, sections, tag, system kind,
  symbol and model.
- A component that lists products calls `useItemDatabases()`; one that draws them calls `useItemFiles()`, and puts its
  value in the dependencies of any remembered drawing.
- Nothing is guessed silently when a file is read: no unit, no figure; no figure, "Not stated".
- **Materials and stackups** go through one registry (`constructionLibrary.ts`): built-in, then the project's own copies
  (`project.constructions`), then the databases that are on. Pass `isListed()` before offering one; look one up with
  `getMaterial()` / `getAssembly()`, which also find what is off or gone but used.
- A database can be off (`itemSources.ts`): it is not offered, and projects keep what they use. Built in can be off too.
- Product ids are `databaseId:key`; database ids start with `user-`, so no built-in prefix matches them.

## Where things are

| What | File |
|---|---|
| Types a product can have | `src/domain/equipmentTypes.ts` |
| Reading CSV and JSON, matching, checking, template, export | `src/domain/importTable.ts` |
| Databases, project copies, newer data | `src/domain/itemStore.ts` |
| Browser storage (IndexedDB) | `src/domain/itemDb.ts` |
| What an item is drawn with: choices, images, STP models | `src/domain/itemFiles.ts` |
| Kinds of list and their columns; reading materials and stackups | `src/domain/importKinds.ts`, `importConstruction.ts` |
| Databases on and off | `src/domain/itemSources.ts` |
| What the Spaces Catalogue lists; what a material is drawn as; stackup pictures | `src/domain/spaceShelves.ts`, `materialLooks.ts`, `src/components/StackPictures.tsx` |
| One backup file of the whole Library | `src/components/libraryBackup.ts` |
| Import screens, databases and their items | `src/components/ImportPanel.tsx` |
| Choosing an item's 2D picture and 3D model | `src/components/LookDialog.tsx` |
| Reading STEP files; images; matching files to items | `src/components/stepReader.ts`, `pictureReader.ts`, `addItemFiles.ts` |
| Writing STEP files | `src/domain/stepFile.ts`, `src/components/modelFile.ts` |

## Premade STP files

`npm run models` writes `public/models/<id>.stp` for every built-in product and duct, from the same parts the 3D view
draws, then reads each back and checks its solids and size. Run it after changing `unitModels.ts`, catalogue sizes, the
duct looks in `itemLooks.ts` or the light finishes in `sceneLook.ts`. Bevelled boxes are written with square edges.

## Reading STP files

- `occt-import-js` (OpenCascade, LGPL-2.1) runs in a worker, from `public/step-reader`. `scripts/copy-step-reader.mjs`
  copies it there unchanged, with its licences, before `dev` and `build`. The folder is not in git.
- It gives colours as linear light. A colour that is one of the app's light finishes becomes that material; any other is
  kept as `tint` and drawn through `paintOf()` so it works in both themes.
- Over 120,000 triangles a file is read again, coarser; over 250,000 it is refused.
- A model fits inside the item's size and stands on its underside. `bestTurn()` proposes the way up.

## Limits to know

- Databases, images and STP files live in one browser. A project carries copies of its products' data, not of images or
  models: elsewhere its items are drawn as their types are.
- Materials and stackups have no image or STP model of their own: they are drawn from their layers.
- Loads, lights, furniture, ducts and site items can't be imported yet (Stage 3), nor can controls (stage 3 of
  [the Controls phase](../proposals/controls-phase.md)); .xlsx can't be read (Stage 4).
- Symbols and ports: an own picture or model changes the look only. Ports stay the type's.
