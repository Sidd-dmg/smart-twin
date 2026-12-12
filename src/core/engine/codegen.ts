import type { Automation } from '../types';

// Converts a visual flow into equivalent sandbox JavaScript, so users can
// switch from blocks to code and keep the exact same behaviour.
export function flowToCode(a: Automation): string {
  const nodes = new Map(a.nodes.map((n) => [n.id, n]));
  const inputs = (id: string, handle: string) => a.edges.filter((e) => e.target === id && (e.targetHandle ?? 'in') === handle);
  const lines: string[] = [];
  const expr = (id: string, handle = 'out'): string => {
    const n = nodes.get(id);
    if (!n) return 'undefined';
    const p = n.data.params ?? {};
    const one = () => { const e = inputs(id, 'in')[0]; return e ? expr(e.source, e.sourceHandle ?? 'out') : 'undefined'; };
    switch (n.data.kind) {
      case 'sensor': return `sensors.get(${JSON.stringify(p.device)})`;
      case 'device': return `devices.get(${JSON.stringify(p.device)})?.${p.prop ?? 'on'}`;
      case 'time': return `hour()`;
      case 'switch': return String(!!p.on);
      case 'number': return String(Number(p.value ?? 0));
      case 'compare': {
        const a1 = inputs(id, 'a')[0]; const b = inputs(id, 'b')[0];
        const op = p.op === '==' ? '===' : p.op === '!=' ? '!==' : p.op ?? '>';
        return `(${a1 ? expr(a1.source, a1.sourceHandle ?? 'out') : 'undefined'} ${op} ${b ? expr(b.source, b.sourceHandle ?? 'out') : Number(p.value ?? 0)})`;
      }
      case 'between': return `between(${one()}, ${Number(p.min)}, ${Number(p.max)})`;
      case 'and': { const l = inputs(id, 'in').map((e) => expr(e.source, e.sourceHandle ?? 'out')); return l.length ? `(${l.join(' && ')})` : 'false'; }
      case 'or': { const l = inputs(id, 'in').map((e) => expr(e.source, e.sourceHandle ?? 'out')); return l.length ? `(${l.join(' || ')})` : 'false'; }
      case 'not': return `!${one()}`;
      case 'if': return handle === 'else' ? `!(${one()})` : `!!(${one()})`;
      case 'rising': return `rising(${JSON.stringify(id)}, ${one()})`;
      case 'falling': return `falling(${JSON.stringify(id)}, ${one()})`;
      case 'stays': return `held(${JSON.stringify(id)}, ${one()}, ${Number(p.minutes ?? 0)})`;
      case 'hysteresis': return `hysteresis(${JSON.stringify(id)}, ${one()}, ${Number(p.low)}, ${Number(p.high)}, ${JSON.stringify(p.mode ?? 'above')})`;
      default: return 'false';
    }
  };
  lines.push(`// Generated from visual flow “${a.name}”`);
  lines.push(`// ${a.description ?? ''}`);
  lines.push(`// Helpers emulate the visual blocks (timers run on simulated minutes).`);
  lines.push(`let clock = 0; const since = {}, latch = {}, last = {}, prevEdge = {};`);
  lines.push(`const hour = () => sensors.get("__clock") ?? 0;`);
  lines.push(`const between = (v, lo, hi) => lo <= hi ? v >= lo && v <= hi : v >= lo || v <= hi;`);
  lines.push(`const held = (k, c, min) => { if (!c) { delete since[k]; return false; } since[k] ??= clock; return clock - since[k] >= min; };`);
  lines.push(`const hysteresis = (k, v, lo, hi, mode) => { if (mode === "below") { if (v < lo) latch[k] = true; else if (v > hi) latch[k] = false; } else { if (v > hi) latch[k] = true; else if (v < lo) latch[k] = false; } return !!latch[k]; };`);
  lines.push(`const rising = (k, v) => { const r = !!v && prevEdge[k] === false; prevEdge[k] = !!v; return r; };`);
  lines.push(`const falling = (k, v) => { const r = !v && prevEdge[k] === true; prevEdge[k] = !!v; return r; };`);
  lines.push(`const onRise = (k, c, fn) => { if (c && last[k] !== true) fn(); last[k] = !!c; };`);
  lines.push('');
  lines.push(`automation.every(200, () => {`);
  lines.push(`  clock += 0.2; // sim minutes (1 real second = 1 sim minute at 1×)`);
  for (const n of a.nodes) {
    const p = n.data.params ?? {};
    const e = inputs(n.id, 'in')[0];
    if (!e) continue;
    const cond = expr(e.source, e.sourceHandle ?? 'out');
    if (n.data.kind === 'action') {
      const v = p.value === undefined || p.value === '' ? '' : JSON.stringify(isNaN(Number(p.value)) ? p.value : Number(p.value));
      lines.push(`  onRise(${JSON.stringify(n.id)}, ${cond}, () => actuators.device(${JSON.stringify(p.device)}).command(${JSON.stringify(p.command)}${v ? `, ${v}` : ''}));`);
    } else if (n.data.kind === 'alert' || n.data.kind === 'notify') {
      lines.push(`  onRise(${JSON.stringify(n.id)}, ${cond}, () => notify(${JSON.stringify(p.message ?? '')}, ${JSON.stringify(p.level ?? 'info')}));`);
    }
  }
  lines.push(`});`);
  return lines.join('\n') + '\n';
}
