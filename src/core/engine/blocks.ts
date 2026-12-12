// ───────────────────────────────────────────────────────────────
// Visual-logic block catalogue. Each block declares its handles and
// an evaluator. The rules engine is generic over this table.
// ───────────────────────────────────────────────────────────────

export type BlockGroup = 'Inputs' | 'Conditions' | 'Logic' | 'Actions';

export interface BlockSpec {
  kind: string;
  label: string;
  group: BlockGroup;
  color: string;
  icon: string;
  inputs: { id: string; label?: string; multi?: boolean }[];
  outputs: { id: string; label?: string }[];
  params: { key: string; label: string; type: 'device' | 'number' | 'select' | 'text' | 'boolean' | 'command' | 'deviceProp'; options?: string[]; default?: any; filter?: 'sensor' | 'actuator' | 'any' }[];
  help: string;
}

export const BLOCKS: BlockSpec[] = [
  // Inputs
  { kind: 'sensor', label: 'Sensor', group: 'Inputs', color: '#22d3ee', icon: 'radar', inputs: [], outputs: [{ id: 'out' }],
    params: [{ key: 'device', label: 'Sensor', type: 'device', filter: 'sensor' }], help: 'Live reading from any sensor (temperature, motion, occupancy, water level, flow, power…).' },
  { kind: 'device', label: 'Device status', group: 'Inputs', color: '#22d3ee', icon: 'cpu', inputs: [], outputs: [{ id: 'out' }],
    params: [{ key: 'device', label: 'Device', type: 'device', filter: 'actuator' }, { key: 'prop', label: 'Property', type: 'deviceProp', default: 'on' }], help: 'Reads an actuator property, e.g. pump ON, valve opening.' },
  { kind: 'time', label: 'Time of day', group: 'Inputs', color: '#22d3ee', icon: 'clock', inputs: [], outputs: [{ id: 'out' }],
    params: [], help: 'Simulation clock in hours (0–24). Combine with Between.' },
  { kind: 'switch', label: 'Manual switch', group: 'Inputs', color: '#22d3ee', icon: 'toggle-left', inputs: [], outputs: [{ id: 'out' }],
    params: [{ key: 'on', label: 'State', type: 'boolean', default: false }], help: 'A virtual switch you can flip on the canvas.' },
  { kind: 'number', label: 'Number', group: 'Inputs', color: '#22d3ee', icon: 'hash', inputs: [], outputs: [{ id: 'out' }],
    params: [{ key: 'value', label: 'Value', type: 'number', default: 0 }], help: 'A constant value.' },

  // Conditions
  { kind: 'compare', label: 'Compare', group: 'Conditions', color: '#a78bfa', icon: 'scale', inputs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], outputs: [{ id: 'out' }],
    params: [{ key: 'op', label: 'Operator', type: 'select', options: ['>', '<', '>=', '<=', '==', '!='], default: '>' }, { key: 'value', label: 'Threshold (if B empty)', type: 'number', default: 0 }],
    help: 'Greater than / less than / equal. Compares A with B, or with the threshold.' },
  { kind: 'between', label: 'Between', group: 'Conditions', color: '#a78bfa', icon: 'move-horizontal', inputs: [{ id: 'in' }], outputs: [{ id: 'out' }],
    params: [{ key: 'min', label: 'Min', type: 'number', default: 0 }, { key: 'max', label: 'Max', type: 'number', default: 10 }], help: 'TRUE when min ≤ value ≤ max (wraps for time ranges like 22→6).' },
  { kind: 'rising', label: 'Rising edge', group: 'Conditions', color: '#a78bfa', icon: 'trending-up', inputs: [{ id: 'in' }], outputs: [{ id: 'out' }],
    params: [], help: 'Pulses TRUE for one cycle when input goes false → true.' },
  { kind: 'falling', label: 'Falling edge', group: 'Conditions', color: '#a78bfa', icon: 'trending-down', inputs: [{ id: 'in' }], outputs: [{ id: 'out' }],
    params: [], help: 'Pulses TRUE for one cycle when input goes true → false.' },
  { kind: 'stays', label: 'Stays true for', group: 'Conditions', color: '#a78bfa', icon: 'timer', inputs: [{ id: 'in' }], outputs: [{ id: 'out' }],
    params: [{ key: 'minutes', label: 'Duration (sim min)', type: 'number', default: 5 }], help: 'Timer / delay: output becomes TRUE only after the input has been TRUE continuously for the duration.' },
  { kind: 'hysteresis', label: 'Hysteresis', group: 'Conditions', color: '#a78bfa', icon: 'git-compare', inputs: [{ id: 'in' }], outputs: [{ id: 'out' }],
    params: [{ key: 'low', label: 'Low', type: 'number', default: 25 }, { key: 'high', label: 'High', type: 'number', default: 28 }, { key: 'mode', label: 'Active when', type: 'select', options: ['above', 'below'], default: 'above' }],
    help: '“above”: ON when value > high, OFF when < low. “below”: ON when value < low, OFF when > high (pumps).' },

  // Logic
  { kind: 'and', label: 'AND', group: 'Logic', color: '#f59e0b', icon: 'merge', inputs: [{ id: 'in', multi: true }], outputs: [{ id: 'out' }], params: [], help: 'TRUE when every connected input is TRUE.' },
  { kind: 'or', label: 'OR', group: 'Logic', color: '#f59e0b', icon: 'split', inputs: [{ id: 'in', multi: true }], outputs: [{ id: 'out' }], params: [], help: 'TRUE when any connected input is TRUE.' },
  { kind: 'not', label: 'NOT', group: 'Logic', color: '#f59e0b', icon: 'circle-slash', inputs: [{ id: 'in' }], outputs: [{ id: 'out' }], params: [], help: 'Inverts its input.' },
  { kind: 'if', label: 'IF / ELSE', group: 'Logic', color: '#f59e0b', icon: 'git-branch', inputs: [{ id: 'in' }], outputs: [{ id: 'then', label: 'then' }, { id: 'else', label: 'else' }], params: [], help: 'Routes to THEN when the condition is TRUE, otherwise to ELSE.' },

  // Actions
  { kind: 'action', label: 'Device action', group: 'Actions', color: '#34d399', icon: 'zap', inputs: [{ id: 'in' }], outputs: [],
    params: [{ key: 'device', label: 'Device', type: 'device', filter: 'actuator' }, { key: 'command', label: 'Command', type: 'command', default: 'turnOn' }, { key: 'value', label: 'Value', type: 'number' }],
    help: 'Turn ON/OFF, set brightness, fan speed, temperature, open/close valve, start/stop pump, move blinds… Fires when its input becomes TRUE.' },
  { kind: 'alert', label: 'Generate alert', group: 'Actions', color: '#fb7185', icon: 'siren', inputs: [{ id: 'in' }], outputs: [],
    params: [{ key: 'level', label: 'Severity', type: 'select', options: ['info', 'warning', 'critical'], default: 'warning' }, { key: 'message', label: 'Message', type: 'text', default: 'Alert' }],
    help: 'Raises an alert on the dashboard when its input becomes TRUE.' },
  { kind: 'notify', label: 'Send notification', group: 'Actions', color: '#34d399', icon: 'bell', inputs: [{ id: 'in' }], outputs: [],
    params: [{ key: 'message', label: 'Message', type: 'text', default: 'Hello from automation' }], help: 'Sends a push-style notification.' },
  { kind: 'scene', label: 'Activate scene', group: 'Actions', color: '#34d399', icon: 'sparkles', inputs: [{ id: 'in' }], outputs: [],
    params: [{ key: 'scene', label: 'Scene', type: 'select', options: ['welcome', 'away', 'night', 'movie', 'party', 'eco', 'vacation'], default: 'welcome' }], help: 'Activates a home scene.' },
];

