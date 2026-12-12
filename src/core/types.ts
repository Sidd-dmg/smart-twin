// ───────────────────────────────────────────────────────────────
// Core domain types for the digital twin.
// Device *definitions* (plugins) are separate from device *instances*.
// ───────────────────────────────────────────────────────────────

export type Zone = 'home' | 'society';
export type DeviceCategory = 'sensor' | 'actuator' | 'meter';
export type SimMode = 'auto' | 'random' | 'manual';
export type Value = number | boolean;

export interface Capability {
  key: string;
  label: string;
  type: 'boolean' | 'range' | 'color' | 'enum';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: string[];
}

/** A plugin-style device definition. Adding a new device = adding one of these. */
export interface DeviceDefinition {
  type: string;
  name: string;
  category: DeviceCategory;
  group: string;
  icon: string;
  description: string;
  zones?: Zone[];
  // sensors
  unit?: string;
  valueType?: 'number' | 'boolean';
  range?: [number, number];
  decimals?: number;
  defaultInterval?: number; // seconds (real) between telemetry updates
  /** physics-based reading ("auto" simulation mode) */
  measure?: (w: World, d: DeviceInstance) => Value;
  /** labels for boolean sensors */
  trueLabel?: string;
  falseLabel?: string;
  // actuators
  capabilities?: Capability[];
  defaultState?: Record<string, any>;
  /** electrical load in watts for the given state */
  power?: (s: Record<string, any>, d: DeviceInstance, w: World) => number;
  // meters
  meter?: { kind: 'electric' | 'water' | 'gas' | 'solar'; unit: string; rateUnit: string; tariffKey: keyof Tariffs };
}

export interface SimConfig {
  mode: SimMode;
  manual: Value;
  min: number;
  max: number;
  interval: number; // seconds between updates
}

export interface DeviceInstance {
  id: string;
  type: string;
  name: string;
  zone: Zone;
  location: string; // room id, apartment id, or society area
  pos?: { x: number; y: number };
  bind?: Record<string, string>;
  online: boolean;
  value?: Value; // sensors
  sim?: SimConfig;
  state: Record<string, any>; // actuators + meters
  power?: number;
  history: number[];
  lastPublish?: number;
  lastSeen?: number;
}

// ── World (live simulation state) ───────────────────────────────

export interface RoomEnv {
  temp: number;
  humidity: number;
  lux: number;
  co2: number;
  smoke: number; // 0..100 obscuration %
  gas: number; // ppm LPG
  noise: number;
  occupancy: number;
  motion: boolean;
  lastMotion: number; // sim minutes
  heatGain: number; // external injected heat (scenario)
  leak: boolean;
  glassBreak: boolean;
  vibration: number;
}

export interface Room {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  floor: 'wood' | 'tile' | 'stone' | 'deck';
  windows?: { side: 'n' | 's' | 'e' | 'w'; at: number; len: number }[];
  env: RoomEnv;
}

export interface Person {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  path: { x: number; y: number }[];
  room: string | null; // null → outside
  routine: boolean;
  dwellUntil: number; // sim minutes
  moving: boolean;
  activity?: string;
}

export interface Tank {
  id: string;
  name: string;
  kind: 'underground' | 'overhead';
  capacity: number; // litres
  volume: number;
  low: number; // % start filling
  high: number; // % stop filling
  critical: number; // % dry-run / overflow
  inflow: number; // L/min (live)
  outflow: number;
  filling: boolean;
  serves?: string[]; // tower ids
}

export interface Apartment {
  id: string; // A-101
  tower: string;
  floor: number;
  unit: number;
  occupants: number;
  profile: number; // usage multiplier
  leak: boolean;
  abnormal: boolean;
  flow: number; // L/min
  total: number; // litres lifetime
  today: number;
  month: number;
  noFlowMinutes: number;
  continuousFlowMinutes: number;
  meterOnline: boolean;
  power: number; // kW
  kwhMonth: number;
}

export interface WaterConfig {
  enabled: boolean;
  priority: string[]; // overhead tank ids, in fill order
  sequential: boolean;
  sources: string[]; // underground tank ids in preference order
  minSourceToStart: number; // %
  dryRun: number; // %
  overflow: number; // %
  primaryPump: string;
  backupPump: string;
  borewellAuto: boolean;
  borewellStart: number;
  borewellStop: number;
  municipalAuto: boolean;
  municipalStart: number;
  municipalStop: number;
  pumpFlow: number; // L/min
  municipalFlow: number;
  borewellFlow: number;
  leakMinutes: number; // continuous flow → leak suspicion
  abnormalFactor: number;
}

export interface SocietyState {
  tanks: Record<string, Tank>;
  apartments: Apartment[];
  towers: { id: string; name: string; floors: number; units: number; tank: string }[];
  water: WaterConfig;
  totals: {
    municipalIn: number;
    borewellIn: number;
    apartmentUse: number;
    commonUse: number;
    initialStorage: number;
    pipeLoss: number;
  };
  pipeLeak: boolean;
  commonFlow: number;
  municipalSupply: boolean;
  commonPowerKw: number;
  solarKw: number;
  todayDate: number;
}

export interface HomeState {
  rooms: Room[];
  people: Person[];
  tank: { capacity: number; volume: number; inflow: number; outflow: number };
  power: number; // W
  solar: number; // W
  waterFlow: number; // L/min
  security: 'disarmed' | 'armed_away' | 'armed_home';
  activeScene: string | null;
}

export interface Tariffs {
  electricity: number; // per kWh
  water: number; // per kL
  gas: number; // per m³
  solar: number; // feed-in credit per kWh
  currency: string;
}

export interface LogEntry {
  id: number;
  t: number; // sim minutes
  real: number;
  kind: 'sensor' | 'rule' | 'action' | 'alert' | 'system' | 'scene' | 'code' | 'scenario' | 'person';
  level?: 'info' | 'success' | 'warning' | 'critical';
  source: string;
  message: string;
  zone?: Zone;
  deviceId?: string;
}

export interface Alert {
  id: number;
  t: number;
  level: 'warning' | 'critical' | 'info';
  title: string;
  detail: string;
  zone: Zone;
  ack: boolean;
  key: string;
}

export interface World {
  clock: number; // sim minutes since start of day 0
  devices: Record<string, DeviceInstance>;
  home: HomeState;
  society: SocietyState;
  weather: { outdoorTemp: number; outdoorHumidity: number; daylight: number; cloud: number };
}

// ── Automations ─────────────────────────────────────────────────

export interface FlowNodeData {
  kind: string;
  label?: string;
  params: Record<string, any>;
  [k: string]: unknown;
}

export interface FlowNode {
  id: string;
  type: string; // 'block'
  position: { x: number; y: number };
  data: FlowNodeData;
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

export interface Automation {
  id: string;
  name: string;
  description?: string;
  zone: Zone;
  enabled: boolean;
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export interface Script {
  id: string;
  name: string;
  code: string;
  enabled: boolean;
}

export interface ScenarioStep {
  at: number; // seconds after start (real, scaled by speed)
  action: string; // see scenario runner
  args: Record<string, any>;
  label: string;
}

export interface CustomScenario {
  id: string;
  name: string;
  description: string;
  zone: Zone;
  steps: ScenarioStep[];
}

export interface ProjectData {
  world: World;
  automations: Automation[];
  scripts: Script[];
  customScenarios: CustomScenario[];
  tariffs: Tariffs;
}

export interface Project {
  id: string;
  name: string;
  updated: number;
  data: ProjectData;
}
