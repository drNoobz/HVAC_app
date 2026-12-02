# Full-service restaurant template — ventilation review

- **Reviewed:** 2026-11-25, against the template built by `createFullServiceProject()` in
  `src/domain/templates.ts` (system packages in `src/domain/systemPackages.ts`).
- **Fixes applied:** 2026-11-26; then a regulations-first pass the same day (code basis, demand-controlled
  ventilation, Type II dish hood, small office ERV, best-guess capacities); supply and return layout on 2026-11-28 (finding 10); RTU airflow and hot-gas reheat on 2026-12-02 (finding 14). The template-specific packages live in `templates.ts`: `DINING_BAR_RTU`,
  `KITCHEN_LINE`, `RESTROOMS`, `DISH_EXHAUST`, `OFFICE_VENTILATION`, `OFFICE_SPLIT`.
- **Method and rate tables:** [ventilation-review-guide.md](ventilation-review-guide.md).

**Code basis** (stated in the template details as `CODE_BASIS`, generic and unamended):
- ventilation: IMC 2021 §403 and ASHRAE 62.1-2022
- kitchen exhaust and make-up air: IMC 2021 §506–508, NFPA 96-2021 and UL 710
- occupant load: IBC 2021 Table 1004.5
- energy: IECC 2021 §C403

See [regulations-first-templates.md](regulations-first-templates.md).

Rates come from ASHRAE 62.1 Tables 6-1 and 6-4, which the IMC (Table 403.3.1.1) follows closely. The template's
planning climate is Chicago, which enforces its own mechanical code (based on the IMC, with local amendments). Every
number here is a **planning check**, not a code-compliance sign-off. Confirm the adopted code edition and the real
seat count before design use.

## Summary (template as it stands now)

| Space | Area | People | Outdoor air needed | What serves it | Status |
|---|---|---|---|---|---|
| Dining | 1,033 ft² | 70 code (`DINING_SEATS`), 44 seats drawn | 711 CFM | RTU, 6 × 360 CFM supply on a 3 × 2 grid, 2 × 690 CFM return between them | ✅ (returns were all at the west wall) |
| Bar | 237 ft² | 16 code (`BAR_SEATS`), 8 stools drawn | 163 CFM | RTU, 2 × 220 CFM supply, 1 × 420 CFM return | ✅ (returned through its doorway) |
| Waiting and host | 193 ft² | 13 code (`WAITING_GUESTS` 12 + host), 6 guests drawn | 77 CFM | RTU, 1 × 240 CFM; air moves on to the dining room through its opening | ✅ (added 2026-11-29) |
| Vestibule | 83 ft² | — | — (not occupied, not conditioned) | Air spilling from the waiting area when the inner door opens | ✅ by design |
| Corridor | 318 ft² | — | 19 CFM | RTU, 1 × 100 CFM | ✅ |
| Storage | 145 ft² | — | 17 CFM | RTU, 1 × 60 CFM, branched on from the bar; returns through its door to the bar return | ✅ (was ❌: nothing served it) |
| Kitchen | 667 ft² | 4 | 110 CFM OA; 467 CFM exhaust | MAU 2 × 775 CFM (100% outdoor air); 10 ft hood at 2,000 CFM | ✅ (hood was 8 ft) |
| Prep | 220 ft² | 2 | 41 CFM | MAU, 1 × 150 CFM | ✅ (was transfer air only) |
| Dish | 207 ft² | 2 | 40 CFM OA; 145 CFM exhaust | Type II hood over the dishwasher, 400 CFM; air arrives from prep | ✅ (was a ceiling grille) |
| Restroom A / B | 71 ft² each | — | 70 CFM exhaust per WC (continuous) | 150 CFM fan each, to a roof hood; 150 CFM transfer grille in each door | ✅ (had no transfer path) |
| Office | 193 ft² | 2 | 22 CFM | Small ERV, 100 CFM class (placeholder) | ✅ (was 800 CFM) |

## Air balance

| | Original template | Now |
|---|---|---|
| Outdoor air in | RTU 750 + MAU 1,600 + ERV 800 = 3,150 | RTU 1,200 + MAU 1,700 + ERV 100 = 3,000 |
| Exhaust out | hood 1,600 + dish 400 + restrooms 300 + ERV 800 = 3,100 | hood 2,000 + dish 400 + restrooms 300 + ERV 100 = 2,800 |
| Net | +50 | +200 (about 7% of outdoor air); it leaves through the RTU's barometric relief |

