import type { CatalogProduct } from './catalog';
import type { KeptConstructions } from './constructionLibrary';

export type BuildingType = 'restaurant' | 'commercial' | 'residential' | 'other';

export type UnitSystem = 'SI' | 'IP';

/** The building's structural shell, as the energy codes group walls and roofs. */
export type BuildingConstruction = 'steel-frame' | 'concrete' | 'masonry' | 'metal-building' | 'wood-frame';

export type SurfaceFace = 'floor' | 'ceiling' | 'walls';

export type OpeningKind = 'door' | 'window' | 'opening';

/** Wall faces of a room box. On the plan, px is right, nx is left, py is top, ny is bottom. */
export type WallFace = 'px' | 'nx' | 'py' | 'ny';

export type SystemKind =
  | 'kitchen-exhaust'
  | 'makeup-air'
  | 'comfort'
  | 'restroom-exhaust'
  | 'ventilation'
  | 'other';

/** One layer in a floor, wall, ceiling, roof, window, or door stack. */
export interface StackLayer {
  materialId: string;
  /** Null uses the library thickness for that material. */
  thicknessMm: number | null;
  /** Where this layer sits, such as "Outside veneer" or "Room side". */
  place: string;
}

export interface SurfaceAssignment {
  /** ThermoNode library id kept for the adapter. The material picker does not write this. */
  materialKey: string | null;
  /** Construction component id. Missing on projects saved before the construction library. */
  constructionId?: string | null;
  /** Layers in stack order. Missing on older projects; the component id still resolves a stack. */
  layers?: StackLayer[];
  note: string;
}

export interface Opening {
  id: string;
  kind: OpeningKind;
  /** The wall it is on in a box room; in a drawn room, the way its edge faces, nearly. */
  face: WallFace;
  /** In a drawn room: the edge of the outline it is on. */
  edge?: number;
  /** Distance along the wall, meters: from the minimum X or Y corner, or from the edge's first corner. */
  offsetM: number;
  widthM: number;
  heightM: number;
  sillM: number;
  /** Hinge at the minimum X or Y end of the opening, or the other end. Missing means the minimum end. */
  hinge?: 'start' | 'end';
  /** Windows: the shade inside. Missing means none. */
  shade?: WindowShade;
  /** Leaf swings into this room, or out of it. Missing means into this room. */
  swing?: 'in' | 'out';
  /** Construction component id for a door or window. A plain opening has none. */
  constructionId?: string | null;
  layers?: StackLayer[];
}

export interface Room {
  id: string;
  name: string;
  use: string;
  xM: number;
  yM: number;
  zM: number;
  /** Size along +X, meters. */
  lengthM: number;
  /** Size along +Y, meters. */
  widthM: number;
  /** Size along +Z, meters. */
  heightM: number;
  surfaces: {
    floor: SurfaceAssignment;
    ceiling: SurfaceAssignment;
    /** One stack per face. Older projects stored a single shared wall and are copied onto all four faces when opened. */
    walls: Record<WallFace, SurfaceAssignment>;
  };
  openings: Opening[];
  /** Closed plan boundary. Missing means the axis-aligned box. */
  outline?: { x: number; y: number }[];
  /** One stack per outline edge, in the same order. Missing entries are unassigned. */
  edgeWalls?: SurfaceAssignment[];
  /** True when the room came from a template or sample and has not been confirmed. */
  assumption: boolean;
  /** People the space is ventilated for. Missing or null uses the people placed in it, or its use's usual number. */
  occupants?: number | null;
  /** Air changes per hour. Missing or null uses the site default. */
  infiltrationAch?: number | null;
  /** How it is kept. Missing goes by the use: a cold room is kept cold, the rest are heated and cooled. */
  indoor?: RoomIndoor;
  /** When it is in use. Missing goes by the use. */
  hours?: UseHours;
}

export const INDOOR_KINDS = ['conditioned', 'unconditioned', 'cold'] as const;
export type IndoorKind = (typeof INDOOR_KINDS)[number];

/** Temperatures °C. Missing or null uses the site's indoor targets, or the usual for a cold room. */
export interface RoomIndoor {
  kind?: IndoorKind;
  coolC?: number | null;
  heatC?: number | null;
}

/** Clock hours, 0 to 24. `from` after `to` goes over midnight; the same for both is all day. */
export interface UseHours {
  from: number;
  to: number;
}

export const WINDOW_SHADES = ['blinds-light', 'blinds-dark', 'roller-light', 'roller-dark', 'drapes'] as const;
export type WindowShade = (typeof WINDOW_SHADES)[number];

