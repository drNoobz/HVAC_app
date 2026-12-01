# App review, 2026-11-30

A review of the whole app as it stood in the working tree (most recent work not committed). Nothing in the app was
changed.

**How it was done:** reading the code; using the main screens in a headless browser with a throwaway profile; and
running the app's own calculation and check code on the full-service template after breaking it on purpose.

- **Confirmed** means it was made to happen.
- **Code** means it was found by reading the code and not run.
- **Seen** means it was seen on screen.

**Not covered:** Library import was not re-tested, walking was not re-tested, and there was no screen-reader test. No
real 100-space building was used: the speed test is eight copies of the template. Design loads were not compared with
another program. Safari and Firefox were not tried.

## Summary

The drawing, Schedule and Help parts work, and no console errors appeared in normal use. The weak points are keeping
the user's work safe, spaces drawn with the Wall tool, and Check, which passes designs it should stop.

| Order | Group | Findings |
|---|---|---|
| 1 | Work can be lost | A1–A7 |
| 2 | Core drawing and checking is wrong | B1–B9 |
| 3 | Missing features that matter most | C |
| 4 | Remove or rework | D |
| 5 | Inconsistencies | E |
| 6 | Code health | F |

## A. Work can be lost

> **Fixed on 2026-11-30**: A1–A7, Backspace, and Undo after closing a project. How: [saving.md](../agents/saving.md). Evidence
> below is from before the fixes.

