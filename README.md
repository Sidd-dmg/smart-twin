# TwinSpace: Smart Home & Smart Society Digital Twin

TwinSpace is an interactive platform for demonstrating home, building and housing-society automation to clients. Everything runs in the browser: sensors, physics, rules, sandboxed scripts and the MQTT traffic are all simulated, so no hardware or backend is needed.

## Run it

Requires Node 20+.

```bash
npm install
```

```bash
npm run dev
```

The dev server runs at http://localhost:5173.

To make a production build:

```bash
npm run build
```

```bash
npm run preview
```

`dist/` is a fully static site with relative paths. You can host it anywhere (Nginx, S3, Netlify, GitHub Pages, or a sub-folder).

## A 5-minute client demo

1. **Overview**: press **Start guided demo**. A resident walks in, the door unlocks, the lights come on, and the event sequence is drawn live.
2. **Smart Home**: click a person, then click a room to send them there. Click any device to control or override it. Try the **Scenes** tab (Movie, Good Night, Away…).
3. **Smart Society**: watch tanks fill and drain. Click a tank to edit its thresholds, or click a flat to see its meter. Use the **Event** menu to cut municipal supply or fail Pump A.
4. **Automation Studio**: watch the rule blocks light up TRUE/FALSE as the twin changes. Drag new blocks in, or press **To code** to see the same rule as JavaScript.
5. **Scenario Simulator**: run any of the 12 scripted stories with live verification, or build your own.

Keyboard: `Space` pause/resume · `1–4` speed · `P` presentation mode · `Esc` close panels.

## Architecture

```
src/core
  types.ts              domain model (devices, rooms, tanks, apartments, rules…)
  devices/definitions   plugin registry: registerDevice({ type, capabilities, sim, measure, power… })
  defaults.ts           demo villa + 3-tower / 36-flat society, rules, scripts
  engine/engine.ts      simulation engine: physics, sensors, commands, people, events
  engine/rules.ts       visual-flow evaluator (edge-triggered, stateful blocks)
  engine/water.ts       multi-tank controller (priority, hysteresis, dry-run, overflow, duty/standby)
  engine/sandbox.ts     Web-Worker sandbox for user scripts (+ watchdog, command validation)
  engine/scenarios.ts   scripted demos + verification checks + custom scenario steps
  engine/codegen.ts     visual flow → JavaScript
  comms/bus.ts          simulated MQTT bus (wildcards, per-protocol latency)
  comms/mqttBridge.ts   optional bridge to a real broker over WebSockets
src/store               Zustand store, project persistence (localStorage), main loop
src/visuals             SVG floor plan and society cross-section
src/views               one file per section
```

### Adding a device type

Call `registerDevice({...})` in `src/core/devices/definitions.ts` with its metadata, capabilities, simulation range and a `measure(world, device)` physics function (or a `power` model for loads). It then appears automatically in the Device Library, the System Designer palette, the automation blocks, the code-editor autocomplete and MQTT.

### Real hardware

Settings → **Real MQTT broker** mirrors all telemetry to a broker (for example Mosquitto with WebSockets enabled). It also accepts commands on `twin/<zone>/<location>/<device>/set` with a payload such as `{"cmd":"turnOn"}` or `{"cmd":"setBrightness","value":60}`, so ESP32 firmware, Home Assistant or Node-RED can drive the twin.

### Persistence

Projects auto-save to the browser every 6 s. Use Settings → Export/Import to move a project between machines as JSON.
