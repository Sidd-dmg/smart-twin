import type {
  World, DeviceInstance, Room, RoomEnv, Apartment, Tank, Automation, Script, ProjectData, Tariffs, Zone, FlowNode, FlowEdge,
} from './types';
import { getDef } from './devices/definitions';

// ───────────────────────────────────────────────────────────────
// Default demonstration project: a smart villa + a 3-tower society
// ───────────────────────────────────────────────────────────────

export const PLAN_W = 1000;
export const PLAN_H = 620;

const baseEnv = (o: Partial<RoomEnv> = {}): RoomEnv => ({
  temp: 27, humidity: 55, lux: 120, co2: 520, smoke: 0, gas: 0, noise: 38, occupancy: 0, motion: false,
  lastMotion: -999, heatGain: 0, leak: false, glassBreak: false, vibration: 0, ...o,
});

export function makeRooms(): Room[] {
  return [
    { id: 'living', name: 'Living Room', x: 0, y: 0, w: 460, h: 300, floor: 'wood', env: baseEnv({ temp: 27.5 }),
      windows: [{ side: 'n', at: 80, len: 300 }, { side: 'w', at: 60, len: 160 }] },
    { id: 'kitchen', name: 'Kitchen', x: 460, y: 0, w: 260, h: 300, floor: 'tile', env: baseEnv({ temp: 28 }),
      windows: [{ side: 'n', at: 60, len: 140 }] },
    { id: 'balcony', name: 'Balcony', x: 720, y: 0, w: 280, h: 300, floor: 'deck', env: baseEnv({ temp: 29, humidity: 62 }) },
    { id: 'entrance', name: 'Entrance', x: 0, y: 300, w: 220, h: 320, floor: 'stone', env: baseEnv({ temp: 27 }) },
    { id: 'utility', name: 'Utility', x: 220, y: 300, w: 240, h: 320, floor: 'stone', env: baseEnv({ temp: 28.5 }) },
    { id: 'bathroom', name: 'Bathroom', x: 460, y: 300, w: 180, h: 320, floor: 'tile', env: baseEnv({ temp: 27, humidity: 64 }),
      windows: [{ side: 's', at: 50, len: 80 }] },
    { id: 'bedroom', name: 'Bedroom', x: 640, y: 300, w: 360, h: 320, floor: 'wood', env: baseEnv({ temp: 27.8 }),
      windows: [{ side: 'e', at: 70, len: 180 }, { side: 's', at: 90, len: 180 }] },
  ];
}

/** Door points connecting rooms (used for walking paths & drawing wall gaps). */
export const DOORS: { a: string; b: string; x: number; y: number; axis: 'h' | 'v' }[] = [
  { a: 'outside', b: 'entrance', x: 0, y: 470, axis: 'v' },
  { a: 'entrance', b: 'living', x: 110, y: 300, axis: 'h' },
  { a: 'living', b: 'kitchen', x: 460, y: 190, axis: 'v' },
  { a: 'kitchen', b: 'balcony', x: 720, y: 150, axis: 'v' },
  { a: 'living', b: 'utility', x: 350, y: 300, axis: 'h' },
  { a: 'kitchen', b: 'bathroom', x: 550, y: 300, axis: 'h' },
  { a: 'kitchen', b: 'bedroom', x: 680, y: 300, axis: 'h' },
];

export const HUB = { x: 335, y: 500 };

export function makeDevice(
  type: string, id: string, name: string, zone: Zone, location: string,
  pos?: { x: number; y: number }, bind?: Record<string, string>, state: Record<string, any> = {},
): DeviceInstance {
  const def = getDef(type);
  const d: DeviceInstance = {
    id, type, name, zone, location, pos, bind, online: true,
    state: { ...(def.defaultState ?? {}), ...state }, history: [],
  };
  if (def.category === 'sensor') {
    d.value = def.valueType === 'boolean' ? false : def.range?.[0] ?? 0;
    d.sim = { mode: 'auto', manual: def.valueType === 'boolean' ? false : (def.range?.[0] ?? 0), min: def.range?.[0] ?? 0, max: def.range?.[1] ?? 100, interval: def.defaultInterval ?? 2 };
  }
  return d;
}