/** A design day of one month: °C, K of daily range, clear-sky optical depths. */
export interface SiteMonth {
  dbC: number | null;
  wbC: number | null;
  rangeK: number | null;
  taub: number | null;
  taud: number | null;
}

export type SiteNumberKey =
  | 'latitudeDeg'
  | 'longitudeDeg'
  | 'timeZoneH'
  | 'elevationM'
  | 'heatingDbC'
  | 'coolingDbC'
  | 'coolingWbC'
  | 'coolingRangeK'
  | 'windMs'
  | 'windDirDeg'
  | 'taub'
  | 'taud'
  | 'groundC'
  | 'infiltrationAch';

/** Outdoor design conditions and indoor targets. Temperatures °C, wind m/s, elevation m. */
export interface SiteClimate {
  station: string;
  /** Weather file the imported values came from. */
  fileName: string;
  /** North positive. */
  latitudeDeg: number | null;
  /** East positive. */
  longitudeDeg: number | null;
  /** Hours from GMT. */
  timeZoneH: number | null;
  elevationM: number | null;
  /** 99.6% annual heating dry bulb. */
  heatingDbC: number | null;
  /** 0.4% annual cooling dry bulb. */
  coolingDbC: number | null;
  /** Mean coincident wet bulb at the 0.4% dry bulb. */
  coolingWbC: number | null;
  /** Mean daily dry-bulb range in the cooling month. */
  coolingRangeK: number | null;
  coolingMonth: number;
  windMs: number | null;
  /** Degrees clockwise from north. */
  windDirDeg: number | null;
  /** Clear-sky optical depths for the cooling month. */
  taub: number | null;
  taud: number | null;
  /** ASHRAE edition the optical depths come from. The air-mass exponents differ. */
  tauEdition: '2009' | '2017';
  groundC: number | null;
  groundReflectance: number;
  surfaceColor: 'dark' | 'light';
  indoorCoolC: number;
  indoorCoolRh: number;
  indoorHeatC: number;
  /** Project default air changes per hour. */
  infiltrationAch: number | null;
  /** Other months to check for a higher cooling load, January first. Missing months are left out. */
  months?: (SiteMonth | null)[];
  sources: Partial<Record<SiteNumberKey, 'file' | 'manual'>>;
}

export interface HvacSystem {
  id: string;
  name: string;
  kind: SystemKind;
  notes: string;
  /** The app names it from its kind and the spaces it serves, until the user types a name (`systemNames.ts`). */
  autoName?: boolean;
}

export type DuctService = 'supply' | 'return' | 'exhaust' | 'outdoor' | 'relief' | 'mixed';

/** Internal section of an air-handling unit, in airflow order. */
export type UnitSectionKind =
  | 'oa-damper'
  | 'ra-damper'
  | 'exhaust-damper'
  | 'relief-fan'
  | 'mixing-box'
  | 'filter'
  | 'heat-recovery'
  | 'supply-fan'
  | 'cooling-coil'
  | 'heating-coil'
  /** After the cooling coil: puts back heat when the coil cools deeper than the supply to dry the air. */
  | 'reheat-coil'
  | 'humidifier'
  /** Packaged DX units: outdoor coil and condenser fans. Outside the supply airstream; its fans discharge up. */
  | 'condenser';

/** Fail position of a damper actuator. */
export type DamperPosition = 'NO' | 'NC';

/** What a coil exchanges heat with. */
export type CoilMedium = 'dx' | 'co2-dx' | 'chilled-water' | 'hot-water' | 'glycol' | 'steam' | 'gas' | 'electric' | 'hot-gas';

/** Fluid in a plant loop. */
export type LoopFluid = 'water' | 'propylene-glycol' | 'ethylene-glycol' | 'steam' | 'co2' | 'refrigerant';

/** Heating, cooling, or refrigerant loop that serves coils. Temperatures °C. */
export interface PlantLoop {
  id: string;
  name: string;
  fluid: LoopFluid;
  /** Glycol concentration by volume, 0–1. */
  glycolFraction?: number | null;
  /** Supply temperature, or saturated suction temperature for refrigerant. */
  supplyC: number | null;
  /** Design return temperature. Null for refrigerant. */
  returnC: number | null;
  /** Boiler, chiller, rack, or exchanger placement that feeds the loop. */
  plantEquipmentId?: string | null;
  notes: string;
}

export type ValveKind = 'two-way' | 'three-way' | 'solenoid' | 'back-pressure' | 'expansion';

