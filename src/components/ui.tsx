import { icons, type LucideProps } from 'lucide-react';
import clsx from 'clsx';
import { motion } from 'motion/react';
import type { ReactNode, CSSProperties } from 'react';

export const cx = clsx;

const ALIAS: Record<string, string> = {
  'gauge-circle': 'CircleGauge', 'panels-left-right': 'Columns2', waves: 'WavesHorizontal', 'shield-alert': 'ShieldExclamationPoint',
  'building-2': 'BuildingComplex', 'trash-2': 'Trash', 'file-code-2': 'FileCode', 'file-plus-2': 'FilePlus', 'triangle-alert': 'TriangleExclamationPoint', 'alert-triangle': 'TriangleExclamationPoint',
};
const missing = new Set<string>();
const pascal = (s: string) => s.split('-').map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('');

export function Icon({ name, ...p }: { name: string } & LucideProps) {
  const key = ALIAS[name] ?? pascal(name);
  let C = (icons as Record<string, any>)[key];
  if (!C) { if (!missing.has(name)) { missing.add(name); (window as any).__missingIcons = [...missing]; } C = (icons as any).Circle; }
  return <C size={16} strokeWidth={1.75} {...p} />;
}

export function Panel({ children, className, style, title, actions, pad = true }: { children: ReactNode; className?: string; style?: CSSProperties; title?: ReactNode; actions?: ReactNode; pad?: boolean }) {
  return (
    <div className={cx('glass rounded-2xl', className)} style={style}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-1">
          <div className="text-[13px] font-semibold tracking-tight text-ink">{title}</div>
          <div className="flex items-center gap-1.5">{actions}</div>
        </div>
      )}
      <div className={cx(pad && 'p-4', title && pad && 'pt-2')}>{children}</div>
    </div>
  );
}

export function Button({ children, onClick, variant = 'ghost', size = 'md', className, icon, disabled, title, active }: {
  children?: ReactNode; onClick?: (e: React.MouseEvent) => void; variant?: 'ghost' | 'solid' | 'outline' | 'danger' | 'soft'; size?: 'sm' | 'md' | 'lg';
  className?: string; icon?: string; disabled?: boolean; title?: string; active?: boolean;
}) {
  return (
    <button
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'inline-flex select-none items-center justify-center gap-1.5 rounded-xl font-medium transition-all duration-150 active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap',
        size === 'sm' && 'h-7 px-2.5 text-xs', size === 'md' && 'h-8.5 px-3 text-[13px]', size === 'lg' && 'h-10 px-4 text-sm',
        variant === 'ghost' && 'text-muted hover:text-ink hover:bg-ink/5',
        variant === 'soft' && 'bg-ink/[0.06] text-ink hover:bg-ink/10',
        variant === 'outline' && 'border border-line2 text-ink hover:bg-ink/5',
        variant === 'solid' && 'bg-accent text-[#03141a] hover:brightness-110 shadow-[0_0_0_1px_color-mix(in_oklab,var(--accent)_50%,transparent),0_6px_20px_-6px_var(--accent)]',
        variant === 'danger' && 'bg-bad/15 text-bad hover:bg-bad/25',
        active && 'bg-accent/15 !text-accent',
        className,
      )}
    >
      {icon && <Icon name={icon} size={size === 'sm' ? 14 : 16} />}
      {children}
    </button>
  );
}

export function Toggle({ on, onChange, size = 'md', color }: { on: boolean; onChange: (v: boolean) => void; size?: 'sm' | 'md'; color?: string }) {
  const w = size === 'sm' ? 30 : 38, h = size === 'sm' ? 17 : 22, k = h - 6;
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onChange(!on); }}
      className="relative shrink-0 rounded-full transition-colors duration-200"
      style={{ width: w, height: h, background: on ? (color ?? 'var(--accent)') : 'var(--line2)' }}
      aria-pressed={on}
    >
      <motion.span className="absolute top-[3px] rounded-full bg-white shadow" style={{ width: k, height: k }} animate={{ left: on ? w - k - 3 : 3 }} transition={{ type: 'spring', stiffness: 600, damping: 32 }} />
    </button>
  );
}

export function Slider({ value, min = 0, max = 100, step = 1, onChange, className }: { value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void; className?: string }) {
  return <input type="range" className={cx('range w-full', className)} value={value} min={min} max={max} step={step} onChange={(e) => onChange(Number(e.target.value))} onClick={(e) => e.stopPropagation()} />;
}