function homeDevices(): DeviceInstance[] {
  const H = (type: string, id: string, name: string, loc: string, x: number, y: number, bind?: Record<string, string>, st?: Record<string, any>) =>
    makeDevice(type, id, name, 'home', loc, { x, y }, bind, st);
  return [
    // Living
    H('temperature', 'living.temp', 'Living Temperature', 'living', 40, 40),
    H('humidity', 'living.humidity', 'Living Humidity', 'living', 90, 40),
    H('pir', 'living.motion', 'Living Motion', 'living', 420, 40),
    H('mmwave', 'living.occupancy', 'Living Presence', 'living', 420, 260),
    H('light_level', 'living.light_level', 'Living Light Level', 'living', 140, 40),
    H('dimmer', 'living.main', 'Living Main Light', 'living', 230, 150, undefined, { brightness: 85 }),
    H('rgb_light', 'living.accent', 'Living Accent Strip', 'living', 60, 215),
    H('ceiling_fan', 'living.fan', 'Living Ceiling Fan', 'living', 330, 150),
    H('blinds', 'living.blinds', 'Living Blinds', 'living', 230, 14),
    H('plug', 'living.tv', 'TV & Media (plug)', 'living', 140, 215, undefined, { load: 160 }),
    H('glass_break', 'living.glass', 'Living Glass Break', 'living', 20, 140),
    H('air_quality', 'living.aqi', 'Living Air Quality', 'living', 190, 40),
    // Kitchen
    H('gas', 'kitchen.gas', 'Kitchen Gas Sensor', 'kitchen', 680, 40),
    H('smoke', 'kitchen.smoke', 'Kitchen Smoke Detector', 'kitchen', 590, 40),
    H('temperature', 'kitchen.temp', 'Kitchen Temperature', 'kitchen', 500, 40),
    H('exhaust_fan', 'kitchen.exhaust', 'Kitchen Chimney Exhaust', 'kitchen', 680, 110),
    H('light', 'kitchen.light', 'Kitchen Light', 'kitchen', 590, 150),
    H('pir', 'kitchen.motion', 'Kitchen Motion', 'kitchen', 500, 215),
    H('solenoid_valve', 'kitchen.gas_valve', 'Gas Shut-off Valve', 'kitchen', 680, 200),
    H('gas_meter', 'kitchen.gas_meter', 'Kitchen Gas Meter', 'kitchen', 680, 250),
    H('plug', 'kitchen.fridge', 'Refrigerator (plug)', 'kitchen', 590, 225, undefined, { load: 150 }),
    // Balcony
    H('light', 'balcony.light', 'Balcony Light', 'balcony', 860, 150),
    H('light_level', 'balcony.lux', 'Outdoor Light Level', 'balcony', 960, 40),
    H('irrigation_valve', 'balcony.irrigation', 'Planter Drip Irrigation', 'balcony', 960, 260),
    H('humidity', 'balcony.humidity', 'Outdoor Humidity', 'balcony', 760, 40),
    // Entrance
    H('door_lock', 'entrance.lock', 'Front Door Lock', 'entrance', 26, 470),
    H('door_contact', 'entrance.door', 'Front Door Contact', 'entrance', 26, 410, { door: 'entrance.lock' }),
    H('pir', 'entrance.motion', 'Entrance Motion', 'entrance', 180, 340),
    H('light', 'entrance.light', 'Entrance Light', 'entrance', 110, 450),
    H('camera_occupancy', 'entrance.camera', 'Door Camera (AI)', 'entrance', 40, 340),
    // Utility
    H('water_level', 'utility.tank_level', 'Home Tank Level', 'utility', 252, 345, { tank: 'home' }),
    H('pump', 'utility.pump', 'Booster Pump', 'utility', 410, 345),
    H('motor_valve', 'utility.main_valve', 'Main Water Valve', 'utility', 420, 420),
    H('water_flow', 'utility.flow', 'Main Flow Sensor', 'utility', 420, 470, { scope: 'home' }),
    H('water_meter', 'utility.water_meter', 'Home Water Meter', 'utility', 420, 520, { scope: 'home' }),
    H('electric_meter_3p', 'utility.energy', '3-Phase Energy Meter', 'utility', 250, 560, { scope: 'home' }),
    H('solar_meter', 'utility.solar', 'Rooftop Solar Meter', 'utility', 310, 560, { scope: 'home' }),
    H('voltage', 'utility.voltage', 'Mains Voltage', 'utility', 250, 520),
    H('current', 'utility.current', 'Mains Current', 'utility', 250, 480),
    H('power_sensor', 'utility.power', 'Total Power', 'utility', 250, 440),
    H('plug', 'utility.washer', 'Washing Machine (plug)', 'utility', 380, 560, undefined, { on: false, load: 550 }),
    // Bathroom
    H('water_leak', 'bathroom.leak', 'Bathroom Leak Sensor', 'bathroom', 500, 545),
    H('humidity', 'bathroom.humidity', 'Bathroom Humidity', 'bathroom', 490, 330),
    H('water_heater', 'bathroom.heater', 'Water Heater', 'bathroom', 610, 400),
    H('exhaust_fan', 'bathroom.exhaust', 'Bathroom Exhaust', 'bathroom', 610, 330),
    H('water_meter', 'bathroom.water_meter', 'Bathroom Water Meter', 'bathroom', 610, 545, { room: 'bathroom' }),
    H('light', 'bathroom.light', 'Bathroom Light', 'bathroom', 550, 450),
    H('pir', 'bathroom.motion', 'Bathroom Motion', 'bathroom', 490, 400),
    // Bedroom
    H('temperature', 'bedroom.temp', 'Bedroom Temperature', 'bedroom', 680, 340),
    H('mmwave', 'bedroom.occupancy', 'Bedroom Presence', 'bedroom', 955, 560),
    H('dimmer', 'bedroom.light', 'Bedroom Light', 'bedroom', 800, 420, undefined, { brightness: 70 }),
    H('ceiling_fan', 'bedroom.fan', 'Bedroom Fan', 'bedroom', 880, 500),
    H('ac', 'bedroom.ac', 'Bedroom AC', 'bedroom', 820, 330),
    H('curtains', 'bedroom.curtains', 'Bedroom Curtains', 'bedroom', 986, 460),
    H('co2', 'bedroom.co2', 'Bedroom CO₂', 'bedroom', 730, 340),
  ];
}

