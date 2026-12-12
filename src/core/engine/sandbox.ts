// ───────────────────────────────────────────────────────────────
// Sandboxed script runtime. Each user script runs in its own Web Worker
// (no DOM, no access to app state). The worker sees only a snapshot of
// device values and can only *request* commands, which the main thread
// validates against the device registry before executing.
// ───────────────────────────────────────────────────────────────

const WORKER_SRC = `
let snapshot = {}, prev = {}, states = {}, ids = new Set();
const handlers = { change: [], every: [] };
const send = (m) => postMessage(m);
const fmt = (a) => a.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' ');
const sandboxConsole = {
  log: (...a) => send({ type: 'log', level: 'info', text: fmt(a) }),
  info: (...a) => send({ type: 'log', level: 'info', text: fmt(a) }),
  warn: (...a) => send({ type: 'log', level: 'warn', text: fmt(a) }),
  error: (...a) => send({ type: 'log', level: 'error', text: fmt(a) }),
};
const check = (id) => { if (!ids.has(id)) throw new Error('Unknown device id "' + id + '"'); };
const automation = {
  onSensorChange(id, cb) { check(id); handlers.change.push({ id, cb }); },
  every(ms, cb) { handlers.every.push({ ms: Math.max(100, Number(ms) || 1000), cb, acc: 0 }); },
};
const sensors = { get(id) { check(id); return snapshot[id]; } };
const devices = { get(id) { check(id); return states[id] ? { ...states[id] } : undefined; } };
const proxy = (kind, id) => {
  check(id);
  const call = (method, ...args) => send({ type: 'cmd', id, method, args, kind });
  return {
    turnOn: () => call('turnOn'), turnOff: () => call('turnOff'), toggle: () => call('toggle'),
    start: () => call('turnOn'), stop: () => call('turnOff'),
    setBrightness: (v) => call('setBrightness', v), setSpeed: (v) => call('setSpeed', v),
    setTemperature: (v) => call('setTarget', v), setTarget: (v) => call('setTarget', v),
    open: () => call('open'), close: () => call('close'), setOpening: (v) => call('setOpening', v),
    setPosition: (v) => call('setPosition', v), lock: () => call('lock'), unlock: () => call('unlock'),
    setColor: (v) => call('setColor', v), setLoad: (v) => call('setLoad', v),
    command: (m, v) => call(m, v),
  };
};
const actuators = new Proxy({}, { get: (_, kind) => (id) => proxy(String(kind), id) });
const notify = (msg, level) => send({ type: 'notify', text: String(msg), level: level || 'info' });
const run = (fn, ...args) => { try { const r = fn(...args); if (r && r.catch) r.catch(e => send({ type: 'error', text: String(e && e.message || e) })); } catch (e) { send({ type: 'error', text: String(e && e.message || e) }); } };

onmessage = (ev) => {
  const m = ev.data;
  if (m.type === 'load') {
    ids = new Set(m.ids); snapshot = m.snapshot; prev = { ...m.snapshot }; states = m.states || {};
    try {
      const fn = new Function('automation', 'sensors', 'devices', 'actuators', 'notify', 'console',
        'self', 'globalThis', 'fetch', 'XMLHttpRequest', 'importScripts', 'WebSocket', 'postMessage', 'indexedDB', 'caches',
        '"use strict";\\n' + m.code);
      fn(automation, sensors, devices, actuators, notify, sandboxConsole);
      send({ type: 'ready', handlers: handlers.change.length + handlers.every.length });
    } catch (e) { send({ type: 'error', text: 'Compile/run error: ' + (e && e.message || e) }); }
  } else if (m.type === 'tick') {
    snapshot = m.snapshot; states = m.states || states;
    for (const h of handlers.change) {
      if (snapshot[h.id] !== prev[h.id]) run(h.cb, snapshot[h.id], prev[h.id]);
    }
    for (const h of handlers.every) { h.acc += m.dt; if (h.acc >= h.ms) { h.acc = 0; run(h.cb); } }
    prev = { ...snapshot };
    send({ type: 'ack' });
  }
};
`;

