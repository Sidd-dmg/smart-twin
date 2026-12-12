// ───────────────────────────────────────────────────────────────
// Communication layer: a simulated MQTT broker.
// Independent of the device simulation — the engine publishes telemetry
// and subscribes to command topics. A real broker can be bridged in
// (see mqttBridge.ts) without touching the engine.
// ───────────────────────────────────────────────────────────────

export interface BusMessage {
  id: number;
  topic: string;
  payload: any;
  ts: number; // real ms
  simTime: number;
  dir: 'up' | 'down'; // up = device → broker, down = broker → device
  protocol: string;
  latency: number; // ms simulated
  deviceId?: string;
  qos: 0 | 1;
  retained?: boolean;
}

type Handler = (m: BusMessage) => void;

export const PROTOCOLS: Record<string, { latency: [number, number]; label: string; layer: 'field' | 'backhaul' | 'app'; color: string }> = {
  'Wi-Fi': { latency: [8, 25], label: 'Wi-Fi 2.4 GHz', layer: 'field', color: '#38bdf8' },
  BLE: { latency: [15, 45], label: 'Bluetooth LE', layer: 'field', color: '#818cf8' },
  Zigbee: { latency: [20, 60], label: 'Zigbee 3.0 mesh', layer: 'field', color: '#f59e0b' },
  Thread: { latency: [12, 35], label: 'Thread mesh', layer: 'field', color: '#34d399' },
  Matter: { latency: [10, 30], label: 'Matter over Thread/Wi-Fi', layer: 'field', color: '#a78bfa' },
  'RS485': { latency: [30, 80], label: 'RS485 serial', layer: 'field', color: '#fb7185' },
  'Modbus RTU': { latency: [40, 120], label: 'Modbus RTU / RS485', layer: 'field', color: '#f472b6' },
  MQTT: { latency: [3, 12], label: 'MQTT 3.1.1 / 5', layer: 'backhaul', color: '#22d3ee' },
  'HTTP/REST': { latency: [20, 90], label: 'HTTP / REST polling', layer: 'backhaul', color: '#fbbf24' },
  WebSockets: { latency: [2, 8], label: 'WebSockets', layer: 'app', color: '#4ade80' },
  'Modbus TCP': { latency: [5, 20], label: 'Modbus TCP', layer: 'backhaul', color: '#e879f9' },
};

export class Bus {
  messages: BusMessage[] = [];
  private seq = 0;
  private subs: { pattern: string; fn: Handler }[] = [];
  fieldProtocol = 'Wi-Fi';
  backhaulProtocol = 'MQTT';
  appProtocol = 'WebSockets';
  maxMessages = 400;
  stats = { up: 0, down: 0 };
  /** external bridge hook (real MQTT broker) */
  onPublish?: (m: BusMessage) => void;

  subscribe(pattern: string, fn: Handler) {
    const s = { pattern, fn };
    this.subs.push(s);
    return () => { this.subs = this.subs.filter((x) => x !== s); };
  }

  static match(pattern: string, topic: string) {
    const p = pattern.split('/');
    const t = topic.split('/');
    for (let i = 0; i < p.length; i++) {
      if (p[i] === '#') return true;
      if (p[i] !== '+' && p[i] !== t[i]) return false;
    }
    return p.length === t.length;
  }

  latency() {
    const f = PROTOCOLS[this.fieldProtocol]?.latency ?? [5, 20];
    const b = PROTOCOLS[this.backhaulProtocol]?.latency ?? [3, 10];
    const r = (a: [number, number]) => a[0] + Math.random() * (a[1] - a[0]);
    return Math.round(r(f) + r(b));
  }

  publish(topic: string, payload: any, opts: { dir?: 'up' | 'down'; simTime?: number; deviceId?: string; qos?: 0 | 1; external?: boolean } = {}) {
    const m: BusMessage = {
      id: ++this.seq, topic, payload, ts: Date.now(), simTime: opts.simTime ?? 0, dir: opts.dir ?? 'up',
      protocol: this.backhaulProtocol, latency: this.latency(), deviceId: opts.deviceId, qos: opts.qos ?? 0,
    };
    this.messages.push(m);
    if (this.messages.length > this.maxMessages) this.messages.splice(0, this.messages.length - this.maxMessages);
    if (m.dir === 'up') this.stats.up++; else this.stats.down++;
    for (const s of this.subs) if (Bus.match(s.pattern, topic)) {
      try { s.fn(m); } catch (err) { console.error(err); }
    }
    if (!opts.external) this.onPublish?.(m);
    return m;
  }

  clear() { this.messages = []; this.stats = { up: 0, down: 0 }; }
}
