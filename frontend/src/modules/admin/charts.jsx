import { useEffect, useState } from 'react';
import { animate, m, useReducedMotion } from 'motion/react';
import { cn } from '@/components/ui/utils.js';
import { EASE } from '@/motion/tokens.js';

export const CHART_COLORS = {
  brand: '#5145E5',
  violet: '#7C3AED',
  blue: '#3B82F6',
  cyan: '#06B6D4',
  pink: '#EC4899',
  success: '#10B981',
  warning: '#F59E0B',
  error: '#EF4444',
  muted: '#B8BAC9',
};

export const CHART_SEQUENCE = [
  CHART_COLORS.brand,
  CHART_COLORS.violet,
  CHART_COLORS.blue,
  CHART_COLORS.cyan,
  CHART_COLORS.pink,
  CHART_COLORS.success,
];

export function useCountUp(target) {
  const reduceMotion = useReducedMotion();
  const isNumber = typeof target === 'number' && Number.isFinite(target);
  const [value, setValue] = useState(isNumber ? 0 : null);

  useEffect(() => {
    if (!isNumber) {
      setValue(null);
      return undefined;
    }
    if (reduceMotion) {
      setValue(target);
      return undefined;
    }
    const controls = animate(0, target, {
      duration: 0.9,
      ease: EASE,
      onUpdate: (latest) => setValue(latest),
    });
    return () => controls.stop();
  }, [isNumber, target, reduceMotion]);

  return isNumber ? value : null;
}

export function DonutChart({
  segments,
  total: totalProp,
  size = 168,
  thickness = 16,
  centerValue,
  centerLabel,
  ariaLabel,
  className,
}) {
  const reduceMotion = useReducedMotion();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  const total = Math.max(1, totalProp ?? segments.reduce((sum, segment) => sum + segment.value, 0));
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className={cn('relative inline-flex shrink-0', className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true" className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={thickness}
          className="stroke-surface-secondary"
        />
        {segments.map((segment, index) => {
          const length = (segment.value / total) * circumference;
          const dash = ready && length > 0 ? `${length} ${circumference - length}` : `0 ${circumference}`;
          const circle = (
            <circle
              key={segment.label}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              strokeWidth={thickness}
              stroke={segment.color}
              strokeDasharray={dash}
              strokeDashoffset={-offset}
              style={
                reduceMotion
                  ? undefined
                  : {
                      transitionProperty: 'stroke-dasharray',
                      transitionDuration: '700ms',
                      transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                      transitionDelay: `${index * 90}ms`,
                    }
              }
            />
          );
          offset += length;
          return circle;
        })}
      </svg>
      {centerValue || centerLabel ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {centerValue ? (
            <span className="text-2xl font-bold tabular-nums tracking-tight text-text-primary">
              {centerValue}
            </span>
          ) : null}
          {centerLabel ? (
            <span className="mt-0.5 max-w-[70%] text-[11px] font-medium uppercase tracking-wider text-text-muted">
              {centerLabel}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function ChartLegend({ items, className }) {
  return (
    <ul className={cn('space-y-2', className)}>
      {items.map((item) => (
        <li key={item.label} className="flex items-center justify-between gap-3 text-body-sm">
          <span className="flex min-w-0 items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
            <span className="truncate text-text-secondary">{item.label}</span>
          </span>
          <span className="shrink-0 font-medium tabular-nums text-text-primary">{item.value}</span>
        </li>
      ))}
    </ul>
  );
}

export function BarChart({ data, ariaLabel, height = 160, className }) {
  const reduceMotion = useReducedMotion();
  const max = Math.max(1, ...data.map((entry) => entry.value));

  if (data.length === 0) {
    return (
      <div
        role="img"
        aria-label={ariaLabel}
        className={cn(
          'flex items-center justify-center rounded-xl border border-dashed border-border-subtle bg-surface-secondary/50 px-4 text-center text-body-sm text-text-muted',
          className,
        )}
        style={{ height }}
      >
        No activity in this window yet.
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className={cn('flex items-end gap-2 sm:gap-3', className)}
      style={{ height }}
    >
      {data.map((entry, index) => {
        const heightPct = Math.max(3, (entry.value / max) * 100);
        return (
          <div
            key={entry.label}
            className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
            title={entry.tooltip || `${entry.label}: ${entry.value}`}
          >
            <span className="text-[10px] font-semibold tabular-nums text-text-muted transition-colors group-hover:text-brand-primary">
              {entry.value}
            </span>
            <div className="relative flex w-full flex-1 items-end rounded-lg bg-surface-secondary/70">
              <m.div
                initial={{ height: 0 }}
                animate={{ height: `${heightPct}%` }}
                transition={{
                  duration: reduceMotion ? 0 : 0.7,
                  ease: EASE,
                  delay: reduceMotion ? 0 : 0.05 + index * 0.05,
                }}
                className="w-full rounded-lg bg-gradient-to-t from-brand-primary to-brand-secondary shadow-sm transition-opacity group-hover:opacity-90"
              />
            </div>
            <span className="w-full truncate text-center text-[10px] text-text-subtle">{entry.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function SegmentBar({ segments, ariaLabel, className }) {
  const reduceMotion = useReducedMotion();
  const total = Math.max(1, segments.reduce((sum, segment) => sum + segment.value, 0));

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className={cn('flex h-3 w-full overflow-hidden rounded-full bg-surface-secondary', className)}
    >
      {segments.map((segment, index) => (
        <m.div
          key={segment.label}
          initial={{ width: 0 }}
          animate={{ width: `${(segment.value / total) * 100}%` }}
          transition={{
            duration: reduceMotion ? 0 : 0.7,
            ease: EASE,
            delay: reduceMotion ? 0 : index * 0.08,
          }}
          className="h-full first:rounded-l-full last:rounded-r-full"
          style={{ backgroundColor: segment.color }}
          title={`${segment.label}: ${segment.value}`}
        />
      ))}
    </div>
  );
}

export function MiniStat({ label, value, tone = 'text-text-primary' }) {
  return (
    <div className="rounded-lg border border-border-subtle bg-surface-secondary/60 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">{label}</p>
      <p className={cn('mt-0.5 text-label-lg font-semibold tabular-nums', tone)}>{value}</p>
    </div>
  );
}