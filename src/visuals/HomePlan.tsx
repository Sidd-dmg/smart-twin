import { useRef, useState, useEffect, memo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type { DeviceInstance, Person, Room } from '../core/types';
import { getDef } from '../core/devices/definitions';
import { DOORS, HUB, PLAN_W, PLAN_H } from '../core/defaults';
import { useEngine, useStore } from '../store/store';
import { Icon } from '../components/ui';
import { primaryText, isActive } from '../components/DeviceControls';
import { SCENES } from '../core/engine/scenes';

// ───────────────────────────────────────────────────────────────
// Architectural floor plan with live physics: light pools, darkness,
// spinning fans, moving blinds, water, smoke, stick figures, data packets.
// ───────────────────────────────────────────────────────────────

const VB = { x: -125, y: -34, w: PLAN_W + 160, h: PLAN_H + 68 };

interface Props {
  design?: boolean;
  focusRoom: string | null;
  onRoom: (id: string | null) => void;
}

export function HomePlan({ design, focusRoom, onRoom }: Props) {
  const engine = useEngine();
  const W = engine.world;
  const selected = useStore((s) => s.selected);
  const selectedPerson = useStore((s) => s.selectedPerson);
  const showLinks = useStore((s) => s.showLinks);
  const showReadings = useStore((s) => s.showReadings);
  const theme = useStore((s) => s.theme);
  const st = useStore.getState();
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [hoverDrop, setHoverDrop] = useState<string | null>(null);
  const dark = theme === 'dark';
  const homeDevices = Object.values(W.devices).filter((d) => d.zone === 'home' && d.pos);

  const toSvg = (cx: number, cy: number) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = cx; pt.y = cy;
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = pt.matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };

  const onRoomClick = (r: Room, e: React.MouseEvent) => {
    if (design) return;
    if (selectedPerson) {
      const p = toSvg(e.clientX, e.clientY);
      engine.sendPerson(selectedPerson, r.id, { x: Math.max(r.x + 30, Math.min(r.x + r.w - 30, p.x)), y: Math.max(r.y + 40, Math.min(r.y + r.h - 30, p.y)) });
      st.bump();
      return;
    }
    onRoom(focusRoom === r.id ? null : r.id);
  };

  // drag devices in design mode
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const d = W.devices[drag.id];
      if (!d?.pos) return;
      const p = toSvg(e.clientX, e.clientY);
      d.pos = { x: Math.round(p.x - drag.dx), y: Math.round(p.y - drag.dy) };
      st.bump();
    };
    const up = () => {
      const d = W.devices[drag.id];
      if (d?.pos) { const r = engine.roomAt(d.pos.x, d.pos.y); if (r && r.id !== d.location) { d.location = r.id; engine.log('system', `${d.name} moved to ${r.name}`, 'Designer', 'info', { deviceId: d.id }); } }
      setDrag(null);
      st.bump();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [drag]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setHoverDrop(null);
    const type = e.dataTransfer.getData('text/device-type');
    if (!type) return;
    const p = toSvg(e.clientX, e.clientY);
    const r = engine.roomAt(p.x, p.y);
    if (!r) { engine.toast('warning', 'Drop inside a room', 'Devices must be placed inside a room.'); return; }
    const d = engine.addDevice(type, 'home', r.id, { x: Math.round(p.x), y: Math.round(p.y) }, `${r.name} ${getDef(type).name}`);
    st.select(d.id);
    st.bump();
  };

  const now = Date.now();
  const packets = showLinks ? engine.bus.messages.filter((m) => m.deviceId && now - m.ts < 1100 && W.devices[m.deviceId]?.zone === 'home' && W.devices[m.deviceId]?.pos && !m.topic.endsWith('/cmd')).slice(-36) : [];
  const pulses = engine.pulses.filter((p) => now - p.ts < 1500 && W.devices[p.deviceId]?.pos);
  const scene = SCENES.find((s) => s.id === W.home.activeScene);

  return (
    <svg
      ref={svgRef}
      viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}
      className="h-full w-full select-none"
      onDragOver={(e) => { if (design) { e.preventDefault(); const p = toSvg(e.clientX, e.clientY); setHoverDrop(engine.roomAt(p.x, p.y)?.id ?? null); } }}
      onDragLeave={() => setHoverDrop(null)}
      onDrop={onDrop}
      onClick={(e) => { if (e.target === svgRef.current) { onRoom(null); st.select(null); } }}
    >
      <PlanDefs dark={dark} />
      {/* site */}
      <rect x={VB.x} y={VB.y} width={VB.w} height={VB.h} fill="url(#grid)" />
      <rect x={-18} y={-18} width={PLAN_W + 36} height={PLAN_H + 36} rx={10} fill={dark ? '#070b12' : '#dfe5ee'} filter="url(#shadow)" />
      {/* path to entrance */}
      <path d={`M ${VB.x} 470 L -12 470`} stroke={dark ? '#1e2633' : '#cbd3df'} strokeWidth={60} strokeLinecap="round" opacity={0.7} />
      <path d={`M ${VB.x + 10} 470 L -14 470`} stroke={dark ? '#2a3442' : '#b8c2d0'} strokeWidth={1.5} strokeDasharray="2 10" />
      <text x={-120} y={430} className="fill-[var(--muted)] text-[13px] font-medium" style={{ letterSpacing: 2 }}>STREET</text>

      {/* rooms */}
      {W.home.rooms.map((r) => (
        <RoomShape key={r.id} r={r} dark={dark} focused={focusRoom === r.id} drop={hoverDrop === r.id} onClick={(e) => onRoomClick(r, e)} targetable={!!selectedPerson} />
      ))}
      {/* lights */}
      <g style={{ mixBlendMode: dark ? 'screen' : 'multiply' }} pointerEvents="none">
        {homeDevices.filter((d) => ['light', 'dimmer', 'rgb_light'].includes(d.type)).map((d) => {
          const r = W.home.rooms.find((x) => x.id === d.location);
          if (!r) return null;
          const on = d.state.on && d.online;
          const b = (d.state.brightness ?? 100) / 100;
          return (
            <g key={d.id} clipPath={`url(#clip-${r.id})`}>
              <circle cx={d.pos!.x} cy={d.pos!.y} r={d.type === 'rgb_light' ? 150 : 230} fill={`url(#glow-${d.type === 'rgb_light' ? 'rgb' : 'warm'})`}
                style={{ opacity: on ? (dark ? 0.35 + 0.65 * b : 0.18 + 0.3 * b) : 0, transition: 'opacity .6s ease', color: d.state.color }} />
            </g>
          );
        })}
      </g>
      {/* environment effects */}
      {W.home.rooms.map((r) => <RoomEffects key={r.id} r={r} />)}
      <Walls dark={dark} />
      <OpeningsLayer />
      {/* utility tank & plumbing */}
      <HomeTank />
      {/* links */}
      {showLinks && (
        <g pointerEvents="none">
          {homeDevices.map((d) => (
            <line key={d.id} x1={d.pos!.x} y1={d.pos!.y} x2={HUB.x} y2={HUB.y} stroke="var(--accent)" strokeOpacity={d.online ? 0.09 : 0.03} strokeWidth={1} strokeDasharray={d.online ? undefined : '3 4'} />
          ))}
          {packets.map((m) => {
            const d = W.devices[m.deviceId!];
            const up = m.dir === 'up';
            const from = up ? d.pos! : HUB, to = up ? HUB : d.pos!;
            const color = m.topic.endsWith('/state') ? '#34d399' : 'var(--accent)';
            return (
              <motion.circle key={m.id} r={3.2} fill={color} initial={{ cx: from.x, cy: from.y, opacity: 0 }} animate={{ cx: to.x, cy: to.y, opacity: [0, 1, 1, 0] }} transition={{ duration: 0.9, ease: 'easeInOut' }} style={{ filter: 'drop-shadow(0 0 4px ' + color + ')' }} />
            );
          })}
        </g>
      )}
      {/* gateway */}
      <g transform={`translate(${HUB.x},${HUB.y})`} pointerEvents="none">
        <circle r={22} fill="var(--accent)" opacity={0.08} className="ping-loop" />
        <rect x={-20} y={-13} width={40} height={26} rx={7} fill="var(--panel-solid)" stroke="var(--accent)" strokeWidth={1.4} />
        <Icon name="router" x={-8} y={-9} width={16} height={16} color="var(--accent)" />
        <text y={26} textAnchor="middle" className="fill-[var(--accent)] text-[9px] font-semibold" style={{ letterSpacing: 1 }}>ESP32 HUB</text>
      </g>
      {/* devices */}
      {homeDevices.map((d) => (
        <DeviceMarker key={d.id} d={d} selected={selected === d.id} showReading={showReadings} design={design}
          onPointerDown={(e) => { if (design) { e.stopPropagation(); const p = toSvg(e.clientX, e.clientY); setDrag({ id: d.id, dx: p.x - d.pos!.x, dy: p.y - d.pos!.y }); st.select(d.id); } }}
          onClick={(e) => { e.stopPropagation(); st.select(selected === d.id ? null : d.id); }} />
      ))}
      {pulses.map((p) => {
        const d = W.devices[p.deviceId];
        return <circle key={p.id} cx={d.pos!.x} cy={d.pos!.y} r={14} fill="none" stroke={p.kind === 'sense' ? 'var(--accent)' : '#34d399'} strokeWidth={2} className="ping" pointerEvents="none" />;
      })}
      {/* people */}
      {W.home.people.map((p) => <StickFigure key={p.id} p={p} selected={selectedPerson === p.id} onClick={() => st.selectPerson(selectedPerson === p.id ? null : p.id)} />)}
      {/* scene ripple */}
      <AnimatePresence>
        {scene && (
          <motion.circle key={W.home.activeScene + String(engine.logs.filter((l) => l.kind === 'scene').length)} cx={PLAN_W / 2} cy={PLAN_H / 2} fill="none" stroke={scene.color} strokeWidth={6}
            initial={{ r: 10, opacity: 0.9 }} animate={{ r: 900, opacity: 0 }} transition={{ duration: 1.6, ease: 'easeOut' }} pointerEvents="none" />
        )}
      </AnimatePresence>
    </svg>
  );
}

