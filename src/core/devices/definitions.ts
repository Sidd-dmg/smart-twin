import type { DeviceDefinition, DeviceInstance, World, RoomEnv, Capability } from '../types';

// ───────────────────────────────────────────────────────────────
// Plugin registry. Each device type is a self-contained definition:
// metadata, capabilities, physics measurement model and load model.
// Register new devices with `registerDevice()` — no engine changes needed.
// ───────────────────────────────────────────────────────────────

const registry = new Map<string, DeviceDefinition>();

export function registerDevice(def: DeviceDefinition) {
  registry.set(def.type, def);
}
export function getDef(type: string): DeviceDefinition {
  const d = registry.get(type);
  if (!d) throw new Error(`Unknown device type ${type}`);
  return d;
}
export function allDefs(): DeviceDefinition[] {
  return [...registry.values()];
}

// helpers ----------------------------------------------------------------
const jitter = (amp: number) => (Math.random() - 0.5) * 2 * amp;
const env = (w: World, d: DeviceInstance): RoomEnv | undefined =>
  w.home.rooms.find((r) => r.id === d.location)?.env;
const tankPct = (w: World, id?: string) => {
  if (!id) return 0;
  const t = w.society.tanks[id];
  if (t) return (t.volume / t.capacity) * 100;
  if (id === 'home') return (w.home.tank.volume / w.home.tank.capacity) * 100;
  return 0;
};

const ON: Capability = { key: 'on', label: 'Power', type: 'boolean' };
const BRIGHT: Capability = { key: 'brightness', label: 'Brightness', type: 'range', min: 0, max: 100, unit: '%' };
const COLOR: Capability = { key: 'color', label: 'Colour', type: 'color' };
const SPEED5: Capability = { key: 'speed', label: 'Speed', type: 'range', min: 1, max: 5, step: 1 };
const POSITION: Capability = { key: 'position', label: 'Position', type: 'range', min: 0, max: 100, unit: '%' };
const OPENING: Capability = { key: 'opening', label: 'Opening', type: 'range', min: 0, max: 100, unit: '%' };
const TARGET: Capability = { key: 'target', label: 'Target temp', type: 'range', min: 16, max: 30, step: 0.5, unit: '°C' };

// ═════════════ SENSORS ══════════════════════════════════════════════════

const num = (
  type: string,
  name: string,
  group: string,
  icon: string,
  unit: string,
  range: [number, number],
  measure: DeviceDefinition['measure'],
  description: string,
  decimals = 1,
  defaultInterval = 2,
): DeviceDefinition => ({
  type, name, category: 'sensor', group, icon, unit, range, measure, description, decimals,
  valueType: 'number', defaultInterval,
});
const bool = (
  type: string,
  name: string,
  group: string,
  icon: string,
  measure: DeviceDefinition['measure'],
  description: string,
  trueLabel = 'Detected',
  falseLabel = 'Clear',
  defaultInterval = 0.5,
): DeviceDefinition => ({
  type, name, category: 'sensor', group, icon, measure, description, trueLabel, falseLabel,
  valueType: 'boolean', defaultInterval, range: [0, 1],
});

// Environmental
registerDevice(num('temperature', 'Temperature Sensor', 'Environmental', 'thermometer', '°C', [-10, 60],
  (w, d) => (env(w, d)?.temp ?? w.weather.outdoorTemp) + jitter(0.05), 'Digital temperature probe (±0.1 °C).'));
registerDevice(num('humidity', 'Humidity Sensor', 'Environmental', 'droplets', '%RH', [0, 100],
  (w, d) => (env(w, d)?.humidity ?? w.weather.outdoorHumidity) + jitter(0.2), 'Capacitive relative humidity sensor.', 0));
registerDevice(num('air_quality', 'Air Quality Sensor', 'Environmental', 'wind', 'AQI', [0, 500],
  (w, d) => { const e = env(w, d); return e ? 30 + (e.co2 - 420) / 12 + e.smoke * 4 + e.gas / 20 + jitter(1) : 60; },
  'Particulate + VOC index.', 0));
registerDevice(num('co2', 'CO₂ Sensor', 'Environmental', 'cloud', 'ppm', [400, 5000],
  (w, d) => (env(w, d)?.co2 ?? 420) + jitter(3), 'NDIR carbon dioxide sensor.', 0));
registerDevice(num('gas', 'Gas Leakage Sensor', 'Environmental', 'flame-kindling', 'ppm', [0, 10000],
  (w, d) => Math.max(0, (env(w, d)?.gas ?? 0) + jitter(2)), 'LPG / methane detector (MQ-series).', 0, 1));
registerDevice(bool('smoke', 'Smoke Detector', 'Environmental', 'cloud-fog',
  (w, d) => (env(w, d)?.smoke ?? 0) > 8, 'Photoelectric smoke detector.', 'SMOKE', 'Clear'));
