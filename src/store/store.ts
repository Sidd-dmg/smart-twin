import { create } from 'zustand';
import { Engine } from '../core/engine/engine';
import { defaultProjectData } from '../core/defaults';
import type { Project, ProjectData } from '../core/types';
import { SCENARIOS, applyStep, customToDef, type RunnerState, type ScenarioDef } from '../core/engine/scenarios';
import { resetWaterMemory } from '../core/engine/water';

export type Route = 'overview' | 'home' | 'society' | 'designer' | 'automation' | 'devices' | 'monitor' | 'analytics' | 'scenarios' | 'settings';

const LS_INDEX = 'twinspace.projects.v1';
const LS_PROJ = (id: string) => `twinspace.project.v1.${id}`;
const LS_PREFS = 'twinspace.prefs.v1';

interface ProjectMeta { id: string; name: string; updated: number }

function loadIndex(): ProjectMeta[] {
  try { return JSON.parse(localStorage.getItem(LS_INDEX) || '[]'); } catch { return []; }
}
function loadProject(id: string): ProjectData | null {
  try { const s = localStorage.getItem(LS_PROJ(id)); return s ? JSON.parse(s) : null; } catch { return null; }
}
function prefs(): { theme?: 'dark' | 'light'; current?: string } {
  try { return JSON.parse(localStorage.getItem(LS_PREFS) || '{}'); } catch { return {}; }
}

// ── bootstrap ───────────────────────────────────────────────────────────────
let index = loadIndex();
const p0 = prefs();
let currentId = p0.current && index.some((p) => p.id === p0.current) ? p0.current : index[0]?.id;
let initial: ProjectData | null = currentId ? loadProject(currentId) : null;
if (!initial || !currentId) {
  initial = defaultProjectData();
  currentId = 'demo';
  index = [{ id: 'demo', name: 'Demo · Villa + Green Meadows Society', updated: Date.now() }, ...index.filter((p) => p.id !== 'demo')];
}
let engine: Engine;
try { engine = new Engine(initial); } catch (err) { console.warn('Saved project incompatible, loading defaults', err); engine = new Engine(defaultProjectData()); }

const emptyRunner: RunnerState = { id: null, title: '', elapsed: 0, next: 0, steps: [], checks: [], startReal: 0, snapshot: null };

interface Store {
  engine: Engine;
  tick: number;
  route: Route;
  theme: 'dark' | 'light';
  selected: string | null; // device id
  selectedPerson: string | null;
  selectedApt: string | null;
  selectedTank: string | null;
  presentation: boolean;
  homeView: '2d' | '3d';
  showLinks: boolean;
  showReadings: boolean;
  projects: ProjectMeta[];
  currentProject: string;
  runner: RunnerState;
  saveState: 'saved' | 'dirty';
  bump: () => void;
  go: (r: Route) => void;
  select: (id: string | null) => void;
  selectPerson: (id: string | null) => void;
  selectApt: (id: string | null) => void;
  selectTank: (id: string | null) => void;
  set: (p: Partial<Store>) => void;
  setTheme: (t: 'dark' | 'light') => void;
  setSpeed: (n: number) => void;
  toggleRun: () => void;
  resetSim: () => void;
  save: () => void;
  newProject: (name: string, fromCurrent: boolean) => void;
  switchProject: (id: string) => void;
  renameProject: (id: string, name: string) => void;
  deleteProject: (id: string) => void;
  importProject: (name: string, data: ProjectData) => void;
  startScenario: (def: ScenarioDef) => void;
  stopScenario: (restore: boolean) => void;
  allScenarios: () => ScenarioDef[];
}