function PlanDefs({ dark }: { dark: boolean }) {
  const engine = useEngine();
  return (
    <defs>
      <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="var(--line)" strokeWidth="0.6" />
      </pattern>
      <pattern id="wood" width="120" height="18" patternUnits="userSpaceOnUse">
        <rect width="120" height="18" fill="var(--plan-wood)" />
        <path d="M0 17.5H120M40 0V18M100 0V9" stroke={dark ? '#ffffff' : '#7a5c3a'} strokeOpacity={dark ? 0.035 : 0.12} />
      </pattern>
      <pattern id="tile" width="30" height="30" patternUnits="userSpaceOnUse">
        <rect width="30" height="30" fill="var(--plan-tile)" />
        <path d="M30 0V30M0 30H30" stroke={dark ? '#ffffff' : '#334155'} strokeOpacity={dark ? 0.05 : 0.1} />
      </pattern>
      <pattern id="stone" width="60" height="60" patternUnits="userSpaceOnUse">
        <rect width="60" height="60" fill="var(--plan-stone)" />
        <path d="M60 0V60M0 60H60M30 0V30M0 30H30" stroke={dark ? '#ffffff' : '#334155'} strokeOpacity={dark ? 0.035 : 0.08} />
      </pattern>
      <pattern id="deck" width="200" height="14" patternUnits="userSpaceOnUse">
        <rect width="200" height="14" fill="var(--plan-deck)" />
        <path d="M0 13.5H200" stroke={dark ? '#ffffff' : '#7a5c3a'} strokeOpacity={dark ? 0.05 : 0.16} />
      </pattern>
      <radialGradient id="glow-warm">
        <stop offset="0" stopColor={dark ? '#ffe7b0' : '#ffd27a'} stopOpacity="0.95" />
        <stop offset="0.35" stopColor={dark ? '#ffcf7a' : '#ffd27a'} stopOpacity="0.45" />
        <stop offset="1" stopColor="#ffb347" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="glow-rgb">
        <stop offset="0" stopColor="currentColor" stopOpacity="0.9" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="smoke">
        <stop offset="0" stopColor="#9ca3af" stopOpacity="0.85" />
        <stop offset="1" stopColor="#6b7280" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="gas">
        <stop offset="0" stopColor="#a3e635" stopOpacity="0.55" />
        <stop offset="1" stopColor="#65a30d" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="water" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#38bdf8" stopOpacity="0.95" />
        <stop offset="1" stopColor="#0369a1" stopOpacity="0.95" />
      </linearGradient>
      <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="14" stdDeviation="18" floodColor="#000" floodOpacity={dark ? 0.6 : 0.18} />
      </filter>
      <filter id="soft"><feGaussianBlur stdDeviation="6" /></filter>
      {engine.world.home.rooms.map((r) => (
        <clipPath key={r.id} id={`clip-${r.id}`}><rect x={r.x} y={r.y} width={r.w} height={r.h} /></clipPath>
      ))}
    </defs>
  );
}

