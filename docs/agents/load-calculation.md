# Load calculation

What each space needs to be kept heated and cooled, hour by hour on a design day: stage 1 of the solver
([docs/proposals/solver.md](../proposals/solver.md)). Every number is a planning estimate; the UI says so.

## Where it is

| What | File |
|---|---|
| Hourly loads of each space, the building's peak, outdoor air | `src/domain/designLoads.ts` (`designLoads`, `peakTogether`, `ventilationLoad`) |
| Outside surfaces, walls between spaces, U-values and layers | `src/domain/envelope.ts` (`exteriorSurfaces`, `insideSurfaces`, `rating`, `heatLayer`) |
| Heat held by the building: conduction and radiant series | `src/domain/heatStorage.ts` |
| Hours of use, what stays on outside them | `src/domain/spaceHours.ts` |
| Heated and cooled, cold room, or neither; its temperatures | `src/domain/indoor.ts` |
| Sun, design day, months, weather files | `src/domain/climate.ts` |
| Units against the loads of the spaces they serve | `src/domain/capacity.ts` |
| A space's Conditions and Design load blocks, hours fields | `src/components/RoomConditions.tsx` |
| Climate panel (building total, other months, method) | `src/components/SiteClimateFields.tsx` |
| Schedule → Design loads | `designTable` in `src/domain/scheduleTables.ts` |
| Tests | `tests/heatStorage.test.ts`, `tests/designLoads.test.ts`, `tests/loadInputs.test.ts`; run `npm test` |

## Method

ASHRAE Fundamentals Ch. 18, the radiant time series method:

1. **Heat gains each hour.** Walls and roofs by sol-air temperature; glass by U × ΔT and SHGC × incident sun (less at
   a slant: 1 − 0.15 (1/cos θ − 1); diffuse × 0.87; times the share an inside shade lets in); air leakage; people,
   lights and equipment by the hours of use (`shareOn`).
2. **Through walls and roofs**: the conduction series of the construction delays the heat.
3. **Radiant part** of each gain (`RADIANT` in `designLoads.ts`; appliances use the catalogue's radiant share) goes
   through the space's radiant series: sun mostly onto floor and furniture, the rest over every surface. The
   convective part is load at once.
4. **Inside walls** carry U × A × ΔT where the two spaces are at different temperatures. A space that is not heated
   or cooled settles where its gains balance its losses (`settle`, iterated); its neighbours count that.
5. **Months**: the cooling month plus any month in `site.months` with a dry bulb. Each space takes its highest
   sensible hour of any month; the building and each unit take their own highest hour together (`peakTogether`).
6. **Heating** is steady at the heating dry bulb, with no credit for sun, people or equipment.

The series are **worked out from the layers** by finite differences (5-minute steps, a few slices per layer), never
copied from ASHRAE's tables, so imported constructions work the same as built-in ones. Layers without a density or
specific heat are estimated from their conductivity (`heatLayer`). Series are kept in a small cache by what they are
made of; the report is kept per project object. The template's twelve spaces take about 15 ms the first time.

## Rules

- **The user's numbers are never overwritten.** Results show beside fields; empty fields use the usual value and say
  which in the placeholder ("Automatic (…)", "Usual (8 am to 6 pm)").
- **Results go where the thing is**: a space's load is in its inspector; the building total is under Climate.
- **Every result says what it leaves out** (`missing` per space, `siteGaps` for the site). Keep that wording.
- **Library data, not ids**: behaviour comes from a material's fields (density, specific heat, conductivity), a
  load's category and radiant share, a space's use flags. Never from a built-in id.
- **No ASHRAE table is copied.** The tests repeat a few published numbers only to check ours.
- Cold rooms are refrigeration: they are left out of the building's total and of units that serve other spaces.

## Tests and how close they are

`npm test` compiles `tests/*.test.ts` with TypeScript and runs them with `node --test` (Node 18 has no type
stripping). What they check against ASHRAE's Principles of HVAC RTS supplement:

- Conduction series: spandrel wall (ours 20 53 20 5 against 18 58 20 4) and 12 in concrete (1 2 4 6 8 8 8 7 against
  1 2 4 7 8 8 8 8): within a few points.
- Radiant series of light, medium and heavy zones, carpet and bare: medium within a few points. **Heavy zones give heat
  back sooner** than ASHRAE's (about 10 points more in the first hour), which puts the peak a little higher: on the
  safe side. The light bare-floor zone takes sun back about 9 points later in the first hour.
- Atlanta worked example: sun position, beam and incident sun on a wall; the spandrel wall's load at 3 and 5 pm; the
  office lighting load through the day.
- Sums by hand: air leakage, hours of use, temperatures per space, inside walls, months, shades, project files.

## Not yet

Coils, fans, ducts and psychrometrics are stage 2 onwards. Also left out on purpose, and listed under Climate →
Method: daylight saving time, shade from trees and other buildings, floors between storeys, night setback (spaces are
held at temperature day and night), diversity of internal loads, and wind and stack effect on leakage.
