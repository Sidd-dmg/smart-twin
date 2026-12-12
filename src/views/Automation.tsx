import { useCallback, useEffect, useMemo, useRef, useState, memo } from 'react';
import {
  ReactFlow, ReactFlowProvider, Background, Controls, MiniMap, Handle, Position, useReactFlow, addEdge,
  type Node, type Edge, type NodeProps, type Connection, BackgroundVariant,
} from '@xyflow/react';
import { motion, AnimatePresence } from 'motion/react';
import Editor, { loader, type Monaco } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker?worker';
import tsWorker from 'monaco-editor/languages/features/typescript/ts.worker?worker';
import { useEngine, useStore } from '../store/store';
import { BLOCKS, BLOCK_MAP, commandsFor, type BlockSpec } from '../core/engine/blocks';
import { getDef } from '../core/devices/definitions';
import { flowToCode } from '../core/engine/codegen';
import type { Automation, FlowNode, Script } from '../core/types';
import { Badge, Button, Icon, Input, Select, Tabs, Toggle, cx, fmt, Empty } from '../components/ui';
import { fmtClock } from '../core/engine/engine';

(self as any).MonacoEnvironment = {
  getWorker(_: string, label: string) {
    if (label === 'typescript' || label === 'javascript') return new tsWorker();
    return new editorWorker();
  },
};
loader.config({ monaco });

export default function AutomationStudio() {
  const [mode, setMode] = useState<'visual' | 'code'>('visual');
  const [codeSeed, setCodeSeed] = useState<string | null>(null);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <Tabs value={mode} onChange={setMode} items={[{ id: 'visual', label: 'Visual logic', icon: 'workflow' }, { id: 'code', label: 'Code editor', icon: 'code-xml' }]} />
        <span className="text-[12px] text-muted">{mode === 'visual' ? 'Drag blocks, connect handles, edit properties — rules evaluate live every tick.' : 'JavaScript automation API, executed in an isolated Web Worker sandbox.'}</span>
      </div>
      <div className="min-h-0 flex-1">
        {mode === 'visual' ? (
          <ReactFlowProvider><VisualStudio onToCode={(code) => { setCodeSeed(code); setMode('code'); }} /></ReactFlowProvider>
        ) : <CodeStudio seed={codeSeed} clearSeed={() => setCodeSeed(null)} />}
      </div>
    </div>
  );
}

// ═══════════════════════ VISUAL ═══════════════════════════════════════════

