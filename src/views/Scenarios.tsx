import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useEngine, useStore } from '../store/store';
import { Badge, Button, Icon, Input, Select, Tabs, cx, Empty } from '../components/ui';
import { STEP_ACTIONS, EVENT_KINDS, type ScenarioDef } from '../core/engine/scenarios';
import { commandsFor } from '../core/engine/blocks';
import { getDef } from '../core/devices/definitions';
import { fmtClock } from '../core/engine/engine';
import type { CustomScenario, ScenarioStep } from '../core/types';

export function Scenarios() {
  useEngine();
  const st = useStore.getState();
  const runner = useStore((s) => s.runner);
  const all = st.allScenarios();
  const [selId, setSelId] = useState<string>(runner.id ?? all[0].id);
  const [editing, setEditing] = useState<CustomScenario | null>(null);
  const [filter, setFilter] = useState<'all' | 'home' | 'society'>('all');
  useEffect(() => { if (runner.id) { setSelId(runner.id); setEditing(null); } }, [runner.id]);
  const sel = all.find((s) => s.id === selId) ?? all[0];
  return (
    <div className="flex h-full">
      <div className="flex w-[380px] shrink-0 flex-col border-r border-line">
        <div className="flex items-center justify-between gap-2 p-4 pb-2">
          <Tabs size="sm" value={filter} onChange={setFilter} items={[{ id: 'all', label: 'All' }, { id: 'home', label: 'Home' }, { id: 'society', label: 'Society' }]} />
          <Button size="sm" variant="soft" icon="plus" onClick={() => setEditing({ id: `cs_${Date.now().toString(36)}`, name: 'My scenario', description: 'Describe the story you want to demonstrate.', zone: 'home', steps: [{ at: 0, action: 'setTime', args: { hour: 20 }, label: 'Evening' }, { at: 2, action: 'movePerson', args: { person: 'p1', room: 'living' }, label: 'Aarav walks in' }] })}>Custom</Button>
        </div>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-4 pt-2">
          {all.filter((s) => filter === 'all' || s.zone === filter).map((s, i) => (
            <motion.button key={s.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.02 }} onClick={() => { setSelId(s.id); setEditing(null); }}
              className={cx('flex w-full items-center gap-3 rounded-xl border p-3 text-left transition', s.id === sel.id && !editing ? 'border-accent/50 bg-accent/[0.06]' : 'border-line hover:border-line2')}>
              <div className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-lg', s.zone === 'home' ? 'bg-accent/12 text-accent' : 'bg-water/12 text-water')}><Icon name={s.icon} size={17} /></div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-semibold">{s.title}</div>
                <div className="truncate text-[11px] text-muted">{s.trigger}</div>
              </div>
              {runner.id === s.id && <span className="h-2 w-2 rounded-full bg-ok pulse-soft" />}
            </motion.button>
          ))}
        </div>
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <AnimatePresence mode="wait">
          {editing ? <Builder key="b" sc={editing} onClose={() => setEditing(null)} onSaved={(id) => { setEditing(null); setSelId(id); }} /> : <Detail key={sel.id} sc={sel} onEdit={(c) => setEditing(structuredClone(c))} />}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Detail({ sc, onEdit }: { sc: ScenarioDef; onEdit: (c: CustomScenario) => void }) {
  const engine = useEngine();
  const st = useStore.getState();
  const runner = useStore((s) => s.runner);
  const active = runner.id === sc.id;
  const logs = active ? engine.logs.filter((l) => l.real >= runner.startReal && ['sensor', 'rule', 'action', 'alert', 'scenario', 'person', 'scene'].includes(l.kind)).slice(-60).reverse() : [];
  const custom = engine.customScenarios.find((c) => c.id === sc.id);
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mx-auto max-w-5xl space-y-5 p-6">
      <div className="flex items-start gap-4">
        <div className={cx('grid h-14 w-14 shrink-0 place-items-center rounded-2xl', sc.zone === 'home' ? 'bg-accent/12 text-accent' : 'bg-water/12 text-water')}><Icon name={sc.icon} size={26} /></div>
        <div className="flex-1">
          <div className="flex items-center gap-2"><h2 className="text-[22px] font-semibold tracking-tight">{sc.title}</h2><Badge tone={sc.zone === 'home' ? 'accent' : 'water'}>{sc.zone}</Badge>{custom && <Badge>custom</Badge>}</div>
          <p className="mt-1 max-w-3xl text-[13.5px] text-muted">{sc.description}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="solid" size="lg" icon={active ? 'rotate-ccw' : 'play'} onClick={() => st.startScenario(sc)}>{active ? 'Replay' : 'Run scenario'}</Button>
        <Button variant="outline" size="lg" icon="eye" onClick={() => { if (!active) st.startScenario(sc); st.go(sc.zone === 'home' ? 'home' : 'society'); }}>Run & watch on twin</Button>
        {active && <Button size="lg" icon="undo-2" onClick={() => st.stopScenario(true)}>Reset to before</Button>}
        {custom && <Button size="lg" icon="pencil" onClick={() => onEdit(custom)}>Edit</Button>}
        {custom && <Button size="lg" icon="trash-2" onClick={() => { engine.customScenarios = engine.customScenarios.filter((c) => c.id !== custom.id); st.bump(); }}>Delete</Button>}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <InfoCard icon="flag" title="Initial conditions" items={sc.initial.length ? sc.initial : ['Current twin state']} />
        <InfoCard icon="zap" title="Trigger event" items={[sc.trigger || '—']} />
        <InfoCard icon="target" title="Expected behaviour" items={sc.expected.length ? sc.expected : ['Observe the twin']} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass rounded-2xl p-4">
          <div className="mb-3 text-[13px] font-semibold">Script</div>
          <div className="relative space-y-2">
            <div className="absolute top-2 bottom-2 left-[11px] w-px bg-line2" />
            {sc.steps.filter((s) => s.label).map((s, i) => {
              const idx = sc.steps.indexOf(s);
              const done = active && runner.next > idx;
              return (
                <div key={i} className="relative flex items-start gap-3">
                  <span className={cx('relative z-10 grid h-[23px] w-[23px] shrink-0 place-items-center rounded-full text-[10px] font-bold ring-4 ring-[var(--panel-solid)] transition', done ? 'bg-ok text-[#04120c]' : 'bg-ink/10 text-muted')}>{done ? '✓' : i + 1}</span>
                  <div className="pt-0.5"><div className="text-[12.5px]">{s.label}</div><div className="text-[10.5px] text-faint">t + {s.at}s · {s.action}</div></div>
                </div>
              );
            })}
          </div>
          {sc.checks.length > 0 && (
            <>
              <div className="mt-5 mb-2 text-[13px] font-semibold">Verification</div>
              <div className="space-y-1.5">
                {sc.checks.map((c, i) => {
                  const rc = active ? runner.checks[i] : undefined;
                  return (
                    <div key={c.label} className={cx('flex items-center gap-2 rounded-xl px-3 py-2 text-[12.5px] transition', rc?.doneAt ? 'bg-ok/12 text-ok' : 'bg-ink/[0.03] text-muted')}>
                      <Icon name={rc?.doneAt ? 'circle-check' : active ? 'loader' : 'circle'} size={15} className={!rc?.doneAt && active ? 'spin' : ''} style={!rc?.doneAt && active ? { animationDuration: '1.5s' } : undefined} />
                      <span className="flex-1">{c.label}</span>
                      {rc?.doneAt && <span className="tnum text-[11px]">+{((rc.doneAt - runner.startReal) / 1000).toFixed(1)}s</span>}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
        <div className="glass flex flex-col rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between"><div className="text-[13px] font-semibold">Live event timeline</div>{active && <Badge tone="ok" dot>recording</Badge>}</div>
          <div className="max-h-[420px] min-h-[200px] flex-1 space-y-1 overflow-y-auto text-[11px]">
            {logs.length ? logs.map((l) => (
              <motion.div key={l.id} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} className="flex gap-2 font-mono">
                <span className="text-faint">+{((l.real - runner.startReal) / 1000).toFixed(1)}s</span>
                <span className="text-muted">{fmtClock(l.t)}</span>
                <span className={l.kind === 'alert' ? 'text-bad' : l.kind === 'action' ? 'text-ok' : l.kind === 'rule' ? 'text-warn' : l.kind === 'sensor' ? 'text-accent' : 'text-ink/80'}>{l.message}</span>
              </motion.div>
            )) : <Empty icon="clapperboard" title="Not running" sub="Press Run to start. Events from sensors, rules and actuators stream here in order." />}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function InfoCard({ icon, title, items }: { icon: string; title: string; items: string[] }) {
  return (
    <div className="glass rounded-2xl p-4">
      <div className="mb-2 flex items-center gap-2 text-[12px] font-semibold tracking-wider text-muted uppercase"><Icon name={icon} size={14} className="text-accent" />{title}</div>
      <ul className="space-y-1">{items.map((i) => <li key={i} className="flex gap-2 text-[12.5px]"><span className="text-faint">•</span>{i}</li>)}</ul>
    </div>
  );
}

function Builder({ sc, onClose, onSaved }: { sc: CustomScenario; onClose: () => void; onSaved: (id: string) => void }) {
  const engine = useEngine();
  const st = useStore.getState();
  const [, force] = useState(0);
  const up = () => force((x) => x + 1);
  const devices = Object.values(engine.world.devices);
  const fieldInput = (step: ScenarioStep, f: (typeof STEP_ACTIONS)[number]['fields'][number]) => {
    const v = step.args[f.key] ?? '';
    const set = (x: any) => { step.args[f.key] = x; up(); };
    switch (f.type) {
      case 'person': return <Select value={v} onChange={set} options={[{ value: '', label: '—' }, ...engine.world.home.people.map((p) => ({ value: p.id, label: p.name }))]} />;
      case 'room': return <Select value={v} onChange={set} options={[{ value: '', label: '—' }, { value: 'outside', label: 'Outside' }, ...engine.world.home.rooms.map((r) => ({ value: r.id, label: r.name }))]} />;
      case 'tank': return <Select value={v} onChange={set} options={[{ value: '', label: '—' }, { value: 'home', label: 'Home tank' }, ...Object.values(engine.world.society.tanks).map((t) => ({ value: t.id, label: t.name }))]} />;
      case 'event': return <Select value={v} onChange={set} options={[{ value: '', label: '—' }, ...Object.entries(EVENT_KINDS).map(([k, l]) => ({ value: k, label: l }))]} />;
      case 'apartment': return <Select value={v} onChange={set} options={[{ value: '', label: 'random' }, ...engine.world.society.apartments.map((a) => ({ value: a.id, label: a.id }))]} />;
      case 'device': return <Select value={v} onChange={set} className="max-w-[220px]" options={[{ value: '', label: '—' }, ...devices.filter((d) => step.action === 'command' ? getDef(d.type).category === 'actuator' : step.action.includes('Sensor') ? getDef(d.type).category === 'sensor' : true).map((d) => ({ value: d.id, label: d.name }))]} />;
      case 'command': { const d = engine.world.devices[step.args.device]; return <Select value={v} onChange={set} options={[{ value: '', label: '—' }, ...commandsFor(d ? getDef(d.type).capabilities ?? [] : []).map((c) => ({ value: c.cmd, label: c.label }))]} />; }
      case 'number': return <Input type="number" value={v} onChange={(e) => set(Number(e.target.value))} className="w-24" />;
      default: return <Input value={v} onChange={(e) => set(e.target.value)} className="w-40" />;
    }
  };
  const save = () => {
    const i = engine.customScenarios.findIndex((c) => c.id === sc.id);
    if (i >= 0) engine.customScenarios[i] = sc; else engine.customScenarios.push(sc);
    engine.toast('success', 'Scenario saved', sc.name);
    st.bump();
    onSaved(sc.id);
  };
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mx-auto max-w-4xl space-y-4 p-6">
      <div className="flex items-center justify-between"><h2 className="text-[20px] font-semibold">Scenario builder</h2><div className="flex gap-2"><Button onClick={onClose}>Cancel</Button><Button variant="solid" icon="save" onClick={save}>Save scenario</Button></div></div>
      <div className="glass grid grid-cols-[1fr_160px] gap-3 rounded-2xl p-4">
        <label className="space-y-1"><span className="text-[12px] text-muted">Name</span><Input value={sc.name} onChange={(e) => { sc.name = e.target.value; up(); }} className="w-full" /></label>
        <label className="space-y-1"><span className="text-[12px] text-muted">Zone</span><Select value={sc.zone} onChange={(v) => { sc.zone = v as any; up(); }} options={[{ value: 'home', label: 'Home' }, { value: 'society', label: 'Society' }]} className="w-full" /></label>
        <label className="col-span-2 space-y-1"><span className="text-[12px] text-muted">Description</span><Input value={sc.description} onChange={(e) => { sc.description = e.target.value; up(); }} className="w-full" /></label>
      </div>
      <div className="glass space-y-2 rounded-2xl p-4">
        <div className="mb-1 text-[13px] font-semibold">Steps</div>
        {sc.steps.map((step, i) => {
          const spec = STEP_ACTIONS.find((a) => a.action === step.action) ?? STEP_ACTIONS[0];
          return (
            <div key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-ink/[0.02] p-2.5">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-accent/15 text-[11px] font-bold text-accent">{i + 1}</span>
              <span className="text-[11px] text-muted">at</span>
              <Input type="number" step={0.5} value={step.at} onChange={(e) => { step.at = Number(e.target.value); up(); }} className="w-16" />
              <span className="text-[11px] text-muted">s</span>
              <Select value={step.action} onChange={(v) => { step.action = v; step.args = {}; up(); }} options={STEP_ACTIONS.map((a) => ({ value: a.action, label: a.label }))} />
              {spec.fields.map((f) => <span key={f.key} className="flex items-center gap-1"><span className="text-[11px] text-muted">{f.label}</span>{fieldInput(step, f)}</span>)}
              <Input placeholder="Narration label" value={step.label} onChange={(e) => { step.label = e.target.value; up(); }} className="min-w-[140px] flex-1" />
              <Button size="sm" icon="x" onClick={() => { sc.steps.splice(i, 1); up(); }} />
            </div>
          );
        })}
        <Button variant="soft" icon="plus" onClick={() => { sc.steps.push({ at: (sc.steps[sc.steps.length - 1]?.at ?? 0) + 2, action: 'command', args: {}, label: '' }); up(); }}>Add step</Button>
      </div>
    </motion.div>
  );
}