/** Valve on a coil connection. */
export interface CoilValve {
  id: string;
  kind: ValveKind;
  /** Drawing tag, such as V-3. */
  tag: string;
  note?: string;
}

export type SensorKind = 'temperature' | 'humidity' | 'co2' | 'pressure' | 'static-pressure' | 'airflow' | 'occupancy' | 'smoke';

/** Where a sensor sits: after a unit section, in a room (with its place on the plan, when it was dropped there), or on a system's ducts. */
export type SensorLocation =
  | { kind: 'station'; equipmentId: string; sectionId: string }
  | { kind: 'room'; roomId: string; equipmentId: string | null; xM?: number; yM?: number }
  /** On the system's nearest run, so it stays when runs are split, joined or moved. */
  | { kind: 'duct'; systemId: string; service: DuctService; xM: number; yM: number };

/** Sensor point for controls. Tagged as on the drawings, such as TAF or HR. */
export interface ControlPoint {
  id: string;
  tag: string;
  sensor: SensorKind;
  /** The Catalogue item it was placed as (`controlCatalog.ts`). */
  controlId?: string;
  location: SensorLocation;
  note?: string;
}

/** Design season for schematic conditions. */
export type DesignSeason = 'cooling' | 'heating';

/** Entered air condition at a station. Temperatures °C, RH as a fraction 0–1. Give a wet bulb or an RH. */
export interface AirState {
  dbC: number | null;
  wbC: number | null;
  rh: number | null;
}

export interface UnitSection {
  id: string;
  kind: UnitSectionKind;
  /** Air leaving this section, by design season. Dampers on the outdoor or return side hold the entering condition there. Missing values are carried or calculated. */
  states?: Partial<Record<DesignSeason, AirState>>;
  /** Design airflow through this section, m³/s. Fans and outdoor/exhaust dampers set the unit port flows. */
  flowM3s?: number | null;
  /** Dampers only. */
  position?: DamperPosition;
  /** Dampers only. False means a hood or louver on the unit casing, with no duct connection. */
  ducted?: boolean;
  /** Coils only. */
  medium?: CoilMedium;
  /** Coil capacity, W. */
  capacityW?: number | null;
  /** Coils: plant loop the coil is piped to. */
  loopId?: string | null;
  /** Coils: design fluid flow, m³/s. */
  fluidFlowM3s?: number | null;
  /** Coils: valves on the coil piping. */
  valves?: CoilValve[];
  /** Condenser: number of condenser fans. */
  fanCount?: number;
  note?: string;
}

export type DuctShape = 'round' | 'rect';

/** Plan = building meters. Schematic = system process diagram units. */
export type DuctView = 'plan' | 'schematic';

/** User-entered stream design labels. Not solved; ThermoNode later. */
export interface StreamDesign {
  flowM3s: number | null;
  dbC: number | null;
  wbC: number | null;
  rh: number | null;
}

/** Open end when every id is null. A port end names the equipment connection; a node end names a junction. */
export interface DuctEnd {
  equipmentId: string | null;
  portId: string | null;
  /** Junction (tee or wye) shared with other runs. */
  nodeId?: string | null;
}

/** Junction where three or more runs of one stream meet, or where a run changes size. Plan meters. */
export interface DuctNode {
  id: string;
  systemId: string;
  service: DuctService;
  x: number;
  y: number;
}

/** Where a duct centerline crosses a wall. Offset is meters along that wall. */
export interface DuctPenetration {
  wallRunId?: string;
  roomId?: string;
  edge?: number;
  face?: WallFace;
  offsetM: number;
}

export interface DuctRun {
  id: string;
  /** Duct catalog product. Empty on runs saved before the duct catalog. */
  catalogId: string;
  systemId: string;
  service: DuctService;
  shape: DuctShape;
  /** Round diameter, or rectangular width, meters. */
  widthM: number;
  /** Rectangular height, meters. Null when the shape is round. */
  heightM: number | null;
  /** Elevation of the horizontal centerline, meters. */
  zM: number;
  points: { x: number; y: number }[];
  start: DuctEnd;
  end: DuctEnd;
  penetrations: DuctPenetration[];
  /** Missing on older projects means plan. */
  view?: DuctView;
  /** Optional design callouts on the stream. */
  streamDesign?: StreamDesign;
}

