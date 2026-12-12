import type { ScenarioStep, World, Zone, CustomScenario, ProjectData } from '../types';
import type { Engine } from './engine';
import { resetWaterMemory } from './water';

// ───────────────────────────────────────────────────────────────
// Scenario simulator: scripted demonstrations built from generic steps.
// Custom scenarios use exactly the same step vocabulary.
// ───────────────────────────────────────────────────────────────

export interface ScenarioDef {
  id: string;
  title: string;
  zone: Zone;
  icon: string;
  description: string;
  initial: string[];
  trigger: string;
  expected: string[];
  steps: ScenarioStep[];
  checks: { label: string; test: (w: World) => boolean }[];
  duration?: number;
}

const s = (at: number, action: string, args: Record<string, any>, label: string): ScenarioStep => ({ at, action, args, label });
const dv = (w: World, id: string) => w.devices[id];
const pct = (w: World, t: string) => (w.society.tanks[t].volume / w.society.tanks[t].capacity) * 100;

export const SCENARIOS: ScenarioDef[] = [
  {
    id: 'enter', title: 'Person enters home → lights ON', zone: 'home', icon: 'door-open',
    description: 'A resident arrives in the evening. The door camera recognises them, presence sensors detect them and the lighting automation responds room by room.',
    initial: ['Time 19:30 (dark outside)', 'Everyone outside, all lights off', 'Door locked'],
    trigger: 'Aarav walks in through the front door to the living room',
    expected: ['Door auto-unlocks & opens', 'Entrance motion → entrance light ON', 'Living presence + lux < 100 → main light ON'],
    steps: [
      s(0, 'setTime', { hour: 19.5 }, 'Set time to 19:30'),
      s(0, 'allOutside', {}, 'Everyone outside'),
      s(0, 'command', { device: 'living.main', command: 'turnOff' }, 'Lights off'),
      s(0, 'command', { device: 'entrance.light', command: 'turnOff' }, ''),
      s(0, 'command', { device: 'entrance.lock', command: 'lock' }, 'Lock door'),
      s(2, 'movePerson', { person: 'p1', room: 'living' }, 'Aarav arrives home'),
    ],
    checks: [
      { label: 'Front door opened', test: (w) => !!dv(w, 'entrance.lock')?.state.open || !dv(w, 'entrance.lock')?.state.locked },
      { label: 'Entrance light ON', test: (w) => !!dv(w, 'entrance.light')?.state.on },
      { label: 'Living presence detected', test: (w) => dv(w, 'living.occupancy')?.value === true },
      { label: 'Living main light ON', test: (w) => !!dv(w, 'living.main')?.state.on },
    ],
  },
  {
    id: 'leave', title: 'Person leaves → lights OFF', zone: 'home', icon: 'door-closed',
    description: 'Everyone leaves the living room. After 5 simulated minutes of vacancy the automation switches the lights off.',
    initial: ['Time 20:00', 'Aarav in the living room, light ON'],
    trigger: 'All occupants walk out of the house',
    expected: ['Presence clears', '“Stays vacant for 5 min” timer runs', 'Living light OFF'],
    steps: [
      s(0, 'setTime', { hour: 20 }, 'Set time to 20:00'),
      s(0, 'routine', { on: false }, 'Pause daily routines'),
      s(0, 'teleport', { person: 'p1', room: 'living' }, 'Aarav in living room'),
      s(0, 'teleport', { person: 'p2', room: 'living' }, 'Meera in living room'),
      s(0, 'teleport', { person: 'p3', room: 'outside' }, ''),
      s(0, 'command', { device: 'living.main', command: 'turnOn' }, 'Light ON'),
      s(3, 'movePerson', { person: 'p1', room: 'outside' }, 'Aarav leaves'),
      s(4, 'movePerson', { person: 'p2', room: 'outside' }, 'Meera leaves'),
    ],
    checks: [
      { label: 'Living room vacant', test: (w) => dv(w, 'living.occupancy')?.value === false },
      { label: 'Living light OFF (after 5 min)', test: (w) => dv(w, 'living.main')?.state.on === false },
    ],
  },
  {
    id: 'heat', title: 'Room temperature rises → fan ON', zone: 'home', icon: 'thermometer-sun',
    description: 'Strong afternoon sun heats the living room. Hysteresis logic turns the fan on above 28 °C.',
    initial: ['Time 14:00, blinds open', 'Fan OFF, living ≈ 26 °C'],
    trigger: 'Heatwave: solar heat gain injected into the living room',
    expected: ['Temperature climbs past 28 °C', 'Fan switches ON', 'Power consumption increases'],
    steps: [
      s(0, 'setTime', { hour: 14 }, 'Set time to 14:00'),
      s(0, 'setRoom', { room: 'living', prop: 'temp', value: 26.2 }, 'Living room at 26 °C'),
      s(0, 'command', { device: 'living.fan', command: 'turnOff' }, 'Fan OFF'),
      s(0, 'command', { device: 'living.blinds', command: 'open' }, 'Blinds open'),
      s(2, 'event', { kind: 'heat' }, 'Heatwave begins'),
      s(2, 'setRoom', { room: 'living', prop: 'heatGain', value: 9 }, ''),
    ],
    checks: [
      { label: 'Living temperature > 28 °C', test: (w) => Number(dv(w, 'living.temp')?.value) > 28 },
      { label: 'Ceiling fan ON', test: (w) => !!dv(w, 'living.fan')?.state.on },
    ],
  },
  {
    id: 'tankLow', title: 'Water tank low → pump starts', zone: 'society', icon: 'arrow-up-from-line',
    description: 'Overhead Tank A drops below its 25 % threshold. The controller checks underground availability, opens the delivery valve and starts the duty pump.',
    initial: ['OH-A at 27 % and falling (morning peak)', 'UG-A at 70 %'],
    trigger: 'Morning demand pulls OH-A below 25 %',
    expected: ['Refill request for OH-A', 'Suction + delivery valves open', 'Transfer Pump A starts', 'Level rises'],
    steps: [
      s(0, 'controller', { enabled: true }, 'Water controller ON'),
      s(0, 'setTank', { tank: 'oh_a', pct: 27 }, 'OH-A at 27 %'),
      s(0, 'setTank', { tank: 'ug_a', pct: 70 }, 'UG-A at 70 %'),
      s(0, 'setTime', { hour: 7.5 }, 'Morning peak 07:30'),
      s(1, 'setTank', { tank: 'oh_a', pct: 24 }, 'Demand pulls OH-A to 24 %'),
    ],
    checks: [
      { label: 'Delivery valve OH-A open', test: (w) => !!dv(w, 'valve.oh_a')?.state.on },
      { label: 'Transfer pump running', test: (w) => !!dv(w, 'pump.transfer_a')?.state.on || !!dv(w, 'pump.transfer_b')?.state.on },
      { label: 'OH-A level rising above 30 %', test: (w) => pct(w, 'oh_a') > 30 },
    ],
  },
  {
    id: 'tankFull', title: 'Tank reaches full → pump stops', zone: 'society', icon: 'arrow-down-to-line',
    description: 'While filling, Overhead Tank A reaches its 90 % high threshold; the pump stops and the valve closes.',
    initial: ['OH-A filling at 84 %', 'Transfer Pump A ON'],
    trigger: 'Level crosses 90 %',
    expected: ['Filling complete event', 'Pump OFF, valve closed', 'Overflow avoided'],
    steps: [
      s(0, 'controller', { enabled: true }, 'Water controller ON'),
      s(0, 'setTank', { tank: 'oh_b', pct: 60 }, ''),
      s(0, 'setTank', { tank: 'oh_c', pct: 60 }, ''),
      s(0, 'setTank', { tank: 'oh_a', pct: 20 }, 'Trigger refill'),
      s(1.5, 'setTank', { tank: 'oh_a', pct: 84 }, 'OH-A at 84 %, still filling'),
    ],
    checks: [
      { label: 'Pump running while < 90 %', test: (w) => !!dv(w, 'pump.transfer_a')?.state.on },
      { label: 'OH-A ≥ 90 %', test: (w) => pct(w, 'oh_a') >= 89.5 },
      { label: 'Pump stopped automatically', test: (w) => pct(w, 'oh_a') >= 89.5 && !dv(w, 'pump.transfer_a')?.state.on },
    ],
  },
  {
    id: 'dryRun', title: 'Underground empty → dry-run protection', zone: 'society', icon: 'shield-off',
    description: 'Municipal supply fails and the borewell is down. As underground tanks fall below 10 % the controller stops the pump to save the motor.',
    initial: ['UG-A 17 %, UG-B 9 % (already below dry-run)', 'Municipal cut, borewell faulted', 'OH-B requesting water'],
    trigger: 'Transfer pump drains the last usable water',
    expected: ['Pump starts drawing from UG-A', 'UG-A falls to the 10 % dry-run limit', 'Pump stopped + critical alert'],
    steps: [
      s(0, 'controller', { enabled: true }, 'Water controller ON'),
      s(0, 'event', { kind: 'municipalCut' }, 'Municipal supply cut'),
      s(0, 'deviceState', { device: 'pump.borewell', key: 'fault', value: true }, 'Borewell pump faulted'),
      s(0, 'setTank', { tank: 'ug_a', pct: 17 }, 'UG-A 17 %'),
      s(0, 'setTank', { tank: 'ug_b', pct: 9 }, 'UG-B 9 % (unusable)'),
      s(0, 'speed', { speed: 5 }, 'Speed 5×'),
      s(0, 'setTank', { tank: 'oh_b', pct: 20 }, 'OH-B low → requests water'),
      s(0, 'setTank', { tank: 'oh_a', pct: 70 }, ''),
    ],
    checks: [
      { label: 'Pump started from UG-A', test: (w) => !!dv(w, 'pump.transfer_a')?.state.on },
      { label: 'UG tanks at dry-run level', test: (w) => pct(w, 'ug_a') <= 10.5 && pct(w, 'ug_b') <= 10.5 },
      { label: 'Pump stopped (dry-run protection)', test: (w) => pct(w, 'ug_a') <= 10.5 && !dv(w, 'pump.transfer_a')?.state.on && !dv(w, 'pump.transfer_b')?.state.on },
    ],
  },
  {
    id: 'aptLeak', title: 'Apartment develops a water leak', zone: 'society', icon: 'droplet',
    description: 'A concealed leak in B-203 keeps the meter ticking all night. Continuous-flow analytics flag it.',
    initial: ['Time 01:00 (no one using water)', 'All meters idle'],
    trigger: 'Leak starts inside B-203 (1.4 L/min)',
    expected: ['B-203 meter never returns to zero', 'Leak alert after continuous flow threshold'],
    steps: [
      s(0, 'setTime', { hour: 1 }, 'Night: 01:00'),
      s(0, 'speed', { speed: 5 }, 'Speed 5×'),
      s(1, 'event', { kind: 'aptLeak', arg: 'B-203' }, 'Leak starts in B-203'),
    ],
    checks: [
      { label: 'B-203 shows flow at night', test: (w) => (w.society.apartments.find((a) => a.id === 'B-203')?.flow ?? 0) > 1 },
      { label: 'Leak alert raised', test: (w) => (w.society.apartments.find((a) => a.id === 'B-203')?.continuousFlowMinutes ?? 0) > w.society.water.leakMinutes },
    ],
  },
  {
    id: 'abnormal', title: 'Abnormal consumption detected', zone: 'society', icon: 'trending-up',
    description: 'C-302 starts using water at several times the society average (e.g. tap left running, tanker resale).',
    initial: ['Normal daytime use'],
    trigger: 'C-302 consumption profile jumps ×4',
    expected: ['C-302 daily usage outpaces peers', 'Abnormal consumption alert'],
    steps: [
      s(0, 'setTime', { hour: 10 }, 'Time 10:00'),
      s(0, 'aptReset', {}, 'Normalise daily counters'),
      s(0, 'speed', { speed: 5 }, 'Speed 5×'),
      s(1, 'event', { kind: 'abnormal', arg: 'C-302' }, 'C-302 abnormal usage'),
      s(1, 'setApt', { id: 'C-302', prop: 'today', value: 520 }, ''),
    ],
    checks: [
      { label: 'C-302 flow above 9 L/min', test: (w) => (w.society.apartments.find((a) => a.id === 'C-302')?.flow ?? 0) > 9 },
      { label: 'Usage > 2.5× average', test: (w) => { const a = w.society.apartments; const avg = a.reduce((s, x) => s + x.today, 0) / a.length; return (a.find((x) => x.id === 'C-302')?.today ?? 0) > 2.5 * avg; } },
    ],
  },
  {
    id: 'energy', title: 'Electricity exceeds threshold', zone: 'home', icon: 'zap',
    description: 'Several heavy loads are switched on at once. The energy guard sheds the washing machine after 1 minute above 4.5 kW.',
    initial: ['Normal evening load ≈ 0.5 kW'],
    trigger: 'Geyser, AC, washing machine and media switched ON together',
    expected: ['Total power > 4.5 kW', 'Energy guard warning', 'Washing machine turned OFF'],
    steps: [
      s(0, 'command', { device: 'utility.washer', command: 'turnOff' }, ''),
      s(1, 'command', { device: 'bathroom.heater', command: 'turnOn' }, 'Water heater ON (2 kW)'),
      s(1, 'deviceState', { device: 'bathroom.heater', key: 'waterTemp', value: 30 }, ''),
      s(2, 'command', { device: 'bedroom.ac', command: 'setTarget', value: 18 }, 'AC at 18 °C'),
      s(2, 'setRoom', { room: 'bedroom', prop: 'temp', value: 30 }, ''),
      s(3, 'command', { device: 'utility.washer', command: 'turnOn' }, 'Washing machine ON'),
      s(3, 'command', { device: 'living.tv', command: 'setLoad', value: 900 }, 'Home theatre at 900 W'),
      s(3, 'command', { device: 'utility.pump', command: 'turnOn' }, 'Booster pump ON'),
    ],
    checks: [
      { label: 'Load above 4.5 kW', test: (w) => w.home.power > 4500 || !w.devices['utility.washer']?.state.on },
      { label: 'Washing machine shed', test: (w) => w.devices['utility.washer']?.state.on === false && w.devices['bathroom.heater']?.state.on },
    ],
  },
  {
    id: 'fire', title: 'Smoke detected → safety automation', zone: 'home', icon: 'flame',
    description: 'A pan fire in the kitchen produces smoke. The safety flow ventilates, isolates gas, unlocks the escape route and alerts.',
    initial: ['Someone cooking in the kitchen'],
    trigger: 'Smoke source in the kitchen',
    expected: ['Smoke detector trips', 'Exhaust ON, gas valve closed', 'Front door unlocked, lights ON', 'Critical alert'],
    steps: [
      s(0, 'command', { device: 'kitchen.gas_valve', command: 'turnOn' }, 'Gas supply open'),
      s(0, 'command', { device: 'kitchen.exhaust', command: 'turnOff' }, 'Exhaust off'),
      s(0, 'command', { device: 'entrance.lock', command: 'lock' }, 'Door locked'),
      s(0, 'movePerson', { person: 'p2', room: 'kitchen' }, 'Meera starts cooking'),
      s(3, 'event', { kind: 'fire' }, 'Pan catches fire'),
    ],
    checks: [
      { label: 'Smoke detected', test: (w) => w.devices['kitchen.smoke']?.value === true },
      { label: 'Exhaust fan ON', test: (w) => !!w.devices['kitchen.exhaust']?.state.on },
      { label: 'Gas valve closed', test: (w) => w.devices['kitchen.gas_valve']?.state.on === false },
      { label: 'Front door unlocked', test: (w) => w.devices['entrance.lock']?.state.locked === false },
    ],
  },
  {
    id: 'pumpFail', title: 'Pump failure → backup pump', zone: 'society', icon: 'cog',
    description: 'The duty transfer pump trips while filling. The controller detects it, isolates it and brings the standby pump online.',
    initial: ['OH-C filling with Pump A'],
    trigger: 'Pump A motor overload trip',
    expected: ['Failure detected', 'Pump B started', 'Maintenance notified'],
    steps: [
      s(0, 'controller', { enabled: true }, 'Water controller ON'),
      s(0, 'deviceState', { device: 'pump.transfer_a', key: 'fault', value: false }, ''),
      s(0, 'deviceState', { device: 'pump.transfer_b', key: 'fault', value: false }, ''),
      s(0, 'setTank', { tank: 'oh_a', pct: 70 }, ''),
      s(0, 'setTank', { tank: 'oh_b', pct: 70 }, ''),
      s(0, 'setTank', { tank: 'oh_c', pct: 22 }, 'OH-C low → Pump A starts'),
      s(4, 'event', { kind: 'pumpFail' }, 'Pump A trips'),
    ],
    checks: [
      { label: 'Pump A running', test: (w) => !!w.devices['pump.transfer_a']?.state.on || !!w.devices['pump.transfer_a']?.state.fault },
      { label: 'Pump A failure isolated', test: (w) => !!w.devices['pump.transfer_a']?.state.fault && !w.devices['pump.transfer_a']?.state.on },
      { label: 'Standby Pump B running', test: (w) => !!w.devices['pump.transfer_b']?.state.on },
    ],
  },
  {
    id: 'distribution', title: 'Society water distribution', zone: 'society', icon: 'network',
    description: 'All three overhead tanks need water. The controller fills them one at a time in priority order (A → B → C), while borewell and municipal inlets top up the sumps.',
    initial: ['OH-A 22 %, OH-B 18 %, OH-C 23 %', 'Sequential priority mode'],
    trigger: 'All overhead tanks below threshold',
    expected: ['OH-A filled first', 'Then OH-B', 'Then OH-C', 'Inlet automation tops up UG tanks'],
    steps: [
      s(0, 'controller', { enabled: true, sequential: true }, 'Controller ON (sequential)'),
      s(0, 'setTank', { tank: 'oh_a', pct: 22 }, 'OH-A 22 %'),
      s(0, 'setTank', { tank: 'oh_b', pct: 18 }, 'OH-B 18 %'),
      s(0, 'setTank', { tank: 'oh_c', pct: 23 }, 'OH-C 23 %'),
      s(0, 'setTank', { tank: 'ug_b', pct: 28 }, 'UG-B 28 % → borewell starts'),
      s(0, 'speed', { speed: 2 }, 'Speed 2×'),
    ],
    checks: [
      { label: 'OH-A filled', test: (w) => pct(w, 'oh_a') >= 89 },
      { label: 'OH-B filled', test: (w) => pct(w, 'oh_b') >= 89 },
      { label: 'OH-C filled', test: (w) => pct(w, 'oh_c') >= 89 },
    ],
  },
];

