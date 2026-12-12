import type {
  World, DeviceInstance, LogEntry, Alert, Automation, Script, CustomScenario, Tariffs, ProjectData, Person, Room, Value, Zone, Apartment,
} from '../types';
import { getDef } from '../devices/definitions';
import { Bus } from '../comms/bus';
import { evaluateAutomation, devicePrimary, type RuntimeMap } from './rules';
import { commandsFor } from './blocks';
import { SandboxManager } from './sandbox';
import { SCENES } from './scenes';
import { DOORS, defaultProjectData, makeDevice } from '../defaults';
import { runWaterController } from './water';

// ───────────────────────────────────────────────────────────────
// The simulation engine: owns the world, advances physics, reads
// sensors, runs automations (visual + code + built-in controllers),
// executes commands and publishes everything on the bus.
// ───────────────────────────────────────────────────────────────

export interface Pulse { id: number; deviceId: string; kind: 'sense' | 'act'; ts: number }
export interface Chain { id: number; ts: number; trigger: string; triggerDevice?: string; rule: string; actions: { device: string; command: string; value?: any }[]; topic?: string }
export interface Toast { id: number; ts: number; level: 'info' | 'success' | 'warning' | 'critical'; title: string; detail?: string }
export interface Sample {
  t: number; homeKw: number; solarKw: number; homeWater: number; aptFlow: number; inflow: number; commonKw: number;
  livingTemp: number; bedroomTemp: number; outdoor: number; ug_a: number; ug_b: number; oh_a: number; oh_b: number; oh_c: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const BASE_DATE = Date.UTC(2026, 11, 12, 0, 0, 0);
export const simIso = (clock: number) => new Date(BASE_DATE + clock * 60000).toISOString().replace('.000', '');
export const fmtClock = (clock: number) => {
  const m = ((clock % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
};

export class Engine {
  world!: World;
  automations: Automation[] = [];
  scripts: Script[] = [];
  customScenarios: CustomScenario[] = [];
  tariffs!: Tariffs;
  bus = new Bus();
  logs: LogEntry[] = [];
  alerts: Alert[] = [];
  runtime: RuntimeMap = {};
  pulses: Pulse[] = [];
  chains: Chain[] = [];
  toasts: Toast[] = [];
  samples: Sample[] = [];
  running = true;
  speed = 1;
  version = 0;
  sandbox: SandboxManager;
  sources: Record<string, { smoke?: number; gas?: number; until?: number }> = {};
  controllerNote = '';
  private seq = 0;
  private tickChanges: { id: string; text: string }[] = [];
  private tickActions: Map<string, { device: string; command: string; value?: any }[]> = new Map();
  private lastSample = -1;
  scenarioHook?: (dtScaled: number) => void;

  constructor(data?: ProjectData) {
    this.sandbox = new SandboxManager({
      ids: () => [...Object.keys(this.world.devices), '__clock'],
      snapshot: () => this.snapshot(),
      states: () => Object.fromEntries(Object.values(this.world.devices).filter((d) => d.value === undefined).map((d) => [d.id, d.state])),
      command: (id, method, value, source) => this.commandChecked(id, method, value, source),
      notify: (text, level, source) => this.notify(text, source, level as any),
      onError: (name, text) => this.log('code', `${name}: ${text}`, 'Script', 'warning'),
    });
    this.load(data ?? defaultProjectData());
    this.bus.subscribe('twin/+/+/+/set', (m) => {
      const id = m.topic.split('/')[3];
      const p = typeof m.payload === 'string' ? safeJson(m.payload) : m.payload;
      if (p && p.command) this.command(id, p.command, p.value, 'mqtt');
    });
  }

  // ── persistence ────────────────────────────────────────────────────────
  load(data: ProjectData) {
    this.sandbox?.stopAll();
    this.world = structuredClone(data.world);
    this.automations = structuredClone(data.automations);
    this.scripts = structuredClone(data.scripts);
    this.customScenarios = structuredClone(data.customScenarios ?? []);
    this.tariffs = { ...data.tariffs };
    this.runtime = {};
    this.logs = [];
    this.alerts = [];
    this.pulses = [];
    this.chains = [];
    this.sources = {};
    this.bus.clear();
    this.samples = synthHistory(this.world);
    this.lastSample = Math.floor(this.world.clock / 5);
    this.log('system', 'Digital twin initialised — simulation engine online', 'Engine', 'success');
    for (const s of this.scripts) if (s.enabled) this.sandbox.start(s.id, s.name, s.code);
    this.version++;
  }

  serialize(): ProjectData {
    const world = structuredClone(this.world);
    for (const d of Object.values(world.devices)) d.history = d.history.slice(-40);
    return { world, automations: structuredClone(this.automations), scripts: structuredClone(this.scripts), customScenarios: structuredClone(this.customScenarios), tariffs: { ...this.tariffs } };
  }

  // ── logging / alerts ───────────────────────────────────────────────────
  log(kind: LogEntry['kind'], message: string, source: string, level: LogEntry['level'] = 'info', extra: Partial<LogEntry> = {}) {
    this.logs.push({ id: ++this.seq, t: this.world.clock, real: Date.now(), kind, level, source, message, ...extra });
    if (this.logs.length > 600) this.logs.splice(0, this.logs.length - 600);
  }

  toast(level: Toast['level'], title: string, detail?: string) {
    this.toasts.push({ id: ++this.seq, ts: Date.now(), level, title, detail });
    if (this.toasts.length > 6) this.toasts.shift();
  }

  raiseAlert(key: string, level: Alert['level'], title: string, detail: string, zone: Zone) {
    if (this.alerts.some((a) => a.key === key && !a.ack)) return;
    this.alerts.unshift({ id: ++this.seq, t: this.world.clock, level, title, detail, zone, ack: false, key });
    if (this.alerts.length > 80) this.alerts.pop();
    this.log('alert', `${title} — ${detail}`, zone === 'home' ? 'Home' : 'Society', level === 'critical' ? 'critical' : 'warning', { zone });
    this.toast(level === 'info' ? 'info' : level, title, detail);
  }

  notify(text: string, source: string, level: 'info' | 'warning' | 'critical' = 'info') {
    this.log('action', `🔔 ${text}`, source, level === 'info' ? 'info' : 'warning');
    this.toast(level === 'info' ? 'info' : level, 'Notification', text);
  }

  ackAlert(id: number) { const a = this.alerts.find((x) => x.id === id); if (a) a.ack = true; this.version++; }
  ackAll() { this.alerts.forEach((a) => (a.ack = true)); this.version++; }

  pulse(deviceId: string, kind: Pulse['kind']) {
    this.pulses.push({ id: ++this.seq, deviceId, kind, ts: Date.now() });
    if (this.pulses.length > 80) this.pulses.splice(0, this.pulses.length - 80);
  }

  topic(d: DeviceInstance, suffix: string) { return `twin/${d.zone}/${d.location}/${d.id}/${suffix}`; }

  snapshot() {
    const out: Record<string, any> = {};
    for (const d of Object.values(this.world.devices)) out[d.id] = devicePrimary(this.world, d.id);
    out.__clock = Math.round(((this.world.clock % 1440) / 60) * 100) / 100;
    return out;
  }

  // ── commands ───────────────────────────────────────────────────────────
  commandChecked(id: string, command: string, value: any, source: string): { ok: boolean; error?: string } {
    const d = this.world.devices[id];
    if (!d) return { ok: false, error: `Unknown device "${id}"` };
    const def = getDef(d.type);
    if (def.category !== 'actuator') return { ok: false, error: `${id} is a ${def.category}, not an actuator` };
    const allowed = commandsFor(def.capabilities ?? []).map((c) => c.cmd);
    if (!allowed.includes(command)) return { ok: false, error: `${def.name} (${id}) does not support ${command}(). Supported: ${allowed.join(', ')}` };
    const changed = this.command(id, command, value, source);
    return { ok: true, error: changed ? undefined : 'unchanged' };
  }

  /** Execute a device command. Returns true when the state changed. */
  command(id: string, command: string, value: any, source: string): boolean {
    const d = this.world.devices[id];
    if (!d) return false;
    if (!d.online) { this.log('action', `${d.name} is offline — command ${command} not delivered`, source, 'warning'); return false; }
    const s = d.state;
    const before = JSON.stringify(s);
    const n = value === undefined || value === null || value === '' ? undefined : Number(value);
    const isValve = 'opening' in s;
    switch (command) {
      case 'turnOn': s.on = true; if (isValve && !s.opening) s.opening = 100; if ('brightness' in s && !s.brightness) s.brightness = 80; if (d.type === 'pump' && !before.includes('"on":true')) s.starts = (s.starts ?? 0) + 1; break;
      case 'turnOff': s.on = false; if (isValve) s.opening = 0; break;
      case 'toggle': s.on = !s.on; if (isValve) s.opening = s.on ? 100 : 0; break;
      case 'setBrightness': if (n !== undefined) { s.brightness = clamp(n, 0, 100); s.on = n > 0; } break;
      case 'setSpeed': if (n !== undefined) { s.speed = n; if (d.type === 'ceiling_fan') s.on = n > 0; } break;
      case 'setTarget': if (n !== undefined) { s.target = n; if (d.type === 'ac' || d.type === 'hvac') s.on = true; } break;
      case 'open': if (isValve) { s.on = true; s.opening = 100; } else if ('position' in s) s.position = 100; break;
      case 'close': if (isValve) { s.on = false; s.opening = 0; } else if ('position' in s) s.position = 0; break;
      case 'setOpening': if (n !== undefined) { s.opening = clamp(n, 0, 100); s.on = n > 0; } break;
      case 'setPosition': if (n !== undefined) s.position = clamp(n, 0, 100); break;
      case 'lock': s.locked = true; s.open = false; break;
      case 'unlock': s.locked = false; break;
      case 'openDoor': s.locked = false; s.open = true; break;
      case 'closeDoor': s.open = false; break;
      case 'setColor': if (value) { s.color = String(value); s.on = true; } break;
      case 'setDirection': if (value) s.direction = String(value); break;
      case 'setLoad': if (n !== undefined) s.load = n; break;
      case 'setMode': if (value) s.mode = String(value); break;
      default: return false;
    }
    const changed = JSON.stringify(s) !== before;
    if (changed) {
      d.lastSeen = Date.now();
      this.bus.publish(this.topic(d, 'cmd'), { device_id: id, command, value: value ?? null, source, timestamp: simIso(this.world.clock) }, { dir: 'down', simTime: this.world.clock, deviceId: id, qos: 1 });
      this.bus.publish(this.topic(d, 'state'), { device_id: id, ...stripPrivate(s), timestamp: simIso(this.world.clock) }, { dir: 'up', simTime: this.world.clock, deviceId: id, qos: 1 });
      this.pulse(id, 'act');
      const src = source.startsWith('rule:') ? this.automations.find((a) => `rule:${a.id}` === source)?.name ?? source : source;
      this.log('action', `${d.name}: ${command}${value !== undefined && value !== null ? ` → ${value}` : ''}`, src, 'info', { deviceId: id, zone: d.zone });
      if (source.startsWith('rule:') || source.startsWith('script:') || source === 'controller') {
        const list = this.tickActions.get(src) ?? [];
        list.push({ device: d.name, command, value });
        this.tickActions.set(src, list);
      }
      this.version++;
    }
    return changed;
  }

  /** Direct property write from dashboards (maps to commands so it is logged & published). */
  setProp(id: string, key: string, value: any, source = 'dashboard') {
    const map: Record<string, (v: any) => [string, any?]> = {
      on: (v) => [v ? 'turnOn' : 'turnOff'], brightness: (v) => ['setBrightness', v], speed: (v) => ['setSpeed', v],
      target: (v) => ['setTarget', v], opening: (v) => ['setOpening', v], position: (v) => ['setPosition', v],
      locked: (v) => [v ? 'lock' : 'unlock'], open: (v) => [v ? 'openDoor' : 'closeDoor'], color: (v) => ['setColor', v],
      direction: (v) => ['setDirection', v], load: (v) => ['setLoad', v], mode: (v) => ['setMode', v],
    };
    const f = map[key];
    if (f) { const [c, v] = f(value); this.command(id, c, v, source); }
  }

  activateScene(sceneId: string, source = 'dashboard') {
    const sc = SCENES.find((s) => s.id === sceneId);
    if (!sc) return;
    this.world.home.activeScene = sceneId;
    for (const [id, c, v] of sc.commands) this.command(id, c, v, `scene:${sc.name}`);
    if (sceneId === 'away' || sceneId === 'vacation') this.world.home.security = 'armed_away';
    else if (sceneId === 'night') this.world.home.security = 'armed_home';
    else this.world.home.security = 'disarmed';
    this.log('scene', `Scene “${sc.name}” activated (${sc.commands.length} commands)`, source, 'success', { zone: 'home' });
    this.toast('success', `${sc.name}`, sc.description);
    this.version++;
  }

  // ── sensors ────────────────────────────────────────────────────────────
  setSensorMode(id: string, mode: 'auto' | 'random' | 'manual', manual?: Value) {
    const d = this.world.devices[id];
    if (!d?.sim) return;
    d.sim.mode = mode;
    if (manual !== undefined) d.sim.manual = manual;
    if (mode === 'manual' && manual === undefined) d.sim.manual = d.value ?? 0;
    d.lastPublish = 1e9; // force immediate update
    this.version++;
  }

  addDevice(type: string, zone: Zone, location: string, pos?: { x: number; y: number }, name?: string) {
    const def = getDef(type);
    const base = `${location}.${type}`.replace(/[^a-zA-Z0-9_.-]/g, '_');
    let id = base, i = 2;
    while (this.world.devices[id]) id = `${base}_${i++}`;
    const d = makeDevice(type, id, name ?? `${def.name}`, zone, location, pos, type === 'water_level' ? { tank: 'home' } : type === 'water_flow' ? { scope: 'home' } : undefined);
    this.world.devices[id] = d;
    this.log('system', `Device added: ${d.name} (${id}) in ${location}`, 'Designer', 'success', { deviceId: id, zone });
    this.version++;
    return d;
  }

  removeDevice(id: string) {
    const d = this.world.devices[id];
    if (!d) return;
    delete this.world.devices[id];
    this.log('system', `Device removed: ${d.name} (${id})`, 'Designer', 'warning');
    this.version++;
  }

  // ── people ─────────────────────────────────────────────────────────────
  roomAt(x: number, y: number): Room | undefined {
    return this.world.home.rooms.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  }

  routeTo(p: Person, target: string, spot?: { x: number; y: number }) {
    const from = p.room ?? 'outside';
    const graph = new Map<string, { to: string; door: (typeof DOORS)[number] }[]>();
    for (const dr of DOORS) {
      graph.set(dr.a, [...(graph.get(dr.a) ?? []), { to: dr.b, door: dr }]);
      graph.set(dr.b, [...(graph.get(dr.b) ?? []), { to: dr.a, door: dr }]);
    }
    const prev = new Map<string, { from: string; door: (typeof DOORS)[number] }>();
    const q = [from];
    const seen = new Set([from]);
    while (q.length) {
      const c = q.shift()!;
      if (c === target) break;
      for (const nb of graph.get(c) ?? []) if (!seen.has(nb.to)) { seen.add(nb.to); prev.set(nb.to, { from: c, door: nb.door }); q.push(nb.to); }
    }
    const doors: { door: (typeof DOORS)[number]; from: string; to: string }[] = [];
    let cur = target;
    while (cur !== from && prev.has(cur)) { const pv = prev.get(cur)!; doors.unshift({ door: pv.door, from: pv.from, to: cur }); cur = pv.from; }
    const path: { x: number; y: number }[] = [];
    const rooms = this.world.home.rooms;
    const center = (id: string) => { const r = rooms.find((x) => x.id === id); return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : { x: -80, y: 470 }; };
    for (const st of doors) {
      const dr = st.door; const off = 26;
      const c1 = center(st.from);
      if (dr.axis === 'h') { const s = c1.y < dr.y ? -1 : 1; path.push({ x: dr.x, y: dr.y + s * off }, { x: dr.x, y: dr.y - s * off }); }
      else { const s = c1.x < dr.x ? -1 : 1; path.push({ x: dr.x + s * off, y: dr.y }, { x: dr.x - s * off, y: dr.y }); }
    }
    if (target === 'outside') { const i = Math.max(0, this.world.home.people.indexOf(p)); path.push({ x: -45 - i * 30, y: 478 }); }
    else {
      const r = rooms.find((x) => x.id === target)!;
      path.push(spot ?? { x: r.x + rand(55, r.w - 55), y: r.y + rand(60, r.h - 50) });
    }
    p.path = path;
    p.moving = true;
    p.activity = target === 'outside' ? 'Leaving home' : `Walking to ${rooms.find((x) => x.id === target)?.name}`;
  }

  sendPerson(pid: string, target: string, spot?: { x: number; y: number }) {
    const p = this.world.home.people.find((x) => x.id === pid);
    if (!p) return;
    this.routeTo(p, target, spot);
    p.dwellUntil = this.world.clock + 45;
    const name = target === 'outside' ? 'outside' : this.world.home.rooms.find((r) => r.id === target)?.name;
    this.log('person', `${p.name} is heading to ${name}`, 'Occupant', 'info', { zone: 'home' });
    this.version++;
  }

  private pickRoom(p: Person): string {
    const h = (this.world.clock % 1440) / 60;
    let w: Record<string, number>;
    if (h >= 22 || h < 6) w = { bedroom: 8, bathroom: 1 };
    else if (h < 9) w = { kitchen: 3, bathroom: 3, living: 2, bedroom: 1, balcony: 1 };
    else if (h < 17) w = { living: 3, kitchen: 1, balcony: 1, bedroom: 1, utility: 0.4, outside: 1.2 };
    else w = { living: 4, kitchen: 2, bedroom: 1.2, balcony: 1, bathroom: 1, utility: 0.3 };
    if (p.room) delete w[p.room];
    const total = Object.values(w).reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (const [k, v] of Object.entries(w)) { r -= v; if (r <= 0) return k; }
    return 'living';
  }

  private movePeople(dtScaled: number, dtSim: number) {
    const W = this.world;
    const speedPx = 95;
    const lock = W.devices['entrance.lock'];
    let nearDoor = false;
    for (const p of W.home.people) {
      if (p.path.length) {
        let budget = speedPx * dtScaled;
        while (budget > 0 && p.path.length) {
          const t = p.path[0];
          const dx = t.x - p.x, dy = t.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= budget) { p.x = t.x; p.y = t.y; p.path.shift(); budget -= dist; }
          else { p.x += (dx / dist) * budget; p.y += (dy / dist) * budget; budget = 0; }
        }
        if (!p.path.length) {
          p.moving = false;
          const r = this.roomAt(p.x, p.y);
          p.room = r?.id ?? null;
          p.dwellUntil = Math.max(p.dwellUntil, W.clock + rand(10, 45));
          p.activity = r ? `In ${r.name}` : 'Outside';
        }
      } else if (p.routine && W.clock >= p.dwellUntil && this.running) {
        const target = this.pickRoom(p);
        this.routeTo(p, target);
        p.dwellUntil = W.clock + rand(15, 50);
      }
      const r = this.roomAt(p.x, p.y);
      if (p.moving) p.room = r?.id ?? (p.x < 0 ? null : p.room);
      if (Math.hypot(p.x - 0, p.y - 470) < 42) nearDoor = true;
    }
    if (lock) {
      if (nearDoor && !lock.state.open) {
        if (lock.state.locked) { this.log('sensor', 'Door camera recognised resident → auto-unlock', 'Front Door', 'success', { zone: 'home', deviceId: 'entrance.camera' }); }
        this.command('entrance.lock', 'openDoor', undefined, 'access-control');
      } else if (!nearDoor && lock.state.open) this.command('entrance.lock', 'closeDoor', undefined, 'access-control');
    }
    // occupancy & motion
    for (const room of W.home.rooms) {
      const inside = W.home.people.filter((p) => p.x >= room.x && p.x <= room.x + room.w && p.y >= room.y && p.y <= room.y + room.h);
      const prevOcc = room.env.occupancy;
      room.env.occupancy = inside.length;
      const fidget = inside.some((p) => !p.moving) && Math.random() < 0.6 * dtSim;
      room.env.motion = inside.some((p) => p.moving) || fidget;
      if (room.env.motion) room.env.lastMotion = W.clock;
      if (prevOcc === 0 && inside.length > 0) this.log('person', `${inside.map((p) => p.name).join(', ')} entered ${room.name}`, 'Occupancy', 'info', { zone: 'home' });
      if (prevOcc > 0 && inside.length === 0) this.log('person', `${room.name} is now vacant`, 'Occupancy', 'info', { zone: 'home' });
    }
  }

  // ── physics: home ──────────────────────────────────────────────────────
  private homePhysics(dt: number) {
    const W = this.world;
    const h = (W.clock % 1440) / 60;
    W.weather.daylight = clamp(Math.sin(((h - 6) / 13) * Math.PI), 0, 1) * (1 - W.weather.cloud * 0.6);
    W.weather.outdoorTemp = 27.5 + 5 * Math.sin(((h - 9) / 24) * 2 * Math.PI) - W.weather.cloud * 2;
    W.weather.outdoorHumidity = 62 - 12 * Math.sin(((h - 9) / 24) * 2 * Math.PI);
    const devs = Object.values(W.devices).filter((d) => d.zone === 'home');
    const inRoom = (rid: string) => devs.filter((d) => d.location === rid);
    // sources (fire / gas leak) ------------------------------------------
    for (const [rid, src] of Object.entries(this.sources)) {
      const room = W.home.rooms.find((r) => r.id === rid);
      if (!room) continue;
      if (src.until !== undefined && W.clock > src.until) { delete this.sources[rid]; continue; }
      if (src.smoke) room.env.smoke = clamp(room.env.smoke + src.smoke * dt, 0, 100);
      if (src.gas) {
        const valve = W.devices['kitchen.gas_valve'];
        if (rid === 'kitchen' && valve && !valve.state.on) { delete this.sources[rid]; this.log('system', 'Gas supply isolated — leak source stopped', 'Physics', 'success', { zone: 'home' }); }
        else room.env.gas = clamp(room.env.gas + src.gas * dt, 0, 10000);
      }
    }
    for (const room of W.home.rooms) {
      const e = room.env;
      const ds = inRoom(room.id);
      const shade = ds.find((d) => d.type === 'blinds' || d.type === 'curtains');
      const shadeF = shade ? shade.state.position / 100 : 1;
      const winF = room.floor === 'deck' ? 1.6 : room.windows?.length ? 1 : 0.15;
      const ac = ds.find((d) => d.type === 'ac' && d.state.on);
      const exhaust = ds.some((d) => d.type === 'exhaust_fan' && d.state.on);
      const fanOn = ds.some((d) => d.type === 'ceiling_fan' && d.state.on);
      const cooking = room.id === 'kitchen' && e.occupancy > 0 && W.devices['kitchen.gas_valve']?.state.on;
      // temperature
      const eq = W.weather.outdoorTemp - (room.floor === 'deck' ? 0 : 0.8) + 2.2 * W.weather.daylight * shadeF * winF + 0.35 * e.occupancy + (cooking ? 1.6 : 0) + e.heatGain;
      e.temp += (eq - e.temp) * 0.025 * dt;
      if (ac && ac.state.mode !== 'fan' && e.temp > ac.state.target) e.temp -= Math.min(e.temp - ac.state.target, 0.14 * dt * (1 + (e.temp - ac.state.target) / 4));
      if (fanOn) e.temp -= 0.004 * dt;
      e.heatGain *= Math.pow(0.995, dt);
      // humidity
      const shower = room.id === 'bathroom' && e.occupancy > 0;
      let heq = W.weather.outdoorHumidity - (room.floor === 'deck' ? 0 : 4) + (shower ? 35 : 0) + (cooking ? 6 : 0);
      if (ac) heq -= 12;
      e.humidity += (heq - e.humidity) * (shower ? 0.12 : 0.03) * dt;
      if (exhaust) e.humidity -= (e.humidity - 48) * 0.1 * dt;
      e.humidity = clamp(e.humidity, 15, 99);
      // co2
      e.co2 += (12 * e.occupancy - (e.co2 - 420) * (exhaust ? 0.15 : 0.02)) * dt;
      e.co2 = clamp(e.co2, 410, 5000);
      // smoke / gas decay
      e.smoke = Math.max(0, e.smoke - e.smoke * (exhaust ? 0.3 : 0.04) * dt);
      e.gas = Math.max(0, e.gas - e.gas * (exhaust ? 0.35 : 0.03) * dt);
      // light
      let lux = W.weather.daylight * (room.floor === 'deck' ? 1500 : 700) * shadeF * winF;
      for (const l of ds) if ((l.type === 'light' || l.type === 'dimmer' || l.type === 'rgb_light') && l.state.on) lux += (l.type === 'rgb_light' ? 60 : 320) * ((l.state.brightness ?? 100) / 100);
      e.lux = lux;
      e.noise = 34 + 7 * e.occupancy + (ds.some((d) => d.id === 'living.tv' && d.state.on) ? 14 : 0) + (fanOn ? 4 : 0) + (exhaust ? 8 : 0);
      e.vibration = Math.max(0, e.vibration * Math.pow(0.5, dt));
      if (e.glassBreak && Math.random() < 0.2 * dt) e.glassBreak = false;
    }
    // water heater
    for (const d of devs.filter((x) => x.type === 'water_heater')) {
      const s = d.state;
      if (s.on && s.waterTemp < s.target) s.waterTemp = Math.min(s.target, s.waterTemp + 1.4 * dt);
      else s.waterTemp = Math.max(26, s.waterTemp - 0.04 * dt);
    }
    // home water --------------------------------------------------------
    const tank = W.home.tank;
    const main = W.devices['utility.main_valve'];
    const mainOpen = !main || main.state.on;
    const bath = W.home.rooms.find((r) => r.id === 'bathroom')!;
    const kitchen = W.home.rooms.find((r) => r.id === 'kitchen')!;
    let bathFlow = 0, otherFlow = 0;
    if (mainOpen && tank.volume > 1) {
      if (bath.env.occupancy > 0) bathFlow += 8.5;
      if (bath.env.leak) bathFlow += 6;
      if (kitchen.env.occupancy > 0) otherFlow += 2.5 + Math.random() * 2;
      if (W.devices['utility.washer']?.state.on) otherFlow += 6;
      if (W.devices['balcony.irrigation']?.state.on) otherFlow += 3;
    }
    if (!mainOpen && bath.env.leak) {
      (bath as any)._dry = ((bath as any)._dry ?? 0) + dt;
      if ((bath as any)._dry > 4) { bath.env.leak = false; (bath as any)._dry = 0; this.log('system', 'Bathroom floor dried after main valve isolation', 'Physics', 'success', { zone: 'home' }); }
    }
    const pump = W.devices['utility.pump'];
    const inflow = pump?.state.on && pump.online ? 45 * (pump.state.speed / 100) : 0;
    const out = bathFlow + otherFlow;
    tank.volume = clamp(tank.volume + (inflow - out) * dt, 0, tank.capacity);
    tank.inflow = inflow; tank.outflow = out;
    W.home.waterFlow = out;
    (W.home as any)._bathFlow = bathFlow;
    W.home.solar = 3200 * W.weather.daylight * (1 - W.weather.cloud * 0.5);
  }

  // ── physics: society water ─────────────────────────────────────────────
  private societyPhysics(dt: number) {
    const W = this.world;
    const S = W.society;
    const T = S.tanks;
    const dev = W.devices;
    const h = (W.clock % 1440) / 60;
    const demand = h < 5 ? 0.04 : h < 6 ? 0.25 : h < 9 ? 1 : h < 12 ? 0.45 : h < 14 ? 0.6 : h < 17 ? 0.3 : h < 21 ? 0.85 : h < 23 ? 0.4 : 0.1;
    // day rollover
    const day = Math.floor(W.clock / 1440);
    if (day !== S.todayDate) {
      S.todayDate = day;
      for (const a of S.apartments) a.today = 0;
      for (const d of Object.values(dev)) if (d.state && 'today' in d.state) d.state.today = 0;
      this.log('system', `New day — daily counters reset`, 'Metering', 'info');
    }
    // apartments ----------------------------------------------------------
    const towerDemand: Record<string, number> = {};
    for (const a of S.apartments) {
      const tower = S.towers.find((t) => t.id === a.tower)!;
      const tank = T[tower.tank];
      const aa = a as Apartment & { tapLeft?: number; tapRate?: number };
      if ((aa.tapLeft ?? 0) <= 0 && Math.random() < 0.22 * demand * (a.occupants / 3) * dt) { aa.tapLeft = rand(2, 7); aa.tapRate = rand(4, 11); }
      let flow = 0;
      if ((aa.tapLeft ?? 0) > 0) { flow += (aa.tapRate ?? 6) * a.profile; aa.tapLeft = (aa.tapLeft ?? 0) - dt; }
      if (a.abnormal) flow = flow * 2.5 + 9;
      if (a.leak) flow += 1.4;
      if (tank.volume <= 1) flow = 0;
      a.flow = a.meterOnline ? flow : flow; // physical flow continues; meter may not report
      const used = flow * dt;
      if (a.meterOnline) { a.total += used; a.today += used; a.month += used; }
      S.totals.apartmentUse += used;
      towerDemand[tower.tank] = (towerDemand[tower.tank] ?? 0) + flow;
      if (flow > 0.05) { a.continuousFlowMinutes += dt; a.noFlowMinutes = 0; } else { a.noFlowMinutes += dt; if (a.noFlowMinutes > 1.5) a.continuousFlowMinutes = 0; }
      if (a.continuousFlowMinutes > S.water.leakMinutes) this.raiseAlert(`leak:${a.id}`, 'critical', `Possible leak in ${a.id}`, `Water has been flowing continuously for ${Math.round(a.continuousFlowMinutes)} min (${a.flow.toFixed(1)} L/min).`, 'society');
      a.power = Math.max(0.15, (0.3 + demand * 1.8 * (a.occupants / 3.5)) * (0.85 + Math.random() * 0.3));
      a.kwhMonth += (a.power * dt) / 60;
    }
    const avgToday = S.apartments.reduce((s, a) => s + a.today, 0) / S.apartments.length;
    for (const a of S.apartments) {
      if (a.today > S.water.abnormalFactor * avgToday && a.today > 300)
        this.raiseAlert(`abnormal:${a.id}`, 'warning', `Abnormal consumption in ${a.id}`, `${Math.round(a.today)} L today vs society average ${Math.round(avgToday)} L (×${(a.today / Math.max(1, avgToday)).toFixed(1)}).`, 'society');
    }
    // common area -----------------------------------------------------------
    const irrigation = dev['valve.irrigation']?.state.on ? 38 : 0;
    const club = h > 6 && h < 22 ? 2.5 + Math.random() * 2 : 0.3;
    S.commonFlow = irrigation + club;
    S.totals.commonUse += S.commonFlow * dt;
    // inflows -----------------------------------------------------------------
    for (const t of Object.values(T)) { t.inflow = 0; t.outflow = 0; }
    const mv = dev['valve.municipal'];
    const munFlow = S.municipalSupply && mv?.state.on && T.ug_a.volume < T.ug_a.capacity ? S.water.municipalFlow * ((mv.state.opening ?? 100) / 100) : 0;
    T.ug_a.inflow += munFlow;
    S.totals.municipalIn += munFlow * dt;
    const bw = dev['pump.borewell'];
    const bwFlow = bw?.state.on && !bw.state.fault && T.ug_b.volume < T.ug_b.capacity ? S.water.borewellFlow : 0;
    T.ug_b.inflow += bwFlow;
    S.totals.borewellIn += bwFlow * dt;
    // transfer pumps -----------------------------------------------------------
    const pumps = ['pump.transfer_a', 'pump.transfer_b'].map((id) => dev[id]).filter(Boolean);
    const activePumps = pumps.filter((p) => p.state.on && !p.state.fault && p.online);
    const srcValves = (['ug_a', 'ug_b'] as const).filter((id) => dev[`valve.${id}`]?.state.on && T[id].volume > T[id].capacity * 0.005);
    const dstValves = ['oh_a', 'oh_b', 'oh_c'].filter((id) => dev[`valve.${id}`]?.state.on);
    let transfer = 0;
    if (activePumps.length && srcValves.length && dstValves.length) {
      const speedF = activePumps.reduce((s, p) => s + (p.state.speed ?? 100) / 100, 0);
      transfer = S.water.pumpFlow * Math.min(1.7, speedF);
      for (const s of srcValves) T[s].outflow += transfer / srcValves.length;
      for (const d of dstValves) T[d].inflow += transfer / dstValves.length;
    }
    for (const p of pumps) {
      p.state.dry = p.state.on && !p.state.fault && srcValves.length === 0;
      p.state.flow = activePumps.includes(p) ? transfer / Math.max(1, activePumps.length) : 0;
      if (p.state.on && !p.state.fault) p.state.runtime = (p.state.runtime ?? 0) + dt;
    }
    if (bw) { bw.state.flow = bwFlow; if (bw.state.on) bw.state.runtime = (bw.state.runtime ?? 0) + dt; }
    // outflows to towers ---------------------------------------------------------
    for (const [tid, f] of Object.entries(towerDemand)) T[tid].outflow += f;
    T.ug_a.outflow += club;
    T.ug_b.outflow += irrigation;
    if (S.pipeLeak) { T.oh_b.outflow += 14; S.totals.pipeLoss += 14 * dt; }
    for (const t of Object.values(T)) {
      let v = t.volume + (t.inflow - t.outflow) * dt;
      if (v > t.capacity) { S.totals.pipeLoss += v - t.capacity; this.raiseAlert(`spill:${t.id}`, 'critical', `${t.name} overflowing`, 'Water is spilling from the overflow pipe.', 'society'); v = t.capacity; }
      t.volume = clamp(v, 0, t.capacity);
      if (t.volume <= 1 && t.kind === 'overhead' && t.outflow > 0) this.raiseAlert(`empty:${t.id}`, 'critical', `${t.name} empty`, `Supply to ${t.serves?.map((s) => 'Tower ' + s).join(', ')} interrupted.`, 'society');
    }
    // electricity -------------------------------------------------------------------
    const pumpKw = [...pumps, bw].filter(Boolean).reduce((s, p) => s + getDef(p!.type).power!(p!.state, p!, W), 0) / 1000;
    const lights = dev['common.street_lights']?.state.on ? (dev['common.street_lights'].state.load ?? 1400) / 1000 : 0;
    S.commonPowerKw = 4.5 + pumpKw + (W.weather.daylight < 0.15 ? lights : 0) + Math.random() * 0.4;
    S.solarKw = 40 * W.weather.daylight * (1 - W.weather.cloud * 0.5);
  }

  // ── loads & meters ─────────────────────────────────────────────────────
  private loadsAndMeters(dt: number) {
    const W = this.world;
    let homePower = 95; // always-on base load (router, fridge standby…)
    for (const d of Object.values(W.devices)) {
      const def = getDef(d.type);
      if (def.power) {
        d.power = d.online ? def.power(d.state, d, W) : 0;
        if (d.zone === 'home') homePower += d.power;
      }
    }
    W.home.power = homePower;
    const S = W.society;
    for (const d of Object.values(W.devices)) {
      const def = getDef(d.type);
      if (!def.meter) continue;
      const s = d.state;
      let rate = 0;
      const b = d.bind ?? {};
      switch (def.meter.kind) {
        case 'electric': rate = b.scope === 'common' ? S.commonPowerKw : W.home.power / 1000; break;
        case 'solar': rate = b.scope === 'society' ? S.solarKw : W.home.solar / 1000; break;
        case 'gas': { const k = W.home.rooms.find((r) => r.id === 'kitchen')!; rate = k.env.occupancy > 0 && W.devices['kitchen.gas_valve']?.state.on ? 0.55 : 0; break; }
        case 'water':
          if (b.apartment) { const a = S.apartments.find((x) => x.id === b.apartment); rate = a ? a.flow : 0; if (a) d.online = a.meterOnline; }
          else if (b.scope === 'municipal') rate = S.tanks.ug_a.inflow;
          else if (b.scope === 'borewell') rate = S.tanks.ug_b.inflow;
          else if (b.scope === 'common') rate = S.commonFlow;
          else if (b.room === 'bathroom') rate = (W.home as any)._bathFlow ?? 0;
          else rate = W.home.waterFlow;
          break;
      }
      if (!d.online) continue;
      s.rate = rate;
      const inc = def.meter.unit === 'kWh' ? (rate * dt) / 60 : def.meter.unit === 'm³' ? (rate * dt) / 1000 : rate * dt;
      if (b.apartment) { const a = S.apartments.find((x) => x.id === b.apartment)!; s.total = a.total; s.today = a.today; s.month = a.month; }
      else { s.total += inc; s.today += inc; s.month += inc; }
      if (d.type === 'electric_meter_3p') { s.l1 = rate * 0.38; s.l2 = rate * 0.33; s.l3 = rate * 0.29; }
    }
  }

  // ── sensors ────────────────────────────────────────────────────────────
  private readSensors(dtScaled: number) {
    const W = this.world;
    for (const d of Object.values(W.devices)) {
      const def = getDef(d.type);
      if (def.category === 'sensor' && d.sim) {
        d.lastPublish = (d.lastPublish ?? 1e9) + dtScaled;
        if (!d.online || d.lastPublish < d.sim.interval) continue;
        d.lastPublish = 0;
        let v: Value;
        const prev = d.value;
        if (d.sim.mode === 'manual') v = d.sim.manual;
        else if (d.sim.mode === 'random') {
          if (def.valueType === 'boolean') v = Math.random() < 0.12 ? !prev : !!prev;
          else { const cur = typeof prev === 'number' ? prev : (d.sim.min + d.sim.max) / 2; v = clamp(cur + (Math.random() - 0.5) * (d.sim.max - d.sim.min) * 0.08, d.sim.min, d.sim.max); }
        } else v = def.measure ? def.measure(W, d) : (prev ?? 0);
        if (typeof v === 'number') {
          const [lo, hi] = def.range ?? [-1e9, 1e9];
          const f = Math.pow(10, def.decimals ?? 1);
          v = Math.round(clamp(v, lo, hi) * f) / f;
        }
        d.value = v;
        d.lastSeen = Date.now();
        d.history.push(typeof v === 'boolean' ? (v ? 1 : 0) : v);
        if (d.history.length > 120) d.history.shift();
        this.bus.publish(this.topic(d, 'telemetry'), { device_id: d.id, type: d.type, value: v, unit: def.unit ?? (def.valueType === 'boolean' ? 'bool' : ''), timestamp: simIso(W.clock) }, { simTime: W.clock, deviceId: d.id });
        if (typeof v === 'boolean' && v !== prev && prev !== undefined) {
          const txt = `${d.name}: ${v ? def.trueLabel : def.falseLabel}`;
          this.log('sensor', txt, d.location, v ? 'info' : 'info', { deviceId: d.id, zone: d.zone });
          this.pulse(d.id, 'sense');
          this.tickChanges.push({ id: d.id, text: txt });
        }
      } else if (def.category === 'meter') {
        d.lastPublish = (d.lastPublish ?? 1e9) + dtScaled;
        if (d.online && d.lastPublish >= 5) {
          d.lastPublish = 0;
          d.history.push(d.state.rate ?? 0);
          if (d.history.length > 120) d.history.shift();
          d.lastSeen = Date.now();
          this.bus.publish(this.topic(d, 'telemetry'), { device_id: d.id, type: d.type, rate: round(d.state.rate, 3), total: round(d.state.total, 2), unit: def.meter!.unit, timestamp: simIso(W.clock) }, { simTime: W.clock, deviceId: d.id });
        }
      } else if (def.category === 'actuator') {
        d.history.push(d.power ?? 0);
        if (d.history.length > 120) d.history.shift();
      }
    }
  }

  // ── tick ───────────────────────────────────────────────────────────────
  tick(dtReal: number) {
    if (!this.running) return;
    const dtScaled = dtReal * this.speed;
    const dtSim = dtScaled; // 1 real second = 1 simulated minute at 1×
    const W = this.world;
    W.clock += dtSim;
    this.tickChanges = [];
    this.tickActions = new Map();
    this.movePeople(dtScaled, dtSim);
    this.homePhysics(dtSim);
    this.societyPhysics(dtSim);
    this.loadsAndMeters(dtSim);
    this.readSensors(dtScaled);
    // automations
    const now = Date.now();
    const fx = {
      command: (id: string, c: string, v: any, src: string) => this.commandChecked(id, c, v, src).ok,
      alert: (level: any, message: string, source: string, key: string) => this.raiseAlert(key, level, message, `Raised by automation “${source}”`, this.automations.find((a) => a.name === source)?.zone ?? 'home'),
      notify: (m: string, source: string) => this.notify(m, source),
      scene: (s: string, source: string) => this.activateScene(s, source),
      log: (m: string, source: string, level?: any) => this.log('rule', m, source, level),
    };
    for (const a of this.automations) if (a.enabled) evaluateAutomation(a, W, this.runtime, fx, now);
    this.controllerNote = runWaterController(this);
    this.sandbox.tick(dtScaled * 1000);
    this.scenarioHook?.(dtScaled);
    // event chains for visualisation
    if (this.tickActions.size) {
      for (const [rule, actions] of this.tickActions) {
        const trig = this.tickChanges[0];
        this.chains.push({ id: ++this.seq, ts: now, trigger: trig?.text ?? 'Condition met', triggerDevice: trig?.id, rule, actions, topic: trig ? this.topic(W.devices[trig.id], 'telemetry') : undefined });
      }
      if (this.chains.length > 30) this.chains.splice(0, this.chains.length - 30);
    }
    // analytics samples every 5 sim minutes
    const slot = Math.floor(W.clock / 5);
    if (slot !== this.lastSample) { this.lastSample = slot; this.samples.push(sampleOf(W)); if (this.samples.length > 864) this.samples.shift(); }
    const cutoff = now - 4000;
    if (this.pulses.length && this.pulses[0].ts < cutoff) this.pulses = this.pulses.filter((p) => p.ts >= cutoff);
    this.version++;
  }

  // ── events (random generator + scenarios) ──────────────────────────────
  triggerEvent(kind: string, arg?: string) {
    const W = this.world;
    const room = (id: string) => W.home.rooms.find((r) => r.id === id)!;
    const S = W.society;
    const pickApt = () => (arg ? S.apartments.find((a) => a.id === arg) : undefined) ?? S.apartments[Math.floor(Math.random() * S.apartments.length)];
    switch (kind) {
      case 'fire': this.sources.kitchen = { smoke: 14, until: W.clock + 4 }; room('kitchen').env.heatGain += 5; this.log('scenario', '🔥 Kitchen fire started (smoke source)', 'Event', 'critical', { zone: 'home' }); break;
      case 'gasLeak': this.sources.kitchen = { gas: 260 }; this.log('scenario', '⚠ LPG leak at kitchen stove', 'Event', 'critical', { zone: 'home' }); break;
      case 'leak': room('bathroom').env.leak = true; this.log('scenario', '💧 Burst flexible hose under bathroom basin', 'Event', 'warning', { zone: 'home' }); break;
      case 'glass': room('living').env.glassBreak = true; room('living').env.vibration = 2.4; this.log('scenario', '🪟 Glass break in living room', 'Event', 'critical', { zone: 'home' }); if (W.home.security !== 'disarmed') this.raiseAlert('intrusion', 'critical', 'Intrusion detected', 'Glass break sensor triggered while armed.', 'home'); break;
      case 'heat': room('living').env.heatGain += 6; room('bedroom').env.heatGain += 4; W.weather.cloud = 0; this.log('scenario', '☀ Heatwave — strong solar gain', 'Event', 'warning', { zone: 'home' }); break;
      case 'aptLeak': { const a = pickApt(); a.leak = true; this.log('scenario', `💧 Concealed leak started in ${a.id}`, 'Event', 'warning', { zone: 'society' }); break; }
      case 'abnormal': { const a = pickApt(); a.abnormal = true; this.log('scenario', `🚿 Abnormal usage pattern in ${a.id}`, 'Event', 'warning', { zone: 'society' }); break; }
      case 'pumpFail': { const id = W.devices['pump.transfer_a'].state.on || !W.devices['pump.transfer_b'].state.on ? 'pump.transfer_a' : 'pump.transfer_b'; W.devices[id].state.fault = true; this.log('scenario', `⚙ ${W.devices[id].name} motor tripped (overload)`, 'Event', 'critical', { zone: 'society' }); break; }
      case 'municipalCut': S.municipalSupply = false; this.log('scenario', '🚱 Municipal supply interrupted', 'Event', 'warning', { zone: 'society' }); break;
      case 'municipalRestore': S.municipalSupply = true; this.log('scenario', '🚰 Municipal supply restored', 'Event', 'success', { zone: 'society' }); break;
      case 'pipeLeak': S.pipeLeak = true; this.log('scenario', '🕳 Underground pipe leak on Tower B riser (unmetered loss)', 'Event', 'warning', { zone: 'society' }); break;
      case 'meterOffline': { const a = pickApt(); a.meterOnline = false; this.raiseAlert(`meter:${a.id}`, 'warning', `Meter ${a.id} offline`, 'No telemetry received — check RS485 / LoRa link.', 'society'); break; }
      case 'arrive': { const p = W.home.people.find((x) => !x.room) ?? W.home.people[0]; this.sendPerson(p.id, 'living'); break; }
      case 'leave': { const p = W.home.people.find((x) => x.room) ?? W.home.people[0]; this.sendPerson(p.id, 'outside'); break; }
    }
    this.version++;
  }

  randomEvent() {
    const kinds = ['fire', 'gasLeak', 'leak', 'glass', 'heat', 'aptLeak', 'abnormal', 'pumpFail', 'municipalCut', 'pipeLeak', 'meterOffline', 'arrive', 'leave'];
    const k = kinds[Math.floor(Math.random() * kinds.length)];
    this.triggerEvent(k);
    return k;
  }

  clearIncidents() {
    const W = this.world;
    this.sources = {};
    for (const r of W.home.rooms) { r.env.leak = false; r.env.glassBreak = false; r.env.smoke = 0; r.env.gas = 0; r.env.heatGain = 0; }
    for (const a of W.society.apartments) { a.leak = false; a.abnormal = false; a.meterOnline = true; a.continuousFlowMinutes = 0; }
    W.society.pipeLeak = false; W.society.municipalSupply = true;
    for (const id of ['pump.transfer_a', 'pump.transfer_b', 'pump.borewell']) if (W.devices[id]) W.devices[id].state.fault = false;
    W.weather.cloud = 0.2;
    this.log('system', 'All incidents cleared, faults reset', 'Operator', 'success');
    this.version++;
  }
}

function round(v: any, d: number) { const f = Math.pow(10, d); return Math.round(Number(v ?? 0) * f) / f; }
function stripPrivate(s: Record<string, any>) { const o: Record<string, any> = {}; for (const [k, v] of Object.entries(s)) if (!k.startsWith('_')) o[k] = typeof v === 'number' ? round(v, 2) : v; return o; }
function safeJson(s: string) { try { return JSON.parse(s); } catch { return null; } }

export function sampleOf(W: World): Sample {
  const T = W.society.tanks;
  const pct = (id: string) => (T[id].volume / T[id].capacity) * 100;
  return {
    t: W.clock, homeKw: W.home.power / 1000, solarKw: W.home.solar / 1000, homeWater: W.home.waterFlow,
    aptFlow: W.society.apartments.reduce((s, a) => s + a.flow, 0), inflow: T.ug_a.inflow + T.ug_b.inflow, commonKw: W.society.commonPowerKw,
    livingTemp: W.home.rooms[0].env.temp, bedroomTemp: W.home.rooms.find((r) => r.id === 'bedroom')!.env.temp, outdoor: W.weather.outdoorTemp,
    ug_a: pct('ug_a'), ug_b: pct('ug_b'), oh_a: pct('oh_a'), oh_b: pct('oh_b'), oh_c: pct('oh_c'),
  };
}

/** Plausible synthetic history for the previous 18 hours so charts are meaningful from the first second. */
function synthHistory(W: World): Sample[] {
  const out: Sample[] = [];
  const now = W.clock;
  for (let t = now - 18 * 60; t < now; t += 5) {
    const h = ((t % 1440) + 1440) % 1440 / 60;
    const day = Math.max(0, Math.sin(((h - 6) / 13) * Math.PI));
    const dem = h < 5 ? 0.05 : h < 9 ? 1 : h < 17 ? 0.4 : h < 22 ? 0.85 : 0.15;
    const wave = (a: number, ph: number) => a * Math.sin(t / 37 + ph);
    out.push({
      t, homeKw: 0.25 + dem * 1.4 + Math.random() * 0.3 + (h > 13 && h < 17 ? 1.1 : 0), solarKw: 3.2 * day * (0.85 + Math.random() * 0.15),
      homeWater: dem > 0.5 && Math.random() < 0.4 ? rand(2, 11) : 0, aptFlow: 50 * dem * (0.8 + Math.random() * 0.4), inflow: h > 5 && h < 10 ? 320 : h > 17 && h < 20 ? 320 : 0,
      commonKw: 4.6 + (Math.random() < 0.2 ? 0.8 : 0) + (day < 0.1 ? 1.4 : 0), livingTemp: 26.5 + 2 * day + wave(0.2, 1), bedroomTemp: 26 + 1.6 * day + wave(0.2, 2),
      outdoor: 27.5 + 5 * Math.sin(((h - 9) / 24) * 2 * Math.PI),
      ug_a: 70 + wave(6, 0), ug_b: 60 + wave(5, 1), oh_a: 60 + wave(18, 2), oh_b: 50 + wave(20, 3), oh_c: 72 + wave(14, 4),
    });
  }
  return out;
}