export interface PlacedEquipment {
  id: string;
  catalogId: string;
  /** Drawing tag, such as RTU-1 or SD-3. Missing until `assignTags` numbers it; the user can rename it. */
  tag?: string;
  roomId: string | null;
  systemId: string | null;
  /** Footprint center, meters. */
  xM: number;
  yM: number;
  /** Bottom of the footprint, meters. */
  zM: number;
  /** Rotation about +Z, degrees. */
  yawDeg: number;
  quantity: number;
  notes: string;
  assumption: boolean;
  /** Position on the system schematic. Null when not placed there. */
  schematic?: { x: number; y: number } | null;
  /** Air-handling units: internal sections in airflow order. Missing uses the catalog default. */
  sections?: UnitSection[];
  /** Terminals, hoods, and fans: design airflow, m³/s. Missing or null uses the catalog airflow. */
  designFlowM3s?: number | null;
}

/** Where an override value came from. Missing fields fall back to the catalog default. */
export type LoadValueSource = 'manufacturer' | 'manual';

/** Per-unit replacement values. Per person, per appliance, or per m² for area loads. */
export interface LoadOverride {
  source: LoadValueSource;
  sensibleW: number | null;
  latentW: number | null;
  co2Ls: number | null;
  coMgS: number | null;
  note: string;
}

/** Heat, moisture, CO2, or CO source inside a space. */
export interface LoadItem {
  id: string;
  /** Load catalog id. */
  loadId: string;
  roomId: string | null;
  /** Plan position, meters. Center of the footprint when the appliance has a size. */
  xM: number;
  yM: number;
  /** Rotation about +Z, degrees. Used when the appliance has a footprint. */
  yawDeg: number;
  /** Plan length, meters. Null when not stated. */
  lengthM: number | null;
  /** Plan depth, meters. Null when not stated. */
  widthM: number | null;
  /** Height, meters. Null when not stated. Not drawn on the plan. */
  heightM: number | null;
  /** People, appliances, or fixtures. Ignored for area loads. */
  quantity: number;
  override: LoadOverride | null;
  notes: string;
  /** People: how they sit. Only drawn. Not set means by the space's use (`loadLayout.ts`). */
  seating?: LoadSeating;
  /** People: what they wear. Only drawn. Not set means by the space's use. */
  outfit?: LoadOutfit;
  /** Lighting: the fixtures and where they hang. Only drawn. Not set means by the space's use and size. */
  lights?: LoadLights;
  /** When it is on. Missing goes by the space's hours. */
  hours?: UseHours;
}

export const LOAD_FIXTURES = ['troffer', 'pendant', 'disc'] as const;
export type LoadFixture = (typeof LOAD_FIXTURES)[number];
export interface LoadLights {
  fixture?: LoadFixture;
  /** Lights along the space's x and y. */
  columns?: number;
  rows?: number;
  /** Lights moved by hand: metres off their place on the grid, by "column,row". */
  moved?: Record<string, [number, number]>;
}

export const LOAD_SEATINGS = ['tables-4', 'tables-2', 'booths', 'bar', 'bench', 'rows', 'desks', 'workbench', 'standing'] as const;
export type LoadSeating = (typeof LOAD_SEATINGS)[number];
export const LOAD_OUTFITS = ['casual', 'service', 'kitchen', 'office', 'heavy'] as const;
export type LoadOutfit = (typeof LOAD_OUTFITS)[number];

export interface ProjectOrigin {
  kind: 'blank' | 'template' | 'sample' | 'custom-template';
  templateId?: string;
  label: string;
}

export interface WallRunOpening {
  id: string;
  kind: 'door' | 'window';
  offsetM: number;
  widthM: number;
  heightM: number;
  sillM: number;
}

export interface WallRun {
  id: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  openings: WallRunOpening[];
}

/** Something on the site around the building: a ground area or an object. The kinds are in `outdoor.ts`. */
export interface OutdoorItem {
  id: string;
  /** Catalogue kind. */
  kind: string;
  /** Plan position of its centre, meters. */
  xM: number;
  yM: number;
  lengthM: number;
  widthM: number;
  /** Height, meters; 0 for ground areas. Kept for shading by the planned solver. */
  heightM: number;
  /** Rotation about +Z, degrees. */
  yawDeg: number;
  name?: string;
}