// ── Society ────────────────────────────────────────────────────────────────

export const TOWERS = [
  { id: 'A', name: 'Tower A', floors: 4, units: 3, tank: 'oh_a' },
  { id: 'B', name: 'Tower B', floors: 4, units: 3, tank: 'oh_b' },
  { id: 'C', name: 'Tower C', floors: 4, units: 3, tank: 'oh_c' },
];

function makeTanks(): Record<string, Tank> {
  const T = (id: string, name: string, kind: Tank['kind'], capacity: number, pct: number, low: number, high: number, critical: number, serves?: string[]): Tank =>
    ({ id, name, kind, capacity, volume: (capacity * pct) / 100, low, high, critical, inflow: 0, outflow: 0, filling: false, serves });
  return {
    ug_a: T('ug_a', 'Underground Tank A (Municipal)', 'underground', 60000, 72, 40, 95, 10),
    ug_b: T('ug_b', 'Underground Tank B (Borewell)', 'underground', 40000, 58, 30, 90, 10),
    oh_a: T('oh_a', 'Overhead Tank A', 'overhead', 8000, 64, 25, 90, 95, ['A']),
    oh_b: T('oh_b', 'Overhead Tank B', 'overhead', 8000, 46, 25, 90, 95, ['B']),
    oh_c: T('oh_c', 'Overhead Tank C', 'overhead', 8000, 78, 25, 90, 95, ['C']),
  };
}