export function Select({ value, onChange, options, className }: { value: string; onChange: (v: string) => void; options: (string | { value: string; label: string })[]; className?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={cx('h-8 rounded-lg border border-line2 bg-panel-solid px-2 text-[13px] text-ink outline-none focus:border-accent', className)}>
      {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx('h-8 rounded-lg border border-line2 bg-panel-solid px-2.5 text-[13px] text-ink outline-none placeholder:text-faint focus:border-accent', props.className)} />;
}

export function Badge({ children, tone = 'neutral', className, dot }: { children: ReactNode; tone?: 'neutral' | 'ok' | 'warn' | 'bad' | 'accent' | 'water'; className?: string; dot?: boolean }) {
  const map = { neutral: 'bg-ink/[0.06] text-muted', ok: 'bg-ok/12 text-ok', warn: 'bg-warn/12 text-warn', bad: 'bg-bad/12 text-bad', accent: 'bg-accent/12 text-accent', water: 'bg-water/12 text-water' };
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium', map[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function Dot({ tone = 'ok', pulse }: { tone?: 'ok' | 'warn' | 'bad' | 'muted' | 'accent'; pulse?: boolean }) {
  const c = { ok: 'var(--ok)', warn: 'var(--warn)', bad: 'var(--bad)', muted: 'var(--faint)', accent: 'var(--accent)' }[tone];
  return (
    <span className="relative inline-flex h-2 w-2">
      {pulse && <span className="absolute inset-0 animate-ping rounded-full opacity-60" style={{ background: c }} />}
      <span className="relative h-2 w-2 rounded-full" style={{ background: c }} />
    </span>
  );
}

export function Tabs<T extends string>({ value, onChange, items, className, size = 'md' }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; icon?: string; badge?: ReactNode }[]; className?: string; size?: 'sm' | 'md' }) {
  return (
    <div className={cx('inline-flex rounded-xl border border-line bg-ink/[0.03] p-0.5', className)}>
      {items.map((it) => (
        <button key={it.id} onClick={() => onChange(it.id)} className={cx('relative flex items-center gap-1.5 rounded-[10px] font-medium transition-colors', size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-[13px]', value === it.id ? 'text-ink' : 'text-muted hover:text-ink')}>
          {value === it.id && <motion.span layoutId={`tab-${items.map((i) => i.id).join()}`} className="absolute inset-0 rounded-[10px] bg-panel-solid shadow-sm ring-1 ring-line" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="relative flex items-center gap-1.5">{it.icon && <Icon name={it.icon} size={14} />}{it.label}{it.badge}</span>
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, unit, icon, tone, sub, spark, className }: { label: string; value: ReactNode; unit?: string; icon?: string; tone?: string; sub?: ReactNode; spark?: number[]; className?: string }) {
  return (
    <div className={cx('relative min-w-0', className)}>
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
        {icon && <Icon name={icon} size={13} style={{ color: tone }} />}
        {label}
      </div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="tnum text-[22px] font-semibold tracking-tight text-ink">{value}</span>
        {unit && <span className="text-xs text-muted">{unit}</span>}
      </div>
      {sub && <div className="mt-0.5 text-[11px] text-muted">{sub}</div>}
      {spark && spark.length > 1 && <Sparkline data={spark} color={tone ?? 'var(--accent)'} className="mt-1.5" />}
    </div>
  );
}

export function Sparkline({ data, color = 'var(--accent)', width = 120, height = 28, className, fill = true }: { data: number[]; color?: string; width?: number; height?: number; className?: string; fill?: boolean }) {
  if (data.length < 2) return <svg width={width} height={height} className={className} />;
  const min = Math.min(...data), max = Math.max(...data);
  const r = max - min || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * width, height - 2 - ((v - min) / r) * (height - 4)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const id = `sg${Math.round(Math.random() * 1e9)}`;
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className={className}>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      {fill && <path d={`${d}L${width},${height}L0,${height}Z`} fill={`url(#${id})`} />}
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

export function Ring({ value, size = 64, stroke = 6, color = 'var(--accent)', children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line2)" strokeWidth={stroke} fill="none" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c} animate={{ strokeDashoffset: c * (1 - Math.max(0, Math.min(1, value))) }} transition={{ duration: 0.6 }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function Empty({ icon, title, sub }: { icon: string; title: string; sub?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-muted">
      <Icon name={icon} size={28} className="opacity-60" />
      <div className="text-sm font-medium text-ink">{title}</div>
      {sub && <div className="max-w-xs text-xs">{sub}</div>}
    </div>
  );
}

export function SectionTitle({ children, sub, right }: { children: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <div className="text-[15px] font-semibold tracking-tight">{children}</div>
        {sub && <div className="text-xs text-muted">{sub}</div>}
      </div>
      {right}
    </div>
  );
}

export const fmt = (v: number | undefined, d = 1) => (v === undefined || Number.isNaN(v) ? '–' : v.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }));
export const fmtInt = (v: number | undefined) => (v === undefined ? '–' : Math.round(v).toLocaleString('en-IN'));