export interface Project {
  schemaVersion: 1;
  id: string;
  name: string;
  location: string;
  buildingType: BuildingType;
  subtype: string;
  /** How the building's shell is built. Missing means not set. Used to suggest floors, walls and ceilings. */
  construction?: BuildingConstruction;
  units: UnitSystem;
  /** Degrees clockwise from the top of the plan. Omitted or 0 means up is north. */
  northDeg?: number;
  details: string;
  createdFrom: ProjectOrigin;
  rooms: Room[];
  systems: HvacSystem[];
  equipment: PlacedEquipment[];
  wallRuns?: WallRun[];
  ducts?: DuctRun[];
  /** Duct junctions. Missing on projects saved before branching ducts. */
  ductNodes?: DuctNode[];
  /** Heating, cooling, and refrigerant loops serving coils. */
  plantLoops?: PlantLoop[];
  /** Sensors for controls. Valves sit on coil sections; damper actuators and fans come from the sections. */
  controlPoints?: ControlPoint[];
  loads?: LoadItem[];
  /** The optional Fixtures and furniture phase, between Spaces and Loads. Missing means off: fixtures are then placed in Spaces. */
  fixturesPhase?: boolean;
  site?: SiteClimate;
  /** The site around the building: lawn, roads, trees, neighbouring buildings. Missing means none. */
  outdoor?: OutdoorItem[];
  /** Copies of the imported products this project uses, by id, so it opens without their database. */
  products?: Record<string, CatalogProduct>;
  /** Copies of the user's materials and components this project uses, for the same reason. */
  constructions?: KeptConstructions;
  /** One stack per interface stretch, shared or outside air. The adapter checks the envelope and does not write these stacks into GeometryDocument. */
  interfaceWalls?: Record<string, SurfaceAssignment>;
  /** Stage 1 projects stay preliminary. Solver sizing is not available. */
  preliminary: true;
  createdAt: string;
  updatedAt: string;
}

export interface StoredTemplate {
  id: string;
  name: string;
  description: string;
  updatedAt: string;
  project: Project;
}

export type Selection =
  | { kind: 'project' }
  | { kind: 'site' }
  | { kind: 'room'; id: string }
  | { kind: 'surface'; roomId: string; face: SurfaceFace; wallFace?: WallFace; edge?: number }
  | { kind: 'interface'; key: string }
  | { kind: 'opening'; roomId: string; id: string }
  | { kind: 'system'; id: string }
  | { kind: 'equipment'; id: string }
  | { kind: 'wallRun'; id: string }
  | { kind: 'wallOpening'; wallId: string; id: string }
  | { kind: 'duct'; id: string }
  | { kind: 'load'; id: string }
  /** An item on the site around the building (`Project.outdoor`); `site` is the climate. */
  | { kind: 'outdoor'; id: string }
  | { kind: 'loop'; id: string }
  | { kind: 'point'; id: string }
  /** One section inside a unit, picked on the plan's unit internals or the unit inspector. */
  | { kind: 'section'; equipmentId: string; id: string }
  /** One duct inside a unit, between two of its sections or a section and a casing connection. */
  | { kind: 'unit-duct'; equipmentId: string; id: string }
  /** A row of the Catalogue (its drag token), which is not in the project. */
  | { kind: 'catalog'; token: string };

export type EditorTool =
  | { kind: 'select' }
  | { kind: 'draw' }
  | { kind: 'wall' }
  | { kind: 'door' }
  | { kind: 'window' }
  | { kind: 'duct'; catalogId: string; systemId: string; service: DuctService; shape: DuctShape; widthM: number; heightM: number | null }
  | { kind: 'place'; catalogId: string }
  | { kind: 'load'; loadId: string }
  | { kind: 'outdoor'; outdoorId: string };

export const BUILDING_TYPES: { id: BuildingType; label: string }[] = [
  { id: 'restaurant', label: 'Restaurant' },
  { id: 'commercial', label: 'Commercial' },
  { id: 'residential', label: 'Residential' },
  { id: 'other', label: 'Other' },
];


export const SYSTEM_KINDS: { id: SystemKind; label: string }[] = [
  { id: 'kitchen-exhaust', label: 'Kitchen exhaust' },
  { id: 'makeup-air', label: 'Make-up air' },
  { id: 'comfort', label: 'Heating and cooling' },
  { id: 'restroom-exhaust', label: 'Restroom exhaust' },
  { id: 'ventilation', label: 'Ventilation' },
  { id: 'other', label: 'Other' },
];

export const SURFACE_FACES: { id: SurfaceFace; label: string }[] = [
  { id: 'floor', label: 'Floor' },
  { id: 'walls', label: 'Walls' },
  { id: 'ceiling', label: 'Ceiling' },
];

/** The four faces of a box room, by plan side. Not for display: users see wallName() (compass or neighbour). */
export const WALL_FACES: { id: WallFace; label: string }[] = [
  { id: 'px', label: 'Right wall' },
  { id: 'nx', label: 'Left wall' },
  { id: 'py', label: 'Top wall' },
  { id: 'ny', label: 'Bottom wall' },
];
