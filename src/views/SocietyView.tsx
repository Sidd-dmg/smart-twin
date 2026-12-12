import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell, Area, AreaChart } from 'recharts';
import { useEngine, useStore } from '../store/store';
import { SocietySection } from '../visuals/SocietySection';
import { Badge, Button, Icon, Tabs, Toggle, cx, fmt, fmtInt, Input, Select, Dot, Sparkline } from '../components/ui';
import { resetWaterMemory } from '../core/engine/water';
import type { Apartment, Tank } from '../core/types';

export function SocietyView() {
  const engine = useEngine();
  const selectedTank = useStore((s) => s.selectedTank);
  const selectedApt = useStore((s) => s.selectedApt);
  const W = engine.world;
  return (
    <div className="flex h-full">
      <div className="relative min-w-0 flex-1 overflow-hidden">
        <div className="absolute inset-0 p-3"><SocietySection /></div>
        <div className="glass absolute top-3 left-3 flex items-center gap-3 rounded-2xl px-3.5 py-2.5">
          <div className={cx('grid h-8 w-8 place-items-center rounded-xl', W.society.water.enabled ? 'bg-ok/15 text-ok' : 'bg-ink/[0.06] text-muted')}><Icon name="cpu" size={16} /></div>
          <div>
            <div className="text-[11px] font-semibold tracking-wider text-muted uppercase">Water controller</div>
            <div className="text-[12.5px] font-medium">{engine.controllerNote}</div>
          </div>
        </div>
        <Legend />
        <AnimatePresence>
          {(selectedTank || selectedApt) && (
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} className="glass absolute bottom-3 left-3 w-[380px] rounded-2xl p-4" onClick={(e) => e.stopPropagation()}>
              {selectedTank && <TankEditor tank={W.society.tanks[selectedTank]} />}
              {selectedApt && !selectedTank && <ApartmentDetail apt={W.society.apartments.find((a) => a.id === selectedApt)!} />}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <aside className="flex w-[392px] shrink-0 flex-col border-l border-line bg-bg2/40 backdrop-blur-xl"><AdminDashboard /></aside>
    </div>
  );
}

function Legend() {
  return (
    <div className="glass absolute top-3 right-3 flex flex-col gap-1 rounded-xl px-3 py-2 text-[10.5px] text-muted">
      <span className="flex items-center gap-2"><span className="h-0.5 w-4 border-t border-dashed border-warn" />Low threshold (start)</span>
      <span className="flex items-center gap-2"><span className="h-0.5 w-4 border-t border-dashed border-ok" />High threshold (stop)</span>
      <span className="flex items-center gap-2"><span className="h-0.5 w-4 border-t border-dashed border-bad" />Overflow / dry-run</span>
      <span className="flex items-center gap-2"><span className="h-1 w-4 rounded bg-water" />Live apartment flow</span>
      <span className="mt-1 text-faint">Click tanks, pumps, valves or flats</span>
    </div>
  );
}

function TankEditor({ tank }: { tank: Tank }) {
  const st = useStore.getState();
  const pct = (tank.volume / tank.capacity) * 100;
  const num = (k: keyof Tank, label: string, unit: string) => (
    <label className="space-y-1">
      <span className="text-[11px] text-muted">{label}</span>
      <div className="flex items-center gap-1"><Input type="number" value={Number(tank[k])} onChange={(e) => { (tank as any)[k] = Number(e.target.value); st.bump(); }} className="w-full" /><span className="text-[11px] text-muted">{unit}</span></div>
    </label>
  );
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div><div className="text-[14px] font-semibold">{tank.name}</div><div className="text-[11px] text-muted">{tank.kind === 'overhead' ? `Serves Tower ${tank.serves?.join(', ')}` : 'Underground sump'}</div></div>
        <Button size="sm" icon="x" onClick={() => st.selectTank(null)} />
      </div>
      <div className="grid grid-cols-4 gap-2 text-center">
        {[['Level', `${pct.toFixed(1)}%`], ['Volume', `${fmtInt(tank.volume)} L`], ['Inflow', `${fmt(tank.inflow, 0)} L/m`], ['Outflow', `${fmt(tank.outflow, 0)} L/m`]].map(([l, v]) => (
          <div key={l} className="rounded-xl bg-ink/[0.04] p-2"><div className="text-[10px] text-muted">{l}</div><div className="tnum text-[13px] font-semibold">{v}</div></div>
        ))}
      </div>
      <div>
        <div className="mb-1 flex justify-between text-[11px]"><span className="text-muted">Simulate level</span><span className="tnum">{pct.toFixed(0)}%</span></div>
        <input type="range" className="range w-full" min={0} max={100} value={pct} onChange={(e) => { tank.volume = (tank.capacity * Number(e.target.value)) / 100; st.bump(); }} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {num('capacity', 'Capacity', 'L')}
        {num('low', tank.kind === 'overhead' ? 'Start fill below' : 'Low level', '%')}
        {num('high', tank.kind === 'overhead' ? 'Stop fill at' : 'High level', '%')}
        {num('critical', tank.kind === 'overhead' ? 'Overflow alarm' : 'Dry-run level', '%')}
      </div>
      <div className="text-[11px] text-muted">{tank.filling ? <Badge tone="water" dot>Refill requested</Badge> : <Badge>Within band</Badge>}</div>
    </div>
  );
}

