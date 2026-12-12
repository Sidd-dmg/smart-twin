import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useEngine, useStore } from '../store/store';
import { Badge, Button, Icon, Input, Select, Tabs, cx, Empty, Dot } from '../components/ui';
import { fmtClock } from '../core/engine/engine';
import { PROTOCOLS, Bus, type BusMessage } from '../core/comms/bus';
import { getDef } from '../core/devices/definitions';
import type { LogEntry } from '../core/types';

export function Monitor() {
  const engine = useEngine();
  const [tab, setTab] = useState<'timeline' | 'alerts' | 'mqtt' | 'arch'>('timeline');
  const alerts = engine.alerts.filter((a) => !a.ack).length;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-line px-5 py-2.5">
        <Tabs value={tab} onChange={setTab} items={[
          { id: 'timeline', label: 'Event timeline', icon: 'list-tree' },
          { id: 'alerts', label: 'Alerts', icon: 'bell', badge: alerts ? <span className="rounded-full bg-bad px-1.5 text-[10px] text-white">{alerts}</span> : undefined },
          { id: 'mqtt', label: 'MQTT inspector', icon: 'radio-tower' },
          { id: 'arch', label: 'Communication architecture', icon: 'network' },
        ]} />
      </div>
      <div className="min-h-0 flex-1">
        {tab === 'timeline' && <Timeline />}
        {tab === 'alerts' && <Alerts />}
        {tab === 'mqtt' && <Inspector />}
        {tab === 'arch' && <Architecture />}
      </div>
    </div>
  );
}

const KIND: Record<LogEntry['kind'], { icon: string; color: string; label: string }> = {
  sensor: { icon: 'radar', color: '#22d3ee', label: 'Sensor' },
  rule: { icon: 'workflow', color: '#f59e0b', label: 'Rule' },
  action: { icon: 'zap', color: '#34d399', label: 'Action' },
  alert: { icon: 'siren', color: '#fb7185', label: 'Alert' },
  system: { icon: 'cpu', color: '#94a3b8', label: 'System' },
  scene: { icon: 'sparkles', color: '#c084fc', label: 'Scene' },
  code: { icon: 'code-xml', color: '#818cf8', label: 'Code' },
  scenario: { icon: 'clapperboard', color: '#38bdf8', label: 'Scenario' },
  person: { icon: 'user', color: '#a3e635', label: 'Occupant' },
};

function Timeline() {
  const engine = useEngine();
  const [kinds, setKinds] = useState<Set<string>>(new Set(Object.keys(KIND)));
  const [q, setQ] = useState('');
  const [zone, setZone] = useState<'all' | 'home' | 'society'>('all');
  const list = [...engine.logs].reverse().filter((l) => kinds.has(l.kind) && (zone === 'all' || !l.zone || l.zone === zone) && (l.message + l.source).toLowerCase().includes(q.toLowerCase())).slice(0, 300);
  return (
    <div className="flex h-full flex-col p-5">
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {Object.entries(KIND).map(([k, v]) => (
          <button key={k} onClick={() => { const n = new Set(kinds); n.has(k) ? n.delete(k) : n.add(k); setKinds(n); }} className={cx('flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition', kinds.has(k) ? 'border-transparent' : 'border-line text-faint')} style={kinds.has(k) ? { background: `color-mix(in oklab, ${v.color} 14%, transparent)`, color: v.color } : undefined}>
            <Icon name={v.icon} size={12} />{v.label}
          </button>
        ))}
        <Tabs size="sm" className="ml-2" value={zone} onChange={setZone} items={[{ id: 'all', label: 'All' }, { id: 'home', label: 'Home' }, { id: 'society', label: 'Society' }]} />
        <Input placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} className="ml-auto w-56" />
      </div>
      <div className="glass relative min-h-0 flex-1 overflow-y-auto rounded-2xl p-4">
        <div className="absolute top-4 bottom-4 left-[86px] w-px bg-line" />
        <AnimatePresence initial={false}>
          {list.map((l) => {
            const k = KIND[l.kind];
            return (
              <motion.div key={l.id} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="relative flex items-start gap-3 py-1.5">
                <span className="tnum w-[58px] shrink-0 pt-0.5 text-right text-[11px] text-faint">{fmtClock(l.t)}</span>
                <span className="relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full ring-4 ring-[var(--panel-solid)]" style={{ background: `color-mix(in oklab, ${k.color} 20%, var(--panel-solid))`, color: k.color }}><Icon name={k.icon} size={12} /></span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <span className={cx('text-[12.5px]', l.level === 'critical' ? 'font-semibold text-bad' : l.level === 'warning' ? 'text-warn' : l.level === 'success' ? 'text-ok' : 'text-ink/90')}>{l.message}</span>
                  <span className="ml-2 text-[11px] text-faint">{l.source}</span>
                </div>
                {l.zone && <Badge className="shrink-0">{l.zone}</Badge>}
              </motion.div>
            );
          })}
        </AnimatePresence>
        {!list.length && <Empty icon="list-tree" title="No events match the filter" />}
      </div>
    </div>
  );
}

