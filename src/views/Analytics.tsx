import { useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from 'recharts';
import { useEngine, useStore } from '../store/store';
import { Icon, Tabs, fmt, fmtInt, Badge } from '../components/ui';
import { fmtClock } from '../core/engine/engine';
import { getDef } from '../core/devices/definitions';
import { costOf } from '../components/DeviceControls';
import { tipStyle } from './SocietyView';

export function Analytics() {
  const engine = useEngine();
  const st = useStore.getState();
  const [range, setRange] = useState<'6' | '12' | '24' | '72'>('12');
  const W = engine.world;
  const t = engine.tariffs;
  const cut = W.clock - Number(range) * 60;
  const data = engine.samples.filter((s) => s.t >= cut).map((s) => ({ ...s, label: fmtClock(s.t), homeKw: +s.homeKw.toFixed(2), solarKw: +s.solarKw.toFixed(2), net: +(s.homeKw - s.solarKw).toFixed(2) }));
  // energy today from samples (5-min resolution)
  const dayStart = Math.floor(W.clock / 1440) * 1440;
  const today = engine.samples.filter((s) => s.t >= dayStart);
  const kwh = today.reduce((a, s) => a + s.homeKw * (5 / 60), 0);
  const solarKwh = today.reduce((a, s) => a + s.solarKw * (5 / 60), 0);
  const homeL = today.reduce((a, s) => a + s.homeWater * 5, 0);
  const socL = W.society.apartments.reduce((a, x) => a + x.today, 0);
  const commonKwh = today.reduce((a, s) => a + s.commonKw * (5 / 60), 0);
  const meters = Object.values(W.devices).filter((d) => getDef(d.type).meter && !d.bind?.apartment);
  const aptMonth = [...W.society.apartments].sort((a, b) => b.month - a.month).map((a) => ({ id: a.id, kL: +(a.month / 1000).toFixed(2), bill: Math.round((a.month / 1000) * t.water), alarm: a.leak || a.abnormal }));
  const kpis = [
    { l: 'Home energy today', v: fmt(kwh, 1), u: 'kWh', s: `${t.currency}${fmtInt(kwh * t.electricity)}`, i: 'zap', c: '#fbbf24' },
    { l: 'Solar generated', v: fmt(solarKwh, 1), u: 'kWh', s: `${Math.round((solarKwh / Math.max(0.1, kwh)) * 100)}% self-supplied`, i: 'sun', c: '#34d399' },
    { l: 'Home water today', v: fmtInt(homeL), u: 'L', s: `${t.currency}${fmt((homeL / 1000) * t.water, 0)}`, i: 'droplet', c: '#38bdf8' },
    { l: 'Society water today', v: fmtInt(socL / 1000), u: 'kL', s: `${fmtInt(socL / W.society.apartments.length)} L / flat`, i: 'building-2', c: '#22d3ee' },
    { l: 'Common-area energy', v: fmt(commonKwh, 1), u: 'kWh', s: `${t.currency}${fmtInt(commonKwh * t.electricity)} · now ${fmt(W.society.commonPowerKw, 1)} kW`, i: 'factory', c: '#a78bfa' },
  ];
  const axis = { tickLine: false, axisLine: false, minTickGap: 40 } as const;
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1500px] space-y-4 p-5">
        <div className="flex items-center justify-between">
          <div className="text-[13px] text-muted">5-minute resolution · simulated time · tariffs editable in Settings</div>
          <Tabs size="sm" value={range} onChange={setRange} items={[{ id: '6', label: '6 h' }, { id: '12', label: '12 h' }, { id: '24', label: '24 h' }, { id: '72', label: '3 days' }]} />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {kpis.map((k) => (
            <div key={k.l} className="glass rounded-2xl p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-muted uppercase"><Icon name={k.i} size={13} style={{ color: k.c }} />{k.l}</div>
              <div className="mt-1.5 flex items-baseline gap-1"><span className="tnum text-[26px] font-semibold tracking-tight">{k.v}</span><span className="text-[12px] text-muted">{k.u}</span></div>
              <div className="text-[11.5px] text-muted">{k.s}</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <ChartCard title="Home power vs solar" sub="kW">
            <AreaChart data={data} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="gP" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fbbf24" stopOpacity={0.4} /><stop offset="1" stopColor="#fbbf24" stopOpacity={0} /></linearGradient>
                <linearGradient id="gS" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#34d399" stopOpacity={0.4} /><stop offset="1" stopColor="#34d399" stopOpacity={0} /></linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" {...axis} /><YAxis {...axis} />
              <Tooltip contentStyle={tipStyle} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
              <Area type="monotone" dataKey="homeKw" name="Consumption" stroke="#fbbf24" fill="url(#gP)" strokeWidth={2} isAnimationActive={false} />
              <Area type="monotone" dataKey="solarKw" name="Solar" stroke="#34d399" fill="url(#gS)" strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ChartCard>
          <ChartCard title="Society water: supply vs demand" sub="L/min">
            <AreaChart data={data} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" {...axis} /><YAxis {...axis} />
              <Tooltip contentStyle={tipStyle} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
              <Area type="stepAfter" dataKey="inflow" name="Inflow (municipal + borewell)" stroke="#22d3ee" fill="#22d3ee" fillOpacity={0.12} strokeWidth={2} isAnimationActive={false} />
              <Area type="monotone" dataKey="aptFlow" name="Apartment draw" stroke="#818cf8" fill="#818cf8" fillOpacity={0.15} strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ChartCard>
          <ChartCard title="Tank levels" sub="%">
            <LineChart data={data} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" {...axis} /><YAxis {...axis} domain={[0, 100]} />
              <Tooltip contentStyle={tipStyle} formatter={(v: any) => `${Number(v).toFixed(0)}%`} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
              {[['ug_a', '#0ea5e9', 'UG-A'], ['ug_b', '#6366f1', 'UG-B'], ['oh_a', '#22d3ee', 'OH-A'], ['oh_b', '#a78bfa', 'OH-B'], ['oh_c', '#34d399', 'OH-C']].map(([k, c, n]) => <Line key={k} type="monotone" dataKey={k} name={n} stroke={c} strokeWidth={1.8} dot={false} isAnimationActive={false} />)}
            </LineChart>
          </ChartCard>
          <ChartCard title="Temperatures" sub="°C">
            <LineChart data={data} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" {...axis} /><YAxis {...axis} domain={['auto', 'auto']} />
              <Tooltip contentStyle={tipStyle} formatter={(v: any) => `${Number(v).toFixed(1)} °C`} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="outdoor" name="Outdoor" stroke="#fb923c" strokeWidth={1.8} dot={false} strokeDasharray="4 3" isAnimationActive={false} />
              <Line type="monotone" dataKey="livingTemp" name="Living" stroke="#fbbf24" strokeWidth={1.8} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="bedroomTemp" name="Bedroom" stroke="#38bdf8" strokeWidth={1.8} dot={false} isAnimationActive={false} />
            </LineChart>
          </ChartCard>
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.5fr_1fr]">
          <ChartCard title="Apartment consumption this month" sub="kL · click a bar to open the flat" height={260}>
            <BarChart data={aptMonth} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="id" {...axis} minTickGap={4} tick={{ fontSize: 9 }} interval={0} angle={-60} textAnchor="end" height={40} /><YAxis {...axis} />
              <Tooltip contentStyle={tipStyle} formatter={(v: any, n: any, p: any) => [`${v} kL · ${t.currency}${p.payload.bill}`, 'Month']} cursor={false} />
              <Bar dataKey="kL" radius={[4, 4, 0, 0]} onClick={(d: any) => { st.selectApt(d.id); st.go('society'); }} isAnimationActive={false}>
                {aptMonth.map((a, i) => <Cell key={a.id} fill={a.alarm ? '#fb7185' : `hsl(${195 + i * 1.5} 80% ${60 - i * 0.6}%)`} cursor="pointer" />)}
              </Bar>
            </BarChart>
          </ChartCard>
          <div className="glass rounded-2xl p-4">
            <div className="mb-2 flex items-center justify-between"><div className="text-[13px] font-semibold">Meters & billing (month)</div><Badge>{meters.length} meters</Badge></div>
            <div className="space-y-1">
              {meters.map((d) => {
                const def = getDef(d.type);
                return (
                  <button key={d.id} onClick={() => st.select(d.id)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12px] hover:bg-ink/[0.04]">
                    <Icon name={def.icon} size={14} className="text-accent2" />
                    <span className="min-w-0 flex-1 truncate">{d.name}</span>
                    <span className="tnum text-muted">{fmt(d.state.month, def.meter!.unit === 'L' ? 0 : 1)} {def.meter!.unit}</span>
                    <span className="tnum w-16 text-right font-semibold">{t.currency}{fmtInt(costOf(d, t))}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ChartCard({ title, sub, children, height = 230 }: { title: string; sub?: string; children: React.ReactElement; height?: number }) {
  return (
    <div className="glass rounded-2xl p-4">
      <div className="mb-1 flex items-baseline justify-between"><div className="text-[13px] font-semibold">{title}</div>{sub && <div className="text-[11px] text-muted">{sub}</div>}</div>
      <div style={{ height }}><ResponsiveContainer>{children}</ResponsiveContainer></div>
    </div>
  );
}
