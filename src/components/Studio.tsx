'use client';

import { keepLocal } from '@/domain/keepLocal';
import dynamic from 'next/dynamic';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { catalogToken, type CatalogDrag } from '@/domain/catalogDrag';
import { createSystemAt, dropRole, ductStart, joinTarget, packageAround, packagesFor, runUnder, systemDistance, systemKindsFor } from '@/domain/smartDrop';
import { buildChecks, stepForSelection, type BuildStep, type CheckIssue } from '@/domain/checks';
import { sceneChecks } from '@/domain/clashes';
import { assignTags, equipmentTag, tagKind } from '@/domain/tags';
import { refreshSystemNames } from '@/domain/systemNames';
import { outlinePath, systemOutline, type OutlineShow, type OutlineNode } from '@/domain/systemTree';
import { siteMissing, siteOf } from '@/domain/climate';
import { addThermostat, controlDrop, moveControlPoint, removeControlPoint } from '@/domain/controlDrops';
import { LOOP_FLUID_LABEL, newPlantLoop, pointsList } from '@/domain/controls';
import { isFixtureLoad, LOAD_CATEGORY_LABEL, LOAD_CATEGORY_ORDER, type LoadCategory } from '@/domain/loadCatalog';
import { addLoad, heatLoads, removeLoad, sumLoads, updateLoad } from '@/domain/loads';
import {
  CATEGORY_LABEL,
  listProducts,
  FAMILY_CATEGORIES,
  FAMILY_LABEL,
  FAMILY_ORDER,
  getProduct,
  shelfOf,
  type CatalogProduct,
  type EquipmentCategory,
  type EquipmentFamily,
} from '@/domain/catalog';
import { applySystemPackage, PACKAGE_GROUPS, packageSummary, type SystemPackage } from '@/domain/systemPackages';
import { updateItems } from '@/domain/itemStore';
import { isSourceOn } from '@/domain/itemSources';
import { plainMaker, plainName, plainSize } from '@/domain/catalogNames';
import { ductSearchText, equipmentSearchText, matchesSearch, packageSearchText } from '@/domain/catalogSearch';
import { useItemDatabases } from './useItemDatabases';
import { useItemFiles } from './useItemFiles';
import { useSystemPackages } from './useSystemPackages';
import { OtherPhases, ProjectResults, SearchBox } from './SideSearch';
import { useSideWidth } from './useSideWidth';
import { saveProjectFile } from '@/domain/projectFiles';
import {
  addDuct,
  freeSpotOnWall,
  addSystem,
  addWallRun,
  assignEquipmentRoom,
  addWallRunOpening,
  buildDimensionedRoom,
  buildDrawnRoom,
  buildOutlineRoom,
  buildPlacement,
  hopUnder,
  placeOpeningOnRoom,
  removeDuct,
  removeEquipment,
  removeOpening,
  removeRoom,
  removedSpacesNote,
  removeSystem,
  removeWallRun,
  removeWallRunOpening,
  constrainEquipmentPosition,
  setEdgeAssembly,
  setInterfaceAssembly,
  setFaceAssembly,
  setOpeningAssembly,
  setWallAssembly,
  syncDuctPorts,
  translateRoom,
  updateEquipment,
  updateSystem,
  placementZ,
  roomAtPoint,
} from '@/domain/projectOps';
import { DUCT_CATALOG, DUCT_STREAMS, SERVICE_COLOR, ductPairAllowed, getDuctProduct, servicesFor, streamFor, systemsForProduct } from '@/domain/ductCatalog';
import { DUCT_SERVICES, DUCT_SERVICE_LABEL, openPorts, type DuctDraftPoint } from '@/domain/ducts';
import { fanOf } from '@/domain/ductDesign';
import { BUILDING_TYPES, SURFACE_FACES, SYSTEM_KINDS, type DuctService, type EditorTool, type OutdoorItem, type Project, type Selection, type StoredTemplate, type Opening } from '@/domain/types';
import { anchorWall, openingsOn, openingWall, wallAnchor, wallLineOf, wallSelection, wallsOf } from '@/domain/openingWalls';
import { openingWidth, polygonArea } from '@/domain/wallDraw';
import { INTERFACE_COLOR, WALL_TYPES, findInterface, interfaceForOpening, interfaceTargets, wallColor, wallKindFor, wallName, wallPlaceLabel, wallRoleLabel, type WallRef } from '@/domain/walls';
import { outdoorSwatch } from './OutdoorMarks';
import { DEFAULT_LAYERS, PlanView, type DropHint, type PlanLayers } from './PlanView';
import { addOutdoor, canSurround, defaultSurroundings, duplicateOutdoor, getOutdoorProduct, OUTDOOR_CATALOG, outdoorName, removeOutdoor, updateOutdoor } from '@/domain/outdoor';
import { buildingAir } from '@/domain/ventilation';
import { formatArea, formatFlow, formatLength, formatNumber, formatPower, lengthToM, lengthUnit, mToLength, plural, showNumber } from '@/domain/units';
import { projectToBuildingModel, validateModel } from '@/thermonode/localAdapter';
import { allAssemblies, allMaterials, getAssembly } from '@/domain/constructionLibrary';
import { EquipmentIcon, categoryIcon } from './EquipmentIcon';
import { ProductSymbol } from './unitSymbols';
import { FixtureCatalogTree, LoadCatalogTree, LoadsTree, SpaceCatalogTree } from './catalogTrees';
import { ClimatePicture, DuctPicture, DuctRunPicture, FacePicture, LoopPicture, OpeningPicture, OutdoorPicture, PackagePicture, RoomPicture, TREE_H, TREE_W, WallPicture } from './itemSymbols';
import { CatalogPick, readExpanded, TreeNode, useExpanded, writeExpanded } from './TreeNode';
import { AirChart } from './AirChart';
import { Inspector } from './Inspector';
import { windowOpen } from './ConfirmDialog';
import { DeleteProject } from './DeleteProject';
import { ControlCatalogTree, ioCounts, PointsTree } from './ControlTrees';
import { LineIcon, PhaseIcon, type LineIconName } from './LineIcon';
import { LibraryPanel } from './LibraryPanel';
import { exportSchedule, SchedulePanel } from './SchedulePanel';
import { HelpButton } from './Help';
import { SettingsButton } from './Settings';
import { ink } from '@/domain/theme';
import { SCENE_CATEGORIES } from '@/domain/scene3d';
import { selectionRoomId } from '@/domain/walk';
import { defaultView3D, loadView3D, saveView3D, type View3DSettings } from '@/domain/view3d';
import { defaultSimulation, loadSimulation, saveSimulation, SIMULATION_SPEEDS, type SimulationSettings } from '@/domain/simulation';
import type { WalkRequest } from './Viewport';

const Viewport = dynamic(() => import('./Viewport'), {
  ssr: false,
  loading: () => <div className="viewport-loading">Loading 3D workspace…</div>,
});

type CenterView = 'model' | 'schedule' | 'library';

const CENTER_VIEWS: { id: CenterView; label: string }[] = [
  { id: 'model', label: 'Build' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'library', label: 'Library' },
];

const STEPS: { id: BuildStep; label: string }[] = [
  { id: 'spaces', label: 'Spaces' },
  // Optional: the project says whether it has it.
  { id: 'fixtures', label: 'Fixtures' },
  { id: 'loads', label: 'Loads' },
  { id: 'systems', label: 'Systems' },
  { id: 'controls', label: 'Controls' },
  { id: 'check', label: 'Check' },
];

type ToolKind = 'select' | 'wall' | 'draw' | 'door' | 'window' | 'load' | 'place' | 'duct';

const STEP_TOOLS: Record<BuildStep, ToolKind[]> = {
  spaces: ['select', 'wall', 'draw'],
  fixtures: ['select'],
  loads: ['select'],
  systems: ['select'],
  controls: ['select'],
  check: ['select'],
};

/** Layers inside the Systems phase, toggled from the options strip. */
const SYSTEM_LAYERS: { key: 'equipment' | 'ducts' | 'piping' | 'controls' | 'internals'; label: string; hint: string }[] = [
  { key: 'equipment', label: 'Equipment', hint: 'Units, fans, terminals, and plant' },
  { key: 'ducts', label: 'Ducts', hint: 'Duct runs and junctions' },
  { key: 'piping', label: 'Piping', hint: 'Plant loops from plant to coils' },
  { key: 'controls', label: 'Controls', hint: 'Sensors and valves' },
  { key: 'internals', label: 'Unit internals', hint: 'Sections, valves, and duct sensors inside every unit, at plan scale' },
];

const TOOL_LABEL: Record<ToolKind, string> = {
  select: 'Select',
  wall: 'Wall',
  draw: 'Room',
  door: 'Door',
  window: 'Window',
  load: 'Place load',
  place: 'Place',
  duct: 'Draw duct',
};

const FAMILY_ICON: Record<EquipmentFamily, LineIconName> = { space: 'space-equipment', system: 'system-equipment' };

function toolStep(tool: EditorTool): BuildStep | null {
  if (tool.kind === 'wall' || tool.kind === 'draw' || tool.kind === 'door' || tool.kind === 'window' || tool.kind === 'outdoor') return 'spaces';
  if (tool.kind === 'load') return 'loads';
  if (tool.kind === 'place' || tool.kind === 'duct') return 'systems';
  return null;
}

type MenuEntry = { id: string; label: string; detail?: string; danger?: boolean; disabled?: boolean; run: () => void };

function selectionForSubject(project: Project, subjectId: string | undefined): Selection | null {
  if (!subjectId) return null;
  if (project.rooms.some(room => room.id === subjectId)) return { kind: 'room', id: subjectId };
  for (const room of project.rooms) {
    if (room.openings.some(opening => opening.id === subjectId)) return { kind: 'opening', roomId: room.id, id: subjectId };
  }
  if (findInterface(project.rooms, subjectId)) return { kind: 'interface', key: subjectId };
  return null;
}

/** The building's outdoor air less its exhaust: positive pushes air out, negative pulls it in. */
function balanceWord(differenceM3s: number, units: Project['units']): string {
  if (Math.abs(differenceM3s) < 0.002) return 'Balanced';
  return `${formatFlow(Math.abs(differenceM3s), units)} ${differenceM3s > 0 ? 'positive' : 'negative'}`;
}

/** Undo and redo steps of one project, newest last. */
export interface EditHistory {
  past: Project[];
  future: Project[];
}

