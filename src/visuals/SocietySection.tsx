import { motion } from 'motion/react';
import type { Tank, DeviceInstance } from '../core/types';
import { useEngine, useStore } from '../store/store';
import { Icon } from '../components/ui';

// ───────────────────────────────────────────────────────────────
// Architectural cross-section of the society: sky & sun cycle,
// three towers with apartments, rooftop tanks, plant room, sumps,
// borewell, municipal inlet — all pipes animate with real flows.
// ───────────────────────────────────────────────────────────────

const GROUND = 560;
const TW = [
  { id: 'A', x: 760, tank: 'oh_a' },
  { id: 'B', x: 975, tank: 'oh_b' },
  { id: 'C', x: 1190, tank: 'oh_c' },
];
const TOWER_W = 170;
const FLOOR_H = 74;

export function SocietySection() {
  const engine = useEngine();
  const W = engine.world;
  const S = W.society;
  const T = S.tanks;
  const dev = W.devices;
  const st = useStore.getState();
  const selectedApt = useStore((s) => s.selectedApt);
  const selectedTank = useStore((s) => s.selectedTank);
  const selected = useStore((s) => s.selected);
  const theme = useStore((s) => s.theme);
  const dark = theme === 'dark';
  const h = (W.clock % 1440) / 60;
  const day = W.weather.daylight;
  const night = 1 - Math.min(1, day * 2.2);
  const transfer = (T.oh_a.inflow + T.oh_b.inflow + T.oh_c.inflow);
  const flowing = (v: number) => v > 0.05;
  const srcOn = (id: string) => dev[`valve.${id}`]?.state.on && transfer > 0;
  const pumpA = dev['pump.transfer_a'], pumpB = dev['pump.transfer_b'], bw = dev['pump.borewell'];
  const sel = (id: string) => (e: React.MouseEvent) => { e.stopPropagation(); st.select(selected === id ? null : id); };
  // sun/moon arc
  const sunT = (h - 6) / 13;
  const sunX = 80 + sunT * 1240, sunY = 300 - Math.sin(Math.max(0, Math.min(1, sunT)) * Math.PI) * 240;
  const moonT = ((h + 24 - 19) % 24) / 11;
  const moonX = 80 + moonT * 1240, moonY = 300 - Math.sin(Math.max(0, Math.min(1, moonT)) * Math.PI) * 220;

  return (
    <svg viewBox="0 40 1400 740" className="h-full w-full select-none" onClick={() => { st.selectApt(null); st.selectTank(null); st.select(null); }}>
      <defs>
        <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={mix(dark ? '#020617' : '#0f172a', dark ? '#1e3a5f' : '#7cc4f5', day)} />
          <stop offset="1" stopColor={mix(dark ? '#0b1324' : '#1e293b', dark ? '#3b6b8f' : '#e0f2fe', day)} />
        </linearGradient>
        <linearGradient id="earth" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={dark ? '#1a1510' : '#a8957a'} />
          <stop offset="1" stopColor={dark ? '#0d0b08' : '#7d6b55'} />
        </linearGradient>
        <linearGradient id="wtr" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#38bdf8" /><stop offset="1" stopColor="#075985" /></linearGradient>
        <linearGradient id="towerG" x1="0" x2="1"><stop offset="0" stopColor={dark ? '#1b2333' : '#e2e8f0'} /><stop offset="1" stopColor={dark ? '#141a26' : '#cbd5e1'} /></linearGradient>
        <linearGradient id="solarG" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#1e40af" /><stop offset="1" stopColor="#0c1a4a" /></linearGradient>
        <radialGradient id="sunG"><stop offset="0" stopColor="#fff7d6" /><stop offset=".4" stopColor="#fde68a" /><stop offset="1" stopColor="#fbbf24" stopOpacity="0" /></radialGradient>
        <radialGradient id="lampG"><stop offset="0" stopColor="#fde68a" stopOpacity=".9" /><stop offset="1" stopColor="#fde68a" stopOpacity="0" /></radialGradient>
        <pattern id="soil" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="4" cy="6" r="1" fill="#fff" fillOpacity=".05" /><circle cx="15" cy="16" r="1.3" fill="#000" fillOpacity=".15" /></pattern>
        <pattern id="concrete" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill={dark ? '#252a33' : '#94a3b8'} /><circle cx="2" cy="2" r=".7" fill="#000" fillOpacity=".2" /></pattern>
      </defs>
      {/* sky */}
      <rect x={0} y={0} width={1400} height={GROUND} fill="url(#sky)" />
      {night > 0.2 && Array.from({ length: 60 }).map((_, i) => <circle key={i} cx={(i * 211) % 1400} cy={(i * 97) % 380} r={(i % 3) * 0.4 + 0.5} fill="#fff" opacity={night * (0.3 + ((i * 7) % 10) / 20)} className={i % 5 === 0 ? 'pulse-soft' : ''} />)}
      {sunT > -0.05 && sunT < 1.05 && <g><circle cx={sunX} cy={sunY} r={70} fill="url(#sunG)" opacity={0.8} /><circle cx={sunX} cy={sunY} r={16} fill="#fff4c2" /></g>}
      {moonT > 0 && moonT < 1 && night > 0.3 && <g opacity={night}><circle cx={moonX} cy={moonY} r={13} fill="#e2e8f0" /><circle cx={moonX + 6} cy={moonY - 4} r={11} fill={mix('#020617', '#1e3a5f', day)} /></g>}
      {/* distant skyline */}
      <path d="M0 560 V500 h40 v-30 h30 v40 h50 v-60 h35 v50 h60 v-25 h40 v35 h60 v-45 h30 v55 h70 V560Z" fill={dark ? '#0e1522' : '#94a3b8'} opacity={dark ? 0.8 : 0.35} />

      {/* ── towers ── */}
      {TW.map((t) => {
        const tower = S.towers.find((x) => x.id === t.id)!;
        const top = GROUND - tower.floors * FLOOR_H - 18;
        const tank = T[t.tank];
        const supplying = flowing(tank.outflow);
        return (
          <g key={t.id}>
            {/* building */}
            <rect x={t.x} y={top} width={TOWER_W} height={GROUND - top} fill="url(#towerG)" stroke={dark ? '#2b3547' : '#94a3b8'} strokeWidth={1} />
            <rect x={t.x - 6} y={top - 8} width={TOWER_W + 12} height={10} rx={2} fill={dark ? '#2b3547' : '#94a3b8'} />
            {/* down-take pipe */}
            <line x1={t.x + TOWER_W - 10} y1={top - 30} x2={t.x + TOWER_W - 10} y2={GROUND - 20} stroke="var(--water)" strokeOpacity={0.25} strokeWidth={4} />
            {supplying && <line x1={t.x + TOWER_W - 10} y1={top - 30} x2={t.x + TOWER_W - 10} y2={GROUND - 20} stroke="var(--water)" strokeWidth={2} className="flow-dash" />}
            {/* apartments */}
            {Array.from({ length: tower.floors }).map((_, fi) => {
              const floor = fi + 1;
              const y = GROUND - floor * FLOOR_H - 4;
              return (
                <g key={floor}>
                  <line x1={t.x} y1={y + FLOOR_H} x2={t.x + TOWER_W} y2={y + FLOOR_H} stroke={dark ? '#2b3547' : '#94a3b8'} strokeWidth={1} />
                  <text x={t.x - 8} y={y + FLOOR_H / 2 + 4} textAnchor="end" className="fill-[var(--faint)] text-[9px]">L{floor}</text>
                  {Array.from({ length: tower.units }).map((__, ui) => {
                    const a = S.apartments.find((x) => x.tower === t.id && x.floor === floor && x.unit === ui + 1)!;
                    const ax = t.x + 10 + ui * 50;
                    const lit = ((h > 18 && h < 23.5) || (h > 5.5 && h < 7.5)) && ((a.occupants * 7 + floor + ui) % 5 !== 0);
                    const wf = Math.min(1, a.flow / 10);
                    const isSel = selectedApt === a.id;
                    const alarm = a.leak || a.abnormal || !a.meterOnline;
                    return (
                      <g key={a.id} onClick={(e) => { e.stopPropagation(); st.selectApt(isSel ? null : a.id); }} style={{ cursor: 'pointer' }}>
                        <rect x={ax} y={y + 12} width={42} height={FLOOR_H - 22} rx={3} fill={lit ? '#fcd38d' : dark ? '#0c1220' : '#64748b'} fillOpacity={lit ? 0.85 * Math.max(0.35, night) + 0.15 : 0.9} stroke={isSel ? 'var(--accent)' : alarm ? '#fb7185' : 'transparent'} strokeWidth={isSel || alarm ? 2.5 : 0} />
                        {lit && <rect x={ax} y={y + 12} width={42} height={FLOOR_H - 22} rx={3} fill="#fbbf24" opacity={0.25 * night} filter="blur(6px)" />}
                        <line x1={ax + 21} y1={y + 12} x2={ax + 21} y2={y + FLOOR_H - 10} stroke={dark ? '#1e293b' : '#475569'} strokeWidth={1.2} />
                        {/* water usage bar */}
                        <rect x={ax + 2} y={y + FLOOR_H - 13} width={38 * wf} height={3} rx={1.5} fill="#38bdf8" style={{ transition: 'width .4s' }} />
                        {alarm && <circle cx={ax + 36} cy={y + 18} r={4} fill="#fb7185" className="blink" />}
                        {a.flow > 0.2 && <Icon name="droplet" x={ax + 3} y={y + 15} width={11} height={11} color="#7dd3fc" fill="#38bdf8" />}
                        <text x={ax + 21} y={y + 10} textAnchor="middle" className="fill-[var(--muted)] text-[8.5px] font-medium tnum">{a.id.split('-')[1]}</text>
                      </g>
                    );
                  })}
                </g>
              );
            })}
            {/* entrance */}
            <rect x={t.x + TOWER_W / 2 - 16} y={GROUND - 30} width={32} height={30} rx={2} fill={dark ? '#0a0f18' : '#475569'} />
            <text x={t.x + TOWER_W / 2} y={GROUND + 22} textAnchor="middle" className="fill-[var(--ink)] text-[13px] font-semibold">{tower.name}</text>
            {/* solar */}
            {[0, 1].map((i) => (
              <g key={i} transform={`translate(${t.x + 8 + i * 30},${top - 30}) skewX(-20)`}>
                <rect width={26} height={20} fill="url(#solarG)" stroke="#60a5fa" strokeOpacity={0.4 + day * 0.6} strokeWidth={1} />
                <path d="M0 10H26M13 0V20" stroke="#93c5fd" strokeOpacity={0.35} />
                {day > 0.2 && <rect width={26} height={20} fill="#fff" opacity={day * 0.15} className="pulse-soft" />}
              </g>
            ))}
            {/* rooftop tank */}
            <TankShape tank={tank} x={t.x + 70} y={top - 98} w={90} h={84} selected={selectedTank === tank.id} onClick={(e) => { e.stopPropagation(); st.selectTank(selectedTank === tank.id ? null : tank.id); }} />
            <DeviceDot d={dev[`valve.${t.tank}`]} x={t.x + 115} y={top - 118} onClick={sel(`valve.${t.tank}`)} selected={selected === `valve.${t.tank}`} />
          </g>
        );
      })}

      {/* ── delivery header (riser + rooftop) ── */}
      <path d={`M560 520 H700 V${GROUND - 4 * FLOOR_H - 140} H1305`} stroke="var(--water)" strokeOpacity={0.22} strokeWidth={6} fill="none" />
      {transfer > 0 && <path d={`M560 520 H700 V${GROUND - 4 * FLOOR_H - 140} H1305`} stroke="var(--water)" strokeWidth={2.6} fill="none" className="flow-dash" />}
      {TW.map((t) => {
        const yTop = GROUND - 4 * FLOOR_H - 140;
        const on = dev[`valve.${t.tank}`]?.state.on && transfer > 0;
        return (
          <g key={t.id}>
            <path d={`M${t.x + 115} ${yTop} V${yTop + 30}`} stroke="var(--water)" strokeOpacity={0.22} strokeWidth={5} />
            {on && <path d={`M${t.x + 115} ${yTop} V${yTop + 30}`} stroke="var(--water)" strokeWidth={2.4} className="flow-dash" />}
          </g>
        );
      })}

      {/* ── ground ── */}
      <rect x={0} y={GROUND} width={1400} height={780 - GROUND} fill="url(#earth)" />
      <rect x={0} y={GROUND} width={1400} height={780 - GROUND} fill="url(#soil)" />
      <rect x={0} y={GROUND - 2} width={1400} height={6} fill={dark ? '#1f3b2a' : '#65a30d'} opacity={0.9} />
      {/* trees & lamps */}
      {[600, 950, 1165, 1375, 225].map((x, i) => (
        <g key={x} transform={`translate(${x},${GROUND})`}>
          <rect x={-2} y={-26} width={4} height={26} fill={dark ? '#3f2e1e' : '#78350f'} />
          <circle cy={-36} r={16 - (i % 2) * 3} fill={dark ? '#14532d' : '#4d7c0f'} />
          <circle cx={-8} cy={-30} r={10} fill={dark ? '#166534' : '#65a30d'} />
        </g>
      ))}
      {[670, 1160].map((x) => {
        const on = dev['common.street_lights']?.state.on && day < 0.15;
        return (
          <g key={x} transform={`translate(${x},${GROUND})`}>
            <rect x={-1.5} y={-58} width={3} height={58} fill="#64748b" />
            <rect x={-8} y={-62} width={16} height={5} rx={2} fill="#94a3b8" />
            {on && <ellipse cy={-30} rx={40} ry={40} fill="url(#lampG)" opacity={0.7} />}
          </g>
        );
      })}

      {/* ── clubhouse & garden ── */}
      <g>
        <rect x={40} y={GROUND - 70} width={150} height={70} rx={4} fill="url(#towerG)" stroke={dark ? '#2b3547' : '#94a3b8'} />
        <path d={`M30 ${GROUND - 70} L115 ${GROUND - 104} L200 ${GROUND - 70}Z`} fill={dark ? '#2b3547' : '#94a3b8'} />
        <rect x={60} y={GROUND - 50} width={30} height={22} rx={2} fill={day < 0.3 ? '#fcd38d' : dark ? '#0c1220' : '#64748b'} opacity={0.85} />
        <rect x={140} y={GROUND - 50} width={30} height={22} rx={2} fill={day < 0.3 ? '#fcd38d' : dark ? '#0c1220' : '#64748b'} opacity={0.85} />
        <text x={115} y={GROUND + 22} textAnchor="middle" className="fill-[var(--ink)] text-[12px] font-semibold">Clubhouse</text>
        <DeviceDot d={dev['meter.common_water']} x={115} y={GROUND - 30} onClick={sel('meter.common_water')} selected={selected === 'meter.common_water'} />
        {/* garden irrigation */}
        <g transform={`translate(255,${GROUND - 6})`}>
          <DeviceDot d={dev['valve.irrigation']} x={0} y={-22} onClick={sel('valve.irrigation')} selected={selected === 'valve.irrigation'} />
          {dev['valve.irrigation']?.state.on && [0, 1, 2, 3, 4].map((i) => <circle key={i} cx={-20 + i * 10} cy={-6} r={1.8} fill="#38bdf8" className="steam" style={{ animationDelay: `${i * 0.25}s` }} />)}
        </g>
      </g>

      {/* ── municipal inlet ── */}
      <g>
        <path d={`M0 625 H230`} stroke="var(--water)" strokeOpacity={0.22} strokeWidth={6} />
        {flowing(T.ug_a.inflow) && <path d={`M0 625 H230`} stroke="var(--water)" strokeWidth={2.6} className="flow-dash" />}
        <text x={14} y={612} className="fill-[var(--muted)] text-[10px] font-semibold" style={{ letterSpacing: 1 }}>MUNICIPAL MAIN {S.municipalSupply ? '' : '· NO SUPPLY'}</text>
        <DeviceDot d={dev['valve.municipal']} x={95} y={625} onClick={sel('valve.municipal')} selected={selected === 'valve.municipal'} />
        <DeviceDot d={dev['meter.municipal']} x={160} y={625} onClick={sel('meter.municipal')} selected={selected === 'meter.municipal'} label={`${Math.round(T.ug_a.inflow)} L/m`} />
      </g>

      {/* ── underground sumps ── */}
      <rect x={225} y={588} width={440} height={150} fill="url(#concrete)" rx={4} opacity={0.9} />
      <TankShape tank={T.ug_a} x={235} y={598} w={200} h={130} selected={selectedTank === 'ug_a'} onClick={(e) => { e.stopPropagation(); st.selectTank(selectedTank === 'ug_a' ? null : 'ug_a'); }} underground />
      <TankShape tank={T.ug_b} x={455} y={598} w={200} h={130} selected={selectedTank === 'ug_b'} onClick={(e) => { e.stopPropagation(); st.selectTank(selectedTank === 'ug_b' ? null : 'ug_b'); }} underground />

      {/* ── plant room ── */}
      <g>
        <rect x={300} y={GROUND - 92} width={262} height={92} rx={4} fill={dark ? 'rgba(15,21,33,.85)' : 'rgba(255,255,255,.75)'} stroke={dark ? '#2b3547' : '#94a3b8'} />
        <text x={312} y={GROUND - 76} className="fill-[var(--muted)] text-[10px] font-semibold" style={{ letterSpacing: 1 }}>PUMP HOUSE</text>
        {/* suction lines */}
        {(['ug_a', 'ug_b'] as const).map((id, i) => {
          const x = id === 'ug_a' ? 380 : 500;
          return (
            <g key={id}>
              <path d={`M${x} 640 V${GROUND - 36}`} stroke="var(--water)" strokeOpacity={0.22} strokeWidth={5} />
              {srcOn(id) && <path d={`M${x} 640 V${GROUND - 36}`} stroke="var(--water)" strokeWidth={2.4} className="flow-dash" style={{ animationDirection: 'reverse' }} />}
              <DeviceDot d={dev[`valve.${id}`]} x={x} y={GROUND + 18} onClick={sel(`valve.${id}`)} selected={selected === `valve.${id}`} />
              <path d={`M${x} ${GROUND - 36} H${i === 0 ? 400 : 480}`} stroke="var(--water)" strokeOpacity={0.22} strokeWidth={5} />
            </g>
          );
        })}
        <PumpGlyph d={pumpA} x={410} y={GROUND - 36} onClick={sel('pump.transfer_a')} selected={selected === 'pump.transfer_a'} label="P-A" />
        <PumpGlyph d={pumpB} x={470} y={GROUND - 36} onClick={sel('pump.transfer_b')} selected={selected === 'pump.transfer_b'} label="P-B" />
        <path d={`M440 ${GROUND - 60} H560 V520`} stroke="var(--water)" strokeOpacity={0.22} strokeWidth={5} fill="none" />
        {transfer > 0 && <path d={`M440 ${GROUND - 60} H560 V520`} stroke="var(--water)" strokeWidth={2.4} fill="none" className="flow-dash" />}
        <DeviceDot d={dev['meter.common_power']} x={330} y={GROUND - 40} onClick={sel('meter.common_power')} selected={selected === 'meter.common_power'} />
      </g>

      {/* ── borewell ── */}
      <g>
        <path d={`M700 770 V600 H655`} stroke="var(--water)" strokeOpacity={0.22} strokeWidth={5} fill="none" />
        {flowing(T.ug_b.inflow) && <path d={`M700 770 V600 H655`} stroke="var(--water)" strokeWidth={2.4} fill="none" className="flow-dash" />}
        <rect x={694} y={GROUND} width={12} height={220} fill={dark ? '#0f1520' : '#57534e'} opacity={0.6} />
        <PumpGlyph d={bw} x={700} y={745} onClick={sel('pump.borewell')} selected={selected === 'pump.borewell'} label="BW" small />
        <text x={716} y={600} className="fill-[var(--muted)] text-[10px] font-semibold" style={{ letterSpacing: 1 }}>BOREWELL</text>
        <DeviceDot d={dev['meter.borewell']} x={700} y={GROUND + 18} onClick={sel('meter.borewell')} selected={selected === 'meter.borewell'} />
      </g>
      {S.pipeLeak && <g transform={`translate(1060,${GROUND + 30})`}><ellipse rx={36} ry={10} fill="#38bdf8" opacity={0.4} className="pulse-soft" /><text y={26} textAnchor="middle" className="fill-[#fb7185] text-[10px] font-semibold">PIPE LEAK</text></g>}
    </svg>
  );
}

