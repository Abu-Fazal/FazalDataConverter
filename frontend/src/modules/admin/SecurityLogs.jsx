import { useEffect, useMemo, useState } from 'react';
import { m } from 'motion/react';
import {
  Activity,
  Download,
  FileClock,
  Filter,
  Loader2,
  Lock,
  PieChart,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Card } from '@/components/ui/card.jsx';
import { Input } from '@/components/ui/input.jsx';
import { Select } from '@/components/ui/select.jsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.jsx';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx';
import { MetricCard } from '@/modules/admin/MetricCard.jsx';
import {
  BarChart,
  CHART_COLORS,
  CHART_SEQUENCE,
  ChartLegend,
  DonutChart,
  SegmentBar,
} from '@/modules/admin/charts.jsx';
import { adminApi } from '@/modules/admin/admin.api.js';
import { eventLabel, eventTone, formatDateTime, formatShortDate } from '@/modules/admin/admin.format.js';
import { DURATION, EASE, DISTANCE } from '@/motion/tokens.js';
import { staggerContainer } from '@/motion/variants.js';
import { cn } from '@/components/ui/utils.js';

const PAGE_SIZE = 12;
const RANGE_LABELS = {
  all: 'All-time (up to 1 year)',
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '1y': 'Last 365 days',
};

const pageContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};

const pageItem = {
  hidden: { opacity: 0, y: DISTANCE.md },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

function buildWeek(logs) {
  const days = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let index = 6; index >= 0; index -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - index);
    days.push({ date, count: 0 });
  }
  logs.forEach((log) => {
    const time = new Date(log.timestamp).getTime();
    if (Number.isNaN(time)) return;
    const bucket = days.find((day) => {
      const start = day.date.getTime();
      return time >= start && time < start + 24 * 60 * 60 * 1000;
    });
    if (bucket) bucket.count += 1;
  });
  return days;
}