function makeApartments(): Apartment[] {
  const out: Apartment[] = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  for (const t of TOWERS) {
    for (let f = 1; f <= t.floors; f++) {
      for (let u = 1; u <= t.units; u++) {
        const occupants = 2 + Math.floor(rnd() * 4);
        const profile = 0.75 + rnd() * 0.6;
        const month = Math.round(occupants * 135 * 11 * profile * (0.9 + rnd() * 0.2));
        out.push({
          id: `${t.id}-${f}0${u}`, tower: t.id, floor: f, unit: u, occupants, profile, leak: false, abnormal: false,
          flow: 0, total: month + 80000 + Math.round(rnd() * 40000), today: Math.round(occupants * 135 * 0.62 * profile), month,
          noFlowMinutes: 0, continuousFlowMinutes: 0, meterOnline: true, power: 0.6, kwhMonth: Math.round(occupants * 40 + rnd() * 80),
        });
      }
    }
  }
  return out;
}

function societyDevices(apts: Apartment[]): DeviceInstance[] {
  const S = (type: string, id: string, name: string, loc: string, bind?: Record<string, string>, st?: Record<string, any>) =>
    makeDevice(type, id, name, 'society', loc, undefined, bind, st);
  const list: DeviceInstance[] = [
    S('water_level', 'tank.ug_a.level', 'UG Tank A Level', 'Plant room', { tank: 'ug_a' }),
    S('water_level', 'tank.ug_b.level', 'UG Tank B Level', 'Plant room', { tank: 'ug_b' }),
    S('water_level', 'tank.oh_a.level', 'OH Tank A Level', 'Tower A roof', { tank: 'oh_a' }),
    S('water_level', 'tank.oh_b.level', 'OH Tank B Level', 'Tower B roof', { tank: 'oh_b' }),
    S('water_level', 'tank.oh_c.level', 'OH Tank C Level', 'Tower C roof', { tank: 'oh_c' }),
    S('float_switch', 'tank.oh_a.float', 'OH-A High Float', 'Tower A roof', { tank: 'oh_a', at: '95' }),
    S('float_switch', 'tank.oh_b.float', 'OH-B High Float', 'Tower B roof', { tank: 'oh_b', at: '95' }),
    S('float_switch', 'tank.oh_c.float', 'OH-C High Float', 'Tower C roof', { tank: 'oh_c', at: '95' }),
    S('water_quality', 'tank.ug_b.tds', 'Borewell TDS', 'Plant room', { tank: 'ug_b' }),
    S('water_pressure', 'tank.oh_a.pressure', 'Tower A Line Pressure', 'Tower A', { tank: 'oh_a' }),
    S('water_flow', 'flow.transfer', 'Transfer Line Flow', 'Plant room', { scope: 'transfer', tank: 'oh_a' }),
    S('pump', 'pump.transfer_a', 'Transfer Pump A (Duty)', 'Plant room', undefined, { on: false }),
    S('pump', 'pump.transfer_b', 'Transfer Pump B (Standby)', 'Plant room', undefined, { on: false }),
    S('pump', 'pump.borewell', 'Borewell Submersible', 'Borewell', undefined, { on: false }),
    S('motor_valve', 'valve.municipal', 'Municipal Inlet Valve', 'Main gate', undefined, { on: true }),
    S('motor_valve', 'valve.ug_a', 'Suction Valve UG-A', 'Plant room', undefined, { on: true }),
    S('motor_valve', 'valve.ug_b', 'Suction Valve UG-B', 'Plant room', undefined, { on: false, opening: 0 }),
    S('motor_valve', 'valve.oh_a', 'Delivery Valve OH-A', 'Tower A roof', undefined, { on: false, opening: 0 }),
    S('motor_valve', 'valve.oh_b', 'Delivery Valve OH-B', 'Tower B roof', undefined, { on: false, opening: 0 }),
    S('motor_valve', 'valve.oh_c', 'Delivery Valve OH-C', 'Tower C roof', undefined, { on: false, opening: 0 }),
    S('irrigation_valve', 'valve.irrigation', 'Garden Irrigation', 'Landscape'),
    S('flow_meter', 'meter.municipal', 'Municipal Bulk Meter', 'Main gate', { scope: 'municipal' }),
    S('flow_meter', 'meter.borewell', 'Borewell Meter', 'Borewell', { scope: 'borewell' }),
    S('water_meter', 'meter.common_water', 'Common Area Water', 'Clubhouse', { scope: 'common' }),
    S('electric_meter_3p', 'meter.common_power', 'Common Area Energy', 'Plant room', { scope: 'common' }),
    S('solar_meter', 'meter.solar', 'Society Solar Plant (40 kWp)', 'Rooftops', { scope: 'society' }),
    S('switch', 'common.street_lights', 'Street & Podium Lights', 'Landscape', undefined, { on: true, load: 1400 }),
  ];
  for (const a of apts) {
    list.push(S('water_meter', `apt.${a.id}.water`, `Water Meter ${a.id}`, a.id, { apartment: a.id }, { total: a.total, today: a.today, month: a.month }));
  }
  return list;
}