function TankShape({ tank, x, y, w, h, selected, onClick, underground }: { tank: Tank; x: number; y: number; w: number; h: number; selected: boolean; onClick: (e: React.MouseEvent) => void; underground?: boolean }) {
  const pct = tank.volume / tank.capacity;
  const lvl = (h - 6) * pct;
  const id = `clip-${tank.id}`;
  const filling = tank.inflow > 1;
  const low = pct * 100 < tank.low;
  const critical = tank.kind === 'underground' ? pct * 100 <= tank.critical : pct * 100 >= tank.critical;
  const color = critical ? '#fb7185' : low ? '#fbbf24' : '#38bdf8';
  const line = (p: number, c: string) => <line x1={x + 2} x2={x + w - 2} y1={y + h - 3 - (h - 6) * (p / 100)} y2={y + h - 3 - (h - 6) * (p / 100)} stroke={c} strokeWidth={1} strokeDasharray="4 3" opacity={0.85} />;
  return (
    <g onClick={onClick} style={{ cursor: 'pointer' }}>
      {selected && <rect x={x - 6} y={y - 6} width={w + 12} height={h + 12} rx={14} fill="none" stroke="var(--accent)" strokeWidth={2} strokeDasharray="5 4" />}
      <rect x={x} y={y} width={w} height={h} rx={underground ? 6 : 12} fill={underground ? 'rgba(2,6,23,.55)' : 'var(--panel-solid)'} stroke={color} strokeOpacity={0.8} strokeWidth={1.6} />
      <clipPath id={id}><rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx={underground ? 4 : 10} /></clipPath>
      <g clipPath={`url(#${id})`}>
        <motion.rect x={x} width={w} fill="url(#wtr)" initial={false} animate={{ y: y + h - 3 - lvl, height: lvl + 3 }} transition={{ duration: 0.4, ease: 'linear' }} />
        <motion.g initial={false} animate={{ y: y + h - 3 - lvl - 4 }} transition={{ duration: 0.4, ease: 'linear' }}>
          <path d={`M${x - w} 4 ${Array.from({ length: 12 }).map(() => `q ${w / 6} -5 ${w / 3} 0`).join(' ')} V 12 H ${x - w} Z`} fill="#7dd3fc" fillOpacity={0.55} style={{ animation: `wave ${filling ? 1.2 : 3}s linear infinite` }} />
        </motion.g>
        {filling && [0, 1, 2].map((i) => <circle key={i} cx={x + w * (0.3 + i * 0.2)} cy={y + h - 10} r={2.2} fill="#e0f2fe" className="steam" style={{ animationDelay: `${i * 0.4}s` }} />)}
      </g>
      {line(tank.low, '#fbbf24')}
      {line(tank.high, '#34d399')}
      {tank.kind === 'overhead' && line(tank.critical, '#fb7185')}
      <text x={x + w / 2} y={y + h / 2 + 2} textAnchor="middle" className="fill-white font-bold tnum" style={{ fontSize: underground ? 22 : 17, paintOrder: 'stroke', stroke: 'rgba(0,0,0,.4)', strokeWidth: 3 }}>{Math.round(pct * 100)}%</text>
      <text x={x + w / 2} y={y + h / 2 + 17} textAnchor="middle" className="fill-white/80 text-[9.5px] tnum" style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,.4)', strokeWidth: 2 }}>{Math.round(tank.volume).toLocaleString('en-IN')} L</text>
      <text x={underground ? x + w / 2 : x + 8} y={underground ? y + h + 14 : y + 15} textAnchor={underground ? 'middle' : 'start'} className={underground ? 'fill-[var(--ink)] text-[10.5px] font-semibold' : 'fill-white/90 text-[9.5px] font-bold'} style={underground ? undefined : { paintOrder: 'stroke', stroke: 'rgba(0,0,0,.45)', strokeWidth: 2 }}>{tank.name.replace(/ \(.*\)/, '').replace('Underground Tank', 'UG').replace('Overhead Tank', 'OH')}</text>
      {filling && <text x={x + w - 4} y={y + 12} textAnchor="end" className="fill-[#7dd3fc] text-[8.5px] font-bold">▲ {Math.round(tank.inflow)}</text>}
    </g>
  );
}

