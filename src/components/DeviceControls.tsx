import { getDef } from '../core/devices/definitions';
import type { DeviceInstance, Tariffs, Value } from '../core/types';
import { useStore } from '../store/store';
import { Badge, Icon, Slider, Toggle, Tabs, Sparkline, cx, fmt, Input } from './ui';

export function primaryText(d: DeviceInstance): { text: string; unit: string; tone?: string } {
  const def = getDef(d.type);
  if (!d.online) return { text: 'Offline', unit: '', tone: 'var(--faint)' };
  if (def.category === 'sensor') {
    if (def.valueType === 'boolean') return { text: d.value ? def.trueLabel ?? 'ON' : def.falseLabel ?? 'OFF', unit: '', tone: d.value ? (['smoke', 'water_leak', 'glass_break'].includes(d.type) ? 'var(--bad)' : 'var(--accent)') : undefined };
    return { text: fmt(Number(d.value ?? 0), def.decimals ?? 1), unit: def.unit ?? '' };
  }
  if (def.category === 'meter') return { text: fmt(Number(d.state.rate ?? 0), def.meter!.rateUnit === 'kW' ? 2 : 1), unit: def.meter!.rateUnit };
  const s = d.state;
  if (d.type === 'door_lock') return { text: s.open ? 'Open' : s.locked ? 'Locked' : 'Unlocked', unit: '', tone: s.open ? 'var(--warn)' : s.locked ? 'var(--ok)' : 'var(--warn)' };
  if ('position' in s) return { text: `${Math.round(s.position)}%`, unit: 'open' };
  if ('opening' in s) return { text: s.on ? `Open ${Math.round(s.opening)}%` : 'Closed', unit: '', tone: s.on ? 'var(--water)' : undefined };
  if (d.type === 'pump') return { text: s.fault ? 'FAULT' : s.on ? (s.dry ? 'DRY RUN' : 'Running') : 'Stopped', unit: '', tone: s.fault || s.dry ? 'var(--bad)' : s.on ? 'var(--ok)' : undefined };
  if ('brightness' in s && d.type !== 'light') return { text: s.on ? `${Math.round(s.brightness)}%` : 'Off', unit: '', tone: s.on ? 'var(--warn)' : undefined };
  if (d.type === 'ceiling_fan') return { text: s.on ? `Speed ${s.speed}` : 'Off', unit: '', tone: s.on ? 'var(--accent)' : undefined };
  if (d.type === 'ac' || d.type === 'hvac') return { text: s.on ? `${s.target}°C` : 'Off', unit: '', tone: s.on ? 'var(--accent)' : undefined };
  if (d.type === 'water_heater') return { text: s.on ? `${Math.round(s.waterTemp)}→${s.target}°C` : `${Math.round(s.waterTemp)}°C`, unit: '', tone: s.on ? 'var(--heat)' : undefined };
  return { text: s.on ? 'On' : 'Off', unit: '', tone: s.on ? 'var(--ok)' : undefined };
}

export function isActive(d: DeviceInstance) {
  const s = d.state;
  if (d.value !== undefined) return !!d.value && typeof d.value === 'boolean';
  if ('opening' in s) return !!s.on;
  if ('position' in s) return s.position > 0;
  if (d.type === 'door_lock') return !s.locked;
  return !!s.on;
}

export function costOf(d: DeviceInstance, t: Tariffs, field: 'today' | 'month' = 'month') {
  const def = getDef(d.type);
  if (!def.meter) return 0;
  const v = Number(d.state[field] ?? 0);
  const k = def.meter.tariffKey;
  if (k === 'water') return (v / 1000) * t.water;
  return v * (t[k] as number);
}