export function Studio({
  project,
  history,
  projects,
  templates,
  onChange,
  onBack,
  onSaveTemplate,
  onUpdateTemplate,
  onDeleteProject,
  onDuplicate,
}: {
  project: Project;
  history: EditHistory;
  projects: readonly Project[];
  templates: StoredTemplate[];
  onChange: (next: Project) => void;
  onBack: () => void;
  onSaveTemplate: (name: string) => void;
  onUpdateTemplate: () => void;
  onDeleteProject: () => void;
  onDuplicate: () => void;
}) {
  const databases = useItemDatabases();
  const [selection, setSelection] = useState<Selection>({ kind: 'project' });
  const [tool, setTool] = useState<EditorTool>({ kind: 'select' });
  const [view, setView] = useState<CenterView>('model');
  const [pickedStep, setStep] = useState<BuildStep>('spaces');
  // The optional phase can be turned off, or undone, while in it.
  const step: BuildStep = pickedStep === 'fixtures' && !project.fixturesPhase ? 'spaces' : pickedStep;
  const [layers, setLayers] = useState<PlanLayers>(DEFAULT_LAYERS);
  const [layersOpen, setLayersOpen] = useState(false);
  // Lock positions: clicks only select; nothing on the plan can be dragged. Remembered between visits.
  const [positionsLocked, setPositionsLocked] = useState(false);
  useEffect(() => {
    setPositionsLocked(window.localStorage.getItem(LOCK_KEY) === '1');
  }, []);
  const toggleLock = () =>
    setPositionsLocked(locked => {
      keepLocal(LOCK_KEY, locked ? '0' : '1');
      return !locked;
    });
  const [expandedUnits, setExpandedUnits] = useState<ReadonlySet<string>>(() => new Set());
  /** The unit the Air chart was opened for. It follows the selection to another unit while it is open. */
  const [airChartId, setAirChartId] = useState<string | null>(null);
  /** The selected unit's or fan's worst duct paths are marked on the plan. */
  const [pathsShown, setPathsShown] = useState(false);
  const toggleInternals = (id: string) =>
    setExpandedUnits(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const [fitToken, setFitToken] = useState(0);
  const [query, setQuery] = useState('');
  useItemFiles();
  const [pickedSource, setCatalogSource] = useState('all');
  // A database that was removed or turned off lists everything again.
  const catalogSource = (pickedSource === 'builtin' && isSourceOn(undefined)) || databases.some(item => item.id === pickedSource && !item.off) ? pickedSource : 'all';
  const [catalogFamily, setCatalogFamily] = useState<EquipmentFamily | 'all'>('all');
  const [lastProductId, setLastProductId] = useState<string | null>(null);
  const packages = useSystemPackages();
  const [targetSystemId, setTargetSystemId] = useState('');
  const [loadQuery, setLoadQuery] = useState('');
  const [spaceQuery, setSpaceQuery] = useState('');
  const [fixtureQuery, setFixtureQuery] = useState('');
  const [controlQuery, setControlQuery] = useState('');
  const [loadCategory, setLoadCategory] = useState<LoadCategory | 'all'>('all');
  const side = useSideWidth();
  const [projectQuery, setProjectQuery] = useState('');
  const [sidePanel, setSidePanel] = useState<'project' | 'catalog'>('project');
  const [pickedFilter, setCheckFilter] = useState<Exclude<BuildStep, 'check'> | 'all'>('all');
  const [checkIndex, setCheckIndex] = useState(0);
  const [showDimensions, setShowDimensions] = useState(false);
  const [view3d, setView3d] = useState<View3DSettings>(defaultView3D);
  const [exportOpen, setExportOpen] = useState(false);
  /** Goes up when the Export menu asks the Schedule to print; 0 again on leaving it. */
  const [printRequest, setPrintRequest] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  /** On a phone one of these shows at a time. */
  const [pane, setPane] = useState<'panel' | 'plan' | 'details'>('plan');
  const [templateName, setTemplateName] = useState(`${project.name} template`);
  const [wallTypeId, setWallTypeId] = useState<string | null>(null);
  const [scene, setScene] = useState<'plan' | '3d'>('plan');
  const [cameraPose, setCameraPose] = useState<'orbit' | 'top'>('top');
  /** A walk through the building in 3D, starting in this room; Esc ends it. */
  const [walk, setWalk] = useState<WalkRequest | null>(null);
  /** Simulation mode in 3D: running, paused, or off. */
  const [simulating, setSimulating] = useState<'off' | 'running' | 'paused'>('off');
  const [simulation, setSimulation] = useState<SimulationSettings>(defaultSimulation);
  useEffect(() => setSimulation(loadSimulation()), []);
  const simulationShown = useMemo(() => ({ ...simulation, paused: simulating === 'paused' }), [simulation, simulating]);
  const changeSimulation = (next: SimulationSettings) => {
    setSimulation(next);
    saveSimulation(next);
  };
  useEffect(() => setView3d(loadView3D()), []);
  const changeView3d = (next: View3DSettings) => {
    setView3d(next);
    saveView3D(next);
  };
  const [menu, setMenu] = useState<{ x: number; y: number; title?: string; items: MenuEntry[] } | null>(null);
  const [nameFocus, setNameFocus] = useState(0);
  // Every change to these comes with one to the project, so the buttons are drawn again.
  const past = useRef(history.past);
  const future = useRef(history.future);
  past.current = history.past;
  future.current = history.future;
  const [deleteAsked, setDeleteAsked] = useState(false);
  /** Said for a while after an edit that took more than what was deleted. */
  const [editNotice, setEditNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!editNotice) return;
    const timer = window.setTimeout(() => setEditNotice(null), 12000);
    return () => window.clearTimeout(timer);
  }, [editNotice]);
  const edit = (next: Project) => {
    history.past.push(project);
    history.past.splice(0, history.past.length - 40);
    history.future.length = 0;
    setEditNotice(removedSpacesNote(project, next));
    // New items get the next free tag (SD-7, EF-2); tags already set stay as they are.
    onChange(refreshSystemNames(assignTags(next)));
  };
  // A project opened without tags (a new template project, or one saved before tags) is numbered once.
  useEffect(() => {
    const tagged = assignTags(project);
    if (tagged !== project) onChange(tagged);
  }, [project, onChange]);
  /** A system made for a dropped duct. If the user leaves the duct tool before drawing anything, it goes again. */
  const pendingSystem = useRef<{ id: string; before: Project } | null>(null);
  const latestProject = useRef(project);
  latestProject.current = project;
  const latestOnChange = useRef(onChange);
  latestOnChange.current = onChange;
  useEffect(() => {
    const pending = pendingSystem.current;
    if (!pending || (tool.kind === 'duct' && tool.systemId === pending.id)) return;
    pendingSystem.current = null;
    // Leaving the duct tool commits the run being drawn in this same render, so look once that edit has landed.
    window.setTimeout(() => {
      const current = latestProject.current;
      if (!current.systems.some(system => system.id === pending.id)) return;
      const used =
        current.equipment.some(item => item.systemId === pending.id) ||
        (current.ducts ?? []).some(run => run.systemId === pending.id) ||
        (current.ductNodes ?? []).some(node => node.systemId === pending.id);
      if (used) return;
      if (past.current[past.current.length - 1] === pending.before) past.current.pop();
      latestOnChange.current(removeSystem(current, pending.id));
    }, 0);
  }, [tool]);
  const undo = () => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(project);
    setEditNotice(null);
    onChange(prev);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(project);
    setEditNotice(null);
    onChange(next);
  };
  const actions = useRef({ view, selection, onChange: edit, setSelection, setTool, undo, redo });
  actions.current = { view, selection, onChange: edit, setSelection, setTool, undo, redo };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const materials = useMemo(() => allMaterials(), [databases, project.constructions]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const assemblies = useMemo(() => allAssemblies(), [databases, project.constructions]);
  /** The Catalogue row the inspector shows, until something in the project is picked or the Catalogue is left. */
  const leaveCatalogue = () => setSelection(current => (current.kind === 'catalog' ? { kind: 'project' } : current));
  const changeStep = (next: BuildStep) => {
    setStep(next);
    leaveCatalogue();
    setView('model');
    setLayersOpen(false);
    if (next !== 'spaces') {
      setWallTypeId(null);
      setShowDimensions(false);
    }
    setTool(current => {
      const owner = toolStep(current);
      return owner && owner !== next ? { kind: 'select' } : current;
    });
  };
  /** The optional phase. Turning it off deletes nothing: its items are in Spaces and Loads again. */
  const setFixturesPhase = (on: boolean) => {
    edit({ ...project, fixturesPhase: on });
    if (on) {
      changeStep('fixtures');
      setSidePanel('catalog');
    } else if (step === 'fixtures') changeStep('spaces');
  };
  /** From the Library: the Catalogue, at one database's items. */
  const showDatabase = (databaseId: string, phase: 'spaces' | 'systems') => {
    changeStep(phase);
    setSidePanel('catalog');
    setQuery('');
    setSpaceQuery('');
    setCatalogFamily('all');
    setCatalogSource(databaseId);
  };
  const select = (next: Selection) => {
    setSelection(next);
    const target = stepForSelection(project, next);
    // Selecting an item always moves to the phase that owns it (Check keeps its issue list open).
    // Without a phase of their own, fixtures are placed and moved in Spaces as well as in Loads.
    const stays = step === 'spaces' && !project.fixturesPhase && next.kind === 'load' && isFixtureLoad((project.loads ?? []).find(item => item.id === next.id)?.loadId ?? '');
    if (target && step !== 'check' && target !== step && !stays) changeStep(target);
  };
  const openAirChart = (id: string) => {
    setAirChartId(id);
    setView('model');
  };
  const chartUnit = (() => {
    if (!airChartId) return undefined;
    const selectedId = selection.kind === 'equipment' ? selection.id : selection.kind === 'section' || selection.kind === 'unit-duct' ? selection.equipmentId : null;
    const selected = selectedId ? project.equipment.find(item => item.id === selectedId) : undefined;
    if (selected && getProduct(selected.catalogId)?.unit) return selected;
    return project.equipment.find(item => item.id === airChartId);
  })();
  const pathRunIds = useMemo(() => {
    if (!pathsShown) return undefined;
    const id = selection.kind === 'equipment' ? selection.id : selection.kind === 'section' ? selection.equipmentId : null;
    const item = id ? project.equipment.find(entry => entry.id === id) : undefined;
    const fan = item ? fanOf(project, item) : null;
    return fan ? new Set(fan.paths.flatMap(port => port.runIds)) : undefined;
  }, [pathsShown, selection, project]);
  const catalogPick = { token: selection.kind === 'catalog' ? selection.token : null, pick: (token: string) => setSelection({ kind: 'catalog', token }) };
  const soleInterface = (roomId: string, anchor: string) => {
    const matches = interfaceTargets(project.rooms).filter(target => target.sides.some(side => side.roomId === roomId && side.anchor === anchor));
    return matches.length === 1 ? matches[0] : null;
  };
  const paintWall = (next: Selection, typeId: string) => {
    // A wall kind, or a wall construction.
    const wall = getAssembly(WALL_TYPES.find(item => item.id === typeId)?.assemblyId ?? typeId);
    if (wall?.category !== 'wall') return false;
    if (next.kind === 'surface' && next.face === 'walls') {
      if (next.wallFace) {
        const sole = soleInterface(next.roomId, `f:${next.wallFace}`);
        edit(sole ? setInterfaceAssembly(project, sole.key, wall.id, assemblies) : setWallAssembly(project, next.roomId, next.wallFace, wall.id, assemblies));
      }
      if (next.edge != null) {
        const sole = soleInterface(next.roomId, `e:${next.edge}`);
        edit(sole ? setInterfaceAssembly(project, sole.key, wall.id, assemblies) : setEdgeAssembly(project, next.roomId, next.edge, wall.id, assemblies));
      }
      setSelection(next);
      return true;
    }
    if (next.kind === 'interface') {
      const hit = findInterface(project.rooms, next.key);
      const side = hit && hit.sides.length === 1 ? hit.sides[0] : undefined;
      edit(setInterfaceAssembly(project, next.key, wall.id, assemblies));
      if (side?.anchor.startsWith('f:')) {
        const face = side.anchor.slice(2);
        if (face === 'px' || face === 'nx' || face === 'py' || face === 'ny') {
          setSelection({ kind: 'surface', roomId: side.roomId, face: 'walls', wallFace: face });
          return true;
        }
      }
      if (side?.anchor.startsWith('e:')) {
        const edge = Number(side.anchor.slice(2));
        if (Number.isInteger(edge) && edge >= 0) {
          setSelection({ kind: 'surface', roomId: side.roomId, face: 'walls', edge });
          return true;
        }
      }
      select(next);
      return true;
    }
    return false;
  };
  /** A floor, ceiling or roof on the space here, or a door or window construction on one that is there. */
  const dropStackup = (assemblyId: string, at: { xM: number; yM: number } | { roomId: string; openingId: string } | { roomId: string }): string | void => {
    const assembly = getAssembly(assemblyId);
    if (!assembly) return 'That construction is no longer in the Library.';
    if ('openingId' in at) {
      edit(setOpeningAssembly(project, at.roomId, at.openingId, assembly));
      setSelection({ kind: 'opening', roomId: at.roomId, id: at.openingId });
      return;
    }
    const room = 'roomId' in at ? project.rooms.find(item => item.id === at.roomId) : roomAtPoint(project.rooms, at.xM, at.yM);
    if (!room) return `Drop the ${assembly.category} in a space.`;
    const next = setFaceAssembly(project, room.id, assembly);
    if (next === project) return 'That construction does not go on a space.';
    edit(next);
    setSelection({ kind: 'surface', roomId: room.id, face: assembly.category === 'floor' ? 'floor' : 'ceiling' });
  };
  const chooseView = (next: Selection) => {
    if (wallTypeId && paintWall(next, wallTypeId)) return;
    select(next);
  };
  useEffect(() => {
    if (view !== 'schedule') setPrintRequest(0);
  }, [view]);
  useEffect(() => {
    if (scene === '3d' && view === 'model') return;
    setWalk(null);
    setSimulating('off');
  }, [scene, view]);
  const validation = useMemo(() => validateModel(projectToBuildingModel(project)), [project]);
  /** Duct clashes in the 3D model: listed in Check and marked in the Plan and 3D views. */
  const sceneFound = useMemo(() => sceneChecks(project), [project]);
  const clashes = sceneFound.clashes;
  const clashRuns = useMemo(() => new Set(clashes.flatMap(clash => (clash.kind === 'duct' ? [clash.runId, clash.otherId] : [clash.runId]))), [clashes]);
  const checks = useMemo(() => {
    const geometry = validation.issues.flatMap(issue =>
      // Check says these two itself, with the wall's name.
      (issue.severity === 'error' || issue.severity === 'warning') && issue.code !== 'room-overlap' && issue.code !== 'opening-span'
        ? [{
            id: `${issue.code}-${issue.subjectId ?? ''}-${issue.message}`,
            severity: issue.severity,
            message: issue.message,
            selection: selectionForSubject(project, issue.subjectId),
          }]
        : [],
    );
    return buildChecks(project, geometry, sceneFound);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- databases: newer data for imported items.
  }, [project, validation, sceneFound, databases]);
  const airBalance = buildingAir(project);
  const checkFilter = pickedFilter === 'fixtures' && !project.fixturesPhase ? 'all' : pickedFilter;
  const visibleChecks = checks.filter(issue => checkFilter === 'all' || issue.step === checkFilter);

  useEffect(() => {
    setSelection({ kind: 'project' });
    setTool({ kind: 'select' });
    setStep('spaces');
    setView('model');
    setFitToken(token => token + 1);
    setTemplateName(`${project.name} template`);
    setExpandedUnits(new Set());
    setEditNotice(null);
  }, [project.id]);

  useEffect(() => {
    if (selection.kind === 'room' && !project.rooms.some(room => room.id === selection.id)) setSelection({ kind: 'project' });
    if (selection.kind === 'equipment' && !project.equipment.some(item => item.id === selection.id)) setSelection({ kind: 'project' });
    if (selection.kind === 'system' && !project.systems.some(item => item.id === selection.id)) setSelection({ kind: 'project' });
    if (selection.kind === 'opening') {
      const room = project.rooms.find(item => item.id === selection.roomId);
      if (!room || !room.openings.some(item => item.id === selection.id)) setSelection({ kind: 'project' });
    }
    if (selection.kind === 'surface' && !project.rooms.some(room => room.id === selection.roomId)) {
      setSelection({ kind: 'project' });
    }
    if (selection.kind === 'interface' && !findInterface(project.rooms, selection.key)) setSelection({ kind: 'project' });
    if (selection.kind === 'wallRun' && !(project.wallRuns ?? []).some(run => run.id === selection.id)) setSelection({ kind: 'project' });
    if (selection.kind === 'wallOpening') {
      const run = (project.wallRuns ?? []).find(item => item.id === selection.wallId);
      if (!run || !run.openings.some(item => item.id === selection.id)) setSelection({ kind: 'project' });
    }
    if (selection.kind === 'duct' && !(project.ducts ?? []).some(run => run.id === selection.id)) setSelection({ kind: 'project' });
    if (selection.kind === 'load' && !(project.loads ?? []).some(item => item.id === selection.id)) setSelection({ kind: 'project' });
    if (selection.kind === 'outdoor' && !(project.outdoor ?? []).some(item => item.id === selection.id)) setSelection({ kind: 'project' });
  }, [project, selection]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const current = actions.current;
      // A window over the app has the keys.
      if (windowOpen()) return;
      const target = event.target as HTMLElement | null;
      // Undo in a field is the browser's: it takes back the typing, not the project.
      const typing = !!target && (target.tagName === 'TEXTAREA' || target.isContentEditable || (target instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'button'].includes(target.type)));
      if (typing && (event.ctrlKey || event.metaKey)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) current.redo();
        else current.undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        current.redo();
        return;
      }
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if (event.key === 'Escape') {
        current.setTool({ kind: 'select' });
        setWallTypeId(null);
      }
      // The Library doesn't show what is selected.
      // The delete key of a Mac is Backspace.
      if ((event.key !== 'Delete' && event.key !== 'Backspace') || (current.view !== 'model' && current.view !== 'schedule')) return;
      if (current.selection.kind === 'room') {
        current.onChange(removeRoom(project, current.selection.id));
        current.setSelection({ kind: 'project' });
      } else if (current.selection.kind === 'equipment') {
        current.onChange(removeEquipment(project, current.selection.id));
        current.setSelection({ kind: 'project' });
      } else if (current.selection.kind === 'opening') {
        current.onChange(removeOpening(project, current.selection.roomId, current.selection.id));
        current.setSelection({ kind: 'room', id: current.selection.roomId });
      } else if (current.selection.kind === 'wallRun') {
        current.onChange(removeWallRun(project, current.selection.id));
        current.setSelection({ kind: 'project' });
      } else if (current.selection.kind === 'wallOpening') {
        current.onChange(removeWallRunOpening(project, current.selection.wallId, current.selection.id));
        current.setSelection({ kind: 'wallRun', id: current.selection.wallId });
      } else if (current.selection.kind === 'duct') {
        current.onChange(removeDuct(project, current.selection.id));
        current.setSelection({ kind: 'project' });
      } else if (current.selection.kind === 'point') {
        current.onChange(removeControlPoint(project, current.selection.id));
        current.setSelection({ kind: 'project' });
      } else if (current.selection.kind === 'load') {
        current.onChange(removeLoad(project, current.selection.id));
        current.setSelection({ kind: 'project' });
      } else if (current.selection.kind === 'outdoor') {
        current.onChange(removeOutdoor(project, current.selection.id));
        current.setSelection({ kind: 'project' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [project]);

  const customTemplate = templates.find(item => item.id === project.createdFrom.templateId);

  const placeOpening = (roomId: string, kind: 'door' | 'window', wall: WallRef, offsetM?: number, assemblyId?: string) => {
    const next = placeOpeningOnRoom(project, roomId, kind, wall, offsetM, assemblyId);
    if (next === project) return;
    const openings = next.rooms.find(item => item.id === roomId)!.openings;
    edit(next);
    select({ kind: 'opening', roomId, id: openings[openings.length - 1].id });
  };
  const startWalk = (roomId: string | null, full = false) => {
    setView('model');
    setTool({ kind: 'select' });
    setWallTypeId(null);
    setLayersOpen(false);
    setCameraPose('orbit');
    setScene('3d');
    setWalk({ roomId, full });
  };
  const renameSelection = (next: Selection) => {
    setSelection(next);
    setNameFocus(token => token + 1);
  };
  /** Add a door or window to a wall: where it was clicked, or in its middle, or as near as there is room. */
  const wallMenu = (roomId: string, wall: WallRef, middleM: number | undefined, at: { xM: number; yM: number } | undefined): MenuEntry[] => {
    const room = project.rooms.find(item => item.id === roomId);
    const line = room && wallLineOf(room, wall);
    if (!line) return [];
    const along = at ? (at.xM - line.x0) * line.dx + (at.yM - line.y0) * line.dy : middleM;
    return (['door', 'window'] as const).map(kind => {
      const from = along == null ? undefined : along - openingWidth(kind, project.units) / 2;
      const full = freeSpotOnWall(project, roomId, kind, wall, from) == null;
      return { id: kind, label: `Add ${kind}`, disabled: full, detail: full ? 'No room left on this wall' : undefined, run: () => placeOpening(roomId, kind, wall, from) };
    });
  };
  const menuItems = (next: Selection, at?: { xM: number; yM: number }): MenuEntry[] => {
    if (next.kind === 'project') {
      return [
        { id: 'rename', label: 'Rename', run: () => renameSelection(next) },
        { id: 'delete', label: 'Delete project', danger: true, run: () => setDeleteAsked(true) },
      ];
    }
    if (next.kind === 'room') {
      return [
        { id: 'rename', label: 'Rename', run: () => renameSelection(next) },
        { id: 'walk', label: 'Walk in here', detail: 'In 3D, with W A S D and the mouse', run: () => startWalk(next.id) },
        { id: 'delete', label: 'Delete', danger: true, run: () => { edit(removeRoom(project, next.id)); setSelection({ kind: 'project' }); } },
      ];
    }
    if (next.kind === 'surface' && next.face === 'walls') {
      if (next.edge != null) return wallMenu(next.roomId, { edge: next.edge }, undefined, at);
      return next.wallFace ? wallMenu(next.roomId, { face: next.wallFace }, undefined, at) : [];
    }
    if (next.kind === 'interface') {
      const side = findInterface(project.rooms, next.key)?.sides[0];
      const wall = side && anchorWall(side.anchor);
      return side && wall ? wallMenu(side.roomId, wall, (side.startM + side.endM) / 2, at) : [];
    }
    if (next.kind === 'opening') {
      const opening = next;
      return [{
        id: 'delete',
        label: 'Delete',
        danger: true,
        run: () => { edit(removeOpening(project, opening.roomId, opening.id)); setSelection({ kind: 'room', id: opening.roomId }); },
      }];
    }
    if (next.kind === 'equipment') {
      return [{ id: 'delete', label: 'Delete', danger: true, run: () => { edit(removeEquipment(project, next.id)); setSelection({ kind: 'project' }); } }];
    }
    if (next.kind === 'wallRun') {
      return [{ id: 'delete', label: 'Delete', danger: true, run: () => { edit(removeWallRun(project, next.id)); setSelection({ kind: 'project' }); } }];
    }
    if (next.kind === 'wallOpening') {
      return [{ id: 'delete', label: 'Delete', danger: true, run: () => { edit(removeWallRunOpening(project, next.wallId, next.id)); setSelection({ kind: 'wallRun', id: next.wallId }); } }];
    }
    if (next.kind === 'duct') {
      return [
        { id: 'branch', label: 'Draw branch', detail: 'Click on this run where the branch starts', run: () => armBranch(next.id) },
        { id: 'delete', label: 'Delete', danger: true, run: () => { edit(removeDuct(project, next.id)); setSelection({ kind: 'project' }); } },
      ];
    }
    if (next.kind === 'load') {
      return [{ id: 'delete', label: 'Delete', danger: true, run: () => { edit(removeLoad(project, next.id)); setSelection({ kind: 'project' }); } }];
    }
    if (next.kind === 'point') {
      return [{ id: 'delete', label: 'Delete', danger: true, run: () => { edit(removeControlPoint(project, next.id)); setSelection({ kind: 'project' }); } }];
    }
    if (next.kind === 'outdoor') {
      return [
        {
          id: 'duplicate',
          label: 'Duplicate',
          run: () => {
            const made = duplicateOutdoor(project, next.id);
            edit(made.project);
            if (made.id) select({ kind: 'outdoor', id: made.id });
          },
        },
        { id: 'delete', label: 'Delete', danger: true, run: () => { edit(removeOutdoor(project, next.id)); setSelection({ kind: 'project' }); } },
      ];
    }
    if (next.kind === 'system') {
      return [
        { id: 'rename', label: 'Rename', run: () => renameSelection(next) },
        { id: 'delete', label: 'Delete', danger: true, run: () => { edit(removeSystem(project, next.id)); setSelection({ kind: 'project' }); } },
      ];
    }
    return [];
  };
  const openMenu = (selection: Selection, x: number, y: number, at?: { xM: number; yM: number }) => {
    if (selection.kind === 'surface' && selection.face !== 'walls') return;
    const items = menuItems(selection, at);
    if (items.length === 0) return;
    select(selection);
    setMenu({ x, y, items });
  };
  const addSystemOfKind = (kind: (typeof SYSTEM_KINDS)[number]['id']) => {
    const next = addSystem(project, kind);
    const created = next.systems[next.systems.length - 1];
    const name = SYSTEM_KINDS.find(item => item.id === kind)?.label ?? 'New system';
    edit(updateSystem(next, created.id, { name, autoName: true }));
    setSelection({ kind: 'system', id: created.id });
  };
  const openSystemMenu = (x: number, y: number) => {
    setMenu({
      x,
      y,
      items: SYSTEM_KINDS.map(kind => ({ id: kind.id, label: kind.label, run: () => addSystemOfKind(kind.id) })),
    });
  };
  const armDuct = (
    catalogId: string,
    preset?: { systemId: string; service: DuctService; widthM?: number; heightM?: number | null },
    systemList: Project['systems'] = project.systems,
  ) => {
    const product = getDuctProduct(catalogId) ?? DUCT_CATALOG[0];
    const systems = systemsForProduct(product, systemList);
    const currentId = preset?.systemId ?? (tool.kind === 'duct' ? tool.systemId : selection.kind === 'system' ? selection.id : '');
    const system = systems.find(item => item.id === currentId) ?? systems[0];
    const services = system ? servicesFor(product, system.kind) : [];
    const keep = tool.kind === 'duct' && tool.catalogId === product.id;
    const service = preset && services.includes(preset.service) ? preset.service : keep && services.includes(tool.service) ? tool.service : services[0] ?? 'supply';
    const presetSize = preset?.widthM != null ? product.sizes?.find(size => Math.abs(size.widthM - preset.widthM!) < 0.002) : undefined;
    const listed = presetSize ?? product.sizes?.find(size => keep && Math.abs(size.widthM - tool.widthM) < 0.002) ?? product.sizes?.[0];
    const widthM = presetSize?.widthM ?? (preset?.widthM != null && !product.sizes ? preset.widthM : listed?.widthM ?? (keep ? tool.widthM : product.defaultWidthIn * 0.0254));
    const heightM = product.shape === 'rect' ? (preset?.heightM ?? (keep && tool.heightM ? tool.heightM : (product.defaultHeightIn ?? 12) * 0.0254)) : null;
    const next = { kind: 'duct' as const, catalogId: product.id, systemId: system?.id ?? '', service, shape: product.shape, widthM, heightM };
    setTool(next);
    setView('model');
    if (step !== 'check') setStep('systems');
    return next;
  };
  /** Right-click "Draw branch": the duct tool set to the run's system, air, product and size. Click the run to tee off it. */
  const armBranch = (runId: string) => {
    const run = (project.ducts ?? []).find(item => item.id === runId);
    if (!run) return;
    armDuct(run.catalogId, { systemId: run.systemId, service: run.service, widthM: run.widthM, heightM: run.heightM });
  };
  /**
   * A duct dropped from the catalogue: on a run it starts a branch, by an open connection it starts there, and
   * otherwise it runs in the nearest system that can carry it, or a new one. Returns why when it can't start.
   */
  const beginDuctAt = (catalogId: string, point: { xM: number; yM: number }): { tool: Extract<EditorTool, { kind: 'duct' }>; start: DuctDraftPoint | null } | string => {
    const product = getDuctProduct(catalogId);
    if (!product) return 'Unknown duct type.';
    const branch = runUnder(project, point.xM, point.yM, 0.4);
    const branchSystem = branch ? project.systems.find(item => item.id === branch.run.systemId) : undefined;
    if (branch && branchSystem) {
      const own = ductPairAllowed(product, branchSystem.kind, branch.run.service);
      const tool = armDuct(own ? product.id : branch.run.catalogId, {
        systemId: branchSystem.id,
        service: branch.run.service,
        ...(own && product.id !== branch.run.catalogId ? {} : { widthM: branch.run.widthM, heightM: branch.run.heightM }),
      });
      return { tool, start: { x: Number(branch.x.toFixed(4)), y: Number(branch.y.toFixed(4)), splitDuctId: branch.run.id } };
    }
    const port = openPorts(project)
      .map(hit => ({ hit, distance: Math.hypot(hit.x - point.xM, hit.y - point.yM) }))
      .filter(entry => entry.distance <= 0.6)
      .sort((a, b) => a.distance - b.distance)[0]?.hit;
    if (port) {
      const item = project.equipment.find(entry => entry.id === port.equipmentId);
      const owner = item?.systemId ? project.systems.find(entry => entry.id === item.systemId) : undefined;
      let base = project;
      let system = owner;
      if (!system && item) {
        const itemProduct = getProduct(item.catalogId);
        const kind = (itemProduct ? systemKindsFor(itemProduct, packages) : []).find(entry => streamFor(entry, port.service)) ?? ductStart(catalogId)?.kind;
        if (kind) {
          const made = createSystemAt(project, kind, { xM: item.xM, yM: item.yM });
          base = updateEquipment(made.project, item.id, { systemId: made.system.id });
          system = made.system;
          edit(base);
        }
      }
      if (system) {
        const fit = ductPairAllowed(product, system.kind, port.service) ? product : DUCT_CATALOG.find(entry => ductPairAllowed(entry, system!.kind, port.service));
        if (fit) {
          const tool = armDuct(fit.id, { systemId: system.id, service: port.service }, base.systems);
          return { tool, start: { x: Number(port.x.toFixed(4)), y: Number(port.y.toFixed(4)), equipmentId: port.equipmentId, portId: port.portId } };
        }
      }
    }
    const fitting = systemsForProduct(product, project.systems);
    if (fitting.length > 0) {
      const current = tool.kind === 'duct' ? tool.systemId : selection.kind === 'system' ? selection.id : targetSystemId;
      const nearest = fitting.find(item => item.id === current) ?? [...fitting].sort((a, b) => systemDistance(project, a.id, point.xM, point.yM) - systemDistance(project, b.id, point.xM, point.yM))[0];
      return { tool: armDuct(product.id, { systemId: nearest.id, service: tool.kind === 'duct' && tool.systemId === nearest.id ? tool.service : servicesFor(product, nearest.kind)[0] }), start: null };
    }
    const fresh = ductStart(product.id);
    if (!fresh) return `${product.name} has no air type it can carry.`;
    const made = createSystemAt(project, fresh.kind, point);
    pendingSystem.current = { id: made.system.id, before: project };
    edit(made.project);
    return { tool: armDuct(product.id, { systemId: made.system.id, service: fresh.service }, made.project.systems), start: null };
  };
  const pickTool = (kind: ToolKind) => {
    if (kind === 'duct' || kind === 'load' || kind === 'place' || kind === 'door' || kind === 'window') return;
    setWallTypeId(null);
    setTool({ kind });
  };
  const runFix = (issue: CheckIssue) => {
    if (issue.fix.kind === 'hop') {
      const hopped = hopUnder(project, issue.fix.runId, issue.fix.otherId, { x: issue.fix.x, y: issue.fix.y });
      if (!hopped) return;
      edit(hopped.project);
      select({ kind: 'duct', id: hopped.runId });
      return;
    }
    if (issue.fix.kind === 'items') {
      edit(updateItems(project, issue.fix.items));
      return;
    }
    if (issue.fix.kind === 'room') {
      edit(assignEquipmentRoom(project, issue.fix.equipmentId, issue.fix.roomId));
      return;
    }
    if (issue.fix.kind === 'thermostat') {
      const made = addThermostat(project, issue.fix.equipmentId);
      if (made) {
        edit(made.project);
        setSelection(made.selection);
        return;
      }
    }
    if (issue.selection) select(issue.selection);
  };
  /** A sensor or valve, dropped on the plan or in 3D. Returns why when it can't go there. */
  const placeControl = (id: string, at: { xM: number; yM: number }, on?: Selection): string | void => {
    const drop = controlDrop(project, id, at, on);
    if (!drop.ok) return `${drop.text}.`;
    const made = drop.project();
    edit(made.project);
    setLayers(current => (current.controls ? current : { ...current, controls: true }));
    setSelection(made.selection);
  };
  /** Put one catalogue item on the plan in a system, or in none. */
  const putEquipment = (base: Project, product: CatalogProduct, point: { xM: number; yM: number }, systemId: string | null) => {
    const placed = constrainEquipmentPosition(base.rooms, { catalogId: product.id, yawDeg: 0, roomId: null }, point.xM, point.yM);
    const item = { ...buildPlacement(product, placed.room, { xM: placed.xM, yM: placed.yM }), systemId };
    edit({ ...base, equipment: [...base.equipment, item] });
    setLastProductId(product.id);
    select({ kind: 'equipment', id: item.id });
  };
  /** The unit (or fan) alone, heading a new system of its kind. */
  const placeAlone = (product: CatalogProduct, point: { xM: number; yM: number }) => {
    const made = createSystemAt(project, systemKindsFor(product, packages)[0] ?? 'other', point);
    putEquipment(made.project, product, point, made.system.id);
  };
  const chosenSystemId = () => (targetSystemId && project.systems.some(system => system.id === targetSystemId) ? targetSystemId : null);
  /**
   * Equipment dropped on the plan. Terminals join the nearest system that carries their air; fans and hoods join
   * a system of their kind nearby; units start their own system and offer a pregenerated one. Alt drops it alone.
   * Returns a note for the cursor when the item could not join anything.
   */
  const placeEquipment = (point: { xM: number; yM: number }, catalogId: string, at?: { clientX: number; clientY: number; alt?: boolean }): string | void => {
    const product = getProduct(catalogId);
    if (!product) return;
    const role = dropRole(product);
    const chosen = chosenSystemId();
    if (at?.alt || role === 'free') {
      putEquipment(project, product, point, at?.alt ? null : chosen);
      return;
    }
    if (chosen) {
      putEquipment(project, product, point, chosen);
      return;
    }
    if (role !== 'unit') {
      const target = joinTarget(project, product, point, packages);
      if (target) {
        putEquipment(project, product, point, target.id);
        return;
      }
      if (role === 'member') {
        putEquipment(project, product, point, null);
        return 'Placed without a system: none carries this air yet. Drop a unit or a system template first.';
      }
    }
    const offers = packagesFor(product, packages).slice(0, 4);
    if (offers.length === 0) {
      placeAlone(product, point);
      return;
    }
    setMenu({
      x: at?.clientX ?? window.innerWidth / 2,
      y: at?.clientY ?? window.innerHeight / 2,
      title: `Place ${product.model}`,
      items: [
        ...offers.map(({ pack, memberKey }) => ({
          id: `pack:${pack.id}`,
          label: `Pregenerated system: ${pack.name}`,
          detail: packageSummary(pack),
          run: () => {
            const laid = packageAround(pack, memberKey, product, point);
            placePackage(laid.drop, laid.pack);
          },
        })),
        { id: 'alone', label: `${product.model} only, in a new system`, detail: 'Add terminals and ducts yourself.', run: () => placeAlone(product, point) },
      ],
    });
  };
  const placePackage = (point: { xM: number; yM: number }, packageOrId: string | SystemPackage) => {
    const before = new Set(project.systems.map(system => system.id));
    const placed = applySystemPackage(project, packageOrId, point);
    if (placed === project) return;
    // Systems dropped from a template are named by kind and the spaces they serve, numbered when taken.
    const next = refreshSystemNames({
      ...placed,
      systems: placed.systems.map(system => (before.has(system.id) ? system : { ...system, autoName: true })),
    });
    edit(next);
    const created = next.systems.find(system => !before.has(system.id));
    setScene('plan');
    setView('model');
    if (step !== 'check') setStep('systems');
    if (created) select({ kind: 'system', id: created.id });
  };
  const placeLoad = (point: { xM: number; yM: number }, id: string): string | void => {
    if (project.rooms.length === 0) return 'Add a space first. Loads sit inside a space.';
    const next = addLoad(project, id, point);
    if (next === project) return 'Drop inside a space. Loads sit inside a space.';
    const created = (next.loads ?? [])[(next.loads ?? []).length - 1];
    edit(next);
    // A fixture dropped in Spaces or its own phase stays there: it is not in `project` yet for select() to see.
    if (created && isFixtureLoad(id)) setSelection({ kind: 'load', id: created.id });
    else if (created) select({ kind: 'load', id: created.id });
  };
  /** A site item, dropped, clicked or drawn. An area tool is done after one; an object tool places the next. */
  const placeOutdoor = (point: { xM: number; yM: number }, kind: string, size?: { lengthM: number; widthM: number }) => {
    const made = addOutdoor(project, kind, point, size);
    if (!made.id) return;
    edit(made.project);
    setLayers(current => (current.site ? current : { ...current, site: true }));
    if (tool.kind === 'outdoor' && getOutdoorProduct(kind)?.form === 'area') setTool({ kind: 'select' });
    select({ kind: 'outdoor', id: made.id });
  };
  const armOutdoor = (kind: string) => {
    setWallTypeId(null);
    setTool(current => (current.kind === 'outdoor' && current.outdoorId === kind ? { kind: 'select' } : { kind: 'outdoor', outdoorId: kind }));
  };
  const addSurroundings = () => {
    edit({ ...project, outdoor: [...(project.outdoor ?? []), ...defaultSurroundings(project)] });
    setLayers(current => (current.site ? current : { ...current, site: true }));
  };
  /** What a catalogue drop at this point will do, for the hint at the cursor. Walls and openings are PlanView's. */
  const describeDrop = (drag: CatalogDrag, point: { xM: number; yM: number }, alt: boolean): DropHint | null => {
    const nameOf = (id: string | null | undefined) => project.systems.find(system => system.id === id)?.name ?? 'system';
    if (drag.kind === 'control') {
      const drop = controlDrop(project, drag.id, point);
      return { text: drop.text, warn: !drop.ok };
    }
    if (drag.kind === 'equipment') {
      const product = getProduct(drag.id);
      if (!product) return null;
      const role = dropRole(product);
      const chosen = chosenSystemId();
      if (role === 'free') return { text: chosen ? `${product.model} · into ${nameOf(chosen)}` : `${product.model} · no air system needed` };
      if (alt) return { text: `${product.model} · without a system` };
      if (chosen) return { text: `Into ${nameOf(chosen)}`, systemId: chosen };
      if (role !== 'unit') {
        const target = joinTarget(project, product, point, packages);
        if (target) return { text: `Joins ${target.name}`, systemId: target.id };
        if (role === 'member') return { text: 'No system carries this air yet', warn: true };
      }
      const kind = systemKindsFor(product, packages)[0] ?? 'other';
      const label = SYSTEM_KINDS.find(item => item.id === kind)?.label.toLowerCase() ?? 'system';
      return { text: packagesFor(product, packages).length > 0 ? `New ${label} system · pick a layout on drop` : `New ${label} system` };
    }
    if (drag.kind === 'package') {
      const pack = packages.find(item => item.id === drag.id);
      return { text: pack ? `Places ${pack.name}` : 'Places the system template' };
    }
    if (drag.kind === 'outdoor') return { text: getOutdoorProduct(drag.id)?.name ?? 'Site item' };
    if (drag.kind === 'stackup') {
      const category = getAssembly(drag.id)?.category ?? 'floor';
      const room = roomAtPoint(project.rooms, point.xM, point.yM);
      return room ? { text: `${category === 'floor' ? 'Floor' : category === 'roof' ? 'Roof' : 'Ceiling'} of ${room.name}` } : { text: 'Drop in a space', warn: true };
    }
    if (drag.kind === 'load') {
      const room = roomAtPoint(project.rooms, point.xM, point.yM);
      return room ? { text: `Into ${room.name}` } : { text: project.rooms.length === 0 ? 'Add a space first' : 'Drop inside a space', warn: true };
    }
    if (drag.kind === 'duct') {
      const product = getDuctProduct(drag.id);
      if (!product) return null;
      const branch = runUnder(project, point.xM, point.yM, 0.4);
      const branchSystem = branch ? project.systems.find(item => item.id === branch.run.systemId) : undefined;
      if (branch && branchSystem) return { text: `Branch off ${branchSystem.name} · ${DUCT_SERVICE_LABEL[branch.run.service].toLowerCase()}`, systemId: branchSystem.id };
      const port = openPorts(project).find(hit => Math.hypot(hit.x - point.xM, hit.y - point.yM) <= 0.6);
      if (port) {
        const item = project.equipment.find(entry => entry.id === port.equipmentId);
        const model = item ? getProduct(item.catalogId)?.model : undefined;
        return { text: `From ${model ?? 'the unit'} · ${DUCT_SERVICE_LABEL[port.service].toLowerCase()}`, systemId: item?.systemId ?? null };
      }
      const fitting = systemsForProduct(product, project.systems);
      if (fitting.length > 0) {
        const nearest = [...fitting].sort((a, b) => systemDistance(project, a.id, point.xM, point.yM) - systemDistance(project, b.id, point.xM, point.yM))[0];
        return { text: `New run in ${nearest.name}`, systemId: nearest.id };
      }
      const fresh = ductStart(product.id);
      return fresh ? { text: `New ${SYSTEM_KINDS.find(item => item.id === fresh.kind)?.label.toLowerCase()} system` } : { text: 'This duct carries no air type', warn: true };
    }
    return null;
  };
  const stepCount = (id: BuildStep): string => {
    if (id === 'spaces') return `${project.rooms.length}`;
    if (id === 'fixtures') return `${(project.loads ?? []).length - heatLoads(project.loads ?? []).length}`;
    if (id === 'loads') return `${heatLoads(project.loads ?? []).length}`;
    if (id === 'systems') return `${project.equipment.length}`;
    if (id === 'controls') return `${points.length}`;
    return checks.length === 0 ? 'OK' : `${checks.length}`;
  };
  const toolHint = (): string => {
    if (tool.kind === 'wall') return 'Click to add points. Click the first point to close.';
    if (tool.kind === 'draw') return 'Drag to draw a rectangular space.';
    if (tool.kind === 'duct') return 'Click to bend the run. Esc finishes.';
    if (tool.kind === 'outdoor') {
      const product = getOutdoorProduct(tool.outdoorId);
      const name = product?.name.toLowerCase() ?? 'item';
      if (product?.form !== 'area') return `Click where each ${name} goes. Esc stops.`;
      return scene === 'plan' ? `Drag to draw the ${name}. Esc stops.` : `Click where the ${name} goes. Esc stops.`;
    }
    if (step === 'spaces') return selection.kind === 'outdoor' ? 'Drag to move it. Use its handles to turn and resize it.' : 'Drag a wall, door, or window onto a wall, and a floor, ceiling, or roof into a space.';
    if (step === 'fixtures') return 'Drag fixtures and furniture into a space.';
    if (step === 'loads') return 'Set climate, then drag loads into a space.';
    if (step === 'systems') return 'Drag equipment, a system template, or a duct onto the plan. Double-click a unit to open its internals.';
    if (step === 'controls') return 'Drag sensors into spaces and onto ducts, and valves onto units.';
    return checks.length === 0 ? 'No issues found.' : 'Select an issue on the left to see it on the plan.';
  };

  const points = pointsList(project);
  const loadTotals = sumLoads(project, project.loads ?? []);
  const site = siteOf(project);
  const siteGapsList = siteMissing(site);
  const siteCoolLabel =
    site.coolingDbC == null
      ? null
      : project.units === 'IP'
        ? `${formatNumber((site.coolingDbC * 9) / 5 + 32, 0)} °F`
        : `${formatNumber(site.coolingDbC, 1)} °C`;
  const siteHeatLabel =
    site.heatingDbC == null
      ? null
      : project.units === 'IP'
        ? `${formatNumber((site.heatingDbC * 9) / 5 + 32, 0)} °F`
        : `${formatNumber(site.heatingDbC, 1)} °C`;
  const wallType = wallTypeId ? WALL_TYPES.find(item => item.id === wallTypeId) : undefined;
  const steps = STEPS.filter(item => item.id !== 'fixtures' || project.fixturesPhase);
  const stepLabel = STEPS.find(item => item.id === step)?.label ?? '';
  const activeTool = (kind: ToolKind) => tool.kind === kind && !wallTypeId;
  const ductPorts = openPorts(project).map(hit => {
    const item = project.equipment.find(entry => entry.id === hit.equipmentId);
    const system = item?.systemId ? project.systems.find(entry => entry.id === item.systemId) : undefined;
    const stream = system ? streamFor(system.kind, hit.service) : null;
    const product = system && stream ? DUCT_CATALOG.find(entry => ductPairAllowed(entry, system.kind, hit.service)) : undefined;
    const equipment = item ? getProduct(item.catalogId) : undefined;
    return {
      hit,
      item,
      equipment,
      name: equipment?.model ?? 'Equipment',
      systemId: system?.id ?? '',
      systemName: system?.name ?? null,
      color: stream?.color ?? '#9aa6b0',
      service: stream?.label ?? DUCT_SERVICE_LABEL[hit.service],
      productId: product?.id ?? null,
    };
  });
  const finding = sidePanel === 'project' && projectQuery.trim() !== '';
  const showProject = sidePanel === 'project' && !finding;
  const searchCatalogue = (phase: Exclude<BuildStep, 'check'>, text: string) => {
    if (phase === 'spaces') setSpaceQuery(text);
    if (phase === 'fixtures') setFixtureQuery(text);
    if (phase === 'loads') {
      setLoadQuery(text);
      setLoadCategory('all');
    }
    if (phase === 'controls') setControlQuery(text);
    if (phase === 'systems') {
      setQuery(text);
      setCatalogFamily('all');
    }
    setSidePanel('catalog');
    if (phase !== step) changeStep(phase);
  };
  /** Which database the Catalogue lists, and the way to bring one in. */
  const fromFilter = (kind: string, count: (item: (typeof databases)[number]) => number) => {
    const on = databases.filter(item => !item.off && (count(item) > 0 || item.id === catalogSource));
    const builtinOn = isSourceOn(undefined);
    return (
      <div className="catalog-from">
        {on.length > 0 && (
          <label>
            <span>From</span>
            <select value={catalogSource} onChange={event => setCatalogSource(event.target.value)}>
              <option value="all">Everything</option>
              {builtinOn && <option value="builtin">Built in</option>}
              {on.map(item => (
                <option key={item.id} value={item.id}>
                  {item.name} ({count(item)})
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className="btn" title={`Open the Library to import a CSV or JSON file of your own ${kind}`} onClick={() => setView('library')}>
          {databases.length > 0 ? 'Import' : `Import your own ${kind}`}
        </button>
      </div>
    );
  };
  const otherPhases = (phase: Exclude<BuildStep, 'check'>, text: string) => <OtherPhases phase={phase} query={text} packages={packages} fixturesPhase={!!project.fixturesPhase} onGo={next => searchCatalogue(next, text)} />;
  const nextIssue = () => {
    if (visibleChecks.length === 0) return;
    const issue = visibleChecks[checkIndex % visibleChecks.length];
    if (issue.selection) setSelection(issue.selection);
    setCheckIndex(index => (index + 1) % visibleChecks.length);
  };

  return (
    <div className="studio">
      <header className="topbar">
        <div className="brand">
          <button type="button" className="btn ghost" onClick={onBack}>
            ‹ Projects
          </button>
          <span className="mark">HP</span>
          <ProjectName name={project.name} onRename={name => edit({ ...project, name })} />
        </div>
        <nav className="workspace-tabs" role="tablist" aria-label="Workspace">
          {CENTER_VIEWS.map(item => (
            <button key={item.id} type="button" role="tab" aria-selected={view === item.id} className={view === item.id ? 'active' : ''} onClick={() => setView(item.id)}>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="top-actions">
          <button type="button" className="btn ghost" onClick={undo} disabled={history.past.length === 0} title="Undo (Ctrl+Z)">
            Undo
          </button>
          <button type="button" className="btn ghost" onClick={redo} disabled={history.future.length === 0} title="Redo (Ctrl+Shift+Z)">
            Redo
          </button>
          <div className="menu">
            <button
              type="button"
              className="btn"
              aria-expanded={exportOpen}
              onClick={() => {
                setExportOpen(open => !open);
                setMoreOpen(false);
              }}
            >
              Export ▾
            </button>
            {exportOpen && (
              <div className="menu-panel">
                <button type="button" title="Everything in this project, to keep or to open in another browser" onClick={() => { saveProjectFile(project); setExportOpen(false); }}>
                  Project file
                </button>
                <button type="button" onClick={() => { exportSchedule(project, assemblies, materials, checks, 'xlsx'); setExportOpen(false); }}>
                  All schedules, Excel
                </button>
                <button type="button" onClick={() => { exportSchedule(project, assemblies, materials, checks, 'csv'); setExportOpen(false); }}>
                  All schedules, CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setView('schedule');
                    setExportOpen(false);
                    setPrintRequest(token => token + 1);
                  }}
                >
                  Print schedules
                </button>
              </div>
            )}
          </div>
          <div className="menu">
            <button
              type="button"
              className="btn ghost icon"
              aria-label="More"
              aria-expanded={moreOpen}
              onClick={() => {
                setMoreOpen(open => !open);
                setExportOpen(false);
              }}
            >
              ⋯
            </button>
            {moreOpen && (
              <div className="menu-panel">
                <button
                  type="button"
                  onClick={() => {
                    setSelection({ kind: 'project' });
                    setView('model');
                    setMoreOpen(false);
                  }}
                >
                  Project settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onDuplicate();
                  }}
                >
                  Duplicate project
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTemplateName(`${project.name} template`);
                    setTemplateOpen(true);
                    setMoreOpen(false);
                  }}
                >
                  Save as template
                </button>
                {customTemplate && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateTemplate();
                      setMoreOpen(false);
                    }}
                  >
                    Update template
                  </button>
                )}
              </div>
            )}
          </div>
          <HelpButton />
        </div>
      </header>
      {view === 'model' && (
        <nav className="step-bar" role="tablist" aria-label="Build steps">
          {steps.map((item, index) => (
            <Fragment key={item.id}>
              {index > 0 && <span className="step-sep" aria-hidden="true" />}
              <button type="button" role="tab" aria-selected={step === item.id} className={step === item.id ? 'active' : ''} onClick={() => changeStep(item.id)}>
                <span className="step-n">{index + 1}</span>
                <PhaseIcon phase={item.id} />
                <span className="step-label">{item.label}</span>
                <span className={`step-count${item.id === 'check' ? (checks.length > 0 ? ' warn' : ' ok') : ''}`}>{stepCount(item.id)}</span>
              </button>
              {item.id === 'spaces' && !project.fixturesPhase && (
                <button type="button" className="step-add" title="Add the optional Fixtures and furniture phase: toilets, sinks, tables, decor. Until then they are in Spaces." onClick={() => setFixturesPhase(true)}>
                  + Fixtures
                </button>
              )}
            </Fragment>
          ))}
        </nav>
      )}
      {view === 'model' && (
        <div className="pane-switch" role="group" aria-label="Show">
          {(['panel', 'plan', 'details'] as const).map(entry => (
            <button key={entry} type="button" className={pane === entry ? 'active' : ''} aria-pressed={pane === entry} onClick={() => setPane(entry)}>
              {entry === 'panel' ? 'Project' : entry === 'plan' ? (scene === '3d' ? '3D' : 'Plan') : 'Details'}
            </button>
          ))}
        </div>
      )}
      <div className={`studio-body${view === 'model' ? ` show-${pane}` : ' is-wide'}`} style={{ '--side-w': `${side.width}px` } as CSSProperties}>
        {view === 'model' && (
          <CatalogPick.Provider value={catalogPick}>
          <aside className="side" aria-label={`${stepLabel} panel`}>
            <div className="side-tabs" role="tablist" aria-label="Project and catalogue">
              <button type="button" role="tab" aria-selected={sidePanel === 'project'} className={sidePanel === 'project' ? 'active' : ''} onClick={() => {
                setSidePanel('project');
                leaveCatalogue();
              }}>
                Project
              </button>
              <button type="button" role="tab" aria-selected={sidePanel === 'catalog'} className={sidePanel === 'catalog' ? 'active' : ''} onClick={() => setSidePanel('catalog')}>
                Catalogue
              </button>
            </div>
            <div className="side-scroll">
              {sidePanel === 'project' && step !== 'check' && (
                <section className="panel-section is-search">
                  <SearchBox label="Find in this project" value={projectQuery} onChange={setProjectQuery} />
                </section>
              )}
              {finding && step !== 'check' && (
                <ProjectResults
                  project={project}
                  query={projectQuery}
                  phase={step}
                  selection={selection}
                  onSelect={select}
                  onContextMenu={openMenu}
                  onSearchCatalogue={() => searchCatalogue(step, projectQuery)}
                  loopColor={id => loopSwatch((project.plantLoops ?? []).find(loop => loop.id === id) ?? { fluid: '', supplyC: null })}
                />
              )}
              {showProject && step === 'spaces' && (
                <section className="panel-section">
                  <header className="panel-head">
                    <h3>
                      <PhaseIcon phase="spaces" />
                      Spaces
                    </h3>
                    <div className="panel-actions">
                      <button type="button" className="panel-btn" onClick={() => pickTool('draw')}>
                        + Draw
                      </button>
                      <button type="button" className={`panel-btn${showDimensions ? ' active' : ''}`} aria-pressed={showDimensions} onClick={() => setShowDimensions(value => !value)}>
                        + By size
                      </button>
                    </div>
                  </header>
                  {showDimensions && (
                    <DimensionForm
                      units={project.units}
                      onCreate={(lengthM, widthM, heightM) => {
                        const originX = project.rooms.reduce((max, room) => Math.max(max, room.xM + room.lengthM), 0);
                        const room = buildDimensionedRoom(project.rooms.length, project.units);
                        edit({ ...project, rooms: [...project.rooms, { ...room, xM: project.rooms.length ? originX + 0.3 : 0, lengthM, widthM, heightM }] });
                        setSelection({ kind: 'room', id: room.id });
                        setShowDimensions(false);
                        setFitToken(token => token + 1);
                      }}
                    />
                  )}
                  {project.rooms.length === 0 ? (
                    <p className="panel-empty">Draw walls or a space on the plan, or add a space by size.</p>
                  ) : (
                    <ProjectTree scope="spaces" project={project} selection={selection} onSelect={select} onContextMenu={openMenu} />
                  )}
                </section>
              )}
              {showProject && step === 'spaces' && (
                <section className="panel-section">
                  <header className="panel-head">
                    <h3>
                      <LineIcon name="objects" />
                      Site
                    </h3>
                    <div className="panel-actions">
                      {(project.outdoor ?? []).length > 0 ? (
                        <button type="button" className="panel-btn" title="Take everything off the site. Undo brings it back." onClick={() => edit({ ...project, outdoor: [] })}>
                          Remove all
                        </button>
                      ) : (
                        <button type="button" className="panel-btn" disabled={!canSurround(project)} title="Lawn, a street, parking and trees around the building, to move or delete as you like" onClick={addSurroundings}>
                          Default surroundings
                        </button>
                      )}
                    </div>
                  </header>
                  {(project.outdoor ?? []).length === 0 ? (
                    <p className="panel-empty">Nothing around the building yet. Add default surroundings, or pick site items in the Catalogue.</p>
                  ) : (
                    <SiteTree project={project} selection={selection} onSelect={select} onContextMenu={openMenu} />
                  )}
                </section>
              )}
              {showProject && step === 'fixtures' && (
                <section className="panel-section">
                  <header className="panel-head">
                    <h3>
                      <PhaseIcon phase="fixtures" />
                      Fixtures by space
                    </h3>
                    <div className="panel-actions">
                      <button type="button" className="panel-btn" title="Leave out this optional phase. Nothing is deleted: its items are in Spaces and Loads again." onClick={() => setFixturesPhase(false)}>
                        Turn off phase
                      </button>
                    </div>
                  </header>
                  {project.rooms.length === 0 ? (
                    <p className="panel-empty">Add spaces first. Fixtures and furniture stand inside a space.</p>
                  ) : (
                    <LoadsTree project={project} only="fixtures" selection={selection} onSelect={select} onContextMenu={openMenu} />
                  )}
                </section>
              )}
              {showProject && step === 'loads' && (
                <>
                  <section className="panel-section">
                    <header className="panel-head">
                      <h3>Climate</h3>
                    </header>
                    <ul className="tn-tree">
                      <TreeNode
                        active={selection.kind === 'site'}
                        title="Exterior design day for envelope, solar, and infiltration."
                        onSelect={() => select({ kind: 'site' })}
                        content={
                          <>
                            <ClimatePicture />
                            <strong>
                              <span>{site.station || 'Site climate'}</span>
                            </strong>
                            <span className="tree-meta">
                              {siteCoolLabel && siteHeatLabel
                                ? `Cool ${siteCoolLabel} · Heat ${siteHeatLabel}`
                                : siteCoolLabel
                                  ? `Cool ${siteCoolLabel}`
                                  : 'Set exterior conditions'}
                            </span>
                          </>
                        }
                      />
                    </ul>
                    {siteGapsList.length > 0 ? (
                      <p className="panel-empty">Missing {siteGapsList.join(', ')}.</p>
                    ) : (
                      <p className="panel-note">Exterior design day for envelope, solar, and infiltration.</p>
                    )}
                  </section>
                  <section className="panel-section">
                    <header className="panel-head">
                      <h3>
                      <PhaseIcon phase="loads" />
                      Loads by space
                    </h3>
                      <span className="panel-meta" title="Sensible and latent heat, summed over each space">{formatPower(0, project.units).split(' ')[1]} · S, L</span>
                    </header>
                    {project.rooms.length === 0 ? (
                      <p className="panel-empty">Add spaces first. Each load sits inside a space.</p>
                    ) : (
                      <LoadsTree project={project} only={project.fixturesPhase ? 'heat' : 'all'} selection={selection} onSelect={select} onContextMenu={openMenu} />
                    )}
                  </section>
                </>
              )}
              {showProject && step === 'systems' && (
                <>
                  <section className="panel-section">
                    <header className="panel-head">
                      <h3>
                      <PhaseIcon phase="systems" />
                      Systems
                    </h3>
                      <button
                        type="button"
                        className="panel-btn"
                        onClick={event => {
                          const rect = event.currentTarget.getBoundingClientRect();
                          openSystemMenu(rect.left, rect.bottom + 4);
                        }}
                      >
                        + Add system
                      </button>
                    </header>
                    {project.systems.length === 0 && project.equipment.length === 0 ? (
                      <p className="panel-empty">Add a system, such as kitchen exhaust or make-up air, then place its equipment.</p>
                    ) : (
                      <ProjectTree scope="systems" project={project} selection={selection} onSelect={select} onContextMenu={openMenu} clashRuns={clashRuns} />
                    )}
                  </section>
                  {ductPorts.length > 0 && (
                  <section className="panel-section">
                    <header className="panel-head">
                      <h3>Open ports</h3>
                      <span className="panel-meta">{ductPorts.length}</span>
                    </header>
                      <ul className="pick-list">
                        {ductPorts.map(port => (
                          <li key={`${port.hit.equipmentId}:${port.hit.portId}`}>
                            <button
                              type="button"
                              title="Select this equipment"
                              onClick={() => select({ kind: 'equipment', id: port.hit.equipmentId })}
                            >
                              <i className="pick-swatch" style={{ background: ink(port.color) }} />
                              {port.equipment && <ProductSymbol product={port.equipment} item={port.item} w={TREE_W} h={TREE_H} />}
                              <span>
                                {port.name} · {port.service}
                              </span>
                              <span className="pick-meta">{port.systemName ?? 'No system'}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                  </section>
                  )}
                  <section className="panel-section">
                    <header className="panel-head">
                      <h3>Piping</h3>
                      <button
                        type="button"
                        className="panel-btn"
                        title="Piping between a coil and its plant. Pipe a coil from its unit, or add a loop."
                        onClick={() => {
                          const created = newPlantLoop('water', `Loop ${(project.plantLoops ?? []).length + 1}`);
                          edit({ ...project, plantLoops: [...(project.plantLoops ?? []), created] });
                          setSelection({ kind: 'loop', id: created.id });
                        }}
                      >
                        + Loop
                      </button>
                    </header>
                    {(project.plantLoops ?? []).length > 0 && (
                      <ul className="pick-list">
                        {(project.plantLoops ?? []).map(loop => (
                          <li key={loop.id}>
                            <button type="button" className={selection.kind === 'loop' && selection.id === loop.id ? 'active' : ''} onClick={() => select({ kind: 'loop', id: loop.id })}>
                              <LoopPicture color={loopSwatch(loop)} />
                              <span>{loop.name}</span>
                              <span className="pick-meta">{LOOP_FLUID_LABEL[loop.fluid]}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                                </>
              )}
              {showProject && step === 'controls' && (
                <section className="panel-section">
                  <header className="panel-head">
                    <h3>
                      <PhaseIcon phase="controls" />
                      Points
                    </h3>
                    <span className="panel-meta" title="Analog and digital inputs and outputs">{ioCounts(points)}</span>
                  </header>
                  {points.length === 0 ? (
                    <p className="panel-empty">No points yet. Drag sensors and valves in from the Catalogue. Units bring their own damper actuators and fans.</p>
                  ) : (
                    <PointsTree project={project} rows={points} selection={selection} onSelect={setSelection} onContextMenu={openMenu} />
                  )}
                </section>
              )}
              {sidePanel === 'project' && step === 'check' && (
                <>
                  <section className="panel-section">
                    <header className="panel-head">
                      <h3>
                      <PhaseIcon phase="check" />
                      Issues
                    </h3>
                      <span className="panel-meta">{checks.length}</span>
                    </header>
                    <div className="chip-row" role="group" aria-label="Issue group">
                      {(['all', ...steps.flatMap(item => (item.id === 'check' ? [] : [item.id]))] as const).map(id => {
                        const count = id === 'all' ? checks.length : checks.filter(issue => issue.step === id).length;
                        return (
                          <button
                            key={id}
                            type="button"
                            className={checkFilter === id ? 'active' : ''}
                            aria-pressed={checkFilter === id}
                            onClick={() => {
                              setCheckFilter(id);
                              setCheckIndex(0);
                            }}
                          >
                            {id === 'all' ? 'All' : STEPS.find(item => item.id === id)?.label} {count}
                          </button>
                        );
                      })}
                    </div>
                    {visibleChecks.length === 0 ? (
                      <p className="panel-empty">{checks.length === 0 ? 'No issues found.' : 'No issues in this group.'}</p>
                    ) : (
                      <ul className="check-list">
                        {visibleChecks.map(issue => (
                          <li key={issue.id} className={`check-row ${issue.severity}`}>
                            <button type="button" className="check-msg" disabled={!issue.selection} onClick={() => issue.selection && setSelection(issue.selection)}>
                              <span className="check-sev">
                                <PhaseIcon phase={issue.step} />
                                {issue.severity === 'planning' ? 'Planning' : issue.severity === 'error' ? 'Error' : 'Warning'}
                              </span>
                              <span>{issue.message}</span>
                            </button>
                            {(issue.fix.kind === 'duct' || issue.fix.kind === 'hop' || issue.fix.kind === 'items' || issue.fix.kind === 'room' || issue.fix.kind === 'thermostat') && (
                              <button type="button" className="panel-btn" onClick={() => runFix(issue)}>
                                {issue.fixLabel}
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                  {(airBalance.outdoorM3s > 0 || airBalance.exhaustM3s > 0) && (
                    <section className="panel-section">
                      <header className="panel-head">
                        <h3>
                        <PhaseIcon phase="systems" />
                        Air balance
                      </h3>
                        <span className="panel-meta">Planning values</span>
                      </header>
                      <dl className="totals">
                        <div>
                          <dt>Outdoor air</dt>
                          <dd>{formatFlow(airBalance.outdoorM3s, project.units)}</dd>
                        </div>
                        <div>
                          <dt>Exhaust</dt>
                          <dd>{formatFlow(airBalance.exhaustM3s, project.units)}</dd>
                        </div>
                        <div>
                          <dt>Building</dt>
                          <dd>{balanceWord(airBalance.outdoorM3s - airBalance.exhaustM3s, project.units)}</dd>
                        </div>
                      </dl>
                    </section>
                  )}
                  <section className="panel-section">
                    <header className="panel-head">
                      <h3>
                      <PhaseIcon phase="loads" />
                      Internal loads
                    </h3>
                      <span className="panel-meta">{plural(heatLoads(project.loads ?? []).length, 'item')}</span>
                    </header>
                    <dl className="totals">
                      <div>
                        <dt>Sensible</dt>
                        <dd>{formatPower(loadTotals.sensibleW, project.units)}</dd>
                      </div>
                      <div>
                        <dt>Latent</dt>
                        <dd>{formatPower(loadTotals.latentW, project.units)}</dd>
                      </div>
                      {!!loadTotals.coMgS && (
                        <div>
                          <dt>CO</dt>
                          <dd>{showNumber(loadTotals.coMgS, 2)} mg/s</dd>
                        </div>
                      )}
                    </dl>
                  </section>
                </>
              )}
              {sidePanel === 'catalog' && step === 'check' && (
                <section className="panel-section">
                  <p className="panel-empty">Check has nothing to place. Open the Catalogue of another phase:</p>
                  <div className="panel-actions">
                    {steps.filter(item => item.id !== 'check').map(item => (
                      <button key={item.id} type="button" className="panel-btn" onClick={() => changeStep(item.id)}>
                        <PhaseIcon phase={item.id} />
                        {item.label}
                      </button>
                    ))}
                  </div>
                </section>
              )}
              {sidePanel === 'catalog' && step === 'spaces' && (
                <section className="panel-section">
                  <header className="panel-head">
                    <h3>
                      <PhaseIcon phase="spaces" />
                      {project.fixturesPhase ? 'Construction and site' : 'Construction, fixtures and site'}</h3>
                  </header>
                  <SearchBox label={project.fixturesPhase ? 'Search construction and site' : 'Search construction, fixtures and site'} value={spaceQuery} onChange={setSpaceQuery} />
                  {fromFilter('materials and stackups', item => item.assemblies.length)}
                  <SpaceCatalogTree query={spaceQuery} source={catalogSource} withFixtures={!project.fixturesPhase} tool={tool} onArmOutdoor={armOutdoor} />
                  {otherPhases('spaces', spaceQuery)}
                </section>
              )}
              {sidePanel === 'catalog' && step === 'fixtures' && (
                <section className="panel-section">
                  <header className="panel-head">
                    <h3>
                      <PhaseIcon phase="fixtures" />
                      Fixtures and furniture
                    </h3>
                  </header>
                  <SearchBox label="Search fixtures and furniture" value={fixtureQuery} onChange={setFixtureQuery} />
                  <FixtureCatalogTree query={fixtureQuery} />
                  {otherPhases('fixtures', fixtureQuery)}
                </section>
              )}
              {sidePanel === 'catalog' && step === 'loads' && (
                <section className="panel-section">
                  <header className="panel-head">
                    <h3>
                      <PhaseIcon phase="loads" />
                      Loads
                    </h3>
                  </header>
                  <SearchBox label="Search loads" value={loadQuery} onChange={setLoadQuery} />
                  <div className="chip-row" role="group" aria-label="Load category">
                    {(['all', ...LOAD_CATEGORY_ORDER.filter(id => id !== 'fixtures' || !project.fixturesPhase)] as const).map(id => (
                      <button key={id} type="button" className={loadCategory === id ? 'active' : ''} aria-pressed={loadCategory === id} onClick={() => setLoadCategory(id)}>
                        {id === 'all' ? 'All' : LOAD_CATEGORY_LABEL[id]}
                      </button>
                    ))}
                  </div>
                  <LoadCatalogTree query={loadQuery} category={project.fixturesPhase && loadCategory === 'fixtures' ? 'all' : loadCategory} units={project.units} withFixtures={!project.fixturesPhase} />
                  {otherPhases('loads', loadQuery)}
                  <p className="panel-note">Drag a load into a space. The heat beside each is sensible and latent together. Defaults are from ASHRAE Handbook—Fundamentals 2025, Ch. 18.</p>
                </section>
              )}
              {sidePanel === 'catalog' && step === 'systems' && (
                <section className="panel-section">
                  <header className="panel-head">
                    <h3>
                      <PhaseIcon phase="systems" />
                      Equipment and ducts
                    </h3>
                  </header>
                  <SearchBox label="Search equipment, templates, ducts" value={query} onChange={setQuery} />
                  <div className="chip-row" role="group" aria-label="Equipment family">
                    {(['all', ...FAMILY_ORDER] as const).map(id => (
                      <button key={id} type="button" className={catalogFamily === id ? 'active' : ''} aria-pressed={catalogFamily === id} onClick={() => setCatalogFamily(id)}>
                        {id === 'all' ? 'All' : FAMILY_LABEL[id]}
                      </button>
                    ))}
                  </div>
                  {fromFilter('equipment', item => item.products.length)}
                  <CatalogTree
                    query={query}
                    source={catalogSource}
                    family={catalogFamily}
                    category="all"
                    showDucts={catalogFamily === 'all'}
                    ductsOnly={false}
                    units={project.units}
                  />
                  {otherPhases('systems', query)}
                  <p className="panel-note">Drag equipment or a template onto the plan. Drag a duct to start a run, then click to bend.</p>
                </section>
              )}
              {sidePanel === 'catalog' && step === 'controls' && (
                <section className="panel-section">
                  <header className="panel-head">
                    <h3>
                      <PhaseIcon phase="controls" />
                      Sensors and valves
                    </h3>
                  </header>
                  <SearchBox label="Search sensors and valves" value={controlQuery} onChange={setControlQuery} />
                  <ControlCatalogTree query={controlQuery} />
                  {otherPhases('controls', controlQuery)}
                </section>
              )}
            </div>
            <div className="side-grip" {...side.grip} />
          </aside>
          </CatalogPick.Provider>
        )}
        <section className="stage">
          {editNotice && (
            <div className="edit-notice" role="status">
              <span>{editNotice}</span>
              <button type="button" className="btn" onClick={undo}>
                Undo
              </button>
              <button type="button" className="btn ghost icon" aria-label="Close" onClick={() => setEditNotice(null)}>
                ×
              </button>
            </div>
          )}
          {view === 'model' && (
            <>
              <div className={`stage-canvas${walk ? ' is-walking' : ''}${walk?.full ? ' is-full' : ''}`}>
                {chartUnit && (
                  <AirChart project={project} item={chartUnit} assemblies={assemblies} materials={materials} onSelect={select} onClose={() => setAirChartId(null)} />
                )}
                {scene === 'plan' ? (
                  <PlanView
                    project={project}
                    locked={positionsLocked}
                    selection={selection}
                    tool={tool}
                    fitToken={fitToken}
                    step={step}
                    clashes={clashes}
                    pathRunIds={pathRunIds}
                    layers={layers}
                    expandedUnits={expandedUnits}
                    onToggleInternals={toggleInternals}
                    onSelect={chooseView}
                    onDrawRoom={rect => {
                      const room = buildDrawnRoom(rect, project.rooms.length, project.units);
                      edit({ ...project, rooms: [...project.rooms, room] });
                      select({ kind: 'room', id: room.id });
                    }}
                    onDrawWalls={lines => {
                      let next = project;
                      for (const line of lines) next = addWallRun(next, line);
                      if (next === project) return;
                      const created = (next.wallRuns ?? [])[(next.wallRuns ?? []).length - 1];
                      edit(next);
                      if (created) select({ kind: 'wallRun', id: created.id });
                    }}
                    onDrawDuct={draft => {
                      const next = addDuct(project, { ...draft, view: 'plan' });
                      if (next === project) return;
                      const created = (next.ducts ?? [])[(next.ducts ?? []).length - 1];
                      edit(next);
                      if (created) select({ kind: 'duct', id: created.id });
                    }}
                    onCloseSpace={points => {
                      const room = buildOutlineRoom(points, project.rooms.length, project.units);
                      if (!room) return;
                      edit({ ...project, rooms: [...project.rooms, room] });
                      select({ kind: 'room', id: room.id });
                      setTool({ kind: 'select' });
                    }}
                    onPlaceOpening={(spot, kind, assemblyId) => {
                      if (spot.roomId && spot.face) {
                        placeOpening(spot.roomId, kind, openingWall(spot), spot.offsetM, assemblyId);
                        return;
                      }
                      if (!spot.wallId) return;
                      const next = addWallRunOpening(project, spot.wallId, kind, spot.offsetM);
                      if (next === project) return;
                      const run = (next.wallRuns ?? []).find(item => item.id === spot.wallId);
                      const created = run?.openings[run.openings.length - 1];
                      edit(next);
                      if (created) select({ kind: 'wallOpening', wallId: spot.wallId, id: created.id });
                    }}
                    onPlace={placeEquipment}
                    onPlacePackage={placePackage}
                    onPlaceLoad={placeLoad}
                    onPlaceOutdoor={placeOutdoor}
                    onChangeOutdoor={(id, patch) => edit(updateOutdoor(project, id, patch))}
                    onPlaceControl={placeControl}
                    onMovePoint={(id, to) => edit(moveControlPoint(project, id, to))}
                    onBeginDuct={beginDuctAt}
                    describeDrop={describeDrop}
                    onPaintWall={paintWall}
                    onDropStackup={dropStackup}
                    onMoveLoad={(id, xM, yM) => edit(updateLoad(project, id, { xM, yM }))}
                    onMoveLight={(id, lights) => edit(updateLoad(project, id, { lights }))}
                    onRotateLoad={(id, yawDeg) => edit(updateLoad(project, id, { yawDeg }))}
                    onContextMenu={openMenu}
                    onRoomsChange={rooms => edit({ ...project, rooms })}
                    onNorthChange={deg => edit({ ...project, northDeg: deg === 0 ? undefined : deg })}
                    onMoveSpace={(roomId, dx, dy) => {
                      const shift = <T extends { xM: number; yM: number }>(item: T): T => ({ ...item, xM: Number((item.xM + dx).toFixed(4)), yM: Number((item.yM + dy).toFixed(4)) });
                      edit(
                        syncDuctPorts({
                          ...project,
                          rooms: project.rooms.map(room => (room.id === roomId ? translateRoom(room, dx, dy) : room)),
                          equipment: project.equipment.map(item => (item.roomId === roomId ? shift(item) : item)),
                          loads: (project.loads ?? []).map(item => (item.roomId === roomId ? shift(item) : item)),
                          controlPoints: (project.controlPoints ?? []).map(point =>
                            point.location.kind === 'room' && point.location.roomId === roomId && point.location.xM != null && point.location.yM != null
                              ? { ...point, location: shift({ ...point.location, xM: point.location.xM, yM: point.location.yM }) }
                              : point,
                          ),
                        })
                      );
                    }}
                    onMoveEquipment={(id, xM, yM) => {
                      const item = project.equipment.find(entry => entry.id === id);
                      const product = item ? getProduct(item.catalogId) : undefined;
                      if (!item || !product) return;
                      const placed = constrainEquipmentPosition(project.rooms, item, xM, yM);
                      if (Math.abs(placed.xM - item.xM) < 1e-6 && Math.abs(placed.yM - item.yM) < 1e-6 && (placed.room?.id ?? null) === item.roomId) return;
                      edit(syncDuctPorts(updateEquipment(project, id, { xM: placed.xM, yM: placed.yM, roomId: placed.room?.id ?? null, zM: placementZ(placed.room, product) })));
                      select({ kind: 'equipment', id });
                    }}
                    onRotateEquipment={(id, yawDeg) => {
                      const item = project.equipment.find(entry => entry.id === id);
                      const product = item ? getProduct(item.catalogId) : undefined;
                      if (!item || !product) return;
                      const placed = constrainEquipmentPosition(project.rooms, { ...item, yawDeg }, item.xM, item.yM);
                      edit(
                        syncDuctPorts(
                          updateEquipment(project, id, {
                            yawDeg,
                            xM: placed.xM,
                            yM: placed.yM,
                            roomId: placed.room?.id ?? null,
                            zM: placementZ(placed.room, product),
                          })
                        )
                      );
                      select({ kind: 'equipment', id });
                    }}
                  />
                ) : (
                  <div className="viewport">
                    <Viewport
                      project={project}
                      step={step}
                      clashes={clashes}
                      layers={layers}
                      view3d={view3d}
                      selection={selection}
                      tool={tool}
                      fitToken={fitToken}
                      cameraPose={cameraPose}
                      onCameraSettled={pose => {
                        if (pose === 'top') setScene('plan');
                      }}
                      onSelect={chooseView}
                      onDrawRoom={rect => {
                        const room = buildDrawnRoom(rect, project.rooms.length, project.units);
                        edit({ ...project, rooms: [...project.rooms, room] });
                        select({ kind: 'room', id: room.id });
                      }}
                      onPlace={placeEquipment}
                      onPlaceLoad={placeLoad}
                      onPlaceOutdoor={placeOutdoor}
                      onPaintWall={paintWall}
                      onDropStackup={dropStackup}
                      onPlaceControl={placeControl}
                      onContextMenu={openMenu}
                      walk={walk}
                      simulation={simulating === 'off' ? null : simulationShown}
                      onWalkEnd={() => setWalk(null)}
                      onWalkFull={() => setWalk(current => current && { ...current, full: !current.full })}
                      onWalkCeilings={() => changeView3d({ ...view3d, categories: { ...view3d.categories, ceilings: { ...view3d.categories.ceilings, visible: !view3d.categories.ceilings.visible } } })}
                    />
                  </div>
                )}
                <div className="canvas-float canvas-tools" role="toolbar" aria-label={`${stepLabel} tools`}>
                  {STEP_TOOLS[step].map(kind => (
                    <button
                      key={kind}
                      type="button"
                      className={activeTool(kind) ? 'active' : ''}
                      aria-pressed={activeTool(kind)}
                      disabled={kind === 'place' && !lastProductId}
                      title={kind === 'place' && !lastProductId ? 'Pick equipment in the Catalogue first' : TOOL_LABEL[kind]}
                      onClick={() => pickTool(kind)}
                    >
                      <DrawIcon kind={kind} />
                      <span>{TOOL_LABEL[kind]}</span>
                    </button>
                  ))}
                  {scene === 'plan' && (
                    <button
                      type="button"
                      className={['lock-toggle', positionsLocked ? 'active' : ''].filter(Boolean).join(' ')}
                      aria-pressed={positionsLocked}
                      title={positionsLocked ? 'Positions locked: click to select only. Click to unlock moving.' : 'Lock positions: stop anything from being moved by dragging'}
                      onClick={toggleLock}
                    >
                      <LockIcon locked={positionsLocked} />
                      <span>{positionsLocked ? 'Locked' : 'Lock'}</span>
                    </button>
                  )}
                </div>
                <div className="canvas-float canvas-view">
                  <div className="seg" role="group" aria-label="View">
                    <button
                      type="button"
                      className={scene === 'plan' ? 'active' : ''}
                      onClick={() => {
                        setScene('plan');
                        if (scene === '3d') setCameraPose('top');
                      }}
                    >
                      Plan
                    </button>
                    <button
                      type="button"
                      className={scene === '3d' ? 'active' : ''}
                      onClick={() => {
                        setCameraPose('orbit');
                        setScene('3d');
                      }}
                    >
                      3D
                    </button>
                  </div>
                  {scene === '3d' && (
                    <button type="button" disabled={project.rooms.length === 0} title="Walk through the building: W A S D to walk, the mouse to look around, Esc to exit" onClick={() => startWalk(selectionRoomId(project, selection))}>
                      <WalkIcon />
                      Walk
                    </button>
                  )}
                  {scene === '3d' && (
                    <button type="button" className="icon-only" disabled={project.rooms.length === 0} aria-label="Walk in full view" title="Walk in full view: the walk fills the screen. F switches while walking" onClick={() => startWalk(selectionRoomId(project, selection), true)}>
                      <FullIcon />
                    </button>
                  )}
                  {scene === '3d' && (
                    <button
                      type="button"
                      className={simulating === 'off' ? '' : 'active'}
                      aria-pressed={simulating !== 'off'}
                      disabled={project.rooms.length === 0}
                      title="Simulation: air moves the way it is planned to, people walk, and cars drive. A picture, not a calculation"
                      onClick={() => setSimulating(now => (now === 'off' ? 'running' : 'off'))}
                    >
                      <PlayIcon />
                      Simulate
                    </button>
                  )}
                  <button type="button" data-layers-toggle className={layersOpen ? 'active' : ''} aria-expanded={layersOpen} onClick={() => setLayersOpen(open => !open)}>
                    Layers ▾
                  </button>
                  <button type="button" onClick={() => setFitToken(token => token + 1)}>
                    Fit
                  </button>
                </div>
                {simulating !== 'off' && scene === '3d' && (
                  <SimulationBar paused={simulating === 'paused'} settings={simulation} onPause={paused => setSimulating(paused ? 'paused' : 'running')} onChange={changeSimulation} onClose={() => setSimulating('off')} />
                )}
                {layersOpen && <LayersMenu layers={layers} scene={scene} view3d={view3d} onChange={setLayers} onView3d={changeView3d} onClose={() => setLayersOpen(false)} />}
              <div className="options-strip" aria-label={`${stepLabel} options`}>
                <div className="strip-scroll">
                {step === 'spaces' && (
                  <div className="plan-legend strip-legend">
                    <div><i className="swatch" style={{ background: ink(wallColor('asm-wall-dining')) }} />Framed</div>
                    <div><i className="swatch" style={{ background: ink(wallColor('asm-wall-kitchen')) }} />Masonry</div>
                    <div><i className="swatch" style={{ background: ink(wallColor('asm-wall-metal-building')) }} />Metal bldg</div>
                    <div><i className="swatch" style={{ background: ink(wallColor('asm-wall-partition')) }} />Partition</div>
                    <div><i className="swatch" style={{ background: ink(wallColor('asm-wall-walkin')) }} />Panel</div>
                    <div><i className="swatch" style={{ background: ink(wallColor('asm-wall-glass')) }} />Glass</div>
                    <div><i className="swatch" style={{ background: ink(INTERFACE_COLOR) }} />Interface</div>
                    <div><i className="swatch" style={{ background: ink(wallColor(null)) }} />Unassigned</div>
                  </div>
                )}
                {step === 'spaces' && wallType && (
                  <span className="opt-chip">
                    <i className="pick-swatch" style={{ background: ink(wallColor(wallType.assemblyId)) }} />
                    Painting {wallType.label}
                    <button type="button" aria-label="Stop painting walls" onClick={() => setWallTypeId(null)}>
                      ×
                    </button>
                  </span>
                )}
                {tool.kind === 'outdoor' && (
                  <span className="opt-chip">
                    <i className="pick-swatch" style={{ background: outdoorSwatch(tool.outdoorId) }} />
                    Placing {getOutdoorProduct(tool.outdoorId)?.name.toLowerCase()}
                    <button type="button" aria-label="Stop placing" onClick={() => setTool({ kind: 'select' })}>
                      ×
                    </button>
                  </span>
                )}
                {step === 'controls' && (
                  <div className="chip-row layer-chips" role="group" aria-label="Controls layers">
                    {SYSTEM_LAYERS.map(entry => (
                      <button key={entry.key} type="button" className={layers[entry.key] ? 'active' : ''} aria-pressed={layers[entry.key]} title={entry.hint} onClick={() => setLayers(current => ({ ...current, [entry.key]: !current[entry.key] }))}>
                        {entry.label}
                      </button>
                    ))}
                  </div>
                )}
                {step === 'systems' &&
                  (tool.kind === 'duct' ? (
                    <DuctBar project={project} tool={tool} showSize={layers.ductWidth} onShowSize={show => setLayers(current => ({ ...current, ductWidth: show }))} onChange={setTool} />
                  ) : (
                    <>
                      <label className="opt">
                        <span>Place into</span>
                        <select value={targetSystemId} onChange={event => setTargetSystemId(event.target.value)}>
                          <option value="">No system</option>
                          {project.systems.map(system => (
                            // Keyed by name too: Chrome keeps a select as wide as an option's old text when it is renamed.
                            <option key={`${system.id}:${system.name}`} value={system.id}>
                              {system.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="chip-row layer-chips" role="group" aria-label="Systems layers">
                        {SYSTEM_LAYERS.map(entry => (
                          <button
                            key={entry.key}
                            type="button"
                            className={layers[entry.key] ? 'active' : ''}
                            aria-pressed={layers[entry.key]}
                            title={entry.hint}
                            onClick={() => setLayers(current => ({ ...current, [entry.key]: !current[entry.key] }))}
                          >
                            {entry.label}
                          </button>
                        ))}
                      </div>
                    </>
                  ))}
                {step === 'check' && (
                  <>
                    <button type="button" className="btn" onClick={nextIssue} disabled={visibleChecks.length === 0}>
                      Next issue
                    </button>
                    <DuctLegend />
                  </>
                )}
                {tool.kind !== 'duct' && (
                  <label className="opt opt-check">
                    <input type="checkbox" checked={layers.labels} onChange={event => setLayers(current => ({ ...current, labels: event.target.checked }))} />
                    <span>Details on all items</span>
                  </label>
                )}
                </div>
                <span className="opt-hint" title={toolHint()}>{toolHint()}</span>
              </div>
              </div>
            </>
          )}
          {view === 'schedule' && (
            <SchedulePanel
              project={project}
              assemblies={assemblies}
              materials={materials}
              checks={checks}
              selection={selection}
              inspector={<Inspector project={project} selection={selection} materials={materials} assemblies={assemblies} onChange={edit} onSelect={setSelection} onDeleteProject={() => setDeleteAsked(true)} nameFocus={nameFocus} expandedUnits={expandedUnits} internalsLayer={layers.internals} onToggleInternals={toggleInternals} onAirChart={openAirChart} pathsShown={pathsShown} onShowPaths={setPathsShown} />}
              printRequest={printRequest}
              onSelect={setSelection}
              onShow={(next, to) => {
                setCameraPose(to === '3d' ? 'orbit' : 'top');
                setScene(to);
                setView('model');
                select(next);
              }}
              onGo={changeStep}
            />
          )}
          {view === 'library' && <LibraryPanel projects={projects} onShowInCatalogue={showDatabase} />}
        </section>
        {view === 'model' && (
          <Inspector project={project} selection={selection} materials={materials} assemblies={assemblies} onChange={edit} onSelect={select} onDeleteProject={() => setDeleteAsked(true)} nameFocus={nameFocus} expandedUnits={expandedUnits} internalsLayer={layers.internals} onToggleInternals={toggleInternals} onAirChart={openAirChart} pathsShown={pathsShown} onShowPaths={setPathsShown} />
        )}
      </div>
      <footer className="statusbar">
        <SettingsButton />
        <span>{BUILDING_TYPES.find(item => item.id === project.buildingType)?.label}{project.subtype ? ` · ${project.subtype}` : ''}</span>
        <span>{project.units === 'IP' ? 'Feet and °F' : 'Metres and °C'}</span>
        <span>
          {plural(project.rooms.length, 'space')} · {plural(project.equipment.length, 'item')} · {plural(project.systems.length, 'system')}
        </span>
        <span title="Every number is a planning assumption, to be checked by an engineer">Planning estimates</span>
      </footer>
      {templateOpen && (
        <form
          className="dialog"
          onSubmit={event => {
            event.preventDefault();
            onSaveTemplate(templateName.trim() || `${project.name} template`);
            setTemplateOpen(false);
          }}
        >
          <h2>Save as template</h2>
          <label className="field">
            <span>Template name</span>
            <input value={templateName} onChange={event => setTemplateName(event.target.value)} />
          </label>
          <div className="button-row">
            <button type="submit" className="btn primary">
              Save template
            </button>
            <button type="button" className="btn" onClick={() => setTemplateOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {deleteAsked && <DeleteProject project={project} onConfirm={onDeleteProject} onClose={() => setDeleteAsked(false)} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** One undo step for a new name, not one for each letter. */
function ProjectName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [text, setText] = useState(name);
  useEffect(() => setText(name), [name]);
  const keep = () => {
    const next = text.trim();
    if (!next) setText(name);
    else if (next !== name) onRename(next);
  };
  return (
    <input
      className="name-input"
      aria-label="Project name"
      value={text}
      onChange={event => setText(event.target.value)}
      onBlur={keep}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}

const TREE_CATALOG_KEY = 'hvac-tree-catalog';

function CatalogTree({
  query,
  source,
  family,
  category,
  showDucts,
  ductsOnly,
  units,
}: {
  query: string;
  /** Database whose items are listed: 'all', 'builtin', or a user database's id. */
  source: string;
  family: EquipmentFamily | 'ducts' | 'all';
  category: EquipmentCategory | 'all';
  showDucts: boolean;
  ductsOnly: boolean;
  units: Project['units'];
}) {
  const tree = useExpanded(TREE_CATALOG_KEY);
  const { toggle, open } = tree;
  // Picking a family opens it and its groups, and a search opens everything it finds.
  const searching = query.trim() !== '';
  const closed = (key: string) => !searching && tree.closed(key);
  useEffect(() => {
    if (family !== 'all' && family !== 'ducts') open([family, ...FAMILY_CATEGORIES[family]]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [family]);
  // Picking one of the user's databases opens what it holds.
  useItemDatabases();
  useEffect(() => {
    if (source === 'all' || source === 'builtin') return;
    const shelves = [...new Set(listProducts().filter(product => product.database?.id === source).map(shelfOf))];
    open([...FAMILY_ORDER.filter(item => shelves.some(shelf => FAMILY_CATEGORIES[item].includes(shelf))), ...shelves]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  const families = ductsOnly ? [] : FAMILY_ORDER.filter(item => family === 'all' || item === family);
  const builtin = source === 'all' || source === 'builtin';
  const ductProducts = DUCT_CATALOG.filter(product => matchesSearch(query, ductSearchText(product)));
  const allPackages = useSystemPackages();
  const packages = builtin ? allPackages.filter(item => matchesSearch(query, packageSearchText(item))) : [];
  if (ductsOnly) {
    return (
      <ul className="tn-tree">
        {ductProducts.length === 0 && <li className="tree-empty">No ducts match.</li>}
        {ductProducts.map(product => (
          <TreeNode
            key={product.id}
            dragId={catalogToken({ kind: 'duct', id: product.id })}
            title={`${product.name} — ${product.manufacturer}`}
            content={<><DuctPicture product={product} /><span className="tree-label"><span>{product.name}</span><small>{product.manufacturer}</small></span></>}
          />
        ))}
      </ul>
    );
  }
  const products = listProducts().filter(product => (source === 'all' || (product.database?.id ?? 'builtin') === source) && matchesSearch(query, equipmentSearchText(product)));
  if (searching && packages.length === 0 && !(showDucts && builtin && ductProducts.length > 0) && !products.some(product => families.some(item => FAMILY_CATEGORIES[item].includes(shelfOf(product)))))
    return <p className="panel-empty">Nothing in Systems matches.</p>;
  return (
    <ul className="tn-tree">
      {packages.length > 0 && (
        <TreeNode
          collapsed={closed('packages')}
          toggleLabel="System templates"
          onToggle={() => toggle('packages')}
          onSelect={() => toggle('packages')}
          content={<><LineIcon name="templates" /><span className="tree-label">System templates</span><span className="tree-meta">{packages.length}</span></>}
        >
          {PACKAGE_GROUPS.map(group => {
            const rows = packages.filter(item => item.group === group);
            if (rows.length === 0) return null;
            return (
              <TreeNode
                key={group}
                collapsed={closed(`packages:${group}`)}
                toggleLabel={group}
                onToggle={() => toggle(`packages:${group}`)}
                onSelect={() => toggle(`packages:${group}`)}
                content={<><PackagePicture item={rows[0]} /><span className="tree-label">{group}</span><span className="tree-meta">{rows.length}</span></>}
              >
                {rows.map(item => (
                  <TreeNode
                    key={item.id}
                    dragId={catalogToken({ kind: 'package', id: item.id })}
                    title={`${item.description}\n${packageSummary(item)}`}
                    content={<><PackagePicture item={item} /><span className="tree-label">{item.name}</span></>}
                  />
                ))}
              </TreeNode>
            );
          })}
        </TreeNode>
      )}
      {showDucts && builtin && ductProducts.length > 0 && (
        <TreeNode
          collapsed={closed('ducts')}
          toggleLabel="Ducts"
          onToggle={() => toggle('ducts')}
          onSelect={() => toggle('ducts')}
          content={<><LineIcon name="ducts" /><span className="tree-label">Ducts</span><span className="tree-meta">{ductProducts.length}</span></>}
        >
          {ductProducts.map(product => (
            <TreeNode
              key={product.id}
              dragId={catalogToken({ kind: 'duct', id: product.id })}
              title={product.model}
              content={<><DuctPicture product={product} /><span className="tree-label"><span>{product.name}</span><small>{product.manufacturer}</small></span></>}
            />
          ))}
        </TreeNode>
      )}
      {families.map(familyId => {
        const groups = FAMILY_CATEGORIES[familyId]
          .filter(item => category === 'all' || item === category)
          .map(item => ({
            id: item,
            label: CATEGORY_LABEL[item],
            // Units of one name go up by size.
            products: products.filter(product => shelfOf(product) === item).sort((a, b) => (item === 'system-equipment' ? (a.airflow?.valueM3s ?? 0) - (b.airflow?.valueM3s ?? 0) : 0)),
          }))
          .filter(group => group.products.length > 0);
        const total = groups.reduce((sum, group) => sum + group.products.length, 0);
        if (total === 0) return null;
        return (
          <TreeNode
            key={familyId}
            collapsed={closed(familyId)}
            toggleLabel={FAMILY_LABEL[familyId]}
            onToggle={() => toggle(familyId)}
            onSelect={() => toggle(familyId)}
            content={
              <>
                <LineIcon name={FAMILY_ICON[familyId]} />
                <span className="tree-label">{FAMILY_LABEL[familyId]}</span>
                <span className="tree-meta">{total}</span>
              </>
            }
          >
            {groups.map(group => (
              <TreeNode
                key={group.id}
                collapsed={closed(group.id)}
                toggleLabel={group.label}
                onToggle={() => toggle(group.id)}
                onSelect={() => toggle(group.id)}
                content={
                  <>
                    <EquipmentIcon name={categoryIcon(group.id)} />
                    <span className="tree-label">{group.label}</span>
                    <span className="tree-meta">{group.products.length}</span>
                  </>
                }
              >
                {group.products.map(product => {
                  const size = plainSize(product, units);
                  return (
                    <TreeNode
                      key={product.id}
                      dragId={catalogToken({ kind: 'equipment', id: product.id })}
                      title={`${product.name}\n${product.manufacturer} ${product.model}${size ? `\n${product.airflow?.stated ?? product.cooling?.stated ?? product.heating?.stated}` : ''}`}
                      content={
                        <>
                          <ProductSymbol product={product} />
                          <span className="tree-label"><span>{plainName(product)}</span><small>{plainMaker(product, units)}</small></span>
                          {size ? <span className="tree-meta">{size}</span> : null}
                        </>
                      }
                    />
                  );
                })}
              </TreeNode>
            ))}
          </TreeNode>
        );
      })}
    </ul>
  );
}

/** What stands on the site, by kind: one row for a lone item, a group to open for several. */
function SiteTree({ project, selection, onSelect, onContextMenu }: { project: Project; selection: Selection; onSelect: (selection: Selection) => void; onContextMenu: (selection: Selection, x: number, y: number) => void }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const items = project.outdoor ?? [];
  const chosen = selection.kind === 'outdoor' ? items.find(item => item.id === selection.id) : undefined;
  useEffect(() => {
    if (chosen) setOpen(current => (current.has(chosen.kind) ? current : new Set(current).add(chosen.kind)));
  }, [chosen?.id, chosen?.kind]);
  const row = (item: OutdoorItem) => (
    <TreeNode
      key={item.id}
      active={chosen?.id === item.id}
      onSelect={() => onSelect({ kind: 'outdoor', id: item.id })}
      onMenu={event => onContextMenu({ kind: 'outdoor', id: item.id }, event.clientX, event.clientY)}
      content={
        <>
          <strong>
            <OutdoorPicture item={item} w={TREE_W} h={TREE_H} />
            <span>{outdoorName(item)}</span>
          </strong>
          <span className="tree-meta">
            {getOutdoorProduct(item.kind)?.form === 'round'
              ? formatLength(item.heightM, project.units, 0)
              : `${formatNumber(mToLength(item.lengthM, project.units), 0)} × ${formatLength(item.widthM, project.units, 0)}`}
          </span>
        </>
      }
    />
  );
  return (
    <ul className="tn-tree">
      {OUTDOOR_CATALOG.map(product => {
        const mine = items.filter(item => item.kind === product.id);
        if (mine.length < 2) return mine.map(row);
        const closed = !open.has(product.id);
        const toggle = () =>
          setOpen(current => {
            const next = new Set(current);
            if (!next.delete(product.id)) next.add(product.id);
            return next;
          });
        return (
          <TreeNode
            key={product.id}
            collapsed={closed}
            toggleLabel={`${closed ? 'Expand' : 'Collapse'} ${product.name}`}
            onToggle={toggle}
            onSelect={toggle}
            content={
              <>
                <strong>
                  <OutdoorPicture item={mine[0]} w={TREE_W} h={TREE_H} />
                  <span>{product.name}</span>
                </strong>
                <span className="tree-meta">{mine.length}</span>
              </>
            }
          >
            {mine.map(row)}
          </TreeNode>
        );
      })}
    </ul>
  );
}

function ProjectTree({
  project,
  selection,
  onSelect,
  onContextMenu,
  scope,
  clashRuns,
}: {
  project: Project;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  onContextMenu: (selection: Selection, x: number, y: number) => void;
  scope: 'spaces' | 'systems';
  /** Ducts in a clash, marked with a red "!" in the tree. */
  clashRuns?: ReadonlySet<string>;
}) {
  const storageKey = `hvac-tree-project:${project.id}`;
  const [expanded, setExpanded] = useState<Set<string>>(() => readExpanded(storageKey));
  const [expandedFor, setExpandedFor] = useState(project.id);
  if (expandedFor !== project.id) {
    setExpandedFor(project.id);
    setExpanded(readExpanded(storageKey));
  }
  const closed = (key: string) => !expanded.has(key);
  const toggle = (key: string) =>
    setExpanded(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      writeExpanded(storageKey, next);
      return next;
    });
  const [show, setShow] = useState<OutlineShow>('all');
  // Selecting something the filter hides (a duct while showing equipment) shows everything again.
  if ((show === 'equipment' && selection.kind === 'duct') || (show === 'ducts' && selection.kind === 'equipment')) setShow('all');
  const outline = useMemo(
    () => (scope === 'spaces' ? [] : systemOutline(project, { show, clashRuns })),
    [project, scope, show, clashRuns],
  );
  useEffect(() => {
    setExpanded(current => {
      const next = new Set(current);
      let changed = false;
      const open = (key: string) => {
        if (next.has(key)) return;
        next.add(key);
        changed = true;
      };
      if (selection.kind === 'room' || selection.kind === 'surface' || selection.kind === 'opening') {
        const roomId = selection.kind === 'room' ? selection.id : selection.roomId;
        open(`room:${roomId}`);
        if (selection.kind === 'surface' && selection.face === 'walls' && selection.wallFace) open(`wall:${roomId}:${selection.wallFace}`);
        if (selection.kind === 'opening') {
          const room = project.rooms.find(item => item.id === roomId);
          const opening = room?.openings.find(item => item.id === selection.id);
          if (opening) {
            open(opening.edge != null ? `edge:${roomId}:${opening.edge}` : `wall:${roomId}:${opening.face}`);
            const shared = room ? interfaceForOpening(room, opening, project.rooms) : null;
            if (shared) open(`interface:${shared.key}`);
          }
        }
      }
      if (selection.kind === 'interface') {
        findInterface(project.rooms, selection.key)?.sides.forEach(side => {
          open(`room:${side.roomId}`);
          if (side.anchor.startsWith('f:')) open(`wall:${side.roomId}:${side.anchor.slice(2)}`);
          if (side.anchor.startsWith('e:')) open(`edge:${side.roomId}:${side.anchor.slice(2)}`);
        });
      }
      // Systems: open every group above the selected system, equipment or duct (system, air type, room, ductwork).
      for (const key of outlinePath(outline, selection)) open(key);
      if (selection.kind === 'equipment') {
        // Equipment in no system is also listed under its space in the Spaces tree.
        const item = project.equipment.find(entry => entry.id === selection.id);
        if (item && !item.systemId && item.roomId) open(`room:${item.roomId}`);
      }
      if (!changed) return current;
      writeExpanded(storageKey, next);
      return next;
    });
  }, [selection, project.rooms, project.equipment, project.ducts, storageKey, outline]);
  const selected = (kind: Selection['kind'], id?: string) => selection.kind === kind && ('id' in selection ? selection.id === id : true);
  const unit = lengthUnit(project.units);
  // Only the Spaces tree needs the walls between spaces.
  const targets = useMemo(() => (scope === 'spaces' ? interfaceTargets(project.rooms) : []), [scope, project.rooms]);
  const wallInterfaces = (roomId: string, anchor: string) =>
    targets
      .filter(target => target.sides.some(side => side.roomId === roomId && side.anchor === anchor))
      .sort((a, b) => {
        const startOf = (target: (typeof targets)[number]) => target.sides.find(side => side.roomId === roomId && side.anchor === anchor)?.startM ?? 0;
        return startOf(a) - startOf(b);
      });
  const wallPicture = (constructionId: string | null | undefined) => <WallPicture id={wallKindFor(constructionId)} assemblyId={constructionId} w={TREE_W} h={TREE_H} />;
  // Rows are built only where they show: the Spaces tree on its tab, and children of open rows.
  const roomNodes = scope !== 'spaces' ? [] : project.rooms.map(room => {
        const roomKey = `room:${room.id}`;
        const roomClosed = closed(roomKey);
        const hosted = project.equipment.filter(item => item.roomId === room.id && !item.systemId);
        return (
          <TreeNode
            key={room.id}
            active={selected('room', room.id)}
            collapsed={roomClosed}
            toggleLabel={`${roomClosed ? 'Expand' : 'Collapse'} ${room.name}`}
            onToggle={() => toggle(roomKey)}
            onSelect={() => onSelect({ kind: 'room', id: room.id })}
            onMenu={event => onContextMenu({ kind: 'room', id: room.id }, event.clientX, event.clientY)}
            content={
              <>
                <strong>
                  <RoomPicture room={room} />
                  <span>{room.name}</span>
                  {room.assumption && <i className="dot" title="Assumption" />}
                </strong>
                <span className="tree-meta">
                  {room.outline && room.outline.length >= 3
                    ? formatArea(polygonArea(room.outline), project.units)
                    : `${formatNumber(mToLength(room.lengthM, project.units), 2)} × ${formatNumber(mToLength(room.widthM, project.units), 2)} ${unit}`}
                  {hosted.length > 0 ? ` · ${hosted.length}` : ''}
                </span>
              </>
            }
          >
                {!roomClosed && SURFACE_FACES.filter(face => face.id !== 'walls').map(face => (
                  <TreeNode
                    key={face.id}
                    active={selection.kind === 'surface' && selection.roomId === room.id && selection.face === face.id}
                    onSelect={() => onSelect({ kind: 'surface', roomId: room.id, face: face.id })}
                    content={<>{face.id !== 'walls' && <FacePicture face={face.id} />}<span className="tree-label">{face.label}</span></>}
                  />
                ))}
                {!roomClosed && wallsOf(room).map(wall => {
                  const anchor = wallAnchor(wall);
                  const wallKey = 'edge' in wall ? `edge:${room.id}:${wall.edge}` : `wall:${room.id}:${wall.face}`;
                  const wallClosed = closed(wallKey);
                  const name = wallName(room, wall, project.rooms, project.northDeg);
                  const openings = openingsOn(room, wall);
                  const interfaces = wallInterfaces(room.id, anchor);
                  const shown = interfaces.length > 1 ? interfaces : [];
                  const children = openings.length + shown.length;
                  const soleKey = interfaces.length === 1 ? interfaces[0].key : null;
                  const here = wallSelection(room.id, wall);
                  const wallActive =
                    (selection.kind === 'surface' && selection.roomId === room.id && selection.face === 'walls' && ('edge' in wall ? selection.edge === wall.edge : selection.wallFace === wall.face)) ||
                    (selection.kind === 'interface' && selection.key === soleKey);
                  const own = 'edge' in wall ? room.edgeWalls?.[wall.edge] : room.surfaces.walls[wall.face];
                  const constructionId = soleKey ? project.interfaceWalls?.[soleKey]?.constructionId : own?.constructionId;
                  const role = wallRoleLabel(constructionId);
                  const openingNode = (opening: Opening) => (
                    <TreeNode
                      key={opening.id}
                      active={selection.kind === 'opening' && selection.id === opening.id}
                      onSelect={() => onSelect({ kind: 'opening', roomId: room.id, id: opening.id })}
                      onMenu={event => onContextMenu({ kind: 'opening', roomId: room.id, id: opening.id }, event.clientX, event.clientY)}
                      content={<><OpeningPicture kind={opening.kind} w={TREE_W} h={TREE_H} /><span className="tree-label">{opening.kind === 'door' ? 'Door' : opening.kind === 'window' ? 'Window' : 'Opening'}</span><span className="tree-meta">{formatLength(opening.widthM, project.units, 2)}</span></>}
                    />
                  );
                  const inside = (opening: Opening, target: (typeof targets)[number]) => {
                    const side = target.sides.find(item => item.roomId === room.id && item.anchor === anchor);
                    return side ? openingInside(opening, side.startM, side.endM) : false;
                  };
                  const meta = 'edge' in wall ? formatLength(wallLineOf(room, wall)?.length ?? 0, project.units, 2) : role !== 'Unassigned' ? role : '';
                  return (
                    <TreeNode
                      key={anchor}
                      active={wallActive}
                      title={`${wallPlaceLabel(room, wall, project.rooms, project.northDeg)} · ${role}`}
                      collapsed={children > 0 ? wallClosed : undefined}
                      toggleLabel={children > 0 ? `${wallClosed ? 'Expand' : 'Collapse'} ${name}` : undefined}
                      onToggle={children > 0 ? () => toggle(wallKey) : undefined}
                      onSelect={() => onSelect(here)}
                      onMenu={event => onContextMenu(here, event.clientX, event.clientY)}
                      content={<>{wallPicture(constructionId)}<span className="tree-label">{name}</span>{meta && <span className={'edge' in wall ? 'tree-meta' : 'tree-meta is-note'}>{meta}</span>}</>}
                    >
                      {!wallClosed && shown.map(target => {
                        const interfaceRole = wallRoleLabel(project.interfaceWalls?.[target.key]?.constructionId);
                        const other = interfacePartyName(target.sides, room.id);
                        const nested = openings.filter(opening => inside(opening, target));
                        const interfaceKey = `interface:${target.key}`;
                        const interfaceClosed = closed(interfaceKey);
                        return (
                          <TreeNode
                            key={target.key}
                            active={selection.kind === 'interface' && selection.key === target.key}
                            collapsed={nested.length > 0 ? interfaceClosed : undefined}
                            toggleLabel={nested.length > 0 ? `${interfaceClosed ? 'Expand' : 'Collapse'} Interface · ${other}` : undefined}
                            onToggle={nested.length > 0 ? () => toggle(interfaceKey) : undefined}
                            onSelect={() => onSelect({ kind: 'interface', key: target.key })}
                            onMenu={event => onContextMenu({ kind: 'interface', key: target.key }, event.clientX, event.clientY)}
                            title={`Interface · ${other} · ${interfaceRole}`} content={<>{wallPicture(project.interfaceWalls?.[target.key]?.constructionId)}<span className="tree-label">Interface · {other}</span><span className="tree-meta is-note">{formatLength(target.lengthM, project.units, 2)}{interfaceRole !== 'Unassigned' ? ` · ${interfaceRole}` : ''}</span></>}
                          >
                            {!interfaceClosed && nested.map(openingNode)}
                          </TreeNode>
                        );
                      })}
                      {!wallClosed && openings.filter(opening => !shown.some(target => inside(opening, target))).map(openingNode)}
                    </TreeNode>
                  );
                })}
                {!roomClosed && hosted.map(item => {
                  const product = getProduct(item.catalogId);
                  return (
                    <TreeNode
                      key={item.id}
                      active={selected('equipment', item.id)}
                      onSelect={() => onSelect({ kind: 'equipment', id: item.id })}
                      onMenu={event => onContextMenu({ kind: 'equipment', id: item.id }, event.clientX, event.clientY)}
                      content={
                        <>
                          {product ? <ProductSymbol product={product} item={item} w={TREE_W} h={TREE_H} /> : null}
                          <span className="tree-label">{equipmentTag(item)}</span>
                          <span className="tree-kind">{tagKind(product).kind}</span>
                          {item.quantity > 1 && <span className="tree-meta">× {item.quantity}</span>}
                        </>
                      }
                    />
                  );
                })}
          </TreeNode>
        );
      });
  const equipmentById = new Map(project.equipment.map(item => [item.id, item]));
  const ductById = new Map((project.ducts ?? []).map(run => [run.id, run]));
  const roomById = new Map(project.rooms.map(room => [room.id, room]));
  const renderOutline = (node: OutlineNode, depth = 0): ReactNode => {
    const branch = (node.children?.length ?? 0) > 0;
    const isClosed = closed(node.key);
    const target = node.selection;
    const label = <span className="tree-label">{node.label}</span>;
    const item = node.equipmentId ? equipmentById.get(node.equipmentId) : undefined;
    const product = item && getProduct(item.catalogId);
    const run = node.ductId ? ductById.get(node.ductId) : undefined;
    const room = node.roomId ? roomById.get(node.roomId) : undefined;
    const picture =
      item && product ? <ProductSymbol product={product} item={item} w={TREE_W} h={TREE_H} />
      : run ? <DuctRunPicture run={run} />
      : room ? <RoomPicture room={room} />
      : node.roomId === '' ? <FacePicture face="outside" />
      : null;
    return (
      <TreeNode
        key={node.key}
        active={target ? selected(target.kind, 'id' in target ? target.id : undefined) : false}
        collapsed={branch ? isClosed : undefined}
        toggleLabel={branch ? `${isClosed ? 'Expand' : 'Collapse'} ${node.label}` : undefined}
        onToggle={branch ? () => toggle(node.key) : undefined}
        title={[node.label, node.kind, node.meta].filter(Boolean).join(' · ')}
        onSelect={() => (target ? onSelect(target) : toggle(node.key))}
        onMenu={target ? event => onContextMenu(target, event.clientX, event.clientY) : undefined}
        content={
          <>
            {picture}
            {node.service ? <i className="tree-air" style={{ background: ink(SERVICE_COLOR[node.service]) }} aria-hidden="true" /> : null}
            {depth === 0 ? <strong>{label}</strong> : label}
            {node.kind ? <span className="tree-kind">{node.kind}</span> : null}
            {node.warn ? <span className="tree-warn" title="Clash: see Check" aria-label="Clash">!</span> : null}
            {node.meta ? <span className={`tree-meta${target?.kind === 'duct' ? ' is-note' : ''}`}>{node.meta}</span> : null}
          </>
        }
      >
        {!isClosed && node.children?.map(child => renderOutline(child, depth + 1))}
      </TreeNode>
    );
  };
  const systemNodes = outline.map(node => renderOutline(node));
  if (scope === 'spaces') return <ul className="tn-tree">{roomNodes}</ul>;
  const shows: { id: OutlineShow; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'equipment', label: 'Equipment' },
    { id: 'ducts', label: 'Ducts' },
  ];
  return (
    <>
      <div className="chip-row tree-show" role="group" aria-label="Show in the Systems tree">
        {shows.map(item => (
          <button key={item.id} type="button" className={show === item.id ? 'active' : ''} aria-pressed={show === item.id} onClick={() => setShow(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      {systemNodes.length > 0 ? <ul className="tn-tree">{systemNodes}</ul> : <p className="panel-empty">{show === 'ducts' ? 'No ducts yet. Drag a duct from Catalogue onto the plan.' : 'Nothing to show.'}</p>}
    </>
  );
}
function interfacePartyName(sides: { roomId: string; name: string }[], roomId: string): string {
  const other = sides.find(side => side.roomId !== roomId);
  if (!other) return 'Outside';
  return other.name || 'Space';
}

function openingInside(opening: { offsetM: number; widthM: number }, startM: number, endM: number): boolean {
  const mid = opening.offsetM + opening.widthM / 2;
  return mid >= startM - 0.02 && mid <= endM + 0.02;
}

function DimensionForm({
  units,
  onCreate,
}: {
  units: Project['units'];
  onCreate: (lengthM: number, widthM: number, heightM: number) => void;
}) {
  const lengthUnit = units === 'IP' ? 'ft' : 'm';
  const toM = (value: number) => (units === 'IP' ? value * 0.3048 : value);
  const [length, setLength] = useState(units === 'IP' ? '20' : '6');
  const [width, setWidth] = useState(units === 'IP' ? '15' : '4.5');
  const [height, setHeight] = useState(units === 'IP' ? '10' : '3');
  return (
    <form
      className="dim-form"
      onSubmit={event => {
        event.preventDefault();
        const values = [Number(length), Number(width), Number(height)];
        if (values.some(value => !Number.isFinite(value) || value <= 0)) return;
        onCreate(toM(values[0]), toM(values[1]), toM(values[2]));
      }}
    >
      <label>
        Length X
        <input value={length} onChange={event => setLength(event.target.value)} />
        <em>{lengthUnit}</em>
      </label>
      <label>
        Width Y
        <input value={width} onChange={event => setWidth(event.target.value)} />
        <em>{lengthUnit}</em>
      </label>
      <label>
        Height Z
        <input value={height} onChange={event => setHeight(event.target.value)} />
        <em>{lengthUnit}</em>
      </label>
      <button type="submit" className="btn primary">
        Add space
      </button>
    </form>
  );
}

function ContextMenu({
  x,
  y,
  title,
  items,
  onClose,
}: {
  x: number;
  y: number;
  title?: string;
  items: MenuEntry[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = Math.min(0, window.innerWidth - 8 - rect.right);
    const dy = Math.min(0, window.innerHeight - 8 - rect.bottom);
    if (dx || dy) setShift({ x: dx, y: dy });
  }, [x, y, items]);
  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      if (ref.current?.contains(event.target as Node)) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return (
    <div ref={ref} className="context-menu" style={{ left: x + shift.x, top: y + shift.y }} role="menu" aria-label={title} onContextMenu={event => event.preventDefault()}>
      {title && <p className="context-menu-title">{title}</p>}
      {items.map(item => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          className={item.danger ? 'danger' : undefined}
          disabled={item.disabled}
          onClick={() => {
            item.run();
            onClose();
          }}
        >
          <span>{item.label}</span>
          {item.detail && <span className="context-menu-detail">{item.detail}</span>}
        </button>
      ))}
    </div>
  );
}

function loopSwatch(loop: { fluid: string; supplyC: number | null }): string {
  if (loop.fluid === 'co2' || loop.fluid === 'refrigerant') return '#7b4f9e';
  if (loop.fluid === 'steam' || (loop.supplyC != null && loop.supplyC >= 30)) return '#c0492f';
  return '#2f6fb0';
}

const LOCK_KEY = 'hvac-plan-positions-locked';

function FullIcon() {
  return (
    <svg width={22} height={22} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8V4h4M14 4h4v4M18 14v4h-4M8 18H4v-4" />
    </svg>
  );
}

function PlayIcon({ paused = true }: { paused?: boolean }) {
  return (
    <svg width={22} height={22} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d={paused ? 'M7.5 5.2v11.6l9-5.8Z' : 'M8 5.5v11M14 5.5v11'} />
    </svg>
  );
}

const SIMULATION_PARTS: { id: 'air' | 'people' | 'vehicles' | 'seeInside'; label: string; title: string }[] = [
  { id: 'air', label: 'Air', title: 'Planned airflow: in the ducts, across the rooms, and in and out of the building' },
  { id: 'people', label: 'People', title: 'People walk and doors open for them. Passers-by and visitors are scenery: they are not in the loads' },
  { id: 'vehicles', label: 'Vehicles', title: 'Cars drive along the roads of the site' },
  { id: 'seeInside', label: 'See inside', title: 'Roofs and ceilings nearly clear, while looking from outside' },
];

/** On the canvas while a simulation runs: what moves, and how fast. */
function SimulationBar({ paused, settings, onPause, onChange, onClose }: { paused: boolean; settings: SimulationSettings; onPause: (paused: boolean) => void; onChange: (settings: SimulationSettings) => void; onClose: () => void }) {
  return (
    <div className="canvas-float canvas-sim" role="toolbar" aria-label="Simulation">
      <div className="sim-row">
        <button type="button" className="icon-only" aria-label={paused ? 'Play' : 'Pause'} title={paused ? 'Play' : 'Pause'} onClick={() => onPause(!paused)}>
          <PlayIcon paused={paused} />
        </button>
        <div className="seg" role="group" aria-label="Speed">
          {SIMULATION_SPEEDS.map(speed => (
            <button key={speed} type="button" className={settings.speed === speed ? 'active' : ''} aria-pressed={settings.speed === speed} onClick={() => onChange({ ...settings, speed })}>
              {speed === 0.5 ? '½×' : `${speed}×`}
            </button>
          ))}
        </div>
        {SIMULATION_PARTS.map(part => (
          <button key={part.id} type="button" className={settings[part.id] ? 'active' : ''} aria-pressed={settings[part.id]} title={part.title} onClick={() => onChange({ ...settings, [part.id]: !settings[part.id] })}>
            {part.label}
          </button>
        ))}
        <button type="button" className="icon-only" aria-label="Stop the simulation" title="Stop the simulation" onClick={onClose}>
          ×
        </button>
      </div>
      <p>Air follows the planned airflows and duct directions. A picture, not a calculation.</p>
    </div>
  );
}

function WalkIcon() {
  return (
    <svg width={22} height={22} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="4" r="1.7" />
      <path d="M11.6 8 10.4 13l3 2.4.9 4M10.4 13l-1 3-2.6 3.2M7 11.4l1.4-2.6L11.6 8l1.8 2.6 2.4.9" />
    </svg>
  );
}

function LockIcon({ locked }: { locked: boolean }) {
  return (
    <svg width={22} height={22} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="10" width="12" height="8.5" rx="1.5" />
      <path d={locked ? 'M7.8 10V7.5a3.2 3.2 0 0 1 6.4 0V10' : 'M7.8 10V7.5a3.2 3.2 0 0 1 6.2-1.1'} />
    </svg>
  );
}

function DrawIcon({ kind }: { kind: ToolKind }) {
  const props = { width: 22, height: 22, viewBox: '0 0 22 22', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (kind === 'select') return <svg {...props}><path d="M6 3.5 10.2 17.5 12.3 12.3 17.5 10.2Z" /></svg>;
  if (kind === 'wall') return <svg {...props}><path d="M3.5 8h15M3.5 14h15" /></svg>;
  if (kind === 'draw') return <svg {...props}><rect x="4" y="5" width="14" height="12" rx="1" /></svg>;
  if (kind === 'door') return <svg {...props}><path d="M7 18V5h8v13" /><path d="M7 18a8 8 0 0 0 8-8" /></svg>;
  if (kind === 'duct') return <svg {...props}><path d="M4 15h6l3-8h5" /><circle cx="4" cy="15" r="1.2" /><circle cx="18" cy="7" r="1.2" /></svg>;
  if (kind === 'load') return <svg {...props}><circle cx="11" cy="11" r="6.5" /><path d="M11 7.5v7M7.5 11h7" /></svg>;
  if (kind === 'place') return <svg {...props}><rect x="4.5" y="7" width="13" height="9" rx="1" /><path d="M8 7V5h6v2" /></svg>;
  return <svg {...props}><rect x="5" y="4" width="12" height="14" /><path d="M5 11h12M11 4v14" /></svg>;
}

function DuctLegend({ currentId }: { currentId?: string }) {
  return (
    <div className="duct-legend" aria-label="Duct colors">
      {DUCT_STREAMS.map(item => (
        <span key={item.id} className={currentId === item.id ? 'is-current' : ''}>
          <i style={{ background: ink(item.color) }} />
          {item.label}
        </span>
      ))}
    </div>
  );
}

function LayersMenu({
  layers,
  scene,
  view3d,
  onChange,
  onView3d,
  onClose,
}: {
  layers: PlanLayers;
  scene: 'plan' | '3d';
  view3d: View3DSettings;
  onChange: (layers: PlanLayers) => void;
  onView3d: (settings: View3DSettings) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (ref.current?.contains(target) || target?.closest('[data-layers-toggle]')) return;
      close.current();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current();
    };
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  const row = (key: keyof PlanLayers, label: string) => (
    <label key={key}>
      <input type="checkbox" checked={layers[key]} onChange={event => onChange({ ...layers, [key]: event.target.checked })} />
      {label}
    </label>
  );
  return (
    <div ref={ref} className={['layers-menu', scene === '3d' ? 'is-3d' : ''].filter(Boolean).join(' ')} role="dialog" aria-label="Layers">
      <p className="layers-title">{scene === '3d' ? 'Show' : 'Show on plan'}</p>
      {row('spaces', 'Spaces and walls')}
      {row('loads', 'Loads and fixtures')}
      {row('equipment', 'Equipment')}
      {row('ducts', 'Ducts')}
      {row('site', 'Site')}
      {/* Piping, unit internals, duct widths and clearances are drawn on the plan only. */}
      {scene === 'plan' && row('piping', 'Piping')}
      {row('controls', 'Sensors and valves')}
      {scene === 'plan' && row('internals', 'Unit internals')}
      <p className="layers-title">Detail</p>
      {scene === 'plan' && row('ductWidth', 'Duct widths')}
      {scene === 'plan' && row('clearances', 'Clearances')}
      {row('labels', 'Details on all items')}
      {scene === '3d' && (
        <>
          <p className="layers-title">Visibility and graphics</p>
          <label title="Layers outside the active phase recede, as on the plan">
            <input type="checkbox" checked={view3d.fadeByPhase} onChange={event => onView3d({ ...view3d, fadeByPhase: event.target.checked })} />
            Fade by phase
          </label>
          <label title="See through walls, floors, ceilings, doors and windows to the equipment inside">
            <input type="checkbox" checked={view3d.ghostSurfaces} onChange={event => onView3d({ ...view3d, ghostSurfaces: event.target.checked })} />
            Ghost surfaces
          </label>
          <label title="Walls, doors, windows, floors and roofs in the materials of their constructions. Off shows plain plan colours.">
            <input type="checkbox" checked={view3d.realistic} onChange={event => onView3d({ ...view3d, realistic: event.target.checked })} />
            Realistic materials
          </label>
          <label title="Sun shadows, for depth">
            <input type="checkbox" checked={view3d.shadows} onChange={event => onView3d({ ...view3d, shadows: event.target.checked })} />
            Shadows
          </label>
          <label title="A sky over the horizon. Off shows a plain background.">
            <input type="checkbox" checked={view3d.sky} onChange={event => onView3d({ ...view3d, sky: event.target.checked })} />
            Sky and horizon
          </label>
          <div className="vg-grid" role="group" aria-label="Category visibility and transparency">
            <span className="vg-head">Category</span>
            <span className="vg-head">Transparency</span>
            {SCENE_CATEGORIES.map(entry => {
              const graphics = view3d.categories[entry.id];
              const set = (patch: Partial<typeof graphics>) => onView3d({ ...view3d, categories: { ...view3d.categories, [entry.id]: { ...graphics, ...patch } } });
              return (
                <Fragment key={entry.id}>
                  <label>
                    <input type="checkbox" checked={graphics.visible} onChange={event => set({ visible: event.target.checked })} />
                    {entry.label}
                  </label>
                  <span className="vg-slider">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={10}
                      value={graphics.transparency}
                      disabled={!graphics.visible}
                      aria-label={`${entry.label} transparency`}
                      onChange={event => set({ transparency: Number(event.target.value) })}
                    />
                    <output>{graphics.transparency}%</output>
                  </span>
                </Fragment>
              );
            })}
          </div>
          <button type="button" className="vg-reset" onClick={() => onView3d(defaultView3D())}>
            Reset visibility and graphics
          </button>
        </>
      )}
    </div>
  );
}

/** A catalogue row to drag onto the plan. With `onPick`, a click arms it as a tool instead. */
function DuctBar({
  project,
  tool,
  showSize,
  onShowSize,
  onChange,
}: {
  project: Project;
  tool: Extract<EditorTool, { kind: 'duct' }>;
  showSize: boolean;
  onShowSize: (show: boolean) => void;
  onChange: (tool: EditorTool) => void;
}) {
  const product = getDuctProduct(tool.catalogId) ?? DUCT_CATALOG[0];
  const systems = systemsForProduct(product, project.systems);
  const system = systems.find(item => item.id === tool.systemId);
  const services = system ? servicesFor(product, system.kind) : [];
  const stream = system ? DUCT_STREAMS.find(item => item.kind === system.kind && item.service === tool.service) : undefined;
  const unit = lengthUnit(project.units);
  const pickProduct = (catalogId: string) => {
    const next = getDuctProduct(catalogId);
    if (!next) return;
    const nextSystems = systemsForProduct(next, project.systems);
    const nextSystem = nextSystems.find(item => item.id === tool.systemId) ?? nextSystems[0];
    const nextServices = nextSystem ? servicesFor(next, nextSystem.kind) : [];
    const size = next.sizes?.[0];
    onChange({
      kind: 'duct',
      catalogId: next.id,
      systemId: nextSystem?.id ?? '',
      service: nextServices[0] ?? 'supply',
      shape: next.shape,
      widthM: size?.widthM ?? next.defaultWidthIn * 0.0254,
      heightM: next.shape === 'rect' ? (next.defaultHeightIn ?? 12) * 0.0254 : null,
    });
  };
  return (
    <div className="duct-toolbar">
      <div className="duct-toolbar-row">
        <label>
          Duct
          <select aria-label="Duct product" value={product.id} onChange={event => pickProduct(event.target.value)}>
            {DUCT_CATALOG.map(item => (
              <option key={item.id} value={item.id}>
                {item.manufacturer} {item.model}
              </option>
            ))}
          </select>
        </label>
        <label>
          System
          <select
            aria-label="Duct system"
            value={system?.id ?? ''}
            onChange={event => {
              const nextSystem = systems.find(item => item.id === event.target.value);
              const nextServices = nextSystem ? servicesFor(product, nextSystem.kind) : [];
              onChange({ ...tool, systemId: nextSystem?.id ?? '', service: nextServices[0] ?? tool.service });
            }}
          >
            {systems.length === 0 && <option value="">No matching system</option>}
            {systems.map(item => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Stream
          <select
            aria-label="Duct stream"
            value={services.includes(tool.service) ? tool.service : services[0] ?? ''}
            onChange={event => onChange({ ...tool, service: event.target.value as DuctService })}
          >
            {services.map(service => {
              const item = system ? DUCT_STREAMS.find(entry => entry.kind === system.kind && entry.service === service) : undefined;
              return (
                <option key={service} value={service}>
                  {item?.label ?? DUCT_SERVICES.find(entry => entry.id === service)?.label ?? service}
                </option>
              );
            })}
          </select>
        </label>
        {product.sizes ? (
          <label>
            Diameter
            <select
              aria-label="Duct diameter"
              value={product.sizes.find(size => Math.abs(size.widthM - tool.widthM) < 0.002)?.id ?? product.sizes[0]?.id}
              onChange={event => {
                const size = product.sizes?.find(item => item.id === event.target.value);
                if (size) onChange({ ...tool, shape: 'round', widthM: size.widthM, heightM: null });
              }}
            >
              {product.sizes.map(size => (
                <option key={size.id} value={size.id}>
                  {size.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <>
            <label>
              Width ({unit})
              <input
                key={`duct-w-${tool.widthM}`}
                aria-label="Duct width"
                defaultValue={formatNumber(mToLength(tool.widthM, project.units), 2)}
                inputMode="decimal"
                onBlur={event => {
                  const meters = lengthToM(Number(event.target.value), project.units);
                  if (meters > 0.05) onChange({ ...tool, widthM: meters });
                }}
              />
            </label>
            <label>
              Height ({unit})
              <input
                key={`duct-h-${tool.heightM}`}
                aria-label="Duct height"
                defaultValue={formatNumber(mToLength(tool.heightM ?? tool.widthM, project.units), 2)}
                inputMode="decimal"
                onBlur={event => {
                  const meters = lengthToM(Number(event.target.value), project.units);
                  if (meters > 0.05) onChange({ ...tool, heightM: meters });
                }}
              />
            </label>
          </>
        )}
        <label className="duct-check">
          <input type="checkbox" checked={showSize} onChange={event => onShowSize(event.target.checked)} />
          Show duct width
        </label>
        {stream && <span className="duct-swatch" style={{ background: ink(stream.color) }} title={stream.label} />}
      </div>
      <DuctLegend currentId={stream?.id} />
      {systems.length === 0 && <p className="muted">Add a {product.systemKinds.join(', ')} system before drawing this duct.</p>}
    </div>
  );
}
