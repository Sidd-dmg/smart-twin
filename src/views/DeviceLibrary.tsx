import { useState } from 'react';
import { motion } from 'motion/react';
import { useEngine, useStore } from '../store/store';
import { allDefs, getDef, SENSOR_GROUPS, ACTUATOR_GROUPS } from '../core/devices/definitions';
import { Badge, Button, Icon, Input, Select, Tabs, cx, Dot, Sparkline } from '../components/ui';
import { primaryText } from '../components/DeviceControls';
import { commandsFor } from '../core/engine/blocks';
import type { DeviceDefinition } from '../core/types';

export function DeviceLibrary() {
  const [tab, setTab] = useState<'catalog' | 'instances'>('catalog');
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-line px-5 py-2.5">
        <Tabs value={tab} onChange={setTab} items={[{ id: 'catalog', label: 'Catalogue', icon: 'library' }, { id: 'instances', label: 'Installed devices', icon: 'list' }]} />
        <span className="text-[12px] text-muted">{tab === 'catalog' ? 'Plugin-style definitions — metadata, capabilities, physics model and load model.' : 'Every registered device instance with live state. Click to inspect and control.'}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{tab === 'catalog' ? <Catalog /> : <Instances />}</div>
    </div>
  );
}

function Catalog() {
  const engine = useEngine();
  const [cat, setCat] = useState<'sensor' | 'actuator' | 'meter'>('sensor');
  const [adding, setAdding] = useState<DeviceDefinition | null>(null);
  const groups = cat === 'sensor' ? SENSOR_GROUPS : cat === 'actuator' ? ACTUATOR_GROUPS : ['Meters'];
  const count = (t: string) => Object.values(engine.world.devices).filter((d) => d.type === t).length;
  return (
    <div className="mx-auto max-w-[1400px] p-5">
      <div className="mb-4 flex items-center justify-between">
        <Tabs value={cat} onChange={setCat} items={[{ id: 'sensor', label: `Sensors (${allDefs().filter((d) => d.category === 'sensor').length})`, icon: 'radar' }, { id: 'actuator', label: `Actuators (${allDefs().filter((d) => d.category === 'actuator').length})`, icon: 'toggle-right' }, { id: 'meter', label: `Meters (${allDefs().filter((d) => d.category === 'meter').length})`, icon: 'gauge' }]} />
        <span className="text-[12px] text-muted">Tip: in <b>System Designer</b> you can drag these straight onto the floor plan.</span>
      </div>
      {groups.map((g) => (
        <div key={g} className="mb-6">
          <div className="mb-2.5 text-[12px] font-semibold tracking-wider text-muted uppercase">{g}</div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-4">
            {allDefs().filter((d) => d.category === cat && (d.group === g || cat === 'meter')).map((d, i) => (
              <motion.div key={d.type} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.02 }} className="glass group flex flex-col rounded-2xl p-4">
                <div className="flex items-start gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent transition group-hover:scale-105"><Icon name={d.icon} size={20} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold">{d.name}</div>
                    <div className="text-[11.5px] text-muted">{d.description}</div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {d.category === 'sensor' && <><Badge>{d.valueType === 'boolean' ? `${d.trueLabel} / ${d.falseLabel}` : `${d.range?.[0]}–${d.range?.[1]} ${d.unit}`}</Badge><Badge>every {d.defaultInterval}s</Badge>{d.measure && <Badge tone="accent">physics model</Badge>}</>}
                  {d.category === 'actuator' && commandsFor(d.capabilities ?? []).slice(0, 5).map((c) => <Badge key={c.cmd}>{c.cmd}</Badge>)}
                  {d.category === 'meter' && <><Badge>{d.meter!.rateUnit}</Badge><Badge>{d.meter!.unit}</Badge><Badge tone="accent">tariff: {d.meter!.tariffKey}</Badge></>}
                </div>
                <div className="mt-auto flex items-center justify-between pt-3">
                  <span className="text-[11px] text-faint">{count(d.type)} installed</span>
                  <Button size="sm" variant="soft" icon="plus" onClick={() => setAdding(d)}>Add</Button>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      ))}
      {adding && <AddDialog def={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

function AddDialog({ def, onClose }: { def: DeviceDefinition; onClose: () => void }) {
  const engine = useEngine();
  const st = useStore.getState();
  const rooms = engine.world.home.rooms;
  const [zone, setZone] = useState<'home' | 'society'>('home');
  const [loc, setLoc] = useState(rooms[0].id);
  const [name, setName] = useState(def.name);
  const [tank, setTank] = useState('oh_a');
  const locs = zone === 'home' ? rooms.map((r) => ({ value: r.id, label: r.name })) : ['Plant room', 'Clubhouse', 'Landscape', 'Main gate', ...engine.world.society.apartments.map((a) => a.id)].map((x) => ({ value: x, label: x }));
  const add = () => {
    const r = rooms.find((x) => x.id === loc);
    const pos = zone === 'home' && r ? { x: Math.round(r.x + 40 + Math.random() * (r.w - 80)), y: Math.round(r.y + 50 + Math.random() * (r.h - 100)) } : undefined;
    const d = engine.addDevice(def.type, zone, loc, pos, name);
    if (def.type === 'water_level' || def.type === 'float_switch') d.bind = { tank: zone === 'home' ? 'home' : tank, at: '95' };
    if (def.type === 'water_meter' && zone === 'society' && /^[ABC]-\d+$/.test(loc)) d.bind = { apartment: loc };
    st.select(d.id);
    st.bump();
    engine.toast('success', 'Device registered', `${name} · ${d.id}`);
    onClose();
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="glass w-[420px] space-y-3 rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-accent/12 text-accent"><Icon name={def.icon} size={20} /></div><div><div className="text-[15px] font-semibold">Add {def.name}</div><div className="text-[12px] text-muted">{def.description}</div></div></div>
        <label className="block space-y-1"><span className="text-[12px] text-muted">Name</span><Input value={name} onChange={(e) => setName(e.target.value)} className="w-full" /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1"><span className="text-[12px] text-muted">Zone</span><Select value={zone} onChange={(v) => { setZone(v as any); setLoc(v === 'home' ? rooms[0].id : 'Plant room'); }} options={[{ value: 'home', label: 'Smart Home' }, { value: 'society', label: 'Smart Society' }]} className="w-full" /></label>
          <label className="space-y-1"><span className="text-[12px] text-muted">Location</span><Select value={loc} onChange={setLoc} options={locs} className="w-full" /></label>
        </div>
        {zone === 'society' && (def.type === 'water_level' || def.type === 'float_switch') && (
          <label className="block space-y-1"><span className="text-[12px] text-muted">Tank</span><Select value={tank} onChange={setTank} options={Object.values(engine.world.society.tanks).map((t) => ({ value: t.id, label: t.name }))} className="w-full" /></label>
        )}
        <div className="flex justify-end gap-2 pt-2"><Button onClick={onClose}>Cancel</Button><Button variant="solid" icon="plus" onClick={add}>Register device</Button></div>
      </motion.div>
    </div>
  );
}

function Instances() {
  const engine = useEngine();
  const st = useStore.getState();
  const [q, setQ] = useState('');
  const [zone, setZone] = useState<'all' | 'home' | 'society'>('all');
  const [cat, setCat] = useState<'all' | 'sensor' | 'actuator' | 'meter'>('all');
  const list = Object.values(engine.world.devices).filter((d) => (zone === 'all' || d.zone === zone) && (cat === 'all' || getDef(d.type).category === cat) && (d.name + d.id + d.location).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input placeholder="Search name, ID or location…" value={q} onChange={(e) => setQ(e.target.value)} className="w-72" />
        <Tabs size="sm" value={zone} onChange={setZone} items={[{ id: 'all', label: 'All' }, { id: 'home', label: 'Home' }, { id: 'society', label: 'Society' }]} />
        <Tabs size="sm" value={cat} onChange={setCat} items={[{ id: 'all', label: 'All types' }, { id: 'sensor', label: 'Sensors' }, { id: 'actuator', label: 'Actuators' }, { id: 'meter', label: 'Meters' }]} />
        <span className="ml-auto text-[12px] text-muted">{list.length} devices</span>
      </div>
      <div className="glass overflow-hidden rounded-2xl">
        <div className="grid grid-cols-[28px_1.6fr_1.4fr_1fr_1fr_120px_70px] gap-3 border-b border-line bg-ink/[0.03] px-4 py-2 text-[11px] font-semibold text-muted">
          <span /><span>Device</span><span>ID</span><span>Location</span><span>Reading / state</span><span>Trend</span><span>Status</span>
        </div>
        <div className="max-h-[calc(100vh-230px)] overflow-y-auto">
          {list.map((d) => {
            const def = getDef(d.type);
            const p = primaryText(d);
            return (
              <button key={d.id} onClick={() => st.select(d.id)} className="grid w-full grid-cols-[28px_1.6fr_1.4fr_1fr_1fr_120px_70px] items-center gap-3 border-b border-line px-4 py-2 text-left text-[12.5px] last:border-0 hover:bg-ink/[0.03]">
                <Icon name={def.icon} size={15} className="text-accent" />
                <span className="min-w-0"><span className="block truncate font-medium">{d.name}</span><span className="block text-[10.5px] text-faint">{def.name}</span></span>
                <code className="truncate font-mono text-[11px] text-muted">{d.id}</code>
                <span className="truncate text-muted">{d.location}</span>
                <span className="tnum font-medium" style={{ color: p.tone }}>{p.text} <span className="text-[11px] font-normal text-muted">{p.unit}</span></span>
                <span>{d.history.length > 2 ? <Sparkline data={d.history.slice(-40)} height={22} color={p.tone ?? 'var(--accent)'} /> : <span className="text-faint">—</span>}</span>
                <span className={cx('flex items-center gap-1.5 text-[11px]', d.online ? 'text-ok' : 'text-bad')}><Dot tone={d.online ? 'ok' : 'bad'} />{d.online ? 'online' : 'offline'}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