const RoomShape = memo(function RoomShape({ r, dark, focused, drop, onClick, targetable }: { r: Room; dark: boolean; focused: boolean; drop: boolean; onClick: (e: React.MouseEvent) => void; targetable: boolean }) {
  const e = r.env;
  const lux = e.lux;
  const darkness = dark ? Math.max(0, Math.min(0.62, 0.62 - lux / 900)) : Math.max(0, Math.min(0.28, 0.28 - lux / 1500));
  const hot = e.temp > 28.5 ? Math.min(1, (e.temp - 28.5) / 4) : 0;
  const cool = e.temp < 24.5 ? Math.min(1, (24.5 - e.temp) / 3) : 0;
  return (
    <g onClick={onClick} style={{ cursor: targetable ? 'crosshair' : 'pointer' }}>
      <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={`url(#${r.floor})`} />
      {hot > 0 && <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="#f97316" opacity={hot * 0.13} style={{ transition: 'opacity 1s' }} />}
      {cool > 0 && <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="#38bdf8" opacity={cool * 0.12} style={{ transition: 'opacity 1s' }} />}
      <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={dark ? '#000814' : '#1e293b'} style={{ opacity: darkness, transition: 'opacity .8s ease' }} />
      {e.occupancy > 0 && <rect x={r.x + 4} y={r.y + 4} width={r.w - 8} height={r.h - 8} rx={4} fill="none" stroke="var(--accent)" strokeOpacity={0.35} strokeWidth={1.5} strokeDasharray="6 6" className="flow-dash-slow" />}
      {(focused || drop) && <rect x={r.x + 3} y={r.y + 3} width={r.w - 6} height={r.h - 6} rx={4} fill="var(--accent)" fillOpacity={drop ? 0.12 : 0.05} stroke="var(--accent)" strokeWidth={2} />}
      <g transform={`translate(${r.x + 14},${r.y + r.h - 16})`} pointerEvents="none">
        <text className="fill-[var(--ink)] text-[13px] font-semibold" style={{ letterSpacing: 0.2 }}>{r.name}</text>
        <text y={-17} className="fill-[var(--muted)] text-[10.5px] tnum">
          {e.temp.toFixed(1)}°C · {Math.round(e.humidity)}% · {Math.round(e.lux)} lx{e.occupancy ? ` · ${e.occupancy} 👤` : ''}
        </text>
      </g>
    </g>
  );
});

