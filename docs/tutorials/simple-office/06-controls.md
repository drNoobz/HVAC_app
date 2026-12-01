# Your first project: a small office: Controls

## 1. See what controls the unit

The Controls phase shows the sensors, the valves and the points: everything a controller reads or switches. Rooms, loads and equipment recede.

![The Controls phase with the points of the rooftop unit](../../../public/tutorials/simple-office/15a-points.webp)

1. Click phase **Controls**. The number beside it is how many points the project has.
2. The **Project** tab lists them by system and unit. Dampers and fans bring their own points. The letters on the right say what kind: **AI** and **DI** are read, **AO** and **DO** are sent.
3. The thermostat, **T-1**. It came with the rooftop unit. A dashed line joins a sensor to its unit.
4. The supply-air temperature sensor, **SAT**, inside the unit.

> Sensors, valves and points are placeholders for planning: no product is chosen, no sequence runs, and a controls engineer confirms the list.

## 2. Drag a sensor into the room

![Dragging a CO2 sensor to a wall of the office](../../../public/tutorials/simple-office/15b-room-sensor.webp)

1. Click the **Catalogue** tab. **Room sensors** go in spaces, **Duct and unit sensors** on ducts or units, and **Valves** on units with a piped coil.
2. Drag **CO₂ sensor** into the office, beside a wall.
3. The note says which space and which unit it will be for. Let go: it turns to the wall and gets the next free tag, **CO2-1**.

A CO₂ sensor is for demand-controlled ventilation, where the outdoor air follows the people in the room. Drag a room sensor to move it, also into another space. Its unit is set under **For unit** on the right.

## 3. Put a smoke detector on the return duct

![A duct smoke detector on the return duct, selected](../../../public/tutorials/simple-office/15c-duct-sensor.webp)

1. Drag **Duct smoke detector** onto an orange **return** duct. Drop it on a unit instead to place it in the unit’s airstream.
2. It sits on the duct and follows it when the duct moves. Drag it to slide it along.
3. The right panel shows what it is and where. **Reads** changes what it measures, and **Remove sensor** takes it out (or press Delete).

Whether a detector is required, and where, is a code question: confirm it for the project.

Valves go on coils piped to a plant loop, or on a refrigerant coil. This rooftop unit has neither, so a valve dropped on it says why it can’t go there.

**Check** asks for a thermostat or temperature sensor on every unit that heats or cools, and a control valve on every water coil. The **Schedule** lists all points in one table.

[All guides](../README.md) · Previous: [Systems](05-systems.md) · Next: [Check](07-check.md)
