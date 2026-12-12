import { useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useEngine, useStore } from '../store/store';
import { Badge, Button, Icon, Input, Toggle, cx } from '../components/ui';
import { bridge, connectBridge, disconnectBridge } from '../core/comms/mqttBridge';
import { defaultProjectData } from '../core/defaults';
import { resetWaterMemory } from '../core/engine/water';

function Section({ icon, title, sub, children }: { icon: string; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-2xl p-5">
      <div className="mb-4 flex items-start gap-3">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-accent/12 text-accent"><Icon name={icon} size={17} /></div>
        <div><div className="text-[14px] font-semibold">{title}</div>{sub && <div className="text-[12px] text-muted">{sub}</div>}</div>
      </div>
      {children}
    </motion.section>
  );
}

export function Settings() {
  const engine = useEngine();
  const st = useStore.getState();
  const { projects, currentProject, theme } = useStore();
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [url, setUrl] = useState('wss://test.mosquitto.org:8081/mqtt');
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [mirror, setMirror] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const t = engine.tariffs;

  const exportJson = () => {
    const name = projects.find((p) => p.id === currentProject)?.name ?? 'project';
    const blob = new Blob([JSON.stringify({ app: 'twinspace', version: 1, name, data: engine.serialize() }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name.replace(/\W+/g, '-').toLowerCase()}.twin.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const importJson = async (f: File) => {
    try {
      const j = JSON.parse(await f.text());
      const data = j.data ?? j;
      if (!data.world?.devices || !data.automations) throw new Error('Not a TwinSpace project file');
      st.importProject(j.name ? `${j.name} (imported)` : f.name.replace(/\..*$/, ''), data);
      engine.toast('success', 'Project imported', j.name ?? f.name);
    } catch (e: any) {
      engine.toast('critical', 'Import failed', String(e?.message ?? e));
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">Settings</h1>
        <p className="text-[13px] text-muted">Projects, appearance, tariffs and real-device connectivity.</p>
      </div>

      <Section icon="folder-open" title="Projects" sub="Each project keeps its own devices, rules, scripts and scenarios. Everything auto-saves in this browser.">
        <div className="space-y-1.5">
          {projects.map((p) => (
            <div key={p.id} className={cx('flex items-center gap-3 rounded-xl border px-3 py-2.5', p.id === currentProject ? 'border-accent/50 bg-accent/[0.06]' : 'border-line')}>
              <Icon name={p.id === currentProject ? 'folder-open' : 'folder'} size={16} className={p.id === currentProject ? 'text-accent' : 'text-muted'} />
              {editing === p.id ? (
                <Input autoFocus defaultValue={p.name} className="flex-1" onBlur={(e) => { st.renameProject(p.id, e.target.value || p.name); setEditing(null); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
              ) : (
                <div className="flex-1"><div className="text-[13px] font-medium">{p.name}</div><div className="text-[11px] text-faint">Saved {new Date(p.updated).toLocaleString()}</div></div>
              )}
              {p.id === currentProject ? <Badge tone="accent">open</Badge> : <Button size="sm" variant="soft" onClick={() => st.switchProject(p.id)}>Open</Button>}
              <Button size="sm" icon="pencil" title="Rename" onClick={() => setEditing(p.id)} />
              <Button size="sm" icon="trash-2" title="Delete" disabled={projects.length < 2} onClick={() => confirm(`Delete project “${p.name}”?`) && st.deleteProject(p.id)} />
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Input placeholder="New project name, e.g. Sharma Residence" value={newName} onChange={(e) => setNewName(e.target.value)} className="min-w-[240px] flex-1" />
          <Button variant="solid" icon="plus" onClick={() => { st.newProject(newName || 'New project', false); setNewName(''); }}>New from template</Button>
          <Button icon="copy" onClick={() => { st.newProject(newName || `${projects.find((p) => p.id === currentProject)?.name} copy`, true); setNewName(''); }}>Duplicate current</Button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
          <Button icon="download" onClick={exportJson}>Export project (.json)</Button>
          <Button icon="upload" onClick={() => fileRef.current?.click()}>Import project</Button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ''; }} />
          <div className="flex-1" />
          <Button icon="rotate-ccw" onClick={() => {
            if (!confirm('Restore this project to the factory demo? Your devices, rules and scripts in this project will be replaced.')) return;
            resetWaterMemory(); st.stopScenario(false); engine.load(defaultProjectData()); st.save(); st.bump(); engine.toast('info', 'Demo data restored');
          }}>Restore demo data</Button>
        </div>
      </Section>

      <Section icon="palette" title="Appearance">
        <div className="grid grid-cols-2 gap-3">
          {(['dark', 'light'] as const).map((th) => (
            <button key={th} onClick={() => st.setTheme(th)} className={cx('rounded-xl border p-3 text-left transition', theme === th ? 'border-accent ring-2 ring-accent/30' : 'border-line hover:border-line2')}>
              <div className={cx('mb-2 h-16 rounded-lg border', th === 'dark' ? 'border-white/10 bg-[#0b1018]' : 'border-black/10 bg-[#f4f6fa]')}>
                <div className="flex h-full gap-1.5 p-2"><div className={cx('w-6 rounded', th === 'dark' ? 'bg-white/10' : 'bg-black/10')} /><div className="flex-1 rounded bg-[#38bdf8]/30" /></div>
              </div>
              <div className="text-[13px] font-medium capitalize">{th}</div>
            </button>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between rounded-xl bg-ink/[0.03] px-3 py-2.5 text-[12.5px]"><span>Presentation mode hides navigation for client demos.</span><kbd className="rounded border border-line px-1.5 text-[11px]">P</kbd></div>
      </Section>

      <Section icon="indian-rupee" title="Tariffs" sub="Used for bills, savings and cost estimates across dashboards.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {([['electricity', 'Electricity / kWh'], ['water', 'Water / kL'], ['gas', 'Gas / m³'], ['solar', 'Solar credit / kWh']] as const).map(([k, l]) => (
            <label key={k} className="space-y-1"><span className="text-[11.5px] text-muted">{l}</span><Input type="number" step={0.5} value={t[k]} onChange={(e) => { t[k] = Number(e.target.value); st.bump(); }} className="w-full" /></label>
          ))}
          <label className="space-y-1"><span className="text-[11.5px] text-muted">Currency</span><Input value={t.currency} maxLength={3} onChange={(e) => { t.currency = e.target.value; st.bump(); }} className="w-full" /></label>
        </div>
      </Section>

      <Section icon="radio-tower" title="Real MQTT broker (optional)" sub="Mirror every simulated message to a broker over WebSockets, and accept commands from real ESP32s, Home Assistant or Node-RED on twin/+/+/+/set.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px_140px]">
          <label className="space-y-1"><span className="text-[11.5px] text-muted">Broker WebSocket URL</span><Input value={url} onChange={(e) => setUrl(e.target.value)} className="w-full font-mono" /></label>
          <label className="space-y-1"><span className="text-[11.5px] text-muted">Username</span><Input value={user} onChange={(e) => setUser(e.target.value)} className="w-full" /></label>
          <label className="space-y-1"><span className="text-[11.5px] text-muted">Password</span><Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} className="w-full" /></label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {bridge.status === 'disconnected' || bridge.status === 'error'
            ? <Button variant="solid" icon="plug" onClick={() => connectBridge(engine.bus, url, { username: user, password: pass, mirror }, () => st.bump())}>Connect</Button>
            : <Button icon="unplug" onClick={() => { disconnectBridge(engine.bus); st.bump(); }}>Disconnect</Button>}
          <span className="flex items-center gap-2 text-[12.5px]"><Toggle size="sm" on={mirror} onChange={setMirror} />Mirror simulated telemetry</span>
          <div className="flex-1" />
          <Badge tone={bridge.status === 'connected' ? 'ok' : bridge.status === 'error' ? 'bad' : bridge.status === 'connecting' ? 'warn' : 'neutral'} dot>{bridge.status}</Badge>
          {bridge.status === 'connected' && <span className="tnum text-[11.5px] text-muted">↑ {bridge.sent} · ↓ {bridge.received}</span>}
        </div>
        {bridge.error && <div className="mt-2 rounded-lg bg-bad/10 px-3 py-2 text-[12px] text-bad">{bridge.error}</div>}
        <div className="mt-3 rounded-xl bg-ink/[0.03] p-3 font-mono text-[11px] text-muted">
          <div>twin/&lt;zone&gt;/&lt;location&gt;/&lt;device&gt;/telemetry · state · cmd</div>
          <div>publish {'{"cmd":"turnOn"}'} → twin/home/living/living.main/set</div>
        </div>
      </Section>

      <Section icon="info" title="About">
        <div className="text-[12.5px] text-muted">TwinSpace runs entirely in the browser: physics, rules engine, sandboxed scripts and the MQTT simulation need no hardware or backend. Devices are plugins (<code className="text-ink">registerDevice</code>) so new sensor types slot in without touching the engine.</div>
      </Section>
    </div>
  );
}