function PumpGlyph({ d, x, y, onClick, selected, label, small }: { d?: DeviceInstance; x: number; y: number; onClick: (e: React.MouseEvent) => void; selected: boolean; label: string; small?: boolean }) {
  if (!d) return null;
  const on = d.state.on && !d.state.fault;
  const fault = d.state.fault || d.state.dry;
  const r = small ? 11 : 17;
  const c = fault ? '#fb7185' : on ? '#34d399' : 'var(--muted)';
  return (
    <g transform={`translate(${x},${y})`} onClick={onClick} style={{ cursor: 'pointer' }}>
      {selected && <circle r={r + 7} fill="none" stroke="var(--accent)" strokeWidth={2} strokeDasharray="4 3" />}
      {fault && <circle r={r + 4} fill="#fb7185" opacity={0.3} className="ping-loop" />}
      <circle r={r} fill="var(--panel-solid)" stroke={c} strokeWidth={2} style={{ filter: on ? 'drop-shadow(0 0 6px #34d399)' : undefined }} />
      <g className={on ? 'spin' : ''} style={{ animationDuration: '0.5s' }}>
        {[0, 90, 180, 270].map((a) => <path key={a} d={`M0 0 Q ${r * 0.3} ${-r * 0.4} 0 ${-r * 0.75}`} stroke={c} strokeWidth={2.2} fill="none" transform={`rotate(${a})`} strokeLinecap="round" />)}
      </g>
      <text y={r + 12} textAnchor="middle" className="text-[9px] font-bold" fill={c}>{label}{d.state.fault ? ' ✕' : ''}</text>
    </g>
  );
}