function VisualStudio({ onToCode }: { onToCode: (code: string) => void }) {
  const engine = useEngine();
  const st = useStore.getState();
  const [flowId, setFlowId] = useState<string>(() => (window as any).__openFlow ?? engine.automations[0]?.id);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [selEdges, setSelEdges] = useState<Set<string>>(new Set());
  const rf = useReactFlow();
  const wrap = useRef<HTMLDivElement>(null);
  const a = engine.automations.find((x) => x.id === flowId) ?? engine.automations[0];
  useEffect(() => { (window as any).__openFlow = undefined; }, []);
  useEffect(() => { setSel(new Set()); const fit = () => rf.fitView({ padding: 0.18, maxZoom: 1.05, duration: 350 }); const a = setTimeout(fit, 150), b = setTimeout(fit, 700); return () => { clearTimeout(a); clearTimeout(b); }; }, [flowId]);

  const rt = a ? engine.runtime[a.id] ?? {} : {};
  const nodes: Node[] = a ? a.nodes.map((n) => ({ ...n, data: { ...n.data, flowId: a.id }, selected: sel.has(n.id) })) : [];
  const edges: Edge[] = a ? a.edges.map((e) => {
    const r = rt[e.source];
    const v = r?.outputs?.[e.sourceHandle ?? 'out'] ?? r?.value;
    const on = a.enabled && (typeof v === 'boolean' ? v : false);
    const isNum = typeof v === 'number';
    return {
      ...e, selected: selEdges.has(e.id), animated: on || isNum,
      style: { stroke: on ? '#34d399' : isNum ? 'var(--accent)' : 'var(--line2)', strokeWidth: on ? 2.6 : 2, filter: on ? 'drop-shadow(0 0 4px #34d39988)' : undefined },
    } as Edge;
  }) : [];

  const strip = (ns: Node[]): FlowNode[] => ns.map((n) => ({ id: n.id, type: 'block', position: n.position, ...(n.measured ? { measured: n.measured } : {}), data: { kind: (n.data as any).kind, params: (n.data as any).params, label: (n.data as any).label } }) as FlowNode);
  const onNodesChange = useCallback((changes: any) => {
    if (!a) return;
    const next: Node[] = changes.applyTo(nodes);
    a.nodes = strip(next);
    setSel(new Set(next.filter((n) => n.selected).map((n) => n.id)));
    const ids = new Set(a.nodes.map((n) => n.id));
    a.edges = a.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
    st.bump();
  }, [a, nodes]);
  const onEdgesChange = useCallback((changes: any) => {
    if (!a) return;
    const next: Edge[] = changes.applyTo(edges);
    a.edges = next.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? null, targetHandle: e.targetHandle ?? null }));
    setSelEdges(new Set(next.filter((e) => e.selected).map((e) => e.id)));
    st.bump();
  }, [a, edges]);
  const onConnect = useCallback((c: Connection) => {
    if (!a) return;
    const tgt = a.nodes.find((n) => n.id === c.target);
    const spec = tgt && BLOCK_MAP[tgt.data.kind];
    const multi = spec?.inputs.find((i) => i.id === (c.targetHandle ?? 'in'))?.multi;
    let list = a.edges;
    if (!multi) list = list.filter((e) => !(e.target === c.target && (e.targetHandle ?? 'in') === (c.targetHandle ?? 'in')));
    const next = addEdge({ ...c, id: `e${Date.now()}` } as any, list as any) as any[];
    a.edges = next.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? null, targetHandle: e.targetHandle ?? null }));
    st.bump();
  }, [a]);

  const addBlock = (kind: string, pos?: { x: number; y: number }) => {
    if (!a) return;
    const spec = BLOCK_MAP[kind];
    const params: Record<string, any> = {};
    for (const p of spec.params) if (p.default !== undefined) params[p.key] = p.default;
    if (kind === 'sensor') params.device = 'living.temp';
    if (kind === 'action') { params.device = 'living.main'; params.command = 'turnOn'; }
    if (kind === 'device') { params.device = 'living.main'; params.prop = 'on'; }
    const id = `n${Date.now().toString(36)}`;
    const center = rf.screenToFlowPosition({ x: (wrap.current?.getBoundingClientRect().left ?? 0) + 300, y: (wrap.current?.getBoundingClientRect().top ?? 0) + 200 });
    a.nodes = [...a.nodes, { id, type: 'block', position: pos ?? center, data: { kind, params } }];
    setSel(new Set([id]));
    st.bump();
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const kind = e.dataTransfer.getData('text/block');
    if (!kind) return;
    addBlock(kind, rf.screenToFlowPosition({ x: e.clientX - 90, y: e.clientY - 30 }));
  };

  const newFlow = (zone: 'home' | 'society') => {
    const id = `flow_${Date.now().toString(36)}`;
    engine.automations.push({ id, name: 'New automation', description: 'Describe what this rule does', zone, enabled: true, nodes: [], edges: [] });
    setFlowId(id);
    st.bump();
  };

  const selectedNode = a?.nodes.find((n) => sel.has(n.id));
  const logs = engine.logs.filter((l) => l.kind === 'rule' && a && l.source === a.name).slice(-60).reverse();

  return (
    <div className="flex h-full">
      {/* left: flows + palette */}
      <div className="flex w-[264px] shrink-0 flex-col border-r border-line bg-bg2/40">
        <div className="flex items-center justify-between px-3 pt-3 pb-2">
          <span className="text-[11px] font-semibold tracking-wider text-muted uppercase">Automations</span>
          <Button size="sm" icon="plus" variant="soft" onClick={() => newFlow('home')}>New</Button>
        </div>
        <div className="max-h-[42%] space-y-0.5 overflow-y-auto px-2">
          {engine.automations.map((f) => {
            const fired = Object.values(engine.runtime[f.id] ?? {}).some((r) => r.firedAt && Date.now() - r.firedAt < 1500);
            return (
              <div key={f.id} role="button" onClick={() => setFlowId(f.id)} className={cx('flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2', f.id === a?.id ? 'bg-ink/[0.07] ring-1 ring-line' : 'hover:bg-ink/[0.04]')}>
                <span className={cx('h-2 w-2 shrink-0 rounded-full transition', fired ? 'bg-ok shadow-[0_0_10px_var(--ok)]' : f.enabled ? 'bg-ok/40' : 'bg-faint')} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] font-medium">{f.name}</div>
                  <div className="text-[10.5px] text-muted">{f.nodes.length} blocks · {f.zone}</div>
                </div>
                <span onClick={(e) => e.stopPropagation()}><Toggle size="sm" on={f.enabled} onChange={(v) => { f.enabled = v; engine.runtime[f.id] = {}; engine.log('system', `Automation “${f.name}” ${v ? 'enabled' : 'disabled'}`, 'Studio'); st.bump(); }} /></span>
              </div>
            );
          })}
        </div>
        <div className="mt-2 border-t border-line px-3 pt-3 pb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">Blocks</div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-3">
          {(['Inputs', 'Conditions', 'Logic', 'Actions'] as const).map((g) => (
            <div key={g}>
              <div className="mb-1 text-[10.5px] font-semibold text-faint">{g}</div>
              <div className="grid grid-cols-2 gap-1">
                {BLOCKS.filter((b) => b.group === g).map((b) => (
                  <div key={b.kind} draggable onDragStart={(e) => e.dataTransfer.setData('text/block', b.kind)} onDoubleClick={() => addBlock(b.kind)} title={`${b.help}\n(drag onto canvas or double-click)`}
                    className="flex cursor-grab items-center gap-1.5 rounded-lg border border-line bg-ink/[0.02] px-2 py-1.5 text-[11.5px] font-medium transition hover:border-line2 active:cursor-grabbing">
                    <Icon name={b.icon} size={13} style={{ color: b.color }} />{b.label}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      {/* canvas */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {a ? (
          <>
            <div className="flex items-center gap-2 border-b border-line px-4 py-2">
              <div className="min-w-0 flex-1">
                <input value={a.name} onChange={(e) => { a.name = e.target.value; st.bump(); }} className="w-full bg-transparent text-[14px] font-semibold outline-none" />
                <input value={a.description ?? ''} onChange={(e) => { a.description = e.target.value; st.bump(); }} className="w-full bg-transparent text-[11.5px] text-muted outline-none" />
              </div>
              <Select value={a.zone} onChange={(v) => { a.zone = v as any; st.bump(); }} options={[{ value: 'home', label: 'Home' }, { value: 'society', label: 'Society' }]} />
              <Badge tone={a.enabled ? 'ok' : 'neutral'} dot>{a.enabled ? 'Live' : 'Disabled'}</Badge>
              <Button size="sm" variant="outline" icon="code-xml" onClick={() => onToCode(flowToCode(a))} title="Generate equivalent sandbox code">To code</Button>
              <Button size="sm" variant="ghost" icon="copy" onClick={() => { const c = structuredClone(a); c.id = `flow_${Date.now().toString(36)}`; c.name += ' (copy)'; c.enabled = false; engine.automations.push(c); setFlowId(c.id); st.bump(); }} title="Duplicate" />
              <Button size="sm" variant="ghost" icon="trash-2" onClick={() => { engine.automations = engine.automations.filter((x) => x.id !== a.id); setFlowId(engine.automations[0]?.id); st.bump(); }} title="Delete flow" />
            </div>
            <div ref={wrap} className="relative min-h-0 flex-1" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
              <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
                fitView fitViewOptions={{ padding: 0.18, maxZoom: 1.05 }} minZoom={0.3} maxZoom={1.8} deleteKeyCode={['Delete', 'Backspace']}
                defaultEdgeOptions={{ type: "default" }}>
                <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--line2)" />
                <Controls showInteractive={false} position="bottom-left" />
                <MiniMap position="bottom-right" style={{ width: 150, height: 96 }} pannable zoomable nodeColor={(n) => BLOCK_MAP[(n.data as any).kind]?.color ?? '#888'} maskColor="rgba(0,0,0,0.25)" />
              </ReactFlow>
              {!a.nodes.length && <div className="pointer-events-none absolute inset-0 grid place-items-center"><Empty icon="mouse-pointer-2" title="Drag blocks here" sub="Start with a Sensor input, add a Condition, and finish with an Action. Connect handles left → right." /></div>}
              {!a.enabled && <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-warn/15 px-3 py-1 text-[12px] font-medium text-warn">Flow disabled — enable it to run</div>}
            </div>
            <LogPanel logs={logs} />
          </>
        ) : <Empty icon="workflow" title="No automations" sub="Create one to get started." />}
      </div>
      {/* properties */}
      <AnimatePresence>
        {a && selectedNode && (
          <motion.div initial={{ width: 0, opacity: 0 }} animate={{ width: 300, opacity: 1 }} exit={{ width: 0, opacity: 0 }} className="shrink-0 overflow-hidden border-l border-line bg-bg2/40">
            <NodeProps2 a={a} node={selectedNode} onDelete={() => { a.nodes = a.nodes.filter((n) => n.id !== selectedNode.id); a.edges = a.edges.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id); setSel(new Set()); st.bump(); }} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function LogPanel({ logs }: { logs: { id: number; t: number; real: number; message: string; level?: string }[] }) {
  const [open, setOpen] = useState(true);
  return (
    <div className={cx('border-t border-line bg-bg2/50 transition-all', open ? 'h-40' : 'h-9')}>
      <button onClick={() => setOpen(!open)} className="flex h-9 w-full items-center gap-2 px-4 text-[11px] font-semibold tracking-wider text-muted uppercase">
        <Icon name="terminal" size={13} />Execution log<Badge className="ml-1">{logs.length}</Badge><Icon name={open ? 'chevron-down' : 'chevron-up'} size={13} className="ml-auto" />
      </button>
      {open && (
        <div className="h-[calc(100%-36px)] overflow-y-auto px-4 pb-2 font-mono text-[11.5px]">
          {logs.length ? logs.map((l) => (
            <motion.div key={l.id} initial={{ opacity: 0, x: -6, backgroundColor: 'rgba(52,211,153,0.15)' }} animate={{ opacity: 1, x: 0, backgroundColor: 'rgba(52,211,153,0)' }} transition={{ duration: 1.2 }} className="flex gap-3 rounded px-1 py-0.5">
              <span className="text-faint">{new Date(l.real).toLocaleTimeString()}</span>
              <span className="text-muted">sim {fmtClock(l.t)}</span>
              <span className={l.level === 'warning' ? 'text-warn' : l.level === 'success' ? 'text-ok' : 'text-ink'}>{l.message}</span>
            </motion.div>
          )) : <div className="py-3 text-muted">No executions yet. Change a sensor (click it on the floor plan) or move a person to trigger this flow.</div>}
        </div>
      )}
    </div>
  );
}

// ── custom node ──────────────────────────────────────────────────────────────

const BlockNode = memo(function BlockNode({ id, data, selected }: NodeProps) {
  const engine = useEngine();
  const d = data as any;
  const spec: BlockSpec = BLOCK_MAP[d.kind];
  if (!spec) return null;
  const a = engine.automations.find((x) => x.id === d.flowId);
  const r = engine.runtime[d.flowId]?.[id];
  const live = a?.enabled;
  const v = r?.value;
  const p = d.params ?? {};
  const fired = r?.firedAt && Date.now() - r.firedAt < 1600;
  const isTrue = live && v === true;
  const isAction = spec.group === 'Actions';
  const dev = p.device ? engine.world.devices[p.device] : undefined;
  let summary: React.ReactNode = null;
  switch (d.kind) {
    case 'sensor': case 'device': summary = <><div className="truncate font-medium text-ink">{dev?.name ?? <span className="text-bad">missing {p.device}</span>}</div><div className="font-mono text-[10px] text-faint">{p.device}{d.kind === 'device' ? `.${p.prop}` : ''}</div></>; break;
    case 'compare': summary = <div className="font-mono text-[12px]">A {p.op} {a?.edges.some((e) => e.target === id && e.targetHandle === 'b') ? 'B' : p.value}</div>; break;
    case 'between': summary = <div className="font-mono text-[12px]">{p.min} ≤ x ≤ {p.max}</div>; break;
    case 'stays': summary = <div><div className="text-[12px]">for <b>{p.minutes}</b> sim min</div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink/10"><div className="h-full rounded-full bg-accent2 transition-all" style={{ width: `${((r?.outputs as any)?.progress ?? 0) * 100}%` }} /></div></div>; break;
    case 'hysteresis': summary = <div className="font-mono text-[11.5px]">{p.mode === 'below' ? `ON < ${p.low} · OFF > ${p.high}` : `ON > ${p.high} · OFF < ${p.low}`}</div>; break;
    case 'time': summary = <div className="font-mono text-[12px]">{fmtClock(engine.world.clock)}</div>; break;
    case 'switch': summary = <div className="flex items-center justify-between text-[12px]"><span>{p.on ? 'ON' : 'OFF'}</span><Toggle size="sm" on={!!p.on} onChange={(x) => { p.on = x; useStore.getState().bump(); }} /></div>; break;
    case 'number': summary = <div className="font-mono text-[13px]">{p.value}</div>; break;
    case 'action': summary = <><div className="truncate font-medium text-ink">{dev?.name ?? <span className="text-bad">missing device</span>}</div><div className="font-mono text-[10.5px] text-accent">{p.command}{p.value !== undefined && p.value !== '' ? `(${p.value})` : '()'}</div></>; break;
    case 'alert': case 'notify': summary = <div className="line-clamp-2 text-[11.5px]">{p.message}</div>; break;
    case 'scene': summary = <div className="text-[12px]">{p.scene}</div>; break;
  }
  return (
    <div className={cx('relative w-[196px] rounded-2xl border bg-panel-solid shadow-lg transition-all duration-300', selected ? 'border-accent' : 'border-line2')}
      style={{ boxShadow: isTrue || fired ? `0 0 0 1px ${spec.color}, 0 0 24px -4px ${spec.color}` : undefined }}>
      {fired && <span className="pointer-events-none absolute -inset-1 animate-ping rounded-2xl border-2" style={{ borderColor: spec.color, animationIterationCount: 1, animationDuration: '1s' }} />}
      <div className="flex items-center gap-2 rounded-t-2xl px-3 py-2" style={{ background: `color-mix(in oklab, ${spec.color} ${isTrue ? 26 : 12}%, transparent)` }}>
        <Icon name={spec.icon} size={14} style={{ color: spec.color }} />
        <span className="text-[12px] font-semibold">{spec.label}</span>
        <span className="ml-auto">
          {!live ? <span className="text-[10px] text-faint">idle</span> : v === undefined ? <span className="text-[10px] text-faint">—</span> : typeof v === 'boolean' ? (
            <span className={cx('rounded-full px-1.5 py-0.5 text-[9.5px] font-bold', v ? 'bg-ok/20 text-ok' : 'bg-ink/10 text-muted')}>{v ? 'TRUE' : 'FALSE'}</span>
          ) : <span className="tnum rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] font-bold text-accent">{fmt(Number(v), Math.abs(Number(v)) < 10 ? 1 : 0)}{dev && getDef(dev.type).unit ? ` ${getDef(dev.type).unit}` : ''}</span>}
        </span>
      </div>
      <div className="min-h-[34px] px-3 py-2 text-[11.5px] text-muted">{summary}</div>
      {isAction && r && r.fires > 0 && <div className="border-t border-line px-3 py-1 text-[10px] text-muted">executed {r.fires}× {fired && <span className="font-semibold text-ok">· now ✓</span>}</div>}
      {spec.inputs.map((h, i) => (
        <Handle key={h.id} type="target" position={Position.Left} id={h.id} style={{ top: spec.inputs.length > 1 ? 38 + i * 24 : '50%', background: spec.color }}>
          {h.label && <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[9px] font-bold text-faint">{h.label}</span>}
        </Handle>
      ))}
      {spec.outputs.map((h, i) => (
        <Handle key={h.id} type="source" position={Position.Right} id={h.id} style={{ top: spec.outputs.length > 1 ? 38 + i * 26 : '50%', background: spec.color }}>
          {h.label && <span className={cx('pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[9.5px] font-bold', r?.outputs?.[h.id] ? 'text-ok' : 'text-faint')}>{h.label}</span>}
        </Handle>
      ))}
    </div>
  );
});

const nodeTypes = { block: BlockNode };

function DevicePicker({ value, onChange, filter }: { value: string; onChange: (v: string) => void; filter?: 'sensor' | 'actuator' | 'any' }) {
  const engine = useEngine();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const list = Object.values(engine.world.devices).filter((d) => {
    const c = getDef(d.type).category;
    if (filter === 'sensor' && c === 'actuator') return false;
    if (filter === 'actuator' && c !== 'actuator') return false;
    return (d.name + d.id).toLowerCase().includes(q.toLowerCase());
  });
  const cur = engine.world.devices[value];
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="flex h-9 w-full items-center gap-2 rounded-lg border border-line2 bg-panel-solid px-2.5 text-left text-[12.5px]">
        {cur ? <><Icon name={getDef(cur.type).icon} size={14} className="text-accent" /><span className="flex-1 truncate">{cur.name}</span></> : <span className="flex-1 text-bad">Select device…</span>}
        <Icon name="chevrons-up-down" size={13} className="text-muted" />
      </button>
      {open && (
        <div className="glass absolute z-50 mt-1 w-full rounded-xl p-1.5">
          <Input autoFocus placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} className="mb-1 w-full" />
          <div className="max-h-64 overflow-y-auto">
            {list.slice(0, 120).map((d) => (
              <button key={d.id} onClick={() => { onChange(d.id); setOpen(false); }} className={cx('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] hover:bg-ink/5', d.id === value && 'text-accent')}>
                <Icon name={getDef(d.type).icon} size={13} className="shrink-0" />
                <span className="min-w-0 flex-1"><span className="block truncate">{d.name}</span><span className="block truncate font-mono text-[10px] text-faint">{d.id}</span></span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function NodeProps2({ a, node, onDelete }: { a: Automation; node: FlowNode; onDelete: () => void }) {
  const engine = useEngine();
  const st = useStore.getState();
  const spec = BLOCK_MAP[node.data.kind];
  const p = node.data.params;
  const set = (k: string, v: any) => { p[k] = v; engine.runtime[a.id] && delete engine.runtime[a.id][node.id]; st.bump(); };
  const dev = p.device ? engine.world.devices[p.device] : undefined;
  return (
    <div className="flex h-full w-[300px] flex-col">
      <div className="flex items-center gap-2 border-b border-line p-4">
        <div className="grid h-8 w-8 place-items-center rounded-lg" style={{ background: `color-mix(in oklab, ${spec.color} 18%, transparent)`, color: spec.color }}><Icon name={spec.icon} size={16} /></div>
        <div className="flex-1"><div className="text-[13px] font-semibold">{spec.label}</div><div className="text-[11px] text-muted">{spec.group}</div></div>
        <Button size="sm" variant="danger" icon="trash-2" onClick={onDelete} />
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div className="text-[12px] leading-relaxed text-muted">{spec.help}</div>
        {spec.params.map((pp) => {
          if (pp.key === 'value' && node.data.kind === 'action') {
            const cmd = commandsFor(dev ? getDef(dev.type).capabilities ?? [] : []).find((c) => c.cmd === p.command);
            if (!cmd?.needsValue && p.command !== 'setColor') return null;
          }
          return (
            <label key={pp.key} className="block space-y-1.5">
              <span className="text-[11.5px] font-medium text-muted">{pp.label}</span>
              {pp.type === 'device' && <DevicePicker value={p[pp.key]} onChange={(v) => { set(pp.key, v); if (node.data.kind === 'action') { const cmds = commandsFor(getDef(engine.world.devices[v].type).capabilities ?? []); if (!cmds.some((c) => c.cmd === p.command)) set('command', cmds[0]?.cmd); } }} filter={pp.filter} />}
              {pp.type === 'number' && <Input type="number" value={p[pp.key] ?? ''} onChange={(e) => set(pp.key, e.target.value === '' ? '' : Number(e.target.value))} className="w-full" />}
              {pp.type === 'text' && <Input value={p[pp.key] ?? ''} onChange={(e) => set(pp.key, e.target.value)} className="w-full" />}
              {pp.type === 'boolean' && <div><Toggle on={!!p[pp.key]} onChange={(v) => set(pp.key, v)} /></div>}
              {pp.type === 'select' && <Select value={String(p[pp.key] ?? pp.default)} onChange={(v) => set(pp.key, v)} options={pp.options ?? []} className="w-full" />}
              {pp.type === 'command' && <Select value={p.command ?? ''} onChange={(v) => set('command', v)} options={commandsFor(dev ? getDef(dev.type).capabilities ?? [] : []).map((c) => ({ value: c.cmd, label: c.label }))} className="w-full" />}
              {pp.type === 'deviceProp' && <Select value={p.prop ?? 'on'} onChange={(v) => set('prop', v)} options={dev ? Object.keys(dev.state).filter((k) => !k.startsWith('_')) : ['on']} className="w-full" />}
            </label>
          );
        })}
        {dev && (
          <div className="rounded-xl border border-line p-3 text-[11.5px]">
            <div className="mb-1 font-medium">Live device</div>
            <div className="text-muted">{dev.name}</div>
            <div className="font-mono text-[10.5px] text-faint">{dev.id}</div>
            <Button size="sm" variant="soft" icon="external-link" className="mt-2" onClick={() => st.select(dev.id)}>Open inspector</Button>
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════ CODE ═════════════════════════════════════════════

function apiTypes(ids: { sensors: string[]; actuators: string[]; all: string[] }) {
  const u = (l: string[]) => (l.length ? l.map((x) => JSON.stringify(x)).join(' | ') : 'string');
  return `
type SensorId = ${u(ids.sensors)};
type ActuatorId = ${u(ids.actuators)};
type DeviceId = ${u(ids.all)};
interface Actuator {
  /** Switch ON (lights, fans, pumps, plugs, valves) */ turnOn(): void;
  /** Switch OFF */ turnOff(): void;
  toggle(): void;
  /** Alias of turnOn for pumps/motors */ start(): void;
  /** Alias of turnOff for pumps/motors */ stop(): void;
  /** 0–100 % */ setBrightness(percent: number): void;
  /** Fan speed 1–5 or pump speed % */ setSpeed(speed: number): void;
  /** AC / heater setpoint in °C */ setTemperature(celsius: number): void;
  setTarget(celsius: number): void;
  /** Open valve / blinds / garage */ open(): void;
  /** Close valve / blinds / garage */ close(): void;
  /** Valve opening 0–100 % */ setOpening(percent: number): void;
  /** Blinds / curtains position 0 (closed) – 100 (open) */ setPosition(percent: number): void;
  lock(): void; unlock(): void;
  /** Hex colour e.g. "#ff00aa" */ setColor(hex: string): void;
  /** Send any supported command */ command(name: string, value?: any): void;
}
/** Event & timer registration */
declare const console: { log(...a: any[]): void; info(...a: any[]): void; warn(...a: any[]): void; error(...a: any[]): void };
declare const automation: {
  /** Run callback whenever a sensor's value changes. */
  onSensorChange(id: SensorId, cb: (value: any, previous: any) => void | Promise<void>): void;
  /** Run callback every N milliseconds of simulated time (scaled by sim speed). */
  every(ms: number, cb: () => void | Promise<void>): void;
};
/** Read live sensor values (numbers or booleans). */
declare const sensors: { get(id: SensorId | "__clock"): any };
/** Read full actuator state objects, e.g. devices.get("pump.transfer_a").on */
declare const devices: { get(id: DeviceId): Record<string, any> };
/** Command actuators. Every method validates the device ID and capability. */
declare const actuators: {
  light(id: ActuatorId): Actuator; fan(id: ActuatorId): Actuator; pump(id: ActuatorId): Actuator; valve(id: ActuatorId): Actuator;
  ac(id: ActuatorId): Actuator; heater(id: ActuatorId): Actuator; blinds(id: ActuatorId): Actuator; curtains(id: ActuatorId): Actuator;
  lock(id: ActuatorId): Actuator; plug(id: ActuatorId): Actuator; switch(id: ActuatorId): Actuator; device(id: ActuatorId): Actuator;
};
/** Push a notification to the dashboard. */
declare function notify(message: string, level?: "info" | "warning" | "critical"): void;
`;
}

const TEMPLATES: { name: string; code: string }[] = [
  { name: 'Night security', code: `// Arm-like behaviour: any motion at the entrance after 23:00 lights up the house.\nautomation.onSensorChange("entrance.motion", (motion) => {\n  const hour = (sensors.get("__clock") ?? 0);\n  if (motion && (hour >= 23 || hour < 5)) {\n    ["living.main", "entrance.light", "balcony.light"].forEach((id) => actuators.light(id).turnOn());\n    notify("Motion at the entrance during night hours", "warning");\n  }\n});\n` },
  { name: 'Smart irrigation', code: `// Water the balcony planters for a few minutes when humidity is low.\nlet running = false;\nautomation.every(2000, () => {\n  const rh = sensors.get("balcony.humidity");\n  if (!running && rh < 55) { actuators.valve("balcony.irrigation").turnOn(); running = true; console.log("Irrigation ON, RH", rh); }\n  else if (running && rh >= 60) { actuators.valve("balcony.irrigation").turnOff(); running = false; console.log("Irrigation OFF"); }\n});\n` },
  { name: 'Peak-hour pump lockout', code: `// Prevent the society transfer pump running in the 18–22 h electricity peak unless a tank is critical.\nautomation.every(1000, () => {\n  const h = sensors.get("__clock");\n  const pump = devices.get("pump.transfer_a");\n  const oh = Math.min(sensors.get("tank.oh_a.level"), sensors.get("tank.oh_b.level"), sensors.get("tank.oh_c.level"));\n  if (h >= 18 && h < 22 && pump.on && oh > 15) {\n    console.warn("Peak tariff — deferring pump run");\n    actuators.pump("pump.transfer_a").stop();\n  }\n});\n` },
];

function CodeStudio({ seed, clearSeed }: { seed: string | null; clearSeed: () => void }) {
  const engine = useEngine();
  const st = useStore.getState();
  const [sid, setSid] = useState(engine.scripts[0]?.id);
  const [markers, setMarkers] = useState<{ line: number; msg: string }[]>([]);
  const monacoRef = useRef<Monaco | null>(null);
  const editorRef = useRef<any>(null);
  const s = engine.scripts.find((x) => x.id === sid);
  const running = s ? engine.sandbox.isRunning(s.id) : false;
  const consoleLines = s ? engine.sandbox.console(s.id) : [];
  const ids = useMemo(() => {
    const all = Object.values(engine.world.devices);
    return { sensors: all.filter((d) => getDef(d.type).category !== 'actuator').map((d) => d.id), actuators: all.filter((d) => getDef(d.type).category === 'actuator').map((d) => d.id), all: all.map((d) => d.id) };
  }, [Object.keys(engine.world.devices).length]);

  useEffect(() => {
    if (seed) {
      const script: Script = { id: `scr_${Date.now().toString(36)}`, name: seed.match(/“(.+)”/)?.[1] ? `${seed.match(/“(.+)”/)![1]} (code)` : 'Generated script', code: seed, enabled: false };
      engine.scripts.push(script);
      setSid(script.id);
      clearSeed();
      st.bump();
    }
  }, [seed]);

  const onMount = (editor: any, m: Monaco) => {
    monacoRef.current = m;
    editorRef.current = editor;
    const ts = (m as any).typescript ?? (m.languages as any).typescript;
    const jsd = ts?.javascriptDefaults;
    if (jsd) {
      jsd.setCompilerOptions({ target: 99, allowNonTsExtensions: true, checkJs: true, allowJs: true, noLib: false, lib: ['es2022'] });
      jsd.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false });
      (window as any).__twinLib?.dispose?.();
      (window as any).__twinLib = jsd.addExtraLib(apiTypes(ids), 'file:///twin-api.d.ts');
    }
    validate(editor.getValue());
  };

  const validate = (src: string) => {
    const out: { line: number; msg: string }[] = [];
    // blank out comments but keep newlines so line numbers stay correct
    const code = src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (c) => c.replace(/[^\n]/g, ' '));
    const re = /(sensors\.get|devices\.get|onSensorChange|actuators\.\w+)\(\s*["'`]([^"'`\n]+)["'`]/g;
    let mm: RegExpExecArray | null;
    while ((mm = re.exec(code))) {
      const id = mm[2];
      if (id === '__clock') continue;
      const line = code.slice(0, mm.index).split('\n').length;
      const d = engine.world.devices[id];
      if (!d) out.push({ line, msg: `Unknown device id "${id}"` });
      else if (mm[1].startsWith('actuators') && getDef(d.type).category !== 'actuator') out.push({ line, msg: `"${id}" is a ${getDef(d.type).category}, it cannot be commanded` });
    }
    // capability check: actuators.x("id").method(
    const re2 = /actuators\.\w+\(\s*["'`]([^"'`\n]+)["'`]\s*\)\.(\w+)\(/g;
    const map: Record<string, string> = { setTemperature: 'setTarget', start: 'turnOn', stop: 'turnOff' };
    while ((mm = re2.exec(code))) {
      const d = engine.world.devices[mm[1]];
      if (!d || getDef(d.type).category !== 'actuator' || mm[2] === 'command') continue;
      const cmds = commandsFor(getDef(d.type).capabilities ?? []).map((c) => c.cmd);
      const c = map[mm[2]] ?? mm[2];
      if (!cmds.includes(c)) out.push({ line: code.slice(0, mm.index).split('\n').length, msg: `${getDef(d.type).name} does not support ${mm[2]}() — supported: ${cmds.join(', ')}` });
    }
    setMarkers(out);
    const m = monacoRef.current, ed = editorRef.current;
    if (m && ed) m.editor.setModelMarkers(ed.getModel(), 'twin', out.map((o) => ({ startLineNumber: o.line, endLineNumber: o.line, startColumn: 1, endColumn: 200, message: o.msg, severity: m.MarkerSeverity.Error })));
    return out;
  };

  const run = () => {
    if (!s) return;
    const errs = validate(s.code);
    if (errs.length) { engine.toast('warning', 'Validation failed', errs[0].msg); st.bump(); return; }
    s.enabled = true;
    engine.sandbox.start(s.id, s.name, s.code);
    engine.log('code', `Script “${s.name}” started in sandbox`, 'Code', 'success');
    st.bump();
  };
  const stop = () => { if (!s) return; s.enabled = false; engine.sandbox.stop(s.id); engine.log('code', `Script “${s.name}” stopped`, 'Code'); st.bump(); };

  return (
    <div className="flex h-full">
      <div className="flex w-[244px] shrink-0 flex-col border-r border-line bg-bg2/40">
        <div className="flex items-center justify-between px-3 pt-3 pb-2">
          <span className="text-[11px] font-semibold tracking-wider text-muted uppercase">Scripts</span>
          <Button size="sm" icon="plus" variant="soft" onClick={() => { const n: Script = { id: `scr_${Date.now().toString(36)}`, name: 'New script', enabled: false, code: `automation.onSensorChange("living.occupancy", (present) => {\n  console.log("Living presence:", present);\n});\n` }; engine.scripts.push(n); setSid(n.id); st.bump(); }}>New</Button>
        </div>
        <div className="space-y-0.5 px-2">
          {engine.scripts.map((x) => (
            <button key={x.id} onClick={() => setSid(x.id)} className={cx('flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left', x.id === sid ? 'bg-ink/[0.07] ring-1 ring-line' : 'hover:bg-ink/[0.04]')}>
              <Icon name="file-code-2" size={14} className={engine.sandbox.isRunning(x.id) ? 'text-ok' : 'text-muted'} />
              <span className="flex-1 truncate text-[12.5px]">{x.name}</span>
              {engine.sandbox.isRunning(x.id) && <span className="h-2 w-2 rounded-full bg-ok pulse-soft" />}
            </button>
          ))}
        </div>
        <div className="mt-3 border-t border-line px-3 pt-3 pb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">Templates</div>
        <div className="space-y-0.5 px-2">
          {TEMPLATES.map((t) => (
            <button key={t.name} onClick={() => { const n: Script = { id: `scr_${Date.now().toString(36)}`, name: t.name, enabled: false, code: t.code }; engine.scripts.push(n); setSid(n.id); st.bump(); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-muted hover:bg-ink/5 hover:text-ink">
              <Icon name="file-plus-2" size={13} />{t.name}
            </button>
          ))}
        </div>
        <div className="mt-auto m-3 rounded-xl border border-line p-3 text-[11px] leading-relaxed text-muted">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-ink"><Icon name="shield-check" size={13} className="text-ok" />Sandboxed</div>
          Scripts run in a dedicated Web Worker with no DOM or app access. Commands are validated against the device registry; a watchdog kills runaway loops.
        </div>
      </div>
      {s ? (
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-line px-4 py-2">
            <input value={s.name} onChange={(e) => { s.name = e.target.value; st.bump(); }} className="min-w-0 flex-1 bg-transparent text-[14px] font-semibold outline-none" />
            {markers.length ? <Badge tone="bad"><Icon name="circle-x" size={11} />{markers.length} issue{markers.length > 1 ? 's' : ''}</Badge> : <Badge tone="ok"><Icon name="circle-check" size={11} />Valid</Badge>}
            {running ? <Button size="sm" variant="danger" icon="square" onClick={stop}>Stop</Button> : <Button size="sm" variant="solid" icon="play" onClick={run}>Run</Button>}
            <Button size="sm" variant="ghost" icon="trash-2" onClick={() => { engine.sandbox.stop(s.id, true); engine.scripts = engine.scripts.filter((x) => x.id !== s.id); setSid(engine.scripts[0]?.id); st.bump(); }} />
          </div>
          <div className="min-h-0 flex-1">
            <Editor key={s.id} defaultLanguage="javascript" defaultValue={s.code} theme={st.theme === 'dark' ? 'vs-dark' : 'light'} onMount={onMount}
              onChange={(v) => { s.code = v ?? ''; validate(s.code); st.set({ saveState: 'dirty' }); }}
              options={{ fontSize: 13, minimap: { enabled: false }, scrollBeyondLastLine: false, fontFamily: 'JetBrains Mono, ui-monospace, Menlo, monospace', padding: { top: 12 }, tabSize: 2, smoothScrolling: true, cursorSmoothCaretAnimation: 'on', renderLineHighlight: 'gutter' }} />
          </div>
          <div className="h-48 border-t border-line bg-bg2/60">
            <div className="flex h-9 items-center gap-2 px-4 text-[11px] font-semibold tracking-wider text-muted uppercase">
              <Icon name="terminal" size={13} />Console{running && <Badge tone="ok" dot>running</Badge>}
              <Button size="sm" className="ml-auto" icon="eraser" onClick={() => { engine.sandbox.clearConsole(s.id); st.bump(); }}>Clear</Button>
            </div>
            <div className="h-[calc(100%-36px)] overflow-y-auto px-4 pb-2 font-mono text-[11.5px]">
              {markers.map((m, i) => <div key={i} className="text-bad">✗ line {m.line}: {m.msg}</div>)}
              {[...consoleLines].reverse().map((l, i) => (
                <div key={i} className={cx('flex gap-3', l.level === 'error' && 'text-bad', l.level === 'warn' && 'text-warn', l.level === 'cmd' && 'text-ok', l.level === 'system' && 'text-accent')}>
                  <span className="shrink-0 text-faint">{new Date(l.t).toLocaleTimeString()}</span><span className="break-all">{l.level === 'cmd' ? '→ ' : ''}{l.text}</span>
                </div>
              ))}
              {!consoleLines.length && !markers.length && <div className="py-2 text-muted">Press Run to execute. console.log output, commands and errors appear here.</div>}
            </div>
          </div>
        </div>
      ) : <div className="flex-1"><Empty icon="file-code-2" title="No script selected" /></div>}
    </div>
  );
}
