import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import {
  Activity,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Database,
  Gauge,
  LayoutDashboard,
  Loader2,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { MetricCard } from '@/modules/admin/MetricCard.jsx';
import { FailedJobsTable } from '@/modules/admin/FailedJobsTable.jsx';
import { SecurityLogsTable } from '@/modules/admin/SecurityLogsTable.jsx';
import {
  BarChart,
  CHART_COLORS,
  CHART_SEQUENCE,
  ChartLegend,
  DonutChart,
} from '@/modules/admin/charts.jsx';
import { adminApi } from '@/modules/admin/admin.api.js';
import { formatBytes, formatShortDate, formatTimeAgo, percent } from '@/modules/admin/admin.format.js';
import { DURATION, EASE, DISTANCE } from '@/motion/tokens.js';
import { fadeUp, staggerContainer } from '@/motion/variants.js';
import { cn } from '@/components/ui/utils.js';

const pageContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};

const pageItem = {
  hidden: { opacity: 0, y: DISTANCE.md },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

function formatUptime(seconds = 0) {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m ${total % 60}s`;
}

const quickLinks = [
  {
    to: '/admin/users',
    icon: Users,
    title: 'User Management',
    description: 'Search, filter, suspend, reactivate, or permanently delete registered accounts.',
    bar: 'bg-gradient-brand',
    tile: 'bg-brand-primary-soft text-brand-primary',
  },
  {
    to: '/admin/conversions',
    icon: ArrowLeftRight,
    title: 'Conversion Monitoring',
    description: 'Live job telemetry, failure diagnostics, and SLA compliance metadata.',
    bar: 'bg-gradient-indigo-cyan',
    tile: 'bg-accent-blue-soft text-accent-blue-dark',
  },
  {
    to: '/admin/security',
    icon: ShieldCheck,
    title: 'Reports & Security Logs',
    description: 'Immutable audit ledger, CSV exports, and lockout history.',
    bar: 'bg-gradient-violet-pink',
    tile: 'bg-accent-pink-soft text-accent-pink-dark',
  },
  {
    to: '/admin/settings',
    icon: SlidersHorizontal,
    title: 'System Settings',
    description: 'File-size caps, SLA targets, engine limits, and maintenance mode.',
    bar: 'bg-gradient-aurora',
    tile: 'bg-accent-cyan-soft text-accent-cyan-dark',
  },
];

function StatusRow({ label, value, tone = 'text-text-primary' }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-body-sm transition-colors hover:bg-surface-secondary/70">
      <span className="text-text-secondary">{label}</span>
      <span className={cn('text-right font-medium tabular-nums', tone)}>{value}</span>
    </div>
  );
}

function ResourceBar({ label, detail, pct, tone }) {
  const width = Math.min(100, Math.max(0, pct));
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-body-sm">
        <span className="text-text-secondary">{label}</span>
        <span className="tabular-nums font-medium text-text-primary">{detail}</span>
      </div>
      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-secondary">
        <m.div
          initial={{ width: 0 }}
          animate={{ width: `${width}%` }}
          transition={{ duration: 0.8, ease: EASE, delay: 0.15 }}
          className={cn('h-full rounded-full', tone)}
        />
      </div>
    </div>
  );
}

export function AdminDashboard() {
  const [data, setData] = useState(null);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncedAt, setSyncedAt] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dashboard, security] = await Promise.all([
        adminApi.getDashboard(),
        adminApi.getSecurityLogs({ range: '7d' }),
      ]);
      setData(dashboard);
      setLogs((security.data || []).slice(0, 5));
      setSyncedAt(new Date());
    } catch (loadError) {
      setError(loadError.message || 'Could not load admin telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="flex min-h-[420px] items-center justify-center" role="status" aria-live="polite">
        <Loader2 className="h-6 w-6 animate-spin text-brand-primary" aria-hidden="true" />
        <span className="sr-only">Loading admin dashboard</span>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-error-border bg-error-bg p-8 text-center">
        <p className="text-headline-sm text-text-primary">Dashboard unavailable</p>
        <p className="mt-1 text-body-sm text-text-secondary">{error}</p>
        <Button className="mt-4" onClick={load}>
          <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
          Retry
        </Button>
      </div>
    );
  }

  if (!data) return null;

  const { metrics, directionSplit, weekly, recentConversions, recentFailures, system } = data;
  const maintenance = system.maintenanceMode;
  const failureRate =
    metrics.totalConversions > 0 ? (metrics.failedConversions / metrics.totalConversions) * 100 : 0;
  const memoryLimit = system.memory.limitMb || 0;
  const memoryPct = memoryLimit ? (system.memory.usedMb / memoryLimit) * 100 : 0;
  const memoryTone =
    memoryPct >= 85 ? 'bg-error-dot' : memoryPct >= 70 ? 'bg-warning-dot' : 'bg-gradient-progress';

  const weeklyChart = weekly.map((entry) => ({
    label: entry.date.slice(5),
    value: entry.count,
    tooltip: `${formatShortDate(entry.date)}: ${entry.count} conversions`,
  }));
  const peak = weekly.reduce(
    (best, entry) => (entry.count > best.count ? entry : best),
    weekly[0] || { count: 0, date: '' },
  );

  const directionSegments = directionSplit
    .filter((entry) => entry.count > 0)
    .map((entry, index) => ({
      label: entry.label,
      value: entry.count,
      color: CHART_SEQUENCE[index % CHART_SEQUENCE.length],
    }));

  const successSegments = [
    { label: 'Completed', value: Math.max(0, Math.min(100, metrics.successRate)), color: CHART_COLORS.success },
  ];

  return (
    <m.div
      data-motion
      initial="hidden"
      animate="visible"
      variants={pageContainer}
      className="space-y-6"
    >
      <m.section
        variants={pageItem}
        aria-labelledby="operations-title"
        className="relative isolate overflow-hidden rounded-2xl bg-gradient-deep px-5 py-6 text-text-inverse shadow-brand-ambient sm:px-7 sm:py-7"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-accent-blue/25 via-transparent to-accent-cyan/15"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '44px 44px',
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-12 h-52 w-52 rounded-full bg-white/10 blur-3xl"
        />
        <LayoutDashboard
          aria-hidden="true"
          strokeWidth={1}
          className="pointer-events-none absolute -bottom-8 -right-6 h-44 w-44 rotate-6 text-white/10"
        />

        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={maintenance ? 'warning' : 'success'} dot pulse={maintenance}>
                {maintenance ? 'Maintenance Mode' : 'System Operational'}
              </Badge>
              <Badge variant="neutral">Maintenance: {maintenance ? 'ON' : 'OFF'}</Badge>
              <span className="text-[11px] text-white/60">
                Last synced: {syncedAt ? syncedAt.toLocaleTimeString() : 'just now'}
              </span>
            </div>
            <h2 id="operations-title" className="mt-3 text-headline-lg text-white">
              Operations &amp; Monitoring
            </h2>
            <p className="mt-1 max-w-2xl text-body-sm leading-relaxed text-white/75">
              Live metrics from the in-memory engine. Admin access is metadata-only — file contents
              stay isolated to their owners (PRD §8.1).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="small"
              onClick={load}
              disabled={loading}
              className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white focus-visible:ring-white/70"
            >
              <RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} aria-hidden="true" />
              Refresh
            </Button>
            <Button
              asChild
              size="small"
              className="bg-surface-primary text-brand-primary-deep shadow-sm hover:bg-surface-secondary"
            >
              <Link to="/admin/settings">
                <SlidersHorizontal className="mr-2 h-4 w-4" aria-hidden="true" />
                Quick Config
              </Link>
            </Button>
          </div>
        </div>
      </m.section>

      <m.div
        variants={staggerContainer(0.06)}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          label="Registered Users"
          value={metrics.totalUsers.toLocaleString()}
          hint={`${metrics.activeUsers} active · ${metrics.suspendedUsers} suspended`}
          icon={Users}
          tone="brand"
        />
        <MetricCard
          label="Total Conversions"
          value={metrics.totalConversions.toLocaleString()}
          hint={`${percent(metrics.successRate)} success rate`}
          icon={ArrowLeftRight}
          tone="success"
          delta={metrics.todayConversions - metrics.yesterdayConversions}
        />
        <MetricCard
          label="Failed Conversions"
          value={metrics.failedConversions.toLocaleString()}
          hint={`${percent(failureRate)} of all jobs`}
          icon={XCircle}
          tone={metrics.failedConversions > 0 ? 'error' : 'neutral'}
        />
        <MetricCard
          label="Active Jobs"
          value={metrics.activeJobs.toLocaleString()}
          hint={`${metrics.completedConversions} completed historically`}
          icon={Activity}
          tone={metrics.activeJobs > 0 ? 'info' : 'neutral'}
        />
      </m.div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.25fr_0.75fr]">
        <m.section
          variants={pageItem}
          className="group rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card transition-shadow duration-300 hover:shadow-card-hover sm:p-6"
          aria-labelledby="throughput-title"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-label-sm uppercase tracking-wider text-brand-primary">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Throughput
              </p>
              <h3 id="throughput-title" className="mt-1 text-headline-sm text-text-primary">
                Conversions per day
              </h3>
              <p className="text-body-sm text-text-secondary">UTC daily totals across the last 7 days.</p>
            </div>
            <Badge variant="neutral">{metrics.totalConversions} jobs all-time</Badge>
          </div>

          <BarChart
            className="mt-5"
            data={weeklyChart}
            height={172}
            ariaLabel="Conversions per day over the last seven days"
          />

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg border border-border-subtle bg-surface-secondary/60 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Today</p>
              <p className="text-label-lg font-semibold tabular-nums text-text-primary">
                {metrics.todayConversions}
              </p>
            </div>
            <div className="rounded-lg border border-border-subtle bg-surface-secondary/60 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Yesterday</p>
              <p className="text-label-lg font-semibold tabular-nums text-text-primary">
                {metrics.yesterdayConversions}
              </p>
            </div>
            <div className="rounded-lg border border-border-subtle bg-surface-secondary/60 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Peak day</p>
              <p className="text-label-lg font-semibold tabular-nums text-text-primary">
                {peak.count}
                <span className="ml-1 text-[10px] font-normal text-text-muted">{peak.date.slice(5)}</span>
              </p>
            </div>
            <div className="rounded-lg border border-border-subtle bg-surface-secondary/60 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Success rate</p>
              <p className="text-label-lg font-semibold tabular-nums text-success-text">
                {percent(metrics.successRate)}
              </p>
            </div>
          </div>
        </m.section>

        <m.section
          variants={pageItem}
          className="rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card transition-shadow duration-300 hover:shadow-card-hover sm:p-6"
          aria-labelledby="direction-title"
        >
          <p className="text-label-sm uppercase tracking-wider text-brand-secondary">Distribution</p>
          <h3 id="direction-title" className="mt-1 text-headline-sm text-text-primary">
            Format split
          </h3>
          <p className="text-body-sm text-text-secondary">Direction share across all conversion jobs.</p>

          <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-between">
            <DonutChart
              segments={directionSegments}
              total={metrics.totalConversions}
              size={152}
              thickness={14}
              centerValue={metrics.totalConversions.toLocaleString()}
              centerLabel="jobs"
              ariaLabel="Conversion direction share"
            />
            <ChartLegend
              className="w-full sm:max-w-[190px]"
              items={directionSplit.map((entry, index) => ({
                label: entry.label,
                value: `${percent(entry.share)}`,
                color: entry.count > 0 ? CHART_SEQUENCE[index % CHART_SEQUENCE.length] : CHART_COLORS.muted,
              }))}
            />
          </div>
        </m.section>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[0.85fr_1.15fr]">
        <m.section
          variants={pageItem}
          className="rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card transition-shadow duration-300 hover:shadow-card-hover sm:p-6"
          aria-labelledby="health-title"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-label-sm uppercase tracking-wider text-success-text">
                <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                Health
              </p>
              <h3 id="health-title" className="mt-1 text-headline-sm text-text-primary">
                Engine status
              </h3>
            </div>
            <span
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-lg',
                maintenance ? 'bg-warning-bg text-warning-text' : 'bg-success-bg text-success-text',
              )}
            >
              <Database size={18} aria-hidden="true" />
            </span>
          </div>

          <div className="mt-3 flex items-center gap-4">
            <DonutChart
              segments={successSegments}
              total={100}
              size={112}
              thickness={11}
              centerValue={percent(metrics.successRate)}
              centerLabel="success"
              ariaLabel={`Conversion success rate ${percent(metrics.successRate)}`}
            />
            <div className="min-w-0 flex-1 space-y-3">
              <ResourceBar
                label="Memory"
                detail={`${system.memory.usedMb} / ${system.memory.limitMb} MB`}
                pct={memoryPct}
                tone={memoryTone}
              />
              <div className="flex items-center justify-between gap-3 text-body-sm">
                <span className="text-text-secondary">Stored objects</span>
                <span className="font-medium tabular-nums text-text-primary">
                  {system.storage.objectCount} · {formatBytes(system.storage.usedBytes)}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-3 border-t border-border-faint pt-2">
            <StatusRow
              label="Service state"
              value={maintenance ? 'Maintenance' : 'Online & healthy'}
              tone={maintenance ? 'text-warning-text' : 'text-success-text'}
            />
            <StatusRow label="Uptime" value={formatUptime(system.uptimeSeconds)} />
            <StatusRow label="Node runtime" value={system.nodeVersion} />
            <StatusRow label="Per-file cap" value={`${system.maxFileSizeMb} MB`} />
            <StatusRow
              label="SLA targets"
              value={`≤${system.settings.smallFileSlaSeconds}s small · ≤${system.settings.largeFileSlaSeconds}s large`}
            />
          </div>

          <p className="mt-3 rounded-lg border border-border-subtle bg-surface-app px-3 py-2 text-[11px] leading-4 text-text-secondary">
            {maintenance
              ? system.maintenanceMessage
              : 'Sole Admin access remains active during maintenance mode.'}
          </p>
        </m.section>

        <m.div variants={pageItem} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {quickLinks.map((link) => {
            const Icon = link.icon;
            return (
              <Link
                key={link.to}
                to={link.to}
                className="group relative overflow-hidden rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:border-brand-primary-border hover:shadow-card-hover"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute inset-x-0 top-0 h-1 origin-left scale-x-0 transition-transform duration-500 group-hover:scale-x-100',
                    link.bar,
                  )}
                />
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={cn(
                      'flex h-10 w-10 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110',
                      link.tile,
                    )}
                  >
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <ArrowRight
                    size={16}
                    aria-hidden="true"
                    className="-translate-x-1 text-text-subtle opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:text-brand-primary group-hover:opacity-100"
                  />
                </div>
                <p className="mt-3 text-label-lg font-semibold text-text-primary transition-colors group-hover:text-brand-primary-deep">
                  {link.title}
                </p>
                <p className="mt-1 text-body-sm leading-relaxed text-text-secondary">{link.description}</p>
              </Link>
            );
          })}
        </m.div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <m.section
          variants={pageItem}
          className="rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-label-sm uppercase tracking-wider text-brand-primary">Live feed</p>
              <h3 className="mt-0.5 text-headline-sm text-text-primary">Recent conversions</h3>
            </div>
            <Link
              to="/admin/conversions"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-label-lg text-brand-primary transition-colors hover:bg-brand-primary-soft hover:text-brand-primary-deep"
            >
              View all
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          {recentConversions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border-subtle bg-surface-app px-4 py-8 text-center text-body-sm text-text-muted">
              No conversion jobs have been processed yet.
            </p>
          ) : (
            <m.ul
              initial="hidden"
              animate="visible"
              variants={staggerContainer(0.05)}
              className="divide-y divide-border-faint"
            >
              {recentConversions.map((job) => (
                <m.li
                  key={job.id}
                  variants={fadeUp}
                  className="group flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-brand-primary-soft/40"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-105',
                        job.status === 'failed'
                          ? 'bg-error-bg text-error-text'
                          : 'bg-success-bg text-success-text',
                      )}
                    >
                      <CheckCircle2 size={15} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-body-sm font-medium text-text-primary">{job.fileName}</p>
                      <p className="truncate text-[11px] text-text-muted">
                        {job.owner.name} · {job.directionLabel}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <Badge
                      variant={job.status === 'failed' ? 'error' : job.status === 'completed' ? 'success' : 'processing'}
                    >
                      {job.status}
                    </Badge>
                    <p className="mt-1 text-[11px] text-text-muted">{formatTimeAgo(job.createdAt)}</p>
                  </div>
                </m.li>
              ))}
            </m.ul>
          )}
        </m.section>

        <m.section
          variants={pageItem}
          className="rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card sm:p-6"
        >
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-border-subtle bg-surface-secondary/60 px-3 py-2 text-text-secondary">
            <Clock3 size={15} className="text-brand-primary" aria-hidden="true" />
            <p className="text-body-sm">Immutable audit coverage: 365 days · integrity verified</p>
          </div>
          <SecurityLogsTable logs={logs} loading={loading} />
        </m.section>
      </div>

      <m.section
        variants={pageItem}
        className="rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card sm:p-6"
      >
        <FailedJobsTable jobs={recentFailures} loading={loading} />
      </m.section>
    </m.div>
  );
}