registerDevice(num('light_level', 'Light Intensity Sensor', 'Environmental', 'sun', 'lux', [0, 2000],
  (w, d) => Math.max(0, (env(w, d)?.lux ?? w.weather.daylight * 1000) + jitter(2)), 'Ambient light sensor.', 0));
registerDevice(num('noise', 'Noise Sensor', 'Environmental', 'audio-lines', 'dB', [20, 120],
  (w, d) => (env(w, d)?.noise ?? 40) + jitter(1), 'Sound pressure level meter.', 0));

// Occupancy & security
registerDevice(bool('pir', 'PIR Motion Sensor', 'Occupancy & Security', 'radar',
  (w, d) => { const e = env(w, d); return !!e && (e.motion || w.clock - e.lastMotion < 0.5); }, 'Passive infrared motion detector.', 'Motion', 'No motion'));
registerDevice(bool('mmwave', 'mmWave Presence Sensor', 'Occupancy & Security', 'scan-face',
  (w, d) => (env(w, d)?.occupancy ?? 0) > 0, '24 GHz radar presence — detects still people.', 'Present', 'Vacant'));
registerDevice({ ...bool('door_contact', 'Door Contact Sensor', 'Occupancy & Security', 'door-open',
  (w, d) => { const lock = w.devices[d.bind?.door ?? '']; return lock ? !!lock.state.open : false; }, 'Magnetic reed switch.', 'Open', 'Closed') });
registerDevice(bool('window_contact', 'Window Contact Sensor', 'Occupancy & Security', 'app-window',
  () => false, 'Magnetic window reed switch.', 'Open', 'Closed', 1));
registerDevice(bool('glass_break', 'Glass Break Sensor', 'Occupancy & Security', 'shield-alert',
  (w, d) => !!env(w, d)?.glassBreak, 'Acoustic glass-break detector.', 'BREAK', 'OK'));
registerDevice(num('vibration', 'Vibration Sensor', 'Occupancy & Security', 'activity', 'g', [0, 4],
  (w, d) => Math.max(0, (env(w, d)?.vibration ?? 0) + Math.abs(jitter(0.01))), 'MEMS accelerometer.', 2, 1));
registerDevice(num('presence_count', 'Human Presence Counter', 'Occupancy & Security', 'users', 'people', [0, 20],
  (w, d) => env(w, d)?.occupancy ?? 0, 'Counts people in a zone.', 0, 1));
registerDevice(bool('vehicle', 'Vehicle Detector', 'Occupancy & Security', 'car',
  () => false, 'Inductive loop / ultrasonic vehicle presence.', 'Vehicle', 'Empty', 1));
registerDevice(num('camera_occupancy', 'Camera Occupancy (AI)', 'Occupancy & Security', 'cctv', 'people', [0, 30],
  (w, d) => env(w, d)?.occupancy ?? 0, 'Edge-AI person counting camera.', 0, 1));

// Water
registerDevice(num('water_level', 'Ultrasonic Water Level', 'Water', 'waves', '%', [0, 100],
  (w, d) => tankPct(w, d.bind?.tank) + jitter(0.1), 'Non-contact ultrasonic tank level sensor.', 1, 1));
registerDevice(bool('float_switch', 'Float Switch', 'Water', 'circle-dot',
  (w, d) => tankPct(w, d.bind?.tank) >= Number(d.bind?.at ?? 95), 'Mechanical high-level float switch.', 'HIGH', 'Normal', 1));
registerDevice(bool('water_leak', 'Water Leakage Sensor', 'Water', 'droplet',
  (w, d) => !!env(w, d)?.leak, 'Floor water leak probe.', 'LEAK', 'Dry'));
registerDevice(num('water_flow', 'Water Flow Sensor', 'Water', 'gauge', 'L/min', [0, 1000],
  (w, d) => { const b = d.bind?.scope; if (b === 'home') return w.home.waterFlow; if (b === 'transfer') return w.society.tanks[d.bind?.tank ?? '']?.inflow ?? 0; return 0; },
  'Hall-effect flow sensor.', 1, 1));
registerDevice(num('water_pressure', 'Water Pressure Sensor', 'Water', 'gauge-circle', 'bar', [0, 10],
  (w, d) => { const p = tankPct(w, d.bind?.tank ?? 'home'); return (p > 2 ? 1.2 + p / 100 : 0.05) + jitter(0.02); }, 'Line pressure transducer.', 2, 1));
registerDevice(num('water_quality', 'Water Quality (TDS)', 'Water', 'flask-conical', 'ppm', [0, 1000],
  (w, d) => (d.bind?.tank === 'ug_b' ? 420 : 140) + jitter(3), 'Total dissolved solids probe.', 0, 3));

