import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useEngine, useStore } from '../store/store';
import { HomePlan } from '../visuals/HomePlan';
import { Badge, Button, Icon, Tabs, Toggle, cx, fmt, Slider } from '../components/ui';
import { getDef, allDefs, SENSOR_GROUPS, ACTUATOR_GROUPS } from '../core/devices/definitions';
import { SCENES } from '../core/engine/scenes';
import { primaryText, costOf } from '../components/DeviceControls';
import type { DeviceInstance } from '../core/types';

export function HomeView({ design }: { design?: boolean }) {
  const engine = useEngine();
  const homeView = useStore((s) => s.homeView);
  const showLinks = useStore((s) => s.showLinks);
  const showReadings = useStore((s) => s.showReadings);
  const selectedPerson = useStore((s) => s.selectedPerson);
  const st = useStore.getState();
  const [focusRoom, setFocusRoom] = useState<string | null>(null);
  const person = engine.world.home.people.find((p) => p.id === selectedPerson);
  return (
    <div className="flex h-full">
      <div className="relative min-w-0 flex-1 overflow-hidden">
        <div className="absolute inset-0 grid place-items-center p-4" style={{ perspective: 2000 }}>
          <motion.div className="h-full w-full" animate={homeView === '3d' ? { rotateX: 42, rotateZ: -24, scale: 0.86, y: -10 } : { rotateX: 0, rotateZ: 0, scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 70, damping: 18 }} style={{ transformStyle: 'preserve-3d' }}>
            <HomePlan design={design} focusRoom={focusRoom} onRoom={setFocusRoom} />
          </motion.div>
        </div>
        {/* toolbar */}
        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
          <Tabs size="sm" value={homeView} onChange={(v) => st.set({ homeView: v })} items={[{ id: '2d', label: 'Plan', icon: 'square' }, { id: '3d', label: 'Perspective', icon: 'box' }]} />
          <div className="glass flex items-center gap-1 rounded-xl p-0.5">
            <Button size="sm" active={showLinks} icon="radio" onClick={() => st.set({ showLinks: !showLinks })}>Data links</Button>
            <Button size="sm" active={showReadings} icon="tag" onClick={() => st.set({ showReadings: !showReadings })}>Readings</Button>
          </div>
          {design && <Badge tone="accent" className="!py-1"><Icon name="pencil-ruler" size={12} />Design mode — drag devices from the palette onto a room, drag markers to move</Badge>}
        </div>
        <PeopleDock />
        <AnimatePresence>
          {person && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="glass absolute bottom-24 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full py-1.5 pr-1.5 pl-4 text-[13px]">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: person.color }} />
              <span><b>{person.name}</b> selected — click any room to walk there</span>
              <Button size="sm" variant="soft" icon="log-out" onClick={() => { engine.sendPerson(person.id, 'outside'); st.bump(); }}>Leave home</Button>
              <Button size="sm" icon="x" onClick={() => st.selectPerson(null)} />
            </motion.div>
          )}
        </AnimatePresence>
        <EventChainCard />
      </div>
      <aside className="flex w-[372px] shrink-0 flex-col border-l border-line bg-bg2/40 backdrop-blur-xl">
        {design ? <DesignPalette /> : <HomeDashboard focusRoom={focusRoom} setFocusRoom={setFocusRoom} />}
      </aside>
    </div>
  );
}

function PeopleDock() {
  const engine = useEngine();
  const st = useStore.getState();
  const sel = useStore((s) => s.selectedPerson);
  return (
    <div className="glass absolute bottom-3 left-3 flex items-center gap-1 rounded-2xl p-1.5">
      <span className="px-2 text-[11px] font-medium text-muted">Occupants</span>
      {engine.world.home.people.map((p) => (
        <div role="button" key={p.id} onClick={() => st.selectPerson(sel === p.id ? null : p.id)} className={cx('flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-left transition', sel === p.id ? 'bg-ink/10' : 'hover:bg-ink/5')}>
          <svg width="18" height="22" viewBox="-10 -28 20 50"><g stroke={p.color} strokeWidth="3.5" strokeLinecap="round" fill="none"><circle cx="0" cy="-19" r="6" /><line x1="0" y1="-12" x2="0" y2="6" /><line x1="0" y1="-5" x2="-8" y2="3" /><line x1="0" y1="-5" x2="8" y2="3" /><line x1="0" y1="6" x2="-6" y2="20" /><line x1="0" y1="6" x2="6" y2="20" /></g></svg>
          <div className="leading-tight">
            <div className="text-[12px] font-semibold">{p.name}</div>
            <div className="text-[10.5px] text-muted">{p.moving ? 'walking…' : p.room ? engine.world.home.rooms.find((r) => r.id === p.room)?.name : 'outside'}</div>
          </div>
          <span title="Follow daily routine" onClick={(e) => e.stopPropagation()}><Toggle size="sm" on={p.routine} onChange={(v) => { p.routine = v; p.dwellUntil = engine.world.clock; st.bump(); }} /></span>
        </div>
      ))}
    </div>
  );
}