export function AdminSecurityPage() {
  const [logs, setLogs] = useState([]);
  const [summary, setSummary] = useState(null);
  const [eventTypes, setEventTypes] = useState([{ id: 'all', label: 'All Events' }]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportAck, setExportAck] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [eventType, setEventType] = useState('all');
  const [range, setRange] = useState('all');
  const [ip, setIp] = useState('');
  const [debouncedIp, setDebouncedIp] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const filters = useMemo(
    () => ({ eventType, range, ip: debouncedIp }),
    [eventType, range, debouncedIp],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedIp(ip.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [ip]);

  useEffect(() => {
    setPage(1);
  }, [eventType, range, debouncedIp]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    adminApi
      .getSecurityLogs(filters)
      .then((res) => {
        if (cancelled) return;
        setLogs(res.data || []);
        setSummary(res.summary || null);
        if (Array.isArray(res.eventTypes)) setEventTypes(res.eventTypes);
      })
      .catch((loadError) => {
        if (!cancelled) setError(loadError.message || 'Could not load the security ledger.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filters, reloadKey]);

  function closeExport(nextOpen) {
    setExportOpen(nextOpen);
    if (!nextOpen) setExportAck(false);
  }

  async function handleExport() {
    setExporting(true);
    try {
      await adminApi.exportSecurityLogs(filters);
      toast.success('Security ledger exported', {
        description: `${logs.length} rows · export action audited as SECURITY_LOG_EXPORTED.`,
      });
      closeExport(false);
      setReloadKey((key) => key + 1);
    } catch (exportError) {
      toast.error('Export failed', { description: exportError.message });
    } finally {
      setExporting(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(logs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visible = logs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const weekly = buildWeek(logs);
  const weeklyChart = weekly.map((day) => ({
    label: formatShortDate(day.date).slice(5),
    value: day.count,
    tooltip: `${formatShortDate(day.date)}: ${day.count} events`,
  }));

  const eventCounts = useMemo(() => {
    const map = new Map();
    logs.forEach((log) => map.set(log.eventType, (map.get(log.eventType) || 0) + 1));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [logs]);

  const topEvents = eventCounts.slice(0, 5).map(([type, count], index) => ({
    label: eventLabel(type),
    value: count,
    color: CHART_SEQUENCE[index % CHART_SEQUENCE.length],
  }));
  const otherCount = eventCounts.slice(5).reduce((sum, [, count]) => sum + count, 0);
  if (otherCount > 0) {
    topEvents.push({ label: 'Other', value: otherCount, color: CHART_COLORS.muted });
  }

  const toneCounts = { success: 0, warning: 0, error: 0, info: 0 };
  logs.forEach((log) => {
    const tone = eventTone(log.eventType);
    if (toneCounts[tone] != null) toneCounts[tone] += 1;
  });
  const toneSegments = [
    { label: 'Success', value: toneCounts.success, color: CHART_COLORS.success },
    { label: 'Warning', value: toneCounts.warning, color: CHART_COLORS.warning },
    { label: 'Error', value: toneCounts.error, color: CHART_COLORS.error },
    { label: 'Info', value: toneCounts.info, color: CHART_COLORS.blue },
  ];
  const eventTotal = logs.length;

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
        aria-labelledby="security-title"
        className="relative isolate overflow-hidden rounded-2xl bg-gradient-deep px-5 py-6 text-white shadow-brand-ambient sm:px-7 sm:py-7"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-brand-secondary/30 via-transparent to-accent-cyan/15"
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
        <ShieldCheck
          aria-hidden="true"
          strokeWidth={1}
          className="pointer-events-none absolute -bottom-8 -right-6 h-44 w-44 rotate-6 text-white/10"
        />

        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success" dot>
                Immutable audit ledger
              </Badge>
              <Badge variant="neutral">PRD §3.8 · TRD §7.6</Badge>
              <span className="text-[11px] text-white/60">
                {loading ? 'Reading ledger…' : `${logs.length} matching entries`}
              </span>
            </div>
            <h2 id="security-title" className="mt-3 text-headline-lg text-white">
              Security Logs &amp; Audit Trail
            </h2>
            <p className="mt-1 max-w-2xl text-body-sm leading-relaxed text-white/75">
              Every privileged action, authentication event, and lockout is recorded with a one-year
              retention window. Entries are append-only — they cannot be edited or deleted.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="small"
              onClick={() => setReloadKey((key) => key + 1)}
              disabled={loading}
              className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white focus-visible:ring-white/70"
            >
              <RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} aria-hidden="true" />
              Sync
            </Button>
            <Button
              size="small"
              onClick={() => setExportOpen(true)}
              disabled={logs.length === 0}
              className="bg-surface-primary text-brand-primary-deep shadow-sm hover:bg-surface-secondary"
            >
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              Export CSV
            </Button>
          </div>
        </div>
      </m.section>

      <m.div
        variants={staggerContainer(0.06)}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          label="Total events retained"
          value={(summary?.totalEvents ?? logs.length).toLocaleString()}
          hint={`${summary?.retentionDays ?? 365}-day rolling retention`}
          icon={FileClock}
          tone="brand"
        />
        <MetricCard
          label="Events in last 24h"
          value={(summary?.last24h ?? 0).toLocaleString()}
          hint="Auth, governance, and config activity"
          icon={Activity}
          tone="info"
        />
        <MetricCard
          label="Privileged actions"
          value={(summary?.privilegedActions ?? 0).toLocaleString()}
          hint="Suspensions, deletions, config changes"
          icon={ShieldAlert}
          tone={summary?.privilegedActions ? 'warning' : 'neutral'}
        />
        <MetricCard
          label="Ledger integrity"
          value={summary?.integrity ?? '—'}
          hint={
            summary?.activeLockouts
              ? `${summary.activeLockouts} active admin lockout`
              : 'No active admin lockouts'
          }
          icon={summary?.activeLockouts ? Lock : ShieldCheck}
          tone={summary?.activeLockouts ? 'warning' : 'success'}
        />
      </m.div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        <m.section
          variants={pageItem}
          aria-labelledby="event-mix-title"
          className="rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card transition-shadow duration-300 hover:shadow-card-hover sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-label-sm uppercase tracking-wider text-brand-secondary">
                <PieChart className="h-3.5 w-3.5" aria-hidden="true" />
                Breakdown
              </p>
              <h3 id="event-mix-title" className="mt-1 text-headline-sm text-text-primary">
                Event mix
              </h3>
              <p className="text-body-sm text-text-secondary">Most frequent events in this view.</p>
            </div>
            <Badge variant="neutral">{eventTotal.toLocaleString()} entries</Badge>
          </div>

          {topEvents.length === 0 ? (
            <div className="mt-5 flex h-[152px] items-center justify-center rounded-xl border border-dashed border-border-subtle bg-surface-secondary/50 px-4 text-center text-body-sm text-text-muted">
              No events in this window yet.
            </div>
          ) : (
            <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-between">
              <DonutChart
                segments={topEvents}
                total={eventTotal}
                size={152}
                thickness={14}
                centerValue={eventTotal.toLocaleString()}
                centerLabel="entries"
                ariaLabel="Security event type distribution"
              />
              <ChartLegend
                className="w-full sm:max-w-[210px]"
                items={topEvents.map((event) => ({
                  label: event.label,
                  value: event.value.toLocaleString(),
                  color: event.color,
                }))}
              />
            </div>
          )}
        </m.section>

        <m.section
          variants={pageItem}
          aria-labelledby="volume-title"
          className="rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card transition-shadow duration-300 hover:shadow-card-hover sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-label-sm uppercase tracking-wider text-brand-primary">
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                Volume
              </p>
              <h3 id="volume-title" className="mt-1 text-headline-sm text-text-primary">
                Activity over 7 days
              </h3>
              <p className="text-body-sm text-text-secondary">Ledger entries recorded per UTC day.</p>
            </div>
            <Badge variant="neutral">Append-only</Badge>
          </div>

          <BarChart
            className="mt-5"
            data={weeklyChart}
            height={150}
            ariaLabel="Security events per day over the last seven days"
          />

          <div className="mt-4 border-t border-border-faint pt-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Outcome tone</p>
            <SegmentBar className="mt-2" segments={toneSegments} ariaLabel="Security event outcome distribution" />
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
              {toneSegments.map((segment) => (
                <span key={segment.label} className="flex items-center gap-1.5 text-[11px] text-text-secondary">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: segment.color }}
                    aria-hidden="true"
                  />
                  {segment.label}
                  <span className="ml-auto font-semibold tabular-nums text-text-primary">{segment.value}</span>
                </span>
              ))}
            </div>
          </div>
        </m.section>
      </div>

      <m.div variants={pageItem}>
        <Card className="relative overflow-hidden p-4 sm:p-5">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-violet-pink"
          />
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row">
              <div className="sm:w-56">
                <label htmlFor="log-event" className="sr-only">
                  Filter by event type
                </label>
                <Select id="log-event" value={eventType} onChange={(event) => setEventType(event.target.value)}>
                  {eventTypes.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="sm:w-52">
                <label htmlFor="log-range" className="sr-only">
                  Filter by time range
                </label>
                <Select id="log-range" value={range} onChange={(event) => setRange(event.target.value)}>
                  {Object.entries(RANGE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="min-w-0 sm:w-64">
              <label htmlFor="log-ip" className="sr-only">
                Filter by source IP
              </label>
              <Input
                id="log-ip"
                icon={Search}
                value={ip}
                onChange={(event) => setIp(event.target.value)}
                placeholder="Source IP contains…"
                autoComplete="off"
              />
            </div>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-text-muted">
            <Filter size={12} aria-hidden="true" />
            Showing {logs.length} matching entries · read-only ledger
          </p>
        </Card>
      </m.div>

      {error ? (
        <m.div
          variants={pageItem}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error-border bg-error-bg px-4 py-3 text-body-sm text-error-text"
        >
          <span>{error}</span>
          <Button size="small" variant="outline" onClick={() => setReloadKey((key) => key + 1)}>
            Retry
          </Button>
        </m.div>
      ) : null}

      <m.div variants={pageItem} className="relative">
        {loading ? (
          <div className="absolute inset-0 z-10 flex items-start justify-center rounded-xl bg-surface-primary/60 pt-16">
            <Loader2 className="h-5 w-5 animate-spin text-brand-primary" aria-hidden="true" />
            <span className="sr-only">Loading security logs</span>
          </div>
        ) : null}

        <Table caption="Immutable security ledger, append-only">
          <TableHeader className="bg-gradient-lavender">
            <TableRow className="hover:bg-transparent">
              <TableHead>Event</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Source IP</TableHead>
              <TableHead>Outcome</TableHead>
              <TableHead>Failed attempts</TableHead>
              <TableHead>Timestamp</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((log) => (
              <TableRow key={log.id} className="group transition-colors hover:bg-brand-primary-soft/40">
                <TableCell className="border-l-2 border-transparent transition-colors group-hover:border-brand-primary">
                  <Badge variant={eventTone(log.eventType)}>{eventLabel(log.eventType)}</Badge>
                  <p className="mt-1 font-mono text-[11px] text-text-muted">{log.id}</p>
                </TableCell>
                <TableCell>
                  <p className="max-w-[180px] truncate text-body-sm text-text-primary">{log.actor}</p>
                  <p className="max-w-[180px] truncate text-[11px] text-text-muted">{log.actorEmail || '—'}</p>
                </TableCell>
                <TableCell className="whitespace-nowrap font-mono text-xs text-text-secondary">
                  {log.sourceIp}
                </TableCell>
                <TableCell className="whitespace-nowrap text-body-sm text-text-secondary">{log.outcome}</TableCell>
                <TableCell className="tabular-nums text-body-sm text-text-secondary">
                  {log.failedCount ?? '—'}
                </TableCell>
                <TableCell className="whitespace-nowrap text-body-sm tabular-nums text-text-secondary">
                  {formatDateTime(log.timestamp)}
                </TableCell>
              </TableRow>
            ))}
            {!loading && visible.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={6} className="py-10 text-center">
                  <p className="text-body-md font-medium text-text-primary">No events match these filters</p>
                  <p className="mt-1 text-body-sm text-text-secondary">
                    Authentication, governance, and configuration events will appear here.
                  </p>
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </m.div>

      {logs.length > 0 ? (
        <m.div
          variants={pageItem}
          className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-surface-primary px-4 py-3 text-body-sm text-text-secondary shadow-card sm:flex-row sm:items-center sm:justify-between"
        >
          <span>
            Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, logs.length)} of{' '}
            {logs.length} entries
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="small"
              variant="outline"
              disabled={safePage <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </Button>
            <span className="rounded-lg bg-surface-secondary px-2.5 py-1 tabular-nums text-text-primary">
              Page {safePage} of {totalPages}
            </span>
            <Button
              size="small"
              variant="outline"
              disabled={safePage >= totalPages}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            >
              Next
            </Button>
          </div>
        </m.div>
      ) : null}

      <m.div
        variants={pageItem}
        className="flex items-start gap-2 rounded-xl border border-border-subtle bg-surface-app px-4 py-3 text-[11px] leading-5 text-text-secondary"
      >
        <Lock size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          Log entries are append-only and retained for one year. Passwords, tokens, secrets, and file
          contents are never written to the ledger. CSV exports leave an audit record of their own.
        </span>
      </m.div>

      <Dialog open={exportOpen} onOpenChange={closeExport}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Export security ledger</DialogTitle>
            <DialogDescription>
              A CSV of the current filter ({logs.length} entries) will be generated. The export action
              is recorded in the ledger as SECURITY_LOG_EXPORTED.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="rounded-lg border border-border-subtle bg-surface-app px-3 py-2.5 text-body-sm text-text-secondary">
              <p>
                Event type: <span className="font-medium text-text-primary">{eventTypes.find((type) => type.id === eventType)?.label || 'All Events'}</span>
              </p>
              <p>
                Range: <span className="font-medium text-text-primary">{RANGE_LABELS[range]}</span>
              </p>
              <p>
                Source IP filter: <span className="font-mono text-text-primary">{debouncedIp || 'none'}</span>
              </p>
            </div>
            <label className="flex items-start gap-2 text-body-sm text-text-secondary">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border-border-strong text-brand-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                checked={exportAck}
                onChange={(event) => setExportAck(event.target.checked)}
              />
              I understand this export is audited and contains administrative metadata only.
            </label>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => closeExport(false)} disabled={exporting}>
              Cancel
            </Button>
            <Button onClick={handleExport} disabled={!exportAck || exporting}>
              {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Export CSV
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </m.div>
  );
}
