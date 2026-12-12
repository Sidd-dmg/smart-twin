import type { Engine } from './engine';

// ───────────────────────────────────────────────────────────────
// Built-in, fully configurable multi-tank water controller.
// Implements: priority filling, sequential vs parallel, source selection,
// dry-run protection, overflow protection, duty/standby pump redundancy,
// borewell and municipal inlet automation. All via normal device commands.
// ───────────────────────────────────────────────────────────────

const mem: { target: string; source: string; duty: string; failed: Set<string> } = { target: '', source: '', duty: '', failed: new Set() };

export function runWaterController(e: Engine): string {
  const W = e.world;
  const S = W.society;
  const C = S.water;
  const T = S.tanks;
  const dev = W.devices;
  if (!C.enabled) return 'Controller disabled — pumps and valves under manual / rule control';
  const pct = (id: string) => (T[id] ? (T[id].volume / T[id].capacity) * 100 : 0);
  const cmd = (id: string, c: string, v?: any) => dev[id] && e.command(id, c, v, 'controller');

  // 1. hysteresis per overhead tank -------------------------------------
  for (const id of C.priority) {
    const t = T[id];
    if (!t) continue;
    const p = pct(id);
    if (p < t.low && !t.filling) { t.filling = true; e.log('rule', `${t.name} at ${p.toFixed(0)} % (< ${t.low} %) → refill requested`, 'Water Controller', 'info', { zone: 'society' }); }
    if (p >= t.high && t.filling) { t.filling = false; e.log('rule', `${t.name} reached ${p.toFixed(0)} % (≥ ${t.high} %) → filling complete`, 'Water Controller', 'success', { zone: 'society' }); }
    if (p >= C.overflow) {
      if (t.filling) t.filling = false;
      if (dev[`valve.${id}`]?.state.on) {
        e.raiseAlert(`overflow:${id}`, 'warning', `Overflow prevention · ${t.name}`, `Level ${p.toFixed(0)} % ≥ ${C.overflow} % — inlet valve closed, pumps stopped if idle.`, 'society');
      }
    }
  }
  let targets = C.priority.filter((id) => T[id]?.filling);
  if (C.sequential) targets = targets.slice(0, 1);

  // 2. pump health / redundancy ------------------------------------------
  for (const id of [C.primaryPump, C.backupPump]) {
    const p = dev[id];
    if (!p) continue;
    if (p.state.fault && !mem.failed.has(id)) {
      mem.failed.add(id);
      if (p.state.on) cmd(id, 'turnOff');
      const other = id === C.primaryPump ? C.backupPump : C.primaryPump;
      e.raiseAlert(`pumpfail:${id}`, 'critical', `${p.name} failure detected`, `No flow / motor trip. Pump isolated${dev[other] && !dev[other].state.fault ? `, switched to ${dev[other].name}` : ''}. Maintenance team notified.`, 'society');
      e.notify(`Maintenance ticket created: inspect ${p.name}`, 'Water Controller', 'warning');
    }
    if (!p.state.fault && mem.failed.has(id)) { mem.failed.delete(id); e.log('system', `${p.name} back in service`, 'Water Controller', 'success', { zone: 'society' }); }
  }
  const healthy = [C.primaryPump, C.backupPump].filter((id) => dev[id] && !dev[id].state.fault);
  const duty = healthy[0] ?? '';
  if (duty !== mem.duty && duty) { if (mem.duty) e.log('rule', `Duty pump is now ${dev[duty].name}`, 'Water Controller', 'warning', { zone: 'society' }); mem.duty = duty; }

  // 3. source selection + dry-run protection -----------------------------
  const anyRunning = [C.primaryPump, C.backupPump].some((id) => dev[id]?.state.on);
  const threshold = (id: string) => (anyRunning && id === mem.source ? C.dryRun : C.minSourceToStart);
  const source = C.sources.find((id) => pct(id) > threshold(id)) ?? '';
  if (!source && anyRunning) {
    e.raiseAlert('dryrun', 'critical', 'Dry-run protection activated', `All underground sources below ${C.dryRun} % — transfer pumps stopped to protect the motor. Administrator notified.`, 'society');
  }
  if (source !== mem.source) {
    if (source) e.log('rule', `Suction source → ${T[source].name} (${pct(source).toFixed(0)} %)`, 'Water Controller', 'info', { zone: 'society' });
    mem.source = source;
  }
  for (const id of C.sources) cmd(`valve.${id}`, id === source ? 'open' : 'close');

  // 4. delivery valves + pumps --------------------------------------------
  const run = !!(targets.length && source && duty);
  for (const id of C.priority) {
    const open = run && targets.includes(id) && pct(id) < C.overflow;
    cmd(`valve.${id}`, open ? 'open' : 'close');
  }
  if (targets.join() !== mem.target) {
    if (targets.length && run) e.log('rule', `Filling ${targets.map((t) => T[t].name).join(' + ')} from ${T[source]?.name} via ${dev[duty]?.name}`, 'Water Controller', 'success', { zone: 'society' });
    mem.target = targets.join();
  }
  for (const id of [C.primaryPump, C.backupPump]) {
    if (!dev[id]) continue;
    const want = run && id === duty;
    cmd(id, want ? 'turnOn' : 'turnOff');
  }

  // 5. borewell + municipal ------------------------------------------------
  if (C.borewellAuto && dev['pump.borewell'] && T.ug_b) {
    const p = pct('ug_b');
    if (p < C.borewellStart) cmd('pump.borewell', 'turnOn');
    else if (p >= C.borewellStop) cmd('pump.borewell', 'turnOff');
  }
  if (C.municipalAuto && dev['valve.municipal'] && T.ug_a) {
    const p = pct('ug_a');
    if (p < C.municipalStart) cmd('valve.municipal', 'open');
    else if (p >= C.municipalStop) cmd('valve.municipal', 'close');
  }

  if (!duty) return 'Both transfer pumps unavailable — maintenance required';
  if (!source && targets.length) return 'Waiting: no underground source above start threshold';
  if (run) return `Filling ${targets.map((t) => T[t].name.replace('Overhead Tank', 'OH')).join(', ')} ← ${T[source].name.split(' (')[0]} · ${dev[duty].name.split(' (')[0]}`;
  return 'Standby — all overhead tanks within band';
}

export function resetWaterMemory() { mem.target = ''; mem.source = ''; mem.duty = ''; mem.failed.clear(); }