function RoomEffects({ r }: { r: Room }) {
  const e = r.env;
  return (
    <g clipPath={`url(#clip-${r.id})`} pointerEvents="none">
      {e.smoke > 1 && [0, 1, 2, 3].map((i) => (
        <motion.circle key={i} r={60 + i * 25} fill="url(#smoke)" initial={false}
          animate={{ cx: r.x + r.w * (0.3 + 0.15 * i) + Math.sin(Date.now() / 900 + i) * 10, cy: r.y + r.h * (0.4 + 0.1 * (i % 2)), opacity: Math.min(0.85, e.smoke / 30) }} transition={{ duration: 1 }} />
      ))}
      {e.gas > 40 && <circle cx={r.x + r.w * 0.7} cy={r.y + r.h * 0.3} r={Math.min(220, 60 + e.gas / 6)} fill="url(#gas)" opacity={Math.min(0.9, e.gas / 600)} className="pulse-soft" />}
      {e.leak && (
        <g>
          <motion.ellipse cx={r.x + 70} cy={r.y + r.h - 50} fill="#38bdf8" fillOpacity={0.35} stroke="#38bdf8" strokeOpacity={0.6} initial={{ rx: 10, ry: 5 }} animate={{ rx: [50, 62, 50], ry: [24, 30, 24] }} transition={{ duration: 2.4, repeat: Infinity }} />
          <circle cx={r.x + 70} cy={r.y + r.h - 50} r={20} fill="none" stroke="#7dd3fc" strokeWidth={1.5} className="ping-loop" />
        </g>
      )}
      {e.glassBreak && <path d={`M${r.x + 8} ${r.y + 120} l14 8 -10 10 16 6 -12 14`} stroke="#fb7185" strokeWidth={2.5} fill="none" className="blink" />}
    </g>
  );
}