function ApartmentDetail({ apt }: { apt: Apartment }) {
  const engine = useEngine();
  const st = useStore.getState();
  const t = engine.tariffs;
  const meter = engine.world.devices[`apt.${apt.id}.water`];
  const avg = engine.world.society.apartments.reduce((s, a) => s + a.today, 0) / engine.world.society.apartments.length;
  const bill = (apt.month / 1000) * t.water;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[14px] font-semibold">Apartment {apt.id}</div>
          <div className="text-[11px] text-muted">Tower {apt.tower} · Floor {apt.floor} · {apt.occupants} residents</div>
        </div>
        <div className="flex items-center gap-1.5">
          {apt.meterOnline ? <Badge tone="ok" dot>meter online</Badge> : <Badge tone="bad" dot>meter offline</Badge>}
          <Button size="sm" icon="x" onClick={() => st.selectApt(null)} />
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2 text-center">
        {[['Flow now', `${fmt(apt.flow, 1)}`, 'L/min'], ['Today', fmtInt(apt.today), 'L'], ['Month', fmtInt(apt.month), 'L'], ['Bill', `${t.currency}${fmtInt(bill)}`, 'est.']].map(([l, v, u]) => (
          <div key={l} className="rounded-xl bg-ink/[0.04] p-2"><div className="text-[10px] text-muted">{l}</div><div className="tnum text-[13px] font-semibold">{v}</div><div className="text-[9.5px] text-faint">{u}</div></div>
        ))}
      </div>
      {meter && <div className="rounded-xl bg-ink/[0.03] px-2 pt-2"><div className="px-1 text-[10.5px] text-muted">Flow history (L/min)</div><Sparkline data={meter.history.length > 1 ? meter.history : [0, 0]} height={46} color="#38bdf8" /></div>}
      <div className="text-[11.5px] text-muted">Today vs society average: <b className={apt.today > avg * 1.8 ? 'text-bad' : 'text-ink'}>{(apt.today / Math.max(1, avg)).toFixed(2)}×</b> · continuous flow {fmt(apt.continuousFlowMinutes, 0)} min</div>
      <div className="grid grid-cols-3 gap-2 rounded-xl border border-line p-2.5 text-[11px]">
        <label className="flex items-center justify-between gap-1"><span className="text-muted">Leak</span><Toggle size="sm" color="var(--bad)" on={apt.leak} onChange={(v) => { apt.leak = v; st.bump(); }} /></label>
        <label className="flex items-center justify-between gap-1"><span className="text-muted">Abnormal</span><Toggle size="sm" color="var(--warn)" on={apt.abnormal} onChange={(v) => { apt.abnormal = v; st.bump(); }} /></label>
        <label className="flex items-center justify-between gap-1"><span className="text-muted">Online</span><Toggle size="sm" on={apt.meterOnline} onChange={(v) => { apt.meterOnline = v; st.bump(); }} /></label>
      </div>
    </div>
  );
}