function DeviceDot({ d, x, y, onClick, selected, label }: { d?: DeviceInstance; x: number; y: number; onClick: (e: React.MouseEvent) => void; selected: boolean; label?: string }) {
  if (!d) return null;
  const isValve = 'opening' in d.state;
  const on = d.state.on;
  const c = isValve ? (on ? '#38bdf8' : '#fb7185') : '#a78bfa';
  return (
    <g transform={`translate(${x},${y})`} onClick={onClick} style={{ cursor: 'pointer' }}>
      {selected && <circle r={15} fill="none" stroke="var(--accent)" strokeWidth={2} strokeDasharray="4 3" />}
      <circle r={10} fill="var(--panel-solid)" stroke={c} strokeWidth={1.6} />
      {isValve ? (
        <g>
          <path d="M-6 -5 L6 5 L6 -5 L-6 5 Z" fill={c} fillOpacity={0.85} />
          <line x1={0} y1={0} x2={0} y2={-10} stroke={c} strokeWidth={2} style={{ transform: `rotate(${on ? 0 : 90}deg)`, transition: 'transform .8s cubic-bezier(.4,1.6,.5,1)' }} />
        </g>
      ) : <Icon name="gauge" x={-6.5} y={-6.5} width={13} height={13} color={c} />}
      {label && <text y={-14} textAnchor="middle" className="fill-[var(--muted)] text-[9px] font-semibold tnum">{label}</text>}
    </g>
  );
}

function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}