function Walls({ dark }: { dark: boolean }) {
  const engine = useEngine();
  const rooms = engine.world.home.rooms;
  const wallC = 'var(--plan-wall)';
  return (
    <g pointerEvents="none">
      {rooms.map((r) => (
        <rect key={r.id} x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={wallC} strokeWidth={r.floor === 'deck' ? 3 : 5} strokeOpacity={r.floor === 'deck' ? 0.45 : 0.85} strokeDasharray={r.floor === 'deck' ? '10 6' : undefined} />
      ))}
      <rect x={0} y={0} width={PLAN_W} height={PLAN_H} fill="none" stroke={wallC} strokeWidth={9} strokeOpacity={0.9} />
      {/* windows */}
      {rooms.flatMap((r) => (r.windows ?? []).map((w, i) => {
        const horiz = w.side === 'n' || w.side === 's';
        const x1 = horiz ? r.x + w.at : w.side === 'w' ? r.x : r.x + r.w;
        const y1 = horiz ? (w.side === 'n' ? r.y : r.y + r.h) : r.y + w.at;
        const x2 = horiz ? x1 + w.len : x1, y2 = horiz ? y1 : y1 + w.len;
        return (
          <g key={`${r.id}${i}`}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={dark ? '#0b1220' : '#f8fafc'} strokeWidth={10} />
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#7dd3fc" strokeWidth={2} strokeOpacity={0.9} transform={horiz ? 'translate(0,-2.5)' : 'translate(-2.5,0)'} />
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#7dd3fc" strokeWidth={2} strokeOpacity={0.9} transform={horiz ? 'translate(0,2.5)' : 'translate(2.5,0)'} />
          </g>
        );
      }))}
      {/* door gaps */}
      {DOORS.map((d, i) => {
        const L = 46;
        return d.axis === 'h'
          ? <rect key={i} x={d.x - L / 2} y={d.y - 6} width={L} height={12} fill={dark ? '#0d121b' : '#eef1f5'} />
          : <rect key={i} x={d.x - 6} y={d.y - L / 2} width={12} height={L} fill={dark ? '#0d121b' : '#eef1f5'} />;
      })}
      {DOORS.slice(1).map((d, i) => d.axis === 'h'
        ? <path key={i} d={`M${d.x - 23} ${d.y} A46 46 0 0 1 ${d.x + 23} ${d.y - 40}`} fill="none" stroke={wallC} strokeOpacity={0.25} strokeWidth={1} strokeDasharray="3 3" />
        : <path key={i} d={`M${d.x} ${d.y - 23} A46 46 0 0 1 ${d.x + 40} ${d.y + 23}`} fill="none" stroke={wallC} strokeOpacity={0.25} strokeWidth={1} strokeDasharray="3 3" />)}
    </g>
  );
}

