import type { Automation, World, Value } from '../types';
import { BLOCK_MAP } from './blocks';

// ───────────────────────────────────────────────────────────────
// Rules engine: evaluates node graphs every tick (pull-based, memoised).
// Actions are edge-triggered (fire when their input rises to TRUE).
// Runtime state is kept per node for live execution visualisation.
// ───────────────────────────────────────────────────────────────

export interface NodeRuntime {
  value: Value | undefined;
  outputs: Record<string, Value | undefined>;
  prevIn?: boolean;
  since?: number; // sim minute when input became true (stays)
  latch?: boolean; // hysteresis state
  firedAt?: number; // real ms when action fired
  fires: number;
  lastEval: number;
}

export type RuntimeMap = Record<string, Record<string, NodeRuntime>>;

export interface RuleEffects {
  command: (deviceId: string, command: string, value: any, source: string) => boolean;
  alert: (level: 'info' | 'warning' | 'critical', message: string, source: string, key: string) => void;
  notify: (message: string, source: string) => void;
  scene: (scene: string, source: string) => void;
  log: (message: string, source: string, level?: 'info' | 'success' | 'warning') => void;
}

export function devicePrimary(w: World, id: string): Value | undefined {
  const d = w.devices[id];
  if (!d) return undefined;
  if (d.value !== undefined) return d.value;
  if ('on' in d.state) return !!d.state.on;
  if ('position' in d.state) return d.state.position;
  if ('rate' in d.state) return d.state.rate;
  return undefined;
}

const truthy = (v: Value | undefined) => (typeof v === 'number' ? v !== 0 : !!v);

export function evaluateAutomation(a: Automation, w: World, rt: RuntimeMap, fx: RuleEffects, now: number) {
  const runtime = (rt[a.id] ||= {});
  const memo = new Map<string, Record<string, Value | undefined>>();
  const incoming = new Map<string, { source: string; sourceHandle?: string | null; targetHandle?: string | null }[]>();
  for (const e of a.edges) {
    const list = incoming.get(e.target) ?? [];
    list.push(e);
    incoming.set(e.target, list);
  }
  const nodes = new Map(a.nodes.map((n) => [n.id, n]));
  const visiting = new Set<string>();

  const inputVals = (id: string, handle: string): (Value | undefined)[] =>
    (incoming.get(id) ?? [])
      .filter((e) => (e.targetHandle ?? 'in') === handle || (!e.targetHandle && handle === 'in'))
      .map((e) => evalNode(e.source)[e.sourceHandle ?? 'out'] ?? evalNode(e.source).out);

  const evalNode = (id: string): Record<string, Value | undefined> => {
    if (memo.has(id)) return memo.get(id)!;
    if (visiting.has(id)) return { out: undefined }; // cycle guard
    visiting.add(id);
    const node = nodes.get(id);
    const r = (runtime[id] ||= { value: undefined, outputs: {}, fires: 0, lastEval: 0 });
    let out: Record<string, Value | undefined> = { out: undefined };
    if (node) {
      const p = node.data.params ?? {};
      const one = () => inputVals(id, 'in')[0];
      switch (node.data.kind) {
        case 'sensor': out = { out: devicePrimary(w, p.device) }; break;
        case 'device': { const d = w.devices[p.device]; const v = d?.state?.[p.prop ?? 'on']; out = { out: typeof v === 'number' || typeof v === 'boolean' ? v : undefined }; break; }
        case 'time': out = { out: Math.round(((w.clock % 1440) / 60) * 100) / 100 }; break;
        case 'switch': out = { out: !!p.on }; break;
        case 'number': out = { out: Number(p.value ?? 0) }; break;
        case 'compare': {
          const a1 = inputVals(id, 'a')[0];
          const bIn = inputVals(id, 'b');
          const b = bIn.length ? bIn[0] : Number(p.value ?? 0);
          if (a1 === undefined || b === undefined) { out = { out: undefined }; break; }
          const x = Number(a1), y = Number(b);
          const res = p.op === '<' ? x < y : p.op === '>=' ? x >= y : p.op === '<=' ? x <= y : p.op === '==' ? x === y : p.op === '!=' ? x !== y : x > y;
          out = { out: res };
          break;
        }
        case 'between': {
          const v = one();
          if (v === undefined) break;
          const x = Number(v), lo = Number(p.min), hi = Number(p.max);
          out = { out: lo <= hi ? x >= lo && x <= hi : x >= lo || x <= hi };
          break;
        }
        case 'and': { const v = inputVals(id, 'in'); out = { out: v.length > 0 && v.every(truthy) }; break; }
        case 'or': { const v = inputVals(id, 'in'); out = { out: v.some(truthy) }; break; }
        case 'not': { const v = one(); out = { out: v === undefined ? undefined : !truthy(v) }; break; }
        case 'if': { const v = one(); out = v === undefined ? { then: undefined, else: undefined } : { then: truthy(v), else: !truthy(v) }; break; }
        case 'rising': { const v = truthy(one()); out = { out: v && r.prevIn === false }; r.prevIn = v; break; }
        case 'falling': { const v = truthy(one()); out = { out: !v && r.prevIn === true }; r.prevIn = v; break; }
        case 'stays': {
          const v = truthy(one());
          if (v) { if (r.since === undefined) r.since = w.clock; } else r.since = undefined;
          out = { out: v && r.since !== undefined && w.clock - r.since >= Number(p.minutes ?? 0) };
          (out as any).progress = r.since !== undefined ? Math.min(1, (w.clock - r.since) / Math.max(0.01, Number(p.minutes ?? 0))) : 0;
          break;
        }
        case 'hysteresis': {
          const v = one();
          if (v === undefined) break;
          const x = Number(v), lo = Number(p.low), hi = Number(p.high);
          if (p.mode === 'below') { if (x < lo) r.latch = true; else if (x > hi) r.latch = false; }
          else { if (x > hi) r.latch = true; else if (x < lo) r.latch = false; }
          out = { out: !!r.latch };
          break;
        }
        case 'action': case 'alert': case 'notify': case 'scene': {
          const v = truthy(one());
          const rising = v && r.prevIn !== true;
          r.prevIn = v;
          out = { out: v };
          if (rising) {
            r.fires++;
            r.firedAt = now;
            const src = `${a.name}`;
            if (node.data.kind === 'action') {
              const val = p.value === '' || p.value === undefined || p.value === null ? undefined : p.value;
              const ok = fx.command(p.device, p.command, val, `rule:${a.id}`);
              fx.log(`${ok ? '✓' : '✗'} ${p.command}${val !== undefined ? `(${val})` : ''} → ${p.device}`, src, ok ? 'success' : 'warning');
            } else if (node.data.kind === 'alert') fx.alert(p.level ?? 'warning', p.message ?? 'Alert', src, `${a.id}:${id}`);
            else if (node.data.kind === 'notify') fx.notify(p.message ?? '', src);
            else if (node.data.kind === 'scene') fx.scene(p.scene, src);
          }
          break;
        }
      }
    }
    r.outputs = out;
    r.value = out.out ?? out.then;
    r.lastEval = now;
    memo.set(id, out);
    visiting.delete(id);
    return out;
  };

  // Evaluate sinks (and everything they pull), then any leftovers for visualisation.
  for (const n of a.nodes) if (BLOCK_MAP[n.data.kind]?.group === 'Actions') evalNode(n.id);
  for (const n of a.nodes) evalNode(n.id);
}
