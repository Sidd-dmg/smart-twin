import { motion } from 'motion/react';
import { useEngine, useStore } from '../store/store';
import { HomePlan } from '../visuals/HomePlan';
import { SocietySection } from '../visuals/SocietySection';
import { Badge, Button, Icon, fmt, fmtInt, cx } from '../components/ui';
import { SCENARIOS } from '../core/engine/scenarios';
import { fmtClock } from '../core/engine/engine';

export function Overview() {
  const engine = useEngine();
  const st = useStore.getState();
  const W = engine.world;
  const devs = Object.values(W.devices);
  const rate = engine.bus.messages.filter((m) => Date.now() - m.ts < 5000).length / 5;
  const activeRules = engine.automations.filter((a) => a.enabled).length;
  const fired = engine.logs.filter((l) => l.kind === 'action').length;
  const alerts = engine.alerts.filter((a) => !a.ack);
  const aptFlow = W.society.apartments.reduce((s, a) => s + a.flow, 0);
  const featured = ['enter', 'heat', 'fire', 'tankLow', 'pumpFail', 'aptLeak'].map((id) => SCENARIOS.find((s) => s.id === id)!);
  const recent = [...engine.logs].reverse().filter((l) => ['action', 'rule', 'alert', 'scene', 'person'].includes(l.kind)).slice(0, 9);
  const stages = [
    { icon: 'radar', label: 'Sense', sub: `${devs.filter((d) => d.value !== undefined).length} sensors`, color: '#22d3ee' },
    { icon: 'radio-tower', label: 'Communicate', sub: `${rate.toFixed(0)} msg/s · ${engine.bus.backhaulProtocol}`, color: '#818cf8' },
    { icon: 'brain-circuit', label: 'Decide', sub: `${activeRules} rules · ${engine.sandbox.running.size} scripts`, color: '#f59e0b' },
    { icon: 'zap', label: 'Act', sub: `${fired} actions executed`, color: '#34d399' },
    { icon: 'gauge', label: 'Measure', sub: `${fmt(W.home.power / 1000, 1)} kW · ${fmt(aptFlow, 0)} L/min`, color: '#a78bfa' },
  ];
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1500px] space-y-5 p-6">
        {/* hero */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mb-2 flex items-center gap-2">
              <Badge tone="ok" dot>Simulation live · {fmtClock(W.clock)}</Badge>
              <Badge tone="accent">{devs.length} devices</Badge>
              {alerts.length > 0 && <Badge tone="bad" dot>{alerts.length} alerts</Badge>}
            </motion.div>
            <h1 className="text-[30px] leading-tight font-semibold tracking-tight">See your automation <span className="bg-gradient-to-r from-accent to-accent2 bg-clip-text text-transparent">think, decide and act</span>.</h1>
            <p className="mt-1.5 max-w-2xl text-[14px] text-muted">A live digital twin of a smart villa and a 36-apartment housing society. Every sensor, rule, pump and meter is simulated end-to-end — no hardware needed.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="lg" icon="pencil-ruler" onClick={() => st.go('designer')}>Design a system</Button>
            <Button variant="solid" size="lg" icon="play" onClick={() => { st.startScenario(SCENARIOS[0]); st.go('home'); }}>Start guided demo</Button>
          </div>
        </div>

        {/* pipeline */}
        <div className="glass relative grid grid-cols-5 overflow-hidden rounded-2xl">
          {stages.map((s, i) => (
            <div key={s.label} className="relative flex items-center gap-3 px-4 py-4">
              <div className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in oklab, ${s.color} 16%, transparent)`, color: s.color }}>
                <Icon name={s.icon} size={19} />
                <span className="absolute inset-0 rounded-xl" style={{ boxShadow: `0 0 0 1px ${s.color}55` }} />
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">{s.label}</div>
                <div className="truncate text-[11.5px] text-muted tnum">{s.sub}</div>
              </div>
              {i < stages.length - 1 && (
                <div className="absolute top-1/2 -right-3 z-10 h-px w-6 overflow-visible">
                  <div className="h-px w-full bg-line2" />
                  <motion.span className="absolute -top-[3px] h-[7px] w-[7px] rounded-full" style={{ background: s.color, boxShadow: `0 0 8px ${s.color}` }} animate={{ left: ['0%', '100%'], opacity: [0, 1, 0] }} transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.25, ease: 'easeInOut' }} />
                </div>
              )}
            </div>
          ))}
        </div>

        {/* twins */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <TwinCard title="Smart Home" sub="Villa · 7 rooms · 3 occupants" icon="house" onOpen={() => st.go('home')}
            stats={[['Indoor', `${(W.home.rooms.reduce((s, r) => s + r.env.temp, 0) / W.home.rooms.length).toFixed(1)}°C`], ['Power', `${fmt(W.home.power / 1000, 2)} kW`], ['Solar', `${fmt(W.home.solar / 1000, 1)} kW`], ['At home', `${W.home.people.filter((p) => p.room).length}`]]}>
            <HomePlan focusRoom={null} onRoom={() => {}} />
          </TwinCard>
          <TwinCard title="Smart Society" sub="Green Meadows · 3 towers · 36 flats" icon="building-2" onOpen={() => st.go('society')}
            stats={[['Storage', `${fmtInt(Object.values(W.society.tanks).reduce((s, t) => s + t.volume, 0) / 1000)} kL`], ['Draw', `${fmt(aptFlow, 0)} L/m`], ['Pumps', `${['pump.transfer_a', 'pump.transfer_b', 'pump.borewell'].filter((p) => W.devices[p]?.state.on).length} on`], ['Common', `${fmt(W.society.commonPowerKw, 1)} kW`]]}>
            <SocietySection />
          </TwinCard>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.4fr_1fr]">
          <div className="glass rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between"><div className="text-[14px] font-semibold">One-click demonstrations</div><Button size="sm" onClick={() => st.go('scenarios')}>All 12 scenarios →</Button></div>
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
              {featured.map((s, i) => (
                <motion.button key={s.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} whileHover={{ y: -2 }}
                  onClick={() => { st.startScenario(s); st.go(s.zone === 'home' ? 'home' : 'society'); }}
                  className="group rounded-xl border border-line bg-ink/[0.02] p-3 text-left transition hover:border-accent/50 hover:bg-accent/5">
                  <div className="flex items-center justify-between">
                    <div className={cx('grid h-8 w-8 place-items-center rounded-lg', s.zone === 'home' ? 'bg-accent/12 text-accent' : 'bg-water/12 text-water')}><Icon name={s.icon} size={16} /></div>
                    <Icon name="play" size={14} className="text-faint transition group-hover:text-accent" />
                  </div>
                  <div className="mt-2 text-[12.5px] leading-snug font-semibold">{s.title}</div>
                  <div className="mt-0.5 line-clamp-2 text-[11px] text-muted">{s.trigger}</div>
                </motion.button>
              ))}
            </div>
          </div>
          <div className="glass rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between"><div className="text-[14px] font-semibold">Live activity</div><Button size="sm" onClick={() => st.go('monitor')}>Open monitor →</Button></div>
            <div className="space-y-1.5">
              {recent.map((l) => (
                <motion.div key={l.id} layout initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} className="flex items-start gap-2.5 text-[12px]">
                  <span className="tnum mt-0.5 shrink-0 text-[10.5px] text-faint">{fmtClock(l.t)}</span>
                  <Icon name={{ action: 'zap', rule: 'workflow', alert: 'siren', scene: 'sparkles', person: 'user' }[l.kind as 'action'] ?? 'dot'} size={13} className={cx('mt-0.5 shrink-0', l.kind === 'alert' ? 'text-bad' : l.kind === 'action' ? 'text-ok' : l.kind === 'rule' ? 'text-warn' : 'text-accent')} />
                  <span className="min-w-0 flex-1"><span className="text-ink/90">{l.message}</span> <span className="text-faint">· {l.source}</span></span>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-4 pb-2 text-[11.5px] text-faint">
          <span><kbd className="rounded border border-line2 px-1.5">Space</kbd> pause / resume</span>
          <span><kbd className="rounded border border-line2 px-1.5">1–4</kbd> speed</span>
          <span><kbd className="rounded border border-line2 px-1.5">P</kbd> presentation mode</span>
          <span><kbd className="rounded border border-line2 px-1.5">Esc</kbd> close panels</span>
        </div>
      </div>
    </div>
  );
}

function TwinCard({ title, sub, icon, onOpen, stats, children }: { title: string; sub: string; icon: string; onOpen: () => void; stats: [string, string][]; children: React.ReactNode }) {
  return (
    <motion.div whileHover={{ y: -2 }} className="glass group relative cursor-pointer overflow-hidden rounded-2xl" onClick={onOpen}>
      <div className="flex items-center gap-3 px-4 pt-4">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-accent/12 text-accent"><Icon name={icon} size={18} /></div>
        <div className="flex-1"><div className="text-[15px] font-semibold">{title}</div><div className="text-[11.5px] text-muted">{sub}</div></div>
        <span className="flex items-center gap-1 text-[12px] font-medium text-accent opacity-70 transition group-hover:opacity-100">Open twin <Icon name="arrow-right" size={14} /></span>
      </div>
      <div className="pointer-events-none h-[300px] px-2">{children}</div>
      <div className="grid grid-cols-4 border-t border-line">
        {stats.map(([l, v]) => (
          <div key={l} className="border-r border-line px-4 py-2.5 last:border-0">
            <div className="text-[10.5px] text-muted uppercase tracking-wider">{l}</div>
            <div className="tnum text-[15px] font-semibold">{v}</div>
          </div>
        ))}
      </div>
    </motion.div>
  );
}