export function ActuatorControls({ d, compact }: { d: DeviceInstance; compact?: boolean }) {
  const engine = useStore((s) => s.engine);
  const bump = useStore((s) => s.bump);
  const def = getDef(d.type);
  const set = (k: string, v: any) => { engine.setProp(d.id, k, v); bump(); };
  return (
    <div className={cx('space-y-3', compact && 'space-y-2')}>
      {(def.capabilities ?? []).map((c) => {
        const v = d.state[c.key];
        if (c.type === 'boolean') return (
          <div key={c.key} className="flex items-center justify-between">
            <span className="text-[13px] text-muted">{c.label}</span>
            <Toggle on={!!v} onChange={(x) => set(c.key, x)} />
          </div>
        );
        if (c.type === 'range') return (
          <div key={c.key}>
            <div className="mb-1 flex justify-between text-[12px]"><span className="text-muted">{c.label}</span><span className="tnum font-medium">{fmt(Number(v ?? 0), c.step && c.step < 1 ? 1 : 0)}{c.unit ?? ''}</span></div>
            <Slider value={Number(v ?? 0)} min={c.min} max={c.max} step={c.step ?? 1} onChange={(x) => set(c.key, x)} />
          </div>
        );
        if (c.type === 'color') return (
          <div key={c.key} className="flex items-center justify-between">
            <span className="text-[13px] text-muted">{c.label}</span>
            <div className="flex items-center gap-1.5">
              {['#ffe2a8', '#f59e0b', '#ec4899', '#8b5cf6', '#22d3ee', '#22c55e'].map((col) => (
                <button key={col} onClick={() => set('color', col)} className={cx('h-5 w-5 rounded-full ring-offset-2 ring-offset-[var(--panel-solid)] transition', v === col && 'ring-2 ring-ink')} style={{ background: col }} />
              ))}
              <input type="color" value={v ?? '#ffffff'} onChange={(e) => set('color', e.target.value)} className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent" />
            </div>
          </div>
        );
        if (c.type === 'enum') return (
          <div key={c.key} className="flex items-center justify-between gap-2">
            <span className="text-[13px] text-muted">{c.label}</span>
            <Tabs size="sm" value={String(v)} onChange={(x) => set(c.key, x)} items={(c.options ?? []).map((o) => ({ id: o, label: o }))} />
          </div>
        );
        return null;
      })}
      {d.type === 'pump' && !compact && (
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-ink/[0.03] p-2.5 text-center text-[11px]">
          <div><div className="text-muted">Flow</div><div className="tnum text-[13px] font-semibold">{fmt(d.state.flow ?? 0, 0)} L/m</div></div>
          <div><div className="text-muted">Runtime</div><div className="tnum text-[13px] font-semibold">{fmt((d.state.runtime ?? 0) / 60, 1)} h</div></div>
          <div><div className="text-muted">Starts</div><div className="tnum text-[13px] font-semibold">{d.state.starts ?? 0}</div></div>
          <div className="col-span-3 flex items-center justify-between pt-1">
            <span className="text-muted">Simulate motor fault</span>
            <Toggle size="sm" color="var(--bad)" on={!!d.state.fault} onChange={(x) => { d.state.fault = x; bump(); }} />
          </div>
        </div>
      )}
      {d.type === 'water_heater' && <div className="text-[12px] text-muted">Water temperature <span className="font-semibold text-heat">{fmt(d.state.waterTemp, 1)} °C</span></div>}
    </div>
  );
}