// Electrical
registerDevice(num('voltage', 'Voltage Sensor', 'Electrical', 'zap', 'V', [0, 300],
  (w) => 231 - w.home.power / 2000 + jitter(0.8), 'AC mains voltage sensor.', 1, 1));
registerDevice(num('current', 'Current Sensor (CT)', 'Electrical', 'cable', 'A', [0, 63],
  (w) => w.home.power / 230 + jitter(0.02), 'Split-core current transformer.', 2, 1));
registerDevice(num('power_sensor', 'Power Measurement', 'Electrical', 'plug-zap', 'W', [0, 15000],
  (w, d) => { const dev = w.devices[d.bind?.device ?? '']; return dev ? (dev.power ?? 0) : w.home.power; }, 'Real power measurement.', 0, 1));

// ═════════════ ACTUATORS ════════════════════════════════════════════════

const act = (def: Omit<DeviceDefinition, 'category'>): DeviceDefinition => ({ ...def, category: 'actuator' });

registerDevice(act({ type: 'light', name: 'Smart Light', group: 'Lighting', icon: 'lightbulb', description: 'On/off LED downlight.',
  capabilities: [ON], defaultState: { on: false, brightness: 100, color: '#ffe8b0' }, power: (s) => (s.on ? 12 : 0.3) }));
registerDevice(act({ type: 'dimmer', name: 'Dimmable Light', group: 'Lighting', icon: 'lamp-ceiling', description: 'Dimmable LED with 0–100% control.',
  capabilities: [ON, BRIGHT], defaultState: { on: false, brightness: 80, color: '#ffe2a8' }, power: (s) => (s.on ? 2 + 0.16 * s.brightness : 0.3) }));
registerDevice(act({ type: 'rgb_light', name: 'RGB Light', group: 'Lighting', icon: 'palette', description: 'Full colour RGBW lamp.',
  capabilities: [ON, BRIGHT, COLOR], defaultState: { on: false, brightness: 80, color: '#8b5cf6' }, power: (s) => (s.on ? 2 + 0.1 * s.brightness : 0.4) }));
registerDevice(act({ type: 'ceiling_fan', name: 'Ceiling Fan', group: 'Climate', icon: 'fan', description: 'BLDC ceiling fan with 5 speeds.',
  capabilities: [ON, SPEED5], defaultState: { on: false, speed: 3 }, power: (s) => (s.on ? 8 + s.speed * 6 : 0.5) }));
registerDevice(act({ type: 'exhaust_fan', name: 'Exhaust Fan', group: 'Climate', icon: 'fan', description: 'Ventilation exhaust fan.',
  capabilities: [ON], defaultState: { on: false }, power: (s) => (s.on ? 40 : 0) }));
registerDevice(act({ type: 'ac', name: 'Air Conditioner', group: 'Climate', icon: 'air-vent', description: 'Inverter split AC with setpoint.',
  capabilities: [ON, TARGET, { key: 'mode', label: 'Mode', type: 'enum', options: ['cool', 'dry', 'fan'] }],
  defaultState: { on: false, target: 24, mode: 'cool' },
  power: (s, d, w) => { if (!s.on) return 2; const t = w.home.rooms.find((r) => r.id === d.location)?.env.temp ?? 26; return s.mode === 'fan' ? 60 : Math.min(1800, 350 + Math.max(0, t - s.target) * 380); } }));
registerDevice(act({ type: 'hvac', name: 'HVAC System', group: 'Climate', icon: 'heater', description: 'Central heating / cooling unit.',
  capabilities: [ON, TARGET, { key: 'mode', label: 'Mode', type: 'enum', options: ['auto', 'heat', 'cool'] }],
  defaultState: { on: false, target: 23, mode: 'auto' }, power: (s) => (s.on ? 2200 : 5) }));
registerDevice(act({ type: 'water_heater', name: 'Water Heater', group: 'Climate', icon: 'flame', description: 'Electric geyser with thermostat.',
  capabilities: [ON, { key: 'target', label: 'Water temp', type: 'range', min: 30, max: 75, unit: '°C' }],
  defaultState: { on: false, target: 55, waterTemp: 28 }, power: (s) => (s.on && s.waterTemp < s.target ? 2000 : 1) }));
registerDevice(act({ type: 'switch', name: 'Smart Switch', group: 'Power', icon: 'toggle-right', description: 'In-wall relay switch.',
  capabilities: [ON], defaultState: { on: false, load: 60 }, power: (s) => (s.on ? s.load : 0.2) }));
registerDevice(act({ type: 'plug', name: 'Smart Plug', group: 'Power', icon: 'plug', description: 'Plug with metering. Load configurable.',
  capabilities: [ON, { key: 'load', label: 'Appliance load', type: 'range', min: 0, max: 3000, step: 10, unit: 'W' }],
  defaultState: { on: true, load: 120 }, power: (s) => (s.on ? s.load : 0.3) }));