// ── Automations (visual flows) ─────────────────────────────────────────────

let nid = 0;
const n = (kind: string, x: number, y: number, params: Record<string, any> = {}): FlowNode => ({ id: `n${++nid}`, type: 'block', position: { x, y }, data: { kind, params } });
const e = (s: FlowNode, t: FlowNode, sh?: string, th?: string): FlowEdge => ({ id: `e_${s.id}_${t.id}_${sh ?? ''}_${th ?? ''}`, source: s.id, target: t.id, sourceHandle: sh ?? null, targetHandle: th ?? null });

function flow(id: string, name: string, description: string, zone: Zone, enabled: boolean, build: () => { nodes: FlowNode[]; edges: FlowEdge[] }): Automation {
  nid = 0;
  const { nodes, edges } = build();
  return { id, name, description, zone, enabled, nodes, edges };
}

export function defaultAutomations(): Automation[] {
  return [
    flow('auto_light', 'Living room · Auto lighting', 'Presence + darkness turns the main light on; 5 min vacancy turns it off.', 'home', true, () => {
      const occ = n('sensor', 0, 40, { device: 'living.occupancy' });
      const lux = n('sensor', 0, 190, { device: 'living.light_level' });
      const lt = n('compare', 260, 190, { op: '<', value: 100 });
      const and = n('and', 480, 90);
      const on = n('action', 700, 60, { device: 'living.main', command: 'turnOn' });
      const not = n('not', 260, 340);
      const hold = n('stays', 480, 330, { minutes: 5 });
      const off = n('action', 700, 330, { device: 'living.main', command: 'turnOff' });
      return { nodes: [occ, lux, lt, and, on, not, hold, off], edges: [e(occ, and, 'out', 'in'), e(lux, lt, 'out', 'a'), e(lt, and, 'out', 'in'), e(and, on, 'out', 'in'), e(occ, not, 'out', 'in'), e(not, hold, 'out', 'in'), e(hold, off, 'out', 'in')] };
    }),
    flow('auto_entrance', 'Entrance · Motion light', 'Motion at the entrance lights the foyer; 2 min without motion switches it off.', 'home', true, () => {
      const m = n('sensor', 0, 60, { device: 'entrance.motion' });
      const on = n('action', 480, 20, { device: 'entrance.light', command: 'turnOn' });
      const not = n('not', 200, 180);
      const hold = n('stays', 380, 180, { minutes: 2 });
      const off = n('action', 600, 180, { device: 'entrance.light', command: 'turnOff' });
      return { nodes: [m, on, not, hold, off], edges: [e(m, on, 'out', 'in'), e(m, not, 'out', 'in'), e(not, hold, 'out', 'in'), e(hold, off, 'out', 'in')] };
    }),
    flow('auto_rooms', 'Kitchen & bath · Motion lights', 'Occupancy-driven lighting for kitchen and bathroom.', 'home', true, () => {
      const k = n('sensor', 0, 20, { device: 'kitchen.motion' });
      const kon = n('action', 520, 0, { device: 'kitchen.light', command: 'turnOn' });
      const kn = n('not', 200, 110); const kh = n('stays', 360, 110, { minutes: 3 });
      const koff = n('action', 560, 110, { device: 'kitchen.light', command: 'turnOff' });
      const b = n('sensor', 0, 250, { device: 'bathroom.motion' });
      const bon = n('action', 520, 230, { device: 'bathroom.light', command: 'turnOn' });
      const bn = n('not', 200, 340); const bh = n('stays', 360, 340, { minutes: 3 });
      const boff = n('action', 560, 340, { device: 'bathroom.light', command: 'turnOff' });
      return { nodes: [k, kon, kn, kh, koff, b, bon, bn, bh, boff], edges: [e(k, kon, 'out', 'in'), e(k, kn, 'out', 'in'), e(kn, kh, 'out', 'in'), e(kh, koff, 'out', 'in'), e(b, bon, 'out', 'in'), e(b, bn, 'out', 'in'), e(bn, bh, 'out', 'in'), e(bh, boff, 'out', 'in')] };
    }),
    flow('auto_climate', 'Living room · Fan thermostat', 'Hysteresis: fan ON above 28 °C, OFF below 25 °C.', 'home', true, () => {
      const t = n('sensor', 0, 80, { device: 'living.temp' });
      const h = n('hysteresis', 240, 70, { low: 25, high: 28, mode: 'above' });
      const iff = n('if', 470, 75);
      const on = n('action', 680, 20, { device: 'living.fan', command: 'turnOn' });
      const off = n('action', 680, 170, { device: 'living.fan', command: 'turnOff' });
      return { nodes: [t, h, iff, on, off], edges: [e(t, h, 'out', 'in'), e(h, iff, 'out', 'in'), e(iff, on, 'then', 'in'), e(iff, off, 'else', 'in')] };
    }),
    flow('auto_bedroom', 'Bedroom · Smart AC', 'Cool to 24 °C when occupied and above 27 °C; off after 10 min vacant.', 'home', true, () => {
      const t = n('sensor', 0, 20, { device: 'bedroom.temp' });
      const gt = n('compare', 220, 20, { op: '>', value: 27 });
      const p = n('sensor', 0, 170, { device: 'bedroom.occupancy' });
      const and = n('and', 440, 80);
      const on = n('action', 640, 40, { device: 'bedroom.ac', command: 'setTarget', value: 24 });
      const not = n('not', 220, 300); const hold = n('stays', 420, 300, { minutes: 10 });
      const off = n('action', 640, 300, { device: 'bedroom.ac', command: 'turnOff' });
      return { nodes: [t, gt, p, and, on, not, hold, off], edges: [e(t, gt, 'out', 'a'), e(gt, and, 'out', 'in'), e(p, and, 'out', 'in'), e(and, on, 'out', 'in'), e(p, not, 'out', 'in'), e(not, hold, 'out', 'in'), e(hold, off, 'out', 'in')] };
    }),
    flow('auto_safety', 'Kitchen · Fire & gas safety', 'Gas > 400 ppm or smoke → exhaust ON, gas valve shut, door unlocked, lights ON, critical alert.', 'home', true, () => {
      const g = n('sensor', 0, 20, { device: 'kitchen.gas' });
      const gt = n('compare', 220, 20, { op: '>', value: 400 });
      const s = n('sensor', 0, 170, { device: 'kitchen.smoke' });
      const or = n('or', 430, 90);
      const a1 = n('action', 640, -60, { device: 'kitchen.exhaust', command: 'turnOn' });
      const a2 = n('action', 640, 40, { device: 'kitchen.gas_valve', command: 'turnOff' });
      const a3 = n('action', 640, 140, { device: 'entrance.lock', command: 'unlock' });
      const a4 = n('action', 640, 240, { device: 'living.main', command: 'turnOn' });
      const al = n('alert', 640, 340, { level: 'critical', message: 'Fire / gas hazard detected in kitchen — safety sequence executed' });
      return { nodes: [g, gt, s, or, a1, a2, a3, a4, al], edges: [e(g, gt, 'out', 'a'), e(gt, or, 'out', 'in'), e(s, or, 'out', 'in'), e(or, a1, 'out', 'in'), e(or, a2, 'out', 'in'), e(or, a3, 'out', 'in'), e(or, a4, 'out', 'in'), e(or, al, 'out', 'in')] };
    }),
    flow('auto_leak', 'Bathroom · Leak protection', 'Water on the floor closes the main valve and raises an alert.', 'home', true, () => {
      const l = n('sensor', 0, 60, { device: 'bathroom.leak' });
      const a = n('action', 300, 0, { device: 'utility.main_valve', command: 'close' });
      const al = n('alert', 300, 130, { level: 'critical', message: 'Water leak in bathroom — main valve closed' });
      return { nodes: [l, a, al], edges: [e(l, a, 'out', 'in'), e(l, al, 'out', 'in')] };
    }),
    flow('auto_humid', 'Bathroom · Humidity exhaust', 'Exhaust ON above 72 %RH, OFF below 62 %RH.', 'home', true, () => {
      const h = n('sensor', 0, 60, { device: 'bathroom.humidity' });
      const hy = n('hysteresis', 230, 50, { low: 62, high: 72, mode: 'above' });
      const iff = n('if', 460, 55);
      const on = n('action', 660, 0, { device: 'bathroom.exhaust', command: 'turnOn' });
      const off = n('action', 660, 140, { device: 'bathroom.exhaust', command: 'turnOff' });
      return { nodes: [h, hy, iff, on, off], edges: [e(h, hy, 'out', 'in'), e(hy, iff, 'out', 'in'), e(iff, on, 'then', 'in'), e(iff, off, 'else', 'in')] };
    }),
    flow('auto_tank', 'Home tank · Pump control', 'Booster pump fills the home tank below 25 % and stops at 90 %.', 'home', true, () => {
      const l = n('sensor', 0, 60, { device: 'utility.tank_level' });
      const hy = n('hysteresis', 230, 50, { low: 25, high: 90, mode: 'below' });
      const iff = n('if', 460, 55);
      const on = n('action', 660, 0, { device: 'utility.pump', command: 'turnOn' });
      const off = n('action', 660, 140, { device: 'utility.pump', command: 'turnOff' });
      return { nodes: [l, hy, iff, on, off], edges: [e(l, hy, 'out', 'in'), e(hy, iff, 'out', 'in'), e(iff, on, 'then', 'in'), e(iff, off, 'else', 'in')] };
    }),
    flow('auto_energy', 'Energy guard · Peak load', 'If total load exceeds 4.5 kW for 1 min, shed the washing machine and warn.', 'home', true, () => {
      const p = n('sensor', 0, 60, { device: 'utility.power' });
      const gt = n('compare', 220, 60, { op: '>', value: 4500 });
      const hold = n('stays', 430, 60, { minutes: 1 });
      const a = n('action', 650, 0, { device: 'utility.washer', command: 'turnOff' });
      const al = n('alert', 650, 130, { level: 'warning', message: 'Electricity demand above 4.5 kW — non-essential load shed' });
      return { nodes: [p, gt, hold, a, al], edges: [e(p, gt, 'out', 'a'), e(gt, hold, 'out', 'in'), e(hold, a, 'out', 'in'), e(hold, al, 'out', 'in')] };
    }),
    flow('soc_tank_demo', 'Society · OH-A refill (visual logic)', 'Example 3 from the spec as blocks. Disable the built-in water controller before enabling.', 'society', false, () => {
      const oh = n('sensor', 0, 20, { device: 'tank.oh_a.level' });
      const lt = n('compare', 230, 20, { op: '<', value: 25 });
      const ug = n('sensor', 0, 170, { device: 'tank.ug_a.level' });
      const gt = n('compare', 230, 170, { op: '>', value: 15 });
      const and = n('and', 450, 90);
      const v = n('action', 660, 20, { device: 'valve.oh_a', command: 'open' });
      const p = n('action', 660, 120, { device: 'pump.transfer_a', command: 'turnOn' });
      const ge = n('compare', 230, 320, { op: '>=', value: 90 });
      const stop = n('action', 660, 300, { device: 'pump.transfer_a', command: 'turnOff' });
      return { nodes: [oh, lt, ug, gt, and, v, p, ge, stop], edges: [e(oh, lt, 'out', 'a'), e(ug, gt, 'out', 'a'), e(lt, and, 'out', 'in'), e(gt, and, 'out', 'in'), e(and, v, 'out', 'in'), e(and, p, 'out', 'in'), e(oh, ge, 'out', 'a'), e(ge, stop, 'out', 'in')] };
    }),
  ];
}