export function SensorControls({ d }: { d: DeviceInstance }) {
  const engine = useStore((s) => s.engine);
  const bump = useStore((s) => s.bump);
  const def = getDef(d.type);
  const sim = d.sim!;
  const isBool = def.valueType === 'boolean';
  const setManual = (v: Value) => { engine.setSensorMode(d.id, 'manual', v); bump(); };
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[12px] text-muted">Simulation</span>
        <Tabs size="sm" value={sim.mode} onChange={(m) => { engine.setSensorMode(d.id, m); bump(); }} items={[{ id: 'auto', label: 'Physics', icon: 'atom' }, { id: 'random', label: 'Random', icon: 'shuffle' }, { id: 'manual', label: 'Manual', icon: 'hand' }]} />
      </div>
      <div className="rounded-xl bg-ink/[0.03] p-3">
        <div className="mb-2 text-[11px] text-muted">{sim.mode === 'auto' ? 'Reading follows the simulated environment (people, weather, actuators). Drag to override.' : sim.mode === 'random' ? 'Random walk within the configured range.' : 'Manual override — automations react immediately.'}</div>
        {isBool ? (
          <div className="flex gap-2">
            <button onClick={() => setManual(false)} className={cx('h-9 flex-1 rounded-lg border text-[13px] font-medium transition', sim.mode === 'manual' && !sim.manual ? 'border-accent bg-accent/10 text-accent' : 'border-line2 text-muted')}>{def.falseLabel}</button>
            <button onClick={() => setManual(true)} className={cx('h-9 flex-1 rounded-lg border text-[13px] font-medium transition', sim.mode === 'manual' && sim.manual ? 'border-accent bg-accent/10 text-accent' : 'border-line2 text-muted')}>{def.trueLabel}</button>
          </div>
        ) : (
          <div>
            <div className="mb-1 flex justify-between text-[12px]"><span className="text-muted">Value</span><span className="tnum font-semibold">{fmt(Number(sim.mode === 'manual' ? sim.manual : d.value ?? 0), def.decimals ?? 1)} {def.unit}</span></div>
            <Slider value={Number(sim.mode === 'manual' ? sim.manual : d.value ?? 0)} min={sim.min} max={sim.max} step={(sim.max - sim.min) / 200} onChange={setManual} />
          </div>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2 text-[11px]">
        {!isBool && <label className="space-y-1"><span className="text-muted">Min</span><Input type="number" value={sim.min} onChange={(e) => { sim.min = Number(e.target.value); bump(); }} className="w-full" /></label>}
        {!isBool && <label className="space-y-1"><span className="text-muted">Max</span><Input type="number" value={sim.max} onChange={(e) => { sim.max = Number(e.target.value); bump(); }} className="w-full" /></label>}
        <label className={cx('space-y-1', isBool && 'col-span-3')}><span className="text-muted">Update every (s)</span><Input type="number" step={0.5} min={0.2} value={sim.interval} onChange={(e) => { sim.interval = Math.max(0.2, Number(e.target.value)); bump(); }} className="w-full" /></label>
      </div>
    </div>
  );
}

export function MeterReadout({ d }: { d: DeviceInstance }) {
  const tariffs = useStore((s) => s.engine.tariffs);
  const def = getDef(d.type);
  const m = def.meter!;
  const s = d.state;
  const dec = m.unit === 'L' ? 0 : 2;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {[['Now', s.rate, m.rateUnit, m.rateUnit === 'kW' ? 2 : 1], ['Today', s.today, m.unit, dec], ['This month', s.month, m.unit, dec], ['Lifetime', s.total, m.unit, dec]].map(([l, v, u, dd]) => (
          <div key={l as string} className="rounded-xl bg-ink/[0.03] p-2.5">
            <div className="text-[11px] text-muted">{l}</div>
            <div className="tnum text-[15px] font-semibold">{fmt(Number(v ?? 0), dd as number)} <span className="text-[11px] font-normal text-muted">{u}</span></div>
          </div>
        ))}
      </div>
      {d.type === 'electric_meter_3p' && (
        <div className="flex gap-2 text-[11px]">{['l1', 'l2', 'l3'].map((p, i) => <div key={p} className="flex-1 rounded-lg bg-ink/[0.03] p-2"><span className="text-muted">L{i + 1}</span> <span className="tnum font-semibold">{fmt(s[p] ?? 0, 2)} kW</span></div>)}</div>
      )}
      <div className="flex items-center justify-between rounded-xl border border-line px-3 py-2 text-[12px]">
        <span className="text-muted">{m.kind === 'solar' ? 'Credit this month' : 'Estimated bill (month)'}</span>
        <span className="tnum font-semibold">{tariffs.currency}{fmt(costOf(d, tariffs), 0)}</span>
      </div>
      <div className="text-[11px] text-muted">Tariff: {tariffs.currency}{tariffs[m.tariffKey]} per {m.tariffKey === 'water' ? 'kL' : m.unit}</div>
    </div>
  );
}

export function DeviceBody({ d }: { d: DeviceInstance }) {
  const def = getDef(d.type);
  const p = primaryText(d);
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted">{def.category === 'sensor' ? 'Live reading' : def.category === 'meter' ? 'Instantaneous' : 'State'}</div>
          <div className="tnum text-3xl font-semibold tracking-tight" style={{ color: p.tone }}>{p.text}<span className="ml-1 text-sm font-normal text-muted">{p.unit}</span></div>
        </div>
        {d.power !== undefined && def.category === 'actuator' && <Badge tone="warn"><Icon name="zap" size={11} />{fmt(d.power, 0)} W</Badge>}
      </div>
      {d.history.length > 2 && <div className="rounded-xl bg-ink/[0.03] px-2 pt-2"><Sparkline data={d.history.slice(-80)} height={44} color={p.tone ?? 'var(--accent)'} /></div>}
      {def.category === 'sensor' && <SensorControls d={d} />}
      {def.category === 'actuator' && <ActuatorControls d={d} />}
      {def.category === 'meter' && <MeterReadout d={d} />}
    </div>
  );
}