registerDevice(act({ type: 'pump', name: 'Water Pump', group: 'Water', icon: 'cog', description: 'Centrifugal pump with VFD speed control.',
  capabilities: [ON, { key: 'speed', label: 'Speed', type: 'range', min: 20, max: 100, unit: '%' }],
  defaultState: { on: false, speed: 100, fault: false, runtime: 0, starts: 0 }, power: (s) => (s.on && !s.fault ? 750 * (s.speed / 100) ** 2 + 50 : 0) }));
registerDevice(act({ type: 'motor_valve', name: 'Motorized Valve', group: 'Water', icon: 'circle-gauge', description: 'Ball valve with position feedback.',
  capabilities: [ON, OPENING], defaultState: { on: true, opening: 100 }, power: () => 1.5 }));
registerDevice(act({ type: 'solenoid_valve', name: 'Solenoid Valve', group: 'Water', icon: 'square-power', description: 'Fast-acting on/off valve.',
  capabilities: [ON], defaultState: { on: true }, power: (s) => (s.on ? 6 : 0) }));
registerDevice(act({ type: 'irrigation_valve', name: 'Irrigation Valve', group: 'Water', icon: 'sprout', description: 'Garden irrigation zone valve.',
  capabilities: [ON], defaultState: { on: false }, power: (s) => (s.on ? 4 : 0) }));
registerDevice(act({ type: 'blinds', name: 'Motorized Blinds', group: 'Openings', icon: 'blinds', description: 'Roller blinds 0 (closed) → 100 (open).',
  capabilities: [POSITION], defaultState: { position: 100 }, power: () => 0.5 }));
registerDevice(act({ type: 'curtains', name: 'Motorized Curtains', group: 'Openings', icon: 'panels-left-right', description: 'Curtain track motor.',
  capabilities: [POSITION], defaultState: { position: 100 }, power: () => 0.5 }));
registerDevice(act({ type: 'door_lock', name: 'Smart Door Lock', group: 'Openings', icon: 'lock', description: 'Motorised deadbolt with door sensor.',
  capabilities: [{ key: 'locked', label: 'Locked', type: 'boolean' }, { key: 'open', label: 'Door open', type: 'boolean' }],
  defaultState: { locked: true, open: false }, power: () => 0.5 }));
registerDevice(act({ type: 'garage_door', name: 'Garage Door', group: 'Openings', icon: 'warehouse', description: 'Sectional garage door opener.',
  capabilities: [POSITION], defaultState: { position: 0 }, power: () => 2 }));
registerDevice(act({ type: 'motor', name: 'Motor', group: 'Power', icon: 'rotate-cw', description: 'Generic reversible motor.',
  capabilities: [ON, { key: 'direction', label: 'Direction', type: 'enum', options: ['forward', 'reverse'] }, { key: 'speed', label: 'Speed', type: 'range', min: 0, max: 100, unit: '%' }],
  defaultState: { on: false, direction: 'forward', speed: 60 }, power: (s) => (s.on ? 3 * s.speed : 0) }));

// ═════════════ METERS ═══════════════════════════════════════════════════

const meter = (type: string, name: string, icon: string, kind: 'electric' | 'water' | 'gas' | 'solar', unit: string, rateUnit: string, tariffKey: any, description: string): DeviceDefinition => ({
  type, name, category: 'meter', group: 'Meters', icon, description,
  meter: { kind, unit, rateUnit, tariffKey }, defaultState: { rate: 0, total: 0, today: 0, month: 0 },
});
registerDevice(meter('electric_meter', 'Electricity Meter', 'gauge', 'electric', 'kWh', 'kW', 'electricity', 'Single-phase smart energy meter.'));
registerDevice(meter('electric_meter_3p', 'Three-Phase Meter', 'zap', 'electric', 'kWh', 'kW', 'electricity', 'Three-phase CT energy meter with per-phase power.'));
registerDevice(meter('water_meter', 'Water Meter', 'droplet', 'water', 'L', 'L/min', 'water', 'Ultrasonic / pulse water meter.'));
registerDevice(meter('flow_meter', 'Bulk Flow Meter', 'waves', 'water', 'L', 'L/min', 'water', 'Electromagnetic bulk water flow meter.'));
registerDevice(meter('gas_meter', 'Gas Meter', 'flame', 'gas', 'm³', 'L/min', 'gas', 'Piped natural gas consumption meter.'));
registerDevice(meter('solar_meter', 'Solar Generation Meter', 'sun-medium', 'solar', 'kWh', 'kW', 'solar', 'PV inverter generation meter.'));

export const SENSOR_GROUPS = ['Environmental', 'Occupancy & Security', 'Water', 'Electrical'];
export const ACTUATOR_GROUPS = ['Lighting', 'Climate', 'Water', 'Openings', 'Power'];