export const BLOCK_MAP = Object.fromEntries(BLOCKS.map((b) => [b.kind, b])) as Record<string, BlockSpec>;

/** Commands per capability, used by Device action block + code API validation */
export function commandsFor(caps: { key: string }[]): { cmd: string; label: string; needsValue?: boolean }[] {
  const keys = new Set(caps.map((c) => c.key));
  const out: { cmd: string; label: string; needsValue?: boolean }[] = [];
  if (keys.has('on')) out.push({ cmd: 'turnOn', label: 'Turn ON' }, { cmd: 'turnOff', label: 'Turn OFF' }, { cmd: 'toggle', label: 'Toggle' });
  if (keys.has('brightness')) out.push({ cmd: 'setBrightness', label: 'Set brightness', needsValue: true });
  if (keys.has('speed')) out.push({ cmd: 'setSpeed', label: 'Set speed', needsValue: true });
  if (keys.has('target')) out.push({ cmd: 'setTarget', label: 'Set temperature', needsValue: true });
  if (keys.has('opening')) out.push({ cmd: 'open', label: 'Open valve' }, { cmd: 'close', label: 'Close valve' }, { cmd: 'setOpening', label: 'Set opening %', needsValue: true });
  if (keys.has('position')) out.push({ cmd: 'open', label: 'Open' }, { cmd: 'close', label: 'Close' }, { cmd: 'setPosition', label: 'Set position %', needsValue: true });
  if (keys.has('locked')) out.push({ cmd: 'lock', label: 'Lock' }, { cmd: 'unlock', label: 'Unlock' }, { cmd: 'openDoor', label: 'Open door' }, { cmd: 'closeDoor', label: 'Close door' });
  if (keys.has('color')) out.push({ cmd: 'setColor', label: 'Set colour' });
  if (keys.has('direction')) out.push({ cmd: 'setDirection', label: 'Set direction' });
  if (keys.has('load')) out.push({ cmd: 'setLoad', label: 'Set load W', needsValue: true });
  return out;
}