/** Front door leaf, blinds, curtains. */
function OpeningsLayer() {
  const engine = useEngine();
  const W = engine.world;
  const lock = W.devices['entrance.lock'];
  const blinds = W.devices['living.blinds'];
  const curtains = W.devices['bedroom.curtains'];
  const open = !!lock?.state.open;
  return (
    <g pointerEvents="none">
      {/* front door */}
      <g transform="translate(0,447)">
        <motion.line x1={0} y1={0} x2={0} y2={46} stroke={lock?.state.locked ? 'var(--ok)' : 'var(--warn)'} strokeWidth={5} strokeLinecap="round" style={{ transformOrigin: '0px 0px' }} animate={{ rotate: open ? -75 : 0 }} transition={{ type: 'spring', stiffness: 120, damping: 16 }} />
        {lock?.state.locked && <circle cx={0} cy={46} r={3.5} fill="var(--ok)" />}
      </g>
      {/* living blinds along north window (x 80–380) */}
      {blinds && (
        <g>
          {Array.from({ length: 15 }).map((_, i) => (
            <motion.rect key={i} x={80 + i * 20} y={2} width={18} rx={1} fill="var(--plan-wall)" fillOpacity={0.55} initial={false} animate={{ height: 2 + (1 - blinds.state.position / 100) * 18 }} transition={{ duration: 1.4, ease: 'easeInOut', delay: i * 0.03 }} />
          ))}
        </g>
      )}
      {/* bedroom curtains along east window (y 370–550) */}
      {curtains && (
        <g>
          <motion.rect x={986} y={370} width={10} rx={3} fill="#a78bfa" fillOpacity={0.55} initial={false} animate={{ height: 12 + (1 - curtains.state.position / 100) * 78 }} transition={{ duration: 1.5, ease: 'easeInOut' }} />
          <motion.rect x={986} width={10} rx={3} fill="#a78bfa" fillOpacity={0.55} initial={false} animate={{ y: 550 - (12 + (1 - curtains.state.position / 100) * 78), height: 12 + (1 - curtains.state.position / 100) * 78 }} transition={{ duration: 1.5, ease: 'easeInOut' }} />
        </g>
      )}
    </g>
  );
}

function HomeTank() {
  const engine = useEngine();
  const W = engine.world;
  const t = W.home.tank;
  const pct = t.volume / t.capacity;
  const pump = W.devices['utility.pump'];
  const valve = W.devices['utility.main_valve'];
  const x = 300, y = 330, w = 70, h = 90;
  const lvl = h * pct;
  return (
    <g pointerEvents="none">
      {/* pipes */}
      <path d={`M${x + w} ${y + 15} H400`} stroke="var(--water)" strokeOpacity={0.25} strokeWidth={5} fill="none" />
      {pump?.state.on && <path d={`M400 ${y + 15} H${x + w}`} stroke="var(--water)" strokeWidth={2.5} fill="none" className="flow-dash" />}
      <path d={`M${x + w / 2} ${y + h} V432 H440 V545 H500`} stroke="var(--water)" strokeOpacity={0.22} strokeWidth={5} fill="none" />
      {W.home.waterFlow > 0 && valve?.state.on && <path d={`M${x + w / 2} ${y + h} V432 H440 V545 H500`} stroke="var(--water)" strokeWidth={2.5} fill="none" className="flow-dash" />}
      {/* tank body */}
      <rect x={x} y={y} width={w} height={h} rx={10} fill="var(--panel-solid)" stroke="var(--water)" strokeOpacity={0.6} strokeWidth={1.5} />
      <clipPath id="htank"><rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx={8} /></clipPath>
      <g clipPath="url(#htank)">
        <motion.rect x={x} width={w} fill="url(#water)" initial={false} animate={{ y: y + h - lvl, height: lvl }} transition={{ duration: 0.4 }} />
        <motion.path initial={false} animate={{ y: y + h - lvl - 3 }} transition={{ duration: 0.4 }} d={`M${x - 70} 3 q 8.75 -5 17.5 0 t 17.5 0 t 17.5 0 t 17.5 0 t 17.5 0 t 17.5 0 t 17.5 0 t 17.5 0 t 17.5 0 t 17.5 0 v 8 h -175 z`} fill="#7dd3fc" fillOpacity={0.6} style={{ animation: 'wave 2.2s linear infinite' }} />
      </g>
      <text x={x + w / 2} y={y + h / 2 + 5} textAnchor="middle" className="fill-white text-[15px] font-bold tnum" style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,.35)', strokeWidth: 3 }}>{Math.round(pct * 100)}%</text>
      <text x={x + w / 2} y={y - 6} textAnchor="middle" className="fill-[var(--muted)] text-[9.5px]">{Math.round(t.volume)} / {t.capacity} L</text>
    </g>
  );
}

