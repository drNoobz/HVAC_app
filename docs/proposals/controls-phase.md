# Proposal: a Controls phase

Status: proposed (the user, 2026-11-30: "we will need a new phase for Controls, after equipment"). **Stages 1 and 2 are built;** stage 3 is proposed.

## What there was before

| Thing | Where it is now | Data |
|---|---|---|
| Room sensors (temperature, humidity, CO₂, pressure) | Added one by one in a unit's inspector | `project.controlPoints`, `location.kind: 'room'` |
| Duct and unit sensors (also static pressure, airflow station) | Same, per section of the unit | `location.kind: 'station'` |
| Damper actuators, fan start and status | Worked out from the unit's sections | `pointsList()` |
| Valves | On a coil, in the unit's inspector | `UnitSection.valves` |
| Points list (AI, AO, DI, DO) | Bottom of a system's inspector | `pointsList()` |
| List of sensors | Bottom of Systems → Project, only once there is one | – |

Nothing can be dragged in, sensors are only reachable through a unit, and the points list is hidden in an inspector.

## The phase

**Spaces · (Fixtures) · Loads · Systems · Controls · Check.** Always there, like Systems: an optional phase only makes
sense for things a project can do without.

- **Catalogue:** Room sensors (thermostat, humidity, CO₂, pressure), Duct sensors (temperature, humidity, static pressure,
  airflow station, smoke), Valves, Actuators, Drives and starters, Controllers and panels, Interlocks (hood to make-up air,
  hood to appliances). Each with a picture, and shown in the inspector on a click.
- **Drops:** a room sensor on a space (it picks the unit that serves it); a duct sensor on a duct or a unit section; a valve
  on a piped coil; a controller on a unit or a wall.
- **Project tab:** by system, then its points by unit and by space, each with its tag and AI/AO/DI/DO; a total per kind.
- **Inspector:** the point's tag, what it reads or drives, what it belongs to, and a short sequence note per system.
- **Plan and 3D:** the instrument bubbles there are now, plus dashed control lines from a point to what it serves. Ducts
  and units fade to a background as loads do in Systems.
- **Check:** a unit with no thermostat or sensor, demand-controlled ventilation with no CO₂ sensor, a piped coil with no
  valve, a Type I hood with no interlock to its make-up air, two points with one tag.
- **Schedule:** the points list as a table, printed and downloaded with the others.

It stays a plan of what is there: no sequences are run and nothing is sized, as elsewhere until there is a solver.

## Stages

1. The phase, its icon, trees and points list, with what exists today moved in (sensors, valves, actuators). Selecting a
   point goes to Controls. The **Controls** layer and the unit's own sensor lists stay.
2. Drag and drop from the Catalogue, control lines, Check rules, Schedule.
3. Controllers, drives, interlocks and sequence notes; templates with their controls; users' own controls from the Library.

## As built (stages 1 and 2)

- **Items** are in `controlCatalog.ts`. An item says where it goes (`place`: room, duct or coil) and what it reads or is
  (`sensor`, `valve`); everything else follows from those, never from its id. Actuators, fan start and status still come
  from the unit's sections (`pointsList()`), so they are not in the Catalogue.
- **Placed sensors** are `ControlPoint`s; `controlId` says what one was placed as (older ones have none). Room sensors have
  a place (`xM`, `yM`) and turn to the wall beside it. Duct sensors keep their system, its air and a place, and sit on the
  nearest run of that air (`ductPointAt()`), so they follow a duct that is edited, and Check says so when it is gone. A
  duct sensor dropped on a unit goes after the section that suits it. Valves stay on their coil (`UnitSection.valves`).
- **The unit of a room sensor** is the one that sends the most diffusers to the space (`unitServing()`); the inspector
  changes it. Tags take the next free number (`nextControlTag()`), across sensors and valves.
- **Selecting** a sensor goes to Controls. A valve's row opens its coil, so its unit stays the thing selected.
- **Not shown in 3D:** sensors inside units and valves, which have no place of their own there.
- **Moved:** the list of controls at the bottom of Systems → Project is now the Project tab of Controls. The unit's own
  sensor lists and the points table in a system's inspector stayed.
- **Left for stage 3:** controllers and panels, drives, interlocks, sequence notes, templates with more of their controls,
  demand-ventilation and hood-interlock checks, and users' own controls from the Library (they can't be imported yet).