export interface ScriptConsoleLine { t: number; level: 'info' | 'warn' | 'error' | 'cmd' | 'system'; text: string }

export interface SandboxHost {
  ids: () => string[];
  snapshot: () => Record<string, any>;
  states: () => Record<string, any>;
  command: (id: string, method: string, value: any, source: string) => { ok: boolean; error?: string };
  notify: (text: string, level: string, source: string) => void;
  onError: (scriptName: string, text: string) => void;
}

interface Running { worker: Worker; name: string; pending: number; lastAck: number }

let workerUrl: string | null = null;
const getUrl = () => (workerUrl ||= URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })));

export class SandboxManager {
  running = new Map<string, Running>();
  consoles = new Map<string, ScriptConsoleLine[]>();
  constructor(private host: SandboxHost) {}

  private push(id: string, level: ScriptConsoleLine['level'], text: string) {
    const list = this.consoles.get(id) ?? [];
    list.push({ t: Date.now(), level, text });
    if (list.length > 300) list.splice(0, list.length - 300);
    this.consoles.set(id, list);
  }

  start(id: string, name: string, code: string) {
    this.stop(id, true);
    let worker: Worker;
    try { worker = new Worker(getUrl()); } catch (e) { this.push(id, 'error', 'Unable to start sandbox worker: ' + e); return; }
    const r: Running = { worker, name, pending: 0, lastAck: Date.now() };
    this.running.set(id, r);
    this.push(id, 'system', `▶ Started “${name}” in sandboxed worker`);
    worker.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'ack') { r.pending = 0; r.lastAck = Date.now(); }
      else if (m.type === 'log') this.push(id, m.level, m.text);
      else if (m.type === 'ready') this.push(id, 'system', `Registered ${m.handlers} handler(s)`);
      else if (m.type === 'error') { this.push(id, 'error', m.text); this.host.onError(name, m.text); }
      else if (m.type === 'notify') this.host.notify(m.text, m.level, name);
      else if (m.type === 'cmd') {
        const res = this.host.command(m.id, m.method, m.args?.[0], `script:${id}`);
        if (!res.ok) this.push(id, 'error', res.error ?? 'Command rejected');
        else if (res.error !== 'unchanged') this.push(id, 'cmd', `${m.method}(${m.args?.length ? JSON.stringify(m.args[0]) : ''}) → ${m.id}`);
      }
    };
    worker.onerror = (ev) => { this.push(id, 'error', ev.message || 'Worker error'); ev.preventDefault(); };
    worker.postMessage({ type: 'load', code, ids: this.host.ids(), snapshot: this.host.snapshot(), states: this.host.states() });
  }

  stop(id: string, silent = false) {
    const r = this.running.get(id);
    if (r) { r.worker.terminate(); this.running.delete(id); if (!silent) this.push(id, 'system', '■ Stopped'); }
  }

  stopAll() { for (const id of [...this.running.keys()]) this.stop(id); }

  tick(dtMs: number) {
    if (!this.running.size) return;
    const snapshot = this.host.snapshot();
    const states = this.host.states();
    const now = Date.now();
    for (const [id, r] of this.running) {
      if (r.pending > 0 && now - r.lastAck > 3000) {
        this.push(id, 'error', '⏱ Script did not respond for 3 s (infinite loop?) — terminated by watchdog.');
        this.host.onError(r.name, 'Watchdog terminated script');
        this.stop(id, true);
        continue;
      }
      r.pending++;
      r.worker.postMessage({ type: 'tick', dt: dtMs, snapshot, states });
    }
  }

  isRunning(id: string) { return this.running.has(id); }
  console(id: string) { return this.consoles.get(id) ?? []; }
  clearConsole(id: string) { this.consoles.set(id, []); }
}
