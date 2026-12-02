# Ducts and fans (stage 3 of the solver)

How the app works out what the air does in each duct, the size equal friction gives, the worst path of every unit and
fan, the static pressure a fan works against, and the heat the fan puts into the air. Stage 3 of
[docs/proposals/solver.md](../proposals/solver.md). Every coefficient and loss is a planning value, and the UI says so.

## Where it is

| What | File |
|---|---|
| Friction, velocity pressure, circular equivalents, the smallest size that holds a rate | `src/domain/ductFriction.ts` |
| Runs, paths, fittings, terminals, unit sections, fan pressure, power and heat | `src/domain/ductDesign.ts` |
| The duct network as a graph (shared with flow sums) | `ductGraph`, `terminalSide` in `src/domain/ducts.ts` |
| Fan heat in the air through a unit | `src/domain/unitAir.ts` (the fan block before "The supply the spaces need") |
| A duct's **Worked out**; a unit's or fan's **Fan and ducts** | `src/components/DuctResults.tsx` |
| Worst paths on the plan | `pathRunIds` in `Studio.tsx`, the band under the runs in `DuctLayer` (`PlanView.tsx`) |
| Units: `formatPressure`, `formatFriction`, `formatSpeed` | `src/domain/units.ts` |
| Tests | `tests/ductFriction.test.ts` (ASHRAE Ch. 21 Example 6, Eq. 9, Eq. 25), `tests/ductDesign.test.ts` |

## How it is worked out

1. **Air in a run.** The flow from `ductFlows`, through the run's section, in standard air (0.075 lb/ft³, 1.204 kg/m³;
   ν 1.51e-5 m²/s). Velocity pressure ρV²/2. Friction by Darcy with Colebrook solved by iteration, 64/Re below
   Re 2300. Hydraulic diameter 4A/P for rectangles. Roughness from the duct product's `roughnessFt`, else 0.0003 ft.
   Checked against ASHRAE Fundamentals Ch. 21 Example 6 (10 in., 1000 cfm: 1833 fpm, 0.029 in. spiral, 0.043 in. flex).
2. **Length.** Plan length plus the rises at both ends (`endRise`).
3. **Fittings.** Bends are plan corners over 20° plus end rises over 0.05 m: C 0.25 round, 0.35 rectangular. At a
   junction the run carrying the most air on goes straight (C 0.1), the others branch (C 0.6). Times the run's
   velocity pressure.
4. **Terminals.** Diffuser 0.1 in., return or exhaust grille 0.06, outdoor intake or discharge 0.12, kitchen hood 0.5.
5. **Worst path.** From each unit or fan port the network is walked; each run adds friction, fittings and its
   terminal; the terminal reached with the most loss is the worst path (`PortPath`). Open ends mark it `partial`.
6. **Fan pressure.** A unit's supply fan: the supply worst path plus the worse inlet (outdoor, or return too when the
   unit recirculates: a mixing box, or a return damper without heat recovery), plus its sections (filter 0.5, cooling
   coil 0.5, heating 0.2, reheat 0.2, heat recovery 0.6, mixing box 0.1, humidifier 0.1 in.). A plain fan: the sum of
   its ports' worst paths.
7. **Power and heat.** Power = flow × total pressure / 0.55 (fan, motor and drive, motor in the air). Fan heat
   ΔT = total pressure / (ρ · cp · 0.55).
8. **Equal friction.** 0.08 in./100 ft (0.66 Pa/m), at most 1,500 fpm in mains and 900 fpm on the last run to a room
   terminal. The smallest size of the product's list that holds both, else round steps: 1 in. round and 2 in.
   rectangular (keeping its height) in IP, 25 and 50 mm in SI. Grease duct is not sized this way (NFPA 96 velocity).

## Fan heat in the air (stage 2)

`unitAir` asks `fanPressure` for the unit's supply fan.

- **Draw-through** (the fan after the cooling coil): the coil and reheat aim the fan's rise below the supply the spaces
  need, and a `'fan'` point follows reheat.
- **Blow-through**: the entering air is warmed by the rise, and the `'fan'` point comes before the coil.
- `unitLeaving(season)` is the air leaving the unit: the last point that is not room, return or outdoor. The Schedule,
  the inspector and the Air chart's SA label use it, so add new points before reading `points` at the end.

## Rules

- **Nothing is written until Apply.** A duct's Apply sets its width and height; **Apply sizes** on a unit or fan sets
  every run of its networks whose size would change and that holds the rate. Applying is stable: a second pass
  changes nothing (tested).
- **Results go where the thing is**: on the duct, and on the unit or fan. **Show worst paths** marks the runs of the
  selected item's worst paths on the plan with a wide band in the selection colour, under the ducts, not clickable.
- `ductDesign(project)` is cached per project object (a WeakMap); call it freely in render.
- Left out, and said so (`DUCT_DESIGN_LEAVES_OUT`): fittings from fitting tables, selected terminal and section
  losses, system effect, leakage, duct heat gain, and altitude or temperature corrections.

## What the template shows

The full-service template's RTU-1: supply path about 0.24 in., return path about 0.13 in., sections 1.5 in., about
1.9 in. in all, about 1.6 hp, warming the air about 1.3 °F. The MAU is about 0.9 in., the exhaust fans about 0.55 to
0.65 in. Planning values; the template's notes say so.
