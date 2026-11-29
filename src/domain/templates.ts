import { blankSite } from './climate';
import { builtinAssembly, cloneLayers } from './constructionLibrary';
import { getProduct } from './catalog';
import { defaultAssemblyId } from './envelopeDefaults';
import { defaultSections } from './airUnits';
import { createId, nowIso } from './ids';
import { getLoadProduct } from './loadCatalog';
import { buildOutdoor } from './outdoor';
import { placementZ } from './projectOps';
import { applySystemPackage, GENERAL_EXHAUST, KITCHEN_HOOD_MAU, OFFICE_ERV, RESTROOM_EXHAUST, RTU_DUCTED, type PackageDuct, type PackageRef, type PackageSection, type SystemPackage } from './systemPackages';
import type { HvacSystem, LoadItem, Opening, OutdoorItem, PlacedEquipment, Project, Room, SiteClimate, SurfaceAssignment, SystemKind } from './types';
import { interfaceTargets, isOutsideInterfaceKey, repeatedWalls, separateSharedWalls } from './walls';

const PLANNING_NOTE = 'Planning default from the construction library. The stack is copied onto this surface. Confirm the climate zone and the tested assembly before design use.';
const KITCHEN_USES = new Set(['Kitchen', 'Hot line', 'Prep', 'Dish']);
const DINING_USES = new Set(['Dining', 'Bar']);

function surface(assemblyId: string): SurfaceAssignment {
  const assembly = builtinAssembly(assemblyId);
  if (!assembly) throw new Error(`Unknown assembly ${assemblyId}`);
  return { materialKey: null, constructionId: assembly.id, layers: cloneLayers(assembly.layers), note: PLANNING_NOTE };
}

function withAssembly(kind: 'door' | 'window'): Pick<Opening, 'constructionId' | 'layers'> {
  const assembly = builtinAssembly(kind === 'door' ? 'asm-door-restaurant' : 'asm-window-dining');
  if (!assembly) throw new Error(`Unknown ${kind} assembly`);
  return { constructionId: assembly.id, layers: cloneLayers(assembly.layers) };
}

function room(input: {
  name: string;
  use: string;
  xM: number;
  yM: number;
  lengthM: number;
  widthM: number;
  heightM: number;
  openings?: Opening[];
}): Room {
  const floorId = defaultAssemblyId(input.use, 'floor');
  const wallId = KITCHEN_USES.has(input.use) || DINING_USES.has(input.use) || input.use === 'Walk-in' ? defaultAssemblyId(input.use, 'wall') : defaultAssemblyId(input.use, 'shared');
  const ceilingId = defaultAssemblyId(input.use, 'ceiling');
  return {
    id: createId('room'),
    name: input.name,
    use: input.use,
    xM: input.xM,
    yM: input.yM,
    zM: 0,
    lengthM: input.lengthM,
    widthM: input.widthM,
    heightM: input.heightM,
    surfaces: {
      floor: surface(floorId),
      walls: repeatedWalls(wallId),
      ceiling: surface(ceilingId),
    },
    openings: input.openings ?? [],
    assumption: true,
  };
}

function door(face: Opening['face'], offsetM: number, widthM = 0.9): Opening {
  return { id: createId('open'), kind: 'door', face, offsetM, widthM, heightM: 2.13, sillM: 0, ...withAssembly('door') };
}

/** A door that swings out of its room: the way people leave. */
function exitDoor(face: Opening['face'], offsetM: number, widthM: number, swing: 'in' | 'out' = 'out'): Opening {
  return { ...door(face, offsetM, widthM), hinge: 'start', swing };
}

/** A doorway without a door. */
function doorway(face: Opening['face'], offsetM: number, widthM: number): Opening {
  return { id: createId('open'), kind: 'opening', face, offsetM, widthM, heightM: 2.4, sillM: 0 };
}

function windowOpening(face: Opening['face'], offsetM: number, widthM: number): Opening {
  return { id: createId('open'), kind: 'window', face, offsetM, widthM, heightM: 1.2, sillM: 0.9, ...withAssembly('window') };
}

function system(name: string, kind: SystemKind, notes = ''): HvacSystem {
  return { id: createId('sys'), name, kind, notes };
}

function place(
  catalogId: string,
  host: Room | null,
  xM: number,
  yM: number,
  systemId: string | null,
  notes: string,
  yawDeg = 0,
): PlacedEquipment {
  const product = getProduct(catalogId);
  if (!product) throw new Error(`Unknown catalog id ${catalogId}`);
  return {
    id: createId('eq'),
    catalogId,
    roomId: host?.id ?? null,
    systemId,
    xM,
    yM,
    zM: placementZ(host, product),
    yawDeg,
    quantity: 1,
    notes,
    assumption: true,
    ...(product.unit ? { sections: defaultSections(product) } : {}),
  };
}

const EXAMPLE = 'Example from the full-service template. Confirm the selection before design use.';

function load(loadId: string, host: Room, xM: number, yM: number, quantity = 1, yawDeg = 0): LoadItem {
  const product = getLoadProduct(loadId);
  if (!product) throw new Error(`Unknown load ${loadId}`);
  return {
    id: createId('load'),
    loadId,
    roomId: host.id,
    xM,
    yM,
    yawDeg,
    lengthM: product.size?.lengthM ?? null,
    widthM: product.size?.widthM ?? null,
    heightM: product.size?.heightM ?? null,
    quantity,
    override: null,
    notes: EXAMPLE,
  };
}

