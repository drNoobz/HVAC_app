/** What the load calculation reads: weather files, hours, imported densities, and projects from disk. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { blankSite, coolingMonths, importWeatherFile, saturationKpa } from '../src/domain/climate';
import { allMaterials } from '../src/domain/constructionLibrary';
import { heatLayer } from '../src/domain/envelope';
import { checkMaterials } from '../src/domain/importConstruction';
import { guessMapping, readFile } from '../src/domain/importTable';
import { hoursLabel, inHours, shareOn } from '../src/domain/spaceHours';
import { createFullServiceProject } from '../src/domain/templates';
import { normalizeProject } from '../src/domain/walls';

const day = (name: string, month: number, db: number, wb: number) => `
 SizingPeriod:DesignDay,
  ${name},     !- Name
          ${month},      !- Month
         21,      !- Day of Month
  SummerDesignDay,!- Day Type
       ${db},      !- Maximum Dry-Bulb Temperature {C}
       10.5,      !- Daily Dry-Bulb Temperature Range {C}
  DefaultMultipliers, !- Dry-Bulb Temperature Range Modifier Type
           ,      !- Dry-Bulb Temperature Range Modifier Schedule Name
    Wetbulb,      !- Humidity Condition Type
       ${wb},      !- Wetbulb or DewPoint at Maximum Dry-Bulb {C}
           ,      !- Humidity Condition Day Schedule Name
           ,      !- Humidity Ratio at Maximum Dry-Bulb {kgWater/kgDryAir}
           ,      !- Enthalpy at Maximum Dry-Bulb {J/kg}
           ,      !- Daily Wet-Bulb Temperature Range {deltaC}
      98930.,      !- Barometric Pressure {Pa}
        5.2,      !- Wind Speed {m/s}
        230,      !- Wind Direction {Degrees}
         No,      !- Rain Indicator
         No,      !- Snow Indicator
         No,      !- Daylight Saving Time Indicator
  ASHRAETau2017,  !- Solar Model Indicator
           ,      !- Beam Solar Day Schedule Name
           ,      !- Diffuse Solar Day Schedule Name
      0.4${month},      !- ASHRAE Clear Sky Optical Depth for Beam Irradiance (taub)
      2.1${month};      !- ASHRAE Clear Sky Optical Depth for Diffuse Irradiance (taud)
`;

test('a .ddy file fills in the other months', () => {
  const text = [day('Chicago Ohare Ann Clg .4% Condns DB=>MWB', 7, 33.3, 23.7), day('Chicago Ohare September .4% Condns DB=>MCWB', 9, 31.2, 22.1), day('Chicago Ohare September 2% Condns DB=>MCWB', 9, 28, 21), day('Chicago Ohare September .4% Condns WB=>MCDB', 9, 29, 24)].join('\n');
  const { patch, message } = importWeatherFile('x.ddy', text, blankSite());
  assert.equal(patch.coolingDbC, 33.3, message);
  assert.deepEqual(patch.months![8], { dbC: 31.2, wbC: 22.1, rangeK: 10.5, taub: 0.49, taud: 2.19 });
  assert.equal(patch.months!.filter(Boolean).length, 1);
  assert.deepEqual(coolingMonths({ ...blankSite(), ...patch }).map(site => [site.coolingMonth, site.coolingDbC, site.taub]), [[7, 33.3, 0.47], [9, 31.2, 0.49]]);
});

test('saturation over water and over ice (ASHRAE Ch. 1, Table 3)', () => {
  for (const [celsius, kpa] of [[-20, 0.10326], [0.01, 0.6117], [25, 3.1692]]) assert.ok(Math.abs(saturationKpa(celsius) - kpa) < kpa * 0.001, `${celsius}`);
});

test('hours', () => {
  assert.ok(inHours({ from: 22, to: 6 }, 23) && inHours({ from: 22, to: 6 }, 24) && inHours({ from: 22, to: 6 }, 5) && !inHours({ from: 22, to: 6 }, 6));
  assert.equal(shareOn('refrigeration', undefined, { from: 8, to: 18 }, 3), 1);
  assert.equal(shareOn('lighting', undefined, { from: 8, to: 18 }, 3), 0.1);
  assert.equal(shareOn('lighting', { from: 9, to: 12 }, { from: 8, to: 18 }, 3), 0);
  assert.equal(hoursLabel({ from: 10, to: 22 }), '10 am to 10 pm');
  assert.equal(hoursLabel({ from: 0, to: 24 }), 'All day');
});

test('an imported material brings its density and specific heat', () => {
  const file = readFile('m.csv', 'Name,Category,Thickness (in),R-value (h·ft²·°F/Btu),Density (lb/ft³),Specific heat (Btu/(lb·°F))\nAcme block,wall,8,2,120,0.2\nAcme foam,insulation,2,10,,\n');
  assert.ok(file.ok);
  const table = file.parts[0].table;
  const rows = checkMaterials(table, guessMapping('materials', table), { types: {}, rowTypes: {}, fileName: 'm.csv', known: allMaterials(), materials: {}, reversed: false });
  const made = rows.map(row => row.make!({ id: 'db', name: 'Acme' } as never).material!);
  assert.ok(Math.abs(made[0].density! - 1922.2) < 0.5 && Math.abs(made[0].specificHeat! - 837.4) < 0.5);
  assert.equal(made[1].density, undefined);
});

test('a layer without a density is estimated by how well it conducts', () => {
  const foam = allMaterials().find(item => item.category === 'insulation' && item.rIp && item.thicknessMm && item.density == null);
  if (foam) assert.ok(heatLayer({ materialId: foam.id, thicknessMm: null }, allMaterials())!.c < 20000);
  for (const material of allMaterials()) {
    const layer = heatLayer({ materialId: material.id, thicknessMm: null }, allMaterials());
    if (layer) assert.ok(layer.r > 0 && layer.c >= 0 && Number.isFinite(layer.c), material.id);
  }
});

test('what a project file gets wrong is left out, and the rest is kept', () => {
  const project = createFullServiceProject();
  const [first, second, ...rest] = project.rooms;
  const read = normalizeProject(
    {
      ...project,
      rooms: [
        { ...first, indoor: { kind: 'cold', coolC: 2, heatC: 'x' as never }, hours: { from: 8, to: 40 } },
        { ...second, hours: { from: 22, to: 6 }, indoor: { kind: 'warm' as never }, openings: [{ ...first.openings[0], kind: 'window', shade: 'lace' as never }] },
        ...rest,
      ],
      loads: [{ ...project.loads![0], hours: { from: 9, to: 12 } }, { ...project.loads![1], hours: 'always' as never }],
    },
    '',
  );
  assert.deepEqual(read.rooms[0].indoor, { kind: 'cold', coolC: 2 });
  assert.equal(read.rooms[0].hours, undefined);
  assert.deepEqual(read.rooms[1].hours, { from: 22, to: 6 });
  assert.equal(read.rooms[1].indoor, undefined);
  assert.equal(read.rooms[1].openings[0].shade, undefined);
  assert.deepEqual(read.loads!.map(item => item.hours), [{ from: 9, to: 12 }, undefined]);
});