function AdminDashboard() {
  const [tab, setTab] = useState<'overview' | 'controller' | 'flats' | 'balance'>('overview');
  return (
    <>
      <div className="border-b border-line p-4 pb-3">
        <div className="text-[11px] font-semibold tracking-wider text-muted uppercase">Society administrator</div>
        <div className="mb-3 text-[15px] font-semibold">Green Meadows Residency</div>
        <Tabs value={tab} onChange={setTab} size="sm" className="w-full" items={[{ id: 'overview', label: 'Overview' }, { id: 'controller', label: 'Controller' }, { id: 'flats', label: 'Apartments' }, { id: 'balance', label: 'Water balance' }]} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {tab === 'overview' && <SocOverview />}
        {tab === 'controller' && <ControllerConfig />}
        {tab === 'flats' && <Apartments />}
        {tab === 'balance' && <WaterBalance />}
      </div>
    </>
  );
}

function SocOverview() {
  const engine = useEngine();
  const W = engine.world;
  const S = W.society;
  const devs = Object.values(W.devices).filter((d) => d.zone === 'society');
  const offline = devs.filter((d) => !d.online).length;
  const alerts = engine.alerts.filter((a) => !a.ack && a.zone === 'society');
  const pumps = ['pump.transfer_a', 'pump.transfer_b', 'pump.borewell'].map((id) => W.devices[id]).filter(Boolean);
  const aptFlow = S.apartments.reduce((s, a) => s + a.flow, 0);
  const today = S.apartments.reduce((s, a) => s + a.today, 0);
  const tower = S.towers.map((t) => ({ name: t.name, value: Math.round(S.apartments.filter((a) => a.tower === t.id).reduce((s, a) => s + a.today, 0)) }));
  const st = useStore.getState();
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {[['Buildings', S.towers.length, 'building-2'], ['Apartments', S.apartments.length, 'door-closed'], ['Devices', `${devs.length - offline}/${devs.length}`, 'cpu'], ['Offline', offline, 'wifi-off'], ['Alerts', alerts.length, 'bell'], ['Flow now', `${fmt(aptFlow, 0)}`, 'droplets']].map(([l, v, i]) => (
          <div key={l as string} className="rounded-xl bg-ink/[0.035] p-2.5">
            <div className="flex items-center gap-1 text-[10.5px] text-muted"><Icon name={i as string} size={12} />{l}</div>
            <div className={cx('tnum mt-0.5 text-[17px] font-semibold', l === 'Alerts' && Number(v) > 0 && 'text-bad', l === 'Offline' && Number(v) > 0 && 'text-warn')}>{v}</div>
          </div>
        ))}
      </div>
      <div>
        <div className="mb-2 text-[12px] font-semibold">Tank storage</div>
        <div className="space-y-2">
          {Object.values(S.tanks).map((t) => {
            const p = (t.volume / t.capacity) * 100;
            return (
              <button key={t.id} onClick={() => st.selectTank(t.id)} className="block w-full text-left">
                <div className="flex justify-between text-[11px]"><span className="text-muted">{t.name}</span><span className="tnum">{p.toFixed(0)}% · {fmtInt(t.volume)} L {t.inflow > 1 && <span className="text-water">▲</span>}</span></div>
                <div className="relative mt-1 h-2 overflow-hidden rounded-full bg-ink/[0.06]">
                  <motion.div className="h-full rounded-full" style={{ background: p < t.low ? 'var(--warn)' : 'linear-gradient(90deg,#0284c7,#38bdf8)' }} animate={{ width: `${p}%` }} transition={{ duration: 0.4 }} />
                  <span className="absolute top-0 bottom-0 w-px bg-warn" style={{ left: `${t.low}%` }} />
                  <span className="absolute top-0 bottom-0 w-px bg-ok" style={{ left: `${t.high}%` }} />
                </div>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <div className="mb-2 text-[12px] font-semibold">Pumps</div>
        <div className="space-y-1.5">
          {pumps.map((p) => (
            <button key={p.id} onClick={() => st.select(p.id)} className="flex w-full items-center gap-2.5 rounded-xl border border-line px-3 py-2 text-left hover:bg-ink/[0.03]">
              <Icon name="cog" size={16} className={p.state.on && !p.state.fault ? 'spin text-ok' : p.state.fault ? 'text-bad' : 'text-muted'} style={{ animationDuration: '0.8s' }} />
              <span className="flex-1 text-[12.5px] font-medium">{p.name}</span>
              <span className="tnum text-[11px] text-muted">{fmt(p.state.flow ?? 0, 0)} L/m</span>
              {p.state.fault ? <Badge tone="bad">FAULT</Badge> : p.state.on ? <Badge tone="ok" dot>running</Badge> : <Badge>idle</Badge>}
            </button>
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-line p-3">
        <div className="flex items-baseline justify-between"><span className="text-[12px] font-semibold">Consumption today by tower</span><span className="tnum text-[11px] text-muted">{fmtInt(today)} L total</span></div>
        <div className="h-28">
          <ResponsiveContainer>
            <BarChart data={tower} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
              <XAxis dataKey="name" tickLine={false} axisLine={false} />
              <YAxis tickLine={false} axisLine={false} />
              <Tooltip cursor={false} contentStyle={tipStyle} formatter={(v: any) => [`${fmtInt(v)} L`, 'Today']} />
              <Bar dataKey="value" radius={[6, 6, 0, 0]} animationDuration={400}>{tower.map((_, i) => <Cell key={i} fill={['#22d3ee', '#818cf8', '#34d399'][i]} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div>
        <div className="mb-2 text-[12px] font-semibold">Active alerts & maintenance</div>
        {alerts.length ? alerts.slice(0, 6).map((a) => (
          <div key={a.id} className="mb-1.5 flex gap-2 rounded-xl bg-ink/[0.03] p-2.5">
            <Icon name={a.level === 'critical' ? 'siren' : 'triangle-alert'} size={15} className={a.level === 'critical' ? 'text-bad' : 'text-warn'} />
            <div className="min-w-0 flex-1"><div className="text-[12px] font-medium">{a.title}</div><div className="text-[11px] text-muted">{a.detail}</div></div>
            <Button size="sm" icon="check" onClick={() => { engine.ackAlert(a.id); st.bump(); }} />
          </div>
        )) : <div className="rounded-xl bg-ok/8 p-3 text-[12px] text-ok">All systems normal</div>}
      </div>
    </div>
  );
}

export const tipStyle = { background: 'var(--panel-solid)', border: '1px solid var(--line2)', borderRadius: 10, fontSize: 12, color: 'var(--ink)' };

function ControllerConfig() {
  const engine = useEngine();
  const st = useStore.getState();
  const S = engine.world.society;
  const C = S.water;
  const set = (k: keyof typeof C, v: any) => { (C as any)[k] = v; resetWaterMemory(); st.bump(); };
  const numRow = (k: keyof typeof C, label: string, unit: string) => (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[12px] text-muted">{label}</span>
      <div className="flex items-center gap-1"><Input type="number" value={Number(C[k])} onChange={(e) => set(k, Number(e.target.value))} className="w-20 text-right" /><span className="w-8 text-[11px] text-muted">{unit}</span></div>
    </div>
  );
  const move = (i: number, dir: -1 | 1) => { const p = [...C.priority]; const j = i + dir; if (j < 0 || j >= p.length) return; [p[i], p[j]] = [p[j], p[i]]; set('priority', p); };
  const pumps = Object.values(engine.world.devices).filter((d) => d.type === 'pump' && d.zone === 'society').map((d) => ({ value: d.id, label: d.name }));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-line p-3">
        <div><div className="text-[13px] font-semibold">Built-in multi-tank controller</div><div className="text-[11px] text-muted">Disable to drive pumps from Automation Studio rules or code.</div></div>
        <Toggle on={C.enabled} onChange={(v) => { set('enabled', v); engine.log('system', `Water controller ${v ? 'enabled' : 'disabled'}`, 'Administrator', 'info', { zone: 'society' }); }} />
      </div>
      <div className="space-y-2">
        <div className="text-[12px] font-semibold">Overhead fill priority</div>
        {C.priority.map((id, i) => {
          const t = S.tanks[id];
          return (
            <div key={id} className="flex items-center gap-2 rounded-xl bg-ink/[0.035] px-3 py-2">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-accent/15 text-[11px] font-bold text-accent">{i + 1}</span>
              <span className="flex-1 text-[12.5px]">{t.name}</span>
              <span className="tnum text-[11px] text-muted">{Math.round((t.volume / t.capacity) * 100)}%</span>
              <Button size="sm" icon="chevron-up" onClick={() => move(i, -1)} className="!px-1.5" />
              <Button size="sm" icon="chevron-down" onClick={() => move(i, 1)} className="!px-1.5" />
            </div>
          );
        })}
        <div className="flex items-center justify-between pt-1"><span className="text-[12px] text-muted">Fill one tank at a time (sequential)</span><Toggle size="sm" on={C.sequential} onChange={(v) => set('sequential', v)} /></div>
      </div>
      <div className="space-y-2">
        <div className="text-[12px] font-semibold">Sources & protection</div>
        <div className="flex items-center justify-between"><span className="text-[12px] text-muted">Preferred source</span><Select value={C.sources[0]} onChange={(v) => set('sources', [v, ...C.sources.filter((x) => x !== v)])} options={C.sources.map((s) => ({ value: s, label: S.tanks[s].name.replace(/ \(.*/, '') }))} /></div>
        {numRow('minSourceToStart', 'Min source level to start', '%')}
        {numRow('dryRun', 'Dry-run cut-off', '%')}
        {numRow('overflow', 'Overflow protection', '%')}
      </div>
      <div className="space-y-2">
        <div className="text-[12px] font-semibold">Pump redundancy</div>
        <div className="flex items-center justify-between"><span className="text-[12px] text-muted">Duty pump</span><Select value={C.primaryPump} onChange={(v) => set('primaryPump', v)} options={pumps} className="max-w-[190px]" /></div>
        <div className="flex items-center justify-between"><span className="text-[12px] text-muted">Standby pump</span><Select value={C.backupPump} onChange={(v) => set('backupPump', v)} options={pumps} className="max-w-[190px]" /></div>
        {numRow('pumpFlow', 'Pump rated flow', 'L/m')}
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between"><span className="text-[12px] font-semibold">Borewell automation</span><Toggle size="sm" on={C.borewellAuto} onChange={(v) => set('borewellAuto', v)} /></div>
        {numRow('borewellStart', 'Start below (UG-B)', '%')}
        {numRow('borewellStop', 'Stop at (UG-B)', '%')}
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between"><span className="text-[12px] font-semibold">Municipal inlet automation</span><Toggle size="sm" on={C.municipalAuto} onChange={(v) => set('municipalAuto', v)} /></div>
        {numRow('municipalStart', 'Open below (UG-A)', '%')}
        {numRow('municipalStop', 'Close at (UG-A)', '%')}
        <div className="flex items-center justify-between"><span className="text-[12px] text-muted">Municipal supply available</span><Toggle size="sm" on={S.municipalSupply} onChange={(v) => { S.municipalSupply = v; st.bump(); }} /></div>
      </div>
      <div className="space-y-2">
        <div className="text-[12px] font-semibold">Analytics thresholds</div>
        {numRow('leakMinutes', 'Leak: continuous flow for', 'min')}
        {numRow('abnormalFactor', 'Abnormal: × society average', '×')}
      </div>
    </div>
  );
}

function Apartments() {
  const engine = useEngine();
  const st = useStore.getState();
  const t = engine.tariffs;
  const [sort, setSort] = useState<'id' | 'today' | 'flow' | 'month'>('id');
  const apts = [...engine.world.society.apartments].sort((a, b) => (sort === 'id' ? a.id.localeCompare(b.id) : (b as any)[sort] - (a as any)[sort]));
  const avg = apts.reduce((s, a) => s + a.today, 0) / apts.length;
  const chart = [...engine.world.society.apartments].map((a) => ({ id: a.id, today: Math.round(a.today), alarm: a.leak || a.abnormal }));
  const exportCsv = () => {
    const rows = [['Apartment', 'Tower', 'Floor', 'Residents', 'Today (L)', 'Month (L)', 'Month (kL)', `Bill (${t.currency})`, 'Status']];
    for (const a of engine.world.society.apartments) rows.push([a.id, a.tower, String(a.floor), String(a.occupants), String(Math.round(a.today)), String(Math.round(a.month)), (a.month / 1000).toFixed(2), ((a.month / 1000) * t.water).toFixed(0), a.leak ? 'Leak' : a.abnormal ? 'Abnormal' : !a.meterOnline ? 'Meter offline' : 'OK']);
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const el = document.createElement('a'); el.href = url; el.download = 'water-billing-report.csv'; el.click(); URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-3">
      <div className="h-32 rounded-xl border border-line p-2">
        <div className="px-1 text-[11px] text-muted">Consumption today — all apartments (dashed = average)</div>
        <ResponsiveContainer>
          <BarChart data={chart} margin={{ top: 6, right: 4, left: -22, bottom: 0 }}>
            <XAxis dataKey="id" hide />
            <YAxis tickLine={false} axisLine={false} />
            <Tooltip cursor={false} contentStyle={tipStyle} formatter={(v: any) => [`${v} L`, 'Today']} />
            <Bar dataKey="today" radius={[3, 3, 0, 0]} animationDuration={300} onClick={(d: any) => st.selectApt(d.id)}>
              {chart.map((c) => <Cell key={c.id} fill={c.alarm ? '#fb7185' : c.today > avg * 1.8 ? '#fbbf24' : '#38bdf8'} cursor="pointer" />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex items-center justify-between">
        <Tabs size="sm" value={sort} onChange={setSort} items={[{ id: 'id', label: 'A–Z' }, { id: 'flow', label: 'Flow' }, { id: 'today', label: 'Today' }, { id: 'month', label: 'Month' }]} />
        <Button size="sm" variant="outline" icon="download" onClick={exportCsv}>Billing CSV</Button>
      </div>
      <div className="overflow-hidden rounded-xl border border-line">
        <div className="grid grid-cols-[64px_1fr_1fr_1fr_24px] gap-1 border-b border-line bg-ink/[0.03] px-3 py-1.5 text-[10.5px] font-semibold text-muted">
          <span>Flat</span><span className="text-right">L/min</span><span className="text-right">Today L</span><span className="text-right">Bill</span><span />
        </div>
        {apts.map((a) => (
          <button key={a.id} onClick={() => st.selectApt(a.id)} className="grid w-full grid-cols-[64px_1fr_1fr_1fr_24px] items-center gap-1 border-b border-line px-3 py-1.5 text-left text-[12px] last:border-0 hover:bg-ink/[0.03]">
            <span className="font-medium">{a.id}</span>
            <span className={cx('tnum text-right', a.flow > 0.1 ? 'text-water' : 'text-faint')}>{fmt(a.flow, 1)}</span>
            <span className={cx('tnum text-right', a.today > avg * 1.8 && 'text-warn')}>{fmtInt(a.today)}</span>
            <span className="tnum text-right text-muted">{t.currency}{fmtInt((a.month / 1000) * t.water)}</span>
            <span className="flex justify-end">{a.leak ? <Icon name="droplet" size={13} className="text-bad" /> : a.abnormal ? <Icon name="trending-up" size={13} className="text-warn" /> : !a.meterOnline ? <Icon name="wifi-off" size={13} className="text-warn" /> : <Dot tone="ok" />}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function WaterBalance() {
  const engine = useEngine();
  const S = engine.world.society;
  const tot = S.totals;
  const incoming = tot.municipalIn + tot.borewellIn;
  const storageNow = Object.values(S.tanks).reduce((s, t) => s + t.volume, 0);
  const dStorage = storageNow - tot.initialStorage;
  const unacc = incoming - tot.apartmentUse - tot.commonUse - dStorage;
  const consumed = tot.apartmentUse + tot.commonUse;
  const supplied = consumed + Math.max(0, unacc);
  const eff = supplied > 0 ? (consumed / supplied) * 100 : 100;
  const unaccPct = incoming > 0 ? (unacc / incoming) * 100 : 0;
  const bad = unaccPct > 5 && incoming > 500;
  const samples = engine.samples.slice(-120).map((s) => ({ t: s.t, in: Math.round(s.inflow), out: Math.round(s.aptFlow) }));
  const Row = ({ l, v, c, sub }: { l: string; v: number; c: string; sub?: string }) => (
    <div className="flex items-center gap-2 py-1.5">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />
      <span className="flex-1 text-[12px]">{l}{sub && <span className="ml-1 text-[10.5px] text-muted">{sub}</span>}</span>
      <span className="tnum text-[12.5px] font-semibold">{fmtInt(v)} L</span>
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-line p-3">
        <div className="text-[11px] text-muted">Since simulation start</div>
        <div className="mt-1 font-mono text-[11.5px] leading-relaxed text-ink/80">Incoming = Apartments + Common + ΔStorage + Unaccounted</div>
        <div className="mt-2 divide-y divide-[var(--line)]">
          <Row l="Total incoming" v={incoming} c="#22d3ee" sub={`municipal ${fmtInt(tot.municipalIn)} · borewell ${fmtInt(tot.borewellIn)}`} />
          <Row l="Apartment consumption" v={tot.apartmentUse} c="#38bdf8" />
          <Row l="Common-area consumption" v={tot.commonUse} c="#818cf8" />
          <Row l="Change in tank storage" v={dStorage} c="#34d399" />
          <Row l="Unaccounted water" v={unacc} c={bad ? '#fb7185' : '#fbbf24'} sub="leaks, overflow, theft, meter error" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-ink/[0.035] p-3"><div className="text-[11px] text-muted">Distribution efficiency</div><div className={cx('tnum text-[22px] font-semibold', eff < 95 ? 'text-warn' : 'text-ok')}>{eff.toFixed(1)}%</div></div>
        <div className={cx('rounded-xl p-3', bad ? 'bg-bad/12' : 'bg-ink/[0.035]')}><div className="text-[11px] text-muted">Unaccounted</div><div className={cx('tnum text-[22px] font-semibold', bad ? 'text-bad' : 'text-ink')}>{unaccPct.toFixed(1)}%</div></div>
      </div>
      {bad && <div className="flex gap-2 rounded-xl bg-bad/10 p-3 text-[12px] text-bad"><Icon name="triangle-alert" size={16} />Unaccounted water above 5 % — check for pipeline leaks, overflow or tampered meters.</div>}
      <div className="h-40 rounded-xl border border-line p-2">
        <div className="px-1 text-[11px] text-muted">Inflow vs apartment draw (L/min)</div>
        <ResponsiveContainer>
          <AreaChart data={samples} margin={{ top: 6, right: 4, left: -22, bottom: 0 }}>
            <XAxis dataKey="t" hide />
            <YAxis tickLine={false} axisLine={false} />
            <Tooltip contentStyle={tipStyle} labelFormatter={() => ''} />
            <Area type="monotone" dataKey="in" stroke="#22d3ee" fill="#22d3ee" fillOpacity={0.15} strokeWidth={1.5} isAnimationActive={false} name="Inflow" />
            <Area type="monotone" dataKey="out" stroke="#818cf8" fill="#818cf8" fillOpacity={0.15} strokeWidth={1.5} isAnimationActive={false} name="Apartments" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="soft" icon="triangle-alert" onClick={() => { engine.triggerEvent('pipeLeak'); useStore.getState().bump(); }}>Simulate pipe leak</Button>
        <Button size="sm" variant="ghost" icon="wrench" onClick={() => { S.pipeLeak = false; useStore.getState().bump(); }}>Repair</Button>
      </div>
    </div>
  );
}