function Alerts() {
  const engine = useEngine();
  const st = useStore.getState();
  return (
    <div className="mx-auto max-w-4xl p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-[13px] text-muted">{engine.alerts.filter((a) => !a.ack).length} active · {engine.alerts.length} total</div>
        <Button size="sm" variant="soft" icon="check-check" onClick={() => { engine.ackAll(); st.bump(); }}>Acknowledge all</Button>
      </div>
      <div className="space-y-2">
        <AnimatePresence>
          {engine.alerts.map((a) => (
            <motion.div key={a.id} layout initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: a.ack ? 0.5 : 1, scale: 1 }} className={cx('glass flex items-start gap-3 rounded-2xl p-4', !a.ack && a.level === 'critical' && 'ring-1 ring-bad/40')}>
              <div className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-xl', a.level === 'critical' ? 'bg-bad/15 text-bad' : a.level === 'warning' ? 'bg-warn/15 text-warn' : 'bg-accent/15 text-accent')}><Icon name={a.level === 'critical' ? 'siren' : 'triangle-alert'} size={18} className={!a.ack && a.level === 'critical' ? 'blink' : ''} /></div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="text-[13.5px] font-semibold">{a.title}</span><Badge>{a.zone}</Badge><span className="text-[11px] text-faint">sim {fmtClock(a.t)}</span></div>
                <div className="mt-0.5 text-[12.5px] text-muted">{a.detail}</div>
              </div>
              {a.ack ? <Badge tone="ok">acknowledged</Badge> : <Button size="sm" variant="outline" icon="check" onClick={() => { engine.ackAlert(a.id); st.bump(); }}>Acknowledge</Button>}
            </motion.div>
          ))}
        </AnimatePresence>
        {!engine.alerts.length && <Empty icon="shield-check" title="No alerts" sub="Use the Event button or a scenario to trigger incidents." />}
      </div>
    </div>
  );
}