| # | Finding | Evidence | Fix |
|---|---|---|---|
| A1 | One damaged project wipes every project and template. Any reading error returns an empty list, which is then saved over the real one. | Confirmed: adding one bad project left `projects: []`. `storage.ts`, since replaced by [projectStore.ts](../../src/domain/projectStore.ts) | Read each project by itself, keep what can't be read, and never save over data that failed to load |
| A2 | **Delete project** inside a project deletes at once: no question, no undo. The start page does ask. Delete template doesn't ask either. | Confirmed: one click, 1 project to 0. [App.tsx:151](../../src/components/App.tsx#L151), [StartScreen.tsx:76](../../src/components/StartScreen.tsx#L76) | Ask, as the start page does |
| A3 | When the browser's storage is full, the whole app is replaced by an error page and the change is lost. | Confirmed with a simulated full store. `storage.ts` | Catch it, keep working, and say "not saved" with a download button |
| A4 | Two tabs overwrite each other: the last one to save wins. | Confirmed: a project added in the other tab disappeared | Notice the other tab's save, as system templates already do |
| A5 | A project can't be saved to a file or opened from one. *Project summary JSON* can't be reopened, and the Library backup leaves projects out. Clearing browser data loses everything. | Code | Save and open a project file |
| A6 | Delete works behind an open Help window. | Confirmed: equipment went from 34 to 33 with Help open. [Studio.tsx:505](../../src/components/Studio.tsx#L505) | Ignore keys while a window is open |
| A7 | Deleting a space deletes its loads and leaves its equipment in no space, without saying so. Check doesn't mention it. | Confirmed: Dining took 17 loads and left 9 items with no space. Undo does bring it back | Say what goes, and have Check list equipment that is in no space |

Also: Undo is lost when the project is closed (confirmed), and Backspace, which is the delete key on a Mac laptop, does
nothing (confirmed).

## B. Core drawing and checking is wrong

> **Fixed on 2026-12-01**: B1–B9, the "positive" line, and the hood and transfer-grille rules. How:
> [constructions.md](../agents/constructions.md) (doors and windows) and
> [ventilation-review-guide.md](../agents/ventilation-review-guide.md). At 96 spaces the check of B9 went from 2,955 ms to
> about 210 ms. Evidence below is from before the fixes.

| # | Finding | Evidence | Fix |
|---|---|---|---|
| B1 | **A space drawn with the Wall tool can't have doors or windows.** The drop is refused, and Check then always says "has no door or passage". Its windows can never reach the loads. | Confirmed on an L-shaped space: "Drop the door on a wall". [wallDraw.ts:138](../../src/domain/wallDraw.ts#L138) | Openings on the edges of drawn spaces |
| B2 | Drawn spaces get false overlap warnings, because the check compares their outer boxes. | Confirmed: "overlap by about 7.42 m²" for a room in the notch of an L, in metric in a feet project. [localAdapter.ts:241](../../src/thermonode/localAdapter.ts#L241) | Compare the outlines, as the other overlap check already does |
| B3 | With no outdoor air at all, Check does not warn that exhaust has no make-up air. The test needs outdoor air above zero. | Confirmed: 2,800 CFM exhaust, all outdoor-air units removed, no balance warning. [checks.ts:428](../../src/domain/checks.ts#L428) | Drop the `outdoor > 0` condition from the warning |
| B4 | Check has no outdoor-air rule per space, though the ground rule is regulations first. | Confirmed: four times the diners, or no outdoor-air damper on the RTU, raised nothing | Work out ASHRAE 62.1 per space and compare it with what serves it |
| B5 | Check doesn't compare heating or cooling capacity with the loads. | Confirmed: RTU cooling set to 1 kW (about 3,400 Btu/h) raised nothing | Compare, worded as a planning check |
| B6 | Design loads leave out ventilation air and don't say so. | Confirmed on the template: heating shows 52,275 Btu/h, while the RTU's 1,200 CFM at −4 °F needs roughly 96,000 more and the make-up unit about 127,000 | Add the outdoor-air load, or say it is left out |
| B7 | Check also accepts exhaust 1.5 m (5 ft) from an outdoor-air intake, ducts at 0.5 m off the floor, spaces without supply, duplicate space names and equipment tags, negative load quantities, a heating design temperature above the cooling one, and two doors in one place. | Confirmed, each on its own. Removing Dining's diffusers does list open duct ends, but not that the space has no air | Add rules |
| B8 | Right-click **Add door** always uses the same spot, can stack doors, and doesn't cut the neighbour's side of a shared wall. Dragging a door does it correctly. | Code, stacking confirmed. [Studio.tsx:578](../../src/components/Studio.tsx#L578) | Use the drag code |
| B9 | Large projects are slow: one check repeats a whole-building search for every space. | Confirmed: 25 ms at 12 spaces, 2,955 ms at 96. Typing one letter took 5 to 6 s at 96 spaces in the development build. [issues.ts:77](../../src/domain/issues.ts#L77) | Move that search out of the loop |

Also: the "building is positive" line is good news but counts as an issue, so a correct template always shows "Check 1".
Hood and transfer-grille rules depend on the names *Kitchen* and *Hot line* and on built-in ids, which goes against the
Library rule (confirmed: a renamed kitchen without a hood loses that rule).

## C. Missing features that matter most

| Rank | Feature | Why |
|---|---|---|
| 1 | Save and open project files, and duplicate a project (**done 2026-11-30**) | Backup, sharing, trying options (A5) |
| 2 | Ventilation table per space (ASHRAE 62.1 / IMC): needed against provided | The review guide does this by hand; it is the core of regulations first |
| 3 | Print or export the plan (PDF, PNG; DXF later) | Only schedules leave the app: no drawing can be issued |
| 4 | Put a PDF or image plan behind the canvas, with its scale set | Most projects start from an architect's plan |
| 5 | Duct sizing and pressure drop | The app checks speed only; the user picks every size |
| 6 | Storeys: a level switcher | Spaces have a floor height, but the plan shows every level on top of each other |
| 7 | Select several, copy and paste, align, measure | Everything is one item at a time. Duplicating a space leaves its loads behind (confirmed) and overlaps the original |
| 8 | Pipes drawn on the plan (refrigerant, condensate, gas, hot water) | Loops are lists only. The template's mini-split has no outdoor unit to place |
| 9 | Controls stage 3: controllers, interlocks, sequences | Already proposed |
| 10 | Cost column, revisions, sharing between people | Later |

## D. Remove or rework

**Done 2026-12-01.**

| Item | Why | Suggestion |
|---|---|---|
| **Thermonode** tab | Made for developers. *Request simulation* and *Check status* can only answer "unavailable", and *Validate model* repeats Check | Hide it until a solver exists; keep the code |
| **Harbor & Rye sample** | Opens with 25 issues, no loads and no ducts, and has no description | Finish it or remove it |
| "solver not connected", "IP display" | Jargon in the status bar. The first also contradicts the design loads the app calculates | Remove, or say "Planning estimates" |
| **Project summary JSON** | Can't be opened again and nobody reads it | Replace it with a project file |
| `hvac-equipment.json` and 25 unused functions and constants | Nothing uses them | Delete |
| "CO: Not entered", "Moisture", "CO₂" in every total | Noise for most users | Show only when set |

## E. Inconsistencies

**Done 2026-12-01**, except that ASHRAE names and source notes keep their m² and °C. Rules: [units.md](../agents/units.md).

| Area | Finding |
|---|---|
| Start page | "Restaurant projects" and "Engineering studio · Stage 1", while the tutorial builds an office. A blank project is a Restaurant by default |
| Logo | The HP letters are nearly invisible and off-centre: `.brand span` overrides `.mark` ([globals.css:208](../../src/app/globals.css#L208)) |
| What is calculated | `CLAUDE.md`, the README and the status bar say no loads are calculated. Climate shows hourly design loads from ASHRAE methods |
| Units | In feet mode: Daily range K, Wind m/s, Elevation m, Moisture kg/h, CO₂ L/s, and overlap m². In SI, product names keep in, ft and CFM, which is fine |
| Numbers | "58168 Btu/h" beside "3,750" in the Schedule; long decimals; default height 10 ft by size but 10.007 ft when drawn |
| System inspector | Lists "Titus TMS × 1 · 350 CFM" eleven times while those diffusers are set to 450, 275 and so on. It shows catalogue text instead of the design airflow |
| Names | spaces / rooms, Catalogue / catalog, construction / component / stackup, model number / tag / name as headings |
| Plurals | "1 spaces", "1 rooms", "1 systems" |
| Project names | Every new project is "Untitled project" |
| Template | Building construction "Not set", though its walls have constructions |
| Layout | The HVAC bar cuts "Details on all items" at 1440 px. Below about 1100 px the side panel sits above the canvas and leaves it a strip; unusable on a phone |
| Symbols | Sensor circles grow over the plan when zoomed out |
| Undo | Ctrl/Cmd+Z in a text field undoes the project instead of the typing; each letter of a project name is its own undo step |
| Accessibility | Ctrl+wheel browser zoom is blocked on every screen |

## F. Code health

- No automated tests, no lint and no CI. The broken-design checks in this review would make a good first test set.
- Very large files: PlanView 4,305 lines, Inspector 3,508, Studio 3,138.
- 151 changed or new paths are not committed.
- `npm audit`: 2 known weaknesses (1 high, 1 moderate) through Next.js.
- ~~The README describes the first version.~~ Rewritten 2026-12-01.

## Suggested order

1. **A1–A7** and project files. **Done 2026-11-30.**
2. **B1, B2, B3, B8, B9.** B2, B3 and B9 are a few lines each; B1 is the large one. **Done 2026-12-01.**
3. **B4–B7** as one piece: the ventilation table, capacity check and new rules. **Done 2026-12-01.**
4. **D and E** as a clean-up pass, with the tutorials. **Done 2026-12-01.**
5. Then plan printing and the plan underlay.
