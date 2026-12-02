# The solver

Agreed with the user on 2026-12-01. The app works out loads, then air and coils, then ducts, step by step, each tested
against published worked examples before it is trusted. Promised throughout:

- The user's numbers are never overwritten. Results show beside them, with an **Apply** button where a result can
  fill a field.
- Results go where the thing is: a space's load on the space, a coil's on the coil, a duct's on the duct.
- Every result shows its working and what it leaves out.
- No ASHRAE table is copied: formulas and our own calculation, with a few published numbers in the tests.

| Stage | What | State |
|---|---|---|
| 1 | **Better loads**: radiant time series, hours of use, temperature per space, inside walls, window shades, several cooling months, heat stored by every construction, imported ones too | **Built** (2026-12-02). How: [docs/agents/load-calculation.md](../agents/load-calculation.md) |
| 2 | **Air and coils** and an **Air chart**: outdoor, return and mixed air, supply from the loads, coil entering and leaving states, sensible heat ratio, apparatus dew point, reheat, coil load against its capacity; a psychrometric chart drawn by the app on the canvas, opened from a unit. The psychrometric formulas are the ASHRAE ones that ThermoNode's `psychroMath.ts` also uses, built on the app's own saturation | **Built** (2026-12-02). How: [docs/agents/air-and-coils.md](../agents/air-and-coils.md) |
| 3 | **Ducts**: equal friction sizing, fittings, the worst path, fan static pressure; then fan heat in the air of stage 2 | **Built** (2026-12-02). How: [docs/agents/ducts-and-fans.md](../agents/ducts-and-fans.md) |
| 4 | ThermoNode for a fan curve and water loops | Later |
| 5 | EnergyPlus export for annual energy | Later |