export const useStore = create<Store>((set, get) => ({
  engine,
  tick: 0,
  route: 'overview',
  theme: p0.theme ?? 'dark',
  selected: null,
  selectedPerson: null,
  selectedApt: null,
  selectedTank: null,
  presentation: false,
  homeView: '2d',
  showLinks: true,
  showReadings: true,
  projects: index,
  currentProject: currentId!,
  runner: emptyRunner,
  saveState: 'saved',
  bump: () => set((s) => ({ tick: s.tick + 1, saveState: 'dirty' })),
  go: (route) => set({ route }),
  select: (selected) => set({ selected }),
  selectPerson: (selectedPerson) => set({ selectedPerson }),
  selectApt: (selectedApt) => set({ selectedApt }),
  selectTank: (selectedTank) => set({ selectedTank }),
  set: (p) => set(p as any),
  setTheme: (theme) => {
    document.documentElement.classList.toggle('light', theme === 'light');
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem(LS_PREFS, JSON.stringify({ ...prefs(), theme }));
    set({ theme });
  },
  setSpeed: (n) => { get().engine.speed = n; get().bump(); },
  toggleRun: () => { const e = get().engine; e.running = !e.running; e.log('system', e.running ? 'Simulation resumed' : 'Simulation paused', 'Operator'); get().bump(); },
  resetSim: () => {
    const e = get().engine;
    const fresh = defaultProjectData();
    // keep user's automations, scripts, scenarios and device layout; reset live physical state
    const data = e.serialize();
    data.world = { ...fresh.world, devices: Object.fromEntries(Object.entries(data.world.devices).map(([id, d]) => [id, { ...d, state: { ...(fresh.world.devices[id]?.state ?? d.state) }, history: [], value: undefined, sim: d.sim ? { ...d.sim, mode: 'auto' } : undefined }])) };
    data.world.society.water = e.world.society.water;
    resetWaterMemory();
    get().stopScenario(false);
    e.load(data);
    get().bump();
  },
  save: () => {
    const { engine: e, currentProject, projects } = get();
    try {
      localStorage.setItem(LS_PROJ(currentProject), JSON.stringify(e.serialize()));
      const list = projects.map((p) => (p.id === currentProject ? { ...p, updated: Date.now() } : p));
      localStorage.setItem(LS_INDEX, JSON.stringify(list));
      localStorage.setItem(LS_PREFS, JSON.stringify({ ...prefs(), current: currentProject }));
      set({ projects: list, saveState: 'saved' });
    } catch (err) { console.warn('save failed', err); }
  },
  newProject: (name, fromCurrent) => {
    get().save();
    const id = `p${Date.now().toString(36)}`;
    const data = fromCurrent ? get().engine.serialize() : defaultProjectData();
    const list = [...get().projects, { id, name, updated: Date.now() }];
    set({ projects: list, currentProject: id });
    resetWaterMemory();
    get().stopScenario(false);
    get().engine.load(data);
    get().save();
    get().bump();
  },
  switchProject: (id) => {
    if (id === get().currentProject) return;
    get().save();
    const data = loadProject(id) ?? defaultProjectData();
    resetWaterMemory();
    get().stopScenario(false);
    set({ currentProject: id, selected: null });
    get().engine.load(data);
    get().save();
    get().bump();
  },
  renameProject: (id, name) => { const list = get().projects.map((p) => (p.id === id ? { ...p, name } : p)); set({ projects: list }); localStorage.setItem(LS_INDEX, JSON.stringify(list)); },
  deleteProject: (id) => {
    const list = get().projects.filter((p) => p.id !== id);
    if (!list.length) return;
    localStorage.removeItem(LS_PROJ(id));
    set({ projects: list });
    localStorage.setItem(LS_INDEX, JSON.stringify(list));
    if (id === get().currentProject) { set({ currentProject: '' }); get().switchProject(list[0].id); }
  },
  importProject: (name, data) => {
    get().save();
    const id = `p${Date.now().toString(36)}`;
    const list = [...get().projects, { id, name, updated: Date.now() }];
    set({ projects: list, currentProject: id });
    resetWaterMemory();
    get().engine.load(data);
    get().save();
    get().bump();
  },
  allScenarios: () => [...SCENARIOS, ...get().engine.customScenarios.map(customToDef)],
  startScenario: (def) => {
    const e = get().engine;
    const cur = get().runner;
    const snapshot = cur.id && cur.snapshot ? cur.snapshot : e.serialize();
    if (cur.id && cur.snapshot) { resetWaterMemory(); e.load(cur.snapshot); }
    e.running = true;
    const runner: RunnerState = { id: def.id, title: def.title, elapsed: 0, next: 0, steps: [...def.steps].sort((a, b) => a.at - b.at), checks: def.checks.map((c) => ({ ...c })), startReal: Date.now(), snapshot };
    set({ runner });
    e.log('scenario', `▶ Scenario started: ${def.title}`, 'Scenario', 'success');
    e.toast('info', `Scenario: ${def.title}`, def.trigger);
    get().bump();
  },
  stopScenario: (restore) => {
    const { runner, engine: e } = get();
    if (!runner.id) return;
    if (restore && runner.snapshot) { resetWaterMemory(); e.load(runner.snapshot); e.log('scenario', `↺ Scenario reset: ${runner.title}`, 'Scenario', 'info'); }
    set({ runner: emptyRunner });
    get().bump();
  },
}));

// Scenario progression hook, executed inside engine ticks
engine.scenarioHook = (dt) => {
  const st = useStore.getState();
  const r = st.runner;
  if (!r.id) return;
  r.elapsed += dt / Math.max(0.1, engine.speed); // real-time seconds for step timing
  while (r.next < r.steps.length && r.steps[r.next].at <= r.elapsed) {
    applyStep(engine, r.steps[r.next], (n) => st.setSpeed(n));
    r.next++;
  }
  for (const c of r.checks) if (!c.doneAt && r.next >= r.steps.length && c.test(engine.world)) { c.doneAt = Date.now(); engine.log('scenario', `✔ ${c.label}`, 'Scenario', 'success'); }
};

// ── main loop ─────────────────────────────────────────────────────────────────
let last = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(0.5, (now - last) / 1000);
  last = now;
  const s = useStore.getState();
  s.engine.tick(dt);
  useStore.setState({ tick: s.tick + 1 });
}, 200);
setInterval(() => useStore.getState().save(), 6000);
window.addEventListener('beforeunload', () => useStore.getState().save());
document.documentElement.classList.toggle('light', useStore.getState().theme === 'light');

/** Subscribe a component to simulation ticks and return the engine. */
export function useEngine() {
  useStore((s) => s.tick);
  return useStore.getState().engine;
}
export type { Project };
(window as any).__store = useStore;