export function defaultScripts(): Script[] {
  return [
    { id: 'scr_light', name: 'Occupancy lighting (code)', enabled: false, code: `// Runs in a sandboxed Web Worker. Device IDs autocomplete — try typing sensors.get("
automation.onSensorChange("living.occupancy", async (value) => {
  if (value === true) {
    const lux = await sensors.get("living.light_level");
    console.log("Presence detected, ambient light =", lux, "lux");
    if (lux < 100) {
      await actuators.light("living.main").turnOn();
    }
  }
});
` },
    { id: 'scr_water', name: 'Overhead tank refill (code)', enabled: false, code: `// Disable the built-in Water Controller (Smart Society → Controller) before running.
automation.every(1000, async () => {
  const overhead = sensors.get("tank.oh_a.level");
  const underground = sensors.get("tank.ug_a.level");

  if (overhead < 25 && underground > 15) {
    actuators.valve("valve.oh_a").open();
    actuators.pump("pump.transfer_a").turnOn();
  }

  if (overhead >= 90 || underground <= 10) {
    actuators.pump("pump.transfer_a").turnOff();
  }
});
` },
    { id: 'scr_comfort', name: 'Comfort report', enabled: false, code: `// Logs a comfort summary every 5 seconds and nudges the AC.
automation.every(5000, () => {
  const t = sensors.get("bedroom.temp");
  const co2 = sensors.get("bedroom.co2");
  console.log(\`Bedroom \${t.toFixed(1)} °C · CO₂ \${Math.round(co2)} ppm\`);
  if (co2 > 1200) notify("Bedroom air is stale — consider ventilation", "warning");
});
` },
  ];
}

