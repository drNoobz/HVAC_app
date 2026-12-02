# Air through units, coils and the Air chart

Stage 2 of the solver ([../proposals/solver.md](../proposals/solver.md)). Built 2026-12-02. It takes the design loads of
stage 1 ([load-calculation.md](load-calculation.md)) and works out, for each unit and season, the air through it at
design and what its coils must do. A planning result: every assumption is listed with it.

## Where it is

| What | File |
|---|---|
| Moist air: saturation, humidity ratio from wet bulb or RH, enthalpy, specific volume, dew point, wet bulb, mixing, apparatus dew point, chart lines | `src/domain/psychrometrics.ts` (saturation and the standard atmosphere stay in `climate.ts`) |
| The air through one unit, per season | `unitAir()` in `src/domain/unitAir.ts` |
| On the unit and on each section, in the inspector | `UnitAirSummary`, `SectionAirResult` in `src/components/UnitAirFields.tsx` |
| The Air chart, on the canvas | `src/components/AirChart.tsx`; opened by `onAirChart` from the inspector, kept as `airChartId` in `Studio.tsx` |
| Check: a coil short of its load (over 105%), a reheat coil short of its reheat, and reheat a unit has no coil for | `unitAirIssues()` in `src/domain/checks.ts` |
| Schedule: **Air at design**, one row per unit and season | `airTable` in `src/domain/scheduleTables.ts` |
| Tests | `tests/psychrometrics.test.ts` (ASHRAE Fundamentals 2017 Ch. 1: Tables 1 and 3, Example 1, the heating coil and mixing examples), `tests/unitAir.test.ts` |

## How a season is worked out

1. **Spaces.** The rooms the unit supplies (`roomsServed`), counted as `capacity.ts` counts them: conditioned spaces, or
   cold rooms when it serves nothing else. A unit carries its share of their load: by supply airflow among the units
   of its system that recirculate and have that coil, else by count. Their temperature is the volume-weighted target.
2. **Design hour.** Cooling: the spaces' highest hour together, sensible and latent (`peakTogether`), else the outdoor
   peak at 3 pm. Heating: the heating design day.
3. **Outdoor air.** Typed on the outdoor-air damper, else the site: the dry bulb at that hour and month from the daily
   range, with the month's design wet bulb's moisture all day. Winter air is taken as saturated at the heating design
   temperature, since the site has no winter wet bulb.
4. **Return air.** Typed on the return damper, else the spaces at their target and the site's indoor RH. In winter, with
   no moisture gains counted, the spaces hold the outdoor air's moisture.
5. **Energy recovery**, when the unit has a core: 70% sensible, 60% latent, planning values, unless its leaving
   condition is typed.
6. **Mixed air.** Typed on the mixing box, else outdoor and return mixed by mass (enthalpy and moisture mix linearly).
   Airflows are read as standard air (1.2 kg/m³) at the site's pressure.
7. **Supply.** What meets the spaces' sensible and latent load at the unit's airflow. Without a supply airflow, the
   airflow for 55 °F supply (cold rooms: 10 °F below the room; heating-only units: 95 °F) is used, and heating moves
   the air cooling was worked out for.
8. **Coil.** Leaving condition typed on the coil, else the supply. A typed dry bulb alone leaves at 95% RH when it is
   below the entering dew point. When the line from entering to leaving air never meets saturation, a coil alone
   cannot make that air: it cools until the air is dry enough (95% RH) and the air is **reheated** to the supply. A
   **Reheat coil** section (`'reheat-coil'`, summer only) does that reheat: it warms the air off the coil to the supply
   the spaces need, or to the dry bulb typed on it, also after a typed coil leaving condition. Without one the reheat
   is still counted, and flagged in the result and in Check ("add a reheat coil, or move less air"). Units
   that only treat outdoor air cool it to 55 °F at 95% RH, or heat make-up air to 10 °F below the space (IMC 508.1.1),
   else to the space.
9. **Coil load.** Mass of dry air times the enthalpy difference; sensible from the humid specific heat; latent the rest.
   Compared with the capacity selected on the coil, else the catalogue's when the unit has one such coil.

**Fan heat** (stage 3): the supply fan's static pressure from `fanPressure` warms the air by its power, the motor in
the air. Draw-through (fan after the coil): the coil and reheat aim that much below the supply, and a `'fan'` point
follows reheat. Blow-through: the entering air is warmed and the `'fan'` point comes before the coil. Read the air
leaving the unit with `unitLeaving(season)`. See [ducts-and-fans.md](ducts-and-fans.md).

Left out, and said so in the UI (`UNIT_AIR_LEAVES_OUT`): heat gained or lost through duct walls, return plenum and
return fan heat, humidifiers and preheat coils, coil derating at the site, part load.

## Rules

- **Typed wins.** A condition typed on a section (`UnitSection.states`) is used as it is and marked "typed". The result
  never writes a field; **Apply** copies one in: supply airflow (rounded up to 50 CFM or 25 L/s), coil and reheat coil capacity (up to
  1,000 Btu/h or 0.5 kW; offered only when the load is above the selected capacity or none is set), and a coil's
  leaving DB and WB (to 0.1 degree).
- **Notes and warnings.** `SeasonAir.notes` are the assumptions a result rests on (under "How it is worked out");
  `warnings` are what the design should look at (shown as warning lines, and as the row's "To fix" in the Schedule).
- **The chart is drawn, not pictured.** Every line comes from `psychrometrics.ts`: saturation, RH every 10%, wet bulb
  every half x step. Points take the air colours (`SERVICE_COLOR` through `ink()`); the coil line is supply blue,
  mixing dashed, the supply into the space dotted. Points in one place (return air is the space's air) share a label.
  The moisture axis fits the points, so dry winter air spreads out. A hover tip and a **Points** table carry the
  numbers; clicking a point opens its section.
- The chart follows the selection to another unit while it is open, and closes with its × (the tutorial script closes
  it after its picture, so later pictures stay clear).

## Reheat coil

- `UnitSectionKind` `'reheat-coil'` (tag RHC), placed after the cooling coil. Media: `REHEAT_MEDIA` in `airUnits.ts`,
  `'hot-gas'` first (the unit's own compressor heat, drawn in refrigerant purple with lines to the condenser), then
  hot water, electric, gas and steam. Its design condition is for cooling only.
- `SeasonAir.reheat` names it when the unit has one; the `'supply'` point then carries its `sectionId`, so the
  section's **Worked out** shows the supply air, the reheat load and the share of its selected capacity used.
- It does not count as heating: `capacity.ts` and the heating season look only at `'heating-coil'`.

## What the template shows

The full-service template's RTU-1 moves 3,000 CFM (`RTU_SUPPLY_CFM`) for spaces that need about 1,500 CFM at 55 °F.
Its coil cools to about 53 °F to dry them, about 144,000 of 150,000 Btu/h, and a hot-gas reheat coil (45,000 Btu/h
selected) puts back about 37,000 Btu/h; the draw-through supply fan adds the last 1.3 °F or so. Check is clean. At the 3,750 CFM rating the coil came to about 159,000 Btu/h
and there was no reheat: see finding 14 in
[restaurant-template-ventilation-review.md](restaurant-template-ventilation-review.md). The small office's heat pump
needs no reheat (coil about 45,400 of 48,000 Btu/h, its fan's heat included).
