import { AnimatePresence, motion } from 'motion/react';
import { getDef } from '../core/devices/definitions';
import { useEngine, useStore } from '../store/store';
import { DeviceBody } from './DeviceControls';
import { Badge, Button, Icon, Input, Toggle, Dot } from './ui';

export function Inspector() {
  const engine = useEngine();
  const selected = useStore((s) => s.selected);
  const select = useStore((s) => s.select);
  const bump = useStore((s) => s.bump);
  const go = useStore((s) => s.go);
  const d = selected ? engine.world.devices[selected] : undefined;
  const def = d ? getDef(d.type) : undefined;
  const lastMsg = d ? [...engine.bus.messages].reverse().find((m) => m.deviceId === d.id) : undefined;
  const usedIn = d ? engine.automations.filter((a) => a.nodes.some((n) => n.data.params?.device === d.id)) : [];
  return (
    <AnimatePresence>
      {d && def && (
        <motion.aside
          key="insp"
          initial={{ x: 380, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 380, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 38 }}
          className="glass absolute top-3 right-3 bottom-3 z-40 flex w-[352px] flex-col overflow-hidden rounded-2xl"
        >
          <div className="flex items-start gap-3 border-b border-line p-4">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent"><Icon name={def.icon} size={20} /></div>
            <div className="min-w-0 flex-1">
              <Input value={d.name} onChange={(e) => { d.name = e.target.value; bump(); }} className="!h-7 w-full !border-transparent !bg-transparent !px-0 text-[15px] font-semibold hover:!border-line2" />
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <Badge>{def.name}</Badge>
                <Badge tone="accent">{d.location}</Badge>
              </div>
            </div>
            <Button size="sm" icon="x" onClick={() => select(null)} />
          </div>
          <div className="flex-1 space-y-5 overflow-y-auto p-4">
            <DeviceBody d={d} />
            <div className="space-y-2 rounded-xl border border-line p-3 text-[12px]">
              <div className="flex items-center justify-between"><span className="text-muted">Device ID</span><code className="font-mono text-[11px] text-accent">{d.id}</code></div>
              <div className="flex items-center justify-between"><span className="text-muted">Connectivity</span><span className="flex items-center gap-2"><Dot tone={d.online ? 'ok' : 'bad'} pulse={d.online} />{d.online ? 'Online' : 'Offline'}<Toggle size="sm" on={d.online} onChange={(v) => { d.online = v; engine.log('system', `${d.name} ${v ? 'back online' : 'went offline'}`, 'Operator', v ? 'success' : 'warning', { deviceId: d.id }); bump(); }} /></span></div>
              <div className="flex items-center justify-between"><span className="text-muted">Protocol</span><span>{engine.bus.fieldProtocol} → {engine.bus.backhaulProtocol}</span></div>
              <div className="flex items-center justify-between"><span className="text-muted">Last seen</span><span>{d.lastSeen ? `${Math.max(0, Math.round((Date.now() - d.lastSeen) / 1000))} s ago` : '—'}</span></div>
              <div className="text-muted">Topic</div>
              <code className="block break-all rounded-lg bg-ink/[0.04] p-2 font-mono text-[10.5px] text-ink/80">{`twin/${d.zone}/${d.location}/${d.id}/${def.category === 'actuator' ? 'state' : 'telemetry'}`}</code>
              {lastMsg && <pre className="max-h-32 overflow-auto rounded-lg bg-ink/[0.04] p-2 font-mono text-[10.5px] leading-relaxed text-ink/80">{JSON.stringify(lastMsg.payload, null, 2)}</pre>}
            </div>
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-muted">Used in automations</div>
              {usedIn.length ? usedIn.map((a) => (
                <button key={a.id} onClick={() => { useStore.setState({ route: 'automation' }); (window as any).__openFlow = a.id; go('automation'); }} className="mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] hover:bg-ink/5">
                  <Icon name="workflow" size={13} className="text-accent2" /><span className="flex-1 truncate">{a.name}</span>{a.enabled ? <Badge tone="ok">on</Badge> : <Badge>off</Badge>}
                </button>
              )) : <div className="text-[12px] text-faint">Not referenced by any visual flow.</div>}
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-line p-3">
            <span className="text-[11px] text-muted">{def.description}</span>
            <Button size="sm" variant="danger" icon="trash-2" onClick={() => { engine.removeDevice(d.id); select(null); bump(); }}>Remove</Button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