export const defaultTariffs = (): Tariffs => ({ electricity: 8.5, water: 45, gas: 52, solar: 3.5, currency: '₹' });

export function makeWorld(): World {
  const apartments = makeApartments();
  const tanks = makeTanks();
  const devices: Record<string, DeviceInstance> = {};
  for (const d of [...homeDevices(), ...societyDevices(apartments)]) devices[d.id] = d;
  const initialStorage = Object.values(tanks).reduce((s, t) => s + t.volume, 0);
  return {
    clock: 18 * 60 + 30,
    devices,
    weather: { outdoorTemp: 30, outdoorHumidity: 60, daylight: 0.3, cloud: 0.2 },
    home: {
      rooms: makeRooms(),
      people: [
        { id: 'p1', name: 'Aarav', color: '#38bdf8', x: -70, y: 470, path: [], room: null, routine: true, dwellUntil: 0, moving: false },
        { id: 'p2', name: 'Meera', color: '#f472b6', x: 820, y: 470, path: [], room: 'bedroom', routine: true, dwellUntil: 0, moving: false },
        { id: 'p3', name: 'Kabir', color: '#a3e635', x: -70, y: 470, path: [], room: null, routine: false, dwellUntil: 0, moving: false },
      ],
      tank: { capacity: 1000, volume: 620, inflow: 0, outflow: 0 },
      power: 0, solar: 0, waterFlow: 0, security: 'disarmed', activeScene: null,
    },
    society: {
      tanks, apartments, towers: TOWERS,
      water: {
        enabled: true, priority: ['oh_a', 'oh_b', 'oh_c'], sequential: true, sources: ['ug_a', 'ug_b'],
        minSourceToStart: 15, dryRun: 10, overflow: 95, primaryPump: 'pump.transfer_a', backupPump: 'pump.transfer_b',
        borewellAuto: true, borewellStart: 30, borewellStop: 90, municipalAuto: true, municipalStart: 85, municipalStop: 97,
        pumpFlow: 650, municipalFlow: 320, borewellFlow: 180, leakMinutes: 30, abnormalFactor: 2.5,
      },
      totals: { municipalIn: 0, borewellIn: 0, apartmentUse: 0, commonUse: 0, initialStorage, pipeLoss: 0 },
      pipeLeak: false, commonFlow: 0, municipalSupply: true, commonPowerKw: 0, solarKw: 0, todayDate: 0,
    },
  };
}

export function defaultProjectData(): ProjectData {
  return { world: makeWorld(), automations: defaultAutomations(), scripts: defaultScripts(), customScenarios: [], tariffs: defaultTariffs() };
}
