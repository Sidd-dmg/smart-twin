import type { Bus } from './bus';

// Optional bridge to a real MQTT broker over WebSockets (e.g. Mosquitto,
// EMQX, HiveMQ). Every simulated message is mirrored to the broker, and any
// `<prefix>/+/+/+/set` command published by real clients (ESP32, Home
// Assistant, Node-RED) is injected back into the simulation.

export interface BridgeState { status: 'disconnected' | 'connecting' | 'connected' | 'error'; error?: string; sent: number; received: number; url?: string }

let client: any = null;
export const bridge: BridgeState = { status: 'disconnected', sent: 0, received: 0 };

export async function connectBridge(bus: Bus, url: string, opts: { username?: string; password?: string; mirror: boolean }, onChange: () => void) {
  disconnectBridge(bus);
  bridge.status = 'connecting'; bridge.url = url; bridge.error = undefined; onChange();
  try {
    const mod: any = await import('mqtt');
    const mqtt = mod.default ?? mod;
    client = mqtt.connect(url, { username: opts.username || undefined, password: opts.password || undefined, reconnectPeriod: 4000, connectTimeout: 8000, clientId: `twinspace-${Math.random().toString(16).slice(2, 8)}` });
    client.on('connect', () => {
      bridge.status = 'connected'; onChange();
      client.subscribe('twin/+/+/+/set');
    });
    client.on('error', (e: any) => { bridge.status = 'error'; bridge.error = String(e?.message ?? e); onChange(); });
    client.on('close', () => { if (bridge.status === 'connected') { bridge.status = 'connecting'; onChange(); } });
    client.on('message', (topic: string, payload: Uint8Array) => {
      bridge.received++;
      let p: any = new TextDecoder().decode(payload);
      try { p = JSON.parse(p); } catch { /* raw */ }
      bus.publish(topic, p, { dir: 'down', external: true, deviceId: topic.split('/')[3] });
    });
    bus.onPublish = (m) => {
      if (!opts.mirror || !client?.connected || m.topic.endsWith('/set')) return;
      client.publish(m.topic, JSON.stringify(m.payload), { qos: 0 });
      bridge.sent++;
    };
  } catch (e: any) {
    bridge.status = 'error'; bridge.error = String(e?.message ?? e); onChange();
  }
}

export function disconnectBridge(bus: Bus) {
  try { client?.end(true); } catch { /* ignore */ }
  client = null;
  bus.onPublish = undefined;
  bridge.status = 'disconnected';
}
