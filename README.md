# HVAC Project Planner

Planning workspace for the HVAC of small commercial buildings: draw the spaces, add what heats them, place units, ducts and controls on a
plan and in 3D, check the design, and take out schedules.

Every number is a planning assumption. The app works out hourly design loads of each space (ASHRAE's radiant time series method), ventilation
rates and airflow sums, the air through each unit and what its coils must do, and duct friction, equal-friction sizes and the static
pressure of each fan. Results show beside your numbers, with Apply; fan curves and water loops come later.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3100.

To use the planner rather than change its code, `npm run app` is 5–10 times quicker: a production build on the same port, so your
projects are all there. Stop `npm run dev` first (Ctrl+C). It builds into `.next-app`, apart from the dev server's `.next`: two or
three minutes the first time and after a change to the code, seconds otherwise (`npm run app -- --rebuild` always builds).

On a Mac, double-click **start-planner-production.command** for the production build, or **start-planner.command** for the dev
server. Each stops whatever is on port 3100, starts, and opens the browser when it is ready.

`npm test` checks the calculations against published worked examples; `npm run typecheck` checks the types.

Projects, saved templates and the Library stay in this browser. There is no account and no server. **Export → Project file** and
**Back up all** keep copies.

## Phases

Spaces, Fixtures (optional), Loads, Systems, Controls, Check. The **Schedule** tab has the tables; the **Library** holds your own equipment,
materials and stackups. **Help** (top right) has the guides, also in [docs/tutorials](docs/tutorials/README.md).

## For developers

Start with [CLAUDE.md](CLAUDE.md): the rules, where things are, and the guides in `docs/agents`.

`src/thermonode`, `src/app/api/thermonode` and `BoundaryPanel.tsx` are kept for a later solver. Nothing in the app shows them.
