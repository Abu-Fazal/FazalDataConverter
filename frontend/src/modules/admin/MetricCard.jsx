import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { m } from 'motion/react';
import { cn } from '@/components/ui/utils.js';
import { fadeUp } from '@/motion/variants.js';
import { useCountUp } from '@/modules/admin/charts.jsx';

const tones = {
  brand: {
    icon: 'text-brand-primary',
    bg: 'bg-brand-primary-soft',
    bar: 'bg-gradient-brand',
    hover: 'hover:border-brand-primary-border',
    glow: 'bg-brand-primary/10',
    value: 'text-text-primary',
  },
  success: {
    icon: 'text-success-text',
    bg: 'bg-success-bg',
    bar: 'bg-gradient-to-r from-success-dot to-accent-cyan',
    hover: 'hover:border-success-border',
    glow: 'bg-success-dot/10',
    value: 'text-text-primary',
  },
  warning: {
    icon: 'text-warning-text',
    bg: 'bg-warning-bg',
    bar: 'bg-gradient-to-r from-warning-dot to-accent-pink',
    hover: 'hover:border-warning-border',
    glow: 'bg-warning-dot/10',
    value: 'text-text-primary',
  },
  error: {
    icon: 'text-error-text',
    bg: 'bg-error-bg',
    bar: 'bg-gradient-to-r from-error-dot to-accent-pink',
    hover: 'hover:border-error-border',
    glow: 'bg-error-dot/10',
    value: 'text-text-primary',
  },
  info: {
    icon: 'text-info-text',
    bg: 'bg-info-bg',
    bar: 'bg-gradient-indigo-cyan',
    hover: 'hover:border-info-border',
    glow: 'bg-accent-blue/10',
    value: 'text-text-primary',
  },
  neutral: {
    icon: 'text-text-secondary',
    bg: 'bg-surface-secondary',
    bar: 'bg-gradient-to-r from-border-strong to-text-subtle',
    hover: 'hover:border-border-strong',
    glow: 'bg-text-subtle/10',
    value: 'text-text-primary',
  },
};

function parseMetric(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { number: value, suffix: '', decimals: Number.isInteger(value) ? 0 : 1 };
  }
  const match = String(value).trim().match(/^([\d,]+(?:\.\d+)?)(%?)$/);
  if (!match) return null;
  const raw = match[1];
  return {
    number: Number(raw.replace(/,/g, '')),
    suffix: match[2],
    decimals: raw.includes('.') ? Math.min(2, raw.split('.')[1].length) : 0,
  };
}

/**
 * Admin metric card (PRD §8.1). Every figure shown is computed from live data.
 * Numeric values count up on mount; the card fades in with the KPI grid stagger.
 */
export function MetricCard({ label, value, hint, icon: Icon, tone = 'brand', delta, className }) {
  const style = tones[tone] || tones.brand;
  const trend = typeof delta === 'number' ? delta : null;
  const TrendIcon = trend == null || trend === 0 ? Minus : trend > 0 ? ArrowUpRight : ArrowDownRight;

  const parsed = parseMetric(value);
  const animated = useCountUp(parsed ? parsed.number : null);
  const display =
    parsed && animated != null
      ? `${Number(animated).toLocaleString('en-US', {
          minimumFractionDigits: parsed.decimals,
          maximumFractionDigits: parsed.decimals,
        })}${parsed.suffix}`
      : value;

  return (
    <m.div
      variants={fadeUp}
      className={cn(
        'group relative overflow-hidden rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:shadow-card-hover',
        style.hover,
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100',
          style.glow,
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          'absolute inset-x-0 top-0 h-1 origin-left scale-x-0 transition-transform duration-500 group-hover:scale-x-100',
          style.bar,
        )}
      />

      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">{label}</p>
          <p className={cn('mt-2 text-2xl font-bold tabular-nums tracking-tight', style.value)}>{display}</p>
          {hint ? <p className="mt-1 text-xs text-text-secondary">{hint}</p> : null}
          {trend != null ? (
            <p
              className={cn(
                'mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-label-sm',
                trend > 0
                  ? 'bg-success-bg text-success-text'
                  : trend < 0
                    ? 'bg-error-bg text-error-text'
                    : 'bg-surface-secondary text-text-muted',
              )}
            >
              <TrendIcon size={12} aria-hidden="true" />
              {trend > 0 ? '+' : ''}
              {trend} today vs yesterday
            </p>
          ) : null}
        </div>
        {Icon ? (
          <span
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110',
              style.bg,
            )}
          >
            <Icon className={cn('h-5 w-5', style.icon)} aria-hidden="true" />
          </span>
        ) : null}
      </div>
    </m.div>
  );
}