const ACTIVE_COLOR: Record<string, string> = { light: '#fbbf24', dimmer: '#fbbf24', rgb_light: '#c084fc', ceiling_fan: '#22d3ee', exhaust_fan: '#22d3ee', ac: '#38bdf8', water_heater: '#fb923c', pump: '#38bdf8', motor_valve: '#38bdf8', solenoid_valve: '#38bdf8', plug: '#34d399', irrigation_valve: '#34d399', door_lock: '#fbbf24' };

function DeviceMarker({ d, selected, showReading, design, onClick, onPointerDown }: { d: DeviceInstance; selected: boolean; showReading: boolean; design?: boolean; onClick: (e: React.MouseEvent) => void; onPointerDown: (e: React.PointerEvent) => void }) {
  const def = getDef(d.type);
  const { x, y } = d.pos!;
  const active = isActive(d) && d.online;
  const alarm = d.value === true && ['smoke', 'water_leak', 'glass_break'].includes(d.type) || (d.type === 'gas' && Number(d.value) > 400);
  const color = alarm ? '#fb7185' : def.category === 'sensor' ? (active ? 'var(--accent)' : 'var(--muted)') : def.category === 'meter' ? '#a78bfa' : active ? ACTIVE_COLOR[d.type] ?? 'var(--ok)' : 'var(--muted)';
  const p = primaryText(d);
  const big = d.type === 'ceiling_fan';
  const r = big ? 24 : 12;
  const showLabel = showReading && (def.category !== 'actuator' || ['ac', 'water_heater', 'pump', 'dimmer', 'ceiling_fan'].includes(d.type));
  return (
    <g transform={`translate(${x},${y})`} onClick={onClick} onPointerDown={onPointerDown} style={{ cursor: design ? 'grab' : 'pointer' }}>
      {selected && <circle r={r + 8} fill="none" stroke="var(--accent)" strokeWidth={2} strokeDasharray="4 3" className="spin" style={{ animationDuration: '6s' }} />}
      {alarm && <circle r={r + 4} fill="#fb7185" opacity={0.25} className="ping-loop" />}
      {big ? (
        <g>
          <circle r={r} fill="var(--panel-solid)" fillOpacity={0.75} stroke={color} strokeWidth={1.5} />
          <g className={d.state.on && d.online ? 'spin' : ''} style={{ animationDuration: `${1.4 / Math.max(1, d.state.speed ?? 1)}s` }}>
            {[0, 120, 240].map((a) => <ellipse key={a} cx={0} cy={-11} rx={4.5} ry={11} fill={color} fillOpacity={0.75} transform={`rotate(${a})`} />)}
            <circle r={4} fill={color} />
          </g>
        </g>
      ) : (
        <g>
          <circle r={r} fill="var(--panel-solid)" stroke={color} strokeWidth={active || alarm ? 1.8 : 1} style={{ filter: active && def.category === 'actuator' ? `drop-shadow(0 0 6px ${color})` : undefined, transition: 'stroke .3s' }} />
          <g className={(d.type === 'exhaust_fan' && d.state.on) ? 'spin' : ''} style={{ animationDuration: '0.6s' }}>
            <Icon name={def.icon} x={-7.5} y={-7.5} width={15} height={15} color={color} strokeWidth={2} />
          </g>
        </g>
      )}
      {/* physical feedback */}
      {d.type === 'ac' && d.state.on && d.online && [0, 1, 2].map((i) => <path key={i} d={`M${-18 + i * 18} 18 q 4 8 0 16 t 0 16`} stroke="#7dd3fc" strokeWidth={1.6} fill="none" strokeDasharray="4 6" className="flow-dash" style={{ animationDelay: `${i * 0.2}s` }} />)}
      {d.type === 'water_heater' && d.state.on && d.state.waterTemp < d.state.target && [0, 1, 2].map((i) => <path key={i} d={`M${-6 + i * 6} -16 q 3 -4 0 -8 t 0 -8`} stroke="#fb923c" strokeWidth={1.6} fill="none" className="steam" style={{ animationDelay: `${i * 0.4}s` }} />)}
      {d.type === 'irrigation_valve' && d.state.on && [0, 1, 2, 3].map((i) => <circle key={i} cx={-12 + i * 8} cy={18} r={2} fill="#38bdf8" className="steam" style={{ animationDelay: `${i * 0.3}s`, animationDirection: 'reverse' }} />)}
      {d.type === 'pump' && d.state.on && <circle r={r + 5} fill="none" stroke="#38bdf8" strokeWidth={1.4} strokeDasharray="3 4" className="spin" style={{ animationDuration: '1s' }} />}
      {d.type === 'plug' && d.id === 'living.tv' && <rect x={-30} y={16} width={60} height={6} rx={2} fill={d.state.on ? '#60a5fa' : 'var(--line2)'} style={{ filter: d.state.on ? 'drop-shadow(0 0 8px #60a5fa)' : undefined }} />}
      {(d.type === 'motor_valve' || d.type === 'solenoid_valve') && (
        <line x1={-9} y1={0} x2={9} y2={0} stroke={d.state.on ? '#38bdf8' : '#fb7185'} strokeWidth={2.4} strokeLinecap="round" style={{ transform: `rotate(${d.state.on ? 0 : 90}deg)`, transition: 'transform .8s cubic-bezier(.4,1.6,.5,1)' }} />
      )}
      {showLabel && (
        <g transform={`translate(${r + 4},-8)`} pointerEvents="none">
          <rect width={p.text.length * 6.2 + (p.unit ? p.unit.length * 5.2 + 8 : 6) + 6} height={16} rx={8} fill="var(--panel-solid)" fillOpacity={0.88} stroke="var(--line2)" strokeWidth={0.6} />
          <text x={6} y={11.5} className="text-[10px] font-semibold tnum" fill={p.tone ?? 'var(--ink)'}>{p.text}<tspan className="fill-[var(--muted)] font-normal" dx={2}>{p.unit}</tspan></text>
        </g>
      )}
    </g>
  );
}

