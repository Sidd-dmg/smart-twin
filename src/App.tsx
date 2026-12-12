import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, lazy, Suspense } from 'react';
import { useEngine, useStore, type Route } from './store/store';
import { Badge, Button, Icon, cx, Dot } from './components/ui';
import { Inspector } from './components/Inspector';
import { fmtClock } from './core/engine/engine';
import { EVENT_KINDS } from './core/engine/scenarios';
import { Overview } from './views/Overview';
import { HomeView } from './views/HomeView';
import { SocietyView } from './views/SocietyView';
import { DeviceLibrary } from './views/DeviceLibrary';
import { Monitor } from './views/Monitor';
import { Analytics } from './views/Analytics';
import { Scenarios } from './views/Scenarios';
import { Settings } from './views/Settings';

const Automation = lazy(() => import('./views/Automation'));

const NAV: { id: Route; label: string; icon: string; hint: string }[] = [
  { id: 'overview', label: 'Overview', icon: 'layout-dashboard', hint: 'Start here' },
  { id: 'home', label: 'Smart Home', icon: 'house', hint: 'Interactive villa twin' },
  { id: 'society', label: 'Smart Society', icon: 'building-2', hint: 'Towers, tanks & meters' },
  { id: 'designer', label: 'System Designer', icon: 'pencil-ruler', hint: 'Place & wire devices' },
  { id: 'automation', label: 'Automation Studio', icon: 'workflow', hint: 'Visual blocks + code' },
  { id: 'devices', label: 'Device Library', icon: 'boxes', hint: 'Sensors, actuators, meters' },
  { id: 'monitor', label: 'Live Monitoring', icon: 'radio-tower', hint: 'Events, MQTT, network' },
  { id: 'analytics', label: 'Energy & Water', icon: 'chart-spline', hint: 'Consumption & billing' },
  { id: 'scenarios', label: 'Scenario Simulator', icon: 'clapperboard', hint: 'Guided demos' },
  { id: 'settings', label: 'Settings', icon: 'settings-2', hint: 'Projects, tariffs, theme' },
];

export default function App() {
  const route = useStore((s) => s.route);
  const presentation = useStore((s) => s.presentation);
  const set = useStore((s) => s.set);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.closest?.('.monaco-editor')) return;
      const st = useStore.getState();
      if (e.key === ' ') { e.preventDefault(); st.toggleRun(); }
      if (e.key === 'p' || e.key === 'P') togglePresentation();
      if (e.key === 'Escape') { st.select(null); if (st.presentation) togglePresentation(false); }
      if (['1', '2', '3', '4'].includes(e.key)) st.setSpeed([1, 2, 5, 10][Number(e.key) - 1]);
    };
    window.addEventListener('keydown', onKey);
    const onFs = () => { if (!document.fullscreenElement && useStore.getState().presentation) set({ presentation: false }); };
    document.addEventListener('fullscreenchange', onFs);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', onFs); };
  }, [set]);

  return (
    <div className="app-bg flex h-full w-full text-ink">
      <AnimatePresence initial={false}>{!presentation && <Sidebar />}</AnimatePresence>
      <div className="relative flex min-w-0 flex-1 flex-col">
        {!presentation && <TopBar />}
        <main className="relative min-h-0 flex-1 overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.div key={route} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="absolute inset-0">
              <Suspense fallback={<div className="grid h-full place-items-center text-muted">Loading studio…</div>}>
                {route === 'overview' && <Overview />}
                {route === 'home' && <HomeView />}
                {route === 'designer' && <HomeView design />}
                {route === 'society' && <SocietyView />}
                {route === 'automation' && <Automation />}
                {route === 'devices' && <DeviceLibrary />}
                {route === 'monitor' && <Monitor />}
                {route === 'analytics' && <Analytics />}
                {route === 'scenarios' && <Scenarios />}
                {route === 'settings' && <Settings />}
              </Suspense>
            </motion.div>
          </AnimatePresence>
          <Inspector />
        </main>
        {presentation && <PresentationBar />}
      </div>
      <Toasts />
      <ScenarioHud />
    </div>
  );
}

export function togglePresentation(force?: boolean) {
  const st = useStore.getState();
  const next = force ?? !st.presentation;
  st.set({ presentation: next });
  try {
    if (next && !document.fullscreenElement) document.documentElement.requestFullscreen?.();
    if (!next && document.fullscreenElement) document.exitFullscreen?.();
  } catch { /* ignore */ }
}