export const STEP_ACTIONS: { action: string; label: string; fields: { key: string; label: string; type: 'text' | 'number' | 'device' | 'person' | 'room' | 'tank' | 'event' | 'command' | 'apartment' }[] }[] = [
  { action: 'movePerson', label: 'Move person', fields: [{ key: 'person', label: 'Person', type: 'person' }, { key: 'room', label: 'Room', type: 'room' }] },
  { action: 'setSensor', label: 'Override sensor value', fields: [{ key: 'device', label: 'Sensor', type: 'device' }, { key: 'value', label: 'Value', type: 'text' }] },
  { action: 'releaseSensor', label: 'Release sensor to auto', fields: [{ key: 'device', label: 'Sensor', type: 'device' }] },
  { action: 'command', label: 'Device command', fields: [{ key: 'device', label: 'Device', type: 'device' }, { key: 'command', label: 'Command', type: 'command' }, { key: 'value', label: 'Value', type: 'text' }] },
  { action: 'event', label: 'Trigger event', fields: [{ key: 'kind', label: 'Event', type: 'event' }, { key: 'arg', label: 'Apartment (optional)', type: 'apartment' }] },
  { action: 'setTank', label: 'Set tank level', fields: [{ key: 'tank', label: 'Tank', type: 'tank' }, { key: 'pct', label: 'Level %', type: 'number' }] },
  { action: 'setTime', label: 'Set time of day', fields: [{ key: 'hour', label: 'Hour (0–24)', type: 'number' }] },
  { action: 'speed', label: 'Simulation speed', fields: [{ key: 'speed', label: 'Speed ×', type: 'number' }] },
  { action: 'log', label: 'Narration note', fields: [{ key: 'message', label: 'Message', type: 'text' }] },
];