function StickFigure({ p, selected, onClick }: { p: Person; selected: boolean; onClick: () => void }) {
  return (
    <g style={{ transform: `translate(${p.x}px, ${p.y}px)`, transition: 'transform 0.2s linear', cursor: 'pointer' }} onClick={(e) => { e.stopPropagation(); onClick(); }}>
      <ellipse cx={0} cy={22} rx={11} ry={3.5} fill="#000" opacity={0.25} />
      {selected && <circle r={30} fill={p.color} fillOpacity={0.1} stroke={p.color} strokeWidth={1.5} strokeDasharray="4 4" className="spin" style={{ animationDuration: '8s' }} />}
      <g style={{ animation: p.moving ? 'bob 0.28s ease-in-out infinite' : undefined }} stroke={p.color} strokeWidth={3.2} strokeLinecap="round" fill="none">
        <circle cx={0} cy={-19} r={6.5} fill="var(--panel-solid)" />
        <line x1={0} y1={-12} x2={0} y2={6} />
        <g className={p.moving ? 'leg-a' : ''}><line x1={0} y1={-6} x2={-8} y2={3} /></g>
        <g className={p.moving ? 'leg-b' : ''}><line x1={0} y1={-6} x2={8} y2={3} /></g>
        <g className={p.moving ? 'leg-a' : ''}><line x1={0} y1={6} x2={-6} y2={20} /></g>
        <g className={p.moving ? 'leg-b' : ''}><line x1={0} y1={6} x2={6} y2={20} /></g>
      </g>
      <g transform="translate(0,-36)">
        <rect x={-p.name.length * 3.6 - 6} y={-9} width={p.name.length * 7.2 + 12} height={15} rx={7.5} fill={p.color} />
        <text textAnchor="middle" y={2.5} className="fill-[#04121a] text-[9.5px] font-bold">{p.name}</text>
      </g>
    </g>
  );
}