function base(
  name: string,
  subtype: string,
  origin: Project['createdFrom'],
  details: string,
  rooms: Room[],
  systems: HvacSystem[],
  equipment: PlacedEquipment[]
): Project {
  const timestamp = nowIso();
  return assignInterfaces({
    schemaVersion: 1,
    id: createId('prj'),
    name,
    location: '',
    buildingType: 'restaurant',
    subtype,
    units: 'IP',
    details,
    createdFrom: origin,
    rooms: separateSharedWalls(rooms),
    systems,
    equipment,
    wallRuns: [],
    loads: [],
    ducts: [],
    preliminary: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

function assignInterfaces(project: Project): Project {
  const interfaceWalls: NonNullable<Project['interfaceWalls']> = { ...project.interfaceWalls };
  for (const target of interfaceTargets(project.rooms)) {
    if (interfaceWalls[target.key]?.constructionId) continue;
    const host = project.rooms.find(room => room.id === target.sides[0]?.roomId);
    const other = project.rooms.find(room => room.id === target.sides[1]?.roomId);
    const outside = isOutsideInterfaceKey(target.key);
    const assemblyId = outside
      ? defaultAssemblyId(host?.use ?? '', 'wall')
      : host?.use === 'Walk-in' || other?.use === 'Walk-in'
        ? 'asm-wall-walkin'
        : 'asm-wall-partition';
    interfaceWalls[target.key] = surface(assemblyId);
  }
  return { ...project, interfaceWalls };
}

const TEMPLATE_DETAILS =
  'Editable restaurant template. Room sizes, materials, and any example equipment are planning assumptions. Confirm them before design use. Each air system runs from its unit or fan through branch ducts to diffusers, grilles, louvers, or roof hoods.';

/**
 * Chicago O'Hare annual design day from EnergyPlus TMY3 .ddy (ASHRAE 2009 Climate Design Data).
 * July deep ground from the matching .stat. Infiltration is a planning default, not from that file.
 */
function fullServiceSite(): SiteClimate {
  const site = blankSite();
  const keys = [
    'latitudeDeg',
    'longitudeDeg',
    'timeZoneH',
    'elevationM',
    'heatingDbC',
    'coolingDbC',
    'coolingWbC',
    'coolingRangeK',
    'windMs',
    'windDirDeg',
    'taub',
    'taud',
    'groundC',
    'infiltrationAch',
  ] as const;
  return {
    ...site,
    station: "Chicago O'Hare Intl AP, IL (planning)",
    fileName: 'USA_IL_Chicago-OHare.Intl.AP.725300_TMY3.ddy',
    latitudeDeg: 41.98,
    longitudeDeg: -87.92,
    timeZoneH: -6,
    elevationM: 201,
    heatingDbC: -20,
    coolingDbC: 33.3,
    coolingWbC: 23.7,
    coolingRangeK: 10.5,
    coolingMonth: 7,
    windMs: 5.2,
    windDirDeg: 230,
    taub: 0.455,
    taud: 2.05,
    tauEdition: '2009',
    groundC: 13.8,
    infiltrationAch: 0.25,
    sources: Object.fromEntries(keys.map(key => [key, 'manual' as const])),
  };
}

const roundDuct = (service: PackageDuct['service'], widthIn: number, from: PackageRef, to: PackageRef, via?: { x: number; y: number }[]): PackageDuct => ({
  catalogId: 'esm-sw-round',
  service,
  shape: 'round',
  widthIn,
  from,
  to,
  via,
});
const memberPort = (member: string, portId: string): PackageRef => ({ member, portId });
const junction = (key: string): PackageRef => ({ node: key });

const CFM = 0.0004719474432;

/**
 * Code basis: the requirements in this template are derived from these, before any equipment is placed
 * (docs/agents/regulations-first-templates.md). Generic model codes, unamended; a real project uses the editions
 * and amendments its jurisdiction adopted.
 */
const CODE_BASIS =
  'Code basis (planning, generic and unamended): IMC 2021 §403 and ASHRAE 62.1-2022 for ventilation and exhaust; IMC 2021 §506–508, NFPA 96-2021, and the UL 710 hood listing for kitchen exhaust and make-up air; IBC 2021 Table 1004.5 for occupant load and Chapter 10 for the two exits and the door swings; ADA Standards §404 for the entrance doors; IBC 2021 §1028 and Chapter 11, with ADA Standards §206, §208 and §502, for the exit walks, the accessible route and the van-accessible stall; IFC 2021 §503 for fire access; IMC 2021 §401.4 and ASHRAE 62.1 Table 5-1 for the distance from intakes to cars and refuse; IECC 2021 §C403 for economizer and demand-controlled ventilation. A Chicago project follows the Chicago Construction Codes, the Chicago energy code, and the Illinois Food Code: confirm editions with the city.';

/**
 * Occupancy for ventilation and exits: the code's density, whatever the furniture. Dining at about 15 ft² per person
 * (the IBC occupant load for unconcentrated tables; IMC Table 403.3.1.1 gives 70 per 1,000 ft²): 1,033 ft² → 70.
 * Bar: 237 ft² → 16. IMC §403.3.1.1 asks for approved data before a lower number may be used, so the outdoor air stays
 * at this, and demand-controlled ventilation turns it down to the people who are there.
 */
const DINING_SEATS = 70;
const BAR_SEATS = 16;
/** Waiting area: 193 ft² at about 15 ft² per waiting guest (the same IBC factor), 12, plus the host. */
const WAITING_GUESTS = 12;
/** What the floor plan seats, with ways for servers and guests: 23 ft² (2.2 m²) a seat in the dining room. */
const DINING_LAYOUT = 44;
const BAR_LAYOUT = 8;
const WAITING_SEATS = 6;

/** RTU minimum outdoor air from the ASHRAE 62.1 multiple-zone check in docs/agents/restaurant-template-ventilation-review.md. */
const RTU_MIN_OA_CFM = 1200;

const rtuSections = (): PackageSection[] =>
  (getProduct('rtu-12')?.unit?.sections ?? []).map(section =>
    section.kind === 'oa-damper'
      ? {
          ...section,
          flowM3s: RTU_MIN_OA_CFM * CFM,
          note: `Economizer outdoor-air hood. Minimum outdoor air ${RTU_MIN_OA_CFM.toLocaleString('en-US')} CFM for the code occupancy: ${DINING_SEATS} in the dining room, ${BAR_SEATS} in the bar and ${WAITING_GUESTS + 1} in the waiting area (ASHRAE 62.1, planning check). The floor plan seats ${DINING_LAYOUT}, ${BAR_LAYOUT} and ${WAITING_SEATS}.`,
        }
      : section,
  );

/**
 * The catalogue rooftop package stretched to serve the dining room, the bar, the waiting area, the corridor, and the
 * storage room from one unit. The unit sits over the middle of the dining room, turned so its return end faces south
 * and its supply end north. Supply 3,750 CFM: dining 6 × 450 on a 3 × 2 grid that covers the whole room, bar 2 × 275,
 * waiting area 300, corridor 120, storage 80. Return 2,550 CFM (supply less 1,200 CFM minimum outdoor air): two dining grilles on
 * the room's centre line, between the diffuser columns, and one in the bar, so no supply air crosses the room to
 * reach a return. Waiting-area air returns through its wide opening to the dining grilles. Storage returns through its door to the bar grille; corridor air leaves through the exhausted
 * restrooms and the kitchen.
 */
const DINING_BAR_RTU: SystemPackage = {
  ...RTU_DUCTED,
  id: 'rtu-ducted-dining-bar',
  name: 'Rooftop unit, dining, bar, waiting, corridor and storage',
  description: '12.5 ton RTU with economizer over the middle of the dining room. Supply → dining (6 diffusers on a 3 × 2 grid), corridor (1 diffuser), through the walls to the waiting area (1 diffuser) and the bar (2 diffusers) and on to storage (1 diffuser). Return main → 2 dining grilles between the diffuser columns and 1 bar grille.',
  systems: [
    {
      ...RTU_DUCTED.systems[0],
      notes: `One rooftop for the dining room, bar, waiting area, corridor, and storage: same hours and similar loads. Supply 3,750 CFM = dining 2,700 + bar 550 + waiting 300 + corridor 120 + storage 80. Minimum outdoor air ${RTU_MIN_OA_CFM.toLocaleString('en-US')} CFM ventilates all five for the code occupancy, ${DINING_SEATS} in the dining room, ${BAR_SEATS} in the bar, ${WAITING_GUESTS} waiting guests and the host (IMC §403 / ASHRAE 62.1); the floor plan seats ${DINING_LAYOUT}, ${BAR_LAYOUT} and ${WAITING_SEATS}, and lower ventilation than the code occupancy needs the authority's approval (IMC §403.3.1.1); return 2,550 CFM = 2 dining grilles × 1,050 + bar 450. Each return sits among the diffusers it draws from, about 3 m (10 ft) away, so no supply air has to cross the room to reach a return. Dining and bar are both class 1 air, so both may return to the unit. The waiting area has no return: its 300 CFM goes through the opening to the dining room. The bar takes 550 supply and 80 from storage and returns 450, so about 180 CFM spills to the dining room and the bar stays slightly positive. Storage returns through its door to the bar; the corridor air is drawn on by the restroom exhaust and the kitchen. The dining room is over 500 ft² at more than 25 people per 1,000 ft² on an economizer unit, so demand-controlled ventilation applies (IECC §C403.7.1): CO2-2 resets the outdoor air down from the minimum when the room is not full. Best-guess cooling (no solver yet): at the code occupancy, people 99 × 615 Btu/h ≈ 61,000; outdoor air 4.5 × 1,200 CFM × 9.9 Btu/lb ≈ 53,000 at the Chicago design day; lights ≈ 6,000; envelope and sun ≈ 24,000 (the entrance adds glass and door air); about 144,000 Btu/h, 12 tons, just inside the unit's 12.5. With the 63 people the floor plan shows, people are about 38,000 and the total about 10 tons. Terminal airflows and positions are planning values; check each diffuser's throw against its data.`,
    },
  ],
  // Offsets are from the drop point, the middle of the dining room (6, 4 m). Turned 90°, the unit's return
  // connection is at its south end (y −1.13 m) and its supply at the north end (y +1.13 m).
  members: [
    ...RTU_DUCTED.members
      .filter(member => member.key === 'rtu')
      .map(member => (member.key === 'rtu' ? { ...member, yawDeg: 90, sections: rtuSections() } : member)),
    // Dining: 3 columns 4 m (13 ft) apart, 2 rows 4.8 m (16 ft) apart, 1.6–2 m from the walls.
    { key: 'd1a', catalogId: 'diff-sq-24', planOffset: { xM: -4, yM: 2.4 }, designCfm: 450 },
    { key: 'd1b', catalogId: 'diff-sq-24', planOffset: { xM: -4, yM: -2.4 }, designCfm: 450 },
    { key: 'd2a', catalogId: 'diff-sq-24', planOffset: { xM: 0, yM: 2.4 }, designCfm: 450 },
    { key: 'd2b', catalogId: 'diff-sq-24', planOffset: { xM: 0, yM: -2.4 }, designCfm: 450 },
    { key: 'd3a', catalogId: 'diff-sq-24', planOffset: { xM: 4, yM: 2.4 }, designCfm: 450 },
    { key: 'd3b', catalogId: 'diff-sq-24', planOffset: { xM: 4, yM: -2.4 }, designCfm: 450 },
    // Dining returns on the centre line, each in the middle of four diffusers.
    { key: 'r1', catalogId: 'grille-ret-24', planOffset: { xM: -2, yM: 0 }, designCfm: 1050, notes: 'Dining return, between the west and middle diffuser columns.' },
    { key: 'r2', catalogId: 'grille-ret-24', planOffset: { xM: 2, yM: 0 }, designCfm: 1050, notes: 'Dining return, between the middle and east diffuser columns.' },
    { key: 'dc', catalogId: 'diff-sq-24', planOffset: { xM: 2, yM: 4.9 }, designCfm: 120, notes: 'Corridor supply. Ventilates the corridor; the air moves on to the exhausted restrooms and the kitchen.' },
    { key: 'd4a', catalogId: 'diff-sq-24', planOffset: { xM: 7.3, yM: -2.4 }, designCfm: 275, notes: 'Bar supply.' },
    { key: 'd4b', catalogId: 'diff-sq-24', planOffset: { xM: 9.3, yM: -2.4 }, designCfm: 275, notes: 'Bar supply.' },
    { key: 'rb', catalogId: 'grille-ret-24', planOffset: { xM: 8.3, yM: -0.1 }, designCfm: 450, notes: 'Bar return. Takes the bar air and the storage air that comes through the storage door; the bar keeps about 180 CFM more supply than return, so it stays slightly positive to the dining room.' },
    { key: 'dw', catalogId: 'diff-sq-24', planOffset: { xM: 5.2, yM: -5.6 }, designCfm: 300, notes: 'Waiting area supply. 77 CFM of outdoor air needed (13 people × 5 + 193 ft² × 0.06, IMC Table 403.3.1.1, main entry lobby); the air moves on to the dining room. More supply than return here keeps street air out when the doors open.' },
    { key: 'dst', catalogId: 'diff-sq-24', planOffset: { xM: 12, yM: -1.9 }, designCfm: 80, notes: 'Storage supply: 0.12 CFM/ft² of outdoor air (ASHRAE 62.1) arrives in this air. It returns through the door to the bar return.' },
  ],
  nodes: [
    { key: 's0', service: 'supply', x: 0, y: 1.6 },
    { key: 'sw', service: 'supply', x: -3, y: 1.6 },
    { key: 'sws', service: 'supply', x: -3, y: -3 },
    { key: 'sm', service: 'supply', x: 0, y: -3 },
    { key: 'ses', service: 'supply', x: 4, y: -3 },
    { key: 'sc', service: 'supply', x: 2, y: 1.6 },
    { key: 'sn', service: 'supply', x: 5.2, y: -3 },
    { key: 's4', service: 'supply', x: 7.3, y: -3 },
    { key: 's5', service: 'supply', x: 9.3, y: -3 },
    { key: 'r0', service: 'return', x: 0, y: -1.55 },
    { key: 'rx', service: 'return', x: 2, y: -1.55 },
  ],
  ducts: [
    // Supply leaves the north end and splits: one diffuser straight ahead, east 570 (corridor and the north-east
    // dining diffuser), west 2,730 (the north-west diffuser and everything south). The south feed runs down
    // x = 3 m, between the west diffuser column and the west return grille, then east along y = 1 m under the south
    // diffusers to the waiting area, the bar and storage. So no duct passes over a diffuser and no supply crosses the return main.
    // Sizes hold about 1,050–1,450 fpm in the mains.
    roundDuct('supply', 22, memberPort('rtu', 'supply'), junction('s0')),
    roundDuct('supply', 10, junction('s0'), memberPort('d2a', 'neck')),
    // East: 570 → corridor 120 and the north-east diffuser 450.
    roundDuct('supply', 10, junction('s0'), junction('sc')),
    roundDuct('supply', 6, junction('sc'), memberPort('dc', 'neck')),
    roundDuct('supply', 10, junction('sc'), memberPort('d3a', 'neck'), [{ x: 4, y: 1.6 }]),
    // West: 2,730 → north-west diffuser 450, then 2,280 down the south feed.
    roundDuct('supply', 20, junction('s0'), junction('sw')),
    roundDuct('supply', 10, junction('sw'), memberPort('d1a', 'neck'), [{ x: -4, y: 1.6 }]),
    roundDuct('supply', 18, junction('sw'), junction('sws')),
    // South row, west to east: 2,280 → 1,830 → 1,380 → 930 → 630 (bar and storage) → 355 → 80 CFM.
    roundDuct('supply', 10, junction('sws'), memberPort('d1b', 'neck'), [{ x: -4, y: -3 }]),
    roundDuct('supply', 16, junction('sws'), junction('sm')),
    roundDuct('supply', 10, junction('sm'), memberPort('d2b', 'neck')),
    roundDuct('supply', 14, junction('sm'), junction('ses')),
    roundDuct('supply', 10, junction('ses'), memberPort('d3b', 'neck')),
    roundDuct('supply', 12, junction('ses'), junction('sn')),
    // Waiting area 300, straight out over the host stand.
    roundDuct('supply', 8, junction('sn'), memberPort('dw', 'neck')),
    roundDuct('supply', 10, junction('sn'), junction('s4')),
    roundDuct('supply', 8, junction('s4'), memberPort('d4a', 'neck')),
    roundDuct('supply', 8, junction('s4'), junction('s5')),
    roundDuct('supply', 8, junction('s5'), memberPort('d4b', 'neck')),
    roundDuct('supply', 6, junction('s5'), memberPort('dst', 'neck'), [{ x: 12, y: -3 }]),
    // Return main from the south end: 2,550 → west grille 1,050; east 1,500 → east grille 1,050 and bar 450.
    roundDuct('return', 20, memberPort('rtu', 'return'), junction('r0')),
    roundDuct('return', 14, junction('r0'), memberPort('r1', 'collar'), [{ x: -2, y: -1.55 }]),
    roundDuct('return', 16, junction('r0'), junction('rx')),
    roundDuct('return', 14, junction('rx'), memberPort('r2', 'collar')),
    roundDuct('return', 10, junction('rx'), memberPort('rb', 'collar'), [{ x: 8.3, y: -1.55 }]),
  ],
  points: [...(RTU_DUCTED.points ?? []), { tag: 'CO2-2', sensor: 'co2', member: 'rtu', room: true }],
};

/**
 * Hood exhaust with make-up air for the cooking line. The range, fryer, and griddle run 8.7 ft, and a canopy must
 * overhang them 6 in at each end, so the line takes a 10 ft hood at 2,000 CFM. The MAU supplies 85% of that
 * (1,700 CFM): 2 × 775 ahead of the line and 150 to prep. The rest is drawn from the dining room, so the
 * kitchen stays negative to it.
 */
const KITCHEN_LINE: SystemPackage = {
  ...KITCHEN_HOOD_MAU,
  id: 'kitchen-hood-mau-10',
  description: '10 ft Type I wall canopy (2,000 CFM) → 16 in listed grease duct → roof upblast fan beside the hood. Direct-fired MAU at 1,700 CFM: two diffusers ahead of the line and one in prep.',
  systems: KITCHEN_HOOD_MAU.systems.map(system =>
    system.key === 'exhaust'
      ? { ...system, notes: 'Type I hood over the grease-producing line (IMC §507, NFPA 96), 10 ft, covering the range, fryer, and griddle with 6 in overhang at each end. 2,000 CFM (200 CFM/ft at the 600 °F UL 710 listing) → listed grease duct at about 1,430 fpm (500 fpm minimum) → roof upblast fan selected at the hood airflow. The fan discharges to outdoors on its own. Fire suppression per the hood listing (UL 300).' }
      : { ...system, notes: 'Direct-fired MAU with its intake hood on the unit, interlocked to run with the hood fan (IMC §508). 1,700 CFM, 85% of the hood exhaust: two diffusers ahead of the cooking line (775 each) and one in prep (150), which also ventilates prep. The other 15% transfers from the dining room, so make-up from all sources about equals the exhaust and the kitchen stays negative to the dining room. Best-guess burner (no solver yet): 1.08 × 1,700 CFM × (65 − (−4) °F) ≈ 127,000 Btu/h, so about 130 MBH output.' },
  ),
  members: KITCHEN_HOOD_MAU.members
    .map(member => {
      if (member.key === 'hood') return { ...member, catalogId: 'hood-wall-10', notes: 'Wall canopy on the back wall, 10 ft: 6 in past the range and the griddle at each end.' };
      if (member.key === 'fan') return { ...member, designCfm: 2000 };
      if (member.key === 'mau')
        return {
          ...member,
          sections: (member.sections ?? []).map(section => {
            if (section.kind === 'heating-coil') return { ...section, capacityW: 130000 * 0.29307107, note: 'Direct gas-fired burner in the airstream. About 130 MBH output: best guess for 1,700 CFM from −4 °F to 65 °F.' };
            return section.flowM3s != null ? { ...section, flowM3s: 1700 * CFM } : section;
          }),
        };
      if (member.key === 'diffA' || member.key === 'diffB') return { ...member, designCfm: 775 };
      return member;
    })
    .concat([{ key: 'diffP', catalogId: 'diff-sq-24', planOffset: { xM: 7.4, yM: -3.19 }, system: 'makeup', designCfm: 150, notes: 'Prep supply. Ventilates prep with outdoor air; it moves on to the dish exhaust.' }]),
  nodes: [...KITCHEN_HOOD_MAU.nodes, { key: 'tp', service: 'supply', x: 7.4, y: -4.19, system: 'makeup' }],
  ducts: [
    ...KITCHEN_HOOD_MAU.ducts.filter(duct => duct.service === 'exhaust'),
    { ...roundDuct('supply', 16, memberPort('mau', 'supply'), junction('tp')), system: 'makeup' },
    { ...roundDuct('supply', 16, junction('tp'), junction('tee')), system: 'makeup' },
    { ...roundDuct('supply', 8, junction('tp'), memberPort('diffP', 'neck')), system: 'makeup' },
    ...KITCHEN_HOOD_MAU.ducts.filter(duct => duct.service === 'supply' && 'node' in duct.from && duct.from.node === 'tee'),
  ],
};

/**
 * Restroom exhaust with its make-up path: each restroom door gets a transfer grille sized for the fan, so corridor
 * air can reach the fan with the door closed.
 */
const RESTROOMS: SystemPackage = {
  ...RESTROOM_EXHAUST,
  systems: RESTROOM_EXHAUST.systems.map(system => ({
    ...system,
    notes: `${system.notes} Make-up air comes from the corridor through a transfer grille in each door (about 0.7 ft² free area for 150 CFM at about 210 fpm). A plain undercut passes only about 30–50 CFM quietly.`,
  })),
  members: [
    // Roof hoods in the far corners from the doors, so the doors stay clear for the transfer grilles, and about
    // 1.2 m from the fans, so the duct between them shows rather than hiding under the hood.
    ...RESTROOM_EXHAUST.members.map(member =>
      member.key === 'hoodA' ? { ...member, planOffset: { xM: -0.6, yM: -1.05 } } : member.key === 'hoodB' ? { ...member, planOffset: { xM: 2.8, yM: -1.05 } } : member,
    ),
    { key: 'tgA', catalogId: 'grille-transfer-door', planOffset: { xM: -0.1, yM: 1.4 }, yawDeg: 180, designCfm: 150, notes: 'Transfer grille in the Restroom A door: corridor air in to the exhaust fan.' },
    { key: 'tgB', catalogId: 'grille-transfer-door', planOffset: { xM: 2.1, yM: 1.4 }, yawDeg: 180, designCfm: 150, notes: 'Transfer grille in the Restroom B door: corridor air in to the exhaust fan.' },
  ],
  // Each fan's duct runs out sideways, then turns to its hood.
  ducts: [
    roundDuct('exhaust', 6, memberPort('fanA', 'exhaust'), memberPort('hoodA', 'throat'), [{ x: -0.6, y: 0 }]),
    roundDuct('exhaust', 6, memberPort('fanB', 'exhaust'), memberPort('hoodB', 'throat'), [{ x: 2.8, y: 0 }]),
  ],
};

/**
 * Dish exhaust. The high-temperature door-type dishwasher makes steam and heat, so it gets a Type II condensate hood
 * (IMC §507), not a ceiling grille: hood → inline fan → gravity relief hood on the roof.
 */
const DISH_EXHAUST: SystemPackage = {
  ...GENERAL_EXHAUST,
  id: 'dish-exhaust-type2',
  name: 'Dish exhaust, Type II hood',
  description: 'Type II condensate hood over the dishwasher (400 CFM) → 10 in duct → inline fan → gravity relief hood on the roof.',
  systems: GENERAL_EXHAUST.systems.map(system => ({
    ...system,
    notes: 'Type II condensate hood over the high-temperature door-type dishwasher (IMC §507) → inline fan → gravity relief hood on the roof. 400 CFM is a planning value: use the dishwasher and hood data. Dish air is not returned (class 2); it arrives from prep.',
  })),
  members: [
    { key: 'fan', catalogId: 'fan-inline-8', planOffset: { xM: 0, yM: 0 }, yawDeg: 0, designCfm: 400, notes: 'Inline fan. Inlet from the dishwasher hood; outlet to the roof hood.' },
    { key: 'hood2', catalogId: 'hood-type2-4', planOffset: { xM: -1.25, yM: 0 }, designCfm: 400, notes: 'Type II condensate hood over the door-type dishwasher.' },
    { key: 'hood', catalogId: 'hood-relief-roof', planOffset: { xM: 1.4, yM: 0 }, notes: 'Roof discharge.' },
  ],
  nodes: [],
  ducts: [
    roundDuct('exhaust', 10, memberPort('hood2', 'exhaust'), memberPort('fan', 'in')),
    roundDuct('exhaust', 10, memberPort('fan', 'out'), memberPort('hood', 'throat')),
  ],
};

/**
 * Office ventilation. The office needs about 22 CFM of outdoor air (2 people, 193 ft², IMC §403 / ASHRAE 62.1).
 * A 100 CFM-class ERV covers it with margin and runs on the office's own hours.
 */
const OFFICE_VENTILATION: SystemPackage = {
  ...OFFICE_ERV,
  id: 'erv-office-100',
  description: '100 CFM-class ERV with outdoor-air and exhaust hoods on the casing. 6 in supply to a ceiling diffuser and 6 in return from a grille.',
  systems: OFFICE_ERV.systems.map(system => ({
    ...system,
    notes: 'ERV at 100 CFM for the office: it needs about 22 CFM of outdoor air (2 people, 193 ft², IMC §403 / ASHRAE 62.1), and the smallest common ERVs run 50–150 CFM. Balanced supply and exhaust, so it does not shift the building balance. The office is under 500 ft², so demand-controlled ventilation is not required; CO2-1 still reports. Placeholder unit: select the ERV and its hoods or wall caps.',
  })),
  members: OFFICE_ERV.members.map(member => {
    if (member.key === 'erv')
      return {
        ...member,
        catalogId: 'erv-small-100',
        notes: 'Small ERV, 100 CFM class. Outdoor-air and exhaust hoods on the casing.',
        sections: (member.sections ?? []).map(section => (section.flowM3s != null ? { ...section, flowM3s: 100 * CFM } : section)),
      };
    if (member.key === 'diff' || member.key === 'grille') return { ...member, designCfm: 100 };
    return member;
  }),
  ducts: OFFICE_ERV.ducts.map(duct => ({ ...duct, widthIn: 6 })),
};

/** Office heating and cooling: a ductless wall unit with its own thermostat. The ERV keeps supplying outdoor air. */
const OFFICE_SPLIT: SystemPackage = {
  id: 'office-split',
  name: 'Ductless heat pump, one room',
  description: '1 ton wall-mounted heat pump with a room thermostat.',
  group: 'Air handling',
  systems: [
    {
      key: 'main',
      name: 'Office heat pump',
      kind: 'comfort',
      notes: 'Ductless wall unit heats and cools the office on its own thermostat, so it can run outside dining hours. It recirculates room air only; the office ERV supplies the outdoor air.',
    },
  ],
  members: [{ key: 'split', catalogId: 'split-12', planOffset: { xM: 0, yM: 0 }, yawDeg: 90, notes: 'High on the wall. Outdoor unit on the roof or at grade.' }],
  nodes: [],
  ducts: [],
  points: [{ tag: 'T-2', sensor: 'temperature', member: 'split', room: true }],
};

/**
 * The site, derived like the rooms (requirements in docs/agents/restaurant-template-ventilation-review.md, finding 12):
 * a walk from the street door and from the second exit to the sidewalk, one van-accessible stall with its aisle and a
 * level walk to the entrance, a driveway a fire engine can use, and refuse and cars clear of the outdoor-air intakes.
 * The street runs along y = -11.4 m. The lot's size is a guess: zoning sets the number of stalls.
 */
function fullServiceOutdoor(): OutdoorItem[] {
  const items: OutdoorItem[] = [];
  const put = (kind: string, xM: number, yM: number, patch: Partial<OutdoorItem> = {}) => {
    const item = buildOutdoor(kind, { xM, yM }, patch);
    if (!item) throw new Error(`No site item ${kind}`);
    items.push(item);
  };
  const area = (kind: string, x0: number, y0: number, x1: number, y1: number, name?: string) =>
    put(kind, (x0 + x1) / 2, (y0 + y1) / 2, { lengthM: Number((x1 - x0).toFixed(2)), widthM: Number((y1 - y0).toFixed(2)), ...(name ? { name } : {}) });

  area('lawn', -14, -26, 48, 25);
  area('road', -14, -18.4, 48, -11.4, 'Street');
  area('paving', -14, -11, 48, -9.2, 'Public sidewalk');
  // Ways out to the sidewalk, and the staff walk around the back to the refuse enclosure.
  area('paving', 14.35, -9.2, 16.75, -3.25, 'Entrance walk');
  area('paving', -2.2, -9.2, -0.4, 9.8, 'Exit walk');
  area('paving', -0.4, 8, -0.05, 9.8, 'Exit landing');
  area('paving', -2.2, 9.8, -0.4, 19.2, 'Staff walk');
  area('paving', -0.4, 17.7, 29.1, 19.2, 'Staff walk');
  // The lot: a 7.3 m (24 ft) aisle between two rows, 4 m from the building so cars stay 3 m (10 ft) from the office ERV's intake.
  area('driveway', 29.1, -11.4, 36.4, 20, 'Driveway and fire lane');
  // One stall and, beside it at the same width (2.57 m, 8 ft 5 in), its access aisle.
  put('parking', 26.35, -1.745, { lengthM: 2.57, widthM: 5.5, yawDeg: 90, name: 'Van-accessible stall' });
  area('paving', 23.6, -5.6, 29.1, -3.03, 'Access aisle');
  area('paving', 16.75, -5.5, 23.6, -3.7, 'Accessible route');
  const row = (xM: number, yawDeg: number, stalls: number, y0: number, taken: number[]) => {
    const length = stalls * 2.7;
    put('parking', xM, y0 + length / 2, { lengthM: Number(length.toFixed(2)), widthM: 5.5, yawDeg: 90 });
    taken.forEach(stall => put('car', xM, y0 + 2.7 * (stall + 0.5), { yawDeg }));
  };
  row(26.35, 180, 6, -0.46, [1, 2, 4]);
  row(39.15, 0, 7, -3.16, [0, 2, 3, 6]);
  put('car', 4, -13.2, { yawDeg: 0 });
  put('car', 22, -16.6, { yawDeg: 180 });
  // Refuse, at the back of the driveway: more than 4.6 m (15 ft) from every intake.
  area('pad', 30, 20.2, 35.5, 23.2, 'Refuse enclosure');
  put('screen', 32.75, 23.3, { lengthM: 5.7 });
  put('screen', 29.9, 21.75, { lengthM: 3, yawDeg: 90 });
  put('screen', 35.6, 21.75, { lengthM: 3, yawDeg: 90 });
  // Planting, clear of the doors, walks and the driveway's sight lines.
  area('planting', 0.3, -1.4, 8.1, -0.1);
  for (let x = 0.9; x < 8; x += 1.4) put('shrub', x, -0.75, { heightM: 0.7 });
  area('planting', 8.7, -4.5, 13.9, -3.3);
  for (let x = 9.3; x < 13.8; x += 1.4) put('shrub', x, -3.9, { heightM: 0.7 });
  put('bench', 18.6, -2.9);
  put('hedge', 26.1, -7.4, { lengthM: 5, heightM: 0.9 });
  put('hedge', 39.4, -7.4, { lengthM: 5, heightM: 0.9 });
  for (const x of [-9, 3, 10.5, 20.5]) put('tree', x, -7, { lengthM: 4, widthM: 4, heightM: 6 });
  for (const x of [-10, -1, 8, 17, 26, 40]) put('tree', x, -22.2);
  [-8, 0, 7, 14, 21].forEach((x, index) => put(index % 2 === 1 ? 'conifer' : 'tree', x, 22));
  put('tree', -8, 2);
  put('conifer', -8.5, 11);
  for (const y of [1, 12]) put('tree', 45, y);
  put('fence', 17, 24.7, { lengthM: 62 });
  for (const x of [6, 27]) put('lamp', x, -10.9, { yawDeg: 90 });
  for (const y of [3, 13]) put('lamp', 42.6, y, { yawDeg: 180 });
  return items;
}

export function createFullServiceProject(): Project {
  const plan = fullServiceRooms();
  const project = base(
    'Full-service restaurant',
    'full-service',
    { kind: 'template', templateId: 'full-service', label: 'Full-service restaurant template' },
    `${TEMPLATE_DETAILS} Equipment, loads, and ducts are planning placements, not a design.`,
    plan.rooms,
    [],
    [],
  );

  // Each air system is a catalogue system template, dropped where it serves.
  let next = project;
  const drop = (packageId: string | SystemPackage, xM: number, yM: number, rename?: string) => {
    const before = new Set(next.systems.map(item => item.id));
    const placed = applySystemPackage(next, packageId, { xM, yM });
    if (placed === next) throw new Error(`System template ${typeof packageId === 'string' ? packageId : packageId.id} did not apply`);
    next = rename ? { ...placed, systems: placed.systems.map(item => (before.has(item.id) ? item : { ...item, name: rename })) } : placed;
  };
  drop(KITCHEN_LINE, 3.6, 15.39);
  drop(RESTROOMS, 13.1, 6.5);
  drop(DISH_EXHAUST, 13.1, 15.3);
  drop(OFFICE_VENTILATION, 19.0, 7.0);
  drop(DINING_BAR_RTU, 6, 4, 'Dining & bar comfort');
  drop(OFFICE_SPLIT, 16.62, 7.0);
  next = { ...next, equipment: next.equipment.map(item => ({ ...item, notes: item.notes ? `${EXAMPLE} ${item.notes}` : EXAMPLE })) };

  return {
    ...next,
    location: "Chicago O'Hare, IL (planning climate)",
    details: `${TEMPLATE_DETAILS} ${CODE_BASIS} Equipment, loads, and ducts are planning placements sized by best guess until the solver is connected, not a design. Exterior conditions use Chicago O'Hare ASHRAE 2009 design-day values; confirm the project site before design use. Guests come in from the street through a vestibule (its two doors about 2.5 m, 8 ft, apart; not heated or cooled) to a waiting area with the host stand, open to the dining room and the bar. The second way out is the door at the west end of the corridor; both swing out. Two exits because the occupant load is over 49 (IBC Chapter 10): confirm exit widths, distances and hardware with the architect. The site is a planning layout: a street, sidewalk, entrance and exit walks, a lot with one van-accessible stall, and a refuse enclosure. Zoning sets the number of stalls, and a civil engineer the levels: confirm both. Every duct ends at a unit, a fan, or a terminal, and branch airflows add up to the unit airflow.`,
    site: fullServiceSite(),
    outdoor: fullServiceOutdoor(),
    loads: [
      ...diningLoads(plan.dining),
      ...barLoads(plan.bar),
      ...kitchenLoads(plan),
      ...fixtures(plan),
      load('people-office', plan.office, 17.6, 6.2, 2),
      load('lpd-dining-family', plan.dining, 8.2, 2),
      load('lpd-food-prep', plan.kitchen, 1.8, 14.2),
      load('lpd-restroom', plan.restroomA, 13.1, 7.2),
      load('lpd-restroom', plan.restroomB, 15.3, 7.2),
      load('lpd-dining-bar', plan.bar, 14.2, 2.4),
      load('lpd-food-prep', plan.prep, 13.2, 11.4),
      load('lpd-food-prep', plan.dish, 13.2, 14.5),
      load('lpd-storage', plan.storage, 18, 2.1),
      load('lpd-office-small', plan.office, 18, 7),
      // The servers' station, by the way to the kitchen.
      load('plug-pos', plan.dining, 4.9, 7.6),
      // Waiting area: a bench under the street windows and one on the west wall, the host at a stand beside the opening.
      { ...load('people-theater', plan.waiting, 10.6, -2.8, WAITING_SEATS - 2, 180), seating: 'bench' as const },
      { ...load('people-theater', plan.waiting, 8.8, -1.5, 2, 90), seating: 'bench' as const },
      { ...load('people-standing', plan.waiting, 11.9, -0.45, 1, 180), outfit: 'service' as const },
      load('plug-pos', plan.waiting, 11.2, -0.75),
      load('lpd-breakroom', plan.waiting, 12.6, -1.4),
      load('plug-desktop', plan.office, 17.2, 5.2),
    ],
  };
}

/**
 * Dining, 44 seats: four booths on the west wall, six tables of four and two of two, each its own load so each can be
 * moved. Ways kept clear: 1.1 m (43 in) beside the booths, 1.4 m from the kitchen door to the front, the whole run from
 * the waiting area to the bar, and at least 0.9 m (36 in, ADA Standards §403) between chair backs.
 */
function diningLoads(dining: Room): LoadItem[] {
  return [
    ...[0.98, 2.84, 4.7, 6.56].map(y => ({ ...load('people-restaurant', dining, 0.72, y, 4), seating: 'booths' as const })),
    ...[3.4, 7.95].flatMap(x => [1.3, 3.95, 6.6].map(y => ({ ...load('people-restaurant', dining, x, y, 4), seating: 'tables-4' as const }))),
    ...[4.75, 6.75].map(y => ({ ...load('people-restaurant', dining, 11.4, y, 2), seating: 'tables-2' as const })),
    // Servers: one on the way from the kitchen, one by the booths, one at the front.
    ...([[6.1, 5.4, 200], [1.95, 3.6, 90], [10.2, 2.4, 20]] as const).map(([x, y, yaw]) => ({ ...load('people-walking', dining, x, y, 1, yaw), outfit: 'service' as const })),
  ];
}

/** The bar: six stools at a counter along the restroom wall with the bartender behind it, and two tables by the front. */
function barLoads(bar: Room): LoadItem[] {
  return [
    { ...load('people-restaurant', bar, 14.35, 3.55, 6), seating: 'bar' },
    { ...load('people-standing', bar, 13.9, 3.75, 1), outfit: 'service' },
    ...[14.75].map(x => ({ ...load('people-restaurant', bar, x, 0.65, 2, 90), seating: 'tables-2' as const })),
  ];
}

type FullServicePlan = ReturnType<typeof fullServiceRooms>;

/** Back of house: what gives off heat. Each item stands at a wall or in a line with a way of 1.1 m or more before it. */
function kitchenLoads(plan: FullServicePlan): LoadItem[] {
  return [
    // Cooks at the line, at the cold side of the pass and at the bench by the door; then prep and dish.
    ...([[2.55, 14.65], [4.35, 14.65], [6.28, 14.4], [1.5, 10.95]] as const).map(([x, y]) => load('people-standing', plan.kitchen, x, y)),
    ...([[11.9, 10.95], [13.5, 11.85]] as const).map(([x, y]) => load('people-standing', plan.prep, x, y)),
    ...([[10.95, 14.8], [14.7, 14.95]] as const).map(([x, y]) => load('people-standing', plan.dish, x, y)),
    // Cooking line against the back wall (y = 16.0 m), so the 4 ft deep hood overhangs the fronts by more than 6 in.
    load('cook-g-range-6', plan.kitchen, 2.7, 15.49),
    load('cook-g-fryer-open', plan.kitchen, 3.55, 15.49),
    load('cook-g-griddle-flat', plan.kitchen, 4.45, 15.49),
    load('fridge-prep', plan.kitchen, 6.28, 13.6, 1, 180),
    load('fridge-reach-in', plan.kitchen, 7.3, 15.5),
    load('fridge-freezer-small', plan.kitchen, 8.05, 15.5),
    load('fridge-prep', plan.prep, 14.95, 10.25, 1, 180),
    load('fridge-reach-in', plan.prep, 15.88, 11.25, 1, 270),
    // Dish: soiled table, dishwasher under its hood, clean table, then the pot sink, left to right on the back wall.
    load('ware-door-high', plan.dish, 11.85, 15.47),
    load('ware-sink-3', plan.dish, 14.75, 15.57),
  ];
}

/**
 * Fixtures and furniture: no heat gain. Hand sinks in the kitchen, prep and dish rooms, and a mop sink (Food Code
 * 5-203.11 and 5-203.13). Each restroom has one toilet, its centre 0.43 m (17 in) off the side wall with 1.52 × 1.5 m
 * (60 × 59 in) clear round it, and the sink outside that (ADA Standards §604); grab bars are not drawn. The two
 * restrooms back on to each other, so their pipes share a wall.
 */
function fixtures(plan: FullServicePlan): LoadItem[] {
  const put = (id: string, room: Room, xM: number, yM: number, yawDeg = 0) => load(`fix-${id}`, room, xM, yM, 1, yawDeg);
  return [
    put('toilet', plan.restroomA, 13.71, 5.42, 180),
    put('lavatory', plan.restroomA, 13.91, 6.9, 270),
    put('toilet', plan.restroomB, 14.69, 5.42, 180),
    put('lavatory', plan.restroomB, 14.49, 6.9, 90),
    // Kitchen: benches at both ends of the line, the pass across a 1.2 m aisle from it, dry goods on the west wall.
    put('table', plan.kitchen, 1.46, 15.5),
    put('table', plan.kitchen, 5.7, 15.5),
    put('pass', plan.kitchen, 2.9, 13.6, 180),
    put('pass', plan.kitchen, 4.73, 13.6, 180),
    put('shelf', plan.kitchen, 9.2, 15.64),
    put('hand-sink', plan.kitchen, 0.31, 14.2, 90),
    put('hand-sink', plan.kitchen, 9.74, 13.1, 270),
    put('shelf', plan.kitchen, 0.33, 12.6, 90),
    put('shelf', plan.kitchen, 0.33, 11.35, 90),
    ...[1.5, 3.05, 6.4, 7.95].map(x => put('table', plan.kitchen, x, 10.25, 180)),
    put('hand-sink', plan.prep, 10.55, 10.07, 180),
    put('sink-2', plan.prep, 11.9, 10.21, 180),
    put('table', plan.prep, 13.5, 10.25, 180),
    put('table', plan.prep, 13.5, 12.55),
    put('shelf', plan.prep, 15.05, 12.7),
    put('dish-table', plan.dish, 10.85, 15.49),
    put('dish-table', plan.dish, 12.86, 15.49),
    put('shelf', plan.dish, 13.6, 13.3, 180),
    put('shelf', plan.dish, 14.85, 13.3, 180),
    put('hand-sink', plan.dish, 16.06, 14.4, 270),
    put('mop-sink', plan.dish, 15.95, 13.4, 270),
    ...[0.95, 2.2, 3.45].map(y => put('shelf', plan.storage, 19.25, y, 270)),
    put('shelf', plan.storage, 17.6, 0.35, 180),
    put('shelf', plan.storage, 17.9, 3.9),
    put('lockers', plan.storage, 16.66, 3.2, 90),
    ...[18.55, 19.03].map(x => put('cabinet', plan.office, x, 4.6, 180)),
  ];
}

function fullServiceRooms() {
  const dining = room({
    name: 'Dining',
    use: 'Dining',
    xM: 0,
    yM: 0,
    lengthM: 12,
    widthM: 8,
    heightM: 3.2,
    openings: [door('py', 5.5, 1.2), door('px', 1.5, 1.5), windowOpening('ny', 1.5, 1.8), windowOpening('ny', 6, 1.8), doorway('ny', 9.2, 1.5)],
  });
  const bar = room({
    name: 'Bar',
    use: 'Bar',
    xM: 12,
    yM: 0,
    lengthM: 4.4,
    widthM: 5,
    heightM: 3.2,
    openings: [door('nx', 1.5, 1.5), doorway('ny', 0.5, 1.2)],
  });
  const restroomA = room({
    name: 'Restroom A',
    use: 'Restroom',
    xM: 12,
    yM: 5,
    lengthM: 2.2,
    widthM: 3,
    heightM: 2.7,
    // 0.9 m (36 in): a clear width of at least 32 in (ADA Standards §404).
    openings: [door('py', 0.55, 0.9)],
  });
  const restroomB = room({
    name: 'Restroom B',
    use: 'Restroom',
    xM: 14.2,
    yM: 5,
    lengthM: 2.2,
    widthM: 3,
    heightM: 2.7,
    // 0.9 m (36 in): a clear width of at least 32 in (ADA Standards §404).
    openings: [door('py', 0.55, 0.9)],
  });
  const corridor = room({
    name: 'Corridor',
    use: 'Corridor',
    xM: 0,
    yM: 8,
    lengthM: 16.4,
    widthM: 1.8,
    heightM: 3,
    // The west end is the second way out.
    openings: [door('ny', 5.5, 1.2), door('py', 4, 1.2), exitDoor('nx', 0.35, 1.1)],
  });
  const kitchen = room({
    name: 'Kitchen',
    use: 'Kitchen',
    xM: 0,
    yM: 9.8,
    lengthM: 10,
    widthM: 6.2,
    heightM: 3.4,
    openings: [door('ny', 4, 1.2), door('px', 1.2, 1.2)],
  });
  const prep = room({
    name: 'Prep',
    use: 'Prep',
    xM: 10,
    yM: 9.8,
    lengthM: 6.4,
    widthM: 3.2,
    heightM: 3.4,
    // The same door as the kitchen's: both must start at the same place, or the plan shows two.
    openings: [door('nx', 1.2, 1.2)],
  });
  const dish = room({
    name: 'Dish',
    use: 'Dish',
    xM: 10,
    yM: 13,
    lengthM: 6.4,
    widthM: 3,
    heightM: 3.4,
    openings: [door('ny', 1.2, 1.1)],
  });
  const storage = room({
    name: 'Storage',
    use: 'Storage',
    xM: 16.4,
    yM: 0,
    lengthM: 3.2,
    widthM: 4.2,
    heightM: 3,
    openings: [door('nx', 1.2, 0.9)],
  });
  const office = room({
    name: 'Office',
    use: 'Office',
    xM: 16.4,
    yM: 4.2,
    lengthM: 3.2,
    widthM: 5.6,
    heightM: 3,
    openings: [door('nx', 3.8, 0.9), windowOpening('px', 1.5, 1.2)],
  });
  // The street front: a vestibule, then the waiting area with the host stand, open to the dining room and the bar.
  const waiting = room({
    name: 'Waiting and host',
    use: 'Lobby',
    xM: 8.4,
    yM: -3.2,
    lengthM: 5.6,
    widthM: 3.2,
    heightM: 3.2,
    openings: [doorway('py', 0.8, 1.5), doorway('py', 4.1, 1.2), exitDoor('px', 1.4, 1.1), windowOpening('ny', 0.7, 1.8), windowOpening('ny', 3.1, 1.8)],
  });
  const vestibule = room({
    name: 'Vestibule',
    use: 'Vestibule',
    xM: 14,
    yM: -3.2,
    lengthM: 2.4,
    widthM: 3.2,
    heightM: 3.2,
    openings: [exitDoor('nx', 1.4, 1.1, 'in'), exitDoor('ny', 1, 1.1), windowOpening('px', 0.9, 1.4)],
  });
  return {
    rooms: [dining, bar, restroomA, restroomB, corridor, kitchen, prep, dish, storage, office, waiting, vestibule],
    waiting,
    dining,
    bar,
    kitchen,
    prep,
    dish,
    restroomA,
    restroomB,
    storage,
    office,
  };
}

export function createSampleProject(): Project {
  const plan = fullServiceRooms();
  const exhaust = system('Kitchen exhaust', 'kitchen-exhaust', 'Sample grouping for the cooking line. Airflow is not calculated.');
  const makeup = system('Make-up air', 'makeup-air', 'Sample grouping. Not balanced to the exhaust.');
  const comfort = system('Dining comfort', 'comfort', 'Sample grouping. Not a load calculation.');
  const restroomSys = system('Restroom exhaust', 'restroom-exhaust', 'Sample grouping.');
  const dishSys = system('Dish exhaust', 'ventilation', 'Sample grouping.');
  const mark = 'Sample placement for workflow exploration. Not a sized or validated selection.';
  return base(
    'Harbor & Rye — sample',
    'full-service',
    { kind: 'sample', templateId: 'sample-harbor', label: 'Completed sample project' },
    'Fictional full-service restaurant used to explore the workflow. Room sizes, materials, and equipment are planning assumptions, not survey data or engineered selections. Location is not specified.',
    plan.rooms,
    [exhaust, makeup, comfort, restroomSys, dishSys],
    [
      place('hood-wall-8', plan.kitchen, 3.5, 13, exhaust.id, `${mark} Shown over the cooking line.`),
      place('fan-upblast-30', plan.kitchen, 6.5, 14.5, exhaust.id, `${mark} Shown on the kitchen roof.`),
      place('mau-40', plan.prep, 13.2, 11.4, makeup.id, `${mark} Shown on the prep roof. Not balanced to the hood.`),
      place('fan-inline-8', plan.dish, 13.2, 14.5, dishSys.id, mark),
      place('bath-fan-150', plan.restroomA, 13.1, 6.5, restroomSys.id, mark),
      place('bath-fan-150', plan.restroomB, 15.3, 6.5, restroomSys.id, mark),
      place('rtu-12', plan.dining, 6, 4, comfort.id, `${mark} Cooling capacity is not a calculated load.`),
      place('erv-20', plan.office, 18, 7, comfort.id, mark),
      place('cu-5', plan.office, 21, 6, comfort.id, `${mark} Footprint is outside the office. The assignment is only a zone tag.`),
    ]
  );
}

export interface BuiltinTemplate {
  id: string;
  name: string;
  description: string;
  create: () => Project;
}

export const BUILTIN_TEMPLATES: BuiltinTemplate[] = [
  {
    id: 'full-service',
    name: 'Full-service restaurant',
    description:
      'Street, parking and planting around the building; street entrance with a vestibule, a waiting area with a host stand, dining, bar, kitchen, prep, dish, restrooms, storage, office, and corridor, with climate, loads, and complete air systems: a ducted RTU for the dining room, bar, waiting area, corridor, and storage, a 10 ft hood with make-up air to the kitchen and prep, restroom exhaust, a Type II hood over the dishwasher, and an office ERV with a ductless heat pump.',
    create: createFullServiceProject,
  },
];