export const EVENT_KINDS: Record<string, string> = {
  fire: 'Kitchen fire / smoke', gasLeak: 'LPG gas leak', leak: 'Bathroom water leak', glass: 'Glass break', heat: 'Heatwave',
  aptLeak: 'Apartment leak', abnormal: 'Abnormal apartment usage', pumpFail: 'Transfer pump failure', municipalCut: 'Municipal supply cut',
  municipalRestore: 'Municipal supply restored', pipeLeak: 'Underground pipe leak', meterOffline: 'Meter goes offline', arrive: 'Someone arrives', leave: 'Someone leaves',
};

export function applyStep(e: Engine, step: ScenarioStep, setSpeed: (n: number) => void) {
  const W = e.world;
  const a = step.args;
  switch (step.action) {
    case 'setTime': { const day = Math.floor(W.clock / 1440); W.clock = day * 1440 + Number(a.hour) * 60; break; }
    case 'movePerson': e.sendPerson(a.person, a.room); break;
    case 'teleport': {
      const p = W.home.people.find((x) => x.id === a.person);
      if (!p) break;
      p.path = []; p.moving = false;
      if (a.room === 'outside') { p.x = -45 - W.home.people.indexOf(p) * 30; p.y = 478; p.room = null; }
      else { const r = W.home.rooms.find((x) => x.id === a.room)!; p.x = r.x + r.w / 2 + (Math.random() - 0.5) * 80; p.y = r.y + r.h / 2 + (Math.random() - 0.5) * 60; p.room = r.id; }
      p.dwellUntil = W.clock + 60;
      break;
    }
    case 'allOutside': for (const [i, p] of W.home.people.entries()) { p.path = []; p.moving = false; p.x = -45 - i * 30; p.y = 478; p.room = null; p.routine = false; p.dwellUntil = W.clock + 999; } break;
    case 'routine': for (const p of W.home.people) p.routine = !!a.on; break;
    case 'setSensor': { const v = a.value === 'true' ? true : a.value === 'false' ? false : Number(a.value); e.setSensorMode(a.device, 'manual', v); break; }
    case 'releaseSensor': e.setSensorMode(a.device, 'auto'); break;
    case 'command': { const v = a.value === '' || a.value === undefined ? undefined : !isNaN(Number(a.value)) ? Number(a.value) : a.value; e.command(a.device, a.command, v, 'scenario'); break; }
    case 'deviceState': if (W.devices[a.device]) W.devices[a.device].state[a.key] = a.value; break;
    case 'event': e.triggerEvent(a.kind, a.arg || undefined); break;
    case 'setTank': { const t = W.society.tanks[a.tank]; if (t) { t.volume = (t.capacity * Number(a.pct)) / 100; } else if (a.tank === 'home') W.home.tank.volume = (W.home.tank.capacity * Number(a.pct)) / 100; break; }
    case 'setRoom': { const r = W.home.rooms.find((x) => x.id === a.room); if (r) (r.env as any)[a.prop] = a.value; break; }
    case 'setApt': { const ap = W.society.apartments.find((x) => x.id === a.id); if (ap) (ap as any)[a.prop] = a.value; break; }
    case 'aptReset': for (const ap of W.society.apartments) ap.today = ap.occupants * 135 * 0.4 * ap.profile; break;
    case 'controller': Object.assign(W.society.water, a); resetWaterMemory(); break;
    case 'speed': setSpeed(Number(a.speed) || 1); break;
    case 'log': break;
  }
  if (step.label) e.log('scenario', step.label + (step.action === 'log' ? ` — ${a.message}` : ''), 'Scenario', 'info');
}

export interface RunnerState {
  id: string | null;
  title: string;
  elapsed: number;
  next: number;
  steps: ScenarioStep[];
  checks: { label: string; test: (w: World) => boolean; doneAt?: number }[];
  startReal: number;
  snapshot: ProjectData | null;
}

export function customToDef(c: CustomScenario): ScenarioDef {
  return { id: c.id, title: c.name, zone: c.zone, icon: 'wand-sparkles', description: c.description, initial: [], trigger: c.steps[0]?.label ?? '', expected: [], steps: c.steps, checks: [] };
}