How the air moves now:
- The RTU zone (dining, bar, waiting, corridor, storage) supplies 3,000 CFM and returns 1,800, so it is 1,200 CFM positive.
- That air moves on into the kitchen zone and the restrooms:
  - **Kitchen zone** (kitchen, prep, dish): MAU 1,700 in, hood 2,000 plus dish 400 out. It is 700 CFM negative,
    so it draws from the dining room and corridor.
  - **Restrooms:** 300 CFM negative, drawing from the corridor.
- The remaining 200 CFM is relieved at the RTU.
- Air classes are right: return comes only from the dining room and the bar (both class 1). Kitchen, dish and
  restroom air is exhausted.

The Check phase on a fresh template shows only the planning balance note (2026-11-26).

## Findings and what was done

### 1. Dining and bar outdoor air depended on a low seat count — fixed

The template had 36 diners in 1,033 ft², which is 29 ft² per person. It now has 70 at 15 ft² per seat (the IBC
occupant load for unconcentrated tables). The bar went from 8 to 16. Both counts are constants, `DINING_SEATS` and
`BAR_SEATS`. Since 2026-11-29 they set the ventilation only; the people loads follow the tables (finding 13).

RTU multiple-zone check at the new counts:
- Assumptions: zone air distribution effectiveness Ez = 0.8 (warm ceiling supply), occupant diversity D = 1.
- Zones: dining, bar, waiting, corridor, storage.

| Zone | Vbz | Voz | Vpz (supply) | Zpz |
|---|---|---|---|---|
| Dining | 711 | 889 | 2,160 | 0.41 |
| Bar | 163 | 203 | 440 | 0.46 |
| Waiting and host | 77 | 96 | 240 | 0.40 |
| Corridor | 19 | 24 | 100 | 0.24 |
| Storage | 17 | 22 | 60 | 0.37 |

Supply as of 2026-12-02 (3,000 CFM, finding 14); at 3,750 CFM the bar's Zpz was 0.37 and Ev 0.89.
- **Uncorrected outdoor air:** Vou = 7.5 × 86 + 265 + 77 = 987 CFM, which gives Xs = 0.33.
- **Appendix A:** Ev = 1 + 0.33 − 0.46 = 0.87, so Vot ≈ 1,134 CFM.
- **Simplified method:** Ev = 0.75, so Vot = 1,316 CFM.
- **RTU minimum outdoor air is set to 1,200 CFM** (`RTU_MIN_OA_CFM`), so return = 3,000 − 1,200 = 1,800. That
  covers Appendix A; the simplified method would ask for about 116 CFM more.
- **If the seat count changes,** recompute and reset the constant. The bar has the highest Zpz, so it sets Ev:
  give the bar more supply before raising outdoor air.

### 2. The 8 ft hood was too short for the cooking line — fixed

- **The line:** range, fryer and griddle run from 2.24 m to 4.90 m, which is 8.7 ft. A canopy needs at least 6 in
  of overhang at each open side.
- **The hood:** added `hood-wall-10` to the catalogue (CaptiveAire ND-2, same listing as the 8 ft). At
  200 CFM/ft for the 600 °F band it exhausts 2,000 CFM, and the roof fan is set to match.
- **Measured in the app:** the hood spans 2.08–5.12 m, giving 6.3 in overhang at the left end and 8.7 in at the
  right.
- **Appliances:** moved to y = 15.55 m, against the back wall. Their fronts are now 14.6 in inside the hood's
  front edge; before, they stuck out about 1 in.
- **Grease duct:** 16 in at 2,000 CFM is about 1,430 fpm, above the 500 fpm NFPA 96 floor.
- **Make-up air:** the MAU is set to 1,700 CFM (85% of the hood). The rest transfers from the dining room, which
  keeps the kitchen negative to it.

### 3. Prep had no supply of its own — fixed

The MAU trunk now tees in prep to a 150 CFM diffuser. The two kitchen diffusers dropped to 775 CFM each.

### 4. Dish exhaust was a ceiling grille over a high-temperature dishwasher — fixed