function EventChainCard() {
  const engine = useEngine();
  const chain = [...engine.chains].reverse().find((c) => Date.now() - c.ts < 9000 && (!c.triggerDevice || engine.world.devices[c.triggerDevice]?.zone === 'home') && !c.rule.startsWith('Society') && c.rule !== 'controller');
  const steps = chain ? [
    { icon: 'radar', label: 'Sensor detected', text: chain.trigger, color: 'var(--accent)' },
    { icon: 'radio-tower', label: 'Published', text: chain.topic ?? 'state change', color: '#818cf8', mono: true },
    { icon: 'workflow', label: 'Rule evaluated → TRUE', text: chain.rule, color: '#f59e0b' },
    { icon: 'zap', label: 'Action executed', text: chain.actions.map((a) => `${a.device}: ${a.command}${a.value !== undefined ? ` ${a.value}` : ''}`).join(' · '), color: '#34d399' },
    { icon: 'monitor-smartphone', label: 'Actuator + dashboard updated', text: 'Physical state & UI in sync', color: '#34d399' },
  ] : [];
  return (
    <AnimatePresence>
      {chain && (
        <motion.div key={chain.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 14 }} className="glass absolute right-3 bottom-3 rounded-2xl px-3 py-2.5">
          <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-muted uppercase"><Icon name="git-commit-horizontal" size={12} className="text-accent" />Event sequence</div>
          <div className="flex items-start">
            {steps.filter((_, i) => i !== 4).map((s, i, arr) => (
              <div key={i} className="flex items-start">
                <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.25 }} className="flex w-[92px] flex-col items-start gap-1">
                  <motion.div initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ delay: i * 0.25, type: 'spring' }} className="grid h-[26px] w-[26px] place-items-center rounded-full" style={{ background: `color-mix(in oklab, ${s.color} 22%, var(--panel-solid))`, color: s.color }}>
                    <Icon name={s.icon} size={13} />
                  </motion.div>
                  <div className="text-[10.5px] leading-tight font-semibold" style={{ color: s.color }}>{s.label}</div>
                  <div className={cx('w-full truncate text-[10.5px] text-ink/80', s.mono && 'font-mono text-[9.5px]')} title={s.text}>{s.text}</div>
                </motion.div>
                {i < arr.length - 1 && (
                  <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: i * 0.25 + 0.15, duration: 0.25 }} style={{ originX: 0 }} className="mx-1 mt-[12px] h-px w-2.5 bg-gradient-to-r from-line2 to-accent" />
                )}
              </div>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function HomeDashboard({ focusRoom, setFocusRoom }: { focusRoom: string | null; setFocusRoom: (r: string | null) => void }) {
  const engine = useEngine();
  const W = engine.world;
  const [tab, setTab] = useState<'control' | 'scenes' | 'energy'>('control');
  const st = useStore.getState();
  const rooms = W.home.rooms.filter((r) => r.id !== 'balcony');
  const avgT = rooms.reduce((s, r) => s + r.env.temp, 0) / rooms.length;
  const avgH = rooms.reduce((s, r) => s + r.env.humidity, 0) / rooms.length;
  const home = W.home.people.filter((p) => p.room).length;
  const lightsOn = Object.values(W.devices).filter((d) => d.zone === 'home' && ['light', 'dimmer', 'rgb_light'].includes(d.type) && d.state.on).length;
  const lock = W.devices['entrance.lock'];
  return (
    <>
      <div className="border-b border-line p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold tracking-wider text-muted uppercase">Homeowner dashboard</div>
            <div className="text-[15px] font-semibold">Villa · Sector 21</div>
          </div>
          <button onClick={() => { W.home.security = W.home.security === 'disarmed' ? 'armed_away' : 'disarmed'; engine.log('system', `Security ${W.home.security === 'disarmed' ? 'disarmed' : 'armed'}`, 'Homeowner', 'info', { zone: 'home' }); st.bump(); }}
            className={cx('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition', W.home.security === 'disarmed' ? 'bg-ink/[0.06] text-muted' : 'bg-ok/15 text-ok')}>
            <Icon name={W.home.security === 'disarmed' ? 'shield-off' : 'shield-check'} size={14} />{W.home.security === 'disarmed' ? 'Disarmed' : W.home.security === 'armed_home' ? 'Armed (home)' : 'Armed (away)'}
          </button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {[
            { i: 'thermometer', v: `${avgT.toFixed(1)}°`, l: 'Indoor', c: 'var(--heat)' },
            { i: 'droplets', v: `${Math.round(avgH)}%`, l: 'Humidity', c: 'var(--water)' },
            { i: 'users', v: `${home}`, l: 'At home', c: 'var(--accent)' },
            { i: lock?.state.locked ? 'lock' : 'lock-open', v: lock?.state.locked ? 'Locked' : 'Open', l: 'Front door', c: lock?.state.locked ? 'var(--ok)' : 'var(--warn)' },
          ].map((k) => (
            <div key={k.l} className="rounded-xl bg-ink/[0.035] p-2 text-center">
              <Icon name={k.i} size={15} style={{ color: k.c }} className="mx-auto" />
              <div className="tnum mt-1 text-[14px] font-semibold">{k.v}</div>
              <div className="text-[10px] text-muted">{k.l}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="px-4 pt-3"><Tabs value={tab} onChange={setTab} className="w-full" items={[{ id: 'control', label: 'Controls', icon: 'sliders-horizontal' }, { id: 'scenes', label: 'Scenes', icon: 'sparkles' }, { id: 'energy', label: 'Usage', icon: 'zap' }]} /></div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 pt-3">
        {tab === 'scenes' && <ScenesGrid />}
        {tab === 'energy' && <UsagePanel />}
        {tab === 'control' && (
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button onClick={() => setFocusRoom(null)} className={cx('shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-medium', !focusRoom ? 'bg-accent/15 text-accent' : 'bg-ink/[0.05] text-muted')}>All rooms</button>
              {W.home.rooms.map((r) => (
                <button key={r.id} onClick={() => setFocusRoom(r.id)} className={cx('shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-medium', focusRoom === r.id ? 'bg-accent/15 text-accent' : 'bg-ink/[0.05] text-muted')}>{r.name.replace(' Room', '')}</button>
              ))}
            </div>
            <div className="text-[11px] text-muted">{lightsOn} lights on · {fmt(W.home.power / 1000, 2)} kW now</div>
            {W.home.rooms.filter((r) => !focusRoom || r.id === focusRoom).map((r) => <RoomControls key={r.id} roomId={r.id} />)}
          </div>
        )}
      </div>
    </>
  );
}

function RoomControls({ roomId }: { roomId: string }) {
  const engine = useEngine();
  const st = useStore.getState();
  const r = engine.world.home.rooms.find((x) => x.id === roomId)!;
  const devs = Object.values(engine.world.devices).filter((d) => d.zone === 'home' && d.location === roomId);
  const acts = devs.filter((d) => getDef(d.type).category === 'actuator');
  const sens = devs.filter((d) => getDef(d.type).category !== 'actuator');
  return (
    <div className="rounded-2xl border border-line bg-ink/[0.02]">
      <div className="flex items-center justify-between px-3 pt-2.5 pb-1.5">
        <div className="text-[13px] font-semibold">{r.name}</div>
        <div className="flex items-center gap-2 text-[11px] text-muted tnum">
          <span>{r.env.temp.toFixed(1)}°C</span><span>{Math.round(r.env.humidity)}%</span>
          {r.env.occupancy > 0 ? <Badge tone="accent" dot>occupied</Badge> : <Badge>vacant</Badge>}
        </div>
      </div>
      <div className="space-y-0.5 px-1.5 pb-1.5">
        {acts.map((d) => <ActuatorRow key={d.id} d={d} />)}
      </div>
      {sens.length > 0 && (
        <div className="flex flex-wrap gap-1 border-t border-line px-2.5 py-2">
          {sens.map((d) => { const p = primaryText(d); return (
            <button key={d.id} onClick={() => st.select(d.id)} className="flex items-center gap-1 rounded-lg bg-ink/[0.04] px-1.5 py-1 text-[10.5px] hover:bg-ink/10" title={d.name}>
              <Icon name={getDef(d.type).icon} size={11} className="text-muted" /><span className="tnum font-medium" style={{ color: p.tone }}>{p.text}</span><span className="text-muted">{p.unit}</span>
            </button>
          ); })}
        </div>
      )}
    </div>
  );
}

function ActuatorRow({ d }: { d: DeviceInstance }) {
  const engine = useEngine();
  const st = useStore.getState();
  const def = getDef(d.type);
  const s = d.state;
  const set = (k: string, v: any) => { engine.setProp(d.id, k, v); st.bump(); };
  const hasOn = def.capabilities?.some((c) => c.key === 'on');
  const slider = def.capabilities?.find((c) => ['brightness', 'speed', 'position', 'target', 'opening'].includes(c.key));
  const p = primaryText(d);
  const on = hasOn ? !!s.on : d.type === 'door_lock' ? !s.locked : (s.position ?? 0) > 0;
  return (
    <div className="group rounded-xl px-1.5 py-1.5 hover:bg-ink/[0.03]">
      <div className="flex items-center gap-2.5">
        <button onClick={() => st.select(d.id)} className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors', on ? 'bg-accent/15 text-accent' : 'bg-ink/[0.05] text-muted')} style={on && d.type.includes('light') ? { color: '#fbbf24', background: 'rgba(251,191,36,.14)' } : undefined}>
          <Icon name={def.icon} size={16} className={d.type === 'ceiling_fan' && s.on ? 'spin' : ''} style={d.type === 'ceiling_fan' && s.on ? { animationDuration: `${1.5 / (s.speed ?? 1)}s` } : undefined} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-medium">{d.name}</div>
          <div className="text-[11px] tnum" style={{ color: p.tone ?? 'var(--muted)' }}>{p.text}{d.power ? <span className="text-faint"> · {fmt(d.power, 0)} W</span> : null}</div>
        </div>
        {hasOn && <Toggle on={!!s.on} onChange={(v) => set('on', v)} />}
        {d.type === 'door_lock' && <Toggle on={!!s.locked} onChange={(v) => set('locked', v)} color="var(--ok)" />}
        {!hasOn && d.type !== 'door_lock' && 'position' in s && (
          <div className="flex gap-1"><Button size="sm" variant="soft" onClick={() => set('position', 0)} className="!px-2">Close</Button><Button size="sm" variant="soft" onClick={() => set('position', 100)} className="!px-2">Open</Button></div>
        )}
      </div>
      {slider && (s.on || !hasOn) && d.type !== 'pump' && (
        <div className="mt-1 flex items-center gap-2 pl-[42px]">
          <Slider value={Number(s[slider.key] ?? 0)} min={slider.min} max={slider.max} step={slider.step ?? 1} onChange={(v) => set(slider.key, v)} />
          <span className="tnum w-12 text-right text-[11px] text-muted">{s[slider.key]}{slider.unit ?? ''}</span>
        </div>
      )}
    </div>
  );
}

function ScenesGrid() {
  const engine = useEngine();
  const st = useStore.getState();
  const active = engine.world.home.activeScene;
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {SCENES.map((s) => (
        <motion.button key={s.id} whileTap={{ scale: 0.95 }} onClick={() => { engine.activateScene(s.id); st.bump(); }}
          className={cx('relative overflow-hidden rounded-2xl border p-3 text-left transition', active === s.id ? 'border-transparent' : 'border-line hover:border-line2')}
          style={active === s.id ? { background: `linear-gradient(135deg, color-mix(in oklab, ${s.color} 28%, transparent), color-mix(in oklab, ${s.color} 8%, transparent))`, boxShadow: `0 0 0 1px ${s.color}66, 0 10px 30px -12px ${s.color}` } : undefined}>
          {active === s.id && <motion.span layoutId="scene-glow" className="absolute -top-6 -right-6 h-20 w-20 rounded-full blur-2xl" style={{ background: s.color, opacity: 0.45 }} />}
          <div className="relative grid h-9 w-9 place-items-center rounded-xl" style={{ background: `color-mix(in oklab, ${s.color} 18%, transparent)`, color: s.color }}><Icon name={s.icon} size={18} /></div>
          <div className="relative mt-2 text-[13px] font-semibold">{s.name}</div>
          <div className="relative mt-0.5 text-[11px] leading-snug text-muted">{s.description}</div>
        </motion.button>
      ))}
    </div>
  );
}

function UsagePanel() {
  const engine = useEngine();
  const W = engine.world;
  const t = engine.tariffs;
  const em = W.devices['utility.energy'], sm = W.devices['utility.solar'], wm = W.devices['utility.water_meter'], gm = W.devices['kitchen.gas_meter'];
  const loads = Object.values(W.devices).filter((d) => d.zone === 'home' && (d.power ?? 0) > 3).sort((a, b) => (b.power ?? 0) - (a.power ?? 0)).slice(0, 7);
  const max = Math.max(1, ...loads.map((l) => l.power ?? 0));
  const tankPct = W.home.tank.volume / W.home.tank.capacity;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl bg-ink/[0.035] p-3">
          <div className="text-[11px] text-muted">Power now</div>
          <div className="tnum text-[22px] font-semibold">{fmt(W.home.power / 1000, 2)}<span className="ml-1 text-xs text-muted">kW</span></div>
          <div className="text-[11px] text-ok">☀ {fmt(W.home.solar / 1000, 2)} kW solar</div>
        </div>
        <div className="rounded-2xl bg-ink/[0.035] p-3">
          <div className="text-[11px] text-muted">Water now</div>
          <div className="tnum text-[22px] font-semibold">{fmt(W.home.waterFlow, 1)}<span className="ml-1 text-xs text-muted">L/min</span></div>
          <div className="text-[11px] text-water">Tank {Math.round(tankPct * 100)}%</div>
        </div>
      </div>
      <div className="rounded-2xl border border-line p-3">
        <div className="mb-2 text-[12px] font-semibold">Live load breakdown</div>
        {loads.map((d) => (
          <div key={d.id} className="mb-1.5">
            <div className="flex justify-between text-[11px]"><span className="truncate text-muted">{d.name}</span><span className="tnum">{fmt(d.power, 0)} W</span></div>
            <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-ink/[0.06]"><motion.div className="h-full rounded-full bg-gradient-to-r from-accent to-accent2" animate={{ width: `${((d.power ?? 0) / max) * 100}%` }} /></div>
          </div>
        ))}
      </div>
      <div className="space-y-1.5 rounded-2xl border border-line p-3 text-[12px]">
        <div className="mb-1 text-[12px] font-semibold">This month</div>
        {[[em, 'Electricity', 'zap'], [sm, 'Solar credit', 'sun'], [wm, 'Water', 'droplet'], [gm, 'Piped gas', 'flame']].map(([d, l, i]) => d && (
          <div key={l as string} className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-muted"><Icon name={i as string} size={13} />{l as string}</span>
            <span className="tnum">{fmt((d as DeviceInstance).state.month, (d as DeviceInstance).type === 'water_meter' ? 0 : 1)} {getDef((d as DeviceInstance).type).meter!.unit} · <b>{t.currency}{fmt(costOf(d as DeviceInstance, t), 0)}</b></span>
          </div>
        ))}
      </div>
    </div>
  );
}

function DesignPalette() {
  const [cat, setCat] = useState<'sensor' | 'actuator' | 'meter'>('sensor');
  const [q, setQ] = useState('');
  const defs = allDefs().filter((d) => d.category === cat && d.name.toLowerCase().includes(q.toLowerCase()));
  const groups = cat === 'sensor' ? SENSOR_GROUPS : cat === 'actuator' ? ACTUATOR_GROUPS : ['Meters'];
  return (
    <>
      <div className="space-y-3 border-b border-line p-4">
        <div>
          <div className="text-[11px] font-semibold tracking-wider text-muted uppercase">System designer</div>
          <div className="text-[15px] font-semibold">Device palette</div>
          <div className="mt-1 text-[12px] text-muted">Drag any device onto a room. It is registered, simulated, published over MQTT and available to automations instantly.</div>
        </div>
        <Tabs value={cat} onChange={setCat} className="w-full" items={[{ id: 'sensor', label: 'Sensors', icon: 'radar' }, { id: 'actuator', label: 'Actuators', icon: 'toggle-right' }, { id: 'meter', label: 'Meters', icon: 'gauge' }]} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search devices…" className="h-8 w-full rounded-lg border border-line2 bg-panel-solid px-2.5 text-[13px] outline-none focus:border-accent" />
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {groups.map((g) => {
          const list = defs.filter((d) => d.group === g || cat === 'meter');
          if (!list.length) return null;
          return (
            <div key={g}>
              <div className="mb-1.5 text-[11px] font-semibold text-muted">{g}</div>
              <div className="grid grid-cols-2 gap-1.5">
                {list.map((d) => (
                  <div key={d.type} draggable onDragStart={(e) => { e.dataTransfer.setData('text/device-type', d.type); e.dataTransfer.effectAllowed = 'copy'; }}
                    className="flex cursor-grab items-center gap-2 rounded-xl border border-line bg-ink/[0.02] p-2 transition hover:border-accent/50 hover:bg-accent/5 active:cursor-grabbing" title={d.description}>
                    <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent"><Icon name={d.icon} size={14} /></div>
                    <span className="text-[11.5px] leading-tight font-medium">{d.name}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

