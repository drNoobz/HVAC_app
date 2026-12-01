# HVAC Project Planner

Planning workspace for the HVAC of small commercial buildings: draw the spaces, add what heats them, place units, ducts and controls on a
plan and in 3D, check the design, and take out schedules.

Every number is a planning assumption. The app works out hourly design loads (ASHRAE methods), ventilation rates and airflow sums. It does
not size coils, units or ducts.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3100.

Projects, saved templates and the Library stay in this browser. There is no account and no server. **Export → Project file** and
**Back up all** keep copies.

## Phases

Spaces, Fixtures (optional), Loads, Systems, Controls, Check. The **Schedule** tab has the tables; the **Library** holds your own equipment,
materials and stackups. **Help** (top right) has the guides, also in [docs/tutorials](docs/tutorials/README.md).

## For developers

Start with [CLAUDE.md](CLAUDE.md): the rules, where things are, and the guides in `docs/agents`.

`src/thermonode`, `src/app/api/thermonode` and `BoundaryPanel.tsx` are kept for a later solver. Nothing in the app shows them.