The IMC wants a Type II (condensate) hood over steam-producing dishwashers, or a listed direct vent. The template
now has one:
- a Type II hood (`hood-type2-4`, a labelled planning placeholder) directly over the door-type dishwasher
- then the inline fan, then the roof relief hood (`DISH_EXHAUST`)

400 CFM is a planning value. Replace it with the dishwasher and hood data, and swap in a real product once one is
in the catalogue.

### 5. Restrooms had no transfer path — fixed

Each restroom exhausts 150 CFM (70 CFM per WC is required). A 1 in undercut passes only about 30–50 CFM quietly.
- **The element:** the catalogue now has `grille-transfer-door`, a labelled planning placeholder: an 18 × 12 in
  sight-proof door grille, about 0.7 ft² free area, 150 CFM at about 210 fpm. The plan draws it as a slotted
  bar with an arrow showing which way the air passes (the item's local +y).
- **The template:** `RESTROOMS` puts one in each restroom door (yaw 180: corridor → restroom).
- **The roof hoods:** moved beside the fans, so the doors stay clear.
- **The check:** Check now warns when a room with a restroom exhaust fan has less than 80% of that airflow in
  supply diffusers plus transfer grilles.

### 6. Storage had no ventilation — fixed

An 80 CFM diffuser now branches off the bar supply (node `s5`), and its air returns through the door to the bar
return grille.
If the room will ever hold chemicals, it needs exhaust at 1.5 CFM/ft² instead.

### 7. Office ERV oversized — fixed with a placeholder

The ERV is now a 100 CFM-class unit (`erv-small-100`, a labelled planning placeholder), with its diffuser and
return grille at 100 CFM on 6 in ducts. The office needs about 22 CFM; ERVs of 50–150 CFM are the smallest common
size.
- **Next step:** select a real unit. Many at this size are indoor units with ducted wall caps rather than hoods on
  the casing, so the package may need outdoor-air and exhaust ducts.

### 8. Energy code: demand-controlled ventilation — added

The dining room is over 500 ft² with more than 25 people per 1,000 ft², and it is served by an economizer unit.
IECC §C403.7.1 therefore requires demand-controlled ventilation. The RTU package now has a room CO₂ sensor,
CO2-2. The office is under 500 ft², so its CO2-1 is optional.

### 9. Best-guess capacities (no solver yet)

| Equipment | Estimate | Selected |
|---|---|---|
| RTU cooling | People 99 × 615 Btu/h ≈ 61,000; outdoor air 4.5 × 1,200 × 9.9 Btu/lb ≈ 53,000 (Chicago design day, room at 75 °F / 50%); lights ≈ 6,000; envelope and sun ≈ 24,000 (guess). About 144,000 Btu/h ≈ 12 tons. | 12.5 tons ✅ (little margin left). The Air at design result puts the coil at about 144,000 Btu/h at 3,000 CFM (finding 14) |
| MAU burner | 1.08 × 1,700 CFM × (65 − (−4) °F) ≈ 127,000 Btu/h | About 130 MBH output (was 400 MBH) |
| Office split | 193 ft² office, 2 people, one window | 1 ton ✅ (rule of thumb) |

The solver will replace these numbers. The arithmetic is in the system notes, so it is clear what to replace.

### 10. Supply and return were at opposite ends of the dining room — fixed (2026-11-28)

The user noticed that the return air sat far to the left and some supply far to the right. All three dining
return grilles were in the west fifth of the room (x 0.8–2.3 m of 12 m) and all six diffusers in the east half
(x 6.9–11.3 m), so the west third had returns and no supply, and supply air crossed about 9–10 m of the room to
reach a return. The bar had no return: its air crossed the dining room through the doorway (about 11 m), and
storage air went through the bar first (about 17 m).

With ceiling diffusers mixing the room, a return's exact spot matters less than the supply covering the room;
but each room should have supply over all of it and a return of its own nearby. Now (`DINING_BAR_RTU`):
- The RTU sits over the middle of the dining room (drop at 6, 4 m), turned 90° so its return end faces south and
  its supply end north.
- Dining: 6 × 500 CFM (450 since finding 11) on a 3 × 2 grid (columns 4 m apart, rows 4.8 m apart, 1.6–2 m from the walls). Supply runs
  along the north side; one feed drops down x = 3 m, between the west diffusers and the west return, and runs east
  along y = 1 m under the south diffusers to the bar and storage. No duct passes over a diffuser and no supply
  crosses a return (rerouted 2026-11-28: the old west and east drops ran over the south diffusers, and the east
  drop crossed the bar return).
- Dining returns: 2 × 1,050 CFM on the centre line, each among four diffusers, about 3 m (10 ft) from them.
- Bar: its own 450 CFM return. It takes 550 supply plus 80 from storage, so about 180 CFM spills to the dining
  room and the bar stays slightly positive.
- Totals are unchanged (return 2,550, outdoor air 1,200), so the air balance and pressure map above still hold.
  Diffuser throw against spacing is a planning check: confirm it with the diffuser data.

### 11. No entrance, no second exit — added (2026-11-29)

The user asked where the entrance was. The template had no door to the outside at all.

| Requirement | Source | Design response |
|---|---|---|
| A public entrance with a place to wait and be seated | User; about 15 ft² per waiting guest (IBC Table 1004.5, unconcentrated) | `Waiting and host`, 193 ft², 12 guests and the host, open to the dining room (1.5 m) and the bar (1.2 m). POS at the host stand |
| Vestibule at a building entrance in climate zone 5A | IECC 2021 §C402, with an exception for spaces under 3,000 ft² | Provided. Inner and outer doors turn a corner about 2.5 m apart (7 ft is the usual least). Not heated or cooled, so no vestibule heating controls apply |
| Doors swing the way people leave at 50 or more occupants | IBC Chapter 10 | Vestibule doors and the corridor exit swing out; leaves 1.1 m (under the 48 in limit) |
| Two exits over 49 occupants, at least half the area's diagonal apart (a third if sprinklered) | IBC Chapter 10 | Second door at the corridor's west end, about 19.7 m from the street door; half the building's diagonal is about 13.7 m |
| Outdoor air 5 CFM a person + 0.06 CFM/ft² | IMC Table 403.3.1.1, main entry lobby; ASHRAE 62.1 | 77 CFM needed; 240 CFM supply from the RTU (300 until finding 14) |

The RTU stays at its 3,750 CFM rating: dining gave up 300 CFM (6 × 450), so return (2,550), outdoor air (1,200) and the
air balance are unchanged. Cooling is now about 12 of 12.5 tons; the solver should look at this unit first.
Not checked: exit widths, travel distances, the route through the corridor, door hardware, accessible clearances, and
whether the city wants a heated vestibule or an air curtain.

Check no longer says a plain opening "has no construction": it is a hole.

### 12. Nothing around the building — added (2026-11-29)

The user asked for the site in a template. `fullServiceOutdoor()` in `templates.ts` draws it; every size is a planning
assumption, and code text was not re-read, so confirm sections against the adopted editions.

| Requirement | Source | Design response |
|---|---|---|
| Both exits lead to a public way | IBC 2021 §1028 | Entrance walk 2.4 m and exit walk 1.8 m wide, each straight to the sidewalk |
| Accessible route from the sidewalk and the parking to the entrance | IBC Chapter 11; ADA Standards §206 | Entrance walk, and a 1.8 m walk from the access aisle to it. Levels are not modelled |
| 1 to 25 stalls: one accessible, van size | ADA Standards §208, §502 | 14 stalls: 1 van-accessible, 2.57 m (8 ft 5 in) with an aisle as wide beside it, nearest the entrance |
| Fire access within 150 ft (45.7 m) of every outside wall, 20 ft (6.1 m) wide, dead ends no longer than 150 ft | IFC 2021 §503 | Driveway 7.3 m wide and 31 m long; the farthest wall is about 29 m away |
| Intakes 10 ft (3 m) from streets and parking | IMC 2021 §401.4 | The closest is the office ERV, about 4.1 m from the nearest stall; RTU and MAU are over 7 m away |
| Intakes 15 ft (4.6 m) from refuse | ASHRAE 62.1 Table 5-1 | Refuse enclosure at the back of the driveway, about 17 m from the ERV |

Not checked: the number of stalls (zoning), levels and drainage, sight lines at the driveway, the refuse truck's turn,
landscape rules, and deliveries, which come in by the corridor's west door.

### 13. Every table jammed in, and rooms without furniture — fixed (2026-11-29)

The user found the dining room packed, the bar like another dining room, the waiting area like a cinema, the kitchen
and prep oddly empty, the restrooms without toilets, and two doors in the same place between kitchen and prep.

| Point | Source | Design response |
|---|---|---|
| Ventilation at the code occupancy, fewer only if approved | IMC 2021 §403.3.1.1 | Unchanged: 70, 16 and 13 people set the outdoor air. The plan seats 44, 8 and 6 (`DINING_LAYOUT`, `BAR_LAYOUT`, `WAITING_SEATS`). CO₂-2 turns the outdoor air down when the room is not full |
| People loads | What the plan seats | 73 people in the building, 63 of them in the RTU zone. Internal sensible 58,168 Btu/h |
| Ways between tables | ADA Standards §403 (36 in, 915 mm) | One load per table, booth, bar and bench, with service aisles and the doors kept clear |
| Restrooms | ADA Standards §603 and §604 (turning space, toilet clearance) | One toilet and one sink each; doors 0.9 m. Grab bars are not drawn |
| Sinks | FDA Food Code 5-203.11, 5-203.13 | Hand sinks by the kitchen, prep and dish work, a mop sink |
| Kitchen, prep, dish | Work flow | Cook line under the hood, chef's counter with pass shelf, work tables and prep sink, dish tables on both sides of the dishwasher. The dishwasher moved to the back wall, and its Type II hood, fan and roof hood with it (`DISH_EXHAUST`) |
| Kitchen–prep door | — | One door |
| Lighting | Lighting power by space use | Every space but the corridor and the vestibule |

Fixtures have no heat gain and do not count as loads. Positions, sizes and seat counts are planning assumptions, and code
text was not re-read, so confirm sections against the adopted editions. Not checked: number of restroom fixtures
(IPC §403), grease interceptor, floor drains, bar sink and health department plan review.

### 14. The RTU coil was over its capacity at 3,750 CFM — fixed with hot-gas reheat (2026-12-02)

The Air at design result ([air-and-coils.md](air-and-coils.md)) worked the RTU out from the design loads. The spaces
need only about 1,500 CFM at 55 °F. At the unit's 3,750 CFM rating the coil had to cool to about 53 °F to dry them,
about 159,000 Btu/h of its 150,000, and the air then needed some 55,600 Btu/h of reheat the unit did not have. The
user chose hot-gas reheat:

| Point | Design response |
|---|---|
| Supply | 3,000 CFM (`RTU_SUPPLY_CFM`): dining 6 × 360, bar 2 × 220, waiting 240, corridor 100, storage 60. Coil about 144,000 Btu/h of 150,000 |
| Reheat | A **Reheat coil** section after the cooling coil, medium **Refrigerant hot gas**, 45,000 Btu/h selected (`RTU_REHEAT_BTUH`) for about 41,000 worked out; about 37,000 since stage 3 counts the supply fan's heat. The unit's own compressor heat, as on Carrier 48FC units with the Humidi-MiZer option |
| Return | 1,800 CFM: 2 dining grilles × 690 + bar 420. The bar spills about 80 CFM to the dining room (was 180) |
| Ventilation | Every zone still gets its outdoor air at 40% outdoor air; the multiple-zone check is in finding 1 |
| Air balance | Unchanged: outdoor air 1,200 CFM, so the building stays 200 CFM positive |

Check is clean on a fresh template. Still to confirm: 3,000 CFM is 240 CFM a ton, below the usual 350–450 for a DX
coil, so check the unit's lowest allowed airflow and its reheat capacity in the maker's data. The supply ducts were
drawn for 3,750 CFM and are on the large side until ducts are sized.

## Not checked here

- A full load calculation: the capacities above are best guesses until the solver is connected.
- Energy recovery thresholds (IECC §C403.7.4) for the RTU at 40% outdoor air (32% before finding 14): check them for the climate
  zone.
- Duct static pressure, noise criteria, filtration (MERV) and economizer high-limit settings.
- Fire separations, grease duct clearances and enclosures, and the fire-suppression system: NFPA 96 and the
  building code.
- The Check-phase strip along the bottom still lists systems by name (Kitchen exhaust, Make-up air…). The plan
  itself now colours air by type only.