function Sidebar() {
  const route = useStore((s) => s.route);
  const go = useStore((s) => s.go);
  const engine = useEngine();
  const projects = useStore((s) => s.projects);
  const current = useStore((s) => s.currentProject);
  const [collapsed, setCollapsed] = useState(false);
  const alerts = engine.alerts.filter((a) => !a.ack).length;
  return (
    <motion.nav initial={{ width: 0, opacity: 0 }} animate={{ width: collapsed ? 68 : 236, opacity: 1 }} exit={{ width: 0, opacity: 0 }} className="relative z-20 flex shrink-0 flex-col border-r border-line bg-bg2/60 backdrop-blur-xl">
      <div className="flex h-14 items-center gap-2.5 px-4">
        <button onClick={() => setCollapsed(!collapsed)} className="relative grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent/30 to-accent2/30 ring-1 ring-accent/40">
          <svg viewBox="0 0 32 32" className="h-5 w-5"><path d="M7 17l9-8 9 8v8H7z" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinejoin="round" /><circle cx="16" cy="19" r="2.6" fill="var(--accent)" /><circle cx="16" cy="19" r="6" fill="none" stroke="var(--accent)" strokeOpacity=".35" strokeWidth="1.2" /></svg>
        </button>
        {!collapsed && <div className="leading-tight"><div className="text-[14px] font-semibold tracking-tight">TwinSpace</div><div className="text-[10.5px] text-muted">Automation digital twin</div></div>}
      </div>
      <div className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-2">
        {NAV.map((n) => (
          <button key={n.id} onClick={() => go(n.id)} title={collapsed ? n.label : undefined} className={cx('group relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors', route === n.id ? 'text-ink' : 'text-muted hover:bg-ink/[0.04] hover:text-ink')}>
            {route === n.id && <motion.span layoutId="navsel" className="absolute inset-0 rounded-xl bg-ink/[0.07] ring-1 ring-line" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
            {route === n.id && <motion.span layoutId="navbar" className="absolute top-2 bottom-2 -left-2.5 w-[3px] rounded-r bg-accent" />}
            <Icon name={n.icon} size={18} className={cx('relative shrink-0', route === n.id && 'text-accent')} />
            {!collapsed && (
              <span className="relative min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{n.label}</span>
                <span className="block truncate text-[10.5px] text-faint group-hover:text-muted">{n.hint}</span>
              </span>
            )}
            {!collapsed && n.id === 'monitor' && alerts > 0 && <span className="relative rounded-full bg-bad px-1.5 text-[10px] font-semibold text-white">{alerts}</span>}
          </button>
        ))}
      </div>
      {!collapsed && (
        <div className="m-2.5 rounded-xl border border-line bg-ink/[0.02] p-2.5">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-faint">Project</div>
          <select value={current} onChange={(e) => useStore.getState().switchProject(e.target.value)} className="w-full truncate bg-transparent text-[12.5px] font-medium text-ink outline-none">
            {projects.map((p) => <option key={p.id} value={p.id} className="bg-panel-solid">{p.name}</option>)}
          </select>
          <SaveState />
        </div>
      )}
    </motion.nav>
  );
}

function SaveState() {
  const s = useStore((st) => st.saveState);
  return <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-muted"><Dot tone={s === 'saved' ? 'ok' : 'warn'} />{s === 'saved' ? 'All changes saved locally' : 'Auto-saving…'}</div>;
}

export function SimControls({ compact }: { compact?: boolean }) {
  const engine = useEngine();
  const st = useStore.getState();
  const runner = useStore((s) => s.runner);
  const [menu, setMenu] = useState<null | 'event' | 'scenario'>(null);
  const day = Math.floor(engine.world.clock / 1440);
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex items-center gap-0.5 rounded-xl border border-line bg-ink/[0.03] p-0.5">
        <Button size="sm" icon={engine.running ? 'pause' : 'play'} onClick={() => st.toggleRun()} title="Start / pause (Space)" className={cx('!px-2', !engine.running && '!text-accent')} />
        <Button size="sm" icon="rotate-ccw" onClick={() => st.resetSim()} title="Reset simulation" className="!px-2" />
        <div className="mx-0.5 h-4 w-px bg-line2" />
        {[1, 2, 5, 10].map((s) => (
          <button key={s} onClick={() => st.setSpeed(s)} className={cx('h-7 rounded-lg px-2 text-[11.5px] font-semibold tnum transition', engine.speed === s ? 'bg-accent/15 text-accent' : 'text-muted hover:text-ink')}>{s}×</button>
        ))}
      </div>
      <div className="flex h-8 items-center gap-2 rounded-xl border border-line bg-ink/[0.03] px-2.5">
        <Icon name={(engine.world.clock % 1440) / 60 > 6 && (engine.world.clock % 1440) / 60 < 18.5 ? 'sun' : 'moon'} size={14} className="text-warn" />
        <span className="tnum text-[13px] font-semibold">{fmtClock(engine.world.clock)}</span>
        {!compact && <span className="text-[11px] text-muted">Day {day + 1}</span>}
        {engine.running ? <span className="h-1.5 w-1.5 rounded-full bg-ok pulse-soft" /> : <Badge tone="warn">paused</Badge>}
      </div>
      <div className="relative">
        <Button size="sm" variant="soft" icon="dices" onClick={() => setMenu(menu === 'event' ? null : 'event')}>{!compact && 'Event'}</Button>
        <AnimatePresence>{menu === 'event' && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="glass absolute right-0 z-50 mt-2 w-60 rounded-xl p-1.5" onMouseLeave={() => setMenu(null)}>
            <button onClick={() => { const k = engine.randomEvent(); engine.toast('info', 'Random event', EVENT_KINDS[k]); setMenu(null); st.bump(); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-accent hover:bg-accent/10"><Icon name="shuffle" size={14} />Surprise me (random)</button>
            <div className="my-1 h-px bg-line" />
            {Object.entries(EVENT_KINDS).map(([k, l]) => (
              <button key={k} onClick={() => { engine.triggerEvent(k); setMenu(null); st.bump(); }} className="block w-full rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-muted hover:bg-ink/5 hover:text-ink">{l}</button>
            ))}
            <div className="my-1 h-px bg-line" />
            <button onClick={() => { engine.clearIncidents(); setMenu(null); st.bump(); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-ok hover:bg-ok/10"><Icon name="sparkles" size={13} />Clear all incidents</button>
          </motion.div>
        )}</AnimatePresence>
      </div>
      <div className="relative">
        <Button size="sm" variant={runner.id ? 'solid' : 'soft'} icon="clapperboard" onClick={() => setMenu(menu === 'scenario' ? null : 'scenario')}>{!compact && (runner.id ? 'Running' : 'Scenario')}</Button>
        <AnimatePresence>{menu === 'scenario' && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="glass absolute right-0 z-50 mt-2 max-h-[70vh] w-72 overflow-y-auto rounded-xl p-1.5" onMouseLeave={() => setMenu(null)}>
            {st.allScenarios().map((sc) => (
              <button key={sc.id} onClick={() => { st.startScenario(sc); setMenu(null); if (!st.presentation) st.go(sc.zone === 'home' ? 'home' : 'society'); }} className={cx('flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] hover:bg-ink/5', runner.id === sc.id ? 'text-accent' : 'text-muted hover:text-ink')}>
                <Icon name={sc.icon} size={14} className="shrink-0" /><span className="truncate">{sc.title}</span>
                <Badge className="ml-auto" tone={sc.zone === 'home' ? 'accent' : 'water'}>{sc.zone}</Badge>
              </button>
            ))}
          </motion.div>
        )}</AnimatePresence>
      </div>
    </div>
  );
}

function TopBar() {
  const engine = useEngine();
  const route = useStore((s) => s.route);
  const theme = useStore((s) => s.theme);
  const st = useStore.getState();
  const devs = Object.values(engine.world.devices);
  const online = devs.filter((d) => d.online).length;
  const alerts = engine.alerts.filter((a) => !a.ack);
  const recent = engine.bus.messages.filter((m) => Date.now() - m.ts < 5000).length / 5;
  const nav = NAV.find((n) => n.id === route)!;
  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-bg2/40 px-4 backdrop-blur-xl">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold tracking-tight">{nav.label}</div>
      </div>
      <SimControls />
      <div className="hidden items-center gap-3 rounded-xl border border-line bg-ink/[0.03] px-3 py-1.5 text-[11.5px] xl:flex">
        <span className="flex items-center gap-1.5" title="Devices online"><Dot tone={online === devs.length ? 'ok' : 'warn'} pulse />{online}/{devs.length}</span>
        <span className="flex items-center gap-1 text-muted" title="MQTT messages per second"><Icon name="arrow-left-right" size={12} />{recent.toFixed(1)}/s</span>
        <button onClick={() => st.go('monitor')} className={cx('flex items-center gap-1', alerts.length ? 'text-bad' : 'text-muted')} title="Active alerts"><Icon name="bell" size={12} className={alerts.length ? 'blink' : ''} />{alerts.length}</button>
      </div>
      <Button size="sm" icon={theme === 'dark' ? 'sun' : 'moon'} onClick={() => st.setTheme(theme === 'dark' ? 'light' : 'dark')} title="Toggle theme" className="!px-2" />
      <Button size="sm" variant="outline" icon="presentation" onClick={() => togglePresentation()} title="Presentation mode (P)">Present</Button>
    </header>
  );
}

function PresentationBar() {
  const route = useStore((s) => s.route);
  const go = useStore((s) => s.go);
  return (
    <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="glass absolute bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-2xl p-1.5 pl-3">
      {(['home', 'society', 'automation', 'monitor', 'analytics'] as Route[]).map((r) => (
        <Button key={r} size="sm" active={route === r} onClick={() => go(r)} icon={NAV.find((n) => n.id === r)!.icon}>{NAV.find((n) => n.id === r)!.label}</Button>
      ))}
      <div className="h-5 w-px bg-line2" />
      <SimControls compact />
      <Button size="sm" icon="minimize-2" onClick={() => togglePresentation(false)} title="Exit (Esc)" />
    </motion.div>
  );
}

function Toasts() {
  const engine = useEngine();
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const now = Date.now();
  const list = engine.toasts.filter((t) => now - t.ts < 6000 && !hidden.has(t.id)).slice(-4);
  const tone = { info: 'var(--accent)', success: 'var(--ok)', warning: 'var(--warn)', critical: 'var(--bad)' };
  const icon = { info: 'info', success: 'circle-check', warning: 'triangle-alert', critical: 'siren' };
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[340px] flex-col gap-2">
      <AnimatePresence>
        {list.map((t) => (
          <motion.div key={t.id} layout initial={{ opacity: 0, x: 40, scale: 0.96 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }} transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            className="glass pointer-events-auto relative flex gap-3 overflow-hidden rounded-xl p-3 pr-8" onClick={() => setHidden(new Set([...hidden, t.id]))}>
            <span className="absolute top-0 bottom-0 left-0 w-1" style={{ background: tone[t.level] }} />
            <Icon name={icon[t.level]} size={18} style={{ color: tone[t.level] }} className={cx('mt-0.5 shrink-0', t.level === 'critical' && 'blink')} />
            <div className="min-w-0">
              <div className="text-[13px] font-semibold">{t.title}</div>
              {t.detail && <div className="mt-0.5 text-[12px] leading-snug text-muted">{t.detail}</div>}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function ScenarioHud() {
  const engine = useEngine();
  const runner = useStore((s) => s.runner);
  const route = useStore((s) => s.route);
  const st = useStore.getState();
  if (!runner.id || route === 'scenarios') return null;
  const done = runner.checks.filter((c) => c.doneAt).length;
  const finished = runner.checks.length > 0 && done === runner.checks.length;
  return (
    <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="glass fixed top-[68px] left-1/2 z-50 w-[min(560px,90vw)] -translate-x-1/2 rounded-2xl p-3">
      <div className="flex items-center gap-2">
        <div className={cx('grid h-7 w-7 place-items-center rounded-lg', finished ? 'bg-ok/15 text-ok' : 'bg-accent/15 text-accent')}><Icon name={finished ? 'check' : 'clapperboard'} size={15} /></div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold">{runner.title}</div>
          <div className="text-[11px] text-muted">{runner.next < runner.steps.length ? `Step ${runner.next + 1}/${runner.steps.length}: ${runner.steps[runner.next].label || '…'}` : finished ? 'All expected behaviours verified ✓' : `Watching expected behaviour… (${done}/${runner.checks.length})`}</div>
        </div>
        <Button size="sm" icon="rotate-ccw" onClick={() => { st.startScenario(st.allScenarios().find((s) => s.id === runner.id)!); }} title="Replay" />
        <Button size="sm" icon="undo-2" onClick={() => st.stopScenario(true)}>Reset</Button>
        <Button size="sm" icon="x" onClick={() => st.stopScenario(false)} title="Close (keep state)" />
      </div>
      {runner.checks.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {runner.checks.map((c) => (
            <span key={c.label} className={cx('flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] transition-colors', c.doneAt ? 'bg-ok/15 text-ok' : 'bg-ink/[0.05] text-muted')}>
              <Icon name={c.doneAt ? 'circle-check' : 'loader'} size={11} className={c.doneAt ? '' : 'spin'} style={c.doneAt ? undefined : { animationDuration: '1.4s' }} />{c.label}
            </span>
          ))}
        </div>
      )}
      <span className="hidden">{engine.version}</span>
    </motion.div>
  );
}