function Inspector() {
  const engine = useEngine();
  const st = useStore.getState();
  const [pattern, setPattern] = useState('twin/#');
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState<BusMessage[]>([]);
  const [sel, setSel] = useState<BusMessage | null>(null);
  const [pubTopic, setPubTopic] = useState('twin/home/living/living.main/set');
  const [pubPayload, setPubPayload] = useState('{ "command": "toggle" }');
  const [err, setErr] = useState('');
  const source = paused ? frozen : engine.bus.messages;
  const list = [...source].reverse().filter((m) => { try { return Bus.match(pattern || '#', m.topic); } catch { return true; } }).slice(0, 250);
  const rate = engine.bus.messages.filter((m) => Date.now() - m.ts < 5000).length / 5;
  const presets = [
    ['Toggle living light', 'twin/home/living/living.main/set', '{ "command": "toggle" }'],
    ['Start transfer pump A', 'twin/society/Plant room/pump.transfer_a/set', '{ "command": "turnOn" }'],
    ['Bedroom AC → 22 °C', 'twin/home/bedroom/bedroom.ac/set', '{ "command": "setTarget", "value": 22 }'],
    ['Close blinds', 'twin/home/living/living.blinds/set', '{ "command": "close" }'],
  ];
  return (
    <div className="flex h-full gap-4 p-5">
      <div className="glass flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
        <div className="flex items-center gap-2 border-b border-line p-3">
          <Icon name="filter" size={14} className="text-muted" />
          <Input value={pattern} onChange={(e) => setPattern(e.target.value)} className="w-72 font-mono" placeholder="Subscribe pattern e.g. twin/+/kitchen/#" />
          <div className="flex gap-1">{['twin/#', 'twin/home/#', 'twin/society/#', 'twin/+/+/+/cmd', 'twin/+/+/+/state'].map((p) => <button key={p} onClick={() => setPattern(p)} className={cx('rounded-md px-1.5 py-0.5 font-mono text-[10.5px]', pattern === p ? 'bg-accent/15 text-accent' : 'text-muted hover:text-ink')}>{p}</button>)}</div>
          <div className="ml-auto flex items-center gap-3 text-[11.5px] text-muted">
            <span className="tnum">{rate.toFixed(1)} msg/s</span>
            <span className="tnum">↑{engine.bus.stats.up} ↓{engine.bus.stats.down}</span>
            <Button size="sm" variant={paused ? 'solid' : 'soft'} icon={paused ? 'play' : 'pause'} onClick={() => { setFrozen([...engine.bus.messages]); setPaused(!paused); }}>{paused ? 'Resume' : 'Pause'}</Button>
          </div>
        </div>
        <div className="grid grid-cols-[86px_20px_1.6fr_2fr_64px_40px] gap-2 border-b border-line bg-ink/[0.03] px-3 py-1.5 text-[10.5px] font-semibold text-muted">
          <span>Time</span><span /><span>Topic</span><span>Payload</span><span className="text-right">Latency</span><span>QoS</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto font-mono text-[11px]">
          {list.map((m) => (
            <button key={m.id} onClick={() => setSel(m)} className={cx('grid w-full grid-cols-[86px_20px_1.6fr_2fr_64px_40px] gap-2 border-b border-line/60 px-3 py-1 text-left hover:bg-ink/[0.04]', sel?.id === m.id && 'bg-accent/10')}>
              <span className="text-faint">{new Date(m.ts).toLocaleTimeString()}</span>
              <span className={m.dir === 'up' ? 'text-accent' : 'text-ok'}>{m.dir === 'up' ? '↑' : '↓'}</span>
              <span className={cx('truncate', m.topic.endsWith('/cmd') ? 'text-ok' : m.topic.endsWith('/state') ? 'text-accent2' : 'text-ink/85')}>{m.topic}</span>
              <span className="truncate text-muted">{JSON.stringify(m.payload)}</span>
              <span className="text-right text-faint">{m.latency} ms</span>
              <span className="text-faint">{m.qos}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="flex w-[360px] shrink-0 flex-col gap-4">
        <div className="glass rounded-2xl p-4">
          <div className="mb-2 text-[13px] font-semibold">Message</div>
          {sel ? (
            <div className="space-y-2 text-[12px]">
              <div className="flex justify-between"><span className="text-muted">Device</span><code className="font-mono text-accent">{sel.deviceId}</code></div>
              <div className="flex justify-between"><span className="text-muted">Direction</span><span>{sel.dir === 'up' ? 'device → broker' : 'broker → device'}</span></div>
              <div className="flex justify-between"><span className="text-muted">Protocol</span><span>{engine.bus.fieldProtocol} → {sel.protocol}</span></div>
              <div className="flex justify-between"><span className="text-muted">Latency</span><span>{sel.latency} ms</span></div>
              <div className="text-muted">Topic</div>
              <code className="block break-all rounded-lg bg-ink/[0.05] p-2 font-mono text-[11px]">{sel.topic}</code>
              <pre className="max-h-56 overflow-auto rounded-lg bg-ink/[0.05] p-2 font-mono text-[11px] leading-relaxed">{JSON.stringify(sel.payload, null, 2)}</pre>
            </div>
          ) : <div className="text-[12px] text-muted">Select a message to inspect its payload.</div>}
        </div>
        <div className="glass rounded-2xl p-4">
          <div className="mb-1 text-[13px] font-semibold">Publish</div>
          <div className="mb-3 text-[11.5px] text-muted">Messages to <code className="font-mono">…/&lt;device&gt;/set</code> are executed by the engine — exactly like a real MQTT client would.</div>
          <div className="space-y-2">
            <Input value={pubTopic} onChange={(e) => setPubTopic(e.target.value)} className="w-full font-mono !text-[11.5px]" />
            <textarea value={pubPayload} onChange={(e) => setPubPayload(e.target.value)} rows={3} className="w-full rounded-lg border border-line2 bg-panel-solid p-2 font-mono text-[11.5px] outline-none focus:border-accent" />
            {err && <div className="text-[11.5px] text-bad">{err}</div>}
            <div className="flex flex-wrap gap-1">{presets.map(([l, t, p]) => <button key={l} onClick={() => { setPubTopic(t); setPubPayload(p); }} className="rounded-md bg-ink/[0.05] px-2 py-1 text-[10.5px] text-muted hover:text-ink">{l}</button>)}</div>
            <Button variant="solid" icon="send" className="w-full" onClick={() => {
              try { const payload = JSON.parse(pubPayload); setErr(''); engine.bus.publish(pubTopic, payload, { dir: 'down', simTime: engine.world.clock, deviceId: pubTopic.split('/')[3], qos: 1 }); st.bump(); }
              catch (e: any) { setErr('Invalid JSON: ' + e.message); }
            }}>Publish</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── architecture view ────────────────────────────────────────────────────────

function Architecture() {
  const engine = useEngine();
  const st = useStore.getState();
  const bus = engine.bus;
  const W = engine.world;
  const now = Date.now();
  const recent = bus.messages.filter((m) => now - m.ts < 1200);
  const homeRooms = W.home.rooms.map((r) => r.id);
  const controllers = useMemo(() => [
    ...W.home.rooms.map((r) => ({ id: r.id, label: `ESP32 · ${r.name}`, zone: 'home' as const, match: (loc: string) => loc === r.id })),
    { id: 'plant', label: 'PLC · Pump house', zone: 'society' as const, match: (loc: string) => ['Plant room', 'Borewell', 'Main gate', 'Landscape', 'Clubhouse'].includes(loc) || loc.includes('roof') || loc.startsWith('Tower') || loc === 'Rooftops' },
    { id: 'meters', label: 'Modbus gateway · Flat meters', zone: 'society' as const, match: (loc: string) => /^[ABC]-\d+$/.test(loc) },
  ], [W.home.rooms.length]);
  const H = 640, Wd = 1200;
  const colX = { dev: 90, ctl: 380, broker: 680, app: 980 };
  const ctlY = (i: number) => 50 + i * ((H - 100) / (controllers.length - 1));
  const apps = [
    { id: 'engine', label: 'Automation engine', icon: 'brain-circuit', sub: `${engine.automations.filter((a) => a.enabled).length} rules · ${engine.sandbox.running.size} scripts`, y: 150 },
    { id: 'dash', label: 'Dashboards', icon: 'monitor-smartphone', sub: `${bus.appProtocol} push`, y: 320 },
    { id: 'db', label: 'Time-series DB', icon: 'database', sub: `${engine.samples.length} samples · ${engine.logs.length} events`, y: 490 },
  ];
  const ctlStats = controllers.map((c) => {
    const devs = Object.values(W.devices).filter((d) => d.zone === c.zone && c.match(d.location));
    const msgs = recent.filter((m) => m.deviceId && devs.some((d) => d.id === m.deviceId));
    const last = Math.max(0, ...devs.map((d) => d.lastSeen ?? 0));
    return { ...c, devs, msgs, last, up: msgs.filter((m) => m.dir === 'up').length, down: msgs.filter((m) => m.dir === 'down').length };
  });
  const field = PROTOCOLS[bus.fieldProtocol];
  const back = PROTOCOLS[bus.backhaulProtocol];
  return (
    <div className="flex h-full gap-4 p-5">
      <div className="glass relative min-w-0 flex-1 overflow-hidden rounded-2xl">
        <svg viewBox={`0 0 ${Wd} ${H}`} className="h-full w-full">
          <defs>
            <filter id="glowA"><feGaussianBlur stdDeviation="3" /></filter>
          </defs>
          {/* column labels */}
          {[['Field devices', colX.dev], ['Edge controllers', colX.ctl], ['Message broker', colX.broker], ['Applications', colX.app]].map(([l, x]) => (
            <text key={l as string} x={x as number} y={22} textAnchor="middle" className="fill-[var(--muted)] text-[11px] font-semibold" style={{ letterSpacing: 1.5 }}>{(l as string).toUpperCase()}</text>
          ))}
          {/* links controller ↔ devices (fan) */}
          {ctlStats.map((c, i) => {
            const y = ctlY(i);
            const busy = c.msgs.length > 0;
            return (
              <g key={c.id}>
                {/* device cluster */}
                {c.devs.slice(0, 7).map((d, j) => {
                  const dy = y - 18 + (j % 7) * 6;
                  return <line key={d.id} x1={colX.dev + 40} y1={dy} x2={colX.ctl - 92} y2={y} stroke={field.color} strokeOpacity={0.18} />;
                })}
                <path d={`M${colX.ctl + 92} ${y} C ${colX.ctl + 200} ${y}, ${colX.broker - 160} ${H / 2}, ${colX.broker - 70} ${H / 2}`} fill="none" stroke={back.color} strokeOpacity={busy ? 0.55 : 0.18} strokeWidth={busy ? 2 : 1.2} />
                {busy && <path d={`M${colX.ctl + 92} ${y} C ${colX.ctl + 200} ${y}, ${colX.broker - 160} ${H / 2}, ${colX.broker - 70} ${H / 2}`} fill="none" stroke={back.color} strokeWidth={2.5} strokeDasharray="4 16" className="flow-dash" style={{ animationDuration: `${0.4 + (back.latency[0] / 40)}s` }} />}
                {c.down > 0 && <path d={`M${colX.ctl + 92} ${y} C ${colX.ctl + 200} ${y}, ${colX.broker - 160} ${H / 2}, ${colX.broker - 70} ${H / 2}`} fill="none" stroke="#34d399" strokeWidth={2.5} strokeDasharray="4 16" style={{ animation: 'dashRev .6s linear infinite' }} />}
                <g transform={`translate(${colX.dev},${y})`}>
                  <rect x={-58} y={-20} width={116} height={40} rx={10} fill="var(--panel-solid)" stroke="var(--line2)" />
                  <text x={-48} y={-3} className="fill-[var(--ink)] text-[11px] font-semibold">{c.devs.length} devices</text>
                  <text x={-48} y={12} className="fill-[var(--muted)] text-[9.5px]">{c.devs.filter((d) => getDef(d.type).category === 'sensor').length} sensors · {c.devs.filter((d) => getDef(d.type).category === 'actuator').length} act.</text>
                </g>
                <g transform={`translate(${colX.ctl},${y})`} style={{ cursor: 'pointer' }}>
                  <rect x={-92} y={-22} width={184} height={44} rx={12} fill="var(--panel-solid)" stroke={busy ? field.color : 'var(--line2)'} strokeWidth={busy ? 1.6 : 1} style={{ filter: busy ? `drop-shadow(0 0 8px ${field.color}66)` : undefined, transition: 'all .3s' }} />
                  <circle cx={-76} cy={0} r={4} fill={now - c.last < 10000 ? '#34d399' : '#fb7185'} />
                  <text x={-64} y={-4} className="fill-[var(--ink)] text-[11px] font-semibold">{c.label.length > 26 ? c.label.slice(0, 25) + '…' : c.label}</text>
                  <text x={-64} y={11} className="fill-[var(--muted)] text-[9.5px] tnum">{bus.fieldProtocol} · ↑{c.up} ↓{c.down} · seen {c.last ? Math.round((now - c.last) / 1000) : '–'}s</text>
                </g>
              </g>
            );
          })}
          {/* broker */}
          <g transform={`translate(${colX.broker},${H / 2})`}>
            <circle r={78} fill={back.color} opacity={0.06} className="ping-loop" style={{ animationDuration: '3s' }} />
            <rect x={-70} y={-54} width={140} height={108} rx={20} fill="var(--panel-solid)" stroke={back.color} strokeWidth={1.8} />
            <foreignObject x={-14} y={-42} width={28} height={28}><div style={{ color: back.color }}><Icon name="radio-tower" size={28} /></div></foreignObject>
            <text y={4} textAnchor="middle" className="fill-[var(--ink)] text-[13px] font-semibold">{bus.backhaulProtocol === 'MQTT' ? 'MQTT Broker' : bus.backhaulProtocol}</text>
            <text y={20} textAnchor="middle" className="fill-[var(--muted)] text-[10px] tnum">{(recent.length / 1.2).toFixed(0)} msg/s</text>
            <text y={36} textAnchor="middle" className="fill-[var(--muted)] text-[10px]">{back.latency[0]}–{back.latency[1]} ms</text>
          </g>
          {/* apps */}
          {apps.map((a) => (
            <g key={a.id}>
              <path d={`M${colX.broker + 70} ${H / 2} C ${colX.broker + 150} ${H / 2}, ${colX.app - 160} ${a.y}, ${colX.app - 100} ${a.y}`} fill="none" stroke={a.id === 'dash' ? PROTOCOLS[bus.appProtocol]?.color ?? '#4ade80' : back.color} strokeOpacity={0.45} strokeWidth={1.6} />
              <path d={`M${colX.broker + 70} ${H / 2} C ${colX.broker + 150} ${H / 2}, ${colX.app - 160} ${a.y}, ${colX.app - 100} ${a.y}`} fill="none" stroke={a.id === 'dash' ? PROTOCOLS[bus.appProtocol]?.color ?? '#4ade80' : back.color} strokeWidth={2.5} strokeDasharray="4 18" className="flow-dash" style={{ animationDirection: a.id === 'engine' ? 'alternate' : 'normal' }} />
              <g transform={`translate(${colX.app},${a.y})`}>
                <rect x={-100} y={-30} width={200} height={60} rx={14} fill="var(--panel-solid)" stroke="var(--line2)" />
                <foreignObject x={-88} y={-12} width={24} height={24}><div className="text-accent"><Icon name={a.icon} size={22} /></div></foreignObject>
                <text x={-56} y={-3} className="fill-[var(--ink)] text-[12px] font-semibold">{a.label}</text>
                <text x={-56} y={13} className="fill-[var(--muted)] text-[9.5px]">{a.sub}</text>
              </g>
            </g>
          ))}
        </svg>
      </div>
      <div className="w-[320px] shrink-0 space-y-4 overflow-y-auto">
        <div className="glass space-y-3 rounded-2xl p-4">
          <div className="text-[13px] font-semibold">Protocol stack</div>
          <div className="text-[11.5px] text-muted">Protocol simulation is independent from device simulation — switching changes latency and visual flow, not behaviour.</div>
          {([['Field layer', 'fieldProtocol', 'field'], ['Backhaul', 'backhaulProtocol', 'backhaul'], ['App / UI', 'appProtocol', 'app']] as const).map(([l, k, layer]) => (
            <label key={k} className="block space-y-1">
              <span className="text-[11.5px] text-muted">{l}</span>
              <Select value={(bus as any)[k]} onChange={(v) => { (bus as any)[k] = v; engine.log('system', `${l} protocol → ${v}`, 'Network'); st.bump(); }} options={Object.entries(PROTOCOLS).filter(([, p]) => layer === 'field' ? p.layer === 'field' : layer === 'backhaul' ? p.layer !== 'field' : p.layer !== 'field').map(([kk, p]) => ({ value: kk, label: p.label }))} className="w-full" />
            </label>
          ))}
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl bg-ink/[0.04] p-2"><div className="text-[10px] text-muted">End-to-end latency</div><div className="tnum text-[15px] font-semibold">{field.latency[0] + back.latency[0]}–{field.latency[1] + back.latency[1]} ms</div></div>
            <div className="rounded-xl bg-ink/[0.04] p-2"><div className="text-[10px] text-muted">Messages total</div><div className="tnum text-[15px] font-semibold">{(bus.stats.up + bus.stats.down).toLocaleString()}</div></div>
          </div>
        </div>
        <div className="glass rounded-2xl p-4">
          <div className="mb-2 text-[13px] font-semibold">Topic scheme</div>
          <code className="block rounded-lg bg-ink/[0.05] p-2 font-mono text-[10.5px] leading-relaxed">twin/&lt;zone&gt;/&lt;location&gt;/&lt;device&gt;/telemetry<br />twin/&lt;zone&gt;/&lt;location&gt;/&lt;device&gt;/state<br />twin/&lt;zone&gt;/&lt;location&gt;/&lt;device&gt;/cmd<br />twin/&lt;zone&gt;/&lt;location&gt;/&lt;device&gt;/set ← control</code>
          <div className="mt-3 mb-1 text-[11.5px] text-muted">Latest payload</div>
          <pre className="max-h-48 overflow-auto rounded-lg bg-ink/[0.05] p-2 font-mono text-[10.5px]">{JSON.stringify(bus.messages[bus.messages.length - 1]?.payload ?? {}, null, 2)}</pre>
        </div>
        <div className="glass rounded-2xl p-4 text-[12px]">
          <div className="mb-2 text-[13px] font-semibold">Controllers</div>
          {ctlStats.map((c) => (
            <div key={c.id} className="flex items-center gap-2 py-1"><Dot tone={now - c.last < 10000 ? 'ok' : 'bad'} pulse={c.msgs.length > 0} /><span className="flex-1 truncate">{c.label}</span><span className="tnum text-muted">{c.devs.length}</span></div>
          ))}
          <span className="hidden">{homeRooms.length}</span>
        </div>
      </div>
    </div>
  );
}
