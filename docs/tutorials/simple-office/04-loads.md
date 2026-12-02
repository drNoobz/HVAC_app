# Your first project: a small office: Loads

## 1. Add the people

Loads are what heat and humidify the room from the inside: people, lights and equipment.

![The Loads catalogue with an office people load placed](../../../public/tutorials/simple-office/07-people.webp)

1. Click phase **Loads**.
2. In the **Catalogue** tab, click the **People** chip. It opens every group of people; the heat beside each is sensible and latent together.
3. Drag **Moderately active office work** into the room.
4. In the right panel, set **People** to **15** and press Enter.
5. **Type** changes the activity level if your office is busier or quieter.
6. **Seating** is how people sit: desks, tables of four or two, booths, a bar counter, waiting benches, auditorium rows, or standing. **Automatic** goes by the space’s use.
7. **Clothing** is what they wear: everyday, service staff, kitchen uniform, office, or work gear. **Automatic** goes by the space’s use too.

Seating and clothing only change the drawing, on the plan and in 3D, not the heat gain.

A large people load is spread out for you, with ways between the tables and clear of the doors. To put each table, booth, bar or bench where you want it, use one load for each (for example **People** 4, **Tables of four**): drag it to move it and drag the handle to turn it. A load of one standing person, such as a bartender or a host, stands exactly where you drop it.

## 2. Lights and computers

![The Lighting chip, the lights on the plan and the Lights settings](../../../public/tutorials/simple-office/08-lights.webp)

1. Click the **Lighting** chip.
2. Drag **Office, 13.9 m² or less** into the room. It covers the whole room, and the plan shows the lights spread over it.
3. Click **Office and plug loads**, then drag **Office, medium, 100% laptop docking** into the room (or **100% desktop** if staff use desktop PCs).
4. Click any light to select the lighting load. **Lights** picks panels, pendants or round lights; **Columns** and **Rows** set how many. Leave them empty for an automatic layout.
5. Drag a single light to move it. **Put moved lights back** undoes that for the whole room.

The lights only show where the lighting is: the heat comes from the watts per area, so more lights mean fewer watts each, not more heat. The lighting entry is written for small private offices, so it is a little higher than an open-plan allowance and errs on the safe side. If you know the installed lighting watts, choose **Manual** in the right panel and enter them.

With these three loads, the room gives off about **13,500 Btu/h sensible** and **3,000 Btu/h latent** (moisture) heat.

## 3. Set the climate

The app needs local weather to work out the heat coming through walls, windows and the roof.

![The site climate panel](../../../public/tutorials/simple-office/09-climate.webp)

1. In phase **Loads**, on the **Project** tab, click **Site climate**. Once the climate is set, this row shows the station name and design temperatures instead.
2. Easiest: **Import** the weather file for the station nearest your site. Free `.ddy` design-day files are published for thousands of stations by EnergyPlus and climate.onebuilding.org.
3. Or type the **Station** name and the location by hand …
4. … and the design-day temperatures. The table below has example values.

Example values for Chicago O'Hare:

| Field | Value |
| --- | --- |
| Latitude / Longitude | 41.98 / −87.92 |
| Time zone / Elevation | −6 / 659 ft |
| Heating dry bulb (99.6%) | −4 °F |
| Cooling dry bulb (0.4%) / Coincident wet bulb | 91.9 °F / 74.7 °F |
| Daily range | 18.9 °F |
| taub / taud | 0.455 / 2.05 |
| Infiltration default | 0.25 ACH |

## 4. Read the heating and cooling needs

![Design loads at the bottom of the climate panel, with the space listed under them](../../../public/tutorials/simple-office/10-design-loads.webp)

1. Once nothing is "still needed", **Design loads** shows what the spaces need together. For the Chicago example: about **24,400 Btu/h sensible + 5,600 Btu/h latent** for cooling, highest in July at 3 pm, and **32,300 Btu/h** for heating.
2. Each space is listed under it with its own total. Click **Open office** to see where its load comes from.

Heat soaks into floors, walls and furniture and comes out later, so a room’s cooling peaks after the sun and the people do. The app works this out hour by hour from the layers of each wall, roof and floor (the radiant time series method of ASHRAE Fundamentals, Ch. 18). Each space takes its own worst hour; the building’s is usually lower than the sum. Every number is a planning estimate.

A space facing south can need more cooling in autumn, when the sun is low. Under **Solar**, **Other months** takes the design day of other months; a `.ddy` file fills them in for you. **Method** lists what the calculation assumes.

The **Project** tab lists the loads the same way as the other phases: each space with its sensible (S) and latent (L) heat, then each kind of load in it. Open a space with the **+**, click a load to select it, or right-click it for more. Click a load on the plan and the tree opens to it.

These are the spaces alone. The outdoor air you bring in (set in **Systems**) adds roughly another ton of cooling, so this office needs a unit of about **4 tons**. Once the unit is placed, the line under **Design loads** says how much its outdoor air adds.

## 5. Set how a space is used

A space’s load depends on how warm it is kept and when people are in it. The usual values come from its **Use**; change them where yours differ.

![A space’s Conditions and its design load with the hour-by-hour chart](../../../public/tutorials/simple-office/10a-space-load.webp)

1. **Kept** says whether the space is heated and cooled, a cold room, or neither. **Cooled to** and **Heated to** are empty until you type your own; then they replace the targets under Climate for this space.
2. **Hours of use**: people, lights and equipment count in full in these hours. Outside them most lights and equipment are off. An office is usually used from 8 am to 6 pm. **Air leakage** is the outdoor air that leaks in, in air changes per hour.
3. The chart is the space’s cooling through the design day, hour by hour. Its worst hour is darker; point at a bar to read an hour.
4. **What the cooling is made of** splits the worst hour into walls, roof, windows, sun, people, lights and the rest.

Clicking a space opens it in **Spaces**, where its conditions are set. A load can have its own **Hours on** as well, for a fryer used only at lunch, say. A window can have an **Inside shade** (blinds, roller shades or drapes), which keeps out part of the sun.

A space that is not heated or cooled has no load of its own. It finds its own temperature, which the spaces beside it count. A cold room counts apart from the building, as refrigeration.

[All guides](../README.md) · Previous: [Fixtures and furniture (optional)](03-fixtures.md) · Next: [Systems](05-systems.md)
